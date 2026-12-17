/**
 * Local-only staff and catalogue values so the quote desk can be clicked.
 * Refuses any Supabase URL that is not the local API.
 * Prints the staff passwords. Enrolls TOTP and writes the secrets to a temp file, never to the console.
 */
import { execFileSync } from 'node:child_process';
import { createHmac, randomBytes } from 'node:crypto';
import { chmodSync, writeFileSync } from 'node:fs';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const url = process.env.SUPABASE_URL ?? 'http://127.0.0.1:54321';
if (url !== 'http://127.0.0.1:54321' && url !== 'http://localhost:54321') {
  console.error('dev:seed only runs when SUPABASE_URL is http://127.0.0.1:54321 or http://localhost:54321.');
  process.exit(1);
}

let statusText = '';
function statusEnv(name: string): string {
  const fromEnv = process.env[name];
  if (fromEnv) return fromEnv;
  if (!statusText) statusText = execFileSync('npx', ['supabase', 'status', '-o', 'env'], { encoding: 'utf8' });
  const match = statusText.match(new RegExp(`^${name}="?([^"\\n]+)"?$`, 'm'));
  if (!match) {
    console.error(`Could not read ${name} from supabase status.`);
    process.exit(1);
  }
  return match[1];
}

function totpCode(secret: string): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = '';
  for (const char of secret.replace(/=+$/g, '').toUpperCase().replace(/\s/g, '')) {
    const value = alphabet.indexOf(char);
    if (value < 0) throw new Error('The authenticator secret is not base32.');
    bits += value.toString(2).padStart(5, '0');
  }
  const bytes: number[] = [];
  for (let index = 0; index + 8 <= bits.length; index += 8) bytes.push(Number.parseInt(bits.slice(index, index + 8), 2));
  const counter = Math.floor(Date.now() / 30000);
  const message = Buffer.alloc(8);
  message.writeBigUInt64BE(BigInt(counter));
  const hmac = createHmac('sha1', Buffer.from(bytes)).update(message).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binary = ((hmac[offset] & 0x7f) << 24) | (hmac[offset + 1] << 16) | (hmac[offset + 2] << 8) | hmac[offset + 3];
  return String(binary % 1_000_000).padStart(6, '0');
}

const password = randomBytes(9).toString('base64url');
const admin = createClient(url, statusEnv('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false, autoRefreshToken: false } });
const secrets: Record<string, { password: string; totp: string }> = {};

async function enrollTotp(email: string, userId: string): Promise<string> {
  const listed = await admin.auth.admin.mfa.listFactors({ userId });
  if (listed.error) throw new Error(listed.error.message);
  const factors = (listed.data as { factors?: { id: string }[] } | null)?.factors ?? [];
  for (const factor of factors) {
    const removed = await admin.auth.admin.mfa.deleteFactor({ userId, id: factor.id });
    if (removed.error) throw new Error(removed.error.message);
  }
  const session: SupabaseClient = createClient(url, statusEnv('ANON_KEY'), { auth: { persistSession: false, autoRefreshToken: false } });
  const signed = await session.auth.signInWithPassword({ email, password });
  if (signed.error || !signed.data.session) throw new Error(signed.error?.message ?? `Could not sign in ${email}`);
  const enrolled = await session.auth.mfa.enroll({ factorType: 'totp', issuer: 'ColdEasy', friendlyName: 'local' });
  if (enrolled.error || !enrolled.data.totp?.secret) throw new Error(enrolled.error?.message ?? `Could not enroll ${email}`);
  const verified = await session.auth.mfa.challengeAndVerify({ factorId: enrolled.data.id, code: totpCode(enrolled.data.totp.secret) });
  if (verified.error) throw new Error(verified.error.message);
  await session.auth.signOut();
  return enrolled.data.totp.secret;
}

async function ensureUser(email: string, role: 'owner' | 'operations' | 'marketing', name: string) {
  const existing = await admin.auth.admin.listUsers({ page: 1, perPage: 200 });
  const found = existing.data.users.find((user) => user.email === email);
  const user = found
    ? (await admin.auth.admin.updateUserById(found.id, { password, email_confirm: true })).data.user
    : (await admin.auth.admin.createUser({ email, password, email_confirm: true })).data.user;
  if (!user) throw new Error(`Could not create ${email}`);
  const { error } = await admin.from('admin_users').upsert({
    id: user.id,
    full_name: name,
    email,
    role,
    is_active: true,
  });
  if (error) throw new Error(error.message);
  secrets[email] = { password, totp: await enrollTotp(email, user.id) };
  console.log(`${email}  ${password}`);
}

await ensureUser('owner@local.test', 'owner', 'Local owner');
await ensureUser('ops@local.test', 'operations', 'Local operations');
await ensureUser('marketing@local.test', 'marketing', 'Local marketing');
writeFileSync('/tmp/ce-staff-auth.json', JSON.stringify(secrets), { mode: 0o600 });
chmodSync('/tmp/ce-staff-auth.json', 0o600);
console.log('Staff authenticator secrets were written to a temp file and were not printed.');

const sql = `
update public.product_variants
set gst_rate_bps = 1800, hsn_code = '84186990', archived_at = null
where sku = 'CE-BOX';
update public.products
set archived_at = null, is_published = true
where id = (select product_id from public.product_variants where sku = 'CE-BOX');
select app.adjust_stock((select id from public.product_variants where sku = 'CE-BOX'), 10, 'received', null, 'local quote desk');
update public.shop_settings set
  bank_account_name = 'LOCAL TEST BANK',
  bank_name = 'LOCAL TEST BANK',
  bank_account_no = '000000000001',
  bank_ifsc = 'TEST0000001',
  upi_id = 'test@upi'
where id = 1;
`;
execFileSync(
  'docker',
  ['exec', '-i', 'supabase_db_coldeasy', 'psql', '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1'],
  { input: sql, stdio: ['pipe', 'inherit', 'inherit'] },
);
console.log('Local catalogue GST, stock, and test bank details are set.');
