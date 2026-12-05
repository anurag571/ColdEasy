import { describe, expect, it } from 'vitest';
import { assertNoSecretsInClientEnv } from './clientEnv';

describe('assertNoSecretsInClientEnv', () => {
  it('rejects client names and values that repeat a server secret', () => {
    expect(() => assertNoSecretsInClientEnv({ VITE_WEBHOOK_URL: 'https://example.test' })).toThrow(/client variable/);
    expect(() =>
      assertNoSecretsInClientEnv({
        RAZORPAY_KEY_SECRET: 'super-secret',
        VITE_PUBLIC_COPY: 'super-secret',
      }),
    ).toThrow(/server secret/);
    expect(() => assertNoSecretsInClientEnv({ VITE_TURNSTILE_SITE_KEY: 'site-key' })).not.toThrow();
  });
});
