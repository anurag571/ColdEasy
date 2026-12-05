-- Team audit records the owner who acted, and staff updates share that actor with the table trigger.

drop function public.admin_record_team_audit(text, text, text);

create function public.admin_record_team_audit(p_actor uuid, p_action text, p_row_id text, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role text;
begin
  if coalesce((select auth.jwt()) ->> 'role', '') is distinct from 'service_role' then
    raise exception 'Only the team function can record a team change' using errcode = '42501';
  end if;
  select a.role::text into v_role from public.admin_users a where a.id = p_actor;
  insert into public.audit_log (actor_id, actor_role, table_name, row_id, action, reason)
  values (
    p_actor,
    coalesce(v_role, 'owner'),
    'admin_users',
    left(coalesce(p_row_id, ''), 200),
    'update',
    left(coalesce(p_action, 'team') || coalesce(': ' || nullif(p_reason, ''), ''), 500)
  );
end;
$$;

create function public.admin_team_update(p_actor uuid, p_id uuid, p_patch jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_key text;
begin
  if coalesce((select auth.jwt()) ->> 'role', '') is distinct from 'service_role' then
    raise exception 'Only the team function can update staff' using errcode = '42501';
  end if;
  if p_actor is null or not exists (
    select 1 from public.admin_users a where a.id = p_actor and a.role = 'owner' and a.is_active
  ) then
    raise exception 'Only the owner can update staff' using errcode = '42501';
  end if;
  if p_patch is null or jsonb_typeof(p_patch) <> 'object' then
    raise exception 'Staff update must be an object' using errcode = '42501';
  end if;
  for v_key in select jsonb_object_keys(p_patch) loop
    if v_key not in ('role', 'is_active', 'deactivated_at', 'access_expires_at', 'access_reason', 'locales') then
      raise exception 'That staff field cannot be changed here' using errcode = '42501';
    end if;
  end loop;

  perform set_config('app.actor_id', p_actor::text, true);
  update public.admin_users u set
    role = case when p_patch ? 'role' then (p_patch ->> 'role')::public.admin_role else u.role end,
    is_active = case when p_patch ? 'is_active' then (p_patch ->> 'is_active')::boolean else u.is_active end,
    deactivated_at = case when p_patch ? 'deactivated_at' then (p_patch ->> 'deactivated_at')::timestamptz else u.deactivated_at end,
    access_expires_at = case when p_patch ? 'access_expires_at' then (p_patch ->> 'access_expires_at')::timestamptz else u.access_expires_at end,
    access_reason = case when p_patch ? 'access_reason' then left(p_patch ->> 'access_reason', 200) else u.access_reason end,
    locales = case when p_patch ? 'locales' then coalesce(
      (select array_agg(item) from jsonb_array_elements_text(coalesce(p_patch -> 'locales', '[]'::jsonb)) as item),
      '{}'::text[]
    ) else u.locales end
  where u.id = p_id;
end;
$$;

revoke all on function public.admin_record_team_audit(uuid, text, text, text) from public, anon, authenticated;
revoke all on function public.admin_team_update(uuid, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.admin_record_team_audit(uuid, text, text, text) to service_role;
grant execute on function public.admin_team_update(uuid, uuid, jsonb) to service_role;
