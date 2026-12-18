-- Re-state create_business_with_owner as defined in 20261104092000, so new
-- businesses get commerce_model from onboarding_config (services, products or
-- hybrid). Staging re-applies 20261103120000_one_month_trial.sql on every CI
-- run, which put back an older body that left every new business as
-- "products", so new talent looked like product sellers. On a database that
-- applied the migrations in order this is the same function, so it is a no-op.

create or replace function public.create_business_with_owner(
  _name text,
  _business_type public.business_type,
  _currency text,
  _phone text,
  _address text,
  _business_path text default 'management',
  _onboarding_config jsonb default '{}'::jsonb
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_business_id uuid;
  v_user_id uuid := auth.uid();
  v_model text;
begin
  if v_user_id is null then
    raise exception 'You must be signed in to create a business.' using errcode = 'B0002';
  end if;

  select bm.business_id into v_business_id
  from public.business_members bm
  where bm.user_id = v_user_id and bm.is_active = true
  order by bm.created_at
  limit 1;
  if v_business_id is not null then
    return v_business_id;
  end if;

  if exists (select 1 from public.businesses where lower(trim(name)) = lower(trim(_name))) then
    raise exception 'That business name is already taken. Please choose another.' using errcode = 'B0001';
  end if;

  if _business_path not in ('management', 'full') then
    _business_path := 'management';
  end if;

  v_model := case
    when coalesce(_onboarding_config->>'sellsServices', 'false') in ('true', 't')
     and coalesce(_onboarding_config->>'sellsProducts', 'true') in ('true', 't') then 'hybrid'
    when coalesce(_onboarding_config->>'sellsServices', 'false') in ('true', 't') then 'services'
    else 'products'
  end;

  insert into public.businesses (
    name, business_type, currency, phone, address, created_by,
    onboarding_completed, business_path, onboarding_config, commerce_model
  )
  values (
    _name, _business_type, _currency, nullif(_phone, ''), nullif(_address, ''),
    v_user_id, true, _business_path, _onboarding_config, v_model
  )
  returning id into v_business_id;

  insert into public.business_members (business_id, user_id, role, staff_name)
  values (
    v_business_id, v_user_id, 'owner',
    (select raw_user_meta_data->>'full_name' from auth.users where id = v_user_id)
  );

  insert into public.business_settings (business_id, sells_services, tracks_stock)
  values (v_business_id, v_model in ('services', 'hybrid'), v_model in ('products', 'hybrid'));

  insert into public.locations (business_id, name, is_default, is_active)
  select v_business_id, 'Main', true, true
  where not exists (
    select 1 from public.locations
    where business_id = v_business_id and is_default
  );

  insert into public.subscriptions (
    business_id, plan, status, trial_ends_at, current_period_start, current_period_end
  )
  values (
    v_business_id, 'pro', 'trialing', now() + interval '1 month', now(), now() + interval '1 month'
  );

  return v_business_id;
end;
$$;

revoke all on function public.create_business_with_owner(text, public.business_type, text, text, text, text, jsonb) from public, anon;
grant execute on function public.create_business_with_owner(text, public.business_type, text, text, text, text, jsonb) to authenticated;
