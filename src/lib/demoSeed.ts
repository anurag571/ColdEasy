/** Guards for the demo seeder. Nothing here opens a database connection. */

export const PRODUCTION_PROJECT_REF = 'lzmufnhxcmuczfwmvxii';

const DEMO_MOBILE = /^\+919000000(?!000)\d{3}$/;

export function projectRef(url: string): string {
  const match = url.match(/https?:\/\/([a-z0-9]+)\.supabase\.co/i);
  return match?.[1] ?? '';
}

export function productionUrlRefusal(url: string): string | null {
  const lowered = url.toLowerCase();
  if (lowered.includes(PRODUCTION_PROJECT_REF)) {
    return 'Demo seed refuses the production project.';
  }
  return null;
}

export function environmentRefusal(environment: string | null | undefined): string | null {
  if (environment === 'local' || environment === 'staging') return null;
  return 'Demo seed only runs when the database environment is local or staging.';
}

export function stagingAnswerMatches(answer: string, project: string): boolean {
  return answer.trim() === project && project.length > 0;
}

export function isDemoName(name: string): boolean {
  return name.startsWith('Demo ');
}

export function isDemoMobile(mobile: string): boolean {
  return DEMO_MOBILE.test(mobile);
}

export function isDemoEmail(email: string): boolean {
  return email.toLowerCase().endsWith('@example.com');
}

export function isDemoTagged(row: { name?: string | null; mobile?: string | null; email?: string | null; note?: string | null; source?: string | null }): boolean {
  if (row.source === 'demo-seed' || (row.note ?? '').includes('demo-seed')) return true;
  if (row.name && isDemoName(row.name)) return true;
  if (row.mobile && isDemoMobile(row.mobile)) return true;
  if (row.email && isDemoEmail(row.email)) return true;
  return false;
}

/** Demo-only money. Quotes never read a real product's price, GST, or HSN. */
export const DEMO_COOLER_PRICE_PAISE = 250000;
export const DEMO_COOLER_MRP_PAISE = 300000;
export const DEMO_COOLER_FLOOR_PAISE = 200000;
export const DEMO_COOLER_GST_BPS = 1800;
export const DEMO_COOLER_HSN = '84186990';
export const DEMO_TIER_DISCOUNT_BPS = 1000;
export const DEMO_OPENING_STOCK = 80;

/** Same rupee rounding as app.dealer_unit_price. */
export function demoDealerPricePaise(
  cataloguePaise = DEMO_COOLER_PRICE_PAISE,
  discountBps = DEMO_TIER_DISCOUNT_BPS,
): number {
  return Math.round((cataloguePaise * (10000 - discountBps)) / 10000 / 100) * 100;
}

export type DemoDealerStatus = 'applicant' | 'onboarding' | 'active' | 'suspended';

export type DemoDealerPlan = {
  name: string;
  state: string;
  code: string;
  city: string;
  pin: string;
  status: DemoDealerStatus;
  exclusive: boolean;
  overdue: boolean;
  notes: number;
  quote: boolean;
};

export function demoDealers(): DemoDealerPlan[] {
  return [
    { name: 'Demo Nalgonda Traders', state: 'Telangana', code: '36', city: 'Nalgonda', pin: '508001', status: 'applicant', exclusive: false, overdue: false, notes: 2, quote: false },
    { name: 'Demo Muzaffarpur Traders', state: 'Bihar', code: '10', city: 'Muzaffarpur', pin: '842001', status: 'onboarding', exclusive: false, overdue: false, notes: 3, quote: false },
    { name: 'Demo Nashik Traders', state: 'Maharashtra', code: '27', city: 'Nashik', pin: '422001', status: 'active', exclusive: false, overdue: false, notes: 3, quote: true },
    { name: 'Demo Hubballi Traders', state: 'Karnataka', code: '29', city: 'Hubballi', pin: '580020', status: 'active', exclusive: true, overdue: false, notes: 2, quote: false },
    { name: 'Demo Bhubaneswar Traders', state: 'Odisha', code: '21', city: 'Bhubaneswar', pin: '751001', status: 'suspended', exclusive: false, overdue: true, notes: 3, quote: false },
  ];
}

export type DemoPlan = {
  writes: false;
  staff: string[];
  organisations: string[];
  leads: number;
  quotes: string[];
  orders: string[];
  payments: string[];
  privacy: string[];
  product: string;
  stock: string;
  dealers: string[];
  dealerTier: string;
  dealerQuote: string;
};

export function demoPlan(): DemoPlan {
  return {
    writes: false,
    staff: ['Demo Ops', 'Demo Marketing', 'Demo Support'],
    organisations: [
      'Demo Krishi FPO',
      'Demo Gram Seva NGO',
      'Demo Surya CSR Foundation',
      'Demo Deccan Cold Chain',
      'Demo Odisha Horticulture Department',
      'Demo Kisan Vigyan Kendra',
    ],
    leads: 25,
    quotes: ['draft', 'awaiting owner approval', 'approved', 'sent', 'accepted advance', 'accepted paid', 'expired', 'lost'],
    orders: [
      'pending payment',
      'payment reported',
      'part paid',
      'paid',
      'packed',
      'dispatched',
      'delivered',
      'packed above Rs 50,000 without an e-way bill',
      'cancelled before payment',
      'cancelled with a refund requested',
      'refunded',
      'two-unit Demo Cooler',
    ],
    payments: ['reported', 'pending_verification', 'verified', 'rejected'],
    privacy: ['export open', 'erasure due in 3 days'],
    product: 'Demo Cooler',
    stock: 'opening stock through the ledger on Demo Cooler only',
    dealers: demoDealers().map((dealer) => dealer.name),
    dealerTier: 'Demo Dealer Standard',
    dealerQuote: 'dealer-price',
  };
}

export type DemoStep = 'product' | 'organisations' | 'leads' | 'quotes' | 'orders' | 'dealers';

const DEMO_STEP_ORDER: DemoStep[] = ['product', 'organisations', 'leads', 'quotes', 'orders', 'dealers'];

/** Stable keys the seeder matches on. A second pass adds nothing that is already here. */
export function demoSeedKeys(): { step: DemoStep; id: string }[] {
  const plan = demoPlan();
  return [
    { step: 'product', id: plan.product },
    ...plan.organisations.map((id) => ({ step: 'organisations' as const, id })),
    ...Array.from({ length: plan.leads }, (_, index) => ({ step: 'leads' as const, id: `lead-${index + 1}` })),
    ...plan.quotes.map((id) => ({ step: 'quotes' as const, id })),
    ...plan.orders.map((id) => ({ step: 'orders' as const, id })),
    ...plan.dealers.map((id) => ({ step: 'dealers' as const, id })),
    { step: 'dealers', id: plan.dealerQuote },
  ];
}

/**
 * Apply the seed onto rows already present. stopAfter drops the later steps,
 * the way a crash after leads would leave the earlier rows committed.
 */
export function finishDemoSeed(present: ReadonlySet<string>, stopAfter?: DemoStep): Set<string> {
  const rows = new Set(present);
  const stopAt = stopAfter ? DEMO_STEP_ORDER.indexOf(stopAfter) : DEMO_STEP_ORDER.length;
  for (const key of demoSeedKeys()) {
    if (DEMO_STEP_ORDER.indexOf(key.step) > stopAt) return rows;
    rows.add(`${key.step}:${key.id}`);
  }
  return rows;
}

export const DEMO_FUNCTIONS_FIRST =
  'Run supabase/sql/demo-seed-functions.sql on this database first (local/staging only)';

export type DemoTarget = 'local' | 'staging';

/** Local applies the SQL file. Staging stops and prints DEMO_FUNCTIONS_FIRST. */
export function whenDemoFunctionsMissing(target: DemoTarget): 'apply' | 'stop' {
  return target === 'local' ? 'apply' : 'stop';
}

/** Staging has real staff. Local still creates the three inactive demo accounts. */
export function staffForTarget(target: DemoTarget): string[] {
  if (target === 'staging') return [];
  return demoPlan().staff;
}

/** Staging assigns leads and quotes to the first active owner. Local assigns leads to Demo Ops. */
export function assigneeForTarget(target: DemoTarget): 'demo-ops' | 'active-owner' {
  return target === 'staging' ? 'active-owner' : 'demo-ops';
}

export type KeptCounts = {
  orders: number;
  payments: number;
  stockMovements: number;
  notedLeads: number;
  acceptedQuotes: number;
};

export function keptTable(counts: KeptCounts): string {
  const rows: [string, number][] = [
    ['orders', counts.orders],
    ['payments', counts.payments],
    ['stock movements', counts.stockMovements],
    ['noted leads', counts.notedLeads],
    ['accepted quotes', counts.acceptedQuotes],
  ];
  return ['Kept (append-only by design)', ...rows.map(([label, count]) => `${label}\t${count}`)].join('\n');
}

export function dryRunText(action: 'seed' | 'clear', target: DemoTarget = 'local'): string {
  const plan = demoPlan();
  if (action === 'clear') {
    return [
      'Dry run. Nothing will be removed.',
      'Would remove only rows tagged Demo, +91 90000 00xxx, @example.com, or demo-seed.',
      'Would remove demo dealer profiles, notes, and the Demo Dealer Standard tier.',
      'Would reverse demo stock through the ledger.',
      'Kept (append-only by design): orders, payments, stock movements, noted leads, accepted quotes.',
    ].join('\n');
  }
  const staff = staffForTarget(target);
  const staffLine = staff.length === 0
    ? 'Would skip demo staff. Leads and quotes would be assigned to the first active owner.'
    : `Would create staff: ${staff.join(', ')}.`;
  return [
    'Dry run. Nothing will be written.',
    staffLine,
    `Would create product ${plan.product} first. ${plan.stock}.`,
    `Would create organisations: ${plan.organisations.join(', ')}.`,
    `Would create ${plan.leads} leads, ${plan.quotes.length} quotes, ${plan.orders.length} orders.`,
    `Would create payments: ${plan.payments.join(', ')}.`,
    `Would create privacy requests: ${plan.privacy.join(', ')}.`,
    `Would create ${plan.dealers.length} dealers (${plan.dealers.join(', ')}), tier ${plan.dealerTier}, and one quote at the dealer price on ${plan.product}.`,
    'Would not upload dealer documents.',
  ].join('\n');
}
