// אילו קבצים המערכת שומרת ב-R2, ומי רשאית לעשות מה. המקור: "מה שומרים איפה.md" והתכנון.
// תבנית מהקורס: Claude מעתיק ל-supabase/functions/_shared/files-config.ts וממלא.
//
// כל שורה כאן = טבלת קבצים אחת (files-table.sql), ששייכת לטבלה אחת במערכת.
// התפקידים הם אותם תפקידים של has_role, מהסקיל permissions.
import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { HttpError } from './http.ts'

export type FileTableConfig = {
  /** הטבלה שהקבצים שייכים לה, למשל 'clients'. */
  parentTable: string
  /** העמודה בטבלת הקבצים, למשל 'client_id'. */
  parentColumn: string
  /** 'private' = Bucket פרטי, נפתח רק בקישור זמני. 'public' = Bucket ציבורי, כתובת קבועה. */
  access: 'private' | 'public'
  /** מי מעלה. */
  uploadRoles: readonly string[]
  /** מי מוחקת. */
  deleteRoles: readonly string[]
  /** הגודל המרבי לקובץ, בבתים. */
  maxBytes: number
  /** הסוגים המותרים, וסיומת לכל אחד. */
  types: Readonly<Record<string, string>>
}

export const FILE_TABLES: Readonly<Record<string, FileTableConfig>> = {
  // ---- למלא לפי המערכת. דוגמה: ----
  // השם הוא השם של הטבלה במסד, <parent>_files, כמו ב-files-table.sql
  clients_files: {
    parentTable: 'clients',
    parentColumn: 'client_id',
    access: 'private',
    uploadRoles: ['owner', 'assistant'],
    deleteRoles: ['owner'],
    maxBytes: 25 * 1024 * 1024,
    types: {
      'application/pdf': 'pdf',
      'image/jpeg': 'jpg',
      'image/png': 'png',
      'image/webp': 'webp',
    },
  },
}

/**
 * הגבול לכל הקבצים ב-R2 יחד. ‏R2 נותן 10GB בחודש בלי תשלום, מחייב את הכרטיס מעבר לזה, ולא עוצר לבד.
 * לכן המערכת עוצרת לפני: העלאה שתעבור את הגבול נחסמת, עם הסבר.
 * את הגבול היא בחרה, והוא נשמר ב-system_settings, בשורה files_limit_r2_bytes (storage-limit.sql).
 * משנים אותו שם, בלי קוד ובלי דיפלוי. הפונקציה קוראת אותו בכל העלאה.
 * אין שורה, או שהערך לא מספר? ברירת המחדל, 10GB (ג׳יגה = 1,000,000,000). אף פעם לא "בלי גבול".
 */
export const STORAGE_LIMIT_KEY = 'files_limit_r2_bytes'
export const DEFAULT_STORAGE_LIMIT_BYTES = 10_000_000_000

export async function storageLimitBytes(admin: SupabaseClient): Promise<number> {
  const { data, error } = await admin
    .from('system_settings')
    .select('value')
    .eq('key', STORAGE_LIMIT_KEY)
    .maybeSingle()
  if (error) throw new Error(`קריאת הגבול נכשלה: ${error.message}`)
  const value = typeof data?.value === 'string' && /^\d{1,18}$/.test(data.value) ? Number(data.value) : NaN
  return Number.isSafeInteger(value) ? value : DEFAULT_STORAGE_LIMIT_BYTES
}

/**
 * סוגים שמותר להציג בדפדפן (inline). כל סוג אחר יורד כקובץ, ולא נפתח כדף.
 * כך קובץ HTML או SVG שהועלה לא ירוץ כמו אתר.
 */
export const VIEWABLE_TYPES = new Set(['application/pdf', 'image/jpeg', 'image/png', 'image/webp'])

export function tableConfig(table: unknown): FileTableConfig & { table: string } {
  if (typeof table !== 'string' || !Object.hasOwn(FILE_TABLES, table)) {
    throw new HttpError(400, 'טבלת קבצים לא מוכרת')
  }
  return { ...FILE_TABLES[table], table }
}
