import { describe, expect, it } from 'vitest';
import {
  CAMPAIGN_ERROR,
  CODE_FORMAT_ERROR,
  MIN_ORDER_ERROR,
  NINETY_DAYS_ERROR,
  PER_CUSTOMER_ERROR,
  USES_ERROR,
} from '../content/adminErrors';
import {
  CAP_ERROR,
  couponFieldErrors,
  couponFixSummary,
  DAYS_ERROR,
  FLAT_ERROR,
  PERCENT_ERROR,
  type CouponDraft,
} from './couponForm';

function draft(overrides: Partial<CouponDraft> = {}): CouponDraft {
  return {
    code: 'MANGO10',
    campaign: 'Mango launch',
    kind: 'percent',
    percent: '10',
    capRupees: '500',
    flatRupees: '100',
    uses: '100',
    days: '30',
    perCustomer: '1',
    minOrder: '0',
    ...overrides,
  };
}

describe('couponFieldErrors', () => {
  it('accepts a form that matches the coupon table', () => {
    expect(couponFieldErrors(draft())).toEqual({});
    expect(couponFieldErrors(draft({ kind: 'flat', flatRupees: '500' }))).toEqual({});
    expect(
      couponFieldErrors(draft({ percent: '1', capRupees: '1', uses: '1', days: '1' })),
    ).toEqual({});
    expect(
      couponFieldErrors(draft({ percent: '50', uses: '10000', days: '90', perCustomer: '100' })),
    ).toEqual({});
  });

  it('rejects an empty campaign, a short code, and a percent above 50', () => {
    const errors = couponFieldErrors(
      draft({ code: 'ab', campaign: ' ', percent: '60', capRupees: '0' }),
    );
    expect(errors.code).toBe(CODE_FORMAT_ERROR);
    expect(errors.campaign).toBe(CAMPAIGN_ERROR);
    expect(errors.percent).toBe(PERCENT_ERROR);
    expect(errors.cap).toBe(CAP_ERROR);
    expect(couponFixSummary(4)).toBe('Fix 4 fields above');
  });

  it('rejects a flat amount, uses, days, per customer, and minimum that break the table', () => {
    const errors = couponFieldErrors(
      draft({
        kind: 'flat',
        flatRupees: '0',
        uses: '10001',
        days: '91',
        perCustomer: '0',
        minOrder: '-1',
      }),
    );
    expect(errors.flat).toBe(FLAT_ERROR);
    expect(errors.uses).toBe(USES_ERROR);
    expect(errors.days).toBe(NINETY_DAYS_ERROR);
    expect(errors.perCustomer).toBe(PER_CUSTOMER_ERROR);
    expect(errors.minOrder).toBe(MIN_ORDER_ERROR);
    expect(errors.percent).toBeUndefined();
  });

  it('asks for 1 to 90 days when the day count is blank', () => {
    expect(couponFieldErrors(draft({ days: '' })).days).toBe(DAYS_ERROR);
    expect(couponFixSummary(1)).toBe('Fix 1 field above');
  });
});
