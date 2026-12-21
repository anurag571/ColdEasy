import { formatIstDay } from '../content/adminLabels';
import { leadTypeLabel, orderLabel } from './format';

const OPEN_QUOTES = new Set(['draft', 'pending_approval', 'approved', 'sent']);
const CLOSED_LEADS = new Set(['won', 'lost', 'spam']);

/** Rupees for staff screens, for example Rs 1,00,000. */
export function formatRsFromPaise(paise: number): string {
  const rupees = paise / 100;
  const digits = new Intl.NumberFormat('en-IN', {
    maximumFractionDigits: Number.isInteger(rupees) ? 0 : 2,
    minimumFractionDigits: Number.isInteger(rupees) ? 0 : 2,
  }).format(rupees);
  return `Rs ${digits}`;
}

export function shownText(value: unknown): string {
  if (value == null) return '';
  const text = String(value).trim();
  if (!text || text === 'null' || text === 'undefined') return '';
  return text;
}

export function dayLabel(iso: unknown): string {
  const text = shownText(iso);
  if (!text) return '';
  const date = new Date(text);
  if (Number.isNaN(date.getTime())) return '';
  return formatIstDay(text);
}

export function isOpenQuote(status: unknown): boolean {
  return OPEN_QUOTES.has(shownText(status));
}

export function isOpenLead(status: unknown): boolean {
  const code = shownText(status);
  return Boolean(code) && !CLOSED_LEADS.has(code);
}

export function words(code: unknown): string {
  const text = shownText(code);
  return text ? orderLabel(text) : '';
}

export function leadWords(type: unknown, status: unknown): string {
  return [leadTypeLabel(shownText(type)), words(status)].filter(Boolean).join(' · ');
}

export function balancePaise(total: unknown, paid: unknown): number {
  return Math.max(0, Number(total ?? 0) - Number(paid ?? 0));
}

export function whatsappHref(mobile: string): string {
  return `https://wa.me/${mobile.replace(/\D/g, '')}`;
}
