// בדיקה שהחתימה של R2 בגיבוי הקבצים זהה לחתימה של הפונקציות בשרת.
//
// ⚠️⚠️ למה זה קיים: backup-files.mjs חותם בקשות ל-R2 בעצמו, כי הגיבוי לא מתקין
// שום חבילה, ו-supabase/functions/_shared/r2.ts כתוב ל-Deno. חתימה שגויה נדחית
// ב-403, והגיבוי השבועי של R2 נכשל — בדיוק המצב שמתגלה רק ביום שצריך לשחזר.
//
// אין צורך במפתחות אמיתיים: מריצים את שני המימושים על אותם קלטים קבועים
// ומשווים. אם החתימות זהות, הגיבוי נכון באותה מידה שהפונקציות בשרת נכונות.
//
// הרצה (Claude, מתיקיית המערכת, אחרי שהקבצים הועתקו):
//   node scripts/backup/verify-r2-signature.mjs

import { createHash, createHmac } from "node:crypto";
import { r2SignedHeaders } from "./backup-files.mjs";

// ⚠️ תאריך קבוע, אחרת שתי הריצות חותמות על זמנים שונים.
const FIXED = {
  accessKeyId: "test-access-key-id",
  secretAccessKey: "test-secret-access-key",
  accountId: "0123456789abcdef0123456789abcdef",
  bucket: "my-system-files",
  date: new Date("2026-12-08T09:15:42.000Z"),
};

const CASES = [
  { method: "GET", key: "clients/42/5f1c2a9e-1d2b-4c3d-8e9f-0a1b2c3d4e5f.pdf", query: {} },
  // ⚠️ תווים ש-encodeURIComponent משאיר: AWS דורש אותם מקודדים.
  { method: "GET", key: "clients/it's (a) test!/file*.pdf", query: {} },
  { method: "GET", key: "פשוט/עברית/בנתיב.pdf", query: {} },
  // רשימת ה-Bucket: נתיב ריק ושאילתה.
  { method: "GET", key: "", query: { "list-type": "2", "max-keys": "1000", "continuation-token": "a+b/c=" } },
  { method: "HEAD", key: "clients/42/x.png", query: {} },
];

const REGION = "auto";
const SERVICE = "s3";
const sha256Hex = (b) => createHash("sha256").update(b).digest("hex");
const hmac = (key, data) => createHmac("sha256", key).update(data).digest();

// ---------------------------------------------------------------------------
// A — signedFetch מ-supabase/functions/_shared/r2.ts, בהעתקה
//     (Web Crypto → node:crypto; אותה מתמטיקה, אותו סדר)
// ---------------------------------------------------------------------------

function uriEncode_server(value) {
  return encodeURIComponent(value).replace(
    /[!'()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

function encodeKeyPath_server(bucket, key) {
  const segments = key.split("/").map(uriEncode_server);
  return `/${uriEncode_server(bucket)}/${segments.join("/")}`;
}

function hostFor_server(cfg) {
  const j = cfg.jurisdiction ? `.${cfg.jurisdiction}` : "";
  return `${cfg.accountId}${j}.r2.cloudflarestorage.com`;
}

function signature_server(cfg, method, key, query, now) {
  const full = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const short = full.slice(0, 8);
  const host = hostFor_server(cfg);
  const canonicalUri = key === "" ? `/${uriEncode_server(cfg.bucket)}` : encodeKeyPath_server(cfg.bucket, key);
  const credentialScope = `${short}/${REGION}/${SERVICE}/aws4_request`;
  const payloadHash = sha256Hex(Buffer.alloc(0));

  const canonicalQuery = Object.keys(query)
    .sort()
    .map((k) => `${uriEncode_server(k)}=${uriEncode_server(query[k])}`)
    .join("&");

  const headers = { host, "x-amz-content-sha256": payloadHash, "x-amz-date": full };
  const signedHeaderNames = Object.keys(headers).sort();
  const canonicalHeaders = signedHeaderNames.map((h) => `${h}:${headers[h].trim()}\n`).join("");
  const signedHeaders = signedHeaderNames.join(";");

  const canonicalRequest = [method, canonicalUri, canonicalQuery, canonicalHeaders, signedHeaders, payloadHash].join("\n");
  const stringToSign = ["AWS4-HMAC-SHA256", full, credentialScope, sha256Hex(Buffer.from(canonicalRequest))].join("\n");

  let k = Buffer.from(`AWS4${cfg.secretAccessKey}`);
  for (const part of [short, REGION, SERVICE, "aws4_request"]) k = hmac(k, part);

  return {
    url: `https://${host}${canonicalUri}${canonicalQuery ? `?${canonicalQuery}` : ""}`,
    canonicalRequest,
    signature: hmac(k, stringToSign).toString("hex"),
  };
}

// ---------------------------------------------------------------------------

let pass = 0;
const fails = [];

for (const jurisdiction of [null, "eu"]) {
  const cfg = { ...FIXED, jurisdiction };
  for (const c of CASES) {
    const label = `${c.method} "${c.key || "(ה-Bucket)"}"${jurisdiction ? " [eu]" : ""}`;
    const a = signature_server(cfg, c.method, c.key, c.query, FIXED.date);
    const b = r2SignedHeaders(cfg, c.method, c.key, c.query, FIXED.date);
    if (a.url !== b.url) {
      fails.push(`✗ כתובת שונה: ${label}\n    שרת:  ${a.url}\n    גיבוי: ${b.url}`);
      continue;
    }
    if (a.canonicalRequest !== b.canonicalRequest) {
      fails.push(`✗ canonical request שונה: ${label}`);
      continue;
    }
    if (a.signature !== b.signature) {
      fails.push(`✗ חתימה שונה: ${label}`);
      continue;
    }
    pass++;
    console.log(`✓ ${label}  ${a.signature.slice(0, 16)}…`);
  }
}

// ⚠️ בדיקה שהבדיקה עצמה לא ריקה: שני מפתחות שונים חייבים לתת חתימות שונות.
const s1 = r2SignedHeaders({ ...FIXED, jurisdiction: null }, "GET", CASES[0].key, {}, FIXED.date).signature;
const s2 = r2SignedHeaders(
  { ...FIXED, jurisdiction: null, secretAccessKey: "different-secret" },
  "GET",
  CASES[0].key,
  {},
  FIXED.date,
).signature;
if (s1 === s2) fails.push("✗ מפתחות שונים נתנו אותה חתימה — הבדיקה לא בודקת כלום");
else pass++;

console.log(`\n${pass} עברו, ${fails.length} נכשלו`);
if (fails.length) {
  console.log(fails.join("\n"));
  process.exit(1);
}
