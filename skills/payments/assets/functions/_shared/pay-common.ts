// יעד: supabase/functions/_shared/pay-common.ts
//
// תבנית מהסקיל payments. Claude מעתיק כמו שהוא. משותף לשלוש הפונקציות של הסליקה:
// pay-start (פותח דף תשלום), pay-check (הדף הציבורי ובדיקה חוזרת), pay-notify (הודעה מהסולק).
//
// הכללים שהקובץ בנוי סביבם:
//   1. דף התודה אינו הוכחה, וגם הודעה מהסולק אינה הוכחה. הוכחה = תשובה של הסולק לשאלה
//      שהשרת שלנו שאל אותו (adapter.verify). כל השאר הוא רמז.
//   2. "שולם" נכתב רק דרך complete_payment במסד: סכום זהה, אותו תשלום פעם אחת, ותשלום
//      אחד לא סוגר שתי בקשות.
//   3. המפתחות של הסולק נקראים רק כאן, בשרת, מהסודות של Supabase.
//   4. פרטי כרטיס לא נשמרים ולא נרשמים. מהודעה של סולק נרשמים רק שמות השדות.
//   5. הרישום ביומנים לא זורק אף פעם. כשל ברישום לא משנה תשלום.

import { createClient, type SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2'

// ---------------------------------------------------------------------------
// תשובות
// ---------------------------------------------------------------------------
export const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
}

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json; charset=utf-8' },
  })
}

export function preflight(req: Request): Response | null {
  return req.method === 'OPTIONS' ? new Response('ok', { headers: corsHeaders }) : null
}

export class HttpError extends Error {
  constructor(readonly status: number, message: string) {
    super(message)
  }
}

/** 4xx = משפט לקונה. כל השאר = תקלה, עם הודעה כללית. הפרטים ביומן השגיאות. */
export function errorResponse(error: unknown): Response {
  if (error instanceof HttpError && error.status < 500) return json({ error: error.message }, error.status)
  return json({ error: 'משהו השתבש. נסי שוב בעוד רגע.' }, 500)
}

// ---------------------------------------------------------------------------
// הגדרות וסודות
// ---------------------------------------------------------------------------
/** סוד או הגדרה מהסודות של Supabase. חסר? תקלה בהגדרה, לא אצל הקונה. */
export function env(name: string): string {
  const v = Deno.env.get(name)
  if (!v || !v.trim()) throw new HttpError(500, `missing config: ${name}`)
  return v.trim()
}

/** test או live. כל דבר אחר נחשב test, כדי שטעות לא תחייב כסף אמיתי. */
export function payMode(): 'test' | 'live' {
  return Deno.env.get('PAY_MODE')?.trim() === 'live' ? 'live' : 'test'
}

/** הכתובת של המערכת בייצור, בלי / בסוף. ממנה בונים את דף החזרה. */
export function siteUrl(): string {
  return env('PAY_SITE_URL').replace(/\/+$/, '')
}

export function functionsUrl(): string {
  return `${env('SUPABASE_URL').replace(/\/+$/, '')}/functions/v1`
}

/** לקוח בהרשאות מלאות. עוקף RLS, ולכן רק אחרי שבדקנו מה מותר. */
export function adminClient(): SupabaseClient {
  return createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), {
    auth: { persistSession: false },
  })
}

// ---------------------------------------------------------------------------
// בקשות תשלום
// ---------------------------------------------------------------------------
export type Payment = {
  id: number
  token: string
  description: string
  amount: number
  max_payments: number
  payer_name: string | null
  payer_email: string | null
  payer_phone: string | null
  provider: string
  mode: 'test' | 'live' | null
  status: 'open' | 'paid' | 'cancelled'
  needs_review: boolean
  checked_at: string | null
  created_at: string
}

export type Attempt = {
  provider_ref: string | null
  provider_secret: string | null
  mode: 'test' | 'live'
  created_at: string
}

const PAYMENT_COLUMNS =
  'id, token, description, amount, max_payments, payer_name, payer_email, payer_phone, provider, mode, status, needs_review, checked_at, created_at'

export const TOKEN_RE = /^[0-9a-f]{64}$/

export async function loadPaymentByToken(admin: SupabaseClient, token: unknown): Promise<Payment | null> {
  if (typeof token !== 'string' || !TOKEN_RE.test(token)) return null
  const { data, error } = await admin.from('payments').select(PAYMENT_COLUMNS).eq('token', token).maybeSingle()
  if (error) throw new Error(`reading payments failed: ${error.message}`)
  if (!data) return null
  const p = data as Payment
  return { ...p, amount: Number(p.amount) }
}

/** הניסיונות של בקשה, מהחדש לישן. רק השרת רואה אותם. */
export async function loadAttempts(admin: SupabaseClient, paymentId: number): Promise<Attempt[]> {
  const { data, error } = await admin
    .from('payment_attempts')
    .select('provider_ref, provider_secret, mode, created_at')
    .eq('payment_id', paymentId)
    .order('created_at', { ascending: false })
    .limit(10)
  if (error) throw new Error(`reading payment_attempts failed: ${error.message}`)
  return (data ?? []) as Attempt[]
}

// ---------------------------------------------------------------------------
// הסולק: מה כל חיבור (adapter) צריך לעשות
// ---------------------------------------------------------------------------
export type StartInput = { payment: Payment; notifyUrl: string; returnUrl: string; failUrl: string }
/** ref: המזהה של הדף אצל הסולק, כשהוא נותן כזה. secret: סוד של הדף (Grow), שנשמר רק בשרת. */
export type StartResult = { url: string; ref: string | null; secret: string | null }

export type VerifyInput = {
  payment: Payment
  attempts: Attempt[]
  /** מה שהגיע בבקשה (הודעה מהסולק, או הפרמטרים של דף החזרה). רמז בלבד, לא הוכחה. */
  hints: Record<string, string>
}

export type Verdict = (
  /** הסולק עצמו אישר. amount = מה שהוא אומר ששולם. ref = מספר העסקה אצלו. */
  | { kind: 'paid'; amount: number; ref: string }
  /** עוד לא שולם, או שלא נמצא. הבקשה נשארת פתוחה. */
  | { kind: 'not_paid'; reason: string }
  /** הגיע משהו אמיתי שאי אפשר לאשר לבד. הבקשה מסומנת לבדיקה שלה. */
  | { kind: 'review'; reason: string }
  /** משהו שלא שייך לבקשה הזו (זיוף, או בלבול). נרשם, ושום דבר לא משתנה. */
  | { kind: 'rejected'; reason: string }
) & {
  /** שמות השדות בתשובה של הסולק (בלי ערכים). נרשמים ביומן רק במצב בדיקות, לבדיקה שדה אחרי שדה. */
  seen?: string[]
}

/** שמות השדות של תשובה, בלי הערכים: { a: { b: 1 } } -> ['a.b']. */
export function fieldNamesOf(value: unknown): string[] {
  const out: Record<string, string> = {}
  flatten(value, '', out, 0)
  return Object.keys(out).sort()
}

export interface PayAdapter {
  readonly id: string
  start(input: StartInput): Promise<StartResult>
  verify(input: VerifyInput): Promise<Verdict>
  /** רק אם הסולק מבקש אישור קבלה אחרי הודעה (Grow: approveTransaction). לא זורק. */
  afterPaid?(input: { payment: Payment; hints: Record<string, string> }): Promise<void>
}

/** שגיאה מהסולק עצמו (פרטי חיבור שגויים, שדה חסר). נרשמת ביומן השגיאות עם הפרטים. */
export class ProviderError extends Error {
  constructor(message: string, readonly details?: unknown) {
    super(message)
    this.name = 'ProviderError'
  }
}

// ---------------------------------------------------------------------------
// מה שהגיע בבקשה: שדות מכל צורה, בלי פרטי כרטיס
// ---------------------------------------------------------------------------
const MAX_FIELDS = 200

/** רצף של 13 עד 19 ספרות נראה כמו מספר כרטיס: נשארות רק 4 האחרונות. */
export function redactCardLike(value: string): string {
  if (value.includes('@')) return value
  const digits = value.replace(/[ -]/g, '')
  if (/^\d{13,19}$/.test(digits)) return `****${digits.slice(-4)}`
  return value
}

function flatten(value: unknown, prefix: string, out: Record<string, string>, depth: number): void {
  if (Object.keys(out).length >= MAX_FIELDS || depth > 6 || value === null || value === undefined) return
  if (Array.isArray(value)) {
    value.forEach((v, i) => flatten(v, prefix ? `${prefix}.${i}` : String(i), out, depth + 1))
    return
  }
  if (typeof value === 'object') {
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      flatten(v, prefix ? `${prefix}.${k}` : k, out, depth + 1)
    }
    return
  }
  const s = String(value).trim()
  if (s) out[prefix || 'value'] = redactCardLike(s).slice(0, 500)
}

/**
 * כל מה שהגיע: פרמטרים בכתובת, וגוף ב-JSON, בטופס או ב-multipart.
 * הסולקים שולחים כל אחד בצורה אחרת, ולפעמים עם Content-Type שגוי, ולכן מנסים לפי התוכן.
 */
export async function readFields(req: Request): Promise<Record<string, string>> {
  const out: Record<string, string> = {}
  for (const [k, v] of new URL(req.url).searchParams) {
    if (k !== 't' && k !== 'k' && v.trim()) out[k] = redactCardLike(v.trim()).slice(0, 500)
  }
  if (req.method === 'GET' || req.method === 'HEAD') return out
  const type = (req.headers.get('content-type') ?? '').toLowerCase()
  try {
    if (type.includes('multipart/form-data')) {
      const form = await req.formData()
      for (const [k, v] of form.entries()) {
        if (typeof v === 'string' && v.trim() && Object.keys(out).length < MAX_FIELDS) {
          out[k] = redactCardLike(v.trim()).slice(0, 500)
        }
      }
      return out
    }
    const raw = (await req.text()).trim()
    if (!raw) return out
    if (raw.startsWith('{') || raw.startsWith('[')) {
      try {
        flatten(JSON.parse(raw), '', out, 0)
        return out
      } catch {
        // לא JSON: ממשיכים כטופס
      }
    }
    for (const [k, v] of new URLSearchParams(raw)) {
      if (v.trim() && Object.keys(out).length < MAX_FIELDS) out[k] = redactCardLike(v.trim()).slice(0, 500)
    }
  } catch {
    // גוף שאי אפשר לקרוא: מה שיש מהכתובת מספיק לרמז
  }
  return out
}

/** ערך מתוך השדות, בלי להבחין בין אותיות גדולות לרגילות (og-paymentid = OG-PaymentID). */
export function hint(fields: Record<string, string>, name: string): string | null {
  const want = name.toLowerCase()
  for (const [k, v] of Object.entries(fields)) {
    if (k.toLowerCase() === want && v) return v
  }
  return null
}

/** הפרמטרים שדף החזרה מעביר, אחרי ניקוי: עד 30, וכל ערך עד 200 תווים. */
export function cleanHints(value: unknown): Record<string, string> {
  const out: Record<string, string> = {}
  if (!value || typeof value !== 'object') return out
  for (const [k, v] of Object.entries(value as Record<string, unknown>).slice(0, 30)) {
    if (typeof v === 'string' && v.trim() && k.length <= 60) out[k] = redactCardLike(v.trim()).slice(0, 200)
  }
  return out
}

// ---------------------------------------------------------------------------
// פנייה לסולק
// ---------------------------------------------------------------------------
type Reply = { status: number; data: unknown; text: string }

async function send(url: string, init: RequestInit, timeoutMs: number): Promise<Reply> {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), timeoutMs)
  try {
    const res = await fetch(url, { ...init, signal: ctrl.signal })
    const text = await res.text()
    let data: unknown = null
    try {
      data = text ? JSON.parse(text) : null
    } catch {
      data = null // לא JSON. הטקסט נשאר בשביל השגיאה
    }
    return { status: res.status, data, text }
  } finally {
    clearTimeout(timer)
  }
}

export function postJson(url: string, body: unknown, timeoutMs = 15000): Promise<Reply> {
  return send(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(body),
  }, timeoutMs)
}

/** multipart/form-data, למשל ל-Grow. */
export function postForm(url: string, fields: Record<string, string>, timeoutMs = 15000): Promise<Reply> {
  const form = new FormData()
  for (const [k, v] of Object.entries(fields)) form.append(k, v)
  return send(url, { method: 'POST', body: form }, timeoutMs)
}

// ---------------------------------------------------------------------------
// יומנים: דרך logs-and-errors, אם יש. לא זורק אף פעם.
// ---------------------------------------------------------------------------
export async function logPayEvent(
  admin: SupabaseClient,
  eventType: string,
  metadata: Record<string, unknown>,
): Promise<void> {
  try {
    const { error } = await admin.rpc('log_event', { p_event_type: eventType, p_metadata: metadata })
    if (error) console.warn('[payments] log_event failed:', error.message)
  } catch (e) {
    console.warn('[payments] log_event failed:', e)
  }
}

export async function logPayError(
  admin: SupabaseClient,
  source: string,
  error: unknown,
  context: Record<string, unknown> = {},
): Promise<void> {
  try {
    const message = error instanceof Error ? error.message : String(error)
    const { error: insertError } = await admin.from('error_log').insert({
      source: source.slice(0, 200),
      level: 'error',
      error_message: (message || 'Unknown error').slice(0, 4000),
      error_type: error instanceof Error ? error.name.slice(0, 200) : null,
      stack_trace: error instanceof Error && error.stack ? error.stack.slice(0, 8000) : null,
      context,
    })
    if (insertError) console.error('[payments] error_log insert failed:', insertError.message, message)
  } catch (e) {
    console.error('[payments] error_log insert failed:', e)
  }
}

// ---------------------------------------------------------------------------
// מה עושים עם התשובה של הסולק. מקום אחד, לכל הדרכים שבהן בודקים.
// ---------------------------------------------------------------------------
export type Source = 'notify' | 'return' | 'check'

/** מה המסך מראה אחרי הבדיקה: paid, open, cancelled, או review (מחכה לבדיקה שלה). */
export async function applyVerdict(
  admin: SupabaseClient,
  payment: Payment,
  verdict: Verdict,
  source: Source,
  fieldNames: string[] = [],
): Promise<'paid' | 'open' | 'cancelled' | 'review'> {
  const base = {
    table: 'payments',
    record_id: payment.id,
    provider: payment.provider,
    mode: payMode(),
    source,
    // רק שמות השדות שהגיעו, אף פעם לא הערכים
    field_names: fieldNames.slice(0, 40),
    // במצב בדיקות: גם שמות השדות בתשובה של הסולק, כדי להשוות לתיעוד שדה אחרי שדה
    ...(payMode() === 'test' && verdict.seen ? { provider_fields: verdict.seen.slice(0, 80) } : {}),
  }

  if (verdict.kind === 'paid') {
    const { data, error } = await admin.rpc('complete_payment', {
      p_payment_id: payment.id,
      p_paid_ref: verdict.ref,
      p_amount: verdict.amount,
      p_mode: payMode(),
    })
    if (error) throw new Error(`complete_payment failed: ${error.message}`)
    const result = String(data)
    if (result === 'paid' || result === 'paid_after_cancel') {
      await logPayEvent(admin, 'payment_verified', {
        ...base,
        what: `תשלום אומת מול הסולק: ${payment.description}, ${verdict.amount} ש"ח`,
        amount: verdict.amount,
        paid_ref: verdict.ref,
        result,
      })
      return 'paid'
    }
    if (result === 'already_paid') return 'paid'
    // amount_mismatch, ref_used, paid_twice, no_ref, not_found
    const why: Record<string, string> = {
      amount_mismatch: `הסולק אישר ${verdict.amount} ש"ח, והבקשה היא על ${payment.amount}. לא סומן, ומחכה לבדיקה שלך.`,
      ref_used: 'התשלום הזה כבר סגר בקשה אחרת. לא סומן.',
      paid_twice: 'הגיע תשלום נוסף על בקשה ששולמה. כדאי לבדוק בלוח של הסולק, ולהחזיר אם צריך.',
      no_ref: 'הסולק לא החזיר מספר עסקה. לא סומן.',
    }
    await logPayEvent(admin, 'payment_rejected', {
      ...base,
      what: why[result] ?? `הסולק אישר תשלום, והוא לא סומן: ${result}`,
      amount: verdict.amount,
      expected: payment.amount,
      paid_ref: verdict.ref,
      result,
    })
    if (result === 'paid_twice') return 'paid'
    return result === 'amount_mismatch' ? 'review' : payment.status === 'cancelled' ? 'cancelled' : 'open'
  }

  if (verdict.kind === 'review') {
    await admin.rpc('flag_payment_for_review', { p_payment_id: payment.id, p_note: verdict.reason })
    await logPayEvent(admin, 'payment_needs_review', { ...base, what: verdict.reason })
    return 'review'
  }

  if (verdict.kind === 'rejected') {
    await logPayEvent(admin, 'payment_rejected', { ...base, what: verdict.reason, result: 'rejected' })
  } else if (source === 'notify') {
    await logPayEvent(admin, 'payment_notice', { ...base, what: `הודעה מהסולק, והתשלום לא אושר: ${verdict.reason}` })
  }
  return payment.needs_review ? 'review' : payment.status === 'cancelled' ? 'cancelled' : 'open'
}

// ---------------------------------------------------------------------------
// דרך 2: הודעה מדף שבנתה בלוח של חברת הסליקה. בלי בקשה, ובלי אימות: רק נרשמת לבדיקה שלה.
// ---------------------------------------------------------------------------
/** השוואה בזמן קבוע, כדי שאי אפשר לנחש את המפתח לפי זמן התשובה. */
export function sameSecret(a: string, b: string): boolean {
  const x = new TextEncoder().encode(a)
  const y = new TextEncoder().encode(b)
  if (x.length !== y.length || x.length === 0) return false
  let diff = 0
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i]
  return diff === 0
}

// שמות שדות נפוצים אצל חברות הסליקה. הסכום לפי שם בלבד: suminagorot (באגורות) לא ברשימה בכוונה.
const NOTICE_AMOUNT = ['sum', 'amount', 'suminfull', 'totalwithvat', 'total', 'data[sum]', 'paymentsum']
const NOTICE_EMAIL = ['email', 'useremail', 'customer_email', 'payeremail', 'data[payeremail]', 'cardowneremail']
const NOTICE_NAME = ['fullname', 'customer_name', 'cardownername', 'name', 'data[fullname]', 'client_name']
const NOTICE_REF = [
  'internaldealnumber', 'transactionid', 'data[transactionid]', 'tranzactionid', 'docnum',
  'og-paymentid', 'asmachta', 'data[asmachta]', 'confirmation_code', 'paymentid', 'transactioncode',
]

function pick(fields: Record<string, string>, names: string[]): string | null {
  for (const n of names) {
    for (const [k, v] of Object.entries(fields)) {
      const key = k.toLowerCase().split('.').pop() ?? ''
      if ((key === n || k.toLowerCase() === n) && v) return v
    }
  }
  return null
}

/**
 * ההודעה עצמה אומרת שהתשלום נכשל? (Cardcom שולחת גם על כישלונות: responsecode שאינו 0.
 * Grow: data[statusCode] שאינו 2.) הודעה כזו לא נרשמת לאישור, כדי שכרטיס שנדחה לא יסומן "שולם" בטעות.
 */
export function noticeSaysFailed(fields: Record<string, string>): boolean {
  const cardcom = hint(fields, 'responsecode')
  if (cardcom !== null && cardcom.trim() !== '0') return true
  const grow = hint(fields, 'data[statusCode]') ?? hint(fields, 'data.statusCode')
  if (grow !== null && grow.trim() !== '2') return true
  return false
}

export async function recordNotice(
  admin: SupabaseClient,
  provider: string,
  fields: Record<string, string>,
): Promise<'recorded' | 'duplicate' | 'failed'> {
  if (noticeSaysFailed(fields)) return 'failed'
  const rawAmount = pick(fields, NOTICE_AMOUNT)
  const amount = rawAmount && /^\d+(\.\d{1,2})?$/.test(rawAmount.replace(/,/g, '')) ? Number(rawAmount.replace(/,/g, '')) : null
  const email = pick(fields, NOTICE_EMAIL)
  const ref = pick(fields, NOTICE_REF)
  const { error } = await admin.from('payment_notices').insert({
    provider,
    field_names: Object.keys(fields).sort().slice(0, 80),
    amount,
    payer_name: pick(fields, NOTICE_NAME)?.slice(0, 100) ?? null,
    payer_email: email && /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(email) ? email.slice(0, 254) : null,
    provider_ref: ref?.slice(0, 100) ?? null,
  })
  if (error && error.code === '23505') return 'duplicate'
  if (error) throw new Error(`payment_notices insert failed: ${error.message}`)
  return 'recorded'
}
