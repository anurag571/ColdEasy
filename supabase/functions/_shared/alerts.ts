import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export type InstantAlert = {
  ref_no: string;
  type: string;
  product_name: string | null;
  quantity: number | null;
  state: string | null;
  created_at: string;
};

export type DigestOverdue = {
  ref_no: string;
  type: string;
  state: string | null;
  product_name: string | null;
  created_at: string;
};

export type DigestData = {
  new_total: number;
  by_type: Record<string, number>;
  signups: number;
  notify_me: { product_name: string; count: number }[];
  open_new: number;
  overdue: DigestOverdue[];
  overdue_count: number;
  older_than_48h: number;
  failed_alerts: number;
};

export type Mail = { subject: string; text: string; html: string };

export type MailEnv = { environment: string; siteUrl: string; dateLabel?: string };

export type Recipient = { route: string; email: string; is_active: boolean };

export type RecipientEnv = { STAGING_ALERT_TO?: string; LEAD_ALERT_FALLBACK_TO?: string };

export type ResolvedRecipients = { emails: string[]; reason: string | null };

const TYPE_LABEL: Record<string, string> = {
  product_enquiry: 'product enquiry',
  bulk: 'bulk enquiry',
  distributor: 'distributor application',
  partner: 'partner enquiry',
  affiliate: 'affiliate application',
  contact: 'contact message',
  privacy: 'data request',
};

function plain(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').trim();
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => {
    if (char === '&') return '&amp;';
    if (char === '<') return '&lt;';
    if (char === '>') return '&gt;';
    if (char === '"') return '&quot;';
    return '&#39;';
  });
}

export function formatIst(iso: string): string {
  const formatted = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(new Date(iso));
  return formatted.replace(/\u202f/g, ' ').replace(/\u00a0/g, ' ');
}

function hoursAgo(iso: string): string {
  const minutes = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000));
  if (Number.isNaN(minutes)) return '';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return `${hours} hours ago`;
  return `${Math.round(hours / 24)} days ago`;
}

function typeLabel(type: string): string {
  return TYPE_LABEL[type] ?? 'enquiry';
}

function render(subject: string, lines: string[], environment: string): Mail {
  const prefixed = environment === 'production' ? subject : `[STAGING] ${subject}`;
  const text = lines.join('\n');
  const html = `<div style="font-family:sans-serif;color:#251A10;line-height:1.5">${lines
    .map((line) => `<p style="margin:0 0 8px">${escapeHtml(line)}</p>`)
    .join('')}</div>`;
  return { subject: prefixed, text, html };
}

export function buildInstantEmail(alert: InstantAlert, env: MailEnv): Mail {
  const ref = plain(alert.ref_no);
  const label = typeLabel(alert.type);
  const received = formatIst(alert.created_at);
  const ago = hoursAgo(alert.created_at);
  const link = `${env.siteUrl}/#/admin/leads?ref=${encodeURIComponent(ref)}`;
  const lines = [
    `Type: ${label}`,
    `Product: ${alert.product_name ? plain(alert.product_name) : '-'}`,
  ];
  if (alert.quantity != null) lines.push(`Quantity: ${alert.quantity}`);
  if (alert.state) lines.push(`State: ${plain(alert.state)}`);
  lines.push(`Received: ${received}${ago ? ` (${ago})` : ''}`);
  lines.push(`Open: ${link}`);
  lines.push('Contact details are in the admin, not in this email. Reply to the customer within 2 working hours.');
  return render(`New ${label} ${ref}`, lines, env.environment);
}

export function buildDigestEmail(data: DigestData, env: MailEnv): Mail {
  const overdue = data.overdue_count;
  const fresh = data.new_total;
  const dateLabel = env.dateLabel ?? 'today';
  const subject =
    fresh === 0 && overdue === 0
      ? `ColdEasy leads, ${dateLabel}: nothing waiting`
      : `ColdEasy leads, ${dateLabel}: ${fresh} new, ${overdue} waiting over 24h`;
  const lines = [
    `New leads in the last 24 hours: ${fresh}`,
    `Signups: ${data.signups}`,
    `Still open: ${data.open_new}`,
    `Waiting over 24 hours: ${overdue}`,
    `Waiting over 48 hours: ${data.older_than_48h}`,
  ];
  for (const [type, count] of Object.entries(data.by_type)) {
    lines.push(`${typeLabel(type)}: ${count}`);
  }
  for (const item of data.notify_me) {
    lines.push(`Notify me · ${plain(item.product_name)}: ${item.count}`);
  }
  for (const row of data.overdue) {
    const ref = plain(row.ref_no);
    const bits = [ref, typeLabel(row.type)];
    if (row.state) bits.push(plain(row.state));
    if (row.product_name) bits.push(plain(row.product_name));
    if (row.created_at) bits.push(`${formatIst(row.created_at)} (${hoursAgo(row.created_at)})`);
    lines.push(bits.join(' · '));
    lines.push(`Open: ${env.siteUrl}/#/admin/leads?ref=${encodeURIComponent(ref)}`);
  }
  if (data.failed_alerts > 0) {
    lines.push(`Failed or held alerts in this window: ${data.failed_alerts}.`);
  }
  return render(subject, lines, env.environment);
}

export function buildBurstEmail(count: number, env: MailEnv): Mail {
  const line = `Lead burst: ${count} leads in the last hour, check admin for spam`;
  return render(line, [line, `Open: ${env.siteUrl}/#/admin/leads`], env.environment);
}

function splitAddresses(value: string | undefined): string[] {
  if (!value) return [];
  const seen = new Set<string>();
  const emails: string[] = [];
  for (const part of value.split(',')) {
    const email = part.trim();
    const key = email.toLowerCase();
    if (!email || seen.has(key)) continue;
    seen.add(key);
    emails.push(email);
  }
  return emails;
}

export function resolveRecipients(
  route: string,
  environment: string,
  rows: Recipient[],
  env: RecipientEnv,
): ResolvedRecipients {
  if (environment !== 'production') {
    const staging = splitAddresses(env.STAGING_ALERT_TO);
    if (staging.length === 0) return { emails: [], reason: 'staging_address_unset' };
    return { emails: staging, reason: null };
  }
  const active = (wanted: string) =>
    rows
      .filter((row) => row.is_active && row.route === wanted)
      .map((row) => row.email.trim())
      .filter(Boolean);
  let emails = splitAddresses(active(route).join(','));
  if (emails.length === 0 && route !== 'escalation') emails = splitAddresses(active('escalation').join(','));
  if (emails.length === 0) emails = splitAddresses(env.LEAD_ALERT_FALLBACK_TO);
  if (emails.length === 0) return { emails: [], reason: 'no_recipients' };
  return { emails, reason: null };
}

export function alertLog(job: string, id: string, route: string, outcome: string, httpStatus: number): string {
  const line = `alerts ${job} ${id} ${route} ${outcome} ${httpStatus}`;
  console.log(line);
  return line;
}

function constantTimeEqual(left: string, right: string): boolean {
  const encoder = new TextEncoder();
  const a = encoder.encode(left);
  const b = encoder.encode(right);
  const length = Math.max(a.length, b.length);
  let diff = a.length === b.length ? 0 : 1;
  for (let i = 0; i < length; i++) diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
  return diff === 0;
}

export function authorizeCron(header: string | null, secret: string | undefined): Response | null {
  if (!secret) return json(503, { error: 'not_configured' });
  if (!header || !constantTimeEqual(header, secret)) return json(401, { error: 'unauthorized' });
  return null;
}

export async function sendEmail(input: {
  to: string[];
  subject: string;
  text: string;
  html: string;
  idempotencyKey: string;
}): Promise<{ ok: boolean; status: number; id: string | null }> {
  const apiKey = Deno.env.get('RESEND_API_KEY');
  const from = Deno.env.get('LEAD_NOTIFY_FROM');
  if (!apiKey || !from || input.to.length === 0) return { ok: false, status: 0, id: null };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);
  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      signal: controller.signal,
      headers: {
        authorization: `Bearer ${apiKey}`,
        'content-type': 'application/json',
        'Idempotency-Key': input.idempotencyKey,
      },
      body: JSON.stringify({
        from,
        to: input.to,
        subject: input.subject,
        text: input.text,
        html: input.html,
      }),
    });
    if (!response.ok) {
      await response.body?.cancel().catch(() => undefined);
      return { ok: false, status: response.status, id: null };
    }
    const body = (await response.json()) as { id?: string };
    return { ok: true, status: response.status, id: body.id ?? null };
  } catch {
    return { ok: false, status: 0, id: null };
  } finally {
    clearTimeout(timer);
  }
}

type Claimed = InstantAlert & { alert_id: string; route: string };

function json(status: number, body: Record<string, unknown>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function recipientEnv(): RecipientEnv {
  return {
    STAGING_ALERT_TO: Deno.env.get('STAGING_ALERT_TO') ?? undefined,
    LEAD_ALERT_FALLBACK_TO: Deno.env.get('LEAD_ALERT_FALLBACK_TO') ?? undefined,
  };
}

function mailEnv(environment: string, dateLabel?: string): MailEnv {
  return { environment, siteUrl: Deno.env.get('SITE_URL') ?? '', dateLabel };
}

function burstLimit(): number {
  const parsed = Number(Deno.env.get('ALERT_BURST_LIMIT') ?? '30');
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 30;
}

function burstKey(now = new Date()): string {
  const year = now.getUTCFullYear();
  const month = String(now.getUTCMonth() + 1).padStart(2, '0');
  const day = String(now.getUTCDate()).padStart(2, '0');
  const hour = String(now.getUTCHours()).padStart(2, '0');
  return `burst-${year}${month}${day}${hour}`;
}

export function istDate(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

export function istDayLabel(date: string): string {
  const [year, month, day] = date.split('-').map(Number);
  const formatted = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    day: 'numeric',
    month: 'short',
  }).format(new Date(Date.UTC(year, (month || 1) - 1, day || 1, 6, 30)));
  return formatted.replace(/\u202f/g, ' ').replace(/\u00a0/g, ' ');
}

function asClaimed(data: unknown): Claimed[] {
  if (!Array.isArray(data)) return [];
  return data.flatMap((row) => {
    const item = row as Record<string, unknown>;
    const alertId = typeof item.alert_id === 'string' ? item.alert_id : '';
    if (!alertId) return [];
    return [
      {
        alert_id: alertId,
        route: typeof item.route === 'string' ? item.route : 'sales',
        ref_no: typeof item.ref_no === 'string' ? item.ref_no : '',
        type: typeof item.type === 'string' ? item.type : '',
        product_name: typeof item.product_name === 'string' ? item.product_name : null,
        quantity: typeof item.quantity === 'number' ? item.quantity : null,
        state: typeof item.state === 'string' ? item.state : null,
        created_at: typeof item.created_at === 'string' ? item.created_at : '',
      },
    ];
  });
}

function numberField(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

export function asDigestData(value: unknown): DigestData {
  const row = value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
  const byType: Record<string, number> = {};
  if (row.by_type && typeof row.by_type === 'object') {
    for (const [key, count] of Object.entries(row.by_type as Record<string, unknown>)) {
      if (typeof count === 'number') byType[key] = count;
    }
  }
  const notify = Array.isArray(row.notify_me)
    ? row.notify_me.flatMap((item) => {
        const entry = item as Record<string, unknown>;
        if (typeof entry.product_name !== 'string' || typeof entry.count !== 'number') return [];
        return [{ product_name: entry.product_name, count: entry.count }];
      })
    : [];
  const overdue = Array.isArray(row.overdue)
    ? row.overdue.slice(0, 25).map((item) => {
        const entry = item as Record<string, unknown>;
        return {
          ref_no: typeof entry.ref_no === 'string' ? entry.ref_no : '',
          type: typeof entry.type === 'string' ? entry.type : '',
          state: typeof entry.state === 'string' ? entry.state : null,
          product_name: typeof entry.product_name === 'string' ? entry.product_name : null,
          created_at: typeof entry.created_at === 'string' ? entry.created_at : '',
        };
      })
    : [];
  return {
    new_total: numberField(row.new_total),
    by_type: byType,
    signups: numberField(row.signups),
    notify_me: notify,
    open_new: numberField(row.open_new),
    overdue,
    overdue_count: numberField(row.overdue_count),
    older_than_48h: numberField(row.older_than_48h),
    failed_alerts: numberField(row.failed_alerts),
  };
}

async function readEnvironment(client: SupabaseClient): Promise<string> {
  const { data, error } = await client.rpc('alert_environment');
  if (error) throw new Error('environment');
  return data === 'production' ? 'production' : 'staging';
}

async function readRecipients(client: SupabaseClient): Promise<Recipient[]> {
  const { data, error } = await client.from('alert_recipients').select('route, email, is_active');
  if (error || !Array.isArray(data)) throw new Error('recipients');
  return data.flatMap((row) => {
    const item = row as Record<string, unknown>;
    if (typeof item.route !== 'string' || typeof item.email !== 'string') return [];
    return [{ route: item.route, email: item.email, is_active: item.is_active === true }];
  });
}

async function claim(client: SupabaseClient, limit: number, leadRef: string | null): Promise<Claimed[]> {
  const { data, error } = await client.rpc('claim_lead_alerts', { p_limit: limit, p_lead_ref: leadRef });
  if (error) throw new Error('claim');
  return asClaimed(data);
}

async function finish(
  client: SupabaseClient,
  alertId: string,
  status: string,
  httpStatus: number | null,
  providerId: string | null,
): Promise<void> {
  const { error } = await client.rpc('finish_lead_alert', {
    p_alert_id: alertId,
    p_status: status,
    p_http_status: httpStatus,
    p_provider_id: providerId,
  });
  if (error) throw new Error('finish');
}

async function sentLastHour(client: SupabaseClient): Promise<number> {
  const since = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const { count, error } = await client
    .from('lead_alerts')
    .select('id', { count: 'exact', head: true })
    .eq('status', 'sent')
    .gte('sent_at', since);
  if (error) throw new Error('count');
  return count ?? 0;
}

async function deliverOne(client: SupabaseClient, alert: Claimed, job: string): Promise<void> {
  const environment = await readEnvironment(client);
  const resolved = resolveRecipients(alert.route, environment, await readRecipients(client), recipientEnv());
  if (resolved.emails.length === 0) {
    await finish(client, alert.alert_id, 'skipped', null, null);
    alertLog(job, alert.alert_id, alert.route, resolved.reason ?? 'skipped', 0);
    return;
  }
  const mail = buildInstantEmail(alert, mailEnv(environment));
  const result = await sendEmail({
    to: resolved.emails,
    subject: mail.subject,
    text: mail.text,
    html: mail.html,
    idempotencyKey: `lead-alert-${alert.alert_id}`,
  });
  const status = result.ok ? 'sent' : 'failed';
  await finish(client, alert.alert_id, status, result.status, result.id);
  alertLog(job, alert.alert_id, alert.route, status, result.status);
}

async function sendBurst(client: SupabaseClient, count: number): Promise<void> {
  const environment = await readEnvironment(client);
  const resolved = resolveRecipients('escalation', environment, await readRecipients(client), recipientEnv());
  if (resolved.emails.length === 0) {
    alertLog('sweep', burstKey(), 'escalation', resolved.reason ?? 'skipped', 0);
    return;
  }
  const mail = buildBurstEmail(count, mailEnv(environment));
  const result = await sendEmail({
    to: resolved.emails,
    subject: mail.subject,
    text: mail.text,
    html: mail.html,
    idempotencyKey: burstKey(),
  });
  alertLog('sweep', burstKey(), 'escalation', result.ok ? 'sent' : 'failed', result.status);
}

async function deliverClaimed(client: SupabaseClient, job: string, leadRef: string | null, limit: number): Promise<number> {
  const sent = await sentLastHour(client);
  const claimed = await claim(client, limit, leadRef);
  if (sent > burstLimit()) {
    for (const alert of claimed) {
      await finish(client, alert.alert_id, 'throttled', null, null);
      alertLog(job, alert.alert_id, alert.route, 'throttled', 0);
    }
    await sendBurst(client, sent);
    return claimed.length;
  }
  for (const alert of claimed) await deliverOne(client, alert, job);
  return claimed.length;
}

export async function sendLeadAlertNow(client: SupabaseClient, leadRef: string): Promise<void> {
  try {
    await deliverClaimed(client, 'instant', leadRef, 1);
  } catch {
    alertLog('instant', leadRef, 'unknown', 'error', 0);
  }
}

export async function runSweep(client: SupabaseClient): Promise<Response> {
  try {
    const claimed = await deliverClaimed(client, 'sweep', null, 20);
    return json(200, { job: 'sweep', claimed });
  } catch {
    alertLog('sweep', 'batch', 'unknown', 'error', 0);
    return json(500, { error: 'server' });
  }
}

function digestAddresses(
  environment: string,
  rows: Recipient[],
  olderThan48: number,
): ResolvedRecipients {
  if (environment !== 'production') return resolveRecipients('sales', environment, rows, recipientEnv());
  const sales = resolveRecipients('sales', environment, rows, recipientEnv());
  const partners = resolveRecipients('partners', environment, rows, recipientEnv());
  const emails = [...sales.emails];
  for (const email of partners.emails) {
    if (!emails.some((item) => item.toLowerCase() === email.toLowerCase())) emails.push(email);
  }
  if (olderThan48 > 0) {
    const escalation = resolveRecipients('escalation', environment, rows, recipientEnv());
    for (const email of escalation.emails) {
      if (!emails.some((item) => item.toLowerCase() === email.toLowerCase())) emails.push(email);
    }
  }
  if (emails.length === 0) return { emails: [], reason: sales.reason ?? partners.reason ?? 'no_recipients' };
  return { emails, reason: null };
}

function digestCounts(data: DigestData): Record<string, number> {
  const notify = data.notify_me.reduce((sum, item) => sum + item.count, 0);
  return {
    new_total: data.new_total,
    signups: data.signups,
    notify_me: notify,
    open_new: data.open_new,
    overdue_count: data.overdue_count,
    older_than_48h: data.older_than_48h,
    failed_alerts: data.failed_alerts,
  };
}

export async function runDigest(client: SupabaseClient): Promise<Response> {
  const digestDate = istDate();
  try {
    const inserted = await client.from('alert_digests').insert({ digest_date: digestDate }).select('status');
    if (inserted.error && inserted.error.code !== '23505') throw new Error('insert');
    const existing = await client.from('alert_digests').select('status').eq('digest_date', digestDate).maybeSingle();
    if (existing.error || !existing.data) throw new Error('read');
    if (existing.data.status === 'sent') {
      alertLog('digest', digestDate, 'combined', 'already_sent', 200);
      return json(200, { job: 'digest', result: 'already_sent' });
    }
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const digest = await client.rpc('lead_digest_data', { p_since: since });
    if (digest.error) throw new Error('digest');
    const data = asDigestData(digest.data);
    const environment = await readEnvironment(client);
    const resolved = digestAddresses(environment, await readRecipients(client), data.older_than_48h);
    const counts = digestCounts(data);
    if (resolved.emails.length === 0) {
      await client
        .from('alert_digests')
        .update({ status: 'skipped', counts, sent_at: null })
        .eq('digest_date', digestDate);
      alertLog('digest', digestDate, 'combined', resolved.reason ?? 'skipped', 0);
      return json(200, { job: 'digest', result: 'skipped' });
    }
    const mail = buildDigestEmail(data, mailEnv(environment, istDayLabel(digestDate)));
    const result = await sendEmail({
      to: resolved.emails,
      subject: mail.subject,
      text: mail.text,
      html: mail.html,
      idempotencyKey: `lead-digest-${digestDate}`,
    });
    const status = result.ok ? 'sent' : 'failed';
    await client
      .from('alert_digests')
      .update({
        status,
        counts,
        sent_at: status === 'sent' ? new Date().toISOString() : null,
      })
      .eq('digest_date', digestDate);
    alertLog('digest', digestDate, 'combined', status, result.status);
    return json(result.ok ? 200 : 502, { job: 'digest', result: status });
  } catch {
    alertLog('digest', digestDate, 'combined', 'error', 0);
    return json(500, { error: 'server' });
  }
}

function serviceClient(): SupabaseClient {
  const raw = Deno.env.get('SUPABASE_SECRET_KEYS');
  let fromJson: string | undefined;
  if (raw) {
    try {
      fromJson = (JSON.parse(raw) as { default?: string }).default;
    } catch {
      fromJson = undefined;
    }
  }
  const key = fromJson ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const url = Deno.env.get('SUPABASE_URL');
  if (!key || !url) throw new Error('config');
  return createClient(url, key, { auth: { persistSession: false } });
}

export async function handleLeadAlerts(req: Request): Promise<Response> {
  const denied = authorizeCron(req.headers.get('x-cron-secret'), Deno.env.get('LEAD_ALERTS_CRON_SECRET'));
  if (denied) return denied;
  if (req.method !== 'POST') return json(405, { error: 'method' });
  let body: { job?: unknown };
  try {
    body = (await req.json()) as { job?: unknown };
  } catch {
    return json(400, { error: 'bad_request' });
  }
  if (body.job !== 'sweep' && body.job !== 'digest') return json(400, { error: 'bad_request' });
  let client: SupabaseClient;
  try {
    client = serviceClient();
  } catch {
    alertLog(body.job, 'config', 'unknown', 'not_configured', 503);
    return json(503, { error: 'not_configured' });
  }
  if (body.job === 'sweep') return runSweep(client);
  return runDigest(client);
}
