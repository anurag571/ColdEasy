import { useEffect } from 'react';
import { formatIst } from '../../../lib/format';
import { printRows, type ExportTable } from '../../../lib/exportTable';

export function PrintList({
  title,
  filters,
  staffName,
  table,
}: {
  title: string;
  filters: string;
  staffName: string;
  table: ExportTable | null;
}) {
  useEffect(() => {
    if (!table) return;
    document.body.classList.add('printing-list');
    return () => document.body.classList.remove('printing-list');
  }, [table]);
  if (!table) return null;
  const printed = formatIst(new Date().toISOString());
  const rows = printRows(table);
  return (
    <div className="print-list hidden print:block">
      <table>
        <thead>
          <tr>
            {table.columns.map((column) => (
              <th key={column.key}>{column.label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={index}>
              {row.map((cell, cellIndex) => (
                <td key={cellIndex}>{cell}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <footer className="print-list-footer">
        {title}
        {filters ? ` · ${filters}` : ''} · Printed {printed}
        {staffName ? ` · ${staffName}` : ''}
      </footer>
    </div>
  );
}
