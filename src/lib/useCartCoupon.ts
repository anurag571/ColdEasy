import { useEffect, useState } from 'react';
import { previewCoupon } from './checkoutClient';
import { clearCoupon, readCoupon, saveCoupon } from './couponSession';

const GENERIC = "This code can't be used for this order";

export interface CouponLine {
  sku: string;
  quantity: number;
  unitPaise: number | null;
}

export function useCartCoupon(items: CouponLine[]) {
  const [code, setCode] = useState('');
  const [draft, setDraft] = useState('');
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState('');
  const [discountPaise, setDiscountPaise] = useState(0);
  const [totalPaise, setTotalPaise] = useState<number | null>(null);

  const sellable = items
    .filter((item) => item.unitPaise != null && item.quantity > 0)
    .map((item) => ({ sku: item.sku, qty: item.quantity }));
  const cartKey = sellable.map((item) => `${item.sku}:${item.qty}`).join('|');

  useEffect(() => {
    const saved = readCoupon();
    if (!saved || !cartKey) {
      setCode('');
      setDiscountPaise(0);
      setTotalPaise(null);
      return;
    }
    let cancel = false;
    void previewCoupon(sellable, saved).then((result) => {
      if (cancel) return;
      if (result.ok === false) {
        setCode('');
        setDiscountPaise(0);
        setTotalPaise(null);
        setNote(result.message);
        return;
      }
      setCode(saved);
      setDiscountPaise(result.discount_paise);
      setTotalPaise(result.new_total_paise);
      setNote('');
    });
    return () => {
      cancel = true;
    };
    // cartKey is the sellable cart. The effect reads the latest lines for that key.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cartKey]);

  async function apply(raw: string) {
    const next = raw.trim().toUpperCase();
    if (!/^[A-Z0-9]{4,20}$/.test(next) || sellable.length === 0) {
      setNote(GENERIC);
      return;
    }
    const result = await previewCoupon(sellable, next);
    if (result.ok === false) {
      setNote(result.message);
      return;
    }
    saveCoupon(next);
    setCode(next);
    setDraft(next);
    setDiscountPaise(result.discount_paise);
    setTotalPaise(result.new_total_paise);
    setNote('');
    setOpen(false);
  }

  function remove() {
    clearCoupon();
    setCode('');
    setDraft('');
    setDiscountPaise(0);
    setTotalPaise(null);
    setNote('');
    setOpen(false);
  }

  return { code, draft, setDraft, open, setOpen, note, discountPaise, totalPaise, apply, remove };
}
