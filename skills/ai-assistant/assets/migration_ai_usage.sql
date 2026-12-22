-- יעד: supabase/migrations/<YYYYMMDDHHMMSS>_ai_usage.sql
--
-- העוזר (הסקיל ai-assistant): מגבלה לשעה לכל משתמשת, וספירה של השימוש. בלי התוכן.
-- תבנית מהקורס. Claude שולח כמו שהוא.
--
-- דורש את הסקיל permissions: is_allowed() ו-has_role(text).
--
-- ai_usage_take   הפונקציה בשרת קוראת לה לפני כל פנייה למודל, בזהות של מי שלחצה.
--                 עברה את המגבלה, או לא ברשימת המורשות? מחזירה null, ולא יוצא כסף.
-- ai_usage_finish סוגרת את השורה: הצליח או לא, איזה מודל, כמה טוקנים. רק שורה שלה.
--
-- בטבלה אין את מה שנשלח ואין את מה שחזר. רק מי, מתי, איזו משימה, איזה מודל וכמה טוקנים.

create table if not exists public.ai_usage (
  id            uuid        primary key default gen_random_uuid(),
  user_id       uuid        not null default auth.uid(),
  task          text        not null,
  status        text        not null default 'started',
  model         text,
  input_tokens  integer,
  output_tokens integer,
  created_at    timestamptz not null default now(),
  finished_at   timestamptz
);

comment on table public.ai_usage is 'שימוש בעוזר: מי, מתי, איזו משימה, איזה מודל, כמה טוקנים. בלי התוכן.';

create index if not exists ai_usage_user_time_idx on public.ai_usage (user_id, created_at desc);

alter table public.ai_usage enable row level security;

-- כותבים רק דרך שתי הפונקציות. קוראת רק בעלת העסק.
revoke all on public.ai_usage from anon, authenticated;
grant select on public.ai_usage to authenticated;
grant all on public.ai_usage to service_role;

drop policy if exists "owner read ai_usage" on public.ai_usage;
create policy "owner read ai_usage" on public.ai_usage
  for select to authenticated using ((select public.has_role('owner')));

create or replace function public.ai_usage_take(p_task text, p_per_hour integer)
  returns uuid
  language plpgsql
  security definer
  set search_path = public
as $$
declare
  v_user  uuid := auth.uid();
  v_count integer;
  v_id    uuid;
begin
  if v_user is null or not public.is_allowed() then
    return null;
  end if;
  if p_task is null or length(p_task) > 64 or p_per_hour is null or p_per_hour < 1 then
    return null;
  end if;

  -- שתי לחיצות באותו רגע של אותה משתמשת: השנייה מחכה כאן לראשונה, כדי שהספירה תהיה נכונה.
  perform pg_advisory_xact_lock(hashtext('ai_usage:' || v_user::text));

  select count(*) into v_count
    from public.ai_usage
   where user_id = v_user
     and created_at > now() - interval '1 hour';

  if v_count >= p_per_hour then
    return null;
  end if;

  insert into public.ai_usage (user_id, task) values (v_user, p_task)
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.ai_usage_finish(
  p_id            uuid,
  p_status        text,
  p_model         text,
  p_input_tokens  integer,
  p_output_tokens integer
)
  returns void
  language sql
  security definer
  set search_path = public
as $$
  update public.ai_usage
     set status        = left(coalesce(p_status, 'error'), 40),
         model         = left(p_model, 200),
         input_tokens  = p_input_tokens,
         output_tokens = p_output_tokens,
         finished_at   = now()
   where id = p_id
     and user_id = auth.uid()
     and finished_at is null;
$$;

revoke all on function public.ai_usage_take(text, integer) from public, anon;
revoke all on function public.ai_usage_finish(uuid, text, text, integer, integer) from public, anon;
grant execute on function public.ai_usage_take(text, integer) to authenticated, service_role;
grant execute on function public.ai_usage_finish(uuid, text, text, integer, integer) to authenticated, service_role;

notify pgrst, 'reload schema';
