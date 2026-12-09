// Temporary password for email-and-password login.
// Opens a confirmed account for an email, or gives an existing account a new temporary password
// (someone who forgot hers, or someone who so far signed in only with Google).
//
// Run from the system's main folder, where .env holds SUPABASE_ACCESS_TOKEN:
//   node temp-password.mjs <ref> <email> <out-file>
//
// The service_role key and the password never leave this process: the key is fetched with the token
// and kept in memory, the password is made here and written only to <out-file>.
// Printed: one line of JSON, {"ok":true,"action":"created"|"reset"} or {"ok":false,"step":...}.
import { readFileSync, writeFileSync } from 'node:fs';
import { randomInt } from 'node:crypto';

const fail = (step, status, code) => {
  console.log(JSON.stringify({ ok: false, step, status, code }));
  process.exit(1);
};

const [ref, emailArg, out] = process.argv.slice(2);
if (!ref || !emailArg || !out) fail('args');
const email = emailArg.trim().toLowerCase();

let env = '';
try { env = readFileSync('.env', 'utf8'); } catch { fail('env-file'); }
const token = (env.match(/^SUPABASE_ACCESS_TOKEN=(.+)$/m) || [])[1]?.trim().replace(/^["']|["']$/g, '');
if (!token) fail('token');

const mgmt = (path, init = {}) =>
  fetch(`https://api.supabase.com/v1/projects/${ref}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
  });

// 1. The service_role key, as in backup-and-keep-alive. Never printed.
const kr = await mgmt('/api-keys');
if (!kr.ok) fail('api-keys', kr.status);
const keys = await kr.json();
const key =
  keys.find((k) => k.name === 'service_role' && k.api_key?.startsWith('eyJ'))?.api_key ||
  keys.find((k) => k.type === 'secret' && k.api_key?.startsWith('sb_secret_'))?.api_key;
if (!key) fail('service-key');
const authHeaders = {
  apikey: key,
  'Content-Type': 'application/json',
  ...(key.startsWith('eyJ') ? { Authorization: `Bearer ${key}` } : {}),
};
const auth = (path, init) => fetch(`https://${ref}.supabase.co/auth/v1${path}`, { ...init, headers: authHeaders });

// 2. Is there already an account with this email?
const sqlEmail = email.replace(/'/g, "''");
const q = await mgmt('/database/query', {
  method: 'POST',
  body: JSON.stringify({ query: `select id from auth.users where lower(email) = '${sqlEmail}' limit 1` }),
});
if (!q.ok) fail('lookup', q.status);
const rows = await q.json();

// 3. Twelve letters and digits that are easy to read aloud, in three groups: abcd-efgh-jkmn
const abc = 'abcdefghjkmnpqrstuvwxyz23456789';
const pw = Array.from({ length: 12 }, () => abc[randomInt(abc.length)])
  .join('')
  .replace(/(.{4})(?=.)/g, '$1-');

// 4. New confirmed account, or a new password (and confirmed) for the existing one.
let action, r;
if (rows.length === 0) {
  action = 'created';
  r = await auth('/admin/users', { method: 'POST', body: JSON.stringify({ email, password: pw, email_confirm: true }) });
} else {
  action = 'reset';
  r = await auth(`/admin/users/${rows[0].id}`, { method: 'PUT', body: JSON.stringify({ password: pw, email_confirm: true }) });
}
if (!r.ok) {
  let code;
  try { code = (await r.json()).error_code; } catch {}
  fail(action, r.status, code);
}

writeFileSync(
  out,
  '﻿' + `הסיסמה הזמנית של ${email}:\r\n\r\n${pw}\r\n\r\nבכניסה הראשונה מחליפים אותה: בתפריט, "שינוי סיסמה".\r\n`,
  'utf8',
);
console.log(JSON.stringify({ ok: true, action }));
