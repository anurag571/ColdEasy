import { assert, assertEquals } from 'jsr:@std/assert@1';
import { decodeJwtPayload, useAllowedOriginsForTests } from '../_shared/http.ts';
import { handleTeam, type Member, type TeamAdmin, type TeamDeps } from './team.ts';

function deps(overrides: Partial<TeamDeps> = {}): { deps: TeamDeps; admin: TeamAdmin & { bans: string[]; signedOut: string[] } } {
  const admin = {
    bans: [] as string[],
    signedOut: [] as string[],
    inviteUserByEmail: async () => ({ id: 'user-1' }),
    updateUserById: async (id: string, patch: { ban_duration: string }) => {
      admin.bans.push(`${id}:${patch.ban_duration}`);
    },
    signOut: async (id: string) => {
      admin.signedOut.push(id);
    },
    deleteFactor: async () => {},
    listFactors: async () => ['factor-1'],
    resendInvite: async () => {},
  };
  const members: Member[] = [
    { id: 'owner-1', full_name: 'Vishal', role: 'owner', email: 'v@example.com', is_active: true, access_expires_at: null, locales: [] },
    { id: 'owner-2', full_name: 'Other', role: 'owner', email: 'o@example.com', is_active: true, access_expires_at: null, locales: [] },
  ];
  const base: TeamDeps = {
    caller: async () => ({ id: 'owner-1', aal: 'aal2', role: 'owner', active: true }),
    environment: async () => 'production',
    members: async () => members,
    activeOwnerCount: async (exceptId) => members.filter((member) => member.role === 'owner' && member.is_active && member.id !== exceptId).length,
    saveMember: async () => {},
    updateMember: async () => {},
    audit: async () => {},
    admin,
    siteUrl: 'https://cold-easy.vercel.app',
    now: new Date('2026-12-05T00:00:00Z'),
  };
  return { deps: { ...base, ...overrides, admin }, admin };
}

function post(body: unknown) {
  return new Request('http://local/admin-team', { method: 'POST', body: JSON.stringify(body) });
}

Deno.test('a non-owner is refused', async () => {
  const { deps: team } = deps({ caller: async () => ({ id: 'ops', aal: 'aal2', role: 'operations', active: true }) });
  const response = await handleTeam(post({ action: 'list' }), team);
  assertEquals(response.status, 403);
});

Deno.test('aal1 is refused', async () => {
  const { deps: team } = deps({ caller: async () => ({ id: 'owner-1', aal: 'aal1', role: 'owner', active: true }) });
  const response = await handleTeam(post({ action: 'list' }), team);
  assertEquals(response.status, 403);
});

Deno.test('the last owner cannot be deactivated', async () => {
  const { deps: team } = deps({
    members: async () => [{ id: 'owner-1', full_name: 'Vishal', role: 'owner', email: 'v@example.com', is_active: true, access_expires_at: null, locales: [] }],
    activeOwnerCount: async () => 0,
  });
  const response = await handleTeam(post({ action: 'deactivate', id: 'owner-1', reason: 'left the company' }), team);
  assertEquals(response.status, 403);
  assertEquals(await response.json(), { error: 'Cannot remove the last active owner' });
});

Deno.test('a developer invite on production without expiry is refused', async () => {
  const { deps: team } = deps();
  const response = await handleTeam(post({ action: 'invite', email: 'dev@example.com', full_name: 'Dev Person', role: 'developer' }), team);
  assertEquals(response.status, 403);
});

function withOrigins(originList: string, run: () => Promise<void>): Promise<void> {
  useAllowedOriginsForTests(originList);
  return run().finally(() => useAllowedOriginsForTests(undefined));
}

Deno.test('OPTIONS from an allowed origin allows authorization', async () => {
  await withOrigins('http://127.0.0.1:3000', async () => {
    const { deps: team } = deps();
    const response = await handleTeam(new Request('http://local/admin-team', {
      method: 'OPTIONS',
      headers: { Origin: 'http://127.0.0.1:3000' },
    }), team);
    assertEquals(response.status, 204);
    assertEquals(response.headers.get('access-control-allow-origin'), 'http://127.0.0.1:3000');
    assert(response.headers.get('access-control-allow-headers')?.includes('authorization'));
  });
});

Deno.test('OPTIONS from another origin is refused', async () => {
  await withOrigins('http://127.0.0.1:3000', async () => {
    const { deps: team } = deps();
    const response = await handleTeam(new Request('http://local/admin-team', {
      method: 'OPTIONS',
      headers: { Origin: 'https://evil.example' },
    }), team);
    assertEquals(response.status, 403);
    assertEquals(response.headers.get('access-control-allow-origin'), null);
  });
});

Deno.test('an error response carries CORS for an allowed origin', async () => {
  await withOrigins('http://127.0.0.1:3000', async () => {
    const { deps: team } = deps({ caller: async () => ({ id: 'ops', aal: 'aal2', role: 'operations', active: true }) });
    const response = await handleTeam(new Request('http://local/admin-team', {
      method: 'POST',
      headers: { Origin: 'http://127.0.0.1:3000' },
      body: JSON.stringify({ action: 'list' }),
    }), team);
    assertEquals(response.status, 403);
    assertEquals(response.headers.get('access-control-allow-origin'), 'http://127.0.0.1:3000');
  });
});

Deno.test('a POST from a non-allowed origin is refused', async () => {
  await withOrigins('http://127.0.0.1:3000', async () => {
    const { deps: team } = deps();
    const response = await handleTeam(new Request('http://local/admin-team', {
      method: 'POST',
      headers: { Origin: 'https://evil.example' },
      body: JSON.stringify({ action: 'list' }),
    }), team);
    assertEquals(response.status, 403);
  });
});

Deno.test('a base64url payload with - and _ still yields aal', () => {
  const segment = 'eyJhYWwiOiJhYWwyIiwibm90ZSI6ImEtYl9jIiwiYmxvYiI6Ij8_P35-fiJ9';
  assert(segment.includes('-') && segment.includes('_'));
  const payload = decodeJwtPayload(`header.${segment}.sig`);
  assertEquals(payload.aal, 'aal2');
  assertEquals(payload.note, 'a-b_c');
});

Deno.test('an expired owner is refused', async () => {
  const { deps: team } = deps({
    caller: async () => ({ id: 'owner-1', aal: 'aal2', role: 'owner', active: true, accessExpiresAt: '2026-12-04T00:00:00Z' }),
  });
  const response = await handleTeam(post({ action: 'list' }), team);
  assertEquals(response.status, 403);
  assertEquals((await response.json()).error, 'This access has expired.');
});

Deno.test('changing someone to developer on production needs an expiry inside 7 days', async () => {
  const { deps: team } = deps();
  const missing = await handleTeam(post({ action: 'change_role', id: 'owner-2', role: 'developer', reason: 'cover' }), team);
  assertEquals(missing.status, 403);
  const far = await handleTeam(post({
    action: 'change_role',
    id: 'owner-2',
    role: 'developer',
    reason: 'cover',
    access_expires_at: '2026-12-20T00:00:00Z',
  }), team);
  assertEquals(far.status, 403);
  const ok = await handleTeam(post({
    action: 'change_role',
    id: 'owner-2',
    role: 'developer',
    reason: 'cover',
    access_expires_at: '2026-12-10T00:00:00Z',
  }), team);
  assertEquals(ok.status, 200);
});

Deno.test('change role, deactivate and reactivate need a reason', async () => {
  const { deps: team } = deps();
  for (const action of ['change_role', 'deactivate', 'reactivate']) {
    const response = await handleTeam(post({ action, id: 'owner-2', role: 'support', reason: 'no' }), team);
    assertEquals(response.status, 400);
  }
});

Deno.test('deactivate bans the user and signs them out', async () => {
  const { deps: team, admin } = deps();
  const response = await handleTeam(post({ action: 'deactivate', id: 'owner-2', reason: 'left' }), team);
  assertEquals(response.status, 200);
  assertEquals(admin.bans, ['owner-2:876000h']);
  assertEquals(admin.signedOut, ['owner-2']);
});
