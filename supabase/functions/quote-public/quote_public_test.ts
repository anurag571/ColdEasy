import { assertEquals } from 'jsr:@std/assert';
import { useAllowedOriginsForTests } from '../_shared/http.ts';
import { amountInWords, taxablePaise } from '../../../src/lib/quoteMoney.ts';
import { handleQuotePublic, type QuotePublicDeps } from './quotePublic.ts';

const token = 'a'.repeat(32);

function deps(over: Partial<QuotePublicDeps> = {}): QuotePublicDeps {
  return {
    salt: 'test-salt',
    limit: () => Promise.resolve(true),
    turnstile: () => Promise.resolve(true),
    view: () => Promise.resolve({ quote_no: 'Q-26-00001', total_paise: 11800 }),
    accept: () => Promise.resolve({ ok: true }),
    report: () => Promise.resolve('pay-1'),
    ...over,
  };
}

function post(body: unknown, headers: HeadersInit = { Origin: 'http://localhost:3000' }): Request {
  return new Request('http://localhost/quote-public', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
}

Deno.test('amount in words covers zero, paise, one lakh and a crore figure', () => {
  assertEquals(amountInWords(0), 'Zero rupees');
  assertEquals(amountInWords(99), 'Zero rupees and ninety-nine paise');
  assertEquals(amountInWords(10000000), 'One lakh rupees');
  assertEquals(
    amountInWords(12345678900),
    'Twelve crore thirty-four lakh fifty-six thousand seven hundred and eighty-nine rupees',
  );
  assertEquals(taxablePaise(11800, 1800), 10000);
});

Deno.test('a quotation view is refused for a bad token and when the rate limit is spent', async () => {
  useAllowedOriginsForTests('http://localhost:3000');
  const bad = await handleQuotePublic(post({ action: 'view', token: 'short' }), deps());
  assertEquals(bad.status, 400);
  let calls = 0;
  const limited = await handleQuotePublic(post({ action: 'view', token }), deps({
    limit: () => {
      calls += 1;
      return Promise.resolve(false);
    },
  }));
  assertEquals(limited.status, 429);
  assertEquals(calls, 1);
  const ok = await handleQuotePublic(post({ action: 'view', token }), deps());
  assertEquals(ok.status, 200);
  useAllowedOriginsForTests(undefined);
});

Deno.test('accept needs Turnstile and a cash report needs no reference', async () => {
  useAllowedOriginsForTests('http://localhost:3000');
  const refused = await handleQuotePublic(post({
    action: 'accept',
    token,
    name: 'Meera Devi',
    designation: 'Secretary',
    authorised: true,
    turnstile_token: 'bot',
  }), deps({ turnstile: () => Promise.resolve(false) }));
  assertEquals(refused.status, 400);

  const cash = await handleQuotePublic(post({
    action: 'report_payment',
    token,
    source: 'cash',
    amount_paise: 100,
    received_on: '2026-12-06',
    turnstile_token: 'ok',
  }), deps());
  assertEquals(cash.status, 200);

  const missing = await handleQuotePublic(post({
    action: 'report_payment',
    token,
    source: 'upi_direct',
    amount_paise: 100,
    received_on: '2026-12-06',
    turnstile_token: 'ok',
  }), deps());
  assertEquals(missing.status, 400);
  useAllowedOriginsForTests(undefined);
});
