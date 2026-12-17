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
  assertEquals(
    couponCustomerBody({ ok: false, error: 'unusable', message: 'paused: SOCIAL10' }).message,
    "This code can't be used for this order",
  );
  assertEquals(
    couponCustomerBody({ ok: false, error: 'expired', message: 'ends 1 Jan' }).message,
    'This code has expired',
  );
  assertEquals(
    couponCustomerBody({
      ok: false,
      error: 'min_order',
      message: 'This code needs an order of at least Rs 5000',
    }).message,
    'This code needs an order of at least Rs 5000',
  );
});

Deno.test('coupon preview without a mobile is provisional and uses the same maths', async () => {
  useAllowedOriginsForTests(origin);
  const calls: { name: string; args: Record<string, unknown> }[] = [];
  let limited = false;
  const client = {
    rpc: (name: string, args?: Record<string, unknown>) => {
      calls.push({ name, args: args ?? {} });
      if (name === 'rate_limit_hit') {
        const max = (args?.p_max as number) ?? 0;
        assertEquals(max, limited ? 60 : max);
        return Promise.resolve({ data: !limited, error: null });
      }
      if (name === 'coupon_preview') {
        const payload = (args?.p ?? {}) as { coupon_code?: string };
        if (payload.coupon_code === 'BADCODE') {
          return Promise.resolve({
            data: { ok: false, error: 'unusable', message: 'paused: SOCIAL10' },
            error: null,
          });
        }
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
  assertEquals(previewBody, {
    ok: true,
    discount_paise: 15000,
    new_total_paise: 160000,
    message: '',
    provisional: true,
  });
  const withMobile = await handleCheckout(
    request({
      action: 'coupon_preview',
      items: [{ sku: 'CE-BOX', qty: 1 }],
      coupon_code: 'social10',
      mobile: '9876543210',
    }),
    client,
    'test-salt',
  );
  const withMobileBody = await withMobile.json();
  assertEquals(withMobile.status, 200);
  assertEquals(withMobileBody, {
    ok: true,
    discount_paise: 15000,
    new_total_paise: 160000,
    message: '',
  });
  assertEquals(withMobileBody.discount_paise, previewBody.discount_paise);
  assertEquals(withMobileBody.new_total_paise, previewBody.new_total_paise);
  assertEquals(withMobileBody.provisional, undefined);
  const rejected = await handleCheckout(
    request({
      action: 'coupon_preview',
      items: [{ sku: 'CE-BOX', qty: 1 }],
      coupon_code: 'BADCODE',
    }),
    client,
    'test-salt',
  );
  assertEquals(await rejected.json(), {
    ok: false,
    discount_paise: 0,
    new_total_paise: 0,
    message: "This code can't be used for this order",
  });
  const previewLimit = calls.find((call) => call.name === 'rate_limit_hit');
  assertEquals(previewLimit?.args.p_max, 60);
  assertEquals(previewLimit?.args.p_window_seconds, 3600);
  const sent = calls.filter((call) => call.name === 'coupon_preview');
  const withoutMobile = sent[0]?.args.p as {
    coupon_code?: string;
    mobile?: string | null;
    discount_paise?: number;
  };
  const withMobilePayload = sent[1]?.args.p as { mobile?: string };
  assertEquals(withoutMobile.coupon_code, 'SOCIAL10');
  assertEquals(withoutMobile.mobile, null);
  assertEquals(withoutMobile.discount_paise, undefined);
  assertEquals(withMobilePayload.mobile, '+919876543210');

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

  useAllowedOriginsForTests(undefined);
});

Deno.test('a malformed coupon code does not use the preview limit', async () => {
  useAllowedOriginsForTests(origin);
  const calls: { name: string; args: Record<string, unknown> }[] = [];
  const client = {
    rpc: (name: string, args?: Record<string, unknown>) => {
      calls.push({ name, args: args ?? {} });
      if (name === 'rate_limit_hit') return Promise.resolve({ data: true, error: null });
      return Promise.resolve({
        data: { ok: true, discount_paise: 15000, new_total_paise: 160000, message: '' },
        error: null,
      });
    },
  } as unknown as SupabaseClient;

  const malformed = await handleCheckout(
    request({
      action: 'coupon_preview',
      items: [{ sku: 'CE-BOX', qty: 1 }],
      coupon_code: 'no',
    }),
    client,
    'test-salt',
  );
  assertEquals(malformed.status, 422);
  assertEquals(await malformed.json(), { error: 'invalid' });

  const badMobile = await handleCheckout(
    request({
      action: 'coupon_preview',
      items: [{ sku: 'CE-BOX', qty: 1 }],
      coupon_code: 'SOCIAL10',
      mobile: '1234567890',
    }),
    client,
    'test-salt',
  );
  assertEquals(badMobile.status, 422);
  assertEquals(await badMobile.json(), { error: 'invalid' });
  assertEquals(
    calls.some((call) => call.name === 'rate_limit_hit' || call.name === 'coupon_preview'),
    false,
  );

  const counted = await handleCheckout(
    request({
      action: 'coupon_preview',
      items: [{ sku: 'CE-BOX', qty: 1 }],
      coupon_code: 'SOCIAL10',
    }),
    client,
    'test-salt',
  );
  assertEquals(counted.status, 200);
  const hits = calls.filter((call) => call.name === 'rate_limit_hit');
  assertEquals(hits.length, 1);
  assertEquals(hits[0]?.args.p_max, 60);
  assertEquals(hits[0]?.args.p_window_seconds, 3600);

  useAllowedOriginsForTests(undefined);
});
