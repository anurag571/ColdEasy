import { describe, expect, it } from 'vitest';
import {
  followUpInputValue,
  followUpIsoFromInput,
  followUpQuickPicks,
  highlightError,
  lostReasonError,
  moveSpec,
  specSavePayload,
} from './adminDesk';

describe('followUpQuickPicks', () => {
  it('uses 10:00 IST for tomorrow, three days, and next Monday', () => {
    const now = new Date('2026-12-05T09:30:00.000Z');
    const picks = followUpQuickPicks(now);
    expect(picks.tomorrow.toISOString()).toBe('2026-12-06T04:30:00.000Z');
    expect(picks.in3Days.toISOString()).toBe('2026-12-08T04:30:00.000Z');
    expect(picks.nextMonday.toISOString()).toBe('2026-12-07T04:30:00.000Z');
  });
});

describe('followUpInputValue', () => {
  it('prefills a datetime-local field in India time', () => {
    expect(followUpInputValue('2026-12-22T04:30:00.000Z')).toBe('2026-12-22T10:00');
    expect(followUpIsoFromInput('2026-12-22T10:00')).toBe('2026-12-22T04:30:00.000Z');
  });
});

describe('lostReasonError', () => {
  it('blocks a lost lead with no reason', () => {
    expect(lostReasonError('lost', '   ')).toBe('A lost lead needs a reason.');
    expect(lostReasonError('contacted', '')).toBeNull();
  });
});

describe('highlightError', () => {
  it('blocks placeholder claim text', () => {
    expect(highlightError('Lasts [TBC] years')).toBe('Highlight text cannot contain [TBC] or [CONFIRM].');
    expect(highlightError('No electricity')).toBeNull();
  });
});

describe('specSavePayload', () => {
  it('keeps the reordered rows and numbers them', () => {
    const moved = moveSpec(
      [
        { section: 'measurements', label: 'A', value: '1' },
        { section: 'measurements', label: 'B', value: '2' },
        { section: 'measurements', label: 'C', value: '3' },
      ],
      2,
      -1,
    );
    expect(specSavePayload(moved)).toEqual([
      { section: 'measurements', label: 'A', value: '1', sort_order: 0 },
      { section: 'measurements', label: 'C', value: '3', sort_order: 10 },
      { section: 'measurements', label: 'B', value: '2', sort_order: 20 },
    ]);
  });
});
