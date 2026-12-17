import { previewCoupon } from './checkoutClient';

export const COUPON_PREVIEW_DEBOUNCE_MS = 400;

export type CouponPreviewResult = Awaited<ReturnType<typeof previewCoupon>>;

type PreviewLine = { sku: string; qty: number };
type Listener = (result: CouponPreviewResult) => void;

type Waiter = {
  timer: ReturnType<typeof setTimeout>;
  listeners: Set<Listener>;
};

const memory = new Map<string, CouponPreviewResult>();
const inflight = new Map<string, Promise<CouponPreviewResult>>();
const waits = new Map<string, Waiter>();

function previewKey(items: PreviewLine[], code: string, mobile?: string): string {
  const cart = items.map((item) => `${item.sku}:${item.qty}`).join('|');
  return `${cart}\n${code}\n${mobile ?? ''}`;
}

/** Drop the in-memory preview cache. Tests use this between cases. */
export function resetCouponPreviewMemory(): void {
  for (const waiter of waits.values()) clearTimeout(waiter.timer);
  waits.clear();
  memory.clear();
  inflight.clear();
}

/** One network preview per cart, code, and mobile for this page session. */
export function cachedCouponPreview(
  items: PreviewLine[],
  code: string,
  mobile?: string,
): Promise<CouponPreviewResult> {
  const key = previewKey(items, code, mobile);
  const saved = memory.get(key);
  if (saved) return Promise.resolve(saved);
  const pending = inflight.get(key);
  if (pending) return pending;
  const request = previewCoupon(items, code, mobile)
    .then((result) => {
      memory.set(key, result);
      return result;
    })
    .finally(() => {
      if (inflight.get(key) === request) inflight.delete(key);
    });
  inflight.set(key, request);
  return request;
}

/**
 * Debounce a preview and share it with every subscriber of the same cart, code, and mobile.
 * The cart page and the drawer therefore make one request.
 */
export function watchCouponPreview(
  items: PreviewLine[],
  code: string,
  mobile: string | undefined,
  onResult: Listener,
): () => void {
  const key = previewKey(items, code, mobile);
  const saved = memory.get(key);
  if (saved) {
    onResult(saved);
    return () => {};
  }
  const pending = inflight.get(key);
  if (pending) {
    let active = true;
    void pending.then((result) => {
      if (active) onResult(result);
    });
    return () => {
      active = false;
    };
  }

  let waiter = waits.get(key);
  if (!waiter) {
    const listeners = new Set<Listener>();
    const timer = setTimeout(() => {
      waits.delete(key);
      if (listeners.size === 0) return;
      void cachedCouponPreview(items, code, mobile).then((result) => {
        listeners.forEach((listener) => listener(result));
      });
    }, COUPON_PREVIEW_DEBOUNCE_MS);
    waiter = { timer, listeners };
    waits.set(key, waiter);
  }
  const activeWaiter = waiter;
  activeWaiter.listeners.add(onResult);
  return () => {
    activeWaiter.listeners.delete(onResult);
    if (waits.get(key) === activeWaiter && activeWaiter.listeners.size === 0) {
      clearTimeout(activeWaiter.timer);
      waits.delete(key);
    }
  };
}
