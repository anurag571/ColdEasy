import { assert, assertEquals } from 'jsr:@std/assert@1';
import { useAllowedOriginsForTests } from '../_shared/http.ts';
import { rebuildFailureResponse } from './index.ts';
import { handleRebuild, type RebuildDeps } from './rebuild.ts';

function deps(overrides: Partial<RebuildDeps> = {}): RebuildDeps {
  return {
    authorized: async () => true,
    pending: async () => [{ id: 1, requested_at: '2026-12-05T00:00:00Z' }],
    lastTriggeredAt: async () => null,
    markTriggered: async () => {},
    postHook: async () => true,
    hookUrl: 'https://api.vercel.com/v1/integrations/deploy/prj_test',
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

Deno.test('a bad hook URL never appears in the response', async () => {
  const leaked = 'https://hooks.example/prj_leaked_value';
  let called = false;
  const response = await handleRebuild(new Request('http://local', { method: 'POST' }), deps({
    hookUrl: leaked,
    postHook: async () => {
      called = true;
      return true;
    },
  }));
  const text = await response.text();
  assertEquals(response.status, 500);
  assertEquals(JSON.parse(text).error, 'Rebuild could not start. Check the deploy hook setting.');
  assert(!text.includes(leaked));
  assert(!text.includes('prj_leaked_value'));
  assert(!called);
});

Deno.test('a lookalike hook host is refused', async () => {
  for (const hookUrl of [
    'https://api.vercel.com.evil.example/prj_leaked_value',
    'https://api.vercel.com@evil.example/prj_leaked_value',
  ]) {
    let called = false;
    const response = await handleRebuild(new Request('http://local', { method: 'POST' }), deps({
      hookUrl,
      postHook: async () => {
        called = true;
        return true;
      },
    }));
    const text = await response.text();
    assertEquals(response.status, 500);
    assert(!text.includes('prj_leaked_value'));
    assert(!text.includes('evil.example'));
    assert(!called);
  }
});

Deno.test('a hook URL is not trimmed or repaired', async () => {
  const padded = ' https://api.vercel.com/v1/integrations/deploy/prj_test';
  let called = false;
  const response = await handleRebuild(new Request('http://local', { method: 'POST' }), deps({
    hookUrl: padded,
    postHook: async () => {
      called = true;
      return true;
    },
  }));
  const text = await response.text();
  assertEquals(response.status, 500);
  assert(!text.includes(padded.trim()));
  assert(!called);
});

Deno.test('a deploy hook fetch error is a 502 and hides the URL', async () => {
  const hook = 'https://api.vercel.com/v1/integrations/deploy/prj_test';
  const response = await handleRebuild(new Request('http://local', { method: 'POST' }), deps({
    hookUrl: hook,
    postHook: async () => {
      throw new Error(`fetch failed ${hook}`);
    },
  }));
  const text = await response.text();
  assertEquals(response.status, 502);
  assertEquals(JSON.parse(text).error, 'Deploy hook failed');
  assert(!text.includes(hook));
  assert(!text.includes('prj_test'));
});

Deno.test('an unexpected rebuild error does not return its message', async () => {
  const hook = 'https://api.vercel.com/v1/integrations/deploy/prj_test';
  const logged: unknown[] = [];
  const original = console.error;
  console.error = (...args: unknown[]) => {
    logged.push(args);
  };
  try {
    const response = rebuildFailureResponse(new Error(`boom ${hook}`), null);
    const text = await response.text();
    assertEquals(response.status, 500);
    assertEquals(JSON.parse(text).error, 'Rebuild could not start. Check the deploy hook setting.');
    assert(!text.includes(hook));
    assert(!text.includes('prj_test'));
    assert(logged.length === 1);
    assert(!JSON.stringify(response.headers).includes(hook));
  } finally {
    console.error = original;
  }
});
