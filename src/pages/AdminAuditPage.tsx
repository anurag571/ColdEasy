import { useState } from 'react';
import { AdminLayout } from '../components/admin/AdminLayout';
import { AdminPage } from '../components/admin/AdminBits';
import { useAdminToast } from '../components/admin/ui/Toast';
import { PlainFields } from '../components/admin/ui/PlainFields';
import { Button, Card } from '../components/admin/ui/primitives';
import { useRememberAdminReturn } from '../lib/adminReturn';
import { plainStaffError } from '../content/adminErrors';
import { guardMessage } from '../lib/staffCopy';
import { supabase } from '../lib/supabase';
import { useAdminSession } from '../lib/useAdminSession';

type Row = {
  actor_name: string | null;
  actor_role: string | null;
  table_name: string;
  row_id: string;
  action: string;
  changed_columns: string[];
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  at: string;
};

export function AdminAuditPage() {
  const session = useAdminSession();
  useRememberAdminReturn(session.status);
  const [table, setTable] = useState('product_variants');
  const [rowId, setRowId] = useState('');
  const [rows, setRows] = useState<Row[]>([]);
  const toast = useAdminToast();

  async function search() {
    if (!supabase) return;
    const { data, error: rpcError } = await supabase.rpc('admin_audit_search', {
      p_table: table || null,
      p_actor: null,
      p_from: null,
      p_to: null,
      p_row_id: rowId || null,
      p_limit: 50,
      p_offset: 0,
    });
    if (rpcError) {
      toast(plainStaffError(guardMessage(rpcError.message)), 'error');
      return;
    }
    setRows((data ?? []) as Row[]);
  }

  const owner = session.status === 'ready' && (session.role === 'owner' || session.role === 'developer');

  return (
    <AdminLayout>
      <AdminPage title="Audit" help="What changed, who did it, and the columns before and after.">
        <div className="mb-4 flex flex-wrap gap-2">
          <input className="rounded-xl border border-ink/15 bg-white px-3 py-2 text-sm" value={table} onChange={(event) => setTable(event.target.value)} placeholder="Table" />
          <input className="rounded-xl border border-ink/15 bg-white px-3 py-2 text-sm" value={rowId} onChange={(event) => setRowId(event.target.value)} placeholder="Row id" />
          <Button variant="primary" type="button" onClick={search}>Search</Button>
          {owner && <Button variant="secondary" type="button" onClick={search}>Export logged on the server</Button>}
        </div>
        <ul className="space-y-3">
          {rows.map((row) => (
            <li key={`${row.at}-${row.row_id}-${row.action}`}>
              <Card>
                <p>{row.at} · {row.actor_name ?? 'Unknown'} ({row.actor_role}) · {row.table_name} · {row.action}</p>
                <p className="text-ink-60">{row.changed_columns.join(', ') || 'No column diff'}</p>
                <div className="mt-2 grid gap-3 sm:grid-cols-2">
                  <div>
                    <p className="text-xs font-semibold text-ink-60">Before</p>
                    <PlainFields value={row.before} />
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-ink-60">After</p>
                    <PlainFields value={row.after} />
                  </div>
                </div>
              </Card>
            </li>
          ))}
        </ul>
      </AdminPage>
    </AdminLayout>
  );
}
