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

/** Value for a datetime-local field, always India time. */
export function followUpInputValue(iso: string | null | undefined): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const pick = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value ?? '';
  return `${pick('year')}-${pick('month')}-${pick('day')}T${pick('hour')}:${pick('minute')}`;
}

/** A datetime-local value typed as India time, stored as an ISO stamp. */
export function followUpIsoFromInput(value: string): string {
  return new Date(`${value}:00+05:30`).toISOString();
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
