import { useEffect, useState } from 'react';
import { DealerCreateForm } from '../components/admin/DealerCreateForm';
import { AdminLayout } from '../components/admin/AdminLayout';
import { AdminPage, EmptyState, Money } from '../components/admin/AdminBits';
import { useAdminToast } from '../components/admin/ui/Toast';
import { Button, DataTable, Field, StatusBadge } from '../components/admin/ui/primitives';
import { useRememberAdminReturn } from '../lib/adminReturn';
import { callDealerDesk } from '../lib/dealerDesk';
import { plainStaffError } from '../content/adminErrors';
import { INDIAN_STATES } from '../lib/indianStates';
import { supabase } from '../lib/supabase';
import { useAdminSession } from '../lib/useAdminSession';

type DealerRow = {
  organisation_id: string;
  name: string;
  status: string;
  territory_state_codes: string[] | null;
  territory_districts: string[] | null;
  tier_name: string | null;
  account_manager_name: string | null;
  account_manager_id: string | null;
  last_order_on: string | null;
  fy_sales_paise: number | null;
  next_follow_up_on: string | null;
  gstin: string | null;
  primary_contact_name: string | null;
  primary_contact_mobile: string | null;
  price_tier_id: string | null;
};

function territoryLabel(row: DealerRow): string {
  const states = (row.territory_state_codes ?? []).map(
    (code) => INDIAN_STATES.find((state) => state.code === code)?.name ?? code,
  );
  const districts = row.territory_districts ?? [];
  return [...states, ...districts].filter(Boolean).join(', ');
}

export function AdminDealersPage() {
  const session = useAdminSession();
  useRememberAdminReturn(session.status);
  const toast = useAdminToast();
  const role = session.status === 'ready' ? session.role : '';
  const [rows, setRows] = useState<DealerRow[]>([]);
  const [status, setStatus] = useState('');
  const [state, setState] = useState('');
  const [tier, setTier] = useState('');
  const [manager, setManager] = useState('');
  const [followUp, setFollowUp] = useState(
    new URLSearchParams(window.location.hash.split('?')[1] ?? '').get('followup') === '1',
  );
  const [search, setSearch] = useState('');
  const [creating, setCreating] = useState(false);
  const canExport = role === 'owner' || role === 'operations';
  const showTier = role === 'owner' || role === 'operations';

  useEffect(() => {
    if (!supabase || session.status !== 'ready') return;
    supabase
      .from('dealer_register')
      .select('*')
      .then(({ data, error }) => {
        if (error) toast(plainStaffError(error.message, error.code), 'error');
        setRows((data ?? []) as DealerRow[]);
      });
  }, [session.status, toast]);

  const today = new Date().toISOString().slice(0, 10);
  const visible = rows.filter((row) => {
    if (status && row.status !== status) return false;
    if (state && !(row.territory_state_codes ?? []).includes(state)) return false;
    if (tier && row.price_tier_id !== tier && row.tier_name !== tier) return false;
    if (manager && row.account_manager_id !== manager && row.account_manager_name !== manager)
      return false;
    if (followUp && (!row.next_follow_up_on || row.next_follow_up_on > today)) return false;
    const haystack =
      `${row.name} ${row.gstin ?? ''} ${row.primary_contact_mobile ?? ''}`.toLowerCase();
    if (search && !haystack.includes(search.trim().toLowerCase())) return false;
    return true;
  });
  const tiers = [...new Set(rows.map((row) => row.tier_name).filter(Boolean))] as string[];
  const managers = [
    ...new Map(
      rows
        .filter((row) => row.account_manager_id)
        .map((row) => [row.account_manager_id, row.account_manager_name]),
    ).entries(),
  ];

  async function exportDealers() {
    const result = await callDealerDesk({ action: 'export' });
    if (!result.ok) {
      toast(result.error ?? 'Export failed', 'error');
      return;
    }
    const payload = result.result as { rows: Record<string, unknown>[]; row_count: number };
    const header = payload.rows[0] ? Object.keys(payload.rows[0]) : ['name'];
    const lines = [header.join(',')].concat(
      payload.rows.map((row) => header.map((key) => JSON.stringify(row[key] ?? '')).join(',')),
    );
    const url = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/csv' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'dealers.csv';
    link.click();
    URL.revokeObjectURL(url);
    toast(`Exported ${payload.row_count} dealers.`);
  }

  return (
    <AdminLayout>
      <AdminPage
        title="Dealers"
        pageKey="dealers"
        help="Internal register. Dealers do not sign in."
        actions={
          canExport ? (
            <div className="flex flex-wrap gap-2">
              <Button type="button" onClick={() => setCreating(true)}>
                New dealer
              </Button>
              <Button variant="secondary" type="button" onClick={() => void exportDealers()}>
                Export
              </Button>
            </div>
          ) : null
        }
      >
        {creating && canExport ? (
          <DealerCreateForm
            onCreated={(organisationId) => {
              window.location.hash = `#/admin/dealers/${organisationId}`;
            }}
          />
        ) : null}
        <div className="mb-4 grid min-w-0 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Field label="Status" helpKey="dealers.status">
            <select
              className="w-full min-w-0 rounded-xl border border-ink/15 bg-white px-3 py-2"
              value={status}
              onChange={(event) => setStatus(event.target.value)}
            >
              <option value="">All</option>
              {['applicant', 'onboarding', 'active', 'suspended', 'terminated'].map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </Field>
          <Field label="State">
            <select
              className="w-full min-w-0 rounded-xl border border-ink/15 bg-white px-3 py-2"
              value={state}
              onChange={(event) => setState(event.target.value)}
            >
              <option value="">All</option>
              {INDIAN_STATES.map((item) => (
                <option key={item.code} value={item.code}>
                  {item.name}
                </option>
              ))}
            </select>
          </Field>
          {showTier && (
            <Field label="Tier" helpKey="dealers.tier">
              <select
                className="w-full min-w-0 rounded-xl border border-ink/15 bg-white px-3 py-2"
                value={tier}
                onChange={(event) => setTier(event.target.value)}
              >
                <option value="">All</option>
                {tiers.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            </Field>
          )}
          <Field label="Account manager">
            <select
              className="w-full min-w-0 rounded-xl border border-ink/15 bg-white px-3 py-2"
              value={manager}
              onChange={(event) => setManager(event.target.value)}
            >
              <option value="">All</option>
              {managers.map(([id, name]) => (
                <option key={id} value={id ?? ''}>
                  {name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Search" help="Name, GSTIN, or mobile">
            <input
              className="w-full min-w-0 rounded-xl border border-ink/15 bg-white px-3 py-2"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </Field>
          <label className="flex items-end gap-2 pb-2 text-sm">
            <input
              type="checkbox"
              checked={followUp}
              onChange={(event) => setFollowUp(event.target.checked)}
            />
            Follow-up due
          </label>
        </div>
        <DataTable
          empty={
            <EmptyState>
              {rows.length === 0
                ? 'No dealers yet. Add one, or convert a distributor lead from Leads.'
                : 'No dealers in this list.'}
            </EmptyState>
          }
          columns={[
            { key: 'name', label: 'Name', render: (row) => String(row.name) },
            {
              key: 'status',
              label: 'Status',
              render: (row) => <StatusBadge code={String(row.status)} />,
            },
            { key: 'territory', label: 'Territory', render: (row) => String(row.territory) },
            ...(showTier
              ? [
                  {
                    key: 'tier',
                    label: 'Tier',
                    render: (row: Record<string, unknown>) => String(row.tier_name ?? '—'),
                  },
                ]
              : []),
            {
              key: 'manager',
              label: 'Account manager',
              render: (row) => String(row.account_manager_name ?? '—'),
            },
            { key: 'last', label: 'Last order', render: (row) => String(row.last_order_on ?? '—') },
            ...(showTier
              ? [
                  {
                    key: 'sales',
                    label: 'Sales this FY',
                    render: (row: Record<string, unknown>) =>
                      row.fy_sales_paise == null ? (
                        '—'
                      ) : (
                        <Money paise={Number(row.fy_sales_paise)} />
                      ),
                  },
                ]
              : []),
            {
              key: 'follow',
              label: 'Next follow-up',
              render: (row) => String(row.next_follow_up_on ?? '—'),
            },
          ]}
          rows={visible.map((row) => ({
            key: row.organisation_id,
            href: `/#/admin/dealers/${row.organisation_id}`,
            name: row.name,
            status: row.status,
            territory: territoryLabel(row),
            tier_name: row.tier_name,
            account_manager_name: row.account_manager_name,
            last_order_on: row.last_order_on,
            fy_sales_paise: row.fy_sales_paise,
            next_follow_up_on: row.next_follow_up_on,
          }))}
          cards={(row) => (
            <>
              <div className="flex items-start justify-between gap-2">
                <span className="font-heading font-semibold">{String(row.name)}</span>
                <StatusBadge code={String(row.status)} />
              </div>
              <p className="mt-1 break-words">{String(row.territory)}</p>
              <p className="mt-1 text-xs text-ink-60">
                {showTier ? `${String(row.tier_name ?? 'No tier')} · ` : ''}
                {String(row.next_follow_up_on ?? 'No follow-up')}
              </p>
            </>
          )}
        />
      </AdminPage>
    </AdminLayout>
  );
}
