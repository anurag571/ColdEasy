/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AdminAccountPage } from './AdminAccountPage';
import { AdminProfilePage } from './AdminProfilePage';

const auth = vi.hoisted(() => ({
  user: true,
  aal: 'aal1' as 'aal1' | 'aal2',
  verified: true,
  updateError: null as string | null,
  updates: [] as { password?: string; nonce?: string }[],
  redirects: [] as string[],
}));

function builder() {
  const self: Record<string, unknown> = {};
  const chain = () => self;
  for (const name of ['select', 'eq', 'order', 'is']) self[name] = chain;
  self.maybeSingle = async () => ({ data: { role: 'owner', full_name: 'Ada' }, error: null });
  self.then = (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) =>
    Promise.resolve({ data: [], error: null }).then(resolve, reject);
  return self;
}

vi.mock('../lib/supabase', () => ({
  supabase: {
    auth: {
      getSession: async () => ({ data: { session: auth.user ? { user: { id: 'u1', email: 'ada@coldeasy.test' } } : null } }),
      getUser: async () => ({ data: { user: auth.user ? { id: 'u1', email: 'ada@coldeasy.test' } : null } }),
      signOut: async () => ({ error: null }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
      updateUser: async (attrs: { password?: string; nonce?: string }) => {
        auth.updates.push(attrs);
        if (auth.updateError) return { error: { message: auth.updateError } };
        auth.aal = 'aal2';
        return { error: null };
      },
      resetPasswordForEmail: async (_email: string, options: { redirectTo: string }) => {
        auth.redirects.push(options.redirectTo);
        return { error: null };
      },
      reauthenticate: async () => ({ data: {}, error: null }),
      mfa: {
        getAuthenticatorAssuranceLevel: async () => ({ data: { currentLevel: auth.aal } }),
        listFactors: async () => ({
          data: { totp: auth.verified ? [{ id: 'factor-1', status: 'verified' }] : [], all: [] },
        }),
        challengeAndVerify: async () => {
          auth.aal = 'aal2';
          return { error: null };
        },
        enroll: async () => ({ data: null, error: { message: 'unused' } }),
        unenroll: async () => ({ error: null }),
      },
    },
    from: () => builder(),
    rpc: async () => ({ data: {}, error: null }),
  },
}));

const STRONG = 'ColdEasy-2026';

describe('staff password', () => {
  beforeEach(() => {
    auth.user = true;
    auth.aal = 'aal1';
    auth.verified = true;
    auth.updateError = null;
    auth.updates = [];
    auth.redirects = [];
    sessionStorage.clear();
  });

  afterEach(() => cleanup());

  it('asks for the authenticator code before a new password when 2-step is already on', async () => {
    sessionStorage.setItem('ce_admin_needs_password', '1');
    render(<AdminAccountPage />);
    expect(await screen.findByText('Enter your authenticator code, then choose a new password.')).toBeTruthy();
    expect(screen.queryByPlaceholderText('New password (12+ characters)')).toBeNull();
    fireEvent.change(screen.getByLabelText('6-digit code'), { target: { value: '123456' } });
    fireEvent.click(screen.getByRole('button', { name: 'Verify' }));
    expect(await screen.findByPlaceholderText('New password (12+ characters)')).toBeTruthy();
  });

  it('goes straight to set-password when there is no authenticator yet', async () => {
    auth.verified = false;
    sessionStorage.setItem('ce_admin_needs_password', '1');
    render(<AdminAccountPage />);
    expect(await screen.findByPlaceholderText('New password (12+ characters)')).toBeTruthy();
    expect(screen.queryByText('Enter your authenticator code, then choose a new password.')).toBeNull();
  });

  it('shows Password saved, and plain words for an authenticator refusal', async () => {
    auth.verified = false;
    sessionStorage.setItem('ce_admin_needs_password', '1');
    render(<AdminAccountPage />);
    fireEvent.change(await screen.findByPlaceholderText('New password (12+ characters)'), { target: { value: STRONG } });
    fireEvent.change(screen.getByPlaceholderText('Repeat password'), { target: { value: STRONG } });
    fireEvent.click(screen.getByRole('button', { name: 'Save password' }));
    expect(await screen.findByText('Password saved. Use it next time you sign in.')).toBeTruthy();

    cleanup();
    auth.aal = 'aal1';
    auth.updateError = 'AAL2 required to update password';
    sessionStorage.setItem('ce_admin_needs_password', '1');
    render(<AdminAccountPage />);
    fireEvent.change(await screen.findByPlaceholderText('New password (12+ characters)'), { target: { value: STRONG } });
    fireEvent.change(screen.getByPlaceholderText('Repeat password'), { target: { value: STRONG } });
    fireEvent.click(screen.getByRole('button', { name: 'Save password' }));
    expect(await screen.findByText('Enter your authenticator code first')).toBeTruthy();
  });

  it('changes the password once from the account page, and blocks a mismatch or a short password', async () => {
    auth.aal = 'aal2';
    render(<AdminProfilePage />);
    expect(screen.queryByPlaceholderText('New password (12+ characters)')).toBeNull();
    fireEvent.click(await screen.findByRole('button', { name: 'Change password' }));
    fireEvent.change(await screen.findByPlaceholderText('New password (12+ characters)'), { target: { value: STRONG } });
    fireEvent.change(screen.getByPlaceholderText('Repeat password'), { target: { value: 'different-Pass1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('The two passwords do not match.')).toBeTruthy();
    expect(auth.updates).toEqual([]);

    fireEvent.change(screen.getByPlaceholderText('New password (12+ characters)'), { target: { value: 'short' } });
    fireEvent.change(screen.getByPlaceholderText('Repeat password'), { target: { value: 'short' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Use at least 12 characters.')).toBeTruthy();
    expect(auth.updates).toEqual([]);

    fireEvent.change(screen.getByPlaceholderText('New password (12+ characters)'), { target: { value: STRONG } });
    fireEvent.change(screen.getByPlaceholderText('Repeat password'), { target: { value: STRONG } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(auth.updates).toEqual([{ password: STRONG }]));
    expect(await screen.findByText('Password changed.')).toBeTruthy();
    expect(screen.queryByPlaceholderText('New password (12+ characters)')).toBeNull();
  });

  it('clears a cancelled password change', async () => {
    auth.aal = 'aal2';
    render(<AdminProfilePage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Change password' }));
    fireEvent.change(await screen.findByPlaceholderText('New password (12+ characters)'), { target: { value: STRONG } });
    fireEvent.change(screen.getByPlaceholderText('Repeat password'), { target: { value: STRONG } });
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByPlaceholderText('New password (12+ characters)')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Change password' }));
    expect((screen.getByPlaceholderText('New password (12+ characters)') as HTMLInputElement).value).toBe('');
    expect((screen.getByPlaceholderText('Repeat password') as HTMLInputElement).value).toBe('');
  });

  it('sends the reset link back to the staff sign-in', async () => {
    auth.user = false;
    render(<AdminAccountPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Forgot password?' }));
    fireEvent.change(screen.getByPlaceholderText('Email'), { target: { value: 'ada@coldeasy.test' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send reset link' }));
    await waitFor(() => expect(auth.redirects).toEqual([`${window.location.origin}/#/admin`]));
  });
});
