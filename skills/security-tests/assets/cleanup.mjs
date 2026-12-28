// מה נשאר אחרי הבדיקות, ומחיקה שלו. כל מה שהבדיקות יוצרות מסומן במילים security-check-.
//   node cleanup.mjs            מה נשאר
//   node cleanup.mjs --delete   מוחק את שורות הסימון בטבלאות
// קבצים ב-Bucket לא נמחקים מכאן: המסד מוחק רק את הרישום שלהם, והקובץ עצמו היה נשאר.
// אותם מוחק cleanup() שב-in-page.js, עם החשבון שלה, או היא בלוח של Supabase.

import { parseArgs, project, requireConfirmed, sql, sqlFailed, stop } from './security-lib.mjs'

const p = project()
requireConfirmed(p)
const args = parseArgs()
const JOURNALS = ['system_logs', 'error_log', 'encrypted_fields_log', 'ai_usage'] // יומנים לא מוחקים. ai_usage: השימוש בעוזר, בלי התוכן

async function left() {
  const r = await sql(p, `select c.relname as t, (xpath('/row/n/text()', query_to_xml(format('select count(*) as n from public.%I x where x::text like ''%%security-check-%%''', c.relname), false, true, '')))[1]::text::int as n
    from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' order by 1`)
  if (!r.ok) stop(sqlFailed(r))
  return r.rows.filter((x) => x.n > 0)
}

// קובץ שעדיין קיים מחזיק את השורה שלו: שורה שנמחקת לפני הקובץ משאירה קובץ שאף אחד לא יודע של מי הוא
const cols = await sql(p, `select t.relname as t, bool_or(a.attname = 'id') as id, bool_or(a.attname = 'storage_key') as key, bool_or(a.attname = 'finalized_at') and bool_or(a.attname = 'storage_key') as r2
  from pg_class t join pg_attribute a on a.attrelid = t.oid and a.attnum > 0 and not a.attisdropped where t.relnamespace = 'public'::regnamespace and t.relkind = 'r' group by 1`)
if (!cols.ok) stop(sqlFailed(cols))
const info = new Map(cols.rows.map((x) => [x.t, x]))
const MARKED = `x::text like '%security-check-%'`

let rows = await left()
const folders = []
for (const { t } of rows.filter((x) => info.get(x.t)?.id && !JOURNALS.includes(x.t))) {
  const r = await sql(p, `select x.id::text as id, count(o.name)::int as n from public."${t}" x join storage.objects o on starts_with(o.name, '${t}/' || x.id::text || '/') where ${MARKED} group by 1`)
  if (r.ok) folders.push(...r.rows.map((x) => ({ t, ...x })))
}
if (args.delete) {
  // כמה סיבובים, כי שורה יכולה להצביע על שורה אחרת
  for (let i = 0; i < 3 && rows.some((x) => !JOURNALS.includes(x.t)); i++) {
    for (const { t } of rows.filter((x) => !JOURNALS.includes(x.t) && !info.get(x.t)?.r2)) {
      const keep = folders.filter((f) => f.t === t).map((f) => `'${f.id.replace(/'/g, '')}'`)
      await sql(p, `delete from public."${t.replace(/"/g, '')}" x where ${MARKED}${keep.length ? ` and x.id::text not in (${keep.join(',')})` : ''}${info.get(t)?.key ? ' and not exists (select 1 from storage.objects o where o.name = x.storage_key)' : ''} returning 1 as gone`)
    }
    rows = await left()
  }
}
const mine = rows.filter((x) => !JOURNALS.includes(x.t))
console.log(mine.length ? `שורות סימון שנשארו: ${mine.map((x) => `${x.t} (${x.n})`).join(', ')}` : 'אין שורות סימון בטבלאות.')
const inJournals = rows.filter((x) => JOURNALS.includes(x.t))
if (inJournals.length) console.log(`ביומנים נשאר הרישום של הבדיקות: ${inJournals.map((x) => `${x.t} (${x.n})`).join(', ')}. יומנים לא מוחקים.`)

for (const f of folders) console.log(`בתיקייה ${f.t}/${f.id} נשארו ${f.n} קבצים של הבדיקה. מוחקים אותם ב-cleanup({ ..., parentId: '${f.id}', planted: true }) מ-in-page.js, עם מי שמותר לה למחוק קבצים, ואז מריצים שוב.`)
for (const x of mine.filter((m) => info.get(m.t)?.r2)) console.log(`${x.t}: הקבצים האלה ב-R2. מוחקים אותם במערכת, או ב-cleanup() מ-in-page.js, עם מי שמותר לה למחוק. לא מוחקים את השורה לבד.`)

const files = await sql(p, `select bucket_id as b, name from storage.objects where name like '%security-check%' order by 1, 2 limit 50`)
if (!files.ok) stop(sqlFailed(files))
console.log(files.rows.length ? `קובצי סימון שנשארו:\n${files.rows.map((x) => `  ${x.b} / ${x.name}`).join('\n')}` : 'אין קובצי סימון ב-Buckets.')
if (mine.length || files.rows.length) process.exitCode = 1
