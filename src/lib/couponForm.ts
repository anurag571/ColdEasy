/** Display helpers for the coupon form. The server still decides the discount. */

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
