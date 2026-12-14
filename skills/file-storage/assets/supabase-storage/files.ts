// קבצים ב-Supabase Storage: העלאה, רשימה, פתיחה ומחיקה.
// תבנית. Claude מעתיק ל-app/src/files.ts וממלא את הקבועים לפי הטבלה וה-Bucket שנבנו
// (files-table-and-bucket.sql). את החיבור ל-Supabase מייבאים מהקובץ הקיים, ולא יוצרים לקוח שני.
//
// מה מגן על הקבצים: הכללים במסד וב-Bucket. הקוד כאן רק הולך אחריהם.
//   העלאה  = הקובץ ל-Bucket, ואז השורה בטבלה. השורה נכשלה? הקובץ נמחק, כדי שלא יישאר קובץ בלי שורה.
//   פתיחה  = קישור זמני ל-60 שניות (createSignedUrl), רק למי שרואה את השורה.
//   הורדה  = הקובץ עצמו דרך החיבור שלה (download), באותו כלל קריאה, ונשמר בשם המקורי.
//   מחיקה  = קודם הקובץ, ואז השורה. כך לא נשאר ב-Bucket קובץ שאף שורה לא מצביעה עליו.
//
// כל כישלון נזרק כ-FileError: הודעה בעברית למסך, ובתוך detail מה שהמסד או ה-Bucket ענו.
// יש במערכת יומן שגיאות (הסקיל logs-and-errors)? המסך רושם את detail ביומן, ומציג רק את ההודעה.

import { supabase } from './lib/supabase'

// ---- למלא לפי המערכת ----------------------------------------------------------------
const BUCKET = '<bucket>' // למשל 'client-files'
const TABLE = '<parent>_files' // למשל 'clients_files'
const PARENT_TABLE = '<parent>' // למשל 'clients'
const PARENT_COLUMN = '<parent_id>' // למשל 'client_id'
const MAX_BYTES = 10 * 1024 * 1024 // כמו file_size_limit של ה-Bucket
// הסוגים המותרים, וסיומת לכל אחד. כמו allowed_mime_types של ה-Bucket.
const EXT_BY_TYPE: Record<string, string> = {
  'application/pdf': 'pdf',
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
}
// --------------------------------------------------------------------------------------

/** כמה שניות הקישור לקובץ פרטי עובד. אחרי זה הוא פג, וצריך ללחוץ שוב. */
const LINK_SECONDS = 60

export type StoredFile = {
  id: string
  storage_key: string
  original_name: string
  mime_type: string
  byte_size: number
  created_at: string
}

/** הודעה בעברית למסך. detail: מה שהמסד או ה-Bucket ענו, ליומן השגיאות. בבדיקה לפני העלאה אין detail. */
export class FileError extends Error {
  readonly detail?: unknown
  constructor(message: string, detail?: unknown) {
    super(message)
    this.name = 'FileError'
    this.detail = detail
  }
}

/** הודעה למסך לפי מה שהמסד או ה-Bucket ענו. הפרטים עצמם לא מוצגים למשתמשת. */
function messageFor(error: { message?: string; statusCode?: string | number; code?: string } | null): string {
  const text = `${error?.message ?? ''} ${error?.statusCode ?? ''} ${error?.code ?? ''}`
  // הגבול לכל הקבצים יחד (storage-limit.sql): השורה נדחתה, והקובץ שעלה נמחק
  if (/files_storage_limit_reached/.test(text)) {
    return 'שטח הקבצים הגיע לגבול שנקבע. צריך לפנות מקום, או להגדיל את הגבול, לפני שמעלים עוד קבצים.'
  }
  if (/row-level security|42501|403|Unauthorized/i.test(text)) return 'אין לך הרשאה לפעולה הזו.'
  if (/mime|415|not supported/i.test(text)) return 'סוג הקובץ לא נתמך.'
  if (/size|413|too large/i.test(text)) return 'הקובץ גדול מדי.'
  if (/failed to fetch|network/i.test(text)) return 'אין חיבור כרגע. נסי שוב בעוד רגע.'
  return 'הפעולה לא הצליחה. נסי שוב בעוד רגע.'
}

/** בדיקה לפני ההעלאה, כדי להסביר במסך. ה-Bucket בודק שוב בעצמו. */
export function checkFile(file: File): string | null {
  if (!EXT_BY_TYPE[file.type]) {
    return `סוג הקובץ לא נתמך. אפשר להעלות: ${Object.values(EXT_BY_TYPE).join(', ').toUpperCase()}.`
  }
  if (file.size > MAX_BYTES) return `הקובץ גדול מדי. הגודל המרבי הוא ${Math.round(MAX_BYTES / 1024 / 1024)}MB.`
  if (file.size === 0) return 'הקובץ ריק.'
  return null
}

/** הקבצים של שורה אחת, החדש קודם. רק מה שהמסד מרשה לה לראות. */
export async function listFiles(parentId: string | number): Promise<StoredFile[]> {
  const { data, error } = await supabase
    .from(TABLE)
    .select('id, storage_key, original_name, mime_type, byte_size, created_at')
    .eq(PARENT_COLUMN, parentId)
    .order('created_at', { ascending: false })
  if (error) throw new FileError(messageFor(error), error)
  return (data ?? []) as StoredFile[]
}

/** העלאה: הקובץ ל-Bucket, ואז השורה. מחזיר את השורה החדשה. */
export async function uploadFile(parentId: string | number, file: File): Promise<StoredFile> {
  const problem = checkFile(file)
  if (problem) throw new FileError(problem)

  const id = crypto.randomUUID()
  // המפתח בלי השם המקורי: Supabase Storage לא מקבל עברית במפתח, והשם נשמר בשורה.
  const key = `${PARENT_TABLE}/${parentId}/${id}.${EXT_BY_TYPE[file.type]}`

  const up = await supabase.storage.from(BUCKET).upload(key, file, {
    contentType: file.type,
    upsert: false,
    cacheControl: '3600',
  })
  if (up.error) throw new FileError(messageFor(up.error), up.error)

  const { data, error } = await supabase
    .from(TABLE)
    .insert({
      id,
      [PARENT_COLUMN]: parentId,
      storage_key: key,
      original_name: file.name.trim() || `file.${EXT_BY_TYPE[file.type]}`,
      mime_type: file.type,
      byte_size: file.size,
    })
    .select('id, storage_key, original_name, mime_type, byte_size, created_at')
    .single()
  if (error || !data) {
    // אין שורה: הקובץ לא נשאר ב-Bucket. (כלל המחיקה ב-Bucket מרשה לה למחוק קובץ שהעלתה ואין לו שורה.)
    await supabase.storage.from(BUCKET).remove([key])
    throw new FileError(messageFor(error), error ?? 'no row returned')
  }
  return data as StoredFile
}

/**
 * פתיחה בלשונית חדשה (צפייה), או הורדה עם השם המקורי.
 * ⚠️ קוראים לה ישר מהלחיצה, לפני כל await אחר: את הלשונית פותחים מיד, אחרת הדפדפן חוסם אותה.
 */
export async function openFile(file: StoredFile, mode: 'view' | 'download' = 'view'): Promise<void> {
  if (mode === 'download') return downloadFile(file)
  const tab = window.open('', '_blank')
  try {
    const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(file.storage_key, LINK_SECONDS)
    if (error || !data?.signedUrl) throw new FileError(messageFor(error), error ?? 'no signed url')
    if (tab) {
      tab.opener = null
      tab.location.href = data.signedUrl
    } else {
      window.location.assign(data.signedUrl)
    }
  } catch (e) {
    tab?.close()
    throw e instanceof FileError ? e : new FileError(messageFor(null), e)
  }
}

/**
 * הורדה עם השם המקורי. הקובץ יורד דרך החיבור שלה (אותו כלל קריאה), ונשמר בשם מהשורה.
 * לא בקישור עם download=<שם>: שם בעברית יצא שם מקודד, %D7%A7... (נבדק על הדמו, 8.12.2026).
 */
async function downloadFile(file: StoredFile): Promise<void> {
  const { data, error } = await supabase.storage.from(BUCKET).download(file.storage_key)
  if (error || !data) throw new FileError(messageFor(error), error ?? 'no data')
  const href = URL.createObjectURL(data)
  const a = document.createElement('a')
  a.href = href
  a.download = file.original_name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(href), 60_000)
}

/** מחיקה: קודם הקובץ, ואז השורה. הכללים במסד וב-Bucket קובעים מי מורשית. */
export async function deleteFile(file: StoredFile): Promise<void> {
  const removed = await supabase.storage.from(BUCKET).remove([file.storage_key])
  if (removed.error) throw new FileError(messageFor(removed.error), removed.error)
  // כשהכלל ב-Bucket לא מרשה, Supabase לא מחזיר שגיאה אלא רשימה ריקה.
  if (!removed.data || removed.data.length === 0) {
    throw new FileError('אין לך הרשאה למחוק את הקובץ הזה.', 'storage remove returned no objects')
  }

  const { data, error } = await supabase.from(TABLE).delete().eq('id', file.id).select('id')
  if (error) throw new FileError(messageFor(error), error)
  if (!data || data.length === 0) {
    throw new FileError('הקובץ נמחק מהאחסון, אבל השורה שלו נשארה. רענני את המסך.', 'row delete returned no rows')
  }
}

/** גודל קריא: 1.2MB, 340KB. */
export function humanSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)}MB`
  return `${Math.max(1, Math.round(bytes / 1024))}KB`
}
