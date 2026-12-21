import { describe, expect, it } from 'vitest';
import { amountInWords, gstSplit, inclFromExclPaise, paiseFromRupeeInput, rupeesInputFromPaise, taxablePaise } from './quoteMoney';

describe('quotation money', () => {
  it('matches the database taxable-value rounding', () => {
    expect(taxablePaise(11800, 1800)).toBe(10000);
    expect(taxablePaise(399000, 1800)).toBe(Math.round((399000 * 10000) / 11800));
    expect(inclFromExclPaise(10000, 1800)).toBe(11800);
    expect(taxablePaise(inclFromExclPaise(10000, 1800), 1800)).toBe(10000);
  });

  it('splits GST for Telangana and for every other state', () => {
    expect(gstSplit(1800, '36')).toEqual({ cgst: 900, sgst: 900, igst: 0 });
    expect(gstSplit(1801, '36')).toEqual({ cgst: 900, sgst: 901, igst: 0 });
    expect(gstSplit(1800, '10')).toEqual({ cgst: 0, sgst: 0, igst: 1800 });
  });

  it('shows quote line prices in rupees', () => {
    expect(rupeesInputFromPaise(1299000)).toBe('12990');
    expect(paiseFromRupeeInput('12990')).toBe(1299000);
    expect(paiseFromRupeeInput('12.50')).toBe(1250);
  });

  it('writes amounts in Indian words', () => {
    expect(amountInWords(0)).toBe('Zero rupees');
    expect(amountInWords(99)).toBe('Zero rupees and ninety-nine paise');
    expect(amountInWords(10000000)).toBe('One lakh rupees');
    expect(amountInWords(12345678900)).toBe(
      'Twelve crore thirty-four lakh fifty-six thousand seven hundred and eighty-nine rupees',
    );
  });
});
