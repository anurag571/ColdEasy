import { supabase } from './supabase';

export type DeskCall = { ok: boolean; result?: unknown; error?: string };

export async function callQuoteDesk(body: Record<string, unknown>): Promise<DeskCall> {
  if (!supabase) return { ok: false, error: 'Sign-in is not available in this build.' };
  const { data, error } = await supabase.functions.invoke('admin-quotes', { body });
  if (error) return { ok: false, error: error.message };
  const payload = data as { ok?: boolean; error?: string; result?: unknown } | null;
  if (!payload || payload.error) return { ok: false, error: payload?.error ?? 'That could not be saved.' };
  return { ok: true, result: payload.result };
}
