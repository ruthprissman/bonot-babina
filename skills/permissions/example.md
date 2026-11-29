# דוגמה: ההרשאות במערכת ניהול לקוחות

עסק בדוי, "אופק · ייעוץ וליווי לעסקים". כל השמות, המיילים והפרטים מומצאים. שני תפקידים: בעלת העסק (`owner`) ועוזרת (`assistant`). שש טבלאות, וגישה זמנית פתוחה בכולן ממפגש 3.

## 1. מה כתוב בתכנון

"מי רואה ומשנה מה", מ"תכנון המערכת.md":

| | לקוחות | תיעוד | תזכורות | הצעות מחיר | הערות פרטיות |
|---|---|---|---|---|---|
| בעלת העסק | רואה, מוסיפה, משנה, מוחקת | רואה, מוסיפה | רואה הכול, קובעת לכל אחת | רואה, מוסיפה, משנה | רואה, כותבת, מוחקת |
| עוזרת | רואה, מוסיפה, משנה (לא מוחקת) | רואה, מוסיפה | רואה ומסמנת הכול | לא רואה | לא רואה |

- **רגיש:** טלפונים ומיילים של לקוחות, סכומים, והערות פרטיות. הצעות המחיר וההערות הפרטיות לא נשלחות למחשב של העוזרת בכלל.
- **איך נכנסים:** שתיהן עם גוגל. כל מייל אחר רואה "אין לך גישה למערכת הזו".
- ב"תכנון הטבלאות.md": מחיקת לקוחה היא סימון "נמחקה". ואת רשימת המורשות רק בעלת העסק רואה.

## 2. מה Claude מציע, ולמה

| טבלה | מי רואה ומשנה | איך מגנים | למה |
|---|---|---|---|
| לקוחות | שתיהן רואות, מוסיפות ומשנות | כלל לכל פעולה עם `is_allowed()`. בלי הרשאת מחיקה לאף אחת | מחיקה כאן היא סימון "נמחקה", ולכן מחיקה אמיתית לא צריכה להיות אפשרית |
| לקוחות, הסימון "נמחקה" | רק בעלת העסק | שומר לפני כל שינוי | כלל גישה רואה רק את השורה אחרי השינוי. הוא לא יודע שהעוזרת שינתה בדיוק את השדה הזה |
| תיעוד | שתיהן רואות ומוסיפות | כלל קריאה וכלל הוספה. בלי הרשאה לשינוי ולמחיקה | בתכנון אף אחת לא משנה תיעוד |
| תזכורות | שתיהן רואות, קובעות ומסמנות | כלל קריאה, הוספה ושינוי | |
| הצעות מחיר | רק בעלת העסק | כלל אחד עם `has_role('owner')`, ובלי הרשאת מחיקה | השורות לא נשלחות למחשב של העוזרת בכלל |
| הערות פרטיות | רק בעלת העסק | כלל אחד עם `has_role('owner')`. הרשאה לקריאה, הוספה ומחיקה, בלי שינוי | |
| רשימת המורשות | בעלת העסק רואה. כל אחת רואה את השורה שלה | "self read" ו-"owner read". שינויים רק דרך Claude, עם הטוקן | כך המערכת יודעת מה להראות לכל אחת |
| "של מי" ו"מי תיעדה" במסכים | שתיהן רואות | `allowed_user_roles()`: מזהה ותפקיד בלבד | המסכים "היום" והכרטיס מראים לעוזרת "בעלת העסק" ליד תזכורת, אבל היא לא רואה את רשימת המורשות. בלי הפונקציה, המסך "היום" שלה נשבר |

**הצעות המחיר וההערות הפרטיות בטבלאות נפרדות?** כך בחרה בעלת העסק בתכנון הטבלאות, והכללים משתמשים בזה. זו הבחירה של התכנון הזה, ולא כלל. באותה מערכת, הסימון "נמחקה" נשמר בטבלת הלקוחות ומוגן בשומר, ו"של מי" מוגן בפונקציה.

**שאלה אחת, כי התכנון שותק:** "העוזרת יכולה לקבוע תזכורת גם לך, או רק לעצמה? אם לא אכפת לך, אני מציע שגם לך: ככה היא מעבירה אלייך משימה." בדוגמה התשובה "גם לי", ולכן אין כלל נוסף.

## 3. השורות ברשימה

ברשימה שתי שורות לדוגמה, ושתי טבלאות מצביעות עליהן (מי תיעדה, של מי התזכורת). לכן Claude מעדכן אותן במקום, עם הטוקן:

```sql
update public.allowed_users set email = lower('<המייל של בעלת העסק>'), is_active = true where id = 1;
update public.allowed_users set email = lower('<החשבון השני>'), is_active = true where id = 2;
```

## 4. הקובץ הראשון: `supabase/migrations/20261130200000_allowed_users.sql`

```sql
-- רשימת המורשות ופונקציות העזר. הקובץ לא סוגר כלום: הגישה הזמנית נשארת עד הקובץ הבא.
begin;

alter table public.allowed_users add column if not exists full_name text;
alter table public.allowed_users add column if not exists is_active boolean default true;
-- הייחוד על המייל כבר קיים: allowed_users_email_uq, על lower(email)
alter table public.allowed_users enable row level security;

create or replace function public.is_allowed() returns boolean
  language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.allowed_users
    where email = lower(auth.jwt() ->> 'email') and is_active = true
  );
$$;

create or replace function public.has_role(p_role text) returns boolean
  language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.allowed_users
    where email = lower(auth.jwt() ->> 'email') and is_active = true and role = p_role
  );
$$;

grant execute on function public.is_allowed() to authenticated, service_role;
grant execute on function public.has_role(text) to authenticated, service_role;

-- "של מי" ו"מי תיעדה" במסכים: מזהה ותפקיד, בלי מייל
create or replace function public.allowed_user_roles()
returns table (id bigint, role text)
language sql stable security definer set search_path = public as $$
  select u.id, u.role from public.allowed_users u where public.is_allowed();
$$;
revoke all on function public.allowed_user_roles() from public, anon;
grant execute on function public.allowed_user_roles() to authenticated, service_role;

drop policy if exists "self read allowed_users" on public.allowed_users;
create policy "self read allowed_users" on public.allowed_users
  for select to authenticated using (email = lower((select auth.jwt()) ->> 'email'));
drop policy if exists "owner read allowed_users" on public.allowed_users;
create policy "owner read allowed_users" on public.allowed_users
  for select to authenticated using ((select public.has_role('owner')));
grant select on public.allowed_users to authenticated;
grant all on public.allowed_users to service_role;

commit;
```

## 5. המסכים

- **`app/src/api.ts`:** פונקציה שמביאה את השורה שלה, `allowed_users?select=id,role,full_name,is_active&email=eq.<המייל>`. ופונקציה שמביאה את `rpc/allowed_user_roles`.
- **התזכורות וההיסטוריה:** במקום `assignee:allowed_users(role)` ו-`by:allowed_users(role)`, מביאים `assigned_to` ו-`by_user_id`, ומתאימים לתפקיד מתוך `allowed_user_roles`. בלי זה, אצל העוזרת השדה חוזר ריק בתזכורות של בעלת העסק, והמסך "היום" נשבר, כי הוא קורא `r.assignee.role`.
- **`app/src/App.tsx`:** אחרי הדפים הציבוריים ומסך הכניסה, טעינה, ואז "אין לך גישה למערכת הזו" או המסכים.
- **הכרטיס:** הצעות המחיר וההערות הפרטיות מבוקשות ומוצגות רק לבעלת העסק, עם "רק את רואה". אצל העוזרת הן לא מבוקשות בכלל.
- **מחיקת לקוחה,** כשתיבנה: הכפתור רק לבעלת העסק.

## 6. הקובץ השני: `supabase/migrations/20261130201000_close_temp_open.sql`

```sql
-- סוגרים את הגישה הזמנית: כללי גישה לפי "מי רואה ומשנה מה" בתכנון
begin;

-- 1. הגישה הזמנית יוצאת
drop policy if exists temp_open_select on public.allowed_users;
do $$
declare t text;
begin
  foreach t in array array['clients', 'interactions', 'reminders', 'quotes', 'private_notes'] loop
    execute format('drop policy if exists temp_open_select on public.%I', t);
    execute format('drop policy if exists temp_open_insert on public.%I', t);
    execute format('drop policy if exists temp_open_update on public.%I', t);
  end loop;
end $$;

-- 2. הרשאות לטבלה, ממצב ריק וידוע. keep_alive לא ברשימה.
revoke all on public.allowed_users, public.clients, public.interactions,
              public.reminders, public.quotes, public.private_notes from anon, authenticated;
grant select                 on public.allowed_users to authenticated;
grant select, insert, update on public.clients       to authenticated;
grant select, insert         on public.interactions  to authenticated;
grant select, insert, update on public.reminders     to authenticated;
grant select, insert, update on public.quotes        to authenticated;
grant select, insert, delete on public.private_notes to authenticated;
grant all on public.allowed_users, public.clients, public.interactions,
             public.reminders, public.quotes, public.private_notes to service_role;

-- 3. כללי הגישה
-- לקוחות: שתיהן רואות, מוסיפות ומשנות. הסימון "נמחקה": השומר בסעיף 4
drop policy if exists "allowed read clients" on public.clients;
create policy "allowed read clients" on public.clients
  for select to authenticated using ((select public.is_allowed()));
drop policy if exists "allowed add clients" on public.clients;
create policy "allowed add clients" on public.clients
  for insert to authenticated with check ((select public.is_allowed()));
drop policy if exists "allowed change clients" on public.clients;
create policy "allowed change clients" on public.clients
  for update to authenticated using ((select public.is_allowed())) with check ((select public.is_allowed()));

-- תיעוד: שתיהן רואות ומוסיפות
drop policy if exists "allowed read interactions" on public.interactions;
create policy "allowed read interactions" on public.interactions
  for select to authenticated using ((select public.is_allowed()));
drop policy if exists "allowed add interactions" on public.interactions;
create policy "allowed add interactions" on public.interactions
  for insert to authenticated with check ((select public.is_allowed()));

-- תזכורות: שתיהן רואות, קובעות ומסמנות
drop policy if exists "allowed read reminders" on public.reminders;
create policy "allowed read reminders" on public.reminders
  for select to authenticated using ((select public.is_allowed()));
drop policy if exists "allowed add reminders" on public.reminders;
create policy "allowed add reminders" on public.reminders
  for insert to authenticated with check ((select public.is_allowed()));
drop policy if exists "allowed change reminders" on public.reminders;
create policy "allowed change reminders" on public.reminders
  for update to authenticated using ((select public.is_allowed())) with check ((select public.is_allowed()));

-- הצעות מחיר והערות פרטיות: רק בעלת העסק. אילו פעולות, קובעות ההרשאות בסעיף 2
drop policy if exists "owner all quotes" on public.quotes;
create policy "owner all quotes" on public.quotes
  for all to authenticated
  using ((select public.has_role('owner'))) with check ((select public.has_role('owner')));
drop policy if exists "owner all private_notes" on public.private_notes;
create policy "owner all private_notes" on public.private_notes
  for all to authenticated
  using ((select public.has_role('owner'))) with check ((select public.has_role('owner')));

-- 4. הסימון "נמחקה": רק בעלת העסק
create or replace function public.clients_guard() returns trigger
  language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.has_role('owner')
     and (case when tg_op = 'INSERT' then coalesce(new.is_deleted, false)
               else new.is_deleted is distinct from old.is_deleted end) then
    raise exception 'owner_only_field' using errcode = '42501';
  end if;
  return new;
end $$;
revoke all on function public.clients_guard() from public, anon, authenticated;
drop trigger if exists clients_guard on public.clients;
create trigger clients_guard before insert or update on public.clients
  for each row execute function public.clients_guard();

-- 5. לפני השמירה: בעלת העסק עדיין רואה את השורה שלה
do $guard$
declare v_owner text; v_msg text;
begin
  select email into v_owner from public.allowed_users
   where role = 'owner' and is_active = true order by id limit 1;
  if v_owner is null then
    raise exception 'lockout-guard: אין ברשימה שורה פעילה של בעלת העסק';
  end if;
  begin
    perform set_config('role', 'authenticated', true);
    perform set_config('request.jwt.claims', jsonb_build_object(
      'sub', md5(v_owner)::uuid, 'role', 'authenticated', 'email', v_owner)::text, true);
    if not exists (select 1 from public.allowed_users where email = v_owner)
       or not public.has_role('owner') then
      raise exception 'lockout-guard: בעלת העסק לא תראה את השורה שלה';
    end if;
    if not exists (select 1 from public.clients) then
      raise exception 'lockout-guard: בעלת העסק לא תראה את הלקוחות';
    end if;
    raise exception 'undo';
  exception when others then
    get stacked diagnostics v_msg = message_text;
    if v_msg <> 'undo' then raise exception '%', v_msg; end if;
  end;
end $guard$;

commit;
```

## 7. הבדיקה במסד: מה צריך לצאת

בטבלאות: 11 לקוחות, 19 תיעודים, 8 תזכורות, 5 הצעות מחיר, 4 הערות פרטיות, 2 מורשות.

| | בעלת העסק | עוזרת | לא ברשימה | בלי כניסה |
|---|---|---|---|---|
| לקוחות | רואה 11 · מוסיפה · משנה 11 · מחיקה: אין הרשאה | כמו בעלת העסק | רואה 0 · הוספה נחסמה · משנה 0 · מחיקה: אין הרשאה | אין הרשאה לשום פעולה |
| תיעוד | רואה 19 · מוסיפה · שינוי ומחיקה: אין הרשאה | כמו בעלת העסק | רואה 0 · הוספה נחסמה | אין הרשאה |
| תזכורות | רואה 8 · מוסיפה · משנה 8 · מחיקה: אין הרשאה | כמו בעלת העסק | רואה 0 · הוספה נחסמה · משנה 0 | אין הרשאה |
| הצעות מחיר | רואה 5 · מוסיפה · משנה 5 · מחיקה: אין הרשאה | רואה 0 · הוספה נחסמה · משנה 0 | כמו העוזרת | אין הרשאה |
| הערות פרטיות | רואה 4 · מוסיפה · שינוי: אין הרשאה · מוחקת 4 | רואה 0 · הוספה נחסמה · מוחקת 0 | כמו העוזרת | אין הרשאה |
| רשימת המורשות | רואה 2 · שינוי: אין הרשאה | רואה 1, את עצמה | רואה 0 | אין הרשאה |
| מזוהה בתפקיד שלה | כן | כן | לא | |
| `allowed_user_roles()` | 2 | 2 | 0 | אין הרשאה |
| מסמנת לקוחה כנמחקה | עובר | נחסם: `owner_only_field` | | |

הכללים המיוחדים שנוספו לבדיקה (חלק 3 בקובץ הבדיקה):

```json
{"who": "owner",     "what": "מסמנת לקוחה כנמחקה", "sql": "update public.clients set is_deleted = true where id = (select min(id) from public.clients)"},
{"who": "assistant", "what": "מסמנת לקוחה כנמחקה", "sql": "update public.clients set is_deleted = true where id = (select min(id) from public.clients)"},
{"who": "owner",     "what": "allowed_user_roles", "sql": "select count(*) from public.allowed_user_roles()"},
{"who": "assistant", "what": "allowed_user_roles", "sql": "select count(*) from public.allowed_user_roles()"},
{"who": "stranger",  "what": "allowed_user_roles", "sql": "select count(*) from public.allowed_user_roles()"},
{"who": "anon",      "what": "allowed_user_roles", "sql": "select count(*) from public.allowed_user_roles()"}
```

**לפני הסגירה** (שלב 2), אותה בדיקה מראה את הפתיחות: גם "בלי כניסה" רואה 11 לקוחות ו-5 הצעות מחיר, ומשנה אותן.

## 8. בדפדפן, מהחשבון השני

מה העוזרת בודקת בחלון הגלישה בסתר, מהבדיקות שבסוף התכנון:
1. "היום" נפתח, וליד כל תזכורת כתוב "בעלת העסק" או "עוזרת".
2. בכרטיס של רחל ברגר אין הצעות מחיר ואין הערות פרטיות.
3. גם בכתובת ישירה, `/clients/1`, הן לא מופיעות.

אחרי ש-Claude מכבה את השורה שלה: רענון, ו"אין לך גישה למערכת הזו", גם ב-`/clients/1`.
