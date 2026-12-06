/** @vitest-environment jsdom */
import { renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { signOutStaff } from './AdminLayout';
import { useAdminSession } from '../../lib/useAdminSession';

const auth = vi.hoisted(() => ({
  signOut: vi.fn(),
  events: [] as Array<(event: string) => void>,
  unsubscribe: vi.fn(),
}));

vi.mock('../../lib/supabase', () => ({
  supabase: {
    auth: {
      signOut: (args: unknown) => auth.signOut(args),
      getSession: async () => ({ data: { session: { user: { id: 'u1' } } } }),
      getUser: async () => ({ data: { user: { id: 'u1' } } }),
      onAuthStateChange: (callback: (event: string) => void) => {
        auth.events.push(callback);
        return { data: { subscription: { unsubscribe: auth.unsubscribe } } };
      },
      mfa: {
        getAuthenticatorAssuranceLevel: async () => ({ data: { currentLevel: 'aal2' } }),
      },
    },
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({ data: { role: 'owner', full_name: 'Ada' }, error: null }),
        }),
      }),
    }),
  },
}));

describe('staff sign out', () => {
  const replace = vi.fn();
  const reload = vi.fn();

  beforeEach(() => {
    auth.signOut.mockReset();
    auth.signOut.mockResolvedValue({ error: null });
    auth.events = [];
    auth.unsubscribe.mockReset();
    sessionStorage.clear();
    replace.mockReset();
    reload.mockReset();
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { hash: '#/admin', replace, reload, assign: vi.fn() },
    });
  });

  it('reloads #/admin and drops the saved return page', async () => {
    sessionStorage.setItem('ce_admin_return', '#/admin/inventory');
    await signOutStaff();
    expect(auth.signOut).toHaveBeenCalledWith({ scope: 'local' });
    expect(sessionStorage.getItem('ce_admin_return')).toBeNull();
    expect(window.location.replace).toHaveBeenCalledWith('/#/admin');
    expect(window.location.reload).toHaveBeenCalled();
  });

  it('still clears and reloads when sign out throws', async () => {
    auth.signOut.mockRejectedValue(new Error('network'));
    sessionStorage.setItem('ce_admin_return', '#/admin/leads');
    await signOutStaff();
    expect(sessionStorage.getItem('ce_admin_return')).toBeNull();
    expect(window.location.replace).toHaveBeenCalledWith('/#/admin');
    expect(window.location.reload).toHaveBeenCalled();
  });

  it('flips the staff session to signed out', async () => {
    const { result, unmount } = renderHook(() => useAdminSession());
    await waitFor(() => expect(result.current.status).toBe('ready'));
    auth.events[0]?.('SIGNED_OUT');
    await waitFor(() => expect(result.current.status).toBe('signed_out'));
    unmount();
    expect(auth.unsubscribe).toHaveBeenCalled();
  });
});
