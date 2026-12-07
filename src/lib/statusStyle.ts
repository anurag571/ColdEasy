import { orderLabel } from './format';

/** Visual tone only. The words staff read still come from format.ts. */
export type StatusTone = 'marigold' | 'olive' | 'leaf' | 'sky' | 'leaf-solid' | 'grey' | 'chilli';

const TONE: Record<string, StatusTone> = {
  pending_payment: 'marigold',
  verifying: 'marigold',
  part_paid: 'olive',
  paid: 'leaf',
  packed: 'sky',
  dispatched: 'sky',
  delivered: 'leaf-solid',
  cancelled: 'grey',
  refunded: 'grey',
  expired: 'grey',
  payment_failed: 'chilli',
  pending_verification: 'marigold',
  reported: 'marigold',
  verified: 'leaf',
  rejected: 'chilli',
  authorized: 'sky',
  captured: 'leaf',
  failed: 'chilli',
  partially_refunded: 'grey',
  requested: 'marigold',
  processing: 'sky',
  recorded: 'leaf',
  draft: 'grey',
  pending_approval: 'marigold',
  approved: 'leaf',
  sent: 'sky',
  accepted: 'leaf',
  ordered: 'leaf-solid',
  superseded: 'grey',
  lost: 'grey',
  new: 'sky',
  contacted: 'olive',
  qualified: 'leaf',
  won: 'leaf-solid',
  spam: 'grey',
  in_stock: 'leaf',
  low_stock: 'marigold',
  sold_out: 'chilli',
  coming_soon: 'sky',
  enquire_only: 'olive',
  applicant: 'sky',
  onboarding: 'olive',
  active: 'leaf',
  suspended: 'marigold',
  terminated: 'grey',
};

export function statusTone(code: string): StatusTone {
  return TONE[code] ?? 'grey';
}

export function statusLabel(code: string): string {
  return orderLabel(code);
}

export const STATUS_TONE_CLASS: Record<StatusTone, string> = {
  marigold: 'border-marigold bg-marigold-light text-ink',
  olive: 'border-olive bg-olive/20 text-ink',
  leaf: 'border-leaf bg-leaf-light text-ink',
  sky: 'border-sky bg-sky-light text-ink',
  'leaf-solid': 'border-leaf bg-leaf text-white',
  grey: 'border-ink/15 bg-sand text-ink-60',
  chilli: 'border-chilli bg-chilli-light text-ink',
};
