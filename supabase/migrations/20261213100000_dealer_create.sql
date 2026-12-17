-- Create a dealer from the register, or attach a dealer profile to an
-- organisation that is already a customer. Writes stay service-role.
-- Numbered before the coupons migration so the two still sort.

-- One list of names and the codes they return. A territory code is valid
-- when this function returns it. Dadra & Nagar Haveli and Daman & Diu (26),
-- Andaman & Nicobar (35) and Ladakh (38) were missing from the first list.
create or replace function app.state_code(p_name text)
returns char(2)
language sql
immutable
set search_path = ''
as $$
  select states.code
  from (values
    ('jammu and kashmir', '01'::char(2)),
    ('jammu & kashmir', '01'),
    ('himachal pradesh', '02'),
    ('punjab', '03'),
    ('chandigarh', '04'),
    ('uttarakhand', '05'),
    ('haryana', '06'),
    ('delhi', '07'),
    ('rajasthan', '08'),
    ('uttar pradesh', '09'),
    ('bihar', '10'),
    ('sikkim', '11'),
    ('arunachal pradesh', '12'),
    ('nagaland', '13'),
    ('manipur', '14'),
    ('mizoram', '15'),
    ('tripura', '16'),
    ('meghalaya', '17'),
    ('assam', '18'),
    ('west bengal', '19'),
    ('jharkhand', '20'),
    ('odisha', '21'),
    ('orissa', '21'),
    ('chhattisgarh', '22'),
    ('madhya pradesh', '23'),
    ('gujarat', '24'),
    ('dadra and nagar haveli and daman and diu', '26'),
    ('dadra & nagar haveli and daman & diu', '26'),
    ('maharashtra', '27'),
    ('karnataka', '29'),
    ('goa', '30'),
    ('lakshadweep', '31'),
    ('kerala', '32'),
    ('tamil nadu', '33'),
    ('puducherry', '34'),
    ('andaman and nicobar islands', '35'),
    ('andaman & nicobar islands', '35'),
    ('telangana', '36'),
    ('andhra pradesh', '37'),
    ('ladakh', '38')
  ) as states(name, code)
  where states.name = lower(btrim(coalesce(p_name, '')))
     or states.code::text = btrim(coalesce(p_name, ''))
  limit 1;
$$;

create or replace function public.admin_create_dealer(p_actor uuid, p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_raw text;
  v_name text;
  v_state text;
  v_code char(2);
  v_city text;
  v_type text;
  v_gstin text;
  v_existing uuid;
  v_existing_name text;
  v_archived boolean;
  v_states char(2)[];
  v_manager uuid;
  v_contact uuid;
  v_mobile text;
  v_contact_name text;
  v_email text;
  v_linked_name text;
  v_contact_existing boolean := false;
  v_attaching boolean := false;
begin
  perform app.assert_staff(p_actor, array['owner', 'operations']::public.admin_role[]);
  if p is null or jsonb_typeof(p) <> 'object' then
    raise exception 'Organisation details are incomplete' using errcode = '42501';
  end if;

  v_raw := nullif(btrim(p ->> 'organisation_id'), '');
  if v_raw is not null then
    if v_raw !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      raise exception 'That organisation is not open' using errcode = '42501';
    end if;
    v_id := v_raw::uuid;
    v_attaching := true;
    select o.name, o.state_code, o.is_archived
      into v_existing_name, v_code, v_archived
    from public.organisations o
    where o.id = v_id;
    if not found or v_archived then
      raise exception 'That organisation is not open' using errcode = '42501';
    end if;
  else
    v_name := btrim(p ->> 'name');
    v_state := btrim(p ->> 'state');
    v_city := btrim(p ->> 'city');
    v_type := p ->> 'type';
    v_gstin := nullif(upper(btrim(p ->> 'gstin')), '');
    if v_name is null or length(v_name) < 2 or length(v_name) > 120 then
      raise exception 'Enter the business name' using errcode = '42501';
    end if;
    if v_type not in ('dealer', 'distributor') then
      raise exception 'Choose dealer or distributor' using errcode = '42501';
    end if;
    if v_city is null or length(v_city) < 2 then
      raise exception 'Enter the city' using errcode = '42501';
    end if;
    v_code := app.state_code(v_state);
    if v_code is null then
      raise exception 'Choose a state' using errcode = '42501';
    end if;
    if v_gstin is not null and not app.gstin_checksum_ok(v_gstin) then
      raise exception 'GSTIN checksum is not valid' using errcode = '42501';
    end if;
    if v_gstin is not null and left(v_gstin, 2) <> v_code then
      raise exception 'GSTIN does not match the state' using errcode = '42501';
    end if;

    v_existing := null;
    if v_gstin is not null then
      select o.id, o.name, o.is_archived
        into v_existing, v_existing_name, v_archived
      from public.organisations o
      where o.gstin = v_gstin
      limit 1;
    end if;
    if v_existing is null then
      select o.id, o.name, o.is_archived
        into v_existing, v_existing_name, v_archived
      from public.organisations o
      where lower(o.name) = lower(v_name)
        and lower(o.state) = lower(v_state)
        and not o.is_archived
      limit 1;
    end if;
    if v_existing is not null then
      if v_archived then
        raise exception 'This GSTIN belongs to archived customer %. Restore it in Customers first.', v_existing_name
          using errcode = '42501';
      end if;
      return jsonb_build_object(
        'existing', true,
        'organisation_id', v_existing,
        'name', v_existing_name,
        'already_dealer', exists (
          select 1 from public.dealer_profiles d where d.organisation_id = v_existing
        )
      );
    end if;

    begin
      v_id := public.admin_upsert_organisation(p_actor, jsonb_build_object(
        'name', v_name,
        'type', v_type,
        'state', v_state,
        'state_code', v_code,
        'city', v_city,
        'gstin', v_gstin
      ));
    exception
      when unique_violation then
        select o.id, o.name, o.is_archived
          into v_existing, v_existing_name, v_archived
        from public.organisations o
        where (v_gstin is not null and o.gstin = v_gstin)
           or (not o.is_archived and lower(o.name) = lower(v_name) and lower(o.state) = lower(v_state))
        order by case when v_gstin is not null and o.gstin = v_gstin then 0 else 1 end
        limit 1;
        if v_existing is null then
          raise exception 'That organisation is not open' using errcode = '42501';
        end if;
        if v_archived then
          raise exception 'This GSTIN belongs to archived customer %. Restore it in Customers first.', v_existing_name
            using errcode = '42501';
        end if;
        return jsonb_build_object(
          'existing', true,
          'organisation_id', v_existing,
          'name', v_existing_name,
          'already_dealer', exists (
            select 1 from public.dealer_profiles d where d.organisation_id = v_existing
          )
        );
    end;
    v_existing_name := v_name;
  end if;

  if jsonb_typeof(p -> 'territory_state_codes') = 'array' then
    select coalesce(array_agg(distinct t.code::char(2)), '{}'::char(2)[])
      into v_states
    from jsonb_array_elements_text(p -> 'territory_state_codes') as t(code);
  elsif v_attaching then
    v_states := array[v_code];
  else
    v_states := '{}'::char(2)[];
  end if;
  if v_states is null or cardinality(v_states) < 1 then
    raise exception 'Choose at least one territory state' using errcode = '42501';
  end if;
  if exists (
    select 1 from unnest(v_states) as code
    where app.state_code(code::text) is null
  ) then
    raise exception 'Choose a territory state' using errcode = '42501';
  end if;

  v_raw := nullif(btrim(p ->> 'account_manager_id'), '');
  if v_raw is not null then
    if v_raw !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      raise exception 'Choose an account manager' using errcode = '42501';
    end if;
    v_manager := v_raw::uuid;
    if not exists (select 1 from public.admin_users a where a.id = v_manager and a.is_active) then
      raise exception 'Choose an account manager' using errcode = '42501';
    end if;
  end if;

  if v_attaching then
    v_type := p ->> 'type';
    if v_type is null or v_type not in ('dealer', 'distributor') then
      v_type := 'dealer';
    end if;
    update public.organisations
    set type = v_type::public.org_type
    where id = v_id
      and type not in ('dealer', 'distributor');
  end if;

  insert into public.dealer_profiles (organisation_id, territory_state_codes, account_manager_id)
  values (v_id, v_states, v_manager)
  on conflict (organisation_id) do nothing;

  v_mobile := nullif(btrim(p ->> 'mobile'), '');
  v_contact_name := btrim(p ->> 'contact_name');
  v_email := nullif(lower(btrim(p ->> 'email')), '');
  if v_mobile is not null or not v_attaching then
    if v_contact_name is null or length(v_contact_name) < 2 or length(v_contact_name) > 80 then
      raise exception 'Enter the contact name' using errcode = '42501';
    end if;
    if v_mobile is null or v_mobile !~ '^\+91[6-9][0-9]{9}$' then
      raise exception 'Enter an Indian mobile' using errcode = '42501';
    end if;
    if v_email is not null and v_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
      raise exception 'Enter a valid email' using errcode = '42501';
    end if;
    select c.id, c.name into v_contact, v_linked_name
    from public.contacts c
    where c.mobile_e164 = v_mobile;
    if v_contact is null then
      insert into public.contacts (mobile_e164, name, email)
      values (v_mobile, v_contact_name, v_email)
      returning id, name into v_contact, v_linked_name;
    else
      -- An existing person keeps their name. Email is filled only when blank.
      update public.contacts
      set email = coalesce(email, v_email)
      where id = v_contact;
      v_contact_existing := true;
    end if;
    update public.organisation_contacts
    set is_primary = false
    where organisation_id = v_id and contact_id <> v_contact;
    perform public.admin_link_contact(p_actor, v_id, v_contact, 'Primary contact', true);
  end if;

  return jsonb_build_object(
    'existing', false,
    'organisation_id', v_id,
    'name', v_existing_name,
    'already_dealer', false,
    'contact_existing', v_contact_existing,
    'contact_name', v_linked_name
  );
end;
$$;

revoke all on function public.admin_create_dealer(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.admin_create_dealer(uuid, jsonb) to service_role;
