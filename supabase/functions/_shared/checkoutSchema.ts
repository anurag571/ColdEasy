import { z } from 'zod';

export const checkoutSchema = z
  .object({
    items: z
      .array(
        z
          .object({
            sku: z.string().regex(/^[A-Z0-9-]+$/),
            qty: z.number().int().min(1).max(20),
            shown_paise: z.number().int().positive().optional(),
          })
          .strict(),
      )
      .min(1)
      .max(10),
    contact: z
      .object({
        name: z.string().trim().min(2).max(80),
        mobile: z.string().min(10).max(16),
        email: z.string().trim().max(120).optional(),
      })
      .strict(),
    address: z
      .object({
        line1: z.string().trim().min(3).max(200),
        line2: z.string().trim().max(200).optional(),
        landmark: z.string().trim().max(120).optional(),
        city: z.string().trim().min(2).max(80),
        state: z.string().trim().min(2).max(80),
        pincode: z.string().regex(/^[1-9][0-9]{5}$/),
      })
      .strict(),
    gstin: z
      .string()
      .regex(/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/)
      .optional(),
    consent_order_updates: z.literal(true),
    utm: z.record(z.string(), z.string().max(100)).optional(),
    turnstile_token: z.string().optional(),
    website: z.string().optional(),
    coupon_code: z.string().regex(/^[A-Za-z0-9]{4,20}$/).optional(),
  })
  .strict();

export const couponPreviewSchema = z
  .object({
    action: z.literal('coupon_preview'),
    items: z
      .array(
        z
          .object({
            sku: z.string().regex(/^[A-Z0-9-]+$/),
            qty: z.number().int().min(1).max(20),
          })
          .strict(),
      )
      .min(1)
      .max(10),
    coupon_code: z.string().regex(/^[A-Za-z0-9]{4,20}$/),
    mobile: z.string().min(10).max(16).optional(),
  })
  .strict();

export const verifySchema = z
  .object({
    order_token: z.string().min(32),
    razorpay_order_id: z.string().min(4),
    razorpay_payment_id: z.string().min(4),
    razorpay_signature: z.string().min(8),
  })
  .strict();

export const orderStatusSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('view'), token: z.string().min(32) }).strict(),
  z
    .object({
      action: z.literal('find'),
      order_no: z.string().min(4).max(40),
      mobile: z.string().min(10).max(16),
      turnstile_token: z.string().optional(),
    })
    .strict(),
]);
