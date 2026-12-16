// דוגמה: יעד: app/src/lib/validation/client-form.test.ts
//
// הבדיקות של טופס "לקוחה חדשה", לפי הפונקציה מהסקיל input-validation.
// ההודעות מועתקות מהטבלה ב"בדיקת הקלט.md". שמות הבדיקות בעברית, כדי שיהיה
// אפשר לקרוא אותם גם ב-GitHub.
//
// ⚠️ מייבאים מ-vitest במפורש. בלי זה, tsc בבנייה לא מכיר את describe ו-expect.

import { describe, it, expect } from "vitest";
import { validateClientForm, cleanClientForm } from "./client-form";

const valid = { name: "דנה כהן", phone: "050-1234567", email: "dana@example.com" };

describe("טופס לקוחה חדשה", () => {
  it("לקוחה תקינה עוברת", () => {
    expect(validateClientForm(valid)).toEqual({});
  });

  it("בלי שם, נעצרת עם 'חסר שם.'", () => {
    expect(validateClientForm({ ...valid, name: "" }).name).toBe("חסר שם.");
  });

  it("שם של רווחים בלבד, נעצר", () => {
    expect(validateClientForm({ ...valid, name: "   " }).name).toBe("חסר שם.");
  });

  it("טלפון של 8 ספרות נעצר", () => {
    expect(validateClientForm({ ...valid, phone: "05012345" }).phone).toBe(
      "מספר טלפון: 9 או 10 ספרות, למשל 050-1234567.",
    );
  });

  it("טלפון עם +972 ורווחים עובר", () => {
    expect(validateClientForm({ ...valid, phone: "+972 50 123 4567" }).phone).toBeUndefined();
  });

  it("מייל בלי @ נעצר", () => {
    expect(validateClientForm({ ...valid, email: "dana.example.com" }).email).toBe(
      "כתובת המייל חסרה @ או נקודה.",
    );
  });

  it("הטלפון נשמר בצורה אחידה, והמייל באותיות קטנות", () => {
    expect(cleanClientForm({ name: " דנה ", phone: "+972 50 123 4567", email: " Dana@Example.com " })).toEqual({
      name: "דנה",
      phone: "050-1234567",
      email: "dana@example.com",
    });
  });
});
