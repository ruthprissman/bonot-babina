// יעד: app/src/ai-assist.ts
//
// הקריאה לעוזר מהמסך: "איזו משימה, על איזו רשומה". כל השאר קורה בשרת (supabase/functions/ai-assist).
// תבנית מהקורס. Claude מעתיק כמו שהוא. את החיבור ל-Supabase מייבאים מהקובץ הקיים, ולא יוצרים לקוח שני.
//
// ⚠️ אין כאן שום מפתח, שום מודל ושום מידע של הרשומה. הדפדפן שולח רק את שם המשימה ואת המזהה.
//    מה נשלח למודל, השרת מחליט, לפי מה שמותר למי שלחצה.

import { supabase } from './lib/supabase'
import { logError } from './lib/error-logging/log-error' // [log-error] אין יומן שגיאות במערכת? מוחקים את השורה הזו ואת השורה המסומנת למטה

export type Draft = { text: string; truncated: boolean }

/** הודעה בעברית למסך. detail: מה שהשרת ענה, למקרה שצריך לבדוק. */
export class AssistantError extends Error {
  readonly detail?: unknown
  constructor(message: string, detail?: unknown) {
    super(message)
    this.name = 'AssistantError'
    this.detail = detail
  }
}

const GENERIC = 'העוזר לא הצליח לענות. נסי שוב בעוד רגע.'

export async function askAssistant(task: string, recordId: string | number, note?: string): Promise<Draft> {
  const { data, error } = await supabase.functions.invoke('ai-assist', {
    body: { task, recordId: String(recordId), ...(note ? { note } : {}) },
  })
  if (error) {
    let message = GENERIC
    let answered = false
    const context = (error as { context?: unknown }).context
    if (context instanceof Response) {
      try {
        const parsed = await context.json()
        if (typeof parsed?.error === 'string') {
          message = parsed.error
          answered = true
        }
      } catch {
        // התשובה לא הייתה JSON. נשארים עם ההודעה הכללית.
      }
    }
    // השרת ענה? הוא כבר רשם ביומן את מה שצריך. לא ענה (אין רשת, הפונקציה לא עלתה)? רושמים מכאן.
    if (!answered) void logError({ source: 'ai-assist', error, context: { task } }) // [log-error]
    throw new AssistantError(message, { answered, error })
  }
  const text = typeof data?.text === 'string' ? data.text : ''
  if (!text) throw new AssistantError(GENERIC, data)
  return { text, truncated: data?.truncated === true }
}
