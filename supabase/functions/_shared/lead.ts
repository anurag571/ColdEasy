import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { z, type ZodError } from 'zod';

export type FnName = 'signup' | 'enquiry';

const PERSONAS = ['farmer', 'vendor', 'fpo', 'business', 'other'] as const;
const ENQUIRY_TYPES = [
  'product_enquiry',
  'bulk',
  'distributor',
  'partner',
  'affiliate',
  'contact',
  'notify_me',
] as const;
const UTM_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content'] as const;

export function normalizeMobile(input: string): string | null {
  let digits = input.replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) digits = digits.slice(2);
  if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
  if (!/^[6-9]\d{9}$/.test(digits)) return null;
  return `+91${digits}`;
}

const mobileField = z.string().transform((value, ctx) => {
  const mobile = normalizeMobile(value);
  if (!mobile) {
    ctx.addIssue({ code: 'custom', message: 'Invalid' });
    return z.NEVER;
  }
  return mobile;
});

const utmSchema = z
  .object({
    utm_source: z.string().max(100).optional(),
    utm_medium: z.string().max(100).optional(),
    utm_campaign: z.string().max(100).optional(),
    utm_term: z.string().max(100).optional(),
    utm_content: z.string().max(100).optional(),
  })
  .strict();

const answersSchema = z
  .record(
    z.string().max(40),
    z.union([z.string().max(500), z.number(), z.boolean(), z.array(z.string().max(100)).max(20)]),
  )
  .refine((value) => Object.keys(value).length <= 30, { message: 'Too many answers' });

const commonShape = {
  mobile: mobileField,
  name: z.string().trim().max(80).optional(),
  email: z.string().trim().max(120).optional(),
  persona: z.enum(PERSONAS).optional(),
  pincode: z.string().regex(/^[1-9]\d{5}$/).optional(),
  source_page: z.string().max(200).optional(),
  utm: utmSchema.optional(),
  notice_version: z.string().min(1).max(80),
  website: z.string().optional(),
  elapsed_ms: z.number().optional(),
  turnstile_token: z.string().optional(),
};

export const signupSchema = z
  .object({
    ...commonShape,
    consent_marketing: z.literal(true),
  })
  .superRefine((value, ctx) => {
    if (value.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value.email)) {
      ctx.addIssue({ code: 'custom', path: ['email'], message: 'Invalid' });
    }
    if (value.name && value.name.trim().length < 2) {
      ctx.addIssue({ code: 'custom', path: ['name'], message: 'Too short' });
    }
  });

export const enquirySchema = z
  .object({
    ...commonShape,
    type: z.enum(ENQUIRY_TYPES),
    organisation: z.string().trim().max(120).optional(),
    state: z.string().trim().max(80).optional(),
    district: z.string().trim().max(80).optional(),
    product_slug: z.string().regex(/^[a-z0-9-]+$/).optional(),
    quantity: z.number().int().min(1).max(10000).optional(),
    message: z.string().max(2000).optional(),
    answers: answersSchema.optional(),
    consent_followup: z.literal(true),
    consent_marketing: z.boolean().optional(),
  })
  .superRefine((value, ctx) => {
    if (value.type !== 'notify_me' && (!value.name || value.name.trim().length < 2)) {
      ctx.addIssue({ code: 'custom', path: ['name'], message: 'Required' });
    }
    if (value.name && value.name.trim().length > 0 && value.name.trim().length < 2) {
      ctx.addIssue({ code: 'custom', path: ['name'], message: 'Too short' });
    }
    if (value.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value.email)) {
      ctx.addIssue({ code: 'custom', path: ['email'], message: 'Invalid' });
    }
    if ((value.type === 'bulk' || value.type === 'partner') && !value.organisation?.trim()) {
      ctx.addIssue({ code: 'custom', path: ['organisation'], message: 'Required' });
    }
    if (
      (value.type === 'bulk' || value.type === 'distributor' || value.type === 'partner') &&
      !value.state?.trim()
    ) {
      ctx.addIssue({ code: 'custom', path: ['state'], message: 'Required' });
    }
    if (value.type === 'distributor' && !value.district?.trim()) {
      ctx.addIssue({ code: 'custom', path: ['district'], message: 'Required' });
    }
    if (value.type === 'notify_me' && !value.product_slug) {
      ctx.addIssue({ code: 'custom', path: ['product_slug'], message: 'Required' });
    }
  });

export type SignupInput = z.infer<typeof signupSchema>;
export type EnquiryInput = z.infer<typeof enquirySchema>;

function safeMessage(issue: z.ZodIssue): string {
  if (issue.code === 'too_small') return 'Too short';
  if (issue.code === 'too_big') return 'Too long';
  const code = issue.code as string;
  if (issue.message === 'Required' || issue.message === 'Invalid' || issue.message === 'Too short') {
    return issue.message;
  }
  if (code === 'invalid_literal' || code === 'invalid_value' || code === 'invalid_type') return 'Required';
  return 'Invalid';
}

export function fieldErrors(error: ZodError): Record<string, string> {
  const fields: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? 'body');
    if (!fields[key]) fields[key] = safeMessage(issue);
  }
  return fields;
}

function blankToUndefined(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  return trimmed === '' ? undefined : trimmed;
}

export function prepareBody(raw: Record<string, unknown>): Record<string, unknown> {
  const next = { ...raw };
  for (const key of ['name', 'email', 'pincode', 'organisation', 'state', 'district', 'message', 'product_slug']) {
    if (key in next) next[key] = blankToUndefined(next[key]);
  }
  if (next.utm && typeof next.utm === 'object') {
    const utm: Record<string, string> = {};
    for (const key of UTM_KEYS) {
      const value = (next.utm as Record<string, unknown>)[key];
      if (typeof value === 'string' && value.trim()) utm[key] = value.trim().slice(0, 100);
    }
    next.utm = utm;
  }
  return next;
}

export function serviceKey(): string {
  const raw = Deno.env.get('SUPABASE_SECRET_KEYS');
  let fromJson: string | undefined;
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as { default?: string };
      fromJson = parsed.default;
    } catch {
      fromJson = undefined;
    }
  }
  const key = fromJson ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!key) throw new Error('Missing Supabase service key');
  return key;
}

export function assertServiceConfig(): void {
  serviceKey();
  if (!Deno.env.get('SUPABASE_URL')) throw new Error('Missing SUPABASE_URL');
}

function adminClient(): SupabaseClient {
  return createClient(Deno.env.get('SUPABASE_URL') ?? '', serviceKey(), {
    auth: { persistSession: false },
  });
}

function allowedOrigin(origin: string | null): string | null {
  if (!origin) return null;
  const allowed = (Deno.env.get('ALLOWED_ORIGINS') ?? '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
  return allowed.includes(origin) ? origin : null;
}

function corsHeaders(origin: string): HeadersInit {
  return {
    'access-control-allow-origin': origin,
    'access-control-allow-headers': 'content-type, apikey, x-client-info',
    vary: 'Origin',
    'access-control-allow-methods': 'POST, OPTIONS',
  };
}

function json(status: number, body: unknown, origin: string | null): Response {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (origin) Object.assign(headers, corsHeaders(origin));
  return new Response(JSON.stringify(body), { status, headers });
}

function log(fn: string, type: string, outcome: string, status: number): void {
  console.log(`${fn} ${type} ${outcome} ${status}`);
}

function clientIp(req: Request): string {
  const forwarded = req.headers.get('x-forwarded-for');
  if (forwarded) return forwarded.split(',')[0]?.trim() || 'unknown';
  return req.headers.get('cf-connecting-ip') || 'unknown';
}

async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function verifyTurnstile(token: string, ip: string): Promise<boolean> {
  const secret = Deno.env.get('TURNSTILE_SECRET') ?? '';
  const body = new URLSearchParams({ secret, response: token, remoteip: ip });
  const response = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST',
    body,
  });
  const result = (await response.json()) as { success?: boolean };
  return result.success === true;
}

async function limit(
  client: SupabaseClient,
  bucket: string,
  max: number,
  windowSeconds: number,
): Promise<boolean> {
  const { data, error } = await client.rpc('rate_limit_hit', {
    p_bucket: bucket,
    p_max: max,
    p_window_seconds: windowSeconds,
  });
  if (error) throw error;
  return data === true;
}

function fakeOk(origin: string | null, fn: FnName): Response {
  console.log('honeypot');
  log(fn, 'unknown', 'honeypot', 200);
  return json(200, { ref: 'L-00-00000' }, origin);
}

async function notify(fn: FnName, type: string, ref: string, input: EnquiryInput): Promise<void> {
  const apiKey = Deno.env.get('RESEND_API_KEY');
  const from = Deno.env.get('LEAD_NOTIFY_FROM');
  if (!apiKey || !from || type === 'signup' || type === 'notify_me') return;
  const partners =
    type === 'partner' ||
    type === 'distributor' ||
    type === 'affiliate' ||
    input.answers?.enquiry_type === 'media';
  const to = Deno.env.get(partners ? 'LEAD_NOTIFY_PARTNERS' : 'LEAD_NOTIFY_SALES');
  if (!to) return;
  const site = Deno.env.get('SITE_URL') ?? '';
  const message = (input.message ?? '').slice(0, 300);
  const text = [
    `Ref: ${ref}`,
    `Type: ${type}`,
    `Name: ${input.name ?? ''}`,
    `Mobile: ${input.mobile}`,
    `Place: ${[input.state, input.district].filter(Boolean).join(' / ')}`,
    `Product: ${input.product_slug ?? ''}`,
    message ? `Message: ${message}` : '',
    site ? `Link: ${site}/#/admin/leads?ref=${ref}` : '',
  ]
    .filter(Boolean)
    .join('\n');
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      from,
      to: [to],
      subject: `New ${type} lead ${ref}`,
      text,
    }),
  });
  log(fn, type, response.ok ? 'notify_ok' : 'notify_failed', response.status);
}

export async function handle(fn: FnName, req: Request): Promise<Response> {
  const requestOrigin = req.headers.get('origin');
  const origin = allowedOrigin(requestOrigin);
  if (!origin) {
    log(fn, 'unknown', 'origin', 403);
    return json(403, { error: 'origin' }, null);
  }
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders(origin) });
  if (req.method !== 'POST') {
    log(fn, 'unknown', 'method', 405);
    return json(405, { error: 'method' }, origin);
  }

  const length = Number(req.headers.get('content-length') ?? '0');
  if (length > 10_240) {
    log(fn, 'unknown', 'too_large', 413);
    return json(413, { error: 'too_large' }, origin);
  }

  let raw: Record<string, unknown>;
  try {
    const text = await req.text();
    if (text.length > 10_240) {
      log(fn, 'unknown', 'too_large', 413);
      return json(413, { error: 'too_large' }, origin);
    }
    const parsed = JSON.parse(text) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('not an object');
    raw = parsed as Record<string, unknown>;
  } catch {
    log(fn, 'unknown', 'bad_json', 400);
    return json(400, { error: 'bad_json' }, origin);
  }

  const typeHint = fn === 'signup' ? 'signup' : typeof raw.type === 'string' ? raw.type : 'enquiry';
  if (typeof raw.website === 'string' && raw.website.trim() !== '') return fakeOk(origin, fn);
  if (typeof raw.elapsed_ms === 'number' && raw.elapsed_ms < 2500) {
    log(fn, typeHint, 'too_fast', 200);
    return json(200, { ref: 'L-00-00000' }, origin);
  }

  const turnstileSecret = Deno.env.get('TURNSTILE_SECRET');
  const appEnv = Deno.env.get('APP_ENV') ?? '';
  if (!turnstileSecret) {
    if (appEnv === 'production') {
      console.error(`${fn} TURNSTILE_SECRET is missing in production`);
      log(fn, typeHint, 'not_configured', 503);
      return json(503, { error: 'not_configured' }, origin);
    }
  } else {
    const token = typeof raw.turnstile_token === 'string' ? raw.turnstile_token : '';
    if (!token || !(await verifyTurnstile(token, clientIp(req)))) {
      log(fn, typeHint, 'verification_failed', 400);
      return json(400, { error: 'verification_failed' }, origin);
    }
  }

  const prepared = prepareBody(raw);
  const parsed = fn === 'signup' ? signupSchema.safeParse(prepared) : enquirySchema.safeParse(prepared);
  if (!parsed.success) {
    log(fn, typeHint, 'invalid', 422);
    return json(422, { error: 'invalid', fields: fieldErrors(parsed.error) }, origin);
  }
  const input = parsed.data;
  const leadType = fn === 'signup' ? 'signup' : (input as EnquiryInput).type;

  let client: SupabaseClient;
  try {
    client = adminClient();
  } catch (error) {
    console.error(fn, error instanceof Error ? error.message : 'config');
    log(fn, leadType, 'server', 500);
    return json(500, { error: 'server' }, origin);
  }

  const salt = Deno.env.get('RATE_LIMIT_SALT') ?? '';
  if (!salt) {
    console.error(`${fn} RATE_LIMIT_SALT is missing`);
    log(fn, leadType, 'server', 500);
    return json(500, { error: 'server' }, origin);
  }

  try {
    const ipHash = await sha256(`${clientIp(req)}${salt}`);
    const mobileHash = await sha256(`${input.mobile}${salt}`);
    const ipOk = await limit(client, `ip:${ipHash}`, 10, 3600);
    const mobileOk = await limit(client, `mobile:${mobileHash}`, 5, 86400);
    const globalOk = await limit(client, `global:${fn}`, 300, 3600);
    if (!ipOk || !mobileOk || !globalOk) {
      log(fn, leadType, 'rate_limited', 429);
      return json(429, { error: 'rate_limited' }, origin);
    }

    const consents: { purpose: string }[] =
      fn === 'signup'
        ? [{ purpose: 'marketing_whatsapp_sms' }]
        : [
            { purpose: 'lead_followup' },
            ...((input as EnquiryInput).consent_marketing ? [{ purpose: 'marketing_whatsapp_sms' }] : []),
          ];
    const enquiry = fn === 'enquiry' ? (input as EnquiryInput) : null;
    const payload = {
      type: leadType,
      mobile_e164: input.mobile,
      name: input.name ?? null,
      email: input.email ?? null,
      persona: input.persona ?? null,
      pincode: input.pincode ?? null,
      organisation: enquiry?.organisation ?? null,
      state: enquiry?.state ?? null,
      district: enquiry?.district ?? null,
      quantity: enquiry?.quantity ?? null,
      product_slug: enquiry?.product_slug ?? null,
      answers: enquiry?.answers ?? {},
      message: enquiry?.message ?? null,
      utm: input.utm ?? {},
      source_page: input.source_page ?? null,
      notice_version: input.notice_version,
      consents,
      evidence: {
        form: `${fn}:${leadType}`,
        ip_hash: ipHash,
        notice_version: input.notice_version,
        at: new Date().toISOString(),
      },
    };

    const { data, error } = await client.rpc('submit_lead', { p: payload });
    if (error) {
      console.error(error.code, error.message);
      log(fn, leadType, 'server', 500);
      return json(500, { error: 'server' }, origin);
    }
    const row = (Array.isArray(data) ? data[0] : data) as
      | { lead_ref: string; already_signed_up: boolean }
      | undefined;
    if (!row?.lead_ref) {
      log(fn, leadType, 'server', 500);
      return json(500, { error: 'server' }, origin);
    }

    if (enquiry && leadType !== 'notify_me') {
      const task = notify(fn, leadType, row.lead_ref, enquiry).catch(() => {
        log(fn, leadType, 'notify_failed', 0);
      });
      const runtime = (globalThis as { EdgeRuntime?: { waitUntil: (promise: Promise<unknown>) => void } })
        .EdgeRuntime;
      if (runtime) runtime.waitUntil(task);
    }

    if (fn === 'signup' && row.already_signed_up) {
      log(fn, leadType, 'already', 200);
      return json(200, { ref: row.lead_ref, already_signed_up: true }, origin);
    }
    log(fn, leadType, 'created', 201);
    return json(
      201,
      fn === 'signup' ? { ref: row.lead_ref, already_signed_up: false } : { ref: row.lead_ref },
      origin,
    );
  } catch (error) {
    console.error(fn, error instanceof Error ? error.message : 'server');
    log(fn, leadType, 'server', 500);
    return json(500, { error: 'server' }, origin);
  }
}
