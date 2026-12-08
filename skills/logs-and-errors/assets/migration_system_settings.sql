-- system_settings: הגדרות תפעול של הדוח השבועי, בלי מיגרציה ובלי מסך.
--
-- רק בשלב הרשות "הדוח השבועי". אצל רות הטבלה כבר קיימת במערכות שלה, והדוח קורא ממנה
-- בכל ריצה את error_digest_enabled ואת error_digest_recipient_email (עיקרון 7: כיבוי
-- הדוח והחלפת הנמען בלי לגעת ב-cron ובלי דיפלוי, ובלי מסך ניהול, במכוון).
-- במערכות של הקורס אין אותה, ולכן הקובץ הזה יוצר אותה, עם המפתחות של רות.
--
-- ⚠️ בלי מיילים בקובץ: הריפו יכול להיות ציבורי. את הנמען, אם הוא לא בעלת העסק,
-- Claude מוסיף עם הטוקן. בלי נמען: הדוח נשלח לבעלת העסק הראשונה הפעילה ברשימת המורשות.
-- ⚠️ שם הקובץ במערכת: supabase/migrations/<YYYYMMDDHHMMSS>_system_settings.sql

begin;

create table if not exists public.system_settings (
  key        text primary key,
  value      text,
  updated_at timestamptz not null default now()
);

comment on table public.system_settings is
  'הגדרות תפעול בלי מסך (key/value). נקראות בכל ריצה של הדוח השבועי. משנים עם הטוקן.';

alter table public.system_settings enable row level security;

-- אף אחת לא קוראת או משנה מהמסכים. רק הפונקציה בשרת (service_role) והגיבוי.
revoke all on public.system_settings from anon, authenticated;
grant all on public.system_settings to service_role;

-- הדוח פועל. app_url: הכתובת בייצור, לקישור "פתיחת יומן השגיאות המלא" במייל.
insert into public.system_settings (key, value) values
  ('error_digest_enabled', 'true')
on conflict (key) do nothing;

commit;

-- הכתובת בייצור (Claude ממלא, עם הטוקן):
--   insert into public.system_settings (key, value) values ('app_url', 'https://<הכתובת בייצור>')
--   on conflict (key) do update set value = excluded.value, updated_at = now();
--
-- כיבוי הדוח בלי לגעת ב-cron ובלי דיפלוי:
--   insert into public.system_settings (key, value) values ('error_digest_enabled', 'false')
--   on conflict (key) do update set value = excluded.value, updated_at = now();
--
-- החלפת הנמען (בלי שורה כזו: בעלת העסק הראשונה הפעילה ברשימת המורשות):
--   insert into public.system_settings (key, value)
--   values ('error_digest_recipient_email', '<מייל>')
--   on conflict (key) do update set value = excluded.value, updated_at = now();
