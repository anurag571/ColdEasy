import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react';
import { PaymentProofInput } from '../PaymentProofInput';
import { Field } from './ui/primitives';
import { callQuoteDesk } from '../../lib/quoteDesk';
import { supabase } from '../../lib/supabase';

const METHODS = [
  ['bank_transfer', 'Bank transfer'],
  ['upi_direct', 'UPI'],
  ['cheque', 'Cheque'],
  ['demand_draft', 'Demand draft'],
  ['cash', 'Cash'],
] as const;

const FORM_ID = 'record-payment';

function todayIst(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

function rupeesInput(paise: number): string {
  const rupees = paise / 100;
  return Number.isInteger(rupees) ? String(rupees) : rupees.toFixed(2);
}

type PanelState = {
  source: (typeof METHODS)[number][0];
  setSource: (value: (typeof METHODS)[number][0]) => void;
  amount: string;
  setAmount: (value: string) => void;
  reference: string;
  setReference: (value: string) => void;
  received: string;
  setReceived: (value: string) => void;
  today: string;
  needsReference: boolean;
  proofNote: string;
  saving: boolean;
  message: string;
  canSubmit: boolean;
  uploadProof: (file: File) => Promise<void>;
  reject: (message: string) => void;
  submit: (event: FormEvent) => Promise<void>;
};

const PanelContext = createContext<PanelState | null>(null);

const RECORDED = 'Recorded. An owner still has to verify it.';

export function RecordPaymentProvider({
  orderNo,
  balancePaise,
  paymentKey,
  onSaved,
  children,
}: {
  orderNo: string;
  balancePaise: number;
  paymentKey: string;
  onSaved: () => void;
  children: ReactNode;
}) {
  const [source, setSource] = useState<(typeof METHODS)[number][0]>('bank_transfer');
  const [amount, setAmount] = useState(() => rupeesInput(balancePaise));
  const [reference, setReference] = useState('');
  const [received, setReceived] = useState(() => todayIst());
  const [proofPath, setProofPath] = useState('');
  const [proofNote, setProofNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const today = todayIst();
  const amountPaise = Math.round(Number(amount) * 100);
  const needsReference = source !== 'cash';
  const canSubmit =
    !saving &&
    amountPaise > 0 &&
    received !== '' &&
    received <= today &&
    (!needsReference || reference.trim() !== '');

  const seenPayments = useRef<string | null>(null);

  useEffect(() => {
    setAmount(rupeesInput(balancePaise));
  }, [balancePaise]);

  useEffect(() => {
    if (!message.startsWith('Recorded.')) return;
    const timer = window.setTimeout(() => setMessage(''), 5_000);
    return () => window.clearTimeout(timer);
  }, [message]);

  useEffect(() => {
    if (seenPayments.current === null) {
      seenPayments.current = paymentKey;
      return;
    }
    if (seenPayments.current === paymentKey) return;
    seenPayments.current = paymentKey;
    setMessage((current) => (current.startsWith('Recorded.') ? '' : current));
  }, [paymentKey]);

  async function uploadProof(file: File) {
    if (!supabase) {
      setMessage('Sign-in is not available in this build.');
      return;
    }
    const safe = file.name.replace(/[^A-Za-z0-9._-]/g, '') || 'proof';
    const objectPath = `${orderNo}/${crypto.randomUUID()}-${safe}`;
    const { error } = await supabase.storage
      .from('payment-proofs')
      .upload(objectPath, file, { contentType: file.type });
    if (error) {
      setProofPath('');
      setProofNote('');
      setMessage('The proof could not be uploaded.');
      return;
    }
    setProofPath(`payment-proofs/${objectPath}`);
    setProofNote('Proof attached.');
    setMessage('');
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!canSubmit) return;
    setSaving(true);
    setMessage('');
    const found = await supabase?.from('orders').select('id').eq('order_no', orderNo).maybeSingle();
    const orderId = found?.data?.id;
    if (!orderId) {
      setSaving(false);
      setMessage('This order was not found.');
      return;
    }
    const result = await callQuoteDesk({
      action: 'record_payment',
      payment: {
        order_id: orderId,
        source,
        amount_paise: amountPaise,
        reference: reference.trim(),
        received_on: received,
        proof_path: proofPath || undefined,
      },
    });
    setSaving(false);
    if (!result.ok) {
      setMessage(result.error ?? 'That payment could not be recorded.');
      return;
    }
    setMessage(RECORDED);
    setReference('');
    setProofPath('');
    setProofNote('');
    onSaved();
  }

  return (
    <PanelContext.Provider
      value={{
        source,
        setSource,
        amount,
        setAmount,
        reference,
        setReference,
        received,
        setReceived,
        today,
        needsReference,
        proofNote,
        saving,
        message,
        canSubmit,
        uploadProof,
        reject: setMessage,
        submit,
      }}
    >
      {children}
    </PanelContext.Provider>
  );
}

export function RecordPaymentFields() {
  const panel = useContext(PanelContext);
  if (!panel) return null;
  return (
    <form id={FORM_ID} className="grid gap-2" onSubmit={(event) => void panel.submit(event)}>
      <h2 className="font-heading text-sm font-bold">Record payment</h2>
      <label>
        Method
        <select
          className="mt-1 w-full rounded-xl border px-3 py-2"
          value={panel.source}
          onChange={(event) => panel.setSource(event.target.value as (typeof METHODS)[number][0])}
        >
          {METHODS.map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <label>
        Amount (Rs)
        <input
          className="mt-1 w-full rounded-xl border px-3 py-2"
          inputMode="decimal"
          value={panel.amount}
          onChange={(event) => panel.setAmount(event.target.value)}
        />
      </label>
      <Field label="Reference / UTR" helpKey="orders.utr">
        <input
          className="w-full rounded-xl border px-3 py-2"
          value={panel.reference}
          onChange={(event) => panel.setReference(event.target.value)}
          required={panel.needsReference}
        />
      </Field>
      {panel.source === 'cash' ? <p className="text-xs text-ink-60">Not needed for cash.</p> : null}
      <label>
        Date received
        <input
          className="mt-1 w-full rounded-xl border px-3 py-2"
          type="date"
          max={panel.today}
          value={panel.received}
          onChange={(event) => panel.setReceived(event.target.value)}
        />
      </label>
      <Field label="Proof" helpKey="orders.proof">
        <PaymentProofInput
          onFile={(file) => void panel.uploadProof(file)}
          onReject={panel.reject}
        />
      </Field>
      {panel.proofNote ? <p className="text-xs text-ink-60">{panel.proofNote}</p> : null}
    </form>
  );
}

export function RecordPaymentSubmit() {
  const panel = useContext(PanelContext);
  if (!panel) return null;
  return (
    <>
      <button
        className="min-h-11 rounded-full bg-ink px-4 text-sm text-cream disabled:opacity-50"
        form={FORM_ID}
        type="submit"
        disabled={panel.saving || !panel.canSubmit}
      >
        Record payment
      </button>
      {panel.message ? <p className="text-sm">{panel.message}</p> : null}
    </>
  );
}
