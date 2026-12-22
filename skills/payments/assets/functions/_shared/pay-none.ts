// יעד: supabase/functions/_shared/pay-adapter.ts, רק בדרך 2 (דף מהלוח של חברת הסליקה, בלי מפתח API).
//
// בלי מפתח אין מול מה לאמת. לכן כאן אין פתיחת דף תשלום ואין אימות:
// pay-notify עם ?k= רושמת את ההודעה ב-payment_notices, והיא מאשרת אותה ביד.
// כשיהיה לה מפתח API, מחליפים את הקובץ הזה בחיבור המלא (pay-sumit.ts, pay-cardcom.ts, או זה ש-Claude כותב).

import { HttpError, type PayAdapter } from './pay-common.ts'

// שם החברה, כמו בעמודה provider בטבלה payments: 'sumit', 'cardcom', 'grow', 'icount' או אחר.
const PROVIDER = '<provider>'

export const adapter: PayAdapter = {
  id: PROVIDER,

  start() {
    return Promise.reject(
      new HttpError(409, 'התשלום נעשה בדף של חברת הסליקה. את הקישור אליו שולחת בעלת העסק.'),
    )
  },

  verify() {
    return Promise.resolve({ kind: 'not_paid', reason: 'אין חיבור API. ההודעות נרשמות, ומאשרים אותן ביד.' })
  },
}
