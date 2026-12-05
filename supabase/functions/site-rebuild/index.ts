import { createClient } from '@supabase/supabase-js';
import { handleRebuild, type RebuildDeps } from './rebuild.ts';

function client() {
  return createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function productionDeps(req: Request): RebuildDeps {
  const db = client();
  return {
    authorized: async () => {
      const secret = Deno.env.get('SITE_REBUILD_CRON_SECRET') ?? '';
      if (secret && req.headers.get('x-cron-secret') === secret) return true;
      const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
      if (!token) return false;
      const { data } = await db.auth.getUser(token);
      if (!data.user) return false;
      const { data: row } = await db.from('admin_users').select('role, is_active').eq('id', data.user.id).maybeSingle();
      return Boolean(row?.is_active && row.role === 'owner');
    },
    pending: async () => {
      const { data } = await db.from('site_rebuilds').select('id, requested_at').eq('status', 'pending');
      return data ?? [];
    },
    lastTriggeredAt: async () => {
      const { data } = await db.from('site_rebuilds').select('triggered_at').eq('status', 'triggered').order('triggered_at', { ascending: false }).limit(1).maybeSingle();
      return data?.triggered_at ?? null;
    },
    markTriggered: async (ids) => {
      await db.from('site_rebuilds').update({ status: 'triggered', triggered_at: new Date().toISOString() }).in('id', ids);
    },
    postHook: async (url) => {
      const response = await fetch(url, { method: 'POST' });
      return response.ok;
    },
    hookUrl: Deno.env.get('DEPLOY_HOOK_URL') ?? null,
  };
}

if (import.meta.main) Deno.serve((req) => handleRebuild(req, productionDeps(req)));
