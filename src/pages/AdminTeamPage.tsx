import { useEffect, useState, type FormEvent } from 'react';
import { AdminLayout } from '../components/admin/AdminLayout';
import { AdminPage, ConfirmDialog } from '../components/admin/AdminBits';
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
  const [error, setError] = useState('');
  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [role, setRole] = useState('support');
  const [pending, setPending] = useState<Member | null>(null);

  async function load() {
    if (!supabase) return;
    const { data, error: invokeError } = await supabase.functions.invoke('admin-team', { body: { action: 'list' } });
    if (invokeError) {
      setError(invokeError.message);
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
    setError(invokeError?.message ?? '');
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
    setError(invokeError?.message ?? '');
    setPending(null);
    await load();
  }

  return (
    <AdminLayout>
      <AdminPage title="Team" help="Invites use the existing password and two-step setup. Deactivating someone signs them out.">
        {error && <p className="mb-3 text-sm text-chilli">{error}</p>}
        <form onSubmit={invite} className="mb-6 grid gap-2 sm:grid-cols-4">
          <input className="rounded-xl border px-3 py-2 text-sm" placeholder="Name" value={fullName} onChange={(event) => setFullName(event.target.value)} />
          <input className="rounded-xl border px-3 py-2 text-sm" placeholder="Email" value={email} onChange={(event) => setEmail(event.target.value)} />
          <select className="rounded-xl border px-3 py-2 text-sm" value={role} onChange={(event) => setRole(event.target.value)}>
            {['owner', 'operations', 'marketing', 'support', 'reviewer', 'developer'].map((item) => <option key={item}>{item}</option>)}
          </select>
          <button className="rounded-full bg-leaf px-4 py-2 text-sm font-semibold text-white" type="submit">Invite</button>
        </form>
        <table className="w-full text-left text-sm">
          <thead className="text-xs uppercase text-ink-60"><tr>{['Name', 'Email', 'Role', 'MFA', 'Active', 'Access expiry', ''].map((heading) => <th key={heading} className="px-2 py-2">{heading}</th>)}</tr></thead>
          <tbody>
            {members.map((member) => (
              <tr key={member.id} className="border-t border-ink/10">
                <td className="px-2 py-2">{member.full_name}</td>
                <td className="px-2 py-2">{member.email ?? '—'}</td>
                <td className="px-2 py-2">{member.role}</td>
                <td className="px-2 py-2">{member.mfa_set_up ? 'Yes' : 'No'}</td>
                <td className="px-2 py-2">{member.is_active ? 'Yes' : 'No'}</td>
                <td className="px-2 py-2">{member.access_expires_at ?? '—'}</td>
                <td className="px-2 py-2">{member.is_active && <button type="button" className="underline" onClick={() => setPending(member)}>Deactivate</button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <ConfirmDialog
          open={pending != null}
          title={pending ? `Deactivate ${pending.full_name}` : ''}
          body={pending ? `${pending.full_name} will be signed out and cannot open the admin until you reactivate them.` : ''}
          confirmLabel="Deactivate"
          onConfirm={deactivate}
          onCancel={() => setPending(null)}
        />
      </AdminPage>
    </AdminLayout>
  );
}
