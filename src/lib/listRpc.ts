import { plainStaffError } from '../content/adminErrors';
import { supabase } from './supabase';

export type RpcList = { rows: Record<string, unknown>[]; total: number };

export function asRpcList(data: unknown): RpcList {
  if (data && typeof data === 'object' && Array.isArray((data as { rows?: unknown }).rows)) {
    const payload = data as { rows: Record<string, unknown>[]; total?: unknown; row_count?: unknown };
    const total = typeof payload.total === 'number' ? payload.total : typeof payload.row_count === 'number' ? payload.row_count : payload.rows.length;
    return { rows: payload.rows, total };
  }
  if (Array.isArray(data)) return { rows: data as Record<string, unknown>[], total: data.length };
  return { rows: [], total: 0 };
}

export async function callListRpc(
  name: string,
  args: Record<string, unknown>,
): Promise<{ ok: boolean; list: RpcList; error: string }> {
  if (!supabase) return { ok: false, list: { rows: [], total: 0 }, error: 'Sign-in is not available in this build.' };
  const { data, error } = await supabase.rpc(name as never, args as never);
  if (error) return { ok: false, list: { rows: [], total: 0 }, error: plainStaffError(error.message, error.code) };
  return { ok: true, list: asRpcList(data), error: '' };
}

export async function staffDisplayName(userId: string): Promise<string> {
  if (!supabase) return '';
  const { data } = await supabase.from('admin_users').select('full_name').eq('id', userId).maybeSingle();
  return data?.full_name ?? '';
}

export function canExportPersonal(role: string): boolean {
  return role === 'owner' || role === 'operations';
}

export function paiseFromRupees(value: string): number {
  const amount = Number(value);
  if (!Number.isFinite(amount)) return 0;
  return Math.round(amount * 100);
}
