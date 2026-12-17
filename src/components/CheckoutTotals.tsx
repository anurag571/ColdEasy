import { formatInrFromPaise } from '../lib/format';

export function CheckoutTotals({
  subtotalPaise,
  discountPaise,
  code,
  shippingPaise,
  totalPaise,
  freeLabel,
}: {
  subtotalPaise: number;
  discountPaise: number;
  code?: string;
  shippingPaise: number;
  totalPaise: number;
  freeLabel: string;
}) {
  return (
    <div className="space-y-2 text-xs">
      <div className="flex justify-between gap-3">
        <span>Subtotal</span>
        <span className="font-bold text-ink">{formatInrFromPaise(subtotalPaise)}</span>
      </div>
      {discountPaise > 0 && code ? (
        <div className="flex justify-between gap-3 text-leaf">
          <span>Discount ({code})</span>
          <span className="font-bold">−{formatInrFromPaise(discountPaise)}</span>
        </div>
      ) : null}
      <div className="flex justify-between gap-3">
        <span>Shipping</span>
        <span className="font-bold text-leaf">{shippingPaise === 0 ? freeLabel : formatInrFromPaise(shippingPaise)}</span>
      </div>
      <div className="flex justify-between gap-3 border-t border-ink/10 pt-2 text-sm">
        <span className="font-heading font-bold text-ink">Total</span>
        <span className="font-heading font-extrabold text-ink">{formatInrFromPaise(totalPaise)}</span>
      </div>
    </div>
  );
}
