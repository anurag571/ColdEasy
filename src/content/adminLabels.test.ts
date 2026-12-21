import { describe, expect, it } from 'vitest';
import {
  approvalReasonSentence,
  consentSentence,
  hideLeadMessage,
  placeOfSupplySentence,
  answerKeyLabel,
  answerValueLabel,
  dataRequestTypeLabel,
  sourcePageLabel,
  utmRows,
} from './adminLabels';

describe('admin labels', () => {
  it('names source pages and hides a repeated demo message', () => {
    expect(sourcePageLabel('/')).toBe('Home page');
    expect(sourcePageLabel('/contact')).toBe('Contact page');
    expect(sourcePageLabel('/products/coldeasy-box')).toBe('Product: ColdEasy Box');
    expect(sourcePageLabel('/partner/distributor')).toBe('Dealer form');
    expect(sourcePageLabel('/demo-seed')).toBe('Demo data');
    expect(sourcePageLabel('/unknown-page')).toBe('unknown-page');
    expect(sourcePageLabel('/privacy')).toBe('Privacy request');
    expect(sourcePageLabel('privacy')).toBe('Privacy request');
    expect(hideLeadMessage('demo-seed', '/demo-seed')).toBe(true);
    expect(hideLeadMessage('/demo-seed', '/demo-seed')).toBe(true);
    expect(hideLeadMessage('Please call', '/contact')).toBe(false);
  });

  it('lists campaign fields with friendly names and skips empty ones', () => {
    expect(utmRows({})).toEqual([]);
    expect(
      utmRows({ utm_source: 'instagram', utm_medium: 'social', utm_campaign: 'mango', ref: 'WA' }),
    ).toEqual([
      { label: 'Source', value: 'instagram' },
      { label: 'Medium', value: 'social' },
      { label: 'Campaign', value: 'mango' },
      { label: 'Ref', value: 'WA' },
    ]);
  });

  it('capitalises answer labels and privacy request values', () => {
    expect(answerKeyLabel('request_type')).toBe('Request type');
    expect(answerValueLabel('erasure')).toBe('Erasure (delete my data)');
    expect(answerValueLabel('access')).toBe('Access (see my data)');
  });

  it('writes a consent sentence and an approval sentence', () => {
    expect(consentSentence('lead_followup', true, '2026-12-07T06:00:00.000Z')).toBe(
      'Agreed to follow-up calls and WhatsApp on 7 Dec 2026',
    );
    expect(approvalReasonSentence('discount', 1000, 50_000_000)).toBe(
      'Discount above 10% needs the owner',
    );
    expect(approvalReasonSentence('amount', 1000, 50_000_000)).toBe(
      'Quote above Rs 5,00,000 needs the owner',
    );
    expect(placeOfSupplySentence('36', 'ship_to')).toBe('Place of supply: Telangana (ship-to address)');
  });

  it('names privacy request types in words', () => {
    expect(dataRequestTypeLabel('erasure')).toBe('Erasure');
    expect(dataRequestTypeLabel('access')).toBe('Access');
    expect(dataRequestTypeLabel('withdraw_consent')).toBe('Withdraw consent');
  });
});
