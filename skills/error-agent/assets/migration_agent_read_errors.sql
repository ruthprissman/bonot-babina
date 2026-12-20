-- סוכן השגיאות, דרך 2 (error-agent, GitHub Actions): הדרך היחידה שלו אל המסד.
--
-- שני דברים, וכלום מעבר להם:
--   1. system_settings — רק אם אין עדיין (אותה טבלה כמו בסקיל logs-and-errors, שלב הרשות).
--      מחזיקה את ה-hash של מפתח הסוכן. אף אחת לא קוראת אותה מהמסכים.
--   2. agent_read_errors(p_days) — שורות מיומן השגיאות של הימים האחרונים (1 עד 14, עד 500 שורות),
--      עם המפתח הציבורי. מפתח הסוכן מגיע בכותרת x-agent-key: ב-GitHub זה סוד של הריפו, וצעד בזרימה
--      שולח את הבקשה לפני ש-Claude מתחיל, כך שהסוכן לא רואה אותו. מפתח שגוי, קצר או חסר, או בלי hash שמור:
--      'not allowed', ושום דבר אחר. המפתח רק בכותרת, אף פעם לא בכתובת או בגוף הבקשה.
--      בלי השם של המשתמשת (user_name_snapshot לא חוזר), ובלי השורות של משתמשת בדיקה אוטומטית,
--      אם הוגדרה (qa_test_user_id, והסימן bdika-qa-agent בדפדפן). במערכות של הקורס אין כזו, ושני
--      התנאים פשוט לא תופסים כלום.
--
-- את ה-hash של המפתח Claude מוסיף עם הטוקן, לא בקובץ (הריפו יכול להיות ציבורי):
--   insert into public.system_settings (key, value) values ('agent_key_sha256', '<sha256 hex>')
--   on conflict (key) do update set value = excluded.value, updated_at = now();
--
-- ⚠️ שם הקובץ במערכת: supabase/migrations/<YYYYMMDDHHMMSS>_agent_read_errors.sql
-- ⚠️ אם system_settings כבר קיימת (למשל מהדוח השבועי של logs-and-errors), היא נשארת כמו
--    שהיא: הכול כאן "if not exists" ו-"create or replace", ושום נתון לא נמחק. אפשר גם להריץ שוב.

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

-- 2. agent_read_errors ----------------------------------------------------------------------
create or replace function public.agent_read_errors(p_days integer default 7)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  p_key       text := nullif(current_setting('request.headers', true), '')::json ->> 'x-agent-key';
  v_hash      text;
  v_test_user uuid;
  v_days      integer := least(greatest(coalesce(p_days, 7), 1), 14);
  v_since     timestamptz := now() - make_interval(days => least(greatest(coalesce(p_days, 7), 1), 14));
  v_rows      jsonb;
  v_total     integer;
  v_skipped   integer;
begin
  select value into v_hash from public.system_settings where key = 'agent_key_sha256';
  -- נכשל סגור: בלי hash שמור, בלי מפתח, או מפתח קצר / שגוי — אין תשובה.
  if v_hash is null or length(v_hash) <> 64 or p_key is null or length(p_key) < 32
     or encode(sha256(convert_to(p_key, 'UTF8')), 'hex') <> v_hash then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  select nullif(value, '')::uuid into v_test_user
  from public.system_settings where key = 'qa_test_user_id';

  -- השורות של סוכן הבדיקות: לפי המזהה שלה, ולפני הכניסה לפי הסימן בדפדפן שלו.
  select count(*) into v_skipped
  from public.error_log e
  where e.created_at >= v_since
    and ((v_test_user is not null and e.user_id = v_test_user)
         or coalesce(e.user_agent, '') ilike '%bdika-qa-agent%');

  select count(*) into v_total
  from public.error_log e
  where e.created_at >= v_since
    and not ((v_test_user is not null and e.user_id is not distinct from v_test_user)
             or coalesce(e.user_agent, '') ilike '%bdika-qa-agent%');

  select coalesce(jsonb_agg(jsonb_build_object(
           'id', e.id,
           'created_at', e.created_at,
           'source', e.source,
           'level', e.level,
           'error_message', left(e.error_message, 2000),
           'error_type', e.error_type,
           'stack_trace', left(e.stack_trace, 4000),
           'url', e.url,
           'user_id', e.user_id,
           'user_agent', e.user_agent,
           'context', e.context
         ) order by e.created_at), '[]'::jsonb)
  into v_rows
  from (
    select * from public.error_log e
    where e.created_at >= v_since
      and not ((v_test_user is not null and e.user_id is not distinct from v_test_user)
               or coalesce(e.user_agent, '') ilike '%bdika-qa-agent%')
    order by e.created_at desc
    limit 500
  ) e;

  return jsonb_build_object(
    'since', v_since,
    'until', now(),
    'days', v_days,
    'total_rows', v_total,
    'returned_rows', jsonb_array_length(v_rows),
    'skipped_test_user_rows', v_skipped,
    'rows', v_rows
  );
end;
$$;

comment on function public.agent_read_errors(integer) is
  'סוכן השגיאות (דרך 2): שורות יומן השגיאות של הימים האחרונים (1–14), רק עם מפתח סוכן בכותרת x-agent-key שה-hash שלו ב-system_settings. בלי שמות, בלי שורות של משתמשת הבדיקה.';

revoke all on function public.agent_read_errors(integer) from public, anon, authenticated;
grant execute on function public.agent_read_errors(integer) to anon, service_role;

commit;

-- בדיקה, עם הטוקן (Management API, כמו כל SQL בסקיל):
--   select to_regprocedure('public.agent_read_errors(integer)');          -- לא ריק
--   select count(*) from public.system_settings where key = 'agent_key_sha256';  -- 1, אחרי שלב 3
-- ובקשה בלי מפתח, עם המפתח הציבורי בלבד, חייבת להיכשל ב-"not allowed" (שלב 2 בסקיל).
