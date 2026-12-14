-- קבצים ב-Supabase Storage: טבלת הקבצים, ה-Bucket הפרטי, וכללי הגישה.
-- תבנית. Claude ממלא את מה שבסוגריים המשולשים לפי "מה שומרים איפה.md" והתכנון,
-- שומר ב-supabase/migrations/<YYYYMMDDHHMMSS>_<parent>_files.sql, ושולח בדיוק כמו שהוא.
--
--   <parent>        הטבלה שהקבצים שייכים לה, למשל clients
--   <parent_id>     העמודה בטבלת הקבצים, למשל client_id
--   <id type>       הסוג של המזהה בטבלה <parent> (bigint או uuid)
--   <bucket>        שם ה-Bucket: אותיות באנגלית, ספרות ומקפים, למשל client-files
--   <max bytes>     הגודל המרבי לקובץ, בבתים. בתוכנית החינמית עד 50MB (52428800)
--   <who sees>      מי רואה קבצים. בדרך כלל כל מי שברשימה: (select public.is_allowed())
--                   ויש תפקיד שלא רואה קבצים בכלל? רק התפקידים שרואים, למשל
--                   ((select public.has_role('owner')) or (select public.has_role('assistant')))
--   <who uploads>   מי מעלה, לפי "מי רואה ומשנה מה", למשל
--                   (select public.has_role('owner')) or (select public.has_role('assistant'))
--   <who deletes>   מי מוחקת, למשל (select public.has_role('owner'))
--
-- מי רואה קובץ: מי שרואה את השורה שלו בטבלת הקבצים. ומי שרואה שורה בטבלת הקבצים:
-- <who sees>, וגם רואה את השורה של <parent> שהקובץ שייך לה (הכללים של <parent> חלים גם כאן).
--
-- הקובץ עצמו ב-Bucket. בטבלה רק המפתח שלו (storage_key), השם המקורי, הסוג והגודל.
begin;

-- 1. טבלת הקבצים -----------------------------------------------------------------
create table if not exists public.<parent>_files (
  id            uuid primary key default gen_random_uuid(),
  <parent_id>   <id type> not null references public.<parent>(id) on delete restrict,
  storage_key   text not null unique,         -- <parent>/<מזהה השורה>/<מזהה הקובץ>.<סיומת>
  original_name text not null,                -- השם שהקובץ הגיע איתו. לא חלק מהמפתח
  mime_type     text not null,
  byte_size     bigint not null check (byte_size > 0),
  uploaded_by   uuid default auth.uid(),      -- מי העלתה (auth.users.id)
  created_at    timestamptz not null default now(),
  -- המפתח חייב להיות בתיקייה של השורה שהקובץ שייך לה. בלי זה מי שמעלה הייתה יכולה
  -- לכתוב שורה שמצביעה על קובץ של שורה אחרת, שהיא לא רואה, ולפתוח אותו.
  constraint <parent>_files_key_in_folder
    check (starts_with(storage_key, '<parent>/' || <parent_id>::text || '/'))
);
create index if not exists <parent>_files_<parent_id>_idx on public.<parent>_files (<parent_id>);
alter table public.<parent>_files enable row level security;

-- הרשאות לטבלה, ממצב ריק וידוע, כמו בסקיל permissions. אין update: קובץ לא משנים, מחליפים.
revoke all on public.<parent>_files from anon, authenticated;
grant select, insert, delete on public.<parent>_files to authenticated;
grant all on public.<parent>_files to service_role;

drop policy if exists "allowed read <parent>_files" on public.<parent>_files;
create policy "allowed read <parent>_files" on public.<parent>_files
  for select to authenticated
  using (
    (<who sees>)
    and exists (select 1 from public.<parent> p where p.id = <parent>_files.<parent_id>)
  );

drop policy if exists "upload <parent>_files" on public.<parent>_files;
create policy "upload <parent>_files" on public.<parent>_files
  for insert to authenticated
  with check (
    (<who uploads>)
    and uploaded_by = (select auth.uid())
    and exists (select 1 from public.<parent> p where p.id = <parent>_files.<parent_id>)
  );

drop policy if exists "delete <parent>_files" on public.<parent>_files;
create policy "delete <parent>_files" on public.<parent>_files
  for delete to authenticated
  using ((<who deletes>));

-- 2. ה-Bucket: פרטי, עם גודל מרבי וסוגים מותרים. Supabase דוחה בעצמו כל קובץ אחר --------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('<bucket>', '<bucket>', false, <max bytes>,
        array['application/pdf', 'image/jpeg', 'image/png', 'image/webp'])  -- לפי התכנון
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- 3. כללי הגישה לקבצים ב-Bucket (storage.objects) ---------------------------------------
-- קריאה, ולכן גם קישור זמני (createSignedUrl): רק לקובץ שהשורה שלו גלויה לה.
-- ועוד: מי שהעלתה קובץ שלא נוצרה לו שורה רואה אותו, כי מחיקה (remove) צריכה גם קריאה.
-- בלי זה, הניקוי של קובץ בלי שורה לא מוחק כלום.
drop policy if exists "<bucket> read" on storage.objects;
create policy "<bucket> read" on storage.objects
  for select to authenticated
  using (
    bucket_id = '<bucket>'
    and (
      exists (select 1 from public.<parent>_files f where f.storage_key = storage.objects.name)
      or (
        owner_id = (select auth.uid())::text
        and (select public.is_allowed())
        and not exists (select 1 from public.<parent>_files f where f.storage_key = storage.objects.name)
      )
    )
  );

-- העלאה: מי שמעלה, ורק לתיקייה של שורה שהיא רואה: <parent>/<מזהה>/...
-- ⚠️ storage.objects.name, ולא name לבד: בתוך השאילתה על <parent>, אם יש ב-<parent> עמודה בשם name
-- (למשל השם של הלקוחה), name לבד הוא העמודה שלה, וכל העלאה נדחית. (נמצא בהרצה על הדמו, 8.12.2026.)
drop policy if exists "<bucket> upload" on storage.objects;
create policy "<bucket> upload" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = '<bucket>'
    and (<who uploads>)
    and (storage.foldername(storage.objects.name))[1] = '<parent>'
    and exists (select 1 from public.<parent> p where p.id::text = (storage.foldername(storage.objects.name))[2])
  );

-- מחיקה: מי שמוחקת. ומי שהעלתה קובץ שלא נוצרה לו שורה (ההעלאה נקטעה באמצע) מוחקת אותו בעצמה,
-- כדי שלא יישאר ב-Bucket קובץ בלי שורה.
drop policy if exists "<bucket> delete" on storage.objects;
create policy "<bucket> delete" on storage.objects
  for delete to authenticated
  using (
    bucket_id = '<bucket>'
    and (
      (<who deletes>)
      or (
        owner_id = (select auth.uid())::text
        and (select public.is_allowed())
        and not exists (select 1 from public.<parent>_files f where f.storage_key = storage.objects.name)
      )
    )
  );

-- אין כלל update: קובץ לא דורסים. העלאה חדשה מקבלת מפתח חדש.

commit;

-- בדיקה (Claude מריץ אחרי השליחה, וכל שורה מחזירה מספר או כן/לא):
--   select id, public, file_size_limit, allowed_mime_types from storage.buckets where id = '<bucket>';
--   select policyname, cmd from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname like '<bucket>%';
--   select policyname, cmd from pg_policies where schemaname = 'public' and tablename = '<parent>_files';
--   select has_table_privilege('service_role', 'public.<parent>_files', 'SELECT');   -- הגיבוי היומי רואה את הטבלה
--   select count(*) from pg_constraint where conname = '<parent>_files_key_in_folder';  -- 1
