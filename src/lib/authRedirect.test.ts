/** @vitest-environment jsdom */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { authRedirectOutcome, captureAuthRedirect, needsPassword, setNeedsPassword } from './authRedirect';

const auth = vi.hoisted(() => ({
  exchange: {
    data: { user: { id: 'u1' }, session: { access_token: 's' }, redirectType: null as string | null },
    error: null as { message: string; name?: string; code?: string } | null,
  },
  setSessionError: null as { message: string } | null,
}));

vi.mock('./supabase', () => ({
  supabase: {
    auth: {
      exchangeCodeForSession: async () => auth.exchange,
      setSession: async () => ({ error: auth.setSessionError }),
    },
  },
}));

describe('password recovery redirect', () => {
  beforeEach(() => {
    auth.exchange = {
      data: { user: { id: 'u1' }, session: { access_token: 's' }, redirectType: null },
      error: null,
    };
    auth.setSessionError = null;
    setNeedsPassword(false);
  });

  it('asks for a new password when the PKCE code is a password recovery', async () => {
    auth.exchange.data.redirectType = 'PASSWORD_RECOVERY';
    window.history.replaceState(null, '', '/?code=recovery-code');
    captureAuthRedirect();
    const outcome = await authRedirectOutcome();
    expect(outcome).toEqual({ type: 'recovery', error: null });
    expect(needsPassword()).toBe(true);
  });

  it('asks for a new password when auth-js reports redirectType recovery', async () => {
    auth.exchange.data.redirectType = 'recovery';
    window.history.replaceState(null, '', '/?code=recovery-code');
    captureAuthRedirect();
    const outcome = await authRedirectOutcome();
    expect(outcome).toEqual({ type: 'recovery', error: null });
    expect(needsPassword()).toBe(true);
  });

  it('does not ask for a password on an ordinary PKCE sign-in', async () => {
    window.history.replaceState(null, '', '/?code=signin-code');
    captureAuthRedirect();
    const outcome = await authRedirectOutcome();
    expect(outcome).toEqual({ type: null, error: null });
    expect(needsPassword()).toBe(false);
  });

  it('still asks for a password after an implicit invite', async () => {
    window.history.replaceState(null, '', '/#access_token=aaa&refresh_token=bbb&type=invite');
    captureAuthRedirect();
    const outcome = await authRedirectOutcome();
    expect(outcome).toEqual({ type: 'invite', error: null });
    expect(needsPassword()).toBe(true);
  });

  it('explains a reset link opened without the code verifier', async () => {
    auth.exchange = {
      data: { user: { id: 'u1' }, session: { access_token: 's' }, redirectType: null },
      error: {
        name: 'AuthPKCECodeVerifierMissingError',
        code: 'pkce_code_verifier_not_found',
        message: 'PKCE code verifier not found in storage.',
      },
    };
    window.history.replaceState(null, '', '/?code=other-browser');
    captureAuthRedirect();
    const outcome = await authRedirectOutcome();
    expect(outcome?.error).toBe(
      'Open the reset link in the same browser where you asked for it, or request a new link.',
    );
    expect(needsPassword()).toBe(false);
  });
});
