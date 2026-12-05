import { authorizeCron, resolveRecipients, sendEmail } from '../_shared/alerts.ts';
import { constantTimeEqual } from '../_shared/http.ts';
import { serviceClient } from '../_shared/lead.ts';
import { fetchOrderPayments, scrubWebhookPayload, verifyWebhookSignature } from '../_shared/razorpay.ts';

Deno.serve((req) => handleWebhook(req));

function waitUntil(task: Promise<unknown>) {
  const runtime = (globalThis as { EdgeRuntime?: { waitUntil: (promise: Promise<unknown>) => void } }).EdgeRuntime;
  if (runtime) runtime.waitUntil(task);
}

export async function handleWebhook(req: Request): Promise<Response> {
  const url = new URL(req.url);
  if (url.searchParams.get('job') === 'sweep') return sweep(req);
  if (req.method !== 'POST') return new Response('method', { status: 405 });
  const raw = await req.text();
  if (raw.length > 65_536) return new Response('too_large', { status: 413 });
  const header = req.headers.get('x-razorpay-signature');
  if (!(await verifyWebhookSignature(raw, header))) return new Response('bad_signature', { status: 400 });

  let parsed: { event?: string; payload?: { payment?: { entity?: Record<string, unknown> }; refund?: { entity?: Record<string, unknown> } } };
  try {
    parsed = JSON.parse(raw);
  } catch {
    return new Response('bad_json', { status: 400 });
  }
  const eventId = req.headers.get('x-razorpay-event-id');
  if (!eventId) return new Response('missing_event', { status: 400 });

  const client = serviceClient();
  const { error: insertError } = await client.from('webhook_events').insert({
    id: eventId,
    event: parsed.event ?? 'unknown',
    payload: scrubWebhookPayload(parsed),
  });
  if (insertError) {
    if (insertError.code === '23505') return new Response('ok', { status: 200 });
    return new Response('error', { status: 500 });
  }

  try {
    await applyEvent(parsed);
    await client.from('webhook_events').update({ processed_at: new Date().toISOString(), outcome: 'ok' }).eq('id', eventId);
    return new Response('ok', { status: 200 });
  } catch (error) {
    await client.from('webhook_events').update({
      outcome: 'error',
      error: error instanceof Error ? error.message : 'error',
    }).eq('id', eventId);
    return new Response('error', { status: 500 });
  }
}

async function applyEvent(parsed: {
  event?: string;
  payload?: { payment?: { entity?: Record<string, unknown> }; refund?: { entity?: Record<string, unknown> } };
}) {
  const client = serviceClient();
  const payment = parsed.payload?.payment?.entity;
  const refund = parsed.payload?.refund?.entity;
  if (parsed.event === 'payment.captured' || parsed.event === 'order.paid') {
    const orderId = String(payment?.order_id ?? '');
    const result = await client.rpc('mark_order_paid', {
      p_razorpay_order_id: orderId,
      p_payment: {
        id: payment?.id,
        amount: payment?.amount,
        method: payment?.method ?? null,
        status: payment?.status ?? 'captured',
      },
    });
    const paid = result.data as { error?: string } | null;
    if (!result.error && !paid?.error) waitUntil(notifyPaid(orderId));
    return;
  }
  if (parsed.event === 'payment.failed') {
    await client.rpc('mark_payment_failed', {
      p_razorpay_order_id: String(payment?.order_id ?? ''),
      p_payment: payment ?? {},
    });
    return;
  }
  if (parsed.event === 'refund.processed') {
    await client.rpc('mark_order_refunded', {
      p_razorpay_payment_id: String(refund?.payment_id ?? ''),
      p_refund: { amount: refund?.amount },
    });
  }
}

async function notifyPaid(razorpayOrderId: string) {
  try {
    const client = serviceClient();
    const { data } = await client.from('orders').select('id, order_no, public_token, total_paise, contact_id').eq('razorpay_order_id', razorpayOrderId).maybeSingle();
    if (!data) return;
    const { data: contact } = await client.from('contacts').select('email').eq('id', data.contact_id).maybeSingle();
    const { data: items } = await client.from('order_items').select('name, qty').eq('order_id', data.id);
    const site = Deno.env.get('SITE_URL') ?? '';
    const lines = (items ?? []).map((item) => `${item.qty} x ${item.name}`).join('\n');
    const link = `${site}/order/${data.public_token}`;
    const { data: environment } = await client.rpc('alert_environment');
    const production = environment === 'production';
    const stagingTo = (Deno.env.get('STAGING_ALERT_TO') ?? '').split(',').map((item) => item.trim()).filter(Boolean);
    const customerTo = production ? (contact?.email ? [contact.email] : []) : stagingTo;
    if (customerTo.length > 0 && (production ? Boolean(contact?.email) : true)) {
      const subject = `${production ? '' : '[STAGING] '}ColdEasy order ${data.order_no}`;
      await sendEmail({
        to: customerTo,
        subject,
        text: `Order ${data.order_no}\n${lines}\nTotal paise: ${data.total_paise}\n${link}\nWhatsApp: https://wa.me/919182968542`,
        html: `<p>Order ${data.order_no}</p><pre>${lines}</pre><p>Total paise: ${data.total_paise}</p><p><a href="${link}">View order</a></p><p><a href="https://wa.me/919182968542">WhatsApp support</a></p>`,
        idempotencyKey: `order-${data.order_no}`,
      });
    }
    const { data: recipients } = await client.from('alert_recipients').select('route, email, is_active');
    const resolved = resolveRecipients('sales', production ? 'production' : 'staging', recipients ?? [], {
      STAGING_ALERT_TO: Deno.env.get('STAGING_ALERT_TO') ?? undefined,
      LEAD_ALERT_FALLBACK_TO: Deno.env.get('LEAD_ALERT_FALLBACK_TO') ?? undefined,
    });
    if (resolved.emails.length > 0) {
      await sendEmail({
        to: resolved.emails,
        subject: `${production ? '' : '[STAGING] '}New paid order ${data.order_no}`,
        text: `Paid order ${data.order_no}. Total paise ${data.total_paise}. No customer details in this alert.`,
        html: `<p>Paid order ${data.order_no}. Total paise ${data.total_paise}.</p>`,
        idempotencyKey: `sales-${data.order_no}`,
      });
    }
  } catch (error) {
    console.log(`payments notify ${error instanceof Error ? error.message : 'error'}`);
  }
}

async function sweep(req: Request): Promise<Response> {
  const secret = Deno.env.get('PAYMENTS_CRON_SECRET');
  const denied = authorizeCron(req.headers.get('x-cron-secret'), secret);
  if (denied) return denied;
  if (!secret || !constantTimeEqual(req.headers.get('x-cron-secret') ?? '', secret)) {
    return new Response('unauthorized', { status: 401 });
  }
  const client = serviceClient();
  const { data: rows } = await client.rpc('orders_needing_recheck');
  let paid = 0;
  let failed = 0;
  for (const row of (rows ?? []) as { razorpay_order_id: string }[]) {
    const payments = await fetchOrderPayments(row.razorpay_order_id);
    const captured = payments.find((item) => item.status === 'captured');
    if (captured) {
      await client.rpc('mark_order_paid', {
        p_razorpay_order_id: row.razorpay_order_id,
        p_payment: { id: captured.id, amount: captured.amount, method: captured.method ?? null },
      });
      paid += 1;
      continue;
    }
    const failure = payments.find((item) => item.status === 'failed');
    if (failure) {
      await client.rpc('mark_payment_failed', { p_razorpay_order_id: row.razorpay_order_id, p_payment: failure });
      failed += 1;
    }
  }
  const { data: expired } = await client.rpc('expire_unpaid_orders');
  console.log(`payments-sweep paid=${paid} failed=${failed} expired=${expired ?? 0}`);
  return new Response(JSON.stringify({ paid, failed, expired: expired ?? 0 }), { status: 200 });
}
