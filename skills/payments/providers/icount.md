# iCount (אייקאונט)

**נבדק ב-22.12.2026,** מול התיעוד של API גרסה 3 (apiv3.icount.co.il), מרכז העזרה (help.icount.co.il) ודף המסלולים. כל מספר וכל נתיב יכולים להשתנות: לפני שאומרים לה משהו, Claude פותח את המקור ובודק שוב.

**אין כאן קוד מוכן.** את החיבור Claude כותב לפי הדף הזה, בצורה של `assets/functions/_shared/pay-sumit.ts`, **אחרי** שקרא את התיעוד החי, ובודק את התשובה הראשונה ב-sandbox שדה אחרי שדה.

## בקצרה

| | |
|---|---|
| מה זה | מערכת הנהלת חשבונות עם עמודי סליקה. אחרי תשלום, iCount מפיקה לבד קבלה או חשבונית מס קבלה |
| הדרך המומלצת | **דרך 1:** עמוד סליקה אחד שבונים בלוח (או השרת יוצר אותו פעם אחת), ולכל בקשה השרת יוצר מכירה עם הסכום (`paypage/generate_sale`), עם כתובת הודעה משלה. האימות: `doc/info` לפי המסמך שנוצר |
| דרך 2 | עמוד סליקה מהלוח עם כתובת IPN. בלי מזהה של בקשה, ולכן ההודעה נרשמת לבדיקה שלה. עם מפתח API אפשר לפחות לוודא שהמסמך קיים (`doc/info`) |
| API | **רק במסלול Advanced ומעלה.** "מסלול Express ... לא ניתן להוסיף לו ... API" |
| סביבת בדיקות | **הכי נוחה מכולם:** 45 ימי ניסיון בחינם בלי כרטיס אשראי, **סימולטור אשראי** שלא עולה כסף, ו-sandbox ל-API |
| ביט | המקורות של iCount סותרים: דף אחד מסביר איך מפעילים ביט בעמודי הסליקה (עם מסוף PayMe), ודף אחר אומר "כרגע ... באשראי בלבד". בודקים מולם |
| תשלומים | `max_payments` בעמוד ובמכירה |

## פתיחת חשבון

**את:**
1. https://app.icount.co.il/signup.php : מייל, מזהה חברה באנגלית, סיסמה, ואז פרטים אישיים וסוג העסק. 45 ימי ניסיון בחינם, "ללא הזנת פרטי אשראי".
2. מסלול: **Advanced**, לא Express (בגלל ה-API).
3. סליקה, שתי אפשרויות:
   - **אין מספר ספק מחברת אשראי:** מסוף דרך PayMe, מתוך iCount ("להקים מסוף סליקה באופן מיידי"). ההרשמה מ-https://app.icount.co.il/admin/settings_cc.php .
   - **יש מספר ספק** (ישראכרט, כאל, מקס): מסוף iCount.
   אילו מסמכים, וכמה זמן לוקח האישור: לא מפורסם. שואלים אותם.
4. עמודי סליקה: **מערכת**, **הגדרות**, **מודולים**, ומפעילים "עמודי סליקה".

## סביבת הבדיקות

**הסימולטור** (https://help.icount.co.il/credit-card-processing/developers-credit-card-terminal/): **מערכת**, **הגדרות**, **סליקת אשראי**, בשורה "סימולטור אשראי" מסמנים "הפעל סימולטור אשראי" ושומרים. "חשבון שישאיר מסוף הדמיה פעיל לא יחוייב בגינו עלות חודשית".
- כרטיס להצלחה: `4580458045804580`. תוקף: היום או אחרי.
- כרטיסים לכישלון: `4580458000000000` (חסום), `4580000045800000` (גנוב), `4580000000000000` (סירוב).

**sandbox ל-API** (https://apiv3.icount.co.il/new_api_docs/welcome.md): כתובת `https://sandbox.icount.co.il/api/v3.php/`, נוצר מדף הטוקנים ("Create sandbox"), הטוקנים מתחילים ב-`sandbox_`. עד 2000 קריאות, 50 מסמכים ו-50 מיילים ביום. "card charges are simulated". *לא נבדק אם עמודי סליקה והודעות IPN עובדים ב-sandbox.* לא עובדים? בודקים בחשבון הניסיון עם הסימולטור.

## איפה המפתח

**את:** **מערכת**, **הגדרות**, **אוטומציה**, לשונית הטוקנים: https://app.icount.co.il/admin/settings_automation.php#tabs-api-tokens . יוצרים טוקן **ללא תפוגה**. לטוקן יש בדיוק את ההרשאות של המשתמשת שיצרה אותו, והוא עובד עד שמבטלים אותו.

**בשרת:** `ICOUNT_API_TOKEN`, ו-`ICOUNT_PAYPAGE_ID` (מספר עמוד הסליקה. לא סוד).

## איך החיבור עובד

כל הקריאות: `POST https://api.icount.co.il/api/v3.php/<module>/<method>` (ב-sandbox הכתובת שלמעלה, לפי `PAY_MODE`), כותרת `Authorization: Bearer <הטוקן>`, וגוף JSON. התשובה: `status` (true או false), `reason`, `error_description`.

**העמוד:** פעם אחת. בונים בלוח, או `paypage/create` עם `page_name`, `currency_id`, ו-`doctype` (ברירת מחדל `invrec`, חשבונית מס קבלה). מחזיר `paypage_id`.

**מכירה לכל בקשה:** `paypage/generate_sale`
- `paypage_id` (חובה), `description` ו-`sum` (למכירה של פריט אחד), או `items: [{ description, unitprice_incl, quantity }]` (`unitprice_incl` = כולל מע"מ. **לא כתוב אם `sum` כולל מע"מ:** לכן עדיף `items` עם `unitprice_incl`).
- `max_payments`, `email`, `client_name`, `phone`, `success_url`, `failure_url`, `cancel_url`, **`ipn_url`**.
- `ipn_url` = כתובת `pay-notify` עם ה-token. כך ההודעה קשורה לבקשה, כי בהודעה של iCount אין שום מזהה של הבקשה.
- `x_order_id` קיים, אבל הוא מספר שלם, ולא כתוב שהוא חוזר. לא משתמשים בו.
- התשובה: `sale_uniqid`, `sale_sid`, `sale_url`. הכתובת תקפה שעתיים. שומרים את `sale_uniqid` ב-`provider_ref`.

**ההודעה (IPN):** "upon successful billing", רק על הצלחה. POST. **בלי חתימה.** השדות: `cp` (העמוד), `sum`, `currency_code`, `num_of_payments`, `confirmation_code`, `cc_last4`, `doctype`, `docnum`, `customer_name`, `customer_email` ועוד. Content-Type לא כתוב: `readFields` קורא גם JSON וגם טופס.

**האימות:** `doc/info` עם `{ doctype, docnum, get_items: true }` מההודעה.
- מאושר רק אם המסמך קיים, `is_cancelled` לא true, המטבע ILS, `cc.confirmation_code` זהה לזה שבהודעה, ו-`cp` הוא העמוד שלה.
- הסכום: `totalwithvat`. מספר העסקה: `doctype` ו-`docnum` יחד (למשל `invrec-1043`). כך אותו מסמך לא סוגר שתי בקשות.
- הקשר לבקשה: ה-token בכתובת ההודעה. ועוד בדיקה: בתיאור הפריט במסמך (`items[].description`) מופיע מספר הבקשה, אם שמים אותו שם ביצירת המכירה.
- "בדיקה מול הסולק" בלי הודעה: אין חיפוש לפי מכירה. אפשר `doc/search` עם `start_ts` ו-`detail_level`, ולחפש את מספר הבקשה בתיאור. *לא נבדק.* אחרת הבקשה נשארת פתוחה, והיא בודקת בלוח של iCount.

## מה לא נבדק

- כל הקוד: אין תבנית, ושום קריאה לא נשלחה.
- אם `sum` ב-generate_sale כולל מע"מ.
- אם עמודי סליקה ו-IPN עובדים ב-sandbox.
- ה-Content-Type של ה-IPN, ואם יש ניסיונות חוזרים (רק רמז בתיעוד).
- ביט בעמודי הסליקה, ואיך תשלום בביט נראה בהודעה.
- המסמכים הנדרשים וזמן האישור של מסוף PayMe.

## מחירים

https://www.icount.co.il/plans/ . ב-22.12.2026, לפני מע"מ: Express 276 ש"ח לשנה (בלי API). **Advanced** "החל מ-32 ש"ח לחודש" עד 10 מסמכים, 59 עד 100, 85 עד 200. Master מ-111 ש"ח. סליקה: "₪30 לחודש מסוף iCount / ₪20 לחודש מסוף אחר". מסוף PayMe: 249 ש"ח חד פעמי, ועמלה 1.65%. **Claude בודק שוב בדף לפני שאומר לה, ואומר את התאריך.**

## מקורות

- https://apiv3.icount.co.il/ , https://apiv3.icount.co.il/new_api_docs/welcome.md , ותיעוד המודולים paypage, doc, cc, webhook
- https://help.icount.co.il/credit-card-processing/developers-credit-card-terminal/ (סימולטור), /create-cc-page/ , /cc-page-special-options/ , /integrated-cc-terminal/ (PayMe, ביט), https://help.icount.co.il/integration/webhooks/
- https://www.icount.co.il/plans/ , /features/api/ , /features/cc/ , /icount-cc/
- https://app.icount.co.il/signup.php
