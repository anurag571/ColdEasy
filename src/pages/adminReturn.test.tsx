/** @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AdminAccountPage } from './AdminAccountPage';
import { AdminInventoryPage } from './AdminInventoryPage';
import { AdminLeadsPage } from './AdminLeadsPage';

type Phase = 'hold' | 'out' | 'mfa' | 'ready';

const auth = vi.hoisted(() => ({ phase: 'ready' as Phase }));

function builder() {
  const self: Record<string, unknown> = {};
  const chain = () => self;
  for (const name of ['select', 'order', 'range', 'eq', 'neq', 'lt', 'lte', 'is', 'not', 'ilike', 'in', 'update']) {
    self[name] = chain;
  }
  self.maybeSingle = async () => ({ data: { role: 'owner', full_name: 'Ada' }, error: null });
  self.then = (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) =>
    Promise.resolve({ data: [], error: null, count: 0 }).then(resolve, reject);
  return self;
}

vi.mock('../lib/supabase', () => ({
  supabase: {
    auth: {
      getSession: async () => {
        if (auth.phase === 'hold') return new Promise(() => undefined);
        if (auth.phase === 'out') return { data: { session: null } };
        return { data: { session: { user: { id: 'u1', email: 'ada@coldeasy.test' } } } };
      },
      getUser: async () => {
        if (auth.phase === 'out' || auth.phase === 'hold') return { data: { user: null } };
        return { data: { user: { id: 'u1', email: 'ada@coldeasy.test' } } };
      },
      signInWithPassword: async () => {
        auth.phase = 'mfa';
        return { error: null };
      },
      signOut: async () => {
        auth.phase = 'out';
        return { error: null };
      },
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
      mfa: {
        getAuthenticatorAssuranceLevel: async () => ({
          data: { currentLevel: auth.phase === 'ready' ? 'aal2' : 'aal1' },
        }),
        listFactors: async () => ({ data: { totp: [{ id: 'factor-1', status: 'verified' }], all: [] } }),
        challengeAndVerify: async () => {
          auth.phase = 'ready';
          return { error: null };
        },
        enroll: async () => ({ data: null, error: { message: 'unused' } }),
        unenroll: async () => ({ error: null }),
      },
    },
    from: () => builder(),
    rpc: async () => ({ data: {}, error: null }),
    functions: { invoke: async () => ({ data: { members: [] }, error: null }) },
  },
}));

function go(hash: string) {
  window.history.pushState({}, '', `/${hash}`);
}

describe('admin return', () => {
  beforeEach(() => {
    auth.phase = 'ready';
    sessionStorage.clear();
    go('#/admin');
  });

  afterEach(() => {
    cleanup();
  });

  it('stays on Home when the visitor is already signed in', async () => {
    go('#/admin/leads');
    render(<AdminLeadsPage />);
    expect(sessionStorage.getItem('ce_admin_return')).toBeNull();
    await screen.findByRole('heading', { name: 'Leads' });
    expect(sessionStorage.getItem('ce_admin_return')).toBeNull();
    cleanup();

    go('#/admin');
    render(<AdminAccountPage />);
    await screen.findByRole('heading', { name: 'Home' });
    expect(window.location.hash).toBe('#/admin');
    expect(sessionStorage.getItem('ce_admin_return')).toBeNull();
  });

  it('returns to inventory after sign-in and TOTP', async () => {
    auth.phase = 'out';
    go('#/admin/inventory');
    render(<AdminInventoryPage />);
    await screen.findByText('Sign in on the staff page to see inventory.');
    expect(sessionStorage.getItem('ce_admin_return')).toBe('#/admin/inventory');
    cleanup();

    go('#/admin');
    render(<AdminAccountPage />);
    fireEvent.change(await screen.findByPlaceholderText('Email'), { target: { value: 'ada@coldeasy.test' } });
    fireEvent.change(screen.getByPlaceholderText('Password'), { target: { value: 'not-a-real-password' } });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    fireEvent.change(await screen.findByLabelText('6-digit code'), { target: { value: '123456' } });
    fireEvent.click(screen.getByRole('button', { name: 'Verify' }));
    await waitFor(() => expect(window.location.hash).toBe('#/admin/inventory'));
    expect(sessionStorage.getItem('ce_admin_return')).toBeNull();
  });

  it('does not store a return target while the session is loading', async () => {
    auth.phase = 'hold';
    go('#/admin/leads');
    render(<AdminLeadsPage />);
    expect(screen.getByText('Checking your staff session…')).toBeTruthy();
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 30));
    });
    expect(sessionStorage.getItem('ce_admin_return')).toBeNull();
  });
});
