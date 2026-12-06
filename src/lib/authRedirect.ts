import { supabase } from './supabase';

/**
 * Supabase auth links (invite, password reset, magic link) come back to the
 * site with the result in the URL:
 *
 *   implicit:  https://site/#access_token=...&refresh_token=...&type=invite
 *   PKCE:      https://site/?code=...
 *   error:     https://site/#error=access_denied&error_code=otp_expired&error_description=...
 *
 * The site routes on the URL hash (#/products), so the implicit form looks
 * like an unknown route and renders the 404 page. Links the owner sends from
 * the dashboard (invites) are always implicit, even with flowType 'pkce'.
 *
 * captureAuthRedirect() runs in main.tsx before React renders. It reads the
 * tokens, removes them from the address bar and history (so they never reach
 * analytics or a shared screenshot) and moves the visitor to #/admin.
 * The session itself is then set up asynchronously.
 */

export interface AuthRedirectOutcome {
  /** 'invite' | 'recovery' | 'magiclink' | 'signup' ... as sent by Supabase */
  type: string | null;
  /** Plain-language error to show, or null if the session was set up. */
  error: string | null;
}

const STRIP_KEYS = [
  'access_token',
  'refresh_token',
  'expires_in',
  'expires_at',
  'token_type',
  'provider_token',
  'provider_refresh_token',
  'type',
  'code',
  'error',
  'error_code',
  'error_description',
];

export const ADMIN_ROUTE = '#/admin';
const NEEDS_PASSWORD_KEY = 'ce_admin_needs_password';

interface Captured {
  accessToken: string | null;
  refreshToken: string | null;
  code: string | null;
  type: string | null;
  errorCode: string | null;
  errorDescription: string | null;
}

/** Pure parser, exported for tests. Returns null for a normal page URL. */
export function parseAuthRedirect(href: string): Captured | null {
  const url = new URL(href);
  const rawHash = url.hash.startsWith('#') ? url.hash.slice(1) : url.hash;
  // redirectTo is SITE_URL/#/admin, so GoTrue appends a second hash:
  // "#/admin#access_token=...". The tokens are the part after that second hash.
  const embedded = rawHash.startsWith('/') ? rawHash.indexOf('#') : -1;
  const authHash = embedded >= 0 ? rawHash.slice(embedded + 1) : rawHash;
  const hash = authHash && !authHash.startsWith('/') ? new URLSearchParams(authHash) : null;
  const get = (key: string) => url.searchParams.get(key) ?? hash?.get(key) ?? null;

  const accessToken = hash?.get('access_token') ?? null;
  const code = url.searchParams.get('code');
  const errorCode = get('error_code') ?? get('error');
  const errorDescription = get('error_description');

  if (!accessToken && !code && !errorCode && !errorDescription) return null;
  return {
    accessToken,
    refreshToken: hash?.get('refresh_token') ?? null,
    code,
    type: get('type'),
    errorCode,
    errorDescription,
  };
}

function friendlyError(code: string | null, description: string | null): string {
  if (code === 'otp_expired') {
    return 'This link has expired or was already used. Ask the owner to send a new invite, or use "Forgot password".';
  }
  return description?.replace(/\+/g, ' ') || 'The sign-in link did not work. Ask for a new one.';
}

let outcome: Promise<AuthRedirectOutcome | null> = Promise.resolve(null);

/** Call once, before the first render. */
export function captureAuthRedirect(): void {
  if (typeof window === 'undefined') return;
  const captured = parseAuthRedirect(window.location.href);
  if (!captured) return;

  const clean = new URL(window.location.href);
  STRIP_KEYS.forEach((key) => clean.searchParams.delete(key));
  clean.hash = ADMIN_ROUTE;
  window.history.replaceState(null, '', clean.toString());
  window.dispatchEvent(new CustomEvent('ce:navigate', { detail: { scroll: false } }));

  outcome = complete(captured);
}

async function complete(c: Captured): Promise<AuthRedirectOutcome> {
  if (c.errorCode || c.errorDescription) {
    return { type: c.type, error: friendlyError(c.errorCode, c.errorDescription) };
  }
  if (!supabase) {
    return { type: c.type, error: 'Sign-in is not configured on this site yet.' };
  }

  const exchanged = c.code ? await exchangeCode(c.code) : null;
  const { error } =
    c.accessToken && c.refreshToken
      ? await supabase.auth.setSession({
          access_token: c.accessToken,
          refresh_token: c.refreshToken,
        })
      : exchanged
        ? exchanged
        : { error: new Error('Incomplete sign-in link') };

  if (error) {
    if (c.code && missingCodeVerifier(error)) {
      return {
        type: c.type,
        error: 'Open the reset link in the same browser where you asked for it, or request a new link.',
      };
    }
    return { type: c.type, error: friendlyError(null, error.message) };
  }
  // resetPasswordForEmail stores the PKCE verifier as "<verifier>/recovery".
  // exchangeCodeForSession returns that as data.redirectType ('recovery').
  // AuthTokenResponse does not declare the field. The auth event is PASSWORD_RECOVERY.
  const redirectType = exchanged?.redirectType ?? null;
  const recovery =
    c.type === 'recovery' ||
    redirectType === 'recovery' ||
    redirectType === 'PASSWORD_RECOVERY' ||
    exchanged?.recoveryEvent === true;
  if (c.type === 'invite' || recovery) setNeedsPassword(true);
  return { type: recovery ? 'recovery' : c.type, error: null };
}

/**
 * Read redirectType off the exchange result, and listen for PASSWORD_RECOVERY
 * in case this auth-js build only emits the event.
 */
async function exchangeCode(code: string): Promise<{
  error: { message: string; name?: string; code?: string } | null;
  redirectType: string | null;
  recoveryEvent: boolean;
}> {
  let recoveryEvent = false;
  let unsubscribe = () => {};
  if (supabase && typeof supabase.auth.onAuthStateChange === 'function') {
    const { data } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'PASSWORD_RECOVERY') recoveryEvent = true;
    });
    unsubscribe = () => data.subscription.unsubscribe();
  }
  try {
    const result = await supabase!.auth.exchangeCodeForSession(code);
    return {
      error: result.error,
      redirectType: readRedirectType(result.data),
      recoveryEvent,
    };
  } finally {
    unsubscribe();
  }
}

function readRedirectType(data: unknown): string | null {
  if (!data || typeof data !== 'object' || !('redirectType' in data)) return null;
  const value = (data as { redirectType?: unknown }).redirectType;
  return typeof value === 'string' && value ? value : null;
}

function missingCodeVerifier(error: { message?: string; name?: string; code?: string }): boolean {
  const blob = `${error.name ?? ''} ${error.code ?? ''} ${error.message ?? ''}`.toLowerCase();
  return blob.includes('code verifier') || blob.includes('pkce_code_verifier_not_found');
}

/** Resolves once the redirect (if any) has been turned into a session. */
export function authRedirectOutcome(): Promise<AuthRedirectOutcome | null> {
  return outcome;
}

export function needsPassword(): boolean {
  try {
    return sessionStorage.getItem(NEEDS_PASSWORD_KEY) === '1';
  } catch {
    return false;
  }
}

export function setNeedsPassword(value: boolean): void {
  try {
    if (value) sessionStorage.setItem(NEEDS_PASSWORD_KEY, '1');
    else sessionStorage.removeItem(NEEDS_PASSWORD_KEY);
  } catch {
    // storage blocked; the page falls back to asking only after recovery links
  }
}
