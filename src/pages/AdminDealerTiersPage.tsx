import { useEffect, useState, type FormEvent } from 'react';
import { AdminLayout } from '../components/admin/AdminLayout';
import { AdminPage } from '../components/admin/AdminBits';
import { useAdminToast } from '../components/admin/ui/Toast';
import { Button, Card, Field } from '../components/admin/ui/primitives';
import { useRememberAdminReturn } from '../lib/adminReturn';
import { plainStaffError } from '../content/adminErrors';
import { callDealerDesk } from '../lib/dealerDesk';
import { supabase } from '../lib/supabase';
import { useAdminSession } from '../lib/useAdminSession';

type Tier = { id: string; name: string; discount_bps: number; is_active: boolean };

export function AdminDealerTiersPage() {
  const session = useAdminSession();
  useRememberAdminReturn(session.status);
  const toast = useAdminToast();
  const [tiers, setTiers] = useState<Tier[]>([]);
  const [name, setName] = useState('');
  const [percent, setPercent] = useState('12');

  function load() {
    if (!supabase) return;
    supabase.from('dealer_price_tiers').select('id, name, discount_bps, is_active').order('name').then(({ data, error }) => {
      if (error) toast(plainStaffError(error.message, error.code), 'error');
      setTiers((data ?? []) as Tier[]);
    });
  }

  useEffect(() => {
    if (!supabase || session.status !== 'ready') return;
    supabase.from('dealer_price_tiers').select('id, name, discount_bps, is_active').order('name').then(({ data, error }) => {
      if (error) toast(plainStaffError(error.message, error.code), 'error');
      setTiers((data ?? []) as Tier[]);
    });
  }, [session.status, toast]);

  async function save(event: FormEvent) {
    event.preventDefault();
    const result = await callDealerDesk({
      action: 'save_tier',
      tier: { name, discount_bps: Math.round(Number(percent) * 100), is_active: true },
    });
    toast(result.ok ? 'Tier saved.' : (result.error ?? 'That tier could not be saved.'), result.ok ? 'success' : 'error');
    if (result.ok) {
      setName('');
      load();
    }
  }

  return (
    <AdminLayout>
      <AdminPage title="Dealer tiers" pageKey="dealers" help="Only the owner sets a discount off the selling price. An override, when present, replaces that discount.">
        <Card title="New tier">
          <form className="grid gap-3 sm:grid-cols-[1fr_8rem_auto] sm:items-end" onSubmit={(event) => void save(event)}>
            <Field label="Name">
              <input className="w-full min-w-0 rounded-xl border border-ink/15 bg-white px-3 py-2" value={name} onChange={(event) => setName(event.target.value)} required />
            </Field>
            <Field label="Discount %" help="0 to 40">
              <input className="w-full min-w-0 rounded-xl border border-ink/15 bg-white px-3 py-2" inputMode="decimal" value={percent} onChange={(event) => setPercent(event.target.value)} required />
            </Field>
            <Button type="submit">Save tier</Button>
          </form>
        </Card>
        <ul className="mt-4 space-y-2">
          {tiers.map((tier) => (
            <li key={tier.id} className="rounded-2xl border border-ink/8 bg-white px-4 py-3 text-sm shadow-sm">
              <span className="font-semibold">{tier.name}</span>
              <span className="text-ink-60"> · {tier.discount_bps / 100}% {tier.is_active ? '' : '· inactive'}</span>
            </li>
          ))}
        </ul>
      </AdminPage>
    </AdminLayout>
  );
}
