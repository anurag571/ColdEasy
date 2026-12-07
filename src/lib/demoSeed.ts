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
      'two-unit AutoBox',
    ],
    payments: ['reported', 'pending_verification', 'verified', 'rejected'],
    privacy: ['export open', 'erasure due in 3 days'],
    product: 'Demo Cooler',
    stock: 'opening stock through the ledger, two variants left under the low-stock level',
  };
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
    `Would create organisations: ${plan.organisations.join(', ')}.`,
    `Would create ${plan.leads} leads, ${plan.quotes.length} quotes, ${plan.orders.length} orders.`,
    `Would create payments: ${plan.payments.join(', ')}.`,
    `Would create privacy requests: ${plan.privacy.join(', ')}.`,
    `Would create product ${plan.product}. ${plan.stock}.`,
  ].join('\n');
}
