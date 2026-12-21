import { channelLabel, formatIst, leadTypeLabel, orderLabel } from './format';
import { customerSegmentLabel } from './customerSegment';
import {
  downloadCsv,
  downloadExcel,
  exportFileName,
  type ExportColumn,
  type ExportTable,
} from './exportTable';

function staffFilterValue(key: string, value: string): string {
  if ((key === 'from' || key === 'to') && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return formatIst(`${value}T00:00:00+05:30`).replace(/,.*$/, '');
  }
  if (key === 'q' || key === 'state' || key === 'owner' || key === 'product') return value;
  if (key === 'segment') return customerSegmentLabel(value) || value;
  if (key === 'bought') return value === 'no' ? 'Has not bought' : value === 'yes' ? 'Has bought' : value;
  if (value === '1') return 'Yes';
  if (key === 'channel') return channelLabel(value);
  if (key === 'type') return leadTypeLabel(value);
  return orderLabel(value);
}

export function labelledFilters(values: Record<string, string>, labels: Record<string, string>): string {
  return Object.entries(values)
    .filter(([, value]) => value)
    .map(([key, value]) => `${labels[key] ?? key}: ${staffFilterValue(key, value)}`)
    .join(', ');
}

export async function downloadListExcel(list: string, table: ExportTable): Promise<void> {
  await downloadExcel(table, exportFileName(list, 'xlsx'));
}

export function downloadListCsv(list: string, table: ExportTable): void {
  downloadCsv(table, exportFileName(list, 'csv'));
}

export function rowsFromExport(payload: unknown): Record<string, unknown>[] {
  if (Array.isArray(payload)) return payload as Record<string, unknown>[];
  if (payload && typeof payload === 'object' && Array.isArray((payload as { rows?: unknown }).rows)) {
    return (payload as { rows: Record<string, unknown>[] }).rows;
  }
  return [];
}

export function exportCount(payload: unknown, rows: Record<string, unknown>[]): number {
  if (payload && typeof payload === 'object' && typeof (payload as { row_count?: unknown }).row_count === 'number') {
    return (payload as { row_count: number }).row_count;
  }
  return rows.length;
}

export type { ExportColumn, ExportTable };
