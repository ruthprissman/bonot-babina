// יעד: app/src/i18n/languages.ts
//
// השפות של המערכת. מהסקיל i18n-pattern של רות: כל טקסט בכל השפות, צמודות, באותה רשומה.
// אצל רות שתי שפות קבועות (he, en). בקורס: עברית, ועוד השפה או השפות שהיא ביקשה.
//
// ⚠️ למלא: שורה לכל שפה שהיא ביקשה, אחרי העברית. הקוד של השפה בשתי אותיות (ISO 639-1).
//   name:   שם השפה בשפה עצמה, כמו שהוא מופיע בבורר: English, Русский, Français, العربية
//   dir:    'rtl' לעברית, ערבית, פרסית ואורדו. 'ltr' לכל השאר.
//   locale: איך כותבים תאריכים ומספרים בשפה הזו. בערבית 'ar-u-nu-latn': ספרות 0-9, כמו בישראל.
//
// שפה נוספת בהמשך = שורה נוספת כאן. מאותו רגע TypeScript דורש אותה בכל רשומה במילון,
// והבנייה מראה כל טקסט שחסר לו תרגום.

export const LANGUAGES = {
  he: { name: 'עברית', dir: 'rtl', locale: 'he-IL' },
  en: { name: 'English', dir: 'ltr', locale: 'en-US' }, // ⚠️ למלא: השפה שהיא ביקשה
  // ru: { name: 'Русский', dir: 'ltr', locale: 'ru-RU' },
  // fr: { name: 'Français', dir: 'ltr', locale: 'fr-FR' },
  // ar: { name: 'العربية', dir: 'rtl', locale: 'ar-u-nu-latn' },
} as const

export type Lang = keyof typeof LANGUAGES

/** כל השפות, לפי הסדר שבבורר. עברית ראשונה. */
export const LANGS = Object.keys(LANGUAGES) as Lang[]

/** השפה בלי עוגייה: בכניסה הראשונה, אצל גוגל, ובכל דפדפן חדש. לא מנחשים לפי הדפדפן. */
export const DEFAULT_LANG: Lang = 'he'

/** שם העוגייה ששומרת את הבחירה. אצל רות cs_lang. ⚠️ אותו שם בדיוק בסקריפט שב-index.html. */
export const LANG_COOKIE = 'ui_lang'

/** טקסט אחד בכל השפות, צמודות. רשומה שחסרה בה שפה = שגיאת קומפילציה. */
export type LocalizedString = { readonly [L in Lang]: string }

export function isLang(value: unknown): value is Lang {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(LANGUAGES, value)
}

export function dirOf(lang: Lang): 'rtl' | 'ltr' {
  return LANGUAGES[lang].dir
}

export function localeOf(lang: Lang): string {
  return LANGUAGES[lang].locale
}
