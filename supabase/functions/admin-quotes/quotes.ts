import { adminCorsHeaders, allowedOrigin } from '../_shared/http.ts';

export type StaffCaller = {
  id: string;
  aal: string;
  role: string;
  active: boolean;
  accessExpiresAt?: string | null;
};

type Action = {
  rpc: string;
  roles: string[];
  args: (actor: string, body: Record<string, unknown>) => Record<string, unknown>;
};

const ACTIONS: Record<string, Action> = {
  save: { rpc: 'admin_save_quote', roles: ['owner', 'operations'], args: (actor, body) => ({ p_actor: actor, p: body.quote }) },
  from_lead: { rpc: 'admin_quote_from_lead', roles: ['owner', 'operations'], args: (actor, body) => ({ p_actor: actor, p_lead: body.lead_id }) },
  submit: { rpc: 'admin_submit_quote', roles: ['owner', 'operations'], args: (actor, body) => ({ p_actor: actor, p_id: body.id }) },
  approve: { rpc: 'admin_approve_quote', roles: ['owner'], args: (actor, body) => ({ p_actor: actor, p_id: body.id }) },
  reject_quote: { rpc: 'admin_reject_quote', roles: ['owner'], args: (actor, body) => ({ p_actor: actor, p_id: body.id, p_reason: body.reason }) },
  send: { rpc: 'admin_mark_quote_sent', roles: ['owner', 'operations'], args: (actor, body) => ({ p_actor: actor, p_id: body.id }) },
  revise: { rpc: 'admin_revise_quote', roles: ['owner', 'operations'], args: (actor, body) => ({ p_actor: actor, p_id: body.id }) },
  lost: { rpc: 'admin_mark_quote_lost', roles: ['owner', 'operations'], args: (actor, body) => ({ p_actor: actor, p_id: body.id, p_reason: body.reason }) },
  cancel: { rpc: 'admin_cancel_quote', roles: ['owner', 'operations'], args: (actor, body) => ({ p_actor: actor, p_id: body.id }) },
  upsert_organisation: { rpc: 'admin_upsert_organisation', roles: ['owner', 'operations'], args: (actor, body) => ({ p_actor: actor, p: body.organisation }) },
  record_payment: { rpc: 'admin_record_payment', roles: ['owner', 'operations'], args: (actor, body) => ({ p_actor: actor, p: body.payment }) },
  upsert_site: { rpc: 'admin_upsert_site', roles: ['owner', 'operations'], args: (actor, body) => ({ p_actor: actor, p: body.site }) },
  link_contact: { rpc: 'admin_link_contact', roles: ['owner', 'operations'], args: (actor, body) => ({ p_actor: actor, p_org: body.organisation_id, p_contact: body.contact_id, p_designation: body.designation ?? '', p_primary: body.primary ?? true }) },
  verify_payment: { rpc: 'admin_verify_payment', roles: ['owner'], args: (actor, body) => ({ p_actor: actor, p_payment: body.payment_id }) },
  reject_payment: { rpc: 'admin_reject_payment', roles: ['owner'], args: (actor, body) => ({ p_actor: actor, p_payment: body.payment_id, p_reason: body.reason }) },
  customer: { rpc: 'admin_customer_360', roles: ['owner', 'operations', 'support'], args: (actor, body) => ({ p_actor: actor, p_contact: body.contact_id }) },
  organisation: { rpc: 'admin_organisation_360', roles: ['owner', 'operations', 'support'], args: (actor, body) => ({ p_actor: actor, p_org: body.organisation_id }) },
  export_quotes: { rpc: 'admin_export_quotes', roles: ['owner', 'operations'], args: (actor, body) => ({ p_actor: actor, p_filters: body.filters ?? {} }) },
  export_customers: { rpc: 'admin_export_customers', roles: ['owner', 'operations'], args: (actor, body) => ({ p_actor: actor, p_filters: body.filters ?? {} }) },
  export_payments: { rpc: 'admin_export_payments', roles: ['owner', 'operations'], args: (actor, body) => ({ p_actor: actor, p_filters: body.filters ?? {} }) },
  export_leads: { rpc: 'admin_export_leads', roles: ['owner', 'operations'], args: (actor, body) => ({ p_actor: actor, p_filters: body.filters ?? {} }) },
  set_contact_segment: { rpc: 'admin_set_contact_segment', roles: ['owner', 'operations'], args: (actor, body) => ({ p_actor: actor, p_contact: body.contact_id, p_segment: body.segment }) },
  set_organisation_segment: { rpc: 'admin_set_organisation_segment', roles: ['owner', 'operations'], args: (actor, body) => ({ p_actor: actor, p_org: body.organisation_id, p_segment: body.segment }) },
  save_segment_suggestions: { rpc: 'admin_save_segment_suggestions', roles: ['owner'], args: (actor, body) => ({ p_actor: actor, p_segment: body.segment, p_product_ids: body.product_ids ?? [] }) },
};

export type QuoteDeps = {
  caller: () => Promise<StaffCaller | null>;
  call: (rpc: string, args: Record<string, unknown>) => Promise<unknown>;
  now?: Date;
  sendEmail?: (quoteId: string) => Promise<{ ok: boolean; error?: string }>;
  signRead?: (paymentId: string) => Promise<string>;
};

function reply(body: unknown, status: number, origin: string | null): Response {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (origin) Object.assign(headers, adminCorsHeaders(origin));
  return new Response(JSON.stringify(body), { status, headers });
}

export async function handleQuotes(req: Request, deps: QuoteDeps): Promise<Response> {
  const originHeader = req.headers.get('Origin');
  const origin = allowedOrigin(originHeader);
  if (originHeader && !origin) return reply({ error: 'Origin not allowed' }, 403, null);
  if (req.method === 'OPTIONS') {
    if (!origin) return reply({ error: 'Origin not allowed' }, 403, null);
    return new Response(null, { status: 204, headers: adminCorsHeaders(origin) });
  }
  if (req.method !== 'POST') return reply({ error: 'Method not allowed' }, 405, origin);

  const caller = await deps.caller();
  if (!caller || !caller.active) return reply({ error: 'Sign in as staff.' }, 403, origin);
  if (caller.accessExpiresAt && new Date(caller.accessExpiresAt).getTime() <= (deps.now ?? new Date()).getTime()) {
    return reply({ error: 'This access has expired.' }, 403, origin);
  }
  if (caller.aal !== 'aal2') return reply({ error: 'Finish two-step verification first.' }, 403, origin);

  let body: Record<string, unknown>;
  try {
    body = await req.json() as Record<string, unknown>;
  } catch {
    return reply({ error: 'That request could not be read.' }, 400, origin);
  }
  if (body.action === 'send_email') {
    if (!['owner', 'operations'].includes(caller.role)) return reply({ error: 'You cannot do that.' }, 403, origin);
    if (!deps.sendEmail) return reply({ error: 'Email not configured' }, 400, origin);
    const sent = await deps.sendEmail(String(body.id ?? ''));
    if (!sent.ok) return reply({ error: sent.error ?? 'Email not configured' }, 400, origin);
    return reply({ ok: true, result: true }, 200, origin);
  }
  if (body.action === 'proof_url') {
    if (!['owner', 'operations'].includes(caller.role)) return reply({ error: 'You cannot do that.' }, 403, origin);
    if (!deps.signRead) return reply({ error: 'That proof is not available.' }, 400, origin);
    const url = await deps.signRead(String(body.payment_id ?? ''));
    return reply({ ok: true, result: url }, 200, origin);
  }
  const action = ACTIONS[String(body.action ?? '')];
  if (!action) return reply({ error: 'That action is not available.' }, 400, origin);
  if (!action.roles.includes(caller.role)) return reply({ error: 'You cannot do that.' }, 403, origin);

  try {
    const result = await deps.call(action.rpc, action.args(caller.id, body));
    return reply({ ok: true, result }, 200, origin);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'That could not be saved.';
    return reply({ error: message }, 400, origin);
  }
}
