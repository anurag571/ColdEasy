import { describe, expect, it } from 'vitest';
import { packingSlipLines } from './PackingSlip';

describe('PackingSlip', () => {
  it('renders the ship-to address', () => {
    const lines = packingSlipLines({
      orderNo: 'CE-2026-000010',
      shipName: 'Meera Devi',
      shipLine1: '12 Station Road',
      city: 'Patna',
      state: 'Bihar',
      pin: '800001',
    });
    expect(lines).toContain('12 Station Road');
    expect(lines).toContain('Patna, Bihar 800001');
  });
});
