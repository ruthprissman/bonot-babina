// יעד: supabase/functions/ai-assist/provider.ts
//
// הפנייה לספק ה-AI: Claude API (Anthropic), OpenAI API (GPT), או OpenRouter. תבנית מהקורס: Claude מעתיק כמו שהוא.
// בלי חבילות ובלי Deno: fetch בלבד, ולכן אפשר לבדוק את הקובץ גם במחשב, בלי מפתח ובלי רשת.
//
// מה שנבדק במסמכים הרשמיים ב-22.12.2026 כתוב ב-reference/anthropic-api.md, reference/openai-api.md
// ו-reference/openrouter-api.md.
//
// ⚠️ המפתח מגיע מהסוד בשרת, ולא נכתב בשום מקום אחר. הוא לא נרשם ביומן, ולא חוזר למסך.
// ⚠️ לא שולחים temperature (ב-Claude API, בגרסה 2026-10-21, הוא מחזיר 400), ולא thinking
//    (בחלק מהמודלים אי אפשר לכבות אותו). את האורך קובעות ההנחיות, ולא התקרה של הטוקנים.
// ⚠️ ב-OpenAI: store: false, כדי שהתשובה לא תישמר אצלם 30 יום (ברירת המחדל ב-Responses API).

export type Provider = 'anthropic' | 'openai' | 'openrouter'
export type Effort = 'low' | 'medium' | 'high'

export type AiRequest = {
  provider: Provider
  apiKey: string
  model: string
  system: string
  user: string
  maxTokens: number
  /** ב-Claude API וב-OpenAI. */
  effort?: Effort
  /** רק ב-OpenRouter: השם שיופיע אצלם. */
  appName?: string
  timeoutMs: number
}

export type AiResult = {
  text: string
  /** התשובה נעצרה בתקרה, ויש טקסט חלקי. */
  truncated: boolean
  inputTokens: number | null
  outputTokens: number | null
  model: string
  requestId: string | null
}

/** הסוגים של כישלון. לכל סוג הודעה בעברית, ב-MESSAGES. */
export type AiErrorKind =
  | 'credits' // נגמר הקרדיט, או שהגיעו לתקרת ההוצאה
  | 'key' // המפתח לא תקין, נמחק, או בלי הרשאה
  | 'busy' // עומס, או תקלה זמנית אצל הספק
  | 'timeout' // לקח יותר מדי זמן
  | 'too_long' // יותר מדי מידע בבקשה אחת
  | 'refused' // המודל או הספק סירבו
  | 'empty' // לא חזר טקסט
  | 'config' // משהו בהגדרות: מזהה מודל, פרמטר, אין ספק מתאים
  | 'network' // לא הגענו לספק בכלל
  | 'unknown'

export const MESSAGES: Record<AiErrorKind, string> = {
  credits:
    'העוזר לא זמין כרגע: נגמר הקרדיט בחשבון ה-AI, או שהגיעו לתקרת ההוצאה. בעלת המערכת יכולה להוסיף קרדיט או להעלות את התקרה בחשבון.',
  key: 'העוזר לא זמין כרגע: המפתח לחשבון ה-AI לא תקין. בעלת המערכת צריכה לבדוק אותו.',
  busy: 'העוזר עמוס כרגע. נסי שוב בעוד דקה.',
  timeout: 'התשובה לקחה יותר מדי זמן. נסי שוב.',
  too_long: 'יש כאן יותר מדי מידע לבקשה אחת.',
  refused: 'העוזר לא יכול לענות על הבקשה הזו.',
  empty: 'לא התקבלה תשובה. נסי שוב.',
  config: 'יש בעיה בהגדרות של העוזר. הפרטים נשמרו ביומן השגיאות.',
  network: 'אין חיבור לשירות ה-AI כרגע. נסי שוב בעוד רגע.',
  unknown:
    'העוזר לא הצליח לענות. נסי שוב בעוד רגע. אם זה חוזר, כדאי לבדוק את הקרדיט ואת תקרת ההוצאה בחשבון ה-AI.',
}

export class AiError extends Error {
  readonly kind: AiErrorKind
  readonly status: number | null
  /** מה הספק כתב: הסוג והקוד, בלי התוכן של הבקשה. ליומן השגיאות. */
  readonly providerType: string | null
  readonly requestId: string | null
  constructor(
    kind: AiErrorKind,
    detail: string,
    extra: { status?: number | null; providerType?: string | null; requestId?: string | null } = {},
  ) {
    super(detail)
    this.name = 'AiError'
    this.kind = kind
    this.status = extra.status ?? null
    this.providerType = extra.providerType ?? null
    this.requestId = extra.requestId ?? null
  }
}

const ANTHROPIC_URL = 'https://api.anthropic.com/v1/messages'
const ANTHROPIC_VERSION = '2026-10-21'
const OPENAI_URL = 'https://api.openai.com/v1/responses'
const OPENROUTER_URL = 'https://openrouter.ai/api/v1/chat/completions'

// ---- הבקשה --------------------------------------------------------------------------

export function buildRequest(req: AiRequest): { url: string; init: RequestInit } {
  if (req.provider === 'anthropic') {
    const body: Record<string, unknown> = {
      model: req.model,
      max_tokens: req.maxTokens,
      system: req.system,
      messages: [{ role: 'user', content: req.user }],
    }
    if (req.effort) body.output_config = { effort: req.effort }
    return {
      url: ANTHROPIC_URL,
      init: {
        method: 'POST',
        headers: {
          'x-api-key': req.apiKey,
          'anthropic-version': ANTHROPIC_VERSION,
          'content-type': 'application/json',
        },
        body: JSON.stringify(body),
      },
    }
  }
  if (req.provider === 'openai') {
    // Responses API: מה ש-OpenAI ממליצים עליו לכל פרויקט חדש.
    const body: Record<string, unknown> = {
      model: req.model,
      instructions: req.system,
      input: req.user,
      // כולל את טוקני החשיבה. נגמר באמצע? status: "incomplete".
      max_output_tokens: req.maxTokens,
      // לא לשמור את התשובה אצל OpenAI (ברירת המחדל: 30 יום).
      store: false,
    }
    if (req.effort) body.reasoning = { effort: req.effort }
    return {
      url: OPENAI_URL,
      init: {
        method: 'POST',
        headers: { Authorization: `Bearer ${req.apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      },
    }
  }
  const headers: Record<string, string> = {
    Authorization: `Bearer ${req.apiKey}`,
    'Content-Type': 'application/json',
  }
  // כותרת רשות. רק תווים לטיניים עוברים בכותרת, ולכן שם בעברית לא נשלח.
  if (req.appName && /^[\x20-\x7E]+$/.test(req.appName)) headers['X-OpenRouter-Title'] = req.appName
  return {
    url: OPENROUTER_URL,
    init: {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model: req.model,
        max_tokens: req.maxTokens,
        messages: [
          { role: 'system', content: req.system },
          { role: 'user', content: req.user },
        ],
        // רק ספקים שלא שומרים את המידע ולא מאמנים עליו. בכל בקשה, בלי קשר להגדרה בחשבון.
        provider: { data_collection: 'deny' },
      }),
    },
  }
}

// ---- עזרים קטנים לקריאת JSON שלא ידוע מה יש בו -----------------------------------

type Json = Record<string, unknown>

function obj(value: unknown): Json | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Json) : null
}
function str(value: unknown): string | null {
  return typeof value === 'string' ? value : null
}
function num(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}
/** ספקים מצטטים לפעמים חלק מהמפתח בהודעת השגיאה. לפני היומן מוחקים כל מה שנראה כמו מפתח. */
function hideKeys(text: string): string {
  return text.replace(/\b(sk|key)-[A-Za-z0-9_*.\-]{4,}/gi, '[מפתח הוסתר]')
}

// ---- Claude API ------------------------------------------------------------------------

/** סיווג שגיאה של Claude API: קודם לפי הסטטוס וסוג השגיאה, ורק אחר כך, בזהירות, לפי הנוסח. */
export function classifyAnthropicError(status: number, body: unknown, requestId: string | null): AiError {
  const error = obj(obj(body)?.error)
  const type = str(error?.type)
  const message = hideKeys(str(error?.message) ?? '')
  const code = str(obj(error?.details)?.error_code)
  const reqId = str(obj(body)?.request_id) ?? requestId
  const providerType = [type, code].filter(Boolean).join(' / ') || null
  const detail = `Anthropic ${status}${providerType ? ` ${providerType}` : ''}: ${message}`.slice(0, 1000)
  const extra = { status, providerType, requestId: reqId }

  if (status === 402 || type === 'billing_error') return new AiError('credits', detail, extra)
  if (status === 429) {
    if (code === 'enforced_spend_limit_reached') return new AiError('credits', detail, extra)
    return new AiError('busy', detail, extra)
  }
  if (status === 400) {
    // התקרה שהיא קבעה: 400 עם "You have reached your specified ... API usage limits".
    // קרדיט שנגמר: "Your credit balance is too low" (לא מופיע בדף השגיאות הרשמי).
    if (/usage limits|credit balance/i.test(message)) return new AiError('credits', detail, extra)
    return new AiError('config', detail, extra)
  }
  if (status === 401 || status === 403) return new AiError('key', detail, extra)
  if (status === 404) return new AiError('config', detail, extra)
  if (status === 413) return new AiError('too_long', detail, extra)
  if (status === 504) return new AiError('timeout', detail, extra)
  if (status === 500 || status === 529 || status >= 502) return new AiError('busy', detail, extra)
  return new AiError('unknown', detail, extra)
}

export function parseAnthropic(status: number, body: unknown, requestId: string | null): AiResult {
  const root = obj(body)
  if (status < 200 || status >= 300 || root?.type === 'error') {
    return throwError(classifyAnthropicError(status, body, requestId))
  }
  const content = Array.isArray(root?.content) ? (root?.content as unknown[]) : []
  // רק קטעי הטקסט. לפניהם יכול להופיע קטע thinking, שלא מציגים.
  const text = content
    .map((block) => obj(block))
    .filter((block) => block?.type === 'text')
    .map((block) => str(block?.text) ?? '')
    .join('')
    .trim()
  const stop = str(root?.stop_reason)
  const usage = obj(root?.usage)
  const extra = { status, requestId, providerType: stop }
  if (stop === 'refusal') return throwError(new AiError('refused', 'Anthropic stop_reason=refusal', extra))
  if (!text) return throwError(new AiError('empty', `Anthropic: no text (stop_reason=${stop ?? 'none'})`, extra))
  return {
    text,
    truncated: stop === 'max_tokens',
    inputTokens: num(usage?.input_tokens),
    outputTokens: num(usage?.output_tokens),
    model: str(root?.model) ?? '',
    requestId,
  }
}

// ---- OpenAI (Responses API) ------------------------------------------------------------

/** קודים של 429 שאומרים "נגמר הקרדיט" או "הגעתם לתקרה", ולא "לאט יותר". */
const OPENAI_CREDIT_CODES = new Set([
  'credit_balance_exhausted',
  'organization_spend_limit_exceeded',
  'project_spend_limit_exceeded',
  'api_key_spend_limit_exceeded',
  'organization_usage_limit_exceeded',
  'insufficient_quota',
])

/** סיווג שגיאה של OpenAI: לפי הסטטוס, ואז לפי error.code ו-error.type. */
export function classifyOpenAIError(status: number, error: Json | null, requestId: string | null): AiError {
  const code = str(error?.code)
  const type = str(error?.type)
  const message = hideKeys(str(error?.message) ?? '')
  const providerType = [type, code].filter(Boolean).join(' / ') || null
  const detail = `OpenAI ${status}${providerType ? ` ${providerType}` : ''}: ${message}`.slice(0, 1000)
  const extra = { status, providerType, requestId }
  const credit = (code !== null && OPENAI_CREDIT_CODES.has(code)) || type === 'insufficient_quota'

  if (status === 429 || status === 402) return new AiError(credit ? 'credits' : 'busy', detail, extra)
  if (status === 401 || status === 403) return new AiError('key', detail, extra)
  if (status === 400 || status === 404) return new AiError('config', detail, extra)
  if (status === 413) return new AiError('too_long', detail, extra)
  if (status === 408 || status === 504) return new AiError('timeout', detail, extra)
  if (status >= 500) return new AiError('busy', detail, extra)
  if (credit) return new AiError('credits', detail, extra)
  return new AiError('unknown', detail, extra)
}

export function parseOpenAI(status: number, body: unknown, requestId: string | null): AiResult {
  const root = obj(body)
  const reqId = requestId ?? str(root?.id)
  const error = obj(root?.error)
  if (status < 200 || status >= 300) return throwError(classifyOpenAIError(status, error, reqId))
  // תשובה עם status: "failed" מגיעה עם סטטוס 200 ועם error משלה. מסווגים לפי הקוד שבה.
  if (error) {
    const code = str(error.code) ?? ''
    const asStatus = OPENAI_CREDIT_CODES.has(code) || code.includes('rate_limit') ? 429 : code === 'server_error' ? 500 : 400
    return throwError(classifyOpenAIError(asStatus, error, reqId))
  }

  // הטקסט ברשימה output, בפריטים מסוג message. לפניהם יכול להופיע פריט reasoning, שלא מציגים.
  const output = Array.isArray(root?.output) ? (root?.output as unknown[]) : []
  let text = ''
  let refused = false
  for (const item of output.map((i) => obj(i))) {
    if (item?.type !== 'message') continue
    const content = Array.isArray(item.content) ? (item.content as unknown[]) : []
    for (const part of content.map((c) => obj(c))) {
      if (part?.type === 'output_text') text += str(part.text) ?? ''
      if (part?.type === 'refusal') refused = true
    }
  }
  text = text.trim()
  const state = str(root?.status)
  const reason = str(obj(root?.incomplete_details)?.reason)
  const usage = obj(root?.usage)
  const extra = { status, requestId: reqId, providerType: reason ?? state }
  if (!text && (refused || reason === 'content_filter')) {
    return throwError(new AiError('refused', `OpenAI: refused (${reason ?? 'refusal'})`, extra))
  }
  if (!text) return throwError(new AiError('empty', `OpenAI: no text (status=${state ?? 'none'}, reason=${reason ?? 'none'})`, extra))
  return {
    text,
    truncated: state === 'incomplete',
    inputTokens: num(usage?.input_tokens),
    outputTokens: num(usage?.output_tokens),
    model: str(root?.model) ?? '',
    requestId: reqId,
  }
}

// ---- OpenRouter ------------------------------------------------------------------------

/** סיווג שגיאה של OpenRouter, לפי error.code (ואם אין, לפי סטטוס ה-HTTP). */
export function classifyOpenRouterError(status: number, error: Json | null, requestId: string | null): AiError {
  const code = num(error?.code) ?? status
  const message = hideKeys(str(error?.message) ?? '')
  const metadata = obj(error?.metadata)
  const limitSource = str(metadata?.limit_source)
  const providerType = limitSource ? `limit_source=${limitSource}` : null
  const detail = `OpenRouter ${code}${providerType ? ` ${providerType}` : ''}: ${message}`.slice(0, 1000)
  const extra = { status: code, providerType, requestId }

  if (code === 402) return new AiError('credits', detail, extra)
  if (code === 403) return new AiError(limitSource ? 'credits' : 'refused', detail, extra)
  if (code === 401) return new AiError('key', detail, extra)
  if (code === 400 || code === 404) return new AiError('config', detail, extra)
  // 503: אין ספק שעומד בדרישות, למשל אף ספק של המודל לא עומד ב-data_collection: deny.
  if (code === 503) return new AiError('config', detail, extra)
  if (code === 408) return new AiError('timeout', detail, extra)
  if (code === 413) return new AiError('too_long', detail, extra)
  if (code === 429 || code === 502 || code >= 500) return new AiError('busy', detail, extra)
  return new AiError('unknown', detail, extra)
}

export function parseOpenRouter(status: number, body: unknown): AiResult {
  const root = obj(body)
  const requestId = str(root?.id)
  // שגיאה יכולה להגיע גם עם סטטוס 200: גוף עם error ובלי choices.
  const topError = obj(root?.error)
  if (topError || status < 200 || status >= 300) {
    return throwError(classifyOpenRouterError(status, topError, requestId))
  }
  const choice = obj(Array.isArray(root?.choices) ? (root?.choices as unknown[])[0] : null)
  const choiceError = obj(choice?.error)
  if (choiceError) return throwError(classifyOpenRouterError(status, choiceError, requestId))

  const finish = str(choice?.finish_reason)
  const text = (str(obj(choice?.message)?.content) ?? '').trim()
  const usage = obj(root?.usage)
  const extra = { status, requestId, providerType: finish }
  if (finish === 'content_filter' && !text) {
    return throwError(new AiError('refused', 'OpenRouter finish_reason=content_filter', extra))
  }
  if (finish === 'error' && !text) return throwError(new AiError('busy', 'OpenRouter finish_reason=error', extra))
  if (!text) return throwError(new AiError('empty', `OpenRouter: no text (finish_reason=${finish ?? 'none'})`, extra))
  return {
    text,
    truncated: finish === 'length',
    inputTokens: num(usage?.prompt_tokens),
    outputTokens: num(usage?.completion_tokens),
    model: str(root?.model) ?? '',
    requestId,
  }
}

function throwError(error: AiError): never {
  throw error
}

// ---- הקריאה עצמה -----------------------------------------------------------------------

/**
 * שולחת את הבקשה ומחזירה טקסט. כל כישלון נזרק כ-AiError, עם סוג (להודעה בעברית) ופרטים (ליומן).
 * לא מנסה שוב לבד: כל ניסיון עולה כסף ונספר במגבלה לשעה. במסך יש "נסי שוב".
 */
export async function callModel(req: AiRequest, fetchImpl: typeof fetch = fetch): Promise<AiResult> {
  if (!req.apiKey) throw new AiError('key', `missing API key for ${req.provider}`)
  const { url, init } = buildRequest(req)
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), req.timeoutMs)
  let response: Response
  try {
    response = await fetchImpl(url, { ...init, signal: controller.signal })
  } catch (e) {
    clearTimeout(timer)
    if (controller.signal.aborted) throw new AiError('timeout', `${req.provider}: timeout after ${req.timeoutMs}ms`)
    throw new AiError('network', `${req.provider}: ${e instanceof Error ? e.message : String(e)}`)
  }
  let raw = ''
  try {
    raw = await response.text()
  } catch (e) {
    clearTimeout(timer)
    if (controller.signal.aborted) throw new AiError('timeout', `${req.provider}: timeout while reading`)
    throw new AiError('network', `${req.provider}: ${e instanceof Error ? e.message : String(e)}`)
  }
  clearTimeout(timer)

  let body: unknown = null
  try {
    body = raw ? JSON.parse(raw) : null
  } catch {
    // לא JSON. ממשיכים עם null, והסיווג לפי הסטטוס.
  }
  if (req.provider === 'anthropic') {
    return parseAnthropic(response.status, body, response.headers.get('request-id'))
  }
  if (req.provider === 'openai') return parseOpenAI(response.status, body, response.headers.get('x-request-id'))
  return parseOpenRouter(response.status, body)
}
