import { errorResponse, HttpError, json, preflight, requireUser, userClient } from '../_shared/http.ts'
import { loadR2Config, presignUrl } from '../_shared/r2.ts'
import { tableConfig, VIEWABLE_TYPES } from '../_shared/files-config.ts'

/**
 * קישור קצר־מועד לקובץ ב-Bucket הפרטי.
 *
 * אין כתובת ציבורית קבועה. הקישור נוצר רק אחרי בדיקת הרשאה, ופג תוך חמש
 * דקות — מספיק לפתוח, קצר מכדי לשתף הלאה. (קובץ שנפתח, אפשר לשמור.)
 *
 * ⚠️ רק סוג מהרשימה הלבנה (VIEWABLE_TYPES) נפתח בדפדפן. כל סוג אחר יורד כקובץ,
 * כדי שקובץ HTML או SVG שהועלה לא יוצג כמו דף ויריץ קוד.
 */
const EXPIRES_SECONDS = 300

Deno.serve(async (req) => {
  const pre = preflight(req)
  if (pre) return pre

  try {
    await requireUser(req)
    const { table, fileId, disposition = 'inline' } = (await req.json()) ?? {}
    const cfg = tableConfig(table)
    if (cfg.access !== 'private') throw new HttpError(400, 'לקבצים ב-Bucket הציבורי יש כתובת קבועה')
    if (!fileId) throw new HttpError(400, 'חסר מזהה קובץ')

    // ⚠️ דרך לקוח המשתמשת ולא ה-admin: ה-RLS מוודא שהיא בכלל רשאית לראות את השורה.
    const { data: row, error } = await userClient(req)
      .from(cfg.table)
      .select('id, storage_key, original_name, mime_type')
      .eq('id', fileId)
      .not('finalized_at', 'is', null)
      .maybeSingle()
    if (error) throw new Error(`קריאת הקובץ נכשלה: ${error.message}`)
    if (!row) throw new HttpError(404, 'הקובץ לא נמצא, או שאין לך הרשאה לראות אותו')

    const inline = disposition === 'inline' && VIEWABLE_TYPES.has(row.mime_type)
    const filename = row.original_name.replace(/["\r\n]/g, '')
    const url = await presignUrl(loadR2Config('R2_BUCKET'), 'GET', row.storage_key, EXPIRES_SECONDS, {
      'response-content-disposition': `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(filename)}`,
      'response-content-type': inline ? row.mime_type : 'application/octet-stream',
    })

    return json({
      url,
      expiresInSeconds: EXPIRES_SECONDS,
      filename: row.original_name,
      mimeType: row.mime_type,
      inline,
    })
  } catch (error) {
    return errorResponse(error)
  }
})
