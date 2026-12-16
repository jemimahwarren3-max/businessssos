-- Phase 1: Discover. Public search over published talent profiles.
-- Ordering never uses popularity. Without a search term the order rotates daily
-- so new talent gets a fair share of the first page.

create or replace function public.search_talent(
  _query text default '',
  _category text default '',
  _city text default '',
  _work_mode text default '',
  _verified_only boolean default false,
  _limit int default 24,
  _offset int default 0
)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with params as (
    select
      nullif(btrim(coalesce(_query, '')), '') as q,
      nullif(lower(btrim(coalesce(_category, ''))), '') as cat,
      nullif(lower(btrim(coalesce(_city, ''))), '') as city,
      nullif(_work_mode, '') as mode,
      greatest(1, least(coalesce(_limit, 24), 48)) as lim,
      greatest(0, least(coalesce(_offset, 0), 2000)) as off
  ),
  wanted_categories as (
    select t.id
    from params, public.talent_categories t
    left join public.talent_categories parent on parent.id = t.parent_id
    where params.cat is not null and t.is_active and (t.slug = params.cat or parent.slug = params.cat)
  ),
  matches as (
    select p.*,
      case when params.q is null then 0
        else
          (case when p.display_name ilike '%' || params.q || '%' then 4 else 0 end)
          + (case when p.headline ilike '%' || params.q || '%' then 3 else 0 end)
          + (case when exists (
              select 1 from public.talent_skills s
              where s.business_id = p.business_id and s.skill ilike '%' || params.q || '%'
            ) then 3 else 0 end)
          + (case when exists (
              select 1 from public.talent_profile_categories pc
              join public.talent_categories c on c.id = pc.category_id
              where pc.business_id = p.business_id and c.name ilike '%' || params.q || '%'
            ) then 2 else 0 end)
          + (case when p.bio ilike '%' || params.q || '%' then 1 else 0 end)
      end as score
    from public.talent_profiles p, params
    where p.is_published
      and (params.city is null or lower(p.city) like params.city || '%'
        or lower(p.service_area) like '%' || params.city || '%')
      and (params.mode is null or p.work_mode = params.mode or p.work_mode = 'both'
        or params.mode = 'both')
      and (params.cat is null or exists (
        select 1 from public.talent_profile_categories pc
        where pc.business_id = p.business_id and pc.category_id in (select id from wanted_categories)
      ))
      and (not _verified_only or exists (
        select 1 from public.talent_verifications v
        where v.business_id = p.business_id and v.revoked_at is null
      ))
  ),
  page as (
    select m.*
    from matches m, params
    where params.q is null or m.score > 0
    order by m.score desc, md5(m.slug || current_date::text)
    limit (select lim from params) offset (select off from params)
  )
  select jsonb_build_object(
    'total', (select count(*) from matches m, params where params.q is null or m.score > 0),
    'results', coalesce(jsonb_agg(jsonb_build_object(
      'slug', page.slug,
      'display_name', page.display_name,
      'headline', page.headline,
      'city', page.city,
      'work_mode', page.work_mode,
      'availability', page.availability,
      'avatar_url', page.avatar_url,
      'cover_image', coalesce(page.cover_url, (
        select i.media_url from public.portfolio_items i
        where i.business_id = page.business_id and i.media_url is not null
        order by i.sort_order, i.created_at limit 1
      )),
      'category', (
        select c.name from public.talent_categories c where c.id = page.primary_category_id
      ),
      'verified_count', (
        select count(*) from public.talent_verifications v
        where v.business_id = page.business_id and v.revoked_at is null
      )
    ) order by page.score desc, md5(page.slug || current_date::text)), '[]'::jsonb)
  )
  from page;
$$;

revoke all on function public.search_talent(text, text, text, text, boolean, int, int) from public;
grant execute on function public.search_talent(text, text, text, text, boolean, int, int)
  to anon, authenticated;
