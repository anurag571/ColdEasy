-- Foundation: private helper schema, environment flag, admin users and roles,
-- the role check used by every RLS policy, and an append-only audit log.
-- Source: build-docs 05 §3, 07 §2, 12 §4 and §5.6.

-- ---------------------------------------------------------------------------
-- Private schema. Not exposed through the Data API (only `public` is).
-- ---------------------------------------------------------------------------
create schema if not exists app;
revoke all on schema app from public;
grant usage on schema app to anon, authenticated, service_role;

-- One row that says which environment this database is. Defaults to the
-- safest value. Staging must run:
--   update app.settings set environment = 'staging';
create table app.settings (
  id          boolean primary key default true check (id),
  environment text not null default 'production'
              check (environment in ('local', 'staging', 'production')),
  updated_at  timestamptz not null default now()
);
insert into app.settings default values;
revoke all on app.settings from public, anon, authenticated;

create function app.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- 48 hex chars (192 random bits) for public order links.
create function app.random_token()
returns text
language sql
volatile
set search_path = ''
as $$
  select replace(gen_random_uuid()::text, '-', '') || left(replace(gen_random_uuid()::text, '-', ''), 16);
$$;

-- ---------------------------------------------------------------------------
-- Admin users. Guest checkout only: there are no customer accounts.
-- ---------------------------------------------------------------------------
create type public.admin_role as enum (
  'owner',       -- founder: everything
  'operations',  -- stock, price within band, orders, leads
  'marketing',   -- product copy, specs, FAQs
  'support',     -- read orders and own leads
  'reviewer',    -- translations for own locales only (module comes later)
  'developer'    -- delivery team: acts as owner on staging; production only with expiring break-glass access
);

create table public.admin_users (
  id                uuid primary key references auth.users (id) on delete cascade,
  full_name         text not null check (length(btrim(full_name)) between 2 and 80),
  role              public.admin_role not null,
  locales           text[] not null default '{}',
  is_active         boolean not null default true,
  access_expires_at timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  check (role <> 'reviewer' or cardinality(locales) > 0)
);
create trigger admin_users_touch before update on public.admin_users
  for each row execute function app.touch_updated_at();

-- The effective role of the signed-in admin, or null.
-- Null unless: active, not expired, and the session passed MFA (aal2).
-- A developer counts as owner outside production, and in production only
-- while break-glass access (access_expires_at) is set and unexpired.
create function app.current_admin_role()
returns public.admin_role
language sql
stable
security definer
set search_path = ''
as $$
  select case when a.role = 'developer' then 'owner'::public.admin_role else a.role end
  from public.admin_users a
  cross join app.settings s
  where a.id = (select auth.uid())
    and a.is_active
    and (a.access_expires_at is null or a.access_expires_at > now())
    and coalesce((select auth.jwt()) ->> 'aal', '') = 'aal2'
    and (a.role <> 'developer' or s.environment <> 'production' or a.access_expires_at is not null);
$$;

create function app.has_role(variadic roles public.admin_role[])
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(app.current_admin_role() = any (roles), false);
$$;

-- True for writes made through the Data API by a signed-in user, false for
-- the service role (server functions) and for direct SQL (migrations, owner
-- in the SQL editor). Used by guard triggers.
create function app.is_api_user()
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce((select auth.jwt()) ->> 'role', '') in ('authenticated', 'anon');
$$;

revoke all on function app.current_admin_role() from public;
revoke all on function app.has_role(public.admin_role[]) from public;
revoke all on function app.is_api_user() from public;
grant execute on function app.current_admin_role() to anon, authenticated, service_role;
grant execute on function app.has_role(public.admin_role[]) to anon, authenticated, service_role;
grant execute on function app.is_api_user() to anon, authenticated, service_role;

-- Never leave the system without an active owner.
create function app.keep_one_owner()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (tg_op = 'DELETE' and old.role = 'owner' and old.is_active)
     or (tg_op = 'UPDATE' and old.role = 'owner' and old.is_active
         and (new.role <> 'owner' or not new.is_active)) then
    if not exists (
      select 1 from public.admin_users
      where role = 'owner' and is_active and id <> old.id
    ) then
      raise exception 'Cannot remove the last active owner';
    end if;
  end if;
  return coalesce(new, old);
end;
$$;
create trigger admin_users_keep_owner before update or delete on public.admin_users
  for each row execute function app.keep_one_owner();

alter table public.admin_users enable row level security;
revoke all on public.admin_users from anon, authenticated;
grant select, insert, update, delete on public.admin_users to authenticated;

create policy "admin_users: owner manages team" on public.admin_users
  for all to authenticated
  using ((select app.has_role('owner')))
  with check ((select app.has_role('owner')));

create policy "admin_users: read self" on public.admin_users
  for select to authenticated
  using (id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- Audit log: append-only, written by triggers (doc 12 §5.6).
-- ---------------------------------------------------------------------------
create table public.audit_log (
  id          bigint generated always as identity primary key,
  actor_id    uuid,
  actor_role  text,
  table_name  text not null,
  row_id      text not null,
  action      text not null check (action in ('insert', 'update', 'delete')),
  before      jsonb,
  after       jsonb,
  reason      text,
  request_id  text,
  at          timestamptz not null default now()
);
create index audit_log_row_idx on public.audit_log (table_name, row_id, at desc);
create index audit_log_actor_idx on public.audit_log (actor_id, at desc);

-- Trigger arguments, if given, are the only columns copied into before/after.
-- Use this on tables that hold personal data, so that the audit log never
-- becomes a second copy of names, phones and addresses that survives an
-- erasure request.
create function app.audit_row()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor  uuid;
  v_role   text;
  v_old    jsonb := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end;
  v_new    jsonb := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end;
begin
  if tg_op = 'UPDATE' and v_old = v_new then
    return new;
  end if;

  v_actor := coalesce(
    (select auth.uid()),
    nullif(current_setting('app.actor_id', true), '')::uuid
  );
  select a.role::text into v_role from public.admin_users a where a.id = v_actor;
  v_role := coalesce(v_role, (select auth.jwt()) ->> 'role', session_user);

  if tg_nargs > 0 then
    v_old := (select jsonb_object_agg(k, v) from jsonb_each(v_old) as e(k, v)
              where k = 'id' or k = any (tg_argv));
    v_new := (select jsonb_object_agg(k, v) from jsonb_each(v_new) as e(k, v)
              where k = 'id' or k = any (tg_argv));
  end if;

  insert into public.audit_log (actor_id, actor_role, table_name, row_id, action, before, after, reason, request_id)
  values (
    v_actor,
    v_role,
    tg_table_name,
    coalesce(coalesce(v_new, v_old) ->> 'id', ''),
    lower(tg_op),
    v_old,
    v_new,
    nullif(current_setting('app.reason', true), ''),
    nullif(current_setting('app.request_id', true), '')
  );
  return coalesce(new, old);
end;
$$;

create function app.block_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception '% is append-only', tg_table_name;
end;
$$;
create trigger audit_log_append_only before update or delete on public.audit_log
  for each row execute function app.block_change();
create trigger audit_log_no_truncate before truncate on public.audit_log
  for each statement execute function app.block_change();

alter table public.audit_log enable row level security;
revoke all on public.audit_log from anon, authenticated;
grant select on public.audit_log to authenticated;

create policy "audit_log: owner and operations read" on public.audit_log
  for select to authenticated
  using ((select app.has_role('owner', 'operations')));

create trigger admin_users_audit after insert or update or delete on public.admin_users
  for each row execute function app.audit_row();
