# OpenRouter: מה הקוד שולח, ומה חוזר

**נבדק ב-22.12.2026** במסמכים הרשמיים של OpenRouter. הקישורים לכל שורה מופיעים למטה, ב"מקורות". לפני בנייה, **Claude** קורא שוב את רשימת המודלים (סעיף 6).

הדף הזה בשביל Claude. לה לא מראים אותו.

**OpenRouter** הוא חשבון אחד ומפתח אחד, שדרכם מגיעים למודלים של הרבה חברות: Anthropic, OpenAI (GPT), Google (Gemini) ועוד. לכן אין בסקיל דרך נפרדת ל-OpenAI או ל-Gemini: מי שרוצה GPT או Gemini, בוחרת OpenRouter, ומודל של החברה הזו.

---

## 1. הבקשה

```
POST https://openrouter.ai/api/v1/chat/completions
Authorization: Bearer <המפתח, מהסוד OPENROUTER_API_KEY בשרת>
Content-Type: application/json
X-OpenRouter-Title: <שם המערכת>      (רשות)
```

```json
{
  "model": "<מזהה המודל מ-config.ts, למשל anthropic/... או google/...>",
  "max_tokens": 4000,
  "messages": [
    { "role": "system", "content": "<ההנחיות>" },
    { "role": "user", "content": "<הבקשה והנתונים>" }
  ],
  "provider": { "data_collection": "deny" }
}
```

- **`provider.data_collection: "deny"`**: "use only providers which do not collect user data". ברירת המחדל היא `allow`: "allow providers which store user data non-transiently and may train on it". לכן `deny` נשלח בכל בקשה, ולא תלוי בהגדרה בחשבון.
- `X-OpenRouter-Title` (גם `X-Title` מתקבל) ו-`HTTP-Referer` הם רשות, רק כדי שהמערכת תופיע בשמה ברשימות של OpenRouter. התבנית שולחת רק את השם.
- **לא שולחים `temperature`.** לא כל מודל תומך בו. ועם `require_parameters: true`, פרמטר שהמודל לא תומך בו מחזיר שגיאה. התבנית לא שולחת אף אחד מהם.
- **לא שולחים `reasoning`.** מה הוא עושה במודל שאין לו חשיבה, לא כתוב במסמכים. במודל עם חשיבה, טוקנים של חשיבה נספרים בתוך `max_tokens` ומחויבים כיציאה. לכן 4000, והאורך נקבע בהנחיות.
- `usage: {include: true}` כבר לא נחוץ: הספירה חוזרת בכל תשובה.

## 2. התשובה

```json
{
  "id": "gen-...",
  "model": "<המודל>",
  "choices": [
    {
      "finish_reason": "stop",
      "native_finish_reason": "...",
      "message": { "role": "assistant", "content": "<התשובה>" }
    }
  ],
  "usage": { "prompt_tokens": 812, "completion_tokens": 240, "total_tokens": 1052, "cost": 0.0003 }
}
```

- הטקסט ב-`choices[0].message.content`.
- **`finish_reason`:**

| הערך | מה עושים |
|---|---|
| `stop` | התשובה שלמה |
| `length` | נגמרה התקרה. יש טקסט? מחזירים, ומסמנים "נחתך". אין? "לא התקבלה תשובה", ויומן השגיאות |
| `content_filter` | הספק חסם. "העוזר לא יכול לענות על הבקשה הזו" |
| `error` | שגיאה באמצע. אם יש `choices[0].error`, מסווגים לפיה |
| `tool_calls` | לא אמור לקרות (אין כלים). מתייחסים כמו `stop` אם יש טקסט |

- **`usage.prompt_tokens` ו-`usage.completion_tokens`** נרשמים ביומן הפעולות. בלי התוכן.

## 3. שגיאות

גוף של שגיאה:

```json
{ "error": { "code": 402, "message": "...", "metadata": { } } }
```

- **שגיאה יכולה להגיע גם בתשובה עם סטטוס 200**: גוף עם `error` ובלי `choices`. לכן בודקים `error` בגוף **תמיד**, ולא רק כשהסטטוס נכשל. ובתוך `choices[0]` יכול להופיע `error` משלו.
- מסווגים לפי `error.code` (ואם אין, לפי סטטוס ה-HTTP):

| קוד | מה זה | הסוג ב-`provider.ts` |
|---|---|---|
| 400 | בקשה לא תקינה | `config` |
| 401 | המפתח לא תקין, או מבוטל | `key` |
| 402 | **אין מספיק קרדיט**, בחשבון או במפתח. "not a wait-and-retry case" | `credits` |
| 403 | חסום. **כשיש `error.metadata.limit_source`: נגמרה התקרה** (של המפתח, של סביבת העבודה, או של מגבלה שהוגדרה). אחרת: הקלט סומן בבדיקת התוכן | `credits` עם `limit_source`. אחרת `refused` |
| 404 | לא נמצא, למשל מזהה מודל שגוי | `config` |
| 408 | הבקשה לקחה יותר מדי זמן | `timeout` |
| 429 | יותר מדי בקשות | `busy` |
| 502 | המודל לא זמין, או החזיר תשובה לא תקינה | `busy` |
| 503 | **אין ספק שעומד בדרישות**, למשל אף ספק של המודל הזה לא עומד ב-`data_collection: "deny"` | `config` |

- 503 שחוזר: המודל שנבחר לא זמין בלי שמירת מידע. **Claude** בוחר מודל אחר (סעיף 6), ולא מוריד את `deny`.

## 4. קרדיט, תקרה למפתח, ומפתח

שמות הכפתורים **לא אומתו במסך** ב-22.12.2026, רק לפי המסמכים. נקרא אחרת? אומרים לה מה רואים במסך.

| מה | איפה |
|---|---|
| החשבון | openrouter.ai, **Sign in** |
| קרדיט | בדף **Credits**, בכתובת openrouter.ai/settings/credits. משלמים מראש בכרטיס (גם AliPay ו-USDC). פרטי הכרטיס רק היא מקלידה |
| מפתח, עם תקרה | בדף **Keys**, בכתובת openrouter.ai/settings/keys. יוצרים מפתח, נותנים שם, וקובעים לו **תקרת קרדיט** (Key limit) |

- **התקרה של המפתח:** סכום בדולרים שהמפתח לא יעבור. אפשר שתתאפס כל יום, כל שבוע או כל חודש. בלי איפוס, היא לכל החיים של המפתח. OpenRouter ממליצים לקבוע תקרה לכל מפתח.
- **עמלה על קנייה בכרטיס:** 5.5%, ולפחות 0.80 דולר. למשל, קרדיט של 5 דולר עולה 5.80. קרדיט יכול לפוג אחרי שנה. (ב-22.12.2026.)
- **המפתח מוצג פעם אחת בלבד.** הוא מתחיל ב-`sk-or-v1-`, ואחריו 64 תווים של 0-9 ו-a-f.
- **אם המפתח דלף:** מוחקים אותו בדף **Keys**, ויוצרים חדש.
- **בדיקה של התקרה בלי המסך:** `GET https://openrouter.ai/api/v1/key` עם המפתח מחזיר `limit`, `limit_remaining`, `usage`. (רק אם צריך. Claude לא קורא את המפתח, ולכן הבדיקה הרגילה היא מה שהיא רואה במסך.)

## 5. פרטיות: ספקים שלא שומרים ולא מאמנים

שתי שכבות, ושתיהן נבנות:

1. **בכל בקשה, בקוד:** `provider: { "data_collection": "deny" }` (סעיף 1). זה מה שקובע, גם אם מישהו ישנה הגדרה בחשבון.
2. **בחשבון:** בדף ההגדרות של הפרטיות (openrouter.ai/settings/privacy) יש מתג לספקים שמשתמשים במידע לאימון. לפי השאלות הנפוצות של OpenRouter, כשהמתג כבוי, לא מנתבים לספקים כאלה. היא מוודאת שהוא כבוי.

- יש גם `zdr: true`, שמגביל לספקים עם Zero Data Retention. מחמיר יותר, ופחות מודלים זמינים. לא בתבנית. אם היא מבקשת, מוסיפים `"zdr": true` בתוך `provider`, ובודקים שהמודל עדיין עונה.

## 6. המודלים: קוראים בזמן הבנייה, לא מהזיכרון

**Claude לא כותב מזהה מודל מהזיכרון.** בזמן הבנייה הוא קורא את הרשימה הציבורית (בלי מפתח):

```
GET https://openrouter.ai/api/v1/models
```

לכל מודל: `id` (למשל `anthropic/...`, `google/...`, `openai/...`), `name`, ו-`pricing.prompt` ו-`pricing.completion`, **כמחרוזות, בדולרים לטוקן אחד**. `"0"` = חינם. `"-1"` = נתב שהמחיר שלו משתנה.

- **לסיכום קצר, לטיוטה:** מודל מהיר וזול, של חברה מוכרת. לא מודל חינמי (`:free`): הספקים שלהם בדרך כלל שומרים מידע, ועם `deny` הם לא יענו.
- **לטקסט חשוב:** מודל חזק יותר של אותה חברה.
- **רוצה דווקא GPT או Gemini?** בוחרים מודל שה-`id` שלו מתחיל ב-`openai/` או ב-`google/`.
- **המזהה נכתב במקום אחד בלבד:** `MODEL` ב-`supabase/functions/ai-assist/config.ts`.
- **אחרי הבחירה:** בבדיקה הראשונה מהמסך רואים שהמודל עונה עם `deny`. 503 (סעיף 3)? בוחרים אחר.

---

## בדיקה אמיתית

ב-22.12.2026 נשלחה בקשה אמיתית אחת דרך `provider.ts`, כמו שהוא, עם המודל `anthropic/claude-haiku-5.5`: חזרה תשובה תקינה בעברית, עם מספר הטוקנים. עם מפתח שגוי: 401, והסוג `key`.

## מקורות

| מה | מאיפה |
|---|---|
| הכתובת, `Authorization: Bearer`, הגוף, `choices[0].message.content`, `finish_reason`, `native_finish_reason` | openrouter.ai/docs/api-reference/overview, נקרא ב-22.12.2026 |
| `X-OpenRouter-Title`, `X-Title`, `HTTP-Referer` | openrouter.ai/docs/api-reference/overview, נקרא ב-22.12.2026 |
| `usage` שחוזר תמיד, `cost`, `reasoning_tokens`, ו-`usage.include` שכבר לא נחוץ | openrouter.ai/docs/use-cases/usage-accounting, נקרא ב-22.12.2026 |
| קודי השגיאה, 402 "not a wait-and-retry case", 403 עם `limit_source`, שגיאה בתוך 200 | openrouter.ai/docs/api-reference/errors, נקרא ב-22.12.2026 |
| `provider.data_collection`, `zdr`, `require_parameters`, ו-503 כשאין ספק מתאים | openrouter.ai/docs/features/provider-routing, נקרא ב-22.12.2026 |
| מתג האימון בהגדרות הפרטיות, ושלא מנתבים לספקים כאלה כשהוא כבוי | openrouter.ai/docs/faq, נקרא ב-22.12.2026 |
| מפתחות: שם, תקרת קרדיט, איפוס יומי/שבועי/חודשי, מוצג פעם אחת, המלצה לתקרה לכל מפתח, `GET /api/v1/key` | openrouter.ai/docs/guides/overview/auth/api-keys ו-openrouter.ai/docs/api-reference/limits, נקרא ב-22.12.2026 |
| קרדיט: הדף Credits, אמצעי התשלום, עמלה 5.5% ולפחות 0.80 דולר, פג אחרי שנה | openrouter.ai/docs/faq, נקרא ב-22.12.2026 |
| `reasoning`, וטוקנים של חשיבה בתוך `max_tokens` | openrouter.ai/docs/use-cases/reasoning-tokens, נקרא ב-22.12.2026 |
| רשימת המודלים, `pricing` כמחרוזת לטוקן, `"0"` ו-`"-1"` | openrouter.ai/docs/api-reference/list-available-models, נקרא ב-22.12.2026 |
| התחילית `sk-or-v1-` ו-64 תווים | הדוגמה במסמכים של OpenRouter |
| שמות הכפתורים בדפים Credits ו-Keys | **לא אומתו במסך** |
| ספקים של מודלים חינמיים שומרים מידע | **לא אומת כעובדה כללית.** לכן הבדיקה בפועל: 503 עם `deny` |
