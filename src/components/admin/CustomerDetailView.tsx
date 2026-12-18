import { Card, StatusBadge } from './ui/primitives';
import { orgTypeLabel } from '../../content/adminLabels';
import {
  balancePaise,
  dayLabel,
  formatRsFromPaise,
  isOpenLead,
  isOpenQuote,
  leadWords,
  shownText,
  whatsappHref,
  words,
} from '../../lib/customerView';

type Row = Record<string, unknown>;

function rows(value: unknown): Row[] {
  return Array.isArray(value) ? (value as Row[]) : [];
}

function Money({ paise }: { paise: unknown }) {
  return <span>{formatRsFromPaise(Number(paise ?? 0))}</span>;
}

function Empty({ text }: { text: string }) {
  return <p className="text-sm text-ink-60">{text}</p>;
}

function CountTile({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-2xl border border-ink/8 bg-white p-4 shadow-sm">
      <p className="font-heading text-3xl font-bold tabular-nums text-ink">{value}</p>
      <p className="mt-1 text-sm font-semibold text-ink">{label}</p>
    </div>
  );
}

function HeaderFact({ label, children }: { label: string; children: string }) {
  if (!children) return null;
  return (
    <p className="text-sm">
      <span className="text-ink-60">{label} </span>
      {children}
    </p>
  );
}

export function CustomerDetailView({
  detail,
  kind,
  orderDates = {},
  paymentDates = {},
}: {
  detail: Record<string, unknown>;
  kind: 'contact' | 'organisation';
  orderDates?: Record<string, string>;
  paymentDates?: Record<string, string>;
}) {
  const contact = (detail.contact ?? {}) as Row;
  const organisation = (detail.organisation ?? {}) as Row;
  const orders = rows(detail.orders);
  const payments = rows(detail.payments);
  const quotes = rows(detail.quotes);
  const leads = rows(detail.leads);
  const organisations = rows(detail.organisations);
  const sites = rows(detail.sites);
  const contacts = rows(detail.contacts);
  const paid = orders.reduce((sum, row) => sum + Number(row.amount_paid_paise ?? 0), 0);
  const name =
    kind === 'contact'
      ? shownText(contact.name) || 'Unnamed customer'
      : shownText(organisation.name) || 'Organisation';
  const mobile = shownText(contact.mobile_e164);
  const erased = dayLabel(contact.erased_at);
  const since = dayLabel(kind === 'contact' ? contact.created_at : organisation.created_at);
  const gstin = shownText(kind === 'contact' ? contact.gstin : organisation.gstin);
  const pincode = shownText(kind === 'contact' ? contact.pincode : organisation.pincode);
  const email = shownText(contact.email);

  return (
    <div className="space-y-4">
      {erased ? (
        <p className="rounded-2xl bg-chilli-light px-4 py-3 text-sm font-semibold text-ink" role="status">
          Erased on {erased}
        </p>
      ) : null}
      <Card title={name}>
        <div className="space-y-1">
          {mobile ? (
            <p className="text-sm">
              <a className="underline" href={`tel:${mobile}`}>
                {mobile}
              </a>
              {' · '}
              <a className="underline" href={whatsappHref(mobile)} target="_blank" rel="noreferrer">
                WhatsApp
              </a>
            </p>
          ) : null}
          <HeaderFact label="Email">{email}</HeaderFact>
          <HeaderFact label="GSTIN">{gstin}</HeaderFact>
          <HeaderFact label="Pincode">{pincode}</HeaderFact>
          {kind === 'organisation' ? (
            <>
              <HeaderFact label="Type">{orgTypeLabel(shownText(organisation.type))}</HeaderFact>
              <HeaderFact label="State">{shownText(organisation.state)}</HeaderFact>
            </>
          ) : null}
          {since ? (
            <p className="text-sm text-ink-60">
              {kind === 'contact' ? 'Customer since' : 'Organisation since'} {since}
            </p>
          ) : null}
        </div>
      </Card>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <CountTile label="Orders" value={orders.length} />
        <div className="rounded-2xl border border-ink/8 bg-white p-4 shadow-sm">
          <p className="font-heading text-3xl font-bold tabular-nums text-ink">{formatRsFromPaise(paid)}</p>
          <p className="mt-1 text-sm font-semibold text-ink">Total paid</p>
        </div>
        <CountTile label="Open quotes" value={quotes.filter((row) => isOpenQuote(row.status)).length} />
        {kind === 'contact' ? (
          <CountTile label="Open leads" value={leads.filter((row) => isOpenLead(row.status)).length} />
        ) : null}
      </div>
      <Card title="Orders">
        <div id="orders">
          {orders.length === 0 ? (
            <Empty text="No orders yet" />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="text-xs text-ink-60">
                  <tr>
                    <th className="py-2 pr-3 font-semibold">Order</th>
                    <th className="py-2 pr-3 font-semibold">Date</th>
                    <th className="py-2 pr-3 font-semibold">Status</th>
                    <th className="py-2 pr-3 font-semibold">Total</th>
                    <th className="py-2 pr-3 font-semibold">Paid</th>
                    <th className="py-2 font-semibold">Balance</th>
                  </tr>
                </thead>
                <tbody>
                  {orders.map((row) => {
                    const orderNo = shownText(row.order_no);
                    const date = dayLabel(orderDates[shownText(row.id)] ?? row.created_at);
                    return (
                      <tr key={orderNo || shownText(row.id)} className="border-t border-ink/8">
                        <td className="py-2 pr-3">
                          {orderNo ? (
                            <a className="font-semibold underline" href={`/#/admin/orders/${orderNo}`}>
                              {orderNo}
                            </a>
                          ) : (
                            'Order'
                          )}
                        </td>
                        <td className="py-2 pr-3">{date}</td>
                        <td className="py-2 pr-3">
                          <StatusBadge code={shownText(row.status)} />
                        </td>
                        <td className="py-2 pr-3">
                          <Money paise={row.total_paise} />
                        </td>
                        <td className="py-2 pr-3">
                          <Money paise={row.amount_paid_paise} />
                        </td>
                        <td className="py-2">
                          <Money paise={balancePaise(row.total_paise, row.amount_paid_paise)} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </Card>
      {kind === 'contact' ? (
        <Card title="Payments">
          {payments.length === 0 ? (
            <Empty text="No payments yet" />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="text-xs text-ink-60">
                  <tr>
                    <th className="py-2 pr-3 font-semibold">Date</th>
                    <th className="py-2 pr-3 font-semibold">Method</th>
                    <th className="py-2 pr-3 font-semibold">Reference</th>
                    <th className="py-2 pr-3 font-semibold">Amount</th>
                    <th className="py-2 font-semibold">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {payments.map((row, index) => {
                    const date = dayLabel(paymentDates[shownText(row.id)] ?? row.received_on ?? row.created_at);
                    const reference = shownText(row.reference);
                    return (
                      <tr key={shownText(row.id) || String(index)} className="border-t border-ink/8">
                        <td className="py-2 pr-3">{date}</td>
                        <td className="py-2 pr-3">{words(row.source)}</td>
                        <td className="py-2 pr-3">{reference}</td>
                        <td className="py-2 pr-3">
                          <Money paise={row.amount_paise} />
                        </td>
                        <td className="py-2">
                          <StatusBadge code={shownText(row.status)} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      ) : null}
      <Card title="Quotes">
        <div id="quotes">
          {quotes.length === 0 ? (
            <Empty text="No quotes yet" />
          ) : (
            <ul className="space-y-2 text-sm">
              {quotes.map((row) => {
                const quoteNo = shownText(row.quote_no);
                return (
                  <li key={quoteNo || shownText(row.id)}>
                    {quoteNo ? (
                      <a className="font-semibold underline" href={`/#/admin/quotes/${quoteNo}`}>
                        {quoteNo}
                      </a>
                    ) : (
                      'Quote'
                    )}
                    {shownText(row.status) ? ` · ${words(row.status)}` : ''}
                    {row.total_paise != null ? ` · ${formatRsFromPaise(Number(row.total_paise))}` : ''}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </Card>
      {kind === 'contact' ? (
        <Card title="Leads">
          <div id="leads">
            {leads.length === 0 ? (
              <Empty text="No leads yet" />
            ) : (
              <ul className="space-y-2 text-sm">
                {leads.map((row) => {
                  const ref = shownText(row.ref_no);
                  return (
                    <li key={ref || shownText(row.id)}>
                      {ref ? (
                        <a className="font-semibold underline" href={`/#/admin/leads?ref=${encodeURIComponent(ref)}`}>
                          {ref}
                        </a>
                      ) : (
                        'Lead'
                      )}
                      {leadWords(row.type, row.status) ? ` · ${leadWords(row.type, row.status)}` : ''}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </Card>
      ) : null}
      {kind === 'contact' ? (
        <Card title="Organisations">
          {organisations.length === 0 ? (
            <Empty text="No organisations yet" />
          ) : (
            <ul className="space-y-2 text-sm">
              {organisations.map((row) => {
                const id = shownText(row.id);
                const orgName = shownText(row.name) || 'Organisation';
                const orgGstin = shownText(row.gstin);
                return (
                  <li key={id || orgName}>
                    {id ? (
                      <a className="font-semibold underline" href={`/#/admin/customers/org/${id}`}>
                        {orgName}
                      </a>
                    ) : (
                      orgName
                    )}
                    {orgGstin ? ` · ${orgGstin}` : ''}
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      ) : (
        <>
          <Card title="Contacts">
            {contacts.length === 0 ? (
              <Empty text="No contacts yet" />
            ) : (
              <ul className="space-y-2 text-sm">
                {contacts.map((row) => {
                  const id = shownText(row.id);
                  const person = shownText(row.name) || 'Unnamed customer';
                  const phone = shownText(row.mobile_e164);
                  return (
                    <li key={id || person}>
                      {id ? (
                        <a className="font-semibold underline" href={`/#/admin/customers/contact/${id}`}>
                          {person}
                        </a>
                      ) : (
                        person
                      )}
                      {phone ? ` · ${phone}` : ''}
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
          <Card title="Sites">
            {sites.length === 0 ? (
              <Empty text="No sites yet" />
            ) : (
              <ul className="space-y-2 text-sm">
                {sites.map((row, index) => {
                  const line = [shownText(row.label), shownText(row.ship_line1), shownText(row.city), shownText(row.state), shownText(row.pincode)]
                    .filter(Boolean)
                    .join(', ');
                  return <li key={shownText(row.id) || String(index)}>{line || 'Site'}</li>;
                })}
              </ul>
            )}
          </Card>
        </>
      )}
    </div>
  );
}
