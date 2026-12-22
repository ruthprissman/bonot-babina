// יעד: supabase/functions/pay-start/index.ts
// מעלים עם --no-verify-jwt: הקונה לא מחוברת למערכת. הסוד הוא הקישור עצמו.
//
// הקונה לחצה "לתשלום". פותחים אצל הסולק דף תשלום חדש, עם הסכום מהמסד, ומחזירים את הכתובת שלו.
// הדף נפתח בכל לחיצה מחדש, כי אצל חלק מהסולקים הוא פג אחרי דקות. הקישור שלנו לא פג.
//
// שתי צורות:
//   { token }                      בקשת תשלום שנוצרה במערכת (מכרטיס לקוחה)
//   { product, name, email, phone } דף קנייה ציבורי (חלק ב בקובץ המסד). המחיר רק מ-pay_products.
// הסכום לא נלקח אף פעם ממה שהגיע מהדפדפן.

import {
  adminClient,
  errorResponse,
  functionsUrl,
  HttpError,
  json,
  loadPaymentByToken,
  logPayError,
  logPayEvent,
  type Payment,
  payMode,
  preflight,
  siteUrl,
} from '../_shared/pay-common.ts'
import { adapter } from '../_shared/pay-adapter.ts'

/** דף קנייה ציבורי? Claude משנה ל-true רק אם יש חלק ב במסד. */
const PUBLIC_PRODUCTS = false

function clean(value: unknown, max: number): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : ''
}

/** אותם כללים כמו בטופס (input-validation), שוב בשרת: בקשה יכולה להגיע גם בלי המסך. */
function payerFrom(body: Record<string, unknown>) {
  const name = clean(body.name, 100)
  const email = clean(body.email, 254).toLowerCase()
  let phone = clean(body.phone, 20).replace(/[^\d+]/g, '')
  if (phone.startsWith('+972')) phone = '0' + phone.slice(4)
  if (name.split(/\s+/).filter(Boolean).length < 2) throw new HttpError(400, 'שם מלא: שם פרטי ושם משפחה.')
  if (!/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(email)) throw new HttpError(400, 'כתובת מייל, למשל name@example.co.il.')
  if (!/^0[0-9]{8,9}$/.test(phone)) throw new HttpError(400, 'מספר טלפון: 9 או 10 ספרות, למשל 050-1234567.')
  return { name, email, phone }
}

Deno.serve(async (req) => {
  const pre = preflight(req)
  if (pre) return pre
  const admin = adminClient()

  try {
    if (req.method !== 'POST') throw new HttpError(405, 'method not allowed')
    const body = ((await req.json().catch(() => ({}))) ?? {}) as Record<string, unknown>

    let payment: Payment | null = null
    if (typeof body.token === 'string') {
      payment = await loadPaymentByToken(admin, body.token)
      if (!payment) throw new HttpError(404, 'הקישור לתשלום לא נמצא. כדאי לבקש קישור חדש.')
    } else if (PUBLIC_PRODUCTS && typeof body.product === 'string') {
      const payer = payerFrom(body)
      const { data: product, error } = await admin
        .from('pay_products')
        .select('id, name, amount, max_payments')
        .eq('slug', body.product)
        .eq('is_active', true)
        .maybeSingle()
      if (error) throw new Error(`reading pay_products failed: ${error.message}`)
      if (!product) throw new HttpError(404, 'המוצר לא נמצא, או שהוא כבר לא למכירה.')
      const { data: created, error: insertError } = await admin
        .from('payments')
        .insert({
          product_id: product.id,
          description: product.name,
          amount: product.amount,
          max_payments: product.max_payments,
          payer_name: payer.name,
          payer_email: payer.email,
          payer_phone: payer.phone,
          created_by: null,
        })
        .select('token')
        .single()
      if (insertError || !created) throw new Error(`creating payment failed: ${insertError?.message}`)
      payment = await loadPaymentByToken(admin, created.token)
      if (!payment) throw new Error('created payment not found')
    } else {
      throw new HttpError(400, 'חסר מה משלמים.')
    }

    if (payment.status === 'paid') return json({ status: 'paid' })
    if (payment.status === 'cancelled') throw new HttpError(410, 'בקשת התשלום בוטלה.')

    const mode = payMode()

    // הניסיון נרשם לפני הפנייה לסולק, והכתובת חוזרת לקונה רק אחרי שהמזהה של הדף נשמר.
    // כך אין אף פעם דף תשלום פתוח שהשרת לא יודע עליו.
    const { data: attempt, error: attemptError } = await admin
      .from('payment_attempts')
      .insert({ payment_id: payment.id, mode })
      .select('id')
      .single()
    if (attemptError || !attempt) throw new Error(`creating attempt failed: ${attemptError?.message}`)

    const page = `${siteUrl()}/pay/${payment.token}`
    const started = await adapter.start({
      payment,
      notifyUrl: `${functionsUrl()}/pay-notify?t=${payment.token}`,
      returnUrl: `${page}?r=done`,
      failUrl: `${page}?r=failed`,
    })

    const { error: updateError } = await admin
      .from('payment_attempts')
      .update({ provider_ref: started.ref, provider_secret: started.secret })
      .eq('id', attempt.id)
    if (updateError) throw new Error(`saving attempt failed: ${updateError.message}`)
    await admin.from('payments').update({ mode }).eq('id', payment.id)

    await logPayEvent(admin, 'payment_started', {
      table: 'payments',
      record_id: payment.id,
      provider: adapter.id,
      mode,
      what: `נפתח דף תשלום: ${payment.description}, ${payment.amount} ש"ח`,
    })
    return json({ url: started.url })
  } catch (e) {
    if (!(e instanceof HttpError && e.status < 500)) {
      await logPayError(admin, 'pay-start', e, { provider: adapter.id })
    }
    return errorResponse(e)
  }
})
