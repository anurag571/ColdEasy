import { useEffect, useState } from 'react';
import { AdminLayout } from '../components/admin/AdminLayout';
import { AdminPage, EmptyState, StatCard, plainStaffError } from '../components/admin/AdminBits';
import { supabase } from '../lib/supabase';
import { useAdminSession } from '../lib/useAdminSession';

type Counts = {
  leads_new_overdue?: number;
  leads_privacy_open?: number;
  alerts_failed_24h?: number;
  low_stock?: number;
  out_of_stock?: number;
};

const CARDS: { key: keyof Counts; title: string; help: string; href: string }[] = [
  {
    key: 'leads_new_overdue',
    title: 'New leads waiting over 24 h',
    help: 'Reply to people who have waited past the response time.',
    href: '/#/admin/leads?overdue=1',
  },
  {
    key: 'leads_privacy_open',
    title: 'Privacy requests open',
    help: 'Answer privacy requests that are still new or in contact.',
    href: '/#/admin/leads?type=privacy',
  },
  {
    key: 'low_stock',
    title: 'Low stock',
    help: 'Receive stock, or raise the low-stock level if this is expected.',
    href: '/#/admin/inventory?filter=low',
  },
  {
    key: 'out_of_stock',
    title: 'Wrong stock status',
    help: 'These still say in stock, but the quantity is zero.',
    href: '/#/admin/inventory?filter=wrong',
  },
  {
    key: 'alerts_failed_24h',
    title: 'Failed alerts',
    help: 'Check the recipients. A failed or held alert needs a look.',
    href: '/#/admin/settings/alerts',
  },
];

export function AdminHomePage() {
  const session = useAdminSession();
  const [counts, setCounts] = useState<Counts>({});
  const [error, setError] = useState('');

  useEffect(() => {
    if (!supabase || session.status !== 'ready') return;
    supabase.rpc('admin_todo_counts').then(({ data, error: rpcError }) => {
      if (rpcError) {
        setError(plainStaffError(rpcError.message));
        return;
      }
      setCounts((data ?? {}) as Counts);
    });
  }, [session.status]);

  const visible = CARDS.filter((card) => (counts[card.key] ?? 0) > 0);

  return (
    <AdminLayout>
      <AdminPage title="Home" help="Things that need a person. A card hides itself when the count is zero.">
        {error && <p className="mb-4 text-sm text-chilli">{error}</p>}
        {visible.length === 0 ? (
          <EmptyState>Nothing needs you right now.</EmptyState>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {visible.map((card) => (
              <StatCard key={card.key} count={counts[card.key] ?? 0} title={card.title} help={card.help} href={card.href} />
            ))}
          </div>
        )}
      </AdminPage>
    </AdminLayout>
  );
}
