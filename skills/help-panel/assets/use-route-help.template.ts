// יעד: app/src/help/useRouteHelp.ts
//
// הכתובת הנוכחית → נושא העזרה, או null כשאין למסך עזרה. כמו אצל רות (Part 3).

import { findHelpTopic, type HelpTopic } from './helpRegistry'
// ⚠️ מאיפה המערכת יודעת באיזו כתובת היא עכשיו. שתי האפשרויות הנפוצות בקורס:
//    עם react-router:          import { useLocation } from 'react-router-dom'
//    עם ניווט של המערכת עצמה:  import { usePath } from '../nav'   (או השם שיש לו במערכת)
import { usePath } from '../nav'

export function useRouteHelp(): HelpTopic | null {
  // ⚠️ עם react-router: const path = useLocation().pathname
  const path = usePath()
  return findHelpTopic(path)
}
