import { authorizeCron, resolveRecipients, sendEmail } from '../_shared/alerts.ts';
import { constantTimeEqual } from '../_shared/http.ts';
import { serviceClient } from '../_shared/lead.ts';
import { fetchOrderPayments, scrubWebhookPayload, verifyWebhookSignature } from '../_shared/razorpay.ts';

if (import.meta.main) Deno.serve((req) => handleWebhook(req));

function waitUntil(task: Promise<unknown>) {
  const runtime = (globalThis as { EdgeRuntime?: { waitUntil: (promise: Promise<unknown>) => void } }).EdgeRuntime;
  if (runtime) runtime.waitUntil(task);
}

type RpcError = { message: string };
type RpcResult = { data: unknown; error: RpcError | null };

type EventUpdate = PromiseLike<{ data: { id: string }[] | null; error: RpcError | null }> & {
  eq: (column: string, value: string) => EventUpdate;
  or: (filters: string) => EventUpdate;
  select: (columns: string) => EventUpdate;
};

type WebhookDb = {
  from: (table: 'webhook_events') => {
    insert: (row: Record<string, unknown>) => PromiseLike<{ error: { code?: string; message?: string } | null }>;
    select: (columns: string) => {
      eq: (column: string, value: string) => {
        maybeSingle: () => PromiseLike<{ data: { outcome: string | null } | null; error: RpcError | null }>;
      };
    };
    update: (patch: Record<string, unknown>) => EventUpdate;
  };
  rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<RpcResult>;
};

type ParsedEvent = {
  event?: string;
  payload?: { payment?: { entity?: Record<string, unknown> }; refund?: { entity?: Record<string, unknown> } };
};

const SETTLED = ['ok', 'ignored', 'alert'];

export async function handleWebhook(
  req: Request,
  deps?: {
    client?: WebhookDb;
    notifyPaid?: (razorpayOrderId: string) => Promise<void>;
    verify?: (raw: string, header: string | null) => Promise<boolean>;
  },
): Promise<Response> {
  const url = new URL(req.url);
  if (url.searchParams.get('job') === 'sweep') return sweep(req);
  if (req.method !== 'POST') return new Response('method', { status: 405 });
  const raw = await req.text();
  if (raw.length > 65_536) return new Response('too_large', { status: 413 });
  const header = req.headers.get('x-razorpay-signature');
  const signatureOk = deps?.verify ? await deps.verify(raw, header) : await verifyWebhookSignature(raw, header);
  if (!signatureOk) return new Response('bad_signature', { status: 400 });

  let parsed: ParsedEvent;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return new Response('bad_json', { status: 400 });
  }
  const eventId = req.headers.get('x-razorpay-event-id');
  if (!eventId) return new Response('missing_event', { status: 400 });

  const client = deps?.client ?? (serviceClient() as unknown as WebhookDb);
  const notify = deps?.notifyPaid ?? notifyPaid;
  const { error: insertError } = await client.from('webhook_events').insert({
    id: eventId,
    event: parsed.event ?? 'unknown',
    payload: scrubWebhookPayload(parsed),
  });
  if (insertError) {
    if (insertError.code === '23505') return retryEvent(client, eventId, parsed, notify);
    return new Response('error', { status: 500 });
  }
  return finishEvent(client, eventId, parsed, notify);
}

async function retryEvent(
  client: WebhookDb,
  eventId: string,
  parsed: ParsedEvent,
  notify: (razorpayOrderId: string) => Promise<void>,
): Promise<Response> {
  const { data: stored, error: readError } = await client.from('webhook_events').select('outcome').eq('id', eventId).maybeSingle();
  if (readError) return new Response('error', { status: 500 });
  const outcome = stored?.outcome ?? '';
  if (SETTLED.some((prefix) => outcome.startsWith(prefix))) return new Response('ok', { status: 200 });

  const { data: claimed, error: claimError } = await client
    .from('webhook_events')
    .update({ outcome: 'processing', processed_at: new Date().toISOString() })
    .eq('id', eventId)
    .or('outcome.is.null,outcome.eq.error')
    .select('id');
  if (claimError) return new Response('error', { status: 500 });
  if (!claimed || claimed.length === 0) return new Response('ok', { status: 200 });
  return finishEvent(client, eventId, parsed, notify);
}

async function finishEvent(
  client: WebhookDb,
  eventId: string,
  parsed: ParsedEvent,
  notify: (razorpayOrderId: string) => Promise<void>,
): Promise<Response> {
  try {
    const applied = await applyEvent(parsed, client, notify);
    await client.from('webhook_events').update({
      processed_at: new Date().toISOString(),
      outcome: applied.outcome,
      error: null,
    }).eq('id', eventId);
    return new Response('ok', { status: 200 });
  } catch (error) {
    await client.from('webhook_events').update({
      outcome: 'error',
      error: error instanceof Error ? error.message : 'error',
    }).eq('id', eventId);
    return new Response('error', { status: 500 });
  }
}

function settle(result: RpcResult): { outcome: string; already: boolean } {
  if (result.error) throw new Error(result.error.message);
  const data = (result.data ?? null) as { error?: string; already?: boolean } | null;
  const code = data?.error;
  if (!code) return { outcome: 'ok', already: data?.already === true };
  if (code === 'unknown_order' || code === 'unknown_payment') return { outcome: `ignored:${code}`, already: false };
  if (code === 'amount_mismatch') return { outcome: 'alert:amount_mismatch', already: false };
  throw new Error(code);
}

async function applyEvent(
  parsed: ParsedEvent,
  client: WebhookDb,
  notify: (razorpayOrderId: string) => Promise<void>,
): Promise<{ outcome: string }> {
  const payment = parsed.payload?.payment?.entity;
  const refund = parsed.payload?.refund?.entity;
  if (parsed.event === 'payment.captured' || parsed.event === 'order.paid') {
    const orderId = String(payment?.order_id ?? '');
    const settled = settle(await client.rpc('mark_order_paid', {
      p_razorpay_order_id: orderId,
      p_payment: {
        id: payment?.id,
        amount: payment?.amount,
        method: payment?.method ?? null,
        status: payment?.status ?? 'captured',
      },
    }));
    if (settled.outcome === 'ok' && !settled.already) waitUntil(notify(orderId));
    return { outcome: settled.outcome };
  }
  if (parsed.event === 'payment.failed') {
    const settled = settle(await client.rpc('mark_payment_failed', {
      p_razorpay_order_id: String(payment?.order_id ?? ''),
      p_payment: payment ?? {},
    }));
    return { outcome: settled.outcome };
  }
  if (parsed.event === 'refund.processed') {
    const settled = settle(await client.rpc('mark_order_refunded', {
      p_razorpay_payment_id: String(refund?.payment_id ?? ''),
      p_refund: { id: refund?.id, amount: refund?.amount },
    }));
    return { outcome: settled.outcome };
  }
  return { outcome: 'ok' };
}

async function notifyPaid(razorpayOrderId: string) {
  try {
    const client = serviceClient();
    const { data } = await client.from('orders').select('id, order_no, public_token, total_paise, discount_paise, coupon_code, contact_id').eq('razorpay_order_id', razorpayOrderId).maybeSingle();
    if (!data) return;
    const { data: contact } = await client.from('contacts').select('email').eq('id', data.contact_id).maybeSingle();
    const { data: items } = await client.from('order_items').select('name, qty').eq('order_id', data.id);
    const site = Deno.env.get('SITE_URL') ?? '';
    const lines = (items ?? []).map((item) => `${item.qty} x ${item.name}`).join('\n');
    const discountLine = data.discount_paise
      ? `Discount (${data.coupon_code ?? 'code'}): ${data.discount_paise} paise\n`
      : '';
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
        text: `Order ${data.order_no}\n${lines}\n${discountLine}Total paise: ${data.total_paise}\n${link}\nWhatsApp: https://wa.me/919182968542`,
        html: `<p>Order ${data.order_no}</p><pre>${lines}</pre>${data.discount_paise ? `<p>Discount (${data.coupon_code ?? 'code'}): ${data.discount_paise} paise</p>` : ''}<p>Total paise: ${data.total_paise}</p><p><a href="${link}">View order</a></p><p><a href="https://wa.me/919182968542">WhatsApp support</a></p>`,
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
