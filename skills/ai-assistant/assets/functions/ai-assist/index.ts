// יעד: supabase/functions/ai-assist/index.ts
//
// הפונקציה בשרת של העוזר: מקבלת "איזו משימה, על איזו רשומה", ומחזירה טיוטה.
// תבנית מהקורס. Claude מעתיק כמו שהוא. מה שמשתנה ממערכת למערכת נמצא ב-config.ts.
//
// הסדר, ואף צעד לא מדלג על הקודם. עד צעד 6 לא יוצא כסף:
//   1. מי לחצה: המשתמשת המחוברת (הכניסה שלה, JWT). אין? 401.
//   2. מה ביקשה: משימה שקיימת ב-config.ts, ומזהה תקין.
//   3. מותר לה: אחד התפקידים של המשימה (has_role, מהסקיל permissions). לא? 403.
//   4. ההגדרות שלמות: יש מודל ויש מפתח בסודות.
//   5. המגבלה לשעה: ai_usage_take. עברה? 429.
//   6. המידע: רק מה שהיא רשאית לראות (RLS), רק העמודות שב-config.ts. לא נמצא? 404.
//   7. המודל: הנחיות + מידע, ובחזרה טקסט בלבד.
//   8. רישום: ai_usage_finish, ויומן הפעולות. בלי התוכן.
//
// ⚠️ המודל לא כותב למסד ולא מבצע שום פעולה. הוא מחזיר טקסט, והטקסט מוצג כטיוטה.
//    שמירה, אם יש, היא לחיצה שלה, בדרך הרגילה של המסך.
// ⚠️ המפתח הסודי של Supabase לא מופיע כאן. רק ב-_shared/log-error.ts, שכותב ליומן השגיאות.

import { createClient, type SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { logFunctionError } from '../_shared/log-error.ts' // [log-error] אין את הקובץ ואין יומן שגיאות? מוחקים את השורה הזו ואת השורה המסומנת למטה
import {
  API_KEY_SECRET,
  APP_NAME,
  EFFORT,
  FORBIDDEN_COLUMN,
  LOG_TO_SYSTEM_LOGS,
  MAX_FIELD_CHARS,
  MAX_INPUT_CHARS,
  MAX_NOTE_CHARS,
  MAX_OUTPUT_TOKENS,
  MODEL,
  PER_USER_PER_HOUR,
  PROVIDER,
  TASKS,
  TIMEOUT_MS,
} from './config.ts'
import { AiError, type AiErrorKind, MESSAGES, callModel } from './provider.ts'
import { DataError, type DbClient, buildPrompt, formatValue, loadTaskData, renderData } from './data.ts'

const FUNCTION_NAME = 'ai-assist'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })
}

/** תשובה למשתמשת (4xx): ההודעה מוצגת כמו שהיא, ולא נרשמת ביומן השגיאות. */
class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message)
  }
}

/** לקוח בזהות של מי שלחצה. כללי הגישה (RLS) חלים עליו במלואם. */
function userClient(authorization: string): SupabaseClient {
  return createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false },
  })
}

const STATUS_BY_KIND: Record<AiErrorKind, number> = {
  credits: 402,
  key: 500,
  busy: 503,
  timeout: 504,
  too_long: 413,
  refused: 422,
  empty: 502,
  config: 500,
  network: 502,
  unknown: 500,
}

type Input = { task: string; recordId: string; note: string | null }

async function readInput(req: Request): Promise<Input> {
  let body: Record<string, unknown>
  try {
    body = (await req.json()) as Record<string, unknown>
  } catch {
    throw new HttpError(400, 'הבקשה לא תקינה.')
  }
  const task = typeof body?.task === 'string' ? body.task : ''
  const rawId = body?.recordId
  const recordId = typeof rawId === 'number' ? String(rawId) : typeof rawId === 'string' ? rawId : ''
  if (!task || task.length > 64 || !Object.hasOwn(TASKS, task)) throw new HttpError(400, 'הבקשה לא מוכרת.')
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(recordId)) throw new HttpError(400, 'הבקשה לא תקינה.')
  const note = TASKS[task].acceptsNote ? formatValue(body?.note, MAX_NOTE_CHARS) : null
  return { task, recordId, note }
}

async function requireRole(db: SupabaseClient, roles: readonly string[]): Promise<void> {
  for (const role of roles) {
    const { data, error } = await db.rpc('has_role', { p_role: role })
    if (error) throw new DataError('db', `has_role: ${error.message}`, error.code ?? null)
    if (data === true) return
  }
  throw new HttpError(403, 'אין לך הרשאה לפעולה הזו.')
}

/** ליומן השגיאות. לא זורקת אף פעם. בלי המפתח ובלי התוכן שנשלח. */
async function logError(
  error: unknown,
  userId: string | null,
  context: Record<string, unknown>,
  level: 'error' | 'warning' = 'error',
): Promise<void> {
  // ללוגים של הפונקציה ב-Supabase. בלי המפתח ובלי התוכן: רק ההודעה, מי, ובאיזו משימה.
  console.error(`[${FUNCTION_NAME}] ${level}`, error instanceof Error ? error.message : String(error), { userId, ...context })
  await logFunctionError({ source: FUNCTION_NAME, error, level, userId, context }).catch(() => {}) // [log-error]
}

const DB_FAILED = 'הפעולה לא הצליחה. נסי שוב בעוד רגע.'

/** סוגר את השורה במגבלה לשעה. כישלון כאן לא משנה את התשובה. */
async function finishUsage(
  db: SupabaseClient,
  usageId: string,
  status: string,
  model: string,
  inputTokens: number | null,
  outputTokens: number | null,
  userId: string | null,
): Promise<void> {
  const { error } = await db.rpc('ai_usage_finish', {
    p_id: usageId,
    p_status: status,
    p_model: model,
    p_input_tokens: inputTokens,
    p_output_tokens: outputTokens,
  })
  if (error) await logError(new Error(`ai_usage_finish: ${error.message}`), userId, { usage_id: usageId }, 'warning')
}

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return json({ error: 'הבקשה לא תקינה.' }, 405)

  const authorization = req.headers.get('Authorization') ?? ''
  const db = userClient(authorization)
  const started = Date.now()
  let userId: string | null = null
  let taskName: string | null = null
  let recordId: string | null = null
  let usageId: string | null = null

  try {
    // 1. מי לחצה
    const token = authorization.replace(/^Bearer\s+/i, '')
    const { data: auth, error: authError } = await db.auth.getUser(token)
    if (authError || !auth.user) throw new HttpError(401, 'נדרשת התחברות.')
    userId = auth.user.id

    // 2. מה ביקשה
    const input = await readInput(req)
    taskName = input.task
    recordId = input.recordId
    const task = TASKS[input.task]

    // 3. מותר לה
    await requireRole(db, task.roles)

    // 4. ההגדרות שלמות
    if (MODEL.includes('<')) throw new DataError('config', 'MODEL is not set in config.ts')
    const apiKey = Deno.env.get(API_KEY_SECRET) ?? ''
    if (!apiKey) throw new DataError('config', `secret ${API_KEY_SECRET} is missing`)

    // 5. המגבלה לשעה
    const take = await db.rpc('ai_usage_take', { p_task: input.task, p_per_hour: PER_USER_PER_HOUR })
    if (take.error) throw new DataError('db', `ai_usage_take: ${take.error.message}`, take.error.code ?? null)
    if (!take.data) {
      throw new HttpError(429, `הגעת למספר הבקשות לשעה (${PER_USER_PER_HOUR}). אפשר לנסות שוב מאוחר יותר.`)
    }
    usageId = String(take.data)

    // 6. המידע, בזהות שלה
    const limits = { maxInputChars: MAX_INPUT_CHARS, maxFieldChars: MAX_FIELD_CHARS, forbidden: FORBIDDEN_COLUMN }
    const loaded = await loadTaskData(db as unknown as DbClient, task, input.recordId, limits)
    if (!loaded.found) throw new HttpError(404, 'הרשומה לא נמצאה, או שאין לך הרשאה לראות אותה.')
    const { system, user } = buildPrompt(task, renderData(loaded, MAX_INPUT_CHARS), input.note)

    // 7. המודל
    const result = await callModel({
      provider: PROVIDER,
      apiKey,
      model: MODEL,
      system,
      user,
      maxTokens: MAX_OUTPUT_TOKENS,
      effort: PROVIDER === 'openrouter' ? undefined : EFFORT,
      appName: APP_NAME,
      timeoutMs: TIMEOUT_MS,
    })

    // 8. רישום: מי, מתי, איזה מודל, כמה טוקנים. בלי התוכן.
    await finishUsage(db, usageId, 'ok', result.model || MODEL, result.inputTokens, result.outputTokens, userId)
    if (LOG_TO_SYSTEM_LOGS) {
      const { error } = await db.rpc('log_event', {
        p_event_type: 'ai_draft_created',
        p_metadata: {
          email: auth.user.email ?? null,
          task: input.task,
          record_id: input.recordId,
          provider: PROVIDER,
          model: result.model || MODEL,
          input_tokens: result.inputTokens,
          output_tokens: result.outputTokens,
          truncated: result.truncated,
          ms: Date.now() - started,
          ...(loaded.closed.length ? { closed_sections: loaded.closed } : {}),
        },
      })
      if (error) await logError(new Error(`log_event: ${error.message}`), userId, { task: input.task }, 'warning')
    }

    return json({ text: result.text, truncated: result.truncated })
  } catch (e) {
    const context = {
      task: taskName,
      record_id: recordId,
      provider: PROVIDER,
      model: MODEL,
      ms: Date.now() - started,
    }
    if (usageId) {
      const status = e instanceof AiError ? e.kind : e instanceof HttpError ? `http_${e.status}` : 'error'
      await finishUsage(db, usageId, status, MODEL, null, null, userId)
    }
    if (e instanceof HttpError) return json({ error: e.message }, e.status)
    if (e instanceof AiError) {
      await logError(e, userId, {
        ...context,
        kind: e.kind,
        status: e.status,
        provider_type: e.providerType,
        request_id: e.requestId,
      })
      return json({ error: MESSAGES[e.kind] }, STATUS_BY_KIND[e.kind])
    }
    if (e instanceof DataError) {
      await logError(e, userId, { ...context, kind: e.kind, code: e.code })
      return json({ error: e.kind === 'config' ? MESSAGES.config : DB_FAILED }, 500)
    }
    await logError(e, userId, context)
    return json({ error: DB_FAILED }, 500)
  }
})
