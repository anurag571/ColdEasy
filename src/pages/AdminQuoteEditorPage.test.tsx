/** @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GSTIN_STATE, INDIAN_STATES } from '../lib/indianStates';
import { AdminQuoteEditorPage } from './AdminQuoteEditorPage';

const calls: Record<string, unknown>[] = [];
const desk = vi.hoisted(() => ({
  impl: (() => Promise.resolve({ ok: true, result: 'org-1' })) as (body: Record<string, unknown>) => Promise<{ ok: boolean; result?: unknown; error?: string }>,
}));

function builder() {
  const self: Record<string, unknown> = {};
  const chain = () => self;
  for (const name of ['select', 'order', 'range', 'eq', 'is']) self[name] = chain;
  self.maybeSingle = async () => ({
    data: {
      role: 'owner',
      full_name: 'Ada',
      quote_discount_band_bps: 1000,
      quote_validity_days: 15,
      quote_default_terms: '',
      quote_default_advance_bps: 5000,
    },
    error: null,
  });
  self.then = (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) =>
    Promise.resolve({ data: [], error: null }).then(resolve, reject);
  return self;
}

vi.mock('../lib/supabase', () => ({
  supabase: {
    auth: {
      getSession: async () => ({ data: { session: { user: { id: 'u1' } } } }),
      getUser: async () => ({ data: { user: { id: 'u1' } } }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
      mfa: { getAuthenticatorAssuranceLevel: async () => ({ data: { currentLevel: 'aal2' } }) },
    },
    from: () => builder(),
  },
}));

vi.mock('../lib/quoteDesk', async () => {
  const actual = await vi.importActual<typeof import('../lib/quoteDesk')>('../lib/quoteDesk');
  return {
    ...actual,
    callQuoteDesk: (body: Record<string, unknown>) => {
      calls.push(body);
      return desk.impl(body);
    },
  };
});

afterEach(() => {
  cleanup();
  calls.length = 0;
  desk.impl = () => Promise.resolve({ ok: true, result: 'org-1' });
});

function saveButton() {
  return screen.getByRole('button', { name: (name) => name === 'Save' });
}

async function ready() {
  render(<AdminQuoteEditorPage quoteNo="new" />);
  await screen.findByRole('button', { name: (name) => name === 'Save' });
}

describe('quote editor save', () => {
  it('shows an empty ship-to error in the button bar and does not call the desk', async () => {
    await ready();
    fireEvent.click(saveButton());
    const bar = screen.getByTestId('quote-actions');
    await waitFor(() => expect(within(bar).getByRole('status').textContent).toBe('Add a delivery address before saving the quotation.'));
    expect(calls).toEqual([]);
  });

  it('disables the bar while a save is pending, then enables it after success and after failure', async () => {
    await ready();
    fireEvent.change(screen.getByRole('textbox', { name: 'Organisation' }), { target: { value: 'Bihar Cold Store' } });
    fireEvent.change(document.getElementById('quote-org-state') as HTMLSelectElement, { target: { value: 'Bihar' } });

    let resolveSave: (value: { ok: boolean; result: string }) => void = () => undefined;
    desk.impl = () => new Promise((resolve) => {
      resolveSave = resolve;
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save organisation' }));
    await waitFor(() => expect((screen.getByRole('button', { name: 'Saving...' }) as HTMLButtonElement).disabled).toBe(true));
    expect((saveButton() as HTMLButtonElement).disabled).toBe(true);
    await act(async () => {
      resolveSave({ ok: true, result: 'org-1' });
    });
    await waitFor(() => expect((saveButton() as HTMLButtonElement).disabled).toBe(false));

    let rejectSave: (reason: Error) => void = () => undefined;
    desk.impl = () => new Promise((_, reject) => {
      rejectSave = reject;
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save organisation' }));
    await waitFor(() => expect((screen.getByRole('button', { name: 'Saving...' }) as HTMLButtonElement).disabled).toBe(true));
    await act(async () => {
      rejectSave(new Error('nope'));
    });
    await waitFor(() => expect((saveButton() as HTMLButtonElement).disabled).toBe(false));
  });

  it('saves an organisation without a ship-to address', async () => {
    await ready();
    fireEvent.change(screen.getByRole('textbox', { name: 'Organisation' }), { target: { value: 'Bihar Cold Store' } });
    fireEvent.change(document.getElementById('quote-org-state') as HTMLSelectElement, { target: { value: 'Bihar' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save organisation' }));
    await waitFor(() => expect(within(screen.getByTestId('quote-actions')).getByRole('status').textContent).toBe('Organisation saved'));
    expect(calls.map((call) => call.action)).toEqual(['upsert_organisation']);
    expect(calls[0]?.organisation).toMatchObject({ name: 'Bihar Cold Store', state: 'Bihar' });
  });

  it('starts one save when Save is clicked twice before the first request returns', async () => {
    await ready();
    fireEvent.change(screen.getByRole('textbox', { name: 'Organisation' }), { target: { value: 'Bihar Cold Store' } });
    fireEvent.change(document.getElementById('quote-org-state') as HTMLSelectElement, { target: { value: 'Bihar' } });
    fireEvent.change(document.getElementById('quote-site-line') as HTMLInputElement, { target: { value: '12 Mandi Road' } });
    fireEvent.change(document.getElementById('quote-site-city') as HTMLInputElement, { target: { value: 'Nashik' } });
    fireEvent.change(document.getElementById('quote-site-state') as HTMLSelectElement, { target: { value: 'Maharashtra' } });
    fireEvent.change(document.getElementById('quote-site-pin') as HTMLInputElement, { target: { value: '422001' } });
    const lines = document.getElementById('quote-lines') as HTMLElement;
    fireEvent.change(lines.querySelector('select') as HTMLSelectElement, { target: { value: 'custom_goods' } });
    fireEvent.change(within(lines).getByPlaceholderText('Description'), { target: { value: 'Cold room fitting' } });

    let release: (value: { ok: boolean; result: string }) => void = () => undefined;
    desk.impl = () =>
      new Promise((resolve) => {
        release = resolve;
      });
    const button = saveButton();
    fireEvent.click(button);
    fireEvent.click(button);
    expect(calls.map((call) => call.action)).toEqual(['upsert_organisation']);
    await act(async () => {
      release({ ok: true, result: 'org-1' });
    });
  });

  it('lists Telangana (36) and Bihar (10) from the same GSTIN map', async () => {
    await ready();
    expect(screen.getAllByRole('option', { name: 'Telangana (36)' })).toHaveLength(2);
    expect(screen.getAllByRole('option', { name: 'Bihar (10)' })).toHaveLength(2);
    expect(GSTIN_STATE['36']).toBe('Telangana');
    expect(GSTIN_STATE['10']).toBe('Bihar');
    for (const state of INDIAN_STATES) expect(GSTIN_STATE[state.code]).toBe(state.name);
  });
});
