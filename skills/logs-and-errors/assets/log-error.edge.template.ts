// יעד: supabase/functions/_shared/log-error.ts
//
// הקובץ של רות מהסקיל error-handling-doctrine, כמו שהוא.
// רק אם במערכת יש פונקציות שרת ב-Supabase (התיקייה supabase/functions), או כשמוסיפים
// את הדוח השבועי.
//
// רישום שגיאות מ-Edge Functions → error_log.
//
// עצמאי ולא-זורק: יוצר client משלו עם ה-service role (כך שהוא עובד גם כשה-client
// של הקוראת נכשל באתחול, ועוקף RLS), ובולע כל כישלון. נקרא מה-catch העליון.
//
// שימוש:
//   } catch (e) {
//     await logFunctionError({ source: "<שם-הפונקציה>", error: e }).catch(() => {});
//     return json({ error: e instanceof Error ? e.message : String(e) }, 500);
//   }

import { createClient } from "jsr:@supabase/supabase-js@2";

type LogFunctionErrorParams = {
  /** שם הפונקציה, למשל "send-mention-notification". */
  source: string;
  error: unknown;
  /** מוגבל ע"י error_log_level_check. */
  level?: "error" | "warning";
  userId?: string | null;
  context?: Record<string, unknown> | null;
};

export async function logFunctionError(params: LogFunctionErrorParams): Promise<void> {
  try {
    const err = params.error;
    const message =
      err instanceof Error ? err.message || err.name : typeof err === "string" ? err : String(err);
    const type = err instanceof Error ? err.name : null;
    const stack = err instanceof Error ? (err.stack ?? null) : null;

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );

    await supabase.from("error_log").insert({
      source: params.source.slice(0, 200),
      level: params.level ?? "error",
      error_message: (message || "Unknown error").slice(0, 4000),
      error_type: type ? type.slice(0, 200) : null,
      stack_trace: stack ? stack.slice(0, 8000) : null,
      user_id: params.userId ?? null,
      context: params.context ?? null,
    });
  } catch (e) {
    // הרישום לעולם לא שובר את הפונקציה — רק מציין בלוג שלה.
    console.error("[log-error] failed to persist function error:", e);
  }
}
