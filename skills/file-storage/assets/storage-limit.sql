-- הגבול לכל הקבצים יחד: כשהקבצים מגיעים אליו, המערכת עוצרת העלאות חדשות.
-- את הגבול היא בוחרת (שלב 1 בסקיל), והוא נשמר ב-system_settings. משנים אותו בשורה אחת, בלי קוד ובלי דיפלוי.
-- תבנית. Claude ממלא את מה שבסוגריים המשולשים, שומר ב-supabase/migrations/<YYYYMMDDHHMMSS>_files_storage_limit.sql,
-- ושולח בדיוק כמו שהוא. אחרי הקובץ של הטבלה וה-Bucket (א1) או של הטבלה (ב1), לא לפני.
--
--   <key>          files_limit_supabase_bytes בדרך א, files_limit_r2_bytes בדרך ב. בשתי הדרכים: שתי שורות ב-values.
--   <limit bytes>  הגבול שבחרה, בבתים. ג׳יגה = 1000000000: בעמודי המחירים לא כתוב כמה בתים בג׳יגה,
--                  ולכן הספירה הנמוכה, שלא עוברת בטעות. ברירת המחדל, מה שבחינם:
--                  1GB ב-Supabase Storage = 1000000000, ו-10GB ב-R2 = 10000000000.
--   <parent>       רק בחלק 3 (דרך א): הטבלה שהקבצים שייכים לה, כמו בקובץ של הטבלה וה-Bucket.
--                  יש כמה טבלאות קבצים? טריגר לכל אחת, ואותה פונקציה.
--
-- דרך ב בלבד? מוחקים את חלק 3. שם הבדיקה בפונקציה files-upload-url, שקוראת את אותה שורה.
begin;

-- 1. טבלת ההגדרות, בדיוק כמו בסקיל logs-and-errors (key/value, רק service_role) ----------------
-- כבר קיימת, מהדוח השבועי? "if not exists" לא נוגע בה, והשורות שלה נשארות.
create table if not exists public.system_settings (
  key        text primary key,
  value      text,
  updated_at timestamptz not null default now()
);
alter table public.system_settings enable row level security;
revoke all on public.system_settings from anon, authenticated;
grant all on public.system_settings to service_role;

-- 2. הגבול שבחרה. בהרצה חוזרת: הערך החדש --------------------------------------------------
insert into public.system_settings (key, value) values
  ('<key>', '<limit bytes>')
on conflict (key) do update set value = excluded.value, updated_at = now();

-- 3. דרך א: הבדיקה בכל העלאה -------------------------------------------------------------
-- הקובץ עולה ל-Bucket לפני השורה. לכן כשהשורה נכתבת, הקובץ החדש כבר בסכום, בגודל האמיתי שלו.
-- עבר את הגבול? השורה נדחית, ו-files.ts מוחק את הקובץ שעלה. כך הקבצים לא נשארים מעל הגבול.
-- הסכום: כל הקבצים בכל ה-Buckets של הפרויקט, כי המכסה של Supabase היא לכל הפרויקט.
create or replace function public.files_storage_limit_check()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_limit bigint;
  v_used  bigint;
begin
  -- אין שורה, או שהערך לא מספר? ברירת המחדל, 1GB. אף פעם לא "בלי גבול".
  select case when s.value ~ '^[0-9]{1,18}$' then s.value::bigint end
    into v_limit
    from public.system_settings s
   where s.key = 'files_limit_supabase_bytes';
  v_limit := coalesce(v_limit, 1000000000);

  select coalesce(sum((o.metadata->>'size')::bigint), 0)
    into v_used
    from storage.objects o;

  if v_used > v_limit then
    raise exception 'files_storage_limit_reached'
      using errcode = 'P0001',
            detail = format('used %s bytes, limit %s bytes', v_used, v_limit);
  end if;
  return new;
end;
$$;
revoke all on function public.files_storage_limit_check() from public, anon, authenticated;

drop trigger if exists <parent>_files_storage_limit on public.<parent>_files;
create trigger <parent>_files_storage_limit
  before insert on public.<parent>_files
  for each row execute function public.files_storage_limit_check();

commit;

-- בדיקה (Claude מריץ אחרי השליחה):
--   select key, value from public.system_settings where key like 'files_limit_%';  -- הגבול שבחרה, בבתים
--   select has_table_privilege('authenticated', 'public.system_settings', 'SELECT');  -- false
--   select tgname from pg_trigger where tgrelid = 'public.<parent>_files'::regclass and not tgisinternal;  -- דרך א: <parent>_files_storage_limit
--
-- לשנות את הגבול אחר כך (Claude, עם הטוקן, כשהיא כותבת "נשנה את הגבול של הקבצים ל-<גודל>"):
--   insert into public.system_settings (key, value) values ('<key>', '<limit bytes>')
--   on conflict (key) do update set value = excluded.value, updated_at = now();
