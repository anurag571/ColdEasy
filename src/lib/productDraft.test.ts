import { describe, expect, it } from 'vitest';
import { hsnProblem, publishGaps, slugFromName, slugProblem } from './productDraft';

describe('slugFromName', () => {
  it('turns spaces and symbols into hyphens and drops Hindi letters', () => {
    expect(slugFromName('Cold Easy!! Box')).toBe('cold-easy-box');
    expect(slugFromName('टेस्ट Crate 2')).toBe('crate-2');
    expect(slugProblem('cart')).toBe('That link is reserved.');
    expect(slugProblem('test-crate')).toBeNull();
  });
});

describe('hsnProblem', () => {
  it('accepts 4 to 8 digits', () => {
    expect(hsnProblem('8418')).toBeNull();
    expect(hsnProblem('84186990')).toBeNull();
    expect(hsnProblem('841')).toMatch(/4 to 8/);
    expect(hsnProblem('84ab')).toMatch(/4 to 8/);
  });
});

describe('publishGaps', () => {
  it('asks for GST and HSN on a buyable variant and allows coming soon without a price', () => {
    const missing = publishGaps({
      shortDescription: 'Keeps produce cool.',
      photos: [{ role: 'main', alt: 'Front of the crate', variantId: null }],
      variants: [{ sku: 'CE-CRATE', status: 'in_stock', pricePaise: 100000, mrpPaise: 120000, gstRateBps: null, hsnCode: null, archived: false }],
    });
    expect(missing.find((item) => item.id === 'buyable')?.ok).toBe(false);
    const ready = publishGaps({
      shortDescription: 'Keeps produce cool.',
      photos: [{ role: 'main', alt: 'Front of the crate', variantId: null }],
      variants: [{ sku: 'CE-SOON', status: 'coming_soon', pricePaise: null, mrpPaise: null, gstRateBps: null, hsnCode: null, archived: false }],
    });
    expect(ready.every((item) => item.ok)).toBe(true);
  });
});
