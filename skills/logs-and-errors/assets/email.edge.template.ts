// יעד: supabase/functions/_shared/email.ts
//
// שכבת המייל של הדוח השבועי: Resend או Brevo, לפי השירות שנבחר בסקיל email-service.
//
// למה הקובץ קיים: הדוח של רות מייבא את שכבת המייל שלה (`_shared/brevo.ts`:
// loadEmailConfig / loadAppUrl / sendEmail / emailShell / esc). הסקיל שלה אומר: "בפרויקט
// עם ספק אחר — החלף רק את הקריאות האלה; המבנה נשאר". הקובץ הזה הוא ההחלפה: אותם חמישה
// שמות, אותו שימוש, לשני השירותים של הקורס.
//
// הכללים, מהבדיקות של רות לשירותי מיילים (ומהסקיל email-service):
// • המפתח נקרא רק בשרת, מהסודות של Supabase: RESEND_API_KEY או BREVO_API_KEY.
// • כתובת השולח קבועה בקוד, על הדומיין המאומת. ⚠️ להתאים: SENDER_EMAIL ו-SENDER_NAME,
//   מ"מיילים מהמערכת.md". בייצור אף פעם לא onboarding@resend.dev.
// • שגיאה מהשירות לא מוצגת לאף אחת: היא חוזרת לקוראת, ונרשמת ביומן השגיאות.

/** ⚠️ להתאים: כתובת השולח על הדומיין המאומת, ושם השולח (בדרך כלל שם המערכת). */
const SENDER_EMAIL = "system@example.com";
const SENDER_NAME = "<שם המערכת>";

// deno-lint-ignore no-explicit-any
type SupabaseClient = any;

export const esc = (s: string) =>
  (s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export type EmailConfig = {
  provider: "resend" | "brevo";
  apiKey: string;
  sender: { email: string; name: string };
};

/** השירות והמפתח, מהסודות של Supabase. אין מפתח? זורק, וה-catch העליון רושם ביומן. */
export async function loadEmailConfig(_supabase: SupabaseClient): Promise<EmailConfig> {
  const resend = Deno.env.get("RESEND_API_KEY");
  const brevo = Deno.env.get("BREVO_API_KEY");
  const sender = { email: SENDER_EMAIL, name: SENDER_NAME };
  if (resend) return { provider: "resend", apiKey: resend, sender };
  if (brevo) return { provider: "brevo", apiKey: brevo, sender };
  throw new Error("missing RESEND_API_KEY / BREVO_API_KEY in Supabase secrets");
}

/** הכתובת בייצור, מ-system_settings.app_url (בלי / בסוף). אין? מחרוזת ריקה, והקישור לא מופיע. */
export async function loadAppUrl(supabase: SupabaseClient): Promise<string> {
  try {
    const { data } = await supabase.from("system_settings").select("value").eq("key", "app_url").maybeSingle();
    return String(data?.value ?? "").trim().replace(/\/+$/, "");
  } catch {
    return "";
  }
}

export type EmailAttachment = { name: string; content: Uint8Array };

export type SendEmailInput = {
  to: { email: string }[];
  subject: string;
  html: string;
  /** חלק הטקסט של המייל. אצל רות: אותו טקסט כמו הקובץ המצורף, כדי שסוכן שקורא מייל יקבל אותו ישירות. */
  text?: string;
  attachments?: EmailAttachment[];
};

export type SendEmailResult = { ok: boolean; error?: string };

function toBase64(bytes: Uint8Array): string {
  let bin = "";
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    bin += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return btoa(bin);
}

export async function sendEmail(cfg: EmailConfig, input: SendEmailInput): Promise<SendEmailResult> {
  try {
    const files = (input.attachments ?? []).map((a) => ({ name: a.name, b64: toBase64(a.content) }));
    let res: Response;
    if (cfg.provider === "resend") {
      res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${cfg.apiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          from: `${cfg.sender.name} <${cfg.sender.email}>`,
          to: input.to.map((t) => t.email),
          subject: input.subject,
          html: input.html,
          ...(input.text ? { text: input.text } : {}),
          ...(files.length ? { attachments: files.map((f) => ({ filename: f.name, content: f.b64 })) } : {}),
        }),
      });
    } else {
      res = await fetch("https://api.brevo.com/v3/smtp/email", {
        method: "POST",
        headers: { "api-key": cfg.apiKey, "Content-Type": "application/json", accept: "application/json" },
        body: JSON.stringify({
          sender: cfg.sender,
          to: input.to,
          subject: input.subject,
          htmlContent: input.html,
          ...(input.text ? { textContent: input.text } : {}),
          ...(files.length ? { attachment: files.map((f) => ({ name: f.name, content: f.b64 })) } : {}),
        }),
      });
    }
    if (res.ok) return { ok: true };
    const detail = (await res.text().catch(() => "")).slice(0, 500);
    return { ok: false, error: `${cfg.provider} ${res.status}: ${detail}` };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

/** מעטפת RTL לכל מייל בעברית. בלוקים טכניים (JSON, stack) בתוכה: direction:ltr. */
export function emailShell(innerHtml: string): string {
  return `<!DOCTYPE html>
<html dir="rtl" lang="he">
<head><meta charset="UTF-8"></head>
<body dir="rtl" style="direction:rtl;text-align:right;font-family:Arial,Helvetica,sans-serif;color:#222;font-size:15px;line-height:1.7;margin:0;padding:20px;">
  <div dir="rtl" style="direction:rtl;text-align:right;">
  ${innerHtml}
  </div>
  <p dir="rtl" style="direction:rtl;text-align:right;color:#888;font-size:13px;margin:16px 0 0;">${esc(SENDER_NAME)}</p>
</body>
</html>`;
}
