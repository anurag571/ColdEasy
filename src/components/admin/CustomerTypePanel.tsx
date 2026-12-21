import { useEffect, useMemo, useState } from 'react';
import { formatIstDay } from '../../content/adminLabels';
import {
  CUSTOMER_SEGMENT_OPTIONS,
  isCustomerSegment,
  suggestedSegmentFromPersona,
  type CustomerSegment,
} from '../../lib/customerSegment';
import { shownText } from '../../lib/customerView';
import { callQuoteDesk } from '../../lib/quoteDesk';
import { Button, Card } from './ui/primitives';
import { CustomerTypeChip } from './CustomerTypeChip';

type Suggested = { product_id?: string; name?: string };

export function CustomerTypePanel({
  kind,
  recordId,
  detail,
  canEdit,
  onSaved,
}: {
  kind: 'contact' | 'organisation';
  recordId: string;
  detail: Record<string, unknown>;
  canEdit: boolean;
  onSaved: () => void;
}) {
  const contact = (detail.contact ?? {}) as Record<string, unknown>;
  const organisation = (detail.organisation ?? {}) as Record<string, unknown>;
  const saved = shownText(kind === 'contact' ? detail.segment_own ?? contact.segment : organisation.segment ?? detail.segment);
  const shown = shownText(detail.segment) || saved;
  const suggestion = kind === 'contact' ? suggestedSegmentFromPersona(contact.persona) : '';
  const initial = (isCustomerSegment(saved) ? saved : suggestion || (isCustomerSegment(shown) ? shown : '')) as CustomerSegment | '';
  const [choice, setChoice] = useState<CustomerSegment | ''>(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    setChoice(initial);
  }, [initial, recordId]);
  const suggested = Array.isArray(detail.suggested_products) ? (detail.suggested_products as Suggested[]) : [];
  const setBy = shownText(detail.segment_set_by_name);
  const setAt = shownText(kind === 'contact' ? contact.segment_set_at : organisation.segment_set_at);
  const fromForm = !saved && Boolean(suggestion);
  const quoteBase =
    kind === 'organisation'
      ? `/#/admin/quotes/new?org=${encodeURIComponent(recordId)}`
      : `/#/admin/quotes/new?contact=${encodeURIComponent(recordId)}`;

  const setLine = useMemo(() => {
    if (!saved || !setBy || !setAt) return '';
    return `Set by ${setBy} on ${formatIstDay(setAt)}`;
  }, [saved, setBy, setAt]);

  async function save() {
    if (!choice) {
      setError('Choose a customer type.');
      return;
    }
    setBusy(true);
    setError('');
    const result = await callQuoteDesk(
      kind === 'contact'
        ? { action: 'set_contact_segment', contact_id: recordId, segment: choice }
        : { action: 'set_organisation_segment', organisation_id: recordId, segment: choice },
    );
    setBusy(false);
    if (!result.ok) {
      setError(result.error ?? 'That type could not be saved.');
      return;
    }
    onSaved();
  }

  return (
    <div className="space-y-4">
      <Card title="Customer type">
        <div className="space-y-3">
          <p className="text-sm">
            Showing <CustomerTypeChip segment={shown} />
          </p>
          {canEdit ? (
            <label className="block text-sm">
              Customer type
              <select
                aria-label="Customer type"
                className="mt-1 min-h-11 w-full rounded-xl border border-ink/15 bg-white px-3 text-sm"
                value={choice}
                onChange={(event) => setChoice(event.target.value as CustomerSegment | '')}
              >
                <option value="">Choose a type</option>
                {CUSTOMER_SEGMENT_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <p className="text-sm text-ink-60">Support can see the type. Owner and operations set it.</p>
          )}
          {fromForm ? <p className="text-sm text-ink-60">Suggested from website form</p> : null}
          {detail.segment_from_organisation ? (
            <p className="text-sm text-ink-60">This person shows the organisation type until they have their own.</p>
          ) : null}
          {setLine ? <p className="text-sm text-ink-60">{setLine}</p> : null}
          {canEdit ? (
            <Button type="button" loading={busy} onClick={() => void save()}>
              Save
            </Button>
          ) : null}
          {error ? <p className="text-sm text-chilli">{error}</p> : null}
        </div>
      </Card>
      <Card title="Suggest next">
        {suggested.length === 0 ? (
          <p className="text-sm text-ink-60">No next product to suggest for this type.</p>
        ) : (
          <ul className="space-y-2">
            {suggested.map((item) => {
              const productId = shownText(item.product_id);
              return (
                <li key={productId || shownText(item.name)} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-ink/8 px-3 py-2">
                  <span className="text-sm font-semibold">{shownText(item.name) || 'Product'}</span>
                  {productId ? (
                    <a
                      className="inline-flex min-h-11 items-center rounded-full border border-ink/20 bg-white px-4 text-sm font-semibold"
                      href={`${quoteBase}&product=${encodeURIComponent(productId)}`}
                    >
                      Create quote
                    </a>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </div>
  );
}
