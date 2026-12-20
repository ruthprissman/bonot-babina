// יעד: app/src/help/helpRegistry.ts
//
// הרשימה: כתובת של מסך → נושא העזרה שלו. כמו אצל רות (contextual-help-panel, Part 2),
// אותם טיפוסים ואותם שמות שדות. ההבדל היחיד: המפתחות מסוג HelpKey ולא string,
// כדי שטעות כתיב במפתח תעצור את הבנייה.

import type { HelpKey } from './help-texts'

export type HelpSection = { headingKey: HelpKey; bodyKey: HelpKey }
export type HelpTopic = { titleKey: HelpKey; sections: HelpSection[] }

// ⚠️ שורה לכל מסך במערכת, לפי הכתובות שבקוד (לא לפי התפריט).
//    כתובת מדויקת: '/clients'. משפחה של כתובות, למשל כרטיס עם מספר בכתובת
//    (/clients/7): המפתח עם / בסוף, '/clients/'. המפתח '/' תופס רק את '/' עצמו.
export const helpRegistry: Record<string, HelpTopic> = {
  '/dashboard': {
    titleKey: 'help.dashboard.title',
    sections: [{ headingKey: 'help.dashboard.s1.h', bodyKey: 'help.dashboard.s1.b' }],
  },
}

/**
 * הנושא של הכתובת, כמו אצל רות: קודם התאמה מדויקת, ואחר כך הקידומת הארוכה ביותר.
 * קידומת נבדקת עד סוף מקטע: '/admin' תופס את '/admin/logs', ולא את '/administrator'.
 * '/' לא משמש כקידומת, אחרת הוא היה תופס כל כתובת, וכפתור העזרה לא היה נעלם אף פעם.
 */
export function findHelpTopic(path: string): HelpTopic | null {
  const clean = path.replace(/\/+$/, '') || '/'
  const exact = helpRegistry[clean]
  if (exact) return exact

  let best: string | null = null
  for (const key of Object.keys(helpRegistry)) {
    if (key === '/') continue
    const prefix = key.endsWith('/') ? key : `${key}/`
    if (clean.startsWith(prefix) && (best === null || key.length > best.length)) best = key
  }
  return best === null ? null : helpRegistry[best]
}
