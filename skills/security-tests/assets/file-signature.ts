// יעד: app/src/file-signature.ts. בדרך R2, אותו קובץ גם ב-supabase/functions/_shared/file-signature.ts.
//
// האם תוכן הקובץ הוא באמת מהסוג שהוצהר. לכל סוג קובץ יש התחלה קבועה (PDF מתחיל ב-%PDF-), ומשווים אליה.
// ה-Bucket ו-file.type בודקים רק את הסוג שהוצהר, ואותו כל אחת יכולה לכתוב. כאן בודקים את התוכן.
//
// משתמשים בו פעמיים:
//   1. בהעלאה: checkFileContent(file, file.type). הסבר במסך, למי שבחרה קובץ לא נכון.
//   2. בפתיחה ובהורדה, אצל מי שפותחת: checkUrlContent או checkFileContent. כך גם קובץ שהועלה
//      ישירות דרך ה-API, בלי הטופס, לא נפתח.
// ועוד: safeFileName, כדי שקובץ לא יישמר במחשב בשם כמו חשבונית.pdf.exe.
//
// מה זה לא עושה: זו לא בדיקת וירוסים. קובץ PDF אמיתי עם תוכן זדוני עובר. וקובץ Office עם מאקרו נראה
// כמו כל קובץ Office. סוג שלא ברשימה כאן נדחה, ומוסיפים אותו לכאן במודע.
// בלי SVG ובלי HTML: שניהם יכולים להריץ קוד בדפדפן.

const HEAD_BYTES = 4096

const starts = (b: Uint8Array, sig: number[], at = 0) => b.length >= at + sig.length && sig.every((v, i) => b[at + i] === v)
const text = (b: Uint8Array, from = 0, to = b.length) => Array.from(b.subarray(from, to), (c) => String.fromCharCode(c)).join('')

const isZip = (b: Uint8Array) => starts(b, [0x50, 0x4b, 0x03, 0x04])
/** קובץ Office חדש הוא zip, ובתחילתו שם של אחד החלקים שלו. */
const isOffice = (b: Uint8Array) => isZip(b) && /\[Content_Types\]\.xml|_rels\/|docProps\/|word\/|xl\/|ppt\//.test(text(b))
const isOldOffice = (b: Uint8Array) => starts(b, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])
/** טקסט: בלי התחלה קבועה. לכן דוחים מה שברור שאינו טקסט, ומה שהדפדפן יכול להריץ. */
const isText = (b: Uint8Array) => {
  const utf16 = starts(b, [0xff, 0xfe]) || starts(b, [0xfe, 0xff])
  if (!utf16 && b.includes(0)) return false
  return !/^(MZ|\x7fELF|#!|%PDF-|PK\x03\x04)/.test(text(b, 0, 8)) && !/<(!doctype|html|script|svg|\?xml|iframe|body)/i.test(text(b).replace(/\0/g, ''))
}
const ftyp = (b: Uint8Array, brands: RegExp) => text(b, 4, 8) === 'ftyp' && brands.test(text(b, 8, 32))

const OFFICE = 'application/vnd.openxmlformats-officedocument.'
const TYPES: Record<string, { ext: string[]; is: (b: Uint8Array) => boolean }> = {
  'application/pdf': { ext: ['pdf'], is: (b) => /^(\xef\xbb\xbf)?\s{0,8}%PDF-/.test(text(b, 0, 20)) },
  'image/jpeg': { ext: ['jpg', 'jpeg'], is: (b) => starts(b, [0xff, 0xd8, 0xff]) },
  'image/png': { ext: ['png'], is: (b) => starts(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]) },
  'image/gif': { ext: ['gif'], is: (b) => /^GIF8[79]a/.test(text(b, 0, 6)) },
  'image/webp': { ext: ['webp'], is: (b) => text(b, 0, 4) === 'RIFF' && text(b, 8, 12) === 'WEBP' },
  'image/heic': { ext: ['heic', 'heif'], is: (b) => ftyp(b, /hei[cxs]|hev[cx]|mif1|msf1/) },
  'video/mp4': { ext: ['mp4', 'm4v'], is: (b) => ftyp(b, /isom|iso\d|mp4\d|avc1|M4V|dash/) },
  'audio/mpeg': { ext: ['mp3'], is: (b) => text(b, 0, 3) === 'ID3' || (b[0] === 0xff && (b[1] & 0xe6) === 0xe2) },
  [`${OFFICE}wordprocessingml.document`]: { ext: ['docx'], is: isOffice },
  [`${OFFICE}spreadsheetml.sheet`]: { ext: ['xlsx'], is: isOffice },
  [`${OFFICE}presentationml.presentation`]: { ext: ['pptx'], is: isOffice },
  'application/msword': { ext: ['doc'], is: isOldOffice },
  'application/vnd.ms-excel': { ext: ['xls'], is: isOldOffice },
  'application/zip': { ext: ['zip'], is: isZip },
  'text/plain': { ext: ['txt'], is: isText },
  'text/csv': { ext: ['csv'], is: isText },
}

const clean = (mime: string) => mime.split(';')[0].trim().toLowerCase()

/** האם הבתים הראשונים מתאימים לסוג. סוג שלא ברשימה: לא. */
export function matchesType(head: Uint8Array, mime: string): boolean {
  const type = clean(mime)
  return Object.hasOwn(TYPES, type) && head.length > 0 && TYPES[type].is(head.subarray(0, HEAD_BYTES))
}

const NOT_WHAT_IT_SAYS = 'התוכן של הקובץ לא מתאים לסוג שלו. אפשר לשמור אותו מחדש בתוכנה שיצרה אותו, ולהעלות שוב.'

/** לקובץ שכבר כאן: בהעלאה (file, file.type), ובהורדה (הקובץ שירד, הסוג מהשורה). null = תקין. */
export async function checkFileContent(file: Blob, mime: string): Promise<string | null> {
  const head = new Uint8Array(await file.slice(0, HEAD_BYTES).arrayBuffer())
  return matchesType(head, mime) ? null : NOT_WHAT_IT_SAYS
}

/**
 * לקובץ בקישור זמני, לפני שפותחים אותו: קוראים רק את ההתחלה, ומפסיקים. null = תקין. תקלה ברשת נזרקת.
 * בלי הכותרת Range: חלק מהדפדפנים שואלים עליה קודם את ה-Bucket (CORS), והוא לא מכיר אותה.
 */
export async function checkUrlContent(url: string, mime: string): Promise<string | null> {
  const res = await fetch(url, { cache: 'no-store' })
  if (!res.ok) throw new Error(`content check: ${res.status}`)
  // הסוג שהדפדפן יקבל חייב להיות הסוג שבשורה. octet-stream = יורד כקובץ, לא נפתח
  const served = clean(res.headers.get('content-type') ?? '')
  if (served && served !== 'application/octet-stream' && served !== clean(mime)) {
    await res.body?.cancel()
    return NOT_WHAT_IT_SAYS
  }
  const reader = res.body?.getReader()
  const head = new Uint8Array(HEAD_BYTES)
  let size = 0
  while (reader && size < HEAD_BYTES) {
    const { done, value } = await reader.read()
    if (done) break
    const part = value.subarray(0, HEAD_BYTES - size)
    head.set(part, size)
    size += part.length
  }
  await reader?.cancel().catch(() => undefined)
  return matchesType(head.subarray(0, size), mime) ? null : NOT_WHAT_IT_SAYS
}

/** שם בטוח לשמירה במחשב: בלי נתיב, בלי תווים נסתרים שהופכים את הכיוון, ועם הסיומת של הסוג האמיתי. */
export function safeFileName(name: string, mime: string): string {
  const exts = TYPES[clean(mime)]?.ext ?? ['bin']
  // eslint-disable-next-line no-control-regex
  let base = name.replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, '')
  base = base.replace(/^.*[/\\]/, '').replace(/[<>:"|?*]/g, '_').trim().replace(/^\.+|[. ]+$/g, '')
  const dot = base.toLowerCase().lastIndexOf('.')
  const ext = dot > 0 ? base.slice(dot + 1).toLowerCase() : ''
  const stem = (exts.includes(ext) ? base.slice(0, dot) : base).slice(0, 120).trim() || 'file'
  return `${stem}.${exts.includes(ext) ? ext : exts[0]}`
}
