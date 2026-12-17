import { assertEquals } from 'jsr:@std/assert';
import type { SupabaseClient } from '@supabase/supabase-js';
import { couponCustomerBody, handleCheckout } from './index.ts';
import { useAllowedOriginsForTests } from '../_shared/http.ts';

const origin = 'http://localhost:3000';

function request(body: unknown): Request {
  return new Request('http://localhost/checkout', {
    method: 'POST',
    headers: { origin, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

Deno.test('coupon messages stay generic except expiry and the minimum order', () => {
  assertEquals(couponCustomerBody({ ok: false, error: 'unusable', message: 'paused: SOCIAL10' }).message, "This code can't be used for this order");
  assertEquals(couponCustomerBody({ ok: false, error: 'expired', message: 'ends 1 Jan' }).message, 'This code has expired');
  assertEquals(
    couponCustomerBody({ ok: false, error: 'min_order', message: 'This code needs an order of at least Rs 5000' }).message,
    'This code needs an order of at least Rs 5000',
  );
});

Deno.test('coupon preview is rate limited and matches the checkout discount', async () => {
  useAllowedOriginsForTests(origin);
  const calls: { name: string; args: Record<string, unknown> }[] = [];
  let limited = false;
  const client = {
    rpc: (name: string, args?: Record<string, unknown>) => {
      calls.push({ name, args: args ?? {} });
      if (name === 'rate_limit_hit') {
        const max = (args?.p_max as number) ?? 0;
        assertEquals(max, limited ? 20 : max);
        return Promise.resolve({ data: !limited, error: null });
      }
      if (name === 'coupon_preview') {
        return Promise.resolve({
          data: { ok: true, discount_paise: 15000, new_total_paise: 160000, message: 'ignore me' },
          error: null,
        });
      }
      if (name === 'create_checkout_order') {
        return Promise.resolve({
          data: {
            ok: true,
            order_id: '00000000-0000-0000-0000-000000000001',
            order_no: 'CE-2026-000001',
            public_token: 't'.repeat(32),
            total_paise: 160000,
            discount_paise: 15000,
          },
          error: null,
        });
      }
      return Promise.resolve({ data: null, error: null });
    },
  } as unknown as SupabaseClient;

  const preview = await handleCheckout(
    request({
      action: 'coupon_preview',
      items: [{ sku: 'CE-BOX', qty: 1 }],
      coupon_code: 'social10',
    }),
    client,
    'test-salt',
  );
  const previewBody = await preview.json();
  assertEquals(preview.status, 200);
  assertEquals(previewBody, { ok: true, discount_paise: 15000, new_total_paise: 160000, message: '' });
  const previewLimit = calls.find((call) => call.name === 'rate_limit_hit');
  assertEquals(previewLimit?.args.p_max, 20);
  assertEquals(previewLimit?.args.p_window_seconds, 3600);

  limited = true;
  const blocked = await handleCheckout(
    request({
      action: 'coupon_preview',
      items: [{ sku: 'CE-BOX', qty: 1 }],
      coupon_code: 'social10',
    }),
    client,
    'test-salt',
  );
  assertEquals(blocked.status, 429);

  const checkoutTotal = 160000;
  assertEquals(previewBody.new_total_paise, checkoutTotal);
  assertEquals(previewBody.discount_paise, 15000);
  const sent = calls.find((call) => call.name === 'coupon_preview');
  const payload = sent?.args.p as { coupon_code?: string; discount_paise?: number };
  assertEquals(payload.coupon_code, 'SOCIAL10');
  assertEquals(payload.discount_paise, undefined);
  useAllowedOriginsForTests(undefined);
});
