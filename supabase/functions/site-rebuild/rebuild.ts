import { adminCorsHeaders, allowedOrigin } from '../_shared/http.ts';

function reply(body: unknown, status: number, origin: string | null): Response {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (origin) Object.assign(headers, adminCorsHeaders(origin));
  return new Response(JSON.stringify(body), { status, headers });
}

export type RebuildRequest = { id: number; requested_at: string };

export type RebuildDeps = {
  authorized: () => Promise<boolean>;
  pending: () => Promise<RebuildRequest[]>;
  lastTriggeredAt: () => Promise<string | null>;
  markTriggered: (ids: number[]) => Promise<void>;
  postHook: (url: string) => Promise<boolean>;
  hookUrl: string | null;
  now?: Date;
};

const VERCEL_HOOK = /^https:\/\/api\.vercel\.com\//;

/** Accept only an untouched Vercel deploy-hook URL. Do not trim or rewrite it. */
export function acceptedDeployHook(value: string | null): boolean {
  if (!value) return false;
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    return false;
  }
  return parsed.hostname === 'api.vercel.com' && VERCEL_HOOK.test(value);
}

export async function handleRebuild(req: Request, deps: RebuildDeps): Promise<Response> {
  const originHeader = req.headers.get('Origin');
  const origin = allowedOrigin(originHeader);
  if (originHeader && !origin) return reply({ error: 'Origin not allowed' }, 403, null);
  if (req.method === 'OPTIONS') {
    if (!origin) return reply({ error: 'Origin not allowed' }, 403, null);
    return new Response(null, { status: 204, headers: adminCorsHeaders(origin) });
  }
  if (req.method !== 'POST') return reply({ error: 'Method not allowed' }, 405, origin);
  if (!(await deps.authorized())) return reply({ error: 'Not allowed' }, 401, origin);
  const pending = await deps.pending();
  if (pending.length === 0) return reply({ ok: true, triggered: false }, 200, origin);
  const force = req.headers.get('x-rebuild-now') === '1';
  const last = await deps.lastTriggeredAt();
  const now = deps.now ?? new Date();
  if (!force && last && now.getTime() - new Date(last).getTime() < 10 * 60 * 1000) {
    return reply({ ok: true, triggered: false, debounced: true }, 200, origin);
  }
  if (!deps.hookUrl) return reply({ error: 'not configured' }, 200, origin);
  if (!acceptedDeployHook(deps.hookUrl)) {
    return reply({ error: 'Rebuild could not start. Check the deploy hook setting.' }, 500, origin);
  }
  let posted = false;
  try {
    posted = await deps.postHook(deps.hookUrl);
  } catch {
    console.error('Deploy hook failed');
    return reply({ error: 'Deploy hook failed' }, 502, origin);
  }
  if (!posted) return reply({ error: 'Deploy hook failed' }, 502, origin);
  await deps.markTriggered(pending.map((row) => row.id));
  return reply({ ok: true, triggered: true, count: pending.length }, 200, origin);
}
