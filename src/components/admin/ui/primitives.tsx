import { Loader2 } from 'lucide-react';
import {
  cloneElement,
  isValidElement,
  useId,
  type ButtonHTMLAttributes,
  type ReactElement,
  type ReactNode,
  type Ref,
} from 'react';
import { STATUS_TONE_CLASS, statusLabel, statusTone } from '../../../lib/statusStyle';
import { FieldHint } from './FieldHint';
import { InfoTip } from './InfoTip';

export function BrandBar({ className = '' }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={`inline-block w-1 shrink-0 self-stretch rounded-full bg-[linear-gradient(to_bottom,#487537,#9FA738,#F0A023,#4FB8CC)] ${className}`}
    />
  );
}

export function Card({
  title,
  actions,
  children,
  className = '',
  headingId,
  headingRef,
  headingTabIndex,
}: {
  title?: string;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  headingId?: string;
  headingRef?: Ref<HTMLHeadingElement>;
  headingTabIndex?: number;
}) {
  return (
    <section className={`rounded-2xl border border-ink/8 bg-white shadow-sm ${className}`}>
      {title || actions ? (
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-ink/8 px-4 py-3">
          {title ? (
            <h2
              id={headingId}
              ref={headingRef}
              tabIndex={headingTabIndex}
              className={`flex items-stretch gap-2 font-heading text-base font-semibold text-ink outline-none focus:outline focus:outline-2 focus:outline-offset-2 focus:outline-leaf ${headingTabIndex != null ? 'scroll-mt-28' : ''}`}
            >
              <BrandBar />
              {title}
            </h2>
          ) : (
            <span />
          )}
          {actions}
        </header>
      ) : null}
      <div className="p-4">{children}</div>
    </section>
  );
}

export function PageHeader({
  title,
  help,
  breadcrumbs,
  actions,
}: {
  title: string;
  help?: string;
  breadcrumbs?: { label: string; href?: string }[];
  actions?: ReactNode;
}) {
  return (
    <header className="mb-4 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        {breadcrumbs && breadcrumbs.length > 0 ? (
          <nav aria-label="Breadcrumb" className="mb-1 text-xs text-ink-60">
            {breadcrumbs.map((crumb, index) => (
              <span key={`${crumb.label}-${index}`}>
                {index > 0 ? <span aria-hidden> / </span> : null}
                {crumb.href ? (
                  <a className="underline" href={crumb.href}>
                    {crumb.label}
                  </a>
                ) : (
                  <span>{crumb.label}</span>
                )}
              </span>
            ))}
          </nav>
        ) : null}
        <h1 className="flex items-stretch gap-2 font-heading text-2xl font-bold normal-case text-ink">
          <BrandBar />
          {title}
        </h1>
        {help ? <p className="mt-1 max-w-2xl text-sm text-ink-60">{help}</p> : null}
      </div>
      {actions}
    </header>
  );
}

export function StatTile({
  label,
  value,
  sub,
  href,
  accent = 'leaf',
}: {
  label: string;
  value: number;
  sub?: string;
  href: string;
  accent?: 'leaf' | 'marigold' | 'sky' | 'chilli' | 'olive';
}) {
  const quiet = value === 0;
  const bar = {
    leaf: 'bg-leaf',
    marigold: 'bg-marigold',
    sky: 'bg-sky',
    chilli: 'bg-chilli',
    olive: 'bg-olive',
  }[accent];
  return (
    <a
      href={href}
      className="block rounded-2xl border border-ink/8 bg-white p-4 shadow-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-leaf"
    >
      {quiet ? (
        <span className="mb-3 block h-1 w-10" aria-hidden />
      ) : (
        <span className={`mb-3 block h-1 w-10 rounded-full ${bar}`} aria-hidden />
      )}
      <p
        className={`font-heading text-3xl font-bold tabular-nums ${quiet ? 'text-ink-40' : 'text-ink'}`}
      >
        {value}
      </p>
      <p className="mt-1 text-sm font-semibold text-ink">{label}</p>
      {sub ? <p className="mt-1 text-xs text-ink-60">{sub}</p> : null}
    </a>
  );
}

export function StatusBadge({ code }: { code: string }) {
  const label = statusLabel(code);
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-semibold ${STATUS_TONE_CLASS[statusTone(code)]}`}
    >
      {label}
    </span>
  );
}

export function Button({
  variant = 'primary',
  loading = false,
  className = '',
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  loading?: boolean;
}) {
  const look = {
    primary: 'bg-leaf text-white hover:bg-[#3b612d]',
    secondary: 'border border-solid border-ink/20 bg-white text-ink hover:bg-sand',
    ghost: 'text-ink hover:bg-sand',
    danger: 'bg-chilli text-white hover:bg-[#c91f1f]',
  }[variant];
  const { disabled, type, ...rest } = props;
  return (
    <button
      {...rest}
      type={type ?? 'button'}
      disabled={disabled || loading}
      className={`inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-full px-4 text-sm font-semibold transition hover:brightness-[0.97] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-leaf active:scale-[0.98] motion-reduce:transition-none motion-reduce:active:scale-100 disabled:cursor-not-allowed disabled:opacity-60 ${look} ${className}`}
    >
      {loading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
      {children}
    </button>
  );
}

export function Field({
  label,
  help,
  helpKey,
  role = '',
  error,
  required,
  className = '',
  children,
}: {
  label: string;
  help?: string;
  helpKey?: string;
  role?: string;
  error?: string;
  required?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const generatedId = useId();
  let controlId = generatedId;
  let control = children;
  if (isValidElement<{ id?: string; 'aria-required'?: boolean }>(children)) {
    controlId = children.props.id || generatedId;
    const extra: { id?: string; 'aria-required'?: boolean } = {};
    if (!children.props.id) extra.id = controlId;
    if (required) extra['aria-required'] = true;
    if (Object.keys(extra).length > 0) {
      control = cloneElement(
        children as ReactElement<{ id?: string; 'aria-required'?: boolean }>,
        extra,
      );
    }
  }
  return (
    <div className={`block text-sm text-ink ${className}`}>
      <div className="flex items-center gap-1">
        <label htmlFor={controlId}>{label}</label>
        {required ? <span className="text-xs font-normal text-chilli">Required</span> : null}
        {helpKey ? <InfoTip helpKey={helpKey} role={role} /> : null}
      </div>
      <div className="mt-1">{control}</div>
      {helpKey ? (
        <FieldHint helpKey={helpKey} role={role} />
      ) : help ? (
        <FieldHint>{help}</FieldHint>
      ) : null}
      {error ? <span className="mt-1 block text-xs text-chilli">{error}</span> : null}
    </div>
  );
}

export function Tabs({
  tabs,
  value,
  onChange,
}: {
  tabs: { id: string; label: string }[];
  value: string;
  onChange: (id: string) => void;
}) {
  return (
    <div className="mb-4 flex w-full min-w-0 max-w-full flex-wrap gap-1" role="tablist">
      {tabs.map((tab) => (
        <button
          key={tab.id}
          type="button"
          role="tab"
          aria-selected={value === tab.id}
          className={`min-h-11 rounded-full px-3 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-leaf ${value === tab.id ? 'bg-ink text-cream' : 'bg-white text-ink'}`}
          onClick={() => onChange(tab.id)}
        >
          {tab.label}
        </button>
      ))}
    </div>
  );
}

export function Skeleton({ className = '' }: { className?: string }) {
  return <div className={`animate-pulse rounded-xl bg-ink/10 ${className}`} aria-hidden />;
}

export function Timeline({ items }: { items: { title: string; actor?: string; time?: string }[] }) {
  if (items.length === 0) return null;
  return (
    <ol className="space-y-3">
      {items.map((item, index) => (
        <li key={`${item.time}-${index}`} className="flex gap-3 text-sm">
          <span className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full bg-leaf" aria-hidden />
          <span>
            <span className="block font-semibold text-ink">{item.title}</span>
            <span className="text-xs text-ink-60">
              {[item.actor, item.time].filter(Boolean).join(' · ')}
            </span>
          </span>
        </li>
      ))}
    </ol>
  );
}

export function DataTable({
  columns,
  rows,
  loading,
  empty,
  zebra = false,
  cards,
}: {
  columns: {
    key: string;
    label: string;
    align?: 'left' | 'right';
    render: (row: Record<string, unknown>) => ReactNode;
  }[];
  rows: Record<string, unknown>[];
  loading?: boolean;
  empty?: ReactNode;
  zebra?: boolean;
  cards?: (row: Record<string, unknown>) => ReactNode;
}) {
  function openRow(row: Record<string, unknown>) {
    const href = typeof row.href === 'string' ? row.href : '';
    const onClick = typeof row.onClick === 'function' ? (row.onClick as () => void) : undefined;
    if (href) window.location.assign(href);
    else onClick?.();
  }

  return (
    <>
      {cards ? (
        <div className="space-y-2 sm:hidden">
          {loading
            ? Array.from({ length: 4 }, (_, index) => (
                <Skeleton key={index} className="h-28 w-full" />
              ))
            : rows.map((row, index) => {
                const selected = row.selected === true;
                const anchor = typeof row.anchorId === 'string' ? row.anchorId : '';
                return (
                <article
                  key={String(row.key ?? index)}
                  data-admin-row={anchor || undefined}
                  aria-current={selected ? 'true' : undefined}
                  className={`scroll-mt-28 rounded-2xl border p-3 text-sm shadow-sm ${selected ? 'border-sky bg-sky-light' : 'border-ink/8 bg-white'} ${typeof row.href === 'string' || typeof row.onClick === 'function' ? 'cursor-pointer' : ''}`}
                  onClick={() => openRow(row)}
                >
                  {cards(row)}
                </article>
                );
              })}
          {!loading && rows.length === 0 ? (
            <div className="rounded-2xl border border-ink/8 bg-white px-4 py-8 shadow-sm">
              {empty}
            </div>
          ) : null}
        </div>
      ) : null}
      <div
        className={`${cards ? 'hidden sm:block' : ''} min-w-0 max-w-full overflow-x-auto rounded-2xl border border-ink/8 bg-white shadow-sm`}
      >
        <table className="w-full text-left text-sm">
          <thead className="sticky top-0 bg-sand text-xs text-ink-60">
            <tr>
              {columns.map((column) => (
                <th
                  key={column.key}
                  className={`px-3 py-2 font-semibold ${column.align === 'right' ? 'text-right' : ''}`}
                >
                  {column.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {loading
              ? Array.from({ length: 6 }, (_, index) => (
                  <tr key={index}>
                    {columns.map((column) => (
                      <td key={column.key} className="px-3 py-3">
                        <Skeleton className="h-4 w-full" />
                      </td>
                    ))}
                  </tr>
                ))
              : rows.map((row, index) => {
                  const href = typeof row.href === 'string' ? row.href : '';
                  const onClick =
                    typeof row.onClick === 'function' ? (row.onClick as () => void) : undefined;
                  const selected = row.selected === true;
                  const anchor = typeof row.anchorId === 'string' ? row.anchorId : '';
                  return (
                    <tr
                      key={String(row.key ?? index)}
                      data-admin-row={anchor || undefined}
                      aria-selected={selected || undefined}
                      className={`scroll-mt-28 ${zebra && index % 2 === 1 ? 'bg-sand/60' : ''} ${href || onClick ? 'cursor-pointer hover:bg-leaf-light/40' : 'hover:bg-sand/80'} ${String(row.rowClass ?? '')} ${selected ? 'bg-sky-light ring-2 ring-inset ring-sky' : ''}`}
                      onClick={() => openRow(row)}
                    >
                      {columns.map((column) => (
                        <td
                          key={column.key}
                          className={`border-t border-ink/8 px-3 py-2 break-words ${column.align === 'right' ? 'text-right tabular-nums' : ''}`}
                        >
                          {href && column.key === columns[0]?.key ? (
                            <a className="font-semibold" href={href}>
                              {column.render(row)}
                            </a>
                          ) : (
                            column.render(row)
                          )}
                        </td>
                      ))}
                    </tr>
                  );
                })}
          </tbody>
        </table>
        {!loading && rows.length === 0 ? <div className="px-4 py-8">{empty}</div> : null}
      </div>
    </>
  );
}
