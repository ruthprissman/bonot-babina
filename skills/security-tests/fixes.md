# איך מתקנים: לכל ממצא, התיקון

Claude קורא את הקובץ הזה רק בשלב התיקון, אחרי שהיא אמרה מה לתקן. המפתח (למשל `open:`) הוא מה שכתוב בדוח של הסקריפט.

## כללים לכל תיקון

- מתקנים את המקור, לא את הסימפטום: כלל במסד ולא הסתרה של כפתור במסך.
- SQL שחוסם גישה: קודם קוראים את הכללים הקיימים של הטבלה, ומי משתמשת בה במסכים ובפונקציות. אחרי התיקון נכנסים למסך שלה ורואים שהוא עדיין עובד.
- ההרשאות נכתבות כמו בסקיל permissions (`is_allowed()`, `has_role('owner')`, בתוך `(select ...)`), ונשמרות גם כקובץ ב-`supabase/migrations`.
- מפתח סודי שנחשף: מחליפים אותו בשירות שנתן אותו, ורק אחר כך מוחקים מהקוד. מפתח שהיה בהיסטוריה של git נחשב חשוף גם אחרי מחיקה.

## מסד ופונקציות

| ממצא | תיקון |
|---|---|
| `open:<טבלה>`, `rls:`, `true:`, `outside-read:`, `outside-write:` | `alter table ... enable row level security`, ביטול ההרשאות של `anon`, וכללים לפי הטבלה ב"מי רואה מה". `using (true)` מוחלף ב-`(select public.is_allowed())` או בתפקיד. View: `alter view ... set (security_invoker = true)`, ואז הכללים של הטבלה שמתחתיו חלים גם עליו |
| `raise-role`, `add-self` | הכתיבה ל-`allowed_users` רק ל-`has_role('owner')`. מוחקים את הכלל שמרשה לכל אחת לעדכן את השורה שלה. צריך לתת לה לעדכן את השם שלה? `revoke update` על הטבלה, ו-`grant update (full_name)` על העמודה |
| `server-only:<טבלה.עמודה>` | העמודה נכתבת רק מהשרת: `revoke update, insert on <טבלה> from authenticated`, ו-`grant update (<שאר העמודות>)`. או trigger `_guard`, כמו בסקיל permissions, כשלבעלת העסק מותר ולאחרות לא |
| `server-table:<טבלה>` | טבלה שרק השרת כותב בה: `revoke insert, update, delete ... from anon, authenticated` |
| `function:<שם>`, `outside-rpc:<שם>` | בשורה הראשונה של הפונקציה: `if not public.has_role('owner') then raise exception ... using errcode = '42501'; end if;`, ועוד `revoke execute ... from public, anon`. פונקציה שלא צריכה הרשאות מלאות: `security invoker` |
| `path:<שם>` | `set search_path = public` בהגדרה של הפונקציה |
| `vault` | `revoke` על הכספת מ-`anon` ומ-`authenticated`. ערך מוצפן נקרא רק דרך פונקציית הגילוי, כמו בסקיל encrypted-fields |
| `plain:<טבלה.עמודה>` | הצעד בסקיל encrypted-fields שמוחק את העמודה הרגילה, אחרי שווידאו שכל הערכים הוצפנו. קודם גיבוי |
| `text-length` | `check (char_length(<עמודה>) <= 5000) not valid`, בעמודות שמשתמשת כותבת בהן, ואז `validate constraint`. האורך לפי מה שיש היום: בודקים קודם `max(char_length(...))` |
| `caller:<פונקציה>` | הבדיקה מי קוראת, בתחילת הפונקציה: `auth.getUser()` על הכניסה שהגיעה, ואז התפקיד ב-`allowed_users`. כמו `requireUser` ו-`requireRole` בפונקציות של הסקיל file-storage (דרך R2), וכמו ב-`ai-assist` של הסקיל ai-assistant. לפני שמסמנים ממצא: קוראים את הקוד. בדיקה אחרת שמגנה באמת, למשל מפתח בכותרת שנבדק מול ערך שמור, אינה ממצא. עד שהתיקון בייצור, אפשר למחוק את הפונקציה בייצור אם אף מסך לא משתמש בה (שואלים אותה) |
| `recipient:<פונקציה>` | המסך שולח רק סוג ומזהה. הכתובת והתוכן נקראים מהמסד בתוך הפונקציה, לפי המזהה, ורק אחרי הבדיקה מי קוראת |
| `cors:<פונקציה>` | קודם הבדיקה מי קוראת (`caller:`). ואז, במקום `*` ב-`Access-Control-Allow-Origin`, רק הכתובת בייצור ו-`http://localhost:5173` |
| `order:<פונקציה>` | הבדיקה מי קוראת עולה לתחילת הפונקציה, לפני הקריאה של הבקשה: מי שלא מחוברת מקבלת 401, ולא רמז על מה שחסר |
| `unknown-functions` | פונקציה בייצור שאין בקוד. שואלים אותה מה היא, ומוחקים רק אחרי שהיא אמרה: `SUPABASE_ACCESS_TOKEN="$TOKEN" npx supabase functions delete <שם> --project-ref <ref>` |
| `auth-autoconfirm`, `auth-email-open`, `auth-anonymous` | בלוח של Supabase, Authentication, Sign In / Providers, Email, לפי השורה "איך נכנסים" בתכנון. נכנסים רק עם גוגל? מכבים את Email, כמו בסקיל google-login. נכנסים במייל ובסיסמה, או בשתי הדרכים? **לא מכבים את Email**: מדליקים Confirm email. את **Allow new users to sign up** לא מכבים בכניסה עם גוגל: גם כניסה ראשונה עם גוגל נחשבת הרשמה. מי שלא ברשימת המורשות נכנסת, ולא רואה כלום. **Allow anonymous sign-ins** מכבים. את הלוח פותחים לה ב-Playwright, והיא לוחצת |
| `fake-payment`, `fake-notice`, `payment-token` | הסקיל payments: "שולם" נכתב רק אחרי שהשרת שאל את חברת הסליקה |

## קבצים

### קובץ מחופש (`file-signature.ts`)

ה-Bucket בודק רק את הסוג שהוצהר. התיקון בודק את התחלת הקובץ, בשני מקומות: בטופס, ושוב בפתיחה ובהורדה, אצל מי שפותחת.

**קודם, שלוש בדיקות, אחרת קבצים תקינים יפסיקו להיפתח:**
1. כל סוג שברשימה `EXT_BY_TYPE` של המערכת נמצא גם ב-`TYPES` שב-`file-signature.ts`. סוג שחסר, מוסיפים אותו ל-`TYPES` עם ההתחלה שלו. סוג שלא ברשימה נדחה.
2. `sweep()` מ-`in-page.js` על הקבצים שכבר במערכת. יש קבצים שהתוכן שלהם לא מתאים? אומרים לה כמה, ומראים לה במסך אילו. הם לא יֵיפתחו אחרי התיקון, והיא מחליטה אם להעלות אותם מחדש או למחוק. Claude לא מוחק אותם.
3. מעתיקים את `assets/file-signature.ts` ל-`app/src/file-signature.ts`. בדרך R2, גם ל-`supabase/functions/_shared/file-signature.ts`.

**בשתי הדרכים, ב-`app/src/files.ts`.** ה-import, אחרי ה-import של supabase. בדרך R2 בלי `safeFileName`:

במקום:
```ts
import { supabase } from './lib/supabase'
```
כותבים:
```ts
import { supabase } from './lib/supabase'
import { checkFileContent, checkUrlContent, safeFileName } from './file-signature'
```

ובתוך `uploadFile`, במקום:
```ts
  const problem = checkFile(file)
```
כותבים:
```ts
  const problem = checkFile(file) ?? (await checkFileContent(file, file.type))
```

**Supabase Storage: צפייה.** בתוך `openFile`. את `window.open` לא מזיזים: הלשונית נפתחת מיד בלחיצה, ורק הכתובת מחכה לבדיקה. במקום:
```ts
    if (error || !data?.signedUrl) throw new FileError(messageFor(error), error ?? 'no signed url')
```
כותבים:
```ts
    if (error || !data?.signedUrl) throw new FileError(messageFor(error), error ?? 'no signed url')
    const wrong = await checkUrlContent(data.signedUrl, file.mime_type)
    if (wrong) throw new FileError(wrong, 'content does not match its type')
```

**Supabase Storage: הורדה.** בתוך `downloadFile`, במקום:
```ts
  if (error || !data) throw new FileError(messageFor(error), error ?? 'no data')
```
כותבים:
```ts
  if (error || !data) throw new FileError(messageFor(error), error ?? 'no data')
  const wrong = await checkFileContent(data, file.mime_type)
  if (wrong) throw new FileError(wrong, 'content does not match its type')
```
ובמקום:
```ts
  a.download = file.original_name
```
כותבים:
```ts
  a.download = safeFileName(file.original_name, file.mime_type)
```

**R2: צפייה והורדה.** בתוך `openFile` של דרך R2, במקום:
```ts
      disposition: mode === 'view' ? 'inline' : 'attachment',
    })
```
כותבים:
```ts
      disposition: mode === 'view' ? 'inline' : 'attachment',
    })
    const wrong = await checkUrlContent(url, file.mime_type)
    if (wrong) throw new FileError(wrong, 'content does not match its type')
```

**R2: האישור בשרת, `files-finalize/index.ts`.** בדרך הזאת השרת רואה כל העלאה, ולכן קובץ מחופש נמחק כבר שם. במקום:
```ts
import { deleteObject, headObject, loadR2Config } from '../_shared/r2.ts'
```
כותבים:
```ts
import { deleteObject, headObject, loadR2Config, signedFetch } from '../_shared/r2.ts'
import { matchesType } from '../_shared/file-signature.ts'
```
ובמקום:
```ts
    const wrongType = actual.contentType !== row.mime_type
```
כותבים:
```ts
    let wrongType = actual.contentType !== row.mime_type
    if (!tooBig && !wrongType) {
      // לא רק הסוג שהוצהר: גם התחלת הקובץ
      const head = await signedFetch(r2, 'GET', row.storage_key, { headers: { range: 'bytes=0-4095' } })
      if (!head.ok) throw new Error(`קריאת תחילת הקובץ נכשלה: ${head.status}`)
      wrongType = !matchesType(new Uint8Array(await head.arrayBuffer()), row.mime_type)
    }
```

**R2: השם בהורדה, `files-download-url/index.ts`.** במקום:
```ts
import { tableConfig, VIEWABLE_TYPES } from '../_shared/files-config.ts'
```
כותבים:
```ts
import { tableConfig, VIEWABLE_TYPES } from '../_shared/files-config.ts'
import { safeFileName } from '../_shared/file-signature.ts'
```
ובמקום:
```ts
    const filename = row.original_name.replace(/["\r\n]/g, '')
```
כותבים:
```ts
    const filename = safeFileName(row.original_name, row.mime_type)
```
מעלים את שתי הפונקציות, כמו בסקיל file-storage: `SUPABASE_ACCESS_TOKEN="$TOKEN" npx supabase functions deploy files-finalize files-download-url --project-ref <ref> --use-api --yes`.

**עוד מקומות במערכת שפותחים קובץ?** `grep -rnE "createSignedUrl|files-download-url|\.download\(" app/src`. כל מקום שפותח או מוריד בלי `openFile` עובר דרך `openFile`. תמונה שמוצגת ב-`<img>` נשארת כמו שהיא: הדפדפן לא מריץ קוד מתוך `<img>`, וקובץ שאינו תמונה פשוט לא יוצג.

**מה התיקון לא עושה, ואומרים לה במשפט:**
- הוא מגן על מי שפותחת קובץ דרך המערכת. מי שיש לה הרשאה לקובץ ויודעת לבקש אותו ישירות מה-API עדיין מקבלת אותו.
- ב-Bucket ציבורי לקובץ יש כתובת קבועה, ולכן אין בדיקה בפתיחה. שם מגנים הטופס, ובדרך R2 גם האישור בשרת.
- בדרך R2 הקישור להעלאה חי עשר דקות, גם אחרי האישור. מי שהעלתה יכולה להחליף את הקובץ בזמן הזה. ב-Bucket פרטי הבדיקה בפתיחה תופסת את זה.
- זו לא בדיקת וירוסים.

### שאר ממצאי הקבצים

| ממצא | תיקון |
|---|---|
| `bucket-limits:`, `bucket-types:` | `update storage.buckets set file_size_limit = ..., allowed_mime_types = array[...] where id = '...'`, לפי מה שהמערכת באמת צריכה. בלי `image/svg+xml` ובלי `text/html` |
| `folder:<bucket>` | כלל ההעלאה מהסקיל file-storage: התיקייה הראשונה היא שם הטבלה, והשנייה היא מזהה של שורה שקיימת |
| `files:`, `outside-list:<bucket>` | כלל הקריאה מהסקיל file-storage: קובץ נראה רק למי שרואה את השורה שלו |
| `public-bucket:<bucket>` | `update storage.buckets set public = false where id = '...'`, ובמסך קישור זמני במקום כתובת קבועה. קודם מוצאים בקוד את כל המקומות שבהם הכתובת הקבועה כתובה |
| ייצוא לאקסל עם נוסחאות | `assets/csv-safe.ts` ל-`app/src/csv-safe.ts`. ב-CSV: `toCsv(rows)`. בספרייה שכותבת xlsx: `safeCell()` על כל ערך טקסט, והתא נכתב כטקסט ולא כנוסחה |
| ייבוא אקסל או CSV | תקרה לשורות (למשל 2,000) ולגודל הקובץ לפני שקוראים אותו, בדיקה של כל שורה לפני השמירה, ורשימה של השורות שנדחו עם הסיבה. שומרים הכול בבת אחת, או כלום |

## האתר

| ממצא | תיקון |
|---|---|
| `secret-in-site:`, `vite-secret` | מחליפים את המפתח בשירות. את הפעולה שהשתמשה בו מעבירים ל-Edge Function, והמפתח ל-Supabase Secrets |
| `secret-in-git:`, `env-history` | מחליפים את המפתח בשירות. את ההיסטוריה של git לא משכתבים: המפתח הישן כבר לא עובד |
| `env-tracked`, `env-ignore` | `.gitignore`, ו-`git rm --cached .env` |
| `public-files`, `public-folder` | מוציאים את הקובץ מ-`app/public`. קובץ עם מידע על אנשים שהיה שם: אומרים לה שהוא היה פתוח, וממתי |
| `source-map` | ב-`app/vite.config.ts` מורידים את `build.sourcemap` |
| `raw-html` | מציגים כטקסט רגיל (`{value}` ב-React). צריך הדגשות או קישורים? בונים אותם מרכיבים, ולא מ-HTML שנשמר במסד |
| `header-frame`, `headers` | הבלוק שלמטה |

### כותרות אבטחה, `app/vercel.json`

מוסיפים את הבלוק שב-`assets/vercel-headers.json` כאיבר נוסף ברשימה `headers`. אין `headers`? יוצרים אותה. לא נוגעים ב-`rewrites`, ולא בכלל `X-Robots-Tag` של הסקיל seo: Vercel מוסיף כותרות מכמה כללים שמתאימים לאותה כתובת. אותה כותרת כבר קיימת בכלל אחר? משאירים את הקיים, ובודקים שהוא לא חלש יותר.

- הבלוק לא מגביל לאן המערכת מתחברת, ולכן הכניסה עם גוגל, Supabase, הגופנים והתמונות ממשיכים לעבוד. הוא אוסר על אתרים אחרים להציג את המערכת בתוכם.
- המערכת אמורה להופיע בתוך אתר אחר (למשל טופס פנייה שמוטמע באתר של העסק)? במקום `'none'` כותבים ב-`frame-ancestors` את הכתובת של האתר ההוא, ומורידים את `X-Frame-Options`.
- המערכת משתמשת במצלמה, במיקרופון או במיקום (למשל הקלטה במערכת)? מורידים את המילה המתאימה מ-`Permissions-Policy`.
- `Strict-Transport-Security` אומר לדפדפן להיכנס רק ב-https במשך שנתיים. ב-Vercel זה תמיד כך. בלי `includeSubDomains`, כי לדומיין של העסק יכולים להיות עוד אתרים.
- הכותרות עובדות רק בייצור, אחרי ששומרים גרסה ומעלים: Vercel מעלה לייצור לבד. בודקים שוב עם `check-site.mjs live`, ונכנסים פעם אחת, כמו שהיא נכנסת בכל יום.
