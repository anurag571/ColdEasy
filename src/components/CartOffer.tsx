import { formatInrFromPaise } from '../lib/format';
import { useCartCoupon, type CouponLine } from '../lib/useCartCoupon';

export function CartOffer({
  items,
  subtotalPaise,
}: {
  items: CouponLine[];
  subtotalPaise: number;
}) {
  const offer = useCartCoupon(items);
  const shippingPaise =
    offer.totalPaise == null ? null : offer.totalPaise - (subtotalPaise - offer.discountPaise);
  const totalPaise = offer.totalPaise ?? subtotalPaise;

  return (
    <div className="space-y-3 text-sm font-body">
      <div className="flex items-center justify-between text-ink-60">
        <span>Subtotal</span>
        <span className="font-heading font-bold text-ink">{formatInrFromPaise(subtotalPaise)}</span>
      </div>

      {offer.code ? (
        <p className="text-leaf">
          {offer.code} applied, you save {formatInrFromPaise(offer.discountPaise)} (confirmed at
          checkout).{' '}
          <button type="button" className="underline" onClick={offer.remove}>
            Remove
          </button>
        </p>
      ) : null}

      {offer.discountPaise > 0 ? (
        <div className="flex items-center justify-between text-leaf">
          <span>Discount</span>
          <span className="font-heading font-bold">−{formatInrFromPaise(offer.discountPaise)}</span>
        </div>
      ) : null}

      <div className="flex items-center justify-between text-ink-60">
        <span>Shipping</span>
        <span className="text-xs text-ink-60">
          {shippingPaise == null
            ? 'Calculated at checkout'
            : shippingPaise === 0
              ? 'Free'
              : formatInrFromPaise(shippingPaise)}
        </span>
      </div>

      <div className="flex items-center justify-between border-t border-ink/10 pt-3">
        <span className="font-heading font-bold text-base text-ink">Total</span>
        <span className="font-heading font-extrabold text-2xl text-ink">
          {formatInrFromPaise(totalPaise)}
        </span>
      </div>

      {offer.code ? null : (
        <div className="scroll-mb-48">
          <button
            type="button"
            className="underline text-ink"
            onClick={() => offer.setOpen((open) => !open)}
          >
            Have a code?
          </button>
          {offer.open ? (
            <form
              className="mt-2 flex gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                void offer.apply(offer.draft);
              }}
            >
              <input
                className="min-h-[44px] w-full rounded-xl border border-ink/15 px-3"
                value={offer.draft}
                onChange={(event) => offer.setDraft(event.target.value.toUpperCase())}
                aria-label="Coupon code"
                autoComplete="off"
              />
              <button
                type="submit"
                className="min-h-[44px] shrink-0 rounded-full bg-leaf px-4 text-white"
              >
                Apply
              </button>
            </form>
          ) : null}
        </div>
      )}
      {offer.note ? <p className="text-chilli">{offer.note}</p> : null}
    </div>
  );
}
