/** @vitest-environment jsdom */
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearCoupon, readCoupon } from '../lib/couponSession';

const previewCoupon = vi.hoisted(() => vi.fn());

vi.mock('../lib/checkoutClient', () => ({
  previewCoupon,
  startCheckout: vi.fn(),
  verifyCheckout: vi.fn(),
  loadRazorpay: vi.fn(),
}));

vi.mock('../context/CartContext', () => ({
  useCart: () => ({
    items: [
      {
        sku: 'CE-BOX',
        quantity: 1,
        unitPaise: 399000,
        label: 'ColdEasy Box',
        product: { id: 'coldeasy-box', name: 'ColdEasy Box', slug: 'coldeasy-box', price: 3990 },
      },
    ],
    subtotal: 3990,
    subtotalPaise: 399000,
    totalItems: 1,
    clearCart: vi.fn(),
    removeSkus: vi.fn(),
    setShownPrices: vi.fn(),
    droppedNotice: false,
  }),
}));

import { LanguageProvider } from '../context/LanguageContext';
import { ThemeProvider } from '../context/ThemeContext';
import { CheckoutPage } from './CheckoutPage';

describe('checkout reads the cart coupon', () => {
  beforeEach(() => {
    sessionStorage.clear();
    previewCoupon.mockResolvedValue({ ok: true, discount_paise: 39900, new_total_paise: 384100 });
  });

  afterEach(() => {
    cleanup();
    clearCoupon();
  });

  it('loads the code saved by the cart', async () => {
    sessionStorage.setItem('ce_coupon', 'DIWALI10');
    render(
      <ThemeProvider>
        <LanguageProvider>
          <CheckoutPage />
        </LanguageProvider>
      </ThemeProvider>,
    );
    expect(await screen.findByText('Discount (DIWALI10)')).toBeTruthy();
    await waitFor(() => expect(readCoupon()).toBe('DIWALI10'));
    expect(previewCoupon).toHaveBeenCalledWith([{ sku: 'CE-BOX', qty: 1 }], 'DIWALI10', undefined);
  });

  it('shows no discount after the cart removes the code', async () => {
    render(
      <ThemeProvider>
        <LanguageProvider>
          <CheckoutPage />
        </LanguageProvider>
      </ThemeProvider>,
    );
    await waitFor(() => expect(previewCoupon).not.toHaveBeenCalled());
    expect(screen.queryByText(/Discount \(/)).toBeNull();
    expect(readCoupon()).toBe('');
  });
});
