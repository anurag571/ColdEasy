import { describe, expect, it } from 'vitest';
import { territoriesOverlap } from './dealerTerritory';

describe('dealer territory', () => {
  it('overlaps the same state and district', () => {
    expect(territoriesOverlap(
      { states: ['36'], districts: ['Hyderabad'] },
      { states: ['36'], districts: ['hyderabad'] },
    )).toBe(true);
  });

  it('treats a state with no districts as the whole state', () => {
    expect(territoriesOverlap(
      { states: ['36'], districts: [] },
      { states: ['36'], districts: ['Warangal'] },
    )).toBe(true);
  });

  it('does not overlap different districts in the same state', () => {
    expect(territoriesOverlap(
      { states: ['36'], districts: ['Hyderabad'] },
      { states: ['36'], districts: ['Warangal'] },
    )).toBe(false);
  });
});
