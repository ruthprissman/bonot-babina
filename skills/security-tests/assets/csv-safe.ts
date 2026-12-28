// יעד: app/src/csv-safe.ts. רק כשהמערכת מייצאת ל-CSV או לאקסל.
//
// תא שמתחיל ב-= + - @ (או בטאב) נקרא באקסל כנוסחה. מי שכתבה במערכת שם כמו =HYPERLINK(...)
// מריצה נוסחה אצל מי שפותחת את הקובץ. גרש בהתחלה הופך אותו לטקסט.

/** ערך אחד, בטוח לתא. מספר, גם שלילי, ומספר טלפון עם + נשארים כמו שהם. */
export function safeCell(value: unknown): string | number | boolean {
  if (value === null || value === undefined) return ''
  if (typeof value === 'number' || typeof value === 'boolean') return value
  const s = String(value)
  if (/^[-+]?[\d\s.,()/-]+$/.test(s)) return s
  return /^[\s\u200e\u200f\ufeff]*[=+\-@\t\r|]/.test(s) ? `'${s}` : s
}

/** שורות ל-CSV: כל תא בטוח, מרכאות כפולות, ו-BOM כדי שהעברית תיפתח נכון באקסל. */
export function toCsv(rows: readonly (readonly unknown[])[]): string {
  const cell = (v: unknown) => {
    const s = String(safeCell(v))
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  return '\ufeff' + rows.map((r) => r.map(cell).join(',')).join('\r\n')
}
