// יעד: app/src/payments.ts
//
// תבנית מהסקיל payments: מה המסכים צריכים כדי לעבוד עם הסליקה.
// Claude מתאים את שורת הייבוא לקובץ החיבור הקיים ל-Supabase (לא יוצרים לקוח שני),
// ואת logEvent לפונקציה מהסקיל logs-and-errors, אם יש. אין? מוחקים את הקריאות אליה.
//
// מה הדפדפן לא עושה, אף פעם: לא קובע סטטוס, לא כותב "שולם" בלי הפונקציה במסד,
// לא רואה מפתח של הסולק, ולא שולח לסולק סכום. הסכום נקבע במסד, ונקרא בשרת.

import { supabase } from './lib/supabase'
import { logEvent } from './api'

export type PaymentStatus = 'open' | 'paid' | 'cancelled'

export type PaymentRow = {
  id: number
  token: string
  client_id: number | null
  description: string
  amount: number
  max_payments: number
  payer_name: string | null
  payer_email: string | null
  payer_phone: string | null
  provider: string
  mode: 'test' | 'live' | null
  status: PaymentStatus
  needs_review: boolean
  review_note: string | null
  paid_amount: number | null
  paid_at: string | null
  paid_source: 'provider' | 'manual' | null
  paid_ref: string | null
  paid_by: string | null
  created_at: string
}

const COLUMNS =
  'id, token, client_id, description, amount, max_payments, payer_name, payer_email, payer_phone, provider, mode, status, needs_review, review_note, paid_amount, paid_at, paid_source, paid_ref, paid_by, created_at'

// ---------------------------------------------------------------------------
// בתוך המערכת (מחוברות, לפי ההרשאות)
// ---------------------------------------------------------------------------

/** בקשת תשלום חדשה. את הערכים בודקים קודם בפונקציה של הטופס (input-validation). */
export async function createPaymentRequest(input: {
  clientId?: number | null
  description: string
  amount: number
  maxPayments?: number
  payerName?: string | null
  payerEmail?: string | null
  payerPhone?: string | null // רק ספרות, למשל 0501234567
}): Promise<{ id: number; token: string }> {
  const { data, error } = await supabase
    .from('payments')
    .insert({
      client_id: input.clientId ?? null,
      description: input.description.trim(),
      amount: Math.round(input.amount * 100) / 100,
      max_payments: input.maxPayments ?? 1,
      payer_name: input.payerName?.trim() || null,
      payer_email: input.payerEmail?.trim().toLowerCase() || null,
      payer_phone: input.payerPhone || null,
    })
    .select('id, token')
    .single()
  if (error) throw error
  void logEvent('record_created', {
    table: 'payments',
    record_id: data.id,
    what: `בקשת תשלום: ${input.description.trim()}, ${input.amount} ש"ח`,
  })
  return data as { id: number; token: string }
}

/** הקישור שהיא שולחת ללקוחה. הוא לא פג, ופותח דף תשלום חדש בכל לחיצה. */
export function paymentLink(token: string): string {
  return `${window.location.origin}/pay/${token}`
}

export async function listPayments(filter: { clientId?: number } = {}): Promise<PaymentRow[]> {
  let q = supabase.from('payments').select(COLUMNS).order('created_at', { ascending: false }).limit(200)
  if (filter.clientId !== undefined) q = q.eq('client_id', filter.clientId)
  const { data, error } = await q
  if (error) throw error
  return (data ?? []) as PaymentRow[]
}

/** דרך 3: "שולם" ביד. רק התפקיד שמורשה (הפונקציה במסד בודקת). */
export async function markPaidManually(id: number, note: string): Promise<string> {
  const { data, error } = await supabase.rpc('mark_payment_paid_manually', { p_payment_id: id, p_note: note })
  if (error) throw error
  if (data === 'paid') {
    void logEvent('record_updated', { table: 'payments', record_id: id, fields: ['status'], what: 'תשלום סומן "שולם" ביד' })
  }
  return String(data)
}

export async function cancelPaymentRequest(id: number): Promise<string> {
  const { data, error } = await supabase.rpc('cancel_payment_request', { p_payment_id: id })
  if (error) throw error
  if (data === 'cancelled') {
    void logEvent('record_updated', { table: 'payments', record_id: id, fields: ['status'], what: 'בקשת תשלום בוטלה' })
  }
  return String(data)
}

// ---------------------------------------------------------------------------
// הדף הציבורי /pay/<token>, בלי כניסה
// ---------------------------------------------------------------------------
export type PublicPayment = {
  status: PaymentStatus | 'review'
  description: string
  amount: number
  maxPayments: number
  mode: 'test' | 'live' | null
}

async function call<T>(fn: 'pay-check' | 'pay-start', body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke(fn, { body })
  if (error) {
    // ההודעה מהשרת היא משפט בעברית, כשהיא 4xx. אחרת: הודעה כללית.
    let message = 'משהו השתבש. נסי שוב בעוד רגע.'
    try {
      const j = await (error as { context?: Response }).context?.json()
      if (j?.error) message = String(j.error)
    } catch {
      // נשארת ההודעה הכללית
    }
    throw new Error(message)
  }
  return data as T
}

export function getPublicPayment(token: string): Promise<PublicPayment> {
  return call<PublicPayment>('pay-check', { token })
}

/**
 * אחרי החזרה מדף התשלום (?r=done), ובכפתור "בדיקה מול הסולק".
 * מעבירה לשרת את הפרמטרים שהסולק הוסיף לכתובת, כרמז בלבד. השרת שואל את הסולק בעצמו.
 */
export function verifyPublicPayment(token: string): Promise<PublicPayment> {
  const hints: Record<string, string> = {}
  new URLSearchParams(window.location.search).forEach((v, k) => {
    if (k !== 'r') hints[k] = v
  })
  return call<PublicPayment>('pay-check', { token, verify: true, hints })
}

/** "בדיקה מול חברת הסליקה" מתוך המערכת (מסך "תשלומים"), בלי פרמטרים מהכתובת. */
export function checkWithProvider(token: string): Promise<PublicPayment> {
  return call<PublicPayment>('pay-check', { token, verify: true, hints: {} })
}

/** "לתשלום": השרת פותח דף אצל הסולק, ומעבירים אליו את הקונה. */
export async function startPayment(token: string): Promise<void> {
  const res = await call<{ url?: string; status?: string }>('pay-start', { token })
  if (res.url) window.location.assign(res.url)
}

/** דף קנייה ציבורי (רק אם יש): המחיר נקרא בשרת מ-pay_products, לא מכאן. */
export async function startProductPayment(product: string, payer: { name: string; email: string; phone: string }): Promise<void> {
  const res = await call<{ url?: string }>('pay-start', { product, ...payer })
  if (res.url) window.location.assign(res.url)
}
