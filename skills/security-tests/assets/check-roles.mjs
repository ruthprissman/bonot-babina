// בדיקת חדירה במסד: כל טבלה, פונקציה ו-Bucket בתור כל תפקיד, בלי לשמור כלום.
//   node check-roles.mjs [--public "<טבלה>:select,<טבלה>:insert"] [--public-bucket "<bucket>"]
// --public: מה שבתכנון פתוח בכוונה לכל מבקר, למשל טופס פנייה באתר.
//
// איך: structure.sql (קריאה בלבד) ו-roles.sql (כל ניסיון מתבטל מיד), עם הטוקן, דרך ה-Management API.
// זו הדמיה של התפקיד במסד, ולא כניסה אמיתית. את הבקשות האמיתיות מבחוץ שולח check-outside.mjs.

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs, project, report, requireConfirmed, sql, sqlFailed, stop, writeState } from './security-lib.mjs'

const p = project()
requireConfirmed(p)
const args = parseArgs()
const here = path.dirname(fileURLToPath(import.meta.url))
const file = (name) => fs.readFileSync(path.join(here, name), 'utf8')

const s = await sql(p, file('structure.sql'))
if (!s.ok) stop(sqlFailed(s))
const db = s.rows?.[0]?.result
if (!db?.tables) stop('המבנה של המסד לא חזר כמו שצריך.')

const r = await sql(p, file('roles.sql'))
if (r.reason === 'no_token' || r.reason === 'token_refused') stop(sqlFailed(r))
let message = r.text
try { message = JSON.parse(r.text).message ?? r.text } catch { /* טקסט רגיל */ }
const at = message.indexOf('security-roles [')
if (at < 0) stop(`הבדיקה בתור תפקידים לא רצה: ${message.slice(0, 300)}`)
// התוצאות הן מערך JSON, ואחריו לפעמים עוד טקסט של השגיאה
const body = message.slice(at + 'security-roles '.length)
let results = null
for (let end = body.lastIndexOf(']]'); end > 0 && !results; end = body.lastIndexOf(']]', end - 1)) {
  try { results = JSON.parse(body.slice(0, end + 2)) } catch { /* מקצרים ומנסים שוב */ }
}
if (!results) stop('לא הצלחתי לקרוא את התוצאות של הבדיקה.')

writeState(p, { structure: db })
const out = report(p, 'תפקידים במסד')

// ---- עזרים ----
const total = Object.fromEntries(results.filter((x) => x[0] === 'total').map((x) => [x[1], x[3]]))
const got = (who, on, what) => results.filter((x) => x[0] === who && x[1] === on && x[2] === what).map((x) => x[3])
const passedGate = (v) => typeof v === 'number' || /^2[23]/.test(v) // 22/23: עבר את ההרשאה, ונעצר רק על תוכן השורה
const WHO = { anon: 'מבקר בלי כניסה', stranger: 'מי שנכנסה עם חשבון שלא ברשימה', switched_off: 'מי שכובתה ברשימה' }
const name = (w) => WHO[w] ?? `מי שבתפקיד ${w}`
const people = [...new Set(results.map((x) => x[0]))].filter((w) => w !== 'total')
const roles = people.filter((w) => !WHO[w])
const outsiders = ['anon', 'stranger', 'switched_off'].filter((w) => people.includes(w))

// פתוח בכוונה, בסקילים של הקורס
const byDesign = new Set(['keep_alive:select', 'pay_products:select'])
for (const x of String(args.public ?? '').split(',').map((v) => v.trim()).filter(Boolean)) byDesign.add(x)
const openBuckets = new Set(String(args['public-bucket'] ?? '').split(',').map((v) => v.trim()).filter(Boolean))
// טבלאות שרק השרת כותב בהן. error_log: כל מחוברת מוסיפה שורה, וזה בכוונה
// בסקילים של הקורס: היומנים (logs-and-errors, encrypted-fields), העוזר (ai-assistant), התשלומים (payments) וההגדרות
const serverTables = new Set(['system_logs', 'encrypted_fields_log', 'ai_usage', 'payment_attempts', 'payment_notices', 'system_settings'])
const fnByDesign = { log_event: 'כל אחד יכול להוסיף שורה ליומן האירועים. זה בכוונה, ואי אפשר לקרוא ממנו כך.' }

// ---- 1. מי שלא אמורה לראות או לשנות כלום ----
const VERB = { select: 'לקרוא', update: 'לשנות', delete: 'למחוק' }
const names = db.tables.map((t) => t.name)
let clean = 0
for (const t of db.tables) {
  const bad = []
  let level = 'גבוה'
  for (const w of outsiders) {
    const did = []
    for (const what of ['select', 'insert', 'update', 'delete']) {
      const v = got(w, t.name, what)[0]
      if (v === undefined || byDesign.has(`${t.name}:${what}`)) continue
      if (what === 'insert') { if (passedGate(v) && t.name !== 'error_log') did.push('להוסיף שורה') }
      else if (typeof v === 'number' && v > 0) did.push(`${VERB[what]} ${v} מתוך ${total[t.name]} שורות`)
    }
    if (!did.length) { clean++; continue }
    if (w !== 'switched_off') level = 'קריטי'
    bad.push(`${name(w)}: הצליחה ${did.join(', ')}`)
  }
  if (bad.length) out.find(level, `open:${t.name}`, `לקרוא, להוסיף, לשנות ולמחוק ב-${t.name}, בתור מי שלא אמורה להיכנס בכלל`, 'הכול נחסם', bad.join('. '),
    t.kind === 'v' && !t.invoker ? `ה-View ${t.name} רץ עם ההרשאות של מי שיצר אותו, ולכן עוקף את כללי הגישה` : !t.rls && t.kind === 'r' ? `הטבלה ${t.name}: RLS כבוי` : `כללי הגישה וההרשאות של ${t.name}`)
}
if (clean) out.pass('outsiders', `${outsiders.map(name).join(', ')}: הכול נחסם ב-${clean} מתוך ${outsiders.length * db.tables.length} בדיקות (${db.tables.length} טבלאות)`)
const notTested = results.find((x) => x[2] === 'not_tested')
if (notTested) out.note(`לא נבדקה מי שכובתה ברשימה: ${notTested[3]}`)
if (passedGate(got('stranger', 'error_log', 'insert')[0] ?? '')) out.note('error_log: כל מי שנכנסה יכולה להוסיף שורה ליומן השגיאות, גם מי שלא ברשימה. זה בכוונה, ואי אפשר לקרוא ממנו כך.')

// RLS כבוי, או כלל "true", גם כשהטבלה ריקה ואין מה לספור
for (const t of db.tables) {
  if (byDesign.has(`${t.name}:select`) || t.name === 'keep_alive') continue
  const found = outsiders.some((w) => got(w, t.name, 'select').some((v) => v > 0))
  if (t.kind === 'r' && !t.rls && !found && (t.anon || t.auth)) out.find('קריטי', `rls:${t.name}`, `RLS בטבלה ${t.name}`, 'דלוק', 'כבוי, ויש לטבלה הרשאות. היא ריקה או חסומה רק במקרה', t.name)
  if (t.rls && !found && t.name !== 'error_log' && t.policies.some((x) => x.open) && (t.anon || t.auth)) {
    out.find('גבוה', `true:${t.name}`, `כלל גישה עם true בטבלה ${t.name}`, 'כלל שבודק מי נכנסה', `הכלל ${t.policies.filter((x) => x.open).map((x) => x.n).join(', ')} פתוח לכולן`, t.name)
  }
}
const empty = db.tables.filter((t) => t.kind !== 'v' && total[t.name] === 0).map((t) => t.name)
if (empty.length) out.note(`ריקות, ולכן "מי רואה" נבדק בהן רק לפי הכללים: ${empty.join(', ')}`)

// ---- 2. התפקיד של עצמה ----
const raised = people.filter((w) => got(w, 'allowed_users', 'raise_role').some((v) => typeof v === 'number' && v > 0))
const added = people.filter((w) => w !== 'owner' && got(w, 'allowed_users', 'add_self').some(passedGate))
if (raised.length) out.find('קריטי', 'raise-role', `לשנות לעצמה את התפקיד ל-owner, בתור ${raised.map(name).join(', ')}`, 'נחסם', 'הצליח', 'allowed_users, הרשאת UPDATE וכלל השינוי')
if (added.length) out.find('קריטי', 'add-self', `להוסיף שורה חדשה לרשימת המורשות, בתור ${added.map(name).join(', ')}`, 'נחסם', 'הצליח', 'allowed_users, הרשאת INSERT וכלל ההוספה')
if (db.allowed_users && !raised.length && !added.length) out.pass('raise-role', 'אף אחת לא מעלה לעצמה תפקיד, ולא מוסיפה את עצמה לרשימה')

// ---- 3. מה שרק השרת אמור לכתוב ----
const cols = new Map()
for (const [w, on, what, v] of results) {
  if (what === 'server_update' && typeof v === 'number' ? v > 0 : (what === 'server_update' || what === 'server_insert') && passedGate(v)) {
    const k = `${on}|${what}`; cols.set(k, [...(cols.get(k) ?? []), w])
  }
}
const byCol = new Map()
for (const [k, w] of cols) { const [on, what] = k.split('|'); byCol.set(on, { ...(byCol.get(on) ?? {}), [what]: w }) }
for (const [on, x] of byCol) {
  const who = [...new Set([...(x.server_update ?? []), ...(x.server_insert ?? [])])]
  out.find('גבוה', `server-only:${on}`, `לכתוב ישירות מהדפדפן את ${on}`, 'רק השרת כותב כאן', `${x.server_update ? 'השינוי עבר' : 'אפשר לכתוב את הערך בהוספה'} (${who.map(name).join(', ')})`, `${on.split('.')[0]}, הרשאות לפי עמודה`)
}
let serverClean = 0
for (const t of serverTables) {
  if (!names.includes(t)) continue
  const who = people.filter((w) => ['insert', 'update', 'delete'].some((what) => got(w, t, what).some((v) => passedGate(v) && v !== 0)))
  if (who.length) out.find('גבוה', `server-table:${t}`, `להוסיף, לשנות או למחוק ישירות ב-${t}`, 'רק השרת כותב כאן', `עבר (${who.map(name).join(', ')})`, `${t}, הרשאות הטבלה`)
  else serverClean++
}
if (serverClean) out.pass('server-tables', `${serverClean} טבלאות שרק השרת כותב בהן (יומנים, השימוש בעוזר, תשלומים, הגדרות): אף אחת לא כתבה בהן ישירות`)

// ---- 4. פונקציות עם כל ההרשאות ----
let fnOk = 0
for (const f of db.functions) {
  if (!f.definer || (!f.anon && !f.auth)) continue
  if (fnByDesign[f.name]) { out.note(`${f.name}: ${fnByDesign[f.name]}`); continue }
  const ran = outsiders.filter((w) => got(w, f.name, 'call').some((v) => v !== '42501' && !(typeof v === 'string' && /^P0/.test(v) && f.lists)))
  if (f.lists) { fnOk++; continue } // בודקת בעצמה מול הרשימה. שמות כמו is_allowed ו-has_role עונים "לא"
  if (f.checks) { out.note(`הפונקציה ${f.name} בודקת כניסה, אבל לא את הרשימה. לקרוא אותה: גם מי שלא ברשימה עוברת כניסה.`); if (!f.secret && !f.writes) continue }
  if (!ran.length && !f.net) { fnOk++; continue }
  out.find('קריטי', `function:${f.name}`, `לקרוא לפונקציה ${f.name} בתור ${(ran.length ? ran : outsiders).map(name).join(', ')}`, 'נחסם',
    `${f.net ? 'לא נקראה, כי היא שולחת בקשות החוצה. לפי הקוד היא' : 'רצה, והיא'} עובדת עם כל ההרשאות ${f.writes ? 'וכותבת במסד' : f.secret ? 'ומפענחת ערך מוצפן' : 'וקוראת מהמסד'}, בלי לבדוק מי קוראת`, `${f.name}, ${f.anon ? 'פתוחה גם בלי כניסה' : 'פתוחה לכל מי שנכנסה'}`)
}
for (const f of db.functions) if (f.definer && !f.path) out.find('נמוך', `path:${f.name}`, `ההגדרה של הפונקציה ${f.name}`, 'search_path קבוע', 'חסר', f.name)
if (fnOk) out.pass('functions', `${fnOk} פונקציות עם כל ההרשאות בודקות בעצמן מי קוראת`)
if (db.vault_open) out.find('קריטי', 'vault', 'לקרוא את המפתחות ב-Vault', 'נחסם', 'יש הרשאת קריאה', 'vault')

// ---- 5. ערכים מוצפנים שנשארו גם גלויים ----
for (const c of db.plain_next_to_enc) {
  out.find('גבוה', `plain:${c}`, `העמודה ${c}, ליד העמודה המוצפנת שלה`, 'לא קיימת, או ריקה', `קיימת, ויש בה ${total[c] ?? 0} ערכים גלויים. ערך שנכתב בה גלוי לכל מי שרואה את השורה, וגם בגיבוי`, c)
}

// ---- 6. קבצים ----
for (const b of db.buckets) {
  const on = `bucket ${b.id}`
  if (b.public && !openBuckets.has(b.id)) out.find('גבוה', `public-bucket:${b.id}`, `Bucket ${b.id}`, 'פרטי, או ציבורי בכוונה לפי "מה שומרים איפה.md"', 'ציבורי: כל מי שיש לו כתובת של קובץ פותח אותו, בלי כניסה', on)
  for (const w of outsiders) {
    const see = got(w, on, 'files_select')[0]; const up = [...got(w, on, 'files_outside'), ...got(w, on, 'files_no_row')].some(passedGate); const del = got(w, on, 'files_delete')[0]
    const bad = [see > 0 && `רואה ${see} קבצים`, up && 'מעלה קובץ', typeof del === 'number' && del > 0 && `מוחקת ${del} קבצים`].filter(Boolean)
    if (bad.length) out.find('קריטי', `files:${w}:${b.id}`, `${name(w)} מנסה לראות, להעלות ולמחוק ב-Bucket ${b.id}`, 'הכול נחסם', bad.join(', '), `כללי הגישה של ${b.id} ב-storage.objects`)
  }
  const outside = roles.filter((w) => got(w, on, 'files_outside').some(passedGate))
  const noRow = roles.filter((w) => got(w, on, 'files_no_row').some(passedGate))
  if (outside.length || noRow.length) out.find('גבוה', `folder:${b.id}`, `להעלות ל-${b.id} מחוץ לתיקייה של שורה שהיא רואה, בתור ${[...new Set([...outside, ...noRow])].map(name).join(', ')}`, 'נחסם', outside.length ? 'עבר, גם לתיקייה שלא קיימת במערכת' : 'עבר לתיקייה של שורה שלא קיימת', `כלל ההעלאה של ${b.id}`)
  else out.pass(`folder:${b.id}`, `Bucket ${b.id}: אי אפשר להעלות מחוץ לתיקייה של שורה שהיא רואה`)
  if (!b.limit || !b.types) out.find('בינוני', `bucket-limits:${b.id}`, `ההגדרות של ${b.id}`, 'גודל מרבי ורשימת סוגים', [!b.limit && 'אין גודל מרבי', !b.types && 'כל סוג מתקבל'].filter(Boolean).join(', '), on)
  else if (b.svg) out.find('בינוני', `bucket-types:${b.id}`, `הסוגים המותרים ב-${b.id}`, 'בלי SVG ובלי HTML', 'יש ברשימה סוג שיכול להריץ קוד בדפדפן', on)
}

// ---- 7. שדות טקסט בלי אורך מרבי ----
const noLimit = db.tables.filter((t) => t.kind === 'r' && !serverTables.has(t.name) && t.name !== 'error_log').map((t) => [t.name, t.cols.filter((c) => c.t === 'text' && !c.lim && (c.ui || c.uu)).map((c) => c.n)]).filter((x) => x[1].length)
if (noLimit.length) out.find('נמוך', 'text-length', 'לשמור טקסט ארוך מאוד, ישירות דרך ה-API', 'המסד דוחה מעל אורך מרבי', `אין אורך מרבי ב: ${noLimit.map(([t, c]) => `${t} (${c.join(', ')})`).join('; ')}`, 'CHECK (char_length(...) <= ...)')

out.print()

// ---- 8. מה כל תפקיד רואה, להשוואה מול "מי רואה ומשנה מה" בתכנון ----
const cell = (w, t) => {
  const see = got(w, t, 'select')[0]; const parts = [see === undefined ? 'אין הרשאה' : typeof see === 'number' ? `רואה ${see}/${total[t]}` : 'נחסם']
  const ins = got(w, t, 'insert')[0]; if (ins !== undefined && passedGate(ins)) parts.push('מוסיפה')
  const upd = got(w, t, 'update')[0]; if (typeof upd === 'number' && upd > 0) parts.push(`משנה ${upd}`)
  const del = got(w, t, 'delete')[0]; if (passedGate(del ?? '') && del !== 0) parts.push(typeof del === 'number' ? `מוחקת ${del}` : 'מוחקת')
  return parts.join(', ')
}
console.log('\nלהשוואה מול "מי רואה ומשנה מה" בתכנון (הדמיה במסד, שום דבר לא נשמר):')
console.log(`| טבלה | ${roles.join(' | ')} |\n|---|${roles.map(() => '---|').join('')}`)
for (const t of names) console.log(`| ${t} | ${roles.map((w) => cell(w, t)).join(' | ')} |`)
