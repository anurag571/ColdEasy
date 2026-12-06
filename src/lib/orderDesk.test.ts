import { describe, expect, it } from 'vitest';
import { nextOrderActions } from './orderDesk';

describe('nextOrderActions', () => {
  it('packs a paid order and an advance part-paid order, not a web advance', () => {
    expect(nextOrderActions({ status: 'paid', role: 'operations', channel: 'quote', dispatchAfter: 'full_payment' })).toContain('pack');
    expect(nextOrderActions({ status: 'part_paid', role: 'operations', channel: 'manual', dispatchAfter: 'advance' })).toContain('pack');
    expect(nextOrderActions({ status: 'part_paid', role: 'operations', channel: 'manual', dispatchAfter: 'full_payment' })).not.toContain('pack');
    expect(nextOrderActions({ status: 'part_paid', role: 'operations', channel: 'web', dispatchAfter: 'advance' })).not.toContain('pack');
  });

  it('lets support write a note and nothing else', () => {
    expect(nextOrderActions({ status: 'paid', role: 'support', channel: 'manual', dispatchAfter: 'full_payment' })).toEqual(['note']);
  });

  it('leaves a web order that is still with the bank alone', () => {
    expect(nextOrderActions({
      status: 'verifying', role: 'owner', channel: 'web', dispatchAfter: 'full_payment', bankWait: true,
    })).toEqual(['note', 'customer_note']);
  });

  it('shows dispatch only when packed, and record refund only for the owner', () => {
    expect(nextOrderActions({ status: 'packed', role: 'operations', channel: 'manual', dispatchAfter: 'full_payment' })).toContain('dispatch');
    expect(nextOrderActions({ status: 'cancelled', role: 'operations', channel: 'manual', dispatchAfter: 'full_payment' })).not.toContain('record_refund');
    expect(nextOrderActions({ status: 'cancelled', role: 'owner', channel: 'manual', dispatchAfter: 'full_payment' })).toContain('record_refund');
  });
});
