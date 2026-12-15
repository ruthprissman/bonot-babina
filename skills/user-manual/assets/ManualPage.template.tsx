// יעד: app/src/manual/ManualPage.tsx
//
// דף המדריך: כותרת, ואחריה כרטיס לכל מסך: צילום, כותרת, פסקה ונקודות. כמו אצל רות
// (user-manual-page, שלב 5): שתי עמודות במחשב, עמודה אחת בטלפון, הצילום הראשון נטען
// מיד והשאר כשמגיעים אליהם, ו-alt אמיתי לכל צילום.
// הדף בתוך המסגרת של המסכים הפנימיים, לכל מי שמחוברת. לא בתפריט הראשי.
//
// ⚠️ הכותרת (h1) והפסקה שמתחתיה: באותם סגנונות כמו בשאר המסכים במערכת.

import type { ReactNode } from 'react'
import { useManualText, type ManualKey } from './manual-texts'
import './manual.css'

/**
 * מילים באנגלית, מספרים ומיילים בתוך משפט בעברית עוטפים ב-<bdi>, כדי שהסדר במשפט
 * לא יתהפך. אותה פונקציה כמו בפאנל העזרה (הסקיל help-panel).
 */
function withBdi(text: string): ReactNode[] {
  return text
    .split(/([A-Za-z0-9][A-Za-z0-9@._\-/:+ ]*[A-Za-z0-9]|[A-Za-z0-9])/)
    .map((part, i) => (i % 2 === 1 ? <bdi key={i}>{part}</bdi> : part))
}

type ManualSection = {
  /** '/manual/<שם המסך>.png'. ריק רק בין שתי ההעלאות לייצור, עד שהצילומים מוכנים. */
  image?: string
  alt: ManualKey
  title: ManualKey
  intro: ManualKey
  points: ManualKey[]
  /** ⚠️ מסך שבתפריט רק לחלק מהתפקידים: מי רואה אותו, באותם שמות כמו בקוד. בלי: כולן. */
  onlyFor?: string[]
}

// ⚠️ כרטיס לכל מסך שבתפריט הראשי, בסדר של התפריט. כל שדה כתוב במלואו.
const SECTIONS: ManualSection[] = [
  {
    image: '/manual/dashboard.png',
    alt: 'manual.dashboard.alt',
    title: 'manual.dashboard.title',
    intro: 'manual.dashboard.intro',
    points: ['manual.dashboard.point1', 'manual.dashboard.point2'],
  },
]

// ⚠️ role: התפקיד של מי שמחוברת, מהמקום שבו המערכת כבר יודעת אותו (כמו התפריט).
export default function ManualPage({ role }: { role: string }) {
  const t = useManualText()
  const sections = SECTIONS.filter((s) => !s.onlyFor || s.onlyFor.includes(role))

  return (
    <div className="manual">
      <h1>{t('manual.pageTitle')}</h1>
      <p className="subtitle">{withBdi(t('manual.pageSubtitle'))}</p>

      <div className="manual-grid">
        {sections.map((s, i) => (
          <article key={s.title} className="manual-card" aria-labelledby={`manual-card-${i}`}>
            {s.image && (
              <a className="manual-shot" href={s.image} target="_blank" rel="noopener">
                <img src={s.image} alt={t(s.alt)} loading={i === 0 ? 'eager' : 'lazy'} decoding="async" />
                <span className="manual-shot-open">{t('manual.openImage')}</span>
              </a>
            )}
            <div className="manual-card-body">
              <h2 id={`manual-card-${i}`}>{withBdi(t(s.title))}</h2>
              <p>{withBdi(t(s.intro))}</p>
              <ul>
                {s.points.map((p) => (
                  <li key={p}>{withBdi(t(p))}</li>
                ))}
              </ul>
            </div>
          </article>
        ))}
      </div>
    </div>
  )
}
