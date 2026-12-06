const ist = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Kolkata',
  day: 'numeric',
  month: 'short',
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
});

const inrWhole = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

const inrPaise = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** Staff-facing clock. Always India time, even when the browser is elsewhere. */
export function formatIst(iso: string): string {
  return ist.format(new Date(iso));
}

/** Replace a raw hour count. A fresh order shows when it was created; an old one shows how long it has waited. */
export function orderWaitingLabel(createdAt: string, now = new Date()): string {
  const created = new Date(createdAt);
  if (Number.isNaN(created.getTime())) return '';
  const hours = (now.getTime() - created.getTime()) / 3_600_000;
  if (hours >= 48) {
    const days = Math.floor(hours / 24);
    return `waiting ${days} ${days === 1 ? 'day' : 'days'}`;
  }
  const clock = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Kolkata',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(created);
  const day = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    day: 'numeric',
    month: 'short',
  }).format(created);
  return `Created ${clock}, ${day}`;
}

/** One map for the codes staff see on an order: payment source, payment status, and order status. */
export const ORDER_LABELS: Record<string, string> = {
  bank_transfer: 'Bank transfer',
  upi_direct: 'UPI',
  cheque: 'Cheque',
  demand_draft: 'Demand draft',
  cash: 'Cash',
  razorpay: 'Razorpay',
  pending_verification: 'Pending verification',
  reported: 'Reported',
  verified: 'Verified',
  rejected: 'Rejected',
  authorized: 'Authorized',
  captured: 'Captured',
  failed: 'Failed',
  partially_refunded: 'Partially refunded',
  pending_payment: 'Pending payment',
  verifying: 'Verifying',
  payment_failed: 'Payment failed',
  part_paid: 'Part paid',
  paid: 'Paid',
  packed: 'Packed',
  dispatched: 'Dispatched',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
  refunded: 'Refunded',
  expired: 'Expired',
  requested: 'Requested',
  processing: 'Processing',
  recorded: 'Recorded',
};

export function orderLabel(code: string): string {
  if (!code) return '';
  return ORDER_LABELS[code] ?? code;
}

/** Timeline status change, for example "Pending payment -> Paid". */
export function statusChangeLabel(from: string, to: string): string {
  const left = orderLabel(from);
  const right = orderLabel(to);
  if (left && right) return `${left} -> ${right}`;
  return left || right;
}

/** Paise to rupees with Indian grouping, for example ₹1,00,000. */
export function formatInrFromPaise(paise: number): string {
  const rupees = paise / 100;
  const formatted = Number.isInteger(rupees) ? inrWhole.format(rupees) : inrPaise.format(rupees);
  return formatted.replace(/\u00a0/g, ' ').replace(/\u202f/g, ' ');
}
