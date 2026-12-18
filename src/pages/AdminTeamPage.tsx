import { useEffect, useState, type FormEvent } from 'react';
import { AdminLayout } from '../components/admin/AdminLayout';
import { AdminPage, ConfirmDialog } from '../components/admin/AdminBits';
import { useAdminToast } from '../components/admin/ui/Toast';
import { InfoTip } from '../components/admin/ui/InfoTip';
import { Button, DataTable, Field } from '../components/admin/ui/primitives';
import { plainStaffError } from '../content/adminErrors';
import { useRememberAdminReturn } from '../lib/adminReturn';
import { supabase } from '../lib/supabase';
import { useAdminSession } from '../lib/useAdminSession';

type Member = {
  id: string;
  full_name: string;
  email: string | null;
  role: string;
  is_active: boolean;
  access_expires_at: string | null;
  mfa_set_up: boolean;
};

export function AdminTeamPage() {
  const session = useAdminSession();
  useRememberAdminReturn(session.status);
  const [members, setMembers] = useState<Member[]>([]);
  const toast = useAdminToast();
  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [role, setRole] = useState('support');
  const [pending, setPending] = useState<Member | null>(null);

  async function load() {
    if (!supabase) return;
    const { data, error: invokeError } = await supabase.functions.invoke('admin-team', {
      body: { action: 'list' },
    });
    if (invokeError) {
      toast(plainStaffError(invokeError.message), 'error');
      return;
    }
    setMembers((data?.members ?? []) as Member[]);
  }

  useEffect(() => {
    if (session.status === 'ready') load();
  }, [session.status]);

  async function invite(event: FormEvent) {
    event.preventDefault();
    if (!supabase) return;
    const { error: invokeError } = await supabase.functions.invoke('admin-team', {
      body: { action: 'invite', email, full_name: fullName, role },
    });
    if (invokeError) toast(plainStaffError(invokeError.message), 'error');
    if (!invokeError) {
      setEmail('');
      setFullName('');
      await load();
    }
  }

  async function deactivate() {
    if (!supabase || !pending) return;
    const { error: invokeError } = await supabase.functions.invoke('admin-team', {
      body: { action: 'deactivate', id: pending.id, reason: 'Deactivated from the team page' },
    });
    if (invokeError) toast(plainStaffError(invokeError.message), 'error');
    setPending(null);
    await load();
  }

  return (
    <AdminLayout>
      <AdminPage
        title="Team"
        pageKey="team"
        help="Invites use the existing password and two-step setup. Deactivating someone signs them out."
      >
        <form onSubmit={invite} className="mb-6 grid min-w-0 gap-2 sm:grid-cols-4">
          <input
            className="w-full min-w-0 rounded-xl border border-ink/15 bg-white px-3 py-2 text-sm"
            placeholder="Name"
            value={fullName}
            onChange={(event) => setFullName(event.target.value)}
          />
          <input
            className="w-full min-w-0 rounded-xl border border-ink/15 bg-white px-3 py-2 text-sm"
            placeholder="Email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
          <Field label="Role" helpKey="team.role">
            <select
              className="w-full min-w-0 rounded-xl border border-ink/15 bg-white px-3 py-2 text-sm"
              value={role}
              onChange={(event) => setRole(event.target.value)}
            >
              {['owner', 'operations', 'marketing', 'support', 'reviewer', 'developer'].map(
                (item) => (
                  <option key={item}>{item}</option>
                ),
              )}
            </select>
          </Field>
          <Button variant="primary" type="submit">
            Invite
          </Button>
        </form>
        <p className="mb-4 flex items-center gap-1 text-sm text-ink-60">
          Two-step sign-in
          <InfoTip helpKey="team.signin" />
        </p>
        <DataTable
          columns={[
            { key: 'name', label: 'Name', render: (row) => String(row.full_name) },
            { key: 'email', label: 'Email', render: (row) => String(row.email) },
            { key: 'role', label: 'Role', render: (row) => String(row.role) },
            { key: 'mfa', label: 'MFA', render: (row) => String(row.mfa) },
            { key: 'active', label: 'Active', render: (row) => String(row.active) },
            { key: 'expiry', label: 'Access expiry', render: (row) => String(row.expiry) },
            {
              key: 'act',
              label: '',
              render: (row) =>
                row.active === 'Yes' ? (
                  <button
                    type="button"
                    className="underline"
                    onClick={() =>
                      setPending(members.find((member) => member.id === row.key) ?? null)
                    }
                  >
                    Deactivate
                  </button>
                ) : null,
            },
          ]}
          rows={members.map((member) => ({
            key: member.id,
            full_name: member.full_name,
            email: member.email ?? '—',
            role: member.role,
            mfa: member.mfa_set_up ? 'Yes' : 'No',
            active: member.is_active ? 'Yes' : 'No',
            expiry: member.access_expires_at ?? '—',
          }))}
        />
        <ConfirmDialog
          open={pending != null}
          title={pending ? `Deactivate ${pending.full_name}` : ''}
          body={
            pending
              ? `${pending.full_name} will be signed out and cannot open the admin until you reactivate them.`
              : ''
          }
          confirmLabel="Deactivate"
          onConfirm={deactivate}
          onCancel={() => setPending(null)}
        />
      </AdminPage>
    </AdminLayout>
  );
}
