import { formatIst } from './format';

export type ExportColumn = {
  key: string;
  label: string;
  format?: 'text' | 'money' | 'date' | 'number';
};

export type ExportTable = {
  columns: ExportColumn[];
  rows: Record<string, unknown>[];
};

const FORMULA_START = /^[=+\-@\t\r]/;

/** Spreadsheet formula injection guard for CSV and Excel text cells. */
export function guardSpreadsheetText(value: string): string {
  if (!value) return value;
  return FORMULA_START.test(value) ? `'${value}` : value;
}

export function rupeesFromPaise(paise: unknown): number {
  const amount = typeof paise === 'number' ? paise : Number(paise);
  if (!Number.isFinite(amount)) return 0;
  return Math.round(amount) / 100;
}

export function exportDateLabel(value: unknown): string {
  if (value == null || value === '') return '';
  const text = String(value);
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) {
    return formatIst(`${text}T00:00:00+05:30`);
  }
  const date = new Date(text);
  if (Number.isNaN(date.getTime())) return '';
  return formatIst(date.toISOString());
}

export function exportFileName(list: string, extension: 'csv' | 'xlsx', day = new Date()): string {
  const stamp = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(day);
  return `coldeasy-${list}-${stamp}.${extension}`;
}

function cellText(column: ExportColumn, row: Record<string, unknown>): string {
  const raw = row[column.key];
  if (column.format === 'money') return rupeesFromPaise(raw).toFixed(2);
  if (column.format === 'date') return exportDateLabel(raw);
  if (column.format === 'number') {
    const amount = typeof raw === 'number' ? raw : Number(raw);
    return Number.isFinite(amount) ? String(amount) : '';
  }
  if (raw == null) return '';
  return String(raw);
}

/** RFC 4180 field: quote when needed and double any quotes. */
export function csvField(value: string): string {
  if (/[",\r\n]/.test(value)) return `"${value.replace(/"/g, '""')}"`;
  return value;
}

export function toCsv(table: ExportTable): string {
  const header = table.columns.map((column) => csvField(column.label)).join(',');
  const lines = table.rows.map((row) =>
    table.columns
      .map((column) => {
        const text = cellText(column, row);
        const guarded = column.format === 'money' || column.format === 'number' ? text : guardSpreadsheetText(text);
        return csvField(guarded);
      })
      .join(','),
  );
  return `\uFEFF${[header, ...lines].join('\r\n')}\r\n`;
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export function downloadCsv(table: ExportTable, filename: string): void {
  downloadBlob(new Blob([toCsv(table)], { type: 'text/csv;charset=utf-8' }), filename);
}

export async function downloadExcel(table: ExportTable, filename: string): Promise<void> {
  const ExcelJS = await import('exceljs');
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('List', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });
  sheet.columns = table.columns.map((column) => ({
    header: column.label,
    key: column.key,
    width: Math.min(Math.max(column.label.length + 4, 14), 36),
  }));
  const header = sheet.getRow(1);
  header.font = { bold: true };
  header.commit();

  for (const row of table.rows) {
    const excelRow = sheet.addRow({});
    table.columns.forEach((column, index) => {
      const cell = excelRow.getCell(index + 1);
      const raw = row[column.key];
      if (column.format === 'money') {
        cell.value = rupeesFromPaise(raw);
        cell.numFmt = '#,##0.00';
        return;
      }
      if (column.format === 'number') {
        const amount = typeof raw === 'number' ? raw : Number(raw);
        cell.value = Number.isFinite(amount) ? amount : null;
        return;
      }
      if (column.format === 'date') {
        const label = exportDateLabel(raw);
        if (!label) {
          cell.value = '';
          return;
        }
        const parsed = raw && /^\d{4}-\d{2}-\d{2}$/.test(String(raw))
          ? new Date(`${String(raw)}T00:00:00+05:30`)
          : new Date(String(raw));
        if (Number.isNaN(parsed.getTime())) {
          cell.value = guardSpreadsheetText(label);
          return;
        }
        cell.value = parsed;
        cell.numFmt = 'dd mmm yyyy, h:mm AM/PM';
        return;
      }
      const text = raw == null ? '' : String(raw);
      cell.value = guardSpreadsheetText(text);
    });
  }

  const buffer = await workbook.xlsx.writeBuffer();
  downloadBlob(
    new Blob([buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }),
    filename,
  );
}

export function printRows(table: ExportTable): string[][] {
  return table.rows.map((row) => table.columns.map((column) => cellText(column, row)));
}

export const EXPORT_ROW_CAP = 5000;
export const EXPORT_CAP_MESSAGE = 'Narrow the filters to under 5,000 rows';
