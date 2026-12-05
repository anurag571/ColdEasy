export interface CheckoutPayload {
  items: { sku: string; qty: number; shown_paise?: number }[];
  contact: { name: string; mobile: string; email?: string };
  address: {
    line1: string;
    line2?: string;
    landmark?: string;
    city: string;
    state: string;
    pincode: string;
  };
  gstin?: string;
  consent_order_updates: true;
  turnstile_token?: string;
  website?: string;
}

export interface CheckoutReady {
  order_no: string;
  order_token: string;
  razorpay_order_id: string;
  key_id: string;
  amount_paise: number;
  expires_at?: string;
  prefill: { name: string; contact: string };
}

export type CheckoutResult =
  | { ok: true; order: CheckoutReady }
  | {
      ok: false;
      status: number;
      error: string;
      skus?: string[];
      prices?: { sku: string; price_paise: number }[];
    };

async function postFunction(name: string, body: unknown): Promise<{ status: number; data: Record<string, unknown> }> {
  const base = import.meta.env.VITE_SUPABASE_URL as string | undefined;
  const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;
  if (!base || !key) return { status: 503, data: { error: 'not_configured' } };
  try {
    const response = await fetch(`${base.replace(/\/$/, '')}/functions/v1/${name}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', apikey: key },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(12_000),
    });
    const data = (await response.json().catch(() => ({}))) as Record<string, unknown>;
    return { status: response.status, data };
  } catch {
    return { status: 0, data: { error: 'network' } };
  }
}

export async function startCheckout(body: CheckoutPayload): Promise<CheckoutResult> {
  const { status, data } = await postFunction('checkout', body);
  if (status === 200 && typeof data.order_token === 'string' && typeof data.razorpay_order_id === 'string') {
    return { ok: true, order: data as unknown as CheckoutReady };
  }
  return {
    ok: false,
    status,
    error: typeof data.error === 'string' ? data.error : 'server',
    skus: Array.isArray(data.skus) ? (data.skus as string[]) : undefined,
    prices: Array.isArray(data.prices) ? (data.prices as { sku: string; price_paise: number }[]) : undefined,
  };
}

export async function verifyCheckout(body: {
  order_token: string;
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}): Promise<{ ok: true; next: string } | { ok: false; error: string }> {
  const { status, data } = await postFunction('checkout-verify', body);
  if (status === 200 && typeof data.next === 'string') return { ok: true, next: data.next };
  return { ok: false, error: typeof data.error === 'string' ? data.error : 'server' };
}

export async function viewOrder(token: string): Promise<Record<string, unknown> | null> {
  const { status, data } = await postFunction('order-status', { action: 'view', token });
  if (status !== 200) return null;
  return data;
}

export async function findOrder(
  orderNo: string,
  mobile: string,
  turnstileToken?: string,
): Promise<{ token?: string; error?: string }> {
  const { status, data } = await postFunction('order-status', {
    action: 'find',
    order_no: orderNo,
    mobile,
    turnstile_token: turnstileToken,
  });
  if (status === 200 && typeof data.token === 'string') return { token: data.token };
  return { error: typeof data.error === 'string' ? data.error : 'not_found' };
}

let razorpayLoader: Promise<void> | null = null;

export function loadRazorpay(): Promise<void> {
  if (window.Razorpay) return Promise.resolve();
  if (!razorpayLoader) {
    razorpayLoader = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://checkout.razorpay.com/v1/checkout.js';
      script.onload = () => resolve();
      script.onerror = () => reject(new Error('razorpay'));
      document.body.appendChild(script);
    });
  }
  return razorpayLoader;
}

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => { open: () => void };
  }
}
