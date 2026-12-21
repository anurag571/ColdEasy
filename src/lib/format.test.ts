import { describe, expect, it } from 'vitest';
import { formatInrFromPaise, formatIst, orderLabel, orderWaitingLabel, statusChangeLabel } from './format';

describe('formatInrFromPaise', () => {
  it('formats zero, paise, and Indian grouping', () => {
    expect(formatInrFromPaise(0)).toBe('₹0');
    expect(formatInrFromPaise(99)).toBe('₹0.99');
    expect(formatInrFromPaise(10000000)).toBe('₹1,00,000');
    expect(formatInrFromPaise(123456789)).toBe('₹12,34,567.89');
  });
});

describe('formatIst', () => {
  it('shows India time rather than UTC', () => {
    const label = formatIst('2026-06-15T18:30:00.000Z');
    expect(label).toContain('16');
    expect(label).toContain('Jun');
    expect(label).toContain('2026');
    expect(label.toLowerCase()).toContain('12:00');
    expect(label).not.toContain('18:30');
  });
});

describe('order labels', () => {
  it('names a payment source and a status change in words', () => {
    expect(orderLabel('bank_transfer')).toBe('Bank transfer');
    expect(orderLabel('pending_verification')).toBe('Pending verification');
    expect(orderLabel('part_paid')).toBe('Part paid');
    expect(statusChangeLabel('pending_payment', 'paid')).toBe('Pending payment -> Paid');
  });
});

describe('orderWaitingLabel', () => {
  it('shows when a fresh order was created, in India time', () => {
    expect(orderWaitingLabel('2026-12-06T10:00:00.000Z', new Date('2026-12-06T11:00:00.000Z'))).toBe('Created 3:30 PM, 6 Dec');
  });

  it('counts whole days once an order has waited two days', () => {
    expect(orderWaitingLabel('2026-12-04T10:00:00.000Z', new Date('2026-12-06T11:00:00.000Z'))).toBe('waiting 2 days');
  });
});
