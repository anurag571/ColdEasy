import { useEffect, useState } from 'react';
import { AdminLayout } from '../components/admin/AdminLayout';
import { AdminPage, ConfirmDialog } from '../components/admin/AdminBits';
import { useRememberAdminReturn } from '../lib/adminReturn';
import { guardMessage } from '../lib/staffCopy';
import { supabase } from '../lib/supabase';
import { useAdminSession } from '../lib/useAdminSession';

type RequestRow = {
  id: string;
  ref_no: string;
  contact_id: string;
  type: string;
  status: string;
  due_at: string;
  identity_verified_at: string | null;
  outcome_note: string | null;
};

function dueClass(due: string, status: string): string {
  if (status === 'done' || status === 'rejected') return 'text-ink-60';
  const days = (new Date(due).getTime() - Date.now()) / 86400000;
  if (days < 0) return 'text-chilli';
  if (days <= 7) return 'text-marigold';
  return 'text-leaf';
}

export function AdminPrivacyPage() {
  const session = useAdminSession();
  useRememberAdminReturn(session.status);
  const [rows, setRows] = useState<RequestRow[]>([]);
  const [selected, setSelected] = useState<RequestRow | null>(null);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [confirmErase, setConfirmErase] = useState(false);
  const [tab, setTab] = useState<'requests' | 'log'>('requests');
  const [log, setLog] = useState<Array<{ export_kind: string; row_count: number; at: string }>>([]);

  async function load() {
    if (!supabase) return;
    const { data, error: queryError } = await supabase.from('data_requests').select('id, ref_no, contact_id, type, status, due_at, identity_verified_at, outcome_note').order('due_at');
    if (queryError) setError(guardMessage(queryError.message));
    setRows((data ?? []) as RequestRow[]);
  }

  useEffect(() => {
    if (session.status === 'ready') load();
  }, [session.status]);

  async function verify() {
    if (!supabase || !selected) return;
    const { error: updateError } = await supabase.from('data_requests').update({
      identity_verified_at: new Date().toISOString(),
      status: 'in_progress',
      outcome_note: note || 'Identity checked',
    }).eq('id', selected.id);
    if (updateError) setError(guardMessage(updateError.message));
    await load();
  }

  async function download() {
    if (!supabase || !selected) return;
    const { data, error: rpcError } = await supabase.rpc('admin_export_contact_data', { p_contact_id: selected.contact_id });
    if (rpcError || !data) {
      setError(rpcError ? guardMessage(rpcError.message) : 'No data');
      return;
    }
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${selected.ref_no}.json`;
    link.click();
    URL.revokeObjectURL(url);
  }

  async function erase() {
    if (!supabase || !selected) return;
    const { error: rpcError } = await supabase.rpc('admin_erase_contact', { p_contact_id: selected.contact_id, p_request_id: selected.id });
    setConfirmErase(false);
    if (rpcError) setError(guardMessage(rpcError.message));
    await load();
  }

  async function showLog() {
    if (!supabase) return;
    const { data } = await supabase.from('export_log').select('export_kind, row_count, at').order('at', { ascending: false }).limit(50);
    setLog((data ?? []) as typeof log);
    setTab('log');
  }

  return (
    <AdminLayout>
      <AdminPage title="Privacy" help="Data requests are due on the date shown. Green is more than 7 days, amber is inside 7, red is overdue.">
        <div className="mb-4 flex gap-2">
          <button type="button" className="rounded-full border px-3 py-1 text-sm" onClick={() => setTab('requests')}>Requests</button>
          <button type="button" className="rounded-full border px-3 py-1 text-sm" onClick={showLog}>Export log</button>
        </div>
        {error && <p className="mb-3 text-sm text-chilli">{error}</p>}
        {tab === 'log' ? (
          <ul className="text-sm">{log.map((row) => <li key={row.at}>{row.at} · {row.export_kind} · {row.row_count} rows</li>)}</ul>
        ) : (
          <ul className="space-y-2">
            {rows.map((row) => (
              <li key={row.id}>
                <button type="button" className="text-left text-sm" onClick={() => setSelected(row)}>
                  <span className="font-semibold">{row.ref_no}</span> · {row.type} · {row.status} · <span className={dueClass(row.due_at, row.status)}>{row.due_at.slice(0, 10)}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {selected && tab === 'requests' && (
          <section className="mt-4 rounded-2xl border border-ink/10 p-4 text-sm">
            <h2 className="font-heading font-bold">{selected.ref_no}</h2>
            <p>Type {selected.type}. Status {selected.status}.</p>
            <label className="mt-2 block">How identity was checked
              <input className="mt-1 w-full rounded-xl border px-3 py-2" value={note} onChange={(event) => setNote(event.target.value)} placeholder="Called the registered mobile" />
            </label>
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" className="rounded-full border px-3 py-1" onClick={verify}>Verify identity</button>
              {selected.type === 'access' && <button type="button" className="rounded-full border px-3 py-1" onClick={download}>Download data</button>}
              {selected.type === 'erasure' && <button type="button" className="rounded-full border px-3 py-1" onClick={() => setConfirmErase(true)}>Erase personal data</button>}
              {selected.type === 'correction' && <a className="rounded-full border px-3 py-1" href="/#/admin/leads">Open the contact on the lead</a>}
            </div>
            {selected.outcome_note && <p className="mt-3">{selected.outcome_note}</p>}
          </section>
        )}
        <ConfirmDialog
          open={confirmErase}
          title="Erase personal data"
          body="This clears the name, mobile, email, message and notes. Orders, payments, refunds and webhook records stay for tax law, including the address on the invoice."
          confirmLabel="Erase"
          onConfirm={erase}
          onCancel={() => setConfirmErase(false)}
        />
      </AdminPage>
    </AdminLayout>
  );
}
