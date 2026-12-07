import { describe, expect, it } from 'vitest';
import { dealerPricePaise } from './dealerPrice';

describe('dealer price', () => {
  it('takes 12% off and rounds to the rupee', () => {
    const result = dealerPricePaise({ cataloguePaise: 399000, discountBps: 1200, sku: 'CE-BOX' });
    expect(result).toEqual({ pricePaise: 351100 });
  });

  it('lets an override win', () => {
    const result = dealerPricePaise({ cataloguePaise: 399000, discountBps: 1200, overridePaise: 360000, sku: 'CE-BOX' });
    expect(result).toEqual({ pricePaise: 360000 });
  });

  it('names the variant when the price is below the floor or above MRP', () => {
    expect(dealerPricePaise({ cataloguePaise: 399000, discountBps: 2000, floorPaise: 350000, sku: 'CE-BOX' })).toEqual({
      error: 'Dealer price for CE-BOX is below the floor',
    });
    expect(dealerPricePaise({ cataloguePaise: 399000, discountBps: 0, mrpPaise: 390000, sku: 'CE-BOX' })).toEqual({
      error: 'Dealer price for CE-BOX is above MRP',
    });
  });
});
