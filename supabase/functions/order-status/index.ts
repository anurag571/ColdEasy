import { orderStatusSchema } from '../_shared/checkoutSchema.ts';
import { normalizeMobile, serviceClient } from '../_shared/lead.ts';
import { allowedOrigin, clientIp, corsHeaders, json, limit, readJson, sha256, verifyTurnstile } from '../_shared/http.ts';

Deno.serve((req) => handleOrderStatus(req));

export async function handleOrderStatus(req: Request): Promise<Response> {
  const origin = allowedOrigin(req.headers.get('origin'));
  if (!origin) return json(403, { error: 'origin' }, null);
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders(origin) });
  if (req.method !== 'POST') return json(405, { error: 'method' }, origin);
  const body = await readJson(req, 10_240);
  if (!body.ok) return json(body.status, { error: body.error }, origin);
  const parsed = orderStatusSchema.safeParse(body.raw);
  if (!parsed.success) return json(422, { error: 'invalid' }, origin);

  const client = serviceClient();
  const salt = Deno.env.get('RATE_LIMIT_SALT') ?? '';
  if (!salt) return json(500, { error: 'server' }, origin);
  const ipHash = await sha256(`${clientIp(req)}${salt}`);

  if (parsed.data.action === 'view') {
    const ok = await limit(client, `order-view:${ipHash}`, 60, 600);
    if (!ok) return json(429, { error: 'rate_limited' }, origin);
    const { data } = await client.rpc('order_public_view', { p_token: parsed.data.token });
    if (!data) return json(404, { error: 'not_found' }, origin);
    return json(200, data, origin);
  }

  const turnstileSecret = Deno.env.get('TURNSTILE_SECRET');
  if (turnstileSecret) {
    const token = parsed.data.turnstile_token ?? '';
    if (!token || !(await verifyTurnstile(token, clientIp(req)))) {
      return json(400, { error: 'verification_failed' }, origin);
    }
  }
  const mobile = normalizeMobile(parsed.data.mobile);
  if (!mobile) return json(404, { error: 'not_found' }, origin);
  const ipOk = await limit(client, `order-find:${ipHash}`, 5, 600);
  const orderOk = await limit(client, `order-no:${await sha256(`${parsed.data.order_no}${salt}`)}`, 5, 3600);
  if (!ipOk || !orderOk) return json(429, { error: 'rate_limited' }, origin);
  const { data } = await client.rpc('find_order_token', { p_order_no: parsed.data.order_no, p_mobile_e164: mobile });
  if (!data) return json(404, { error: 'not_found' }, origin);
  return json(200, { token: data }, origin);
}
