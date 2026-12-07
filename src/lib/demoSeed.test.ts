import { describe, expect, it } from 'vitest';
import {
  PRODUCTION_PROJECT_REF,
  dryRunText,
  environmentRefusal,
  isDemoEmail,
  isDemoMobile,
  isDemoName,
  isDemoTagged,
  productionUrlRefusal,
  stagingAnswerMatches,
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
    expect(seed).not.toMatch(/service_role/i);
    expect(clear).toMatch(/Nothing will be removed/);
    expect(clear).toMatch(/ledger/);
  });
});
