function reply(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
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

export async function handleRebuild(req: Request, deps: RebuildDeps): Promise<Response> {
  if (req.method !== 'POST') return reply({ error: 'Method not allowed' }, 405);
  if (!(await deps.authorized())) return reply({ error: 'Not allowed' }, 401);
  const pending = await deps.pending();
  if (pending.length === 0) return reply({ ok: true, triggered: false });
  const force = req.headers.get('x-rebuild-now') === '1';
  const last = await deps.lastTriggeredAt();
  const now = deps.now ?? new Date();
  if (!force && last && now.getTime() - new Date(last).getTime() < 10 * 60 * 1000) {
    return reply({ ok: true, triggered: false, debounced: true });
  }
  if (!deps.hookUrl) return reply({ error: 'DEPLOY_HOOK_URL is not set' }, 500);
  const posted = await deps.postHook(deps.hookUrl);
  if (!posted) return reply({ error: 'Deploy hook failed' }, 502);
  await deps.markTriggered(pending.map((row) => row.id));
  return reply({ ok: true, triggered: true, count: pending.length });
}
