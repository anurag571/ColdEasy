import { createClient } from '@supabase/supabase-js';
import { handleTeam, type StaffCaller, type TeamDeps } from './team.ts';

function service() {
  const url = Deno.env.get('SUPABASE_URL') ?? '';
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

async function callerFrom(req: Request): Promise<StaffCaller | null> {
  const header = req.headers.get('Authorization') ?? '';
  const token = header.replace(/^Bearer\s+/i, '');
  if (!token) return null;
  const client = service();
  const { data, error } = await client.auth.getUser(token);
  if (error || !data.user) return null;
  const payload = JSON.parse(atob(token.split('.')[1] ?? '')) as { aal?: string };
  const { data: row } = await client.from('admin_users').select('role, is_active').eq('id', data.user.id).maybeSingle();
  if (!row) return null;
  return { id: data.user.id, aal: payload.aal ?? 'aal1', role: row.role, active: row.is_active };
}

function productionDeps(req: Request): TeamDeps {
  const client = service();
  const redirectBase = Deno.env.get('SITE_URL') ?? '';
  return {
    caller: () => callerFrom(req),
    environment: async () => {
      const { data } = await client.rpc('admin_environment');
      return data ?? 'production';
    },
    members: async () => {
      const { data } = await client.from('admin_users').select('id, full_name, role, email, is_active, access_expires_at, locales');
      return data ?? [];
    },
    activeOwnerCount: async (exceptId) => {
      const { count } = await client.from('admin_users').select('id', { count: 'exact', head: true }).eq('role', 'owner').eq('is_active', true).neq('id', exceptId ?? '');
      return count ?? 0;
    },
    saveMember: async (row) => {
      const { error } = await client.from('admin_users').insert(row);
      if (error) throw new Error(error.message);
    },
    updateMember: async (id, patch) => {
      const { error } = await client.from('admin_users').update(patch).eq('id', id);
      if (error) throw new Error(error.message);
    },
    audit: async (action, rowId, reason) => {
      const { error } = await client.rpc('admin_record_team_audit', { p_action: action, p_row_id: rowId, p_reason: reason });
      if (error) throw new Error(error.message);
    },
    admin: {
      inviteUserByEmail: async (email, redirectTo) => {
        const { data, error } = await client.auth.admin.inviteUserByEmail(email, { redirectTo });
        if (error || !data.user) throw new Error(error?.message ?? 'Invite failed');
        return { id: data.user.id };
      },
      updateUserById: async (id, patch) => {
        const { error } = await client.auth.admin.updateUserById(id, patch);
        if (error) throw new Error(error.message);
      },
      signOut: async (id) => {
        const { error } = await client.auth.admin.signOut(id, 'global');
        if (error) throw new Error(error.message);
      },
      deleteFactor: async (userId, factorId) => {
        const { error } = await client.auth.admin.mfa.deleteFactor({ userId, id: factorId });
        if (error) throw new Error(error.message);
      },
      listFactors: async (userId) => {
        const { data } = await client.auth.admin.mfa.listFactors({ userId });
        return (data?.factors ?? []).map((factor) => factor.id);
      },
      resendInvite: async (email, redirectTo) => {
        const { error } = await client.auth.admin.inviteUserByEmail(email, { redirectTo });
        if (error) throw new Error(error.message);
      },
    },
    siteUrl: redirectBase,
  };
}

if (import.meta.main) {
  Deno.serve((req) => handleTeam(req, productionDeps(req)).catch((error: Error) =>
    new Response(JSON.stringify({ error: error.message }), { status: 500, headers: { 'content-type': 'application/json' } })
  ));
}
