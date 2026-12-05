import { describe, expect, it } from 'vitest';
import { formatInrFromPaise, formatIst } from './format';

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
    expect(label.toLowerCase()).toContain('12:00');
    expect(label).not.toContain('18:30');
  });
});
