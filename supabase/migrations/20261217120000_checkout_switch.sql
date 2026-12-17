-- Online checkout uses the shop-settings update the owner already has.
-- The column has existed since 20261206150000. This only lets that update
-- change it, and puts the change on the audit row.

create or replace function public.admin_update_shop_settings(p jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_low int;
  v_lead int;
  v_pack int;
  v_days int;
  v_band int;
  v_above int;
  v_valid int;
  v_advance int;
  v_checkout boolean;
  v_seen boolean := false;
begin
  if not app.has_role('owner') then
    raise exception 'Only the owner can change shop settings' using errcode = '42501';
  end if;
  if p is null or jsonb_typeof(p) <> 'object' then
    raise exception 'Shop settings must be an object' using errcode = '42501';
  end if;
  perform set_config('app.actor_id', (select auth.uid())::text, true);

  if p ? 'low_stock_default' then
    v_low := (p ->> 'low_stock_default')::int;
    if v_low is null or v_low < 0 or v_low > 10000 then
      raise exception 'Default low-stock level must be between 0 and 10000' using errcode = '42501';
    end if;
    v_seen := true;
  end if;
  if p ? 'lead_response_hours' then
    v_lead := (p ->> 'lead_response_hours')::int;
    if v_lead is null or v_lead < 1 or v_lead > 168 then
      raise exception 'Lead response time must be between 1 and 168 hours' using errcode = '42501';
    end if;
    v_seen := true;
  end if;
  if p ? 'pack_sla_hours' then
    v_pack := (p ->> 'pack_sla_hours')::int;
    if v_pack is null or v_pack < 1 or v_pack > 168 then
      raise exception 'Pack time must be between 1 and 168 hours' using errcode = '42501';
    end if;
    v_seen := true;
  end if;
  if p ? 'data_request_days' then
    v_days := (p ->> 'data_request_days')::int;
    if v_days is null or v_days < 1 or v_days > 90 then
      raise exception 'Data request days must be between 1 and 90' using errcode = '42501';
    end if;
    v_seen := true;
  end if;
  if p ? 'quote_discount_band_bps' then
    v_band := (p ->> 'quote_discount_band_bps')::int;
    if v_band is null or v_band < 0 or v_band > 10000 then
      raise exception 'The discount band must be between 0 and 10000' using errcode = '42501';
    end if;
    v_seen := true;
  end if;
  if p ? 'quote_owner_review_above_paise' then
    v_above := (p ->> 'quote_owner_review_above_paise')::int;
    if v_above is null or v_above < 0 then
      raise exception 'The owner review amount is not valid' using errcode = '42501';
    end if;
    v_seen := true;
  end if;
  if p ? 'quote_validity_days' then
    v_valid := (p ->> 'quote_validity_days')::int;
    if v_valid is null or v_valid < 1 or v_valid > 90 then
      raise exception 'Quotation validity must be between 1 and 90 days' using errcode = '42501';
    end if;
    v_seen := true;
  end if;
  if p ? 'quote_default_advance_bps' then
    v_advance := (p ->> 'quote_default_advance_bps')::int;
    if v_advance is null or v_advance < 0 or v_advance > 10000 then
      raise exception 'The advance must be between 0 and 10000' using errcode = '42501';
    end if;
    v_seen := true;
  end if;
  if p ? 'checkout_enabled' then
    if jsonb_typeof(p -> 'checkout_enabled') <> 'boolean' then
      raise exception 'Online checkout must be on or off' using errcode = '42501';
    end if;
    v_checkout := (p ->> 'checkout_enabled')::boolean;
    v_seen := true;
  end if;
  if p ? 'bank_ifsc' and nullif(p ->> 'bank_ifsc', '') is not null
     and (p ->> 'bank_ifsc') !~ '^[A-Z]{4}0[A-Z0-9]{6}$' then
    raise exception 'IFSC is not valid' using errcode = '42501';
  end if;
  if p ? 'quote_default_terms' or p ? 'bank_account_name' or p ? 'bank_name'
     or p ? 'bank_account_no' or p ? 'bank_ifsc' or p ? 'upi_id' or p ? 'seller_state_code' then
    v_seen := true;
  end if;
  if not v_seen then
    raise exception 'Nothing to update' using errcode = '42501';
  end if;

  update public.shop_settings
  set low_stock_default = coalesce(v_low, low_stock_default),
      lead_response_hours = coalesce(v_lead, lead_response_hours),
      pack_sla_hours = coalesce(v_pack, pack_sla_hours),
      data_request_days = coalesce(v_days, data_request_days),
      quote_discount_band_bps = coalesce(v_band, quote_discount_band_bps),
      quote_owner_review_above_paise = coalesce(v_above, quote_owner_review_above_paise),
      quote_validity_days = coalesce(v_valid, quote_validity_days),
      quote_default_advance_bps = coalesce(v_advance, quote_default_advance_bps),
      checkout_enabled = coalesce(v_checkout, checkout_enabled),
      quote_default_terms = case when p ? 'quote_default_terms' then nullif(p ->> 'quote_default_terms', '') else quote_default_terms end,
      seller_state_code = case when p ? 'seller_state_code' then p ->> 'seller_state_code' else seller_state_code end,
      bank_account_name = case when p ? 'bank_account_name' then nullif(p ->> 'bank_account_name', '') else bank_account_name end,
      bank_name = case when p ? 'bank_name' then nullif(p ->> 'bank_name', '') else bank_name end,
      bank_account_no = case when p ? 'bank_account_no' then nullif(p ->> 'bank_account_no', '') else bank_account_no end,
      bank_ifsc = case when p ? 'bank_ifsc' then nullif(p ->> 'bank_ifsc', '') else bank_ifsc end,
      upi_id = case when p ? 'upi_id' then nullif(p ->> 'upi_id', '') else upi_id end
  where id = 1;
end;
$$;

drop trigger shop_settings_audit on public.shop_settings;
create trigger shop_settings_audit after insert or update or delete on public.shop_settings
  for each row execute function app.audit_row(
    'low_stock_default', 'lead_response_hours', 'pack_sla_hours', 'data_request_days',
    'quote_discount_band_bps', 'quote_owner_review_above_paise', 'quote_validity_days',
    'quote_default_advance_bps', 'seller_state_code', 'checkout_enabled'
  );
