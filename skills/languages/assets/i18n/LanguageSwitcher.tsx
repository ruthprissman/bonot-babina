// יעד: app/src/i18n/LanguageSwitcher.tsx
//
// בורר השפות, "עברית | English", מהסקיל i18n-pattern של רות.
//   variant="menu": בתוך התפריט או הפס העליון, במסכים הפנימיים (אצל רות: בתפריט הצדדי).
//   variant="pill": גלולה צפה, במסכים שאין בהם תפריט: הכניסה, "אין לך גישה", דף האודות.
// כל שפה כתובה בשפה שלה, עם lang משלה, כדי שקורא מסך יקרא אותה נכון.
// כפתורים רגילים: מגיעים בטאב, ונלחצים ב-Enter או ברווח. הנוכחית מסומנת ב-aria-pressed.
// הסגנון ב-language-switcher.css. ⚠️ את הצבעים מתאימים לסקיל המותג.

import { Fragment } from 'react'
import { LANGS, LANGUAGES, dirOf } from './languages'
import { useLang, useT } from './I18nProvider'
import './language-switcher.css'

export function LanguageSwitcher({ variant = 'menu' }: { variant?: 'menu' | 'pill' }) {
  const t = useT()
  const { lang, setLang } = useLang()

  return (
    <div className={`lang-switch lang-switch-${variant}`} role="group" aria-label={t('common.language')}>
      {LANGS.map((code, i) => (
        <Fragment key={code}>
          {i > 0 && (
            <span className="lang-sep" aria-hidden="true">
              |
            </span>
          )}
          <button
            type="button"
            className="lang-btn"
            lang={code}
            dir={dirOf(code)}
            aria-pressed={code === lang}
            onClick={() => setLang(code)}
          >
            {LANGUAGES[code].name}
          </button>
        </Fragment>
      ))}
    </div>
  )
}
