import { checkoutSchema } from '../_shared/checkoutSchema.ts';
import { normalizeMobile, serviceClient } from '../_shared/lead.ts';
import { allowedOrigin, clientIp, corsHeaders, json, limit, readJson, sha256, verifyTurnstile } from '../_shared/http.ts';
import { createOrder } from '../_shared/razorpay.ts';

Deno.serve((req) => handleCheckout(req));

export async function handleCheckout(req: Request): Promise<Response> {
  const origin = allowedOrigin(req.headers.get('origin'));
  if (!origin) return json(403, { error: 'origin' }, null);
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders(origin) });
  if (req.method !== 'POST') return json(405, { error: 'method' }, origin);

  const body = await readJson(req, 10_240);
  if (!body.ok) return json(body.status, { error: body.error }, origin);
  if (typeof body.raw.website === 'string' && body.raw.website.trim() !== '') {
    return json(200, { error: 'honeypot' }, origin);
  }

  const turnstileSecret = Deno.env.get('TURNSTILE_SECRET');
  if (!turnstileSecret && (Deno.env.get('APP_ENV') ?? '') === 'production') {
    return json(503, { error: 'not_configured' }, origin);
  }
  if (turnstileSecret) {
    const token = typeof body.raw.turnstile_token === 'string' ? body.raw.turnstile_token : '';
    if (!token || !(await verifyTurnstile(token, clientIp(req)))) {
      return json(400, { error: 'verification_failed' }, origin);
    }
  }

  const parsed = checkoutSchema.safeParse(body.raw);
  if (!parsed.success) return json(422, { error: 'invalid' }, origin);
  const mobile = normalizeMobile(parsed.data.contact.mobile);
  if (!mobile) return json(422, { error: 'invalid' }, origin);
  if (parsed.data.contact.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(parsed.data.contact.email)) {
    return json(422, { error: 'invalid' }, origin);
  }

  const client = serviceClient();
  const salt = Deno.env.get('RATE_LIMIT_SALT') ?? '';
  if (!salt) return json(500, { error: 'server' }, origin);
  const ipHash = await sha256(`${clientIp(req)}${salt}`);
  const mobileHash = await sha256(`${mobile}${salt}`);
  const ipOk = await limit(client, `checkout-ip:${ipHash}`, 10, 600);
  const mobileOk = await limit(client, `checkout-mobile:${mobileHash}`, 5, 3600);
  if (!ipOk || !mobileOk) return json(429, { error: 'rate_limited' }, origin);

  const { data, error } = await client.rpc('create_checkout_order', {
    p: {
      items: parsed.data.items,
      contact: { ...parsed.data.contact, mobile, email: parsed.data.contact.email ?? null },
      address: parsed.data.address,
      gstin: parsed.data.gstin ?? null,
      utm: parsed.data.utm ?? {},
      notice_version: 'checkout-2026-12',
    },
  });
  if (error) return json(500, { error: 'server' }, origin);
  const result = data as { error?: string; skus?: string[]; prices?: unknown; ok?: boolean; order_id?: string; order_no?: string; public_token?: string; total_paise?: number };
  if (result.error === 'checkout_closed') return json(503, { error: 'checkout_closed' }, origin);
  if (result.error) return json(409, result, origin);

  const razorpay = await createOrder(result.total_paise ?? 0, result.order_no ?? '');
  if (!razorpay) {
    await client.rpc('cancel_checkout_order', { p_order: result.order_id, p_reason: 'razorpay_create_failed' });
    return json(502, { error: 'payment_unavailable' }, origin);
  }
  await client.rpc('attach_razorpay_order', { p_order: result.order_id, p_razorpay_order_id: razorpay.id });
  return json(200, {
    order_no: result.order_no,
    order_token: result.public_token,
    razorpay_order_id: razorpay.id,
    key_id: Deno.env.get('RAZORPAY_KEY_ID'),
    amount_paise: result.total_paise,
    prefill: { name: parsed.data.contact.name, contact: mobile },
  }, origin);
}
