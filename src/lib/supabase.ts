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
 * Returns null when the env vars are missing or invalid, so the static site
 * still runs (it falls back to src/data/mock.ts).
 */

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;

/** Null when the client is usable, or when Supabase is simply not configured. */
export let supabaseConfigError: string | null = null;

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

const head = (value: string) => value.slice(0, 4);

function isAnonKey(value: string): boolean {
  if (value.startsWith('sb_publishable_')) return true;
  const parts = value.split('.');
  if (parts.length !== 3) return false;
  try {
    const payload = JSON.parse(atob(parts[1].replace(/-/g, '+').replace(/_/g, '/')));
    return payload?.role === 'anon';
  } catch {
    return false;
  }
}

/** Returns an error string, or null when the URL is a usable Supabase address. */
export function supabaseUrlError(value: string): string | null {
  if (value.startsWith('eyJ') || value.startsWith('sb_')) {
    return `VITE_SUPABASE_URL must look like https://<ref>.supabase.co. Got a value starting '${head(value)}'. Falling back to built-in catalogue.`;
  }
  try {
    const parsed = new URL(value);
    const local = parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
    if (parsed.protocol === 'https:') return null;
    if (parsed.protocol === 'http:' && local) return null;
  } catch {
    // not a URL
  }
  return `VITE_SUPABASE_URL must look like https://<ref>.supabase.co. Got a value starting '${head(value)}'. Falling back to built-in catalogue.`;
}

function keyError(value: string): string | null {
  if (looksLikeSecretKey(value)) {
    return 'VITE_SUPABASE_PUBLISHABLE_KEY holds a secret key. Remove it from the env and rotate it in Supabase now.';
  }
  if (isAnonKey(value)) return null;
  return `VITE_SUPABASE_PUBLISHABLE_KEY must start with sb_publishable_ or be the anon JWT. Got a value starting '${head(value)}'. Falling back to built-in catalogue.`;
}

function build(): SupabaseClient<Database> | null {
  supabaseConfigError = null;

  if (url) {
    const urlProblem = supabaseUrlError(url);
    if (urlProblem) {
      supabaseConfigError = urlProblem;
      console.error(urlProblem);
      return null;
    }
  }

  if (key) {
    const keyProblem = keyError(key);
    if (keyProblem) {
      supabaseConfigError = keyProblem;
      console.error(keyProblem);
      return null;
    }
  }

  if (!url || !key) return null;

  try {
    return createClient<Database>(url, key, {
      auth: {
        // src/lib/authRedirect.ts reads invite and reset links before the hash
        // router runs, for both implicit (#access_token) and PKCE (?code) links.
        flowType: 'pkce',
        detectSessionInUrl: false,
        persistSession: true,
        autoRefreshToken: true,
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    supabaseConfigError = `Supabase client could not start (${message}). Falling back to built-in catalogue.`;
    console.error(supabaseConfigError);
    return null;
  }
}

export const supabase = build();

export const isSupabaseConfigured = supabase !== null;
