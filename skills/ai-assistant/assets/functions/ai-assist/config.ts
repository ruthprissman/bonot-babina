// יעד: supabase/functions/ai-assist/config.ts
//
// המקום היחיד שבו כתוב איזה ספק, איזה מודל, כמה מותר, ואיזה מידע נשלח.
// תבנית מהקורס. Claude ממלא רק את מה שמסומן "למלא", לפי מה שהיא בחרה.
//
// ⚠️ את MODEL לא כותבים מהזיכרון. Claude קורא את הרשימה הרשמית בזמן הבנייה:
//    Claude API: https://platform.claude.com/docs/en/about-claude/models/overview
//    OpenAI:     https://developers.openai.com/api/docs/models
//    OpenRouter: https://openrouter.ai/api/v1/models
// ⚠️ בעמודות (columns) רק מה שבאמת צריך למשימה. אף פעם לא עמודה מוצפנת (שמסתיימת ב-_enc),
//    לא עמודה בעיגולים (שנסגרה בהרשאות עמודה), לא סיסמה, לא מספר זהות ולא פרטי תשלום.
//    הפונקציה בודקת את זה בעצמה בכל קריאה (FORBIDDEN_COLUMN), ונעצרת לפני ששולחים משהו.

import type { Effort, Provider } from './provider.ts'

// ---- למלא ----------------------------------------------------------------------------
export const PROVIDER: Provider = 'anthropic' // 'anthropic' = Claude ישירות, 'openai' = GPT ישירות, 'openrouter' = OpenRouter
export const MODEL = '<MODEL_ID>' // למלא מהרשימה הרשמית. לא מולא? הפונקציה לא עונה, ולא יוצא כסף
export const APP_NAME = '<system name in English>' // רק ב-OpenRouter: השם שיופיע שם. אותיות לטיניות בלבד
// --------------------------------------------------------------------------------------

/** הסוד בשרת, לפי הספק. */
export const API_KEY_SECRET =
  PROVIDER === 'anthropic' ? 'ANTHROPIC_API_KEY' : PROVIDER === 'openai' ? 'OPENAI_API_KEY' : 'OPENROUTER_API_KEY'

/** כמה בקשות בשעה לכל משתמשת. כל ניסיון נספר, גם אם נכשל. */
export const PER_USER_PER_HOUR = 20

/** התקרה של הטוקנים שחוזרים. גבוהה בכוונה: החשיבה של המודל נספרת בתוכה. האורך נקבע ב-maxWords. */
export const MAX_OUTPUT_TOKENS = 4000

/** כמה לחשוב (ב-Claude API וב-OpenAI). לסיכום ולטיוטה: 'low'. */
export const EFFORT: Effort = 'low'

/** אחרי כמה זמן מוותרים. */
export const TIMEOUT_MS = 30_000

/** תקרות לגודל של מה שנשלח. */
export const MAX_INPUT_CHARS = 12_000 // כל המידע יחד
export const MAX_FIELD_CHARS = 2_000 // שדה אחד
export const MAX_NOTE_CHARS = 500 // מה שהיא כותבת בתיבה, כשיש תיבה

/** יש במערכת log_event (הסקיל logs-and-errors)? true = כל שימוש נרשם ביומן הפעולות. */
export const LOG_TO_SYSTEM_LOGS = true // למלא: false אם אין log_event

/**
 * עמודות שאף פעם לא נשלחות, גם אם מישהו הוסיף אותן בטעות לרשימה.
 * עמודה מוצפנת, סיסמה, טוקן, מפתח, מספר זהות, פרטי בנק וכרטיס.
 */
export const FORBIDDEN_COLUMN =
  /(_enc$|password|passwd|secret|token|api_?key|id_number|national_id|teudat|passport|iban|bank_account|account_number|card_number|credit_card|cvv)/i

// ---- המשימות ---------------------------------------------------------------------------

export type Section = {
  /** הכותרת שהמודל רואה, למשל 'תיעוד שיחות'. */
  title: string
  table: string
  /** העמודה שמחברת לשורה הראשית, למשל 'client_id'. */
  key: string
  /** עמודה ← השם שהמודל רואה. רק מה שצריך. */
  columns: Record<string, string>
  /** הסדר: החדש קודם. */
  orderBy?: string
  /** כמה שורות לכל היותר. */
  limit: number
}

export type Task = {
  /** השם במסך וביומן, למשל 'סיכום כרטיס לקוחה'. */
  label: string
  /** התפקידים שמותר להם (כמו ב-has_role). */
  roles: readonly string[]
  /** מה לכתוב, בעברית. נשלח למודל כמו שהוא. */
  instructions: string
  /** אורך מרבי, במילים. */
  maxWords: number
  /** יש תיבה שבה היא כותבת מה היא רוצה (למשל "על מה המייל")? */
  acceptsNote: boolean
  /** השורה הראשית: לפי מזהה. */
  main: { title: string; table: string; idColumn: string; columns: Record<string, string> }
  /** מידע קשור, לכל אחד רק מה שהיא רשאית לראות. אין לה הרשאה לטבלה? החלק פשוט לא נשלח. */
  related: readonly Section[]
}

// ---- למלא: משימה אחת, לפי מה שבחרה --------------------------------------------------
// הדוגמה מ"אופק", העסק הבדוי של הקורס (הסקיל permissions, example.md). השמות של העמודות בדויים:
// Claude כותב את העמודות האמיתיות של המערכת שלה, ורק את מה שהמשימה צריכה.
// הצעות המחיר וההערות הפרטיות: רק בעלת העסק רואה אותן. אצל העוזרת המסד מחזיר 0 שורות,
// והחלקים האלה פשוט לא נשלחים. הגבול הוא המסד, ולא המסך.
export const TASKS: Record<string, Task> = {
  'client-summary': {
    label: 'סיכום כרטיס לקוחה',
    roles: ['owner', 'assistant'],
    instructions:
      'לכתוב סיכום של הכרטיס: מי הלקוחה, איפה הקשר עומד, מה היה בשיחות האחרונות, ומה הצעד הבא. בנקודות קצרות, כל נקודה בשורה משלה.',
    maxWords: 150,
    acceptsNote: false,
    main: {
      title: 'הלקוחה',
      table: 'clients',
      idColumn: 'id',
      columns: { full_name: 'שם', business_name: 'העסק', status: 'סטטוס', created_at: 'נוספה ב' },
    },
    related: [
      {
        title: 'תיעוד',
        table: 'interactions',
        key: 'client_id',
        columns: { created_at: 'תאריך', summary: 'מה היה' },
        orderBy: 'created_at',
        limit: 20,
      },
      {
        title: 'תזכורות',
        table: 'reminders',
        key: 'client_id',
        columns: { due_date: 'עד', title: 'מה', is_done: 'בוצע' },
        orderBy: 'due_date',
        limit: 10,
      },
      {
        title: 'הצעות מחיר',
        table: 'quotes',
        key: 'client_id',
        columns: { created_at: 'תאריך', title: 'על מה', status: 'סטטוס' },
        orderBy: 'created_at',
        limit: 5,
      },
      {
        title: 'הערות פרטיות',
        table: 'private_notes',
        key: 'client_id',
        columns: { created_at: 'תאריך', body: 'הערה' },
        orderBy: 'created_at',
        limit: 10,
      },
    ],
  },
}
