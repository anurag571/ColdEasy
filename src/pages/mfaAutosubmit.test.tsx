/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AdminAccountPage } from './AdminAccountPage';

const auth = vi.hoisted(() => ({
  codes: [] as string[],
  verify: async (code: string) => {
    auth.codes.push(code);
    return { error: null as { message: string } | null };
  },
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
      getSession: async () => ({ data: { session: { user: { id: 'u1', email: 'ada@coldeasy.test' } } } }),
      getUser: async () => ({ data: { user: { id: 'u1', email: 'ada@coldeasy.test' } } }),
      signOut: async () => ({ error: null }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
      mfa: {
        getAuthenticatorAssuranceLevel: async () => ({ data: { currentLevel: 'aal1' } }),
        listFactors: async () => ({ data: { totp: [{ id: 'factor-1', status: 'verified' }], all: [] } }),
        challengeAndVerify: async ({ code }: { code: string }) => auth.verify(code),
        enroll: async () => ({ data: null, error: { message: 'unused' } }),
        unenroll: async () => ({ error: null }),
      },
    },
    from: () => builder(),
    rpc: async () => ({ data: {}, error: null }),
  },
}));

async function codeField() {
  render(<AdminAccountPage />);
  return screen.findByLabelText('6-digit code');
}

describe('authenticator code', () => {
  beforeEach(() => {
    auth.codes = [];
    auth.verify = async (code: string) => {
      auth.codes.push(code);
      return { error: null };
    };
    sessionStorage.clear();
  });

  afterEach(() => cleanup());

  it('submits six typed digits once', async () => {
    let finish: (value: { error: null }) => void = () => {};
    auth.verify = (code) => {
      auth.codes.push(code);
      return new Promise((resolve) => {
        finish = resolve;
      });
    };
    const field = await codeField();
    fireEvent.change(field, { target: { value: '123456' } });
    fireEvent.submit(field.closest('form')!);
    await waitFor(() => expect(auth.codes).toEqual(['123456']));
    finish({ error: null });
  });

  it('submits a pasted code without the space', async () => {
    const field = await codeField();
    fireEvent.change(field, { target: { value: '123 456' } });
    await waitFor(() => expect(auth.codes).toEqual(['123456']));
  });

  it('clears a wrong code so the next six digits can submit', async () => {
    auth.verify = async (code) => {
      auth.codes.push(code);
      return { error: { message: 'Invalid TOTP' } };
    };
    const field = await codeField();
    fireEvent.change(field, { target: { value: '123456' } });
    expect(await screen.findByText('That code did not work. Check the time on your phone and try the newest code.')).toBeTruthy();
    await waitFor(() => expect((screen.getByLabelText('6-digit code') as HTMLInputElement).value).toBe(''));
    fireEvent.change(screen.getByLabelText('6-digit code'), { target: { value: '654321' } });
    await waitFor(() => expect(auth.codes).toEqual(['123456', '654321']));
  });
});
