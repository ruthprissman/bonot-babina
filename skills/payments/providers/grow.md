# Grow (גרואו, לשעבר משולם)

**נבדק ב-22.12.2026,** מול התיעוד למפתחים של Grow (developers.grow.business), האתר שלהם, והתנאים (מהדורת יולי 2026). כל מספר וכל נתיב יכולים להשתנות: לפני שאומרים לה משהו, Claude פותח את המקור ובודק שוב.

**אין כאן קוד מוכן.** את החיבור Claude כותב לפי הדף הזה, בצורה של `assets/functions/_shared/pay-sumit.ts`, **אחרי** שקרא את הדפים החיים בתיעוד, ובודק את התשובה הראשונה בסביבת הבדיקות שדה אחרי שדה.

## בקצרה

| | |
|---|---|
| הדרך המומלצת | **דרך 1** (createPaymentProcess), אבל **אי אפשר לסיים אותה במפגש:** את המזהים לחיבור מקבלים מהתמיכה של Grow, וגם את המזהים של סביבת הבדיקות. אחרי הבדיקות Grow בודקים את החיבור ידנית, וזה "may take several business days". רק אחר כך הם נותנים את המזהים לייצור |
| דרך 2 | לינקים לתשלום שבונים בלוח של Grow (https://grow.website/), עם Webhook שהתמיכה מפעילה. בלי חתימה. בדרך 2 ההודעה רק נרשמת לבדיקה שלה |
| סביבת בדיקות | **יש** (sandbox), עם כרטיסי בדיקה. **לביט, Apple Pay ו-Google Pay אין סביבת בדיקות:** "processed in the Live environment and will be charged as real transactions" |
| ביט | תשלום אחד בלבד, בלי תשלומים. הסכום המרבי: Grow סותרים את עצמם (5,000 בדף אחד, 3,600 בטבלת השגיאות). **בודקים בתיעוד החי לפני שאומרים לה** |
| תשלומים | `maxPaymentNum` (עד 12). החשבון צריך להיות מוגדר לתשלומים (שגיאה 740: "החשבון מוגדר עם סוג תשלום רגיל בלבד") |
| מסמכים | אפשר להגדיר הפקה אוטומטית של חשבוניות, בלי עלות נוספת (בהגדרות המסמכים בלוח) |
| שדות חובה | **שם מלא (שתי מילים לפחות) וטלפון נייד ישראלי** של הקונה. לכן בדף התשלום שלה חייבים את שניהם |

## פתיחת חשבון

**את:** https://grow.business/join-us/ . בוחרת "אינטגרציית API", ואז "צוות ה-Payments שלנו ייצור איתך קשר". Grow כותבים שההרשמה "תוך יום עסקים אחד", אבל לפי התנאים, אישור הסולק ובדיקת העסק בלי התחייבות לזמן. רשימת מסמכים: לא מפורסמת. ובתנאים (4.4): לכל כתובת אתר צריך "אישור סליקה ייעודי".

אומרים לה לבקש מהתמיכה (support@grow.business), במייל אחד: מזהים לסביבת הבדיקות (userId ו-pageCode), ושהחשבון יאפשר תשלומים אם היא רוצה.

## מה Grow בודקים לפני הייצור

מתוך https://developers.grow.business/reference/live-environment : הם קוראים את היומנים, ובודקים שהבקשות נכונות, שההודעות מהשרת מטופלות, שהשרת עונה 200, ושנשלח approveTransaction. לאתר מכירה יש גם דרישות: אתר ודומיין פעילים, דף פרטי לקוחה לפני התשלום, טלפון וכתובת העסק באתר, תיבת סימון של התקנון עם קישור, ותקנון בדף הבית (משלוח, אחריות, גיל, ביטול, פרטיות). **שווה לבדוק את זה מול הסקיל legal-pages לפני שמבקשים.**

## איך החיבור עובד

- כתובות: בדיקות `https://sandbox.meshulam.co.il/api/light/server/1.0/`, ייצור `https://secure.meshulam.co.il/api/light/server/1.0/`. לפי `PAY_MODE`.
- **כל בקשה ב-`multipart/form-data`,** לא JSON (`postForm` ב-pay-common). רק מהשרת. "Do not include any special characters in any parameter": לכן לתיאור מותרות אותיות, ספרות, רווח, נקודה, פסיק ומקף, ובדיקת הקלט אוכפת את זה.
- המפתחות בשרת: `GROW_USER_ID`, `GROW_PAGE_CODE` (דף לכרטיס ודף לביט יכולים להיות שונים). `apiKey` רק לפלטפורמות שמנהלות כמה עסקים, לא לה.

**פתיחת דף:** `createPaymentProcess`
- חובה: `pageCode`, `userId`, `sum`, `successUrl` (https, לא localhost), `cancelUrl`, `description`, `pageField[fullName]`, `pageField[phone]`.
- רשות: `pageField[email]`, `maxPaymentNum` (מ-2. אסור לשלוח יחד עם `paymentNum`: שגיאה 736), `cField1` (כאן: ה-token של הבקשה), `notifyUrl` (כתובת `pay-notify`).
- התשובה (JSON, לפעמים עם Content-Type של טקסט: קוראים את הגוף בעצמנו): `{"status":1,"err":"","data":{"processId","processToken","url"}}`. כישלון: `status` 0, ו-`err.message`.
- **את `processId` ואת `processToken` לא מראים לקונה.** שומרים ב-`payment_attempts`: `processId` ב-`provider_ref`, ו-`processToken` ב-`provider_secret`.
- הכתובת תקפה 10 דקות. לכן הדף נפתח בכל לחיצה מחדש.
- החזרה ל-`successUrl` לא מביאה פרטי עסקה: "All the transaction information will be passed upon update - Server to Server."

**ההודעה** ל-`notifyUrl`: "HTTP POST ... NOT as JSON", טופס עם מפתחות בסוגריים: `status`, `err`, `data[statusCode]` ("2" = שולם), `data[status]` ("שולם"), `data[sum]`, `data[transactionId]`, `data[transactionToken]`, `data[processId]`, `data[processToken]`, `data[asmachta]`, `data[paymentsNum]`, `data[customFields][cField1]` ועוד. `readFields` ב-pay-common שומר אותם בדיוק בשמות האלה (`data[processId]`). **בלי חתימה.** לא אושרה קבלה? Grow שולחים שוב עד 6 פעמים, במרווחים של 10 עד 30 דקות. ובסביבת הבדיקות יש כלי שמדמה הודעה: `updateMyUrl/?url=<הכתובת>`.

**האימות (ההחלטה של הסקיל, ראו "Grow: למה שואלים" בסקיל):**
1. `data[processId]` מההודעה חייב להיות אחד שהשרת שמר לבקשה הזו, ו-`data[processToken]` זהה לזה שנשמר. רק Grow והשרת שלה יודעים אותו.
2. ואז שואלים את Grow: `getPaymentProcessInfo` עם `pageCode`, `processId`, `processToken` (מה שנשמר, לא מה שהגיע). בתשובה `data.transactions[]`: מאושר רק תשלום עם `statusCode` "2". הסכום: `sum`. מספר העסקה: `transactionId`. ו-`customField` אמור להחזיר את ה-token.
3. מעבירים ל-`complete_payment`.
4. **אחרי שסומן:** `approveTransaction` עם `pageCode` וכל השדות שהגיעו בהודעה: `transactionId`, `transactionToken`, `transactionTypeId`, `paymentType`, `sum`, `firstPaymentSum`, `periodicalPaymentSum`, `paymentsNum`, `allPaymentsNum`, `paymentDate`, `asmachta`, `description`, `fullName`, `payerPhone`, `payerEmail`, `cardSuffix`, `cardType`, `cardTypeCode`, `cardBrand`, `cardBrandCode`, `cardExp`, `processId`, `processToken`. זה `afterPaid` בחיבור. זה רק אישור קבלה: "does not alter the transaction status". בלעדיו Grow שולחים שוב, ו"may contact the business".

`statusCode`: 0 לא שולם, 2 שולם, 4 בוטל לפני שידור, 6 החזר, 9 נדחה.
`transactionTypeId`: 1 אשראי, 6 ביט, 13 Apple Pay, 14 Google Pay.

## כרטיסי בדיקה (sandbox)

`4580458045804580` (רק תשלום אחד. בתשלומים נכשל), `4580000000000000`, `4580111111111121`. המזהים של הבדיקות לא ציבוריים: מהתמיכה.

## מה לא נבדק

- כל הקוד: אין תבנית, ושום קריאה לא נשלחה.
- אם `x-www-form-urlencoded` מתקבל במקום multipart. משתמשים ב-multipart.
- אם `customField` בתשובה של getPaymentProcessInfo מחזיר את `cField1`. בדוגמה הוא ריק.
- איפה בלוח מוצגים userId ו-pageCode. לא מפורסם: Grow נותנים אותם.
- מהו `webhookKey` שמופיע בדוגמאות של Webhooks (דרך 2), ובאיזה Content-Type הם נשלחים.
- הסכום המרבי בביט (3,600 או 5,000).

## מחירים

https://grow.business/fees/ . ב-22.12.2026, לפני מע"מ: **Grow:** 0.75% לעסקה, ו-59 ש"ח לחודש בתשלום שנתי (או 69 חודשי), כולל 100 עסקאות ו-100 מסמכים. **Grow Light:** 1% לעסקה, ו-29 ש"ח לחודש בתשלום שנתי בלבד, כולל 20. ו-3DS 2.5 ש"ח לפעולה. אין היום מסלול חינמי. התקרה השנתית "₪50,000 למאגד" לא נכונה ל-Grow: בדף המחירים "ללא הגבלה על כמות העסקאות ועל הסליקה השנתית". **Claude בודק שוב בדף לפני שאומר לה, ואומר את התאריך.**

## מקורות

- https://developers.grow.business/reference/ : create-payment-process, regular-payment-overview, regular-payment-response, server-response, server-to-server-callback, server-response-1, get-payment-process-info, response-get-payment-info, approve-transaction, transaction-inquiry-overview, authentication, testing-environment, live-environment, payments, parameter-mapping, errors, ip-address
- https://developers.grow.business/docs/webhooks , /docs/webhook-field-mapping
- https://grow.business/fees/ , /join-us/ , /api-payments-faq , /popular-questions , /automated-invoices-faq , /terms
