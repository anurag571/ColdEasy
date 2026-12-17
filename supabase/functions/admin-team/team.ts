import { adminCorsHeaders, allowedOrigin } from '../_shared/http.ts';

function reply(body: unknown, status: number, origin: string | null): Response {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (origin) Object.assign(headers, adminCorsHeaders(origin));
  return new Response(JSON.stringify(body), { status, headers });
}

export type StaffCaller = {
  id: string;
  aal: string;
  role: string;
  active: boolean;
  accessExpiresAt?: string | null;
};

export type TeamAdmin = {
  inviteUserByEmail: (email: string, redirectTo: string) => Promise<{ id: string }>;
  updateUserById: (id: string, patch: { ban_duration: string }) => Promise<void>;
  signOut: (id: string) => Promise<void>;
  deleteFactor: (userId: string, factorId: string) => Promise<void>;
  listFactors: (userId: string) => Promise<string[]>;
  resendInvite: (email: string, redirectTo: string) => Promise<void>;
};

export type Member = {
  id: string;
  full_name: string;
  role: string;
  email: string | null;
  is_active: boolean;
  access_expires_at: string | null;
  locales: string[];
};

export type TeamDeps = {
  caller: () => Promise<StaffCaller | null>;
  environment: () => Promise<string>;
  members: () => Promise<Member[]>;
  activeOwnerCount: (exceptId?: string) => Promise<number>;
  saveMember: (row: Record<string, unknown>) => Promise<void>;
  updateMember: (id: string, patch: Record<string, unknown>) => Promise<void>;
  audit: (action: string, rowId: string, reason: string) => Promise<void>;
  admin: TeamAdmin;
  siteUrl: string;
  now?: Date;
};

const ROLES = ['owner', 'operations', 'marketing', 'support', 'reviewer', 'developer'];

function reasonOf(value: unknown): string | null {
  const reason = String(value ?? '').trim();
  return reason.length >= 3 ? reason : null;
}

function developerExpiryError(expires: string | null, now: Date): string | null {
  if (!expires) return 'A developer on production needs an expiry.';
  const until = new Date(expires).getTime();
  const max = now.getTime() + 7 * 24 * 60 * 60 * 1000;
  if (!Number.isFinite(until) || until > max) return 'Developer access can last at most 7 days.';
  return null;
}

export async function handleTeam(req: Request, deps: TeamDeps): Promise<Response> {
  const originHeader = req.headers.get('Origin');
  const origin = allowedOrigin(originHeader);
  const refused = (message: string, status = 403) => reply({ error: message }, status, origin);
  if (originHeader && !origin) return reply({ error: 'Origin not allowed' }, 403, null);
  if (req.method === 'OPTIONS') {
    if (!origin) return reply({ error: 'Origin not allowed' }, 403, null);
    return new Response(null, { status: 204, headers: adminCorsHeaders(origin) });
  }
  if (req.method !== 'POST') return reply({ error: 'Method not allowed' }, 405, origin);
  const caller = await deps.caller();
  if (!caller || !caller.active) return refused('Sign in as an active owner.');
  if (caller.accessExpiresAt && new Date(caller.accessExpiresAt).getTime() <= (deps.now ?? new Date()).getTime()) {
    return refused('This access has expired.');
  }
  if (caller.aal !== 'aal2') return refused('Finish two-step verification first.');
  if (caller.role !== 'owner') return refused('Only the owner can manage the team.');

  const body = await req.json().catch(() => null) as { action?: string; [key: string]: unknown } | null;
  const action = body?.action;
  if (!action) return reply({ error: 'Missing action' }, 400, origin);

  if (action === 'list') {
    const members = await deps.members();
    const listed = [];
    for (const member of members) {
      let factors: string[] = [];
      try {
        factors = await deps.admin.listFactors(member.id);
      } catch {
        factors = [];
      }
      listed.push({
        id: member.id,
        full_name: member.full_name,
        role: member.role,
        email: member.email,
        is_active: member.is_active,
        access_expires_at: member.access_expires_at,
        locales: member.locales,
        mfa_set_up: factors.length > 0,
      });
    }
    return reply({ members: listed }, 200, origin);
  }

  if (action === 'invite') {
    const email = String(body.email ?? '').trim().toLowerCase();
    const fullName = String(body.full_name ?? '').trim();
    const role = String(body.role ?? '');
    const reason = String(body.reason ?? '').trim();
    const expires = body.access_expires_at ? String(body.access_expires_at) : null;
    if (!email.includes('@') || fullName.length < 2 || !ROLES.includes(role)) {
      return reply({ error: 'Invite needs an email, name and role.' }, 400, origin);
    }
    const environment = await deps.environment();
    if (role === 'developer' && environment === 'production') {
      const expiryError = developerExpiryError(expires, deps.now ?? new Date());
      if (expiryError) return refused(expiryError);
    }
    const invited = await deps.admin.inviteUserByEmail(email, `${deps.siteUrl.replace(/\/$/, '')}/#/admin`);
    await deps.saveMember({
      id: invited.id,
      full_name: fullName,
      role,
      email,
      locales: Array.isArray(body.locales) ? body.locales : [],
      access_expires_at: expires,
      access_reason: reason || null,
      invited_at: (deps.now ?? new Date()).toISOString(),
      is_active: true,
    });
    await deps.audit('invite', invited.id, reason || `invited ${role}`);
    return reply({ ok: true, id: invited.id }, 200, origin);
  }

  const id = String(body.id ?? '');
  if (!id) return reply({ error: 'Missing person' }, 400, origin);

  if (action === 'change_role') {
    const role = String(body.role ?? '');
    const reason = reasonOf(body.reason);
    if (!reason) return reply({ error: 'A reason is required.' }, 400, origin);
    if (!ROLES.includes(role)) return reply({ error: 'Unknown role' }, 400, origin);
    const expires = body.access_expires_at ? String(body.access_expires_at) : null;
    if (role === 'developer' && (await deps.environment()) === 'production') {
      const expiryError = developerExpiryError(expires, deps.now ?? new Date());
      if (expiryError) return refused(expiryError);
    }
    await deps.updateMember(id, { role, access_expires_at: expires, access_reason: reason });
    await deps.audit('change_role', id, reason);
    return reply({ ok: true }, 200, origin);
  }

  if (action === 'deactivate') {
    const reason = reasonOf(body.reason);
    if (!reason) return reply({ error: 'A reason is required.' }, 400, origin);
    const members = await deps.members();
    const target = members.find((member) => member.id === id);
    if (target?.role === 'owner' && target.is_active && (await deps.activeOwnerCount(id)) < 1) {
      return refused('Cannot remove the last active owner');
    }
    await deps.updateMember(id, { is_active: false, deactivated_at: (deps.now ?? new Date()).toISOString(), access_reason: reason });
    await deps.admin.updateUserById(id, { ban_duration: '876000h' });
    await deps.admin.signOut(id);
    await deps.audit('deactivate', id, reason);
    return reply({ ok: true }, 200, origin);
  }

  if (action === 'reactivate') {
    const reason = reasonOf(body.reason);
    if (!reason) return reply({ error: 'A reason is required.' }, 400, origin);
    await deps.updateMember(id, { is_active: true, deactivated_at: null, access_reason: reason });
    await deps.admin.updateUserById(id, { ban_duration: 'none' });
    await deps.audit('reactivate', id, reason);
    return reply({ ok: true }, 200, origin);
  }

  if (action === 'resend_invite') {
    const members = await deps.members();
    const email = members.find((member) => member.id === id)?.email;
    if (!email) return reply({ error: 'No email on that person' }, 400, origin);
    await deps.admin.resendInvite(email, `${deps.siteUrl.replace(/\/$/, '')}/#/admin`);
    await deps.audit('resend_invite', id, String(body.reason ?? ''));
    return reply({ ok: true }, 200, origin);
  }

  if (action === 'reset_mfa') {
    const confirmation = String(body.confirmation ?? '');
    const reason = String(body.reason ?? '').trim();
    if (confirmation !== 'RESET MFA' || reason.length < 3) {
      return reply({ error: 'Type RESET MFA and a reason.' }, 400, origin);
    }
    const factors = await deps.admin.listFactors(id);
    for (const factorId of factors) await deps.admin.deleteFactor(id, factorId);
    await deps.audit('reset_mfa', id, reason);
    return reply({ ok: true }, 200, origin);
  }

  return reply({ error: 'Unknown action' }, 400, origin);
}
