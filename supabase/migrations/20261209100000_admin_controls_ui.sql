-- Specs are saved as one list so a bad row cannot leave a half-written order.
-- Staff who assign leads can read the names of active owner, operations and support users.

create policy "admin_users: assigners read staff names" on public.admin_users
  for select to authenticated
  using (
    (select app.has_role('owner', 'operations'))
    and is_active
    and role in ('owner', 'operations', 'support')
  );

create function public.admin_save_product_specs(p_product_id uuid, p_specs jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_item jsonb;
  v_section text;
  v_label text;
  v_value text;
begin
  if not app.has_role('owner', 'operations') then
    raise exception 'You cannot edit specs' using errcode = '42501';
  end if;
  if p_product_id is null or not exists (select 1 from public.products where id = p_product_id) then
    raise exception 'Product not found' using errcode = '42501';
  end if;
  if p_specs is null or jsonb_typeof(p_specs) <> 'array' then
    raise exception 'Specs must be a list' using errcode = '42501';
  end if;

  for v_item in select value from jsonb_array_elements(p_specs) loop
    v_section := v_item ->> 'section';
    v_label := btrim(coalesce(v_item ->> 'label', ''));
    v_value := btrim(coalesce(v_item ->> 'value', ''));
    if v_section is null or v_section not in ('measurements', 'features_specs', 'materials_care') then
      raise exception 'Unknown spec section' using errcode = '42501';
    end if;
    if char_length(v_label) < 1 or char_length(v_value) < 1 then
      raise exception 'A spec needs a label and a value' using errcode = '42501';
    end if;
  end loop;

  perform set_config('app.actor_id', (select auth.uid())::text, true);
  delete from public.product_specs where product_id = p_product_id and variant_id is null;
  insert into public.product_specs (product_id, section, label, value, sort_order)
  select p_product_id, item ->> 'section', btrim(item ->> 'label'), btrim(item ->> 'value'), (ordinality::int - 1) * 10
  from jsonb_array_elements(p_specs) with ordinality as listed(item, ordinality);
end;
$$;

revoke all on function public.admin_save_product_specs(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.admin_save_product_specs(uuid, jsonb) to authenticated, service_role;

create function app.queue_content_rebuild()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_product uuid := coalesce(new.product_id, old.product_id);
  v_live boolean;
begin
  select p.is_published and p.archived_at is null into v_live
  from public.products p where p.id = v_product;
  if coalesce(v_live, false) then
    insert into public.site_rebuilds (requested_by, reason)
    values (
      coalesce((select auth.uid()), nullif(current_setting('app.actor_id', true), '')::uuid),
      tg_table_name || ' ' || v_product::text
    );
  end if;
  return coalesce(new, old);
end;
$$;

create trigger specs_queue_rebuild
  after insert or update or delete on public.product_specs
  for each row execute function app.queue_content_rebuild();
create trigger highlights_queue_rebuild
  after insert or update or delete on public.product_highlights
  for each row execute function app.queue_content_rebuild();
create trigger faqs_queue_rebuild
  after insert or update or delete on public.faqs
  for each row execute function app.queue_content_rebuild();
