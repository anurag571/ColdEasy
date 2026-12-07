import { describe, expect, it } from 'vitest';
import { gstinChecksumOk, indianMobileE164 } from './gstin';

describe('GSTIN checksum', () => {
  it('accepts a Telangana GSTIN and rejects a bad check digit', () => {
    expect(gstinChecksumOk('36AAPFU0939F1ZW')).toBe(true);
    expect(gstinChecksumOk('36aapfu0939f1zw')).toBe(true);
    expect(gstinChecksumOk('36AAPFU0939F1ZV')).toBe(false);
    expect(gstinChecksumOk('')).toBe(false);
  });

  it('turns a 10-digit mobile into +91', () => {
    expect(indianMobileE164('9811130011')).toBe('+919811130011');
    expect(indianMobileE164('+91 98111 30011')).toBe('+919811130011');
    expect(indianMobileE164('12345')).toBeNull();
  });
});
