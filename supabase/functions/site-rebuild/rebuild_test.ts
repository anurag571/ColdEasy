import { assertEquals } from 'jsr:@std/assert@1';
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
