---
name: contextual-help-panel
description: מוסיף פאנל עזרה צידי נשלף שמציג עזרה לפי הדף הנוכחי (route). התוכן סטטי — נכתב בזמן בניית כל דף (קלוד שבונה מחליט מה נכנס, המשתמשת מעירה), מתורגם דרך i18n, אפס עלות טוקנים בזמן ריצה. הפעל פעם אחת בהקמת הפרויקט כדי להתקין את התשתית; אחר כך כותבים תוכן לכל דף חדש בזמן הבנייה.
version: 1.0.0
user-invocable: true
---

# פאנל עזרה צידי — לפי תוכן הדף

## המודל (חשוב לקרוא לפני שמתחילים)

- **סטטי, נכתב בזמן הבנייה.** אין AI בזמן ריצה. כשקלוד בונה דף — הוא כותב גם את
  תוכן העזרה של אותו דף, לפי מטרת הדף. **המשתמשת (רות) מעירה ומתקנת.**
- **מתורגם דרך i18n.** הטקסטים חיים ב-namespace `help` (עברית + אנגלית), בדיוק
  כמו כל טקסט ממשק — ראה שלב 2.5 ב-`/client-project-init`. אפס עלות טוקנים, דטרמיניסטי.
- **לפי route.** רג'יסטרי אחד ממפה `route → נושא עזרה`. הפאנל מזהה את הדף הנוכחי
  ומציג את התוכן המתאים. אין תוכן לדף → כפתור העזרה מוסתר (או מציג הודעה כללית).

מבנה: **מתקינים את התשתית פעם אחת** (הרכיבים + הרג'יסטרי + namespace) → **כותבים
תוכן לכל דף** בזמן שבונים אותו.

---

## מה הסקיל יוצר

1. `src/i18n/messages/help.ts` — namespace `help` עם רשומות `{ he, en }`
2. `src/help/helpRegistry.ts` — טיפוסים + מפת `route → HelpTopic`
3. `src/components/help/HelpPanel.tsx` — פאנל צדדי נשלף (shadcn Sheet), RTL, נגיש
4. `src/components/help/HelpButton.tsx` — כפתור עזרה צף שפותח את הפאנל
5. `src/help/useRouteHelp.ts` — hook שמתאים את ה-route הנוכחי לרג'יסטרי
6. חיבור `<HelpButton/>` ל-app shell של האזור המחובר (לא בדפי auth/ציבוריים)

---

## שלב 1 — התקנת התשתית (פעם אחת בפרויקט)

צור prompt ל-Claude Code:

```
Install a contextual side help panel. Content is STATIC (i18n keys), resolved by
the current route. No runtime AI.

## Read first
- CLAUDE.md
- src/i18n/ (the i18n conventions — messages/<ns>.ts with { he, en }, useT(), I18nProvider)
- src/App.tsx or the main router (route paths)
- The authenticated layout / app shell component (where the sidebar lives)
- src/components/ui/ (confirm shadcn Sheet is available; if not, add it)

## Constraints
- RTL Hebrew first, bilingual via i18n — NO hardcoded strings, all text via the `help` namespace
- Reuse the project's i18n layer (useT). Do not introduce a second translation mechanism.
- Accessibility (IS 5568): trigger has aria-label; panel is role="dialog" with
  aria-labelledby pointing at its title; Esc closes; focus moves into the panel on
  open and returns to the trigger on close; the trigger is a real <button>.
- Logical CSS only (ps-/pe-/ms-/me-/start/end) so it flips correctly in LTR.
- The panel opens from the side OPPOSITE the main navigation (in RTL the nav is on the
  right → panel slides from the inline-start). Use shadcn Sheet with an RTL-correct side.
- Mount ONLY inside the authenticated app shell — not on /login, /about, /privacy, /terms.

## Part 1: help i18n namespace
File: src/i18n/messages/help.ts
- Export a `help` namespace object using the SAME shape as the other message files
  (`as const satisfies Record<string, LocalizedString>`).
- Seed it with the panel chrome keys and ONE example topic so the pattern is clear:
    help.panelTitle       → { he: 'עזרה', en: 'Help' }
    help.close            → { he: 'סגירה', en: 'Close' }
    help.open             → { he: 'פתיחת עזרה לדף זה', en: 'Open help for this page' }
    help.empty            → { he: 'אין עזרה זמינה לדף זה', en: 'No help available for this page' }
    help.dashboard.title  → { he: '...', en: '...' }
    help.dashboard.s1.h   → { he: '...', en: '...' }
    help.dashboard.s1.b   → { he: '...', en: '...' }
- Register the `help` namespace wherever namespaces are wired into the I18nProvider.

## Part 2: help registry
File: src/help/helpRegistry.ts

  export type HelpSection = { headingKey: string; bodyKey: string }
  export type HelpTopic = { titleKey: string; sections: HelpSection[] }
  // Keys map to routes. Support exact paths and a simple prefix match (e.g. '/admin').
  export const helpRegistry: Record<string, HelpTopic> = {
    '/dashboard': {
      titleKey: 'help.dashboard.title',
      sections: [{ headingKey: 'help.dashboard.s1.h', bodyKey: 'help.dashboard.s1.b' }],
    },
  }

## Part 3: route → help hook
File: src/help/useRouteHelp.ts
- useLocation() (or the project's router equivalent) → find the best match in helpRegistry
  (exact path first, then longest matching prefix). Return the HelpTopic or null.

## Part 4: HelpPanel + HelpButton
Files: src/components/help/HelpPanel.tsx, src/components/help/HelpButton.tsx
- HelpButton: floating "?" button, aria-label={t('help.open')}. Hidden when useRouteHelp() is null.
- HelpPanel: shadcn Sheet. Title = t(topic.titleKey) with id used by aria-labelledby.
  Render each section: <h3>{t(section.headingKey)}</h3><p>{t(section.bodyKey)}</p>.
  Close button labelled t('help.close'). If topic is null, show t('help.empty').

## Part 5: mount in the app shell
- Add <HelpButton /> once inside the authenticated layout, so it appears on every
  internal page but never on public/auth pages.

## Verification
1. npm run typecheck — zero errors
2. npm run build — completes
3. Manual:
   a. On /dashboard the "?" button appears; opening it shows the seeded topic
   b. On a route with no registry entry the button is hidden (or shows help.empty)
   c. Esc closes the panel; focus returns to the "?" button
   d. Switch language → panel title, chrome and content all switch he/en
   e. Panel opens from the correct side in RTL, and mirrors in LTR
   f. Not present on /login, /about, /privacy, /terms

Branch: feature/help-panel
```

---

## שלב 2 — כתיבת תוכן לדף (בכל פעם שבונים דף חדש)

זה **חלק מבניית הדף**, לא צעד נפרד. כשקלוד בונה דף חדש עם route:

1. הוסף רשומת `HelpTopic` ל-`helpRegistry.ts` תחת ה-route של הדף.
2. הוסף את הטקסטים (`{ he, en }`) ל-`messages/help.ts` תחת מפתחות `help.<page>.*`.
3. **קלוד מחליט את התוכן ההתחלתי** לפי מטרת הדף — מה הדף עושה, מה הפעולות
   העיקריות, מלכודות נפוצות, קיצורי דרך. קצר וענייני, 1-4 סעיפים.
4. הצג לרות סיכום של מה שנכתב → **היא מעירה ומתקנת**.

**מה כותבים בעזרה של דף:**
- ✅ מה הדף מאפשר לעשות, בשפה של המשתמש
- ✅ הפעולות העיקריות וכיצד לבצע אותן
- ✅ מלכודות / טעויות נפוצות באותו דף
- ❌ לא תיעוד טכני, לא שמות טבלאות/קוד, לא ז'רגון מפתחים

**מה לא מתרגמים** (כמו בכל i18n בפרויקט): ערכי DB/slugs, נוסח משפטי, תוכן מיילים, לוגים.

---

## חיבור לתהליכים

- `/client-project-init` — שלב 5.5 מתקין את התשתית פעם אחת.
- `/new-project-flow` ו-`/continue-project-flow` — כשפיצ'ר מוסיף/משנה דף עם route,
  כותבים/מעדכנים את תוכן העזרה שלו כחלק מהבנייה (ראה שלב 2 כאן).
- `/user-manual-page` — אח גדול: סיור מסך-אחרי-מסך מלא, לא רק שאלה-ותשובה ממוקדת
  לדף הנוכחי. רץ מאוחר יותר (כשהמסכים כבר יציבים, לא בהקמה) ומקבל קישור קבוע
  מתוך הפאנל הזה, אם מותקן — ראה `/client-project-init` שלב 11.7.

---

## עדכון CHANGELOG

תחת `[Unreleased] → ### נוסף`:
- "פאנל עזרה צידי לפי דף" (בהתקנת התשתית)
- "עזרה בדף [שם הדף]" (בכל דף חדש שמקבל תוכן עזרה)
