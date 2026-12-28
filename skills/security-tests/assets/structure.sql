-- המבנה של המסד, מהצד של האבטחה: טבלאות, הרשאות, כללים, פונקציות ו-Buckets.
-- קריאה בלבד, ובלי אף ערך מהטבלאות: רק שמות, הרשאות ומספרים. check-roles.mjs שולח אותו כמו שהוא.
select jsonb_build_object(
  'tables', (
    select coalesce(jsonb_agg(x order by x->>'name'), '[]') from (
      select jsonb_build_object(
        'name', c.relname,
        'kind', c.relkind,
        'rls', c.relrowsecurity,
        'invoker', coalesce((select o.option_value in ('true', 'on', '1') from pg_options_to_table(c.reloptions) o where o.option_name = 'security_invoker'), false),
        'cols', (
          select jsonb_agg(jsonb_build_object(
            'n', a.attname, 't', format_type(a.atttypid, a.atttypmod), 'nn', a.attnotnull, 'def', a.atthasdef,
            'ident', a.attidentity <> '', 'gen', a.attgenerated <> '',
            'ai', has_column_privilege('anon', c.oid, a.attnum, 'INSERT'),
            'ui', has_column_privilege('authenticated', c.oid, a.attnum, 'INSERT'),
            'uu', has_column_privilege('authenticated', c.oid, a.attnum, 'UPDATE'),
            'lim', format_type(a.atttypid, a.atttypmod) ~ '\(' or exists (
              select 1 from pg_constraint k where k.conrelid = c.oid and k.contype = 'c' and a.attnum = any (k.conkey))
          ) order by a.attnum)
          from pg_attribute a where a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped),
        'anon', (select coalesce(string_agg(p, ','), '') from unnest(array['SELECT', 'INSERT', 'UPDATE']) p where has_any_column_privilege('anon', c.oid, p))
                || case when has_table_privilege('anon', c.oid, 'DELETE') then ',DELETE' else '' end,
        'auth', (select coalesce(string_agg(p, ','), '') from unnest(array['SELECT', 'INSERT', 'UPDATE']) p where has_any_column_privilege('authenticated', c.oid, p))
                || case when has_table_privilege('authenticated', c.oid, 'DELETE') then ',DELETE' else '' end,
        -- טריגר לפני הוספה יכול למלא שדה חובה, ואז הניסיון מבחוץ היה נשמר באמת
        'trg', exists (select 1 from pg_trigger g where g.tgrelid = c.oid and not g.tgisinternal and (g.tgtype & 2) = 2 and (g.tgtype & 4) = 4),
        'policies', (select coalesce(jsonb_agg(jsonb_build_object('n', polname, 'cmd', polcmd,
                       'open', coalesce(pg_get_expr(polqual, polrelid), '') = 'true' or coalesce(pg_get_expr(polwithcheck, polrelid), '') = 'true')), '[]')
                     from pg_policy where polrelid = c.oid)
      ) as x
      from pg_class c
      where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p', 'v', 'm', 'f')
        and not exists (select 1 from pg_depend d where d.objid = c.oid and d.deptype = 'e')
    ) t),
  'functions', (
    select coalesce(jsonb_agg(jsonb_build_object(
      'name', p.proname, 'args', (select coalesce(jsonb_agg(format_type(t, null) order by o), '[]') from unnest(p.proargtypes) with ordinality u(t, o)),
      'argnames', coalesce(to_jsonb(p.proargnames[1:p.pronargs]), '[]'), 'ndef', p.pronargdefaults,
      'definer', p.prosecdef, 'vol', p.provolatile, 'path', coalesce(array_to_string(p.proconfig, ',') like '%search_path%', false),
      'anon', has_function_privilege('anon', p.oid, 'EXECUTE'), 'auth', has_function_privilege('authenticated', p.oid, 'EXECUTE'),
      'checks', p.prosrc ~* '(is_allowed|has_role|auth\.uid|auth\.jwt|auth\.role|current_setting\s*\(\s*''request)',
      'lists', p.prosrc ~* '(is_allowed|has_role|allowed_users)',
      'writes', p.prosrc ~* '\m(insert\s+into|update\s+\S+\s+set|delete\s+from|truncate)\M',
      'secret', p.prosrc ~* '(vault\.|pgp_sym_decrypt|decrypt_iv|pgsodium)',
      'net', p.prosrc ~* '(net\.http|extensions\.http|http_(get|post|request)|dblink)'
    ) order by p.proname), '[]')
    from pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.prokind = 'f' and p.prorettype <> 'trigger'::regtype
      and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')),
  'buckets', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'public', public, 'limit', file_size_limit, 'types', allowed_mime_types,
                'files', (select count(*) from storage.objects o where o.bucket_id = b.id),
                'svg', coalesce(allowed_mime_types && array['image/svg+xml', 'text/html', 'application/xhtml+xml', 'text/xml', 'application/xml', '*/*'], true))), '[]')
              from storage.buckets b),
  'files_tables', (
    -- טבלאות הקבצים מהסקיל file-storage: storage_key, והעמודה שמצביעה על השורה שהקובץ שייך לה
    select coalesce(jsonb_agg(jsonb_build_object('table', c.relname, 'parent', pc.relname, 'column', a.attname,
             'in_browser', has_any_column_privilege('authenticated', c.oid, 'INSERT'))), '[]')
    from pg_class c
    join pg_attribute k on k.attrelid = c.oid and k.attname = 'storage_key' and not k.attisdropped
    join pg_constraint f on f.conrelid = c.oid and f.contype = 'f' and array_length(f.conkey, 1) = 1
    join pg_class pc on pc.oid = f.confrelid and pc.relnamespace = 'public'::regnamespace
    join pg_attribute a on a.attrelid = c.oid and a.attnum = f.conkey[1]
    where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'),
  'plain_next_to_enc', (
    select coalesce(jsonb_agg(c.table_name || '.' || c.column_name), '[]')
    from information_schema.columns e
    join information_schema.columns c on c.table_schema = 'public' and c.table_name = e.table_name and c.column_name = regexp_replace(e.column_name, '_enc$', '')
    where e.table_schema = 'public' and e.column_name like '%\_enc'),
  'vault_open', (select coalesce(bool_or(has_schema_privilege(r, n.oid, 'USAGE') and has_any_column_privilege(r, c.oid, 'SELECT')), false)
                 from pg_class c join pg_namespace n on n.oid = c.relnamespace, unnest(array['anon', 'authenticated']) r
                 where n.nspname = 'vault' and c.relname in ('decrypted_secrets', 'secrets')),
  'allowed_users', to_regclass('public.allowed_users') is not null
) as result;
