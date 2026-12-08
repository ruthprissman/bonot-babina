-- יעד: scripts/cron_setup_error_digest.sql
--
-- הקובץ של רות מהסקיל error-handling-doctrine, כמו שהוא. בקורס Claude מריץ אותו פעם
-- אחת עם הטוקן, ולא היא ב-SQL Editor.
--
-- ⚠️ **להריץ פעם אחת.** הקובץ אינו רץ אוטומטית ואינו חלק
-- מרצף המיגרציות.
--
-- דורש:
--   • התוספים pg_cron ו-pg_net מופעלים בפרויקט.
--   • סודות ה-vault `project_url` ו-`service_role_key` קיימים.
--   • הפונקציה cron-send-error-digest כבר הופצה.
--
-- ⚠️ אם קיימת עבודה בקצב אחר (למשל יומית) — **להסיר אותה קודם**. cron.schedule
-- עם שם חדש לא מוחק את הישן, ויישארו שתי עבודות ששולחות שני מיילים:
--   select cron.unschedule('error-digest-daily');
--
-- 0 4 * * 0 UTC = ראשון ב-04:00 ≈ 07:00 בישראל בקיץ, 06:00 בחורף.
-- ראשון בבוקר, כי זו תחילת שבוע העבודה בישראל.

select cron.schedule(
  'error-digest-weekly',
  '0 4 * * 0',
  $$
    select net.http_post(
      url := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url')
             || '/functions/v1/cron-send-error-digest',
      headers := jsonb_build_object(
        'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'service_role_key'),
        'Content-Type', 'application/json'
      ),
      body := '{}'::jsonb
    );
  $$
);


-- ============================================================================
-- בדיקה ותחזוקה
-- ============================================================================
--
-- העבודות הקיימות (חייבת להיות **אחת** בלבד, active = true):
--   select jobid, jobname, schedule, active from cron.job where jobname like 'error-digest%';
--
-- ⚠️ כשלים של pg_cron **אינם נראים באפליקציה**. זה המקום היחיד לראות אותם:
--   select jobid, status, return_message, start_time
--   from cron.job_run_details
--   where jobid in (select jobid from cron.job where jobname like 'error-digest%')
--   order by start_time desc limit 20;
--
-- הסרה:
--   select cron.unschedule('error-digest-weekly');
--
-- כיבוי הדוח בלי לגעת ב-cron ובלי דיפלוי:
--   insert into public.system_settings (key, value) values ('error_digest_enabled', 'false')
--   on conflict (key) do update set value = excluded.value;
--
-- החלפת הנמען:
--   insert into public.system_settings (key, value)
--   values ('error_digest_recipient_email', 'someone@example.com')
--   on conflict (key) do update set value = excluded.value;
