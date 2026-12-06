import { createClient } from '@supabase/supabase-js';
import { allowedOrigin, json } from '../_shared/http.ts';
import { handleQuotePublic, type QuotePublicDeps } from './quotePublic.ts';

function client() {
  const url = Deno.env.get('SUPABASE_URL') ?? '';
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

export function productionDeps(): QuotePublicDeps {
  const db = client();
  return {
    salt: Deno.env.get('RATE_LIMIT_SALT') ?? '',
    limit: async (bucket, max, windowSeconds) => {
      const { data, error } = await db.rpc('rate_limit_hit', {
        p_bucket: bucket,
        p_max: max,
        p_window_seconds: windowSeconds,
      });
      if (error) throw error;
      return data === true;
    },
    turnstile: async (token, ip) => {
      const secret = Deno.env.get('TURNSTILE_SECRET') ?? '';
      if (!secret) return (Deno.env.get('APP_ENV') ?? '') !== 'production';
      const body = new URLSearchParams({ secret, response: token, remoteip: ip });
      const response = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
        method: 'POST',
        body,
      });
      const result = (await response.json()) as { success?: boolean };
      return result.success === true;
    },
    view: async (token) => {
      const { data, error } = await db.rpc('quote_public_view', { p_token: token });
      if (error) throw error;
      return (data ?? { error: 'not_found' }) as Record<string, unknown>;
    },
    accept: async (token, body) => {
      const { data, error } = await db.rpc('accept_quote', { p_token: token, p: body });
      if (error) throw error;
      return (data ?? { error: 'not_found' }) as Record<string, unknown>;
    },
    report: async (token, body) => {
      const { data, error } = await db.rpc('report_payment', { p_token: token, p: body });
      if (error) throw error;
      return String(data);
    },
    signUpload: async (token, filename) => {
      const safe = filename.replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 80);
      const objectPath = `${token}/${safe}`;
      const { data, error } = await db.storage.from('payment-proofs').createSignedUploadUrl(objectPath);
      if (error || !data) throw error ?? new Error('upload');
      return { url: data.signedUrl, path: `payment-proofs/${objectPath}` };
    },
  };
}

if (import.meta.main) {
  Deno.serve((req) => handleQuotePublic(req, productionDeps()).catch((error: Error) => {
    console.error(error.message);
    const origin = allowedOrigin(req.headers.get('Origin'));
    return json(500, { error: 'server' }, origin);
  }));
}
