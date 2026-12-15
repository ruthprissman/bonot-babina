// agent-sign-in: כניסה של סוכן הבדיקות כמשתמשת הבדיקה, בלי סיסמה ובלי כניסה במייל.
// (הסקיל qa-agent מעתיק את הקובץ כמו שהוא אל supabase/functions/agent-sign-in/index.ts.)
//
// מי שמגיעה עם מפתח הסוכן בכותרת x-agent-key מקבלת token_hash אחד, לכניסה אחת, של משתמשת
// הבדיקה בלבד. בענן, המפתח הוא Network secret של הסביבה, מוגבל לנתיב /functions/v1/agent-sign-in:
// הפרוקסי מוסיף אותו רק לבקשות לפונקציה הזו, והסוכן עצמו לא רואה אותו. (סוד על כל הכתובת של
// Supabase היה שובר את הכניסה בדפדפן, ולכן הוא מוגבל לנתיב.)
// בדפדפן: POST /auth/v1/verify עם { type: 'magiclink', token_hash }, והסשן שחוזר הוא של משתמשת
// הבדיקה, עם התפקיד שלה ברשימת המורשות.
//
// - לא נשלח שום מייל: generate_link רק מייצר את הקישור, והפונקציה מחזירה רק את ה-hash שלו.
// - מפתח שגוי, קצר או חסר, או בלי hash שמור ב-system_settings: 401, ושום דבר אחר.
// - אין כאן אפשרות לבחור משתמשת: המזהה נלקח מ-system_settings.qa_test_user_id.
// - בלי סודות בקוד: SUPABASE_URL ו-SUPABASE_SERVICE_ROLE_KEY קיימים בכל Edge Function.
// - verify_jwt כבוי (מעלים עם --no-verify-jwt): הבדיקה היא המפתח עצמו, והמפתח הציבורי ממילא ציבורי.
// - תקלה אמיתית נרשמת ביומן השגיאות (מהסקיל logs-and-errors), וכל כניסה ביומן הפעולות.

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-agent-key',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })
}

async function sha256Hex(text: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

function sameHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

const URL_ = Deno.env.get('SUPABASE_URL') ?? ''
const SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
const admin = { apikey: SERVICE, Authorization: `Bearer ${SERVICE}`, 'Content-Type': 'application/json' }

// תקלה אמיתית (לא מפתח שגוי) נרשמת ביומן השגיאות, בלי פרטים של המפתח.
async function logError(message: string, context: Record<string, unknown>) {
  try {
    await fetch(`${URL_}/rest/v1/error_log`, {
      method: 'POST',
      headers: { ...admin, Prefer: 'return=minimal' },
      body: JSON.stringify({ source: 'agent-sign-in', level: 'error', error_message: message, context }),
    })
  } catch {
    // הרישום לא מפיל את הפונקציה
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return json({ error: 'method not allowed' }, 405)

  try {
    const key = req.headers.get('x-agent-key') ?? ''

    const settingsRes = await fetch(
      `${URL_}/rest/v1/system_settings?select=key,value&key=in.(agent_key_sha256,qa_test_user_id)`,
      { headers: admin },
    )
    if (!settingsRes.ok) {
      await logError('system_settings read failed', { status: settingsRes.status })
      return json({ error: 'not available' }, 503)
    }
    const rows = (await settingsRes.json()) as { key: string; value: string | null }[]
    const stored = rows.find((r) => r.key === 'agent_key_sha256')?.value ?? ''
    const testUserId = rows.find((r) => r.key === 'qa_test_user_id')?.value ?? ''

    // נכשל סגור
    if (stored.length !== 64 || key.length < 32 || !sameHex(await sha256Hex(key), stored) || !testUserId) {
      return json({ error: 'not allowed' }, 401)
    }

    const userRes = await fetch(`${URL_}/auth/v1/admin/users/${encodeURIComponent(testUserId)}`, { headers: admin })
    const user = userRes.ok ? ((await userRes.json()) as { id?: string; email?: string }) : null
    if (!user?.email) {
      await logError('test user not found', { status: userRes.status })
      return json({ error: 'not available' }, 503)
    }

    const linkRes = await fetch(`${URL_}/auth/v1/admin/generate_link`, {
      method: 'POST',
      headers: admin,
      body: JSON.stringify({ type: 'magiclink', email: user.email }),
    })
    const link = linkRes.ok ? ((await linkRes.json()) as { hashed_token?: string; properties?: { hashed_token?: string } }) : null
    const tokenHash = link?.properties?.hashed_token ?? link?.hashed_token
    if (!tokenHash) {
      await logError('generate_link failed', { status: linkRes.status })
      return json({ error: 'not available' }, 503)
    }

    // ביומן הפעולות: כל כניסה של הסוכן, בשם משתמשת הבדיקה
    await fetch(`${URL_}/rest/v1/system_logs`, {
      method: 'POST',
      headers: { ...admin, Prefer: 'return=minimal' },
      body: JSON.stringify({
        event_type: 'user_login',
        user_id: user.id,
        metadata: { what: 'סוכן הבדיקות קיבל כניסה חד-פעמית כמשתמשת הבדיקה', agent: 'qa-agent' },
      }),
    }).catch(() => undefined)

    return json({ token_hash: tokenHash })
  } catch (e) {
    await logError(e instanceof Error ? e.message : String(e), {})
    return json({ error: 'not available' }, 503)
  }
})
