// יעד: supabase/functions/cron-send-error-digest/index.ts
//
// דוח שגיאות שבועי במייל.
// הקובץ של רות מהסקיל error-handling-doctrine, עם השינויים של הקורס:
//   1. שכבת המייל: `../_shared/email.ts` (Resend או Brevo, מהסקיל email-service), במקום
//      `../_shared/brevo.ts` שלה. אותם חמישה שמות.
//   2. הנמען: system_settings.error_digest_recipient_email, ואם אין, בעלת העסק הראשונה
//      הפעילה ברשימת המורשות. בלי מייל בקוד (הריפו יכול להיות ציבורי). אצל רות:
//      DEFAULT_RECIPIENT בקוד.
//   3. הפעלה ידנית מדפדפן: מותרת רק לבעלת העסק, לפי רשימת המורשות (allowed_users),
//      במקום טבלת users של רות.
//   4. קובץ TXT מצורף עם כל השורות, ואותו טקסט גם כחלק הטקסט של המייל — לפי שלב 2א
//      בסקיל של רות (מהמערכות שבהן זה כבר עובד אצלה).
//   5. במייל שיש בו שגיאות: בקשה מוכנה להדבקה ב-Claude Code, כמו בקשת "כשמשהו נשבר"
//      של הקורס.
//   6. כל קבוצת שגיאות בתיבה עם מסגרת אפורה דקה, בלי פס צבעוני בצד.
//
// ⚠️ למה זה קיים: שגיאה שקרתה בתוך טריגר של מסד הנתונים **נבלעת במכוון** כדי לא
// לחסום שמירה של משתמשת, ושגיאה בדפדפן של משתמשת לא מגיעה לאף אחת. מסך יומן השגיאות
// לא בתפריט (מסך תחזוקה, לא של המשתמשות), ולכן ההתראה היא כאן.
//
// כללי שליחה:
// • הדוח נשלח **בכל ריצה**, גם כשאין שגיאות. בקצב יומי זה היה רעש שאיש לא
//   פותח, ולכן היה שם כלל "רק כשיש שגיאות" — אבל מייל אחד בשבוע הוא לא רעש,
//   והמחיר של השתקה גדול: אי-שליחה הופכת ל"אין שגיאות" ו"הצינור מת" באותה
//   מידה. עכשיו שבוע בלי מייל = תקלה בצינור, נקודה.
// • אזהרות (`level='warning'`) **אינן נספרות** כשגיאות — מדדי הביצועים
//   (web-vitals) מגיעים במאות והיו מטביעים את השגיאות האמיתיות.
//
// התאמות לפרויקט חדש:
//   1. NOISE_WARNING_SOURCE — ה-source הרועש ביותר ב-level='warning'.
//   2. SYSTEM_NAME — שם המערכת, לשורה הראשונה בקובץ המצורף.
//   3. כתובת השולח: ב-`_shared/email.ts`.

import { createClient } from "jsr:@supabase/supabase-js@2";
import { loadEmailConfig, loadAppUrl, sendEmail, emailShell, esc } from "../_shared/email.ts";
import { logFunctionError } from "../_shared/log-error.ts";

const FUNCTION_NAME = "cron-send-error-digest";

/** ⚠️ להתאים: שם המערכת, כמו בסקיל המותג. */
const SYSTEM_NAME = "<שם המערכת>";

/** ה-source הרועש ביותר ב-level='warning'. מוצג בנפרד כדי לא להטביע אזהרות אמיתיות. */
const NOISE_WARNING_SOURCE = "web-vitals";

/** תקרה על מספר השורות שנמשכות לקיבוץ. הספירה הכוללת נעשית בנפרד עם count. */
const MAX_ROWS = 500;

/** תקרה על השורות בקובץ המצורף, ועל אורך stack בכל שורה. */
const MAX_ATTACHMENT_ROWS = 2000;
const MAX_STACK_CHARS = 4000;

/** תקרה על חלק הטקסט של המייל. מעליה נחתך, עם הערה. */
const MAX_TEXT_BODY_CHARS = 400_000;

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

type ErrorRow = {
  source: string;
  level: string;
  error_message: string;
  error_type: string | null;
  url: string | null;
  user_name_snapshot: string | null;
  context: Record<string, unknown> | null;
  created_at: string;
};

type FullRow = ErrorRow & {
  id: string;
  stack_trace: string | null;
  user_agent: string | null;
};

type Group = {
  source: string;
  type: string | null;
  message: string;
  count: number;
  last: string;
  users: Set<string>;
  sampleContext: Record<string, unknown> | null;
};

function jerusalemParts(d = new Date()) {
  const fmt = new Intl.DateTimeFormat("he-IL", {
    timeZone: "Asia/Jerusalem",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  const p = Object.fromEntries(fmt.formatToParts(d).map((x) => [x.type, x.value]));
  return { date: `${p.day}/${p.month}/${p.year}`, time: `${p.hour}:${p.minute}` };
}

const stamp = (iso: string) => {
  const p = jerusalemParts(new Date(iso));
  return `${p.date} ${p.time}`;
};

/** קיבוץ שגיאות זהות. אותה שגיאה שחוזרת 40 פעם היא שורה אחת עם מונה. */
function groupRows(rows: ErrorRow[]): Group[] {
  const map = new Map<string, Group>();
  for (const r of rows) {
    const key = `${r.source}|${r.error_type ?? ""}|${r.error_message.slice(0, 160)}`;
    const g = map.get(key);
    if (g) {
      g.count += 1;
      if (r.created_at > g.last) g.last = r.created_at;
      if (r.user_name_snapshot) g.users.add(r.user_name_snapshot);
    } else {
      map.set(key, {
        source: r.source,
        type: r.error_type,
        message: r.error_message,
        count: 1,
        last: r.created_at,
        users: r.user_name_snapshot ? new Set([r.user_name_snapshot]) : new Set(),
        sampleContext: r.context,
      });
    }
  }
  return [...map.values()].sort((a, b) => b.count - a.count);
}

function groupsHtml(groups: Group[]): string {
  return groups
    .map((g) => {
      const users = g.users.size ? `<div style="color:#666;font-size:13px">משתמשות: ${esc([...g.users].join(", "))}</div>` : "";
      const ctx = g.sampleContext
        ? `<pre dir="ltr" style="direction:ltr;text-align:left;font-family:monospace;font-size:12px;background:#f6f6f6;padding:8px;border-radius:4px;overflow-x:auto;margin:6px 0 0">${esc(
            JSON.stringify(g.sampleContext, null, 2).slice(0, 800),
          )}</pre>`
        : "";
      return `
        <div style="border:1px solid #ddd;border-radius:6px;padding:8px 12px;margin:0 0 12px;background:#fff">
          <div dir="auto" style="font-weight:600">${esc(g.message)}</div>
          <div style="color:#666;font-size:13px">
            ${esc(g.source)}${g.type ? ` · ${esc(g.type)}` : ""} · ${g.count} פעמים · אחרונה: ${esc(stamp(g.last))}
          </div>
          ${users}
          ${ctx}
        </div>`;
    })
    .join("");
}

/**
 * הקובץ המצורף, וגם חלק הטקסט של המייל.
 *
 * ⚠️ הקובץ נכתב שורה-שורה ובלי קיבוץ — זו כל מטרתו. גוף המייל מקבץ כדי להישאר
 * קריא, ובדיוק בגלל זה אי אפשר לענות ממנו על "מתי בדיוק זה קרה" או "באיזו כתובת".
 *
 * ⚠️ CRLF ו-BOM אינם קישוט: הנמענת פותחת את הקובץ ב-Notepad על Windows. בלי BOM
 * העברית מוצגת כג'יבריש, ובלי CRLF כל הקובץ מתמוטט לשורה אחת.
 */
function buildErrorsText(rows: FullRow[], windowLabel: string): string {
  const L: string[] = [];
  const push = (...lines: string[]) => L.push(...lines);

  const now = jerusalemParts();
  const errorCount = rows.filter((r) => r.level === "error").length;
  push(
    `דוח שגיאות מלא — ${SYSTEM_NAME}`,
    `חלון: ${windowLabel}`,
    `הופק: ${now.date} ${now.time} (שעון ישראל)`,
    `שורות בקובץ: ${rows.length} (${errorCount} שגיאות, ${rows.length - errorCount} אזהרות)`,
    "",
    "הקובץ כולל שגיאות (level=error) ואזהרות אמיתיות (level=warning, למעט מדדי ביצועים).",
    "השורות ממוינות מהחדשה לישנה, ללא קיבוץ — כל התרחשות מופיעה בנפרד.",
    // הקובץ נחתך בתקרה, ולכן חייב להגיד זאת: אחרת "17 שורות" ייקרא כ"אלה כולן".
    ...(rows.length >= MAX_ATTACHMENT_ROWS
      ? [`⚠ נחתך בתקרה של ${MAX_ATTACHMENT_ROWS} שורות — ייתכנו שורות ישנות יותר בחלון.`]
      : []),
    "",
    "=".repeat(78),
    "",
  );

  rows.forEach((r, i) => {
    push(
      `[${i + 1}/${rows.length}] ${stamp(r.created_at)}  ·  ${r.level.toUpperCase()}`,
      `source : ${r.source}`,
      `type   : ${r.error_type ?? "-"}`,
      `message: ${r.error_message}`,
      `user   : ${r.user_name_snapshot ?? "-"}`,
      `url    : ${r.url ?? "-"}`,
    );
    if (r.user_agent) push(`agent  : ${r.user_agent}`);
    if (r.context && Object.keys(r.context).length) {
      push(
        "context:",
        ...JSON.stringify(r.context, null, 2)
          .split("\n")
          .map((x) => `  ${x}`),
      );
    }
    if (r.stack_trace) {
      const st = r.stack_trace.slice(0, MAX_STACK_CHARS);
      push(
        "stack:",
        ...st.split("\n").map((x) => `  ${x}`),
        ...(r.stack_trace.length > MAX_STACK_CHARS ? ["  … (קוצר)"] : []),
      );
    }
    push(`id     : ${r.id}`, "", "-".repeat(78), "");
  });

  return L.join("\r\n");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  try {
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );

    const body = await req.json().catch(() => ({}));
    // חלון ברירת המחדל = שבוע. מוגבל ל-30 יום כדי שלא ימשכו חודשים בטעות.
    const hours = Math.min(24 * 30, Math.max(1, Number(body.hours) || 24 * 7));

    // הפעלה ידנית מדפדפן עם JWT של משתמשת — מותרת לבעלת העסק בלבד. הקרון מגיע עם
    // bearer של service_role (getUser לא מחזיר משתמשת) ולכן נחשב מהימן.
    const token = (req.headers.get("Authorization") ?? "").replace("Bearer ", "");
    const {
      data: { user: caller },
    } = await supabase.auth.getUser(token);
    if (caller) {
      const { data: me } = await supabase
        .from("allowed_users")
        .select("role, is_active")
        .eq("email", (caller.email ?? "").toLowerCase())
        .maybeSingle();
      if (!me || me.role !== "owner" || !me.is_active) return json({ error: "forbidden" }, 403);
    }

    const { data: settingsRows } = await supabase
      .from("system_settings")
      .select("key, value")
      .in("key", ["error_digest_enabled", "error_digest_recipient_email"]);
    const settings = Object.fromEntries((settingsRows ?? []).map((r) => [r.key, r.value]));

    if (settings.error_digest_enabled === "false") {
      return json({ ok: true, status: "skipped", reason: "disabled" });
    }

    // הנמען: ההגדרה, ואם אין, בעלת העסק הראשונה הפעילה ברשימת המורשות.
    let recipient = String(settings.error_digest_recipient_email ?? "").trim();
    if (!recipient) {
      const { data: owner } = await supabase
        .from("allowed_users")
        .select("email")
        .eq("role", "owner")
        .eq("is_active", true)
        .order("id", { ascending: true })
        .limit(1)
        .maybeSingle();
      recipient = String(owner?.email ?? "").trim();
    }
    if (!recipient) throw new Error("no recipient: no error_digest_recipient_email and no active owner");

    const since = new Date(Date.now() - hours * 3600_000).toISOString();

    const { data: errorRows, error: qErr } = await supabase
      .from("error_log")
      .select("source, level, error_message, error_type, url, user_name_snapshot, context, created_at")
      .eq("level", "error")
      .gte("created_at", since)
      .order("created_at", { ascending: false })
      .limit(MAX_ROWS);
    if (qErr) throw qErr;

    const errors = (errorRows ?? []) as ErrorRow[];

    const { count: totalErrors } = await supabase
      .from("error_log")
      .select("id", { head: true, count: "exact" })
      .eq("level", "error")
      .gte("created_at", since);

    // ⚠️ אין כאן בדיקת "אין שגיאות → אל תשלח". בקצב שבועי הדוח נשלח תמיד, כדי
    // ששבוע בלי מייל ייקרא כתקלה בצינור ולא כ"הכול תקין".

    const { count: totalWarnings } = await supabase
      .from("error_log")
      .select("id", { head: true, count: "exact" })
      .eq("level", "warning")
      .gte("created_at", since);

    const { count: noiseWarnings } = await supabase
      .from("error_log")
      .select("id", { head: true, count: "exact" })
      .eq("level", "warning")
      .eq("source", NOISE_WARNING_SOURCE)
      .gte("created_at", since);

    // שורות לקובץ המצורף. שאילתה נפרדת: שדות נוספים (stack, דפדפן, id), תקרה גבוהה
    // יותר, וגם אזהרות אמיתיות.
    const { data: fullRows, error: aErr } = await supabase
      .from("error_log")
      .select(
        "id, source, level, error_message, error_type, stack_trace, url, user_name_snapshot, user_agent, context, created_at",
      )
      .or(`level.eq.error,and(level.eq.warning,source.neq.${NOISE_WARNING_SOURCE})`)
      .gte("created_at", since)
      .order("created_at", { ascending: false })
      .limit(MAX_ATTACHMENT_ROWS);
    // כישלון בקובץ המצורף לא מבטל את הדוח — עדיף מייל בלי קובץ מאשר שבוע בלי מייל.
    if (aErr) {
      await logFunctionError({
        source: FUNCTION_NAME,
        error: aErr,
        level: "warning",
        context: { stage: "attachment_query" },
      }).catch(() => {});
    }

    // שגיאות טריגר הן הקטגוריה הקריטית — הן נבלעו ואיש לא ראה אותן.
    const critical = groupRows(errors.filter((r) => r.source.startsWith("db_trigger:")));
    const other = groupRows(errors.filter((r) => !r.source.startsWith("db_trigger:")));

    // ⚠️ כל התוויות מתחילות בספרה כי הן נכתבות אחרי "ב-".
    // "ב-7 הימים האחרונים" תקין; "ב-שבוע האחרון" שגוי.
    const windowLabel =
      hours === 24 * 7 ? "7 הימים האחרונים" : hours === 24 ? "24 השעות האחרונות" : `${hours} השעות האחרונות`;

    const realWarnings = (totalWarnings ?? 0) - (noiseWarnings ?? 0);
    const attachmentRows = (fullRows ?? []) as FullRow[];
    const attachmentCount = attachmentRows.length;
    const appUrl = await loadAppUrl(supabase);
    const today = jerusalemParts().date;

    // הבקשה המוכנה, כמו "כשמשהו נשבר" בקורס: מעתיקים ומדביקים ב-Claude Code.
    const fixRequest =
      `יש תקלה: לפי הדוח השבועי מ-${today}, ב-${windowLabel} נרשמו ${totalErrors ?? 0} שגיאות. ` +
      "תקרא את יומן השגיאות, ותסביר לי במילים פשוטות מה קרה ולמה, לפני שאתה מתקן. " +
      "אחרי התיקון תבדוק שמה שעבד קודם עדיין עובד, ורק אז תשמור גרסה ותעלה ל־GitHub.";

    const bodyHtml = `
      <h2 style="font-family:Arial,sans-serif">דוח שגיאות — ${esc(windowLabel)}</h2>
      ${
        (totalErrors ?? 0) === 0
          ? `<div style="background:#e8f5e9;border:1px solid #a5d6a7;border-radius:6px;padding:16px;margin:0 0 16px">
               <div style="font-weight:600;color:#2e7d32">לא נרשמו שגיאות ב-${esc(windowLabel)}.</div>
               <div style="color:#555;font-size:13px;margin-top:4px">
                 הדוח נשלח גם כשאין שגיאות — כדי ששבוע ללא מייל ייקרא כתקלה בצינור ההתראות.
               </div>
             </div>`
          : `<p style="font-family:Arial,sans-serif">סה"כ ${totalErrors} שגיאות${
              (totalErrors ?? 0) > MAX_ROWS ? ` (מוצגות ${MAX_ROWS} האחרונות)` : ""
            }.</p>
             <p style="font-family:Arial,sans-serif;font-size:13px;color:#555;margin:0 0 4px">בקשה מוכנה להדבקה ב-Claude Code:</p>
             <div style="border:1px solid #ddd;border-radius:6px;background:#f6f6f6;padding:12px;margin:0 0 16px;font-family:Arial,sans-serif">${esc(fixRequest)}</div>`
      }
      ${
        critical.length
          ? `<h3 style="font-family:Arial,sans-serif;color:#d33">שגיאות במסד הנתונים (${critical.length})</h3>
             <p style="font-family:Arial,sans-serif;color:#555;font-size:13px">
               שגיאות שקרו בתוך טריגר. הן נבלעות במכוון כדי לא לחסום שמירה — ולכן אף אחת לא ראתה אותן.
             </p>
             ${groupsHtml(critical)}`
          : ""
      }
      ${
        other.length
          ? `<h3 style="font-family:Arial,sans-serif">שגיאות נוספות (${other.length})</h3>${groupsHtml(other)}`
          : ""
      }
      <hr style="border:none;border-top:1px solid #ddd;margin:20px 0">
      <p style="font-family:Arial,sans-serif;color:#666;font-size:13px">
        אזהרות ב-${esc(windowLabel)}: ${realWarnings} (ועוד ${noiseWarnings ?? 0} מדדי ביצועים).
        אזהרות אינן נספרות כשגיאות.
      </p>
      ${
        attachmentCount
          ? `<p style="font-family:Arial,sans-serif;color:#666;font-size:13px">
               מצורף לדוח קובץ TXT עם ${attachmentCount} שורות — כל התרחשות בנפרד, ללא קיבוץ,
               כולל stack trace, כתובת ודפדפן.
             </p>`
          : ""
      }
      ${
        appUrl
          ? `<p style="font-family:Arial,sans-serif;font-size:13px">
               <a href="${esc(appUrl)}/admin/errors">פתיחת יומן השגיאות המלא</a>
             </p>`
          : ""
      }`;

    const subject =
      (totalErrors ?? 0) === 0
        ? `דוח שגיאות שבועי — אין שגיאות`
        : `דוח שגיאות שבועי — ${totalErrors} שגיאות${critical.length ? ` (${critical.length} במסד הנתונים)` : ""}`;

    // אותו טקסט כמו הקובץ: סוכן שקורא את המייל מקבל אותו ישירות, בלי לפענח קובץ מצורף.
    const fullText = attachmentCount ? buildErrorsText(attachmentRows, windowLabel) : "";
    const textBody =
      ((totalErrors ?? 0) === 0 ? `לא נרשמו שגיאות ב-${windowLabel}.` : `${fixRequest}\r\n\r\n`) +
      (fullText.length > MAX_TEXT_BODY_CHARS
        ? fullText.slice(0, MAX_TEXT_BODY_CHARS) + "\r\n… (נחתך. הכול בקובץ המצורף)"
        : fullText);

    const attachments = attachmentCount
      ? [
          {
            // שם לטיני בכוונה — שם קובץ בעברית נשבר בחלק מתוכנות המייל ובהורדה.
            name: `errors-${new Date().toISOString().slice(0, 10)}.txt`,
            // BOM + CRLF — ראו ההערה מעל buildErrorsText.
            content: new TextEncoder().encode("﻿" + fullText),
          },
        ]
      : [];

    const cfg = await loadEmailConfig(supabase);
    const sent = await sendEmail(cfg, {
      to: [{ email: recipient }],
      subject,
      html: emailShell(bodyHtml),
      text: textBody,
      attachments,
    });

    if (!sent.ok) {
      await logFunctionError({
        source: FUNCTION_NAME,
        error: new Error(`email send failed: ${sent.error ?? "unknown"}`),
        context: { recipient },
      }).catch(() => {});
      return json({ ok: false, status: "email_failed", error: sent.error }, 502);
    }

    return json({
      ok: true,
      status: (totalErrors ?? 0) === 0 ? "sent_no_errors" : "sent",
      errors: totalErrors ?? 0,
      critical: critical.length,
      attached_rows: attachmentCount,
      recipient,
    });
  } catch (e) {
    await logFunctionError({ source: FUNCTION_NAME, error: e }).catch(() => {});
    return json({ error: e instanceof Error ? e.message : String(e) }, 500);
  }
});
