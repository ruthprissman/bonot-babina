-- הדפוסים לשלב 5 בסקיל input-validation: האילוצים במסד.
-- <t> = הטבלה, <col> = העמודה. השמות: chk_<t>_<col>_<כלל>.
--
-- ⚠️ לעולם לא על עמודה שנגמרת ב-_enc (ערך מוצפן), ולא על טבלאות היומנים.
-- ⚠️ התנאי בספירה (חלק 1) והתנאי באילוץ (חלק 2) זהים בדיוק. אחרת הספירה מטעה.


-- ── חלק 1: ספירה, רק קריאה. מדפיסים מספר, ועד 20 מספרי id. בלי ערכים. ──────────

select count(*) as "לא עומדות בכלל",
       (array_agg(id order by id))[1:20] as "עד 20 מספרים"
from public.<t>
where not (<התנאי>);
-- כשהתנאי יכול להיות null (למשל עמודה ריקה בכלל של צורה), "not (null)" לא נספר.
-- לכן התנאים למטה כתובים כך שעמודה ריקה מחזירה true או false, אף פעם לא null.


-- ── חלק 2: התנאים, לפי הכלל ───────────────────────────────────────────────────

-- שדה חובה (טקסט): לא null, ולא רווחים בלבד.
--   התנאי: <col> is not null and btrim(<col>) <> ''
alter table public.<t> add constraint chk_<t>_<col>_required
  check (<col> is not null and btrim(<col>) <> '');
-- אם אין שורות ריקות בכלל, אפשר גם: alter table public.<t> alter column <col> set not null;

-- אורך מרבי.
--   התנאי: <col> is null or char_length(<col>) <= <max>
alter table public.<t> add constraint chk_<t>_<col>_length
  check (<col> is null or char_length(<col>) <= <max>);

-- טלפון: הספרות שבתוכו, מתחיל ב-0, 9 או 10 ספרות. מקפים ורווחים מותרים, כך ששורות
-- ישנות כמו 050-1234567 עומדות בכלל. ריק מותר (אם הוא חובה, גם הכלל של שדה חובה).
--   התנאי: <col> is null or <col> = '' or regexp_replace(<col>, '[^0-9]', '', 'g') ~ '^0[0-9]{8,9}$'
alter table public.<t> add constraint chk_<t>_<col>_format
  check (<col> is null or <col> = '' or regexp_replace(<col>, '[^0-9]', '', 'g') ~ '^0[0-9]{8,9}$');

-- מייל: בלי רווחים, @ אחד, ונקודה אחריו. ריק מותר.
--   התנאי: <col> is null or <col> = '' or <col> ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
alter table public.<t> add constraint chk_<t>_<col>_format
  check (<col> is null or <col> = '' or <col> ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$');

-- מספר בטווח (סכום, כמות).
--   התנאי: <col> is null or <col> >= 0
alter table public.<t> add constraint chk_<t>_<col>_range
  check (<col> is null or <col> >= 0);

-- בחירה מרשימה, כשאין כבר enum או אילוץ.
--   התנאי: <col> is null or <col> in ('<א>', '<ב>', '<ג>')
alter table public.<t> add constraint chk_<t>_<col>_allowed
  check (<col> is null or <col> in ('<א>', '<ב>', '<ג>'));


-- ── חלק 3: כשיש שורות שלא עומדות בכלל, והיא בחרה ב-א ─────────────────────────
-- האילוץ חל רק על שורות חדשות ועל שינויים. השורות הישנות נשארות כמו שהן.
-- ⚠️ כל שמירה של שורה ישנה בודקת את כל השורה: מי שפותחת אותה תתבקש להשלים את השדה.

alter table public.<t> add constraint chk_<t>_<col>_<כלל>
  check (<התנאי>) not valid;

-- כשכל השורות תוקנו (הספירה מחלק 1 מחזירה 0):
-- alter table public.<t> validate constraint chk_<t>_<col>_<כלל>;


-- ── חלק 4: יישור אוטומטי (אפשרות ג), רק באישור שלה, ורק אחרי גיבוי ירוק ─────────
-- רק תיקון שלא משנה משמעות. שורה שאין לה תיקון כזה לא משתנה.

-- טלפון: רק +972 בהתחלה הופך ל-0. שאר הסימנים נשארים.
-- update public.<t>
--   set <col> = regexp_replace(btrim(<col>), '^\+?972[[:space:]-]?', '0')
--   where <col> is not null
--     and regexp_replace(<col>, '[^0-9]', '', 'g') !~ '^0[0-9]{8,9}$'
--     and regexp_replace(regexp_replace(btrim(<col>), '^\+?972[[:space:]-]?', '0'), '[^0-9]', '', 'g') ~ '^0[0-9]{8,9}$';

-- מייל: רק רווחים בקצוות ואותיות קטנות.
-- update public.<t>
--   set <col> = lower(btrim(<col>))
--   where <col> is not null and <col> <> lower(btrim(<col>));


-- ── בסוף ────────────────────────────────────────────────────────────────────────
notify pgrst, 'reload schema';
