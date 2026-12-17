/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { formatInrFromPaise } from '../lib/format';
import { clearCoupon, readCoupon } from '../lib/couponSession';
import { resetCartCouponPreview } from '../lib/useCartCoupon';

const previewCoupon = vi.hoisted(() => vi.fn());

vi.mock('../lib/checkoutClient', () => ({
  previewCoupon,
}));

vi.mock('../context/CartContext', () => ({
  useCart: () => ({
    items: [
      {
        sku: 'CE-BOX',
        quantity: 1,
        unitPaise: 399000,
        label: 'ColdEasy Box',
        product: {
          id: 'coldeasy-box',
          name: 'ColdEasy Box',
          slug: 'coldeasy-box',
          price: 3990,
          images: { main: { url: '', label: '', sublabel: '' } },
        },
      },
    ],
    updateQuantity: vi.fn(),
    removeFromCart: vi.fn(),
    subtotal: 3990,
    subtotalPaise: 399000,
    totalItems: 1,
    droppedNotice: false,
    isCartOpen: true,
    setIsCartOpen: vi.fn(),
  }),
}));

import { LanguageProvider } from '../context/LanguageContext';
import { CartDrawer } from '../components/CartDrawer';
import { CartPage } from './CartPage';

function saved(code: string) {
  sessionStorage.setItem('ce_coupon', code);
}

describe('cart coupon', () => {
  beforeEach(() => {
    sessionStorage.clear();
    resetCartCouponPreview();
    previewCoupon.mockClear();
    previewCoupon.mockImplementation(async (_items: unknown, code: string) => {
      if (code === 'NOPE12')
        return { ok: false, message: "This code can't be used for this order" };
      if (code === 'FLAT500') return { ok: true, discount_paise: 50000, new_total_paise: 374000 };
      return { ok: true, discount_paise: 39900, new_total_paise: 384100 };
    });
  });

  afterEach(() => cleanup());

  it('shows the saved discount and Remove clears it for checkout', async () => {
    saved('DIWALI10');
    render(
      <LanguageProvider>
        <CartPage />
      </LanguageProvider>,
    );
    expect(await screen.findByText(/DIWALI10 applied, you save/)).toBeTruthy();
    expect(screen.getByText(/confirmed at checkout/)).toBeTruthy();
    expect(screen.getByText(`−${formatInrFromPaise(39900)}`)).toBeTruthy();
    expect(screen.getByText(formatInrFromPaise(384100))).toBeTruthy();
    expect(previewCoupon).toHaveBeenCalledWith([{ sku: 'CE-BOX', qty: 1 }], 'DIWALI10', undefined);

    fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
    expect(readCoupon()).toBe('');
    expect(screen.queryByText(/DIWALI10 applied/)).toBeNull();
    clearCoupon();
  });

  it('applies a typed code into the same session key', async () => {
    render(
      <LanguageProvider>
        <CartPage />
      </LanguageProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Have a code?' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Coupon code' }), {
      target: { value: 'flat500' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }));
    expect(await screen.findByText(/FLAT500 applied, you save/)).toBeTruthy();
    expect(readCoupon()).toBe('FLAT500');
  });

  it('shows the generic message for a code the server refuses', async () => {
    render(
      <LanguageProvider>
        <CartPage />
      </LanguageProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Have a code?' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Coupon code' }), {
      target: { value: 'NOPE12' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }));
    expect(await screen.findByText("This code can't be used for this order")).toBeTruthy();
    expect(readCoupon()).toBe('');
  });

  it('shows the same discount in the cart drawer', async () => {
    saved('DIWALI10');
    render(
      <LanguageProvider>
        <CartDrawer />
      </LanguageProvider>,
    );
    expect(await screen.findByText(/DIWALI10 applied, you save/)).toBeTruthy();
    expect(screen.getByText(formatInrFromPaise(384100))).toBeTruthy();
  });

  it('asks once when the cart page and the drawer are both open', async () => {
    saved('DIWALI10');
    render(
      <LanguageProvider>
        <>
          <CartPage />
          <CartDrawer />
        </>
      </LanguageProvider>,
    );
    await waitFor(() => {
      expect(screen.getAllByText(/DIWALI10 applied, you save/)).toHaveLength(2);
    });
    expect(previewCoupon).toHaveBeenCalledTimes(1);

    cleanup();
    render(
      <LanguageProvider>
        <>
          <CartPage />
          <CartDrawer />
        </>
      </LanguageProvider>,
    );
    await waitFor(() => {
      expect(screen.getAllByText(/DIWALI10 applied, you save/)).toHaveLength(2);
    });
    expect(previewCoupon).toHaveBeenCalledTimes(1);
  });
});
