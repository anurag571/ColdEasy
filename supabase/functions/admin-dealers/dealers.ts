import { adminCorsHeaders, allowedOrigin } from '../_shared/http.ts';

export const DOC_MAX_BYTES = 10 * 1024 * 1024;
export const SIGNED_URL_TTL_SECONDS = 300;
export const DOC_TYPES = ['application/pdf', 'image/jpeg', 'image/png'];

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
  save: { rpc: 'admin_save_dealer', roles: ['owner', 'operations'], args: (actor, body) => ({ p_actor: actor, p: body.dealer }) },
  set_status: { rpc: 'admin_set_dealer_status', roles: ['owner', 'operations'], args: (actor, body) => ({ p_actor: actor, p_org: body.organisation_id, p_status: body.status, p_reason: body.reason ?? '' }) },
  convert_lead: { rpc: 'admin_convert_lead_to_dealer', roles: ['owner', 'operations'], args: (actor, body) => ({ p_actor: actor, p_lead: body.lead_id }) },
  add_note: { rpc: 'admin_add_dealer_note', roles: ['owner', 'operations'], args: (actor, body) => ({ p_actor: actor, p_org: body.organisation_id, p_body: body.body, p_kind: body.kind ?? 'note' }) },
  save_tier: { rpc: 'admin_save_dealer_tier', roles: ['owner'], args: (actor, body) => ({ p_actor: actor, p: body.tier }) },
  register_document: { rpc: 'admin_register_dealer_document', roles: ['owner', 'operations'], args: (actor, body) => ({ p_actor: actor, p: body.document }) },
  verify_document: { rpc: 'admin_verify_dealer_document', roles: ['owner'], args: (actor, body) => ({ p_actor: actor, p_id: body.document_id }) },
  export: { rpc: 'admin_export_dealers', roles: ['owner', 'operations'], args: (actor, body) => ({ p_actor: actor, p_filters: body.filters ?? {} }) },
  ensure_contact: { rpc: 'admin_ensure_dealer_contact', roles: ['owner', 'operations'], args: (actor, body) => ({ p_actor: actor, p_org: body.organisation_id, p_name: body.name, p_mobile: body.mobile }) },
  create_dealer: { rpc: 'admin_create_dealer', roles: ['owner', 'operations'], args: (actor, body) => ({ p_actor: actor, p: body.dealer }) },
};

export type DealerDeps = {
  caller: () => Promise<StaffCaller | null>;
  call: (rpc: string, args: Record<string, unknown>) => Promise<unknown>;
  signUpload?: (path: string) => Promise<{ path: string; token: string }>;
  signRead?: (path: string, ttlSeconds: number) => Promise<string>;
  now?: Date;
};

function reply(body: unknown, status: number, origin: string | null): Response {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (origin) Object.assign(headers, adminCorsHeaders(origin));
  return new Response(JSON.stringify(body), { status, headers });
}

export function documentRefusal(contentType: string, size: number): string | null {
  if (!DOC_TYPES.includes(contentType)) return 'Use a PDF, JPG, or PNG.';
  if (!Number.isInteger(size) || size < 1 || size > DOC_MAX_BYTES) return 'The file must be 10 MB or smaller.';
  return null;
}

export async function handleDealers(req: Request, deps: DealerDeps): Promise<Response> {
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

  if (body.action === 'upload_url' || body.action === 'document_url') {
    if (!['owner', 'operations'].includes(caller.role)) return reply({ error: 'You cannot do that.' }, 403, origin);
    if (body.action === 'upload_url') {
      const refusal = documentRefusal(String(body.content_type ?? ''), Number(body.size ?? 0));
      if (refusal) return reply({ error: refusal }, 400, origin);
      if (!deps.signUpload) return reply({ error: 'Documents are not configured.' }, 400, origin);
      const ext = String(body.content_type) === 'application/pdf' ? 'pdf' : String(body.content_type) === 'image/png' ? 'png' : 'jpg';
      const path = `${body.organisation_id}/${crypto.randomUUID()}.${ext}`;
      const signed = await deps.signUpload(path);
      return reply({ ok: true, result: signed }, 200, origin);
    }
    if (!deps.signRead) return reply({ error: 'Documents are not configured.' }, 400, origin);
    const url = await deps.signRead(String(body.storage_path ?? ''), SIGNED_URL_TTL_SECONDS);
    return reply({ ok: true, result: url }, 200, origin);
  }

  const action = ACTIONS[String(body.action ?? '')];
  if (!action) return reply({ error: 'That action is not available.' }, 400, origin);
  if (!action.roles.includes(caller.role) && !(caller.role === 'developer' && action.roles.includes('owner'))) {
    return reply({ error: 'You cannot do that.' }, 403, origin);
  }
  try {
    const result = await deps.call(action.rpc, action.args(caller.id, body));
    return reply({ ok: true, result }, 200, origin);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'That could not be saved.';
    return reply({ error: message }, 400, origin);
  }
}
