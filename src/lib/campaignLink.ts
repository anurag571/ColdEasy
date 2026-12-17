export const CAMPAIGN_SOURCES = ['instagram', 'facebook', 'whatsapp', 'youtube'] as const;
export type CampaignSource = (typeof CAMPAIGN_SOURCES)[number];

export function campaignLink(input: {
  code: string;
  page: string;
  source: CampaignSource;
  campaign: string;
}): string {
  const slug = input.page === 'home' ? '' : input.page.replace(/^\/+/, '');
  const url = new URL(slug ? `https://coldeasy.in/${slug}` : 'https://coldeasy.in/');
  url.searchParams.set('coupon', input.code.trim().toUpperCase());
  url.searchParams.set('utm_source', input.source);
  url.searchParams.set('utm_medium', 'social');
  url.searchParams.set('utm_campaign', input.campaign.trim());
  return url.toString();
}

export type CouponOwnerReason = 'percent' | 'flat' | 'uses';

/** Same bands the database enforces before a code can go live. */
export function couponOwnerReasonKeys(input: {
  kind: 'percent' | 'flat';
  percent: number;
  flatRupees: number;
  maxRedemptions: number;
}): CouponOwnerReason[] {
  const reasons: CouponOwnerReason[] = [];
  if (input.kind === 'percent' && input.percent > 15) reasons.push('percent');
  if (input.kind === 'flat' && input.flatRupees > 2000) reasons.push('flat');
  if (input.maxRedemptions > 500) reasons.push('uses');
  return reasons;
}

export function couponNeedsOwner(input: {
  kind: 'percent' | 'flat';
  percent: number;
  flatRupees: number;
  maxRedemptions: number;
}): boolean {
  return couponOwnerReasonKeys(input).length > 0;
}
