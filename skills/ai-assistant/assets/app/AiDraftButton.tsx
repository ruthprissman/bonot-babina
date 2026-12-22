// יעד: app/src/components/AiDraftButton.tsx
//
// הכפתור של העוזר, והטיוטה שחוזרת. תבנית מהקורס. Claude מעתיק כמו שהוא, ומוסיף למסך שבחרה:
//   <AiDraftButton task="client-summary" recordId={client.id} label="סיכום של הכרטיס" />
//
// ⚠️ הטיוטה מוצגת בתיבת טקסט, כטקסט רגיל. אף פעם לא כ-HTML (בלי dangerouslySetInnerHTML).
// ⚠️ הכפתור לא שומר כלום. היא מעתיקה, או מעבירה לטופס הרגיל (onUse), ושומרת שם בלחיצה שלה.

import { useId, useState } from 'react'
import { AssistantError, askAssistant } from '../ai-assist'
import './ai-draft.css'

type Props = {
  /** שם המשימה, כמו ב-config.ts בשרת. */
  task: string
  /** המזהה של הרשומה שבמסך. */
  recordId: string | number
  /** הטקסט על הכפתור, למשל "סיכום של הכרטיס". */
  label: string
  /** רק למשימה עם acceptsNote: הכותרת של התיבה, למשל "על מה המייל?". */
  noteLabel?: string
  /** רשות: כפתור שמעביר את הטיוטה לטופס הרגיל של המסך, למשל לגוף המייל. */
  onUse?: (text: string) => void
  useLabel?: string
}

const FAILED = 'העוזר לא הצליח לענות. נסי שוב בעוד רגע.'

export function AiDraftButton({ task, recordId, label, noteLabel, onUse, useLabel }: Props) {
  const id = useId()
  const [note, setNote] = useState('')
  const [loading, setLoading] = useState(false)
  const [draft, setDraft] = useState<string | null>(null)
  const [truncated, setTruncated] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)

  async function run() {
    setLoading(true)
    setError(null)
    setCopied(false)
    try {
      const result = await askAssistant(task, recordId, noteLabel ? note.trim() : undefined)
      setDraft(result.text)
      setTruncated(result.truncated)
    } catch (e) {
      setError(e instanceof AssistantError ? e.message : FAILED)
    } finally {
      setLoading(false)
    }
  }

  async function copy() {
    if (draft === null) return
    try {
      await navigator.clipboard.writeText(draft)
      setCopied(true)
    } catch {
      setError('ההעתקה לא הצליחה. אפשר לסמן את הטקסט ולהעתיק.')
    }
  }

  return (
    <div className="ai-draft">
      {noteLabel && (
        <div className="ai-draft__field">
          <label htmlFor={`${id}-note`}>{noteLabel}</label>
          <textarea
            id={`${id}-note`}
            dir="rtl"
            rows={2}
            maxLength={500}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </div>
      )}

      <button type="button" className="ai-draft__button" onClick={run} disabled={loading} aria-busy={loading}>
        {loading ? 'הטיוטה בדרך…' : draft === null ? label : 'טיוטה חדשה'}
      </button>

      {error && (
        <p className="ai-draft__error" role="alert">
          {error}
        </p>
      )}

      {draft !== null && (
        <div className="ai-draft__result">
          <label htmlFor={`${id}-draft`}>טיוטה. כדאי לקרוא ולתקן לפני שמשתמשים בה.</label>
          <textarea
            id={`${id}-draft`}
            dir="rtl"
            rows={10}
            value={draft}
            onChange={(e) => {
              setDraft(e.target.value)
              setCopied(false)
            }}
          />
          {truncated && <p className="ai-draft__hint">הטיוטה נעצרה באמצע, כי היא ארוכה. אפשר להשלים בעצמך.</p>}
          <div className="ai-draft__actions">
            <button type="button" onClick={copy}>
              העתקה
            </button>
            {onUse && (
              <button type="button" onClick={() => onUse(draft)}>
                {useLabel ?? 'העברה לטופס'}
              </button>
            )}
            <span className="ai-draft__status" role="status" aria-live="polite">
              {copied ? 'הועתק' : ''}
            </span>
          </div>
        </div>
      )}
    </div>
  )
}
