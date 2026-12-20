// יעד: app/src/manual/manual-texts.ts
//
// כל הטקסטים של המדריך למשתמשת, בעברית, במקום אחד. מהסקיל user-manual, לפי הסקיל
// user-manual-page של רות. אצל רות הם במילון השפות (namespace בשם manual), באותם
// מפתחות: לכל מסך title, alt, intro, ו-2 עד 5 נקודות (point1, point2...).
//
// ⚠️ יש במערכת מילון שפות (app/src/i18n, מהסקיל languages)? הטקסטים עוברים למילון,
//    בצורה שבה כתובים שם כל הטקסטים, באותם מפתחות. כאן נשארים רק ManualKey (סוג
//    המפתחות של המילון) ו-useManualText, שמחזירה את הפונקציה של המילון.
//
// כל מפתח כתוב במלואו. אין מפתחות שנבנים מחרוזת, ואין `as`: טעות כתיב במפתח היא
// שגיאה בבנייה, ולא כרטיס ריק בייצור. זה הכלל של רות, "קריטי", גם כשהקובץ יוצא ארוך.

export const manualTexts = {
  // הדף
  'manual.pageTitle': 'מדריך למשתמשת',
  'manual.pageSubtitle': 'כל מסך במערכת: צילום, למה הוא משמש, ומה עושים בו.',
  'manual.openImage': 'פתיחת הצילום בגודל מלא',
  // הקישור בתחתית פאנל העזרה ובתחתית המסכים
  'manual.link': 'מדריך למשתמשת',

  // ⚠️ דוגמה אחת. במקומה, מסך אחרי מסך, בסדר של התפריט:
  //    title: השם של המסך, כמו בתפריט.
  //    alt: מה רואים בצילום, למי שלא רואה אותו. לא ריק.
  //    intro: פסקה אחת: בשביל מה המסך הזה.
  //    point1..point5: מה עושים כאן בפועל. 2 עד 5 נקודות.
  'manual.dashboard.title': 'המסך הראשי',
  'manual.dashboard.alt': 'המסך הראשי, עם רשימה של מה שצריך לעשות היום',
  'manual.dashboard.intro': 'פסקה אחת: בשביל מה המסך הזה.',
  'manual.dashboard.point1': 'מה עושים כאן, במילים של מי שעובדת במערכת.',
  'manual.dashboard.point2': 'ומה חשוב לדעת, למשל ההבדל בין שתי פעולות שנראות דומות.',
} as const satisfies Record<string, string>

export type ManualKey = keyof typeof manualTexts

/**
 * הפונקציה שהופכת מפתח לטקסט. הדף והקישורים עוברים דרכה, ורק דרכה.
 * ⚠️ עם מילון שפות: `return useT()` (או השם שיש לה במערכת), במקום השורה למטה.
 */
export function useManualText(): (key: ManualKey) => string {
  return (key) => manualTexts[key]
}
