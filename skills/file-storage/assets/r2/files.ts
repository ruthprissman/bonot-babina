// קבצים ב-R2: העלאה, רשימה, פתיחה ומחיקה, דרך הפונקציות בשרת.
// תבנית. Claude מעתיק ל-app/src/files.ts וממלא את הקבועים לפי files-config.ts.
// את החיבור ל-Supabase מייבאים מהקובץ הקיים, ולא יוצרים לקוח שני.
//
// ⚠️ אין כאן שום מפתח של R2. הדפדפן מקבל רק קישורים חתומים לזמן קצר, מהפונקציות.
//   העלאה  = files-upload-url (קישור ל-10 דקות) → הקובץ ישר ל-R2 → files-finalize.
//   פתיחה  = files-download-url (קישור ל-5 דקות), רק למי שרואה את השורה.
//   מחיקה  = files-delete: קודם R2, ואז השורה.
//
// כל כישלון נזרק כ-FileError: הודעה בעברית למסך, ובתוך detail מה שהשרת, המסד או R2 ענו.
// יש במערכת יומן שגיאות (הסקיל logs-and-errors)? המסך רושם את detail ביומן, ומציג רק את ההודעה.

import { supabase } from './lib/supabase'

// ---- למלא לפי המערכת (אותם ערכים כמו ב-files-config.ts) ---------------------------
const TABLE = '<parent>_files' // השם ב-FILE_TABLES, למשל 'clients_files'
const PARENT_COLUMN = '<parent_id>' // למשל 'client_id'
const ACCESS: 'private' | 'public' = 'private'
const MAX_BYTES = 25 * 1024 * 1024
const EXT_BY_TYPE: Record<string, string> = {
  'application/pdf': 'pdf',
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
}
// רק ל-Bucket ציבורי: הכתובת הקבועה שלו (דומיין משלה, ולבדיקות בלבד r2.dev). זה לא סוד.
const PUBLIC_BASE_URL = (import.meta.env.VITE_FILES_PUBLIC_URL ?? '').replace(/\/+$/, '')
// --------------------------------------------------------------------------------------

export type StoredFile = {
  id: string
  storage_key: string
  original_name: string
  mime_type: string
  byte_size: number
  created_at: string
}

/** הודעה בעברית למסך. detail: מה שהשרת, המסד או R2 ענו, ליומן השגיאות. בבדיקה לפני העלאה אין detail. */
export class FileError extends Error {
  readonly detail?: unknown
  constructor(message: string, detail?: unknown) {
    super(message)
    this.name = 'FileError'
    this.detail = detail
  }
}

const GENERIC = 'הפעולה לא הצליחה. נסי שוב בעוד רגע.'

/** קריאה לפונקציה בשרת. ההודעה שהפונקציה כתבה (בעברית) עוברת למסך. */
async function call<T>(name: string, body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke(name, { body })
  if (error) {
    let message = GENERIC
    const context = (error as { context?: unknown }).context
    if (context instanceof Response) {
      try {
        const parsed = await context.json()
        if (typeof parsed?.error === 'string') message = parsed.error
      } catch {
        // התשובה לא הייתה JSON. נשארים עם ההודעה הכללית.
      }
    }
    throw new FileError(message, error)
  }
  return data as T
}

/** בדיקה לפני ההעלאה, כדי להסביר במסך. הפונקציה בשרת בודקת שוב בעצמה. */
export function checkFile(file: File): string | null {
  if (!EXT_BY_TYPE[file.type]) {
    return `סוג הקובץ לא נתמך. אפשר להעלות: ${Object.values(EXT_BY_TYPE).join(', ').toUpperCase()}.`
  }
  if (file.size > MAX_BYTES) return `הקובץ גדול מדי. הגודל המרבי הוא ${Math.round(MAX_BYTES / 1024 / 1024)}MB.`
  if (file.size === 0) return 'הקובץ ריק.'
  return null
}

const COLUMNS = 'id, storage_key, original_name, mime_type, byte_size, created_at'

/** הקבצים של שורה אחת, החדש קודם. רק מה שהמסד מרשה לה לראות, ורק מה שהעלאתו הושלמה. */
export async function listFiles(parentId: string | number): Promise<StoredFile[]> {
  const { data, error } = await supabase
    .from(TABLE)
    .select(COLUMNS)
    .eq(PARENT_COLUMN, parentId)
    .not('finalized_at', 'is', null)
    .order('created_at', { ascending: false })
  if (error) throw new FileError(GENERIC, error)
  return (data ?? []) as StoredFile[]
}

/** שליחת הקובץ ל-R2 בקישור החתום, עם התקדמות. */
function putFile(url: string, file: File, onProgress?: (percent: number) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('PUT', url)
    xhr.setRequestHeader('Content-Type', file.type)
    xhr.timeout = 10 * 60 * 1000
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && onProgress) onProgress(Math.round((e.loaded / e.total) * 100))
    }
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error(`PUT ${xhr.status}`)))
    // ⚠️ שגיאת רשת כאן היא בדרך כלל CORS של ה-Bucket, ולא החיבור שלה. ראו "כשמשהו נכשל" בסקיל.
    xhr.onerror = () => reject(new Error('PUT network error'))
    xhr.ontimeout = () => reject(new Error('PUT timeout'))
    xhr.send(file)
  })
}

/** העלאה: קישור מהשרת, הקובץ ישר ל-R2, ואישור. מחזיר את השורה החדשה. */
export async function uploadFile(
  parentId: string | number,
  file: File,
  onProgress?: (percent: number) => void,
): Promise<StoredFile> {
  const problem = checkFile(file)
  if (problem) throw new FileError(problem)

  const { fileId, uploadUrl } = await call<{ fileId: string; uploadUrl: string }>('files-upload-url', {
    table: TABLE,
    parentId,
    filename: file.name,
    mimeType: file.type,
    byteSize: file.size,
  })

  try {
    await putFile(uploadUrl, file, onProgress)
  } catch (e) {
    // האישור רואה שהקובץ לא הגיע, ומוחק את השורה שנפתחה. התשובה שלו לא חשובה כאן.
    await call('files-finalize', { table: TABLE, fileId }).catch(() => undefined)
    throw new FileError('ההעלאה לא הצליחה. נסי שוב בעוד רגע.', e)
  }

  await call('files-finalize', { table: TABLE, fileId })

  const { data, error } = await supabase.from(TABLE).select(COLUMNS).eq('id', fileId).single()
  if (error || !data) throw new FileError(GENERIC, error ?? 'no row returned')
  return data as StoredFile
}

/** הכתובת הקבועה של קובץ ב-Bucket ציבורי. */
export function publicUrl(file: StoredFile): string {
  return `${PUBLIC_BASE_URL}/${file.storage_key.split('/').map(encodeURIComponent).join('/')}`
}

/**
 * פתיחה בלשונית חדשה (צפייה), או הורדה עם השם המקורי.
 * ⚠️ קוראים לה ישר מהלחיצה, לפני כל await אחר: את הלשונית פותחים מיד, אחרת הדפדפן חוסם אותה.
 */
export async function openFile(file: StoredFile, mode: 'view' | 'download' = 'view'): Promise<void> {
  if (ACCESS === 'public') {
    const publicTab = window.open('', '_blank')
    if (publicTab) {
      publicTab.opener = null
      publicTab.location.href = publicUrl(file)
    } else {
      window.location.assign(publicUrl(file))
    }
    return
  }
  const tab = mode === 'view' ? window.open('', '_blank') : null
  try {
    const { url } = await call<{ url: string }>('files-download-url', {
      table: TABLE,
      fileId: file.id,
      disposition: mode === 'view' ? 'inline' : 'attachment',
    })
    if (tab) {
      tab.opener = null
      tab.location.href = url
    } else {
      window.location.assign(url)
    }
  } catch (e) {
    tab?.close()
    throw e instanceof FileError ? e : new FileError(GENERIC, e)
  }
}

/** מחיקה. הפונקציה בשרת בודקת מי מורשית, ומוחקת קודם ב-R2 ואז את השורה. */
export async function deleteFile(file: StoredFile): Promise<void> {
  await call('files-delete', { table: TABLE, fileId: file.id })
}

/** גודל קריא: 1.2MB, 340KB. */
export function humanSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)}MB`
  return `${Math.max(1, Math.round(bytes / 1024))}KB`
}
