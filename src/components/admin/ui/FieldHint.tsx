import type { ReactNode } from 'react';
import { helpFor } from '../../../content/adminHelp';

export function FieldHint({
  helpKey,
  role = '',
  children,
}: {
  helpKey?: string;
  role?: string;
  children?: ReactNode;
}) {
  const text = children ?? (helpKey ? helpFor(helpKey, role)?.hint : undefined);
  if (!text) return null;
  return <p className="mt-1 text-xs leading-5 text-ink-60">{text}</p>;
}
