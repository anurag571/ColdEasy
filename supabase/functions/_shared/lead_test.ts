// deno-lint-ignore no-import-prefix
import { assert, assertEquals } from 'jsr:@std/assert@1';
import { enquirySchema, fieldErrors, normalizeMobile, signupSchema } from './lead.ts';

const notice = { notice_version: '2026-12-03-draft', elapsed_ms: 3000 };

Deno.test('normalises Indian mobiles', () => {
  for (const value of ['9876543210', '+91 98765 43210', '09876543210', '919876543210']) {
    assertEquals(normalizeMobile(value), '+919876543210');
  }
  assertEquals(normalizeMobile('5876543210'), null);
  assertEquals(normalizeMobile('98765'), null);
});

Deno.test('enquiry rules', () => {
  const notify = enquirySchema.safeParse({
    ...notice,
    type: 'notify_me',
    mobile: '9876543210',
    consent_followup: true,
  });
  assertEquals(notify.success, false);
  if (!notify.success) assertEquals(fieldErrors(notify.error).product_slug, 'Required');

  const bulk = enquirySchema.safeParse({
    ...notice,
    type: 'bulk',
    mobile: '9876543210',
    name: 'Ada Lovelace',
    consent_followup: true,
  });
  assertEquals(bulk.success, false);
  if (!bulk.success) {
    const fields = fieldErrors(bulk.error);
    assertEquals(fields.organisation, 'Required');
    assertEquals(fields.state, 'Required');
  }

  const refused = enquirySchema.safeParse({
    ...notice,
    type: 'contact',
    mobile: '9876543210',
    name: 'Ada Lovelace',
    consent_followup: false,
  });
  assertEquals(refused.success, false);
  if (!refused.success) assert(fieldErrors(refused.error).consent_followup);

  const ok = enquirySchema.safeParse({
    ...notice,
    type: 'bulk',
    mobile: '98765 43210',
    name: 'Ada Lovelace',
    organisation: 'Ada FPO',
    state: 'Maharashtra',
    consent_followup: true,
  });
  assertEquals(ok.success, true);
  if (ok.success) assertEquals(ok.data.mobile, '+919876543210');

  const privacy = enquirySchema.safeParse({
    ...notice,
    type: 'privacy',
    mobile: '9876543210',
    name: 'Ada Lovelace',
    message: 'Please send a copy of my data.',
    answers: { request_type: 'access' },
    consent_followup: true,
  });
  assertEquals(privacy.success, true);

  const privacyMissing = enquirySchema.safeParse({
    ...notice,
    type: 'privacy',
    mobile: '9876543210',
    name: 'Ada Lovelace',
    consent_followup: true,
  });
  assertEquals(privacyMissing.success, false);
});

Deno.test('signup requires marketing consent', () => {
  const missing = signupSchema.safeParse({ ...notice, mobile: '9876543210', consent_marketing: false });
  assertEquals(missing.success, false);
});
