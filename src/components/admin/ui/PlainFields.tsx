import { humanKey } from '../../../content/adminLabels';

function shown(value: unknown): string {
  if (value == null || value === '') return '—';
  if (Array.isArray(value)) return value.map((item) => shown(item)).join(', ');
  if (typeof value === 'object') {
    return Object.entries(value as Record<string, unknown>)
      .map(([key, item]) => `${humanKey(key)}: ${shown(item)}`)
      .join('; ');
  }
  return String(value);
}

export function PlainFields({ value }: { value: unknown }) {
  if (value == null) return <p className="text-sm text-ink-60">None.</p>;
  if (Array.isArray(value)) {
    if (value.length === 0) return <p className="text-sm text-ink-60">None.</p>;
    return (
      <ul className="space-y-2 text-sm">
        {value.map((item, index) => (
          <li key={index} className="rounded-xl bg-sand px-3 py-2">
            {typeof item === 'object' && item ? <PlainFields value={item} /> : shown(item)}
          </li>
        ))}
      </ul>
    );
  }
  if (typeof value !== 'object') return <p className="text-sm">{shown(value)}</p>;
  return (
    <dl className="grid gap-1 text-sm">
      {Object.entries(value as Record<string, unknown>).map(([key, item]) => (
        <div key={key} className="grid grid-cols-2 gap-2">
          <dt className="text-ink-60">{humanKey(key)}</dt>
          <dd>{shown(item)}</dd>
        </div>
      ))}
    </dl>
  );
}
