import { describe, expect, it } from 'vitest';
import { campaignLink, couponNeedsOwner } from './campaignLink';

describe('campaign link', () => {
  it('builds a home link with the code and social tags', () => {
    expect(
      campaignLink({ code: 'social10', page: 'home', source: 'instagram', campaign: 'test' }),
    ).toBe('https://coldeasy.in/?coupon=SOCIAL10&utm_source=instagram&utm_medium=social&utm_campaign=test');
  });

  it('builds a product link', () => {
    expect(
      campaignLink({ code: 'SOCIAL10', page: 'cold-box', source: 'whatsapp', campaign: 'diwali' }),
    ).toBe('https://coldeasy.in/cold-box?coupon=SOCIAL10&utm_source=whatsapp&utm_medium=social&utm_campaign=diwali');
  });

  it('asks the owner for a discount above the marketing band', () => {
    expect(couponNeedsOwner({ kind: 'percent', percent: 20, flatRupees: 0, maxRedemptions: 100 })).toBe(true);
    expect(couponNeedsOwner({ kind: 'percent', percent: 10, flatRupees: 0, maxRedemptions: 100 })).toBe(false);
    expect(couponNeedsOwner({ kind: 'flat', percent: 0, flatRupees: 2001, maxRedemptions: 10 })).toBe(true);
    expect(couponNeedsOwner({ kind: 'percent', percent: 10, flatRupees: 0, maxRedemptions: 501 })).toBe(true);
  });
});
