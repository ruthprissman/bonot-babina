// יעד: supabase/functions/pay-check/index.ts
// מעלים עם --no-verify-jwt: הדף /pay/<token> פתוח לקונה בלי כניסה.
//
// שני דברים:
//   { token }                       מה הדף הציבורי מראה: מה משלמים, כמה, ומה הסטטוס. בלי פרטי הקונה.
//   { token, verify: true, hints }  בדיקה מול הסולק: אחרי החזרה מדף התשלום, או בכפתור "בדיקה מול הסולק".
//                                   hints = הפרמטרים שהסולק הוסיף לכתובת החזרה. רמז בלבד.
// "שולם" נכתב רק אם הסולק עצמו אישר (adapter.verify), ורק דרך complete_payment.

import {
  adminClient,
  applyVerdict,
  cleanHints,
  errorResponse,
  HttpError,
  json,
  loadAttempts,
  loadPaymentByToken,
  logPayError,
  type Payment,
  preflight,
} from '../_shared/pay-common.ts'
import { adapter } from '../_shared/pay-adapter.ts'

/** לא שואלים את הסולק יותר מפעם ב-5 שניות על אותה בקשה, גם אם מרעננים בלי סוף. */
const MIN_SECONDS_BETWEEN_CHECKS = 5

function publicView(p: Payment, status: string) {
  return { status, description: p.description, amount: p.amount, maxPayments: p.max_payments, mode: p.mode }
}

Deno.serve(async (req) => {
  const pre = preflight(req)
  if (pre) return pre
  const admin = adminClient()

  try {
    if (req.method !== 'POST') throw new HttpError(405, 'method not allowed')
    const body = ((await req.json().catch(() => ({}))) ?? {}) as Record<string, unknown>
    const payment = await loadPaymentByToken(admin, body.token)
    if (!payment) throw new HttpError(404, 'הקישור לתשלום לא נמצא.')

    const current = payment.status !== 'open' ? payment.status : payment.needs_review ? 'review' : 'open'
    if (payment.status !== 'open' || body.verify !== true) return json(publicView(payment, current))

    const last = payment.checked_at ? Date.parse(payment.checked_at) : 0
    if (Date.now() - last < MIN_SECONDS_BETWEEN_CHECKS * 1000) return json(publicView(payment, current))
    await admin.from('payments').update({ checked_at: new Date().toISOString() }).eq('id', payment.id)

    const hints = cleanHints(body.hints)
    const attempts = await loadAttempts(admin, payment.id)
    const verdict = await adapter.verify({ payment, attempts, hints })
    const status = await applyVerdict(admin, payment, verdict, Object.keys(hints).length ? 'return' : 'check', Object.keys(hints))
    if (verdict.kind === 'paid' && status === 'paid' && adapter.afterPaid) {
      await adapter.afterPaid({ payment, hints }).catch((e) => logPayError(admin, 'pay-check afterPaid', e))
    }
    return json(publicView(payment, status))
  } catch (e) {
    if (!(e instanceof HttpError && e.status < 500)) {
      await logPayError(admin, 'pay-check', e, { provider: adapter.id })
    }
    return errorResponse(e)
  }
})
