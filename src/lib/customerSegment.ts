export const CUSTOMER_SEGMENTS = [
  'street_vendor',
  'shop_owner',
  'farmer',
  'fpo',
  'csr_ngo',
  'business',
  'other',
] as const;

export type CustomerSegment = (typeof CUSTOMER_SEGMENTS)[number];

const LABELS: Record<CustomerSegment, string> = {
  street_vendor: 'Street vendor',
  shop_owner: 'Shop owner / retailer',
  farmer: 'Farmer',
  fpo: 'FPO',
  csr_ngo: 'CSR / NGO',
  business: 'Business / institution',
  other: 'Other',
};

const TONES: Record<CustomerSegment, string> = {
  street_vendor: 'bg-marigold/25 text-ink',
  shop_owner: 'bg-sky/25 text-ink',
  farmer: 'bg-leaf/20 text-ink',
  fpo: 'bg-olive/30 text-ink',
  csr_ngo: 'bg-sky/15 text-ink',
  business: 'bg-ink/10 text-ink',
  other: 'bg-sand text-ink',
};

export function customerSegmentLabel(code: unknown): string {
  const key = String(code ?? '').trim();
  if (key in LABELS) return LABELS[key as CustomerSegment];
  const known = Object.values(LABELS).find((label) => label === key);
  return known ?? '';
}

export function customerSegmentTone(code: unknown): string {
  const key = String(code ?? '');
  return key in TONES ? TONES[key as CustomerSegment] : 'bg-sand text-ink';
}

export function isCustomerSegment(value: unknown): value is CustomerSegment {
  return CUSTOMER_SEGMENTS.includes(String(value ?? '') as CustomerSegment);
}

/** Website persona is only a suggestion. Staff still confirm the type. */
export function suggestedSegmentFromPersona(persona: unknown): CustomerSegment | '' {
  const value = String(persona ?? '');
  if (value === 'vendor') return 'street_vendor';
  if (value === 'farmer') return 'farmer';
  if (value === 'fpo') return 'fpo';
  if (value === 'business') return 'business';
  if (value === 'other') return 'other';
  return '';
}

export const CUSTOMER_SEGMENT_OPTIONS = CUSTOMER_SEGMENTS.map((value) => ({
  value,
  label: LABELS[value],
}));
