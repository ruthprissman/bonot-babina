// החלק המשותף של כל הבדיקות: מה מותר לבדוק, כמה בקשות, ואיך כותבים ממצא.
// Node 18 ומעלה, בלי שום התקנה. רץ מהתיקייה של המערכת (זו שיש בה app/.env.local).
//
//   node security-lib.mjs confirm --system "<שם המערכת>" --site https://<הכתובת בייצור>
//   node security-lib.mjs page           מכין את הבדיקות שרצות מתוך המערכת, ב-app/.security-tests
//   node security-lib.mjs page --remove  מוחק אותן
//   node security-lib.mjs status
//   node security-lib.mjs forget
//
// הגבולות נאכפים כאן, בקוד, ולא רק כתובים בסקיל:
//   • רק הפרויקט שכתוב ב-app/.env.local של התיקייה הזו, ורק אתר שכתוב בקבצים שלה ושהקוד שלו מתחבר לפרויקט הזה.
//   • בלי אישור (confirm) שום בדיקה לא רצה. האישור הוא לפרויקט הזה, ל-12 שעות.
//   • עד 60 בקשות להרצה, עם הפסקה של 300 אלפיות שנייה בין אחת לאחרת.
//   • המפתח הציבורי, הטוקן וכל מה שנראה כמו מפתח לא מודפסים אף פעם.

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath, pathToFileURL } from 'node:url'

const MAX_REQUESTS = 60
const PAUSE_MS = 300
const CONFIRM_HOURS = 12
export const MARKER = 'security-check-'

const isLoopback = (h) => h === '127.0.0.1' || h === 'localhost' || h === '[::1]'

export function stop(message) {
  console.log(`עצרתי: ${message}`)
  process.exit(2)
}

function readEnv(file, name) {
  if (!fs.existsSync(file)) return ''
  const line = fs.readFileSync(file, 'utf8').split(/\r?\n/).find((l) => l.startsWith(`${name}=`))
  return line ? line.slice(name.length + 1).trim().replace(/^["']|["']$/g, '') : ''
}

/** הפרויקט של התיקייה הזו. הכתובת והמפתח הציבורי מ-app/.env.local, ולא מפרמטר. */
export function project() {
  const root = process.cwd()
  const envFile = path.join(root, 'app', '.env.local')
  if (!fs.existsSync(envFile)) stop('אין כאן app/.env.local. צריך להריץ מהתיקייה של המערכת.')
  const base = readEnv(envFile, 'VITE_SUPABASE_URL').replace(/\/+$/, '')
  const anon = readEnv(envFile, 'VITE_SUPABASE_ANON_KEY') || readEnv(envFile, 'VITE_SUPABASE_PUBLISHABLE_KEY')
  let host = ''
  try { host = new URL(base).hostname } catch { stop('VITE_SUPABASE_URL ב-app/.env.local אינה כתובת.') }
  const ref = /^https:\/\/([a-z0-9]{15,30})\.supabase\.co$/.exec(base)?.[1] ?? (isLoopback(host) ? 'local' : '')
  if (!ref) stop('הכתובת ב-app/.env.local אינה פרויקט של Supabase (https://<ref>.supabase.co).')
  if (!anon) stop('אין מפתח ציבורי ב-app/.env.local.')
  if (/^sb_secret_/.test(anon) || jwtRole(anon) === 'service_role') {
    stop('ב-app/.env.local יש מפתח סודי במקום המפתח הציבורי. זה ממצא קריטי בפני עצמו: מחליפים אותו ב-Supabase, ומתקנים את הקובץ, לפני הכול.')
  }
  return { root, base, anon, ref, local: ref === 'local' }
}

export function jwtRole(token) {
  try { return JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8')).role ?? '' } catch { return '' }
}

const stateDir = (p) => path.join(os.tmpdir(), `security-tests-${p.ref}`)
const stateFile = (p) => path.join(stateDir(p), 'state.json')
export function readState(p) {
  try { return JSON.parse(fs.readFileSync(stateFile(p), 'utf8')) } catch { return {} }
}
export function writeState(p, patch) {
  fs.mkdirSync(stateDir(p), { recursive: true })
  fs.writeFileSync(stateFile(p), JSON.stringify({ ...readState(p), ...patch }, null, 1))
}

/** עוצר אם היא עוד לא אישרה שהמערכת שלה, או שהאישור לא של הפרויקט ושל התיקייה האלה. */
export function requireConfirmed(p) {
  const s = readState(p)
  const fresh = s.confirmedAt && Date.now() - Date.parse(s.confirmedAt) < CONFIRM_HOURS * 3_600_000
  if (!fresh || s.ref !== p.ref || s.root !== p.root || !s.system) {
    stop('אין אישור למערכת הזו. קודם שואלים אותה אם המערכת שלה ומה שמה, ומריצים confirm.')
  }
  return s
}

/** הכתובת בייצור חייבת להיות כתובה בקבצים של התיקייה הזו. */
function siteIsWrittenHere(root, host) {
  const skip = new Set(['node_modules', 'dist', '.git', '.vercel', 'playwright-report'])
  const walk = (dir, depth) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (skip.has(e.name)) continue
      const full = path.join(dir, e.name)
      if (e.isDirectory()) { if (depth < 6 && walk(full, depth + 1)) return true; continue }
      if (!/\.(md|html|txt|xml|json|ts|tsx|js|mjs|sql|toml|ya?ml)$/i.test(e.name) || /^\.env/.test(e.name)) continue
      if (fs.statSync(full).size < 2_000_000 && fs.readFileSync(full, 'utf8').includes(host)) return true
    }
    return false
  }
  return walk(root, 0)
}

/** דף הבית וקובצי ה-js שלו. mine: בקוד של האתר כתובה הכתובת של הפרויקט מ-app/.env.local. */
export async function readSite(p, site, get) {
  const home = await get(`${site}/`)
  if (home.status >= 300 && home.status < 400) stop('הכתובת מפנה לכתובת אחרת, למשל עם www או בלי. משתמשים בכתובת שאליה מגיעים בסוף.')
  if (home.status !== 200) stop(`האתר ענה ${home.status || 'בשגיאה'}. בודקים את הכתובת.`)
  const wanted = new URL(p.base).host
  const queue = [...home.text.matchAll(/(?:src|href)="([^"]+\.js)"/g)].map((m) => new URL(m[1], `${site}/`)).filter((u) => u.origin === site).map(String)
  const seen = new Map()
  let mine = home.text.includes(wanted)
  while (queue.length && seen.size < 8) {
    const u = queue.shift()
    if (seen.has(u)) continue
    const r = await get(u)
    seen.set(u, r)
    if (r.text.includes(wanted)) mine = true
    for (const m of r.text.matchAll(/["'`(]((?:\.\/|\/?assets\/)[\w.-]+\.js)["'`)]/g)) {
      const next = String(new URL(m[1].replace(/^assets\//, '/assets/'), u))
      if (!seen.has(next)) queue.push(next)
    }
  }
  return { home, seen, mine }
}

async function confirm(args) {
  const p = project()
  const system = String(args.system ?? '').trim()
  if (system.length < 2) stop('חסר שם המערכת, כמו שהיא כתבה אותו: --system "<שם>".')
  let site
  try { site = new URL(String(args.site ?? '')) } catch { stop('חסרה הכתובת בייצור: --site https://...') }
  if (site.protocol !== 'https:' && !isLoopback(site.hostname)) stop('הכתובת בייצור מתחילה ב-https.')
  if (isLoopback(site.hostname) && !p.local) stop('הכתובת בייצור אינה localhost.')
  if (!siteIsWrittenHere(p.root, site.host)) stop(`הכתובת ${site.host} לא כתובה באף קובץ של התיקייה הזו. בודקים רק את המערכת שהתיקייה הזו שלה.`)
  // כתובת יכולה להיות כתובה בקובץ גם בתור קישור לאתר אחר. לכן פותחים את האתר, כמו דפדפן, ומחפשים בו את הפרויקט הזה
  const { mine } = await readSite(p, site.origin, async (u) => {
    await sleep(PAUSE_MS)
    const r = await fetch(u, { redirect: 'manual', signal: AbortSignal.timeout(20_000) }).catch(() => null)
    return { status: r?.status ?? 0, text: r ? (await r.text()).slice(0, 6_000_000) : '' }
  })
  if (!mine) stop(`הקוד של ${site.host} לא מתחבר לפרויקט ה-Supabase של התיקייה הזו. לא בודקים אותו.`)
  writeState(p, { ref: p.ref, root: p.root, system, site: site.origin, confirmedAt: new Date().toISOString() })
  console.log(`אושר: "${system}", הפרויקט ${p.ref}, הכתובת ${site.origin}. האישור ל-${CONFIRM_HOURS} שעות.`)
}

// ---- בקשות ---------------------------------------------------------------------------

let used = 0
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
export const requestsUsed = () => used

/** בקשה אחת, רק לפרויקט הזה או לכתובת בייצור שאושרה. לא עוקבת אחרי הפניה לאתר אחר. */
export async function request(p, url, init = {}) {
  const s = requireConfirmed(p)
  const u = new URL(url)
  const allowed = [new URL(p.base).host, s.site ? new URL(s.site).host : '']
  if (!allowed.includes(u.host)) stop(`${u.host} לא שייך למערכת הזו. לא נשלחה בקשה.`)
  if (used >= MAX_REQUESTS) stop(`הגענו ל-${MAX_REQUESTS} בקשות בהרצה הזו. זה הגבול.`)
  used++
  await sleep(PAUSE_MS)
  const res = await fetch(u, { redirect: 'manual', ...init, signal: AbortSignal.timeout(20_000) }).catch(() => null)
  if (!res) return { status: 0, headers: new Headers(), text: '', json: () => null }
  const text = init.method === 'HEAD' ? '' : (await res.text()).slice(0, init.maxChars ?? 200_000)
  return { status: res.status, headers: res.headers, text, json: () => { try { return JSON.parse(text) } catch { return null } } }
}

/** השרת לא ענה, או ענה בתקלה. זו לא חסימה, ולכן אף פעם לא "עבר": כותבים "לא נבדק". */
export const noAnswer = (r) => r.status === 0 || r.status >= 500

/** SQL דרך ה-Management API, עם הטוקן שב-.env. הטוקן לא מודפס, ותשובת שגיאה מוחזרת כטקסט. */
export async function sql(p, query) {
  requireConfirmed(p)
  let url = `https://api.supabase.com/v1/projects/${p.ref}/database/query`
  let token = readEnv(path.join(p.root, '.env'), 'SUPABASE_ACCESS_TOKEN')
  if (p.local) {
    // לבדיקה של הסקיל עצמו, מול מסד במחשב. כתובת אחרת לא מתקבלת כאן.
    url = process.env.SECURITY_TESTS_LOCAL_SQL ?? ''
    if (!url || !isLoopback(new URL(url).hostname)) stop('פרויקט במחשב: חסרה SECURITY_TESTS_LOCAL_SQL, והיא חייבת להיות במחשב הזה.')
    token ||= 'local'
  }
  if (!token) return { ok: false, reason: 'no_token', text: '' }
  const res = await fetch(url, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query }),
    signal: AbortSignal.timeout(90_000),
  })
  const text = await res.text()
  if (res.status === 401 || res.status === 403) return { ok: false, reason: 'token_refused', text: '' }
  let rows = null
  try { rows = JSON.parse(text) } catch { /* לא JSON */ }
  return { ok: res.ok, reason: res.ok ? '' : 'sql_error', rows, text }
}

export const sqlFailed = (r) =>
  r.reason === 'no_token' ? 'אין טוקן של Supabase ב-.env.' : r.reason === 'token_refused' ? 'Supabase לא קיבלה את הטוקן. יוצרים טוקן חדש.' : `המסד החזיר שגיאה: ${redact(r.text).slice(0, 300)}`

/** מסתיר כל מה שנראה כמו מפתח, טוקן או כתובת מייל. */
export function redact(s) {
  return String(s ?? '')
    .replace(/eyJ[\w-]{10,}\.[\w-]{10,}\.[\w-]*/g, '[מפתח]')
    .replace(/\b(sb_(secret|publishable)_|sbp_|sk-|sk_live_|sk_test_|re_|xkeysib-|AIza|ghp_|github_pat_|whsec_)[\w-]{8,}/g, '[מפתח]')
    .replace(/[^\s@"'<>,;:()]+@[^\s@"'<>,;:()]+\.[a-z]{2,}/gi, '[מייל]')
}

// ---- ממצאים ---------------------------------------------------------------------------

export const LEVELS = ['קריטי', 'גבוה', 'בינוני', 'נמוך']

/** אוסף ממצאים. key קבוע לכל ממצא, כדי להשוות אחרי התיקון. */
export function report(p, part) {
  const findings = []
  const passed = []
  const notes = []
  let partial = false
  return {
    find: (level, key, tried, expected, got, where = '') => findings.push({ level, key, tried, expected, got: redact(got), where }),
    pass: (key, text) => passed.push({ key, text }),
    note: (text) => notes.push(redact(text)),
    /** משהו לא נענה: לא עבר ולא נכשל. */
    silent: (text) => { partial = true; notes.push(redact(text)) },
    print() {
      findings.sort((a, b) => LEVELS.indexOf(a.level) - LEVELS.indexOf(b.level))
      const before = readState(p).results?.[part]
      const known = new Set((before?.findings ?? []).map((f) => f.key))
      const now = new Set(findings.map((f) => f.key))
      console.log(`\n== ${part} · ${findings.length} ממצאים · ${passed.length} בדיקות עברו · ${used} בקשות ==`)
      for (const f of findings) {
        console.log(`\n[${f.level}] ${f.key}${known.has(f.key) ? ' (גם בהרצה הקודמת)' : ''}`)
        console.log(`  ניסיתי:   ${f.tried}`)
        console.log(`  אמור:     ${f.expected}`)
        console.log(`  קרה:      ${f.got}`)
        if (f.where) console.log(`  איפה:     ${f.where}`)
      }
      if (passed.length) console.log(`\nעברו:\n${passed.map((x) => `  ${x.text}`).join('\n')}`)
      if (notes.length) console.log(`\nלדעת:\n${notes.map((n) => `  ${n}`).join('\n')}`)
      const closed = [...known].filter((k) => !now.has(k))
      if (closed.length && partial) console.log(`\nחלק מהבדיקות לא נענו, ולכן אי אפשר לדעת אם אלה נסגרו: ${closed.join(', ')}. מריצים שוב.`)
      else if (closed.length) console.log(`\nהיו בהרצה הקודמת, ועכשיו לא: ${closed.join(', ')}`)
      writeState(p, { results: { ...(readState(p).results ?? {}), [part]: { at: new Date().toISOString(), findings: partial ? [...findings, ...(before?.findings ?? []).filter((f) => !now.has(f.key))] : findings, passed: passed.map((x) => x.key) } } })
    },
  }
}

/** מעתיק את הבדיקות שרצות בתוך המערכת לתיקייה שלא נשמרת ב-git, עם האישור שלה בתוכן. */
function page(args) {
  const p = project()
  const dir = path.join(p.root, 'app', '.security-tests')
  if (args.remove) { fs.rmSync(dir, { recursive: true, force: true }); console.log('app/.security-tests נמחקה.'); return }
  const s = requireConfirmed(p)
  const here = path.dirname(fileURLToPath(import.meta.url))
  fs.mkdirSync(dir, { recursive: true })
  for (const f of ['in-page.js', 'file-signature.ts']) fs.copyFileSync(path.join(here, f), path.join(dir, f))
  const until = Date.parse(s.confirmedAt) + CONFIRM_HOURS * 3_600_000
  fs.writeFileSync(path.join(dir, 'confirmed.js'), `export const confirmed = ${JSON.stringify({ host: new URL(p.base).host, until })}\n`)
  const ex = git(p.root, ['rev-parse', '--git-path', 'info/exclude']).trim()
  if (ex) {
    const file = path.resolve(p.root, ex)
    const now = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : ''
    if (!now.includes('app/.security-tests/')) { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, `${now}${now && !now.endsWith('\n') ? '\n' : ''}app/.security-tests/\n`) }
  }
  console.log('מוכן: app/.security-tests. התיקייה לא נשמרת ב-git.')
}

export function parseArgs(argv = process.argv.slice(2)) {
  const out = { _: [] }
  for (let i = 0; i < argv.length; i++) {
    if (!argv[i].startsWith('--')) { out._.push(argv[i]); continue }
    const name = argv[i].slice(2)
    out[name] = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : true
  }
  return out
}

export function git(root, args) {
  try { return execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 200 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] }) } catch { return '' }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = parseArgs()
  if (args._[0] === 'confirm') await confirm(args)
  else if (args._[0] === 'page') page(args)
  else if (args._[0] === 'status') {
    const p = project(); const s = readState(p)
    console.log(s.system ? `אושר: "${s.system}", ${s.site}, ב-${s.confirmedAt}` : 'עוד אין אישור.')
    for (const [part, r] of Object.entries(s.results ?? {})) console.log(`${part}: ${r.findings.length} ממצאים, ${r.at}`)
  } else if (args._[0] === 'forget') {
    const p = project(); fs.rmSync(stateDir(p), { recursive: true, force: true }); console.log('נמחק.')
  } else console.log('confirm --system "<שם>" --site https://<כתובת> | page [--remove] | status | forget')
}
