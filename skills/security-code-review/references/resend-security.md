# Resend Integration — Security Best Practices

## API Key Management
- `RESEND_API_KEY` נקרא **בצד שרת בלבד**, לעולם לא בקוד שמגיע לדפדפן
- ב-Edge Functions: `Deno.env.get('RESEND_API_KEY')`
- **ב-Cloudflare Workers / Vercel Edge: קרא את ה-env בתוך הפונקציה, לא ב-module scope.**
  ה-env נקשר בזמן הבקשה, וקריאה ברמת המודול תחזיר `undefined` בפרודקשן
- כל שימוש במפתח חייב לשבת ב-`supabase/functions`. בקוד שב-`app/src` אין לו מקום בכלל

```bash
# האם מפתח ה-API דולף לקוד קליינט?
grep -rn "RESEND_API_KEY" --include="*.ts" --include="*.tsx" app/src/ \
  | grep -v "supabase/functions/"
```
כל תוצאה כאן היא ממצא CRITICAL עד שיוכח אחרת.

## ולידציה לפני שליחה

```typescript
// אל תאפשר לקלט משתמש לקבוע את השולח — זו הדרך הקלה לזייף מיילים
// מהדומיין שלך ולשרוף את המוניטין שלו
const ALLOWED_SENDERS = ["noreply@yourdomain.com", "support@yourdomain.com"];
if (!ALLOWED_SENDERS.includes(senderEmail)) throw new Error("Invalid sender");
```

**Header injection:** כתובות נמען שמקורן בקלט חופשי עלולות להכיל תווי בקרה
או סימני bidi בלתי-נראים (נפוץ מאוד בהקלדה בעברית). נקה אותם לפני השליחה —
`\r`, `\n`, ו-U+200E/U+200F/U+202A-U+202E — אחרת אפשר להזריק כותרות נוספות.

## בדיקת ה-response

```typescript
const { data, error } = await resend.emails.send(payload);
if (error) {
  console.error("Resend error:", error.name, error.message); // לוג פנימי בלבד
  throw new Error("שליחת המייל נכשלה");                      // הודעה כללית למשתמש
}
```
אל תחזיר ל-client את גוף השגיאה של Resend — הוא מכיל לעיתים כתובות מלאות,
מזהי הודעות ופרטי חשבון.

## Webhooks — הנקודה הרגישה ביותר

Resend שולח אירועי מסירה (delivered / bounced / complained / opened / clicked)
ל-endpoint ציבורי שלך. **endpoint כזה חייב לאמת חתימה**, אחרת כל אחד יכול
לזייף אירועים: לסמן אנשי קשר כחסומים, לזהם סטטיסטיקות, או להפעיל אוטומציות.

```bash
# האם קיים אימות חתימה?
grep -rn "svix\|Svix-Signature\|webhook_secret\|RESEND_WEBHOOK" \
  --include="*.ts" app/src/ supabase/functions/ 2>/dev/null
```

**מה לבדוק:**
- החתימה מאומתת דרך **Svix** עם `RESEND_WEBHOOK_SECRET`
- האימות מתבצע על ה-**raw body**, לפני `JSON.parse` — גוף שנותח מחדש
  ומוסרל לא יתאים לחתימה
- יש בדיקת timestamp (חלון זמן) כדי למנוע replay של אירוע ישן
- אם קיים fallback של `?token=` בלבד — זהו שומר חלש. הוא עובר ב-URL, ולכן
  נכנס ללוגים של שרתים ופרוקסי. קביל רק כגיבוי זמני, לא כהגנה יחידה
- אירוע לא מאומת חייב לחזור 401 ולא לגעת בבסיס הנתונים

**מלכודת:** אם ה-webhook מסמן אנשי קשר כ-`blocked` על bounce/complaint,
זייפן יכול לחסום לקוחות אמיתיים בשליחת אירועים מזויפים. זו לא הצקה —
זו מחיקה שקטה של רשימת התפוצה.

## קישורי הסרה ואימות

- טוקן ההסרה חייב להיות **לא-ניחוש** (16 בייט אקראיים ומעלה), לא מזהה
  רץ ולא ה-email עצמו בבסיס 64
- ההסרה עצמה מתבצעת רק ב-POST או בלחיצה מפורשת בדף. **סורקי קישורים של
  תיבות דואר פותחים כל URL בהודעה** — הסרה ב-GET מסירה אנשים בטעות
- דף ההסרה לא חושף פרטים על איש הקשר לפני אימות הטוקן
- `redirectTo` / `next` בפרמטרים של קישורים לא מקבל URL שרירותי (open redirect)

## Rate limiting וכפילויות

- כל endpoint ששולח מייל וניתן להפעלה מבחוץ צריך תקרה
- שליחה המונית: ודא שיש מנגנון שמונע שליחה כפולה אם התהליך נופל באמצע
  ומופעל מחדש (claim / lock / דגל `sent_at` ברמת הנמען)
- `resend.batch.send` מוגבל בגודל — בדוק שיש חלוקה לאצוות ושכשל באצווה
  אחת לא מפיל את השאר בשקט

## מה לחפש בסריקה

```bash
# איתור ספק המייל בפרויקט
grep -rln "resend\|Resend" --include="*.ts" --include="*.json" . \
  | grep -v node_modules | head

# כל מקום ששולח מייל
grep -rn "emails.send\|batch.send\|sendEmail\|from:.*@" \
  --include="*.ts" app/src/ supabase/functions/ 2>/dev/null | grep -v node_modules

# דומיין שולח קשיח / כתובת בדיקה שנשארה בפרודקשן
grep -rn "onboarding@resend.dev\|@resend.dev" --include="*.ts" . | grep -v node_modules
```
`onboarding@resend.dev` הוא שולח הבדיקה של Resend. אם הוא מופיע בקוד
שרץ בפרודקשן — זה ממצא: מיילים ייחסמו או ייכנסו לספאם, והדומיין שלך
לא מאומת.
