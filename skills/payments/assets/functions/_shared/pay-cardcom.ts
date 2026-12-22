// יעד: supabase/functions/_shared/pay-adapter.ts   (רק כשהסולק הוא Cardcom)
//
// תבנית מהסקיל payments: החיבור ל-Cardcom (קארדקום), API גרסה 11, "סליקה בפרופיל נמוך".
// כל שם שדה כאן נבדק מול ה-swagger החי ב-22.12.2026:
// https://secure.cardcom.solutions/swagger/v11/swagger.json
// לפני העלאה: Claude פותח שוב את ה-swagger, ובודק את LowProfile/Create ואת LowProfile/GetLpResult.
// שימי לב: מספר התשלומים נמצא בתוך AdvancedDefinition, ושמות פרטי הקונה הם CardOwnerNameValue וכו'.
//
// איך תשלום מאומת ב-Cardcom:
//   1. LowProfile/Create מקבל ReturnValue = ה-token, ו-WebHookUrl (חובה אצלם). מחזיר Url ו-LowProfileId.
//      את LowProfileId השרת שומר (payment_attempts).
//   2. Cardcom שולחת הודעה (POST, JSON) ל-WebHookUrl. בלי חתימה. Cardcom עצמם: מאמתים ב-GetLpResult.
//   3. השרת שואל GetLpResult, רק עם LowProfileId ששמר בעצמו. מאושר רק אם ResponseCode = 0,
//      יש TranzactionInfo עם ResponseCode = 0, ו-ReturnValue הוא ה-token. את הסכום בודק complete_payment.
//   4. ביט דרך Cardcom הוא "עסקה מושהית" ולא חיוב מיידי (מאמר התמיכה של Cardcom). לא נבדק איך זה
//      נראה ב-GetLpResult, ולכן תשלום בביט עובר לבדיקה שלה ולא מסומן לבד.

import { env, fieldNamesOf, hint, type PayAdapter, postJson, ProviderError, type Verdict } from './pay-common.ts'

const BASE = 'https://secure.cardcom.solutions/api/v11'

// ---- ההחלטות שלה, מהשאלות בסקיל ----
/** Cardcom מפיקה מסמך (קבלה או חשבונית) בכל תשלום. רק אם מודול המסמכים פעיל אצלה. */
const ISSUE_DOCUMENT = false
/** המסמך נשלח לקונה במייל. */
const SEND_DOCUMENT_TO_PAYER = true

/** ExternalPaymentVector ב-GetLpResult: 104 = Bit דרך Cardcom. */
const BIT_VECTOR = 104

function auth() {
  return { TerminalNumber: Number(env('CARDCOM_TERMINAL')), ApiName: env('CARDCOM_API_NAME') }
}

type LpResult = {
  ResponseCode?: number
  Description?: string
  LowProfileId?: string
  TranzactionId?: number
  ReturnValue?: string | null
  ExternalPaymentVector?: number | null
  TranzactionInfo?: { ResponseCode?: number; Amount?: number; TranzactionId?: number } | null
}

function only<T extends Record<string, unknown>>(o: T): Partial<T> {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null && v !== undefined && v !== '')) as Partial<T>
}

export const adapter: PayAdapter = {
  id: 'cardcom',

  async start({ payment, notifyUrl, returnUrl, failUrl }) {
    const reply = await postJson(`${BASE}/LowProfile/Create`, {
      ...auth(),
      Operation: 'ChargeOnly',
      Amount: payment.amount,
      ISOCoinId: 1, // 1 = ILS
      ReturnValue: payment.token,
      ProductName: payment.description.slice(0, 50),
      SuccessRedirectUrl: returnUrl,
      FailedRedirectUrl: failUrl,
      CancelRedirectUrl: failUrl,
      WebHookUrl: notifyUrl,
      Language: 'he',
      UIDefinition: only({
        CardOwnerNameValue: payment.payer_name?.slice(0, 50),
        CardOwnerEmailValue: payment.payer_email?.slice(0, 50),
        CardOwnerPhoneValue: payment.payer_phone?.slice(0, 50),
      }),
      ...(payment.max_payments > 1 ? { AdvancedDefinition: { MaxNumOfPayments: payment.max_payments } } : {}),
      ...(ISSUE_DOCUMENT
        ? {
          Document: only({
            Name: (payment.payer_name ?? payment.description).slice(0, 50),
            Email: payment.payer_email,
            IsSendByEmail: SEND_DOCUMENT_TO_PAYER,
            DocumentTypeToCreate: 'Auto',
            Products: [{ Description: payment.description, UnitCost: payment.amount }],
          }),
        }
        : {}),
    })
    const d = reply.data as { ResponseCode?: number; Description?: string; Url?: string; LowProfileId?: string } | null
    if (reply.status !== 200 || !d || Number(d.ResponseCode) !== 0 || !d.Url || !d.LowProfileId) {
      throw new ProviderError(
        `Cardcom LowProfile/Create: HTTP ${reply.status}, ResponseCode ${d?.ResponseCode}, ${d?.Description ?? ''}`.trim(),
        reply.text.slice(0, 500),
      )
    }
    return { url: d.Url, ref: d.LowProfileId, secret: null }
  },

  async verify({ payment, attempts, hints }) {
    // רק מזהים שהשרת שמר בעצמו. מה שהגיע בהודעה רק אומר באיזה מהם להתחיל.
    const stored = attempts.map((a) => a.provider_ref).filter((x): x is string => !!x)
    const hinted = hint(hints, 'LowProfileId') ?? hint(hints, 'lowprofilecode')
    const order = hinted && stored.includes(hinted) ? [hinted, ...stored.filter((x) => x !== hinted)] : stored

    for (const lowProfileId of order.slice(0, 5)) {
      const reply = await postJson(`${BASE}/LowProfile/GetLpResult`, { ...auth(), LowProfileId: lowProfileId })
      if (reply.status !== 200 || !reply.data) {
        // תקלה (רשת, פרטי חיבור): זורקים, ו-pay-notify עונה 500 כדי ש-Cardcom תשלח שוב.
        throw new ProviderError(`Cardcom GetLpResult: HTTP ${reply.status}`, reply.text.slice(0, 500))
      }
      const d = reply.data as LpResult
      const seen = fieldNamesOf(d)
      if (Number(d.ResponseCode) !== 0) continue // למשל 5117-5119: עדיין לא שולם
      if (d.ReturnValue !== payment.token) {
        return { kind: 'rejected', reason: 'דף התשלום שייך לבקשה אחרת (ReturnValue)', seen } satisfies Verdict
      }
      const t = d.TranzactionInfo
      if (!t) continue
      if (t.ResponseCode !== undefined && Number(t.ResponseCode) !== 0) continue
      if (Number(d.ExternalPaymentVector) === BIT_VECTOR) {
        return { kind: 'review', reason: 'תשלום בביט דרך Cardcom הוא עסקה מושהית. בודקים בלוח של Cardcom ומסמנות ביד.', seen }
      }
      const ref = d.TranzactionId ?? t.TranzactionId
      if (!ref) return { kind: 'review', reason: 'Cardcom לא החזירה מספר עסקה', seen }
      return { kind: 'paid', amount: Number(t.Amount), ref: String(ref), seen }
    }
    return { kind: 'not_paid', reason: 'Cardcom: אין חיוב בדפים של הבקשה הזו' }
  },
}
