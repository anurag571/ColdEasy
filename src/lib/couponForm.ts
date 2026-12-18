import {
  CAMPAIGN_ERROR,
  CODE_FORMAT_ERROR,
  END_AFTER_START_ERROR,
  MIN_ORDER_ERROR,
  NINETY_DAYS_ERROR,
  PER_CUSTOMER_ERROR,
  USES_ERROR,
} from '../content/adminErrors';

/** Display helpers for the coupon form. The server still decides the discount. */

export const PERCENT_ERROR = 'Percent must be from 1 to 50.';
export const CAP_ERROR = 'Max discount must be above zero.';
export const FLAT_ERROR = 'Flat amount must be above zero.';
export const DAYS_ERROR = 'Use 1 to 90 days.';

export type CouponField =
  | 'code'
  | 'campaign'
  | 'kind'
  | 'percent'
  | 'cap'
  | 'flat'
  | 'uses'
  | 'days'
  | 'minOrder'
  | 'perCustomer'
  | 'ends';

export const COUPON_FIELD_IDS: Record<CouponField, string> = {
  code: 'coupon-code',
  campaign: 'coupon-campaign',
  kind: 'coupon-kind',
  percent: 'coupon-percent',
  cap: 'coupon-cap',
  flat: 'coupon-flat',
  uses: 'coupon-uses',
  days: 'coupon-days',
  minOrder: 'coupon-min-order',
  perCustomer: 'coupon-per-customer',
  ends: 'coupon-ends',
};

const FIELD_ORDER: CouponField[] = [
  'code',
  'campaign',
  'kind',
  'percent',
  'cap',
  'flat',
  'uses',
  'days',
  'ends',
  'minOrder',
  'perCustomer',
];

export type CouponDraft = {
  code: string;
  campaign: string;
  kind: 'percent' | 'flat';
  percent: string;
  capRupees: string;
  flatRupees: string;
  uses: string;
  days: string;
  perCustomer: string;
  minOrder: string;
  locked?: boolean;
  starts?: string;
  endsAt?: string;
};

export type CouponFieldErrors = Partial<Record<CouponField, string>>;

function wholeNumber(value: string): number | null {
  const text = value.trim();
  if (!/^-?\d+$/.test(text)) return null;
  return Number(text);
}

function rupeePaise(value: string): number | null {
  const text = value.trim();
  if (!/^\d+(\.\d+)?$/.test(text)) return null;
  return Math.round(Number(text) * 100);
}

export function couponFieldErrors(input: CouponDraft): CouponFieldErrors {
  const errors: CouponFieldErrors = {};
  const uses = wholeNumber(input.uses);
  if (uses == null || uses < 1 || uses > 10000) errors.uses = USES_ERROR;

  if (input.locked) {
    const start = input.starts ? new Date(`${input.starts}T00:00:00`) : null;
    const end = input.endsAt ? new Date(input.endsAt) : null;
    if (
      !start ||
      !end ||
      Number.isNaN(start.getTime()) ||
      Number.isNaN(end.getTime()) ||
      end <= start
    ) {
      errors.ends = END_AFTER_START_ERROR;
    } else {
      const latest = new Date(start.getTime());
      latest.setDate(latest.getDate() + 90);
      if (end > latest) errors.ends = NINETY_DAYS_ERROR;
    }
    return errors;
  }

  if (!/^[A-Z0-9]{4,20}$/.test(input.code.trim().toUpperCase())) errors.code = CODE_FORMAT_ERROR;
  const campaign = input.campaign.trim();
  if (campaign.length < 2 || campaign.length > 80) errors.campaign = CAMPAIGN_ERROR;

  if (input.kind === 'percent') {
    const percent = Number(input.percent);
    const bps = Math.round(percent * 100);
    if (!Number.isFinite(percent) || bps < 100 || bps > 5000) errors.percent = PERCENT_ERROR;
    const cap = rupeePaise(input.capRupees);
    if (cap == null || cap <= 0) errors.cap = CAP_ERROR;
  } else {
    const flat = rupeePaise(input.flatRupees);
    if (flat == null || flat <= 0) errors.flat = FLAT_ERROR;
  }

  const days = wholeNumber(input.days);
  if (days == null || days < 1) {
    errors.days = days != null && days < 0 ? END_AFTER_START_ERROR : DAYS_ERROR;
  } else if (days > 90) errors.days = NINETY_DAYS_ERROR;

  const perCustomer = wholeNumber(input.perCustomer);
  if (perCustomer == null || perCustomer < 1 || perCustomer > 100)
    errors.perCustomer = PER_CUSTOMER_ERROR;

  const minText = input.minOrder.trim();
  const min = Number(minText);
  if (minText !== '' && (!Number.isFinite(min) || min < 0)) errors.minOrder = MIN_ORDER_ERROR;

  return errors;
}

export function firstCouponField(errors: CouponFieldErrors): CouponField | null {
  return FIELD_ORDER.find((field) => errors[field]) ?? null;
}

export function couponFixSummary(count: number): string {
  if (count <= 0) return '';
  return `Fix ${count} ${count === 1 ? 'field' : 'fields'} above`;
}

export function todayInput(now = new Date()): string {
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

export function addDays(value: string, days: number): string {
  const [year, month, day] = value.split('-').map(Number);
  if (!year || !month || !day) return value;
  const date = new Date(year, month - 1, day);
  date.setDate(date.getDate() + days);
  return todayInput(date);
}

export function daysBetween(start: string, end: string): number {
  const [startYear, startMonth, startDay] = start.split('-').map(Number);
  const [endYear, endMonth, endDay] = end.split('-').map(Number);
  const from = Date.UTC(startYear, startMonth - 1, startDay);
  const to = Date.UTC(endYear, endMonth - 1, endDay);
  return Math.round((to - from) / 86400000);
}

export function dateToIso(value: string): string {
  return new Date(`${value}T00:00:00`).toISOString();
}

export function isoToDateInput(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return todayInput();
  return todayInput(date);
}

export function isoToDateTimeLocal(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function prettyDate(value: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return 'a date not set';
  const [year, month, day] = value.split('-').map(Number);
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(new Date(year, month - 1, day));
}

export function couponSummary(input: {
  code: string;
  kind: 'percent' | 'flat';
  percent: string;
  capRupees: string;
  flatRupees: string;
  uses: string;
  starts: string;
  ends: string;
  minOrder: string;
  perCustomer: string;
  appliesTo: 'all' | 'products';
  productNames: string[];
  firstOrder: boolean;
}): string {
  const name = input.code.trim() || 'This code';
  const offer =
    input.kind === 'percent'
      ? `${input.percent.trim() || '0'}% off, up to Rs ${input.capRupees.trim() || '0'}`
      : `Rs ${input.flatRupees.trim() || '0'} off`;
  const per =
    Number(input.perCustomer) === 1
      ? 'One use per customer.'
      : `${input.perCustomer.trim() || '0'} uses per customer.`;
  const products =
    input.appliesTo === 'all'
      ? 'All products.'
      : input.productNames.length > 0
        ? `Only ${input.productNames.join(', ')}.`
        : 'No products picked yet.';
  const first = input.firstOrder ? ' First order only.' : '';
  return `${name} takes ${offer}, for ${input.uses.trim() || '0'} uses, from ${prettyDate(input.starts)} to ${prettyDate(input.ends)}. Minimum order Rs ${input.minOrder.trim() || '0'}. ${per} ${products}${first}`;
}
