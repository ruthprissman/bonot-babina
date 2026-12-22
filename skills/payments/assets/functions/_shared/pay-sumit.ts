// יעד: supabase/functions/_shared/pay-adapter.ts   (רק כשהסולק הוא SUMIT)
//
// תבנית מהסקיל payments: החיבור ל-SUMIT (סומיט). כל שם שדה כאן נבדק מול ה-OpenAPI החי
// של SUMIT ב-22.12.2026: https://app.sumit.co.il/swagger/v1/swagger.json
// לפני העלאה: Claude פותח שוב את ה-swagger, ובודק את שלוש הנקודות שבהן הקוד משתמש
// (beginredirect, payments/get, payments/list). השתנה שם של שדה? מתקנים לפי ה-swagger, לא לפי הזיכרון.
//
// איך תשלום מאומת ב-SUMIT:
//   1. beginredirect מקבל ExternalIdentifier = ה-token של הבקשה, ומחזיר רק RedirectURL.
//   2. הקונה חוזרת לדף שלנו, ו-SUMIT מוסיף לכתובת OG-PaymentID, OG-CustomerID, OG-ExternalIdentifier.
//   3. השרת שואל את SUMIT: payments/get עם PaymentID. מאושר כש-ValidPayment = true, והסכום מדויק
//      (את הסכום בודק complete_payment). מספר תשלום אחד לא יכול לסגור שתי בקשות (paid_ref ייחודי).
//      בדיקה נוספת: ExternalIdentifier מלא ושונה מה-token של הבקשה = תשלום של בקשה אחרת, לא מסומן.
//      ExternalIdentifier ריק: מאושר לפי המספר והסכום.
//   4. בלי OG-PaymentID (תשלום בביט: SUMIT כותבים שהפרמטרים לא חוזרים. או שהקונה סגרה את הלשונית,
//      או לחיצה על "בדיקה מול הסולק"): payments/list על הימים האחרונים, ומחפשים את התשלום
//      שה-ExternalIdentifier שלו הוא ה-token. בדיוק אחד = מאומת. יותר מאחד = לבדיקה שלה.
//
// הודעה משרת לשרת (IPNURL): מופיעה במאמר עזרה של SUMIT, אבל לא בסכמה של beginredirect.
// לא נבדקה. לכן כבויה כאן (SEND_IPNURL). הסקיל מסביר איך מנסים אותה בחברת הבדיקות.

import {
  env,
  fieldNamesOf,
  hint,
  type PayAdapter,
  type Payment,
  postJson,
  ProviderError,
  type Verdict,
} from './pay-common.ts'

const BASE = 'https://api.sumit.co.il'

// ---- ההחלטות שלה, מהשאלות בסקיל ----
/** SUMIT שולחת לקונה מייל עם המסמך (קבלה או חשבונית) כשהתשלום מצליח. */
const SEND_DOCUMENT_TO_PAYER = true
/** כמה שעות דף התשלום של SUMIT פתוח. ברירת המחדל שלהם שעה, המרבי 240. */
const EXPIRATION_HOURS = 24
/** IPNURL: רק אחרי שנוסה בחברת הבדיקות ועבד. ראו "SUMIT: הודעה משרת לשרת" בסקיל. */
const SEND_IPNURL = false

/** SUMIT ענתה, אבל עם Status שאינו 0. 1 = BusinessError (למשל: אין תשלום במספר הזה). */
class SumitStatusError extends ProviderError {
  constructor(message: string, readonly sumitStatus: number | string | undefined, details?: unknown) {
    super(message, details)
  }
}

type SumitReply = {
  Status?: number | string
  UserErrorMessage?: string | null
  TechnicalErrorDetails?: string | null
  Data?: unknown
}

/** כל קריאה ל-SUMIT: POST עם JSON, ופרטי החיבור בתוך הגוף (Credentials). Status 0 = הצליח. */
async function sumit<T>(path: string, body: Record<string, unknown>): Promise<T> {
  const reply = await postJson(`${BASE}${path}`, {
    Credentials: { CompanyID: Number(env('SUMIT_COMPANY_ID')), APIKey: env('SUMIT_API_KEY') },
    ...body,
  })
  const d = reply.data as SumitReply | null
  if (reply.status !== 200 || !d || typeof d !== 'object') {
    throw new ProviderError(`SUMIT ${path}: HTTP ${reply.status}`, reply.text.slice(0, 500))
  }
  if (d.Status !== 0 && d.Status !== '0' && d.Status !== 'Success') {
    throw new SumitStatusError(
      `SUMIT ${path}: Status ${d.Status} ${d.UserErrorMessage ?? ''}`.trim(),
      d.Status,
      d.TechnicalErrorDetails ?? null,
    )
  }
  return d.Data as T
}

/** שדות מ-Payment (Typed.Payment ב-swagger) שהקוד משתמש בהם. */
type SumitPayment = {
  ID?: number
  ValidPayment?: boolean
  Amount?: number
  Currency?: number | string
  ExternalIdentifier?: string | null
  Status?: string | null
  StatusDescription?: string | null
}

function judge(pay: SumitPayment | undefined | null, p: Payment): Verdict {
  if (!pay) return { kind: 'not_paid', reason: 'SUMIT לא החזירה תשלום' }
  if (pay.ValidPayment !== true) return { kind: 'not_paid', reason: 'התשלום לא תקין אצל SUMIT (ValidPayment)' }
  // בדיקה נוספת: מזהה מלא ושונה = התשלום שייך לבקשה אחרת. מזהה ריק (אצל SUMIT השדה "כשקיים"):
  // מאשרים לפי מספר התשלום והסכום. complete_payment בודק את הסכום, ומספר תשלום סוגר בקשה אחת בלבד.
  if (pay.ExternalIdentifier && pay.ExternalIdentifier !== p.token) {
    return { kind: 'rejected', reason: 'לא שייך לבקשה הזו: תשלום של בקשה אחרת' }
  }
  if (pay.Currency !== undefined && pay.Currency !== 0 && pay.Currency !== 'ILS') {
    return { kind: 'review', reason: `התשלום לא בשקלים (Currency ${pay.Currency})` }
  }
  if (pay.ID === undefined || pay.ID === null) return { kind: 'review', reason: 'SUMIT לא החזירה מספר תשלום' }
  return { kind: 'paid', amount: Number(pay.Amount), ref: String(pay.ID) }
}

export const adapter: PayAdapter = {
  id: 'sumit',

  async start({ payment, notifyUrl, returnUrl, failUrl }) {
    const data = await sumit<{ RedirectURL?: string | null }>('/billing/payments/beginredirect/', {
      Customer: {
        Name: payment.payer_name ?? payment.description,
        EmailAddress: payment.payer_email,
        Phone: payment.payer_phone,
        // Automatic: SUMIT מחפשת לקוח קיים לפי כל השדות שנשלחו, במקום ליצור חדש בכל תשלום
        SearchMode: 0,
      },
      Items: [{ Item: { Name: payment.description }, Quantity: 1, UnitPrice: payment.amount }],
      VATIncluded: true,
      ExternalIdentifier: payment.token,
      RedirectURL: returnUrl,
      CancelRedirectURL: failUrl,
      MaximumPayments: payment.max_payments,
      ExpirationHours: EXPIRATION_HOURS,
      UpdateCustomerOnSuccess: SEND_DOCUMENT_TO_PAYER,
      ...(SEND_IPNURL ? { IPNURL: notifyUrl } : {}),
    })
    if (!data?.RedirectURL) throw new ProviderError('SUMIT לא החזירה כתובת לדף תשלום')
    // אין עדיין מספר תשלום: הוא נוצר רק כשהקונה משלמת.
    return { url: data.RedirectURL, ref: null, secret: null }
  },

  async verify({ payment, hints }) {
    const paymentId = hint(hints, 'OG-PaymentID')
    if (paymentId && /^\d{1,18}$/.test(paymentId)) {
      let data: { Payment?: SumitPayment } | null = null
      try {
        data = await sumit<{ Payment?: SumitPayment }>('/billing/payments/get/', { PaymentID: Number(paymentId) })
      } catch (e) {
        // SUMIT ענתה, אבל לא עם תשלום (למשל מספר תשלום מומצא. איזה Status חוזר אז, לא נבדק):
        // ממשיכים לחיפוש לפי ה-ExternalIdentifier למטה. מפתח שגוי או תקלה אצלם: גם החיפוש ייכשל,
        // וזה יגיע ליומן השגיאות. תקלת רשת (בלי תשובה מ-SUMIT): זורקים מיד.
        if (!(e instanceof SumitStatusError)) throw e
      }
      if (data) return { ...judge(data.Payment, payment), seen: fieldNamesOf(data) }
    }

    // בלי מספר תשלום: מחפשים לפי ה-ExternalIdentifier, מיום לפני הבקשה ועד עכשיו.
    const from = new Date(Date.parse(payment.created_at) - 24 * 3600 * 1000).toISOString()
    const to = new Date(Date.now() + 3600 * 1000).toISOString()
    const matches: SumitPayment[] = []
    let seen: string[] = []
    let start = 0
    for (let page = 0; page < 5; page++) {
      const data = await sumit<{ Payments?: SumitPayment[]; HasNextPage?: boolean }>('/billing/payments/list/', {
        Date_From: from,
        Date_To: to,
        Valid: true,
        StartIndex: start,
      })
      const mine = (data?.Payments ?? []).filter((x) => x?.ExternalIdentifier === payment.token)
      if (mine.length && !seen.length) seen = fieldNamesOf(mine[0])
      matches.push(...mine)
      if (!data?.HasNextPage) break
      start += 1000 // SUMIT: עמודים של 1000
    }
    if (matches.length === 0) return { kind: 'not_paid', reason: 'לא נמצא תשלום עם המזהה של הבקשה' }
    if (matches.length > 1) {
      return { kind: 'review', reason: `נמצאו ${matches.length} תשלומים עם המזהה של הבקשה. בודקים בלוח של SUMIT` }
    }
    return { ...judge(matches[0], payment), seen }
  },
}
