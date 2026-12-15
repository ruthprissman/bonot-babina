-- סוכן הבדיקות בענן (qa-agent): מה שהוא צריך במסד.
--
-- שני דברים, וכלום מעבר להם:
--   1. system_settings — רק אם אין עדיין (אותה טבלה כמו בסקיל logs-and-errors, שלב הרשות,
--      ובסקיל fix-agent). מחזיקה את המזהה של משתמשת הבדיקה ואת ה-hash של מפתח הסוכן.
--      אף אחת לא קוראת אותה מהמסכים.
--   2. qa_cleanup() — מוחקת את מה שסוכן הבדיקות יצר, ורק את זה. שלושה שומרים קבועים, שלא משנים
--      ולא מוותרים עליהם בשום מערכת:
--        א. רק משתמשת הבדיקה יכולה להריץ אותה (auth.uid() = qa_test_user_id). כל אחת אחרת: 'not allowed'.
--        ב. רק רשומות שהשם שלהן מתחיל ב"בדיקה אוטומטית".
--        ג. רק רשומות מ-3 הימים האחרונים.
--      ומה שתלוי ברשומות האלה (תזכורות, תיעוד, הערות), נמחק לפניהן, לפי המפתחות הזרים.
--      הניקוי נרשם ביומן הפעולות (system_logs, מהסקיל logs-and-errors).
--
-- Claude ממלא את כל ה-<...> לפי המסד שלה (עם הטוקן) ולפי "תכנון הטבלאות.md", ומוחק את ההערה הזו
-- עד המילה "begin". בודק: grep -n "<" על הקובץ לא מוצא שום <…> שנשאר.
--   <main_table>     הטבלה של הרשומה הראשית, שבה סוכן הבדיקות יוצר את רשומת הבדיקה (למשל clients).
--   <name_column>    העמודה עם השם שלה (למשל name, full_name).
--   <id_type>        הסוג של עמודת ה-id שלה: bigint או uuid.
--   <child_deletes>  לכל טבלה שיש לה מפתח זר אל <main_table>, שורה:
--                      delete from public.<child> where <fk_column> = any (v_ids);
--                      get diagnostics v_n = row_count;  v_children := v_children || jsonb_build_object('<child>', v_n);
--                    בסדר הנכון: טבלה שתלויה בטבלה אחרת ברשימה, לפניה. אין טבלאות כאלה? מוחקים את הסימן.
--   <files_guard>    יש טבלת קבצים של <main_table> (מהסקיל file-storage)? רשומה עם קובץ לא נמחקת כאן, כי את
--                    הקובץ ב-Bucket אי אפשר למחוק מהמסד. שורה:
--                      select array_agg(distinct f.<fk_column>) into v_skip from public.<files_table> f where f.<fk_column> = any (v_ids);
--                    אין טבלת קבצים? מוחקים את הסימן. (סוכן הבדיקות ממילא לא מעלה קבצים.)
--
-- דוגמה, ממערכת הדמו של הקורס: <main_table> = clients, <name_column> = name, <id_type> = bigint,
--   <child_deletes> = reminders ו-interactions (client_id), <files_guard> = clients_files (client_id).
--
-- את הנתונים (המזהה של משתמשת הבדיקה וה-hash של המפתח) Claude מוסיף עם הטוקן, לא בקובץ:
--   insert into public.system_settings (key, value) values ('qa_test_user_id', '<uuid>')
--   on conflict (key) do update set value = excluded.value, updated_at = now();
--
-- ⚠️ שם הקובץ במערכת: supabase/migrations/<YYYYMMDDHHMMSS>_qa_cleanup.sql
-- ⚠️ אם סוכן התיקונים (fix-agent) כבר הותקן, system_settings כבר קיימת, והקובץ לא משנה אותה.

begin;

-- 1. system_settings -----------------------------------------------------------------------
create table if not exists public.system_settings (
  key        text primary key,
  value      text,
  updated_at timestamptz not null default now()
);
alter table public.system_settings enable row level security;
revoke all on public.system_settings from anon, authenticated;
grant all on public.system_settings to service_role;

-- 2. qa_cleanup -----------------------------------------------------------------------------
create or replace function public.qa_cleanup()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_test_user uuid;
  v_ids       <id_type>[];
  v_skip      <id_type>[];
  v_n         integer := 0;
  v_main      integer := 0;
  v_children  jsonb := '{}'::jsonb;
begin
  -- שומר א: רק משתמשת הבדיקה
  select nullif(value, '')::uuid into v_test_user
  from public.system_settings where key = 'qa_test_user_id';
  if v_test_user is null or auth.uid() is distinct from v_test_user then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  -- שומרים ב ו-ג: רק "בדיקה אוטומטית…", ורק מ-3 הימים האחרונים
  select array_agg(m.id) into v_ids
  from public.<main_table> m
  where m.<name_column> like 'בדיקה אוטומטית%'
    and m.created_at > now() - interval '3 days';

  if v_ids is null then
    return jsonb_build_object('main', 0, 'children', v_children, 'left_with_files', 0);
  end if;

  <files_guard>
  if v_skip is not null then
    v_ids := array(select unnest(v_ids) except select unnest(v_skip));
  end if;

  <child_deletes>

  delete from public.<main_table> where id = any (v_ids);
  get diagnostics v_main = row_count;

  insert into public.system_logs (event_type, user_id, metadata)
  values ('record_deleted', auth.uid(), jsonb_build_object(
    'table', '<main_table>',
    'what', format('סוכן הבדיקות ניקה אחריו: %s רשומות בדיקה, ומה שתלוי בהן: %s', v_main, v_children::text),
    'qa_cleanup', true
  ));

  return jsonb_build_object('main', v_main, 'children', v_children,
                            'left_with_files', coalesce(array_length(v_skip, 1), 0));
end;
$$;

comment on function public.qa_cleanup() is
  'סוכן הבדיקות: מוחק רק רשומות "בדיקה אוטומטית…" מ-3 הימים האחרונים, ומה שתלוי בהן. רק משתמשת הבדיקה.';

revoke all on function public.qa_cleanup() from public, anon, authenticated;
grant execute on function public.qa_cleanup() to authenticated, service_role;

commit;

-- בדיקות אחרי השליחה (Claude, עם הטוקן):
--   select has_function_privilege('anon', 'public.qa_cleanup()', 'execute');          -- false
--   select has_function_privilege('authenticated', 'public.qa_cleanup()', 'execute'); -- true
--   ובקשה עם המפתח הציבורי בלבד ל-/rest/v1/rpc/qa_cleanup: לא 200, ושום דבר לא נמחק.
