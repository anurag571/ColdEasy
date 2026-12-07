import { createClient } from '@supabase/supabase-js';
import { allowedOrigin, decodeJwtPayload } from '../_shared/http.ts';
import { handleDealers, type DealerDeps, type StaffCaller } from './dealers.ts';

function service() {
  const url = Deno.env.get('SUPABASE_URL') ?? '';
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

async function callerFrom(req: Request): Promise<StaffCaller | null> {
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!token) return null;
  const client = service();
  const { data, error } = await client.auth.getUser(token);
  if (error || !data.user) return null;
  let claimsAal: string | undefined;
  const auth = client.auth as { getClaims?: (jwt: string) => Promise<{ data?: { claims?: { aal?: string } } | null }> };
  if (typeof auth.getClaims === 'function') {
    try {
      claimsAal = (await auth.getClaims(token)).data?.claims?.aal;
    } catch {
      claimsAal = undefined;
    }
  }
  const payload = claimsAal ? { aal: claimsAal } : decodeJwtPayload(token) as { aal?: string };
  const { data: row } = await client.from('admin_users').select('role, is_active, access_expires_at').eq('id', data.user.id).maybeSingle();
  if (!row?.is_active) return null;
  if (row.access_expires_at && new Date(row.access_expires_at).getTime() <= Date.now()) return null;
  return { id: data.user.id, aal: payload.aal ?? 'aal1', role: row.role, active: true, accessExpiresAt: row.access_expires_at };
}

export function productionDeps(req: Request): DealerDeps {
  const client = service();
  return {
    caller: () => callerFrom(req),
    call: async (rpc, args) => {
      const { data, error } = await client.rpc(rpc, args);
      if (error) throw new Error(error.message);
      return data;
    },
    signUpload: async (path) => {
      const { data, error } = await client.storage.from('dealer-docs').createSignedUploadUrl(path);
      if (error || !data) throw new Error(error?.message ?? 'Documents are not configured.');
      return { path, token: data.token };
    },
    signRead: async (path, ttlSeconds) => {
      const { data, error } = await client.storage.from('dealer-docs').createSignedUrl(path, ttlSeconds);
      if (error || !data) throw new Error('That document is not available.');
      return data.signedUrl;
    },
  };
}

if (import.meta.main) {
  Deno.serve((req) => handleDealers(req, productionDeps(req)).catch((error: Error) => {
    const origin = allowedOrigin(req.headers.get('Origin'));
    return new Response(JSON.stringify({ error: error.message }), {
      status: 500,
      headers: { 'content-type': 'application/json', ...(origin ? { 'access-control-allow-origin': origin } : {}) },
    });
  }));
}
