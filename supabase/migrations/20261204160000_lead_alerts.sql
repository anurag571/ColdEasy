-- Lead alerts: a durable outbox written in the same transaction as the lead.
-- Recipients live here so staging never has to share the production list.
-- service_role bypasses RLS but still needs these GRANTs (same lesson as the
-- lead function grants). Email addresses are not copied into the audit log.

create type public.alert_route as enum ('sales', 'partners', 'escalation');
-- sales: product_enquiry, bulk, contact
-- partners: partner, distributor, affiliate, and contact with answers.enquiry_type = 'media'
-- escalation: privacy (data requests have legal deadlines) + digest overdue section + burst notices

create type public.alert_status as enum ('pending', 'sending', 'sent', 'failed', 'skipped', 'throttled');

create table public.alert_recipients (
  id         uuid primary key default gen_random_uuid(),
  route      public.alert_route not null,
  email      text not null check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  label      text check (label is null or length(label) <= 60),
  is_active  boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index alert_recipients_route_email_idx
  on public.alert_recipients (route, lower(email));

create table public.lead_alerts (
  id                   uuid primary key default gen_random_uuid(),
  lead_id              uuid not null references public.leads (id) on delete cascade,
  channel              text not null default 'email' check (channel in ('email')),
  route                public.alert_route not null,
  status               public.alert_status not null default 'pending',
  attempts             int not null default 0 check (attempts >= 0),
  claimed_at           timestamptz,
  last_http_status     int,
  provider_message_id  text,
  created_at           timestamptz not null default now(),
  sent_at              timestamptz,
  unique (lead_id, channel)
);
create index lead_alerts_status_created_idx on public.lead_alerts (status, created_at);

create table public.alert_digests (
  digest_date date primary key,
  status      public.alert_status not null default 'sending',
  counts      jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now(),
  sent_at     timestamptz
);

create trigger alert_recipients_touch
  before update on public.alert_recipients
  for each row execute function app.touch_updated_at();

create trigger alert_recipients_audit
  after insert or update or delete on public.alert_recipients
  for each row execute function app.audit_row('route', 'is_active');

-- Staff typing a lead in admin (authenticated/anon JWT) does not alert.
-- Signup and notify-me are digest counts only.
create function app.enqueue_lead_alert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_route public.alert_route;
begin
  if app.is_api_user() then
    return new;
  end if;
  if new.type in ('signup'::public.lead_type, 'notify_me'::public.lead_type) then
    return new;
  end if;
  if new.type = 'privacy'::public.lead_type then
    v_route := 'escalation';
  elsif new.type in (
      'partner'::public.lead_type,
      'distributor'::public.lead_type,
      'affiliate'::public.lead_type
    )
    or (new.type = 'contact'::public.lead_type and new.answers ->> 'enquiry_type' = 'media') then
    v_route := 'partners';
  else
    v_route := 'sales';
  end if;
  insert into public.lead_alerts (lead_id, route)
  values (new.id, v_route)
  on conflict (lead_id, channel) do nothing;
  return new;
end;
$$;

create trigger leads_enqueue_alert
  after insert on public.leads
  for each row execute function app.enqueue_lead_alert();

create function public.alert_environment()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select s.environment from app.settings s limit 1;
$$;

create function public.claim_lead_alerts(p_limit int, p_lead_ref text default null)
returns table (
  alert_id uuid,
  route public.alert_route,
  ref_no text,
  type public.lead_type,
  product_name text,
  quantity int,
  state text,
  created_at timestamptz
)
language plpgsql
security invoker
set search_path = ''
as $$
begin
  return query
  with picked as (
    select a.id
    from public.lead_alerts a
    join public.leads l on l.id = a.lead_id
    where (
        (a.status in ('pending'::public.alert_status, 'failed'::public.alert_status) and a.attempts < 6)
        or (a.status = 'sending'::public.alert_status and a.claimed_at < pg_catalog.now() - interval '10 minutes')
      )
      and (p_lead_ref is null or l.ref_no = p_lead_ref)
    order by a.created_at
    limit least(greatest(coalesce(p_limit, 0), 0), 100)
    for update of a skip locked
  ),
  updated as (
    update public.lead_alerts a
    set status = 'sending'::public.alert_status,
        attempts = a.attempts + 1,
        claimed_at = pg_catalog.now()
    from picked
    where a.id = picked.id
    returning a.id, a.route, a.lead_id
  )
  select
    u.id,
    u.route,
    l.ref_no,
    l.type,
    p.name,
    l.quantity,
    l.state,
    l.created_at
  from updated u
  join public.leads l on l.id = u.lead_id
  left join public.products p on p.id = l.product_id;
end;
$$;

create function public.finish_lead_alert(
  p_alert_id uuid,
  p_status public.alert_status,
  p_http_status int,
  p_provider_id text
)
returns void
language sql
security invoker
set search_path = ''
as $$
  update public.lead_alerts
  set status = p_status,
      last_http_status = p_http_status,
      provider_message_id = p_provider_id,
      sent_at = case
        when p_status = 'sent'::public.alert_status then pg_catalog.now()
        else sent_at
      end
  where id = p_alert_id;
$$;

-- Counts plus at most 25 overdue rows. No name, email, mobile, or message.
create function public.lead_digest_data(p_since timestamptz)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'new_total', (
      select count(*)::int
      from public.leads l
      where l.created_at >= p_since
        and l.status <> 'spam'::public.lead_status
    ),
    'by_type', (
      select coalesce(jsonb_object_agg(s.type, s.n), '{}'::jsonb)
      from (
        select l.type::text as type, count(*)::int as n
        from public.leads l
        where l.created_at >= p_since
          and l.status <> 'spam'::public.lead_status
        group by l.type
      ) s
    ),
    'signups', (
      select count(*)::int
      from public.leads l
      where l.created_at >= p_since
        and l.type = 'signup'::public.lead_type
        and l.status <> 'spam'::public.lead_status
    ),
    'notify_me', (
      select coalesce(
        jsonb_agg(jsonb_build_object('product_name', s.product_name, 'count', s.n)),
        '[]'::jsonb
      )
      from (
        select coalesce(p.name, 'unknown') as product_name, count(*)::int as n
        from public.leads l
        left join public.products p on p.id = l.product_id
        where l.created_at >= p_since
          and l.type = 'notify_me'::public.lead_type
          and l.status <> 'spam'::public.lead_status
        group by p.name
      ) s
    ),
    'open_new', (
      select count(*)::int
      from public.leads l
      where l.status = 'new'::public.lead_status
    ),
    'overdue_count', (
      select count(*)::int
      from public.leads l
      where l.status = 'new'::public.lead_status
        and l.created_at < pg_catalog.now() - interval '24 hours'
    ),
    'overdue', (
      select coalesce(jsonb_agg(
        jsonb_build_object(
          'ref_no', o.ref_no,
          'type', o.type,
          'state', o.state,
          'product_name', o.product_name,
          'created_at', o.created_at
        )
        order by o.created_at
      ), '[]'::jsonb)
      from (
        select l.ref_no, l.type::text as type, l.state, p.name as product_name, l.created_at
        from public.leads l
        left join public.products p on p.id = l.product_id
        where l.status = 'new'::public.lead_status
          and l.created_at < pg_catalog.now() - interval '24 hours'
        order by l.created_at
        limit 25
      ) o
    ),
    'older_than_48h', (
      select count(*)::int
      from public.leads l
      where l.status = 'new'::public.lead_status
        and l.created_at < pg_catalog.now() - interval '48 hours'
    ),
    'failed_alerts', (
      select count(*)::int
      from public.lead_alerts a
      where a.status in ('failed'::public.alert_status, 'throttled'::public.alert_status)
        and a.created_at >= p_since
    )
  );
$$;

revoke all on function app.enqueue_lead_alert() from public, anon, authenticated;
grant execute on function app.enqueue_lead_alert() to authenticated, service_role;

revoke all on function public.alert_environment() from public, anon, authenticated;
revoke all on function public.claim_lead_alerts(int, text) from public, anon, authenticated;
revoke all on function public.finish_lead_alert(uuid, public.alert_status, int, text) from public, anon, authenticated;
revoke all on function public.lead_digest_data(timestamptz) from public, anon, authenticated;
grant execute on function public.alert_environment() to service_role;
grant execute on function public.claim_lead_alerts(int, text) to service_role;
grant execute on function public.finish_lead_alert(uuid, public.alert_status, int, text) to service_role;
grant execute on function public.lead_digest_data(timestamptz) to service_role;

alter table public.alert_recipients enable row level security;
alter table public.lead_alerts enable row level security;
alter table public.alert_digests enable row level security;

revoke all on public.alert_recipients, public.lead_alerts, public.alert_digests from public, anon, authenticated;
grant select, insert, update, delete on public.alert_recipients to authenticated;
grant select on public.alert_recipients to service_role;
grant select on public.lead_alerts to authenticated;
grant select, insert, update on public.lead_alerts to service_role;
grant select on public.alert_digests to authenticated;
grant select, insert, update on public.alert_digests to service_role;

create policy "alert_recipients: owner reads" on public.alert_recipients
  for select to authenticated using ((select app.has_role('owner')));
create policy "alert_recipients: owner inserts" on public.alert_recipients
  for insert to authenticated with check ((select app.has_role('owner')));
create policy "alert_recipients: owner updates" on public.alert_recipients
  for update to authenticated
  using ((select app.has_role('owner')))
  with check ((select app.has_role('owner')));
create policy "alert_recipients: owner deletes" on public.alert_recipients
  for delete to authenticated using ((select app.has_role('owner')));

create policy "lead_alerts: owner and operations read" on public.lead_alerts
  for select to authenticated using ((select app.has_role('owner', 'operations')));

create policy "alert_digests: owner reads" on public.alert_digests
  for select to authenticated using ((select app.has_role('owner')));
