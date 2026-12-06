import { createClient } from '@supabase/supabase-js';
import { sendEmail } from '../_shared/alerts.ts';
import { allowedOrigin, decodeJwtPayload } from '../_shared/http.ts';
import { handleQuotes, type QuoteDeps, type StaffCaller } from './quotes.ts';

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

export function productionDeps(req: Request): QuoteDeps {
  const client = service();
  return {
    caller: () => callerFrom(req),
    call: async (rpc, args) => {
      const { data, error } = await client.rpc(rpc, args);
      if (error) throw new Error(error.message);
      return data;
    },
    sendEmail: async (quoteId) => {
      if (!Deno.env.get('RESEND_API_KEY') || !Deno.env.get('LEAD_NOTIFY_FROM')) {
        return { ok: false, error: 'Email not configured' };
      }
      const { data: quote } = await client.from('quotes').select('quote_no, version, public_token, contact_id').eq('id', quoteId).maybeSingle();
      if (!quote) return { ok: false, error: 'That quotation was not found.' };
      const { data: contact } = await client.from('contacts').select('email').eq('id', quote.contact_id).maybeSingle();
      const staging = (Deno.env.get('APP_ENV') ?? '') !== 'production';
      const stagingTo = (Deno.env.get('STAGING_ALERT_TO') ?? '').split(',').map((item) => item.trim()).filter(Boolean);
      const to = staging ? stagingTo : (contact?.email ? [contact.email] : []);
      if (to.length === 0) {
        return { ok: false, error: staging ? 'Email not configured' : 'This contact has no email address.' };
      }
      const site = (Deno.env.get('SITE_URL') ?? 'http://127.0.0.1:3000').replace(/\/$/, '');
      const link = `${site}/quote/${quote.public_token}`;
      const result = await sendEmail({
        to,
        subject: `Quotation ${quote.quote_no} version ${quote.version}`,
        text: `Quotation ${quote.quote_no}, version ${quote.version}. This is not a tax invoice.\n${link}`,
        html: `<p>Quotation ${quote.quote_no}, version ${quote.version}. This is not a tax invoice.</p><p><a href="${link}">${link}</a></p>`,
        idempotencyKey: `quote-${quoteId}`,
      });
      return result.ok ? { ok: true } : { ok: false, error: 'Email not configured' };
    },
    signRead: async (paymentId) => {
      const { data: payment } = await client.from('payments').select('proof_path').eq('id', paymentId).maybeSingle();
      const path = payment?.proof_path ?? '';
      if (!path.startsWith('payment-proofs/')) throw new Error('That proof is not available.');
      const { data, error } = await client.storage.from('payment-proofs').createSignedUrl(path.slice('payment-proofs/'.length), 60);
      if (error || !data) throw new Error('That proof is not available.');
      return data.signedUrl;
    },
  };
}

if (import.meta.main) {
  Deno.serve((req) => handleQuotes(req, productionDeps(req)).catch(() => {
    const origin = allowedOrigin(req.headers.get('Origin'));
    return new Response(JSON.stringify({ error: 'server' }), {
      status: 500,
      headers: { 'content-type': 'application/json', ...(origin ? { 'access-control-allow-origin': origin } : {}) },
    });
  }));
}
