/**
 * Local-only staff and catalogue values so the quote desk can be clicked.
 * Refuses any Supabase URL that is not the local API.
 * Prints the staff passwords. Does not enroll TOTP.
 */
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';

const url = process.env.SUPABASE_URL ?? 'http://127.0.0.1:54321';
if (url !== 'http://127.0.0.1:54321' && url !== 'http://localhost:54321') {
  console.error('dev:seed only runs when SUPABASE_URL is http://127.0.0.1:54321 or http://localhost:54321.');
  process.exit(1);
}

function serviceRoleKey(): string {
  const fromEnv = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (fromEnv) return fromEnv;
  const status = execFileSync('npx', ['supabase', 'status', '-o', 'env'], { encoding: 'utf8' });
  const match = status.match(/^SERVICE_ROLE_KEY="?([^"\n]+)"?$/m);
  if (!match) {
    console.error('Could not read the local service role key from supabase status.');
    process.exit(1);
  }
  return match[1];
}

const password = randomBytes(9).toString('base64url');
const admin = createClient(url, serviceRoleKey(), { auth: { persistSession: false, autoRefreshToken: false } });

async function ensureUser(email: string, role: 'owner' | 'operations', name: string) {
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
  console.log(`${email}  ${password}`);
}

await ensureUser('owner@local.test', 'owner', 'Local owner');
await ensureUser('ops@local.test', 'operations', 'Local operations');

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
