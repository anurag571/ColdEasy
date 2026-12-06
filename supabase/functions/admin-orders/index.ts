import { createClient } from '@supabase/supabase-js';
import { sendEmail } from '../_shared/alerts.ts';
import { allowedOrigin, decodeJwtPayload } from '../_shared/http.ts';
import type { StaffCaller } from '../admin-quotes/quotes.ts';
import { dispatchMessage, handleOrders, razorpayRefundCall, type OrderDeps } from './orders.ts';

function service() {
  const url = Deno.env.get('SUPABASE_URL') ?? '';
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

async function callerFrom(req: Request): Promise<StaffCaller | null> {
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!token) return null;
  const client = service();
  const { data, error } = await client.auth.getUser(token);
  if (error || !data.user) return null;
  let claimsAal: string | undefined;
  const auth = client.auth as { getClaims?: (jwt: string) => Promise<{ data?: { claims?: { aal?: string } } | null }> };
  if (typeof auth.getClaims === 'function') {
    try {
      claimsAal = (await auth.getClaims(token)).data?.claims?.aal;
    } catch {
      claimsAal = undefined;
    }
  }
  const payload = claimsAal ? { aal: claimsAal } : decodeJwtPayload(token) as { aal?: string };
  const { data: row } = await client.from('admin_users').select('role, is_active, access_expires_at').eq('id', data.user.id).maybeSingle();
  if (!row?.is_active) return null;
  return { id: data.user.id, aal: payload.aal ?? 'aal1', role: row.role, active: true, accessExpiresAt: row.access_expires_at };
}

async function orderMail(client: ReturnType<typeof service>, orderNo: string) {
  const { data: order } = await client.from('orders').select('id, order_no, public_token, courier, tracking_no, contact_id, status').eq('order_no', orderNo).maybeSingle();
  if (!order || order.status !== 'dispatched' || !order.courier || !order.tracking_no) {
    return { ok: false as const, error: 'Dispatch this order before emailing.' };
  }
  const { data: sent } = await client.from('order_events').select('id').eq('order_id', order.id).eq('body', 'dispatch_email').limit(1);
  if (sent && sent.length > 0) return { ok: true as const, already: true };
  const { data: contact } = await client.from('contacts').select('email').eq('id', order.contact_id).maybeSingle();
  const staging = (Deno.env.get('APP_ENV') ?? '') !== 'production';
  const stagingTo = (Deno.env.get('STAGING_ALERT_TO') ?? '').split(',').map((item) => item.trim()).filter(Boolean);
  const to = staging ? stagingTo : (contact?.email ? [contact.email] : []);
  if (to.length === 0) return { ok: false as const, error: 'Email not configured' };
  const site = (Deno.env.get('SITE_URL') ?? 'http://127.0.0.1:3000').replace(/\/$/, '');
  const link = `${site}/order/${order.public_token}`;
  const text = dispatchMessage({ orderNo: order.order_no, courier: order.courier, tracking: order.tracking_no, link });
  const result = await sendEmail({
    to,
    subject: `Order ${order.order_no} is on the way`,
    text,
    html: `<p>${text}</p>`,
    idempotencyKey: `dispatch-${order.id}`,
  });
  if (!result.ok) return { ok: false as const, error: 'Email not configured' };
  await client.from('order_events').insert({ order_id: order.id, kind: 'system', body: 'dispatch_email', visible_to_customer: false });
  return { ok: true as const, already: false };
}

export function productionDeps(req: Request): OrderDeps {
  const client = service();
  return {
    caller: () => callerFrom(req),
    call: async (rpc, args) => {
      const { data, error } = await client.rpc(rpc, args);
      if (error) throw new Error(error.message);
      return data;
    },
    emailConfigured: () => Boolean(Deno.env.get('RESEND_API_KEY') && Deno.env.get('LEAD_NOTIFY_FROM')),
    sendDispatchEmail: (orderNo) => orderMail(client, orderNo),
    whatsappText: async (orderNo) => {
      const { data: order } = await client.from('orders').select('order_no, public_token, courier, tracking_no').eq('order_no', orderNo).maybeSingle();
      const site = (Deno.env.get('SITE_URL') ?? 'http://127.0.0.1:3000').replace(/\/$/, '');
      return dispatchMessage({
        orderNo: order?.order_no ?? orderNo,
        courier: order?.courier ?? '',
        tracking: order?.tracking_no ?? '',
        link: `${site}/order/${order?.public_token ?? ''}`,
      });
    },
    razorpayConfigured: () => Boolean(Deno.env.get('RAZORPAY_KEY_ID') && Deno.env.get('RAZORPAY_KEY_SECRET')),
    razorpayKeys: () => ({ id: Deno.env.get('RAZORPAY_KEY_ID') ?? '', secret: Deno.env.get('RAZORPAY_KEY_SECRET') ?? '' }),
    refund: async (call) => {
      const response = await fetch(call.url, {
        method: 'POST',
        headers: { authorization: call.authorization, 'content-type': 'application/json' },
        body: JSON.stringify(call.body),
      });
      if (!response.ok) return { id: '' };
      const payload = await response.json() as { id?: string };
      return { id: payload.id ?? '' };
    },
  };
}

if (import.meta.main) {
  Deno.serve((req) => handleOrders(req, productionDeps(req)).catch(() => {
    const origin = allowedOrigin(req.headers.get('Origin'));
    return new Response(JSON.stringify({ error: 'server' }), {
      status: 500,
      headers: { 'content-type': 'application/json', ...(origin ? { 'access-control-allow-origin': origin } : {}) },
    });
  }));
}
