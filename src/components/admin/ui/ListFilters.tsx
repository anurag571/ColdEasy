import { useState, type ReactNode } from 'react';
import { Button } from './primitives';

export type FilterOption = { value: string; label: string };

export type FilterControl =
  | { kind: 'select'; key: string; label: string; options: FilterOption[] }
  | { kind: 'dateRange'; fromKey?: string; toKey?: string }
  | { kind: 'checkbox'; key: string; label: string };

export function ListFilters({
  searchPlaceholder,
  searchValue,
  onSearch,
  controls,
  values,
  onChange,
  onClear,
  shown,
  total,
  noun,
  empty,
  extra,
}: {
  searchPlaceholder: string;
  searchValue: string;
  onSearch: (value: string) => void;
  controls: FilterControl[];
  values: Record<string, string>;
  onChange: (key: string, value: string) => void;
  onClear: () => void;
  shown: number;
  total: number;
  noun: string;
  empty?: ReactNode;
  extra?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const active = Object.values(values).filter(Boolean).length;
  const filteredEmpty = total === 0 && active > 0;

  const fields = (
    <>
      <label className="block w-full text-sm md:min-w-[16rem] md:flex-1 md:basis-64">
        <span className="sr-only">Search</span>
        <input
          className="min-h-11 w-full rounded-full border border-ink/15 bg-white px-4 text-sm"
          placeholder={searchPlaceholder}
          value={searchValue}
          onChange={(event) => onSearch(event.target.value)}
        />
      </label>
      {controls.map((control) => {
        if (control.kind === 'dateRange') {
          const fromKey = control.fromKey ?? 'from';
          const toKey = control.toKey ?? 'to';
          return (
            <div key={`${fromKey}-${toKey}`} className="flex shrink-0 flex-wrap items-center gap-2">
              <label className="shrink-0 text-sm">
                From
                <input
                  type="date"
                  className="ml-2 min-h-11 max-w-full rounded-xl border border-ink/15 bg-white px-3 text-sm"
                  value={values[fromKey] ?? ''}
                  onChange={(event) => onChange(fromKey, event.target.value)}
                />
              </label>
              <label className="shrink-0 text-sm">
                To
                <input
                  type="date"
                  className="ml-2 min-h-11 max-w-full rounded-xl border border-ink/15 bg-white px-3 text-sm"
                  value={values[toKey] ?? ''}
                  onChange={(event) => onChange(toKey, event.target.value)}
                />
              </label>
            </div>
          );
        }
        if (control.kind === 'checkbox') {
          return (
            <label key={control.key} className="flex min-h-11 shrink-0 items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={values[control.key] === '1'}
                onChange={(event) => onChange(control.key, event.target.checked ? '1' : '')}
              />
              {control.label}
            </label>
          );
        }
        return (
          <label key={control.key} className="shrink-0 text-sm">
            <span className="sr-only">{control.label}</span>
            <select
              aria-label={control.label}
              className="min-h-11 max-w-full rounded-full border border-ink/15 bg-white px-3 text-sm"
              value={values[control.key] ?? ''}
              onChange={(event) => onChange(control.key, event.target.value)}
            >
              <option value="">{control.label}</option>
              {control.options.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
        );
      })}
      {active > 0 ? (
        <button type="button" className="shrink-0 text-sm font-semibold text-leaf underline" onClick={onClear}>
          Clear filters
        </button>
      ) : null}
    </>
  );

  return (
    <div className="no-print mb-4 space-y-3">
      <div className="flex items-center justify-between gap-2 md:hidden">
        <Button type="button" variant="secondary" onClick={() => setOpen((value) => !value)}>
          Filters ({active})
        </Button>
        {extra}
      </div>
      <div className={`${open ? 'flex' : 'hidden'} min-w-0 flex-col gap-2 md:flex md:flex-row md:flex-wrap md:items-center`}>
        {fields}
        <div className="hidden md:block">{extra}</div>
      </div>
      <p className="text-sm text-ink-60">
        Showing {shown} of {total}
      </p>
      {filteredEmpty ? (
        <div className="rounded-2xl border border-dashed border-ink/15 bg-cream px-4 py-6 text-sm text-ink">
          <p>No {noun} match these filters</p>
          <button type="button" className="mt-2 font-semibold text-leaf underline" onClick={onClear}>
            Clear filters
          </button>
        </div>
      ) : total === 0 ? (
        empty
      ) : null}
    </div>
  );
}
