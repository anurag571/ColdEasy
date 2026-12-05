import { constantTimeEqual } from './http.ts';

const TIMEOUT_MS = 10_000;

function authHeader(): string {
  const id = Deno.env.get('RAZORPAY_KEY_ID') ?? '';
  const secret = Deno.env.get('RAZORPAY_KEY_SECRET') ?? '';
  return `Basic ${btoa(`${id}:${secret}`)}`;
}

async function razorpay(path: string, init: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    return await fetch(`https://api.razorpay.com/v1${path}`, {
      ...init,
      signal: controller.signal,
      headers: {
        authorization: authHeader(),
        'content-type': 'application/json',
        ...(init.headers ?? {}),
      },
    });
  } finally {
    clearTimeout(timer);
  }
}

export async function createOrder(amountPaise: number, receipt: string): Promise<{ id: string } | null> {
  const response = await razorpay('/orders', {
    method: 'POST',
    body: JSON.stringify({
      amount: amountPaise,
      currency: 'INR',
      receipt,
      notes: { order_no: receipt },
    }),
  });
  if (!response.ok) {
    await response.body?.cancel().catch(() => undefined);
    return null;
  }
  const body = (await response.json()) as { id?: string };
  return body.id ? { id: body.id } : null;
}

export async function fetchOrderPayments(razorpayOrderId: string): Promise<
  { id: string; amount: number; status: string; method?: string }[]
> {
  const response = await razorpay(`/orders/${razorpayOrderId}/payments`, { method: 'GET' });
  if (!response.ok) {
    await response.body?.cancel().catch(() => undefined);
    return [];
  }
  const body = (await response.json()) as { items?: { id: string; amount: number; status: string; method?: string }[] };
  return body.items ?? [];
}

async function hmacHex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const signature = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(message));
  return [...new Uint8Array(signature)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

export async function verifyPaymentSignature(orderId: string, paymentId: string, signature: string): Promise<boolean> {
  const secret = Deno.env.get('RAZORPAY_KEY_SECRET') ?? '';
  const expected = await hmacHex(secret, `${orderId}|${paymentId}`);
  return constantTimeEqual(expected, signature);
}

export async function verifyWebhookSignature(rawBody: string, header: string | null): Promise<boolean> {
  const secret = Deno.env.get('RAZORPAY_WEBHOOK_SECRET') ?? '';
  if (!header || !secret) return false;
  const expected = await hmacHex(secret, rawBody);
  return constantTimeEqual(expected, header);
}

export function scrubWebhookPayload(payload: unknown): unknown {
  if (!payload || typeof payload !== 'object') return payload;
  const copy = structuredClone(payload) as { payload?: { payment?: { entity?: Record<string, unknown> } } };
  const entity = copy.payload?.payment?.entity;
  if (entity) {
    for (const key of ['email', 'contact', 'vpa', 'card', 'bank', 'wallet', 'notes']) delete entity[key];
  }
  return copy;
}

export async function signForTest(secret: string, message: string): Promise<string> {
  return hmacHex(secret, message);
}
