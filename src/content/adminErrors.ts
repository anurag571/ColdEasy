/** Sentences staff may see. Raw database text stays in the console. */

export const CAMPAIGN_ERROR = 'Campaign name is needed (2 to 80 characters).';
export const CODE_TAKEN_ERROR = 'That code is already used. Pick another.';
export const DUPLICATE_ERROR = 'That already exists. Check for a duplicate and try again.';
export const CODE_FORMAT_ERROR = 'Code must be 4 to 20 capital letters or numbers, no spaces.';
export const END_AFTER_START_ERROR = 'The end date must be after the start date.';
export const NINETY_DAYS_ERROR = 'A code can run for at most 90 days.';
export const DISCOUNT_SHAPE_ERROR =
  'Percent must be 1% to 50% with a max discount above zero, or use a flat amount above zero.';
export const USES_ERROR = 'Uses must be from 1 to 10,000.';
export const PER_CUSTOMER_ERROR = 'Uses per customer must be from 1 to 100.';
export const MIN_ORDER_ERROR = 'Minimum order must be Rs 0 or more.';
export const ROLE_ERROR = "Your role can't do this. Ask the owner.";
export const NETWORK_ERROR = "Can't reach the server. Check your connection and try again.";
export const SESSION_ERROR = 'Your sign-in expired. Sign in again.';
export const GENERIC_SAVE_ERROR =
  'That did not save. Try again. If it keeps happening, tell the owner.';

const LEAK =
  /\brelation\b|\bconstraint\b|\bviolates\b|\bsyntax\b|\bcolumn\b|\bfunction\b|null value|duplicate key|pgrst|"|\bSQLSTATE\b|\b(?:22|23|24|25|28|40|42|53|54|55|57|58|P0|XX)[0-9A-Z]{3}\b/i;

function cleanedMessage(message: string): string {
  return message.replace(/^.*ERROR:\s*/i, '').replace(/\s+$/, '');
}

function isPlainStaffMessage(message: string): boolean {
  return message.length > 0 && !LEAK.test(message);
}

function knownFailure(message: string, code?: string): string {
  if (message.includes('coupons_code_upper_idx')) return CODE_TAKEN_ERROR;
  if (code === '23505' || /duplicate key/i.test(message)) return DUPLICATE_ERROR;
  if (message.includes('coupons_campaign_check')) return CAMPAIGN_ERROR;
  if (message.includes('coupons_code_check')) return CODE_FORMAT_ERROR;
  if (message.includes('coupons_check2')) return DISCOUNT_SHAPE_ERROR;
  if (message.includes('coupons_check1')) return NINETY_DAYS_ERROR;
  if (/coupons_check(?![0-9])/.test(message)) return END_AFTER_START_ERROR;
  if (message.includes('coupons_max_redemptions_check') || /\bmax_redemptions\b/.test(message)) {
    return USES_ERROR;
  }
  if (message.includes('coupons_max_per_mobile_check') || /\bmax_per_mobile\b/.test(message)) {
    return PER_CUSTOMER_ERROR;
  }
  if (message.includes('coupons_min_order_paise_check') || /\bmin_order_paise\b/.test(message)) {
    return MIN_ORDER_ERROR;
  }
  if (/Failed to fetch|NetworkError|FunctionsFetchError/i.test(message)) return NETWORK_ERROR;
  if (/jwt|session expired|aal2/i.test(message)) return SESSION_ERROR;
  if (
    /permission denied|row-level security/i.test(message) ||
    (code === '42501' && !isPlainStaffMessage(message))
  ) {
    return ROLE_ERROR;
  }
  return '';
}

export function plainStaffError(message: string, code?: string): string {
  const cleaned = cleanedMessage(message);
  const known = knownFailure(cleaned, code);
  if (known) return known;
  if (isPlainStaffMessage(cleaned)) return cleaned;
  console.error(message);
  return GENERIC_SAVE_ERROR;
}
