// יעד: app/src/i18n/I18nProvider.tsx
//
// המילון בתוך המסכים. מהסקיל i18n-pattern של רות: ספק אחד בשורש, ו-useT() בכל רכיב.
// מעתיקים כמו שהוא. החיבור: ב-main.tsx עוטפים את <App /> ב-<I18nProvider>.
//
// בכל רכיב:
//   const t = useT()
//   t('clients.title')                                     טקסט
//   t('clients.count', { total: 12 })                      עם ערך, כשהתוצאה היא מחרוזת (aria-label, title, confirm)
//   t.rich('card.forClient', { name: <bdi>{name}</bdi> })   עם רכיב בפנים, בשביל <bdi> סביב שם, מספר או מייל
//   t.plural('today.lateDays', days)                        יום/ימים, לפי השפה
//   t.pluralRich('today.lateDays', days)                    אותו דבר, והמספר בתוך <bdi> לבד
//   t.lang, t.locale                                        השפה, ואיך כותבים בה תאריכים ומספרים

import {
  createContext,
  Fragment,
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { applyLang, fill, lookup, pluralKey, readLangCookie, writeLangCookie, type MessageKey, type Params, type PluralKey } from './core'
import { DEFAULT_LANG, dirOf, localeOf, type Lang } from './languages'

type LangState = { lang: Lang; setLang: (lang: Lang) => void }

const LangContext = createContext<LangState | null>(null)

export function I18nProvider({ children }: { children: ReactNode }) {
  // הסקריפט בראש index.html כבר שם את השפה מהעוגייה על <html>, לפני שהדף צויר.
  // כאן רק ממשיכים ממנה. בלי עוגייה: עברית.
  const [lang, setLangState] = useState<Lang>(() => readLangCookie() ?? DEFAULT_LANG)

  useLayoutEffect(() => {
    applyLang(lang)
  }, [lang])

  // החלפת שפה: העוגייה, ואז <html lang dir> (ב-useLayoutEffect), וכל רכיב עם useT() מתעדכן.
  // ⚠️ יש במערכת Radix UI (או shadcn)? עוטפים גם ב-<DirectionProvider dir={dirOf(lang)}>,
  // אחרת חלונות קופצים ותפריטים נפתחים לצד הלא נכון.
  const setLang = useCallback((next: Lang) => {
    writeLangCookie(next)
    setLangState(next)
  }, [])

  const value = useMemo(() => ({ lang, setLang }), [lang, setLang])
  return <LangContext.Provider value={value}>{children}</LangContext.Provider>
}

function useLangState(): LangState {
  const state = useContext(LangContext)
  if (!state) throw new Error('useT/useLang without I18nProvider: wrap <App /> in main.tsx')
  return state
}

/** השפה, והחלפה שלה. לבורר השפות. */
export function useLang(): LangState & { dir: 'rtl' | 'ltr'; locale: string } {
  const state = useLangState()
  return { ...state, dir: dirOf(state.lang), locale: localeOf(state.lang) }
}

type Values = Record<string, ReactNode>

export interface Translate {
  (key: MessageKey, params?: Params): string
  rich: (key: MessageKey, values: Values) => ReactNode
  plural: (base: PluralKey, count: number, params?: Params) => string
  pluralRich: (base: PluralKey, count: number, values?: Values) => ReactNode
  lang: Lang
  locale: string
}

/** ממלא {name} ברכיבים. כל ערך נשאר רכיב, למשל <bdi>. */
function fillRich(text: string, values: Values): ReactNode {
  const parts: ReactNode[] = []
  const re = /\{(\w+)\}/g
  let last = 0
  let match: RegExpExecArray | null
  while ((match = re.exec(text)) !== null) {
    parts.push(text.slice(last, match.index))
    const name = match[1]
    parts.push(Object.prototype.hasOwnProperty.call(values, name) ? values[name] : match[0])
    last = match.index + match[0].length
  }
  parts.push(text.slice(last))
  return (
    <>
      {parts.map((part, i) => (
        <Fragment key={i}>{part}</Fragment>
      ))}
    </>
  )
}

function makeT(lang: Lang): Translate {
  const t = ((key: MessageKey, params?: Params) => fill(lookup(key, lang), params)) as Translate
  t.rich = (key, values) => fillRich(lookup(key, lang), values)
  t.plural = (base, count, params) => fill(lookup(pluralKey(base, count, lang), lang), { count, ...params })
  t.pluralRich = (base, count, values) =>
    fillRich(lookup(pluralKey(base, count, lang), lang), { count: <bdi>{count}</bdi>, ...values })
  t.lang = lang
  t.locale = localeOf(lang)
  return t
}

/** הטקסטים של המילון, בשפה שנבחרה. בכל רכיב שמראה טקסט. */
export function useT(): Translate {
  const { lang } = useLangState()
  return useMemo(() => makeT(lang), [lang])
}
