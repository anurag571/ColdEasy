// deno-lint-ignore no-import-prefix
import { assert, assertEquals } from 'jsr:@std/assert@1';
import {
  alertLog,
  authorizeCron,
  buildDigestEmail,
  buildInstantEmail,
  resolveRecipients,
  type DigestData,
  type InstantAlert,
} from './alerts.ts';

const PII = [
  'Zzqx Testname',
  '+919876500001',
  'pii@example.test',
  '560001',
  'Testdistrict',
  'Testorg Pvt',
  'secret message text',
];

const instant = {
  ref_no: 'L-26-00042',
  type: 'bulk',
  product_name: 'ColdEasy Box',
  quantity: 12,
  state: 'Karnataka',
  created_at: '2026-12-04T09:11:00.000Z',
  name: 'Zzqx Testname',
  mobile: '+919876500001',
  mobile_e164: '+919876500001',
  email: 'pii@example.test',
  pincode: '560001',
  district: 'Testdistrict',
  organisation: 'Testorg Pvt',
  message: 'secret message text',
} as InstantAlert;

const digest = {
  new_total: 7,
  by_type: { bulk: 4, contact: 3 },
  signups: 2,
  notify_me: [{ product_name: 'ColdEasy Box', count: 1 }],
  open_new: 5,
  overdue_count: 3,
  older_than_48h: 1,
  failed_alerts: 2,
  overdue: [
    {
      ref_no: 'L-26-00042',
      type: 'bulk',
      state: 'Karnataka',
      product_name: 'ColdEasy Box',
      created_at: '2026-12-03T09:11:00.000Z',
      name: 'Zzqx Testname',
      mobile: '+919876500001',
      mobile_e164: '+919876500001',
      email: 'pii@example.test',
      pincode: '560001',
      district: 'Testdistrict',
      organisation: 'Testorg Pvt',
      message: 'secret message text',
    },
  ],
  name: 'Zzqx Testname',
  mobile: '+919876500001',
  mobile_e164: '+919876500001',
  email: 'pii@example.test',
  pincode: '560001',
  district: 'Testdistrict',
  organisation: 'Testorg Pvt',
  message: 'secret message text',
} as unknown as DigestData;

function assertNoPii(mail: { subject: string; text: string; html: string }) {
  const blob = `${mail.subject}\n${mail.text}\n${mail.html}`;
  for (const secret of PII) assert(!blob.includes(secret), secret);
}

Deno.test('instant and digest emails contain no personal data', () => {
  const env = { environment: 'production', siteUrl: 'https://cold-easy.vercel.app', dateLabel: '5 Dec' };
  assertNoPii(buildInstantEmail(instant, env));
  assertNoPii(buildDigestEmail(digest, env));
});

Deno.test('staging prefix is only outside production', () => {
  const staging = buildInstantEmail(instant, { environment: 'staging', siteUrl: 'http://localhost:3000' });
  const production = buildInstantEmail(instant, { environment: 'production', siteUrl: 'https://cold-easy.vercel.app' });
  assert(staging.subject.startsWith('[STAGING] '));
  assert(!production.subject.includes('[STAGING]'));
  const digestStaging = buildDigestEmail(digest, {
    environment: 'local',
    siteUrl: 'http://localhost:3000',
    dateLabel: '5 Dec',
  });
  const digestProduction = buildDigestEmail(
    { ...digest, new_total: 0, overdue_count: 0, overdue: [] },
    { environment: 'production', siteUrl: 'https://cold-easy.vercel.app', dateLabel: '5 Dec' },
  );
  assert(digestStaging.subject.startsWith('[STAGING] '));
  assert(digestStaging.subject.includes('7 new, 3 waiting over 24h'));
  assert(!digestProduction.subject.includes('[STAGING]'));
  assert(digestProduction.subject.includes('nothing waiting'));
});

Deno.test('resolveRecipients keeps staging off the real list', () => {
  const rows = [
    { route: 'sales', email: 'sales@example.test', is_active: true },
    { route: 'escalation', email: 'esc@example.test', is_active: true },
  ];
  const staging = resolveRecipients('sales', 'staging', rows, {
    STAGING_ALERT_TO: 'me@example.test, other@example.test',
    LEAD_ALERT_FALLBACK_TO: 'fallback@example.test',
  });
  assertEquals(staging.emails, ['me@example.test', 'other@example.test']);
  assertEquals(staging.reason, null);
  const unset = resolveRecipients('sales', 'local', rows, {});
  assertEquals(unset.emails, []);
  assertEquals(unset.reason, 'staging_address_unset');
});

Deno.test('resolveRecipients falls back in production', () => {
  const inactive = [{ route: 'sales', email: 'sales@example.test', is_active: false }];
  const viaEscalation = resolveRecipients('sales', 'production', [
    ...inactive,
    { route: 'escalation', email: 'esc@example.test', is_active: true },
  ], {});
  assertEquals(viaEscalation.emails, ['esc@example.test']);
  const viaFallback = resolveRecipients('sales', 'production', inactive, {
    LEAD_ALERT_FALLBACK_TO: 'a@example.test, b@example.test',
  });
  assertEquals(viaFallback.emails, ['a@example.test', 'b@example.test']);
  const none = resolveRecipients('escalation', 'production', [], {});
  assertEquals(none.emails, []);
  assertEquals(none.reason, 'no_recipients');
});

Deno.test('cron secret is required', () => {
  assertEquals(authorizeCron('anything', undefined)?.status, 503);
  assertEquals(authorizeCron(null, '')?.status, 503);
  assertEquals(authorizeCron(null, 'cron-secret')?.status, 401);
  assertEquals(authorizeCron('wrong', 'cron-secret')?.status, 401);
  assertEquals(authorizeCron('cron-secret', 'cron-secret'), null);
});

Deno.test('alert log line has no email address', () => {
  const line = alertLog('sweep', '11111111-1111-1111-1111-111111111111', 'sales', 'sent', 200);
  assert(!line.includes('@'));
});
