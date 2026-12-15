// יעד: app/src/i18n/messages/common.ts
//
// קובץ מילון: מה שחוזר בכל המערכת. קובץ לכל מסך או אזור, באותה צורה בדיוק (מהסקיל i18n-pattern של רות):
//   "<שם>": { he: '...', en: '...' }   כל השפות צמודות, באותה רשומה.
// `satisfies Record<string, LocalizedString>` הופך תרגום חסר לשגיאת קומפילציה:
// TypeScript אוכף תרגום מלא, לא המשמעת שלנו.
//
// השמות באנגלית, בנקודות: אזור, ואז מה. טקסט שמופיע בכמה מסכים באותה משמעות, כמו "שמירה", מקבל שם אחד כאן.
// אותו טקסט במשמעות אחרת מקבל שם אחר. ערכים בתוך טקסט: {name}. מספר: {count}, עם .one ו-.other.
//
// ⚠️ שתי הרשומות הראשונות שייכות לקוד של הסקיל (הבורר, והדפים המשפטיים). לא מוחקים אותן.
// ⚠️ השאר דוגמאות. Claude משאיר את מה שהמערכת משתמשת בו, ומוסיף כאן ובקבצים חדשים.
// ⚠️ שפה נוספת ב-languages.ts? מוסיפים אותה לכל רשומה, בכל הקבצים.

import type { LocalizedString } from '../languages'

export const common = {
  language: { he: 'שפה', en: 'Language' },
  hebrewOnly: { he: 'הדף הזה בעברית בלבד.', en: 'This page is in Hebrew only.' },

  loading: { he: 'טוען…', en: 'Loading…' },
  retry: { he: 'לנסות שוב', en: 'Try again' },
  save: { he: 'שמירה', en: 'Save' },
  cancel: { he: 'ביטול', en: 'Cancel' },
  delete: { he: 'מחיקה', en: 'Delete' },
  'days.one': { he: 'יום אחד', en: '{count} day' },
  'days.other': { he: '{count} ימים', en: '{count} days' },
} as const satisfies Record<string, LocalizedString>
