import {
  adminClient,
  errorResponse,
  HttpError,
  json,
  preflight,
  requireUser,
  userClient,
} from '../_shared/http.ts'
import { deleteObject, headObject, loadR2Config } from '../_shared/r2.ts'
import { tableConfig } from '../_shared/files-config.ts'

/**
 * מאשר שההעלאה ל-R2 באמת הצליחה.
 *
 * ⚠️ הגודל נלקח מ-R2 ולא ממה שהדפדפן דיווח. לקוח יכול לדווח גודל שגוי,
 * ואז סכום הנפח נסחף עד שה-Bucket מתמלא בלי שהחסימה תראה זאת.
 *
 * ⚠️ הקישור להעלאה חותם רק על הכתובת, לא על הגודל ועל הסוג. לכן הם נבדקים
 * כאן, מול מה שבאמת הגיע: גדול מדי, או מסוג אחר ממה שהוצהר, נמחק.
 */
Deno.serve(async (req) => {
  const pre = preflight(req)
  if (pre) return pre

  try {
    const caller = await requireUser(req)
    const { table, fileId } = (await req.json()) ?? {}
    const cfg = tableConfig(table)
    if (!fileId) throw new HttpError(400, 'חסר מזהה קובץ')

    const { data: row, error } = await userClient(req)
      .from(cfg.table)
      .select('id, storage_key, mime_type, byte_size, uploaded_by, finalized_at')
      .eq('id', fileId)
      .maybeSingle()
    if (error) throw new Error(`קריאת הקובץ נכשלה: ${error.message}`)
    if (!row) throw new HttpError(404, 'הקובץ לא נמצא')
    if (row.uploaded_by !== caller.userId) throw new HttpError(403, 'רק מי שהעלתה את הקובץ מאשרת אותו')

    // כבר אושר (למשל לחיצה כפולה): אותה תשובה, בלי לעשות שוב.
    if (row.finalized_at) return json({ ok: true, fileId, byteSize: row.byte_size })

    const r2 = loadR2Config(cfg.access === 'public' ? 'R2_PUBLIC_BUCKET' : 'R2_BUCKET')
    const admin = adminClient()
    const actual = await headObject(r2, row.storage_key)

    if (!actual.exists) {
      // ההעלאה לא הושלמה. השורה נמחקת כדי שלא תישאר שורה יתומה שסופרת נפח.
      await admin.from(cfg.table).delete().eq('id', fileId)
      throw new HttpError(409, 'הקובץ לא הגיע לאחסון. נסי להעלות שוב.')
    }

    const tooBig = actual.size <= 0 || actual.size > cfg.maxBytes
    const wrongType = actual.contentType !== row.mime_type
    if (tooBig || wrongType) {
      // קודם R2, ואז השורה: כך לא נשאר ב-R2 קובץ שאף שורה לא מצביעה עליו.
      if (!(await deleteObject(r2, row.storage_key).catch(() => false))) {
        throw new Error(`מחיקת קובץ שנדחה מ-R2 נכשלה: ${fileId}`)
      }
      await admin.from(cfg.table).delete().eq('id', fileId)
      throw tooBig
        ? new HttpError(413, 'הקובץ גדול מדי, ולא נשמר.')
        : new HttpError(415, 'סוג הקובץ לא תואם למה שנבחר, ולא נשמר.')
    }

    // ⚠️ עדכון אחד, לא שניים: הגודל האמיתי והאישור נכתבים יחד.
    const { error: finalizeError } = await admin
      .from(cfg.table)
      .update({ byte_size: actual.size, finalized_at: new Date().toISOString() })
      .eq('id', fileId)
    if (finalizeError) throw new Error(`אישור הקובץ נכשל: ${finalizeError.message}`)

    return json({ ok: true, fileId, byteSize: actual.size })
  } catch (error) {
    return errorResponse(error)
  }
})
