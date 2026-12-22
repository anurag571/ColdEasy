/** @vitest-environment jsdom */
import { describe, expect, it, beforeEach } from 'vitest';
import { hashPath, hashQueryParams, readListFilters, writeListFilters } from './useListFilters';

describe('useListFilters hash query', () => {
  beforeEach(() => {
    window.history.replaceState(null, '', '/#/admin/orders');
  });

  it('reads filters from the hash query', () => {
    window.history.replaceState(null, '', '/#/admin/orders?status=paid&from=2026-12-01');
    expect(hashPath()).toBe('#/admin/orders');
    expect(hashQueryParams().get('status')).toBe('paid');
    expect(readListFilters(['status', 'from', 'to'])).toEqual({
      status: 'paid',
      from: '2026-12-01',
    });
  });

  it('writes filters into the hash so a refresh keeps them', () => {
    writeListFilters('#/admin/orders', { status: 'paid', from: '2026-12-01' });
    expect(window.location.hash).toBe('#/admin/orders?status=paid&from=2026-12-01');
    expect(readListFilters(['status', 'from'])).toEqual({ status: 'paid', from: '2026-12-01' });
  });

  it('ignores a leftover status key when the page does not read it', () => {
    window.history.replaceState(null, '', '/#/admin/quotes?status=sent&tab=draft');
    expect(readListFilters(['q', 'owner', 'valid', 'amount', 'from', 'to', 'tab', 'mine', 'expiring'])).toEqual({
      tab: 'draft',
    });
  });
});
