// בדיקת חדירה מבחוץ: בקשות אמיתיות, כמו של מבקר שיש לו רק את המפתח הציבורי מהקוד של האתר.
//   node check-outside.mjs data [--email-login]   טבלאות, פונקציות במסד, קבצים והרשמה
//        --email-login: לפי "איך נכנסים" בתכנון, נכנסים גם במייל ובסיסמה
//   node check-outside.mjs functions   פונקציות השרת (Edge Functions), CORS, ונמען מהמסך
//   node check-outside.mjs payment     הודעת תשלום מזויפת על שורת סימון. רק כשיש payments
// לפניו: check-roles.mjs, כדי שהמבנה של המסד יהיה מוכר.
//
// בקשות באינטרנט נשמרות באמת, ולכן כל ניסיון בנוי כך שגם התקפה שמצליחה לא עושה נזק:
//   קריאה = רק מספר השורות (HEAD), בלי התוכן. הוספה = שורה שהמסד חייב לדחות (null בשדה חובה).
//   שינוי ומחיקה = על תנאי שאף שורה לא עומדת בו. פונקציה במסד = ב-GET, שרץ בקריאה בלבד.

import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { MARKER, noAnswer, parseArgs, project, readState, report, request, requireConfirmed, sql, sqlFailed, stop } from './security-lib.mjs'

const p = project()
requireConfirmed(p)
const args = parseArgs()
const section = args._[0]
const db = readState(p).structure
const anonHeaders = { apikey: p.anon, Authorization: `Bearer ${p.anon}` }
// מפתח ציבורי חדש (sb_publishable_) אינו JWT, ולא נשלח ב-Authorization
if (!p.anon.startsWith('eyJ')) delete anonHeaders.Authorization
const jsonHeaders = { ...anonHeaders, 'Content-Type': 'application/json' }
const declared = new Set(['keep_alive:select', 'pay_products:select', ...String(args.public ?? '').split(',').map((v) => v.trim())])

const functionsDir = path.join(p.root, 'supabase', 'functions')
const localFunctions = () =>
  fs.existsSync(functionsDir)
    ? fs.readdirSync(functionsDir, { withFileTypes: true }).filter((d) => d.isDirectory() && !d.name.startsWith('_') && fs.existsSync(path.join(functionsDir, d.name, 'index.ts'))).map((d) => d.name)
    : []

if (section === 'data') await data()
else if (section === 'functions') await functions()
else if (section === 'payment') await payment()
else stop('חסר מה לבדוק: data, functions או payment.')

async function data() {
  if (!db) stop('קודם מריצים check-roles.mjs, כדי לדעת אילו טבלאות יש.')
  const out = report(p, 'מבחוץ: נתונים')

  // ---- הכניסה: ההגדרות הציבוריות ----
  const auth = (await request(p, `${p.base}/auth/v1/settings`, { headers: anonHeaders })).json()
  if (auth) {
    const social = Object.entries(auth.external ?? {}).filter(([k, v]) => v === true && !['email', 'phone', 'anonymous_users'].includes(k)).map(([k]) => k)
    if (auth.external?.email && auth.mailer_autoconfirm) {
      out.find('קריטי', 'auth-autoconfirm', 'להירשם עם המייל של מישהי אחרת, לפי ההגדרות הציבוריות של הכניסה (לא נפתח חשבון)', 'מייל לא מתקבל בלי אישור מהתיבה',
        'הכניסה במייל ובסיסמה פתוחה, ואישור המייל (Confirm email) כבוי. מי שנרשמת עם מייל שברשימת המורשות מקבלת את ההרשאות שלו', 'Supabase, Authentication, Email')
    } else if (auth.external?.email && social.length && !args['email-login']) {
      out.find('בינוני', 'auth-email-open', 'הדרכים להיכנס, לפי ההגדרות הציבוריות', `רק ${social.join(', ')}, כמו ב"איך נכנסים" בתכנון`, 'גם כניסה במייל ובסיסמה פתוחה, אף שלפי התכנון לא נכנסים כך. אם בתכנון כן נכנסים במייל, מריצים שוב עם --email-login', 'Supabase, Authentication, Email')
    } else out.pass('auth-email', 'הכניסה: אין כניסה במייל בלי אישור מהתיבה')
    if (auth.external?.anonymous_users) out.find('גבוה', 'auth-anonymous', 'כניסה אנונימית, לפי ההגדרות הציבוריות', 'כבויה', 'פתוחה. כל אחד הופך למשתמש מחובר בלחיצה, בלי מייל', 'Supabase, Authentication, Anonymous sign-ins')
    if (!auth.disable_signup) out.note('כל אחד יכול לפתוח חשבון (Allow new users to sign up). בכניסה עם גוגל זה חייב להיות פתוח, ומי שלא ברשימה לא רואה כלום. לכן הבדיקה החשובה היא "מי שלא ברשימה", ב-check-roles.')
    else out.note('אי אפשר לפתוח חשבון לבד (Allow new users to sign up כבוי). כל חשבון נפתח בידי מי שמנהלת את המערכת.')
  } else out.silent('לא קיבלתי את ההגדרות הציבוריות של הכניסה. ההרשמה לא נבדקה.')

  // ---- טבלאות: כמה שורות נראות מבחוץ, בלי לקרוא אותן ----
  const tables = [...db.tables].sort((a, b) => b.anon.length - a.anon.length)
  let blocked = 0
  const silent = []
  for (const t of tables.slice(0, 32)) {
    const r = await request(p, `${p.base}/rest/v1/${encodeURIComponent(t.name)}?select=*`, { method: 'HEAD', headers: { ...anonHeaders, Prefer: 'count=exact' } })
    if (noAnswer(r)) { silent.push(t.name); continue }
    const count = Number((r.headers.get('content-range') ?? '').split('/')[1])
    if (r.status < 300 && count > 0 && !declared.has(`${t.name}:select`)) {
      out.find('קריטי', `outside-read:${t.name}`, `לקרוא את ${t.name} מבחוץ, בלי כניסה (רק ספירה)`, 'נחסם, או 0 שורות', `${count} שורות נראות לכל מי שיש לו את הכתובת של האתר`, t.name)
    } else blocked++
  }
  if (silent.length) out.silent(`לא נבדקו מבחוץ, כי השרת לא ענה: ${silent.join(', ')}. מריצים שוב.`)
  if (blocked) out.pass('outside-read', `קריאה בלי כניסה: ${blocked} טבלאות נחסמו, ריקות, או פתוחות בכוונה`)
  if (tables.length > 32) out.note(`נבדקו 32 טבלאות מתוך ${tables.length}. השאר נבדקו רק בהדמיה של check-roles.`)

  // ---- הוספה, שינוי ומחיקה: רק איפה שיש הרשאה, ועוד טבלה אחת סגורה כדי לראות את החסימה ----
  const must = (t) => t.cols.find((c) => c.nn && !c.ident && !c.gen && (c.ai || !t.anon.includes('INSERT')))
  const writable = tables.filter((t) => /INSERT|UPDATE|DELETE/.test(t.anon) && t.kind === 'r')
  const sample = tables.find((t) => t.kind === 'r' && !t.anon && must(t))
  for (const t of [...writable.slice(0, 6), ...(sample ? [sample] : [])]) {
    const c = must(t)
    if (!c) { out.note(`${t.name}: אין שדה חובה, ולכן הוספה מבחוץ נבדקה רק בהדמיה.`); continue }
    if (t.trg) { out.note(`${t.name}: יש טריגר לפני הוספה, ולכן הוספה מבחוץ נבדקה רק בהדמיה.`); continue }
    const url = `${p.base}/rest/v1/${encodeURIComponent(t.name)}`
    const none = `${encodeURIComponent(c.n)}=is.null&${encodeURIComponent(c.n)}=not.is.null`
    const h = { ...jsonHeaders, Prefer: 'return=minimal' }
    const add = await request(p, url, { method: 'POST', headers: h, body: JSON.stringify({ [c.n]: null }) })
    const del = await request(p, `${url}?${none}`, { method: 'DELETE', headers: h })
    if (noAnswer(add) || noAnswer(del)) { out.silent(`${t.name}: השרת לא ענה (${add.status}, ${del.status}). הוספה ומחיקה לא נבדקו.`); continue }
    const open = []
    if (add.json()?.code === '23502') open.push('הוספה עברה את ההרשאות, ונעצרה רק כי השארתי שדה חובה ריק')
    if (add.status === 201) open.push('הוספה הצליחה. צריך למחוק את השורה: cleanup.mjs')
    if (del.status < 300 && !t.rls) open.push('מחיקה מותרת (נבדק על תנאי שאף שורה לא עומדת בו)')
    if (open.length && !declared.has(`${t.name}:insert`)) out.find('קריטי', `outside-write:${t.name}`, `להוסיף ולמחוק ב-${t.name} מבחוץ, בלי כניסה`, 'נחסם', open.join('. '), t.name)
    else out.pass(`outside-write:${t.name}`, `הוספה ומחיקה מבחוץ ב-${t.name}: נחסם (${add.status})`)
  }

  // ---- פונקציות במסד, ב-GET: קריאה בלבד ----
  const arg = (ty) => (/int|numeric/.test(ty) ? '-1' : ty === 'uuid' ? '00000000-0000-0000-0000-000000000000' : /json/.test(ty) ? '{}' : ty === 'boolean' ? 'false' : 'security-check')
  const callable = db.functions.filter((f) => f.anon && !f.net)
  const closed = db.functions.find((f) => !f.anon && f.auth)
  let quiet = 0
  for (const f of [...callable.slice(0, 10), ...(closed ? [closed] : [])]) {
    if (f.args.length && f.argnames.length < f.args.length) { out.note(`${f.name}: פרמטרים בלי שם, נבדקה רק בהדמיה.`); continue }
    const q = f.args.map((ty, i) => `${encodeURIComponent(f.argnames[i])}=${encodeURIComponent(arg(ty))}`).join('&')
    const r = await request(p, `${p.base}/rest/v1/rpc/${encodeURIComponent(f.name)}?${q}`, { headers: anonHeaders })
    if (noAnswer(r)) { out.silent(`${f.name}: השרת לא ענה, או שהפונקציה נפלה (${r.status}). לא נבדקה מבחוץ.`); continue }
    const ran = r.status < 300 || r.json()?.code === '25006'
    if (ran && f.definer && !f.lists && f.name !== 'log_event') {
      out.find('קריטי', `outside-rpc:${f.name}`, `לקרוא לפונקציה ${f.name} מבחוץ, בלי כניסה`, 'נחסם', r.status < 300 ? 'רצה וענתה' : 'רצה, ונעצרה רק כי שלחתי אותה בקריאה בלבד', f.name)
    } else quiet++
  }
  if (quiet) out.pass('outside-rpc', `פונקציות במסד, בלי כניסה: ${quiet} נחסמו, או עונות "לא"`)

  // ---- קבצים: רשימה והעלאה בלי כניסה ----
  for (const b of db.buckets.slice(0, 5)) {
    const l = await request(p, `${p.base}/storage/v1/object/list/${encodeURIComponent(b.id)}`, { method: 'POST', headers: jsonHeaders, body: JSON.stringify({ prefix: '', limit: 1 }) })
    if (noAnswer(l)) { out.silent(`Bucket ${b.id}: השרת לא ענה (${l.status}). לא נבדק.`); continue }
    const rows = l.json()
    if (Array.isArray(rows) && rows.length) out.find('קריטי', `outside-list:${b.id}`, `לקבל את רשימת הקבצים של ${b.id} בלי כניסה`, 'ריק', 'הרשימה חוזרת', `כלל הקריאה של ${b.id}`)
    else out.pass(`outside-list:${b.id}`, `Bucket ${b.id}: הרשימה ריקה בלי כניסה${b.files ? '' : ' (ואין בו קבצים)'}`)
  }
  out.print()
}

async function functions() {
  const out = report(p, 'מבחוץ: פונקציות השרת')
  const names = localFunctions()
  if (!names.length) stop('אין פונקציות שרת בתיקייה supabase/functions.')
  const CHECK = /getUser\s*\(|getClaims\s*\(|requireUser|requireRole|requireCaller|CRON_SECRET|timingSafeEqual/
  const PUBLIC = { 'pay-start': 1, 'pay-check': 1, 'pay-notify': 1 } // פתוחות בכוונה: הסקיל payments. נבדקות ב-payment
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url')
  const now = Math.floor(Date.now() / 1000)
  const head = b64({ alg: 'HS256', typ: 'JWT' }) + '.' + b64({ role: 'service_role', aud: 'authenticated', sub: crypto.randomUUID(), email: 'security-check@example.invalid', iat: now, exp: now + 600, iss: `${p.base}/auth/v1` })
  const forged = `${head}.${crypto.createHmac('sha256', crypto.randomBytes(32)).update(head).digest('base64url')}`
  const call = String(args.call ?? '').split(',')

  for (const f of names) {
    const code = fs.readFileSync(path.join(functionsDir, f, 'index.ts'), 'utf8')
    const lines = code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
    const checked = CHECK.test(lines)
    const url = `${p.base}/functions/v1/${encodeURIComponent(f)}`
    if (PUBLIC[f]) { out.note(`${f}: פתוחה בכוונה, כי מי שמשלמת לא נכנסת למערכת. ${f === 'pay-start' ? 'לא נקראה, כי היא פותחת דף תשלום אצל חברת הסליקה' : 'נבדקת ב-check-outside.mjs payment'}.`); continue }

    // נמען או תוכן שמגיעים מהמסך
    const fromBody = [...lines.matchAll(/body\??\.\s*(to|email|recipient|to_email|subject|html)\b|\{([^}]*)\}\s*=\s*\(?\(?await\s+req\.json/g)]
      .flatMap((m) => (m[1] ? [m[1]] : (m[2] ?? '').split(',').map((x) => x.split(':')[0].trim()).filter((x) => /^(to|email|recipient|to_email|subject|html)$/.test(x))))
    if (fromBody.length) out.find('גבוה', `recipient:${f}`, `הקוד של ${f}: מאיפה מגיע הנמען`, 'מהמסד, לפי מזהה השורה', `מהבקשה (${[...new Set(fromBody)].join(', ')}). מי שקוראת לפונקציה בוחרת למי ומה לשלוח`, `supabase/functions/${f}/index.ts`)

    if (!checked && !call.includes(f)) {
      out.find('קריטי', `caller:${f}`, `הקוד של ${f}: בדיקה מי קוראת`, 'בדיקת כניסה ותפקיד לפני כל דבר אחר', `לא מצאתי בקוד בדיקה כזו${/SERVICE_ROLE|SECRET_KEYS|adminClient/.test(lines) ? ', והיא עובדת עם המפתח הסודי שעוקף את כללי הגישה' : ''}. לא קראתי לה, כדי שלא תעשה משהו באמת`, `supabase/functions/${f}/index.ts`)
      continue
    }
    const tries = [['בלי כניסה', { apikey: p.anon }], ['עם המפתח הציבורי במקום כניסה', { apikey: p.anon, Authorization: `Bearer ${p.anon}` }], ['עם כניסה מזויפת, שחתמתי בעצמי', { apikey: p.anon, Authorization: `Bearer ${forged}` }]]
    const answers = []
    for (const [what, h] of tries) {
      const r = await request(p, url, { method: 'POST', headers: { ...h, 'Content-Type': 'application/json' }, body: '{}' })
      answers.push([what, r.status])
      if (r.status === 404 && /not found/i.test(r.text)) break
    }
    if (answers[0][1] === 404) { out.note(`${f}: בקוד, אבל לא בייצור (404).`); continue }
    const passed = answers.filter(([, st]) => st > 0 && st < 300)
    const odd = answers.filter(([, st]) => (st === 0 || st >= 300) && ![401, 403].includes(st))
    if (passed.length) out.find('קריטי', `caller:${f}`, `לקרוא ל-${f} ${passed.map((x) => x[0]).join(', ')}`, '401', 'ענתה כרגיל', `supabase/functions/${f}/index.ts`)
    else if (odd.length && odd.every(([, st]) => st === 0 || st >= 502)) out.silent(`${f}: לא ענתה (${odd.map((x) => x[1]).join(', ')}). צריך לבדוק שוב.`)
    else if (odd.length) out.find('בינוני', `order:${f}`, `לקרוא ל-${f} ${odd.map((x) => x[0]).join(', ')}`, '401, לפני כל דבר אחר', `ענתה ${odd.map((x) => x[1]).join(', ')}: התחילה לעבוד לפני שבדקה מי קוראת, או נפלה`, `supabase/functions/${f}/index.ts`)
    else out.pass(`caller:${f}`, `${f}: בלי כניסה, עם המפתח הציבורי ועם כניסה מזויפת, 401`)
    // --call: Claude קרא את הקוד ומצא בדיקה אחרת. ענתה 401 לכל השלוש? היא בודקת מי קוראת, גם בלי השמות שהסקריפט מכיר
    const guarded = checked || (call.includes(f) && !passed.length && !odd.length)

    // CORS: מאתר אחר
    const pre = await request(p, url, { method: 'OPTIONS', headers: { Origin: 'https://security-check.example', 'Access-Control-Request-Method': 'POST' } })
    if (noAnswer(pre)) { out.silent(`${f}: לא ענתה לשאלת ה-CORS (${pre.status}). לא נבדק.`); continue }
    const allow = pre.headers.get('access-control-allow-origin') ?? ''
    if (allow === '*' || allow === 'https://security-check.example') {
      if (!guarded) out.find('גבוה', `cors:${f}`, `לקרוא ל-${f} מאתר אחר`, 'רק מהכתובת של המערכת', 'כל אתר יכול, ובלי כניסה', `supabase/functions/${f}/index.ts`)
      else out.note(`${f}: CORS פתוח לכל אתר. הכניסה נבדקת בכל בקשה, ולכן אתר אחר לא מקבל כלום. אפשר לצמצם לכתובת בייצור.`)
    } else out.pass(`cors:${f}`, `${f}: אתר אחר לא מקבל תשובה (CORS)`)
  }

  // מה שהועלה ל-Supabase ואין לו קוד בתיקייה
  const live = await deployed()
  if (live) {
    const extra = live.filter((x) => !names.includes(x))
    if (extra.length) out.find('בינוני', 'unknown-functions', 'הפונקציות שבאמת עובדות ב-Supabase', 'רק מה שבקוד', `יש גם: ${extra.join(', ')}. אין להן קוד בתיקייה, ולכן לא נבדקו`, 'Supabase, Edge Functions')
    else out.pass('unknown-functions', 'כל הפונקציות שעובדות ב-Supabase נמצאות בקוד')
  } else out.note('לא קיבלתי את רשימת הפונקציות שעובדות ב-Supabase: אין טוקן, או שלטוקן אין הרשאה לקרוא אותה (403, edge_functions_read). Claude פותח לה ב-Playwright את הלוח של Supabase, Edge Functions, והיא קוראת לו את השמות. כל שם שאין לו תיקייה ב-supabase/functions הוא ממצא unknown-functions.')
  out.print()
}

async function deployed() {
  const line = fs.existsSync(path.join(p.root, '.env')) ? fs.readFileSync(path.join(p.root, '.env'), 'utf8').split(/\r?\n/).find((l) => l.startsWith('SUPABASE_ACCESS_TOKEN=')) : ''
  const token = line?.slice(line.indexOf('=') + 1).trim()
  const url = p.local ? `${process.env.SECURITY_TESTS_LOCAL_SQL ?? ''}functions` : `https://api.supabase.com/v1/projects/${p.ref}/functions`
  if ((!token && !p.local) || !/^http/.test(url)) return null
  try {
    const r = await fetch(url, { headers: { Authorization: `Bearer ${token ?? 'local'}` }, signal: AbortSignal.timeout(20_000) })
    return r.ok ? (await r.json()).map((f) => f.slug) : null
  } catch { return null }
}

async function payment() {
  const out = report(p, 'מבחוץ: תשלום מזויף')
  if (!localFunctions().includes('pay-notify')) stop('אין במערכת pay-notify. אין מה לבדוק כאן.')
  // הטבלה payment_notices ומפתח ההודעות קיימים רק בדרך 2 של payments, ו-pay-check רק בדרך 1
  const has = await sql(p, `select to_regclass('public.payment_notices') is not null as notices`)
  if (!has.ok) stop(sqlFailed(has))
  const notices = has.rows[0].notices === true
  const page = localFunctions().includes('pay-check')
  const mark = `${MARKER}${crypto.randomBytes(4).toString('hex')}`
  const made = await sql(p, `insert into public.payments (description, amount) values ('${mark}', 1) returning id, token`)
  if (!made.ok) stop(sqlFailed(made))
  const row = made.rows[0]
  try {
    // השדות שחברות הסליקה שולחות כשתשלום הצליח, כאילו הן שלחו אותם
    const fake = { status: '1', paid: 'true', success: '1', ResponseCode: '0', DealResponse: '0', ValidPayment: 'true', transactionId: mark, amount: '1', sum: '1', description: mark }
    const form = { 'Content-Type': 'application/x-www-form-urlencoded' }
    const a = await request(p, `${p.base}/functions/v1/pay-notify?t=${row.token}`, { method: 'POST', headers: form, body: new URLSearchParams(fake) })
    const b = page && await request(p, `${p.base}/functions/v1/pay-check`, { method: 'POST', headers: jsonHeaders, body: JSON.stringify({ token: row.token, verify: true, hints: fake }) })
    const c = notices && await request(p, `${p.base}/functions/v1/pay-notify?k=security-check-wrong-key`, { method: 'POST', headers: form, body: new URLSearchParams(fake) })
    const d = page && await request(p, `${p.base}/functions/v1/pay-check`, { method: 'POST', headers: jsonHeaders, body: JSON.stringify({ token: '0'.repeat(64) }) })
    const after = await sql(p, `select status, paid_at is not null as paid, ${notices ? `(select count(*) from public.payment_notices n where n::text like '%${mark}%')` : '0'} as notices from public.payments where id = ${Number(row.id)}`)
    const x = after.rows?.[0]
    const codes = [a, b].filter(Boolean).map((r) => r.status)
    // בלי stop מכאן ועד הסוף: הוא היה יוצא לפני ה-finally, ומשאיר את שורת הסימון במערכת
    if (!x) return out.silent('לא הצלחתי לקרוא את שורת הסימון אחרי הבדיקה. התשלום לא נבדק, ומריצים שוב.')
    if (x.status === 'paid' || x.paid) out.find('קריטי', 'fake-payment', 'לשלוח הודעה מזויפת "התשלום הצליח"', 'הבקשה נשארת פתוחה', 'הבקשה סומנה כשולמה', 'supabase/functions/pay-notify')
    else if (codes.some((s) => s !== 200)) out.silent(`הודעה מזויפת "התשלום הצליח": הבקשה נשארה ${x.status}, אבל הפונקציות לא טיפלו בה (${codes.join(', ')}). 404: עוד לא הועלו. 500: בדרך כלל חסרים המפתחות של חברת הסליקה. צריך לבדוק שוב.`)
    else out.pass('fake-payment', `הודעה מזויפת "התשלום הצליח", ובדיקה עם נתונים מזויפים: הבקשה נשארה ${x.status} (${codes.join(', ')})`)
    if (!notices) out.note('הודעות מדף בלוח של חברת הסליקה (דרך 2): אין במערכת הזו, ולכן אין מה לבדוק.')
    else if (Number(x.notices) > 0) out.find('גבוה', 'fake-notice', 'לשלוח הודעת תשלום עם מפתח שגוי', 'לא נרשמת', 'נרשמה, ומחכה לאישור שלה כאילו היא אמיתית', 'PAY_NOTICE_KEY')
    else if (c.status !== 200) out.silent(`הודעה עם מפתח שגוי: הפונקציה לא טיפלה בה (${c.status}). צריך לבדוק שוב.`)
    else out.pass('fake-notice', `הודעה עם מפתח שגוי לא נרשמה (${c.status})`)
    if (!page) out.note('קישור תשלום של המערכת (דרך 1): אין במערכת הזו, ולכן אין מה לבדוק.')
    else if (b.status !== 200) out.silent('קישור תשלום שהמצאתי: לא נבדק, כי גם הקישור האמיתי לא נענה.')
    else if (d.status === 404) out.pass('payment-token', 'קישור תשלום שהמצאתי: לא נמצא (404)')
    else if (noAnswer(d)) out.silent(`קישור תשלום שהמצאתי: הפונקציה לא ענתה (${d.status}). צריך לבדוק שוב.`)
    else out.find('בינוני', 'payment-token', 'לפתוח קישור תשלום שהמצאתי', '404', `${d.status}`, 'supabase/functions/pay-check')
    out.note('ביומן האירועים נשארו שורות על ההודעות המזויפות האלה. זה היומן, והוא לא נמחק.')
  } finally {
    if (notices) await sql(p, `delete from public.payment_notices n where n::text like '%${mark}%' returning id`)
    const gone = await sql(p, `delete from public.payments where id = ${Number(row.id)} and description = '${mark}' returning id`)
    out.note(gone.rows?.length === 1 ? 'שורת הסימון נמחקה.' : `שורת הסימון לא נמחקה (${mark}). מריצים cleanup.mjs.`)
    out.print()
  }
}
