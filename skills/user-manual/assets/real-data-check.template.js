// לא מועתק למערכת. Claude מדביק את הפונקציה בכלי של Playwright שמריץ קוד בדף
// (browser_evaluate), רגע לפני כל צילום. צילום נשמר רק כשהיא מחזירה hits: 0.
//
// מה היא עושה: מבקשת מהמסד, עם החיבור של מי שמחוברת בדפדפן (בעלת העסק), את הערכים
// שמזהים אנשים אמיתיים: שמות, טלפונים ומיילים של כל השורות שאינן רשומות בדיקה. ובודקת
// שאף אחד מהם לא מופיע בטקסט שרואים עכשיו במסך.
// הערכים נשארים בתוך הדף. היא מחזירה רק מספרים, ואיפה במסך נמצאה התאמה (שם התגית
// והסגנון), בלי הטקסט עצמו. כך שום מידע אמיתי לא עובר בשיחה.
//
// ⚠️ SUPABASE_URL ו-PUBLIC_KEY: מ-app/.env.local (הכתובת, והמפתח הציבורי בלבד, שגם
//    ככה נמצא בדפדפן). אף פעם לא מפתח service_role ולא הטוקן.
// ⚠️ SOURCES: לפי "תכנון הטבלאות.md". כל טבלה שיש בה פרטים שמזהים אדם או עסק:
//    table: שם הטבלה. columns: העמודות שמזהות (שם, טלפון, מייל, שם העסק, כתובת, ת"ז).
//    markColumn: העמודה שבה רשומת בדיקה מתחילה ב-MARK. שורות כאלה לא נבדקות. רק "מתחילה":
//    שם אמיתי שיש בו את המילה באמצע (וגם "משתמשת בדיקה" של סוכן הבדיקות) נבדק, ומונע צילום.
//    exceptMe: true ברשימת המורשות, כדי שהשם שלה עצמה (בפס העליון) לא ייחשב.
// ⚠️ MARK: מה שמסמן רשומת בדיקה. בדרך כלל 'בדיקה'.

async () => {
  const SUPABASE_URL = 'https://<ref>.supabase.co' // ⚠️
  const PUBLIC_KEY = '<המפתח הציבורי>' // ⚠️
  const SOURCES = [
    { table: 'clients', columns: ['name', 'phone', 'email'], markColumn: 'name' }, // ⚠️
    { table: 'allowed_users', columns: ['full_name', 'email'], markColumn: 'full_name', exceptMe: true }, // ⚠️
  ]
  const MARK = 'בדיקה' // ⚠️

  // החיבור של מי שמחוברת: המפתח של Supabase בדפדפן (sb-...-auth-token)
  const storageKey = Object.keys(localStorage).find((k) => /^sb-.+-auth-token$/.test(k))
  if (!storageKey) return { error: 'no-session' }
  let raw = localStorage.getItem(storageKey) || ''
  if (raw.startsWith('base64-')) raw = atob(raw.slice(7))
  const session = JSON.parse(raw)
  const token = session.access_token
  const myEmail = String(session.user?.email || '').toLowerCase()
  if (!token) return { error: 'no-session' }

  const onlyDigits = (s) => {
    let d = String(s).replace(/\D/g, '')
    if (d.startsWith('972')) d = `0${d.slice(3)}`
    return d
  }

  // הערכים האמיתיים
  const texts = new Set()
  const phones = new Set()
  for (const src of SOURCES) {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/${src.table}?select=${src.columns.join(',')}`, {
      headers: { apikey: PUBLIC_KEY, Authorization: `Bearer ${token}` },
    })
    if (!res.ok) return { error: `read-failed:${src.table}:${res.status}` }
    const rows = await res.json()
    for (const row of rows) {
      if (String(row[src.markColumn] ?? '').startsWith(MARK)) continue
      if (src.exceptMe && Object.values(row).some((v) => String(v ?? '').toLowerCase() === myEmail)) continue
      for (const c of src.columns) {
        const v = String(row[c] ?? '').trim()
        if (!v) continue
        const d = onlyDigits(v)
        if (d.length >= 7 && d.length >= v.replace(/\s/g, '').length - 4) phones.add(d)
        else if (v.length >= 3) texts.add(v.toLowerCase())
      }
    }
  }

  // הטקסט שרואים עכשיו: רק מה שמוצג, ובתיבת בחירה רק האפשרות שנבחרה
  const parts = []
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const el = n.parentElement
    if (!el || !n.textContent.trim()) continue
    if (el.closest('script, style, noscript, template')) continue
    const option = el.closest('option')
    if (option && !option.selected) continue
    if (el.checkVisibility && !el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) continue
    parts.push({ text: n.textContent, el })
  }
  for (const field of document.querySelectorAll('input, textarea')) {
    if (field.value && (!field.checkVisibility || field.checkVisibility())) parts.push({ text: field.value, el: field })
  }

  const has = (text) => {
    const lower = text.toLowerCase()
    for (const v of texts) if (lower.includes(v)) return true
    for (const m of text.match(/\+?\d[\d\s\-().]{5,}\d/g) || []) if (phones.has(onlyDigits(m))) return true
    return false
  }

  // hits: כמה קטעי טקסט במסך מכילים ערך אמיתי. where: איפה, בלי הטקסט
  let hits = 0
  const where = new Set()
  for (const p of parts) {
    if (!has(p.text)) continue
    hits++
    where.add(`${p.el.tagName.toLowerCase()}${p.el.className ? `.${String(p.el.className).split(' ').join('.')}` : ''}`)
  }
  // ערך שמפוצל בין שני קטעים (למשל טלפון בתוך <bdi>) נתפס בבדיקה של כל הטקסט יחד
  if (hits === 0 && has(parts.map((p) => p.text).join(' '))) hits = 1

  return { checked: texts.size + phones.size, hits, where: [...where].slice(0, 10) }
}
