import { verifySchema } from '../_shared/checkoutSchema.ts';
import { serviceClient } from '../_shared/lead.ts';
import { allowedOrigin, clientIp, corsHeaders, json, limit, readJson, sha256 } from '../_shared/http.ts';
import { fetchOrderPayments, verifyPaymentSignature } from '../_shared/razorpay.ts';

if (import.meta.main) Deno.serve((req) => handleVerify(req));

function waitUntil(task: Promise<unknown>) {
  const runtime = (globalThis as { EdgeRuntime?: { waitUntil: (promise: Promise<unknown>) => void } }).EdgeRuntime;
  if (runtime) runtime.waitUntil(task);
}

export async function handleVerify(req: Request): Promise<Response> {
  const origin = allowedOrigin(req.headers.get('origin'));
  if (!origin) return json(403, { error: 'origin' }, null);
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders(origin) });
  if (req.method !== 'POST') return json(405, { error: 'method' }, origin);
  const body = await readJson(req, 10_240);
  if (!body.ok) return json(body.status, { error: body.error }, origin);
  const parsed = verifySchema.safeParse(body.raw);
  if (!parsed.success) return json(422, { error: 'invalid' }, origin);

  const client = serviceClient();
  const salt = Deno.env.get('RATE_LIMIT_SALT') ?? 'salt';
  const ipOk = await limit(client, `verify-ip:${await sha256(`${clientIp(req)}${salt}`)}`, 20, 600);
  if (!ipOk) return json(429, { error: 'rate_limited' }, origin);

  const valid = await verifyPaymentSignature(
    parsed.data.razorpay_order_id,
    parsed.data.razorpay_payment_id,
    parsed.data.razorpay_signature,
  );
  if (!valid) {
    console.log('checkout-verify bad_signature');
    return json(400, { error: 'bad_signature' }, origin);
  }
  const { data } = await client.rpc('mark_order_verifying', {
    p_token: parsed.data.order_token,
    p_razorpay_order_id: parsed.data.razorpay_order_id,
  });
  if (data !== true) return json(404, { error: 'not_found' }, origin);

  waitUntil(confirmCaptured(parsed.data.razorpay_order_id));
  return json(200, { next: `/order/${parsed.data.order_token}` }, origin);
}

async function confirmCaptured(razorpayOrderId: string) {
  const payments = await fetchOrderPayments(razorpayOrderId);
  const captured = payments.find((item) => item.status === 'captured');
  if (!captured) return;
  const client = serviceClient();
  await client.rpc('mark_order_paid', {
    p_razorpay_order_id: razorpayOrderId,
    p_payment: { id: captured.id, amount: captured.amount, method: captured.method ?? null, status: captured.status },
  });
}
