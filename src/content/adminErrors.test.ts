import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  CAMPAIGN_ERROR,
  CODE_TAKEN_ERROR,
  DUPLICATE_ERROR,
  END_AFTER_START_ERROR,
  GENERIC_SAVE_ERROR,
  NINETY_DAYS_ERROR,
  plainStaffError,
} from './adminErrors';

describe('plainStaffError', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('turns the empty-campaign database error into the campaign sentence', () => {
    const staging =
      'new row for relation "coupons" violates check constraint "coupons_campaign_check"';
    expect(plainStaffError(staging, '23514')).toBe(CAMPAIGN_ERROR);
  });

  it('turns a duplicate on another table into the duplicate sentence', () => {
    expect(
      plainStaffError('duplicate key value violates unique constraint "products_sku_key"', '23505'),
    ).toBe(DUPLICATE_ERROR);
  });

  it('turns the coupon index into the code sentence', () => {
    expect(
      plainStaffError(
        'duplicate key value violates unique constraint "coupons_code_upper_idx"',
        '23505',
      ),
    ).toBe(CODE_TAKEN_ERROR);
  });

  it('hides an unknown check and keeps the raw text off the screen', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const raw = 'new row violates check constraint "foo_check"';
    const shown = plainStaffError(raw);
    expect(shown).toBe(GENERIC_SAVE_ERROR);
    expect(shown).not.toMatch(/violates|relation|"/);
    expect(spy).toHaveBeenCalledWith(raw);
  });

  it('leaves a plain RPC message unchanged', () => {
    expect(plainStaffError('Record the refund first', '42501')).toBe('Record the refund first');
  });

  it('tells the 90-day check apart from the end-date check', () => {
    expect(plainStaffError('violates check constraint "coupons_check1"')).toBe(NINETY_DAYS_ERROR);
    expect(plainStaffError('violates check constraint "coupons_check"')).toBe(
      END_AFTER_START_ERROR,
    );
  });
});
