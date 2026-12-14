import {
  adminClient,
  errorResponse,
  HttpError,
  json,
  preflight,
  requireRole,
  requireUser,
  userClient,
} from '../_shared/http.ts'
import { deleteObject, loadR2Config } from '../_shared/r2.ts'
import { tableConfig } from '../_shared/files-config.ts'

/**
 * מחיקת קובץ.
 *
 * ⚠️ סדר הפעולות אינו שרירותי: קודם R2, אחר כך המסד.
 *
 *   R2 ואז מסד — אם המסד נכשל נשארת שורה שמצביעה על קובץ שאינו קיים.
 *                מצב גלוי, שאפשר למצוא ולתקן.
 *   מסד ואז R2 — אם R2 נכשל נשאר קובץ שתופס מקום לתמיד, בלי שום שורה
 *                שמצביעה עליו. זה בדיוק המצב שמוביל ל-Bucket מלא בלי הסבר.
 */
Deno.serve(async (req) => {
  const pre = preflight(req)
  if (pre) return pre

  try {
    await requireUser(req)
    const { table, fileId } = (await req.json()) ?? {}
    const cfg = tableConfig(table)
    if (!fileId) throw new HttpError(400, 'חסר מזהה קובץ')

    // מי מוחקת: אותה has_role שהכללים במסד משתמשים בה.
    await requireRole(req, cfg.deleteRoles)

    // ⚠️ דרך לקוח המשתמשת: מוחקים רק קובץ שהיא רואה.
    const { data: row, error } = await userClient(req)
      .from(cfg.table)
      .select('id, storage_key')
      .eq('id', fileId)
      .maybeSingle()
    if (error) throw new Error(`קריאת הקובץ נכשלה: ${error.message}`)
    if (!row) throw new HttpError(404, 'הקובץ לא נמצא, או שאין לך הרשאה לראות אותו')

    const r2 = loadR2Config(cfg.access === 'public' ? 'R2_PUBLIC_BUCKET' : 'R2_BUCKET')
    const ok = await deleteObject(r2, row.storage_key).catch(() => false)
    if (!ok) {
      // השורה נשמרת, כדי שהקובץ לא יאבד את הרישום שלו.
      throw new HttpError(502, 'מחיקת הקובץ לא הצליחה, והוא נשאר במקומו. נסי שוב בעוד רגע.')
    }

    const { error: deleteError } = await adminClient().from(cfg.table).delete().eq('id', fileId)
    if (deleteError) {
      // הקובץ כבר נמחק מ-R2. השורה נשארה ומצביעה על קובץ חסר — מצב גלוי שאפשר לתקן:
      // מחיקה חוזרת עוברת (מחיקה ב-R2 של קובץ שכבר אינו שם מצליחה), ומוחקת את השורה.
      console.error(`files-delete: row kept after R2 delete: ${fileId}: ${deleteError.message}`)
      throw new HttpError(500, 'הקובץ נמחק, אבל הוא עוד מופיע ברשימה. נסי למחוק שוב.')
    }

    return json({ ok: true, fileId })
  } catch (error) {
    return errorResponse(error)
  }
})
