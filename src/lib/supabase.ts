import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Database } from './database.types';

/**
 * Browser Supabase client.
 *
 * Uses the PUBLISHABLE key only (sb_publishable_..., or the legacy anon JWT).
 * Everything it can see is decided by RLS: published catalogue rows for the
 * public, and role-scoped admin data for signed-in staff with MFA.
 *
 * The secret / service_role key must never be in a VITE_ variable. Vite
 * inlines every VITE_ value into the public bundle. vite.config.ts fails the
 * build if one looks like a secret, and this file refuses to start with one.
 *
 * Returns null when the env vars are missing, so the static site still runs
 * (it falls back to src/data/mock.ts until pages read from the database).
 */

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;

export function looksLikeSecretKey(value: string): boolean {
  if (value.startsWith('sb_secret_')) return true;
  const parts = value.split('.');
  if (parts.length !== 3) return false;
  try {
    const payload = JSON.parse(atob(parts[1].replace(/-/g, '+').replace(/_/g, '/')));
    return payload?.role === 'service_role';
  } catch {
    return false;
  }
}

function build(): SupabaseClient<Database> | null {
  if (!url || !key) return null;
  if (looksLikeSecretKey(key)) {
    throw new Error(
      'VITE_SUPABASE_PUBLISHABLE_KEY holds a secret key. Remove it from the env and rotate it in Supabase now.',
    );
  }
  return createClient<Database>(url, key, {
    auth: {
      // PKCE puts the auth code in the query string. The default implicit flow
      // puts tokens in the URL hash, which collides with the #/ router.
      flowType: 'pkce',
      persistSession: true,
      autoRefreshToken: true,
      // src/lib/authRedirect.ts reads auth links itself, before the #/ router
      // runs, and handles both implicit (dashboard invites) and PKCE links.
      detectSessionInUrl: false,
    },
  });
}

export const supabase = build();

export const isSupabaseConfigured = supabase !== null;
