import { describe, expect, it } from 'vitest';
import { guardMessage, seoCounter, shouldBlockLeave } from './staffCopy';

describe('guardMessage', () => {
  it('explains a GST refusal in plain words', () => {
    expect(guardMessage('ERROR: Only the owner can change MRP, GST, HSN or SKU')).toBe(
      'Only the owner can change GST. Ask the owner.',
    );
  });

  it('explains a price band refusal', () => {
    expect(guardMessage('Price change over 10% needs the owner')).toBe('That price move is over 10%. Ask the owner.');
  });
});

describe('seoCounter', () => {
  it('counts characters against the limit', () => {
    expect(seoCounter('ColdEasy', 60)).toEqual({ used: 8, limit: 60, over: false });
    expect(seoCounter('x'.repeat(61), 60).over).toBe(true);
  });
});

describe('shouldBlockLeave', () => {
  it('blocks navigation only when the form is dirty', () => {
    expect(shouldBlockLeave(true)).toBe(true);
    expect(shouldBlockLeave(false)).toBe(false);
  });
});
