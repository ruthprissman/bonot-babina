# OpenAI API (GPT): מה הקוד שולח, ומה חוזר

**נבדק ב-22.12.2026** במסמכים הרשמיים של OpenAI. הקישורים לכל שורה מופיעים למטה, ב"מקורות". לפני בנייה, **Claude** קורא שוב את דף המודלים (סעיף 7), כי הוא משתנה הכי מהר.

הדף הזה בשביל Claude. לה לא מראים אותו.

---

## 1. איזו כתובת: Responses API, ולא Chat Completions

"While Chat Completions remains supported, Responses is recommended for all new projects." לכן התבנית שולחת ל-Responses API. Chat Completions לא בוטל, אבל זו לא ההמלצה לפרויקט חדש, והדוגמאות בדפים של OpenAI ליצירת טקסט כתובות ב-Responses.

## 2. הבקשה

```
POST https://api.openai.com/v1/responses
Authorization: Bearer <המפתח, מהסוד OPENAI_API_KEY בשרת>
Content-Type: application/json
```

```json
{
  "model": "<מזהה המודל מ-config.ts>",
  "instructions": "<ההנחיות>",
  "input": "<הבקשה והנתונים>",
  "max_output_tokens": 4000,
  "reasoning": { "effort": "low" },
  "store": false
}
```

- **`instructions`**: ההנחיות לבקשה אחת. הן גוברות על מה שכתוב ב-`input`. (לשיחה של כמה תורות ממליצים על הודעת developer. כאן יש תור אחד.)
- **`input`**: מחרוזת. אפשר גם רשימה, ולא צריך כאן.
- **`max_output_tokens`**: התקרה **כוללת את טוקני החשיבה**, והם מחויבים כטוקני יציאה. נגמרה התקרה? `status: "incomplete"`, וייתכן שאין טקסט בכלל (סעיף 3). OpenAI ממליצים להשאיר לפחות 25,000 טוקנים "when you start experimenting". כאן 4000, כי המשימה קצרה וב-`effort: "low"`. חוזרת "לא התקבלה תשובה" שוב ושוב? מעלים את `MAX_OUTPUT_TOKENS`, ולא את `maxWords`.
- **`reasoning.effort`**: הערכים יכולים לכלול `none`, `minimal`, `low`, `medium`, `high`, `xhigh`, `max`, לפי המודל. ברירת המחדל `medium`. בדף המודלים, כל ארבעת המודלים הראשיים מקבלים `low`.
- **`store: false`**: ב-Responses API התשובות **נשמרות כברירת מחדל**, לפחות 30 יום. `false` = לא לשמור. אין לנו שיחה להמשיך, אז אין צורך.
- **לא שולחים `temperature` ו-`top_p`.** בחלק מהמודלים, עם `reasoning.effort`, הדף אומר "remove both sampling fields".
- כותרות `OpenAI-Organization` ו-`OpenAI-Project` רק למי שחברה בכמה ארגונים. מפתח של פרויקט לא צריך אותן.

## 3. התשובה

```json
{
  "id": "resp_...",
  "object": "response",
  "status": "completed",
  "model": "<המודל>",
  "error": null,
  "incomplete_details": null,
  "output": [
    { "type": "reasoning", "summary": [] },
    {
      "type": "message",
      "role": "assistant",
      "content": [{ "type": "output_text", "text": "<התשובה>" }]
    }
  ],
  "usage": {
    "input_tokens": 812,
    "output_tokens": 240,
    "total_tokens": 1052,
    "output_tokens_details": { "reasoning_tokens": 96 }
  }
}
```

- **הטקסט ברשימה `output`**, בפריטים מסוג `message`, בחלקים מסוג `output_text`. לפניהם יכול להופיע פריט `reasoning`. "It is not safe to assume that the model's text output is present at output[0].content[0].text." לכן הקוד עובר על כל הרשימה. (`output_text` הוא קיצור של החבילות של OpenAI, ולא חלק מהתשובה עצמה.)
- **חלק מסוג `refusal`** בתוך `message`: המודל סירב. אין טקסט? "העוזר לא יכול לענות על הבקשה הזו".
- **`status: "incomplete"`**, עם `incomplete_details.reason`:

| הסיבה | מה עושים |
|---|---|
| `max_output_tokens` | יש טקסט? מחזירים, ומסמנים "נחתך". אין? "לא התקבלה תשובה", ויומן השגיאות |
| `content_filter` | אין טקסט? "העוזר לא יכול לענות על הבקשה הזו". יש? מחזירים, ומסמנים "נחתך" |
| אחרות (`max_messages`, `steered`, `reasoning_deadline_exceeded`) | אותו דבר: יש טקסט, "נחתך". אין, "לא התקבלה תשובה" |

- **`status: "failed"`** מגיע עם `error` משלו. מסווגים לפי `error.code` שבו (סעיף 4).
- **`usage.input_tokens` ו-`usage.output_tokens`** נרשמים ביומן הפעולות. בלי התוכן.
- **הכותרת `x-request-id`**: "Unique identifier for this API request (used in troubleshooting)". רושמים אותה ביומן השגיאות.

## 4. שגיאות

גוף של שגיאה: `error.message`, `error.type`, `error.code`, `error.param` (`code` ו-`param` יכולים להיות ריקים).

**ההבדל החשוב: ב-OpenAI גם "נגמר הקרדיט" וגם "יותר מדי בקשות" הם 429.** מבדילים לפי `error.code`:

| סטטוס | `error.code` | מה זה | הסוג ב-`provider.ts` |
|---|---|---|---|
| 429 | `credit_balance_exhausted` | נגמר הקרדיט ששילמו מראש | `credits` |
| 429 | `project_spend_limit_exceeded` | הפרויקט הגיע לתקרה שהוגדרה | `credits` |
| 429 | `organization_spend_limit_exceeded` | הארגון הגיע לתקרה החודשית | `credits` |
| 429 | `api_key_spend_limit_exceeded` | המפתח הגיע לתקרה החודשית שלו | `credits` |
| 429 | `organization_usage_limit_exceeded` | הארגון הגיע למגבלה ש-OpenAI קבעה לדרגה שלו | `credits` |
| 429 | `error.type = "insufficient_quota"` | "can still be `insufficient_quota`" בשגיאות חיוב | `credits` |
| 429 | אחר (למשל `rate_limit_error`, `slow_down`) | יותר מדי בקשות, או עלייה מהירה מדי | `busy` |
| 400 | | בקשה לא תקינה. בודקים `error.code` ו-`error.param` | `config` |
| 401 | | מפתח לא נכון, לא חברה בארגון, או כתובת IP שלא ברשימה | `key` |
| 403 | | מדינה או אזור שלא נתמכים | `key` |
| 404 | למשל `model_not_found` | מזהה מודל שגוי, או מודל שלא זמין בחשבון | `config` |
| 500 | | תקלה אצל OpenAI | `busy` |
| 503 | `server_is_overloaded` | עומס זמני | `busy` |

- 403 מסווג כ-`key` (ההודעה: "המפתח לא תקין, בעלת המערכת צריכה לבדוק אותו"). ביומן השגיאות כתוב מה בדיוק.
- התבנית **לא** מנסה שוב לבד. גם המסמכים אומרים לעצור כשחוזר `x-should-retry: false`.

## 5. חשבון, קרדיט, תקרה ומפתח (platform.openai.com)

שמות הכפתורים לפי המסמכים ומרכז העזרה ב-22.12.2026. נקרא אחרת? אומרים לה מה רואים במסך.

| מה | איפה |
|---|---|
| החשבון | platform.openai.com. **נפרד מהמנוי ל-ChatGPT.** ליצירת מפתח צריך אימות במספר טלפון נייד נתמך |
| קרדיט | בדף **API billing overview**, **Add payment details**, ואז הסכום הראשון: **לפחות 5 דולר**, וברירת המחדל 10 |
| טעינה אוטומטית | **Use auto-reload** **דלוק כברירת מחדל** בזמן ההגדרה. מכבים אותו לפני האישור. (אם נשאר דלוק: סף, סכום, ותקרה חודשית לטעינות) |
| תקרת הוצאה לפרויקט | **Project settings**, ואז **Limits**. באזור Spend: **Edit spend limit**, סכום ב-**Monthly spend limit**, ו**להדליק Enforce a hard limit**. בלי המתג הזה התקרה רק מתריעה, ולא עוצרת |
| מפתח | בפרויקט, **API Keys**, ואז **Create new secret key**. ההרשאות: All (ברירת המחדל), Restricted או Read Only |
| תקרה למפתח (רשות) | כשיוצרים מפתח, או אחר כך בעריכה שלו: **Monthly spend limit**, ואז **Set hard limit**. מתאפסת כל חודש קלנדרי |

- **מגיעים לתקרה:** 429 עם `project_spend_limit_exceeded` (או `api_key_spend_limit_exceeded`). "Enforcement is not instantaneous": ההוצאה יכולה לעבור מעט את התקרה. בלי שינוי, התקרה מתאפסת במחזור החודשי הבא.
- **קרדיט שנקנה פג אחרי שנה,** ולא מוחזר, חוץ ממקרים חריגים.
- **אם המפתח דלף, או אבד:** מוחקים אותו ב-**API Keys**, ויוצרים חדש.
- **בדיקת המפתח בלי להדפיס:** רק אורך. התחילית לא כתובה במסמכים שנבדקו. (בדרך כלל `sk-`. מתחיל אחרת? לא עוצרים: שואלים אותה אם העתיקה מ-**API Keys**.)

## 6. קרדיט מתנה מהמנוי ל-ChatGPT

- **מי מקבלת:** ChatGPT Pro (בכל הדרגות) ו-ChatGPT Business. **Plus, Go ו-Free לא.** גם לא תקופת ניסיון או מנוי מתנה, ולא Enterprise.
- **כמה:** לפי הדרגה של המנוי. (כשצריך מספר, Claude בודק בדף, ואומר בדולרים, עם התאריך.)
- **התנאים:** מנוי פעיל ששולם, בן 7 ימים לפחות. היא הבעלים גם של המנוי וגם של הארגון ב-platform.openai.com. **אותו מייל בשניהם.**
- **איך מקבלים, ב-ChatGPT:** נכנסים עם החשבון של המנוי, **Settings**, **Billing**, מוצאים את ההטבה של API credits, בוחרים את הארגון ב-API שיקבל את הקרדיט, ומאשרים.
- **או ב-platform.openai.com:** נכנסים עם אותו מייל, בוחרים את הארגון, **Billing**, מוצאים את ההטבה, בוחרים את המנוי, ומאשרים.
- **פג בסוף כל מחזור חיוב,** ולא עובר לחודש הבא. רק ל-API. לא ל-Codex עם מפתח, ולא מגדיל את המגבלות של ChatGPT.
- **גם עם קרדיט מתנה קובעים תקרה** (סעיף 5).

## 7. האם OpenAI מאמנת על המידע, וכמה זמן שומרים

- "data sent to the OpenAI API is not used to train or improve OpenAI models", מאז 1 במרץ 2023, אלא אם בוחרים במפורש לשתף.
- רישומים לבדיקת שימוש לרעה: "retained for up to 30 days", אלא אם החוק מחייב יותר.
- Responses API שומר את התשובות 30 יום כברירת מחדל, או כש-`store: true`. התבנית שולחת `store: false`.
- Zero Data Retention: רק באישור מראש של OpenAI, דרך המכירות. לא בתבנית.

## 8. המודלים: קוראים בזמן הבנייה, לא מהזיכרון

**Claude לא כותב מזהה מודל מהזיכרון.** בזמן הבנייה הוא פותח את `https://developers.openai.com/api/docs/models`, ובוחר משם.

מה היה בדף ב-22.12.2026, רק כדי להבין את הבחירה:

| מודל | מזהה | התיאור בדף | מחיר לכל מיליון טוקנים, כניסה / יציאה |
|---|---|---|---|
| GPT-6 Luna | `gpt-6-luna` | "Our most efficient model for focused, high-volume tasks." | 0.10 / 0.50 דולר |
| GPT-6.1 Terra | `gpt-6.1-terra` | "A fast, efficient model for visual reasoning, precise computer use, and clear, natural writing." | 1 / 5 דולר |
| GPT-6.2 Sol | `gpt-6.2-sol` | "Our go-to model for everyday work" | 2 / 10 דולר |
| GPT-6.3 Astra | `gpt-6.3-astra` | "Our flagship model for your hardest projects" | 8 / 40 דולר |

- **לסיכום קצר, לטיוטה:** המודל היעיל והזול שבדף (ב-22.12.2026, Luna).
- **לטקסט חשוב, בכתיבה טבעית:** אחד המודלים באמצע (ב-22.12.2026, Terra או Sol).
- הדף ממליץ על הדגל "If you're not sure where to start". לטיוטה קצרה זה יקר בלי צורך.
- כל ארבעת המודלים זמינים ב-Responses API, ומקבלים `effort: "low"`.
- **המזהה נכתב במקום אחד בלבד:** `MODEL` ב-`supabase/functions/ai-assist/config.ts`.

---

## בדיקה אמיתית

ב-22.12.2026 נשלחה בקשה אמיתית אחת דרך `provider.ts`, כמו שהוא, עם המודל `gpt-5.4-mini`: חזרה תשובה תקינה בעברית, עם מספר הטוקנים. עם מפתח שגוי: 401 invalid_api_key (ההודעה של OpenAI מצטטת חלק מהמפתח, ולכן `hideKeys` מסתיר אותו), והסוג `key`.

## מקורות

| מה | מאיפה |
|---|---|
| Responses מומלץ לכל פרויקט חדש, Chat Completions עדיין נתמך, `store` שומר כברירת מחדל, 30 יום | developers.openai.com/api/docs/guides/migrate-to-responses, נקרא ב-22.12.2026 |
| הבקשה הבסיסית, `instructions` ו-`input`, הטקסט ב-`output`, "not safe to assume ... output[0]" | developers.openai.com/api/docs/guides/text, נקרא ב-22.12.2026 |
| ערכי `reasoning.effort` וברירת המחדל, טוקני החשיבה בתוך `max_output_tokens`, `incomplete` ו-`max_output_tokens`, שדות `usage`, 25,000 טוקנים, ו-"remove both sampling fields" | developers.openai.com/api/docs/guides/reasoning, נקרא ב-22.12.2026 |
| `incomplete_details.reason` (max_output_tokens, content_filter ועוד), שדות `error`, `output_text` ו-`refusal` בתוך `message` | developers.openai.com/api/reference/resources/responses, נקרא ב-22.12.2026 |
| `Authorization: Bearer`, `OpenAI-Organization`, `OpenAI-Project`, `x-request-id`, המפתח סוד ולא בדפדפן | developers.openai.com/api/reference/overview, נקרא ב-22.12.2026 |
| קודי השגיאה, כל ה-429, `insufficient_quota`, 503 `server_is_overloaded`, `x-should-retry` | developers.openai.com/api/docs/guides/error-codes, נקרא ב-22.12.2026 |
| Project settings, Limits, Edit spend limit, Enforce a hard limit, תקרה למפתח, 429 בתקרה, לא מיידי | developers.openai.com/api/docs/guides/spend-limits, נקרא ב-22.12.2026 |
| API Keys, Create new secret key, ההרשאות, תקרה למפתח שמתאפסת כל חודש קלנדרי | help.openai.com, Managing projects in the API platform, נקרא ב-22.12.2026 |
| API billing overview, Add payment details, לפחות 5 דולר וברירת מחדל 10, Use auto-reload דלוק כברירת מחדל, פג אחרי שנה | help.openai.com, Setting up and managing prepaid API billing, נקרא ב-22.12.2026 |
| אימות בטלפון נייד לפני מפתח, ו-`OPENAI_API_KEY` | developers.openai.com/api/docs/quickstart, נקרא ב-22.12.2026 |
| קרדיט מתנה: Pro ו-Business כן, Plus, Go ו-Free לא, התנאים, איך מקבלים, פג בסוף המחזור, לא ל-Codex | developers.openai.com/api/docs/guides/chatgpt-api-credits, נקרא ב-22.12.2026 |
| בלי אימון כברירת מחדל מאז 1.3.2023, 30 יום לבדיקת שימוש לרעה, ZDR באישור | developers.openai.com/api/docs/guides/your-data, נקרא ב-22.12.2026 |
| המודלים, המזהים, התיאורים, המחירים, Responses ו-`low` בכולם | developers.openai.com/api/docs/models, נקרא ב-22.12.2026 |

## לא אומת

- **התחילית של המפתח** (`sk-`, `sk-proj-`): לא כתובה במסמכים שנבדקו. הבדיקה רק באורך, ושאלה אם מתחיל אחרת.
- **שמפתח רגיל מוצג פעם אחת בלבד:** כתוב רק על מפתחות של service account. המסמכים אומרים: אבד? יוצרים חדש. לכן אומרים לה להעתיק מיד.
- **השם המדויק של כפתור ההטבה** (API credits) ב-ChatGPT וב-Billing: המסמך מתאר "find the API credits benefit and start the claim flow", בלי שם של כפתור.
- **אם הקרדיט מתנה נצרך לפני הקרדיט שנקנה:** לא כתוב.
- **ש-`effort: "low"` מתקבל בכל מודל:** רק ארבעת המודלים הראשיים בדף. מודל אחר? בודקים בדף שלו.
- **תשובה בלי אף אחד מהשדות האלה** (למשל `status` חדש): הקוד מחזיר טקסט אם יש, ואחרת "לא התקבלה תשובה".
