/**
 * Demo data for the local or staging admin.
 *
 * TODO(after checkout and coupon PR #77 have merged):
 * add a web order, a Razorpay payment, and a coupon redemption.
 * Those paths are not seeded yet. Dealers are seeded below.
 *
 * Raw writes, because no service-role p_actor RPC exists for them:
 * - admin_users rows for Demo Ops, Demo Marketing and Demo Support (no login; inactive)
 * - the draft product Demo Cooler (admin_create_product checks the signed-in session)
 * - lead status, assignment, follow-up, notes and backdated created_at go through
 *   demo_* wrappers. The admin lead RPCs check auth.uid() and aal2, and
 *   admin_assign_lead also refuses an inactive person.
 * - stock uses demo_ledger_adjust, which calls app.adjust_stock. admin_adjust_stock
 *   checks the signed-in session, so the service role cannot call it.
 * Orders, payments and quotes are created only through the admin and accept RPCs.
 *
 * The helper functions live in supabase/sql/demo-seed-functions.sql, not in a
 * migration. Local applies that file when it is missing. Staging: run the file
 * in the SQL editor first, then:
 *   SUPABASE_URL=https://<project-ref>.supabase.co \
 *   SUPABASE_SERVICE_ROLE_KEY=... \
 *   npm run demo:seed -- --target staging
 * Type the project ref when asked. Do not point this at production.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { createInterface } from 'node:readline';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import {
  assigneeForTarget,
  demoDealerPricePaise,
  demoDealers,
  DEMO_COOLER_FLOOR_PAISE,
  DEMO_COOLER_GST_BPS,
  DEMO_COOLER_HSN,
  DEMO_COOLER_MRP_PAISE,
  DEMO_COOLER_PRICE_PAISE,
  DEMO_FUNCTIONS_FIRST,
  DEMO_OPENING_STOCK,
  DEMO_TIER_DISCOUNT_BPS,
  dryRunText,
  environmentRefusal,
  keptTable,
  productionUrlRefusal,
  projectRef,
  staffForTarget,
  stagingAnswerMatches,
  whenDemoFunctionsMissing,
  type DemoDealerStatus,
} from '../src/lib/demoSeed.ts';

const PRODUCTION_REF = 'lzmufnhxcmuczfwmvxii';
const action = process.argv[2];
const target = process.argv.find((arg) => arg.startsWith('--target='))?.slice('--target='.length)
  ?? process.argv[process.argv.indexOf('--target') + 1];
const dryRun = process.argv.includes('--dry-run');

if ((action !== 'seed' && action !== 'clear') || (target !== 'local' && target !== 'staging')) {
  console.error('Use npm run demo:seed or demo:clear -- --target local|staging [--dry-run]');
  process.exit(1);
}

function localServiceKey(): string {
  const status = execFileSync('npx', ['supabase', 'status', '-o', 'env'], { encoding: 'utf8' });
  const match = status.match(/^SERVICE_ROLE_KEY="?([^"\n]+)"?$/m);
  if (!match) {
    console.error('Could not read the local service role key from supabase status.');
    process.exit(1);
  }
  return match[1];
}

function connection(): { url: string; key: string } {
  if (target === 'local') {
    return { url: 'http://127.0.0.1:54321', key: localServiceKey() };
  }
  const url = process.env.SUPABASE_URL ?? '';
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? '';
  if (!url || !key) {
    console.error('Staging needs SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in the shell.');
    process.exit(1);
  }
  return { url, key };
}

function gstin(stateCode: string, serial: string): string {
  const body = `${stateCode}DEMOS0001F${serial}Z`;
  const charset = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  let sum = 0;
  for (let index = 0; index < 14; index += 1) {
    const product = charset.indexOf(body[index]) * (index % 2 === 0 ? 1 : 2);
    sum += Math.floor(product / 36) + (product % 36);
  }
  return body + charset[(36 - (sum % 36)) % 36];
}

function mobile(n: number): string {
  return `+9190000${String(n).padStart(5, '0')}`;
}

async function confirmStaging(url: string): Promise<void> {
  const ref = projectRef(url);
  if (!ref || ref === PRODUCTION_REF) {
    console.error('Demo seed refuses the production project.');
    process.exit(1);
  }
  console.log(`Project ref: ${ref}`);
  console.log('Type the project ref to continue');
  const answer = await new Promise<string>((resolve) => {
    const prompts = createInterface({ input: process.stdin, output: process.stdout });
    prompts.question('', (value) => {
      prompts.close();
      resolve(value);
    });
  });
  if (!stagingAnswerMatches(answer, ref)) {
    console.error('The project ref did not match. Nothing was written.');
    process.exit(1);
  }
}

const { url, key } = connection();
const refused = productionUrlRefusal(url);
if (refused) {
  console.error(refused);
  process.exit(1);
}
const db: SupabaseClient = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

async function call(fn: string, args: Record<string, unknown>): Promise<unknown> {
  const { data, error } = await db.rpc(fn, args);
  if (error) throw new Error(`${fn}: ${error.message}`);
  return data;
}

const environment = await call('admin_environment', {}) as string;
const environmentError = environmentRefusal(environment);
if (environmentError) {
  console.error(environmentError);
  process.exit(1);
}
if (dryRun) {
  console.log(dryRunText(action, target));
  process.exit(0);
}
if (target === 'staging') await confirmStaging(url);

async function demoFunctionsInstalled(): Promise<boolean> {
  const { error } = await db.rpc('demo_ledger_adjust', {
    p_actor: '00000000-0000-0000-0000-000000000000',
    p_sku: 'DEMO-COOLER',
    p_delta: 0,
    p_reason: 'received',
    p_note: 'probe',
  });
  if (!error) return true;
  if (error.code === 'PGRST202' || /could not find the function/i.test(error.message)) return false;
  return true;
}

function applyLocalDemoFunctions(): void {
  const sql = readFileSync('supabase/sql/demo-seed-functions.sql');
  execFileSync(
    'docker',
    ['exec', '-i', 'supabase_db_coldeasy', 'psql', '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1'],
    { input: sql },
  );
  execFileSync(
    'docker',
    ['exec', '-i', 'supabase_db_coldeasy', 'psql', '-U', 'postgres', '-d', 'postgres', '-c', "notify pgrst, 'reload schema'"],
  );
}

async function ensureDemoFunctions(): Promise<void> {
  // Local replaces the helpers on every run so a changed SQL file is what runs.
  // Staging never applies the file from here.
  if (target === 'local' && whenDemoFunctionsMissing('local') === 'apply') {
    applyLocalDemoFunctions();
    return;
  }
  if (await demoFunctionsInstalled()) return;
  console.error(DEMO_FUNCTIONS_FIRST);
  process.exit(1);
}

await ensureDemoFunctions();

const { data: owner, error: ownerError } = await db.from('admin_users').select('id').eq('role', 'owner').eq('is_active', true).limit(1).maybeSingle();
if (ownerError || !owner) {
  console.error(ownerError?.message ?? 'No active owner to act as.');
  process.exit(1);
}
const actor = owner.id as string;

if (action === 'clear') {
  // Orders, payments and the ledger cannot be deleted. Clear does not cancel
  // them: a cancellation would leave a different status, not remove the row.
  const result = await call('demo_clear', { p_actor: actor }) as Record<string, number>;
  console.log(keptTable({
    orders: Number(result.kept_orders ?? 0),
    payments: Number(result.kept_payments ?? 0),
    stockMovements: Number(result.kept_stock_movements ?? 0),
    notedLeads: Number(result.kept_noted_leads ?? 0),
    acceptedQuotes: Number(result.kept_accepted_quotes ?? 0),
  }));
  process.exit(0);
}

const counts: Record<string, number> = {};
function add(table: string, n = 1) {
  counts[table] = (counts[table] ?? 0) + n;
}

async function ensureStaff(email: string, name: string, role: 'operations' | 'marketing' | 'support'): Promise<string> {
  const listed = await db.auth.admin.listUsers({ page: 1, perPage: 200 });
  const users = (listed.data?.users ?? []) as { id: string; email?: string }[];
  const found = users.find((user) => user.email === email);
  const password = randomBytes(18).toString('base64url');
  const user = found ?? (await db.auth.admin.createUser({ email, password, email_confirm: true })).data.user;
  if (!user) throw new Error(`Could not prepare ${email}`);
  const { error } = await db.from('admin_users').upsert({ id: user.id, full_name: name, email, role, is_active: false });
  if (error) throw new Error(error.message);
  if (!found) add('admin_users');
  return user.id;
}

async function ensureDemoCooler(): Promise<{ variantId: string; pricePaise: number }> {
  const found = await db.from('products').select('id').eq('slug', 'demo-cooler').maybeSingle();
  let productId = found.data?.id as string | undefined;
  if (!productId) {
    const created = await db.from('products').insert({
      slug: 'demo-cooler',
      name: 'Demo Cooler',
      range_group: 'other',
      is_published: false,
      short_description: 'demo-seed',
    }).select('id').single();
    if (created.error || !created.data) throw new Error(created.error?.message ?? 'product');
    productId = created.data.id;
    add('products');
  }
  const existing = await db.from('product_variants').select('id, price_paise, gst_rate_bps, hsn_code').eq('sku', 'DEMO-COOLER').maybeSingle();
  let variantId = existing.data?.id as string | undefined;
  const money = {
    mrp_paise: DEMO_COOLER_MRP_PAISE,
    price_paise: DEMO_COOLER_PRICE_PAISE,
    price_floor_paise: DEMO_COOLER_FLOOR_PAISE,
    gst_rate_bps: DEMO_COOLER_GST_BPS,
    hsn_code: DEMO_COOLER_HSN,
    status: 'in_stock' as const,
  };
  if (!variantId) {
    const variant = await db.from('product_variants').insert({
      product_id: productId,
      sku: 'DEMO-COOLER',
      variant_key: 'default',
      variant_label: 'Demo',
      is_default: true,
      ...money,
    }).select('id').single();
    if (variant.error || !variant.data) throw new Error(variant.error?.message ?? 'variant');
    variantId = variant.data.id;
  } else if (
    existing.data?.price_paise !== DEMO_COOLER_PRICE_PAISE
    || existing.data?.gst_rate_bps !== DEMO_COOLER_GST_BPS
    || existing.data?.hsn_code !== DEMO_COOLER_HSN
  ) {
    const updated = await db.from('product_variants').update(money).eq('sku', 'DEMO-COOLER');
    if (updated.error) throw new Error(updated.error.message);
  }
  const opening = await db.from('stock_movements').select('id').eq('variant_id', variantId).eq('note', 'demo-seed opening').limit(1);
  if (!opening.data?.length) {
    await call('demo_ledger_adjust', {
      p_actor: actor,
      p_sku: 'DEMO-COOLER',
      p_delta: DEMO_OPENING_STOCK,
      p_reason: 'received',
      p_note: 'demo-seed opening',
    });
    add('stock_movements');
  }
  return { variantId, pricePaise: DEMO_COOLER_PRICE_PAISE };
}

const cooler = await ensureDemoCooler();
const variantId = cooler.variantId;
const price = cooler.pricePaise;

let leadOwner = actor;
if (staffForTarget(target).length > 0) {
  leadOwner = await ensureStaff('demo-ops@example.com', 'Demo Ops', 'operations');
  await ensureStaff('demo-marketing@example.com', 'Demo Marketing', 'marketing');
  await ensureStaff('demo-support@example.com', 'Demo Support', 'support');
}
if (assigneeForTarget(target) === 'active-owner') leadOwner = actor;

const orgs = [
  { key: 'fpo', name: 'Demo Krishi FPO', type: 'fpo', state: 'Telangana', code: '36', city: 'Nalgonda', pin: '508001', gst: true, person: 'Demo Asha Patil' },
  { key: 'ngo', name: 'Demo Gram Seva NGO', type: 'ngo', state: 'Bihar', code: '10', city: 'Muzaffarpur', pin: '842001', gst: false, person: 'Demo Ravi Kumar' },
  { key: 'csr', name: 'Demo Surya CSR Foundation', type: 'csr', state: 'Maharashtra', code: '27', city: 'Nashik', pin: '422001', gst: true, person: 'Demo Meera Joshi' },
  { key: 'company', name: 'Demo Deccan Cold Chain', type: 'company', state: 'Karnataka', code: '29', city: 'Hubballi', pin: '580020', gst: true, person: 'Demo Imran Shaikh' },
  { key: 'government', name: 'Demo Odisha Horticulture Department', type: 'government', state: 'Odisha', code: '21', city: 'Bhubaneswar', pin: '751001', gst: false, person: 'Demo Sita Nayak' },
  { key: 'institution', name: 'Demo Kisan Vigyan Kendra', type: 'institution', state: 'Uttar Pradesh', code: '09', city: 'Varanasi', pin: '221001', gst: true, person: 'Demo Farid Ansari' },
];

const orgIds: Record<string, { id: string; contact: string; site: string }> = {};
for (const [index, org] of orgs.entries()) {
  const existing = await db.from('organisations').select('id').eq('name', org.name).maybeSingle();
  const id = String(await call('admin_upsert_organisation', {
    p_actor: actor,
    p: {
      id: existing.data?.id,
      name: org.name,
      type: org.type,
      state: org.state,
      gstin: org.gst ? gstin(org.code, String(index + 1)) : '',
    },
  }));
  const phone = mobile(201 + index);
  const { data: contact } = await db.from('contacts').select('id').eq('mobile_e164', phone).maybeSingle();
  let contactId = contact?.id as string | undefined;
  if (!contactId) {
    const inserted = await db.from('contacts').insert({ mobile_e164: phone, name: org.person, email: `demo-${org.key}@example.com` }).select('id').single();
    if (inserted.error || !inserted.data) throw new Error(inserted.error?.message ?? 'contact');
    contactId = inserted.data.id;
    add('contacts');
  }
  await call('admin_link_contact', { p_actor: actor, p_org: id, p_contact: contactId, p_designation: 'Secretary', p_primary: true });
  const siteExisting = await db.from('organisation_sites').select('id').eq('organisation_id', id).eq('label', 'Demo yard').maybeSingle();
  const site = String(await call('admin_upsert_site', {
    p_actor: actor,
    p: {
      id: siteExisting.data?.id,
      organisation_id: id,
      label: 'Demo yard',
      ship_line1: '12 Mandi Road',
      ship_line2: 'demo-seed',
      city: org.city,
      district: org.city,
      state: org.state,
      pincode: org.pin,
      is_default: true,
    },
  }));
  orgIds[org.key] = { id, contact: contactId, site };
  if (!existing.data?.id) add('organisations');
}

const leadIds: string[] = [];
const leadTypes = ['product_enquiry', 'bulk', 'distributor', 'partner', 'contact', 'signup', 'notify_me'] as const;
const leadStatuses = ['new', 'contacted', 'qualified', 'won', 'lost', 'spam'] as const;
const leadStates = orgs.map((org) => org.state);
for (let index = 0; index < 25; index += 1) {
  const ref = `lead-${String(index + 1).padStart(2, '0')}`;
  const phone = mobile(index + 1);
  const found = await db.from('leads').select('id').contains('utm', { source: 'demo-seed', ref }).maybeSingle();
  let leadId = found.data?.id as string | undefined;
  if (!leadId) {
    const submitted = await call('submit_lead', {
      p: {
        type: leadTypes[index % leadTypes.length],
        mobile_e164: phone,
        name: `Demo Lead ${index + 1}`,
        email: `demo-lead-${index + 1}@example.com`,
        state: leadStates[index % leadStates.length],
        district: orgs[index % orgs.length].city,
        organisation: orgs[index % orgs.length].name,
        message: 'demo-seed',
        source_page: '/demo-seed',
        utm: { source: 'demo-seed', ref },
        consents: [{ purpose: 'lead_followup' }],
        notice_version: 'demo-seed',
      },
    }) as { lead_ref: string }[];
    const row = await db.from('leads').select('id').eq('ref_no', submitted[0]?.lead_ref).maybeSingle();
    leadId = row.data?.id as string;
    add('leads');
  }
  if (!leadId) throw new Error(`Lead ${ref} was not created`);
  leadIds.push(leadId);
  await call('demo_skip_lead_alerts', { p_actor: actor, p_lead: leadId });
  if (index < 5) await call('demo_backdate_lead', { p_actor: actor, p_lead: leadId, p_at: new Date(Date.now() - 3 * 86400000).toISOString() });
  if (index < 6) {
    await call('demo_add_lead_note', {
      p_actor: actor,
      p_lead: leadId,
      p_kind: index % 2 === 0 ? 'note' : 'call',
      p_body: index % 2 === 0 ? 'demo-seed note' : 'demo-seed call',
    });
  }
  const status = leadStatuses[index % leadStatuses.length];
  await call('demo_set_lead_status', {
    p_actor: actor,
    p_lead: leadId,
    p_status: status,
    p_lost_reason: status === 'lost' ? 'demo-seed not a fit' : null,
  });
  if (index < 3) await call('demo_assign_lead', { p_actor: actor, p_lead: leadId, p_owner: leadOwner });
  if (index >= 6 && index < 10) {
    const when = index < 8 ? new Date() : new Date(Date.now() - 86400000);
    await call('demo_set_follow_up', { p_actor: actor, p_lead: leadId, p_at: when.toISOString() });
  }
}

async function saveQuote(key: string, orgKey: string, unit: number, validUntil?: string, dispatchAfter = 'full_payment'): Promise<string> {
  const note = `demo-seed:${key}`;
  const existing = await db.from('quotes').select('id').eq('internal_notes', note).maybeSingle();
  if (existing.data?.id) return existing.data.id as string;
  const org = orgIds[orgKey];
  const id = String(await call('admin_save_quote', {
    p_actor: actor,
    p: {
      organisation_id: org.id,
      contact_id: org.contact,
      site_id: org.site,
      internal_notes: note,
      dispatch_after: dispatchAfter,
      valid_until: validUntil,
      lines: [{ kind: 'catalogue', variant_id: variantId, qty: 1, unit_price_incl_paise: unit }],
    },
  }));
  add('quotes');
  return id;
}

const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
async function quoteRow(id: string): Promise<{ status: string; public_token: string; order_id: string | null; total_paise: number }> {
  const row = await db.from('quotes').select('status, public_token, order_id, total_paise').eq('id', id).single();
  if (!row.data) throw new Error('quotation missing');
  return row.data as { status: string; public_token: string; order_id: string | null; total_paise: number };
}

const draft = await saveQuote('draft', 'fpo', price);
await call('demo_link_quote_lead', { p_actor: actor, p_quote: draft, p_lead: leadIds[0] });
await call('demo_set_lead_status', { p_actor: actor, p_lead: leadIds[0], p_status: 'won', p_lost_reason: null });
const approval = await saveQuote('approval', 'csr', Math.round(price * 88 / 100));
if ((await quoteRow(approval)).status === 'draft') await call('admin_submit_quote', { p_actor: actor, p_id: approval });
const approved = await saveQuote('approved', 'company', Math.round(price * 88 / 100));
if ((await quoteRow(approved)).status === 'draft') await call('admin_submit_quote', { p_actor: actor, p_id: approved });
if ((await quoteRow(approved)).status === 'pending_approval') await call('admin_approve_quote', { p_actor: actor, p_id: approved });
const sent = await saveQuote('sent', 'ngo', price);
await call('demo_link_quote_lead', { p_actor: actor, p_quote: sent, p_lead: leadIds[1] });
await call('demo_set_lead_status', { p_actor: actor, p_lead: leadIds[1], p_status: 'qualified', p_lost_reason: null });
if ((await quoteRow(sent)).status === 'draft') await call('admin_mark_quote_sent', { p_actor: actor, p_id: sent });
const advance = await saveQuote('advance', 'government', price, undefined, 'advance');
if ((await quoteRow(advance)).status === 'draft') await call('admin_mark_quote_sent', { p_actor: actor, p_id: advance });
const paidQuote = await saveQuote('paid', 'institution', price);
if ((await quoteRow(paidQuote)).status === 'draft') await call('admin_mark_quote_sent', { p_actor: actor, p_id: paidQuote });
const expired = await saveQuote('expired', 'fpo', price, yesterday);
if ((await quoteRow(expired)).status === 'draft') await call('admin_mark_quote_sent', { p_actor: actor, p_id: expired });
if ((await quoteRow(expired)).status === 'sent') await call('demo_expire_quote', { p_actor: actor, p_id: expired });
const lost = await saveQuote('lost', 'csr', price);
if ((await quoteRow(lost)).status === 'draft') await call('admin_mark_quote_lost', { p_actor: actor, p_id: lost, p_reason: 'demo-seed buyer went elsewhere' });

async function accept(quoteId: string, payer: string): Promise<{ orderId: string; total: number }> {
  const quote = await db.from('quotes').select('public_token, order_id, total_paise').eq('id', quoteId).single();
  if (quote.data?.order_id) return { orderId: quote.data.order_id as string, total: quote.data.total_paise as number };
  const result = await call('accept_quote', {
    p_token: quote.data?.public_token,
    p: { authorised: 'true', name: payer, designation: 'Secretary', fingerprint: 'a'.repeat(64) },
  }) as { order_id?: string; total_paise?: number; error?: string };
  if (!result.order_id) throw new Error(`accept_quote: ${result.error ?? 'no order'}`);
  add('orders');
  return { orderId: result.order_id, total: result.total_paise ?? 0 };
}

async function pay(orderId: string, amount: number, reference: string, verify: boolean): Promise<void> {
  const existing = await db.from('payments').select('id, status').eq('reference', reference).maybeSingle();
  const paymentId = existing.data?.id as string | undefined
    ?? String(await call('admin_record_payment', {
      p_actor: actor,
      p: { order_id: orderId, source: 'bank_transfer', amount_paise: amount, reference, payer_name: 'Demo Asha Patil' },
    }));
  if (!existing.data) add('payments');
  if (verify && (existing.data?.status ?? 'pending_verification') === 'pending_verification') {
    await call('admin_verify_payment', { p_actor: actor, p_payment: paymentId });
  }
}

const advanceOrder = await accept(advance, 'Demo Sita Nayak');
await pay(advanceOrder.orderId, Math.round(advanceOrder.total / 2), 'DEMO-ADVANCE', true);
const paidOrder = await accept(paidQuote, 'Demo Farid Ansari');
await pay(paidOrder.orderId, paidOrder.total, 'DEMO-PAID', true);

let orderPhone = 300;
async function manual(name: string, qty: number, dispatchAfter = 'full_payment'): Promise<string> {
  const existing = await db.from('orders').select('id, order_no').eq('ship_name', name).eq('ship_line2', 'demo-seed').maybeSingle();
  if (existing.data?.order_no) return existing.data.order_no as string;
  orderPhone += 1;
  const orderNo = String(await call('admin_create_manual_order', {
    p_actor: actor,
    p: {
      name,
      mobile: mobile(orderPhone),
      email: 'demo-order@example.com',
      ship_line1: '12 Mandi Road',
      ship_line2: 'demo-seed',
      ship_city: 'Nalgonda',
      ship_state: 'Telangana',
      ship_pincode: '508001',
      dispatch_after: dispatchAfter,
      lines: [{ variant_id: variantId, qty }],
    },
  }));
  add('orders');
  return orderNo;
}

async function orderId(orderNo: string): Promise<string> {
  const row = await db.from('orders').select('id').eq('order_no', orderNo).single();
  if (!row.data) throw new Error(orderNo);
  return row.data.id as string;
}

const pending = await manual('Demo Pending Payment', 1);
void pending;
const reportedNo = await manual('Demo Reported Payment', 1);
const reportedId = await orderId(reportedNo);
const reportedPay = await db.from('payments').select('id').eq('reference', 'DEMO-REPORTED').maybeSingle();
if (!reportedPay.data) {
  // admin_record_payment always stores pending_verification. report_payment, which
  // stores reported, only accepts a quotation order. This one status update is the
  // gap: there is no staff RPC that marks a manual payment as reported.
  const created = String(await call('admin_record_payment', {
    p_actor: actor,
    p: { order_id: reportedId, source: 'upi_direct', amount_paise: price, reference: 'DEMO-REPORTED', payer_name: 'Demo Reported Payment' },
  }));
  const updated = await db.from('payments').update({ status: 'reported' }).eq('id', created);
  if (updated.error) throw new Error(updated.error.message);
  add('payments');
}
async function orderStatus(orderNo: string): Promise<string> {
  const row = await db.from('orders').select('status').eq('order_no', orderNo).single();
  return String(row.data?.status ?? '');
}

const canPack = new Set(['paid', 'part_paid']);
const canCancel = new Set(['pending_payment', 'payment_failed', 'part_paid', 'paid', 'packed']);
const packedNo = await manual('Demo Packed Order', 1);
await pay(await orderId(packedNo), price, 'DEMO-PACKED', true);
if (canPack.has(await orderStatus(packedNo))) await call('admin_mark_packed', { p_actor: actor, p_order_no: packedNo });
const dispatchedNo = await manual('Demo Dispatched Order', 1);
await pay(await orderId(dispatchedNo), price, 'DEMO-DISPATCH', true);
if (canPack.has(await orderStatus(dispatchedNo))) await call('admin_mark_packed', { p_actor: actor, p_order_no: dispatchedNo });
if ((await orderStatus(dispatchedNo)) === 'packed') {
  await call('admin_mark_dispatched', { p_actor: actor, p_order_no: dispatchedNo, p_courier: 'Demo Courier', p_tracking_no: 'DEMO1234', p_eway_bill_no: null });
}
const deliveredNo = await manual('Demo Delivered Order', 1);
await pay(await orderId(deliveredNo), price, 'DEMO-DELIVERED', true);
if (canPack.has(await orderStatus(deliveredNo))) await call('admin_mark_packed', { p_actor: actor, p_order_no: deliveredNo });
if ((await orderStatus(deliveredNo)) === 'packed') {
  await call('admin_mark_dispatched', { p_actor: actor, p_order_no: deliveredNo, p_courier: 'Demo Courier', p_tracking_no: 'DEMO5678', p_eway_bill_no: null });
}
if ((await orderStatus(deliveredNo)) === 'dispatched') await call('admin_mark_delivered', { p_actor: actor, p_order_no: deliveredNo });
const bigQty = Math.ceil(5000000 / price);
const bigNo = await manual('Demo Eway Block', bigQty);
await pay(await orderId(bigNo), price * bigQty, 'DEMO-EWAY', true);
if (canPack.has(await orderStatus(bigNo))) await call('admin_mark_packed', { p_actor: actor, p_order_no: bigNo });
const cancelBefore = await manual('Demo Cancel Unpaid', 1);
const { data: cancelReason } = await db.from('cancel_reasons').select('id').eq('is_active', true).limit(1).maybeSingle();
if (canCancel.has(await orderStatus(cancelBefore))) {
  await call('admin_cancel_order', { p_actor: actor, p_order_no: cancelBefore, p_reason_id: cancelReason?.id, p_note: 'demo-seed before payment' });
}
const cancelAfter = await manual('Demo Cancel Paid', 1);
await pay(await orderId(cancelAfter), price, 'DEMO-CANCEL-PAID', true);
if (canCancel.has(await orderStatus(cancelAfter))) {
  await call('admin_cancel_order', { p_actor: actor, p_order_no: cancelAfter, p_reason_id: cancelReason?.id, p_note: 'demo-seed after payment' });
}
const refundedNo = await manual('Demo Refunded Order', 1);
await pay(await orderId(refundedNo), price, 'DEMO-REFUNDED', true);
if (canCancel.has(await orderStatus(refundedNo))) {
  await call('admin_cancel_order', { p_actor: actor, p_order_no: refundedNo, p_reason_id: cancelReason?.id, p_note: 'demo-seed refund' });
}
const refund = await db.from('refunds').select('id, status').eq('order_id', await orderId(refundedNo)).eq('status', 'requested').maybeSingle();
if (refund.data && refund.data.status === 'requested') {
  await call('admin_record_refund', {
    p_actor: actor,
    p_refund: refund.data.id,
    p: { method: 'bank_transfer', reference: 'DEMO-REFUND', refunded_on: new Date().toISOString().slice(0, 10) },
  });
}
const twoUnit = await manual('Demo Two AutoBox', 2);
await pay(await orderId(twoUnit), price * 2, 'DEMO-TWO', true);

const waiting = await db.from('payments').select('id').eq('reference', 'DEMO-WAITING').maybeSingle();
if (!waiting.data) {
  const hold = await manual('Demo Verification Hold', 1);
  await call('admin_record_payment', {
    p_actor: actor,
    p: { order_id: await orderId(hold), source: 'cheque', amount_paise: price, reference: 'DEMO-WAITING', payer_name: 'Demo Verification Hold' },
  });
  add('payments');
}
const rejectedPay = await db.from('payments').select('id').eq('reference', 'DEMO-REJECTED').maybeSingle();
if (!rejectedPay.data) {
  const rejectOrder = await manual('Demo Rejected Payment', 1);
  const rejected = await call('admin_record_payment', {
    p_actor: actor,
    p: { order_id: await orderId(rejectOrder), source: 'cash', amount_paise: price, reference: 'DEMO-REJECTED', payer_name: 'Demo Rejected Payment' },
  });
  await call('admin_reject_payment', { p_actor: actor, p_payment: rejected, p_reason: 'demo-seed the amount does not match' });
  add('payments');
}

for (const kind of ['access', 'erasure'] as const) {
  const phone = mobile(kind === 'access' ? 26 : 27);
  const found = await db.from('leads').select('id').contains('utm', { source: 'demo-seed', ref: `privacy-${kind}` }).maybeSingle();
  let leadId = found.data?.id as string | undefined;
  if (!leadId) {
    const submitted = await call('submit_lead', {
      p: {
        type: 'privacy',
        mobile_e164: phone,
        name: kind === 'access' ? 'Demo Export Person' : 'Demo Erasure Person',
        email: `demo-${kind}@example.com`,
        state: 'Telangana',
        message: 'demo-seed',
        source_page: '/privacy',
        answers: { request_type: kind === 'access' ? 'access' : 'erasure' },
        utm: { source: 'demo-seed', ref: `privacy-${kind}` },
        consents: [{ purpose: 'lead_followup' }],
        notice_version: 'demo-seed',
      },
    }) as { lead_ref: string }[];
    const row = await db.from('leads').select('id').eq('ref_no', submitted[0]?.lead_ref).maybeSingle();
    leadId = row.data?.id as string;
    add('data_requests');
  }
  if (!leadId) throw new Error('privacy lead');
  await call('demo_skip_lead_alerts', { p_actor: actor, p_lead: leadId });
  if (kind === 'erasure') {
    await call('demo_set_request_due', { p_actor: actor, p_lead: leadId, p_due: new Date(Date.now() + 3 * 86400000).toISOString() });
  }
}

const tierName = 'Demo Dealer Standard';
const tierRow = await db.from('dealer_price_tiers').select('id').eq('name', tierName).maybeSingle();
let tierId = tierRow.data?.id as string | undefined;
if (!tierId) {
  tierId = String(await call('admin_save_dealer_tier', {
    p_actor: actor,
    p: { name: tierName, discount_bps: DEMO_TIER_DISCOUNT_BPS, is_active: true },
  }));
  add('dealer_tiers');
}
const today = new Date().toISOString().slice(0, 10);
const followUpOn = (days: number) => new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);
const statusRank: Record<DemoDealerStatus, number> = {
  applicant: 0,
  onboarding: 1,
  active: 2,
  suspended: 3,
};

for (const [index, dealer] of demoDealers().entries()) {
  const phone = mobile(401 + index);
  const contactName = `Demo ${dealer.city} Owner`;
  const email = `demo-dealer-${index + 1}@example.com`;
  const existing = await db.from('organisations').select('id').eq('name', dealer.name).maybeSingle();
  let orgId = existing.data?.id as string | undefined;
  if (!orgId) {
    const created = await call('admin_create_dealer', {
      p_actor: actor,
      p: {
        name: dealer.name,
        type: 'dealer',
        state: dealer.state,
        city: dealer.city,
        gstin: gstin(dealer.code, String.fromCharCode(65 + index)),
        territory_state_codes: [dealer.code],
        account_manager_id: actor,
        contact_name: contactName,
        mobile: phone,
        email,
      },
    }) as { organisation_id: string; existing?: boolean };
    orgId = created.organisation_id;
    if (!created.existing) add('dealers');
  }
  if (!orgId) throw new Error(dealer.name);
  const profile = await db.from('dealer_profiles').select('status').eq('organisation_id', orgId).maybeSingle();
  if (!profile.data) {
    await call('admin_create_dealer', {
      p_actor: actor,
      p: {
        organisation_id: orgId,
        type: 'dealer',
        territory_state_codes: [dealer.code],
        account_manager_id: actor,
        contact_name: contactName,
        mobile: phone,
        email,
      },
    });
    add('dealers');
  }
  const { data: contact } = await db.from('contacts').select('id').eq('mobile_e164', phone).maybeSingle();
  if (!contact?.id) throw new Error(`${dealer.name} has no contact`);
  const siteExisting = await db.from('organisation_sites').select('id').eq('organisation_id', orgId).eq('label', 'Demo shop').maybeSingle();
  const site = String(await call('admin_upsert_site', {
    p_actor: actor,
    p: {
      id: siteExisting.data?.id,
      organisation_id: orgId,
      label: 'Demo shop',
      ship_line1: '12 Mandi Road',
      ship_line2: 'demo-seed',
      city: dealer.city,
      district: dealer.city,
      state: dealer.state,
      pincode: dealer.pin,
      is_default: true,
    },
  }));
  await call('admin_save_dealer', {
    p_actor: actor,
    p: {
      organisation_id: orgId,
      territory_state_codes: [dealer.code],
      territory_districts: [],
      is_exclusive: dealer.exclusive,
      price_tier_id: tierId,
      agreement_start: today,
      credit_days: 0,
      security_deposit_paise: 0,
      account_manager_id: actor,
      next_follow_up_on: dealer.overdue ? followUpOn(-1) : followUpOn(7),
    },
  });
  for (let note = 1; note <= dealer.notes; note += 1) {
    const body = `demo-seed: ${dealer.name} note ${note}`;
    const foundNote = await db.from('dealer_notes').select('id').eq('organisation_id', orgId).eq('body', body).maybeSingle();
    if (!foundNote.data) {
      await call('admin_add_dealer_note', {
        p_actor: actor,
        p_org: orgId,
        p_body: body,
        p_kind: note % 2 === 0 ? 'call' : 'note',
      });
      add('dealer_notes');
    }
  }
  const current = await db.from('dealer_profiles').select('status').eq('organisation_id', orgId).single();
  let status = String(current.data?.status ?? 'applicant') as DemoDealerStatus;
  const path: DemoDealerStatus[] = dealer.status === 'applicant'
    ? []
    : dealer.status === 'onboarding'
      ? ['onboarding']
      : dealer.status === 'active'
        ? ['onboarding', 'active']
        : ['onboarding', 'active', 'suspended'];
  for (const next of path) {
    if (statusRank[status] >= statusRank[next]) continue;
    if (next === 'active') await call('demo_seed_agreement', { p_actor: actor, p_org: orgId });
    await call('admin_set_dealer_status', {
      p_actor: actor,
      p_org: orgId,
      p_status: next,
      p_reason: next === 'suspended' ? 'demo-seed hold' : '',
    });
    status = next;
  }
  if (dealer.quote) {
    orgIds['dealer-quote'] = { id: orgId, contact: contact.id as string, site };
    await saveQuote('dealer-price', 'dealer-quote', demoDealerPricePaise());
  }
}
await call('demo_drop_seed_agreements', { p_actor: actor });

const demoLeads = await db.from('leads').select('id').contains('utm', { source: 'demo-seed' });
const demoLeadIds = (demoLeads.data ?? []).map((lead) => lead.id as string);
const openAlerts = demoLeadIds.length
  ? await db.from('lead_alerts').select('id').in('lead_id', demoLeadIds).in('status', ['pending', 'sending'])
  : { data: [] as { id: string }[] };
if ((openAlerts.data ?? []).length > 0) {
  throw new Error(`Demo leads still have ${(openAlerts.data ?? []).length} alerts that could send.`);
}

const dealerNames = demoDealers().map((dealer) => dealer.name);
const { data: dealerOrgs } = await db.from('organisations').select('id, name').in('name', dealerNames);
const dealerOrgIds = (dealerOrgs ?? []).map((org) => org.id as string);
const { data: dealerProfiles } = dealerOrgIds.length
  ? await db.from('dealer_profiles').select('organisation_id, status').in('organisation_id', dealerOrgIds)
  : { data: [] as { organisation_id: string; status: string }[] };
const { data: dealerDocs } = dealerOrgIds.length
  ? await db.from('dealer_documents').select('id').in('organisation_id', dealerOrgIds)
  : { data: [] as { id: string }[] };
if ((dealerDocs ?? []).length > 0) {
  throw new Error('Demo dealers still have documents. Activation of a new dealer should be the one that shows an agreement missing.');
}
const dealerSummary = (dealerOrgs ?? []).map((org) => {
  const profile = (dealerProfiles ?? []).find((row) => row.organisation_id === org.id);
  return `${org.name}: ${profile?.status ?? 'missing'}`;
});

console.log('Demo seed counts (created this run; a second run stays near zero):');
console.log(JSON.stringify(counts, null, 2));
console.log(`Dealers now: ${dealerSummary.length}`);
for (const line of dealerSummary) console.log(`  ${line}`);
console.log('Skipped: web orders, Razorpay, and coupons. See the TODO at the top of scripts/demo-data.ts.');
console.log('Lead created_at was backdated for the first five demo leads. Lead alerts for demo leads are skipped.');
