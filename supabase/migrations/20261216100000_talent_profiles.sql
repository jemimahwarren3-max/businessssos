-- Phase 1: talent profiles.
-- A talent is a Kwetuu business. These tables add the public profile that sits
-- on top of it: who they are, what they do, their work and what has been checked.
-- Writes go through security definer functions that check business permissions.
-- Public reads see published profiles only.

create table if not exists public.talent_profiles (
  business_id uuid primary key references public.businesses(id) on delete cascade,
  slug text not null unique
    check (slug ~ '^[a-z0-9]([a-z0-9-]{1,58}[a-z0-9])$'),
  display_name text not null check (char_length(btrim(display_name)) between 2 and 80),
  headline text not null default '' check (char_length(headline) <= 120),
  bio text not null default '' check (char_length(bio) <= 2000),
  city text not null default '' check (char_length(city) <= 80),
  country text not null default 'Zimbabwe' check (char_length(country) between 2 and 60),
  service_area text not null default '' check (char_length(service_area) <= 160),
  work_mode text not null default 'both' check (work_mode in ('in_person', 'remote', 'both')),
  years_experience smallint check (years_experience between 0 and 80),
  languages text[] not null default '{}' check (cardinality(languages) <= 10),
  availability text not null default 'available'
    check (availability in ('available', 'busy', 'unavailable')),
  social_links jsonb not null default '{}'::jsonb check (jsonb_typeof(social_links) = 'object'),
  avatar_url text check (avatar_url is null or char_length(avatar_url) <= 600),
  cover_url text check (cover_url is null or char_length(cover_url) <= 600),
  primary_category_id uuid references public.talent_categories(id) on delete set null,
  adult_confirmed_at timestamptz,
  is_published boolean not null default false,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint talent_profiles_publish_needs_adult
    check (not is_published or adult_confirmed_at is not null)
);

create index if not exists talent_profiles_published_idx
  on public.talent_profiles (is_published, published_at desc);
create index if not exists talent_profiles_city_idx on public.talent_profiles (lower(city));

create table if not exists public.talent_profile_categories (
  business_id uuid not null references public.talent_profiles(business_id) on delete cascade,
  category_id uuid not null references public.talent_categories(id) on delete restrict,
  created_at timestamptz not null default now(),
  primary key (business_id, category_id)
);
create index if not exists talent_profile_categories_category_idx
  on public.talent_profile_categories (category_id);

create table if not exists public.talent_skills (
  business_id uuid not null references public.talent_profiles(business_id) on delete cascade,
  skill text not null check (char_length(btrim(skill)) between 2 and 40),
  created_at timestamptz not null default now(),
  primary key (business_id, skill)
);
create index if not exists talent_skills_skill_idx on public.talent_skills (lower(skill));

create table if not exists public.portfolio_items (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.talent_profiles(business_id) on delete cascade,
  kind text not null check (kind in ('image', 'video', 'document', 'project')),
  title text not null check (char_length(btrim(title)) between 2 and 100),
  description text not null default '' check (char_length(description) <= 600),
  media_url text check (media_url is null or char_length(media_url) <= 600),
  link_url text check (link_url is null or (char_length(link_url) <= 600 and link_url ~ '^https://')),
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint portfolio_items_has_content check (media_url is not null or link_url is not null)
);
create index if not exists portfolio_items_business_idx
  on public.portfolio_items (business_id, sort_order, created_at);

create table if not exists public.talent_achievements (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.talent_profiles(business_id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 2 and 120),
  issuer text not null default '' check (char_length(issuer) <= 120),
  year smallint check (year between 1950 and 2100),
  description text not null default '' check (char_length(description) <= 400),
  created_at timestamptz not null default now()
);
create index if not exists talent_achievements_business_idx
  on public.talent_achievements (business_id, year desc nulls last);

-- One row per check. A badge shows only while a verified row exists.
create table if not exists public.talent_verifications (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.talent_profiles(business_id) on delete cascade,
  kind text not null
    check (kind in ('identity', 'education', 'credentials', 'portfolio', 'business', 'references')),
  note text not null default '' check (char_length(note) <= 400),
  verified_by uuid references auth.users(id) on delete set null,
  verified_at timestamptz not null default now(),
  revoked_at timestamptz,
  revoked_by uuid references auth.users(id) on delete set null
);
create unique index if not exists talent_verifications_active_uidx
  on public.talent_verifications (business_id, kind) where revoked_at is null;

alter table public.talent_profiles enable row level security;
alter table public.talent_profile_categories enable row level security;
alter table public.talent_skills enable row level security;
alter table public.portfolio_items enable row level security;
alter table public.talent_achievements enable row level security;
alter table public.talent_verifications enable row level security;

create or replace function public.talent_profile_visible(_business_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.talent_profiles p
    where p.business_id = _business_id and p.is_published
  ) or (auth.uid() is not null and public.is_business_member(_business_id));
$$;
revoke all on function public.talent_profile_visible(uuid) from public;
grant execute on function public.talent_profile_visible(uuid) to anon, authenticated, service_role;

drop policy if exists "talent profiles readable when published or member" on public.talent_profiles;
create policy "talent profiles readable when published or member"
  on public.talent_profiles for select to anon, authenticated
  using (is_published or (auth.uid() is not null and public.is_business_member(business_id)));

drop policy if exists "talent categories links follow profile" on public.talent_profile_categories;
create policy "talent categories links follow profile"
  on public.talent_profile_categories for select to anon, authenticated
  using (public.talent_profile_visible(business_id));

drop policy if exists "talent skills follow profile" on public.talent_skills;
create policy "talent skills follow profile"
  on public.talent_skills for select to anon, authenticated
  using (public.talent_profile_visible(business_id));

drop policy if exists "portfolio follows profile" on public.portfolio_items;
create policy "portfolio follows profile"
  on public.portfolio_items for select to anon, authenticated
  using (public.talent_profile_visible(business_id));

drop policy if exists "achievements follow profile" on public.talent_achievements;
create policy "achievements follow profile"
  on public.talent_achievements for select to anon, authenticated
  using (public.talent_profile_visible(business_id));

drop policy if exists "active verifications follow profile" on public.talent_verifications;
create policy "active verifications follow profile"
  on public.talent_verifications for select to anon, authenticated
  using (revoked_at is null and public.talent_profile_visible(business_id));

revoke all on public.talent_profiles, public.talent_profile_categories, public.talent_skills,
  public.portfolio_items, public.talent_achievements, public.talent_verifications
  from anon, authenticated;
grant select on public.talent_profiles, public.talent_profile_categories, public.talent_skills,
  public.portfolio_items, public.talent_achievements, public.talent_verifications
  to anon, authenticated;

-- Profile, categories and skills saved together.
create or replace function public.save_talent_profile(
  _business_id uuid,
  _profile jsonb,
  _category_slugs text[],
  _skills text[]
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  _slug text := lower(btrim(coalesce(_profile->>'slug', '')));
  _publish boolean := coalesce((_profile->>'is_published')::boolean, false);
  _adult boolean := coalesce((_profile->>'adult_confirmed')::boolean, false);
  _clean_skills text[];
  _cats uuid[];
  _primary uuid;
  _adult_at timestamptz;
begin
  if auth.uid() is null or not public.has_permission(_business_id, 'business.settings') then
    raise exception 'You do not have permission to edit this profile.' using errcode = 'B0002';
  end if;
  if cardinality(coalesce(_category_slugs, '{}')) > 5 then
    raise exception 'Choose up to 5 categories.' using errcode = 'B0001';
  end if;
  select coalesce(array_agg(t.id order by s.ord), '{}') into _cats
  from unnest(coalesce(_category_slugs, '{}')) with ordinality s(slug, ord)
  join public.talent_categories t on t.slug = s.slug and t.is_active;
  if cardinality(_cats) <> cardinality(coalesce(_category_slugs, '{}')) then
    raise exception 'One of the categories is no longer available.' using errcode = 'B0001';
  end if;
  select coalesce(array_agg(distinct s), '{}') into _clean_skills
  from (
    select btrim(x) as s from unnest(coalesce(_skills, '{}')) x
    where char_length(btrim(x)) between 2 and 40
  ) q;
  if cardinality(_clean_skills) > 20 then
    raise exception 'Add up to 20 skills.' using errcode = 'B0001';
  end if;
  if exists (
    select 1 from public.talent_profiles
    where slug = _slug and business_id <> _business_id
  ) then
    raise exception 'That profile link is already taken. Try another.' using errcode = 'B0001';
  end if;
  _primary := case when cardinality(_cats) > 0 then _cats[1] else null end;
  select adult_confirmed_at into _adult_at
  from public.talent_profiles where business_id = _business_id;
  if _adult_at is null and _adult then
    _adult_at := now();
  end if;
  if _publish and _adult_at is null then
    raise exception 'Confirm you are 18 or older before you publish your profile.' using errcode = 'B0001';
  end if;
  if _slug !~ '^[a-z0-9]([a-z0-9-]{1,58}[a-z0-9])$' then
    raise exception 'Use 3 to 60 lowercase letters, numbers or dashes for your profile link.' using errcode = 'B0001';
  end if;
  if char_length(btrim(coalesce(_profile->>'display_name', ''))) < 2 then
    raise exception 'Enter the name people know you by.' using errcode = 'B0001';
  end if;

  insert into public.talent_profiles as p (
    business_id, slug, display_name, headline, bio, city, country, service_area, work_mode,
    years_experience, languages, availability, social_links, avatar_url, cover_url,
    primary_category_id, adult_confirmed_at, is_published, published_at
  ) values (
    _business_id,
    _slug,
    btrim(coalesce(_profile->>'display_name', '')),
    btrim(coalesce(_profile->>'headline', '')),
    btrim(coalesce(_profile->>'bio', '')),
    btrim(coalesce(_profile->>'city', '')),
    coalesce(nullif(btrim(_profile->>'country'), ''), 'Zimbabwe'),
    btrim(coalesce(_profile->>'service_area', '')),
    coalesce(nullif(_profile->>'work_mode', ''), 'both'),
    nullif(_profile->>'years_experience', '')::smallint,
    coalesce(array(select jsonb_array_elements_text(_profile->'languages')), '{}'),
    coalesce(nullif(_profile->>'availability', ''), 'available'),
    coalesce(_profile->'social_links', '{}'::jsonb),
    nullif(_profile->>'avatar_url', ''),
    nullif(_profile->>'cover_url', ''),
    _primary,
    _adult_at,
    _publish,
    case when _publish then now() else null end
  )
  on conflict (business_id) do update set
    slug = excluded.slug,
    display_name = excluded.display_name,
    headline = excluded.headline,
    bio = excluded.bio,
    city = excluded.city,
    country = excluded.country,
    service_area = excluded.service_area,
    work_mode = excluded.work_mode,
    years_experience = excluded.years_experience,
    languages = excluded.languages,
    availability = excluded.availability,
    social_links = excluded.social_links,
    avatar_url = excluded.avatar_url,
    cover_url = excluded.cover_url,
    primary_category_id = excluded.primary_category_id,
    adult_confirmed_at = excluded.adult_confirmed_at,
    is_published = excluded.is_published,
    published_at = case
      when excluded.is_published and not p.is_published then now()
      when excluded.is_published then p.published_at
      else null
    end,
    updated_at = now();

  delete from public.talent_profile_categories
  where business_id = _business_id and category_id <> all (_cats);
  insert into public.talent_profile_categories (business_id, category_id)
  select _business_id, c from unnest(_cats) c
  on conflict do nothing;

  delete from public.talent_skills
  where business_id = _business_id and skill <> all (_clean_skills);
  insert into public.talent_skills (business_id, skill)
  select _business_id, s from unnest(_clean_skills) s
  on conflict do nothing;

  return public.get_my_talent_profile(_business_id);
end;
$$;

create or replace function public.talent_profile_json(_business_id uuid, _include_private boolean)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select case when p.business_id is null then null else jsonb_build_object(
    'business_id', p.business_id,
    'slug', p.slug,
    'display_name', p.display_name,
    'headline', p.headline,
    'bio', p.bio,
    'city', p.city,
    'country', p.country,
    'service_area', p.service_area,
    'work_mode', p.work_mode,
    'years_experience', p.years_experience,
    'languages', to_jsonb(p.languages),
    'availability', p.availability,
    'social_links', p.social_links,
    'avatar_url', p.avatar_url,
    'cover_url', p.cover_url,
    'is_published', p.is_published,
    'published_at', p.published_at,
    'adult_confirmed', p.adult_confirmed_at is not null,
    'categories', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', c.id, 'slug', c.slug, 'name', c.name,
        'parent_slug', parent.slug, 'parent_name', parent.name
      ) order by (c.id = p.primary_category_id) desc, c.sort_order)
      from public.talent_profile_categories pc
      join public.talent_categories c on c.id = pc.category_id
      left join public.talent_categories parent on parent.id = c.parent_id
      where pc.business_id = p.business_id
    ), '[]'::jsonb),
    'skills', coalesce((
      select jsonb_agg(s.skill order by s.skill)
      from public.talent_skills s where s.business_id = p.business_id
    ), '[]'::jsonb),
    'portfolio', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', i.id, 'kind', i.kind, 'title', i.title, 'description', i.description,
        'media_url', i.media_url, 'link_url', i.link_url, 'sort_order', i.sort_order
      ) order by i.sort_order, i.created_at)
      from public.portfolio_items i where i.business_id = p.business_id
    ), '[]'::jsonb),
    'achievements', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', a.id, 'title', a.title, 'issuer', a.issuer, 'year', a.year,
        'description', a.description
      ) order by a.year desc nulls last, a.created_at)
      from public.talent_achievements a where a.business_id = p.business_id
    ), '[]'::jsonb),
    'verifications', coalesce((
      select jsonb_agg(jsonb_build_object('kind', v.kind, 'verified_at', v.verified_at)
        order by v.kind)
      from public.talent_verifications v
      where v.business_id = p.business_id and v.revoked_at is null
    ), '[]'::jsonb),
    'storefront_slug', (
      select sf.slug from public.storefronts sf
      where sf.business_id = p.business_id and sf.status = 'published'
      limit 1
    )
  ) end
  from (select _business_id as id) k
  left join public.talent_profiles p
    on p.business_id = k.id and (_include_private or p.is_published);
$$;
revoke all on function public.talent_profile_json(uuid, boolean) from public, anon, authenticated;

create or replace function public.get_my_talent_profile(_business_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if auth.uid() is null or not public.is_business_member(_business_id) then
    raise exception 'You do not have access to this profile.' using errcode = 'B0002';
  end if;
  return public.talent_profile_json(_business_id, true);
end;
$$;

create or replace function public.get_public_talent_profile(_slug text)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select public.talent_profile_json(p.business_id, false)
  from public.talent_profiles p
  where p.slug = lower(btrim(_slug)) and p.is_published
  limit 1;
$$;

create or replace function public.save_portfolio_item(_business_id uuid, _item jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  _id uuid := nullif(_item->>'id', '')::uuid;
begin
  if auth.uid() is null or not public.has_permission(_business_id, 'business.settings') then
    raise exception 'You do not have permission to edit this profile.' using errcode = 'B0002';
  end if;
  if not exists (select 1 from public.talent_profiles where business_id = _business_id) then
    raise exception 'Save your profile before adding work.' using errcode = 'B0001';
  end if;
  if _id is null then
    if (select count(*) from public.portfolio_items where business_id = _business_id) >= 40 then
      raise exception 'You can show up to 40 pieces of work.' using errcode = 'B0001';
    end if;
    insert into public.portfolio_items (
      business_id, kind, title, description, media_url, link_url, sort_order
    ) values (
      _business_id,
      _item->>'kind',
      btrim(coalesce(_item->>'title', '')),
      btrim(coalesce(_item->>'description', '')),
      nullif(_item->>'media_url', ''),
      nullif(_item->>'link_url', ''),
      coalesce((_item->>'sort_order')::int, 0)
    );
  else
    update public.portfolio_items set
      kind = _item->>'kind',
      title = btrim(coalesce(_item->>'title', '')),
      description = btrim(coalesce(_item->>'description', '')),
      media_url = nullif(_item->>'media_url', ''),
      link_url = nullif(_item->>'link_url', ''),
      sort_order = coalesce((_item->>'sort_order')::int, sort_order),
      updated_at = now()
    where id = _id and business_id = _business_id;
    if not found then
      raise exception 'That piece of work could not be found.' using errcode = 'B0001';
    end if;
  end if;
  return public.get_my_talent_profile(_business_id);
end;
$$;

create or replace function public.delete_portfolio_item(_business_id uuid, _id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null or not public.has_permission(_business_id, 'business.settings') then
    raise exception 'You do not have permission to edit this profile.' using errcode = 'B0002';
  end if;
  delete from public.portfolio_items where id = _id and business_id = _business_id;
  return public.get_my_talent_profile(_business_id);
end;
$$;

create or replace function public.save_talent_achievement(_business_id uuid, _item jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  _id uuid := nullif(_item->>'id', '')::uuid;
begin
  if auth.uid() is null or not public.has_permission(_business_id, 'business.settings') then
    raise exception 'You do not have permission to edit this profile.' using errcode = 'B0002';
  end if;
  if not exists (select 1 from public.talent_profiles where business_id = _business_id) then
    raise exception 'Save your profile before adding achievements.' using errcode = 'B0001';
  end if;
  if _id is null then
    if (select count(*) from public.talent_achievements where business_id = _business_id) >= 30 then
      raise exception 'You can list up to 30 achievements.' using errcode = 'B0001';
    end if;
    insert into public.talent_achievements (business_id, title, issuer, year, description)
    values (
      _business_id,
      btrim(coalesce(_item->>'title', '')),
      btrim(coalesce(_item->>'issuer', '')),
      nullif(_item->>'year', '')::smallint,
      btrim(coalesce(_item->>'description', ''))
    );
  else
    update public.talent_achievements set
      title = btrim(coalesce(_item->>'title', '')),
      issuer = btrim(coalesce(_item->>'issuer', '')),
      year = nullif(_item->>'year', '')::smallint,
      description = btrim(coalesce(_item->>'description', ''))
    where id = _id and business_id = _business_id;
    if not found then
      raise exception 'That achievement could not be found.' using errcode = 'B0001';
    end if;
  end if;
  return public.get_my_talent_profile(_business_id);
end;
$$;

create or replace function public.delete_talent_achievement(_business_id uuid, _id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null or not public.has_permission(_business_id, 'business.settings') then
    raise exception 'You do not have permission to edit this profile.' using errcode = 'B0002';
  end if;
  delete from public.talent_achievements where id = _id and business_id = _business_id;
  return public.get_my_talent_profile(_business_id);
end;
$$;

-- Platform admins only, called by the server with the service role after its own admin check.
create or replace function public.admin_set_talent_verification(
  _business_id uuid,
  _kind text,
  _verified boolean,
  _note text,
  _actor_user_id uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (select 1 from public.talent_profiles where business_id = _business_id) then
    raise exception 'That talent profile could not be found.' using errcode = 'B0001';
  end if;
  if _verified then
    insert into public.talent_verifications (business_id, kind, note, verified_by)
    values (_business_id, _kind, btrim(coalesce(_note, '')), _actor_user_id)
    on conflict (business_id, kind) where revoked_at is null do update
      set note = excluded.note, verified_by = excluded.verified_by, verified_at = now();
  else
    update public.talent_verifications
      set revoked_at = now(), revoked_by = _actor_user_id
    where business_id = _business_id and kind = _kind and revoked_at is null;
  end if;
end;
$$;

create or replace function public.admin_list_talent_profiles(_limit int default 100, _search text default null)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(row order by (row->>'updated_at') desc), '[]'::jsonb)
  from (
    select jsonb_build_object(
      'business_id', p.business_id,
      'slug', p.slug,
      'display_name', p.display_name,
      'headline', p.headline,
      'city', p.city,
      'is_published', p.is_published,
      'updated_at', p.updated_at,
      'portfolio_count', (select count(*) from public.portfolio_items i where i.business_id = p.business_id),
      'verifications', coalesce((
        select jsonb_agg(v.kind order by v.kind) from public.talent_verifications v
        where v.business_id = p.business_id and v.revoked_at is null
      ), '[]'::jsonb)
    ) as row
    from public.talent_profiles p
    where _search is null
      or p.display_name ilike '%' || _search || '%'
      or p.slug ilike '%' || _search || '%'
    order by p.updated_at desc
    limit greatest(1, least(coalesce(_limit, 100), 500))
  ) q;
$$;

revoke all on function public.save_talent_profile(uuid, jsonb, text[], text[]) from public, anon;
grant execute on function public.save_talent_profile(uuid, jsonb, text[], text[]) to authenticated;
revoke all on function public.get_my_talent_profile(uuid) from public, anon;
grant execute on function public.get_my_talent_profile(uuid) to authenticated;
revoke all on function public.get_public_talent_profile(text) from public;
grant execute on function public.get_public_talent_profile(text) to anon, authenticated;
revoke all on function public.save_portfolio_item(uuid, jsonb) from public, anon;
grant execute on function public.save_portfolio_item(uuid, jsonb) to authenticated;
revoke all on function public.delete_portfolio_item(uuid, uuid) from public, anon;
grant execute on function public.delete_portfolio_item(uuid, uuid) to authenticated;
revoke all on function public.save_talent_achievement(uuid, jsonb) from public, anon;
grant execute on function public.save_talent_achievement(uuid, jsonb) to authenticated;
revoke all on function public.delete_talent_achievement(uuid, uuid) from public, anon;
grant execute on function public.delete_talent_achievement(uuid, uuid) to authenticated;
revoke all on function public.admin_set_talent_verification(uuid, text, boolean, text, uuid)
  from public, anon, authenticated;
grant execute on function public.admin_set_talent_verification(uuid, text, boolean, text, uuid)
  to service_role;
revoke all on function public.admin_list_talent_profiles(int, text) from public, anon, authenticated;
grant execute on function public.admin_list_talent_profiles(int, text) to service_role;
