import type { ReactNode } from 'react';
import { formatInrFromPaise, formatIst } from '../../lib/format';
import { PageHelp } from './ui/PageHelp';
import { PageHeader } from './ui/primitives';

export function AdminPage({
  title,
  help,
  pageKey,
  actions,
  children,
}: {
  title: string;
  help?: string;
  pageKey?: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-6 pb-28 md:pb-8">
      <PageHeader title={title} help={help} actions={actions} />
      {pageKey ? <PageHelp pageKey={pageKey} /> : null}
      {children}
    </div>
  );
}

export function StatCard({
  count,
  title,
  help,
  href,
}: {
  count: number;
  title: string;
  help: string;
  href: string;
}) {
  return (
    <a
      href={href}
      className="block rounded-2xl border border-ink/10 bg-cream p-4 hover:border-leaf"
    >
      <p className="font-heading text-3xl font-bold text-ink">{count}</p>
      <p className="mt-1 font-heading text-sm font-semibold uppercase text-ink">{title}</p>
      <p className="mt-1 text-sm text-ink-60">{help}</p>
    </a>
  );
}

export function EmptyState({ children }: { children: ReactNode }) {
  return (
    <p className="rounded-2xl border border-dashed border-ink/15 bg-cream px-4 py-8 text-sm text-ink-60">
      {children}
    </p>
  );
}

export function ConfirmDialog({
  open,
  title,
  body,
  confirmLabel,
  busy,
  danger,
  reason,
  onReason,
  reasonMin = 0,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  body: string;
  confirmLabel: string;
  busy?: boolean;
  danger?: boolean;
  reason?: string;
  onReason?: (value: string) => void;
  reasonMin?: number;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  if (!open) return null;
  const reasonShort = onReason ? (reason ?? '').trim().length < reasonMin : false;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/40 sm:items-center">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirm-title"
        className="w-full max-w-md rounded-t-3xl bg-cream p-5 sm:rounded-3xl"
      >
        <h2 id="confirm-title" className="font-heading text-lg font-bold text-ink">
          {title}
        </h2>
        <p className="mt-2 text-sm text-ink">{body}</p>
        {onReason && (
          <label className="mt-3 block text-sm">
            Reason
            <textarea
              className="mt-1 w-full min-w-0 rounded-xl border border-ink/15 bg-white px-3 py-2"
              value={reason ?? ''}
              onChange={(event) => onReason(event.target.value)}
            />
            {reasonMin > 0 && (
              <span className="mt-1 block text-xs text-ink-60">
                At least {reasonMin} characters.
              </span>
            )}
          </label>
        )}
        <div className="sticky bottom-0 mt-4 flex gap-2 bg-cream pt-2">
          <button
            type="button"
            className="flex-1 rounded-full border border-ink/15 px-4 py-3 text-sm"
            onClick={onCancel}
          >
            Cancel
          </button>
          <button
            type="button"
            className={`flex-1 rounded-full px-4 py-3 text-sm font-semibold disabled:opacity-50 ${danger ? 'bg-chilli text-white' : 'bg-leaf text-white'}`}
            disabled={busy || reasonShort}
            onClick={onConfirm}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

export function Money({ paise }: { paise: number }) {
  return <span className="tabular-nums">{formatInrFromPaise(paise)}</span>;
}

export function IstTime({ iso }: { iso: string }) {
  return <time dateTime={iso}>{formatIst(iso)}</time>;
}

export function plainStaffError(message: string): string {
  const cleaned = message.replace(/^.*ERROR:\s*/i, '').replace(/\s+$/, '');
  return cleaned || 'That did not save. Try again.';
}
