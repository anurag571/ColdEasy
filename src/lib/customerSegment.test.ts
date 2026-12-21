import { describe, expect, it } from 'vitest';
import { customerSegmentLabel, suggestedSegmentFromPersona } from './customerSegment';

describe('customer segment', () => {
  it('uses plain labels and suggests a type from the website form', () => {
    expect(customerSegmentLabel('street_vendor')).toBe('Street vendor');
    expect(customerSegmentLabel(' street_vendor ')).toBe('Street vendor');
    expect(customerSegmentLabel('csr_ngo')).toBe('CSR / NGO');
    expect(customerSegmentLabel('not_a_type')).toBe('');
    expect(suggestedSegmentFromPersona('vendor')).toBe('street_vendor');
    expect(suggestedSegmentFromPersona('fpo')).toBe('fpo');
    expect(suggestedSegmentFromPersona('')).toBe('');
  });
});
