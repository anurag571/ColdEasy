import { describe, expect, it } from 'vitest';
import {
  csvField,
  exportDateLabel,
  guardSpreadsheetText,
  rupeesFromPaise,
  toCsv,
} from './exportTable';

describe('CSV quoting', () => {
  it('quotes commas, quotes and line breaks the RFC 4180 way', () => {
    expect(csvField('plain')).toBe('plain');
    expect(csvField('Nashik, MH')).toBe('"Nashik, MH"');
    expect(csvField('He said "hello"')).toBe('"He said ""hello"""');
    expect(csvField('line\nbreak')).toBe('"line\nbreak"');
  });

  it('does not use JSON.stringify for a row', () => {
    const csv = toCsv({
      columns: [
        { key: 'name', label: 'Name' },
        { key: 'note', label: 'Note' },
      ],
      rows: [{ name: 'Ravi, Kumar', note: 'He said "ok"' }],
    });
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain('"Ravi, Kumar"');
    expect(csv).toContain('"He said ""ok"""');
    expect(csv).not.toContain('\\"');
  });
});

describe('formula injection guard', () => {
  it('prefixes text that spreadsheet apps would treat as a formula', () => {
    expect(guardSpreadsheetText('=1+1')).toBe("'=1+1");
    expect(guardSpreadsheetText('+cmd')).toBe("'+cmd");
    expect(guardSpreadsheetText('-2')).toBe("'-2");
    expect(guardSpreadsheetText('@SUM(A1)')).toBe("'@SUM(A1)");
    expect(guardSpreadsheetText('\tsecret')).toBe("'\tsecret");
    expect(guardSpreadsheetText('\rsecret')).toBe("'\rsecret");
    expect(guardSpreadsheetText('Nashik')).toBe('Nashik');
  });
});

describe('export money and dates', () => {
  it('writes rupees with two decimals and India time', () => {
    expect(rupeesFromPaise(225000).toFixed(2)).toBe('2250.00');
    const csv = toCsv({
      columns: [
        { key: 'total', label: 'Total', format: 'money' },
        { key: 'created', label: 'Created', format: 'date' },
      ],
      rows: [{ total: 225000, created: '2026-12-21T14:33:00.000Z' }],
    });
    expect(csv).toContain('2250.00');
    expect(csv).not.toMatch(/paise/i);
    expect(exportDateLabel('2026-12-21T14:33:00.000Z')).toBe('21 Dec 2026, 8:03 pm');
    expect(csv).toContain('21 Dec 2026, 8:03 pm');
  });
});
