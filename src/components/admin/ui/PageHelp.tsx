import { useEffect, useId, useState } from 'react';
import { pageHelp } from '../../../content/adminHelp';

const STORAGE_PREFIX = 'ce_admin_help:';

function storedOpen(pageKey: string): boolean {
  try {
    return localStorage.getItem(`${STORAGE_PREFIX}${pageKey}`) === 'open';
  } catch {
    return false;
  }
}

function remember(pageKey: string, open: boolean) {
  try {
    localStorage.setItem(`${STORAGE_PREFIX}${pageKey}`, open ? 'open' : 'closed');
  } catch {
    // Private mode can refuse localStorage.
  }
}

export function PageHelp({ pageKey }: { pageKey: string }) {
  const bullets = pageHelp(pageKey);
  const panelId = useId();
  const [open, setOpen] = useState(() => storedOpen(pageKey));

  useEffect(() => {
    setOpen(storedOpen(pageKey));
  }, [pageKey]);
  if (bullets.length === 0) return null;

  return (
    <section className="mb-4 rounded-2xl border border-ink/10 bg-white">
      <button
        type="button"
        className="flex min-h-11 w-full items-center justify-between gap-3 px-4 py-2 text-left text-sm font-semibold text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-leaf"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => {
          const next = !open;
          setOpen(next);
          remember(pageKey, next);
        }}
      >
        How this page works
        <span aria-hidden className="text-ink-60">
          {open ? '−' : '+'}
        </span>
      </button>
      {open ? (
        <ul id={panelId} className="list-disc space-y-1 px-8 pb-4 text-sm text-ink-60">
          {bullets.map((bullet) => (
            <li key={bullet}>{bullet}</li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
