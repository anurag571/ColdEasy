import { createClient } from '@supabase/supabase-js';
import { adminCorsHeaders, allowedOrigin, decodeJwtPayload } from '../_shared/http.ts';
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
  let claimsAal: string | undefined;
  const auth = client.auth as {
    getClaims?: (jwt: string) => Promise<{ data?: { claims?: { aal?: string } } | null }>;
  };
  if (typeof auth.getClaims === 'function') {
    try {
      const claims = await auth.getClaims(token);
      claimsAal = claims.data?.claims?.aal;
    } catch {
      claimsAal = undefined;
    }
  }
  const payload = claimsAal ? { aal: claimsAal } : decodeJwtPayload(token) as { aal?: string };
  const { data: row } = await client
    .from('admin_users')
    .select('role, is_active, access_expires_at')
    .eq('id', data.user.id)
    .maybeSingle();
  if (!row?.is_active) return null;
  if (row.access_expires_at && new Date(row.access_expires_at).getTime() <= Date.now()) return null;
  return {
    id: data.user.id,
    aal: payload.aal ?? 'aal1',
    role: row.role,
    active: row.is_active,
    accessExpiresAt: row.access_expires_at,
  };
}

export function productionDeps(req: Request): TeamDeps {
  const client = service();
  const redirectBase = Deno.env.get('SITE_URL') ?? '';
  let actorId = '';
  return {
    caller: async () => {
      const caller = await callerFrom(req);
      actorId = caller?.id ?? '';
      return caller;
    },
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
      const { error } = await client.rpc('admin_team_update', { p_actor: actorId, p_id: id, p_patch: patch });
      if (error) throw new Error(error.message);
    },
    audit: async (action, rowId, reason) => {
      const { error } = await client.rpc('admin_record_team_audit', {
        p_actor: actorId,
        p_action: action,
        p_row_id: rowId,
        p_reason: reason,
      });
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
  Deno.serve((req) => handleTeam(req, productionDeps(req)).catch((error: Error) => {
    const origin = allowedOrigin(req.headers.get('Origin'));
    const headers: Record<string, string> = { 'content-type': 'application/json' };
    if (origin) Object.assign(headers, adminCorsHeaders(origin));
    return new Response(JSON.stringify({ error: error.message }), { status: 500, headers });
  }));
}
