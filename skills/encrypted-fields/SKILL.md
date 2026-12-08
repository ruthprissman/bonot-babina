---
name: encrypted-fields
description: שומר במסד, מוצפנים, ערכים רגישים שהיא בוחרת מתוך התכנון, כך שגם הגיבוי של הלילה וגם מי שנכנסת ללוח של Supabase רואים רק רצף תווים בלי משמעות. המפתח בכספת של Supabase (Vault), ועותק שלו בקובץ במסמכים ובדף מודפס. הערך נכתב ונחשף רק דרך פונקציות במסד שבודקות קודם את התפקיד, לפי הסקיל permissions. במסכים הערך מוסתר, ונפתח בכפתור "הצגה". כל חשיפה, שמירה ומחיקה של ערך מוצפן נרשמת ביומן חשיפות: מי, מתי ואיזו שורה, בלי הערך. רק בעלת העסק רואה אותו, במסך "יומן חשיפות". רץ אחרי permissions. להשתמש כשמבקשות להצפין, שדה מוצפן, הצפנה במסד, שמירת סיסמאות, קודי גישה, תעודות זהות או מספרי חשבון, "שלא יראו את זה בגיבוי", "נמשיך את השדות המוצפנים", "יומן חשיפות", "מי ראתה את הסיסמה", כשמבקשות להוסיף יומן חשיפות לשדות מוצפנים שכבר יש, כשמשחזרות מערכת עם שדות מוצפנים, וכשהכפתור "הצגה" לא עובד.
---

# שדות מוצפנים

הסקיל שומר במסד, מוצפנים, ערכים רגישים שהיא בוחרת מתוך התכנון שלה. היא אשת עסקים בלי רקע בתכנות. הוא רץ אחרי הסקיל permissions, באותו מפגש: הפונקציות כאן בודקות מי מבקשת בעזרת פונקציית התפקידים של permissions.

מה נבנה:
1. **מפתח הצפנה אחד למערכת**, בכספת של Supabase (Vault). עותק שלו אצלה: קובץ במסמכים ודף מודפס.
2. **עמודה מוצפנת, ושתי פונקציות במסד:** אחת שומרת ואחת חושפת, וכל אחת בודקת קודם את התפקיד. אין דרך אחרת לכתוב לעמודה.
3. **במסכים:** הערך מוסתר, ונפתח בכפתור "הצגה".
4. **יומן חשיפות:** כל חשיפה, שמירה ומחיקה של ערך מוצפן נרשמת במסד: מי, מתי ואיזו שורה. הערך עצמו לא נרשם. רק בעלת העסק רואה את היומן, במסך "יומן חשיפות", ואף אחת לא יכולה לשנות או למחוק בו שורה.
5. **בדיקות:** הערך חוזר כמו שנשמר, מי שאסור לה מקבלת סירוב, כל חשיפה נרשמת בלי הערך, והגיבוי רואה רק רצף תווים ועדיין משתחזר.

> **כבר יש במערכת שדות מוצפנים, מגרסה קודמת של הסקיל, וביקשה יומן חשיפות?** הולכים ישר ל**"שלב נוסף: יומן חשיפות, למערכת שכבר יש בה שדות מוצפנים"**. לא מריצים שוב את שלבים 1 עד 7: המפתח, ההצפנה והערכים נשארים כמו שהם.

**המנגנון** לקוח כמו שהוא מהכספת של רות במערכת של לקוחה: טבלת סיסמאות מוצפנת, ותיקון הנתיב ל-pgcrypto שבא אחריה. ההסבר, העותק של המפתח וסדר השחזור לקוחים ממערכת של לקוחה אחרת שלה, שבה מוצפנים תעודות זהות ומספרי חשבון בנק. יומן החשיפות לקוח מהיומן של תעודות הזהות במערכת של לקוחה. הקובץ הזה קובע רק איך עושים את זה עם תלמידה. אם משהו במנגנון לא עובד, עוצרים ומסבירים לה. לא מאלתרים.

## איך מדברים איתה

- עברית פשוטה, בלשון נקבה. כל מונח מקבל משפט אחד, מהטבלה למטה.
- **Claude עושה את כל העבודה.** לא נותנים לה פקודות ולא קוד. בכל צעד כתוב מי עושה אותו: **Claude** או **את**.
- **כשתורה:** רשימה ממוספרת בלשון נקבה (לחצי, כתבי). כל כפתור כתוב כמו במסך. בסוף כתוב מה לכתוב כשהיא מסיימת. מחכים שתכתוב.
- **לפני כל שלב:** שלוש שורות על מה שיקרה, ומחכים לאישור. ואומרים: "Claude Code ישאל אותך כמה פעמים אם להריץ פקודה או ללחוץ בדפדפן. אלה הפעולות של השלב שאישרת, ואפשר לאשר. מופיע משהו שלא דיברנו עליו? שאלי אותי קודם."
- **בסוף כל שלב:** משפט על מה שנעשה, ו: "אפשר לעצור כאן. בפעם הבאה פתחי שיחה חדשה, וכתבי: נמשיך את השדות המוצפנים."
- בלי אימוג'ים, ובלי המילים "קטן" ו"קטנה". המערכת באינטרנט נמצאת "בייצור". במהלך הקורס עובדים רק עם מידע בדוי.

### משפט לכל מונח

| מונח | ההסבר שאומרים לה |
|---|---|
| הצפנה | הערך נשמר במסד כרצף תווים בלי משמעות, ורק עם המפתח הוא חוזר להיות טקסט |
| מפתח ההצפנה | הסיסמה שנועלת ופותחת את הערכים המוצפנים. זה לא המפתח של הגיבוי |
| Vault | כספת סודות בתוך Supabase. היא לא נכנסת לגיבוי, ולא נשלחת למסכים |
| פונקציה במסד | פעולה שהמסד עושה בעצמו, אחרי שהוא בודק מי ביקשה. רק דרכה שומרים וחושפים את הערך |
| הטקסט הגלוי | הערך כמו שהוא, בלי הצפנה |
| יומן חשיפות | רשימה במסד של כל פעם שמישהי הציגה, שמרה או מחקה ערך מוצפן: מי, מתי ואיזו שורה. הערך עצמו לא נרשם בו |

## סודות

- **המפתח ב-Vault הוא סוד.** הוא נוצר בתוך המסד, ולא עובר אף פעם בשיחה, בפלט של פקודה, בקובץ שנכנס ל-git או בשורת הפקודה.
- **כל פקודה עם הטוקן או עם המפתח** רצה ב-Bash, מתחילה ב-`set -o pipefail`, והטוקן נקרא כמו בסקיל backup-and-keep-alive: `TOKEN="$(sed -n 's/^SUPABASE_ACCESS_TOKEN=//p' .env | tr -d '\r\n')"`. אסור: `curl -v`, `set -x`, `echo` של משתנה.
- **את ה-SQL שולחים כמו בסקיל הגיבוי:** קובץ UTF-8 זמני, ממנו JSON דרך `node`, ו-`curl -sS -X POST https://api.supabase.com/v1/projects/<ref>/database/query ... --data-binary @body.json`. התיקייה הזמנית: `T="$TEMP/encrypted-fields-<שם המערכת>"`, ונמחקת בסוף.
- **קובץ המפתח במסמכים:** לא Read, לא `cat`, לא `head`. מותר רק `tr -d '\r\n' < "$KEYFILE"` בתוך צינור שמסתיים ב-`sha256sum` או בשאילתה, ו-Notepad שהיא פותחת.
- **אף שאילתה לא מדפיסה את `decrypted_secret`.** כשצריך אותו, הוא עובר בצינור ישר לקובץ (שלב 2).
- **שיתוף מסך:** לפני שנפתח חלון עם המפתח: "רגע לפני: את משתפת מסך במיט? עצרי את השיתוף עד שאכתוב שאפשר לחזור."
- **המפתח הופיע בשיחה או במסך משותף?** לא נוזפים, ולא חוזרים על הערך. אין בסקיל החלפת מפתח. אומרים לה: "רות תחליט אם צריך להחליף את המפתח", וממשיכים.

## שומרים גרסה, ועולים לייצור

- כמו בסקילים google-login ו-permissions, בלי ענפים. Claude שומר גרסה ומעלה לענף הראשי, ו-Vercel מעלה לייצור.
- מוסיפים רק את הקבצים של השלב, לפי השם: קובצי ה-SQL ב-`supabase/migrations`, וקובצי המסכים. לא `git add -A`. בודקים עם `git diff --cached --name-only`. קובץ המפתח לא נמצא בתיקייה של המערכת, ו-`.env` והתיקייה "בדיקות" לא נכנסים.
- **מסד אחד למחשב ולייצור.** לכן הסדר קבוע:
  1. שלב 2 רק מוסיף: מפתח, עמודה מוצפנת ופונקציות. המסכים שבייצור ממשיכים לעבוד.
  2. המסכים החדשים עולים לייצור, ונבדקים שם.
  3. רק אז, בשלב 5, יורד הטקסט הגלוי ונסגרת הכתיבה הישירה.

## לפני שמתחילים: בדיקות

**Claude** בודק, ומספר לה במשפט מה נמצא. כל בדיקה במסד מדפיסה רק מספר או כן/לא.

1. **permissions כבר רץ:**
   - אין כללי גישה זמניים: `select count(*) from pg_policies where policyname like 'temp_open%'` מחזיר 0.
   - קיימות פונקציות העזר של permissions: `select to_regprocedure('public.has_role(text)'), to_regprocedure('public.is_allowed()')` לא ריקים.
   - הקובץ `assets/check-access.sql` של permissions נמצא בתיקיית הסקיל שלו. חסר? מורידים אותו כמו שהוא מהמאגר, כמו בסקיל backup-and-keep-alive.
   - חסר אחד מהם? עוצרים: "קודם מסיימות את ההרשאות, עם הסקיל permissions. ההצפנה נשענת עליהן."
2. **הטוקן ומזהה הפרויקט (ref):** כמו בסקיל backup-and-keep-alive, בדיקות 4 ו-5.
3. **Vault ו-pgcrypto:**
   - `select extname, extnamespace::regnamespace from pg_extension where extname in ('supabase_vault','pgcrypto')`. צריך את שתיהן, ו-pgcrypto בסכימה `extensions`.
   - `select count(*) from vault.decrypted_secrets` מחזיר מספר, בלי שגיאה. (נבדק ב-29.11.2026 על הדמו: הקריאה דרך הטוקן עובדת.)
   - **אחת חסרה:** **את:**
     1. פתחי `https://supabase.com/dashboard/project/<ref>/database/extensions`.
     2. חפשי את `supabase_vault` (או `pgcrypto`), ולחצי על המתג שלידו. נפתח חלון? לחצי על כפתור ההפעלה שבו. (השמות במסך לא נבדקו עדיין.)
     3. כתבי לי: הפעלתי.
4. **התכנון:** קוראים את "תכנון המערכת.md", את השלב "מי רואה ומשנה מה" ואת שורת "רגיש". את הטבלאות קוראים במסד, רק את המבנה.
5. **התיקייה `supabase/migrations`** קיימת. אם לא, יוצרים אותה.
6. **הגיבוי:** יש `.github/workflows/backup.yml` בריפו של המערכת? אם כן, שלב 6 בודק אותו.
   - **אין:** שואלים אותה במשפט איפה הגיבוי של המערכת רץ, למשל בריפו אחר. אין גיבוי בכלל? אומרים לה שהבדיקה של הגיבוי תיעשה כשיהיה גיבוי.
   - **`<שם המערכת>` בסקיל הזה** הוא הערך של `BACKUP_PREFIX` ב-`backup.yml`, השם שהסקיל backup-and-keep-alive נותן לקבצים שלו. כך שני קובצי המפתח במסמכים מתאימים בשם. אין גיבוי? השם שהסקיל backup-and-keep-alive ייתן כשיהיה: אותיות באנגלית, ספרות ומקפים, בלי רווחים, למשל `my-crm`.
7. **הסקיל legal-pages מותקן?** צריך אותו בשלב 7. אם לא, מתקינים רק מהמאגר `https://github.com/ruthprissman/bonot-babina`, עם כל הקבצים שבתיקייה שלו.

## חוזרות באמצע

שיחה חדשה לא זוכרת מה נעשה. בודקים, ואומרים לה במשפט איפה עצרנו:
- **התכנון:** בצורה ב, הרשימה החדשה כבר כתובה בתכנון? (שלב 1, "צורה ב, והרשימה לא בתכנון")
- **המפתח:** `select count(*) from vault.secrets where name = 'encrypted_fields_key'`, והאם קיים הקובץ "מפתח השדות המוצפנים - <שם המערכת>.txt" במסמכים, או במקום אחר שהיא בחרה לו (שלב 2, "העותק של המפתח").
  - **המפתח ב-Vault והקובץ חסר:** יוצרים את העותק מחדש (שלב 2, "העותק של המפתח"). ב-Vault אפשר לקרוא אותו שוב.
  - **הקובץ קיים וב-Vault אין מפתח:** עוצרים. זה מצב של שחזור, ראו "שחזור לפרויקט חדש". לא מייצרים מפתח חדש.
- **המסד:** העמודה `<עמודה>_enc` והפונקציות קיימות? העמודה הגלויה עוד קיימת? בצורה ב: הטבלה החדשה קיימת?
- **יומן החשיפות:** `select to_regclass('public.encrypted_fields_log') is not null`. בפונקציות יש את שורות הרישום (`_encrypted_fields_log` בהגדרה שלהן)? יש מסך "יומן חשיפות"?
- **הקוד:** המסך קורא לפונקציה החושפת? הגרסה בייצור?
- **הגיבוי:** הייתה ריצה של Daily DB Backup אחרי שלב 5? בצורה ב: אחרי שלב 4.
- מה שקיים ונכון לא עושים שוב.

## שלב 1: מה מצפינים

**Claude** כותב לה הודעה אחת:

1. **למה:** "ההרשאות קובעות מה כל אחת רואה במסכים. אבל הגיבוי שרץ כל לילה, ומי שנכנסת ללוח של Supabase, רואים כל עמודה. ערך מוצפן נראה שם כרצף תווים בלי משמעות. המפתח שמור בנפרד, בכספת של Supabase, שלא נכנסת לגיבוי."
2. **מה בדרך כלל מצפינים:** ערכים שצריך לקרוא בחזרה, ושאסור שיראו: סיסמאות וקודי גישה (למשל לחשבון של לקוחה), תעודות זהות, מספרי חשבון בנק. סיסמה לכניסה למערכת עצמה לא שומרים בכלל: נכנסים עם גוגל.
3. **המחיר:** "אי אפשר לחפש בערך מוצפן, למיין לפיו, לסכם אותו או לזהות לפיו כפילות. הוא נפתח רק בלחיצה על 'הצגה'. לכן רוב המידע לא צריך הצפנה: ההרשאות מספיקות."
4. **ההצעה:** לכל פריט בשורת "רגיש", שורה אחת עם המלצה ונימוק, לפי השאלות האלה:
   - צריך לחפש בו, למיין, לסכם, או לזהות לפיו כפילות? אז לא מצפינים.
   - הוא מופיע בהרבה מסכים, אצל כמה תפקידים? אז לא מצפינים, כי ההרשאות מספיקות.
   - קוראים אותו לעתים רחוקות, רק תפקיד אחד רואה אותו, ואם הוא דולף נגרם נזק ממשי? אז מצפינים.
5. **ההחלטה שלה:** "כתבי לי מה להצפין, או: אף אחד." זו ההחלטה העיקרית בסקיל. השאר בא מהתכנון.

- **אף אחד?** אומרים לה שזו החלטה טובה כשההרשאות מספיקות, ומדלגים לסוף. לא בונים כלום.
- **ביקשה להצפין משהו שצריך לחפש בו או לזהות לפיו כפילות?** אומרים לה שזה לא בסקיל, ושרות תחליט. ממשיכים עם השאר.
- **רוצה רק שחלק מהתפקידים יראו אותו, ואצל האחרות עיגולים?** זה לא הצפנה: "עמודה בעיגולים" בסקיל permissions, שלב 1. הערך נשאר גלוי בגיבוי ובלוח של Supabase, ואפשר לחפש בו.
- **מי רואה, מי חושפת ומי מוחקת:** שלוש בדיקות נפרדות, לפי "מי רואה ומשנה מה" בתכנון. כך שתיהן יכולות לראות את הרשימה, ורק בעלת העסק פותחת את הסיסמה.
  - `<who_sees>`: מי רואה את השורות, בלי הערך. רק בצורה ב. בצורות א ו-ג זה כבר נקבע ב-permissions.
  - `<who_reveals>`: מי שומרת וחושפת את הערך. בשתי הפונקציות, זו ששומרת וזו שחושפת.
  - `<who_deletes>`: מי מוחקת שורה. רק בצורה ב.
  - `<who_reads_log>`: מי רואה את יומן החשיפות. בלי משהו אחר בתכנון: בעלת העסק, `public.has_role('owner')`. בדרך כלל לא שואלים עליו, רק אומרים לה במשפט.
  - **התכנון אומר רק "X רואה, ואת הסיסמאות רק בעלת העסק"?** ההצעה: לראות, `public.is_allowed()` כשכל מי שברשימה רואה (או התפקיד X, כמו ב-permissions); לשמור ולחשוף, `public.has_role('owner')`; למחוק, `public.has_role('owner')`.
  - **התכנון שותק על אחת מהן?** שואלים רק עליה, שאלה אחת בכל פעם, עם הצעה: "אם לא אכפת לך, אני מציע ש...". לא שואלים מה שכבר כתוב.

**לכל ערך שנבחר, Claude בוחר צורה אחת, ואומר לה במשפט איזו ולמה:**

| צורה | מתי | מה נבנה |
|---|---|---|
| א. הערך הוא השורה | טבלה קיימת שכל העניין בה הוא הערך, למשל הערות פרטיות | שלבים 2 עד 5. כל הכתיבה לטבלה עוברת דרך הפונקציה ששומרת |
| ב. רשימה חדשה | בתכנון יש רשימה שעוד אין לה טבלה, למשל קודי גישה של לקוחות | טבלה חדשה, כמו הכספת של רות. קובץ אחד, מהתבנית של צורה ב, בלי שלב 5 |
| ג. שדה אחד בטבלה שהמסכים כותבים בה | למשל תעודת זהות בטבלת הלקוחות | כמו א, אבל הכתיבה הישירה נסגרת רק לעמודה המוצפנת, במענקים לפי עמודה |

**צורה ב, והרשימה לא בתכנון?** צורה ב היא רשימה שכתובה בתכנון, ועוד אין לה טבלה. ביקשה להצפין משהו שהתכנון לא מזכיר, למשל פרטי גישה של לקוחות? לא בונים עדיין. **Claude** מציע קודם את השורות לתכנון:
- **ב"תכנון המערכת.md":** מה נשמר ברשימה (ב"המידע שהמערכת זוכרת"), באילו מסכים היא מופיעה (ב"המסכים"), השורה שלה בטבלה "מי רואה ומשנה מה", והתוספת לשורה "רגיש".
- **ב"תכנון הטבלאות.md", אם יש:** הטבלה והעמודות שלה.
- מראים לה את השורות, וכותבים אותן רק אחרי שהיא מאשרת. רק אז בונים, ושלוש הבדיקות באות מהשורות האלה.

## שלב 2: המפתח והעמודה המוצפנת

**Claude** כותב קובץ אחד, `supabase/migrations/<תאריך ושעה>_encrypted_<טבלה>.sql`, מריץ אותו עם הטוקן, ושומר אותו בגרסה. בצורות א ו-ג מהתבנית הראשונה, ובצורה ב מהתבנית של צורה ב. השמות:
- **המפתח:** `encrypted_fields_key`, אחד לכל המערכת.
- **העמודה:** `<עמודה>_enc`.
- **הפונקציות:** `<דבר>_set` ו-`<דבר>_get`, באנגלית ביחיד, למשל `private_note_set`.
- **יומן החשיפות:** הטבלה `encrypted_fields_log`, אחת לכל המערכת, והעוזר שכותב בה, `_encrypted_fields_log`. ולכל טבלה עם ערך מוצפן: `<t>_label` (איזו שורה, במילים) ו-`<t>_enc_deleted` (מחיקה). הכול בסעיף "יומן החשיפות", למטה.
- **הבדיקות:** `<who_sees>`, `<who_reveals>` ו-`<who_deletes>` משלב 1. כל אחת היא בדיקת תפקיד מ-permissions: `public.has_role('<תפקיד>')`, או `public.is_allowed()` כשכל המורשות רשאיות. בכלל גישה כל פונקציה נכתבת בתוך `(select ...)`, כמו ב-permissions. כשהתכנון אומר שכל אחת רואה רק את השורות שלה, הבדיקה כוללת גם את השורה עצמה, באותו תנאי כמו כלל הגישה שלה.
- **הודעת הסירוב:** משפט בעברית, עם `using errcode = '42501'`, כמו השומר ב-permissions. כך המסכים מזהים אותה כמו כל סירוב של המסד. הקוד הזה רק בבדיקת התפקיד. מפתח חסר נשאר שגיאה רגילה, כי זו לא שאלה של הרשאה.

### צורות א ו-ג

```sql
-- <col> בטבלה <t> נשמר מוצפן (הסקיל encrypted-fields, שלב א מתוך ב).
-- המפתח ב-Vault ולא נכנס לגיבוי. שמירה וחשיפה רק דרך <thing>_set ו-<thing>_get,
-- אחרי בדיקת התפקיד. המסכים לא קוראים את <col>_enc, ולא רואים את המפתח.
begin;

do $$ begin
  if not exists (select 1 from pg_extension where extname = 'supabase_vault') then
    raise exception 'supabase_vault לא מופעלת (Database, Extensions)';
  end if;
end $$;

-- המפתח: פעם אחת למערכת. הרצה חוזרת לא מייצרת מפתח חדש, כי מפתח חדש נועל כל ערך קיים.
-- בלוק do לא מקבל search_path, ו-pgcrypto יושבת ב-extensions, ולכן עוזר זמני עם נתיב קבוע.
create or replace function public.ef_new_key() returns text
language plpgsql volatile security definer set search_path = public, extensions
as $$ begin return encode(gen_random_bytes(32), 'base64'); end $$;
revoke all on function public.ef_new_key() from public, anon, authenticated;
do $$ begin
  if not exists (select 1 from vault.secrets where name = 'encrypted_fields_key') then
    perform vault.create_secret(public.ef_new_key(), 'encrypted_fields_key',
      'Encryption key for encrypted fields (skill encrypted-fields)');
  end if;
end $$;
drop function public.ef_new_key();

alter table public.<t> add column if not exists <col>_enc bytea;
alter table public.<t> alter column <col> drop not null;  -- הגלויה יורדת בשלב ב

create or replace function public.<thing>_set(p_id <id type>, p_<other> <type>, p_<col> text)
returns <id type> language plpgsql security definer set search_path = public, extensions as $$
declare v_key text; v_id <id type>;
begin
  if not (<who_reveals>) then raise exception '<הודעת סירוב בעברית>' using errcode = '42501'; end if;
  select decrypted_secret into v_key from vault.decrypted_secrets where name = 'encrypted_fields_key';
  if v_key is null then raise exception 'המפתח encrypted_fields_key לא נמצא ב-Vault'; end if;
  if p_id is null then
    insert into public.<t> (<other>, <col>_enc)
    values (p_<other>, case when p_<col> is null or p_<col> = '' then null
                            else pgp_sym_encrypt(p_<col>, v_key) end)
    returning id into v_id;
  else
    update public.<t> set
      <col>_enc = case when p_<col> is null then <col>_enc   -- לא נמסר ערך: לא משנים
                       when p_<col> = '' then null
                       else pgp_sym_encrypt(p_<col>, v_key) end,
      <col> = case when p_<col> is null then <col> else null end  -- רק עד שלב ב
    where id = p_id
    returning id into v_id;
  end if;
  -- יומן החשיפות: ערך חדש נרשם כשמירה, ו-'' בשורה קיימת כמחיקה. בלי הערך.
  if v_id is not null and p_<col> <> '' then
    perform public._encrypted_fields_log('set', '<t>', v_id::text,
      (select public.<t>_label(r) from public.<t> r where r.id = v_id));
  elsif v_id is not null and p_id is not null and p_<col> = '' then
    perform public._encrypted_fields_log('delete', '<t>', v_id::text,
      (select public.<t>_label(r) from public.<t> r where r.id = v_id));
  end if;
  return v_id;
end $$;

create or replace function public.<thing>_get(p_id <id type>)
returns text language plpgsql security definer set search_path = public, extensions as $$
declare v_key text; v_enc bytea;
begin
  if not (<who_reveals>) then raise exception '<הודעת סירוב בעברית>' using errcode = '42501'; end if;
  select <col>_enc into v_enc from public.<t> where id = p_id;
  if v_enc is null then return null; end if;
  select decrypted_secret into v_key from vault.decrypted_secrets where name = 'encrypted_fields_key';
  if v_key is null then raise exception 'המפתח encrypted_fields_key לא נמצא ב-Vault'; end if;
  -- יומן החשיפות: נרשם לפני שהערך יוצא. בלי הערך.
  perform public._encrypted_fields_log('reveal', '<t>', p_id::text,
    (select public.<t>_label(r) from public.<t> r where r.id = p_id));
  return pgp_sym_decrypt(v_enc, v_key);
end $$;

revoke all on function public.<thing>_set(<id type>, <type>, text) from public, anon;
revoke all on function public.<thing>_get(<id type>) from public, anon;
grant execute on function public.<thing>_set(<id type>, <type>, text) to authenticated, service_role;
grant execute on function public.<thing>_get(<id type>) to authenticated, service_role;
grant all on public.<t> to service_role;  -- הגיבוי ממשיך לראות את הטבלה

-- הערכים הקיימים (בדויים) מוצפנים עכשיו, ונבדקים הלוך וחזור. הגלויים יורדים רק בשלב ב.
-- עוזרים זמניים: נוצרים ונמחקים באותה טרנזקציה. עוזר פענוח שנשאר הוא דלת אחורית.
create function public.ef_encrypt(p text) returns bytea
language plpgsql volatile security definer set search_path = public, extensions as $$
declare v_key text;
begin
  select decrypted_secret into v_key from vault.decrypted_secrets where name = 'encrypted_fields_key';
  if v_key is null then raise exception 'המפתח encrypted_fields_key לא נמצא ב-Vault'; end if;
  return pgp_sym_encrypt(p, v_key);
end $$;
create function public.ef_decrypt(p bytea) returns text
language plpgsql volatile security definer set search_path = public, extensions as $$
declare v_key text;
begin
  select decrypted_secret into v_key from vault.decrypted_secrets where name = 'encrypted_fields_key';
  return pgp_sym_decrypt(p, v_key);
end $$;
revoke all on function public.ef_encrypt(text), public.ef_decrypt(bytea)
  from public, anon, authenticated, service_role;

update public.<t> set <col>_enc = public.ef_encrypt(<col>)
 where <col> is not null and <col> <> '' and <col>_enc is null;

do $$ declare v_bad int; begin
  select count(*) into v_bad from public.<t>
   where <col> is not null and <col> <> ''
     and (<col>_enc is null or public.ef_decrypt(<col>_enc) is distinct from <col>);
  if v_bad > 0 then
    raise exception 'הבדיקה הלוך וחזור נכשלה ב-% שורות. שום דבר לא נשמר', v_bad;
  end if;
end $$;

drop function public.ef_encrypt(text);
drop function public.ef_decrypt(bytea);

-- יומן החשיפות: כאן הבלוק המשותף מהסעיף "יומן החשיפות" (פעם אחת למערכת), ואחריו החלק של <t>.
commit;
```

**השורה "רק עד שלב ב":** כל עוד העמודה הגלויה קיימת, ערך שנשמר במסך החדש מוחק את הטקסט הגלוי באותה שורה. כך, בשלב ב, שורה שעוד יש בה טקסט גלוי נכתבה אחרונה במסכים הישנים, והטקסט הזה קובע.

**לפי הצורה:**
- **א:** כמו התבנית. ב-`<thing>_set`, ב-`update`, מעדכנים גם את שאר העמודות שהמסך עורך, כמו בכספת של רות.
- **ב, רשימה חדשה:** לא מהתבנית הזו. התבנית המלאה בסעיף הבא.
- **ג, שדה בטבלה שהמסכים כותבים בה:** `<thing>_set(p_id, p_<col>)` רק מעדכן את `<col>_enc` בשורה קיימת, ועד שלב ב גם מרוקן את הגלוי, כמו בתבנית. את השורה עצמה המסך ממשיך ליצור ישירות.

### צורה ב: רשימה חדשה

קובץ אחד ומלא, כמו הכספת של רות. אין בו עמודה גלויה להוריד ואין ערכים קיימים להצפין, ולכן אין שלב 5.

```sql
-- רשימה חדשה <t>, ו-<col> בה נשמר מוצפן (הסקיל encrypted-fields, צורה ב).
-- המפתח ב-Vault ולא נכנס לגיבוי. שמירה וחשיפה רק דרך <thing>_set ו-<thing>_get,
-- אחרי בדיקת התפקיד. המסכים לא קוראים את <col>_enc, ולא רואים את המפתח.
begin;

do $$ begin
  if not exists (select 1 from pg_extension where extname = 'supabase_vault') then
    raise exception 'supabase_vault לא מופעלת (Database, Extensions)';
  end if;
end $$;

-- המפתח: פעם אחת למערכת. הרצה חוזרת לא מייצרת מפתח חדש, כי מפתח חדש נועל כל ערך קיים.
-- בלוק do לא מקבל search_path, ו-pgcrypto יושבת ב-extensions, ולכן עוזר זמני עם נתיב קבוע.
create or replace function public.ef_new_key() returns text
language plpgsql volatile security definer set search_path = public, extensions
as $$ begin return encode(gen_random_bytes(32), 'base64'); end $$;
revoke all on function public.ef_new_key() from public, anon, authenticated;
do $$ begin
  if not exists (select 1 from vault.secrets where name = 'encrypted_fields_key') then
    perform vault.create_secret(public.ef_new_key(), 'encrypted_fields_key',
      'Encryption key for encrypted fields (skill encrypted-fields)');
  end if;
end $$;
drop function public.ef_new_key();

-- הטבלה: העמודות הגלויות, ו-<col>_enc. את <col>_enc המסכים לא מבקשים אף פעם.
create table if not exists public.<t> (
  id bigint generated by default as identity primary key,
  <parent>_id bigint not null references public.<parent_table>(id),
  <plain1> text not null,
  <plain2> text,
  <col>_enc bytea,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- הרשאות לטבלה, ממצב ריק וידוע. בלי כניסה: כלום. מחוברות: רק קריאה ומחיקה, לפי הכללים.
-- הוספה ושינוי רק דרך <thing>_set. הגיבוי: הכול.
revoke all on public.<t> from anon, authenticated;
grant select, delete on public.<t> to authenticated;
grant all on public.<t> to service_role;

alter table public.<t> enable row level security;
drop policy if exists <t>_read on public.<t>;
create policy <t>_read on public.<t> for select to authenticated
  using (<who_sees>);
drop policy if exists <t>_delete on public.<t>;
create policy <t>_delete on public.<t> for delete to authenticated
  using (<who_deletes>);

create or replace function public.<thing>_set(
  p_id bigint, p_<parent>_id bigint, p_<plain1> text, p_<plain2> text, p_<col> text
) returns bigint
language plpgsql security definer set search_path = public, extensions as $$
declare v_key text; v_id bigint;
begin
  if not (<who_reveals>) then
    raise exception '<הודעת סירוב בעברית>' using errcode = '42501';
  end if;
  select decrypted_secret into v_key from vault.decrypted_secrets where name = 'encrypted_fields_key';
  if v_key is null then raise exception 'המפתח encrypted_fields_key לא נמצא ב-Vault'; end if;
  if p_id is null then
    insert into public.<t> (<parent>_id, <plain1>, <plain2>, <col>_enc)
    values (p_<parent>_id, p_<plain1>, p_<plain2>,
            case when p_<col> is null or p_<col> = '' then null
                 else pgp_sym_encrypt(p_<col>, v_key) end)
    returning id into v_id;
  else
    -- <parent>_id לא משתנה בעדכון: שורה לא עוברת מ-<parent> אחת לאחרת
    update public.<t> set
      <plain1> = p_<plain1>,
      <plain2> = p_<plain2>,
      <col>_enc = case when p_<col> is null then <col>_enc   -- לא נמסר ערך: לא משנים
                       when p_<col> = '' then null            -- ריק: מרוקנים
                       else pgp_sym_encrypt(p_<col>, v_key) end,
      updated_at = now()
    where id = p_id
    returning id into v_id;
  end if;
  -- יומן החשיפות: ערך חדש נרשם כשמירה, ו-'' בשורה קיימת כמחיקה. בלי הערך.
  if v_id is not null and p_<col> <> '' then
    perform public._encrypted_fields_log('set', '<t>', v_id::text,
      (select public.<t>_label(r) from public.<t> r where r.id = v_id));
  elsif v_id is not null and p_id is not null and p_<col> = '' then
    perform public._encrypted_fields_log('delete', '<t>', v_id::text,
      (select public.<t>_label(r) from public.<t> r where r.id = v_id));
  end if;
  return v_id;
end $$;

create or replace function public.<thing>_get(p_id bigint)
returns text language plpgsql security definer set search_path = public, extensions as $$
declare v_key text; v_enc bytea;
begin
  if not (<who_reveals>) then
    raise exception '<הודעת סירוב בעברית>' using errcode = '42501';
  end if;
  select <col>_enc into v_enc from public.<t> where id = p_id;
  if v_enc is null then return null; end if;
  select decrypted_secret into v_key from vault.decrypted_secrets where name = 'encrypted_fields_key';
  if v_key is null then raise exception 'המפתח encrypted_fields_key לא נמצא ב-Vault'; end if;
  -- יומן החשיפות: נרשם לפני שהערך יוצא. בלי הערך.
  perform public._encrypted_fields_log('reveal', '<t>', p_id::text,
    (select public.<t>_label(r) from public.<t> r where r.id = p_id));
  return pgp_sym_decrypt(v_enc, v_key);
end $$;

-- להריץ את הפונקציות: רק מחוברות. בלי כניסה: לא.
revoke all on function public.<thing>_set(bigint, bigint, text, text, text) from public, anon;
revoke all on function public.<thing>_get(bigint) from public, anon;
grant execute on function public.<thing>_set(bigint, bigint, text, text, text) to authenticated;
grant execute on function public.<thing>_get(bigint) to authenticated;

-- יומן החשיפות: כאן הבלוק המשותף מהסעיף "יומן החשיפות" (פעם אחת למערכת), ואחריו החלק של <t>.
commit;
```

**ממלאים לפי התכנון:**
- **העמודות הגלויות:** עמודה לכל פרט ברשימה, ופרמטר `p_<...>` לכל אחת, באותו סדר. ב-`revoke` וב-`grant` כותבים סוג אחד לכל פרמטר, בדיוק כמו בחתימה של `<thing>_set`.
- **המזהים:** `bigint`, כמו בטבלאות של הקורס. במערכת יש `uuid`? `id uuid primary key default gen_random_uuid()`, כמו בכספת של רות, ו-`uuid` במקום `bigint` בכל הקובץ, גם בחתימות.
- **`<parent>` ו-`<parent_table>`:** הטבלה שהרשימה שייכת לה, למשל הלקוחות: `<parent>_id` הוא `client_id`, ו-`<parent_table>` הוא `clients`. את ה-`references` כותבים כמו בטבלאות האחרות במערכת שמצביעות עליה. רשימה שלא שייכת לשום טבלה, כמו הכספת של רות? בלי `<parent>_id` ובלי `p_<parent>_id`.
- **בכללי הגישה:** `<who_sees>` ו-`<who_deletes>` בתוך `(select ...)`, למשל `using ((select public.is_allowed()))`.

**אחרי ההרצה, בכל הצורות:** בודקים שהמפתח קיים (`count` = 1), ושלשתי הפונקציות יש `security definer` ו-`search_path=public, extensions` (`prosecdef`, `proconfig` ב-`pg_proc`). (נבדק ב-29.11.2026 על הדמו, בצורה ב.) ועוד, ליומן החשיפות: הבדיקות שבסוף הסעיף "יומן החשיפות".

**בכל הצורות, מי שרואה את השורה רואה גם את `<col>_enc`.** כללי גישה עובדים על שורות, ולא על עמודות. בלי המפתח זה רצף תווים בלי משמעות, ולכן זה בכוונה, כמו בכספת של רות. המסכים לא מבקשים את העמודה. להסתיר אותה גם במענק לפי עמודה זו החלטה של רות, ולא ברירת מחדל.

### יומן החשיפות

כל פעם שמישהי מציגה, שומרת או מוחקת ערך מוצפן, נרשמים מי, מתי ואיזו שורה. הערך עצמו לא נרשם אף פעם. היומן לקוח מהיומן של תעודות הזהות במערכת של לקוחה:
- **רק `<who_reads_log>` קוראת.** אף אחת לא מוסיפה, משנה או מוחקת בו שורה, גם לא בעלת העסק.
- **הכתיבה רק מתוך הפונקציות במסד,** דרך עוזר שאין לאף אחד הרשאה להריץ.
- **אחרי 24 חודשים השורה נמחקת לבד.**

**הבלוק המשותף.** פעם אחת למערכת, באותו קובץ של שלב 2, לפני `commit`. הרצה חוזרת לא שוברת כלום:

```sql
-- יומן החשיפות (הסקיל encrypted-fields). אחד לכל המערכת, לכל הטבלאות עם ערך מוצפן.
-- כל חשיפה, שמירה ומחיקה של ערך מוצפן: מי, מתי, ואיזו שורה. אף פעם לא הערך.
create table if not exists public.encrypted_fields_log (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid,      -- auth.uid() באותו רגע, בלי קשר ל-auth.users
  user_email text,
  user_name  text,      -- השם ברשימת המורשות באותו רגע
  user_role  text,      -- התפקיד באותו רגע
  action     text not null check (action in ('reveal', 'set', 'delete')),
  table_name text not null,
  row_id     text,      -- המזהה של השורה, כטקסט
  row_label  text,      -- איזו שורה, במילים, רק מעמודות גלויות
  created_at timestamptz not null default now()
);
create index if not exists encrypted_fields_log_created_idx
  on public.encrypted_fields_log (created_at desc);

-- קריאה: רק <who_reads_log>. הוספה, שינוי ומחיקה: אף אחת. הגיבוי: הכול.
alter table public.encrypted_fields_log enable row level security;
drop policy if exists encrypted_fields_log_read on public.encrypted_fields_log;
create policy encrypted_fields_log_read on public.encrypted_fields_log
  for select to authenticated using (<who_reads_log>);
revoke all on public.encrypted_fields_log from public, anon, authenticated;
grant select on public.encrypted_fields_log to authenticated;
grant all on public.encrypted_fields_log to service_role;

-- העוזר שכותב שורה. בלי הרשאה לאף אחד: רק פונקציות security definer מגיעות אליו.
create or replace function public._encrypted_fields_log(
  p_action text, p_table text, p_row_id text, p_row_label text
) returns void language sql set search_path = public as $$
  insert into public.encrypted_fields_log
    (user_id, user_email, user_name, user_role, action, table_name, row_id, row_label)
  select auth.uid(), lower(auth.jwt() ->> 'email'), u.full_name, u.role,
         p_action, p_table, p_row_id, left(p_row_label, 200)
  from (select 1) as one
  left join public.allowed_users u on u.email = lower(auth.jwt() ->> 'email')
$$;
revoke all on function public._encrypted_fields_log(text, text, text, text)
  from public, anon, authenticated, service_role;

-- 24 חודשים: כל הוספה מוחקת את מה שישן יותר.
create or replace function public.encrypted_fields_log_cleanup() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  delete from public.encrypted_fields_log where created_at < now() - interval '24 months';
  return null;
end $$;
revoke all on function public.encrypted_fields_log_cleanup() from public, anon, authenticated;
drop trigger if exists encrypted_fields_log_cleanup on public.encrypted_fields_log;
create trigger encrypted_fields_log_cleanup after insert on public.encrypted_fields_log
  for each statement execute function public.encrypted_fields_log_cleanup();
```

**החלק של כל טבלה עם ערך מוצפן.** אחרי הבלוק המשותף:

```sql
-- <t>: איזו שורה, במילים. רק עמודות גלויות. אף פעם לא <col> ולא <col>_enc.
create or replace function public.<t>_label(r public.<t>) returns text
language sql stable set search_path = public as $$
  select <row_label>
$$;
revoke all on function public.<t>_label(public.<t>) from public, anon, authenticated;

-- מחיקה של שורה שיש בה ערך מוצפן נרשמת, גם כשמוחקים ישירות, לפי הכללים.
create or replace function public.<t>_enc_deleted() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public._encrypted_fields_log('delete', '<t>', old.id::text, public.<t>_label(old));
  return null;
end $$;
revoke all on function public.<t>_enc_deleted() from public, anon, authenticated;
drop trigger if exists <t>_enc_deleted on public.<t>;
create trigger <t>_enc_deleted after delete on public.<t>
  for each row when (old.<col>_enc is not null) execute function public.<t>_enc_deleted();
```

**ממלאים:**
- **`<who_reads_log>`** משלב 1, בתוך `(select ...)`, למשל `((select public.has_role('owner')))`.
- **`<row_label>`:** משפט שמזהה את השורה בלי הערך, מהעמודות הגלויות של `r` ומהטבלה שהיא שייכת לה. למשל, לפרטי גישה של לקוחה: `coalesce((select c.name from public.clients c where c.id = r.client_id) || ', ', '') || r.service`, וזה נותן "רחל ברגר, אתר". בצורות א ו-ג, עד שלב 5 העמודה הגלויה `<col>` עוד קיימת, ויש בה את הערך. לכן היא אף פעם לא בתיאור.
- **התיאור נשמר ברגע הפעולה,** כי אחרי מחיקה השורה כבר לא קיימת.

**מה נרשם:**

| הפעולה | מתי | איפה |
|---|---|---|
| `reveal` | "הצגה": הערך יצא מהמסד | ב-`<thing>_get`, לפני ה-`return`. שורה בלי ערך לא נחשפת, ולא נרשמת |
| `set` | נשמר ערך חדש | ב-`<thing>_set`, אחרי השמירה |
| `delete` | הערך נמחק: `''` בשמירה של שורה קיימת, או מחיקה של כל השורה | ב-`<thing>_set`, או בטריגר `<t>_enc_deleted` |

בשמירה בלי ערך חדש (`null`) הערך לא משתנה, ולא נרשם כלום.

**הפונקציות חייבות להיות `volatile`,** ברירת המחדל. פונקציה `stable` Supabase מריצה בקריאה בלבד, גם ב-`POST`, ואז "הצגה" נכשלת עם `cannot execute INSERT in a read-only transaction`. בבדיקה במסד, עם הטוקן, זה לא נראה: שם הרישום עובר גם בפונקציה `stable` (נבדק על הדמו ב-8.12.2026). לכן בודקים את הסימון עצמו: `provolatile` = `v` ב-`pg_proc`.

**אחרי כל `create or replace` של פונקציה מסוג `security definer`,** באותו קובץ, שוב שורות ה-`revoke` וה-`grant` שלה. כך כתוב בכללים של מערכת של לקוחה של רות: פונקציה חדשה נפתחת לכולן כברירת מחדל, ושם נמצאו פעם פונקציות כאלה פתוחות לכל מי שיש לה את המפתח הציבורי.

**אחרי ההרצה:** `notify pgrst, 'reload schema';`, בבקשה נפרדת. ואז בודקים, בשאילתה אחת שמחזירה רק כן/לא ומספרים:
- `has_function_privilege` על `_encrypted_fields_log`: לא, ל-`anon`, ל-`authenticated` ול-`service_role`.
- על `<t>_label` ועל `<t>_enc_deleted`: לא, ל-`anon` ול-`authenticated`.
- `has_table_privilege('authenticated', 'public.encrypted_fields_log', ...)`: `SELECT` כן, `INSERT`, `UPDATE` ו-`DELETE` לא.
- `has_table_privilege('service_role', 'public.encrypted_fields_log', 'SELECT')`: כן. הגיבוי רואה את היומן.
- הטריגרים קיימים: `select count(*) from pg_trigger where tgname in ('encrypted_fields_log_cleanup', '<t>_enc_deleted') and not tgisinternal`. כמספר הטבלאות ועוד 1.
- `<thing>_get` ו-`<thing>_set`: `volatile`, וההרשאות שלהן כמו שהיו.

### העותק של המפתח

מיד אחרי ההרצה. **Claude** אומר לה: "בלי עותק של המפתח מחוץ למסד, אם הפרויקט ב-Supabase יאבד, הגיבוי יחזיר את הערכים המוצפנים, אבל אף אחד לא יוכל לפתוח אותם. לכן שומרים עותק, כמו את מפתח הגיבוי: קובץ במסמכים ודף מודפס."

1. **Claude: תיקיית המסמכים.**
   - מוצא אותה בדיוק כמו בסקיל backup-and-keep-alive, שלב 2, צעד 4, סעיף 1.
   - **בודק איפה היא מסונכרנת, כמו שם בסעיף 2:**
     - **בתוך OneDrive:** מותר, לפי הכלל של רות, כי זה לא הדרייב של הגיבויים. אומרים לה במשפט שהקובץ נשמר גם ב-OneDrive שלה.
     - **פועל Google Drive למחשב** (`tasklist //FI "IMAGENAME eq GoogleDriveFS.exe"`): שואלים אותה אם תיקיית המסמכים מגובה לדרייב. אם כן, המפתח יהיה באותו חשבון גוגל כמו הגיבויים, וההצפנה של הערכים כבר לא שכבה נפרדת. שואלים אותה איפה לשמור במקום זה, עם הצעה: באותו מקום כמו מפתח הגיבוי. הנתיב שבחרה מחליף את המסמכים בכל הסקיל.
   - הקובץ: `KEYFILE="$(cygpath -u "$DOCS")/מפתח השדות המוצפנים - <שם המערכת>.txt"`. `<שם המערכת>` כמו בקובץ של מפתח הגיבוי (בדיקה 6).
   - **הקובץ כבר קיים:** לא דורסים. עוברים לסעיף 3, להשוואה.
2. **Claude: מהמסד ישר לקובץ.** שאילתה אחת, `select decrypted_secret as v from vault.decrypted_secrets where name = 'encrypted_fields_key'`, נשלחת כמו כל SQL. התשובה עוברת בצינור ל-`node`, שכותב רק את הערך לקובץ ומדפיס רק את האורך:
   ```bash
   curl -sS ... --data-binary @"$T/q.json" | node -e "const fs=require('fs');let r;try{r=JSON.parse(fs.readFileSync(0,'utf8'))}catch(e){r=null}const v=Array.isArray(r)&&r[0]&&r[0].v;if(!v){console.log('no key');process.exit(1)}fs.writeFileSync(process.argv[1],v+'\n',{flag:'wx'});console.log('saved, length',v.length)" "$(cygpath -w "$KEYFILE")"
   ```
   האורך צריך להיות 44.
3. **Claude: הקובץ זהה למפתח שב-Vault.**
   - מחשב `tr -d '\r\n' < "$KEYFILE" | sha256sum` ושואל את המסד `select encode(extensions.digest(decrypted_secret, 'sha256'), 'hex') as h from vault.decrypted_secrets where name = 'encrypted_fields_key'`.
   - שני הערכים נשמרים במשתנים ומושווים ב-Bash, ומודפס רק "זהה" או "שונה". (נבדק ב-29.11.2026 על הדמו: "זהה".)
   - **שונה:** לא דורסים. אומרים לה, ועוצרים עד שרות תבדוק.
4. **את.** כותבים לה: "רגע לפני: את משתפת מסך במיט? עצרי את השיתוף. נפתח חלון עם המפתח." **Claude** פותח את הקובץ ב-Notepad (`notepad.exe "$(cygpath -w "$KEYFILE")"`).
   1. לחצי Ctrl+P, ואז הדפסה. אין מדפסת עכשיו? אפשר להדפיס מחר. הקובץ נשאר במסמכים. לא שומרים אותו כ-PDF, ולא בדרייב.
   2. כתבי על הדף: "מפתח השדות המוצפנים", ושמרי אותו ליד הדף של מפתח הגיבוי.
   3. סגרי את החלון, וכתבי לי: הדפסתי.
5. **Claude:** פותח לה את התיקייה ב-Explorer עם הקובץ מסומן, כמו בסקיל הגיבוי, ואומר לה את הנתיב המלא. (אפשר לחזור לשתף מסך.)

## שלב 3: בדיקה במסד

**Claude** בודק בלי דפדפן, עם הטוקן, ומראה לה טבלה של התוצאות במילים פשוטות.

(נבדק ב-29.11.2026 על הדמו, בצורה ב: ההלוך וחזור, הסירוב לתפקיד אחר, למייל שלא ברשימה ולמי שלא נכנסה, וחסימת ההעתקה. ואחר כך התבנית של צורה ב, כמו שהיא כאן, בהרצה שבוטלה בסופה: בעלת העסק שמרה והציגה, ערך שלא נמסר השאיר את הקיים, ו-'' מחק אותו. העוזרת רואה את השורות, ומקבלת `42501` בהצגה, בשמירה ובשינוי ישיר. מייל שלא ברשימה רואה 0 שורות, ובדיקת העמודה (`c30d`) מחזירה 0 ולא נשברת. בלי כניסה: `permission denied for function`.)

**איך:** עם הקובץ של הבדיקה במסד מהסקיל permissions, `assets/check-access.sql`, בדיוק כמו שם: עותק בתיקייה הזמנית, ואותם שלושה חלקים למלא. כל ניסיון רץ בתור האדם ומתבטל מיד, ולכן שום דבר לא נשמר, גם לא שורת הבדיקה.
- **מי:** כמו ב-permissions. כל מייל פעיל ברשימה עם התפקיד שלו, `not-listed@example.invalid`, ובלי כניסה.
- **הטבלאות:** כל הטבלאות הפנימיות, כמו ב-permissions, ובצורה ב גם הטבלה החדשה. כך רואים גם מה השתנה בגלל ההצפנה.
- **הכללים המיוחדים** (`extras`): הניסיונות שבטבלה למטה, פקודה אחת לכל אחד, לכל אחד מהאנשים.
- **ערך הבדיקה** הוא משפט בדוי, למשל `'בדיקת הצפנה 4821'`. הפקודה מחזירה 1 או 0, ולא את הערך.
- **בצורה ג** הפונקציה ששומרת כותבת לשורה קיימת. לכן בניסיון הלוך וחזור יוצרים באותה פקודה שורה בדויה, וכותבים אליה.
- **בצורה ב** הטבלה ריקה עד שלב 4, ולא צריך בה שורות: ההלוך וחזור יוצר שורה, ומתבטל.
  - את המזהה של `<parent>` Claude קורא קודם עם הטוקן, משורה בדויה קיימת, וכותב אותו בפקודה כמספר. לא בתת-שאילתה: בלי כניסה היא נכשלת כבר על הטבלה של `<parent>`, וההודעה מבלבלת.
  - אין ניסיון של חשיפת שורה קיימת.
  - לא מוסיפים שורות עם הטוקן: `<thing>_set` מסרבת לו, כי אין לו זהות של כניסה. את השורות הבדויות היא מוסיפה במסך החדש, בשלב 4, כבעלת העסק.

| הניסיון (`extras`) | מי שרשאית לשמור ולחשוף (`<who_reveals>`) | תפקיד אחר, גם כזה שרואה את הרשימה, ומייל שלא ברשימה | בלי כניסה |
|---|---|---|---|
| הלוך וחזור: `select (public.<thing>_get(public.<thing>_set(null, ..., 'בדיקת הצפנה 4821')) = 'בדיקת הצפנה 4821')::int` | עובר, 1 | נחסם, `42501`, עם הודעת הסירוב | נחסם, `42501`, `permission denied for function <thing>_get`: הפונקציה החיצונית נבדקת ראשונה |
| חשיפה של שורה קיימת, רק בצורות א ו-ג: `select length(public.<thing>_get(<id>))::int` | עובר | נחסם, `42501`, עם הודעת הסירוב | נחסם, `42501` |
| מה יש בעמודה: `select count(*) from public.<t> where encode(substring(<col>_enc from 1 for 2), 'hex') = 'c30d'` | עובר: מספר השורות שיש בהן ערך מוצפן. בצורה ב בשלב 3: 0 | לפי מה שהיא רואה: מי שרואה את השורות, רואה גם את רצף התווים. מייל שלא ברשימה: 0 | לפי permissions. בצורה ב: נחסם, `42501` |
| העתקה של ערך מוצפן לשורה אחרת, אחרי שלב 5: `update public.<t> set <col>_enc = (select <col>_enc from public.<t> where id = <א>) where id = <ב>`. בצורה ב כבר בשלב 3, והטבלה ריקה: `update public.<t> set <col>_enc = <col>_enc` | נחסם, `42501` | נחסם | נחסם |

- **מה יש בעמודה** מחזיר תמיד שורה אחת, גם כשהיא לא רואה אף שורה. הוא סופר ערכים שמתחילים ב-`c30d`, ההתחלה של ערך שהוצפן ב-`pgp_sym_encrypt`. בלי `'\x'` בפקודה: ב-`extras` הפקודה כתובה בתוך JSON, ושם `\x` שובר את הקובץ. בצורה ב מריצים אותו שוב אחרי שלב 4, כשיש שורות.

**ועוד, בשאילתה רגילה:** `has_function_privilege` ל-`anon` ול-`authenticated` על שתי הפונקציות, ו-`has_table_privilege('service_role', 'public.<t>', 'SELECT')`. מצפים: `anon` לא, `authenticated` כן, הגיבוי כן. בצורה ב גם `has_table_privilege('authenticated', 'public.<t>', 'INSERT')` ו-`'UPDATE'`: לא.

**יומן החשיפות, בקובץ של permissions:** `encrypted_fields_log` נכנסת לרשימת הטבלאות (`tbls`). מצפים:
- **`<who_reads_log>`** רואה את השורות.
- **כל אחת אחרת, ומייל שלא ברשימה:** 0 שורות.
- **הוספה, שינוי ומחיקה:** נחסם, `42501`, לכולן, גם לבעלת העסק.
- **בלי כניסה:** נחסם.
- **הבדיקה הלוך וחזור מהטבלה למעלה** עוברת גם עכשיו, כשכל חשיפה נרשמת.

**יומן החשיפות, בבדיקה משלו:** חשיפה אחת היא שורה אחת, בלי הערך. הקובץ של permissions לא יכול לספור לפני ואחרי באותה פקודה, ולכן הבלוק הזה. הוא רץ בתור מי שרשאית לחשוף ולקרוא את היומן, בדרך כלל בעלת העסק, ומתבטל בסוף, כמו הקובץ של permissions. גם הוא בתיקייה הזמנית, כי יש בו מייל. הוא מחזיר רק מספרים:

```sql
do $t$
declare
  v_email text := '<המייל שלה>';
  v_id <id type>;
  v_val text;
  r jsonb;
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', jsonb_build_object(
    'sub', md5(v_email)::uuid, 'role', 'authenticated', 'email', v_email)::text, true);

  v_id := <id>;                                  -- שורה בדויה שיש בה ערך
  v_val := public.<thing>_get(v_id);             -- חשיפה
  perform public.<thing>_set(v_id, <...>, 'בדיקת יומן 4821');  -- שמירה
  delete from public.<t> where id = v_id;        -- מחיקה

  select jsonb_build_object(
    'reveal', count(*) filter (where l.action = 'reveal'),
    'set',    count(*) filter (where l.action = 'set'),
    'delete', count(*) filter (where l.action = 'delete'),
    'with_value', count(*) filter (where strpos(l::text, coalesce(nullif(v_val, ''), 'בדיקת יומן 4821')) > 0
                                     or strpos(l::text, 'בדיקת יומן 4821') > 0),
    'with_who',   count(*) filter (where l.user_role is not null),
    'with_label', count(*) filter (where coalesce(l.row_label, '') <> ''))
  into r
  from public.encrypted_fields_log l where l.created_at = now();
  raise exception 'reveal-check %', r::text;
end $t$;
```

- **`<...>` בשמירה:** אותם פרטים גלויים שכבר בשורה. Claude קורא אותם מהשורה, באותו בלוק, לפני השמירה, בלי להדפיס.
- **בצורה ב, כשהטבלה עוד ריקה:** במקום `<id>`, `public.<thing>_set(null, <...>, 'בדיקת הצפנה 4821')`. אז מצפים ל-`set` 2.
- **מי שרשאית לחשוף לא רשאית למחוק?** בלי שורת המחיקה, ומצפים ל-`delete` 0.
- **הרצה שנייה, עם `''`:** בשורת השמירה `''` במקום הערך. מצפים ל-`reveal` 1, `set` 0 ו-`delete` 1, ו-`with_who` ו-`with_label` 2. ה-`''` נרשם כמחיקה, והמחיקה של השורה אחריו לא נרשמת, כי כבר אין בה ערך מוצפן.
- **מצפים:** `reveal` 1, `set` 1, `delete` 1, `with_value` 0, ו-`with_who` ו-`with_label` כמספר השורות (3).
- **התוצאה חוזרת כשגיאה מכוונת** שמתחילה ב-`reveal-check`, ושום דבר לא נשמר: לא החשיפה, לא השמירה ולא המחיקה.

**מראים לה** טבלה במילים פשוטות: מי ניסתה, מה, ומה יצא. מי שרואה את הרשימה ולא רשאית לחשוף: רואה את השורות, ונחסמת בשמירה ובחשיפה. זה בדיוק מה שהתכנון אומר. אחרי שלב 5 בעלת התפקיד כבר לא כותבת ישירות לטבלה בצורה א, ובצורה ב אף אחת לא כותבת אליה ישירות מההתחלה. זה בכוונה: המסך שומר דרך הפונקציה. אומרים לה את זה במשפט.

## שלב 4: המסכים, ועלייה לייצור

**Claude**, בתוך `app`:

1. **מחפש** בקוד את שם הטבלה, `select=*` ו-`return=representation`. אף בקשה לא מביאה את `<col>_enc`. אף בקשה לטבלה הזו לא משתמשת ב-`select=*`.
2. **הקריאה:** הרשימה מביאה את השורות בלי הערך: בלי `<col>` ובלי `<col>_enc`. בצורה ב רק העמודות הגלויות, למשל `select=id,<plain1>,<plain2>`.
3. **"הצגה":**
   - בכל שורה כפתור אמיתי (`<button>`), עם `aria-expanded` ועם `aria-label` שאומר מה ייפתח.
   - בלחיצה: `POST rpc/<thing>_get` עם `{ "p_id": ... }`, דרך הבקשות שהמערכת כבר שולחת, עם הסשן. לא יוצרים לקוח שני של Supabase.
   - הערך מופיע עם כפתור "הסתרה". הוא נשמר רק בזיכרון של המסך: לא ב-localStorage ולא בכתובת. ביציאה מהמסך הוא נעלם.
4. **שמירה ועריכה:** רק דרך `POST rpc/<thing>_set`. בצורה ג: השורה נשמרת כמו היום, בלי השדה, ואחריה `<thing>_set`. בצורה ב: גם שורה חדשה, עם `p_id: null`. בעריכה בלי ערך חדש, שולחים `null`, והערך הקיים נשאר.
5. **לפי התפקיד:**
   - "הצגה", "עריכה" ו"הוספה" מופיעים רק לתפקיד של `<who_reveals>`, ו"מחיקה" רק לתפקיד של `<who_deletes>` (בצורות א ו-ג, לפי permissions).
   - מי שרואה את הרשימה ולא רשאית לחשוף, רואה בכל שורה את העמודות הגלויות ו-`••••••••` במקום הערך, בלי כפתורים, ובלי שום בקשה ל-`rpc`.
   - ההגנה האמיתית היא הבדיקה בפונקציה. סירוב מהמסד (קוד `42501`, כמו ב-permissions) מוצג כ"אין לך הרשאה לראות את זה", עם `role="alert"`.
6. **בדיקה במחשב:**
   - אין שגיאות טיפוסים, והבנייה עוברת (`npm run build`).
   - ב-Playwright, כבעלת התפקיד שמותר לה, בחשבון שכבר מחובר מ-permissions:
     - הערך מוסתר.
     - "הצגה" פותח אותו.
     - שמירה של ערך בדוי חדש עובדת. בצורה ב הטבלה עוד ריקה, ולכן קודם שומרים, ואחר כך "הצגה".
     - רענון מסתיר שוב.
   - גוגל מבקשת להתחבר שוב? **את:** הקלידי את הסיסמה בעצמך, וכתבי לי: נכנסתי.
7. **שומרים גרסה ומעלים לענף הראשי**, ובודקים בייצור, ב-Playwright, את אותו הדבר, וגם את המסך "יומן חשיפות" (סעיף 9). יש חשבון שני בתפקיד שרואה ולא חושפת? בודקים גם ממנו, כמו בשלב 6 של permissions: `••••••••`, בלי הכפתורים, ובלי בקשה ל-`rpc`.
8. **בצורה ב, השורות הבדויות.** **את:**
   1. פתחי את המערכת בייצור, בדפדפן שלך, במסך החדש.
   2. הוסיפי שתיים או שלוש שורות, רק עם פרטים מומצאים.
   3. כתבי לי: הוספתי.

   ואז **Claude** מריץ שוב את "מה יש בעמודה" משלב 3, ומצפה למספר השורות.

9. **מסך "יומן חשיפות"**, רק לתפקיד של `<who_reads_log>`:
   - **איפה:** פריט "יומן חשיפות" בתפריט, ובכתובת `/admin/reveals`. לכל תפקיד אחר אין פריט, והכתובת מחזירה למסך הבית. ההגנה האמיתית היא הכלל במסד.
   - **הבקשה:** `select=created_at,user_name,user_role,user_email,action,row_label`, מהחדש לישן, 50 בעמוד, עם `Prefer: count=exact`, דרך הבקשות שהמערכת כבר שולחת.
   - **העמודות:** תאריך ושעה (שעון ישראל), מי (השם. אין שם? התפקיד במילים, ואם גם הוא חסר, המייל), מה ("הצגה", "שמירה", "מחיקה") ואיזו שורה (`row_label`).
   - **בלי ערך, ובלי כפתור מחיקה או עריכה.** מעל הרשימה: "כל פעם שמישהי הציגה, שמרה או מחקה ערך מוצפן. רק את רואה את היומן הזה, ואף אחת לא יכולה לשנות או למחוק בו."
   - **בדיקה, במחשב ובייצור:** כבעלת העסק, "הצגה" באחת השורות, ואז "יומן חשיפות": שורה חדשה עם השם שלה (אין לה שם ברשימת המורשות? התפקיד), השעה ו"הצגה", בלי הערך. בחשבון השני: אין פריט בתפריט, והכתובת מחזירה למסך הבית.

(נבדק ב-29.11.2026 על הדמו, בצורה ב, בייצור: אצל בעלת העסק "הצגה" שולח `POST rpc/<thing>_get` והערך מופיע, ואחרי רענון הוא מוסתר שוב. העוזרת רואה את העמודות הגלויות עם `••••••••`, בלי "הצגה", "עריכה" ו"הוספה", ובלי אף בקשה ל-`rpc`. טעינת המסך מבקשת רק `id` והעמודות הגלויות.)

## שלב 5: מורידים את הטקסט הגלוי

רק אחרי שהמסכים החדשים בייצור ונבדקו שם. בצורה ב מדלגים על השלב.

**Claude** אומר לה: "עכשיו מורידים מהמסד את הטקסט הגלוי, ונועלים את העמודה המוצפנת: מעכשיו כותבים אליה רק דרך הפונקציה." אחר כך כותב קובץ שני, `supabase/migrations/<תאריך ושעה>_encrypted_<טבלה>_finish.sql`:

```sql
-- שלב ב מתוך ב (הסקיל encrypted-fields). רק אחרי שהמסכים החדשים בייצור.
begin;
-- כאן שני העוזרים הזמניים, ef_encrypt ו-ef_decrypt, ו-revoke, בדיוק כמו בשלב א

-- שורה שעוד יש בה טקסט גלוי נכתבה אחרונה במסכים הישנים, ולכן הטקסט הגלוי קובע
update public.<t> set <col>_enc = case when <col> = '' then null else public.ef_encrypt(<col>) end
 where <col> is not null;

do $$ declare v_bad int; begin
  select count(*) into v_bad from public.<t>
   where <col> is not null and <col> <> ''
     and (<col>_enc is null or public.ef_decrypt(<col>_enc) is distinct from <col>);
  if v_bad > 0 then
    raise exception 'הבדיקה הלוך וחזור נכשלה ב-% שורות. הטקסט הגלוי לא נמחק', v_bad;
  end if;
end $$;

drop function public.ef_encrypt(text);
drop function public.ef_decrypt(bytea);

alter table public.<t> drop column <col>;

-- <thing>_set מחדש, בדיוק כמו בשלב א, בלי השורה "רק עד שלב ב", ועם הרישום ביומן החשיפות.
-- מיד אחריה, שוב ה-revoke וה-grant שלה, כמו בשלב א.
-- פונקציה שמזכירה עמודה שנמחקה נכשלת רק בקריאה הראשונה, ולכן לא משאירים אותה.
create or replace function public.<thing>_set(...) ...

-- צורה א: כל הכתיבה לטבלה דרך <thing>_set. קריאה ומחיקה נשארות לפי permissions.
revoke insert, update on public.<t> from anon, authenticated;
commit;
```

- **בצורה ג, במקום שורת ה-`revoke`:**
  ```sql
  revoke insert, update on public.<t> from anon, authenticated;
  grant insert (<כל העמודות חוץ מ-<col>_enc>), update (<אותן עמודות>) on public.<t> to authenticated;
  ```
  - את הרשימה Claude בונה מ-`information_schema.columns`.
  - אומרים לה: "מעכשיו, כל עמודה חדשה בטבלה הזו צריכה להיכנס לרשימה. אחרת השמירה תיכשל עם permission denied." את הכלל הזה היא מוסיפה לסקיל המערכת, בבקשה מדף הפרומפטים.
- **אחרי ה-commit, בבקשה נפרדת ולבד:** `vacuum full public.<t>;`. בלי זה, הטקסט שנמחק נשאר בקבצים של המסד עד שהם נכתבים מחדש. הפקודה לא רצה בתוך טרנזקציה. (לא נבדק עדיין דרך הטוקן.) נדחתה? לא מבקשים ממנה להריץ אותה. אומרים לה שבמידע בדוי זה לא משנה, ורות תחליט.
- **חובה: מריצים שוב את הבדיקה של שלב 3**, כולל הבדיקה של יומן החשיפות, כי `<thing>_set` נבנתה מחדש. הפעם עם ניסיון ההעתקה, שצריך להיחסם: ערך מוצפן שאפשר לכתוב אפשר להעתיק לשורה של מישהי אחרת. ועוד: `has_table_privilege('authenticated', 'public.<t>', 'UPDATE')` מחזיר לא. בצורה ג, `has_column_privilege` על `<col>_enc` מחזיר לא.
- **שומרים גרסה ומעלים**, ובודקים בייצור שהמסך עובד כמו קודם.

## שלב 6: הגיבוי

רק כשיש גיבוי (בדיקה 6). רץ במקום אחר, למשל בריפו אחר? בודקים שם, באותה דרך. אין גיבוי? אומרים לה שהבדיקה הזו תיעשה כשיהיה גיבוי, וממשיכים לשלב 7.

### הבדיקה המהירה

קודם, בלי להריץ את הגיבוי. **Claude** מבקש מהמסד את מה שהגיבוי מבקש, באותה דרך, ושומר לקובץ בתיקייה הזמנית. כך רואים מה ייכנס לגיבוי, בלי להעלות כלום לשום מקום.

1. **הבקשה של הגיבוי, לקובץ זמני.** מפתח service_role נשלף כמו בסקיל backup-and-keep-alive, שלב 1, צעד 2, ועובר בצינור ישר לבקשה. הוא לא מודפס ולא נשמר. הבקשה היא כמו `fetchAllRows` בקוד של הגיבוי: `select=*` על `<t>`. הפלט: רק מספרים.
   ```bash
   set -o pipefail
   TOKEN="$(sed -n 's/^SUPABASE_ACCESS_TOKEN=//p' .env | tr -d '\r\n')"
   curl -sS "https://api.supabase.com/v1/projects/<ref>/api-keys" -H "Authorization: Bearer $TOKEN" | node -e "const fs=require('fs');let a;try{a=JSON.parse(fs.readFileSync(0,'utf8'))}catch(e){}if(!Array.isArray(a)){console.log('api-keys: no list');process.exit(1)}const s=a.find(x=>x.name==='service_role');const k=s&&s.api_key;if(!k||!k.startsWith('eyJ')){console.log('no service_role key');process.exit(1)}fetch('https://<ref>.supabase.co/rest/v1/<t>?select=*',{headers:{apikey:k,Authorization:'Bearer '+k}}).then(async r=>{if(!r.ok){console.log('HTTP',r.status);process.exit(1)}const rows=await r.json();fs.writeFileSync(process.argv[1],JSON.stringify(rows));const B=String.fromCharCode(92);const e=rows.map(x=>x['<col>_enc']).filter(v=>v!=null);console.log('rows',rows.length,'with value',e.length,'pgp',e.filter(v=>v.startsWith(B+'xc30d')&&/^[0-9a-f]+$/.test(v.slice(2))).length,'plain column',rows.some(x=>'<col>' in x)?'yes':'no')}).catch(e=>{console.log('failed',e.message);process.exit(1)})" "$(cygpath -w "$T/export.json")"
   ```
   - **מצפים:** `with value` שווה ל-`pgp`, ו-`plain column no`. כל ערך מתחיל ב-`\xc30d`, התחלה של ערך שהוצפן ב-`pgp_sym_encrypt`. כך הוא נראה גם ב-SQL של הגיבוי: `'\xc30d0407…'`.
   - **בלי לוכסן הפוך בפקודה:** בדרך מ-Claude ל-Bash, שני לוכסנים הפוכים עלולים להפוך לאחד, ולכן הסימן נבנה ב-`String.fromCharCode(92)`. (הפקודה נבדקה ב-29.11.2026 על הדמו, כמו שהיא כאן: `rows 5 with value 5 pgp 5 plain column no`, הערך הבדוי לא נמצא בקובץ, והקובץ נמחק.)
   - **`api-keys: no list`:** התשובה לא רשימה של מפתחות. בדרך כלל לטוקן חסרה הרשאה לקרוא API Keys (401 או 403). כמו בסקיל הגיבוי: היא מוציאה טוקן חדש לפי מפגש 3.
   - **`no service_role key`:** אין בפרויקט מפתח שמתחיל ב-`eyJ`. עוצרים את הבדיקה המהירה, כמו בסקיל הגיבוי, ואומרים לה שרות תבדוק.
2. **אין טקסט גלוי:** `grep -c -F -- '<הערך הבדוי ש-Claude שמר בשלב 4>' "$T/export.json"` מחזיר 0.
3. **היומן בגיבוי:** `has_table_privilege('service_role', 'public.encrypted_fields_log', 'SELECT')` מחזיר כן. אין בו ערכים, ולכן אין מה לבדוק בתוכו.
4. **מוחקים את הקובץ, בכל מקרה, גם כשמשהו נכשל:** `rm -f "$T/export.json"`, ובודקים שנמחק: `test ! -e "$T/export.json" && echo deleted`.

אומרים לה במשפט מה יצא, למשל: "שלוש שורות, ובכל אחת במקום הסיסמה רק רצף תווים. הטקסט עצמו לא מופיע."

### הגיבוי עצמו

**Claude**:

1. **מריץ את Daily DB Backup** ומחכה לירוק, כמו בסקיל backup-and-keep-alive, שלב 2, צעד 6. בודק שמספר הטבלאות בגיבוי שווה למספר במסד. (נבדק ב-29.11.2026 על הדמו, בצורה ב: ירוק, עם הטבלה החדשה.)
2. **מוריד ומפענח** את שני הקבצים לתיקייה הזמנית, עם המפתח של הגיבוי, כמו שם.
3. **בודק בקובץ ה-SQL**, ומדפיס רק מספרים:
   - כמה שורות `INSERT INTO "<t>"` יש.
   - ברשימת העמודות שלהן יש `<col>_enc`, ואין `<col>`.
   - בכמה מהן מופיע `'\x`.
   - הערך המוצפן יוצא ב-SQL כ-`'\x...'`, ונטען חזרה לעמודה בלי שינוי. (נבדק ב-29.11.2026 על הדמו, בצורה ב: השחזור ל-`restore_test` זהה בייט מול בייט, והפענוח עם המפתח שב-Vault החזיר את הערכים המקוריים.) באקסל הוא יוצא כאותו טקסט, שמתחיל ב-`\x`, לפי הקוד של הגיבוי.
4. **שחזור לדוגמה:** טוען את קובץ ה-SQL לאזור הבדיקה `restore_test`, בדיוק כמו בסקיל הגיבוי, ב"לשחזר ממנו". ואז בודק:
   ```sql
   select count(*) as total, count(*) filter (where r.<col>_enc = p.<col>_enc) as same
   from restore_test.<t> r join public.<t> p using (id)
   ```
   `same` שווה ל-`total`: הערכים המוצפנים חזרו מהגיבוי בייט מול בייט. ביחד עם ההשוואה של המפתח בשלב 2, זה אומר שהגיבוי ניתן לשחזור. אחר כך, באישור שלה, מוחקים את `restore_test`.
5. **מראה לה:** באישור שלה, Claude פותח לה את האקסל המפוענח, כמו ב"להציץ בגיבוי" בסקיל הגיבוי. בגיליון של הטבלה, העמודה `<col>_enc` מלאה ברצף תווים. **את:** הסתכלי, סגרי את אקסל, וכתבי לי: ראיתי. אחר כך Claude מוחק את העותקים המפוענחים.

אומרים לה: "שתי שכבות: קובץ הגיבוי כולו נעול במפתח הגיבוי, והערך הזה נעול גם בתוכו, במפתח אחר. אף אחת מהן לא מחליפה את השנייה."

## שלב 7: הדפים המשפטיים, ובסוף

1. **מדיניות הפרטיות:** מעדכנים לפי הסקיל legal-pages, לפי "הדפים כבר קיימים?" ו"אחרי שינוי במערכת" (המידע שנשמר). כל סעיף שמתאר את המידע שנשמר נשאר נכון:
   - **סעיף 2, כשנוספה רשימה חדשה (צורה ב):** סוג המידע החדש, למשל "פרטי גישה של לקוחות לשירותים".
   - **סעיף 5, שורה על ההצפנה, במין של מה שמוצפן:**
     - סיסמאות, הערות: "<מה מוצפן> נשמרות מוצפנות במסד הנתונים, ורק <מי> יכולה להציג אותן."
     - קודי גישה, מספרי חשבון: "<מה מוצפן> נשמרים מוצפנים במסד הנתונים, ורק <מי> יכולה להציג אותם."
     - לא ברור, או גם וגם? בלי מין: "המידע הזה נשמר מוצפן במסד הנתונים: <מה מוצפן>. רק <מי> יכולה להציג אותו."
     - <מי> הוא התפקיד של `<who_reveals>`, במילים, למשל "בעלת העסק".
   - **סעיף 5, משפט על יומן החשיפות:** "כל הצגה של <מה מוצפן> נרשמת: מי הציגה, ומתי. רק <מי שקוראת את היומן> רואה את הרישום."
   - **משפט בסעיף 5 שאומר מה כל תפקיד רואה:** נשאר נכון. למשל, אם העוזרת רואה את הרשימה ולא את הסיסמאות, כך כתוב.
   - היא רואה רק את הטקסט שמשתנה, ומאשרת, כמו בסקיל. שומרים גרסה ומעלים.
2. **מוחקים את התיקייה הזמנית** `$T`, ובודקים שנמחקה.
3. **בסוף, שלוש שורות לה**, במין של מה שמוצפן, כמו בסעיף 5 (כאן בזכר. לסיסמאות: "שמורות... הן נפתחות... במקומן"):
   1. "<מה מוצפן> שמורים עכשיו מוצפנים. במסכים הם נפתחים רק ב'הצגה', ורק ל<מי>. כל הצגה נרשמת במסך 'יומן חשיפות', ורק את רואה אותו."
   2. "בגיבוי ובלוח של Supabase רואים במקומם רק רצף תווים. המפתח בכספת של Supabase, והעותק שלך בקובץ במסמכים ובדף המודפס."
   3. "שחזור לפרויקט חדש מתחיל במפתח. בלעדיו הערכים האלה לא חוזרים, אף פעם."
- את הכללים של השדות המוצפנים היא מוסיפה לסקיל המערכת, בבקשה מדף הפרומפטים. הסקיל הזה לא כותב בסקיל המערכת.

## שלב נוסף: יומן חשיפות, למערכת שכבר יש בה שדות מוצפנים

זה השלב למי שכבר יש לה שדות מוצפנים מגרסה קודמת של הסקיל, בלי יומן חשיפות, וביקשה להוסיף אותו. מוסיפים רק את היומן, ואת שורות הרישום בפונקציות הקיימות. **לא נוגעים** במפתח, בהצפנה, בערכים ובשלבים 1 עד 7.

**לפני שמתחילים, שלוש שורות לה, ומחכים לאישור:** "מוסיפים יומן חשיפות: כל פעם שמישהי מציגה, שומרת או מוחקת ערך מוצפן, נרשם מי, מתי ואיזו שורה. הערך עצמו לא נרשם. רק <מי שקוראת את היומן> רואה אותו, במסך 'יומן חשיפות', ואף אחת לא יכולה לשנות או למחוק בו."

1. **Claude, בדיקות.** כל בדיקה מדפיסה רק שמות, מספרים או כן/לא:
   - **הבסיס:** בדיקות 1 (permissions) ו-2 (הטוקן) מ"לפני שמתחילים".
   - **היומן עוד לא קיים:** `select to_regclass('public.encrypted_fields_log') is null`. כבר קיים? "חוזרות באמצע".
   - **הפונקציות הקיימות, לפי מה שהן עושות, לא לפי השם.** כל פונקציית `security definer` ב-public שמצפינה או מפענחת:
     ```sql
     select p.oid::regprocedure as fn, p.provolatile as vol,
            pg_get_functiondef(p.oid) ilike '%pgp_sym_encrypt%' as encrypts,
            pg_get_functiondef(p.oid) ilike '%pgp_sym_decrypt%' as decrypts,
            has_function_privilege('anon', p.oid, 'execute') as anon,
            has_function_privilege('authenticated', p.oid, 'execute') as authenticated,
            has_function_privilege('service_role', p.oid, 'execute') as service_role
     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.prosecdef
       and (pg_get_functiondef(p.oid) ilike '%pgp_sym_encrypt%'
            or pg_get_functiondef(p.oid) ilike '%pgp_sym_decrypt%')
     ```
     - **מצפים לזוג לכל טבלה עם ערך מוצפן:** אחת שמצפינה (השומרת), ואחת שמפענחת (החושפת). את הטבלה, העמודה והמזהה Claude קורא מההגדרה שלהן (`pg_get_functiondef`). אין בה סוד: המפתח נקרא מ-Vault רק כשהיא רצה.
     - **`vol` הוא `v` (volatile)?** כך צריך. `s` או `i`? באותו קובץ, `alter function ... volatile`, ואומרים לה במשפט למה: בפונקציה כזו הרישום ביומן נכשל.
     - **ההרשאות שלהן היום** (`anon`, `authenticated`, `service_role`) נרשמות, וחוזרות בדיוק כך אחרי שהן נבנות מחדש. גם אם הן שונות מהתבנית של היום.
     - **נמצאה פונקציה שמפענחת ואינה החושפת,** למשל עוזר זמני ששכחו למחוק? עוצרים, ואומרים לה. פונקציה כזו היא דלת אחורית לערכים, ורות תחליט.
   - **הצורה, לכל טבלה,** כמו בטבלה של שלב 1:
     - **ב:** אין בטבלה עמודה גלויה של הערך, ולמחוברות אין הוספה ושינוי ישירים.
     - **א או ג:** העמודה הגלויה `<col>` עוד קיימת? אז שלב 5 עוד לא רץ. התיאור לא משתמש בה אף פעם, וכשמריצים את שלב 5, `<thing>_set` נבנית מחדש עם שורות הרישום.
   - **מי קוראת את היומן:** מהתכנון, ובלי משהו אחר שם, בעלת העסק. אומרים לה במשפט.
2. **Claude, קובץ אחד,** `supabase/migrations/<תאריך ושעה>_encrypted_fields_log.sql`, בטרנזקציה אחת (`begin` ... `commit`):
   - **הבלוק המשותף** מהסעיף "יומן החשיפות", כמו שהוא.
   - **לכל טבלה,** החלק שלה מאותו סעיף: התיאור (`<t>_label`) והטריגר של המחיקה.
   - **שתי הפונקציות הקיימות,** ב-`create or replace`, מההגדרה שלהן היום (`pg_get_functiondef`). מוסיפים רק את שורות הרישום, במקומות שבתבנית של שלב 2: בחושפת, לפני ה-`return` של הערך; בשומרת, לפני ה-`return` של המזהה. שום דבר אחר לא משתנה, גם אם הוא שונה מהתבנית של היום, למשל קוד הסירוב.
   - **מיד אחרי כל אחת,** ה-`revoke` וה-`grant` שלה, בדיוק כמו שנרשמו בצעד 1.
   - **אחרי ה-`commit`, בבקשה נפרדת:** `notify pgrst, 'reload schema';`.

   **Claude** מריץ אותו עם הטוקן, ושומר אותו בגרסה. אחרי ההרצה, הבדיקות שבסוף הסעיף "יומן החשיפות".
3. **Claude, בדיקה במסד:** כמו בשלב 3, רק החלקים של יומן החשיפות. בקובץ של permissions, עם `encrypted_fields_log` ברשימת הטבלאות, והבדיקה הלוך וחזור עוברת. ובבלוק משלו, בשתי ההרצות: `reveal` 1, `set` 1, `delete` 1, ואחר כך עם `''`: `reveal` 1, `set` 0, `delete` 1. ובשתיהן `with_value` 0. מראים לה טבלה במילים פשוטות.
4. **המסך:** שלב 4, סעיף 9. ובקוד, "הצגה" ממשיך לשלוח `POST rpc/<thing>_get`, לא `GET`: בקשת `GET` רצה בקריאה בלבד, והרישום נכשל.
5. **שומרים גרסה ומעלים לענף הראשי.** בודקים בייצור, ב-Playwright, את הבדיקה של שלב 4, סעיף 9.
6. **הגיבוי:** הבדיקה המהירה של שלב 6, סעיף 3: היומן נראה לגיבוי. יש גיבוי? בריצה הבאה, מספר הטבלאות בגיבוי שווה למספר במסד, כמו בשלב 6.
7. **מדיניות הפרטיות:** המשפט על יומן החשיפות משלב 7, בסעיף 5. היא רואה את המשפט ומאשרת. שומרים גרסה ומעלים.
8. **בסוף, משפט לה:** "כל הצגה, שמירה ומחיקה של <מה מוצפן> נרשמת עכשיו ביומן החשיפות, בלי הערך עצמו. רק את רואה אותו, בתפריט: 'יומן חשיפות'."

## שחזור לפרויקט חדש

כשהפרויקט ב-Supabase אבד, ומשחזרים מהגיבוי לפרויקט חדש, לפי הסקיל backup-and-keep-alive ("לשחזר"). שם, בפרויקט חדש, בונים קודם את הטבלאות מהקבצים שבתיקייה `supabase`. **לפני כן, המפתח:**

1. **Claude: מחזיר את המפתח ל-Vault מהקובץ במסמכים**, בלי שהוא יופיע בשום פלט:
   - `node` קורא את הקובץ, בודק שזה 44 תווים של base64, וכותב לקובץ זמני JSON עם `select vault.create_secret('<המפתח>', 'encrypted_fields_key', 'Encryption key for encrypted fields (skill encrypted-fields)') is not null as ok`.
   - `curl` שולח, והפלט עובר ל-`node` שמדפיס רק "הוחזר" או "נכשל" עם קוד התשובה. הקובץ הזמני נמחק מיד.
   - **אין קובץ, רק הדף המודפס:** **Claude** יוצר קובץ ריק בתיקייה הזמנית ופותח אותו ב-Notepad. קודם עוצרים את שיתוף המסך. **את:** הקלידי את המפתח מהדף, בדיוק, שמרי (Ctrl+S), סגרי, וכתבי לי: הקלדתי. לא בשיחה. מכאן ממשיכים עם הקובץ הזה, ובסוף מוחקים אותו. 44 תווים לא יוצאים? היא בודקת שוב מול הדף.
2. **רק אחר כך** הקבצים שבתיקייה `supabase`, לפי הסדר. שלב א רואה שיש מפתח, ולא מייצר חדש. אם הסדר מתהפך, נוצר מפתח אקראי חדש, וכל ערך מוצפן בגיבוי נעול לתמיד.
3. **אחר כך** ממשיכים בסקיל הגיבוי: המשתמשות, ואז הנתונים.
4. **בודקים:**
   - ההשוואה של המפתח משלב 2 יוצאת "זהה".
   - כמי שמותר לה, בקובץ הבדיקה של permissions, `<thing>_get` על שורה אחת עובר בלי שגיאה.
- **שחזור לאותו פרויקט:** המפתח כבר ב-Vault. עושים רק את הבדיקות של סעיף 4.
- **ב-Vault כבר יש מפתח אחר** (מישהי הריצה את הקבצים לפני שהחזירה את המפתח): אין עדיין ערכים מוצפנים בטבלאות? מחליפים בו את הערך עם `vault.update_secret`, באותה דרך, ובודקים שוב. כבר יש ערכים? עוצרים. רות תבדוק.

## כשמשהו נכשל

| מה כתוב | מה זה, ומה עושים |
|---|---|
| `function pgp_sym_encrypt(text, text) does not exist` (או `pgp_sym_decrypt`) | לפונקציה חסר `extensions` בנתיב. זה הבאג שרות תיקנה בכספת שלה: `alter function public.<thing>_set(...) set search_path = public, extensions;`, וכך גם ל-`_get`. הבאג מופיע רק בקריאה הראשונה, ולכן הבדיקה הלוך וחזור היא ההוכחה |
| `function gen_random_bytes(integer) does not exist` | המפתח נוצר מחוץ לעוזר הזמני. בונים לפי התבנית |
| `schema "vault" does not exist` | Vault לא מופעלת. בדיקה 3 |
| `המפתח encrypted_fields_key לא נמצא ב-Vault` | פרויקט חדש, או שחזור בלי המפתח. "שחזור לפרויקט חדש". לא מייצרים מפתח חדש כשיש ערכים מוצפנים |
| `Wrong key or corrupt data` | המפתח ב-Vault לא המפתח שהצפין. כנראה נוצר מפתח חדש לפני שהוחזר הישן. "שחזור לפרויקט חדש", הסעיף האחרון |
| `permission denied for function <thing>_get` | אנונימית, וזה תקין. גם בהלוך וחזור ההודעה מזכירה את `<thing>_get`, כי הפונקציה החיצונית נבדקת ראשונה. אצל מחוברת חסר `grant execute ... to authenticated` מהתבנית |
| מי שמותר לה מקבלת `42501` עם הודעת הסירוב | פונקציית התפקידים לא מזהה אותה: השורה שלה ברשימת המורשות (תפקיד, פעילה), או שהיא מחוברת בחשבון אחר. בודקים לפי permissions |
| בצורה ב, `<thing>_set` מסרבת כש-Claude מוסיף שורה עם הטוקן | תקין: לטוקן אין זהות של כניסה. את השורות היא מוסיפה במסך החדש, בשלב 4 |
| `RAISE statement option cannot be null` (`22004`) בבדיקה במסד | עותק ישן של `check-access.sql`, שנשבר כשפקודה לא מחזירה שורה. מורידים אותו שוב מהסקיל permissions |
| `permission denied for table <t>` כששומרים | אחרי שלב 5 זה צפוי בכתיבה ישירה, והמסך צריך לשמור דרך `<thing>_set`. בצורה ג, אחרי שנוספה עמודה: מוסיפים אותה לשתי הרשימות של המענקים, ואף פעם לא את `<col>_enc` |
| `Could not find the function ... in the schema cache` | שמות הפרמטרים בבקשה שונים מאלה שבפונקציה (`p_id`), או ש-Supabase עוד לא קלטה את הפונקציה. במקרה השני שולחים `notify pgrst, 'reload schema';` |
| "הצגה" מחזיר ריק | נשמר ערך ריק. בודקים כמה שורות יש עם `<col>_enc is not null` |
| שלב א או ב נעצר עם "הבדיקה הלוך וחזור נכשלה" | הכול בוטל, ושום דבר לא נמחק. מוצאים את השורות לפי המזהים בלבד, ומסבירים לה |
| `VACUUM cannot run inside a transaction block` | ה-vacuum נשלח יחד עם פקודה אחרת. שולחים אותו לבד |
| `cannot execute INSERT in a read-only transaction` ב"הצגה" | הפונקציה החושפת מסומנת `stable`, או שהמסך שולח `GET`. `alter function public.<thing>_get(...) volatile;`, והמסך שולח `POST rpc/<thing>_get` |
| `relation "public.encrypted_fields_log" does not exist` או `function public._encrypted_fields_log(...) does not exist` ב"הצגה" | בפונקציות יש שורות רישום, אבל הבלוק המשותף של יומן החשיפות לא רץ. מריצים אותו ("יומן החשיפות") |
| `permission denied for function _encrypted_fields_log` | הפונקציה שקוראת לעוזר נבנתה בלי `security definer`. בונים אותה מחדש עם `security definer`, כמו שהייתה, ומחזירים את ההרשאות שלה |
| "הצגה" עובד, ויומן החשיפות ריק | `<thing>_get` נבנתה מחדש בלי שורת הרישום, למשל בשלב 5. בודקים: `pg_get_functiondef` שלה מזכיר את `_encrypted_fields_log`? לא? מוסיפים את השורה, ומחזירים את ההרשאות |
| במסך "יומן חשיפות" אין שורות אצל בעלת העסק, ובמסד יש | `<who_reads_log>` לא מזהה אותה. בודקים כמו בשורה "מי שמותר לה מקבלת 42501" |
| באקסל של הגיבוי רואים את הטקסט | הגיבוי רץ לפני שלב 5. מריצים אותו שוב |
| בגיבוי פחות טבלאות | חסר `grant all on public.<t> to service_role`. כמו בסקיל הגיבוי |
| ההשוואה של המפתח יוצאת "שונה" | הקובץ במסמכים לא זהה למפתח שב-Vault. לא דורסים: אומרים לה, ועוצרים עד שרות תבדוק |

## מאיפה כל דבר

| מה | מאיפה |
|---|---|
| מפתח אחד ב-Vault, 32 בתים אקראיים ב-base64, נוצר פעם אחת ולא נוצר שוב | הכספת של רות: הקובץ שבונה את הכספת, שורות 14-24 |
| העוזר הזמני ליצירת המפתח, כי בלוק `do` לא מקבל `search_path` | הקובץ שמצפין את תעודות הזהות, במערכת אחרת של רות, שורות 73-111 |
| עמודת `bytea`, פונקציות `_set` ו-`_get` מסוג `security definer` שבודקות תפקיד קודם, `null` משאיר ו-`''` מרוקן | הקובץ של הכספת, שורות 26-91 |
| `search_path = public, extensions` | התיקון של נתיב החיפוש בכספת |
| הבדיקה שהמפתח קיים, לפני שמצפינים ולפני שמפענחים | הקובץ של תעודות הזהות, שורות 178-181 ו-449-456 |
| `revoke ... from public, anon`, ו-`grant execute ... to authenticated, service_role` | הקובץ של הכספת, שורות 93-96. בצורה ב רק `authenticated`, ראו "מה שונה מהמקורות" |
| התבנית של צורה ב: טבלה, הרשאות, כללים, מפתח ושתי פונקציות בקובץ אחד | הקובץ של הכספת, כולו |
| הפענוח עוקף את כללי הגישה (`security definer`), ולכן לבדיקה בפונקציה יש תפקיד משלה | הקובץ שמוסיף לכספת רמות רגישות, הכותרת, סעיף 3 |
| סירוב עם `using errcode = '42501'` | השומר בסקיל permissions (`owner_only_field`) |
| בלי `insert` ו-`update` ל-`authenticated`, קריאה ומחיקה לפי מדיניות, ו-`grant all ... to service_role` | הקובץ של הכספת, שורות 39-46 |
| הרשאות שונות לטבלה חדשה לפי איך היא נוצרה, ולכן קובעים ובודקים | הקובץ של ההרשאות לטבלאות חדשות, באותה מערכת |
| המסכים לא קוראים את העמודה המוצפנת ולא רואים את המפתח | הקובץ של הכספת, הכותרת |
| הבדיקה הלוך וחזור | הקובץ של הכספת ו-התיקון של נתיב החיפוש, בסוף |
| הצפנה של ערכים קיימים בפקודה אחת, בדיקה שעוצרת לפני שמשהו נמחק, ו-`vacuum full` | הקובץ של תעודות הזהות, סעיף 5 והסוף |
| ערך מוצפן שאפשר לכתוב אפשר להעתיק לשורה אחרת, ולכן מענקים לפי עמודה | הקובץ של תעודות הזהות, כותרת סעיף 3, וסעיפים 8 ו-11 |
| למה: הגיבוי מייצא כל עמודה עם service_role. Vault לא בסכימה public ולא נשלחת למסכים | הקובץ של תעודות הזהות, שורות 1-15 |
| חובה עותק של המפתח מחוץ למסד | הקובץ של תעודות הזהות, שורות 17-23, ו-הוראות הגיבוי של המערכת עם תעודות הזהות, "המפתח" |
| שתי שכבות הצפנה, ואף אחת לא מחליפה את השנייה | הוראות הגיבוי של המערכת עם תעודות הזהות, "שתי שכבות הצפנה" |
| בשחזור, המפתח חוזר ל-Vault לפני הקבצים של המבנה | הוראות הגיבוי של המערכת עם תעודות הזהות, "סדר השחזור", שלב 2 |
| העתקה של Vault לפרויקט חדש לא פותחת את הסודות, כי לכל פרויקט יש מפתח שורש משלו | המסמכים של Supabase, Vault |
| העותק של המפתח: קובץ במסמכים ודף מודפס. סודות, צינורות, Notepad, שיתוף מסך, `restore_test` | הסקיל backup-and-keep-alive |
| איך הערך המוצפן יוצא באקסל וב-SQL | `backup-and-keep-alive\assets\backup.mjs`, `cellValue` ו-`sqlLiteral` (ב-SQL נבדק ב-29.11.2026 על הדמו, בצורה ב. באקסל, מהקוד) |
| הבדיקה המהירה: אותה בקשה כמו הגיבוי, `select=*` עם service_role | `backup.mjs`, `fetchAllRows`. המפתח מ-`/api-keys`, כמו בסקיל backup-and-keep-alive, שלב 1, צעד 2 |
| `has_role()` ו-`is_allowed()`, והבדיקה במסד בתור כל אחת (`assets/check-access.sql`) | הסקיל permissions (אצל רות: `is_admin()` ו-`has_module_access()`) |
| סעיפים 2 ו-5 במדיניות הפרטיות | הסקיל legal-pages |
| יומן החשיפות: טבלה נפרדת, מי (מזהה ושם באותו רגע), מה, איזו שורה ומתי, בלי הערך. קריאה רק לתפקיד אחד, `revoke all` ואז `grant select` בלבד, ואף אחת לא מוסיפה, משנה או מוחקת | הקובץ שמוסיף יומן לתעודות הזהות, במערכת של לקוחה, סעיף 3 |
| הכתיבה ליומן רק מתוך הפונקציות במסד, דרך עוזר שאין לאף אחד הרשאה אליו | אותו קובץ, העוזר שכותב ביומן |
| `reveal` נרשם בתוך הפונקציה שחושפת, לפני שהערך יוצא. וגם שמירה ומחיקה | אותו קובץ, שלוש הפונקציות של תעודות הזהות |
| 24 חודשים: טריגר `after insert`, פעם אחת להוספה, מסוג `security definer`, שמוחק את מה שישן יותר | אותו קובץ, סעיף היומן, כמו הניקוי של יומן השגיאות שם |
| `revoke` ו-`grant` שוב אחרי כל `create or replace`, ו-`notify pgrst, 'reload schema'` בסוף | הכללים לקבצי מסד במערכת של לקוחה, והקובץ שסוגר פונקציות שנשארו פתוחות לכולן |
| טריגר מחיקה לא כותב שורה עם קשר לשורה שנמחקה (`23503`) | הכללים לקבצי מסד במערכת של לקוחה, "מחיקה" |
| מציאת הפונקציות לפי מה שהן עושות (`prosecdef` ו-`pgp_sym_*` בהגדרה) | לא במקורות |

## מה שונה מהמקורות

1. **שם המפתח:** `encrypted_fields_key`, אחד לכל המערכת. בכספת של רות: `it_password_key`, לטבלה אחת.
2. **יצירת המפתח:** בעוזר זמני עם נתיב קבוע, כמו במערכת של תעודות הזהות. בכספת של רות היא נוצרת ישירות בבלוק `do`.
3. **בדיקה שהמפתח קיים** בשתי הפונקציות, כמו במערכת של תעודות הזהות. בכספת של רות אין אותה, ומפתח חסר היה שומר ערך ריק בשקט.
4. **בדיקת התפקיד:** `has_role()` או `is_allowed()` מ-permissions, במקום `is_admin()` ו-`has_module_access()`. ושלוש בדיקות נפרדות מהתכנון: מי רואה את השורות (`<who_sees>`), מי שומרת וחושפת (`<who_reveals>`, בשתי הפונקציות), ומי מוחקת (`<who_deletes>`). בכספת של רות, בקובץ 32, אותה בדיקה לקריאה, למחיקה ולשתי הפונקציות. בקובץ 62 רשומה רגישה נעולה למנהלת, גם בכללים וגם בפונקציה שמפענחת.
5. **ערך בטבלה קיימת:** הכספת של רות היא טבלה חדשה וריקה. כאן מוסיפים עמודה מוצפנת, ומצפינים את הערכים הבדויים הקיימים בעוזרים זמניים שנמחקים באותה טרנזקציה. במערכת של תעודות הזהות זה נעשה בטריגר, והעמודה הגלויה נשארת ריקה עם בדיקה. כאן: הפונקציות של הכספת, והעמודה הגלויה יורדת.
6. **שני קבצים:** הוספה, ואחרי שהמסכים בייצור, הורדת הטקסט הגלוי וסגירת הכתיבה. כי המחשב והייצור עובדים מול אותו מסד. בין שני הקבצים, `<thing>_set` מוחקת את הטקסט הגלוי בשורה שהיא כותבת. בשלב ב, טקסט גלוי שנשאר קובע, ו-`<thing>_set` נבנית מחדש בלי העמודה שנמחקה. לא במקורות.
7. **סגירת הכתיבה הישירה:** בצורה א, `revoke insert, update` על הטבלה הקיימת, כמו המענקים בכספת. בצורה ג, מענקים לפי עמודה, כמו במערכת של תעודות הזהות. בצורה ב, `revoke all` מ-`anon` ומ-`authenticated` לפני המענקים של הכספת.
8. **`grant all ... to service_role` גם על טבלה קיימת,** כדי שהגיבוי ימשיך לראות אותה.
9. **העותק של המפתח:** Claude מעביר אותו בצינור ישר לקובץ במסמכים, היא מדפיסה, ונבדק שהקובץ זהה למפתח שב-Vault. אצל רות: `select` שמציג את הערך, ומנהל סיסמאות.
10. **הבדיקות:** מעבר להלוך וחזור של רות, גם סירוב לתפקיד אחר, למייל שלא ברשימה ולמי שלא נכנסה, המענקים, ניסיון להעתיק ערך מוצפן, תוכן הגיבוי, ושחזור לדוגמה. הבדיקות במסד רצות בקובץ הבדיקה של permissions, עם הטוקן, ולא ב-SQL Editor. שום ניסיון לא נשמר, ולכן אין שורת בדיקה למחוק, כמו אצל רות.
11. **השחזור:** Claude מחזיר את המפתח מהקובץ, והגיבוי הוא הגיבוי של הקורס, שבו אין את טבלאות הכניסה. אצל רות: היא מריצה את ה-SQL בעצמה, וקובץ הכניסות הוא חלק מהגיבוי.
12. **בלי חיפוש ובלי זיהוי כפילות בערך מוצפן, ובלי הסתרה חלקית** (כמו 678•••••). ערך כזה לא בסקיל, ורות תחליט. יומן חשיפות יש, ראו 22 עד 32.
13. **`vacuum full`** נשלח לבד, דרך הטוקן. אצל רות: מה-SQL Editor.
14. **המסכים:** הערך מוסתר, "הצגה" ו"הסתרה", ונשמר רק בזיכרון של המסך. בכספת של רות כתוב רק שהמסכים לא קוראים את העמודה המוצפנת.
15. **הבחירה מה להצפין:** הצעה לפי התכנון, וההחלטה שלה. רשימה חדשה שלא בתכנון נכנסת קודם לתכנון, באישור שלה. לא במקורות.
16. **הדפים המשפטיים:** בסעיף 5 שורה על ההצפנה, ומה כל תפקיד רואה נשאר נכון. בסעיף 2, סוג המידע של רשימה חדשה. דרך legal-pages. לא במקורות.
17. **החלפת מפתח:** אין, כמו בכספת של רות. הופיע המפתח בשיחה? רות מחליטה.
18. **התבנית של צורה ב:** קובץ אחד ומלא, כמו הכספת של רות, עם ההבדלים האלה:
    - **עמודה של הטבלה שהרשימה שייכת לה** (`<parent>_id`), שלא משתנה בעדכון. בקובץ 32 אין עמודה כזו. ב-62 יש `parent_id` לאותה טבלה, והוא כן משתנה בעדכון.
    - **כמה עמודות גלויות, לפי התכנון,** ופרמטר לכל אחת.
    - **בלי `updated_by`:** במערכות של הקורס אין טבלת משתמשות ב-public, וקשר ל-`auth.users` הוא עוד דבר לטפל בו בשחזור (הסקיל backup-and-keep-alive, שלב 2, צעד 6).
    - **`drop policy if exists`** לפני כל כלל, כדי שהרצה חוזרת לא תיכשל.
    - **`grant execute` רק ל-`authenticated`.** אצל רות גם ל-`service_role`. בלי כניסה אין תפקיד, והבדיקה בפונקציה מסרבת בכל מקרה.
19. **קוד הסירוב:** `raise exception ... using errcode = '42501'`, כמו השומר ב-permissions, כדי שהמסכים יזהו את הסירוב כמו כל סירוב של המסד. אצל רות `raise exception` רגיל, שמחזיר `P0001`. מפתח חסר נשאר שגיאה רגילה.
20. **הבדיקה של הגיבוי:** גם בדיקה מהירה בלי העלאה: אותה בקשה כמו הגיבוי, לקובץ זמני שנמחק מיד, ובדיקה שכל ערך מתחיל ב-`\xc30d` ושהטקסט הגלוי לא מופיע. אין `backup.yml` בריפו של המערכת? שואלים איפה הגיבוי רץ. אצל רות: הכותרת של 32 אומרת שהגיבוי מכיל רק ערכים מוצפנים, בלי בדיקה.
21. **מי שרואה את השורה רואה גם את העמודה המוצפנת.** כללי הגישה עובדים על שורות. בלי המפתח זה רצף תווים בלי משמעות, ולכן זה בכוונה, כמו בכספת של רות, שבה כל מי שרואה את הרשימה רואה גם את `secret_enc`. להסתיר את העמודה גם במענק לפי עמודה זו החלטה של רות, ולא ברירת מחדל.
22. **יומן חשיפות אחד לכל המערכת,** `encrypted_fields_log`, עם `table_name`. במערכת של תעודות הזהות היומן שייך לרשימה אחת.
23. **מי:** `user_id` בלי קשר ל-`auth.users`, ולידו המייל, השם והתפקיד באותו רגע, מרשימת המורשות. אצל רות: קשר לטבלת המשתמשות שלה, שמתאפס כשמשתמשת נמחקת, והשם. במערכות של הקורס אין טבלת משתמשות ב-public (ראו 18), ובלי קשר גם הבדיקות במסד וגם השחזור פשוטים יותר.
24. **איזו שורה:** `row_id` כטקסט, כי בכל טבלה המזהה מסוג אחר, ו-`row_label`, השורה במילים, רק מעמודות גלויות, מפונקציה `<t>_label` שאין לאף אחד הרשאה להריץ. כך המסך מראה "רחל ברגר, אתר" ולא מספר. אצל רות: רק המזהה של האדם.
25. **שלוש פעולות:** `reveal`, `set` ו-`delete`. אצל רות גם `bulk` ו-`import`, עם מספר הפריטים ומטרה, כי שם אפשר לחשוף רשימה שלמה ולייבא. בסקיל כל חשיפה היא של ערך אחד, בלחיצה על "הצגה".
26. **מחיקה:** `''` בשמירה של שורה קיימת נרשם כ-`delete` בתוך `<thing>_set`, כמו אצל רות, שם המחיקה היא חלק מפונקציית השמירה. **מחיקה של שורה שלמה** נרשמת בטריגר `after delete` מסוג `security definer`, כי בסקיל מוחקים שורה ישירות, לפי הכללים. אצל רות אין מחיקה כזו. הטריגר כותב רק טקסט, בלי קשר לשורה שנמחקה, כמו שהכללים שלה מחייבים (`23503`).
27. **מי קוראת את היומן:** `<who_reads_log>` מהתכנון, ובלי החלטה אחרת בעלת העסק (`has_role('owner')`). אצל רות: `is_admin()`.
28. **בדיקה ש-`volatile`, ושהמסך שולח `POST`:** לא במקורות. במערכת קיימת הפונקציה שחושפת אולי נכתבה כ-`stable`, ואז "הצגה" מהמסך נכשלת.
29. **מסך "יומן חשיפות"** לבעלת העסק, רק לקריאה: תאריך ושעה, מי, מה ואיזו שורה, בלי הערך ובלי מחיקה. לא במקורות.
30. **שלב נוסף למערכת שכבר יש בה שדות מוצפנים:** מוצאים את הפונקציות לפי מה שהן עושות, בונים אותן מחדש מההגדרה שלהן עם שורות הרישום בלבד, וההרשאות חוזרות כמו שנמצאו. בלי להצפין שוב ובלי לשנות שום דבר אחר. לא במקורות.
31. **הבדיקות של היומן:** בקובץ הבדיקה של permissions, מי קוראת את היומן ושאף אחת לא כותבת בו. ובבלוק משלו, שמתבטל בסוף, בשתי הרצות: הצגה, שמירה ומחיקה של השורה רושמות שורה אחת כל אחת, `''` נרשם כמחיקה, ואף שורה לא מכילה את הערך. שום דבר לא נשאר ביומן.
32. **מדיניות הפרטיות:** משפט אחד בסעיף 5, שכל הצגה נרשמת ומי רואה את הרישום. לא במקורות.
