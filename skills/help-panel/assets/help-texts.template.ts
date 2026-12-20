// יעד: app/src/help/help-texts.ts
//
// כל הטקסטים של פאנל העזרה, בעברית, במקום אחד. מהסקיל help-panel, לפי הסקיל
// contextual-help-panel של רות. אצל רות הם במילון השפות (namespace בשם help),
// באותם מפתחות בדיוק: help.panelTitle, help.<מסך>.title, help.<מסך>.s1.h וכו'.
//
// ⚠️ יש במערכת מילון שפות (תיקייה app/src/i18n, מהסקיל languages)? אז הטקסטים
//    עוברים למילון, בצורה שבה כתובים שם כל הטקסטים, באותם מפתחות. בקובץ הזה נשארים
//    רק HelpKey (סוג המפתחות של המילון) ו-useHelpText, שמחזירה את הפונקציה של
//    המילון (בדרך כלל useT()). שאר הרכיבים לא משתנים.
//
// אין כאן מפתחות שנבנים מחרוזת (למשל `help.${screen}.title`): כל מפתח כתוב במלואו,
// ולכן טעות כתיב במפתח היא שגיאה בבנייה, ולא פאנל ריק בייצור.

export const helpTexts = {
  // המסגרת של הפאנל. אותם ארבעה מפתחות כמו אצל רות.
  'help.panelTitle': 'עזרה',
  'help.close': 'סגירה',
  'help.open': 'פתיחת עזרה למסך הזה',
  'help.empty': 'אין עזרה זמינה למסך הזה',

  // ⚠️ דוגמה אחת, כדי שהתבנית תהיה ברורה. במקומה, מסך אחרי מסך, כותרת ו-1 עד 4 סעיפים.
  //    s1.h היא הכותרת של הסעיף, ו-s1.b הפסקה שלו.
  'help.dashboard.title': 'המסך הראשי',
  'help.dashboard.s1.h': 'מה רואים כאן',
  'help.dashboard.s1.b': 'משפט או שניים, במילים של מי שעובדת במערכת.',
} as const satisfies Record<string, string>

export type HelpKey = keyof typeof helpTexts

/**
 * הפונקציה שהופכת מפתח לטקסט. כל רכיבי העזרה עוברים דרכה, ורק דרכה.
 * ⚠️ עם מילון שפות: `return useT()` (או השם שיש לה במערכת), במקום השורה למטה.
 */
export function useHelpText(): (key: HelpKey) => string {
  return (key) => helpTexts[key]
}
