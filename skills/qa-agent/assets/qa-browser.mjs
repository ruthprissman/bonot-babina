// סוכן הבדיקות (qa-agent): הדפדפן, הכניסה כמשתמשת הבדיקה, וצילום מסך בלי מידע אמיתי.
// (הסקיל qa-agent מעתיק את הקובץ כמו שהוא אל scripts/qa-agent/qa-browser.mjs.)
//
// לא תלות של המערכת: playwright-core מותקן בכל ריצה מחוץ לריפו, וכרום כבר קיים בענן.
//   npm i --prefix /tmp/qa playwright-core
//   import * as qa from '<הריפו>/scripts/qa-agent/qa-browser.mjs'
//   const { browser, page, tls } = await qa.openBrowser('desktop')
//   await qa.signIn(page)
//
// משתני סביבה: APP_URL, SUPABASE_URL, SUPABASE_ANON_KEY. שלושתם ציבוריים, והפרומפט של המשימה
// מגדיר אותם (export) לפני ההרצה.
// מפתח הסוכן לא נמצא כאן: בענן הוא Network secret, מוגבל לנתיב /functions/v1/agent-sign-in, והפרוקסי
// מוסיף אותו (כותרת x-agent-key) רק לבקשות לפונקציית הכניסה. רק בבדיקה על המחשב: AGENT_KEY, ואז
// הקוד מוסיף את הכותרת בעצמו.
// כרום: CHROME_PATH (בענן /usr/bin/google-chrome, והפרומפט מגדיר אותו אם חסר). פרוקסי: HTTPS_PROXY, אם יש.
//
// הכללים, גם בקוד שכותבים סביב הקובץ הזה:
// - לא לוחצים "הצגה" על ערך מוצפן, ולא נוגעים ברשומה שהשם שלה לא מתחיל ב"בדיקה אוטומטית".
// - צילום מסך רק דרך safeShot: כל טקסט מטושטש, חוץ מכפתורים, הודעות ושורות של "בדיקה אוטומטית".
// - הדפדפן מסמן את עצמו (bdika-qa-agent), כדי ששגיאות שהוא גורם, גם לפני הכניסה, לא יגיעו לסוכן התיקונים.

const PW = process.env.PLAYWRIGHT_CORE || '/tmp/qa/node_modules/playwright-core/index.mjs'
const { chromium } = await import(PW)

export const QA_MARK = 'bdika-qa-agent'
// הסימן המלא, לא המילה "בדיקה" לבד: רשומה אמיתית כמו "לקבוע בדיקה" חייבת להישאר מטושטשת.
export const TEST_PREFIX = 'בדיקה אוטומטית'

export const VIEWPORTS = {
  phone: { width: 390, height: 844, isMobile: true, hasTouch: true },
  tablet: { width: 768, height: 1024, isMobile: true, hasTouch: true },
  desktop: { width: 1440, height: 900, isMobile: false, hasTouch: false },
}

function env(name) {
  const v = process.env[name]
  if (!v) throw new Error(`חסר משתנה סביבה: ${name}`)
  return v.replace(/\/+$/, '')
}

/** הפרוקסי של הענן, בצורה ש-Playwright מקבל (שם משתמש וסיסמה בנפרד). null: אין פרוקסי. */
function proxyFromEnv() {
  const raw = process.env.HTTPS_PROXY || process.env.https_proxy || process.env.HTTP_PROXY || process.env.http_proxy
  if (!raw) return null
  const u = new URL(raw)
  const bypass = process.env.NO_PROXY || process.env.no_proxy
  return {
    server: `${u.protocol}//${u.host}`,
    username: u.username ? decodeURIComponent(u.username) : undefined,
    password: u.password ? decodeURIComponent(u.password) : undefined,
    bypass: bypass || undefined,
  }
}

/** שגיאות מהדפדפן בזמן הבדיקה (לדוח). */
export const errors = []

async function launch(size, ignoreCert) {
  const vp = VIEWPORTS[size] ?? VIEWPORTS.desktop
  const proxy = proxyFromEnv()
  const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.CHROME_PATH || undefined,
    proxy: proxy ?? undefined,
    args: ignoreCert ? ['--ignore-certificate-errors'] : [],
  })
  const ua = `Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${browser.version()} Safari/537.36 ${QA_MARK}`
  const context = await browser.newContext({
    viewport: { width: vp.width, height: vp.height },
    isMobile: vp.isMobile,
    hasTouch: vp.hasTouch,
    locale: 'he-IL',
    timezoneId: 'Asia/Jerusalem',
    userAgent: ua,
    ignoreHTTPSErrors: ignoreCert,
  })
  const page = await context.newPage()
  page.on('pageerror', (e) => errors.push({ kind: 'pageerror', text: e.message, url: page.url() }))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push({ kind: 'console', text: m.text(), url: page.url() })
  })
  return { browser, context, page, proxy: proxy ? proxy.server : null }
}

/**
 * כרום חדש בגודל המבוקש, כבר בכתובת של המערכת. מחזיר { browser, context, page, tls, proxy }.
 * tls: 'normal' אם כרום סומך על התעודה של הפרוקסי בענן, 'ignore-cert-errors' אם רק בלי בדיקת תעודה.
 */
export async function openBrowser(size = 'desktop') {
  const appUrl = env('APP_URL')
  const first = await launch(size, false)
  try {
    await first.page.goto(appUrl + '/', { waitUntil: 'domcontentloaded', timeout: 30000 })
    return { ...first, tls: 'normal' }
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    if (!/CERT|SSL|certificate/i.test(msg)) {
      await first.browser.close()
      throw e
    }
    await first.browser.close()
    const second = await launch(size, true)
    await second.page.goto(appUrl + '/', { waitUntil: 'domcontentloaded', timeout: 30000 })
    return { ...second, tls: 'ignore-cert-errors', firstError: msg.split('\n')[0] }
  }
}

/**
 * כניסה כמשתמשת הבדיקה, בלי סיסמה ובלי מייל:
 * 1. הפונקציה agent-sign-in (עם מפתח הסוכן בכותרת) מחזירה token_hash חד-פעמי. היא Edge Function,
 *    ${SUPABASE_URL}/functions/v1/agent-sign-in. כתובת אחרת: AGENT_SIGN_IN_URL.
 * 2. POST /auth/v1/verify עם { type: 'magiclink', token_hash } מחזיר סשן.
 * 3. הסשן נשמר במקום שבו המערכת מחפשת אותו (sb-<project>-auth-token), ורענון.
 * tokenHash: אם כבר הושג מחוץ לדפדפן (curl), מדלגים על שלב 1.
 */
export async function signIn(page, { tokenHash } = {}) {
  const appUrl = env('APP_URL')
  const supabaseUrl = env('SUPABASE_URL')
  const anonKey = env('SUPABASE_ANON_KEY')
  const localKey = process.env.AGENT_KEY || null
  const signInUrl = process.env.AGENT_SIGN_IN_URL || `${supabaseUrl}/functions/v1/agent-sign-in`

  if (!page.url().startsWith(appUrl)) await page.goto(appUrl + '/', { waitUntil: 'domcontentloaded' })
  const result = await page.evaluate(
    async ({ supabaseUrl, anonKey, localKey, tokenHash, signInUrl }) => {
      let hash = tokenHash
      if (!hash) {
        const headers = { apikey: anonKey, Authorization: `Bearer ${anonKey}`, 'Content-Type': 'application/json' }
        if (localKey) headers['x-agent-key'] = localKey
        const r = await fetch(signInUrl, { method: 'POST', headers, body: '{}' })
        const b = await r.json().catch(() => ({}))
        if (!r.ok || !b.token_hash) return { ok: false, step: 'agent-sign-in', status: r.status, msg: b.error || null }
        hash = b.token_hash
      }
      const v = await fetch(`${supabaseUrl}/auth/v1/verify`, {
        method: 'POST',
        headers: { apikey: anonKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'magiclink', token_hash: hash }),
      })
      const session = await v.json().catch(() => ({}))
      if (!v.ok || !session.access_token) {
        return { ok: false, step: 'verify', status: v.status, msg: session.error_code || session.msg || null }
      }
      const ref = new URL(supabaseUrl).hostname.split('.')[0]
      localStorage.setItem(`sb-${ref}-auth-token`, JSON.stringify(session))
      return { ok: true, userId: session.user?.id ?? null }
    },
    { supabaseUrl, anonKey, localKey, tokenHash: tokenHash ?? null, signInUrl },
  )
  if (!result.ok) throw new Error(`הכניסה של משתמשת הבדיקה נכשלה בשלב ${result.step}: ${result.status} ${result.msg ?? ''}`)
  await page.reload({ waitUntil: 'networkidle' })
  return result
}

/** קריאה ל-Supabase בשם משתמשת הבדיקה (הסשן מהדף). init: { method, body, prefer }. */
export async function rest(page, path, init = {}) {
  const supabaseUrl = env('SUPABASE_URL')
  const anonKey = env('SUPABASE_ANON_KEY')
  return page.evaluate(
    async ({ supabaseUrl, anonKey, path, init }) => {
      const ref = new URL(supabaseUrl).hostname.split('.')[0]
      const session = JSON.parse(localStorage.getItem(`sb-${ref}-auth-token`) || 'null')
      const res = await fetch(`${supabaseUrl}/rest/v1/${path}`, {
        method: init.method || 'GET',
        headers: {
          apikey: anonKey,
          Authorization: `Bearer ${session?.access_token ?? anonKey}`,
          'Content-Type': 'application/json',
          Prefer: init.prefer || 'return=representation',
        },
        body: init.body ? JSON.stringify(init.body) : undefined,
      })
      const text = await res.text()
      let data = null
      try {
        data = text ? JSON.parse(text) : null
      } catch {
        data = text
      }
      return { status: res.status, ok: res.ok, data }
    },
    { supabaseUrl, anonKey, path, init },
  )
}

/**
 * צילום מסך בלי מידע אמיתי: כל טקסט מטושטש (גם כותרות ותפריט), חוץ מכותרות טבלה, כפתורים,
 * הודעות, ושורות שיש בהן "בדיקה אוטומטית". מחכה שהמסך יסיים להיטען, מצלם מלמעלה, ואחרי הצילום
 * הטשטוש יורד. מחזיר את הנתיב.
 */
export async function safeShot(page, file) {
  // קודם שהמסך יסיים להיטען: בלי "טוען…" גלוי, עד 10 שניות. לא נגמר: נרשם ב-errors, ומצלמים בכל זאת.
  try {
    await page.waitForFunction(
      () =>
        ![...document.querySelectorAll('body *')].some(
          (el) => el.childElementCount === 0 && el.offsetParent !== null && /טוען/.test(el.textContent || ''),
        ),
      null,
      { timeout: 10000 },
    )
  } catch {
    errors.push({ kind: 'still-loading', text: `המסך עוד הראה "טוען…" אחרי 10 שניות (${file})`, url: page.url() })
  }
  // מלמעלה, כדי שתפריט קבוע לא יצויר באמצע צילום של כל הדף
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.evaluate((prefix) => {
    // כותרות ותפריטים לא נשמרים: בכרטיס, הכותרת היא שם הלקוחה, ובמערכות אחרות יש בתפריט שמות.
    const keepSel = 'th,button,label,[role="alert"],[role="status"]'
    // "שורה": הרכיב הקטן שמחזיק רשומה אחת. רק שורה קצרה שיש בה "בדיקה אוטומטית" נשארת חדה.
    const rowSel = 'tr,li,[class*="item"],[class*="row"]'
    const all = document.body.querySelectorAll('*')
    for (const el of all) {
      const own = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join(' ').trim()
      const isField = el.matches('input,textarea,select')
      if (!own && !isField) continue
      if (el.closest(keepSel) && !isField) continue
      if (own.includes(prefix)) continue
      const row = el.closest(rowSel)
      if (row && row.textContent.length < 400 && row.textContent.includes(prefix)) continue
      el.setAttribute('data-qa-blur', '')
    }
    const style = document.createElement('style')
    style.id = 'qa-blur-style'
    style.textContent = '[data-qa-blur]{filter:blur(6px)!important}'
    document.head.appendChild(style)
  }, TEST_PREFIX)
  await page.screenshot({ path: file, fullPage: true })
  await page.evaluate(() => {
    document.getElementById('qa-blur-style')?.remove()
    for (const el of document.querySelectorAll('[data-qa-blur]')) el.removeAttribute('data-qa-blur')
  })
  return file
}

/** האם יש גלילה לרוחב (סימן לתצוגה שבורה בגודל הזה). */
export async function hasHorizontalScroll(page) {
  return page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)
}
