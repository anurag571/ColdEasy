import { useEffect, useRef, useState } from 'react';
import { AdminLayout } from '../components/admin/AdminLayout';
import { AdminPage, ConfirmDialog } from '../components/admin/AdminBits';
import { useAdminToast } from '../components/admin/ui/Toast';
import { InfoTip } from '../components/admin/ui/InfoTip';
import { Button, Card, StatusBadge } from '../components/admin/ui/primitives';
import { useRememberAdminReturn } from '../lib/adminReturn';
import { backToAdminList, revealAdminTarget } from '../lib/adminReveal';
import { plainStaffError } from '../content/adminErrors';
import { downloadJsonText } from '../lib/staffDownload';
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
  const toast = useAdminToast();
  const [confirmErase, setConfirmErase] = useState(false);
  const [tab, setTab] = useState<'requests' | 'log'>('requests');
  const [log, setLog] = useState<Array<{ export_kind: string; row_count: number; at: string }>>([]);
  const [revealTick, setRevealTick] = useState(0);
  const detailHeading = useRef<HTMLHeadingElement>(null);

  async function load() {
    if (!supabase) return;
    const { data, error: queryError } = await supabase
      .from('data_requests')
      .select('id, ref_no, contact_id, type, status, due_at, identity_verified_at, outcome_note')
      .order('due_at');
    if (queryError) toast(plainStaffError(guardMessage(queryError.message)), 'error');
    setRows((data ?? []) as RequestRow[]);
  }

  useEffect(() => {
    if (session.status === 'ready') load();
  }, [session.status]);

  useEffect(() => {
    if (!revealTick || !selected?.id) return;
    const frame = window.requestAnimationFrame(() => {
      revealAdminTarget(detailHeading.current, true);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [revealTick, selected?.id]);

  function openRequest(row: RequestRow) {
    setSelected(row);
    setRevealTick((tick) => tick + 1);
  }

  async function verify() {
    if (!supabase || !selected) return;
    const { error: updateError } = await supabase
      .from('data_requests')
      .update({
        identity_verified_at: new Date().toISOString(),
        status: 'in_progress',
        outcome_note: note || 'Identity checked',
      })
      .eq('id', selected.id);
    if (updateError) toast(plainStaffError(guardMessage(updateError.message)), 'error');
    await load();
  }

  async function download() {
    if (!supabase || !selected) return;
    const { data, error: rpcError } = await supabase.rpc('admin_export_contact_data', {
      p_contact_id: selected.contact_id,
    });
    if (rpcError || !data) {
      toast(rpcError ? plainStaffError(guardMessage(rpcError.message)) : 'No data', 'error');
      return;
    }
    const blob = new Blob([downloadJsonText(data)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${selected.ref_no}.json`;
    link.click();
    URL.revokeObjectURL(url);
  }

  async function erase() {
    if (!supabase || !selected) return;
    const { error: rpcError } = await supabase.rpc('admin_erase_contact', {
      p_contact_id: selected.contact_id,
      p_request_id: selected.id,
    });
    setConfirmErase(false);
    if (rpcError) toast(plainStaffError(guardMessage(rpcError.message)), 'error');
    await load();
  }

  async function showLog() {
    if (!supabase) return;
    const { data } = await supabase
      .from('export_log')
      .select('export_kind, row_count, at')
      .order('at', { ascending: false })
      .limit(50);
    setLog((data ?? []) as typeof log);
    setTab('log');
  }

  return (
    <AdminLayout>
      <AdminPage
        title="Privacy"
        pageKey="privacy"
        help="Data requests are due on the date shown. Green is more than 7 days, amber is inside 7, red is overdue."
      >
        <div className="mb-3 flex items-center gap-1 text-sm">
          <span className="font-semibold">Due date</span>
          <InfoTip helpKey="privacy.due" />
        </div>
        <div className="mb-4 flex gap-2">
          <Button
            variant={tab === 'requests' ? 'primary' : 'secondary'}
            type="button"
            onClick={() => setTab('requests')}
          >
            Requests
          </Button>
          <Button variant={tab === 'log' ? 'primary' : 'secondary'} type="button" onClick={showLog}>
            Export log
          </Button>
        </div>
        {tab === 'log' ? (
          <Card title="Export log">
            <ul className="space-y-1 text-sm">
              {log.map((row) => (
                <li key={row.at}>
                  {row.at} · {row.export_kind} · {row.row_count} rows
                </li>
              ))}
            </ul>
          </Card>
        ) : (
          <ul className="space-y-2">
            {rows.map((row) => {
              const current = selected?.id === row.id;
              return (
                <li key={row.id}>
                  <button
                    type="button"
                    data-admin-row={row.id}
                    aria-current={current ? 'true' : undefined}
                    className={`scroll-mt-28 flex w-full flex-wrap items-center gap-2 rounded-2xl border p-3 text-left text-sm shadow-sm ${current ? 'border-sky bg-sky-light' : 'border-ink/8 bg-white'}`}
                    onClick={() => openRequest(row)}
                  >
                    <span className="font-semibold">{row.ref_no}</span>
                    <span>{row.type}</span>
                    <StatusBadge code={row.status} />
                    <span className={dueClass(row.due_at, row.status)}>
                      {row.due_at.slice(0, 10)}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        {selected && tab === 'requests' && (
          <Card
            title={selected.ref_no}
            className="mt-4 scroll-mt-28"
            headingRef={detailHeading}
            headingTabIndex={-1}
          >
            <button
              type="button"
              className="mb-3 text-sm font-semibold text-leaf underline"
              onClick={() => backToAdminList(selected.id)}
            >
              Back to list
            </button>
            <p className="flex flex-wrap items-center gap-2">
              Type {selected.type}. <StatusBadge code={selected.status} />
            </p>
            <label className="mt-2 block">
              How identity was checked
              <input
                className="mt-1 w-full rounded-xl border px-3 py-2"
                value={note}
                onChange={(event) => setNote(event.target.value)}
                placeholder="Called the registered mobile"
              />
            </label>
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" className="rounded-full border px-3 py-1" onClick={verify}>
                Verify identity
              </button>
              {selected.type === 'access' && (
                <button type="button" className="rounded-full border px-3 py-1" onClick={download}>
                  Download data
                </button>
              )}
              {selected.type === 'erasure' && (
                <button
                  type="button"
                  className="rounded-full border px-3 py-1"
                  onClick={() => setConfirmErase(true)}
                >
                  Erase personal data
                </button>
              )}
              {selected.type === 'correction' && (
                <a className="rounded-full border px-3 py-1" href="/#/admin/leads">
                  Open the contact on the lead
                </a>
              )}
            </div>
            {selected.outcome_note && <p className="mt-3">{selected.outcome_note}</p>}
          </Card>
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
