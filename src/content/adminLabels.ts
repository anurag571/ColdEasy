import { PRODUCTS } from '../data/mock';
import { GSTIN_STATE } from '../lib/indianStates';
import { formatInrFromPaise } from '../lib/format';

const DAY = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Kolkata',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

/** Staff-facing day, for example 7 Dec 2026. */
export function formatIstDay(iso: string): string {
  return DAY.format(new Date(iso));
}

export function humanKey(key: string): string {
  return key.replace(/_/g, ' ');
}

function sentenceCase(text: string): string {
  const spaced = text.replace(/_/g, ' ').trim();
  if (!spaced) return '';
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

const ANSWER_VALUES: Record<string, string> = {
  erasure: 'Erasure (delete my data)',
  access: 'Access (see my data)',
  correction: 'Correction',
  withdraw_consent: 'Withdraw consent',
  grievance: 'Grievance',
  other: 'Other',
};

/** Staff-facing answer label, for example "Request type". */
export function answerKeyLabel(key: string): string {
  return sentenceCase(key);
}

/** Staff-facing answer value, for example "Erasure (delete my data)". */
export function answerValueLabel(value: unknown): string {
  if (Array.isArray(value)) return value.map((item) => answerValueLabel(item)).join(', ');
  if (value == null) return '';
  const text = String(value).trim();
  if (!text) return '';
  return ANSWER_VALUES[text] ?? sentenceCase(text);
}

const UTM_LABELS: Record<string, string> = {
  utm_source: 'Source',
  source: 'Source',
  utm_medium: 'Medium',
  medium: 'Medium',
  utm_campaign: 'Campaign',
  campaign: 'Campaign',
  utm_ref: 'Ref',
  ref: 'Ref',
  utm_term: 'Term',
  utm_content: 'Content',
};

const UTM_ORDER = ['Source', 'Medium', 'Campaign', 'Ref', 'Term', 'Content'];

export function utmRows(utm: Record<string, unknown> | null | undefined): { label: string; value: string }[] {
  if (!utm) return [];
  const rows: { label: string; value: string }[] = [];
  for (const [key, raw] of Object.entries(utm)) {
    if (raw == null || raw === '') continue;
    const value = Array.isArray(raw) ? raw.join(', ') : String(raw);
    if (!value) continue;
    rows.push({ label: UTM_LABELS[key] ?? humanKey(key), value });
  }
  return rows.sort((a, b) => {
    const left = UTM_ORDER.indexOf(a.label);
    const right = UTM_ORDER.indexOf(b.label);
    return (left === -1 ? 99 : left) - (right === -1 ? 99 : right);
  });
}

const PAGE_NAMES: Record<string, string> = {
  '/': 'Home page',
  '/contact': 'Contact page',
  '/partner/distributor': 'Dealer form',
  '/partner/partner': 'Partner form',
  '/partner/affiliate': 'Affiliate form',
  '/enquiry/bulk': 'Bulk enquiry',
  '/demo-seed': 'Demo data',
  'demo-seed': 'Demo data',
  '/privacy': 'Privacy request',
  privacy: 'Privacy request',
};

export function sourcePageLabel(path: string | null | undefined): string {
  if (!path) return '—';
  const trimmed = path.trim();
  if (!trimmed) return '—';
  if (trimmed === 'demo-seed' || trimmed === '/demo-seed') return 'Demo data';
  const known = PAGE_NAMES[trimmed] ?? PAGE_NAMES[trimmed.replace(/\/$/, '') || '/'];
  if (known) return known;
  const product = trimmed.match(/^\/products\/([^/?#]+)/);
  if (product) {
    const found = PRODUCTS.find((item) => item.slug === product[1]);
    return found ? `Product: ${found.name}` : product[1];
  }
  return trimmed.replace(/^\//, '');
}

export function hideLeadMessage(message: string | null | undefined, sourcePage: string | null | undefined): boolean {
  if (!message) return true;
  const text = message.trim();
  if (!text) return true;
  if (text === 'demo-seed') return true;
  if (sourcePage && text === sourcePage.trim()) return true;
  return false;
}

const PURPOSE_AGREED: Record<string, string> = {
  lead_followup: 'follow-up calls and WhatsApp',
  order_updates: 'order updates',
  checkout_reminder: 'a checkout reminder',
  marketing: 'marketing messages',
  marketing_whatsapp_sms: 'marketing messages on WhatsApp and SMS',
};

export function consentSentence(purpose: string, granted: boolean, capturedAt: string): string {
  const topic = PURPOSE_AGREED[purpose] ?? humanKey(purpose);
  const day = formatIstDay(capturedAt);
  return granted ? `Agreed to ${topic} on ${day}` : `Did not agree to ${topic} on ${day}`;
}

export const CONSENT_PURPOSES = Object.keys(PURPOSE_AGREED);

const ORG_TYPES: Record<string, string> = {
  fpo: 'FPO',
  ngo: 'NGO',
  csr: 'CSR',
  company: 'Company',
  government: 'Government',
  distributor: 'Distributor',
  dealer: 'Dealer',
  institution: 'Institution',
  other: 'Other',
};

export function orgTypeLabel(code: string | null | undefined): string {
  if (!code) return '';
  return ORG_TYPES[code] ?? humanKey(code);
}

export const ORG_TYPE_OPTIONS = Object.entries(ORG_TYPES).map(([value, label]) => ({ value, label }));

export function approvalReasonSentence(
  code: string,
  discountBandBps: number,
  reviewAbovePaise: number,
): string {
  if (code === 'discount') {
    const percent = Math.round(discountBandBps / 100);
    return `Discount above ${percent}% needs the owner`;
  }
  if (code === 'amount') {
    const rupees = formatInrFromPaise(reviewAbovePaise).replace(/^₹/, '');
    return `Quote above Rs ${rupees} needs the owner`;
  }
  if (code === 'below_floor') return 'A price below the floor needs the owner';
  return humanKey(code);
}

export function placeOfSupplySentence(stateCode: string, rule: string): string {
  const state = GSTIN_STATE[stateCode] || stateCode;
  const how = rule === 'bill_to' ? 'bill-to address' : 'ship-to address';
  return `Place of supply: ${state} (${how})`;
}

const NOTE_KINDS: Record<string, string> = {
  note: 'Note',
  call: 'Call',
  whatsapp: 'WhatsApp',
  email: 'Email',
  visit: 'Visit',
};

export function noteKindLabel(kind: string): string {
  return NOTE_KINDS[kind] ?? humanKey(kind);
}

const DATA_REQUEST_TYPES: Record<string, string> = {
  access: 'Access',
  correction: 'Correction',
  erasure: 'Erasure',
  withdraw_consent: 'Withdraw consent',
  grievance: 'Grievance',
  other: 'Other',
};

/** Staff-facing privacy request type, for example "Erasure". */
export function dataRequestTypeLabel(type: string): string {
  return DATA_REQUEST_TYPES[type] ?? humanKey(type);
}
