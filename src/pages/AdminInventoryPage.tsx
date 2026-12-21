import { useCallback, useEffect, useState } from 'react';
import { AdminLayout } from '../components/admin/AdminLayout';
import { AdminPage, ConfirmDialog, EmptyState, IstTime, plainStaffError } from '../components/admin/AdminBits';
import { useAdminToast } from '../components/admin/ui/Toast';
import { StatusBadge } from '../components/admin/ui/primitives';
import { DownloadMenu } from '../components/admin/ui/DownloadMenu';
import { ListFilters } from '../components/admin/ui/ListFilters';
import { PrintList } from '../components/admin/ui/PrintList';
import { rememberAdminReturn, useRememberAdminReturn } from '../lib/adminReturn';
import { historyExportTable, inventoryExportTable } from '../lib/adminListExports';
import { downloadListCsv, downloadListExcel, labelledFilters } from '../lib/listDownload';
import { callListRpc, staffDisplayName } from '../lib/listRpc';
import { supabase } from '../lib/supabase';
import { useAdminSession } from '../lib/useAdminSession';
import { useListFilters } from '../lib/useListFilters';
import { orderLabel } from '../lib/format';
import type { ExportTable } from '../lib/exportTable';

const FILTER_KEYS = ['q', 'location', 'low', 'movement', 'from', 'to', 'filter'] as const;

type InventoryRow = {
  product_name: string;
  variant_label: string | null;
  sku: string;
  stock_qty: number;
  low_stock_at: number;
  status: string;
  last_at: string | null;
  last_reason: string | null;
  last_actor: string | null;
  ledger_sum: number;
};

type HistoryRow = {
  id: number;
  created_at: string;
  delta: number;
  reason: string;
  note: string | null;
  actor_name: string | null;
  order_no: string | null;
  sku?: string;
};

const REASONS = [
  { id: 'received', label: 'Received', needsNote: false },
  { id: 'return', label: 'Customer return', needsNote: false },
  { id: 'manual_adjust', label: 'Manual adjustment', needsNote: true },
  { id: 'damage', label: 'Damage', needsNote: true },
  { id: 'correction', label: 'Correction', needsNote: true },
] as const;

type ReasonId = (typeof REASONS)[number]['id'];

export function AdminInventoryPage() {
  const session = useAdminSession();
  const canAdjust = session.status === 'ready' && (session.role === 'owner' || session.role === 'operations' || session.role === 'developer');
  const [rows, setRows] = useState<InventoryRow[]>([]);
  const [total, setTotal] = useState(0);
  const [historyRows, setHistoryRows] = useState<HistoryRow[]>([]);
  const toast = useAdminToast();
  const filters = useListFilters(FILTER_KEYS, '#/admin/inventory');
  const filter = (filters.values.filter === 'low' || filters.values.filter === 'wrong' ? filters.values.filter : filters.values.low === '1' ? 'low' : 'all') as 'all' | 'low' | 'wrong';
  const [adjusting, setAdjusting] = useState<InventoryRow | null>(null);
  const [levelFor, setLevelFor] = useState<InventoryRow | null>(null);
  const [historyFor, setHistoryFor] = useState<InventoryRow | null>(null);
  const [printTable, setPrintTable] = useState<ExportTable | null>(null);
  const [staffName, setStaffName] = useState('');

  useRememberAdminReturn(session.status);

  const load = useCallback(async () => {
    if (session.status !== 'ready') return;
    const result = await callListRpc('admin_inventory_list', { p_filters: filters.values });
    if (!result.ok) {
      toast(result.error, 'error');
      setRows([]);
      setTotal(0);
      return;
    }
    setRows(result.list.rows as unknown as InventoryRow[]);
    setTotal(result.list.total);
    if (filters.values.movement || filters.values.from || filters.values.to) {
      const history = await callListRpc('admin_stock_history_list', { p_filters: filters.values, p_limit: 50, p_offset: 0 });
      setHistoryRows(history.ok ? (history.list.rows as unknown as HistoryRow[]) : []);
    } else {
      setHistoryRows([]);
    }
  }, [session.status, toast, filters.values]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (session.status === 'ready') void staffDisplayName(session.userId).then(setStaffName);
  }, [session]);

  const visible = rows;

  async function exportRows(): Promise<ExportTable> {
    if (filters.values.movement || filters.values.from || filters.values.to) {
      const history = await callListRpc('admin_stock_history_list', { p_filters: filters.values, p_limit: 5000, p_offset: 0 });
      if (!history.ok) throw new Error(history.error);
      return historyExportTable(history.list.rows);
    }
    const result = await callListRpc('admin_inventory_list', { p_filters: filters.values });
    if (!result.ok) throw new Error(result.error);
    return inventoryExportTable(result.list.rows);
  }

  if (session.status !== 'ready') {
    const message =
      session.status === 'loading'
        ? 'Checking your staff session…'
        : session.status === 'needs_mfa'
          ? 'Finish two-step verification before opening inventory.'
          : session.status === 'no_role'
            ? 'This account has no admin role.'
            : 'Sign in on the staff page to see inventory.';
    return (
      <main className="mx-auto max-w-lg px-4 py-16 text-center">
        <p className="text-sm text-ink">{message}</p>
        <a href="/#/admin" className="mt-4 inline-block text-sm font-semibold text-leaf underline" onClick={rememberAdminReturn}>
          Go to staff sign-in
        </a>
      </main>
    );
  }

  return (
    <AdminLayout>
      <AdminPage
        title="Inventory"
        help="Stock changes are written to a ledger. The quantity on the product updates only from that ledger."
        actions={
          <DownloadMenu
            rowCount={total}
            onExcel={async () => { await downloadListExcel('inventory', await exportRows()); }}
            onCsv={async () => { downloadListCsv('inventory', await exportRows()); }}
            onPrint={async () => { setPrintTable(await exportRows()); window.setTimeout(() => window.print(), 50); }}
          />
        }
      >
        <div className="list-screen">
        <div className="mb-4 flex w-full min-w-0 max-w-full flex-wrap rounded-full border border-ink/8 bg-white p-1 shadow-sm">
          {(['all', 'low', 'wrong'] as const).map((item) => (
            <button
              key={item}
              type="button"
              className={`min-h-11 rounded-full px-3 text-sm ${filter === item ? 'bg-ink text-cream' : 'text-ink'}`}
              onClick={() => filters.setFilter('filter', item === 'all' ? '' : item)}
            >
              {item === 'all' ? 'All' : item === 'low' ? 'Low stock' : 'Wrong status'}
            </button>
          ))}
        </div>
        <ListFilters
          searchPlaceholder="Product or SKU"
          searchValue={filters.searchDraft}
          onSearch={filters.setSearchDraft}
          controls={[
            { kind: 'select', key: 'location', label: 'Location', options: [{ value: 'main', label: 'Main store' }] },
            { kind: 'checkbox', key: 'low', label: 'Low stock only' },
            { kind: 'select', key: 'movement', label: 'Movement type', options: [
              { value: 'received', label: 'Received' },
              { value: 'return', label: 'Customer return' },
              { value: 'manual_adjust', label: 'Manual adjustment' },
              { value: 'damage', label: 'Damage' },
              { value: 'correction', label: 'Correction' },
              { value: 'sale', label: 'Sale' },
            ] },
            { kind: 'dateRange' },
          ]}
          values={filters.values}
          onChange={filters.setFilter}
          onClear={filters.clear}
          shown={visible.length}
          total={total}
          noun="inventory rows"
        />
        {visible.length === 0 ? (
          <EmptyState>{filter === 'all' ? 'No variants yet.' : 'Nothing in this filter.'}</EmptyState>
        ) : (
          <>
            <div className="hidden overflow-x-auto rounded-2xl border border-ink/8 bg-white shadow-sm md:block">
              <table className="w-full text-left text-sm">
                <thead className="text-xs uppercase text-ink-60">
                  <tr>
                    <th className="py-2">Product</th>
                    <th>SKU</th>
                    <th>Stock</th>
                    <th>Low at</th>
                    <th>Status</th>
                    <th>Last movement</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {visible.map((row) => (
                    <RowView key={row.sku} row={row} canAdjust={canAdjust} onAdjust={setAdjusting} onLevel={setLevelFor} onHistory={setHistoryFor} />
                  ))}
                </tbody>
              </table>
            </div>
            <ul className="space-y-3 md:hidden">
              {visible.map((row) => (
                <li key={row.sku} className="rounded-2xl border border-ink/8 bg-white p-4 shadow-sm">
                  <CardBody row={row} canAdjust={canAdjust} onAdjust={setAdjusting} onLevel={setLevelFor} onHistory={setHistoryFor} />
                </li>
              ))}
            </ul>
          </>
        )}
        {historyRows.length > 0 ? (
          <ul className="mt-4 space-y-2 text-sm">
            {historyRows.map((row) => (
              <li key={row.id} className="rounded-2xl border border-ink/8 bg-white px-4 py-3">
                {row.sku} · {orderLabel(row.reason)} · {row.delta}
              </li>
            ))}
          </ul>
        ) : null}
        </div>
        <PrintList title="Inventory" filters={labelledFilters(filters.values, { q: 'Search', location: 'Location', low: 'Low stock', movement: 'Movement', from: 'From', to: 'To', filter: 'View' })} staffName={staffName} table={printTable} />
      </AdminPage>
      {adjusting && (
        <AdjustDialog
          row={adjusting}
          onClose={() => setAdjusting(null)}
          onSaved={async () => {
            setAdjusting(null);
            await load();
          }}
        />
      )}
      {levelFor && (
        <LevelDialog
          row={levelFor}
          onClose={() => setLevelFor(null)}
          onSaved={async () => {
            setLevelFor(null);
            await load();
          }}
        />
      )}
      {historyFor && <HistoryDrawer row={historyFor} onClose={() => setHistoryFor(null)} />}
    </AdminLayout>
  );
}

function mismatch(row: InventoryRow): boolean {
  return row.ledger_sum !== row.stock_qty;
}

function CardBody({
  row,
  canAdjust,
  onAdjust,
  onLevel,
  onHistory,
}: {
  row: InventoryRow;
  canAdjust: boolean;
  onAdjust: (row: InventoryRow) => void;
  onLevel: (row: InventoryRow) => void;
  onHistory: (row: InventoryRow) => void;
}) {
  return (
    <>
      <p className="font-semibold text-ink">{row.product_name}</p>
      <p className="text-xs text-ink-60">{row.variant_label || 'Default'} · {row.sku}</p>
      {mismatch(row) && (
        <p className="mt-2 rounded-xl bg-chilli/10 px-3 py-2 text-xs text-chilli">
          Ledger total {row.ledger_sum} does not match stock {row.stock_qty}. Do not adjust until this is checked.
        </p>
      )}
      <p className="mt-2 flex flex-wrap items-center gap-2 text-sm">Stock {row.stock_qty} · low at {row.low_stock_at} · <StatusBadge code={row.status} /></p>
      <p className="text-xs text-ink-60">
        {row.last_at ? (
          <>
            Last: {row.last_reason} {row.last_actor ? `by ${row.last_actor}` : ''} <IstTime iso={row.last_at} />
          </>
        ) : (
          'No movements yet'
        )}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        {canAdjust && (
          <button type="button" className="rounded-full bg-leaf px-3 py-2 text-xs font-semibold text-white" onClick={() => onAdjust(row)}>
            Adjust
          </button>
        )}
        {canAdjust && (
          <button type="button" className="rounded-full border border-ink/15 px-3 py-2 text-xs" onClick={() => onLevel(row)}>
            Set low-stock level
          </button>
        )}
        <button type="button" className="rounded-full border border-ink/15 px-3 py-2 text-xs" onClick={() => onHistory(row)}>
          History
        </button>
      </div>
    </>
  );
}

function RowView(props: {
  row: InventoryRow;
  canAdjust: boolean;
  onAdjust: (row: InventoryRow) => void;
  onLevel: (row: InventoryRow) => void;
  onHistory: (row: InventoryRow) => void;
}) {
  const { row } = props;
  return (
    <>
      {mismatch(row) && (
        <tr>
          <td colSpan={7} className="bg-chilli/10 px-2 py-2 text-xs text-chilli">
            {row.sku}: ledger total {row.ledger_sum} does not match stock {row.stock_qty}.
          </td>
        </tr>
      )}
      <tr className="border-t border-ink/10">
        <td className="py-3">
          {row.product_name}
          <span className="block text-xs text-ink-60">{row.variant_label || 'Default'}</span>
        </td>
        <td>{row.sku}</td>
        <td>{row.stock_qty}</td>
        <td>{row.low_stock_at}</td>
        <td><StatusBadge code={row.status} /></td>
        <td className="text-xs text-ink-60">
          {row.last_at ? (
            <>
              {row.last_reason} {row.last_actor ? `· ${row.last_actor}` : ''} · <IstTime iso={row.last_at} />
            </>
          ) : (
            '—'
          )}
        </td>
        <td className="space-x-2 text-right">
          {props.canAdjust && (
            <button type="button" className="text-xs font-semibold text-leaf underline" onClick={() => props.onAdjust(row)}>
              Adjust
            </button>
          )}
          {props.canAdjust && (
            <button type="button" className="text-xs underline" onClick={() => props.onLevel(row)}>
              Low-stock
            </button>
          )}
          <button type="button" className="text-xs underline" onClick={() => props.onHistory(row)}>
            History
          </button>
        </td>
      </tr>
    </>
  );
}

function AdjustDialog({ row, onClose, onSaved }: { row: InventoryRow; onClose: () => void; onSaved: () => void }) {
  const [delta, setDelta] = useState(1);
  const [reason, setReason] = useState<ReasonId>('received');
  const [note, setNote] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const needsNote = REASONS.find((item) => item.id === reason)?.needsNote ?? false;
  const next = row.stock_qty + delta;
  const blocked =
    delta === 0
      ? 'The change is zero. Enter how many to add or remove.'
      : next < 0
        ? 'That would take stock below zero. Use a smaller number.'
        : needsNote && note.trim() === ''
          ? 'This reason needs a note so the ledger stays clear.'
          : '';

  async function save() {
    if (!supabase || blocked) return;
    setBusy(true);
    setError('');
    const { error: rpcError } = await supabase.rpc('admin_adjust_stock', {
      p_sku: row.sku,
      p_delta: delta,
      p_reason: reason,
      p_note: note.trim(),
    });
    setBusy(false);
    if (rpcError) {
      setConfirming(false);
      setError(plainStaffError(rpcError.message));
      return;
    }
    onSaved();
  }

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-ink/40 sm:items-center">
      <div role="dialog" aria-modal="true" aria-labelledby="adjust-title" className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-cream p-5 sm:rounded-3xl">
        <h2 id="adjust-title" className="font-heading text-lg font-bold text-ink">Adjust {row.sku}</h2>
        <p className="mt-1 text-sm text-ink-60">Stock is {row.stock_qty}. After this change it will be {next < 0 ? 'below zero' : next}.</p>
        <label className="mt-4 block text-sm">
          How many
          <span className="mt-1 flex gap-2">
            <button type="button" className="rounded-full border border-ink/15 px-3 py-2" onClick={() => setDelta((value) => value - 1)} aria-label="Decrease">
              −
            </button>
            <input
              className="w-full rounded-xl border border-ink/15 px-3 py-2"
              inputMode="numeric"
              value={delta}
              onChange={(event) => setDelta(Number(event.target.value))}
            />
            <button type="button" className="rounded-full border border-ink/15 px-3 py-2" onClick={() => setDelta((value) => value + 1)} aria-label="Increase">
              +
            </button>
          </span>
          <span className="mt-1 block text-xs text-ink-60">Positive adds stock. Negative removes it.</span>
        </label>
        <label className="mt-4 block text-sm">
          Reason
          <select className="mt-1 w-full rounded-xl border border-ink/15 px-3 py-2" value={reason} onChange={(event) => setReason(event.target.value as ReasonId)}>
            {REASONS.map((item) => (
              <option key={item.id} value={item.id}>{item.label}</option>
            ))}
          </select>
          <span className="mt-1 block text-xs text-ink-60">Pick the reason that matches what happened. Sales are recorded by the order desk, not here.</span>
        </label>
        <label className="mt-4 block text-sm">
          Note
          <textarea className="mt-1 w-full rounded-xl border border-ink/15 px-3 py-2" rows={3} maxLength={500} value={note} onChange={(event) => setNote(event.target.value)} />
          <span className="mt-1 block text-xs text-ink-60">
            {needsNote ? 'Required for this reason. Say what happened, in one or two lines.' : 'Optional. Useful when someone else reads the ledger later.'}
          </span>
        </label>
        {error && <p className="mt-3 text-sm text-chilli">{error}</p>}
        <div className="sticky bottom-0 mt-4 flex gap-2 bg-cream pt-2">
          <button type="button" className="flex-1 rounded-full border border-ink/15 px-4 py-3 text-sm" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="flex-1 rounded-full bg-leaf px-4 py-3 text-sm font-semibold text-white disabled:opacity-50"
            disabled={Boolean(blocked)}
            title={blocked || undefined}
            onClick={() => setConfirming(true)}
          >
            Save
          </button>
        </div>
        {blocked && <p className="mt-2 text-xs text-ink-60">{blocked}</p>}
      </div>
      <ConfirmDialog
        open={confirming}
        title="Save this stock change?"
        body={`${delta > 0 ? 'Add' : 'Remove'} ${Math.abs(delta)} on ${row.sku} (${REASONS.find((item) => item.id === reason)?.label}). Stock becomes ${next}.`}
        confirmLabel="Save change"
        busy={busy}
        onCancel={() => setConfirming(false)}
        onConfirm={save}
      />
    </div>
  );
}

function LevelDialog({ row, onClose, onSaved }: { row: InventoryRow; onClose: () => void; onSaved: () => void }) {
  const [level, setLevel] = useState(row.low_stock_at);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const blocked = level < 0 || level > 10000 || Number.isNaN(level) ? 'Use a whole number from 0 to 10000.' : '';

  async function save() {
    if (!supabase || blocked) return;
    setBusy(true);
    const { error: rpcError } = await supabase.rpc('admin_set_low_stock', { p_sku: row.sku, p_level: level });
    setBusy(false);
    if (rpcError) {
      setError(plainStaffError(rpcError.message));
      return;
    }
    onSaved();
  }

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-ink/40 sm:items-center">
      <div role="dialog" aria-modal="true" className="w-full max-w-md rounded-t-3xl bg-cream p-5 sm:rounded-3xl">
        <h2 className="font-heading text-lg font-bold text-ink">Low-stock level for {row.sku}</h2>
        <label className="mt-4 block text-sm">
          Warn when stock is at or below
          <input className="mt-1 w-full rounded-xl border border-ink/15 px-3 py-2" inputMode="numeric" value={level} onChange={(event) => setLevel(Number(event.target.value))} />
          <span className="mt-1 block text-xs text-ink-60">Default for new variants is 2, unless shop settings say otherwise. This does not change the quantity.</span>
        </label>
        {error && <p className="mt-3 text-sm text-chilli">{error}</p>}
        <div className="sticky bottom-0 mt-4 flex gap-2 bg-cream pt-2">
          <button type="button" className="flex-1 rounded-full border border-ink/15 px-4 py-3 text-sm" onClick={onClose}>Cancel</button>
          <button type="button" className="flex-1 rounded-full bg-leaf px-4 py-3 text-sm font-semibold text-white disabled:opacity-50" disabled={Boolean(blocked) || busy} title={blocked || undefined} onClick={save}>
            Save level
          </button>
        </div>
        {blocked && <p className="mt-2 text-xs text-ink-60">{blocked}</p>}
      </div>
    </div>
  );
}

function HistoryDrawer({ row, onClose }: { row: InventoryRow; onClose: () => void }) {
  const [rows, setRows] = useState<HistoryRow[]>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!supabase) return;
    supabase.rpc('admin_stock_history', { p_sku: row.sku, p_limit: 50, p_offset: 0 }).then(({ data, error: rpcError }) => {
      if (rpcError) {
        setError(plainStaffError(rpcError.message));
        return;
      }
      setRows((data ?? []) as HistoryRow[]);
    });
  }, [row.sku]);

  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-ink/40">
      <button type="button" className="hidden flex-1 sm:block" aria-label="Close history" onClick={onClose} />
      <aside className="h-full w-full overflow-y-auto bg-cream p-5 sm:max-w-md" role="dialog" aria-label={`History for ${row.sku}`}>
        <div className="flex items-center justify-between">
          <h2 className="font-heading text-lg font-bold text-ink">{row.sku} history</h2>
          <button type="button" className="text-sm underline" onClick={onClose}>Close</button>
        </div>
        <p className="mt-1 text-xs text-ink-60">Newest first. The name is the staff member who saved the change.</p>
        {error && <p className="mt-3 text-sm text-chilli">{error}</p>}
        <ul className="mt-4 space-y-3">
          {rows.length === 0 && !error && <li className="text-sm text-ink-60">No movements yet.</li>}
          {rows.map((item) => (
            <li key={item.id} className="rounded-2xl border border-ink/10 p-3 text-sm">
              <p className="font-semibold">{item.delta > 0 ? `+${item.delta}` : item.delta} · {item.reason.replaceAll('_', ' ')}</p>
              <p className="text-xs text-ink-60">
                {item.actor_name ?? 'System'} · <IstTime iso={item.created_at} />
                {item.order_no ? ` · ${item.order_no}` : ''}
              </p>
              {item.note && <p className="mt-1">{item.note}</p>}
            </li>
          ))}
        </ul>
      </aside>
    </div>
  );
}
