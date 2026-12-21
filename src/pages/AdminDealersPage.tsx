import { useEffect, useState } from 'react';
import { DealerCreateForm } from '../components/admin/DealerCreateForm';
import { AdminLayout } from '../components/admin/AdminLayout';
import { AdminPage, EmptyState } from '../components/admin/AdminBits';
import { useAdminToast } from '../components/admin/ui/Toast';
import { InfoTip } from '../components/admin/ui/InfoTip';
import { Button, DataTable, StatusBadge } from '../components/admin/ui/primitives';
import { DownloadMenu } from '../components/admin/ui/DownloadMenu';
import { ListFilters } from '../components/admin/ui/ListFilters';
import { PrintList } from '../components/admin/ui/PrintList';
import { useRememberAdminReturn } from '../lib/adminReturn';
import { dealerExportTable } from '../lib/adminListExports';
import { callDealerDesk } from '../lib/dealerDesk';
import { INDIAN_STATES } from '../lib/indianStates';
import { downloadListCsv, downloadListExcel, labelledFilters, rowsFromExport } from '../lib/listDownload';
import { callListRpc, canExportPersonal, staffDisplayName } from '../lib/listRpc';
import { supabase } from '../lib/supabase';
import { useAdminSession } from '../lib/useAdminSession';
import { useListFilters } from '../lib/useListFilters';
import { formatIstDay } from '../content/adminLabels';
import { orderLabel } from '../lib/format';
import type { ExportTable } from '../lib/exportTable';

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
  next_follow_up_on: string | null;
  gstin: string | null;
};

const FILTER_KEYS = ['q', 'status', 'tier', 'manager', 'ending', 'state', 'followup'] as const;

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
  const filters = useListFilters(FILTER_KEYS, '#/admin/dealers');
  const role = session.status === 'ready' ? session.role : '';
  const [rows, setRows] = useState<DealerRow[]>([]);
  const [total, setTotal] = useState(0);
  const [creating, setCreating] = useState(false);
  const [tiers, setTiers] = useState<{ id: string; name: string }[]>([]);
  const [managers, setManagers] = useState<{ id: string; full_name: string }[]>([]);
  const [printTable, setPrintTable] = useState<ExportTable | null>(null);
  const [staffName, setStaffName] = useState('');
  const canExport = canExportPersonal(role);
  const showTier = role === 'owner' || role === 'operations';

  useEffect(() => {
    if (!supabase || session.status !== 'ready') return;
    supabase.from('dealer_price_tiers').select('id, name').then(({ data }) => setTiers((data ?? []) as { id: string; name: string }[]));
    supabase.from('admin_users').select('id, full_name').eq('is_active', true).then(({ data }) => setManagers((data ?? []) as { id: string; full_name: string }[]));
    if (session.status === 'ready') void staffDisplayName(session.userId).then(setStaffName);
  }, [session]);

  useEffect(() => {
    if (session.status !== 'ready') return;
    void callListRpc('admin_dealer_list', { p_filters: filters.values, p_limit: 50, p_offset: 0 }).then((result) => {
      if (!result.ok) {
        toast(result.error, 'error');
        setRows([]);
        setTotal(0);
        return;
      }
      setRows(result.list.rows as unknown as DealerRow[]);
      setTotal(result.list.total);
    });
  }, [session.status, filters.values, toast]);

  async function exportRows(): Promise<ExportTable> {
    const result = await callDealerDesk({ action: 'export', filters: filters.values });
    if (!result.ok) throw new Error(result.error ?? 'Export failed');
    return dealerExportTable(rowsFromExport(result.result));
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
              <Button type="button" onClick={() => setCreating(true)}>New dealer</Button>
              <DownloadMenu
                rowCount={total}
                onExcel={async () => { await downloadListExcel('dealers', await exportRows()); }}
                onCsv={async () => { downloadListCsv('dealers', await exportRows()); }}
                onPrint={async () => { setPrintTable(await exportRows()); window.setTimeout(() => window.print(), 50); }}
              />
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
        <div className="list-screen">
          <div className="mb-2 flex items-center gap-1 text-sm">
            <span className="font-semibold">Status</span>
            <InfoTip helpKey="dealers.status" />
          </div>
          <ListFilters
            searchPlaceholder="Name, GSTIN, or district"
            searchValue={filters.searchDraft}
            onSearch={filters.setSearchDraft}
            controls={[
              { kind: 'select', key: 'status', label: 'Status', options: ['applicant', 'onboarding', 'active', 'suspended', 'terminated'].map((value) => ({ value, label: orderLabel(value) })) },
              ...(showTier ? [{ kind: 'select' as const, key: 'tier', label: 'Tier', options: tiers.map((item) => ({ value: item.id, label: item.name })) }] : []),
              { kind: 'select', key: 'manager', label: 'Account manager', options: managers.map((item) => ({ value: item.id, label: item.full_name })) },
              { kind: 'select', key: 'state', label: 'State', options: INDIAN_STATES.map((item) => ({ value: item.code, label: item.name })) },
              { kind: 'checkbox', key: 'ending', label: 'Agreement ending in 30 days' },
              { kind: 'checkbox', key: 'followup', label: 'Follow-up due' },
            ]}
            values={filters.values}
            onChange={filters.setFilter}
            onClear={filters.clear}
            shown={rows.length}
            total={total}
            noun="dealers"
            empty={<EmptyState>No dealers yet. Add one, or convert a distributor lead from Leads.</EmptyState>}
          />
          <DataTable
            empty={<EmptyState>No dealers in this list.</EmptyState>}
            columns={[
              { key: 'name', label: 'Name', render: (row) => String(row.name) },
              { key: 'status', label: 'Status', render: (row) => <StatusBadge code={String(row.status)} /> },
              { key: 'territory', label: 'Territory', render: (row) => String(row.territory) },
              ...(showTier ? [{ key: 'tier', label: 'Tier', render: (row: Record<string, unknown>) => String(row.tier_name ?? '—') }] : []),
              { key: 'manager', label: 'Account manager', render: (row) => String(row.account_manager_name ?? '—') },
              { key: 'last', label: 'Last order', render: (row) => (row.last_order_on ? formatIstDay(`${String(row.last_order_on)}T00:00:00+05:30`) : '—') },
              { key: 'follow', label: 'Next follow-up', render: (row) => (row.next_follow_up_on ? formatIstDay(`${String(row.next_follow_up_on)}T00:00:00+05:30`) : '—') },
            ]}
            rows={rows.map((row) => ({
              key: row.organisation_id,
              href: `/#/admin/dealers/${row.organisation_id}`,
              name: row.name,
              status: row.status,
              territory: territoryLabel(row),
              tier_name: row.tier_name,
              account_manager_name: row.account_manager_name,
              last_order_on: row.last_order_on,
              next_follow_up_on: row.next_follow_up_on,
            }))}
            cards={(row) => (
              <>
                <div className="flex items-start justify-between gap-2">
                  <span className="font-heading font-semibold">{String(row.name)}</span>
                  <StatusBadge code={String(row.status)} />
                </div>
                <p className="mt-1 break-words">{String(row.territory)}</p>
              </>
            )}
          />
        </div>
        <PrintList title="Dealers" filters={labelledFilters(filters.values, { q: 'Search', status: 'Status', tier: 'Tier', manager: 'Account manager', ending: 'Agreement ending', state: 'State', followup: 'Follow-up due' })} staffName={staffName} table={printTable} />
      </AdminPage>
    </AdminLayout>
  );
}
