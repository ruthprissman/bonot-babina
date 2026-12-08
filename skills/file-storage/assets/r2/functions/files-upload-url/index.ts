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
import { loadR2Config, presignUrl } from '../_shared/r2.ts'
import { storageLimitBytes, tableConfig } from '../_shared/files-config.ts'

/**
 * מכין העלאה: בודק מי מבקשת, יוצר שורה בטבלת הקבצים, ומחזיר קישור חתום
 * להעלאה ישירה מהדפדפן ל-R2.
 *
 * זרימה: files-upload-url → העלאה מהדפדפן → files-finalize.
 *
 * ⚠️ השורה נוצרת בלי finalized_at. היא הופכת לתקפה רק ב-files-finalize,
 * אחרי שהקובץ באמת הגיע ל-R2. עד אז היא לא מופיעה ברשימות.
 */
const UPLOAD_SECONDS = 600

Deno.serve(async (req) => {
  const pre = preflight(req)
  if (pre) return pre

  try {
    const caller = await requireUser(req)
    const { table, parentId, filename, mimeType, byteSize } = (await req.json()) ?? {}
    const cfg = tableConfig(table)

    if (parentId === undefined || parentId === null || parentId === '') {
      throw new HttpError(400, 'חסר לאיזו שורה הקובץ שייך')
    }
    if (typeof filename !== 'string' || filename.trim() === '') {
      throw new HttpError(400, 'חסר שם הקובץ')
    }
    const ext = typeof mimeType === 'string' ? cfg.types[mimeType] : undefined
    if (!ext) {
      throw new HttpError(
        415,
        `סוג הקובץ לא נתמך. אפשר להעלות: ${Object.values(cfg.types).join(', ').toUpperCase()}.`,
      )
    }
    const size = Number(byteSize)
    if (!Number.isFinite(size) || size <= 0) throw new HttpError(400, 'הקובץ ריק')
    if (size > cfg.maxBytes) {
      throw new HttpError(413, `הקובץ גדול מדי. הגודל המרבי הוא ${Math.round(cfg.maxBytes / 1024 / 1024)}MB.`)
    }

    // מי מעלה: אותה has_role שהכללים במסד משתמשים בה.
    await requireRole(req, cfg.uploadRoles)

    // ⚠️ דרך לקוח המשתמשת: ה-RLS של הטבלה מכריע אם היא רואה את השורה. לא רואה = לא מעלה אליה.
    const { data: parent, error: parentError } = await userClient(req)
      .from(cfg.parentTable)
      .select('id')
      .eq('id', parentId)
      .maybeSingle()
    if (parentError) throw new Error(`קריאת ${cfg.parentTable} נכשלה: ${parentError.message}`)
    if (!parent) throw new HttpError(404, 'השורה לא נמצאה, או שאין לך הרשאה לראות אותה')

    const admin = adminClient()

    // ---- הגבול לכל הקבצים יחד, שהיא בחרה (system_settings) ----
    const { data: total, error: totalError } = await admin.rpc('files_total_bytes')
    if (totalError) throw new Error(`חישוב הנפח נכשל: ${totalError.message}`)
    if (Number(total ?? 0) + size > (await storageLimitBytes(admin))) {
      throw new HttpError(
        507,
        'שטח הקבצים הגיע לגבול שנקבע. צריך לפנות מקום, או להגדיל את הגבול, לפני שמעלים עוד קבצים.',
      )
    }

    // ---- השורה, והמפתח ----
    // ⚠️ המפתח נבנה כאן בשרת, בלי השם המקורי: תיקייה לכל שורה, ושם אקראי לכל קובץ.
    const id = crypto.randomUUID()
    const storageKey = `${cfg.parentTable}/${parent.id}/${id}.${ext}`
    // לוכסן או תו בקרה בשם לא משנים כלום במפתח, אבל השם עוד מגיע לכותרת ההורדה.
    const originalName =
      filename.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(-200) || `file.${ext}`

    // ⚠️ השורה נכתבת ב-service_role, כי לדפדפן אין הרשאת כתיבה לטבלה. הבדיקות
    // למעלה הן השער היחיד, ולכן הן לפני הכתיבה.
    const { error: insertError } = await admin.from(cfg.table).insert({
      id,
      [cfg.parentColumn]: parent.id,
      storage_key: storageKey,
      original_name: originalName,
      mime_type: mimeType,
      byte_size: size,
      uploaded_by: caller.userId,
    })
    if (insertError) throw new Error(`יצירת שורת הקובץ נכשלה: ${insertError.message}`)

    const r2 = loadR2Config(cfg.access === 'public' ? 'R2_PUBLIC_BUCKET' : 'R2_BUCKET')
    const uploadUrl = await presignUrl(r2, 'PUT', storageKey, UPLOAD_SECONDS)

    return json({ fileId: id, storageKey, uploadUrl, expiresInSeconds: UPLOAD_SECONDS })
  } catch (error) {
    return errorResponse(error)
  }
})
