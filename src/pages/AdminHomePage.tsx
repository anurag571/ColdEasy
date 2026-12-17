import { useEffect, useState } from 'react';
import { AdminLayout } from '../components/admin/AdminLayout';
import { AdminPage, EmptyState, plainStaffError } from '../components/admin/AdminBits';
import { useAdminToast } from '../components/admin/ui/Toast';
import { StatTile } from '../components/admin/ui/primitives';
import { useRememberAdminReturn } from '../lib/adminReturn';
import { supabase } from '../lib/supabase';
import { useAdminSession } from '../lib/useAdminSession';

type Counts = {
  leads_new_overdue?: number;
  leads_privacy_open?: number;
  alerts_failed_24h?: number;
  low_stock?: number;
  out_of_stock?: number;
  follow_ups_due?: number;
  leads_unassigned?: number;
  variants_missing_tax?: number;
  data_requests_open?: number;
  data_requests_due_7d?: number;
  data_requests_overdue?: number;
  quotes_pending_approval?: number;
  payments_to_verify?: number;
  quotes_expiring_7d?: number;
  to_pack?: number;
  pack_overdue?: number;
  to_ship?: number;
  ship_overdue?: number;
  refunds_requested?: number;
  oversold?: number;
  products_draft_ready?: number;
  products_missing_photos?: number;
  coupons_ending_2d?: number;
  coupons_90_used?: number;
  dealer_followups_due?: number;
  dealer_documents_expiring?: number;
  distributor_leads_unconverted?: number;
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
    key: 'follow_ups_due',
    title: 'Follow-ups due',
    help: 'Leads whose follow-up date has arrived.',
    href: '/#/admin/leads?followup=1',
  },
  {
    key: 'leads_unassigned',
    title: 'Unassigned leads',
    help: 'New leads with nobody assigned, older than 2 hours.',
    href: '/#/admin/leads?unassigned=1',
  },
  {
    key: 'products_draft_ready',
    title: 'Drafts ready to publish',
    help: 'Unpublished products whose checklist is complete.',
    href: '/#/admin/products',
  },
  {
    key: 'products_missing_photos',
    title: 'Products missing a main photo',
    help: 'These still need a main photo before they can be published.',
    href: '/#/admin/products',
  },
  {
    key: 'variants_missing_tax',
    title: 'Variants missing tax',
    help: 'A variant without GST or HSN cannot be sold online.',
    href: '/#/admin/products',
  },
  {
    key: 'data_requests_open',
    title: 'Data requests open',
    help: 'Privacy requests that are not closed.',
    href: '/#/admin/privacy',
  },
  {
    key: 'data_requests_due_7d',
    title: 'Data requests due in 7 days',
    help: 'These privacy requests are inside the last week.',
    href: '/#/admin/privacy',
  },
  {
    key: 'data_requests_overdue',
    title: 'Data requests overdue',
    help: 'The due date has passed.',
    href: '/#/admin/privacy',
  },
  {
    key: 'quotes_pending_approval',
    title: 'Quotations awaiting approval',
    help: 'An owner needs to approve these before they can be sent.',
    href: '/#/admin/quotes?tab=pending_approval',
  },
  {
    key: 'payments_to_verify',
    title: 'Payments to verify',
    help: 'Reported and recorded payments that are not confirmed yet.',
    href: '/#/admin/payments',
  },
  {
    key: 'quotes_expiring_7d',
    title: 'Quotations expiring in 7 days',
    help: 'Sent quotations whose validity is almost over.',
    href: '/#/admin/quotes?tab=sent',
  },
  {
    key: 'to_pack',
    title: 'Orders to pack',
    help: 'Paid orders, and advance orders that can ship before the balance.',
    href: '/#/admin/orders?tab=to_pack',
  },
  {
    key: 'pack_overdue',
    title: 'Packing overdue',
    help: 'These have waited longer than the pack time.',
    href: '/#/admin/orders?tab=to_pack',
  },
  {
    key: 'to_ship',
    title: 'Orders to ship',
    help: 'Packed orders waiting for a courier and tracking number.',
    href: '/#/admin/orders?tab=to_ship',
  },
  {
    key: 'ship_overdue',
    title: 'Shipping overdue',
    help: 'Packed orders that have waited longer than the ship time.',
    href: '/#/admin/orders?tab=to_ship',
  },
  {
    key: 'refunds_requested',
    title: 'Refunds to record',
    help: 'Requested refunds that only the owner can record.',
    href: '/#/admin/orders?tab=done',
  },
  {
    key: 'oversold',
    title: 'Oversold orders',
    help: 'A sale could not take the full quantity. Add a note once it is handled.',
    href: '/#/admin/orders?tab=all',
  },
  {
    key: 'coupons_ending_2d',
    title: 'Coupon ending in 2 days',
    help: 'This campaign is about to stop taking the code.',
    href: '/#/admin/coupons',
  },
  {
    key: 'coupons_90_used',
    title: 'Coupon 90% used',
    help: 'Reserved and redeemed uses are at least 90% of the limit.',
    href: '/#/admin/coupons',
  },
  {
    key: 'dealer_followups_due',
    title: 'Dealer follow-up due',
    help: 'Dealers whose next follow-up date has arrived.',
    href: '/#/admin/dealers?followup=1',
  },
  {
    key: 'dealer_documents_expiring',
    title: 'Dealer document or agreement expires within 30 days',
    help: 'Check the agreement and uploaded documents.',
    href: '/#/admin/dealers',
  },
  {
    key: 'distributor_leads_unconverted',
    title: 'New distributor lead not converted after 7 days',
    help: 'Distributor and partner leads still waiting to become applicants.',
    href: '/#/admin/leads?type=distributor',
  },
  {
    key: 'alerts_failed_24h',
    title: 'Failed alerts',
    help: 'Check the recipients. A failed or held alert needs a look.',
    href: '/#/admin/settings/alerts',
  },
];

const KPI: { key: keyof Counts; accent: 'leaf' | 'marigold' | 'sky' | 'olive' }[] = [
  { key: 'to_pack', accent: 'leaf' },
  { key: 'payments_to_verify', accent: 'marigold' },
  { key: 'leads_new_overdue', accent: 'sky' },
  { key: 'quotes_pending_approval', accent: 'olive' },
];

function urgency(key: string): string {
  if (key.includes('overdue')) return 'border-l-chilli';
  if (key.includes('due') || key.includes('expiring')) return 'border-l-marigold';
  return 'border-l-sky';
}

export function AdminHomePage() {
  const session = useAdminSession();
  const toast = useAdminToast();
  useRememberAdminReturn(session.status);
  const [counts, setCounts] = useState<Counts>({});

  useEffect(() => {
    if (!supabase || session.status !== 'ready') return;
    supabase.rpc('admin_todo_counts').then(({ data, error: rpcError }) => {
      if (rpcError) {
        toast(plainStaffError(rpcError.message), 'error');
        return;
      }
      setCounts((data ?? {}) as Counts);
    });
  }, [session.status, toast]);

  const visible = CARDS.filter((card) => (counts[card.key] ?? 0) > 0 && !KPI.some((item) => item.key === card.key));

  return (
    <AdminLayout>
      <AdminPage title="Home" help="Numbers that need someone today.">
        <div className="mb-6 grid grid-cols-2 gap-3 xl:grid-cols-4">
          {KPI.map((item) => {
            const card = CARDS.find((entry) => entry.key === item.key);
            if (!card) return null;
            return (
              <StatTile
                key={item.key}
                label={card.title}
                value={counts[item.key] ?? 0}
                sub={card.help}
                href={card.href}
                accent={item.accent}
              />
            );
          })}
        </div>
        {visible.length === 0 ? (
          CARDS.some((card) => (counts[card.key] ?? 0) > 0) ? null : <EmptyState>Nothing needs you right now.</EmptyState>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {visible.map((card) => (
              <a key={card.key} href={card.href} className={`block rounded-2xl border border-ink/8 border-l-4 bg-white p-4 shadow-sm ${urgency(card.key)}`}>
                <p className="font-heading text-3xl font-bold tabular-nums text-ink">{counts[card.key] ?? 0}</p>
                <p className="mt-1 text-sm font-semibold text-ink">{card.title}</p>
                <p className="mt-1 text-sm text-ink-60">{card.help}</p>
              </a>
            ))}
          </div>
        )}
      </AdminPage>
    </AdminLayout>
  );
}
