import { useEffect, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { AdminLayout } from '../components/admin/AdminLayout';
import { AdminPage } from '../components/admin/AdminBits';
import { rememberAdminReturn } from '../lib/adminReturn';
import { supabase } from '../lib/supabase';
import { useAdminSession } from '../lib/useAdminSession';

export function AdminProfilePage() {
  const session = useAdminSession();
  const [email, setEmail] = useState('');
  const [name, setName] = useState<string | null>(null);

  useEffect(() => {
    if (session.status === 'ready') return;
    rememberAdminReturn();
  }, [session.status]);

  useEffect(() => {
    if (!supabase || session.status !== 'ready') return;
    supabase.auth.getUser().then(async ({ data }) => {
      const user = data.user;
      if (!user) return;
      setEmail(user.email ?? '');
      const { data: row } = await supabase.from('admin_users').select('full_name').eq('id', user.id).maybeSingle();
      setName(row?.full_name ?? null);
    });
  }, [session.status]);

  if (session.status !== 'ready') {
    const message =
      session.status === 'loading'
        ? 'Checking your staff session…'
        : session.status === 'needs_mfa'
          ? 'Finish two-step verification before opening your account.'
          : session.status === 'no_role'
            ? 'This account has no admin role.'
            : 'Sign in on the staff page to see your account.';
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
      <AdminPage title="Account" help="Your staff sign-in. Customers do not use this page.">
        <div className="max-w-md space-y-4 rounded-3xl border border-ink/10 bg-cream p-6">
          <p className="flex items-center gap-2 text-sm text-ink">
            <ShieldCheck className="h-4 w-4 text-leaf" /> Signed in with two-step verification
          </p>
          <dl className="space-y-1 text-sm text-ink">
            <div>
              <dt className="inline text-ink-60">Email: </dt>
              <dd className="inline">{email || 'Not set'}</dd>
            </div>
            <div>
              <dt className="inline text-ink-60">Name: </dt>
              <dd className="inline">{name ?? 'Not set'}</dd>
            </div>
            <div>
              <dt className="inline text-ink-60">Role: </dt>
              <dd className="inline">{session.role}</dd>
            </div>
            <div>
              <dt className="inline text-ink-60">Two-step verification: </dt>
              <dd className="inline">On</dd>
            </div>
          </dl>
        </div>
      </AdminPage>
    </AdminLayout>
  );
}
