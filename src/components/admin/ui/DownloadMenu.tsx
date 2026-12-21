import { useState } from 'react';
import { EXPORT_CAP_MESSAGE, EXPORT_ROW_CAP } from '../../../lib/exportTable';
import { Button } from './primitives';

export function DownloadMenu({
  disabled,
  rowCount,
  onExcel,
  onCsv,
  onPrint,
}: {
  disabled?: boolean;
  rowCount: number;
  onExcel: () => Promise<void> | void;
  onCsv: () => Promise<void> | void;
  onPrint: () => Promise<void> | void;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function run(action: () => Promise<void> | void) {
    setError('');
    if (rowCount > EXPORT_ROW_CAP) {
      setError(EXPORT_CAP_MESSAGE);
      return;
    }
    setBusy(true);
    try {
      await action();
      setOpen(false);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The download could not be made.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="no-print relative">
      <Button
        type="button"
        variant="secondary"
        disabled={disabled || busy}
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        Download
      </Button>
      {open ? (
        <div
          role="menu"
          className="absolute right-0 z-20 mt-1 grid min-w-48 gap-1 rounded-2xl border border-ink/10 bg-white p-2 shadow-sm"
        >
          <button type="button" role="menuitem" className="rounded-xl px-3 py-2 text-left text-sm hover:bg-sand" onClick={() => void run(onExcel)}>
            Excel
          </button>
          <button type="button" role="menuitem" className="rounded-xl px-3 py-2 text-left text-sm hover:bg-sand" onClick={() => void run(onCsv)}>
            CSV
          </button>
          <button type="button" role="menuitem" className="rounded-xl px-3 py-2 text-left text-sm hover:bg-sand" onClick={() => void run(onPrint)}>
            Print / Save as PDF
          </button>
        </div>
      ) : null}
      {error ? <p className="mt-1 text-xs text-chilli">{error}</p> : null}
    </div>
  );
}
