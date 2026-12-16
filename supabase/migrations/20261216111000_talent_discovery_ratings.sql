-- Phase 2: Discover shows ratings from completed bookings and a "from" price,
-- and can filter by minimum rating. Ordering still never uses popularity.

drop function if exists public.search_talent(text, text, text, text, boolean, int, int);

create or replace function public.search_talent(
  _query text default '',
  _category text default '',
  _city text default '',
  _work_mode text default '',
  _verified_only boolean default false,
  _min_rating numeric default null,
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

      and (_min_rating is null or (
        select avg(r.rating) from public.talent_reviews r
        where r.business_id = p.business_id and r.status = 'published'
      ) >= _min_rating)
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
      ),
      'rating_average', (
        select round(avg(r.rating)::numeric, 1) from public.talent_reviews r
        where r.business_id = page.business_id and r.status = 'published'
      ),
      'rating_count', (
        select count(*) from public.talent_reviews r
        where r.business_id = page.business_id and r.status = 'published'
      ),
      'from_price', (
        select min(sv.price) from public.services sv
        where sv.business_id = page.business_id and sv.published and sv.is_active
          and sv.deleted_at is null and sv.pricing_type <> 'quote' and sv.price > 0
      ),
      'currency', (select b.currency from public.businesses b where b.id = page.business_id)
    ) order by page.score desc, md5(page.slug || current_date::text)), '[]'::jsonb)
  )
  from page;
$$;

revoke all on function public.search_talent(text, text, text, text, boolean, numeric, int, int) from public;
grant execute on function public.search_talent(text, text, text, text, boolean, numeric, int, int)
  to anon, authenticated;

-- Admin: recent reviews, so a review can be hidden after a report.
create or replace function public.admin_list_talent_reviews(_limit int default 100)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', r.id,
    'business_id', r.business_id,
    'talent_name', coalesce(tp.display_name, b.name),
    'talent_slug', tp.slug,
    'rating', r.rating,
    'body', r.body,
    'display_name', r.display_name,
    'status', r.status,
    'created_at', r.created_at
  ) order by r.created_at desc), '[]'::jsonb)
  from (
    select * from public.talent_reviews
    order by created_at desc limit least(greatest(coalesce(_limit, 100), 1), 300)
  ) r
  join public.businesses b on b.id = r.business_id
  left join public.talent_profiles tp on tp.business_id = r.business_id
$$;

revoke all on function public.admin_list_talent_reviews(int) from public, anon, authenticated;
grant execute on function public.admin_list_talent_reviews(int) to service_role;
