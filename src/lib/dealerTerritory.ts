export type Territory = { states: string[]; districts: string[] };

function clean(values: string[]): string[] {
  return values.map((value) => value.trim().toLowerCase()).filter(Boolean);
}

/** Same state and district, or the same state when either side has no districts. */
export function territoriesOverlap(left: Territory, right: Territory): boolean {
  const states = new Set(left.states);
  const shared = right.states.some((state) => states.has(state));
  if (!shared) return false;
  const a = clean(left.districts);
  const b = clean(right.districts);
  if (a.length === 0 || b.length === 0) return true;
  return a.some((district) => b.includes(district));
}
