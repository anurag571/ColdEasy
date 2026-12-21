import { assertEquals } from 'jsr:@std/assert';
import { useAllowedOriginsForTests } from '../_shared/http.ts';
import { handleQuotes, type QuoteDeps, type StaffCaller } from './quotes.ts';

function caller(role: string, aal = 'aal2'): StaffCaller {
  return { id: 'staff-1', aal, role, active: true };
}

function deps(role: string, aal = 'aal2'): { deps: QuoteDeps; calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    deps: {
      caller: async () => caller(role, aal),
      call: async (rpc) => {
        calls.push(rpc);
        return { id: 'row-1' };
      },
    },
  };
}

function post(body: unknown) {
  return new Request('http://local/admin-quotes', {
    method: 'POST',
    headers: { Origin: 'http://localhost:3000', 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

Deno.test('support cannot set a customer type and the owner can save suggestions', async () => {
  useAllowedOriginsForTests('http://localhost:3000');
  const support = deps('support');
  const refused = await handleQuotes(post({ action: 'set_contact_segment', contact_id: 'c1', segment: 'street_vendor' }), support.deps);
  assertEquals(refused.status, 403);
  assertEquals(support.calls, []);
  const ops = deps('operations');
  const opsSave = await handleQuotes(post({ action: 'save_segment_suggestions', segment: 'shop_owner', product_ids: [] }), ops.deps);
  assertEquals(opsSave.status, 403);
  const owner = deps('owner');
  const saved = await handleQuotes(post({ action: 'set_contact_segment', contact_id: 'c1', segment: 'street_vendor' }), owner.deps);
  assertEquals(saved.status, 200);
  assertEquals(owner.calls, ['admin_set_contact_segment']);
  useAllowedOriginsForTests(undefined);
});

Deno.test('support cannot verify a payment and operations cannot either', async () => {
  useAllowedOriginsForTests('http://localhost:3000');
  const support = deps('support');
  const supportResponse = await handleQuotes(post({ action: 'verify_payment', payment_id: 'pay-1' }), support.deps);
  assertEquals(supportResponse.status, 403);
  assertEquals(support.calls, []);

  const ops = deps('operations');
  const opsResponse = await handleQuotes(post({ action: 'verify_payment', payment_id: 'pay-1' }), ops.deps);
  assertEquals(opsResponse.status, 403);
  assertEquals(ops.calls, []);
  useAllowedOriginsForTests(undefined);
});

Deno.test('the owner can verify a payment and aal1 is refused', async () => {
  useAllowedOriginsForTests('http://localhost:3000');
  const owner = deps('owner');
  const ok = await handleQuotes(post({ action: 'verify_payment', payment_id: 'pay-1' }), owner.deps);
  assertEquals(ok.status, 200);
  assertEquals(owner.calls, ['admin_verify_payment']);

  const weak = deps('owner', 'aal1');
  const refused = await handleQuotes(post({ action: 'verify_payment', payment_id: 'pay-1' }), weak.deps);
  assertEquals(refused.status, 403);
  useAllowedOriginsForTests(undefined);
});

Deno.test('preflight allows the staff authorization header', async () => {
  useAllowedOriginsForTests('http://localhost:3000');
  const response = await handleQuotes(new Request('http://local/admin-quotes', {
    method: 'OPTIONS',
    headers: { Origin: 'http://localhost:3000' },
  }), deps('owner').deps);
  assertEquals(response.status, 204);
  assertEquals(response.headers.get('access-control-allow-headers')?.includes('authorization'), true);
  useAllowedOriginsForTests(undefined);
});
