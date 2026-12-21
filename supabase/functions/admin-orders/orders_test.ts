import { assertEquals } from 'jsr:@std/assert';
import { useAllowedOriginsForTests } from '../_shared/http.ts';
import type { StaffCaller } from '../admin-quotes/quotes.ts';
import { dispatchMessage, handleOrders, razorpayRefundCall, type OrderDeps } from './orders.ts';

function caller(role: string, aal = 'aal2', active = true): StaffCaller {
  return { id: 'staff-1', aal, role, active };
}

function post(body: unknown) {
  return new Request('http://local/admin-orders', {
    method: 'POST',
    headers: { Origin: 'http://localhost:3000', 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

Deno.test('aal1 and inactive staff are refused', async () => {
  useAllowedOriginsForTests('http://localhost:3000');
  const deps = (who: StaffCaller): OrderDeps => ({ caller: async () => who, call: async () => ({}) });
  const weak = await handleOrders(post({ action: 'list' }), deps(caller('owner', 'aal1')));
  assertEquals(weak.status, 403);
  const inactive = await handleOrders(post({ action: 'list' }), deps(caller('owner', 'aal2', false)));
  assertEquals(inactive.status, 403);
  useAllowedOriginsForTests(undefined);
});

Deno.test('a support list call with limit 5000 returns at most 100 rows', async () => {
  useAllowedOriginsForTests('http://localhost:3000');
  let seenLimit: unknown;
  let seenOffset: unknown;
  const deps: OrderDeps = {
    caller: async () => caller('support'),
    call: async (rpc, args) => {
      seenLimit = args.p_limit;
      seenOffset = args.p_offset;
      const limit = Number(args.p_limit);
      const rows = Array.from({ length: Number.isFinite(limit) ? Math.max(0, limit) : 0 }, (_, i) => ({ order_no: `CE-${i}` }));
      return { rows, total: 5000 };
    },
  };
  const response = await handleOrders(post({ action: 'list', limit: 5000, offset: -4.5 }), deps);
  assertEquals(response.status, 200);
  const payload = await response.json() as { result?: { rows?: unknown[] } };
  assertEquals((payload.result?.rows?.length ?? 0) <= 100, true);
  assertEquals(seenLimit, 100);
  assertEquals(seenOffset, 0);
  useAllowedOriginsForTests(undefined);
});

Deno.test('dispatch email is idempotent and contains no address or phone', async () => {
  useAllowedOriginsForTests('http://localhost:3000');
  let sends = 0;
  const text = dispatchMessage({
    orderNo: 'CE-2026-000099',
    courier: 'Delhivery',
    tracking: 'TRK99',
    link: 'https://cold-easy.vercel.app/order/token',
  });
  assertEquals(text.includes('12 Station Road'), false);
  assertEquals(text.includes('+919811100002'), false);
  assertEquals(text.includes('desk@example.test'), false);
  const deps: OrderDeps = {
    caller: async () => caller('operations'),
    call: async () => ({}),
    emailConfigured: () => true,
    sendDispatchEmail: async () => {
      sends += 1;
      return { ok: true, already: sends > 1 };
    },
  };
  const first = await handleOrders(post({ action: 'send_dispatch_email', order_no: 'CE-2026-000099' }), deps);
  const second = await handleOrders(post({ action: 'send_dispatch_email', order_no: 'CE-2026-000099' }), deps);
  assertEquals(first.status, 200);
  assertEquals(second.status, 200);
  const missing = await handleOrders(post({ action: 'send_dispatch_email', order_no: 'CE-2026-000099' }), {
    ...deps,
    emailConfigured: () => false,
  });
  assertEquals(missing.status, 400);
  assertEquals(await missing.json(), { error: 'Email not configured' });
  useAllowedOriginsForTests(undefined);
});

Deno.test('an online refund calls Razorpay once and retries do not', async () => {
  useAllowedOriginsForTests('http://localhost:3000');
  const calls: string[] = [];
  let attached = false;
  const deps: OrderDeps = {
    caller: async () => caller('owner'),
    razorpayConfigured: () => true,
    razorpayKeys: () => ({ id: 'rzp_test_order_desk', secret: 'secret_order_desk' }),
    call: async (rpc) => {
      if (rpc === 'admin_prepare_online_refund') {
        return {
          id: 'refund-row',
          amount_paise: 499900,
          razorpay_payment_id: 'pay_test',
          order_no: 'CE-2026-000010',
          razorpay_refund_id: attached ? 'rfnd_test' : null,
        };
      }
      return null;
    },
    refund: async (call) => {
      calls.push(`${call.url}|${call.authorization}|${call.body.amount}|${call.body.receipt}|${call.body.notes.order_no}`);
      const expected = razorpayRefundCall('pay_test', 499900, 'refund-row', 'CE-2026-000010', 'rzp_test_order_desk', 'secret_order_desk');
      assertEquals(call.url, expected.url);
      assertEquals(call.authorization, expected.authorization);
      assertEquals(call.body, expected.body);
      attached = true;
      return { id: 'rfnd_test' };
    },
  };
  const first = await handleOrders(post({ action: 'refund_online', refund_id: 'refund-row' }), deps);
  const second = await handleOrders(post({ action: 'refund_online', refund_id: 'refund-row' }), deps);
  assertEquals(first.status, 200);
  assertEquals(second.status, 200);
  assertEquals(calls.length, 1);
  const blocked = await handleOrders(post({ action: 'refund_online', refund_id: 'refund-row' }), {
    ...deps,
    razorpayConfigured: () => false,
  });
  assertEquals(await blocked.json(), { error: 'Online refunds not configured' });
  useAllowedOriginsForTests(undefined);
});
