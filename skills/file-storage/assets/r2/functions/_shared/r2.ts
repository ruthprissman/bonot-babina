/**
 * גישה ל-Cloudflare R2 דרך ה-S3 API, עם חתימת AWS Signature V4.
 *
 * ה-Bucket הפרטי בלי כתובת ציבורית קבועה. כל גישה נעשית בקישור חתום קצר־מועד
 * שנוצר כאן בשרת, אחרי בדיקת הרשאה.
 *
 * ⚠️ ההעלאה עצמה נעשית ישירות מהדפדפן ל-R2 בקישור חתום, ולא דרך הפונקציה.
 * קובץ יכול להיות כמה מגה־בייט, ומעבר דרך Edge Function היה נתקל
 * במגבלת גודל הבקשה ומכפיל את התעבורה.
 *
 * ⚠️ המפתחות של R2 נקראים רק כאן, בשרת, מהסודות של Supabase. לעולם לא בדפדפן.
 *
 * תבנית מהקורס: Claude מעתיק ל-supabase/functions/_shared/r2.ts כמו שהוא.
 */

const encoder = new TextEncoder()

export type R2Config = {
  accountId: string
  accessKeyId: string
  secretAccessKey: string
  bucket: string
  /** "eu" ל-Bucket שנפתח באזור השיפוט של האיחוד האירופי. ריק = רגיל. */
  jurisdiction: string | null
}

/**
 * ‏`bucketVar` הוא שם הסוד שבו שם ה-Bucket: R2_BUCKET ל-Bucket הפרטי, R2_PUBLIC_BUCKET לציבורי.
 * לכל Bucket מקום משלו: R2_JURISDICTION לפרטי, R2_PUBLIC_JURISDICTION לציבורי.
 */
export function loadR2Config(bucketVar: 'R2_BUCKET' | 'R2_PUBLIC_BUCKET' = 'R2_BUCKET'): R2Config {
  const accountId = Deno.env.get('R2_ACCOUNT_ID')
  const accessKeyId = Deno.env.get('R2_ACCESS_KEY_ID')
  const secretAccessKey = Deno.env.get('R2_SECRET_ACCESS_KEY')
  const bucket = Deno.env.get(bucketVar)
  const jurisdictionVar = bucketVar === 'R2_PUBLIC_BUCKET' ? 'R2_PUBLIC_JURISDICTION' : 'R2_JURISDICTION'
  const j = (Deno.env.get(jurisdictionVar) ?? '').trim().toLowerCase()

  if (!accountId || !accessKeyId || !secretAccessKey || !bucket) {
    throw new Error(
      `חסרה הגדרת R2: נדרשים R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY ו-${bucketVar}`,
    )
  }
  return {
    accountId,
    accessKeyId,
    secretAccessKey,
    bucket,
    jurisdiction: j === '' || j === 'default' ? null : j,
  }
}

const REGION = 'auto'
const SERVICE = 's3'

function hostFor(cfg: R2Config) {
  const j = cfg.jurisdiction ? `.${cfg.jurisdiction}` : ''
  return `${cfg.accountId}${j}.r2.cloudflarestorage.com`
}

async function sha256Hex(data: string | Uint8Array): Promise<string> {
  const bytes = typeof data === 'string' ? encoder.encode(data) : data
  const digest = await crypto.subtle.digest('SHA-256', bytes as BufferSource)
  return hex(new Uint8Array(digest))
}

function hex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}

async function hmac(key: Uint8Array, message: string): Promise<Uint8Array> {
  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    key as BufferSource,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  const sig = await crypto.subtle.sign('HMAC', cryptoKey, encoder.encode(message))
  return new Uint8Array(sig)
}

async function signingKey(secret: string, date: string): Promise<Uint8Array> {
  let key: Uint8Array = encoder.encode(`AWS4${secret}`)
  for (const part of [date, REGION, SERVICE, 'aws4_request']) {
    key = await hmac(key, part)
  }
  return key
}

/** ‏RFC 3986. ‏encodeURIComponent משאיר ! ' ( ) * לא מקודדים, ו-AWS דורש אותם מקודדים. */
function uriEncode(value: string): string {
  return encodeURIComponent(value).replace(
    /[!'()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
  )
}

/** נתיב אובייקט: כל מקטע מקודד בנפרד, הלוכסנים נשמרים. */
function encodeKeyPath(bucket: string, key: string): string {
  const segments = key.split('/').map(uriEncode)
  return `/${uriEncode(bucket)}/${segments.join('/')}`
}

function amzDate(now: Date): { full: string; short: string } {
  const full = now.toISOString().replace(/[:-]|\.\d{3}/g, '')
  return { full, short: full.slice(0, 8) }
}

/**
 * קישור חתום לפעולה אחת. פג תוך `expiresIn` שניות.
 * ברירת המחדל היא 5 דקות — מספיק לפתוח קובץ, קצר מכדי לשתף.
 */
export async function presignUrl(
  cfg: R2Config,
  method: 'GET' | 'PUT' | 'HEAD' | 'DELETE',
  key: string,
  expiresIn = 300,
  extraQuery: Record<string, string> = {},
  now: Date = new Date(),
): Promise<string> {
  const { full, short } = amzDate(now)
  const host = hostFor(cfg)
  const canonicalUri = encodeKeyPath(cfg.bucket, key)
  const credentialScope = `${short}/${REGION}/${SERVICE}/aws4_request`

  const query: Record<string, string> = {
    ...extraQuery,
    'X-Amz-Algorithm': 'AWS4-HMAC-SHA256',
    'X-Amz-Credential': `${cfg.accessKeyId}/${credentialScope}`,
    'X-Amz-Date': full,
    'X-Amz-Expires': String(expiresIn),
    'X-Amz-SignedHeaders': 'host',
  }

  const canonicalQuery = Object.keys(query)
    .sort()
    .map((k) => `${uriEncode(k)}=${uriEncode(query[k])}`)
    .join('&')

  const canonicalRequest = [
    method,
    canonicalUri,
    canonicalQuery,
    `host:${host}\n`,
    'host',
    'UNSIGNED-PAYLOAD',
  ].join('\n')

  const stringToSign = [
    'AWS4-HMAC-SHA256',
    full,
    credentialScope,
    await sha256Hex(canonicalRequest),
  ].join('\n')

  const key1 = await signingKey(cfg.secretAccessKey, short)
  const signature = hex(await hmac(key1, stringToSign))

  return `https://${host}${canonicalUri}?${canonicalQuery}&X-Amz-Signature=${signature}`
}

/** בקשה חתומה בכותרת Authorization — לפעולות שהשרת מבצע בעצמו. */
export async function signedFetch(
  cfg: R2Config,
  method: string,
  key: string,
  init: { body?: BodyInit; headers?: Record<string, string>; query?: Record<string, string> } = {},
): Promise<Response> {
  const now = new Date()
  const { full, short } = amzDate(now)
  const host = hostFor(cfg)
  const canonicalUri = key === '' ? `/${uriEncode(cfg.bucket)}` : encodeKeyPath(cfg.bucket, key)
  const credentialScope = `${short}/${REGION}/${SERVICE}/aws4_request`

  const bodyBytes =
    init.body instanceof Uint8Array
      ? init.body
      : typeof init.body === 'string'
        ? encoder.encode(init.body)
        : new Uint8Array()
  const payloadHash = await sha256Hex(bodyBytes)

  const query = init.query ?? {}
  const canonicalQuery = Object.keys(query)
    .sort()
    .map((k) => `${uriEncode(k)}=${uriEncode(query[k])}`)
    .join('&')

  const headers: Record<string, string> = {
    host,
    'x-amz-content-sha256': payloadHash,
    'x-amz-date': full,
    ...Object.fromEntries(Object.entries(init.headers ?? {}).map(([k, v]) => [k.toLowerCase(), v])),
  }

  const signedHeaderNames = Object.keys(headers).sort()
  const canonicalHeaders = signedHeaderNames.map((h) => `${h}:${headers[h].trim()}\n`).join('')
  const signedHeaders = signedHeaderNames.join(';')

  const canonicalRequest = [
    method,
    canonicalUri,
    canonicalQuery,
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join('\n')

  const stringToSign = [
    'AWS4-HMAC-SHA256',
    full,
    credentialScope,
    await sha256Hex(canonicalRequest),
  ].join('\n')

  const derived = await signingKey(cfg.secretAccessKey, short)
  const signature = hex(await hmac(derived, stringToSign))

  const url = `https://${host}${canonicalUri}${canonicalQuery ? `?${canonicalQuery}` : ''}`

  return fetch(url, {
    method,
    headers: {
      ...headers,
      Authorization: `AWS4-HMAC-SHA256 Credential=${cfg.accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
    },
    body: init.body,
  })
}

export async function deleteObject(cfg: R2Config, key: string): Promise<boolean> {
  const res = await signedFetch(cfg, 'DELETE', key)
  return res.status === 204 || res.status === 200
}

export async function headObject(
  cfg: R2Config,
  key: string,
): Promise<{ exists: boolean; size: number; contentType: string | null }> {
  const res = await signedFetch(cfg, 'HEAD', key)
  if (!res.ok) return { exists: false, size: 0, contentType: null }
  return {
    exists: true,
    size: Number(res.headers.get('content-length') ?? 0),
    contentType: (res.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase() || null,
  }
}
