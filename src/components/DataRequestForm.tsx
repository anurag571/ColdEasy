import { useRef, useState, type FormEvent } from 'react';
import { Loader2, Send } from 'lucide-react';
import { FormHoneypot } from './FormHoneypot';
import { LeadFormError } from './LeadFormError';
import { TurnstileWidget, turnstileRequired, type TurnstileHandle } from './TurnstileWidget';
import { submitLead, useFormReady, type LeadReason } from '../lib/submitLead';

export const DATA_REQUEST_TYPES = [
  ['access', 'Access'],
  ['correction', 'Correction'],
  ['erasure', 'Erasure'],
  ['withdraw_consent', 'Withdraw consent'],
  ['grievance', 'Grievance'],
  ['other', 'Other'],
] as const;

export const DATA_REQUEST_SUCCESS =
  'Request received. Reference sent to your mobile/email within 1 working day. We respond within 30 days.';

const CONSENT = 'I ask ColdEasy to act on this data request. I have read the privacy notice.';

export function DataRequestForm() {
  const [name, setName] = useState('');
  const [mobile, setMobile] = useState('');
  const [email, setEmail] = useState('');
  const [requestType, setRequestType] = useState<string>('access');
  const [details, setDetails] = useState('');
  const [consent, setConsent] = useState(false);
  const [website, setWebsite] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [reason, setReason] = useState<LeadReason | null>(null);
  const [sending, setSending] = useState(false);
  const [done, setDone] = useState(false);
  const [token, setToken] = useState('');
  const mountedAt = useRef(Date.now());
  const formReady = useFormReady();
  const turnstileRef = useRef<TurnstileHandle>(null);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const next: Record<string, string> = {};
    if (name.trim().length < 2) next.name = 'Enter your name.';
    const digits = mobile.replace(/\D/g, '');
    const local = digits.length === 12 && digits.startsWith('91') ? digits.slice(2) : digits.length === 11 && digits.startsWith('0') ? digits.slice(1) : digits;
    if (!/^[6-9]\d{9}$/.test(local)) next.mobile = 'Enter a 10-digit Indian mobile.';
    if (email.trim() && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())) next.email = 'That email does not look right.';
    if (!DATA_REQUEST_TYPES.some(([value]) => value === requestType)) next.request_type = 'Choose a request type.';
    if (details.length > 1000) next.details = 'Keep the details to 1000 characters.';
    if (!consent) next.consent = CONSENT;
    setErrors(next);
    if (Object.keys(next).length > 0) return;

    setSending(true);
    setReason(null);
    const result = await submitLead('enquiry', {
      mountedAt: mountedAt.current,
      type: 'privacy',
      name: name.trim(),
      mobile,
      email: email.trim() || undefined,
      message: details,
      answers: { request_type: requestType },
      consent_followup: true,
      website,
      turnstile_token: token || undefined,
    });
    setSending(false);
    if (result.ok === false) {
      setReason(result.reason);
      if (result.fields) setErrors(result.fields);
      turnstileRef.current?.reset();
      return;
    }
    setDone(true);
  }

  if (done) {
    return (
      <p className="rounded-[24px] border border-leaf/20 bg-leaf-light/50 p-6 text-sm text-ink">{DATA_REQUEST_SUCCESS}</p>
    );
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4 rounded-[24px] border border-ink/10 bg-white p-6">
      <h2 className="font-heading text-lg font-bold uppercase tracking-wider text-ink">Make a data request</h2>
      <label className="block text-sm">
        Name
        <input className="mt-1 w-full rounded-full border border-ink/15 px-4 py-3 text-sm" value={name} onChange={(event) => setName(event.target.value)} />
        {errors.name && <span className="mt-1 block text-xs text-chilli">{errors.name}</span>}
      </label>
      <label className="block text-sm">
        Mobile
        <input className="mt-1 w-full rounded-full border border-ink/15 px-4 py-3 text-sm" inputMode="tel" value={mobile} onChange={(event) => setMobile(event.target.value)} />
        {errors.mobile && <span className="mt-1 block text-xs text-chilli">{errors.mobile}</span>}
      </label>
      <label className="block text-sm">
        Email (optional)
        <input className="mt-1 w-full rounded-full border border-ink/15 px-4 py-3 text-sm" type="email" value={email} onChange={(event) => setEmail(event.target.value)} />
        {errors.email && <span className="mt-1 block text-xs text-chilli">{errors.email}</span>}
      </label>
      <label className="block text-sm">
        Request type
        <select className="mt-1 w-full rounded-full border border-ink/15 bg-white px-4 py-3 text-sm" value={requestType} onChange={(event) => setRequestType(event.target.value)}>
          {DATA_REQUEST_TYPES.map(([value, label]) => (
            <option key={value} value={value}>{label}</option>
          ))}
        </select>
      </label>
      <label className="block text-sm">
        Details
        <textarea className="mt-1 w-full rounded-2xl border border-ink/15 p-4 text-sm" maxLength={1000} rows={4} value={details} onChange={(event) => setDetails(event.target.value)} />
        {errors.details && <span className="mt-1 block text-xs text-chilli">{errors.details}</span>}
      </label>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" className="mt-1 h-4 w-4 accent-leaf" checked={consent} onChange={(event) => setConsent(event.target.checked)} />
        <span>{CONSENT} <a href="/privacy" className="text-leaf underline">Privacy notice</a></span>
      </label>
      {errors.consent && <p className="text-xs text-chilli">{errors.consent}</p>}
      <FormHoneypot value={website} onChange={setWebsite} />
      <TurnstileWidget ref={turnstileRef} onToken={setToken} />
      {reason && <LeadFormError reason={reason} />}
      <button
        type="submit"
        disabled={sending || !formReady || (turnstileRequired && !token)}
        className="inline-flex items-center gap-2 rounded-full bg-leaf px-6 py-3 text-sm font-semibold text-white disabled:opacity-60"
      >
        {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
        Send request
      </button>
    </form>
  );
}
