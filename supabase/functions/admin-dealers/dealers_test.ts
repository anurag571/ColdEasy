import { assertEquals } from 'jsr:@std/assert@1';
import { documentRefusal, handleDealers, SIGNED_URL_TTL_SECONDS, type DealerDeps } from './dealers.ts';

function deps(overrides: Partial<DealerDeps> = {}): DealerDeps & { ttl: number[] } {
  const ttl: number[] = [];
  return {
    ttl,
    caller: async () => ({ id: 'owner-1', aal: 'aal2', role: 'owner', active: true }),
    call: async () => ({ ok: true }),
    signRead: async (_path, seconds) => {
      ttl.push(seconds);
      return 'https://example.test/doc';
    },
    signUpload: async (path) => ({ path, token: 'token' }),
    ...overrides,
  };
}

function post(body: unknown) {
  return new Request('http://local/admin-dealers', { method: 'POST', body: JSON.stringify(body) });
}

Deno.test('admin-dealers refuses aal1 and inactive staff', async () => {
  const aal1 = await handleDealers(post({ action: 'export' }), deps({
    caller: async () => ({ id: 'owner-1', aal: 'aal1', role: 'owner', active: true }),
  }));
  assertEquals(aal1.status, 403);
  const inactive = await handleDealers(post({ action: 'export' }), deps({
    caller: async () => null,
  }));
  assertEquals(inactive.status, 403);
});

Deno.test('a document link lasts 300 seconds', async () => {
  const harness = deps();
  const response = await handleDealers(post({ action: 'document_url', storage_path: 'org/file.pdf' }), harness);
  assertEquals(response.status, 200);
  assertEquals(harness.ttl, [SIGNED_URL_TTL_SECONDS]);
});

Deno.test('documents are PDF, JPG, or PNG and at most 10 MB', () => {
  assertEquals(documentRefusal('image/webp', 1000), 'Use a PDF, JPG, or PNG.');
  assertEquals(documentRefusal('application/pdf', 10 * 1024 * 1024 + 1), 'The file must be 10 MB or smaller.');
  assertEquals(documentRefusal('image/jpeg', 1024), null);
});
