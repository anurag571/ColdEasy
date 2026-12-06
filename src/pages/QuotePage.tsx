import { useEffect, useState } from 'react';
import { amountInWords, gstSplit } from '../lib/quoteMoney';
import { formatInrFromPaise } from '../lib/format';

type Line = {
  description: string;
  qty: number;
  unit_price_incl_paise: number;
  line_total_paise: number;
  gst_rate_bps: number;
  gst_paise: number;
  hsn_sac_code: string;
};

type QuoteView = {
  error?: string;
  quote_no?: string;
  version?: number;
  status?: string;
  valid_until?: string;
  place_of_supply_state_code?: string;
  place_of_supply_rule?: string;
  requested_status?: string;
  requested_version?: number;
  terms?: string | null;
  delivery_terms?: string | null;
  organisation_name?: string;
  total_paise?: number;
  advance_bps?: number;
  lines?: Line[];
  seller?: { name: string; gstin: string; state_code: string };
  bank?: { account_name: string | null; bank_name: string | null; account_no: string | null; ifsc: string | null; upi_id: string | null } | null;
  public_token?: string;
  order_token?: string | null;
};

async function postQuote(body: Record<string, unknown>) {
  const base = import.meta.env.VITE_SUPABASE_URL as string | undefined;
  const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;
  if (!base || !key) return { status: 503, data: { error: 'not_configured' } as QuoteView };
  try {
    const response = await fetch(`${base.replace(/\/$/, '')}/functions/v1/quote-public`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', apikey: key },
      body: JSON.stringify(body),
    });
    const data = (await response.json().catch(() => ({}))) as QuoteView;
    return { status: response.status, data };
  } catch {
    return { status: 503, data: { error: 'unavailable' } as QuoteView };
  }
}

export function QuotePage({ token }: { token: string }) {
  const [quote, setQuote] = useState<QuoteView | null>(null);
  const [message, setMessage] = useState('');
  const [name, setName] = useState('');
  const [designation, setDesignation] = useState('');
  const [reference, setReference] = useState('');
  const [amount, setAmount] = useState('');
  const [proofPath, setProofPath] = useState('');

  useEffect(() => {
    void postQuote({ action: 'view', token }).then((result) => setQuote(result.data));
  }, [token]);

  if (!quote) return <main className="mx-auto max-w-3xl px-4 py-10">Loading the quotation.</main>;
  if (quote.error) return <main className="mx-auto max-w-3xl px-4 py-10">This quotation is not available.</main>;

  const total = quote.total_paise ?? 0;
  const due = Math.round(total * (quote.advance_bps ?? 5000) / 10000);
  const gst = (quote.lines ?? []).reduce((sum, line) => sum + line.gst_paise, 0);
  const split = gstSplit(gst, quote.place_of_supply_state_code ?? '');
  const expired = quote.status === 'expired';

  return (
    <main className="mx-auto max-w-3xl bg-white px-4 py-10 print:max-w-none">
      <style>{`@media print { @page { size: A4; margin: 12mm; } header, nav, footer, .no-print { display: none !important; } main { font-size: 11px; } table { font-size: 10px; } }`}</style>
      <p className="font-heading text-sm font-bold tracking-wide">Quotation, not a tax invoice</p>
      {quote.requested_status === 'superseded' && <p className="mt-2 text-sm">Version {quote.requested_version} was superseded. This page shows version {quote.version}.</p>}
      <h1 className="mt-2 font-heading text-2xl font-bold">{quote.quote_no} · version {quote.version}</h1>
      <p className="mt-1 text-sm">{quote.seller?.name} · GSTIN {quote.seller?.gstin}</p>
      <p className="text-sm">For {quote.organisation_name}. Place of supply {quote.place_of_supply_state_code} ({quote.place_of_supply_rule === 'bill_to' ? 'bill-to' : 'ship-to'}). Valid until {quote.valid_until}.</p>
      <table className="mt-6 w-full text-left text-sm">
        <thead><tr><th>Description</th><th>HSN</th><th>Qty</th><th>Amount</th></tr></thead>
        <tbody>
          {(quote.lines ?? []).map((line, index) => (
            <tr key={index} className="border-t"><td className="py-2">{line.description}</td><td>{line.hsn_sac_code}</td><td>{line.qty}</td><td>{formatInrFromPaise(line.line_total_paise)}</td></tr>
          ))}
        </tbody>
      </table>
      <p className="mt-4 text-sm">Total {formatInrFromPaise(total)}. {split.igst ? `IGST ${formatInrFromPaise(split.igst)}` : `CGST ${formatInrFromPaise(split.cgst)} · SGST ${formatInrFromPaise(split.sgst)}`}.</p>
      <p className="text-sm">{amountInWords(total)}</p>
      {expired && <p className="no-print mt-6">This quotation expired on {quote.valid_until}. Ask us for a fresh one.</p>}
      {quote.status === 'sent' && (
        <form className="no-print mt-6 space-y-2" onSubmit={(event) => {
          event.preventDefault();
          void postQuote({ action: 'accept', token: quote.public_token ?? token, name, designation, authorised: true, turnstile_token: 'local' }).then((result) => {
            const error = result.data?.error;
            if (result.status === 200 && !error) setMessage('Accepted. The pay panel is ready.');
            else if (error === 'address_missing') setMessage('This quotation needs a delivery address before it can be accepted.');
            else setMessage('The quotation could not be accepted.');
            void postQuote({ action: 'view', token }).then((next) => setQuote(next.data));
          });
        }}>
          <p className="text-sm">I am authorised to accept on behalf of {quote.organisation_name}.</p>
          <input className="w-full rounded-xl border px-3 py-2" placeholder="Name" value={name} onChange={(event) => setName(event.target.value)} />
          <input className="w-full rounded-xl border px-3 py-2" placeholder="Designation" value={designation} onChange={(event) => setDesignation(event.target.value)} />
          <button className="rounded-full bg-leaf px-4 py-2 text-sm text-white" type="submit">Accept</button>
        </form>
      )}
      {quote.order_token && (
        <p className="no-print mt-4 text-sm"><a className="underline" href={`/order/${quote.order_token}`}>Open the order</a></p>
      )}
      {(quote.status === 'accepted' || quote.status === 'ordered') && (
        <section className="no-print mt-6 space-y-2">
          <h2 className="font-heading font-bold">Pay</h2>
          <p className="text-sm">Due now {formatInrFromPaise(due)} of {formatInrFromPaise(total)}.</p>
          {quote.bank ? (
            <p className="text-sm">{quote.bank.account_name} · {quote.bank.bank_name} · {quote.bank.account_no} · {quote.bank.ifsc} · {quote.bank.upi_id}</p>
          ) : <p className="text-sm">The team will share the bank and UPI details.</p>}
          <form className="space-y-2" onSubmit={(event) => {
            event.preventDefault();
            void postQuote({
              action: 'report_payment',
              token: quote.public_token ?? token,
              source: 'upi_direct',
              amount_paise: Number(amount),
              reference,
              proof_path: proofPath || undefined,
              received_on: new Date().toISOString().slice(0, 10),
              turnstile_token: 'local',
            }).then((result) => setMessage(result.status === 200 ? 'Payment reported. It is not confirmed until we verify it.' : 'That payment could not be reported.'));
          }}>
            <input className="w-full rounded-xl border px-3 py-2" placeholder="Amount in paise" value={amount} onChange={(event) => setAmount(event.target.value)} />
            <input className="w-full rounded-xl border px-3 py-2" placeholder="UTR or reference" value={reference} onChange={(event) => setReference(event.target.value)} />
            <input className="text-sm" type="file" accept="application/pdf,image/jpeg,image/png" onChange={(event) => {
              const file = event.target.files?.[0];
              if (!file || file.size > 5_242_880) {
                setMessage('The proof must be a PDF, JPG, or PNG under 5 MB.');
                return;
              }
              void postQuote({
                action: 'proof_upload',
                token: quote.public_token ?? token,
                filename: file.name,
                content_type: file.type,
                turnstile_token: 'local',
              }).then(async (signed) => {
                const url = String((signed.data as { url?: string }).url ?? '');
                const path = String((signed.data as { path?: string }).path ?? '');
                if (!url || !path) {
                  setMessage('The proof could not be uploaded.');
                  return;
                }
                const upload = await fetch(url, { method: 'PUT', headers: { 'content-type': file.type }, body: file });
                if (!upload.ok) {
                  setMessage('The proof could not be uploaded.');
                  return;
                }
                setProofPath(path);
                setMessage('Proof attached.');
              });
            }} />
            <button className="rounded-full bg-ink px-4 py-2 text-sm text-cream" type="submit">I've paid</button>
          </form>
        </section>
      )}
      {message && <p className="no-print mt-4 text-sm">{message}</p>}
    </main>
  );
}
