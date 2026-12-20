// יעד: scripts/i18n-check.mjs (בתיקייה הראשית של המערכת). מעתיקים כמו שהוא.
//
// בדיקה של הסקיל languages. Claude מריץ, מהתיקייה הראשית:
//   node scripts/i18n-check.mjs            (בודק את app/src)
//   node scripts/i18n-check.mjs <תיקייה>
//
// שלושה דברים:
//   1. טקסט בעברית בקוד, מחוץ למילון (app/src/i18n/messages). הערות לא נספרות.
//   2. כיוון קבוע בקוד: dir="rtl" או dir="ltr" על רכיב, במקום הכיוון של <html>.
//   3. CSS פיזי: left/right, margin-left, padding-right, text-align: left, ml-/pr- וכו'.
//      במקומם תכונות לוגיות (inline-start/end), שמתהפכות לבד כשהכיוון משתנה.
//
// מה שנשאר בכוונה (לפי "מה לא מתרגמים" בסקיל) מסמנים בהערה באותה שורה או בשורה שלפניה:
//   // לא לתרגום: <למה>          למשל: יומן הפעולות, נוסח משפטי, שגיאה טכנית ליומן
//   // כיוון קבוע: <למה>          רק לתוכן טכני שתמיד משמאל לימין (JSON, כתובת, קוד), או לדף שכולו בעברית
// ב-JSX ההערה היא {/* לא לתרגום: ... */}.
// קובץ שכולו לא מתרגמים (מדיניות פרטיות, תנאי שימוש): השורה "// לא לתרגום: כל הקובץ" ב-20 השורות הראשונות.
//
// יוצא 0 כשאין ממצאים, ו-1 כשיש. בלי חבילות: רק Node.

import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative, sep } from 'node:path'

const root = process.argv[2] || join('app', 'src')
const MARK = 'לא לתרגום'
const DIR_MARK = 'כיוון קבוע'
const HEBREW = /[֐-׿]/
const SKIP_DIRS = new Set(['node_modules', 'dist', '.git'])

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (SKIP_DIRS.has(name)) continue
    const full = join(dir, name)
    if (statSync(full).isDirectory()) walk(full, out)
    else out.push(full)
  }
  return out
}

/** הקוד בלי הערות, באותו מספר שורות. מחרוזות נשארות. */
function stripComments(src) {
  let out = ''
  let i = 0
  let mode = 'code' // code | line | block | single | double | template
  while (i < src.length) {
    const c = src[i]
    const n = src[i + 1]
    if (mode === 'line') {
      if (c === '\n') {
        mode = 'code'
        out += c
      }
      i++
      continue
    }
    if (mode === 'block') {
      if (c === '*' && n === '/') {
        mode = 'code'
        i += 2
        continue
      }
      if (c === '\n') out += c
      i++
      continue
    }
    if (mode === 'single' || mode === 'double' || mode === 'template') {
      if (c === '\\') {
        out += c + (n ?? '')
        i += 2
        continue
      }
      if ((mode === 'single' && c === "'") || (mode === 'double' && c === '"') || (mode === 'template' && c === '`')) {
        mode = 'code'
      }
      if ((mode === 'single' || mode === 'double') && c === '\n') mode = 'code'
      out += c
      i++
      continue
    }
    // code
    if (c === '\\') {
      out += c + (n ?? '')
      i += 2
      continue
    }
    if (c === '/' && n === '/') {
      mode = 'line'
      i += 2
      continue
    }
    if (c === '/' && n === '*') {
      mode = 'block'
      i += 2
      continue
    }
    if (c === "'") mode = 'single'
    else if (c === '"') mode = 'double'
    else if (c === '`') mode = 'template'
    out += c
    i++
  }
  return out
}

function marked(lines, index, mark = MARK) {
  return lines[index].includes(mark) || (index > 0 && lines[index - 1].includes(mark))
}

const PHYSICAL_CSS = [
  /\b(margin|padding|border|scroll-margin|scroll-padding)-(left|right)\b/,
  /(^|[\s;{])(left|right)\s*:/,
  /\btext-align\s*:\s*(left|right)\b/,
  /\b(float|clear)\s*:\s*(left|right)\b/,
  /\bborder-(top|bottom)-(left|right)-radius\b/,
]
const PHYSICAL_CLASS = /\b(ml|mr|pl|pr|left|right|rounded-l|rounded-r|rounded-tl|rounded-tr|rounded-bl|rounded-br|border-l|border-r|scroll-ml|scroll-mr)-[\w./[\]-]+|\btext-(left|right)\b|\bfloat-(left|right)\b/
const PHYSICAL_STYLE = /\b(marginLeft|marginRight|paddingLeft|paddingRight|borderLeft|borderRight)\b|[{,\s](left|right)\s*:\s*['"\d]|textAlign\s*:\s*['"](left|right)['"]/
const FIXED_DIR = /\bdir\s*=\s*\{?\s*['"](rtl|ltr)['"]/

const text = []
const dirs = []
const css = []

for (const file of walk(root)) {
  const rel = relative(process.cwd(), file).split(sep).join('/')
  const isCode = /\.(tsx?|jsx?)$/.test(file) && !/\.d\.ts$/.test(file)
  const isCss = /\.(css|scss)$/.test(file)
  if (!isCode && !isCss) continue

  const src = readFileSync(file, 'utf8')
  const lines = src.split('\n')
  if (lines.slice(0, 20).some((l) => l.includes(MARK) && l.includes('כל הקובץ'))) continue

  if (isCss) {
    const clean = src.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' ')).split('\n')
    clean.forEach((line, i) => {
      if (PHYSICAL_CSS.some((re) => re.test(line)) && !marked(lines, i) && !marked(lines, i, DIR_MARK)) css.push(`${rel}:${i + 1}  ${lines[i].trim()}`)
    })
    continue
  }

  const inDictionary = rel.includes('/i18n/messages/') || rel.endsWith('/i18n/languages.ts')
  const code = stripComments(src).split('\n')
  code.forEach((line, i) => {
    const shown = lines[i].trim().slice(0, 160)
    if (FIXED_DIR.test(line) && !marked(lines, i, DIR_MARK)) dirs.push(`${rel}:${i + 1}  ${shown}`)
    if (marked(lines, i)) return
    if (!inDictionary && HEBREW.test(line)) text.push(`${rel}:${i + 1}  ${shown}`)
    const classAttr = line.match(/className\s*=\s*(\{`[^`]*`\}|"[^"]*"|'[^']*'|\{[^}]*\})/g) || []
    if (classAttr.some((attr) => PHYSICAL_CLASS.test(attr)) || PHYSICAL_STYLE.test(line)) css.push(`${rel}:${i + 1}  ${shown}`)
  })
}

function section(title, rows) {
  console.log(`\n${title}: ${rows.length}`)
  for (const row of rows) console.log(`  ${row}`)
}

section('1. עברית בקוד, מחוץ למילון', text)
section('2. כיוון קבוע בקוד (dir="rtl" / dir="ltr")', dirs)
section('3. CSS פיזי (left/right)', css)

const total = text.length + dirs.length + css.length
console.log(
  total === 0
    ? '\nהכל במילון, והכיוון מתהפך לבד.'
    : `\nסך הכל: ${total}. כל שורה: למילון, לתכונה לוגית, או הערה "${MARK}: <למה>" / "${DIR_MARK}: <למה>".`,
)
process.exit(total === 0 ? 0 : 1)
