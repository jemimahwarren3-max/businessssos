-- Talent marketplace Phase 0: POS and business-management screens move behind
-- an optional "Business tools" switch. Nothing is dropped. Existing businesses
-- keep every screen they had (switch on); new accounts start with it off.

-- Add the column and switch it on for existing businesses only the first time,
-- so re-running this file (staging re-applies it on every CI run) never turns
-- tools back on for talent accounts made since.
do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'businesses'
      and column_name = 'business_tools_enabled'
  ) then
    alter table public.businesses
      add column business_tools_enabled boolean not null default false;
    update public.businesses set business_tools_enabled = true;
  end if;
end;
$$;

create or replace function public.set_business_tools_enabled(_business_id uuid, _enabled boolean)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.has_permission(_business_id, 'business.settings') then
    raise exception 'You do not have permission to change business settings.' using errcode = 'B0002';
  end if;
  update public.businesses
  set business_tools_enabled = coalesce(_enabled, false)
  where id = _business_id;
end;
$$;

revoke all on function public.set_business_tools_enabled(uuid, boolean) from public, anon;
grant execute on function public.set_business_tools_enabled(uuid, boolean) to authenticated;
