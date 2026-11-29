-- בדיקת ההרשאות במסד, לכל תפקיד, בלי דפדפן. שום דבר לא נשמר:
-- כל ניסיון מתבטל מיד אחרי שהוא רץ, והתוצאות חוזרות בסוף כשגיאה מכוונת שמתחילה ב-access-check.
-- מעתיקים לתיקייה הזמנית ($TEMP), לא לתיקייה של המערכת: יש בקובץ מיילים.
-- ממלאים רק את שלושת החלקים שמסומנים "למלא". את השאר לא משנים.
-- (נבדק על הדמו ב-29.11.2026, לפני הסגירה ואחריה.)
do $check$
declare
  -- למלא 1: מי בודקים. "email": null = בלי כניסה. "לא ברשימה" עם סיומת .invalid, שלא יכולה להיות של אף אחד.
  people jsonb := $j$[
    {"who": "owner",     "email": "<המייל שלה>"},
    {"who": "assistant", "email": "<המייל של החשבון השני>"},
    {"who": "stranger",  "email": "not-listed@example.invalid"},
    {"who": "anon",      "email": null}
  ]$j$;

  -- למלא 2: הטבלאות הפנימיות, בלי keep_alive
  tbls text[] := array['<טבלה>', '<טבלה>', 'allowed_users'];

  -- למלא 3: כללים מיוחדים מהתכנון, פקודה אחת לכל כלל. ולכל תפקיד: האם הוא מזוהה.
  extras jsonb := $j$[
    {"who": "owner",     "what": "מזוהה כבעלת העסק", "sql": "select public.has_role('owner')::int"},
    {"who": "assistant", "what": "מזוהה בתפקיד שלה", "sql": "select public.has_role('assistant')::int"},
    {"who": "stranger",  "what": "מזוהה כמורשית",    "sql": "select public.is_allowed()::int"}
  ]$j$;

  probes  jsonb := '[]';
  results jsonb := '[]';
  p jsonb; pr jsonb; t text; act text; col text; n bigint;
  v_state text; v_msg text; v_detail text;
begin
  -- אפשר בכלל לרוץ בתור תפקיד אחר? אם לא, עוצרים כאן, ולא מחזירים תוצאות שנראות כמו "נחסם".
  begin
    perform set_config('role', 'anon', true);
    if current_user <> 'anon' then raise exception 'no switch'; end if;
    raise exception 'undo';
  exception when others then
    get stacked diagnostics v_msg = message_text;
    if v_msg <> 'undo' then
      raise exception 'access-check: cannot run as another role (%)', v_msg;
    end if;
  end;

  -- כמה שורות יש בכל טבלה, בלי כללים
  foreach t in array tbls loop
    execute format('select count(*) from public.%I', t) into n;
    results := results || jsonb_build_object('who', 'total', 'what', t || ' select', 'ok', true, 'rows', n);
  end loop;

  -- ארבעה ניסיונות לכל אחת, בכל טבלה: לראות, להוסיף, לשנות, למחוק
  for p in select value from jsonb_array_elements(people) loop
    foreach t in array tbls loop
      select c.column_name into col
        from information_schema.columns c
       where c.table_schema = 'public' and c.table_name = t
         and c.is_identity = 'NO' and c.is_generated = 'NEVER'
       order by c.ordinal_position limit 1;
      foreach act in array array['select', 'insert', 'update', 'delete'] loop
        probes := probes || jsonb_build_object(
          'who', p->>'who', 'email', p->'email', 'what', t || ' ' || act,
          'sql', case act
                   when 'select' then format('select count(*) from public.%I', t)
                   when 'insert' then format('insert into public.%I default values', t)
                   when 'update' then format('update public.%I set %I = %I', t, col, col)
                   else format('delete from public.%I', t)
                 end);
      end loop;
    end loop;
  end loop;
  for pr in select value from jsonb_array_elements(extras) loop
    probes := probes || (pr || jsonb_build_object('email',
      (select x->'email' from jsonb_array_elements(people) x where x->>'who' = pr->>'who')));
  end loop;

  -- כל ניסיון רץ בתור האדם, ומתבטל מיד (גם התפקיד חוזר לקדמותו)
  for pr in select value from jsonb_array_elements(probes) loop
    begin
      if jsonb_typeof(pr->'email') = 'string' then
        perform set_config('role', 'authenticated', true);
        perform set_config('request.jwt.claims', jsonb_build_object(
          'sub', md5(pr->>'email')::uuid, 'role', 'authenticated', 'email', pr->>'email')::text, true);
      else
        perform set_config('role', 'anon', true);
        perform set_config('request.jwt.claims', '{"role": "anon"}', true);
      end if;
      if pr->>'sql' ~* '^\s*select' then
        execute pr->>'sql' into n;
      else
        execute pr->>'sql';
        get diagnostics n = row_count;
      end if;
      raise exception using message = 'undo', detail = coalesce(n::text, '0');  -- שאילתה שלא החזירה שורה: 0
    exception when others then
      get stacked diagnostics v_state = returned_sqlstate, v_msg = message_text, v_detail = pg_exception_detail;
      if v_msg = 'undo' then
        results := results || jsonb_build_object('who', pr->>'who', 'what', pr->>'what', 'ok', true, 'rows', v_detail::bigint);
      else
        results := results || jsonb_build_object('who', pr->>'who', 'what', pr->>'what', 'ok', false, 'state', v_state, 'msg', v_msg);
      end if;
    end;
  end loop;

  raise exception 'access-check %', results::text;
end $check$;
