const IST_OFFSET_MS = (5 * 60 + 30) * 60 * 1000;

export type FollowUpPicks = {
  tomorrow: Date;
  in3Days: Date;
  nextMonday: Date;
};

/** Tomorrow, three days, and next Monday, each at 10:00 Asia/Kolkata. */
export function followUpQuickPicks(now: Date): FollowUpPicks {
  const shifted = new Date(now.getTime() + IST_OFFSET_MS);
  const midnightIst = Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate()) - IST_OFFSET_MS;
  const atTen = 10 * 60 * 60 * 1000;
  const weekday = shifted.getUTCDay();
  let untilMonday = (1 - weekday + 7) % 7;
  if (untilMonday === 0) untilMonday = 7;
  return {
    tomorrow: new Date(midnightIst + 24 * 60 * 60 * 1000 + atTen),
    in3Days: new Date(midnightIst + 3 * 24 * 60 * 60 * 1000 + atTen),
    nextMonday: new Date(midnightIst + untilMonday * 24 * 60 * 60 * 1000 + atTen),
  };
}

export function lostReasonError(status: string, reason: string): string | null {
  if (status !== 'lost') return null;
  if (reason.trim().length === 0) return 'A lost lead needs a reason.';
  if (reason.length > 300) return 'The lost reason is too long.';
  return null;
}

export function highlightError(text: string): string | null {
  if (/\[(?:TBC|CONFIRM)\]/.test(text)) return 'Highlight text cannot contain [TBC] or [CONFIRM].';
  return null;
}

export type SpecDraft = {
  section: string;
  label: string;
  value: string;
};

export function moveSpec<T>(rows: T[], index: number, direction: -1 | 1): T[] {
  const target = index + direction;
  if (target < 0 || target >= rows.length) return rows;
  const next = rows.slice();
  const [row] = next.splice(index, 1);
  next.splice(target, 0, row);
  return next;
}

export function specSavePayload(rows: SpecDraft[]): Array<SpecDraft & { sort_order: number }> {
  return rows.map((row, index) => ({
    section: row.section,
    label: row.label.trim(),
    value: row.value.trim(),
    sort_order: index * 10,
  }));
}

export function relativeTime(iso: string, now = Date.now()): string {
  const minutes = Math.round((now - new Date(iso).getTime()) / 60000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  return `${Math.round(hours / 24)} d ago`;
}
