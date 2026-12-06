/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AdminOrderPage } from './AdminOrderPage';

const detail = vi.hoisted(() => ({
  channel: 'manual',
}));

function order() {
  return {
    ok: true,
    result: {
      order_no: 'CE-2026-000099',
      channel: detail.channel,
      status: 'pending_payment',
      created_at: '2026-12-06T10:00:00.000Z',
      age_hours: 0,
      dispatch_after: '',
      bank_wait: false,
      amount_paid_paise: 0,
      total_paise: 399000,
      balance_paise: 399000,
      items: [],
      payments: [],
      refunds: [],
      events: [],
      contact: { name: 'Ada', mobile: '9000000000' },
      cancel_reasons: [{ id: 1, label: 'Buyer changed their mind' }],
      ship_name: 'Ada',
      ship_line1: '1 Road',
      ship_city: 'Pune',
      ship_pincode: '411001',
    },
  };
}

function builder() {
  const self: Record<string, unknown> = {};
  const chain = () => self;
  for (const name of ['select', 'order', 'range', 'eq', 'is']) self[name] = chain;
  self.maybeSingle = async () => ({ data: { role: 'owner', full_name: 'Ada', id: 'order-1' }, error: null });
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

vi.mock('../lib/useAdminSession', () => ({
  useAdminSession: () => ({ status: 'ready', role: 'owner', userId: 'u1' }),
}));

vi.mock('../lib/orderDesk', async () => {
  const actual = await vi.importActual<typeof import('../lib/orderDesk')>('../lib/orderDesk');
  return {
    ...actual,
    callOrderDesk: () => Promise.resolve(order()),
  };
});

vi.mock('../lib/quoteDesk', () => ({
  callQuoteDesk: () => Promise.resolve({ ok: true }),
}));

afterEach(() => {
  cleanup();
  detail.channel = 'manual';
});

describe('record payment on an order', () => {
  it('shows the panel when the order can take a recorded payment', async () => {
    render(<AdminOrderPage orderNo="CE-2026-000099" />);
    expect(await screen.findByRole('heading', { name: 'Record payment' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Record payment' })).toBeTruthy();
    expect(screen.queryByRole('combobox', { name: 'Cancel reason' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel order...' }));
    expect(screen.getByRole('combobox', { name: 'Cancel reason' })).toBeTruthy();
  });

  it('hides the panel on a web order', async () => {
    detail.channel = 'web';
    render(<AdminOrderPage orderNo="CE-2026-000099" />);
    expect(await screen.findByText(/Created 3:30 PM, 6 Dec/)).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Record payment' })).toBeNull();
  });
});
