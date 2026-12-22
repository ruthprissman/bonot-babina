# Claude API (Anthropic): מה הקוד שולח, ומה חוזר

**נבדק ב-22.12.2026** במסמכים הרשמיים של Anthropic. הקישורים לכל שורה מופיעים למטה, ב"מקורות". לפני בנייה, **Claude** קורא שוב את דף המודלים (סעיף 6), כי הוא משתנה הכי מהר.

הדף הזה בשביל Claude. לה לא מראים אותו.

---

## 1. הבקשה

```
POST https://api.anthropic.com/v1/messages
x-api-key: <המפתח, מהסוד ANTHROPIC_API_KEY בשרת>
anthropic-version: 2026-10-21
content-type: application/json
```

```json
{
  "model": "<מזהה המודל מ-config.ts>",
  "max_tokens": 4000,
  "system": "<ההנחיות>",
  "messages": [{ "role": "user", "content": "<הבקשה והנתונים>" }],
  "output_config": { "effort": "low" }
}
```

- **`anthropic-version: 2026-10-21`** היא הגרסה שהמסמכים ממליצים עליה היום. הגרסה הקודמת, `2023-06-01`, עדיין עובדת.
- **בגרסה 2026-10-21 אסור לשלוח `temperature`, `top_p` או `top_k`.** כל אחד מהם מחזיר 400, בכל מודל. התבנית לא שולחת אותם.
- **`thinking` לא נשלח בכלל.** במודלים של היום החשיבה פועלת כברירת מחדל, ובחלק מהם אי אפשר לכבות אותה: `{"type":"disabled"}` מחזיר 400. מי שמחליט כמה לחשוב הוא `output_config.effort`. לסיכום או לטיוטה, `low`.
- **החשיבה נספרת בתוך `max_tokens`.** תקרה נמוכה מדי, למשל 500, יכולה להיגמר לפני שנכתבה מילה אחת. לכן 4000, והאורך של התשובה נקבע בהנחיות ("עד 150 מילים"), ולא בתקרה.
- `system` יכול להיות מחרוזת, או רשימה של קטעי טקסט.

## 2. התשובה

```json
{
  "id": "msg_...",
  "type": "message",
  "role": "assistant",
  "model": "<המודל>",
  "content": [
    { "type": "thinking", "thinking": "", "signature": "..." },
    { "type": "text", "text": "<התשובה>" }
  ],
  "stop_reason": "end_turn",
  "usage": { "input_tokens": 812, "output_tokens": 240 }
}
```

- **`content` היא רשימה.** לפני הטקסט יכול להופיע קטע `thinking` (ריק כברירת מחדל). לוקחים **רק** את הקטעים עם `"type": "text"`, ומחברים אותם. לא `content[0].text`.
- **`stop_reason`:**

| הערך | מה עושים |
|---|---|
| `end_turn` | התשובה שלמה |
| `max_tokens` | נגמרה התקרה. יש טקסט? מחזירים אותו, ומסמנים "נחתך". אין טקסט? הודעת "לא התקבלה תשובה", ורישום ביומן השגיאות |
| `refusal` | המודל סירב. מגיע עם `stop_details`. הודעה: "העוזר לא יכול לענות על הבקשה הזו" |
| אחר (`stop_sequence`, `tool_use`, `pause_turn`) | לא אמור לקרות בתבנית (אין כלים ואין רצפי עצירה). מתייחסים כמו `end_turn` אם יש טקסט |

- **`usage.input_tokens` ו-`usage.output_tokens`** נרשמים ביומן הפעולות. בלי התוכן.
- בכל תשובה יש כותרת `request-id`. גם בתשובת שגיאה יש `request_id` בגוף. רושמים אותו ביומן השגיאות, כדי שאפשר יהיה לפנות לתמיכה.

## 3. שגיאות

גוף של שגיאה:

```json
{
  "type": "error",
  "error": { "type": "rate_limit_error", "message": "...", "details": { "error_code": "..." } },
  "request_id": "req_..."
}
```

**מסווגים לפי הסטטוס ו-`error.type` קודם.** את נוסח ההודעה בודקים רק כהתאמה משנית, כי הנוסח יכול להשתנות.

| סטטוס | `error.type` | מה זה | הסוג ב-`provider.ts` |
|---|---|---|---|
| 400 | `invalid_request_error` | בקשה לא תקינה: פרמטר אסור, מודל שלא קיים בשם הזה, וכו'. **גם כשהגיעו לתקרת ההוצאה שהיא הגדירה**: ההודעה מתחילה ב-"You have reached your specified API usage limits" (או "workspace API usage limits") | `credits` כשההודעה מדברת על usage limits או credit balance. אחרת `config` |
| 401 | `authentication_error` | המפתח לא תקין, או נמחק | `key` |
| 402 | `billing_error` | בעיה בתשלום או בחיוב | `credits` |
| 403 | `permission_error` | למפתח אין הרשאה למשאב | `key` |
| 404 | `not_found_error` | לא נמצא. למשל, מזהה מודל שגוי | `config` |
| 413 | `request_too_large` | הבקשה גדולה מדי | `too_long` |
| 429 | `rate_limit_error` | יותר מדי בקשות. **עם `error.details.error_code = "enforced_spend_limit_reached"`: החשבון הגיע לתקרה החודשית של הדרגה שלו**, ואין בתשובה `retry-after` | `credits` עם הקוד הזה. אחרת `busy` |
| 500 | `api_error` | תקלה אצל Anthropic | `busy` |
| 504 | `timeout_error` | הבקשה לקחה יותר מדי זמן | `timeout` |
| 529 | `overloaded_error` | עומס זמני אצל Anthropic | `busy` |

- 429 עם `error_code = "ramp_limit_exceeded"`: עלייה חדה מדי בשימוש. `busy`.
- **שגיאת "Your credit balance is too low to access the Anthropic API"** (400, כשנגמר הקרדיט ששילמה מראש): **לא מופיעה בדף השגיאות הרשמי** ב-22.12.2026. מופיעה רק במקורות לא רשמיים. לכן הסיווג תופס גם `credit balance` בנוסח, כהתאמה משנית, וההודעה הכללית בעברית מזכירה לבדוק קרדיט ותקרה.
- ניסיון חוזר: המסמכים ממליצים לפעול לפי הכותרות `x-should-retry` ו-`retry-after`. התבנית **לא** מנסה שוב לבד. הכפתור מציג "נסי שוב", והיא לוחצת. (כל ניסיון נספר במגבלה לשעה.)

## 4. קרדיט, תקרת הוצאה ומפתח, בחשבון (Console)

הצעדים נבדקו ב-21.12.2026 (נתיבי הלחיצות) וב-22.12.2026 (דף התקרות). שמות כפתורים יכולים להשתנות. נקרא אחרת? אומרים לה מה רואים במסך.

| מה | איפה |
|---|---|
| החשבון | platform.claude.com. **חשבון נפרד מהמנוי ב-claude.ai** |
| קרדיט | **Billing**, ואז **Buy credits**. התשלום מראש. פרטי הכרטיס רק היא מקלידה |
| תקרת הוצאה | **Spend limits** (בכתובת platform.claude.com/spending/spend-limits). ליד **Monthly spend limit**, הכפתור **Set limit** (או **Adjust limit** כשכבר יש תקרה) |
| מפתח | **API keys**, ואז **Create key**. נותנים שם. **המפתח מוצג פעם אחת בלבד** |

- **התקרה לא יכולה לעבור את התקרה של הדרגה.** ב-22.12.2026: Start 500 דולר בחודש, Build 1,000, Scale 200,000. ארגון חדש יכול להתחיל בדרגת Evaluation.
- **מה קורה כשמגיעים לתקרה שהיא קבעה:** הבקשות נעצרות ב-400 עם "You have reached your specified API usage limits" (סעיף 3), עד שהיא מעלה את התקרה או עד החודש הבא.
- **קרדיט חודשי מהמנוי:** במנוי Max יש קרדיט חודשי ל-API, ב-claude.ai, ב-**Settings**, **Billing**, **API credits**. הוא לא בשביל Claude Code, ופג בסוף כל חודש של המנוי. במנוי Pro אין. (נבדק ב-21.12.2026.)
- **אם המפתח דלף:** מוחקים אותו ב-**API keys**, ויוצרים חדש.
- **בדיקת המפתח בלי להדפיס:** אורך, ושהוא מתחיל ב-`sk-ant-`. (התחילית לא כתובה במסמכים שנבדקו. אם מתחיל אחרת, לא חוסמים: שואלים אותה אם העתיקה את המפתח מ-API keys.)

## 5. האם Anthropic מאמנת על המידע

"By default, we will not use your inputs or outputs from our commercial products to train our models", וה-API נמנה בין המוצרים המסחריים. החריגים: כשהיא שולחת משוב או דיווח באגים במפורש, או כשהיא בוחרת לאפשר. (privacy.claude.com, נקרא ב-22.12.2026.) זה מה שנכתב במדיניות הפרטיות שלה, ולא יותר.

## 6. המודלים: קוראים בזמן הבנייה, לא מהזיכרון

**Claude לא כותב מזהה מודל מהזיכרון.** בזמן הבנייה הוא פותח את הדף הרשמי `https://platform.claude.com/docs/en/about-claude/models/overview`, ובוחר משם. (`GET /v1/models` מחזיר את אותה רשימה, אבל דורש את המפתח, ו-Claude לא קורא את המפתח.)

מה היה בדף ב-22.12.2026, רק כדי להבין את הבחירה:

| מודל | מזהה | מהירות | מחיר לכל מיליון טוקנים, כניסה / יציאה |
|---|---|---|---|
| Claude Haiku 5.5 | `claude-haiku-5-5` | הכי מהיר | מ-0.10 / מ-0.50 דולר |
| Claude Sonnet 5.6 | `claude-sonnet-5-6` | מהיר | 2 / 10 דולר |
| Claude Opus 5.6 | `claude-opus-5-6` | בינוני | 4 / 20 דולר |
| Claude Fable 5.2 | `claude-fable-5-2` | | 8 / 40 דולר |

- **לסיכום קצר, לטיוטה, לתשובה מתוך הכרטיס:** המודל המהיר והזול שבדף (ב-22.12.2026, Haiku). הדף כותב עליו "For high-volume, latency-sensitive tasks", וממליץ על `effort: low` למשימות פשוטות וקצרות.
- **לטקסט חשוב, כמו מכתב ללקוחה בנושא רגיש:** המודל שהדף מתאר כשילוב הטוב של מהירות ויכולת (ב-22.12.2026, Sonnet: "Best combination of speed and intelligence").
- **המזהה נכתב במקום אחד בלבד:** `MODEL` ב-`supabase/functions/ai-assist/config.ts`.
- **`effort`** עובד בכל המודלים שבטבלה. בוחרים מודל ישן יותר, ו-400 מדבר על effort? מורידים את השורה.

---

## בדיקה אמיתית

ב-22.12.2026 נשלחה בקשה אמיתית אחת דרך `provider.ts`, כמו שהוא, עם המודל `claude-haiku-5-5`: חזרה תשובה תקינה בעברית, עם מספר הטוקנים. עם מפתח שגוי: 401 authentication_error, והסוג `key`.

## מקורות

| מה | מאיפה |
|---|---|
| הכתובת, הכותרות, הגוף, `content` כרשימה, `stop_reason`, `usage` | platform.claude.com/docs/en/api/messages/create, נקרא ב-22.12.2026 |
| `anthropic-version: 2026-10-21`, ו-400 על `temperature`, `top_p`, `top_k` | platform.claude.com/docs/en/api/versioning, נקרא ב-22.12.2026 |
| קודי השגיאה, צורת הגוף, `request_id`, 529, `x-should-retry` | platform.claude.com/docs/en/api/errors, נקרא ב-22.12.2026 |
| 400 בתקרה שהוגדרה, 429 עם `enforced_spend_limit_reached`, `ramp_limit_exceeded`, התקרות לפי דרגה | platform.claude.com/docs/en/api/rate-limits, נקרא ב-22.12.2026 |
| Monthly spend limit, Set limit, Adjust limit, platform.claude.com/spending/spend-limits | platform.claude.com/docs/en/api/rate-limits, נקרא ב-22.12.2026 |
| Billing, Buy credits, API keys, Create key, הקרדיט החודשי במנוי Max | נבדק ב-21.12.2026 |
| החשיבה בתוך `max_tokens`, `effort`, `thinking` שאי אפשר לכבות | platform.claude.com/docs/en/build-with-claude/effort ודף המודלים, נקרא ב-22.12.2026 |
| המודלים, המזהים, המחירים, התיאורים | platform.claude.com/docs/en/about-claude/models/overview, נקרא ב-22.12.2026 |
| בלי אימון על המידע כברירת מחדל | privacy.claude.com, "Is my data used for model training?", נקרא ב-22.12.2026 |
| "Your credit balance is too low" | **לא אומת במסמך רשמי.** רק מקורות לא רשמיים |
| התחילית `sk-ant-` | **לא אומתה במסמך רשמי** |
