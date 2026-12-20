// יעד: app/src/i18n/core.ts
//
// הלב של המילון, בלי React: איך מוצאים טקסט לפי השם שלו, ואיך השפה נשמרת.
// מהסקיל i18n-pattern של רות: שמות הטקסטים, gt() לקוד שאינו רכיב, והשפה בעוגייה.
// בלי חבילה חיצונית. מעתיקים כמו שהוא.
//
// ⚠️ gt() נקראת רק בתוך פונקציה, לעולם לא ברמת הקובץ. קריאה ברמת הקובץ רצה פעם אחת,
// בטעינה, ומקבעת את השפה של אותו רגע לכל המשך העבודה. (העיקרון של רות.)
// ומה שנכון ל-gt נכון לכל טקסט: קבוע ברמת הקובץ מחזיק שם של טקסט, לא את הטקסט.

import { DEFAULT_LANG, LANG_COOKIE, dirOf, isLang, localeOf, type Lang } from './languages'
import { messages } from './messages'

type Messages = typeof messages
type Namespace = keyof Messages & string

/** השם של טקסט: "<קובץ המילון>.<השם בתוכו>", למשל "clients.title". שם שלא קיים = שגיאת קומפילציה. */
export type MessageKey = { [N in Namespace]: `${N}.${keyof Messages[N] & string}` }[Namespace]

/**
 * טקסט עם מספר (יום/ימים): במילון יש <שם>.other, ולפי השפה גם .one, .two, .few, .many או .zero.
 * מה שחסר לשפה מסוימת נלקח מ-.other.
 */
export type PluralKey = MessageKey extends infer K ? (K extends `${infer Base}.other` ? Base : never) : never

/** ערכים לתוך הטקסט: "באיחור {count} ימים", "למחוק את {name}?" */
export type Params = Record<string, string | number>

type Entry = Partial<Record<Lang, string>>
const table = messages as unknown as Record<string, Record<string, Entry> | undefined>

function entryOf(key: string): Entry | undefined {
  const dot = key.indexOf('.')
  if (dot < 0) return undefined
  return table[key.slice(0, dot)]?.[key.slice(dot + 1)]
}

/** הטקסט בשפה. אין? בעברית. גם אין? השם עצמו, כדי שיהיה ברור מה חסר. */
export function lookup(key: string, lang: Lang): string {
  const entry = entryOf(key)
  return entry?.[lang] ?? entry?.[DEFAULT_LANG] ?? key
}

const PLACEHOLDER = /\{(\w+)\}/g

/** ממלא {name} בערכים. שם שאין לו ערך נשאר כמו שהוא. */
export function fill(text: string, params?: Params): string {
  if (!params) return text
  return text.replace(PLACEHOLDER, (whole, name: string) =>
    Object.prototype.hasOwnProperty.call(params, name) ? String(params[name]) : whole,
  )
}

const pluralRules = new Map<Lang, Intl.PluralRules>()

/** השם המדויק לפי המספר והשפה: today.late.one, today.late.other... */
export function pluralKey(base: PluralKey, count: number, lang: Lang): MessageKey {
  let rules = pluralRules.get(lang)
  if (!rules) {
    rules = new Intl.PluralRules(localeOf(lang))
    pluralRules.set(lang, rules)
  }
  const exact = `${base}.${rules.select(count)}`
  return (entryOf(exact) ? exact : `${base}.other`) as MessageKey
}

/**
 * לקוד שאינו רכיב React: פונקציות עזר, הודעות שגיאה, confirm.
 *   gt('files.tooLarge', currentLang())
 * ⚠️ רק בתוך פונקציה. לא ברמת הקובץ.
 */
export function gt(key: MessageKey, lang: Lang, params?: Params): string {
  return fill(lookup(key, lang), params)
}

/** אותו דבר, עם מספר: gtPlural('logs.deleted', 3, currentLang()) */
export function gtPlural(base: PluralKey, count: number, lang: Lang, params?: Params): string {
  return fill(lookup(pluralKey(base, count, lang), lang), { count, ...params })
}

/** השפה של המסך עכשיו, מהתגית <html lang>. בשביל gt() בקוד שאינו רכיב. */
export function currentLang(): Lang {
  const lang = typeof document === 'undefined' ? null : document.documentElement.lang
  return isLang(lang) ? lang : DEFAULT_LANG
}

/** הבחירה מהעוגייה. אין, או שפה שכבר לא במערכת: null. */
export function readLangCookie(): Lang | null {
  try {
    const match = document.cookie.match(new RegExp(`(?:^|;\\s*)${LANG_COOKIE}=([^;]*)`))
    const value = match ? decodeURIComponent(match[1]) : null
    return isLang(value) ? value : null
  } catch {
    return null
  }
}

/** שומר את הבחירה לשנה. עוגייה ולא localStorage: כמו אצל רות, כדי שגם שרת יוכל לקרוא אותה. */
export function writeLangCookie(lang: Lang): void {
  try {
    const secure = window.location.protocol === 'https:' ? '; Secure' : ''
    document.cookie = `${LANG_COOKIE}=${lang}; Path=/; Max-Age=31536000; SameSite=Lax${secure}`
  } catch {
    // דפדפן שלא שומר עוגיות: הבחירה נשארת עד שסוגרים את הלשונית.
  }
}

/** השפה והכיוון על <html>. מכאן הכיוון של כל המסכים מתהפך לבד (עם CSS לוגי בלבד). */
export function applyLang(lang: Lang): void {
  const html = document.documentElement
  html.lang = lang
  html.dir = dirOf(lang)
}
