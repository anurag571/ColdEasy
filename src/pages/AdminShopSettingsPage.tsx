import { useEffect, useRef, useState, type FormEvent } from 'react';
import { AdminLayout } from '../components/admin/AdminLayout';
import { AdminPage, ConfirmDialog, plainStaffError } from '../components/admin/AdminBits';
import { FieldHint } from '../components/admin/ui/FieldHint';
import { InfoTip } from '../components/admin/ui/InfoTip';
import { ActionNote, useActionNote } from '../components/admin/ui/ActionFeedback';
import { Button, Field } from '../components/admin/ui/primitives';
import { useAdminToast } from '../components/admin/ui/Toast';
import { rememberAdminReturn, useRememberAdminReturn } from '../lib/adminReturn';
import { supabase } from '../lib/supabase';
import { useAdminSession } from '../lib/useAdminSession';

type Settings = {
  low_stock_default: number;
  lead_response_hours: number;
  pack_sla_hours: number;
  data_request_days: number;
  quote_discount_percent: number;
  checkout_enabled: boolean;
};

const DEFAULTS: Settings = {
  low_stock_default: 2,
  lead_response_hours: 24,
  pack_sla_hours: 24,
  data_request_days: 30,
  quote_discount_percent: 10,
  checkout_enabled: false,
};

export function AdminShopSettingsPage() {
  const session = useAdminSession();
  const [form, setForm] = useState<Settings>(DEFAULTS);
  const [savedCheckout, setSavedCheckout] = useState(DEFAULTS.checkout_enabled);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState('');
  const [busy, setBusy] = useState(false);
  const [rebuildBusy, setRebuildBusy] = useState(false);
  const [rebuildNote, setRebuildNote] = useState('');
  const [confirmCheckout, setConfirmCheckout] = useState(false);
  const rebuildLock = useRef(false);
  const toast = useAdminToast();
  const actionNote = useActionNote();
  const saveLock = useRef(false);
  useEffect(() => {
    if (error) toast(error, 'error');
  }, [error, toast]);
  useEffect(() => {
    if (saved) toast(saved);
  }, [saved, toast]);

  useRememberAdminReturn(session.status);

  useEffect(() => {
    if (!supabase || session.status !== 'ready' || session.role !== 'owner') return;
    supabase
      .from('shop_settings')
      .select(
        'low_stock_default, lead_response_hours, pack_sla_hours, data_request_days, quote_discount_band_bps, checkout_enabled',
      )
      .eq('id', 1)
      .maybeSingle()
      .then(({ data, error: queryError }) => {
        if (queryError) {
          setError(plainStaffError(queryError.message));
          return;
        }
        if (data) {
          setForm({
            low_stock_default: data.low_stock_default,
            lead_response_hours: data.lead_response_hours,
            pack_sla_hours: data.pack_sla_hours,
            data_request_days: data.data_request_days,
            quote_discount_percent: Math.round(data.quote_discount_band_bps / 100),
            checkout_enabled: data.checkout_enabled,
          });
          setSavedCheckout(data.checkout_enabled);
        }
      });
  }, [session]);

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!supabase || saveLock.current) return;
    saveLock.current = true;
    setBusy(true);
    setSaved('');
    setError('');
    actionNote.clear();
    try {
      const { error: rpcError } = await supabase.rpc('admin_update_shop_settings', {
        p: {
          low_stock_default: form.low_stock_default,
          lead_response_hours: form.lead_response_hours,
          pack_sla_hours: form.pack_sla_hours,
          data_request_days: form.data_request_days,
          quote_discount_band_bps: form.quote_discount_percent * 100,
          checkout_enabled: form.checkout_enabled,
        },
      });
      if (rpcError) {
        const text = plainStaffError(rpcError.message);
        setError(text);
        actionNote.fail(text);
        return;
      }
      setSavedCheckout(form.checkout_enabled);
      setSaved('Saved.');
      actionNote.succeed('Saved.');
    } finally {
      setBusy(false);
      saveLock.current = false;
    }
  }

  async function queueRebuild() {
    if (rebuildLock.current || !supabase) return;
    rebuildLock.current = true;
    setRebuildBusy(true);
    setRebuildNote('');
    setError('');
    try {
      const { error: insertError } = await supabase
        .from('site_rebuilds')
        .insert({ reason: 'manual' });
      if (insertError) {
        setError(plainStaffError(insertError.message));
        return;
      }
      const { data, error: hookError } = await supabase.functions.invoke('site-rebuild', {
        headers: { 'x-rebuild-now': '1' },
      });
      const hookMessage =
        data && typeof data === 'object' && 'error' in data ? String(data.error) : '';
      if (hookMessage || hookError) {
        const text = "Couldn't start it now. It will run on its own within 10 minutes.";
        setError(text);
        actionNote.fail(text);
        return;
      }
      const note = 'Search listing updates in about 10 minutes.';
      setRebuildNote(note);
      setSaved(note);
    } finally {
      rebuildLock.current = false;
      setRebuildBusy(false);
    }
  }

  if (session.status !== 'ready') {
    const message =
      session.status === 'loading'
        ? 'Checking your staff session…'
        : session.status === 'needs_mfa'
          ? 'Finish two-step verification before opening shop settings.'
          : session.status === 'no_role'
            ? 'This account has no admin role.'
            : 'Sign in on the staff page to change shop settings.';
    return (
      <main className="mx-auto max-w-lg px-4 py-16 text-center">
        <p className="text-sm text-ink">{message}</p>
        <a
          href="/#/admin"
          className="mt-4 inline-block text-sm font-semibold text-leaf underline"
          onClick={rememberAdminReturn}
        >
          Go to staff sign-in
        </a>
      </main>
    );
  }

  if (session.role !== 'owner' && session.role !== 'developer') {
    return (
      <AdminLayout>
        <AdminPage title="Shop settings">
          <p className="text-sm text-ink">Only the owner can change shop settings.</p>
        </AdminPage>
      </AdminLayout>
    );
  }

  return (
    <AdminLayout>
      <AdminPage
        title="Shop settings"
        pageKey="settings"
        help="These rules apply to the whole shop. Leave a field at its default unless you mean to change it."
      >
        <form
          onSubmit={save}
          className="max-w-lg space-y-5 rounded-2xl border border-ink/8 bg-white p-4 shadow-sm"
        >
          <label className="block text-sm">
            Default low-stock level
            <input
              className="mt-1 w-full rounded-xl border border-ink/15 bg-cream px-3 py-2"
              inputMode="numeric"
              value={form.low_stock_default}
              onChange={(event) =>
                setForm({ ...form, low_stock_default: Number(event.target.value) })
              }
            />
            <span className="mt-1 block text-xs text-ink-60">
              Used as the starting warning level. Default {DEFAULTS.low_stock_default}. Allowed 0 to
              10000. Changing this does not rewrite existing variants.
            </span>
          </label>
          <label className="block text-sm">
            Lead response time (hours)
            <input
              className="mt-1 w-full rounded-xl border border-ink/15 bg-cream px-3 py-2"
              inputMode="numeric"
              value={form.lead_response_hours}
              onChange={(event) =>
                setForm({ ...form, lead_response_hours: Number(event.target.value) })
              }
            />
            <span className="mt-1 block text-xs text-ink-60">
              A new lead older than this shows on Home. Default {DEFAULTS.lead_response_hours}{' '}
              hours. Allowed 1 to 168.
            </span>
          </label>
          <label className="block text-sm">
            Pack time (hours)
            <input
              className="mt-1 w-full rounded-xl border border-ink/15 bg-cream px-3 py-2"
              inputMode="numeric"
              value={form.pack_sla_hours}
              onChange={(event) => setForm({ ...form, pack_sla_hours: Number(event.target.value) })}
            />
            <span className="mt-1 block text-xs text-ink-60">
              How long a paid order may wait before it is packed. Default {DEFAULTS.pack_sla_hours}{' '}
              hours. The order desk uses this later.
            </span>
          </label>
          <div className="text-sm">
            <span className="flex items-center gap-1">
              Data request days
              <InfoTip helpKey="settings.privacyDays" />
            </span>
            <input
              className="mt-1 w-full rounded-xl border border-ink/15 bg-cream px-3 py-2"
              inputMode="numeric"
              aria-label="Data request days"
              value={form.data_request_days}
              onChange={(event) =>
                setForm({ ...form, data_request_days: Number(event.target.value) })
              }
            />
            <span className="mt-1 block text-xs text-ink-60">
              Days until a privacy request is due. Default {DEFAULTS.data_request_days}. Allowed 1
              to 90.
            </span>
          </div>
          <label className="block text-sm">
            Quote discount before the owner must approve (%)
            <input
              id="quote-discount-band"
              className="mt-1 w-full rounded-xl border border-ink/15 bg-cream px-3 py-2"
              inputMode="numeric"
              value={form.quote_discount_percent}
              onChange={(event) =>
                setForm({ ...form, quote_discount_percent: Number(event.target.value) })
              }
            />
            <span className="mt-1 block text-xs text-ink-60">
              A quotation line discounted more than this, measured from the dealer price when the
              buyer is a dealer, waits for the owner. Default {DEFAULTS.quote_discount_percent}%.
              Allowed 0 to 100.
            </span>
          </label>
          <Field label="Online checkout" helpKey="settings.checkout">
            <button
              id="online-checkout"
              type="button"
              role="switch"
              aria-checked={form.checkout_enabled}
              aria-label="Online checkout"
              className="flex min-h-11 items-center gap-3 text-left"
              onClick={() => {
                if (form.checkout_enabled) {
                  setForm({ ...form, checkout_enabled: false });
                  return;
                }
                setConfirmCheckout(true);
              }}
            >
              <span
                aria-hidden="true"
                className={`relative h-7 w-12 shrink-0 rounded-full ${form.checkout_enabled ? 'bg-leaf' : 'bg-ink/25'}`}
              >
                <span
                  className={`absolute top-0.5 h-6 w-6 rounded-full bg-white shadow-sm ${form.checkout_enabled ? 'left-5' : 'left-0.5'}`}
                />
              </span>
              <span className="text-sm text-ink">
                {form.checkout_enabled
                  ? 'On: customers can pay on the site'
                  : 'Off: customers see enquiry only'}
              </span>
            </button>
          </Field>
          {form.checkout_enabled !== savedCheckout ? (
            <p className="text-sm text-marigold">Not saved yet</p>
          ) : null}
          <div>
            <div className="flex flex-wrap items-center gap-3">
              <Button
                type="button"
                variant="secondary"
                loading={rebuildBusy}
                disabled={rebuildBusy}
                onClick={() => void queueRebuild()}
              >
                {rebuildBusy ? 'Queuing update...' : 'Update Google & share previews now'}
              </Button>
              {rebuildNote ? <p className="text-sm text-leaf">{rebuildNote}</p> : null}
            </div>
            <FieldHint helpKey="settings.rebuild" />
          </div>
          <div className="sticky bottom-16 z-10 flex bg-sand py-2 md:static">
            <Button type="submit" variant="primary" loading={busy} disabled={busy}>
              {busy ? 'Saving...' : 'Save settings'}
            </Button>
            <ActionNote text={actionNote.text} tone={actionNote.tone} />
          </div>
        </form>
        <ConfirmDialog
          open={confirmCheckout}
          title="Turn online checkout on?"
          body="Customers will be able to pay on the site. Save settings after you confirm."
          confirmLabel="Turn on"
          onConfirm={() => {
            setForm({ ...form, checkout_enabled: true });
            setConfirmCheckout(false);
          }}
          onCancel={() => setConfirmCheckout(false)}
        />
      </AdminPage>
    </AdminLayout>
  );
}
