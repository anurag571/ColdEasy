import { useEffect, useState } from 'react';
import { cachedCouponPreview, resetCouponPreviewMemory, watchCouponPreview } from './couponPreview';
import { clearCoupon, readCoupon, saveCoupon } from './couponSession';

const GENERIC = "This code can't be used for this order";

export interface CouponLine {
  sku: string;
  quantity: number;
  unitPaise: number | null;
}

type SharedCoupon = {
  code: string;
  note: string;
  discountPaise: number;
  totalPaise: number | null;
};

const emptyCoupon: SharedCoupon = { code: '', note: '', discountPaise: 0, totalPaise: null };

let shared: SharedCoupon = emptyCoupon;
const listeners = new Set<(value: SharedCoupon) => void>();

function publish(next: SharedCoupon) {
  shared = next;
  listeners.forEach((listener) => listener(next));
}

export function resetCartCouponPreview(): void {
  shared = emptyCoupon;
  resetCouponPreviewMemory();
}

export function useCartCoupon(items: CouponLine[]) {
  const [offer, setOffer] = useState(shared);
  const [draft, setDraft] = useState('');
  const [open, setOpen] = useState(false);

  useEffect(() => {
    setOffer(shared);
    listeners.add(setOffer);
    return () => {
      listeners.delete(setOffer);
    };
  }, []);

  const sellable = items
    .filter((item) => item.unitPaise != null && item.quantity > 0)
    .map((item) => ({ sku: item.sku, qty: item.quantity }));
  const cartKey = sellable.map((item) => `${item.sku}:${item.qty}`).join('|');

  useEffect(() => {
    const saved = readCoupon();
    if (!saved || !cartKey) {
      if (shared.code || shared.note || shared.discountPaise || shared.totalPaise != null) {
        publish(emptyCoupon);
      }
      return;
    }
    return watchCouponPreview(sellable, saved, undefined, (result) => {
      if (readCoupon() !== saved) return;
      if (result.ok === false) {
        publish({ code: '', note: result.message, discountPaise: 0, totalPaise: null });
        return;
      }
      publish({
        code: saved,
        note: '',
        discountPaise: result.discount_paise,
        totalPaise: result.new_total_paise,
      });
    });
    // cartKey is the sellable cart. The effect reads the latest lines for that key.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cartKey]);

  async function apply(raw: string) {
    const next = raw.trim().toUpperCase();
    if (!/^[A-Z0-9]{4,20}$/.test(next) || sellable.length === 0) {
      publish({ ...shared, note: GENERIC });
      return;
    }
    const result = await cachedCouponPreview(sellable, next);
    if (result.ok === false) {
      publish({ ...shared, note: result.message });
      return;
    }
    saveCoupon(next);
    setDraft(next);
    setOpen(false);
    publish({
      code: next,
      note: '',
      discountPaise: result.discount_paise,
      totalPaise: result.new_total_paise,
    });
  }

  function remove() {
    clearCoupon();
    setDraft('');
    setOpen(false);
    publish(emptyCoupon);
  }

  return {
    code: offer.code,
    draft,
    setDraft,
    open,
    setOpen,
    note: offer.note,
    discountPaise: offer.discountPaise,
    totalPaise: offer.totalPaise,
    apply,
    remove,
  };
}
