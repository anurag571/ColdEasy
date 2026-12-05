function reply(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

export type StaffCaller = {
  id: string;
  aal: string;
  role: string;
  active: boolean;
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

function refused(message: string, status = 403) {
  return reply({ error: message }, status);
}

export async function handleTeam(req: Request, deps: TeamDeps): Promise<Response> {
  if (req.method !== 'POST') return reply({ error: 'Method not allowed' }, 405);
  const caller = await deps.caller();
  if (!caller || !caller.active) return refused('Sign in as an active owner.');
  if (caller.aal !== 'aal2') return refused('Finish two-step verification first.');
  if (caller.role !== 'owner') return refused('Only the owner can manage the team.');

  const body = await req.json().catch(() => null) as { action?: string; [key: string]: unknown } | null;
  const action = body?.action;
  if (!action) return reply({ error: 'Missing action' }, 400);

  if (action === 'list') {
    const members = await deps.members();
    const listed = [];
    for (const member of members) {
      const factors = await deps.admin.listFactors(member.id);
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
    return reply({ members: listed });
  }

  if (action === 'invite') {
    const email = String(body.email ?? '').trim().toLowerCase();
    const fullName = String(body.full_name ?? '').trim();
    const role = String(body.role ?? '');
    const reason = String(body.reason ?? '').trim();
    const expires = body.access_expires_at ? String(body.access_expires_at) : null;
    if (!email.includes('@') || fullName.length < 2 || !ROLES.includes(role)) {
      return reply({ error: 'Invite needs an email, name and role.' }, 400);
    }
    const environment = await deps.environment();
    if (role === 'developer' && environment === 'production') {
      if (!expires) return refused('A developer on production needs an expiry.');
      const until = new Date(expires).getTime();
      const max = (deps.now ?? new Date()).getTime() + 7 * 24 * 60 * 60 * 1000;
      if (!Number.isFinite(until) || until > max) return refused('Developer access can last at most 7 days.');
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
    return reply({ ok: true, id: invited.id });
  }

  const id = String(body.id ?? '');
  if (!id) return reply({ error: 'Missing person' }, 400);

  if (action === 'change_role') {
    const role = String(body.role ?? '');
    if (!ROLES.includes(role)) return reply({ error: 'Unknown role' }, 400);
    await deps.updateMember(id, { role });
    await deps.audit('change_role', id, String(body.reason ?? ''));
    return reply({ ok: true });
  }

  if (action === 'deactivate') {
    const members = await deps.members();
    const target = members.find((member) => member.id === id);
    if (target?.role === 'owner' && target.is_active && (await deps.activeOwnerCount(id)) < 1) {
      return refused('Cannot remove the last active owner');
    }
    await deps.updateMember(id, { is_active: false, deactivated_at: (deps.now ?? new Date()).toISOString() });
    await deps.admin.updateUserById(id, { ban_duration: '876000h' });
    await deps.admin.signOut(id);
    await deps.audit('deactivate', id, String(body.reason ?? ''));
    return reply({ ok: true });
  }

  if (action === 'reactivate') {
    await deps.updateMember(id, { is_active: true, deactivated_at: null });
    await deps.admin.updateUserById(id, { ban_duration: 'none' });
    await deps.audit('reactivate', id, String(body.reason ?? ''));
    return reply({ ok: true });
  }

  if (action === 'resend_invite') {
    const members = await deps.members();
    const email = members.find((member) => member.id === id)?.email;
    if (!email) return reply({ error: 'No email on that person' }, 400);
    await deps.admin.resendInvite(email, `${deps.siteUrl.replace(/\/$/, '')}/#/admin`);
    await deps.audit('resend_invite', id, String(body.reason ?? ''));
    return reply({ ok: true });
  }

  if (action === 'reset_mfa') {
    const confirmation = String(body.confirmation ?? '');
    const reason = String(body.reason ?? '').trim();
    if (confirmation !== 'RESET MFA' || reason.length < 3) {
      return reply({ error: 'Type RESET MFA and a reason.' }, 400);
    }
    const factors = await deps.admin.listFactors(id);
    for (const factorId of factors) await deps.admin.deleteFactor(id, factorId);
    await deps.audit('reset_mfa', id, reason);
    return reply({ ok: true });
  }

  return reply({ error: 'Unknown action' }, 400);
}
