const COUPON_KEY = 'ce_coupon';

function codeFromLocation(): string {
  const search = new URLSearchParams(window.location.search);
  const hashQuery = window.location.hash.split('?')[1] ?? '';
  const hash = new URLSearchParams(hashQuery);
  return (search.get('coupon') || hash.get('coupon') || '').trim().toUpperCase();
}

export function rememberCoupon(): void {
  saveCoupon(codeFromLocation());
}

export function saveCoupon(code: string): void {
  const clean = code.trim().toUpperCase();
  if (!/^[A-Z0-9]{4,20}$/.test(clean)) return;
  try {
    sessionStorage.setItem(COUPON_KEY, clean);
  } catch {
    // Private mode can refuse sessionStorage.
  }
}

export function readCoupon(): string {
  try {
    return sessionStorage.getItem(COUPON_KEY) ?? '';
  } catch {
    return '';
  }
}

export function clearCoupon(): void {
  try {
    sessionStorage.removeItem(COUPON_KEY);
  } catch {
    // Private mode can refuse sessionStorage.
  }
}
