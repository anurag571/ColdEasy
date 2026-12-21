import { plainStaffError } from '../content/adminErrors';

/** Plain words for a database guard refusal. */
export function guardMessage(raw: string): string {
  const text = raw.replace(/^.*ERROR:\s*/i, '').trim();
  if (text.includes('Only the owner can change MRP, GST, HSN or SKU')) {
    return 'Only the owner can change GST. Ask the owner.';
  }
  if (text.includes('Price change over 10%')) {
    return 'That price move is over 10%. Ask the owner.';
  }
  if (text.includes('Only the owner can archive a product') || text.includes('Only the owner can archive a variant')) {
    return 'Only the owner can archive this. Ask the owner.';
  }
  if (text.includes('Only the owner can publish')) {
    return 'Only the owner can publish or hide a product. Ask the owner.';
  }
  if (text.includes('Only the owner can change the price floor')) {
    return 'Only the owner can change the price floor. Ask the owner.';
  }
  if (text.includes('Finish or cancel open orders first')) {
    return 'Finish or cancel open orders first.';
  }
  if (text.includes('A lost lead needs a reason')) {
    return 'A lost lead needs a reason.';
  }
  return plainStaffError(text || 'That did not save. Try again.');
}

export function seoCounter(value: string, limit: number): { used: number; limit: number; over: boolean } {
  return { used: value.length, limit, over: value.length > limit };
}

export function shouldBlockLeave(dirty: boolean): boolean {
  return dirty;
}
