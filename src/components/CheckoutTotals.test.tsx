/** @vitest-environment jsdom */
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { CheckoutTotals } from './CheckoutTotals';
import { formatInrFromPaise } from '../lib/format';

describe('checkout summary', () => {
  it('shows the code on the discount line', () => {
    render(
      <CheckoutTotals
        subtotalPaise={150000}
        discountPaise={15000}
        code="SOCIAL10"
        shippingPaise={25000}
        totalPaise={160000}
        freeLabel="Free"
      />,
    );
    expect(screen.getByText('Subtotal')).toBeTruthy();
    expect(screen.getByText('Discount (SOCIAL10)')).toBeTruthy();
    expect(screen.getByText('Shipping')).toBeTruthy();
    expect(screen.getByText('Total')).toBeTruthy();
    expect(screen.getByText(`−${formatInrFromPaise(15000)}`)).toBeTruthy();
  });
});
