import { describe, expect, it } from 'vitest';
import { quoteTotals } from './pricing';

describe('quoteTotals', () => {
  it('charges flat shipping below the free threshold and nothing above it', () => {
    expect(quoteTotals([{ pricePaise: 399000, qty: 1 }])).toEqual({
      subtotalPaise: 399000,
      shippingPaise: 25000,
      totalPaise: 424000,
    });
    expect(quoteTotals([{ pricePaise: 250000, qty: 2 }])).toEqual({
      subtotalPaise: 500000,
      shippingPaise: 0,
      totalPaise: 500000,
    });
  });
});
