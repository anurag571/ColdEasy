import { assert, assertEquals } from 'jsr:@std/assert@1';
import { useAllowedOriginsForTests } from '../_shared/http.ts';
import { handleRebuild, type RebuildDeps } from './rebuild.ts';

function deps(overrides: Partial<RebuildDeps> = {}): RebuildDeps {
  return {
    authorized: async () => true,
    pending: async () => [{ id: 1, requested_at: '2026-12-05T00:00:00Z' }],
    lastTriggeredAt: async () => null,
    markTriggered: async () => {},
    postHook: async () => true,
    hookUrl: 'https://example.test/hook',
    now: new Date('2026-12-05T00:20:00Z'),
    ...overrides,
  };
}

Deno.test('a recent rebuild is debounced', async () => {
  const response = await handleRebuild(new Request('http://local', { method: 'POST' }), deps({
    lastTriggeredAt: async () => '2026-12-05T00:15:00Z',
  }));
  assertEquals((await response.json()).debounced, true);
});

Deno.test('pending requests share one hook call', async () => {
  let marked: number[] = [];
  const response = await handleRebuild(new Request('http://local', { method: 'POST' }), deps({
    pending: async () => [{ id: 1, requested_at: 'a' }, { id: 2, requested_at: 'b' }],
    markTriggered: async (ids) => {
      marked = ids;
    },
  }));
  assertEquals((await response.json()).count, 2);
  assertEquals(marked, [1, 2]);
});

function withOrigins(originList: string, run: () => Promise<void>): Promise<void> {
  useAllowedOriginsForTests(originList);
  return run().finally(() => useAllowedOriginsForTests(undefined));
}

Deno.test('OPTIONS from an allowed origin allows authorization', async () => {
  await withOrigins('https://cold-easy.vercel.app', async () => {
    const response = await handleRebuild(new Request('http://local', {
      method: 'OPTIONS',
      headers: { Origin: 'https://cold-easy.vercel.app' },
    }), deps());
    assertEquals(response.status, 204);
    assert(response.headers.get('access-control-allow-headers')?.includes('authorization'));
  });
});

Deno.test('OPTIONS from another origin is refused', async () => {
  await withOrigins('https://cold-easy.vercel.app', async () => {
    const response = await handleRebuild(new Request('http://local', {
      method: 'OPTIONS',
      headers: { Origin: 'https://evil.example' },
    }), deps());
    assertEquals(response.status, 403);
  });
});

Deno.test('an error response carries CORS for an allowed origin', async () => {
  await withOrigins('https://cold-easy.vercel.app', async () => {
    const response = await handleRebuild(new Request('http://local', {
      method: 'POST',
      headers: { Origin: 'https://cold-easy.vercel.app' },
    }), deps({ authorized: async () => false }));
    assertEquals(response.status, 401);
    assertEquals(response.headers.get('access-control-allow-origin'), 'https://cold-easy.vercel.app');
  });
});

Deno.test('a missing deploy hook says it is not configured', async () => {
  const response = await handleRebuild(new Request('http://local', { method: 'POST' }), deps({ hookUrl: null }));
  assertEquals(response.status, 200);
  assertEquals((await response.json()).error, 'not configured');
});
