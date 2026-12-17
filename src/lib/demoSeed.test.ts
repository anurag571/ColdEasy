import { describe, expect, it } from 'vitest';
import {
  PRODUCTION_PROJECT_REF,
  assigneeForTarget,
  demoDealerPricePaise,
  demoDealers,
  dryRunText,
  environmentRefusal,
  finishDemoSeed,
  isDemoEmail,
  isDemoMobile,
  isDemoName,
  isDemoTagged,
  keptTable,
  DEMO_COOLER_PRICE_PAISE,
  DEMO_FUNCTIONS_FIRST,
  productionUrlRefusal,
  staffForTarget,
  stagingAnswerMatches,
  whenDemoFunctionsMissing,
} from './demoSeed';

describe('demo seed guards', () => {
  it('refuses the production project ref in any URL', () => {
    expect(productionUrlRefusal(`https://${PRODUCTION_PROJECT_REF}.supabase.co`)).toMatch(/production/);
    expect(productionUrlRefusal(`postgres://db.${PRODUCTION_PROJECT_REF}.internal/postgres`)).toMatch(/production/);
    expect(productionUrlRefusal('http://127.0.0.1:54321')).toBeNull();
  });

  it('refuses an environment that is not local or staging', () => {
    expect(environmentRefusal('production')).toMatch(/local or staging/);
    expect(environmentRefusal(null)).toMatch(/local or staging/);
    expect(environmentRefusal('local')).toBeNull();
    expect(environmentRefusal('staging')).toBeNull();
  });

  it('accepts a staging confirmation only when it is the project ref', () => {
    expect(stagingAnswerMatches('gyjztuxvsfxuyrqxfyrv', 'gyjztuxvsfxuyrqxfyrv')).toBe(true);
    expect(stagingAnswerMatches('local', 'gyjztuxvsfxuyrqxfyrv')).toBe(false);
    expect(stagingAnswerMatches('', '')).toBe(false);
  });

  it('tags demo rows and leaves real rows alone', () => {
    expect(isDemoName('Demo Asha Patil')).toBe(true);
    expect(isDemoName('Asha Patil')).toBe(false);
    expect(isDemoMobile('+919000000001')).toBe(true);
    expect(isDemoMobile('+919000000999')).toBe(true);
    expect(isDemoMobile('+919000001000')).toBe(false);
    expect(isDemoMobile('+919811100001')).toBe(false);
    expect(isDemoEmail('demo-ops@example.com')).toBe(true);
    expect(isDemoEmail('owner@local.test')).toBe(false);
    expect(isDemoTagged({ name: 'Hyderabad Cold Stores' })).toBe(false);
    expect(isDemoTagged({ note: 'demo-seed' })).toBe(true);
    expect(isDemoTagged({ source: 'demo-seed' })).toBe(true);
    expect(isDemoTagged({ email: 'buyer@example.com' })).toBe(true);
  });

  it('prints a dry run that writes nothing', () => {
    const seed = dryRunText('seed');
    const clear = dryRunText('clear');
    expect(seed).toMatch(/Nothing will be written/);
    expect(seed).toMatch(/25 leads/);
    expect(seed).toMatch(/Demo Krishi FPO/);
    expect(seed).toMatch(/Demo Cooler first/);
    expect(seed).toMatch(/Demo Dealer Standard/);
    expect(seed).toMatch(/Would not upload dealer documents/);
    expect(clear).toMatch(/Demo Dealer Standard/);
    expect(seed).not.toMatch(/service_role/i);
    expect(clear).toMatch(/Nothing will be removed/);
    expect(clear).toMatch(/ledger/);
    expect(clear).toMatch(/Kept \(append-only by design\)/);
  });

  it('applies the demo functions on local and stops on staging when they are missing', () => {
    expect(DEMO_FUNCTIONS_FIRST).toBe(
      'Run supabase/sql/demo-seed-functions.sql on this database first (local/staging only)',
    );
    expect(whenDemoFunctionsMissing('local')).toBe('apply');
    expect(whenDemoFunctionsMissing('staging')).toBe('stop');
  });

  it('skips demo staff on staging and assigns to the active owner', () => {
    expect(staffForTarget('local')).toEqual(['Demo Ops', 'Demo Marketing', 'Demo Support']);
    expect(staffForTarget('staging')).toEqual([]);
    expect(assigneeForTarget('local')).toBe('demo-ops');
    expect(assigneeForTarget('staging')).toBe('active-owner');
    const staging = dryRunText('seed', 'staging');
    expect(staging).toMatch(/skip demo staff/);
    expect(staging).toMatch(/first active owner/);
    expect(staging).not.toMatch(/Would create staff/);
    expect(dryRunText('seed', 'local')).toMatch(/Would create staff: Demo Ops, Demo Marketing, Demo Support/);
  });

  it('finishes a seed that stopped after leads without duplicating rows', () => {
    const clean = finishDemoSeed(new Set());
    const stopped = finishDemoSeed(new Set(), 'leads');
    expect(stopped.size).toBeLessThan(clean.size);
    expect([...stopped].some((key) => key.startsWith('leads:'))).toBe(true);
    expect([...stopped].some((key) => key.startsWith('quotes:'))).toBe(false);
    expect([...stopped].some((key) => key.startsWith('dealers:'))).toBe(false);
    const resumed = finishDemoSeed(stopped);
    expect([...resumed].sort()).toEqual([...clean].sort());
    expect(finishDemoSeed(resumed).size).toBe(clean.size);
    expect(demoDealers().filter((dealer) => dealer.status === 'active')).toHaveLength(2);
    expect(demoDealers().filter((dealer) => dealer.exclusive)).toHaveLength(1);
    expect(demoDealers().filter((dealer) => dealer.overdue)).toHaveLength(1);
    expect(demoDealers().every((dealer) => dealer.notes >= 2 && dealer.notes <= 3)).toBe(true);
    expect(demoDealerPricePaise()).toBe(225000);
    expect(demoDealerPricePaise()).toBeLessThan(DEMO_COOLER_PRICE_PAISE);
  });

  it('prints the append-only rows clear keeps, with counts', () => {
    expect(keptTable({
      orders: 14,
      payments: 12,
      stockMovements: 8,
      notedLeads: 6,
      acceptedQuotes: 2,
    })).toBe([
      'Kept (append-only by design)',
      'orders\t14',
      'payments\t12',
      'stock movements\t8',
      'noted leads\t6',
      'accepted quotes\t2',
    ].join('\n'));
  });
});
