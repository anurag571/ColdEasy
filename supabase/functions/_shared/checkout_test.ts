import { assertEquals } from 'jsr:@std/assert';
import { checkoutSchema } from './checkoutSchema.ts';
import { scrubWebhookPayload, signForTest } from './razorpay.ts';

const paymentVector = {
  secret: 'test_secret',
  message: 'order_TEST|pay_TEST',
  hex: '86aeea1eb303d534b4d2499dbef6c63e650d83a66c55cf7905133b388cb6a695',
};

Deno.test('payment signature matches the known vector and rejects a tampered body', async () => {
  assertEquals(await signForTest(paymentVector.secret, paymentVector.message), paymentVector.hex);
  const tampered = await signForTest(paymentVector.secret, 'order_TEST|pay_OTHER');
  assertEquals(tampered === paymentVector.hex, false);
});

Deno.test('webhook scrub removes customer payment fields', () => {
  const scrubbed = scrubWebhookPayload({
    event: 'payment.captured',
    payload: {
      payment: {
        entity: {
          id: 'pay_1',
          amount: 100,
          status: 'captured',
          method: 'upi',
          email: 'a@b.c',
          contact: '+919999999999',
          vpa: 'a@upi',
          card: { last4: '1111' },
          bank: 'HDFC',
          wallet: 'paytm',
          notes: { name: 'Hidden' },
          error_code: null,
        },
      },
    },
  }) as { payload: { payment: { entity: Record<string, unknown> } } };
  const entity = scrubbed.payload.payment.entity;
  assertEquals(entity.id, 'pay_1');
  assertEquals(entity.amount, 100);
  assertEquals(entity.email, undefined);
  assertEquals(entity.contact, undefined);
  assertEquals(entity.vpa, undefined);
  assertEquals(entity.card, undefined);
  assertEquals(entity.bank, undefined);
  assertEquals(entity.notes, undefined);
});

Deno.test('checkout schema rejects an extra field and a bad pincode', () => {
  const base = {
    items: [{ sku: 'CE-BOX', qty: 1 }],
    contact: { name: 'Ada Lovelace', mobile: '9999900001' },
    address: { line1: '1 Road', city: 'Hyderabad', state: 'Telangana', pincode: '500001' },
    consent_order_updates: true,
  };
  assertEquals(checkoutSchema.safeParse(base).success, true);
  assertEquals(checkoutSchema.safeParse({ ...base, card: '4111' }).success, false);
  assertEquals(
    checkoutSchema.safeParse({ ...base, address: { ...base.address, pincode: '000000' } }).success,
    false,
  );
  assertEquals(checkoutSchema.safeParse({ ...base, items: [] }).success, false);
  assertEquals(checkoutSchema.safeParse({ ...base, coupon_code: 'social10' }).success, true);
  assertEquals(checkoutSchema.safeParse({ ...base, discount_paise: 100 }).success, false);
});
