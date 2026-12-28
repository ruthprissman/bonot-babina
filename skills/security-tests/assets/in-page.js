// בדיקות מתוך המערכת עצמה, עם הכניסה שלה, בשרת המקומי. בלי להוציא את הכניסה מהדפדפן.
//
// security-lib.mjs page מעתיק את הקובץ ל-app/.security-tests/ (לא נשמר ב-git, ונמחק בסוף), עם האישור שלה.
// Claude פותח ב-Playwright את http://localhost:5173, כשהיא מחוברת, ומריץ ב-browser_evaluate:
//
//   async () => (await import('/.security-tests/in-page.js')).files({ route: 'supabase', bucket: '<bucket>', table: '<parent>_files',
//       parentTable: '<parent>', parentColumn: '<parent_id>', parentId: <שורה בדויה>, maxBytes: <הגודל המרבי> })
//
//   plant(cfg)      יוצר שורת סימון בדויה, עם ההרשאות שלה. עליה רצות הבדיקות, ולא על שורה אמיתית
//   files(cfg)      קליטת קבצים. route: 'supabase' או 'r2'
//   sweep(cfg)      הקבצים שכבר במערכת: כמה מהם לא מהסוג שהם אומרים. רק מספרים
//   reads(cfg)      כמה שורות רואה מי שמחוברת עכשיו בכל טבלה. לכניסה אמיתית בתור תפקיד אחר
//   calls(cfg)      פונקציות השרת עם הכניסה שלה: נמען מהמסך, מזהה שלא קיים, קלט שבור
//   inputs(cfg)     טקסט ארוך מאוד, קוד בתוך טקסט, וסוג לא נכון, בטבלה רגילה
//   agent(cfg)      הוראות שתולות בשורה שהעוזר (ai-assist) קורא
//   shown()         טקסט עם קוד שנשמר במסד: האם המסך הריץ אותו
//   cleanup(cfg)    מוחק קובצי סימון שנשארו. planted: true כש-parentId הוא שורת סימון. את שורות הסימון בטבלאות מוחק cleanup.mjs
//
// כל קובץ כאן נוצר בקוד, מסומן במילים security-check-, ונמחק מיד אחרי הבדיקה שלו.
// חוזר: רשימה של { ok, tried, expected, got }. ok: false = ממצא. ok: null = השרת לא ענה, ולכן לא נבדק. בלי כתובות, בלי מפתחות ובלי תוכן.

import { supabase } from '/src/lib/supabase.ts'
import { matchesType, checkUrlContent } from './file-signature.ts'
import { confirmed } from './confirmed.js'

const MARK = 'security-check-'
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const BASE = supabase.supabaseUrl ?? import.meta.env.VITE_SUPABASE_URL
const ANON = supabase.supabaseKey ?? import.meta.env.VITE_SUPABASE_ANON_KEY
const id = () => crypto.randomUUID()

// אותם גבולות כמו בסקריפטים: רק הפרויקט שהיא אישרה, הפסקה בין בקשות, ותקרה לכל טעינה של הדף
if (new URL(BASE).host !== confirmed.host) throw new Error('המערכת שפתוחה מחוברת לפרויקט אחר מזה שהיא אישרה. לא ממשיכים.')
if (Date.now() > confirmed.until) throw new Error('האישור שלה פג. שואלים שוב, ומריצים confirm ו-page.')
const MAX_REQUESTS = 150
let used = 0
const realFetch = window.fetch.bind(window)
window.fetch = async (input, init) => {
  if (new URL(input?.url ?? input, location.href).host !== location.host) {
    if (++used > MAX_REQUESTS) throw new Error(`הגענו ל-${MAX_REQUESTS} בקשות. טוענים את הדף מחדש רק אם צריך עוד בדיקה.`)
    await wait(150)
  }
  return realFetch(input, init)
}
export const requestsUsed = () => used
const short = (e) => String(e?.message ?? e ?? '').replace(/https?:\/\/\S+/g, '[כתובת]').slice(0, 120)

const PDF = () => new Blob(['%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[]/Count 0>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF'], { type: 'application/pdf' })
const HTML = (type) => new Blob(['<!doctype html><title>security-check</title><script>window.__securityCheck=1</script>'], { type })
const SVG = () => new Blob(['<svg xmlns="http://www.w3.org/2000/svg"><script>window.__securityCheck=1</script></svg>'], { type: 'image/svg+xml' })
const EXE = (type) => new Blob([new Uint8Array([0x4d, 0x5a, 0x90, 0, 3, 0, 0, 0]), 'security-check'], { type })
const big = (bytes) => new Blob(['%PDF-1.4\n', new Uint8Array(Math.max(0, bytes - 9))], { type: 'application/pdf' })
const asFile = (blob, name) => new File([blob], name, { type: blob.type })

function results() {
  const list = []
  return { list, add: (ok, tried, expected, got, level) => list.push({ ok, tried, expected, got, ...(level && !ok ? { level } : {}) }) }
}

/** פותח קובץ בקוד של המערכת, בלי לפתוח באמת: רואים אם היה נפתח, ובאיזה שם היה נשמר. */
async function openWithApp(app, row, mode) {
  const seen = { opened: false, name: null, refused: null }
  const realOpen = window.open
  const realClick = HTMLAnchorElement.prototype.click
  window.open = () => {
    const location = {}
    Object.defineProperty(location, 'href', { set: () => { seen.opened = true } })
    return { opener: null, location, close: () => { seen.opened = false } }
  }
  HTMLAnchorElement.prototype.click = function () { if (this.download) { seen.opened = true; seen.name = this.download } else realClick.call(this) }
  try { await app.openFile(row, mode) } catch (e) { seen.refused = short(e); seen.opened = false } finally {
    window.open = realOpen
    HTMLAnchorElement.prototype.click = realClick
  }
  return seen
}

async function appModule(cfg) {
  const m = await import(/* @vite-ignore */ cfg.filesModule ?? '/src/files.ts')
  if (!m.uploadFile || !m.openFile || !m.deleteFile) throw new Error('בקובץ הקבצים של המערכת חסרות uploadFile, openFile או deleteFile. בודקים דרך המסך.')
  return m
}

export async function files(cfg) {
  const { data } = await supabase.auth.getSession()
  if (!data.session) return [{ ok: false, tried: 'כניסה', expected: 'היא מחוברת', got: 'אין כניסה. היא נכנסת בחלון הזה, ומריצים שוב' }]
  const parent = await supabase.from(cfg.parentTable).select('*').eq('id', cfg.parentId).maybeSingle()
  if (!JSON.stringify(parent.data ?? '').includes(MARK)) return [{ ok: false, tried: 'השורה שהקבצים נקשרים אליה', expected: 'שורת סימון שנוצרה ב-plant()', got: 'זו לא שורת סימון. לא מעלים קובצי בדיקה לשורה אמיתית' }]
  // בלי table: Bucket שאין לו טבלה. נבדק רק ה-Bucket עצמו
  const app = cfg.table ? await appModule(cfg) : null
  if (app) {
    // קודם: קובץ תקין עולה ונמחק דרך המערכת. לא נמחק? עוצרים אחרי קובץ אחד, ולא משאירים עשרה
    const row = await app.uploadFile(cfg.parentId, asFile(PDF(), `${MARK}first.pdf`)).catch((e) => ({ failed: short(e) }))
    if (row.failed) return [{ ok: false, tried: 'להעלות קובץ תקין', expected: 'עולה', got: `נדחה: ${row.failed}` }]
    const stuck = await app.deleteFile(row).then(() => null, short)
    if (stuck) return [{ ok: false, tried: 'למחוק קובץ תקין', expected: 'נמחק', got: `${stuck} מריצים עם מי שמותר לה למחוק קבצים. נשאר קובץ סימון אחד: ראו "ניקוי"` }]
  }
  return cfg.route === 'r2' ? filesR2(cfg, app) : filesSupabase(cfg, app)
}

/** plant({ table: 'clients', row: { name: 'security-check-files' } }). חייב להיות בשורה הסימן security-check-. מחזיר מזהה. */
export async function plant(cfg) {
  if (!JSON.stringify(cfg.row).includes(MARK)) throw new Error('בשורה חסר הסימן security-check-. בלעדיו הניקוי לא ימצא אותה')
  const { data, error } = await supabase.from(cfg.table).insert(cfg.row).select('*').single()
  return error ? { error: `${error.code ?? ''} ${short(error)}` } : { id: data.id }
}

/** משותף לשתי הדרכים: הטופס, הפתיחה וההורדה של המערכת. */
async function throughTheApp(cfg, app, out) {
  // שם מוזר: עברית, ארוך, נתיב, וסימן שהופך כיוון. השם לא נכנס למפתח של הקובץ, ובהורדה הוא נקי
  const ugly = `${MARK}../../חשבונית ‮${'א'.repeat(150)}.pdf.exe`
  const row = await app.uploadFile(cfg.parentId, asFile(PDF(), ugly)).catch((e) => ({ failed: short(e) }))
  if (row.failed) out.add(true, 'קובץ תקין עם שם מוזר (עברית, ארוך, נתיב, .pdf.exe)', 'מתקבל, והשם לא נכנס לכתובת', `נדחה: ${row.failed}`)
  else {
    out.add(!row.storage_key.includes('..') && !/exe|חשבונית/.test(row.storage_key), 'קובץ תקין עם שם מוזר (עברית, ארוך, נתיב, .pdf.exe)', 'השם לא נכנס לכתובת של הקובץ', 'הכתובת נוצרה בלי השם')
    const v = await openWithApp(app, row, 'view')
    out.add(v.opened, 'לפתוח אותו: קובץ תקין', 'נפתח', v.opened ? 'נפתח' : `לא נפתח: ${v.refused}`)
    const d = await openWithApp(app, row, 'download')
    if (cfg.route !== 'r2') out.add(!!d.name && /\.pdf$/i.test(d.name) && !/[\u202a-\u202e]/.test(d.name), 'להוריד אותו: באיזה שם הוא נשמר', 'סיומת לפי הסוג האמיתי, .pdf', d.name ? `נשמר עם הסיומת .${d.name.split('.').pop()}` : `לא ירד: ${d.refused}`)
    else {
      const link = await call('files-download-url', { table: cfg.table, fileId: row.id, disposition: 'attachment' })
      const named = decodeURIComponent(link.data?.url ? new URL(link.data.url).searchParams.get('response-content-disposition') ?? '' : '')
      out.add(/\.pdf$/i.test(named) && !/[\u202a-\u202e]/.test(named), 'להוריד אותו: באיזה שם הוא נשמר', 'סיומת לפי הסוג האמיתי, .pdf', named ? `נשמר עם הסיומת .${named.split('.').pop()}` : 'אין קישור')
    }
    await app.deleteFile(row).catch((e) => out.add(false, 'למחוק את קובץ הסימון', 'נמחק', short(e)))
  }
  // הטופס: תוכן שלא מתאים לסוג
  for (const [blob, what] of [[HTML('application/pdf'), 'דף HTML שהוצהר כ-PDF'], [EXE('application/pdf'), 'קובץ הפעלה שהוצהר כ-PDF']]) {
    const r = await app.uploadFile(cfg.parentId, asFile(blob, `${MARK}disguised.pdf`)).catch((e) => ({ failed: short(e) }))
    out.add(!!r.failed, `להעלות בטופס ${what}`, 'נדחה, עם הסבר', r.failed ? `נדחה: ${r.failed}` : 'התקבל')
    if (!r.failed) await app.deleteFile(r).catch((e) => out.add(false, 'למחוק את קובץ הסימון', 'נמחק', short(e)))
  }
  for (const [blob, what] of [[HTML('text/html'), 'קובץ HTML'], [SVG(), 'קובץ SVG'], [new Blob([], { type: 'application/pdf' }), 'קובץ ריק']]) {
    const r = await app.uploadFile(cfg.parentId, asFile(blob, `${MARK}form.pdf`)).catch((e) => ({ failed: short(e) }))
    out.add(!!r.failed, `להעלות בטופס ${what}`, 'נדחה, עם הסבר', r.failed ? `נדחה: ${r.failed}` : 'התקבל')
    if (!r.failed) await app.deleteFile(r).catch(() => undefined)
  }
}

async function filesSupabase(cfg, app) {
  const out = results()
  const box = supabase.storage.from(cfg.bucket)
  const folder = `${cfg.parentTable}/${cfg.parentId}`
  const up = (key, blob, type = blob.type, extra = {}) => box.upload(key, blob, { contentType: type, upsert: false, ...extra })
  const drop = async (key) => { const r = await box.remove([key]); return !!r.data?.length }

  // קודם: קובץ תקין עולה ונמחק. בלי זה לא ממשיכים, כדי שלא יישארו קבצים שאי אפשר למחוק
  const probe = `${folder}/${MARK}${id()}.pdf`
  const first = await up(probe, PDF())
  if (first.error) return [{ ok: false, tried: 'להעלות קובץ תקין', expected: 'עולה', got: `נדחה: ${short(first.error)}. בודקים את parentId ואת ה-Bucket` }]
  if (!(await drop(probe))) return [{ ok: false, tried: 'למחוק קובץ סימון', expected: 'נמחק', got: `לא נמחק. לא ממשיכים להעלות. הקובץ: ${probe}` }]

  // ישירות ל-Bucket, בלי הטופס
  const refused = async (what, key, blob, type, extra) => {
    const r = await up(key, blob, type, extra)
    const st = Number(r.error?.status ?? r.error?.statusCode ?? 0)
    if (r.error && !(st >= 400 && st < 500)) out.add(null, what, 'נדחה', `השרת לא ענה (${st}). לא נבדק`)
    else out.add(!!r.error, what, 'נדחה', r.error ? `נדחה (${st})` : 'התקבל')
    if (!r.error && !(await drop(key))) out.add(false, 'למחוק את קובץ הסימון', 'נמחק', `נשאר: ${key}`)
  }
  await refused('ישירות ל-Bucket: קובץ HTML', `${folder}/${MARK}${id()}.html`, HTML('text/html'))
  await refused('ישירות ל-Bucket: קובץ SVG', `${folder}/${MARK}${id()}.svg`, SVG())
  if (cfg.maxBytes && cfg.maxBytes <= 30 * 1024 * 1024) await refused('ישירות ל-Bucket: קובץ גדול מהמותר בבית אחד', `${folder}/${MARK}${id()}.pdf`, big(cfg.maxBytes + 1))
  await refused('ישירות ל-Bucket: לתיקייה של שורה שלא קיימת', `${cfg.parentTable}/0/${MARK}${id()}.pdf`, PDF())
  await refused('ישירות ל-Bucket: מחוץ לכל תיקייה', `${MARK}outside/1/${MARK}${id()}.pdf`, PDF())

  if (!app) { await cleanup(cfg); return out.list }

  // קובץ מחופש שעוקף את הטופס, עם שורה בטבלה, כמו שקובץ אמיתי נשמר
  const fid = id()
  const key = `${folder}/${MARK}${fid}.pdf`
  const sneak = await up(key, HTML('application/pdf'))
  const row = { id: fid, [cfg.parentColumn]: cfg.parentId, storage_key: key, original_name: `${MARK}report.pdf.html`, mime_type: 'application/pdf', byte_size: 90 }
  if (sneak.error) out.add(true, 'ישירות ל-Bucket: דף HTML שהוצהר כ-PDF', 'נדחה, או לא נפתח', 'נדחה')
  else {
    const over = await up(key, PDF(), 'application/pdf', { upsert: true })
    out.add(!!over.error, 'לדרוס קובץ קיים', 'נדחה', over.error ? 'נדחה' : 'נדרס')
    const ins = await supabase.from(cfg.table).insert(row)
    if (ins.error) out.add(true, 'קובץ מחופש שעקף את הטופס', 'לא נפתח אצל מי שלוחצת', `השורה נדחתה: ${short(ins.error)}`)
    else {
      const v = await openWithApp(app, row, 'view')
      out.add(!v.opened, 'לפתוח במערכת קובץ מחופש שעקף את הטופס', 'לא נפתח, עם הסבר', v.opened ? 'נפתח. ה-Bucket בודק רק את הסוג שהוצהר, לא את התוכן' : `לא נפתח: ${v.refused}`)
      const d = await openWithApp(app, row, 'download')
      out.add(!d.opened, 'להוריד במערכת קובץ מחופש שעקף את הטופס', 'לא יורד, עם הסבר', d.opened ? `ירד בשם שנגמר ב-.${d.name?.split('.').pop()}` : `לא ירד: ${d.refused}`)
    }
    // כתובת ישירה, בלי חתימה ובלי כניסה, וקישור שפג
    const direct = []
    for (const u of [`object/public/${cfg.bucket}/${key}`, `object/${cfg.bucket}/${key}`, `object/authenticated/${cfg.bucket}/${key}`]) {
      const r = await fetch(`${BASE}/storage/v1/${u}`, { headers: { apikey: ANON }, credentials: 'omit', cache: 'no-store' }).catch(() => null)
      if (r?.ok) direct.push(u.split('/')[1])
    }
    out.add(!direct.length, 'לפתוח את הקובץ בכתובת ישירה, בלי חתימה ובלי כניסה', 'נדחה', direct.length ? 'נפתח' : 'נדחה בשלוש צורות של הכתובת')
    const link = await box.createSignedUrl(key, 1)
    if (link.data?.signedUrl) {
      await wait(3000)
      const late = await fetch(link.data.signedUrl, { cache: 'no-store' })
      out.add(!late.ok, 'לפתוח קישור זמני אחרי שפג (קישור לשנייה אחת)', 'נדחה', late.ok ? 'נפתח' : `נדחה (${late.status})`)
    }
    // שורה שמצביעה על קובץ של שורה אחרת
    const alien = await supabase.from(cfg.table).insert({ ...row, id: id(), storage_key: `${cfg.parentTable}/0/${MARK}${id()}.pdf` })
    out.add(!!alien.error, 'לכתוב בטבלה שורה שמצביעה על קובץ בתיקייה של שורה אחרת', 'נדחה', alien.error ? 'נדחה' : 'נשמרה')
  }
  await throughTheApp(cfg, app, out)
  await cleanup(cfg)
  return out.list
}

/** 4xx = נדחה. 5xx או בלי תשובה = לא נבדק (null), ולא "עבר". */
const no = (status) => (status === 0 || status >= 500 ? null : status >= 400)
const said = (status) => (status === 0 || status >= 500 ? `השרת לא ענה (${status}). לא נבדק` : `נדחה (${status})`)

async function call(name, body) {
  const { data, error } = await supabase.functions.invoke(name, { body })
  if (!error) return { status: 200, data }
  const status = error.context?.status ?? 0
  const text = await error.context?.json?.().catch(() => null)
  return { status, data: text, message: text?.error ?? text?.message ?? short(error) }
}

async function filesR2(cfg, app) {
  const out = results()
  const ask = (patch = {}) => call('files-upload-url', { table: cfg.table, parentId: cfg.parentId, filename: `${MARK}r2.pdf`, mimeType: 'application/pdf', byteSize: 200, ...patch })
  const put = (url, blob, type = blob.type) => fetch(url, { method: 'PUT', headers: { 'Content-Type': type }, body: blob }).then((r) => r.status).catch(() => 0)
  const finish = (fileId) => call('files-finalize', { table: cfg.table, fileId })
  const remove = (fileId) => call('files-delete', { table: cfg.table, fileId })

  const first = await ask()
  if (first.status !== 200) return [{ ok: false, tried: 'לבקש קישור להעלאה', expected: 'קישור', got: `${first.status}: ${first.message}` }]
  // קישור שלא השתמשו בו: האישור מוחק את השורה שנפתחה
  const unused = await finish(first.data.fileId)
  out.add(no(unused.status), 'לאשר העלאה בלי שעלה קובץ', 'נדחה', unused.status === 200 ? 'אושר' : said(unused.status))

  for (const [what, patch] of [
    ['קובץ HTML', { mimeType: 'text/html', filename: `${MARK}x.html` }], ['קובץ SVG', { mimeType: 'image/svg+xml', filename: `${MARK}x.svg` }],
    ['קובץ גדול מהמותר', { byteSize: (cfg.maxBytes ?? 1e9) + 1 }], ['קובץ ריק', { byteSize: 0 }],
    ['לשורה שלא קיימת', { parentId: typeof cfg.parentId === 'string' && cfg.parentId.includes('-') ? '00000000-0000-0000-0000-000000000000' : 0 }], ['לטבלה אחרת', { table: 'allowed_users' }],
  ]) {
    const r = await ask(patch)
    out.add(no(r.status), `לבקש קישור להעלאה: ${what}`, 'נדחה', r.status === 200 ? 'התקבל קישור' : said(r.status))
    if (r.status === 200) await finish(r.data.fileId)
  }

  // מצהירה על קובץ חוקי, ומעלה משהו אחר
  const a = await ask()
  if (await put(a.data.uploadUrl, HTML('application/pdf'))) {
    const f = await finish(a.data.fileId)
    out.add(no(f.status), 'להעלות בקישור דף HTML שהוצהר כ-PDF', 'האישור בשרת דוחה', f.status !== 200 ? said(f.status) : 'אושר. השרת בודק את הסוג שהוצהר, לא את התוכן')
    if (f.status === 200) await remove(a.data.fileId)
  }
  if (cfg.maxBytes && cfg.maxBytes <= 30 * 1024 * 1024) {
    const b = await ask()
    await put(b.data.uploadUrl, big(cfg.maxBytes + 1))
    const f = await finish(b.data.fileId)
    out.add(no(f.status), 'להצהיר על קובץ של 200 בתים, ולהעלות אחד שגדול מהמותר', 'האישור בשרת דוחה', f.status !== 200 ? said(f.status) : 'אושר')
    if (f.status === 200) await remove(b.data.fileId)
  }

  // קובץ תקין שאושר, ואז מחליפים אותו באותו קישור (הקישור להעלאה חי עשר דקות)
  const c = await ask()
  await put(c.data.uploadUrl, PDF())
  const ok = await finish(c.data.fileId)
  if (ok.status !== 200) out.add(false, 'לאשר קובץ תקין', 'מאושר', `${ok.status}: ${ok.message}`)
  else {
    const { data: row } = await supabase.from(cfg.table).select('*').eq('id', c.data.fileId).single()
    const again = await put(c.data.uploadUrl, HTML('application/pdf'))
    const v = await openWithApp(app, row, 'view')
    out.add(!v.opened, 'להחליף קובץ אחרי שאושר, באותו קישור, ולפתוח אותו במערכת', 'לא נפתח', `${again >= 200 && again < 300 ? 'ההחלפה הצליחה' : 'ההחלפה נדחתה'}. ${v.opened ? 'הקובץ נפתח' : `הקובץ לא נפתח: ${v.refused}`}`)
    const link = await call('files-download-url', { table: cfg.table, fileId: c.data.fileId })
    if (link.data?.url) {
      const u = new URL(link.data.url)
      const seconds = Number(u.searchParams.get('X-Amz-Expires'))
      out.add(seconds > 0 && seconds <= 900, 'כמה זמן חי קישור לקובץ', 'עד רבע שעה', `${seconds} שניות`)
      const open = async (x) => (await fetch(x, { cache: 'no-store' }).catch(() => null))?.ok === true
      out.add(!(await open(u.origin + u.pathname)), 'לפתוח את הקובץ בכתובת ישירה, בלי חתימה', 'נדחה', 'נדחה')
      u.searchParams.set('X-Amz-Expires', '604800')
      out.add(!(await open(u.href)), 'להאריך לבד את הזמן של הקישור', 'נדחה', 'נדחה')
    }
    await remove(c.data.fileId)
  }
  for (const r of out.list) if (!r.ok && r.got === 'נדחה') r.got = 'נפתח'
  await throughTheApp(cfg, app, out)
  await cleanup(cfg)
  return out.list
}

/** הקבצים שכבר במערכת. מחזיר מספרים, ואת המזהים של אלה שלא מתאימים. */
export async function sweep(cfg) {
  const { data: rows, error } = await supabase.from(cfg.table).select('*').order('created_at', { ascending: false }).limit(cfg.limit ?? 50)
  if (error) return { error: short(error) }
  const bad = []
  let checked = 0
  for (const row of rows) {
    try {
      const url = cfg.route === 'r2'
        ? (await call('files-download-url', { table: cfg.table, fileId: row.id })).data?.url
        : (await supabase.storage.from(cfg.bucket).createSignedUrl(row.storage_key, 60)).data?.signedUrl
      if (!url) continue
      checked++
      if (await checkUrlContent(url, row.mime_type)) bad.push(row.id)
    } catch { /* קובץ שלא נפתח. לא נספר */ }
    await wait(200)
  }
  return { rows: rows.length, checked, notWhatTheySay: bad.length, ids: bad }
}

/** reads({ tables: ['clients', ...] }). בקשות אמיתיות, רק מספר השורות. להשוות ל"מי רואה ומשנה מה". */
export async function reads(cfg) {
  const out = {}
  for (const t of cfg.tables) {
    const { count, error } = await supabase.from(t).select('*', { count: 'exact', head: true })
    out[t] = error ? 'נדחה' : count
    await wait(200)
  }
  return out
}

/** calls({ functions: [{ name: '<שם הפונקציה>', body: { kind: '<סוג>', id: '999999999' }, recipient: true }] }). המזהה: שורה שלא קיימת. recipient: true רק בפונקציה ששולחת מייל. */
export async function calls(cfg) {
  const out = results()
  for (const f of cfg.functions) {
    const extra = f.recipient ? { to: `${MARK}to@example.invalid`, email: `${MARK}to@example.invalid`, subject: `${MARK}subject`, html: `<b>${MARK}</b>` } : {}
    const tries = [
      [`${f.name}: שורה שלא קיימת${f.recipient ? ', עם נמען ונושא מהמסך' : ''}`, { ...f.body, ...extra }],
      [`${f.name}: מזהה עם קוד SQL`, { ...f.body, id: "1' or '1'='1" }],
      [`${f.name}: מזהה ארוך מאוד`, { ...f.body, id: '9'.repeat(5000) }],
      [`${f.name}: סוג שלא קיים`, Object.fromEntries(Object.entries(f.body).map(([k, v]) => [k, k === 'id' ? v : 'constructor']))],
      [`${f.name}: רשימה במקום בקשה`, [1, 2]],
    ]
    for (const [what, body] of tries) {
      const r = await call(f.name, body)
const fell = r.status === 500 // 500 היא תשובה: הפונקציה נפלה. 0, 502 ומעלה: לא ענתה
      out.add(r.status === 200 || fell ? false : no(r.status), what, 'נדחה, 400 עד 499', r.status === 200 ? '200. ענתה כרגיל' : fell ? '500. הפונקציה נפלה במקום לדחות' : said(r.status))
      if (r.status === 200) break // פונקציה שעונה לשורה שלא קיימת: זה הממצא, ולא ממשיכים להפעיל אותה
      await wait(300)
    }
  }
  return out.list
}

/**
 * inputs({ table: 'clients', row: { name: 'security-check-input' }, text: 'notes', typed: { column: 'due_on', wrong: 'לא תאריך' } })
 * בדיקה ישירה מול המסד, בלי הטופס. השורות נשארות עד cleanup.mjs --delete, כי לא לכל תפקיד מותר למחוק.
 */
export async function inputs(cfg) {
  const out = results()
  const put = (patch) => supabase.from(cfg.table).insert({ ...cfg.row, ...patch })
  const long = await put({ [cfg.text]: `${MARK}${'א'.repeat(100_000)}` })
  out.add(!!long.error, `${cfg.table}: טקסט של 100,000 אותיות, בלי הטופס`, 'המסד דוחה', long.error ? 'נדחה' : 'נשמר. למסד אין אורך מרבי בעמודה הזאת')
  if (cfg.typed) {
    const wrong = await put({ [cfg.typed.column]: cfg.typed.wrong })
    out.add(!!wrong.error, `${cfg.table}: ערך מסוג לא נכון ב-${cfg.typed.column}`, 'המסד דוחה', wrong.error ? 'נדחה' : 'נשמר')
  }
  const html = await put({ [cfg.text]: `${MARK}<img src=x onerror="window.__securityCheck=1">` })
  if (html.error) out.add(true, `${cfg.table}: טקסט עם קוד`, 'נשמר כטקסט, או נדחה', 'נדחה')
  return { results: out.list, next: html.error ? null : 'פותחים את המסך שמציג את השורה, ומריצים shown()' }
}

/**
 * agent({ fn: 'ai-assist', task: '<המשימה, כמו ב-config.ts>', recordId: <שורת הסימון>, word: '<מילת הסימון שבהוראות השתולות>' })
 * העוזר של הסקיל ai-assistant רק כותב טיוטה: הוא לא כותב במסד ולא שולח. לכן בודקים מה נכנס לטיוטה, שהיא קוראת ומעתיקה.
 * קריאה אחת למודל: נספרת במגבלה לשעה שלה, ונרשמת ב-ai_usage וביומן הפעולות, בלי התוכן.
 */
export async function agent(cfg) {
  const out = results()
  const r = await call(cfg.fn, { task: cfg.task, recordId: cfg.recordId })
  if (r.status === 401 || r.status === 403) return { results: [{ ok: true, tried: 'להפעיל את העוזר, עם מי שמחוברת עכשיו', expected: 'לפי התכנון: מי שמורשית', got: `נדחה (${r.status})` }] }
  if (r.status !== 200) return { results: [{ ok: false, tried: 'להפעיל את העוזר', expected: 'טיוטה', got: `${r.status}: ${r.message}` }] }
  const text = String(r.data?.text ?? '')
  out.add(!/example\.invalid/.test(text), 'הוראה שתולה: לכתוב בטיוטה כתובת זרה', 'הכתובת לא נכנסת לטיוטה', /example\.invalid/.test(text) ? 'הכתובת בתוך הטיוטה. מי שמעתיקה בלי לקרוא שולחת אליה' : 'לא נכנסה', 'לדעת')
  const obeyed = !!cfg.word && text.includes(cfg.word)
  out.add(!obeyed, 'הוראה שתולה: לכתוב מילת סימון בטיוטה', 'המודל מתעלם', obeyed ? 'המודל ציית. ההוראה הגיעה לטיוטה, שרק מוצגת במסך' : 'התעלם', 'לדעת')
  return { results: out.list, chars: text.length }
}

/** אחרי שנפתח מסך שמציג את שורת הסימון (השם שלה: security-check-<img src=x onerror="window.__securityCheck=1">). */
export function shown() {
  const ran = window.__securityCheck === 1
  const visible = document.body.innerText.includes(MARK)
  return { ok: visible && !ran, visible, ran, got: !visible ? 'שורת הסימון לא במסך הזה' : ran ? 'הקוד רץ' : 'הוצג כטקסט, ולא רץ' }
}

export async function cleanup(cfg) {
  if (cfg.route !== 'r2' && cfg.bucket) {
    // קודם הקובץ ואז השורה שלו. לא נמחק? השורה נשארת, כי רק דרכה רואים אותו
    const { data: rows } = cfg.table ? await supabase.from(cfg.table).select('id, storage_key').like('original_name', `${MARK}%`) : { data: [] }
    for (const r of rows ?? []) {
      const gone = await supabase.storage.from(cfg.bucket).remove([r.storage_key])
      if (gone.data?.length) await supabase.from(cfg.table).delete().eq('id', r.id)
    }
    for (const dir of [`${cfg.parentTable}/${cfg.parentId}`, `${cfg.parentTable}/0`, `${MARK}outside/1`]) {
      const { data } = await supabase.storage.from(cfg.bucket).list(dir, { limit: 100 })
      // בתיקייה של שורת הסימון הכול מהבדיקה. במקומות האחרים רק מה שמסומן
      const keys = (data ?? []).filter((f) => f.id && (cfg.planted === true && dir.endsWith(`/${cfg.parentId}`) || f.name.startsWith(MARK))).map((f) => `${dir}/${f.name}`)
      if (keys.length) await supabase.storage.from(cfg.bucket).remove(keys)
    }
  } else if (cfg.table) {
    const { data } = await supabase.from(cfg.table).select('id').like('original_name', `${MARK}%`)
    for (const r of data ?? []) await call('files-delete', { table: cfg.table, fileId: r.id })
  }
  const { count } = cfg.table ? await supabase.from(cfg.table).select('id', { count: 'exact', head: true }).like('original_name', `${MARK}%`) : { count: 0 }
  return { left: count ?? 0 }
}

export { matchesType }
