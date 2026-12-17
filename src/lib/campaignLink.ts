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

export function couponNeedsOwner(input: {
  kind: 'percent' | 'flat';
  percent: number;
  flatRupees: number;
  maxRedemptions: number;
}): boolean {
  if (input.kind === 'percent' && input.percent > 15) return true;
  if (input.kind === 'flat' && input.flatRupees > 2000) return true;
  return input.maxRedemptions > 500;
}
