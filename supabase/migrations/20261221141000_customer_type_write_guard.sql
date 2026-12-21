-- Table-level UPDATE still covers every column, so a trigger blocks browser writes to customer type.
-- The desk RPCs set a transaction flag before they change the type.

create function app.guard_segment_columns()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (new.segment is distinct from old.segment
      or new.segment_set_by is distinct from old.segment_set_by
      or new.segment_set_at is distinct from old.segment_set_at)
     and coalesce(current_setting('app.segment_write', true), '') <> '1' then
    raise exception 'Customer type is saved from the desk' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger contacts_segment_guard
  before update on public.contacts
  for each row execute function app.guard_segment_columns();

create trigger organisations_segment_guard
  before update on public.organisations
  for each row execute function app.guard_segment_columns();

create or replace function public.admin_set_contact_segment(p_actor uuid, p_contact uuid, p_segment public.customer_segment)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_before public.customer_segment;
  v_persona text;
begin
  perform app.assert_staff(p_actor, array['owner', 'operations']::public.admin_role[]);
  if p_segment is null then
    raise exception 'Choose a customer type' using errcode = '42501';
  end if;
  select segment, persona into v_before, v_persona from public.contacts where id = p_contact;
  if not found then
    raise exception 'That customer was not found' using errcode = '42501';
  end if;
  perform set_config('app.segment_write', '1', true);
  update public.contacts
    set segment = p_segment, segment_set_by = p_actor, segment_set_at = now()
    where id = p_contact;
  perform set_config('app.segment_write', '', true);
  perform app.write_segment_audit(p_actor, 'contacts', p_contact, v_before, p_segment);
  return jsonb_build_object('segment', p_segment, 'persona', v_persona);
end;
$$;

create or replace function public.admin_set_organisation_segment(p_actor uuid, p_org uuid, p_segment public.customer_segment)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_before public.customer_segment;
begin
  perform app.assert_staff(p_actor, array['owner', 'operations']::public.admin_role[]);
  if p_segment is null then
    raise exception 'Choose a customer type' using errcode = '42501';
  end if;
  select segment into v_before from public.organisations where id = p_org and not is_archived;
  if not found then
    raise exception 'That organisation was not found' using errcode = '42501';
  end if;
  perform set_config('app.segment_write', '1', true);
  update public.organisations
    set segment = p_segment, segment_set_by = p_actor, segment_set_at = now()
    where id = p_org;
  perform set_config('app.segment_write', '', true);
  perform app.write_segment_audit(p_actor, 'organisations', p_org, v_before, p_segment);
  return jsonb_build_object('segment', p_segment);
end;
$$;

revoke all on function public.admin_set_contact_segment(uuid, uuid, public.customer_segment) from public, anon, authenticated;
revoke all on function public.admin_set_organisation_segment(uuid, uuid, public.customer_segment) from public, anon, authenticated;
grant execute on function public.admin_set_contact_segment(uuid, uuid, public.customer_segment) to service_role;
grant execute on function public.admin_set_organisation_segment(uuid, uuid, public.customer_segment) to service_role;
