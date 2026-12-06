import { supabase } from './supabase';

export type OrderAction =
  | 'pack'
  | 'dispatch'
  | 'deliver'
  | 'cancel'
  | 'request_refund'
  | 'record_refund'
  | 'note'
  | 'customer_note'
  | 'record_payment';

export function nextOrderActions(input: {
  status: string;
  role: string;
  channel: string;
  dispatchAfter: string;
  bankWait?: boolean;
}): OrderAction[] {
  const staff = input.role === 'owner' || input.role === 'operations' || input.role === 'support';
  if (!staff) return [];
  const notes: OrderAction[] = ['note'];
  if (input.role === 'owner' || input.role === 'operations') notes.push('customer_note');
  if (input.bankWait || (input.channel === 'web' && (input.status === 'verifying' || input.status === 'payment_failed'))) {
    return notes;
  }
  if (input.role === 'support') return notes;

  const actions: OrderAction[] = [];
  const canPack = input.status === 'paid' || (input.status === 'part_paid' && input.channel !== 'web' && input.dispatchAfter === 'advance');
  if (canPack) actions.push('pack');
  if (input.status === 'packed') actions.push('dispatch');
  if (input.status === 'dispatched') actions.push('deliver');
  if (['pending_payment', 'payment_failed', 'part_paid', 'paid', 'packed'].includes(input.status)) {
    actions.push('cancel');
    if (input.channel !== 'web') actions.push('record_payment');
  }
  if (input.status === 'cancelled' || input.status === 'paid' || input.status === 'part_paid') {
    actions.push('request_refund');
    if (input.role === 'owner') actions.push('record_refund');
  }
  return [...actions, ...notes];
}

export async function callOrderDesk(body: Record<string, unknown>): Promise<{ ok: boolean; result?: unknown; error?: string }> {
  if (!supabase) return { ok: false, error: 'Supabase is not configured.' };
  const { data, error } = await supabase.functions.invoke('admin-orders', { body });
  if (error) {
    const context = (error as { context?: { clone?: () => { json: () => Promise<unknown> }; json?: () => Promise<unknown> } }).context;
    try {
      const readable = context?.clone?.() ?? context;
      const payload = readable && typeof readable.json === 'function'
        ? await readable.json() as { error?: string }
        : null;
      if (payload?.error) return { ok: false, error: payload.error };
    } catch {
      // The function reply had no JSON body.
    }
    return { ok: false, error: error.message };
  }
  return { ok: true, result: (data as { result?: unknown })?.result ?? data };
}
