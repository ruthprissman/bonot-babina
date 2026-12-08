// עזרים משותפים לפונקציות הקבצים: תשובות, שני סוגי חיבור ל-Supabase, ובדיקת הרשאה.
// תבנית מהקורס: Claude מעתיק ל-supabase/functions/_shared/http.ts כמו שהוא.
import { createClient, type SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2'

export const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })
}

export function preflight(req: Request): Response | null {
  return req.method === 'OPTIONS' ? new Response('ok', { headers: corsHeaders }) : null
}

/** לקוח בהרשאות מלאות. עוקף RLS — לשימוש רק אחרי בדיקת הרשאה מפורשת. */
export function adminClient(): SupabaseClient {
  return createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false },
  })
}

/**
 * לקוח בזהות המשתמשת הקוראת. ‏RLS חל עליו במלואו.
 *
 * ⚠️ זה הלקוח שצריך לשמש לכל קריאה שמייצגת פעולה של המשתמשת. שימוש
 * ב-adminClient במקומו מבטל בשקט את כל מודל ההרשאות.
 */
export function userClient(req: Request): SupabaseClient {
  const authorization = req.headers.get('Authorization') ?? ''
  return createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false },
  })
}

export type Caller = { userId: string; email: string }

export async function requireUser(req: Request): Promise<Caller> {
  const client = userClient(req)
  const { data, error } = await client.auth.getUser()
  if (error || !data.user) throw new HttpError(401, 'נדרשת התחברות')
  return { userId: data.user.id, email: data.user.email ?? '' }
}

/**
 * בדיקה שלמשתמשת יש אחד מהתפקידים. משתמשת באותה פונקציה has_role שהכללים
 * במסד משתמשים בה (הסקיל permissions), כדי שלא יהיו שני מקורות אמת להרשאות.
 */
export async function requireRole(req: Request, roles: readonly string[]): Promise<void> {
  const client = userClient(req)
  for (const role of roles) {
    const { data, error } = await client.rpc('has_role', { p_role: role })
    if (error) throw new HttpError(500, `בדיקת ההרשאה נכשלה: ${error.message}`)
    if (data === true) return
  }
  throw new HttpError(403, 'אין לך הרשאה לפעולה הזו')
}

export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message)
  }
}

/** תשובת שגיאה. 4xx = תשובה למשתמשת. כל השאר = תקלה, עם הודעה כללית. */
export function errorResponse(error: unknown): Response {
  if (error instanceof HttpError) return json({ error: error.message }, error.status)
  console.error(error)
  return json({ error: 'הפעולה לא הצליחה. נסי שוב בעוד רגע.' }, 500)
}
