// בדיקת האתר עצמו ומה שגלוי ממנו: סודות בקוד שהדפדפן מוריד, קבצים שלא אמורים להיות באתר, כותרות אבטחה.
//   node check-site.mjs live    האתר בייצור (עד כ-20 בקשות)
//   node check-site.mjs code    הקוד וההיסטוריה ב-git, במחשב בלבד
// סוד שנמצא לא מודפס אף פעם: רק איזה סוג, באיזה קובץ ובאיזו שמירה (commit).

import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { git, jwtRole, noAnswer, parseArgs, project, readSite, report, request, requireConfirmed, stop } from './security-lib.mjs'

const p = project()
const state = requireConfirmed(p)
const section = parseArgs()._[0]

/** סוגי הסודות. המפתח הציבורי של Supabase (anon / sb_publishable_) אינו סוד. */
const SECRETS = [
  ['מפתח סודי של Supabase (sb_secret_)', /\bsb_secret_[\w-]{10,}/g],
  ['טוקן של חשבון Supabase (sbp_)', /\bsbp_[a-f0-9]{30,}/g],
  ['מפתח של Resend (re_)', /\bre_[A-Za-z0-9]{6,}_[A-Za-z0-9]{12,}/g],
  ['מפתח של Brevo (xkeysib-)', /\bxkeysib-[a-f0-9]{30,}/g],
  ['מפתח של שירות AI (sk-)', /\bsk-(?:ant-|or-|proj-)?[A-Za-z0-9_-]{24,}/g],
  ['מפתח של Google (AIza)', /\bAIza[\w-]{35}/g],
  ['טוקן של GitHub', /\b(?:ghp_[A-Za-z0-9]{36}|github_pat_\w{40,})/g],
  ['סוד של כניסה עם גוגל (GOCSPX-)', /\bGOCSPX-[\w-]{20,}/g],
  ['מפתח פרטי', /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/g],
]
function secretsIn(text) {
  const kinds = new Set()
  for (const [kind, re] of SECRETS) if (text.match(re)) kinds.add(kind)
  for (const m of text.match(/eyJ[\w-]{15,}\.[\w-]{20,}\.[\w-]{10,}/g) ?? []) if (jwtRole(m) === 'service_role') kinds.add('מפתח service_role של Supabase')
  return [...kinds]
}

if (section === 'live') await live()
else if (section === 'code') code()
else stop('חסר מה לבדוק: live או code.')

async function live() {
  const out = report(p, 'האתר בייצור')
  const site = state.site
  const { home, seen, mine } = await readSite(p, site, (u) => request(p, u, { maxChars: 6_000_000 }))
  if (!mine) stop('הקוד של האתר הזה לא מתחבר לפרויקט ה-Supabase של התיקייה. ייתכן שזו לא המערכת שלה, ולכן לא ממשיכים.')

  // סודות בקוד שהדפדפן מוריד
  let clean = true
  for (const [u, r] of [[`${site}/`, home], ...seen]) {
    for (const kind of secretsIn(r.text)) { clean = false; out.find('קריטי', `secret-in-site:${kind}`, 'לחפש סודות בקוד שהדפדפן מוריד', 'אין', `${kind}. כל מי שנכנסת לאתר יכולה לקחת אותו. מחליפים את המפתח בשירות עצמו, ורק אז מתקנים את הקוד`, new URL(u).pathname) }
  }
  const broken = [...seen.values()].filter((r) => r.status !== 200).length
  if (broken) out.silent(`${broken} קובצי קוד של האתר לא ירדו, ולכן לא נבדקו.`)
  if (clean && seen.size > broken) out.pass('secret-in-site', `אין סודות בקוד שהדפדפן מוריד (${seen.size} קבצים). המפתח הציבורי של Supabase שם בכוונה`)

  // מפות מקור
  const first = [...seen.keys()][0]
  if (first) {
    const m = await request(p, `${first}.map`, { maxChars: 2000 })
    if (/^\s*\{\s*"version"\s*:\s*3/.test(m.text)) out.find('נמוך', 'source-map', 'לפתוח את מפת המקור (.js.map)', 'לא קיימת', 'קיימת: הקוד המקורי, עם ההערות, גלוי לכל אחד', 'app/vite.config.ts, build.sourcemap')
    else if (noAnswer(m)) out.silent('האתר לא ענה על מפת המקור. לא נבדק.')
    else out.pass('source-map', 'אין מפות מקור')
  }

  // קבצים שלא אמורים להיות שם. כל כתובת מחזירה את המערכת עם 200, ולכן מסתכלים על התוכן ולא על המספר
  const files = [['/.env', /^[A-Z][A-Z0-9_]*\s*=/m], ['/.env.local', /^[A-Z][A-Z0-9_]*\s*=/m], ['/.git/config', /^\[core\]/m], ['/.git/HEAD', /^ref: refs\//], ['/package.json', /^\s*\{[\s\S]*"(dependencies|scripts)"/]]
  const found = [], silent = []
  for (const [f, re] of files) { const r = await request(p, site + f, { maxChars: 4000 }); if (noAnswer(r)) silent.push(f); if (!/<html/i.test(r.text) && re.test(r.text)) found.push(f) }
  if (found.length) out.find(found.some((f) => /env|git/.test(f)) ? 'קריטי' : 'נמוך', 'public-files', 'לפתוח קבצים פנימיים בכתובת ישירה', 'לא קיימים', `נפתחים: ${found.join(', ')}`, 'app/public, או ההגדרות של Vercel')
  else if (silent.length) out.silent(`האתר לא ענה על: ${silent.join(', ')}. לא נבדק.`)
  else out.pass('public-files', 'קבצים פנימיים (.env, .git) לא נפתחים מהאתר')

  // כותרות
  const h = home.headers
  const csp = h.get('content-security-policy') ?? ''
  const missing = []
  if (!/frame-ancestors/.test(csp) && !h.get('x-frame-options')) out.find('בינוני', 'header-frame', 'להציג את המערכת בתוך אתר אחר (iframe)', 'חסום', 'אפשר. אתר אחר יכול להציג את המערכת שקופה מעל הכפתורים שלו, ולגרום ללחוץ בה', 'app/vercel.json, headers')
  else out.pass('header-frame', 'אתר אחר לא יכול להציג את המערכת בתוכו')
  if (h.get('x-content-type-options') !== 'nosniff') missing.push('X-Content-Type-Options: הדפדפן מנחש סוג של קובץ במקום לסמוך על מה שהשרת אמר')
  if (!h.get('referrer-policy')) missing.push('Referrer-Policy: כתובת מלאה של מסך עלולה לעבור לאתר אחר')
  if (site.startsWith('https:') && !h.get('strict-transport-security')) missing.push('Strict-Transport-Security: הדפדפן לא זוכר להיכנס רק ב-https')
  if (missing.length) out.find('נמוך', 'headers', 'כותרות האבטחה של האתר', 'כולן', `חסרות: ${missing.join('; ')}`, 'app/vercel.json, headers')
  else out.pass('headers', 'כותרות האבטחה קיימות')
  out.print()
}

function code() {
  const out = report(p, 'הקוד וההיסטוריה')
  const tracked = git(p.root, ['ls-files', '-z']).split('\0').filter(Boolean)
  if (!tracked.length) out.note('אין כאן git, או שאין בו קבצים.')

  // קובצי סודות שנשמרו ב-git, היום או פעם
  const isEnv = (f) => /(^|\/)\.env($|\.)/.test(f) && !/\.(example|sample|template)$/.test(f)
  const envNow = tracked.filter((f) => isEnv(f) && f !== 'app/.env.local')
  const everAdded = [...new Set(git(p.root, ['log', '--all', '--diff-filter=A', '--name-only', '--format=', '-z']).split(/[\0\n]/).filter(Boolean))]
  const envEver = everAdded.filter((f) => isEnv(f) && f !== 'app/.env.local' && !envNow.includes(f))
  if (envNow.length) out.find('קריטי', 'env-tracked', 'קובצי סודות ב-git', 'לא נשמרים', `נשמרים: ${envNow.join(', ')}`, '.gitignore, ו-git rm --cached')
  if (envEver.length) out.find('גבוה', 'env-history', 'קובצי סודות בהיסטוריה של git', 'לא היו אף פעם', `היו פעם: ${envEver.join(', ')}. מחיקה של הקובץ לא מוחקת אותו מההיסטוריה. מחליפים את המפתחות שהיו בו`, 'היסטוריית git')
  if (!envNow.length && !envEver.length) out.pass('env', '.env לא נשמר ב-git, לא היום ולא בעבר')
  if (tracked.length && !git(p.root, ['check-ignore', '.env']).trim()) out.find('בינוני', 'env-ignore', '.env ב-.gitignore', 'רשום', 'לא רשום. השמירה הבאה עלולה לכלול אותו', '.gitignore')

  // סודות בתוכן, בכל השמירות
  const hits = new Map()
  let commit = '', file = ''
  for (const line of git(p.root, ['log', '--all', '-p', '-U0', '--no-color', '--no-ext-diff', '--format=@@commit %h']).split('\n')) {
    if (line.startsWith('@@commit ')) { commit = line.slice(9); continue }
    if (line.startsWith('+++ b/')) { file = line.slice(6); continue }
    if (!line.startsWith('+') || line.length > 200_000) continue
    for (const kind of secretsIn(line)) { const k = `${kind}|${file}`; if (!hits.has(k)) hits.set(k, commit) }
  }
  for (const [k, c] of hits) { const [kind, f] = k.split('|'); out.find('קריטי', `secret-in-git:${kind}:${f}`, 'לחפש סודות בכל השמירות ב-git', 'אין', `${kind}, בשמירה ${c}. מחליפים את המפתח בשירות עצמו: מחיקה מהקוד לא מוחקת אותו מההיסטוריה`, f) }
  if (tracked.length && !hits.size) out.pass('secret-in-git', 'אין סודות באף שמירה ב-git')

  // קבצים שעולים לאתר כמו שהם
  const pub = path.join(p.root, 'app', 'public')
  const risky = []
  const walk = (d) => { for (const e of fs.existsSync(d) ? fs.readdirSync(d, { withFileTypes: true }) : []) { const f = path.join(d, e.name); if (e.isDirectory()) walk(f); else if (/^\.env|\.(sql|xlsx?|csv|zip|bak|pem|key|log|docx?)$/i.test(e.name)) risky.push(path.relative(p.root, f).replaceAll('\\', '/')) } }
  walk(pub)
  if (risky.length) out.find('גבוה', 'public-folder', 'קבצים ב-app/public', 'רק מה שמיועד לכולם', `כל אחד יכול להוריד: ${risky.join(', ')}`, 'app/public')
  else out.pass('public-folder', 'אין קובצי מידע ב-app/public')

  // סוד במשתנה שהדפדפן מקבל, וטקסט שמוצג כ-HTML
  const src = tracked.concat(untracked()).filter((f) => /^app\/src\/.*\.(tsx?|jsx?)$/.test(f))
  const raw = []; const vite = new Set()
  for (const f of src) {
    const text = fs.existsSync(path.join(p.root, f)) ? fs.readFileSync(path.join(p.root, f), 'utf8') : ''
    text.split('\n').forEach((l, i) => { if (/dangerouslySetInnerHTML|\.innerHTML\s*=|insertAdjacentHTML|document\.write\s*\(|\beval\s*\(/.test(l) && !/^\s*(\/\/|\*)/.test(l)) raw.push(`${f}:${i + 1}`) })
    for (const m of text.matchAll(/VITE_\w*(SECRET|SERVICE|PRIVATE|TOKEN|PASSWORD)\w*/g)) vite.add(m[0])
  }
  if (raw.length) out.find('גבוה', 'raw-html', 'מקומות שמציגים טקסט כ-HTML', 'אין, או רק טקסט שכתוב בקוד', `${raw.length} מקומות. אם הטקסט מגיע מהמסד, מי שכתבה אותו מריצה קוד אצל מי שקוראת. לקרוא כל אחד`, raw.slice(0, 8).join(', '))
  else out.pass('raw-html', 'המסכים לא מציגים טקסט מהמסד כ-HTML')
  if (vite.size) out.find('קריטי', 'vite-secret', 'סודות במשתני VITE_', 'אין', `${[...vite].join(', ')}: כל משתנה VITE_ נכנס לקוד שהדפדפן מוריד`, 'app/.env.local')

  // הריפו פרטי?
  try {
    const v = JSON.parse(execFileSync('gh', ['repo', 'view', '--json', 'isPrivate'], { cwd: p.root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })).isPrivate
    if (v) out.pass('repo-private', 'הריפו ב-GitHub פרטי')
    else out.find('גבוה', 'repo-private', 'הריפו ב-GitHub', 'פרטי', 'ציבורי: כל אחד קורא את הקוד, את המבנה של המסד ואת המסמכים. את בדיקות אבטחה.md לא שומרים בו', 'GitHub, Settings')
  } catch { out.note('לא הצלחתי לבדוק ב-gh אם הריפו פרטי. בודקים לפני ששומרים את "בדיקות אבטחה.md".') }
  out.print()
}

function untracked() { return git(p.root, ['ls-files', '-z', '--others', '--exclude-standard']).split('\0').filter(Boolean) }
