-- NN — log_swallowed_db_error: שגיאה שנבלעת בטריגר עדיין נרשמת.
--
-- הקובץ של רות מהסקיל error-handling-doctrine, כמו שהוא. שינוי אחד לקורס:
-- הבדיקה שהמשתמשת קיימת היא ב-auth.users, כי במערכות של הקורס אין טבלת public.users,
-- ו-error_log.user_id מצביע על auth.users.
--
-- רק אם במערכת יש `exception when others then null` (או בליעה אחרת של שגיאה) בתוך
-- פונקציה או טריגר במסד. אין? לא מריצים את הקובץ.
--
-- ⚠️ למה זה קיים: טריגר של מודול-רקע (סנכרון, מונים, עדכון של טבלה אחרת) לא אמור להפיל
-- שמירה של משתמשת. הפתרון המקובל — `exception when others then null` — עובד,
-- אבל הופך את השגיאה ל**בלתי-נראית לחלוטין**: המשתמשת לא ראתה כלום, והפעולה
-- שהטריגר היה אמור לעשות פשוט לא קרתה. הפונקציה הזאת שומרת על "לא מפיל" ומוסיפה
-- "אבל נרשם".
--
-- שלוש ההגנות (כל אחת נדרשת, אף אחת אינה קישוט):
--
-- (א) **היא לא יכולה לשבור את הכתיבה.** כל הגוף עטוף ב-exception handler משלו,
--     **וכל אתר קריאה עוטף אותה ב-begin…exception…end נוסף** (ראו את הדוגמה
--     בתחתית הקובץ). ב-PL/pgSQL הוראה שנכשלת **בתוך** handler אינה נתפסת ע"י
--     אותו handler — היא מתפשטת החוצה. רשת ביטחון שמפילה את מה שהיא מגנה עליו
--     היא באג, לא הגנה.
--
-- (ב) **דדופליקציה לכל טרנזקציה.** כישלון שיטתי על 1881 אירועים בשכפול שנתון
--     היה כותב 1881 שורות זהות ומטביע את הטבלה. מפתח הדדופליקציה נשמר כ-GUC
--     טרנזקציוני (set_config(..., true)) ולכן מתאפס מעצמו בסוף הטרנזקציה.
--
-- (ג) **user_id הוא best-effort בלבד.** בקרון / service_role אין auth.uid();
--     ואם ה-uid לא קיים ב-auth.users, הפרת FK הייתה הורגת את כל כתיבת הלוג.
--     במקרה כזה נרשם null.
--
-- בנוסף: `raise warning` **לפני** ה-insert, כדי שהאות ישרוד גם אם ה-insert עצמו
-- נכשל (הוא יגיע ללוג של Postgres).
--
-- דורש: טבלת error_log (ראו migration_error_log.sql).
-- ⚠️ שם הקובץ במערכת: supabase/migrations/<YYYYMMDDHHMMSS>_log_swallowed_db_error.sql

begin;

create or replace function public.log_swallowed_db_error(
  p_source     text,
  p_message    text,
  p_sqlstate   text  default null,
  p_context    jsonb default null,
  p_dedupe_key text  default null
)
returns void
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_guc     text;
  v_user_id uuid;
begin
  -- (ב) דדופליקציה לכל טרנזקציה.
  if p_dedupe_key is not null then
    v_guc := 'app.swallowed_' || regexp_replace(lower(p_dedupe_key), '[^a-z0-9]', '', 'g');
    if current_setting(v_guc, true) = '1' then
      return;
    end if;
    perform set_config(v_guc, '1', true);
  end if;

  -- לפני ה-insert, כדי שהאות ישרוד גם אם הכתיבה תיכשל.
  raise warning '[%] swallowed error: % (SQLSTATE %) context=%',
    p_source, p_message, coalesce(p_sqlstate, '-'), coalesce(p_context::text, '-');

  -- (ג) best-effort. בקרון אין auth.uid() בכלל.
  begin
    v_user_id := auth.uid();
  exception when others then
    v_user_id := null;
  end;

  -- uid ללא שורה ב-auth.users ⇒ הפרת FK ⇒ כל כתיבת הלוג נופלת. עדיף null.
  if v_user_id is not null
     and not exists (select 1 from auth.users u where u.id = v_user_id) then
    v_user_id := null;
  end if;

  insert into public.error_log (source, level, error_message, error_type, context, user_id)
  values (
    left(p_source, 200),
    'error',
    left(coalesce(p_message, 'Unknown DB error'), 4000),
    left(coalesce(p_sqlstate, 'plpgsql_error'), 200),
    p_context,
    v_user_id
  );

-- (א) ההגנה הפנימית. מכסה את גוף הפונקציה — לא את גבול הקריאה.
exception when others then
  null;
end;
$function$;

-- ⚠️ create or replace מאפס את ה-ACL ל-PUBLIC. הפונקציה היא SECURITY DEFINER
-- ועוקפת RLS — לחזור ולשלול. (רגרסיה שכבר קרתה בייצור.)
revoke all on function public.log_swallowed_db_error(text, text, text, jsonb, text)
  from public, anon, authenticated;

comment on function public.log_swallowed_db_error(text, text, text, jsonb, text) is
  'רישום שגיאה שנבלעה בטריגר. לעולם לא זורקת. אתר הקריאה חייב לעטוף אותה ב-begin…exception…end משלו.';

commit;


-- ============================================================================
-- תבנית אתר קריאה — להעתיק לכל `exception when others then null` בפרויקט.
-- ============================================================================
--
-- create or replace function public.tg_<שם>()
-- returns trigger
-- language plpgsql
-- security definer
-- set search_path to 'public'
-- as $function$
-- begin
--   perform public._do_the_background_work(new.id);
--   return coalesce(new, old);
--
-- exception when others then
--   -- נבלע במכוון: הטריגר לעולם לא מפיל את הכתיבה של המשתמשת.
--   -- ⚠️ הבלוק הפנימי חיוני — ב-PL/pgSQL הוראה שנכשלת בתוך handler אינה
--   -- נתפסת ע"י אותו handler ומתפשטת החוצה.
--   begin
--     perform public.log_swallowed_db_error(
--       'db_trigger:<שם>',
--       sqlerrm,
--       sqlstate,
--       jsonb_build_object('op', tg_op, 'row_id', coalesce(new.id, old.id)),
--       '<ישות>' || coalesce(new.id, old.id)::text   -- מפתח דדופליקציה
--     );
--   exception when others then null;
--   end;
--   return coalesce(new, old);
-- end;
-- $function$;


-- ============================================================================
-- אימות
-- ============================================================================
--
-- 1. בדיקה עצמית — **חייבת לרוץ כטרנזקציה אחת** כדי לבחון את הדדופליקציה:
--
--    begin;
--      select public.log_swallowed_db_error('db_trigger:selftest', 'first',  'P0001', '{"n":1}'::jsonb, 'selftest');
--      select public.log_swallowed_db_error('db_trigger:selftest', 'second', 'P0001', '{"n":2}'::jsonb, 'selftest');
--    commit;
--
--    select count(*) from public.error_log where source = 'db_trigger:selftest';
--    -- ⇒ 1  (השנייה נבלעה ע"י הדדופליקציה)
--
--    delete from public.error_log where source = 'db_trigger:selftest';
--
-- 2. מה נבלע לאחרונה בייצור:
--
--    select source, error_type, error_message, count(*), max(created_at)
--    from public.error_log
--    where source like 'db_trigger:%' and level = 'error'
--      and created_at > now() - interval '7 days'
--    group by 1, 2, 3 order by 4 desc;
