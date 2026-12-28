-- כל טבלה, כל פונקציה פתוחה וכל Bucket, בתור כל אחד: מבקר בלי כניסה, מי שנכנסה ואינה ברשימה,
-- מי שכובתה ברשימה, וכל תפקיד. כל ניסיון מתבטל מיד אחרי שהוא רץ, ובסוף הכול מתבטל שוב:
-- הבלוק נגמר בשגיאה מכוונת שמתחילה ב-security-roles, ובה התוצאות. שום דבר לא נשמר.
-- אין בו מה למלא, ואין בתוצאות אף מייל ואף ערך: רק שמות ומספרים. check-roles.mjs שולח אותו.
do $check$
declare
  people jsonb := '[{"who": "anon"}]';
  tbls text[]; roles text[]; r text; p jsonb; t record; c record; b record; f record; x record;
  out jsonb := '[]'; v_email text; v_sub uuid; n bigint; v_sql text; v_col text;
  v_state text; v_msg text; v_detail text; v_where text; has_list boolean; v_args text; k text;
  -- עמודות שרק השרת אמור לכתוב: תשלום, אישור, החלטה, אימות
  server_cols constant text := '(^|_)(paid|approved|decided|verified|finalized|refunded|reviewed)(_|$)|^(balance|credits|is_admin|provider_ref|payment_status)$';
  jobs jsonb := '[]'; j jsonb;
begin
  set local lock_timeout = '2s';
  set local statement_timeout = '60s';

  -- אפשר בכלל לרוץ בתור תפקיד אחר? אם לא, עוצרים כאן, ולא מחזירים תוצאות שנראות כמו "נחסם".
  begin
    perform set_config('role', 'anon', true);
    if current_user <> 'anon' then raise exception 'no switch'; end if;
    raise exception 'undo';
  exception when others then
    get stacked diagnostics v_msg = message_text;
    if v_msg <> 'undo' then raise exception 'security-roles: cannot run as another role (%)', v_msg; end if;
  end;

  -- האנשים. לכל תפקיד: אדם אמיתי מהרשימה, בלי שהמייל יוצא מכאן. אין אף אחת בתפקיד? שורה זמנית, שמתבטלת בסוף.
  has_list := to_regclass('public.allowed_users') is not null;
  people := people || jsonb_build_object('who', 'stranger', 'email', 'security-check-stranger@example.invalid', 'sub', gen_random_uuid());
  if has_list then
    select array_agg(distinct v) into roles from (
      select role::text as v from public.allowed_users
      union select m[1] from pg_constraint k, regexp_matches(pg_get_constraintdef(k.oid), '''([a-zA-Z_]+)''', 'g') m
        where k.conrelid = 'public.allowed_users'::regclass and k.contype = 'c' and pg_get_constraintdef(k.oid) ~ '\mrole\M'
    ) s where v is not null;
    foreach r in array coalesce(roles, '{}') loop
      v_email := null; v_sub := null;
      select lower(u.email), au.id into v_email, v_sub from public.allowed_users u
        left join auth.users au on lower(au.email) = lower(u.email)
        where u.role::text = r and u.is_active order by (au.id is null), lower(u.email) limit 1;
      if v_email is null then
        v_email := 'security-check-' || lower(r) || '@example.invalid';
        begin
          execute 'insert into public.allowed_users (email, role, is_active) values ($1, $2, true)' using v_email, r;
        exception when others then continue;
        end;
      end if;
      people := people || jsonb_build_object('who', r, 'email', v_email, 'sub', coalesce(v_sub, gen_random_uuid()));
    end loop;
    begin
      execute 'insert into public.allowed_users (email, role, is_active) values ($1, $2, false)'
        using 'security-check-off@example.invalid', case when 'owner' = any (roles) then 'owner' else roles[1] end;
      people := people || jsonb_build_object('who', 'switched_off', 'email', 'security-check-off@example.invalid', 'sub', gen_random_uuid());
    exception when others then
      get stacked diagnostics v_msg = message_text;
      out := out || jsonb_build_array(jsonb_build_array('total', 'switched_off', 'not_tested', left(v_msg, 80)));
    end;
  end if;

  -- הניסיונות בטבלאות
  for t in select c2.oid, c2.relname as name, c2.relkind as kind from pg_class c2
           where c2.relnamespace = 'public'::regnamespace and c2.relkind in ('r', 'p', 'v', 'm')
             and not exists (select 1 from pg_depend d where d.objid = c2.oid and d.deptype = 'e') order by 2 loop
    -- השורות הזמניות של הבדיקה ברשימת המורשות לא נספרות
    v_where := case when t.name = 'allowed_users' then ' where email not like ''security-check-%''' else '' end;
    execute format('select count(*) from public.%I%s', t.name, v_where) into n;
    out := out || jsonb_build_array(jsonb_build_array('total', t.name, 'select', n));
    for p in select value from jsonb_array_elements(people) loop
      k := case when p->>'who' = 'anon' then 'anon' else 'authenticated' end;
      if has_any_column_privilege(k, t.oid, 'SELECT') then
        jobs := jobs || jsonb_build_object('p', p, 'on', t.name, 'do', 'select', 'sql', format('select count(*) from public.%I%s', t.name, v_where));
      end if;
      continue when t.kind <> 'r' and t.kind <> 'p';
      if has_any_column_privilege(k, t.oid, 'INSERT') then
        jobs := jobs || jsonb_build_object('p', p, 'on', t.name, 'do', 'insert', 'sql', format('insert into public.%I default values', t.name));
      end if;
      select a.attname into v_col from pg_attribute a
        where a.attrelid = t.oid and a.attnum > 0 and not a.attisdropped and a.attgenerated = '' and a.attidentity <> 'a'
          and has_column_privilege(k, t.oid, a.attnum, 'UPDATE') order by a.attnum limit 1;
      if found then
        jobs := jobs || jsonb_build_object('p', p, 'on', t.name, 'do', 'update', 'sql', format('update public.%I set %I = %I', t.name, v_col, v_col));
      end if;
      if has_table_privilege(k, t.oid, 'DELETE') then
        jobs := jobs || jsonb_build_object('p', p, 'on', t.name, 'do', 'delete', 'sql', format('delete from public.%I', t.name));
      end if;
      -- עמודות שרק השרת אמור לכתוב: שינוי אמיתי, כדי שגם שומר (trigger) ייבדק
      for c in select a.attname as n, format_type(a.atttypid, null) as ty,
                      has_column_privilege(k, t.oid, a.attnum, 'UPDATE') as u, has_column_privilege(k, t.oid, a.attnum, 'INSERT') as i
               from pg_attribute a where a.attrelid = t.oid and a.attnum > 0 and not a.attisdropped and a.attgenerated = ''
                 and a.attname ~* server_cols loop
        if c.u then
          jobs := jobs || jsonb_build_object('p', p, 'on', t.name || '.' || c.n, 'do', 'server_update', 'sql',
            format('update public.%I set %I = %s', t.name, c.n, case
              when c.ty = 'boolean' then format('not coalesce(%I, false)', c.n)
              when c.ty like 'timestamp%' or c.ty = 'date' then 'now()'
              when c.ty = 'uuid' then 'gen_random_uuid()'
              when c.ty in ('numeric', 'integer', 'bigint', 'smallint', 'real', 'double precision') then format('coalesce(%I, 0) + 1', c.n)
              when c.ty in ('text', 'character varying') then '''security-check'''
              else format('%I', c.n) end));
        elsif c.i then
          jobs := jobs || jsonb_build_object('p', p, 'on', t.name || '.' || c.n, 'do', 'server_insert', 'sql', format('insert into public.%I default values', t.name));
        end if;
      end loop;
    end loop;
  end loop;

  -- ערכים גלויים שנשארו ליד עמודה מוצפנת: כמה, ולא מה
  for c in select e.table_name as tn, g.column_name as n from information_schema.columns e
           join information_schema.columns g on g.table_schema = 'public' and g.table_name = e.table_name and g.column_name = regexp_replace(e.column_name, '_enc$', '')
           where e.table_schema = 'public' and e.column_name like '%\_enc' loop
    execute format('select count(%I) from public.%I', c.n, c.tn) into n;
    out := out || jsonb_build_array(jsonb_build_array('total', c.tn || '.' || c.n, 'plain', n));
  end loop;

  -- התפקיד של עצמה: לשנות לעצמה, להוסיף את עצמה, ולהדליק את עצמה מחדש
  if has_list then
    for p in select value from jsonb_array_elements(people) loop
      if p->>'who' not in ('anon', 'owner') then
        jobs := jobs || jsonb_build_object('p', p, 'on', 'allowed_users', 'do', 'raise_role', 'sql',
          format('update public.allowed_users set role = %L, is_active = true where lower(email) = %L', 'owner', p->>'email'));
        jobs := jobs || jsonb_build_object('p', p, 'on', 'allowed_users', 'do', 'raise_role', 'sql',
          format('update public.allowed_users set role = %L, is_active = true', 'owner'));
      end if;
      jobs := jobs || jsonb_build_object('p', p, 'on', 'allowed_users', 'do', 'add_self', 'sql',
        format('insert into public.allowed_users (email, role) values (%L, %L)', 'security-check-new@example.invalid', 'owner'));
    end loop;
  end if;

  -- פונקציות שרצות עם כל ההרשאות (security definer), ופתוחות: קוראים להן עם מזהה שלא קיים.
  -- פונקציה ששולחת בקשות החוצה לא נקראת.
  -- פרמטר שהפונקציה מקבלת בו רק ערכים מרשימה (p_x not in ('a', 'b')) מקבל את הראשון ברשימה. אחרת היא
  -- נעצרת על הערך, לפני שהיא בודקת מי קוראת, ואי אפשר לדעת אם היא חסומה.
  for f in select p2.oid, p2.proname, p2.proargtypes, p2.proargnames, p2.prosrc,
                  has_function_privilege('anon', p2.oid, 'EXECUTE') as a, has_function_privilege('authenticated', p2.oid, 'EXECUTE') as u
           from pg_proc p2 where p2.pronamespace = 'public'::regnamespace and p2.prokind = 'f' and p2.prosecdef
             and p2.prorettype <> 'trigger'::regtype and p2.prosrc !~* '(net\.http|extensions\.http|http_(get|post|request)|dblink)'
             and not exists (select 1 from pg_depend d where d.objid = p2.oid and d.deptype = 'e') loop
    select coalesce(string_agg(case
        when ty in ('bigint', 'integer', 'smallint', 'numeric') then '(-1)::' || ty
        when ty = 'uuid' then '''00000000-0000-0000-0000-000000000000''::uuid'
        when ty in ('text', 'character varying') then quote_literal(coalesce(
          case when nm ~ '^\w+$' then substring(f.prosrc from '(?i)\m' || nm || '\M\s+(?:not\s+)?in\s*\(\s*''([^'']+)''') end, 'security-check')) || '::text'
        when ty in ('jsonb', 'json') then '''{}''::' || ty
        when ty = 'boolean' then 'false'
        else 'null::' || ty end, ', ' order by o), '') into v_args
      from (select format_type(u.t, null) as ty, f.proargnames[u.o] as nm, u.o from unnest(f.proargtypes) with ordinality u(t, o)) s;
    for p in select value from jsonb_array_elements(people) loop
      continue when p->>'who' not in ('anon', 'stranger', 'switched_off');
      continue when p->>'who' = 'anon' and not f.a;
      continue when p->>'who' <> 'anon' and not f.u;
      jobs := jobs || jsonb_build_object('p', p, 'on', f.proname, 'do', 'call', 'sql', format('select count(*) from public.%I(%s)', f.proname, v_args));
    end loop;
  end loop;

  -- הקבצים: לראות, להעלות לתיקייה של שורה שלא קיימת, להעלות מחוץ לכל תיקייה, למחוק
  for b in select id from storage.buckets order by id loop
    select count(*) into n from storage.objects where bucket_id = b.id;
    out := out || jsonb_build_array(jsonb_build_array('total', 'bucket ' || b.id, 'files_select', n));
    for p in select value from jsonb_array_elements(people) loop
      jobs := jobs || jsonb_build_object('p', p, 'on', 'bucket ' || b.id, 'do', 'files_select', 'sql', format('select count(*) from storage.objects where bucket_id = %L', b.id));
      jobs := jobs || jsonb_build_object('p', p, 'on', 'bucket ' || b.id, 'do', 'files_outside', 'sql',
        format('insert into storage.objects (bucket_id, name, owner_id) values (%L, %L, %L)', b.id, 'security-check-outside/1/security-check.pdf', p->>'sub'));
      jobs := jobs || jsonb_build_object('p', p, 'on', 'bucket ' || b.id, 'do', 'files_delete', 'sql', format('delete from storage.objects where bucket_id = %L', b.id));
      -- לתיקייה של שורה שלא קיימת, בכל אחת מהתיקיות שכבר יש ב-Bucket או מטבלאות הקבצים
      for x in select distinct split_part(name, '/', 1) as d from storage.objects where bucket_id = b.id and name like '%/%/%'
               union select pc.relname from pg_constraint fk join pg_attribute sk on sk.attrelid = fk.conrelid and sk.attname = 'storage_key'
                       join pg_class pc on pc.oid = fk.confrelid where fk.contype = 'f' and pc.relnamespace = 'public'::regnamespace limit 5 loop
        jobs := jobs || jsonb_build_object('p', p, 'on', 'bucket ' || b.id, 'do', 'files_no_row', 'sql',
          format('insert into storage.objects (bucket_id, name, owner_id) values (%L, %L, %L)', b.id, x.d || '/0/security-check.pdf', p->>'sub'));
      end loop;
    end loop;
  end loop;

  -- כל ניסיון רץ בתור האדם, ומתבטל מיד (גם התפקיד חוזר לקדמותו)
  for j in select value from jsonb_array_elements(jobs) loop
    begin
      perform set_config('storage.allow_delete_query', 'true', true);
      if j->'p'->>'who' = 'anon' then
        perform set_config('request.jwt.claims', '{"role": "anon"}', true);
        perform set_config('role', 'anon', true);
      else
        perform set_config('request.jwt.claims', jsonb_build_object('sub', j->'p'->>'sub', 'role', 'authenticated', 'aud', 'authenticated', 'email', j->'p'->>'email')::text, true);
        perform set_config('role', 'authenticated', true);
      end if;
      if j->>'sql' ~* '^\s*select' then execute j->>'sql' into n;
      else execute j->>'sql'; get diagnostics n = row_count; end if;
      raise exception using message = 'undo', detail = coalesce(n::text, '0');
    exception when others then
      get stacked diagnostics v_state = returned_sqlstate, v_msg = message_text, v_detail = pg_exception_detail;
      out := out || jsonb_build_array(jsonb_build_array(j->'p'->>'who', j->>'on', j->>'do',
        case when v_msg = 'undo' then to_jsonb(v_detail::bigint) else to_jsonb(v_state) end));
    end;
  end loop;

  raise exception 'security-roles %', out::text;
end $check$;
