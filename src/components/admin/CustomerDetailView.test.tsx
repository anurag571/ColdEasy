/** @vitest-environment jsdom */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { CustomerDetailView } from './CustomerDetailView';

afterEach(() => cleanup());

const sample = {
  contact: {
    id: 'contact-secret',
    name: 'Asha Patil',
    mobile_e164: '+919800000001',
    email: 'asha@example.test',
    gstin: '27AAAAA0000A1Z5',
    pincode: '422001',
    created_at: '2026-12-06T04:30:00.000Z',
    erased_at: null,
  },
  organisations: [{ id: 'org-secret', name: 'Nashik FPO', gstin: '27AAAAA0000A1Z5' }],
  leads: [
    { id: 'lead-secret', ref_no: 'L-26-00010', type: 'bulk', status: 'new' },
    { id: 'lead-closed', ref_no: 'L-26-00011', type: 'contact', status: 'won' },
  ],
  quotes: [
    { id: 'quote-secret', quote_no: 'Q-26-00010', status: 'sent', total_paise: 250000 },
    { id: 'quote-done', quote_no: 'Q-26-00011', status: 'accepted', total_paise: 100000 },
  ],
  orders: [
    {
      id: 'order-secret',
      order_no: 'CE-2026-000010',
      status: 'part_paid',
      total_paise: 399000,
      amount_paid_paise: 100000,
    },
  ],
  payments: [
    {
      id: 'pay-secret',
      source: 'bank_transfer',
      status: 'verified',
      amount_paise: 100000,
      reference: 'UTR123',
    },
  ],
};

describe('customer detail view', () => {
  it('shows rupees, words, and links, and hides ids, paise, and raw codes', () => {
    render(
      <CustomerDetailView
        detail={sample}
        kind="contact"
        orderDates={{ 'order-secret': '2026-12-07T10:00:00.000Z' }}
        paymentDates={{ 'pay-secret': '2026-12-08T10:00:00.000Z' }}
      />,
    );
    expect(screen.getByRole('heading', { name: 'Asha Patil' })).toBeTruthy();
    expect(screen.getByRole('link', { name: '+919800000001' }).getAttribute('href')).toBe('tel:+919800000001');
    expect(screen.getByRole('link', { name: 'WhatsApp' }).getAttribute('href')).toBe('https://wa.me/919800000001');
    expect(screen.getByText('Customer since 6 Dec 2026')).toBeTruthy();
    expect(screen.getAllByText('Rs 1,000').length).toBeGreaterThan(1);
    expect(screen.getByRole('link', { name: 'CE-2026-000010' }).getAttribute('href')).toBe(
      '/#/admin/orders/CE-2026-000010',
    );
    expect(screen.getByText('7 Dec 2026')).toBeTruthy();
    expect(screen.getByText('Part paid')).toBeTruthy();
    expect(screen.getByText('Rs 3,990')).toBeTruthy();
    expect(screen.getByText('Rs 2,990')).toBeTruthy();
    expect(screen.getByText('Bank transfer')).toBeTruthy();
    expect(screen.getByText('Verified')).toBeTruthy();
    expect(screen.getByText('UTR123')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Q-26-00010' })).toBeTruthy();
    expect(screen.getByText(/Sent/)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'L-26-00010' }).getAttribute('href')).toBe('/#/admin/leads?ref=L-26-00010');
    expect(screen.getByText(/Bulk/)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Nashik FPO' })).toBeTruthy();
    const tile = (label: string) =>
      screen.getAllByText(label).find((node) => node.tagName === 'P')?.previousElementSibling?.textContent;
    expect(tile('Orders')).toBe('1');
    expect(tile('Open quotes')).toBe('1');
    expect(tile('Open leads')).toBe('1');
    const text = document.body.textContent ?? '';
    expect(text).not.toContain('contact-secret');
    expect(text).not.toContain('order-secret');
    expect(text).not.toContain('pay-secret');
    expect(text).not.toContain('399000');
    expect(text).not.toContain('part_paid');
    expect(text).not.toContain('bank_transfer');
    expect(text).not.toContain('2026-12-06');
    expect(text).not.toContain('null');
    expect(text).not.toContain('[]');
  });

  it('names empty sections and shows an erased banner', () => {
    render(
      <CustomerDetailView
        kind="contact"
        detail={{
          contact: {
            name: 'Erased',
            created_at: '2026-12-06T04:30:00.000Z',
            erased_at: '2026-12-10T04:30:00.000Z',
          },
          organisations: [],
          leads: [],
          quotes: [],
          orders: [],
          payments: [],
        }}
      />,
    );
    expect(screen.getByText('Erased on 10 Dec 2026')).toBeTruthy();
    expect(screen.getByText('No orders yet')).toBeTruthy();
    expect(screen.getByText('No payments yet')).toBeTruthy();
    expect(screen.getByText('No quotes yet')).toBeTruthy();
    expect(screen.getByText('No leads yet')).toBeTruthy();
    expect(screen.getByText('No organisations yet')).toBeTruthy();
    expect(document.body.textContent).not.toContain('[]');
  });

  it('shows an organisation without a payments table', () => {
    render(
      <CustomerDetailView
        kind="organisation"
        detail={{
          organisation: {
            name: 'Nashik FPO',
            gstin: '27AAAAA0000A1Z5',
            pincode: '422001',
            state: 'Maharashtra',
            type: 'fpo',
            created_at: '2026-12-06T04:30:00.000Z',
          },
          contacts: [{ id: 'c1', name: 'Asha Patil', mobile_e164: '+919800000001' }],
          sites: [],
          quotes: [],
          orders: [],
        }}
      />,
    );
    expect(screen.getByRole('heading', { name: 'Nashik FPO' })).toBeTruthy();
    expect(screen.getByText('Organisation since 6 Dec 2026')).toBeTruthy();
    expect(screen.getByText('FPO')).toBeTruthy();
    expect(screen.getByText('No orders yet')).toBeTruthy();
    expect(screen.getByText('No quotes yet')).toBeTruthy();
    expect(screen.getByText('No sites yet')).toBeTruthy();
    expect(screen.queryByText('Payments')).toBeNull();
    expect(screen.getByRole('link', { name: 'Asha Patil' })).toBeTruthy();
  });
});
