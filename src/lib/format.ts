const ist = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Kolkata',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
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
  draft: 'Draft',
  pending_approval: 'Pending approval',
  approved: 'Approved',
  sent: 'Sent',
  accepted: 'Accepted',
  ordered: 'Ordered',
  superseded: 'Superseded',
  lost: 'Lost',
  new: 'New',
  contacted: 'Contacted',
  qualified: 'Qualified',
  won: 'Won',
  spam: 'Spam',
  in_stock: 'In stock',
  low_stock: 'Low stock',
  sold_out: 'Sold out',
  coming_soon: 'Coming soon',
  enquire_only: 'Enquire only',
  open: 'Open',
  verifying_identity: 'Verifying identity',
  in_progress: 'In progress',
  done: 'Done',
  applicant: 'Applicant',
  onboarding: 'Onboarding',
  active: 'Active',
  suspended: 'Suspended',
  terminated: 'Terminated',
  paused: 'Paused',
  ended: 'Ended',
  reserved: 'Reserved',
  redeemed: 'Redeemed',
  released: 'Released',
  pending: 'Pending',
  sending: 'Sending',
  skipped: 'Skipped',
  throttled: 'Held',
  triggered: 'Triggered',
  not_due: 'Not due',
  queued: 'Queued',
  synced: 'Synced',
  retrying: 'Retrying',
  needs_attention: 'Needs attention',
};

function wordsFromCode(code: string): string {
  const spaced = code.replace(/_/g, ' ').trim();
  if (!spaced) return '';
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

export function orderLabel(code: string): string {
  if (!code) return '';
  return ORDER_LABELS[code] ?? wordsFromCode(code);
}

const CHANNEL_LABELS: Record<string, string> = {
  manual: 'Manual',
  web: 'Website',
  quote: 'Quotation',
};

export function channelLabel(code: string): string {
  return CHANNEL_LABELS[code] ?? orderLabel(code);
}

const LEAD_TYPE_LABELS: Record<string, string> = {
  signup: 'Sign up',
  product_enquiry: 'Product enquiry',
  bulk: 'Bulk',
  distributor: 'Distributor',
  partner: 'Partner',
  affiliate: 'Affiliate',
  contact: 'Contact',
  notify_me: 'Notify me',
  privacy: 'Privacy',
};

export function leadTypeLabel(code: string): string {
  return LEAD_TYPE_LABELS[code] ?? orderLabel(code);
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
