import { adminCorsHeaders, allowedOrigin } from '../_shared/http.ts';
import type { StaffCaller } from '../admin-quotes/quotes.ts';

type Action = {
  rpc: string;
  roles: string[];
  args: (actor: string, body: Record<string, unknown>) => Record<string, unknown>;
};

const ACTIONS: Record<string, Action> = {
  list: { rpc: 'admin_order_list', roles: ['owner', 'operations', 'support'], args: (actor, body) => ({ p_actor: actor, p_tab: body.tab ?? 'all', p_search: body.search ?? '', p_limit: listLimit(body.limit), p_offset: listOffset(body.offset), p_status: body.status ?? null, p_channel: body.channel ?? null, p_payment: body.payment ?? null, p_state: body.state ?? null, p_from: body.from ?? null, p_to: body.to ?? null }) },
  detail: { rpc: 'admin_order_detail', roles: ['owner', 'operations', 'support'], args: (actor, body) => ({ p_actor: actor, p_order_no: body.order_no }) },
  create_manual: { rpc: 'admin_create_manual_order', roles: ['owner', 'operations'], args: (actor, body) => ({ p_actor: actor, p: body.order }) },
  pack: { rpc: 'admin_mark_packed', roles: ['owner', 'operations'], args: (actor, body) => ({ p_actor: actor, p_order_no: body.order_no }) },
  dispatch: { rpc: 'admin_mark_dispatched', roles: ['owner', 'operations'], args: (actor, body) => ({ p_actor: actor, p_order_no: body.order_no, p_courier: body.courier ?? '', p_tracking_no: body.tracking_no ?? '', p_eway_bill_no: body.eway_bill_no ?? '' }) },
  deliver: { rpc: 'admin_mark_delivered', roles: ['owner', 'operations'], args: (actor, body) => ({ p_actor: actor, p_order_no: body.order_no }) },
  cancel: { rpc: 'admin_cancel_order', roles: ['owner', 'operations'], args: (actor, body) => ({ p_actor: actor, p_order_no: body.order_no, p_reason_id: body.reason_id, p_note: body.note ?? '' }) },
  request_refund: { rpc: 'admin_request_refund', roles: ['owner', 'operations'], args: (actor, body) => ({ p_actor: actor, p_order_no: body.order_no, p_payment: body.payment_id, p_amount: body.amount_paise, p_reason_id: body.reason_id, p_note: body.note ?? '' }) },
  record_refund: { rpc: 'admin_record_refund', roles: ['owner'], args: (actor, body) => ({ p_actor: actor, p_refund: body.refund_id, p: body.refund }) },
  note: { rpc: 'admin_add_order_note', roles: ['owner', 'operations', 'support'], args: (actor, body) => ({ p_actor: actor, p_order_no: body.order_no, p_body: body.body ?? '', p_visible: body.visible_to_customer === true }) },
  export: { rpc: 'admin_export_orders', roles: ['owner', 'operations'], args: (actor, body) => ({ p_actor: actor, p_from: body.from ?? null, p_to: body.to ?? null, p_filters: body.filters ?? {} }) },
};

export type RefundCall = {
  url: string;
  authorization: string;
  body: { amount: number; receipt: string; notes: { order_no: string } };
};

export function razorpayRefundCall(paymentId: string, amountPaise: number, receipt: string, orderNo: string, keyId: string, keySecret: string): RefundCall {
  return {
    url: `https://api.razorpay.com/v1/payments/${paymentId}/refund`,
    authorization: `Basic ${btoa(`${keyId}:${keySecret}`)}`,
    body: { amount: amountPaise, receipt, notes: { order_no: orderNo } },
  };
}

function listLimit(value: unknown): number {
  if (typeof value !== 'number' || !Number.isInteger(value)) return 25;
  return Math.min(100, Math.max(1, value));
}

function listOffset(value: unknown): number {
  if (typeof value !== 'number' || !Number.isInteger(value)) return 0;
  return Math.max(0, value);
}

export function dispatchMessage(input: { orderNo: string; courier: string; tracking: string; link: string }): string {
  return `Order ${input.orderNo} is on the way with ${input.courier}. Tracking ${input.tracking}. ${input.link}`;
}

export type OrderDeps = {
  caller: () => Promise<StaffCaller | null>;
  call: (rpc: string, args: Record<string, unknown>) => Promise<unknown>;
  now?: Date;
  emailConfigured?: () => boolean;
  sendDispatchEmail?: (orderNo: string) => Promise<{ ok: boolean; error?: string; already?: boolean }>;
  whatsappText?: (orderNo: string) => Promise<string>;
  razorpayConfigured?: () => boolean;
  razorpayKeys?: () => { id: string; secret: string };
  refund?: (call: RefundCall) => Promise<{ id: string }>;
};

function reply(body: unknown, status: number, origin: string | null): Response {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (origin) Object.assign(headers, adminCorsHeaders(origin));
  return new Response(JSON.stringify(body), { status, headers });
}

export async function handleOrders(req: Request, deps: OrderDeps): Promise<Response> {
  const originHeader = req.headers.get('Origin');
  const origin = allowedOrigin(originHeader);
  if (originHeader && !origin) return reply({ error: 'Origin not allowed' }, 403, null);
  if (req.method === 'OPTIONS') {
    if (!origin) return reply({ error: 'Origin not allowed' }, 403, null);
    return new Response(null, { status: 204, headers: adminCorsHeaders(origin) });
  }
  if (req.method !== 'POST') return reply({ error: 'Method not allowed' }, 405, origin);

  const caller = await deps.caller();
  if (!caller || !caller.active) return reply({ error: 'Sign in as staff.' }, 403, origin);
  if (caller.accessExpiresAt && new Date(caller.accessExpiresAt).getTime() <= (deps.now ?? new Date()).getTime()) {
    return reply({ error: 'This access has expired.' }, 403, origin);
  }
  if (caller.aal !== 'aal2') return reply({ error: 'Finish two-step verification first.' }, 403, origin);

  let body: Record<string, unknown>;
  try {
    body = await req.json() as Record<string, unknown>;
  } catch {
    return reply({ error: 'That request could not be read.' }, 400, origin);
  }

  if (body.action === 'send_dispatch_email') {
    if (!['owner', 'operations'].includes(caller.role)) return reply({ error: 'You cannot do that.' }, 403, origin);
    if (!deps.emailConfigured?.()) return reply({ error: 'Email not configured' }, 400, origin);
    const sent = await deps.sendDispatchEmail?.(String(body.order_no ?? ''));
    if (!sent?.ok) return reply({ error: sent?.error ?? 'Email not configured' }, 400, origin);
    return reply({ ok: true, result: { already: sent.already === true } }, 200, origin);
  }

  if (body.action === 'whatsapp_text') {
    if (!['owner', 'operations', 'support'].includes(caller.role)) return reply({ error: 'You cannot do that.' }, 403, origin);
    const text = await deps.whatsappText?.(String(body.order_no ?? ''));
    return reply({ ok: true, result: text ?? '' }, 200, origin);
  }

  if (body.action === 'refund_online') {
    if (caller.role !== 'owner') return reply({ error: 'You cannot do that.' }, 403, origin);
    if (!deps.razorpayConfigured?.()) return reply({ error: 'Online refunds not configured' }, 400, origin);
    const prepared = await deps.call('admin_prepare_online_refund', { p_actor: caller.id, p_refund: body.refund_id }) as {
      id: string;
      amount_paise: number;
      razorpay_payment_id: string;
      order_no: string;
      razorpay_refund_id: string | null;
    };
    if (prepared.razorpay_refund_id) return reply({ ok: true, result: prepared.razorpay_refund_id }, 200, origin);
    const keys = deps.razorpayKeys?.() ?? { id: '', secret: '' };
    const call = razorpayRefundCall(
      prepared.razorpay_payment_id,
      prepared.amount_paise,
      prepared.id,
      prepared.order_no,
      keys.id,
      keys.secret,
    );
    const refund = await deps.refund?.(call);
    if (!refund?.id) return reply({ error: 'The bank did not start the refund.' }, 400, origin);
    await deps.call('admin_attach_razorpay_refund', { p_actor: caller.id, p_refund: prepared.id, p_razorpay_id: refund.id });
    return reply({ ok: true, result: refund.id }, 200, origin);
  }

  const action = ACTIONS[String(body.action ?? '')];
  if (!action) return reply({ error: 'That action is not available.' }, 400, origin);
  if (!action.roles.includes(caller.role)) return reply({ error: 'You cannot do that.' }, 403, origin);
  try {
    const result = await deps.call(action.rpc, action.args(caller.id, body));
    return reply({ ok: true, result }, 200, origin);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'That could not be saved.';
    return reply({ error: message }, 400, origin);
  }
}
