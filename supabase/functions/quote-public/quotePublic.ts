import { z } from 'zod';
import { allowedOrigin, clientIp, corsHeaders, json, sha256 } from '../_shared/http.ts';

const token = z.string().regex(/^[A-Za-z0-9_-]{32,}$/);
const sources = ['bank_transfer', 'upi_direct', 'cheque', 'demand_draft', 'cash'] as const;

const viewSchema = z.object({ action: z.literal('view'), token }).strict();
const acceptSchema = z.object({
  action: z.literal('accept'),
  token,
  name: z.string().trim().min(2).max(80),
  designation: z.string().trim().min(2).max(80),
  authorised: z.literal(true),
  po_no: z.string().trim().max(60).optional(),
  turnstile_token: z.string().min(1),
}).strict();
const reportSchema = z.object({
  action: z.literal('report_payment'),
  token,
  source: z.enum(sources),
  amount_paise: z.number().int().positive(),
  reference: z.string().trim().min(1).max(40).optional(),
  received_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  payer_name: z.string().trim().min(2).max(80).optional(),
  proof_path: z.string().trim().max(200).optional(),
  turnstile_token: z.string().min(1),
}).strict().superRefine((value, ctx) => {
  if (value.source !== 'cash' && !value.reference) {
    ctx.addIssue({ code: 'custom', path: ['reference'], message: 'Enter the reference' });
  }
  const prefix = `payment-proofs/${value.token}/`;
  if (value.proof_path && (value.proof_path.includes('..') || !value.proof_path.startsWith(prefix))) {
    ctx.addIssue({ code: 'custom', path: ['proof_path'], message: 'That proof is not for this quotation' });
  }
});
const proofSchema = z.object({
  action: z.literal('proof_upload'),
  token,
  filename: z.string().trim().min(1).max(80),
  content_type: z.enum(['image/jpeg', 'image/png', 'application/pdf']),
  turnstile_token: z.string().min(1),
}).strict();

export const quotePublicSchema = z.union([viewSchema, acceptSchema, reportSchema, proofSchema]);

export type QuotePublicDeps = {
  salt: string;
  limit: (bucket: string, max: number, windowSeconds: number) => Promise<boolean>;
  turnstile: (token: string, ip: string) => Promise<boolean>;
  view: (token: string) => Promise<Record<string, unknown>>;
  accept: (token: string, body: Record<string, unknown>) => Promise<Record<string, unknown>>;
  report: (token: string, body: Record<string, unknown>) => Promise<string>;
  signUpload?: (token: string, filename: string, contentType: string) => Promise<{ url: string; path: string }>;
};

export async function handleQuotePublic(req: Request, deps: QuotePublicDeps): Promise<Response> {
  const originHeader = req.headers.get('Origin');
  const origin = allowedOrigin(originHeader);
  if (originHeader && !origin) return json(403, { error: 'origin' }, null);
  if (req.method === 'OPTIONS') {
    if (!origin) return json(403, { error: 'origin' }, null);
    return new Response(null, { status: 204, headers: corsHeaders(origin) });
  }
  if (req.method !== 'POST') return json(405, { error: 'method' }, origin);
  if (!deps.salt) return json(500, { error: 'server' }, origin);

  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return json(400, { error: 'bad_json' }, origin);
  }
  const parsed = quotePublicSchema.safeParse(raw);
  if (!parsed.success) return json(400, { error: 'invalid' }, origin);
  const body = parsed.data;
  const ipHash = await sha256(`${clientIp(req)}${deps.salt}`);

  if (body.action === 'view') {
    const ok = await deps.limit(`quote-view:${ipHash}`, 60, 600);
    if (!ok) return json(429, { error: 'rate_limited' }, origin);
    return json(200, await deps.view(body.token), origin);
  }

  const human = await deps.turnstile(body.turnstile_token, clientIp(req));
  if (!human) return json(400, { error: 'turnstile' }, origin);

  if (body.action === 'proof_upload') {
    const tokenOk = await deps.limit(`quote-proof:${body.token}`, 5, 86400);
    if (!tokenOk) return json(429, { error: 'rate_limited' }, origin);
    if (!deps.signUpload) return json(503, { error: 'not_configured' }, origin);
    const signed = await deps.signUpload(body.token, body.filename, body.content_type);
    return json(200, signed, origin);
  }

  if (body.action === 'accept') {
    const ipOk = await deps.limit(`quote-accept-ip:${ipHash}`, 5, 600);
    const tokenOk = await deps.limit(`quote-accept:${body.token}`, 5, 3600);
    if (!ipOk || !tokenOk) return json(429, { error: 'rate_limited' }, origin);
    const fingerprint = await sha256(`${clientIp(req)}|${req.headers.get('user-agent') ?? ''}|${deps.salt}`);
    const result = await deps.accept(body.token, {
      name: body.name,
      designation: body.designation,
      authorised: 'true',
      po_no: body.po_no ?? '',
      fingerprint,
    });
    return json(200, result, origin);
  }

  const tokenOk = await deps.limit(`quote-report:${body.token}`, 5, 86400);
  if (!tokenOk) return json(429, { error: 'rate_limited' }, origin);
  const id = await deps.report(body.token, {
    source: body.source,
    amount_paise: body.amount_paise,
    reference: body.reference ?? '',
    received_on: body.received_on,
    payer_name: body.payer_name ?? '',
    proof_path: body.proof_path ?? '',
  });
  return json(200, { payment_id: id }, origin);
}
