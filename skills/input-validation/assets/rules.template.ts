// יעד: app/src/lib/validation/rules.ts
//
// הכללים הנפוצים לבדיקת קלט. כל כלל מקבל את מה שהוקלד, ומחזיר את ההודעה כשהערך
// לא תקין, או undefined כשהוא תקין. בלי מסד, בלי React, ובלי "היום" מבחוץ:
// כך אפשר לבדוק כל כלל לבד (הסקיל auto-tests).
//
// ⚠️ ההודעות כאן הן ברירת מחדל. הפונקציה של כל טופס מעבירה את ההודעה שלה, מהטבלה
// ב"בדיקת הקלט.md", בלשון של סקיל המותג.

export type FieldErrors<F extends string = string> = Partial<Record<F, string>>;

/** טקסט בלי רווחים בהתחלה ובסוף. כל דבר שאינו טקסט הופך לטקסט ריק. */
export function clean(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

/** שדה חובה. רווחים בלבד לא נחשבים. */
export function required(value: unknown, message = "חסר שדה חובה."): string | undefined {
  return clean(value) === "" ? message : undefined;
}

/** אורך מרבי, אחרי הסרת הרווחים בקצוות. */
export function maxLength(value: unknown, max: number, message?: string): string | undefined {
  return clean(value).length > max ? (message ?? `עד ${max} תווים.`) : undefined;
}

/** הספרות של טלפון בישראל: בלי רווחים, מקפים, נקודות וסוגריים, ו-+972 בהתחלה הופך ל-0. */
export function phoneDigits(value: unknown): string {
  let s = clean(value).replace(/[^\d+]/g, "");
  if (s.startsWith("+972")) s = "0" + s.slice(4);
  else if (s.startsWith("972") && s.length >= 11) s = "0" + s.slice(3);
  return s.replace(/\+/g, "");
}

/** טלפון: 9 או 10 ספרות, מתחיל ב-0. שדה ריק עובר: אם הוא חובה, בודקים גם required. */
export function phoneIL(
  value: unknown,
  message = "מספר טלפון: 9 או 10 ספרות, למשל 050-1234567.",
): string | undefined {
  if (clean(value) === "") return undefined;
  return /^0\d{8,9}$/.test(phoneDigits(value)) ? undefined : message;
}

/**
 * טלפון כמו שנשמר, בצורה אחידה וקריאה: 050-1234567, או 02-1234567.
 * ריק נשאר ריק. ערך לא תקין נשאר כמו שהוקלד (phoneIL כבר עוצר אותו).
 */
export function normalizePhone(value: unknown): string {
  const d = phoneDigits(value);
  if (!/^0\d{8,9}$/.test(d)) return clean(value);
  return d.length === 10 ? `${d.slice(0, 3)}-${d.slice(3)}` : `${d.slice(0, 2)}-${d.slice(2)}`;
}

/** מייל כמו שנשמר: בלי רווחים בקצוות, באותיות קטנות. */
export function normalizeEmail(value: unknown): string {
  return clean(value).toLowerCase();
}

/** מייל: בלי רווחים, @ אחד, ונקודה אחריו. בדיקה פשוטה בכוונה. שדה ריק עובר. */
export function email(value: unknown, message = "כתובת המייל חסרה @ או נקודה."): string | undefined {
  const s = normalizeEmail(value);
  if (s === "") return undefined;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s) ? undefined : message;
}

/** תאריך אמיתי בצורה YYYY-MM-DD (כמו ש-<input type="date"> מחזיר). שדה ריק עובר. */
export function realDate(value: unknown, message = "התאריך לא תקין."): string | undefined {
  const s = clean(value);
  if (s === "") return undefined;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return message;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  const same = d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
  return same ? undefined : message;
}

/**
 * לא לפני "היום". את "היום" מעבירים מבחוץ (YYYY-MM-DD, בשעון ישראל), כדי שהכלל יהיה
 * טהור. בודקים רק בשורה חדשה, או כשהתאריך השתנה.
 */
export function notBefore(
  value: unknown,
  today: string,
  message = "התאריך כבר עבר. בחרי היום או תאריך אחר.",
): string | undefined {
  const s = clean(value);
  if (s === "" || realDate(s)) return undefined;
  return s < today ? message : undefined;
}

/** לא אחרי "היום" (למשל תאריך פנייה). */
export function notAfter(value: unknown, today: string, message = "התאריך עוד לא הגיע."): string | undefined {
  const s = clean(value);
  if (s === "" || realDate(s)) return undefined;
  return s > today ? message : undefined;
}

/** מספר בטווח. decimals = כמה ספרות מותר אחרי הנקודה (0 = מספר שלם). שדה ריק עובר. */
export function numberInRange(
  value: unknown,
  opts: { min?: number; max?: number; decimals?: number },
  message = "המספר לא תקין.",
): string | undefined {
  const s = clean(typeof value === "number" ? String(value) : value).replace(/,/g, "");
  if (s === "") return undefined;
  const decimals = opts.decimals ?? 2;
  const pattern = decimals === 0 ? /^-?\d+$/ : new RegExp(`^-?\\d+(\\.\\d{1,${decimals}})?$`);
  if (!pattern.test(s)) return message;
  const n = Number(s);
  if (opts.min !== undefined && n < opts.min) return message;
  if (opts.max !== undefined && n > opts.max) return message;
  return undefined;
}

/** רק מתוך רשימה. */
export function oneOf<T extends string>(
  value: unknown,
  allowed: readonly T[],
  message = "בחרי מהרשימה.",
): string | undefined {
  const s = clean(value);
  if (s === "") return undefined;
  return (allowed as readonly string[]).includes(s) ? undefined : message;
}

/** ההודעה הראשונה שחזרה, מתוך כמה כללים לאותו שדה. */
export function first(...results: (string | undefined)[]): string | undefined {
  return results.find((r) => r !== undefined);
}

/** האם יש הודעה כלשהי. */
export function hasErrors(errors: FieldErrors): boolean {
  return Object.values(errors).some((m) => m !== undefined);
}

// ── דוגמה: הפונקציה של טופס "לקוחה חדשה" ─────────────────────────────────────
// יעד: app/src/lib/validation/client-form.ts
//
// import { clean, first, required, maxLength, phoneIL, normalizePhone, email,
//          normalizeEmail, type FieldErrors } from "./rules";
//
// export type ClientForm = { name: string; phone: string; email: string };
//
// export function validateClientForm(v: ClientForm): FieldErrors<keyof ClientForm> {
//   const e: FieldErrors<keyof ClientForm> = {};
//   e.name = first(required(v.name, "חסר שם."), maxLength(v.name, 100, "השם ארוך מדי: עד 100 תווים."));
//   e.phone = phoneIL(v.phone);
//   e.email = email(v.email);
//   for (const k of Object.keys(e) as (keyof ClientForm)[]) if (e[k] === undefined) delete e[k];
//   return e;
// }
//
// export function cleanClientForm(v: ClientForm): ClientForm {
//   return { name: clean(v.name), phone: normalizePhone(v.phone), email: normalizeEmail(v.email) };
// }
