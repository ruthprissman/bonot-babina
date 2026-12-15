// The QA agent's test user: a confirmed account with no password, for the nightly QA agent only.
// It signs in through the agent-sign-in Edge Function (a one-time magic-link token_hash), so it
// needs no password and no email is ever sent. Works also when email sign-in is turned off:
// Supabase Auth's /verify and admin generate_link do not check it (only /magiclink and /otp do).
//
// Run from the system's main folder, where .env holds SUPABASE_ACCESS_TOKEN:
//   node create-test-user.mjs <ref> <email>
//
// The service_role key never leaves this process: it is fetched with the token and kept in memory,
// as in google-login (temp-password.mjs) and backup-and-keep-alive.
// Printed: one line of JSON, {"ok":true,"action":"created"|"exists","id":"<uuid>"} or {"ok":false,"step":...}.
import { readFileSync } from 'node:fs';

const fail = (step, status, code) => {
  console.log(JSON.stringify({ ok: false, step, status, code }));
  process.exit(1);
};

const [ref, emailArg] = process.argv.slice(2);
if (!ref || !emailArg) fail('args');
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

// 1. Is there already an account with this email? Then reuse it (and make sure it is confirmed).
const sqlEmail = email.replace(/'/g, "''");
const q = await mgmt('/database/query', {
  method: 'POST',
  body: JSON.stringify({ query: `select id, email_confirmed_at is not null as confirmed from auth.users where lower(email) = '${sqlEmail}' limit 1` }),
});
if (!q.ok) fail('lookup', q.status);
const rows = await q.json();
if (rows.length && rows[0].confirmed) {
  console.log(JSON.stringify({ ok: true, action: 'exists', id: rows[0].id }));
  process.exit(0);
}

// 2. The service_role key. Never printed. Only the legacy JWT: the new sb_secret_ key comes back masked.
const kr = await mgmt('/api-keys');
if (!kr.ok) fail('api-keys', kr.status);
const keys = await kr.json();
const key = keys.find((k) => k.name === 'service_role' && k.api_key?.startsWith('eyJ'))?.api_key;
if (!key) fail('service-key');
const authHeaders = { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' };
const auth = (path, init) => fetch(`https://${ref}.supabase.co/auth/v1${path}`, { ...init, headers: authHeaders });

// 3. A new confirmed account with no password, or confirm the existing one. No email is sent.
let action, r;
if (rows.length === 0) {
  action = 'created';
  r = await auth('/admin/users', {
    method: 'POST',
    body: JSON.stringify({ email, email_confirm: true, user_metadata: { full_name: 'משתמשת בדיקה', qa_agent: true } }),
  });
} else {
  action = 'confirmed';
  r = await auth(`/admin/users/${rows[0].id}`, { method: 'PUT', body: JSON.stringify({ email_confirm: true }) });
}
if (!r.ok) {
  let code;
  try { code = (await r.json()).error_code; } catch {}
  fail(action, r.status, code);
}
const user = await r.json();
console.log(JSON.stringify({ ok: true, action, id: user.id ?? rows[0]?.id }));
