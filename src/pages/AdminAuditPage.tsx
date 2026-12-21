import { useEffect, useState } from 'react';
import { AdminLayout } from '../components/admin/AdminLayout';
import { AdminPage } from '../components/admin/AdminBits';
import { useAdminToast } from '../components/admin/ui/Toast';
import { Card } from '../components/admin/ui/primitives';
import { DownloadMenu } from '../components/admin/ui/DownloadMenu';
import { ListFilters } from '../components/admin/ui/ListFilters';
import { PrintList } from '../components/admin/ui/PrintList';
import { useRememberAdminReturn } from '../lib/adminReturn';
import { auditExportTable, RECORD_FILTER_OPTIONS } from '../lib/adminListExports';
import { formatIst, orderLabel } from '../lib/format';
import { downloadListCsv, downloadListExcel, labelledFilters } from '../lib/listDownload';
import { callListRpc, staffDisplayName } from '../lib/listRpc';
import { useAdminSession } from '../lib/useAdminSession';
import { useListFilters } from '../lib/useListFilters';
import type { ExportTable } from '../lib/exportTable';

type Row = {
  actor_name: string | null;
  actor_role: string | null;
  table_name: string;
  row_id: string;
  action: string;
  at: string;
};

const FILTER_KEYS = ['q', 'action', 'table', 'from', 'to'] as const;

function recordLabel(table: string): string {
  return RECORD_FILTER_OPTIONS.find((item) => item.value === table)?.label ?? 'Record';
}

export function AdminAuditPage() {
  const session = useAdminSession();
  useRememberAdminReturn(session.status);
  const filters = useListFilters(FILTER_KEYS, '#/admin/audit');
  const [rows, setRows] = useState<Row[]>([]);
  const [total, setTotal] = useState(0);
  const [printTable, setPrintTable] = useState<ExportTable | null>(null);
  const [staffName, setStaffName] = useState('');
  const toast = useAdminToast();

  useEffect(() => {
    if (session.status !== 'ready') return;
    void callListRpc('admin_audit_list', { p_filters: filters.values, p_limit: 50, p_offset: 0 }).then((result) => {
      if (!result.ok) {
        toast(result.error, 'error');
        setRows([]);
        setTotal(0);
        return;
      }
      setRows(result.list.rows as unknown as Row[]);
      setTotal(result.list.total);
    });
    void staffDisplayName(session.userId).then(setStaffName);
  }, [session, filters.values, toast]);

  async function exportRows(): Promise<ExportTable> {
    const result = await callListRpc('admin_audit_list', { p_filters: filters.values, p_limit: 5000, p_offset: 0 });
    if (!result.ok) throw new Error(result.error);
    return auditExportTable(result.list.rows);
  }

  return (
    <AdminLayout>
      <AdminPage
        title="Audit"
        help="What changed, who did it, and the columns before and after."
        actions={
          <DownloadMenu
            rowCount={total}
            onExcel={async () => { await downloadListExcel('audit', await exportRows()); }}
            onCsv={async () => { downloadListCsv('audit', await exportRows()); }}
            onPrint={async () => { setPrintTable(await exportRows()); window.setTimeout(() => window.print(), 50); }}
          />
        }
      >
        <div className="list-screen">
          <ListFilters
            searchPlaceholder="Staff or record"
            searchValue={filters.searchDraft}
            onSearch={filters.setSearchDraft}
            controls={[
              { kind: 'select', key: 'action', label: 'Action', options: [
                { value: 'insert', label: 'Added' },
                { value: 'update', label: 'Updated' },
                { value: 'delete', label: 'Removed' },
              ] },
              { kind: 'select', key: 'table', label: 'Record type', options: RECORD_FILTER_OPTIONS },
              { kind: 'dateRange' },
            ]}
            values={filters.values}
            onChange={filters.setFilter}
            onClear={filters.clear}
            shown={rows.length}
            total={total}
            noun="audit rows"
          />
          <ul className="space-y-3">
            {rows.map((row) => (
              <li key={`${row.at}-${row.row_id}-${row.action}`}>
                <Card>
                  <p>
                    {formatIst(row.at)} · {row.actor_name ?? 'Unknown'} · {recordLabel(row.table_name)} · {orderLabel(row.action.toLowerCase())}
                  </p>
                </Card>
              </li>
            ))}
          </ul>
        </div>
        <PrintList title="Audit" filters={labelledFilters(filters.values, { q: 'Search', action: 'Action', table: 'Record type', from: 'From', to: 'To' })} staffName={staffName} table={printTable} />
      </AdminPage>
    </AdminLayout>
  );
}
