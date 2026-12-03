import { supabase } from './supabase';

const AUTH_ERROR_KEY = 'coldeasy.auth-error';

/** Read once on the admin login screen, then forget it. */
export function takeAuthError(): string | null {
  const message = sessionStorage.getItem(AUTH_ERROR_KEY);
  if (message) sessionStorage.removeItem(AUTH_ERROR_KEY);
  return message;
}

function friendlyAuthError(code: string | null): string {
  if (code === 'otp_expired') return 'This link has expired. Ask for a new invite.';
  if (code === 'access_denied') return 'This link was cancelled. Ask for a new invite.';
  return 'This sign-in link could not be used. Ask for a new invite.';
}

function go(hash: string) {
  const url = new URL(window.location.href);
  url.searchParams.delete('code');
  url.hash = hash;
  const search = url.searchParams.toString();
  window.history.replaceState(null, '', url.pathname + (search ? `?${search}` : '') + hash);
}

/**
 * Supabase email links are not app routes. Handle them before the hash
 * router mounts, then leave a normal #/admin address.
 */
export async function consumeAuthCallback(): Promise<void> {
  const search = new URLSearchParams(window.location.search);
  const code = search.get('code');
  const rawHash = window.location.hash.startsWith('#') ? window.location.hash.slice(1) : '';
  const hashParams = rawHash.startsWith('/') ? null : new URLSearchParams(rawHash);
  const accessToken = hashParams?.get('access_token') ?? null;
  const refreshToken = hashParams?.get('refresh_token') ?? null;
  const errorCode = hashParams?.get('error_code') || hashParams?.get('error') || search.get('error_code') || search.get('error');

  if (!code && !accessToken && !errorCode) return;

  if (!supabase) {
    sessionStorage.setItem(AUTH_ERROR_KEY, 'Sign-in is not configured on this site yet.');
    go('#/admin/login');
    return;
  }

  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) {
      sessionStorage.setItem(AUTH_ERROR_KEY, friendlyAuthError(error.code ?? null));
      go('#/admin/login');
      return;
    }
    go('#/admin');
    return;
  }

  if (accessToken && refreshToken) {
    const { error } = await supabase.auth.setSession({
      access_token: accessToken,
      refresh_token: refreshToken,
    });
    if (error) {
      sessionStorage.setItem(AUTH_ERROR_KEY, friendlyAuthError(error.code ?? null));
      go('#/admin/login');
      return;
    }
    go('#/admin');
    return;
  }

  sessionStorage.setItem(AUTH_ERROR_KEY, friendlyAuthError(errorCode));
  go('#/admin/login');
}
