import { assertEquals } from 'jsr:@std/assert@1';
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
  const response = await handleTeam(post({ action: 'deactivate', id: 'owner-1' }), team);
  assertEquals(response.status, 403);
  assertEquals(await response.json(), { error: 'Cannot remove the last active owner' });
});

Deno.test('a developer invite on production without expiry is refused', async () => {
  const { deps: team } = deps();
  const response = await handleTeam(post({ action: 'invite', email: 'dev@example.com', full_name: 'Dev Person', role: 'developer' }), team);
  assertEquals(response.status, 403);
});

Deno.test('deactivate bans the user and signs them out', async () => {
  const { deps: team, admin } = deps();
  const response = await handleTeam(post({ action: 'deactivate', id: 'owner-2', reason: 'left' }), team);
  assertEquals(response.status, 200);
  assertEquals(admin.bans, ['owner-2:876000h']);
  assertEquals(admin.signedOut, ['owner-2']);
});
