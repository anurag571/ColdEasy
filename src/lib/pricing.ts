/** Mirrors public.create_checkout_order. Amounts are paise, integers only. */
export interface ShippingSettings {
  shippingFlatPaise: number;
  freeShippingAbovePaise: number;
}

// TODO(client): flat ₹250 and free above ₹5,000 match shop_settings defaults, not a confirmed courier rate.
export const DEFAULT_SHIPPING: ShippingSettings = {
  shippingFlatPaise: 25000,
  freeShippingAbovePaise: 500000,
};

export interface Quote {
  subtotalPaise: number;
  shippingPaise: number;
  totalPaise: number;
}

export function quoteTotals(
  lines: { pricePaise: number; qty: number }[],
  settings: ShippingSettings = DEFAULT_SHIPPING,
): Quote {
  const subtotalPaise = lines.reduce((sum, line) => sum + line.pricePaise * line.qty, 0);
  const shippingPaise =
    subtotalPaise >= settings.freeShippingAbovePaise ? 0 : settings.shippingFlatPaise;
  return { subtotalPaise, shippingPaise, totalPaise: subtotalPaise + shippingPaise };
}

export function rupeesFromPaise(paise: number): number {
  return paise / 100;
}
