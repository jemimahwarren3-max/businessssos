-- Phase 5: sponsors, organisations and opportunities.
-- An organisation (a brand, sponsor, NGO, school, festival or company) keeps a
-- profile. Our team checks it before its opportunities are shown publicly.
-- Talent apply for free; the organisation shortlists, selects or declines, and
-- can invite a talent to apply. Kwetuu never charges to apply and never holds
-- prize money, grants or sponsorship funds.

-- 1. Organisation profiles ---------------------------------------------------

create table if not exists public.organisation_profiles (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null unique references auth.users(id) on delete cascade,
  slug text not null unique check (slug ~ '^[a-z0-9]([a-z0-9-]{1,58}[a-z0-9])$'),
  name text not null check (char_length(btrim(name)) between 2 and 120),
  kind text not null default 'company'
    check (kind in ('sponsor', 'brand', 'ngo', 'government', 'school', 'festival', 'company', 'other')),
  about text not null default '' check (char_length(about) <= 2000),
  website text not null default '' check (char_length(website) <= 300),
  city text not null default '' check (char_length(city) <= 80),
  country text not null default 'Zimbabwe' check (char_length(country) between 2 and 60),
  contact_email text not null default '' check (char_length(contact_email) <= 200),
  is_published boolean not null default false,
  verified_at timestamptz,
  verified_by uuid,
  verification_note text,
  adult_confirmed_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
drop trigger if exists organisation_profiles_updated on public.organisation_profiles;
create trigger organisation_profiles_updated before update on public.organisation_profiles
  for each row execute function public.set_updated_at();

create table if not exists public.opportunities (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisation_profiles(id) on delete cascade,
  kind text not null
    check (kind in ('sponsorship', 'grant', 'competition', 'residency', 'brand_deal', 'commission', 'other')),
  title text not null check (char_length(btrim(title)) between 5 and 120),
  description text not null check (char_length(btrim(description)) between 30 and 4000),
  eligibility text not null default '' check (char_length(eligibility) <= 1500),
  offer text not null default '' check (char_length(offer) <= 300),
  category_id uuid references public.talent_categories(id) on delete set null,
  city text not null default '' check (char_length(city) <= 80),
  work_mode text not null default 'both' check (work_mode in ('in_person', 'remote', 'both')),
  apply_by date,
  status text not null default 'open' check (status in ('open', 'closed', 'awarded', 'cancelled')),
  free_to_apply_confirmed_at timestamptz not null,
  hidden_at timestamptz,
  hidden_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists opportunities_open_idx
  on public.opportunities (created_at desc) where status = 'open' and hidden_at is null;
create index if not exists opportunities_org_idx
  on public.opportunities (organisation_id, created_at desc);
drop trigger if exists opportunities_updated on public.opportunities;
create trigger opportunities_updated before update on public.opportunities
  for each row execute function public.set_updated_at();

create table if not exists public.opportunity_applications (
  id uuid primary key default gen_random_uuid(),
  opportunity_id uuid not null references public.opportunities(id) on delete cascade,
  business_id uuid not null references public.businesses(id) on delete cascade,
  submitted_by uuid references auth.users(id) on delete set null,
  pitch text not null check (char_length(btrim(pitch)) between 30 and 3000),
  status text not null default 'submitted'
    check (status in ('submitted', 'shortlisted', 'declined', 'selected', 'withdrawn')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (opportunity_id, business_id)
);
create index if not exists opportunity_applications_business_idx
  on public.opportunity_applications (business_id, created_at desc);
drop trigger if exists opportunity_applications_updated on public.opportunity_applications;
create trigger opportunity_applications_updated before update on public.opportunity_applications
  for each row execute function public.set_updated_at();

-- An organisation can invite a talent to apply. One invite per pair.
create table if not exists public.opportunity_invites (
  id uuid primary key default gen_random_uuid(),
  opportunity_id uuid not null references public.opportunities(id) on delete cascade,
  business_id uuid not null references public.businesses(id) on delete cascade,
  note text not null default '' check (char_length(note) <= 500),
  created_at timestamptz not null default now(),
  unique (opportunity_id, business_id)
);

alter table public.organisation_profiles enable row level security;
alter table public.opportunities enable row level security;
alter table public.opportunity_applications enable row level security;
alter table public.opportunity_invites enable row level security;

drop policy if exists organisation_profiles_owner on public.organisation_profiles;
create policy organisation_profiles_owner on public.organisation_profiles
  for select to authenticated using (owner_user_id = auth.uid());
drop policy if exists opportunities_owner on public.opportunities;
create policy opportunities_owner on public.opportunities
  for select to authenticated using (
    exists (select 1 from public.organisation_profiles o
            where o.id = organisation_id and o.owner_user_id = auth.uid())
  );
drop policy if exists opportunity_applications_parties on public.opportunity_applications;
create policy opportunity_applications_parties on public.opportunity_applications
  for select to authenticated using (
    public.is_business_member(business_id)
    or exists (
      select 1 from public.opportunities op
      join public.organisation_profiles o on o.id = op.organisation_id
      where op.id = opportunity_id and o.owner_user_id = auth.uid()
    )
  );
drop policy if exists opportunity_invites_parties on public.opportunity_invites;
create policy opportunity_invites_parties on public.opportunity_invites
  for select to authenticated using (public.is_business_member(business_id));

revoke all on public.organisation_profiles, public.opportunities,
  public.opportunity_applications, public.opportunity_invites from anon;
grant select on public.organisation_profiles, public.opportunities,
  public.opportunity_applications, public.opportunity_invites to authenticated;
grant all on public.organisation_profiles, public.opportunities,
  public.opportunity_applications, public.opportunity_invites to service_role;

-- Conversations, reports and the audit list learn the new kinds.
alter table public.conversations drop constraint if exists conversations_subject_kind_check;
alter table public.conversations add constraint conversations_subject_kind_check
  check (subject_kind in ('booking', 'quote', 'custom_order', 'proposal', 'application'));
alter table public.content_reports drop constraint if exists content_reports_target_kind_check;
alter table public.content_reports add constraint content_reports_target_kind_check
  check (target_kind in ('profile', 'conversation', 'project', 'organisation', 'opportunity'));

-- 2. Helpers -----------------------------------------------------------------

create or replace function public.organisation_public_json(_o public.organisation_profiles)
returns jsonb
language sql
stable
set search_path = public
as $$
  select jsonb_build_object(
    'id', _o.id,
    'slug', _o.slug,
    'name', _o.name,
    'kind', _o.kind,
    'about', _o.about,
    'website', _o.website,
    'city', _o.city,
    'country', _o.country,
    'verified', _o.verified_at is not null,
    'verified_at', _o.verified_at
  )
$$;
revoke all on function public.organisation_public_json(public.organisation_profiles)
  from public, anon, authenticated;

-- An opportunity is public only when it is open, not hidden, before its
-- closing date, and its organisation is published and checked by our team.
create or replace function public.opportunity_is_public(_op public.opportunities)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select _op.status = 'open' and _op.hidden_at is null
    and (_op.apply_by is null or _op.apply_by >= current_date)
    and exists (
      select 1 from public.organisation_profiles o
      where o.id = _op.organisation_id and o.is_published and o.verified_at is not null
    )
$$;
revoke all on function public.opportunity_is_public(public.opportunities)
  from public, anon, authenticated;

create or replace function public.opportunity_public_json(_op public.opportunities)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'id', _op.id,
    'kind', _op.kind,
    'title', _op.title,
    'description', _op.description,
    'eligibility', _op.eligibility,
    'offer', _op.offer,
    'category_slug', c.slug,
    'category_name', c.name,
    'city', _op.city,
    'work_mode', _op.work_mode,
    'apply_by', _op.apply_by,
    'status', _op.status,
    'created_at', _op.created_at,
    'organisation', public.organisation_public_json(o)
  )
  from public.organisation_profiles o
  left join public.talent_categories c on c.id = _op.category_id
  where o.id = _op.organisation_id
$$;
revoke all on function public.opportunity_public_json(public.opportunities)
  from public, anon, authenticated;

create or replace function public.my_organisation_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select id from public.organisation_profiles where owner_user_id = auth.uid()
$$;
revoke all on function public.my_organisation_id() from public, anon, authenticated;

-- 3. Organisation profile ------------------------------------------------------

create or replace function public.save_my_organisation(
  _slug text,
  _name text,
  _kind text,
  _about text,
  _website text,
  _city text,
  _country text,
  _contact_email text,
  _publish boolean,
  _adult_confirmed boolean
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  _uid uuid := auth.uid();
  _clean_slug text := lower(btrim(coalesce(_slug, '')));
  _existing public.organisation_profiles;
  _row public.organisation_profiles;
  _site text := btrim(coalesce(_website, ''));
begin
  if _uid is null then
    raise exception 'Sign in to set up an organisation.' using errcode = 'B0002';
  end if;
  if not coalesce(_adult_confirmed, false) then
    raise exception 'Confirm you are 18 or older and allowed to act for this organisation.'
      using errcode = 'B0001';
  end if;
  if _clean_slug !~ '^[a-z0-9]([a-z0-9-]{1,58}[a-z0-9])$' then
    raise exception 'Use 3 to 60 lowercase letters, numbers or dashes for the link.'
      using errcode = 'B0001';
  end if;
  if char_length(btrim(coalesce(_name, ''))) < 2 then
    raise exception 'Enter the organisation name.' using errcode = 'B0001';
  end if;
  if coalesce(_kind, '') not in
    ('sponsor', 'brand', 'ngo', 'government', 'school', 'festival', 'company', 'other') then
    raise exception 'Choose what kind of organisation this is.' using errcode = 'B0001';
  end if;
  if _site <> '' and _site !~* '^https?://[^\s/]+\.[^\s]+$' then
    raise exception 'Enter the website as a full link starting with https://' using errcode = 'B0001';
  end if;
  if btrim(coalesce(_contact_email, '')) <> ''
     and btrim(_contact_email) !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'Enter a valid contact email, or leave it empty.' using errcode = 'B0001';
  end if;
  if exists (select 1 from public.organisation_profiles
             where slug = _clean_slug and owner_user_id <> _uid)
     or exists (select 1 from public.talent_profiles where slug = _clean_slug) then
    raise exception 'That link is taken. Try another.' using errcode = 'B0001';
  end if;

  select * into _existing from public.organisation_profiles where owner_user_id = _uid for update;
  if not found then
    insert into public.organisation_profiles (
      owner_user_id, slug, name, kind, about, website, city, country, contact_email,
      is_published, adult_confirmed_at
    ) values (
      _uid, _clean_slug, btrim(_name), _kind, left(btrim(coalesce(_about, '')), 2000), _site,
      left(btrim(coalesce(_city, '')), 80),
      coalesce(nullif(left(btrim(coalesce(_country, '')), 60), ''), 'Zimbabwe'),
      left(btrim(coalesce(_contact_email, '')), 200), coalesce(_publish, false), now()
    ) returning * into _row;
  else
    update public.organisation_profiles
    set slug = _clean_slug, name = btrim(_name), kind = _kind,
        about = left(btrim(coalesce(_about, '')), 2000), website = _site,
        city = left(btrim(coalesce(_city, '')), 80),
        country = coalesce(nullif(left(btrim(coalesce(_country, '')), 60), ''), 'Zimbabwe'),
        contact_email = left(btrim(coalesce(_contact_email, '')), 200),
        is_published = coalesce(_publish, false),
        -- A name change means our team checks the organisation again.
        verified_at = case when btrim(_name) <> _existing.name then null else verified_at end,
        verified_by = case when btrim(_name) <> _existing.name then null else verified_by end
    where id = _existing.id
    returning * into _row;
  end if;
  return public.organisation_public_json(_row) || jsonb_build_object(
    'is_published', _row.is_published, 'contact_email', _row.contact_email
  );
end;
$$;

create or replace function public.get_my_organisation()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select public.organisation_public_json(o) || jsonb_build_object(
    'is_published', o.is_published, 'contact_email', o.contact_email
  )
  from public.organisation_profiles o
  where o.owner_user_id = auth.uid()
$$;

create or replace function public.get_public_organisation(_slug text)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select public.organisation_public_json(o) || jsonb_build_object(
    'opportunities', coalesce((
      select jsonb_agg(public.opportunity_public_json(op) order by op.created_at desc)
      from public.opportunities op
      where op.organisation_id = o.id and public.opportunity_is_public(op)
    ), '[]'::jsonb)
  )
  from public.organisation_profiles o
  where o.slug = lower(btrim(coalesce(_slug, ''))) and o.is_published
$$;

-- 4. Opportunities -------------------------------------------------------------

create or replace function public.save_opportunity(
  _opportunity_id uuid,
  _kind text,
  _title text,
  _description text,
  _eligibility text,
  _offer text,
  _category_slug text,
  _city text,
  _work_mode text,
  _apply_by date,
  _free_to_apply boolean
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  _org uuid := public.my_organisation_id();
  _category uuid;
  _existing public.opportunities;
  _id uuid;
begin
  if auth.uid() is null or _org is null then
    raise exception 'Set up your organisation profile first.' using errcode = 'B0002';
  end if;
  if not coalesce(_free_to_apply, false) then
    raise exception 'Confirm that applying is free and that you will not ask talent for money.'
      using errcode = 'B0001';
  end if;
  if coalesce(_kind, '') not in
    ('sponsorship', 'grant', 'competition', 'residency', 'brand_deal', 'commission', 'other') then
    raise exception 'Choose the kind of opportunity.' using errcode = 'B0001';
  end if;
  if char_length(btrim(coalesce(_title, ''))) < 5 then
    raise exception 'Give the opportunity a short title.' using errcode = 'B0001';
  end if;
  if char_length(btrim(coalesce(_description, ''))) < 30 then
    raise exception 'Describe the opportunity in a few sentences.' using errcode = 'B0001';
  end if;
  if coalesce(_work_mode, '') not in ('in_person', 'remote', 'both') then
    raise exception 'Choose where it happens.' using errcode = 'B0001';
  end if;
  if _apply_by is not null and _apply_by < current_date then
    raise exception 'Pick a closing date that is today or later.' using errcode = 'B0001';
  end if;
  if nullif(btrim(coalesce(_category_slug, '')), '') is not null then
    select id into _category from public.talent_categories
    where slug = btrim(_category_slug) and is_active;
    if _category is null then
      raise exception 'Choose a category from the list.' using errcode = 'B0001';
    end if;
  end if;

  if _opportunity_id is null then
    if (select count(*) from public.opportunities
        where organisation_id = _org and created_at > now() - interval '1 day') >= 10 then
      raise exception 'You have posted many opportunities today. Try again tomorrow.'
        using errcode = 'B0001';
    end if;
    insert into public.opportunities (
      organisation_id, kind, title, description, eligibility, offer, category_id, city,
      work_mode, apply_by, free_to_apply_confirmed_at
    ) values (
      _org, _kind, btrim(_title), btrim(_description),
      left(btrim(coalesce(_eligibility, '')), 1500), left(btrim(coalesce(_offer, '')), 300),
      _category, left(btrim(coalesce(_city, '')), 80), _work_mode, _apply_by, now()
    ) returning id into _id;
    return _id;
  end if;

  select * into _existing from public.opportunities where id = _opportunity_id for update;
  if not found or _existing.organisation_id <> _org then
    raise exception 'You do not have access to this opportunity.' using errcode = 'B0002';
  end if;
  if _existing.status <> 'open' then
    raise exception 'Only open opportunities can be edited.' using errcode = 'B0001';
  end if;
  update public.opportunities
  set kind = _kind, title = btrim(_title), description = btrim(_description),
      eligibility = left(btrim(coalesce(_eligibility, '')), 1500),
      offer = left(btrim(coalesce(_offer, '')), 300), category_id = _category,
      city = left(btrim(coalesce(_city, '')), 80), work_mode = _work_mode,
      apply_by = _apply_by, free_to_apply_confirmed_at = now()
  where id = _opportunity_id;
  return _opportunity_id;
end;
$$;

create or replace function public.set_opportunity_status(_opportunity_id uuid, _status text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  _row public.opportunities;
begin
  select * into _row from public.opportunities where id = _opportunity_id for update;
  if not found or _row.organisation_id is distinct from public.my_organisation_id() then
    raise exception 'You do not have access to this opportunity.' using errcode = 'B0002';
  end if;
  if _row.status = _status then
    return;
  end if;
  if not (
    (_status in ('closed', 'cancelled') and _row.status = 'open')
    or (_status = 'open' and _row.status = 'closed')
    or (_status = 'awarded' and _row.status in ('open', 'closed'))
  ) then
    raise exception 'That change is not available for this opportunity.' using errcode = 'B0001';
  end if;
  update public.opportunities set status = _status where id = _opportunity_id;
end;
$$;

create or replace function public.list_public_opportunities(
  _query text default null,
  _kind text default null,
  _category_slug text default null,
  _limit int default 24,
  _offset int default 0
) returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with matches as (
    select op.*
    from public.opportunities op
    join public.organisation_profiles o on o.id = op.organisation_id
    left join public.talent_categories c on c.id = op.category_id
    left join public.talent_categories parent on parent.id = c.parent_id
    where public.opportunity_is_public(op)
      and (nullif(btrim(coalesce(_kind, '')), '') is null or op.kind = btrim(_kind))
      and (nullif(btrim(coalesce(_category_slug, '')), '') is null
           or c.slug = btrim(_category_slug) or parent.slug = btrim(_category_slug))
      and (nullif(btrim(coalesce(_query, '')), '') is null
           or op.title ilike '%' || btrim(_query) || '%'
           or op.description ilike '%' || btrim(_query) || '%'
           or o.name ilike '%' || btrim(_query) || '%')
  )
  select jsonb_build_object(
    'total', (select count(*) from matches),
    'opportunities', coalesce((
      select jsonb_agg(public.opportunity_public_json(m) order by m.created_at desc)
      from (
        select * from matches order by created_at desc
        limit least(greatest(coalesce(_limit, 24), 1), 50)
        offset greatest(coalesce(_offset, 0), 0)
      ) m
    ), '[]'::jsonb)
  )
$$;

create or replace function public.get_public_opportunity(_opportunity_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  _row public.opportunities;
  _owner boolean;
  _mine jsonb;
begin
  select * into _row from public.opportunities where id = _opportunity_id;
  if not found then
    return null;
  end if;
  _owner := auth.uid() is not null and _row.organisation_id = public.my_organisation_id();
  if not _owner and (
    _row.hidden_at is not null or _row.status = 'cancelled'
    or not exists (select 1 from public.organisation_profiles o
                   where o.id = _row.organisation_id and o.is_published
                     and o.verified_at is not null)
  ) then
    return null;
  end if;
  if auth.uid() is not null then
    select jsonb_agg(jsonb_build_object(
      'business_id', a.business_id, 'status', a.status, 'application_id', a.id
    )) into _mine
    from public.opportunity_applications a
    where a.opportunity_id = _row.id and public.is_business_member(a.business_id);
  end if;
  return public.opportunity_public_json(_row) || jsonb_build_object(
    'accepting', public.opportunity_is_public(_row),
    'is_owner', _owner,
    'my_applications', coalesce(_mine, '[]'::jsonb)
  );
end;
$$;

-- 5. Applications ----------------------------------------------------------------

create or replace function public.apply_to_opportunity(
  _opportunity_id uuid,
  _business_id uuid,
  _pitch text
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  _uid uuid := auth.uid();
  _op public.opportunities;
  _org public.organisation_profiles;
  _application uuid;
  _conversation uuid;
begin
  if _uid is null then
    raise exception 'Sign in to apply.' using errcode = 'B0002';
  end if;
  if not public.has_permission(_business_id, 'business.settings') then
    raise exception 'Only the profile owner or a manager can apply.' using errcode = 'B0002';
  end if;
  if not exists (select 1 from public.talent_profiles
                 where business_id = _business_id and is_published) then
    raise exception 'Publish your talent profile before you apply.' using errcode = 'B0001';
  end if;
  select * into _op from public.opportunities where id = _opportunity_id for update;
  if not found or not public.opportunity_is_public(_op) then
    raise exception 'This opportunity is not taking applications.' using errcode = 'B0001';
  end if;
  select * into _org from public.organisation_profiles where id = _op.organisation_id;
  if _org.owner_user_id = _uid then
    raise exception 'You cannot apply to your own opportunity.' using errcode = 'B0001';
  end if;
  if char_length(btrim(coalesce(_pitch, ''))) < 30 then
    raise exception 'Write a few sentences about why you are a good fit.' using errcode = 'B0001';
  end if;
  if (select count(*) from public.opportunity_applications
      where business_id = _business_id and created_at > now() - interval '1 day') >= 20 then
    raise exception 'You have sent many applications today. Try again tomorrow.'
      using errcode = 'B0001';
  end if;

  insert into public.opportunity_applications (opportunity_id, business_id, submitted_by, pitch)
  values (_opportunity_id, _business_id, _uid, btrim(_pitch))
  on conflict (opportunity_id, business_id) do update
    set pitch = excluded.pitch, submitted_by = excluded.submitted_by, status = 'submitted'
    where public.opportunity_applications.status in ('submitted', 'withdrawn')
  returning id into _application;
  if _application is null then
    raise exception 'The organisation has already answered your application.'
      using errcode = 'B0001';
  end if;

  insert into public.conversations (
    business_id, customer_user_id, customer_name, subject_kind, subject_id, subject_label,
    business_read_at
  ) values (
    _business_id, _org.owner_user_id, _org.name, 'application', _application,
    left('Application: ' || _op.title, 120), now()
  )
  on conflict (subject_kind, subject_id) do update set last_message_at = now()
  returning id into _conversation;
  insert into public.conversation_messages (conversation_id, sender_user_id, sender_side, body)
  values (_conversation, _uid, 'business', left(btrim(_pitch), 2000));
  return jsonb_build_object('application_id', _application, 'conversation_id', _conversation);
end;
$$;

create or replace function public.withdraw_application(_application_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  _row public.opportunity_applications;
begin
  select * into _row from public.opportunity_applications where id = _application_id for update;
  if not found or not public.has_permission(_row.business_id, 'business.settings') then
    raise exception 'You do not have access to this application.' using errcode = 'B0002';
  end if;
  if _row.status = 'withdrawn' then
    return;
  end if;
  if _row.status not in ('submitted', 'shortlisted') then
    raise exception 'This application already has an answer.' using errcode = 'B0001';
  end if;
  update public.opportunity_applications set status = 'withdrawn' where id = _application_id;
end;
$$;

create or replace function public.set_application_status(_application_id uuid, _status text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  _row public.opportunity_applications;
  _op public.opportunities;
  _conversation uuid;
begin
  select * into _row from public.opportunity_applications where id = _application_id for update;
  if not found then
    raise exception 'You do not have access to this application.' using errcode = 'B0002';
  end if;
  select * into _op from public.opportunities where id = _row.opportunity_id;
  if auth.uid() is null or _op.organisation_id is distinct from public.my_organisation_id() then
    raise exception 'You do not have access to this application.' using errcode = 'B0002';
  end if;
  if _row.status = _status then
    return;
  end if;
  if _status not in ('shortlisted', 'declined', 'selected') then
    raise exception 'Choose shortlist, decline or select.' using errcode = 'B0001';
  end if;
  if _row.status not in ('submitted', 'shortlisted') then
    raise exception 'This application can no longer be changed.' using errcode = 'B0001';
  end if;
  if _op.status = 'cancelled' or _op.hidden_at is not null then
    raise exception 'This opportunity is no longer active.' using errcode = 'B0001';
  end if;
  update public.opportunity_applications set status = _status where id = _application_id;
  select id into _conversation from public.conversations
  where subject_kind = 'application' and subject_id = _application_id;
  if _conversation is not null then
    insert into public.conversation_messages (conversation_id, sender_user_id, sender_side, body)
    values (
      _conversation, null, 'system',
      case _status
        when 'shortlisted' then 'Your application was shortlisted.'
        when 'declined' then 'Your application was not chosen this time.'
        else 'You were selected. Agree the next steps directly with the organisation.'
      end
    );
    update public.conversations set last_message_at = now() where id = _conversation;
    perform public.notify_talent(
      _row.business_id, 'opportunity_application',
      case _status
        when 'shortlisted' then 'Application shortlisted'
        when 'declined' then 'Application not chosen'
        else 'You were selected'
      end,
      _op.title, _conversation
    );
  end if;
end;
$$;

-- The organisation invites a published talent to apply.
create or replace function public.invite_talent_to_opportunity(
  _opportunity_id uuid,
  _talent_slug text,
  _note text
) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  _op public.opportunities;
  _business uuid;
  _invite uuid;
begin
  select * into _op from public.opportunities where id = _opportunity_id;
  if not found or auth.uid() is null
     or _op.organisation_id is distinct from public.my_organisation_id() then
    raise exception 'You do not have access to this opportunity.' using errcode = 'B0002';
  end if;
  if not public.opportunity_is_public(_op) then
    raise exception 'Invites open once our team has checked your organisation and the opportunity is open.'
      using errcode = 'B0001';
  end if;
  select business_id into _business from public.talent_profiles
  where slug = lower(btrim(coalesce(_talent_slug, ''))) and is_published;
  if _business is null then
    raise exception 'That talent profile is not available.' using errcode = 'B0001';
  end if;
  if (select count(*) from public.opportunity_invites i
      join public.opportunities o2 on o2.id = i.opportunity_id
      where o2.organisation_id = _op.organisation_id
        and i.created_at > now() - interval '1 day') >= 30 then
    raise exception 'You have sent many invites today. Try again tomorrow.' using errcode = 'B0001';
  end if;
  insert into public.opportunity_invites (opportunity_id, business_id, note)
  values (_opportunity_id, _business, left(btrim(coalesce(_note, '')), 500))
  on conflict (opportunity_id, business_id) do nothing
  returning id into _invite;
  if _invite is null then
    return;
  end if;
  insert into public.notifications (
    business_id, type, title, message, severity, link, entity_type, entity_id
  ) values (
    _business, 'opportunity_invite', 'Invited to apply',
    left(_op.title || coalesce(nullif(': ' || btrim(coalesce(_note, '')), ': '), ''), 300),
    'info', '/opportunities/' || _op.id::text, 'opportunity', _op.id
  );
end;
$$;

-- 6. Lists for each side -----------------------------------------------------------

create or replace function public.list_my_opportunities()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((
    select jsonb_agg(
      public.opportunity_public_json(op) || jsonb_build_object(
        'hidden', op.hidden_at is not null,
        'invites', (select count(*) from public.opportunity_invites i where i.opportunity_id = op.id),
        'applications', coalesce((
          select jsonb_agg(jsonb_build_object(
            'id', a.id,
            'status', a.status,
            'pitch', a.pitch,
            'created_at', a.created_at,
            'talent_name', coalesce(tp.display_name, b.name),
            'talent_slug', case when tp.is_published then tp.slug end,
            'conversation_id', c.id
          ) order by a.created_at)
          from public.opportunity_applications a
          join public.businesses b on b.id = a.business_id
          left join public.talent_profiles tp on tp.business_id = a.business_id
          left join public.conversations c
            on c.subject_kind = 'application' and c.subject_id = a.id
          where a.opportunity_id = op.id and a.status <> 'withdrawn'
        ), '[]'::jsonb)
      ) order by op.created_at desc)
    from public.opportunities op
    where op.organisation_id = public.my_organisation_id()
  ), '[]'::jsonb)
  where auth.uid() is not null
$$;

create or replace function public.list_my_applications(_business_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if auth.uid() is null or not public.is_business_member(_business_id) then
    raise exception 'You do not have access to these applications.' using errcode = 'B0002';
  end if;
  return jsonb_build_object(
    'applications', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', a.id,
        'status', a.status,
        'created_at', a.created_at,
        'opportunity_id', op.id,
        'opportunity_title', op.title,
        'opportunity_status', op.status,
        'organisation_name', o.name,
        'conversation_id', c.id
      ) order by a.created_at desc)
      from public.opportunity_applications a
      join public.opportunities op on op.id = a.opportunity_id
      join public.organisation_profiles o on o.id = op.organisation_id
      left join public.conversations c on c.subject_kind = 'application' and c.subject_id = a.id
      where a.business_id = _business_id
    ), '[]'::jsonb),
    'invites', coalesce((
      select jsonb_agg(jsonb_build_object(
        'opportunity_id', op.id,
        'opportunity_title', op.title,
        'organisation_name', o.name,
        'note', i.note,
        'created_at', i.created_at,
        'accepting', public.opportunity_is_public(op)
      ) order by i.created_at desc)
      from public.opportunity_invites i
      join public.opportunities op on op.id = i.opportunity_id
      join public.organisation_profiles o on o.id = op.organisation_id
      where i.business_id = _business_id
        and not exists (select 1 from public.opportunity_applications a
                        where a.opportunity_id = op.id and a.business_id = _business_id)
    ), '[]'::jsonb)
  );
end;
$$;

-- 7. Reports and admin --------------------------------------------------------------

create or replace function public.report_content(
  _target_kind text,
  _target_id uuid,
  _reason text,
  _detail text
) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  _business uuid;
  _found boolean := false;
begin
  if auth.uid() is null then
    raise exception 'Sign in to report something.' using errcode = 'B0002';
  end if;
  if _reason is null or _reason not in
    ('spam', 'scam', 'abuse', 'inappropriate', 'impersonation', 'other') then
    raise exception 'Choose a reason.' using errcode = 'B0001';
  end if;
  if _target_kind = 'profile' then
    select business_id into _business from public.talent_profiles
    where business_id = _target_id and is_published;
    _found := _business is not null;
  elsif _target_kind = 'conversation' then
    if public.conversation_side(_target_id) is null then
      raise exception 'Conversation not found.' using errcode = 'B0002';
    end if;
    select business_id into _business from public.conversations where id = _target_id;
    _found := _business is not null;
  elsif _target_kind = 'project' then
    _found := exists (
      select 1 from public.talent_projects where id = _target_id and hidden_at is null
    );
  elsif _target_kind = 'organisation' then
    _found := exists (
      select 1 from public.organisation_profiles where id = _target_id and is_published
    );
  elsif _target_kind = 'opportunity' then
    _found := exists (
      select 1 from public.opportunities where id = _target_id and hidden_at is null
    );
  else
    raise exception 'That cannot be reported.' using errcode = 'B0001';
  end if;
  if not _found then
    raise exception 'That is not available.' using errcode = 'B0001';
  end if;
  if (select count(*) from public.content_reports
      where reporter_user_id = auth.uid() and created_at > now() - interval '1 day') >= 10 then
    raise exception 'You have sent many reports today. Our team is reviewing them.'
      using errcode = 'B0001';
  end if;
  insert into public.content_reports (
    reporter_user_id, target_kind, target_id, business_id, reason, detail
  ) values (
    auth.uid(), _target_kind, _target_id, _business, _reason,
    left(btrim(coalesce(_detail, '')), 1000)
  )
  on conflict (reporter_user_id, target_kind, target_id) do update
    set reason = excluded.reason, detail = excluded.detail, status = 'open';
end;
$$;

create or replace function public.admin_list_organisations(_only_unverified boolean default true)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(
    public.organisation_public_json(o) || jsonb_build_object(
      'is_published', o.is_published,
      'contact_email', o.contact_email,
      'verification_note', o.verification_note,
      'created_at', o.created_at,
      'opportunity_count', (select count(*) from public.opportunities op where op.organisation_id = o.id)
    ) order by o.created_at desc
  ), '[]'::jsonb)
  from (
    select * from public.organisation_profiles
    where not coalesce(_only_unverified, true) or verified_at is null
    order by created_at desc limit 200
  ) o
$$;

create or replace function public.admin_set_organisation_verified(
  _organisation_id uuid,
  _verified boolean,
  _note text,
  _actor_user_id uuid
) returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.organisation_profiles
  set verified_at = case when _verified then now() end,
      verified_by = case when _verified then _actor_user_id end,
      verification_note = nullif(left(btrim(coalesce(_note, '')), 500), '')
  where id = _organisation_id;
  if not found then
    raise exception 'Organisation not found.' using errcode = 'B0001';
  end if;
end;
$$;

create or replace function public.admin_set_opportunity_hidden(
  _opportunity_id uuid,
  _hidden boolean,
  _reason text
) returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.opportunities
  set hidden_at = case when _hidden then coalesce(hidden_at, now()) end,
      hidden_reason = case when _hidden then nullif(left(btrim(coalesce(_reason, '')), 500), '') end
  where id = _opportunity_id;
  if not found then
    raise exception 'Opportunity not found.' using errcode = 'B0001';
  end if;
end;
$$;

-- 8. Grants -----------------------------------------------------------------------

revoke all on function public.save_my_organisation(
  text, text, text, text, text, text, text, text, boolean, boolean
) from public, anon;
grant execute on function public.save_my_organisation(
  text, text, text, text, text, text, text, text, boolean, boolean
) to authenticated;
revoke all on function public.get_my_organisation() from public, anon;
grant execute on function public.get_my_organisation() to authenticated;
revoke all on function public.get_public_organisation(text) from public;
grant execute on function public.get_public_organisation(text) to anon, authenticated;
revoke all on function public.save_opportunity(
  uuid, text, text, text, text, text, text, text, text, date, boolean
) from public, anon;
grant execute on function public.save_opportunity(
  uuid, text, text, text, text, text, text, text, text, date, boolean
) to authenticated;
revoke all on function public.set_opportunity_status(uuid, text) from public, anon;
grant execute on function public.set_opportunity_status(uuid, text) to authenticated;
revoke all on function public.list_public_opportunities(text, text, text, int, int) from public;
grant execute on function public.list_public_opportunities(text, text, text, int, int)
  to anon, authenticated;
revoke all on function public.get_public_opportunity(uuid) from public;
grant execute on function public.get_public_opportunity(uuid) to anon, authenticated;
revoke all on function public.apply_to_opportunity(uuid, uuid, text) from public, anon;
grant execute on function public.apply_to_opportunity(uuid, uuid, text) to authenticated;
revoke all on function public.withdraw_application(uuid) from public, anon;
grant execute on function public.withdraw_application(uuid) to authenticated;
revoke all on function public.set_application_status(uuid, text) from public, anon;
grant execute on function public.set_application_status(uuid, text) to authenticated;
revoke all on function public.invite_talent_to_opportunity(uuid, text, text) from public, anon;
grant execute on function public.invite_talent_to_opportunity(uuid, text, text) to authenticated;
revoke all on function public.list_my_opportunities() from public, anon;
grant execute on function public.list_my_opportunities() to authenticated;
revoke all on function public.list_my_applications(uuid) from public, anon;
grant execute on function public.list_my_applications(uuid) to authenticated;
revoke all on function public.report_content(text, uuid, text, text) from public, anon;
grant execute on function public.report_content(text, uuid, text, text) to authenticated;
revoke all on function public.admin_list_organisations(boolean) from public, anon, authenticated;
grant execute on function public.admin_list_organisations(boolean) to service_role;
revoke all on function public.admin_set_organisation_verified(uuid, boolean, text, uuid)
  from public, anon, authenticated;
grant execute on function public.admin_set_organisation_verified(uuid, boolean, text, uuid)
  to service_role;
revoke all on function public.admin_set_opportunity_hidden(uuid, boolean, text)
  from public, anon, authenticated;
grant execute on function public.admin_set_opportunity_hidden(uuid, boolean, text) to service_role;
