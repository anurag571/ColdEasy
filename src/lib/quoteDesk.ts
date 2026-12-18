import { plainStaffError } from '../content/adminErrors';
import { supabase } from './supabase';

export type DeskCall = { ok: boolean; result?: unknown; error?: string };

export const SIGN_IN_CHECK_FAILED = 'Sign-in check failed. Sign out and in again; if it repeats, tell the developer.';

export function deskFailure(error?: string): string {
  if (!error) return 'That could not be saved.';
  if (/invalid jwt|non-2xx|failed to send a request|edge function returned/i.test(error)) return SIGN_IN_CHECK_FAILED;
  return plainStaffError(error);
}

export async function callQuoteDesk(body: Record<string, unknown>): Promise<DeskCall> {
  if (!supabase) return { ok: false, error: 'Sign-in is not available in this build.' };
  const { data, error } = await supabase.functions.invoke('admin-quotes', { body });
  if (error) {
    const context = (error as { context?: { clone?: () => { json: () => Promise<unknown> }; json?: () => Promise<unknown> } }).context;
    try {
      const readable = context?.clone?.() ?? context;
      const payload = readable && typeof readable.json === 'function'
        ? await readable.json() as { error?: string }
        : null;
      if (payload?.error) return { ok: false, error: payload.error };
    } catch {
      return { ok: false, error: SIGN_IN_CHECK_FAILED };
    }
    return { ok: false, error: deskFailure(error.message) };
  }
  const payload = data as { ok?: boolean; error?: string; result?: unknown } | null;
  if (!payload || payload.error) return { ok: false, error: payload?.error ?? 'That could not be saved.' };
  return { ok: true, result: payload.result };
}
