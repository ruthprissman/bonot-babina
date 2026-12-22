// יעד: supabase/functions/pay-notify/index.ts
// מעלים עם --no-verify-jwt: הסולק שולח בלי שום כותרת. בלי הדגל, Supabase עונה 401 והתשלום לא נקלט.
//
// הסולק מודיע, משרת לשרת, שמשהו קרה. שתי כתובות:
//   .../functions/v1/pay-notify?t=<token>   דרך 1: הודעה על בקשה מסוימת. השרת מאמת מול הסולק.
//   .../functions/v1/pay-notify?k=<מפתח>   דרך 2: דף שבנתה בלוח של הסולק. ההודעה רק נרשמת
//                                            ב-payment_notices, והיא מאשרת ביד. המפתח: PAY_NOTICE_KEY.
//
// ההודעה אינה הוכחה. הכתובת אנונימית, ואצל חלק מהסולקים אין להודעה שום חתימה. לכן לא קוראים
// ממנה "שולם". ה-token אומר על איזו בקשה מדובר, ואז השרת שואל את הסולק בעצמו (adapter.verify).
// הודעה מזויפת גורמת לשאלה שלא מוצאת כלום.
//
// תשובות: 200 כשההודעה טופלה, גם אם לא שולם (אחרת הסולק שולח שוב ושוב).
//          500 רק כשלא הצלחנו לשאול את הסולק (תקלה ברשת, אצלו או אצלנו): כך הוא ישלח שוב.

import {
  adminClient,
  applyVerdict,
  json,
  loadAttempts,
  loadPaymentByToken,
  logPayError,
  logPayEvent,
  readFields,
  recordNotice,
  sameSecret,
  TOKEN_RE,
} from '../_shared/pay-common.ts'
import { adapter } from '../_shared/pay-adapter.ts'

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok')
  const admin = adminClient()
  const url = new URL(req.url)
  const token = url.searchParams.get('t') ?? url.pathname.split('/').pop() ?? ''
  const fields = await readFields(req)
  const fieldNames = Object.keys(fields).sort()

  // דרך 2: הודעה מדף בלוח של הסולק
  const noticeKey = url.searchParams.get('k')
  if (noticeKey !== null) {
    try {
      if (!sameSecret(noticeKey, Deno.env.get('PAY_NOTICE_KEY')?.trim() ?? '')) {
        await logPayEvent(admin, 'payment_notice', {
          provider: adapter.id,
          what: 'הגיעה הודעה עם מפתח שגוי. לא נרשמה.',
          field_names: fieldNames.slice(0, 40),
        })
        return json({ ok: false }, 200)
      }
      const result = await recordNotice(admin, adapter.id, fields)
      await logPayEvent(admin, 'payment_notice', {
        provider: adapter.id,
        what: result === 'failed'
          ? 'חברת הסליקה דיווחה על תשלום שנכשל. לא נרשם לאישור.'
          : result === 'duplicate'
          ? 'אותה הודעה מחברת הסליקה הגיעה שוב.'
          : 'הגיעה הודעה מחברת הסליקה. מחכה לאישור שלך.',
        field_names: fieldNames.slice(0, 40),
      })
      return json({ ok: true }, 200)
    } catch (e) {
      await logPayError(admin, 'pay-notify notice', e, { field_names: fieldNames.slice(0, 40) })
      return json({ ok: false }, 500)
    }
  }

  if (!TOKEN_RE.test(token)) {
    await logPayEvent(admin, 'payment_notice', {
      provider: adapter.id,
      what: 'הגיעה הודעה בלי קישור תקין. לא נעשה כלום.',
      field_names: fieldNames.slice(0, 40),
    })
    return json({ ok: false }, 200)
  }

  try {
    const payment = await loadPaymentByToken(admin, token)
    if (!payment) {
      await logPayEvent(admin, 'payment_notice', {
        provider: adapter.id,
        what: 'הגיעה הודעה על בקשה שלא קיימת. לא נעשה כלום.',
        field_names: fieldNames.slice(0, 40),
      })
      return json({ ok: false }, 200)
    }

    if (payment.status === 'paid') {
      // אותה הודעה שוב (הסולק שולח שוב כשהוא לא בטוח שקיבלנו). כלום לא משתנה.
      if (adapter.afterPaid) await adapter.afterPaid({ payment, hints: fields }).catch(() => {})
      return json({ ok: true }, 200)
    }

    const attempts = await loadAttempts(admin, payment.id)
    const verdict = await adapter.verify({ payment, attempts, hints: fields })
    const status = await applyVerdict(admin, payment, verdict, 'notify', fieldNames)
    if (verdict.kind === 'paid' && status === 'paid' && adapter.afterPaid) {
      await adapter.afterPaid({ payment, hints: fields }).catch((e) => logPayError(admin, 'pay-notify afterPaid', e))
    }
    return json({ ok: true }, 200)
  } catch (e) {
    await logPayError(admin, 'pay-notify', e, { provider: adapter.id, field_names: fieldNames.slice(0, 40) })
    return json({ ok: false }, 500)
  }
})
