// אילו קבצים המערכת שומרת ב-R2, ומי רשאית לעשות מה. המקור: "מה שומרים איפה.md" והתכנון.
// תבנית מהקורס: Claude מעתיק ל-supabase/functions/_shared/files-config.ts וממלא.
//
// כל שורה כאן = טבלת קבצים אחת (files-table.sql), ששייכת לטבלה אחת במערכת.
// התפקידים הם אותם תפקידים של has_role, מהסקיל permissions.
import { HttpError } from './http.ts'

export type FileTableConfig = {
  /** הטבלה שהקבצים שייכים לה, למשל 'clients'. */
  parentTable: string
  /** העמודה בטבלת הקבצים, למשל 'client_id'. */
  parentColumn: string
  /** 'private' = דלי פרטי, נפתח רק בקישור זמני. 'public' = דלי ציבורי, כתובת קבועה. */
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
 * סף החסימה: 9.5GB. ‏R2 נותן 10GB בחודש בלי תשלום, ומעבר לזה מחייב את הכרטיס.
 * הוא לא עוצר לבד. לכן המערכת עוצרת לפני: העלאה שתעבור את הסף נחסמת, עם הסבר.
 */
export const STORAGE_BLOCK_BYTES = 10_200_547_328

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
