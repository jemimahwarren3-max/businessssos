-- Phase 4: freelance projects.
-- A signed-in adult (a person or an organisation) posts a project. Talent with
-- a published profile send proposals. The poster shortlists, declines or hires,
-- and each proposal has its own conversation. Budgets are a guide only: money
-- is agreed and paid directly, and nothing here takes or holds payment.
-- Public lists are ordered by newest first, never by popularity.

-- 1. Projects and proposals -------------------------------------------------

create table if not exists public.talent_projects (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null references auth.users(id) on delete cascade,
  organisation_name text not null default '' check (char_length(organisation_name) <= 120),
  title text not null check (char_length(btrim(title)) between 5 and 120),
  description text not null check (char_length(btrim(description)) between 30 and 4000),
  category_id uuid references public.talent_categories(id) on delete set null,
  city text not null default '' check (char_length(city) <= 80),
  work_mode text not null default 'both' check (work_mode in ('in_person', 'remote', 'both')),
  budget_min numeric(14,2) check (budget_min is null or budget_min > 0),
  budget_max numeric(14,2) check (budget_max is null or budget_max > 0),
  currency text not null default 'USD' check (currency in ('USD', 'ZiG', 'ZAR', 'BWP')),
  apply_by date,
  starts_on date,
  status text not null default 'open'
    check (status in ('open', 'closed', 'hired', 'cancelled')),
  hidden_at timestamptz,
  hidden_reason text,
  adult_confirmed_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint talent_projects_budget_order
    check (budget_min is null or budget_max is null or budget_max >= budget_min)
);
create index if not exists talent_projects_open_idx
  on public.talent_projects (created_at desc) where status = 'open' and hidden_at is null;
create index if not exists talent_projects_owner_idx
  on public.talent_projects (owner_user_id, created_at desc);
drop trigger if exists talent_projects_updated on public.talent_projects;
create trigger talent_projects_updated before update on public.talent_projects
  for each row execute function public.set_updated_at();

create table if not exists public.project_proposals (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.talent_projects(id) on delete cascade,
  business_id uuid not null references public.businesses(id) on delete cascade,
  submitted_by uuid references auth.users(id) on delete set null,
  message text not null check (char_length(btrim(message)) between 30 and 3000),
  price numeric(14,2) check (price is null or price > 0),
  timeline text not null default '' check (char_length(timeline) <= 200),
  status text not null default 'submitted'
    check (status in ('submitted', 'shortlisted', 'declined', 'hired', 'withdrawn')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (project_id, business_id)
);
create index if not exists project_proposals_business_idx
  on public.project_proposals (business_id, created_at desc);
drop trigger if exists project_proposals_updated on public.project_proposals;
create trigger project_proposals_updated before update on public.project_proposals
  for each row execute function public.set_updated_at();

alter table public.talent_projects enable row level security;
alter table public.project_proposals enable row level security;
drop policy if exists talent_projects_owner on public.talent_projects;
create policy talent_projects_owner on public.talent_projects
  for select to authenticated using (owner_user_id = auth.uid());
drop policy if exists project_proposals_parties on public.project_proposals;
create policy project_proposals_parties on public.project_proposals
  for select to authenticated
  using (
    public.is_business_member(business_id)
    or exists (
      select 1 from public.talent_projects p
      where p.id = project_id and p.owner_user_id = auth.uid()
    )
  );
revoke all on public.talent_projects, public.project_proposals from anon;
grant select on public.talent_projects, public.project_proposals to authenticated;
grant all on public.talent_projects, public.project_proposals to service_role;

-- Conversations and reports learn about proposals and projects.
alter table public.conversations drop constraint if exists conversations_subject_kind_check;
alter table public.conversations add constraint conversations_subject_kind_check
  check (subject_kind in ('booking', 'quote', 'custom_order', 'proposal'));
alter table public.content_reports drop constraint if exists content_reports_target_kind_check;
alter table public.content_reports add constraint content_reports_target_kind_check
  check (target_kind in ('profile', 'conversation', 'project'));

-- 2. Helpers ----------------------------------------------------------------

create or replace function public.project_public_json(_p public.talent_projects)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'id', _p.id,
    'organisation_name', _p.organisation_name,
    'title', _p.title,
    'description', _p.description,
    'category_slug', c.slug,
    'category_name', c.name,
    'city', _p.city,
    'work_mode', _p.work_mode,
    'budget_min', _p.budget_min,
    'budget_max', _p.budget_max,
    'currency', _p.currency,
    'apply_by', _p.apply_by,
    'starts_on', _p.starts_on,
    'status', _p.status,
    'created_at', _p.created_at,
    'proposal_count', (select count(*) from public.project_proposals pp
      where pp.project_id = _p.id and pp.status <> 'withdrawn')
  )
  from (select 1) one
  left join public.talent_categories c on c.id = _p.category_id
$$;
revoke all on function public.project_public_json(public.talent_projects)
  from public, anon, authenticated;

create or replace function public.project_is_open(_p public.talent_projects)
returns boolean
language sql
stable
set search_path = public
as $$
  select _p.status = 'open' and _p.hidden_at is null
    and (_p.apply_by is null or _p.apply_by >= current_date)
$$;
revoke all on function public.project_is_open(public.talent_projects)
  from public, anon, authenticated;

-- 3. Posting and managing projects ------------------------------------------

create or replace function public.save_talent_project(
  _project_id uuid,
  _organisation_name text,
  _title text,
  _description text,
  _category_slug text,
  _city text,
  _work_mode text,
  _budget_min numeric,
  _budget_max numeric,
  _currency text,
  _apply_by date,
  _starts_on date,
  _adult_confirmed boolean
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  _uid uuid := auth.uid();
  _category uuid;
  _id uuid;
  _existing public.talent_projects;
begin
  if _uid is null then
    raise exception 'Sign in to post a project.' using errcode = 'B0002';
  end if;
  if not coalesce(_adult_confirmed, false) then
    raise exception 'Confirm you are 18 or older to post a project.' using errcode = 'B0001';
  end if;
  if char_length(btrim(coalesce(_title, ''))) < 5 then
    raise exception 'Give the project a short title.' using errcode = 'B0001';
  end if;
  if char_length(btrim(coalesce(_description, ''))) < 30 then
    raise exception 'Describe the work in a few sentences.' using errcode = 'B0001';
  end if;
  if coalesce(_work_mode, '') not in ('in_person', 'remote', 'both') then
    raise exception 'Choose where the work happens.' using errcode = 'B0001';
  end if;
  if coalesce(_currency, '') not in ('USD', 'ZiG', 'ZAR', 'BWP') then
    raise exception 'Choose a currency.' using errcode = 'B0001';
  end if;
  if (_budget_min is not null and _budget_min <= 0) or (_budget_max is not null and _budget_max <= 0)
     or (_budget_min is not null and _budget_max is not null and _budget_max < _budget_min) then
    raise exception 'Check the budget. The top of the range must be at least the bottom.'
      using errcode = 'B0001';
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

  if _project_id is null then
    if (select count(*) from public.talent_projects
        where owner_user_id = _uid and created_at > now() - interval '1 day') >= 5 then
      raise exception 'You have posted many projects today. Try again tomorrow.'
        using errcode = 'B0001';
    end if;
    insert into public.talent_projects (
      owner_user_id, organisation_name, title, description, category_id, city, work_mode,
      budget_min, budget_max, currency, apply_by, starts_on, adult_confirmed_at
    ) values (
      _uid, left(btrim(coalesce(_organisation_name, '')), 120), btrim(_title),
      btrim(_description), _category, left(btrim(coalesce(_city, '')), 80), _work_mode,
      _budget_min, _budget_max, _currency, _apply_by, _starts_on, now()
    ) returning id into _id;
    return _id;
  end if;

  select * into _existing from public.talent_projects where id = _project_id for update;
  if not found or _existing.owner_user_id <> _uid then
    raise exception 'You do not have access to this project.' using errcode = 'B0002';
  end if;
  if _existing.status <> 'open' then
    raise exception 'Only open projects can be edited.' using errcode = 'B0001';
  end if;
  update public.talent_projects
  set organisation_name = left(btrim(coalesce(_organisation_name, '')), 120),
      title = btrim(_title), description = btrim(_description), category_id = _category,
      city = left(btrim(coalesce(_city, '')), 80), work_mode = _work_mode,
      budget_min = _budget_min, budget_max = _budget_max, currency = _currency,
      apply_by = _apply_by, starts_on = _starts_on
  where id = _project_id;
  return _project_id;
end;
$$;

create or replace function public.set_my_project_status(_project_id uuid, _status text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  _row public.talent_projects;
begin
  select * into _row from public.talent_projects where id = _project_id for update;
  if not found or auth.uid() is null or _row.owner_user_id <> auth.uid() then
    raise exception 'You do not have access to this project.' using errcode = 'B0002';
  end if;
  if _row.status = _status then
    return;
  end if;
  if not (
    (_status in ('closed', 'cancelled') and _row.status = 'open')
    or (_status = 'open' and _row.status = 'closed')
  ) then
    raise exception 'That change is not available for this project.' using errcode = 'B0001';
  end if;
  update public.talent_projects set status = _status where id = _project_id;
end;
$$;

-- 4. Browsing projects (public) ---------------------------------------------

create or replace function public.list_public_projects(
  _query text default null,
  _category_slug text default null,
  _work_mode text default null,
  _limit int default 24,
  _offset int default 0
) returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with matches as (
    select p.*
    from public.talent_projects p
    left join public.talent_categories c on c.id = p.category_id
    left join public.talent_categories parent on parent.id = c.parent_id
    where public.project_is_open(p)
      and (nullif(btrim(coalesce(_category_slug, '')), '') is null
           or c.slug = btrim(_category_slug) or parent.slug = btrim(_category_slug))
      and (nullif(btrim(coalesce(_work_mode, '')), '') is null
           or p.work_mode = _work_mode or p.work_mode = 'both')
      and (nullif(btrim(coalesce(_query, '')), '') is null
           or p.title ilike '%' || btrim(_query) || '%'
           or p.description ilike '%' || btrim(_query) || '%'
           or p.organisation_name ilike '%' || btrim(_query) || '%'
           or p.city ilike '%' || btrim(_query) || '%')
  )
  select jsonb_build_object(
    'total', (select count(*) from matches),
    'projects', coalesce((
      select jsonb_agg(public.project_public_json(m) order by m.created_at desc)
      from (
        select * from matches order by created_at desc
        limit least(greatest(coalesce(_limit, 24), 1), 50)
        offset greatest(coalesce(_offset, 0), 0)
      ) m
    ), '[]'::jsonb)
  )
$$;

create or replace function public.get_public_project(_project_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  _row public.talent_projects;
  _mine jsonb;
begin
  select * into _row from public.talent_projects where id = _project_id;
  if not found or _row.hidden_at is not null then
    return null;
  end if;
  if _row.status = 'cancelled' and (auth.uid() is null or _row.owner_user_id <> auth.uid()) then
    return null;
  end if;
  if auth.uid() is not null then
    select jsonb_agg(jsonb_build_object(
      'business_id', pp.business_id, 'status', pp.status, 'proposal_id', pp.id
    )) into _mine
    from public.project_proposals pp
    where pp.project_id = _row.id and public.is_business_member(pp.business_id);
  end if;
  return public.project_public_json(_row) || jsonb_build_object(
    'accepting', public.project_is_open(_row),
    'is_owner', auth.uid() is not null and _row.owner_user_id = auth.uid(),
    'my_proposals', coalesce(_mine, '[]'::jsonb)
  );
end;
$$;

-- 5. Proposals --------------------------------------------------------------

create or replace function public.submit_project_proposal(
  _project_id uuid,
  _business_id uuid,
  _message text,
  _price numeric,
  _timeline text
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  _uid uuid := auth.uid();
  _project public.talent_projects;
  _talent text;
  _proposal uuid;
  _conversation uuid;
begin
  if _uid is null then
    raise exception 'Sign in to send a proposal.' using errcode = 'B0002';
  end if;
  if not public.has_permission(_business_id, 'business.settings') then
    raise exception 'Only the profile owner or a manager can send proposals.'
      using errcode = 'B0002';
  end if;
  select coalesce(display_name, '') into _talent from public.talent_profiles
  where business_id = _business_id and is_published;
  if _talent is null then
    raise exception 'Publish your talent profile before you send proposals.'
      using errcode = 'B0001';
  end if;
  select * into _project from public.talent_projects where id = _project_id for update;
  if not found or not public.project_is_open(_project) then
    raise exception 'This project is not taking proposals.' using errcode = 'B0001';
  end if;
  if _project.owner_user_id = _uid then
    raise exception 'You cannot send a proposal to your own project.' using errcode = 'B0001';
  end if;
  if char_length(btrim(coalesce(_message, ''))) < 30 then
    raise exception 'Write a few sentences about how you would do the work.'
      using errcode = 'B0001';
  end if;
  if _price is not null and (_price <= 0 or _price > 100000000) then
    raise exception 'Enter a price above zero, or leave it empty.' using errcode = 'B0001';
  end if;
  if (select count(*) from public.project_proposals
      where business_id = _business_id and created_at > now() - interval '1 day') >= 20 then
    raise exception 'You have sent many proposals today. Try again tomorrow.'
      using errcode = 'B0001';
  end if;

  insert into public.project_proposals (
    project_id, business_id, submitted_by, message, price, timeline
  ) values (
    _project_id, _business_id, _uid, btrim(_message), round(_price, 2),
    left(btrim(coalesce(_timeline, '')), 200)
  )
  on conflict (project_id, business_id) do update
    set message = excluded.message, price = excluded.price, timeline = excluded.timeline,
        submitted_by = excluded.submitted_by, status = 'submitted'
    where public.project_proposals.status in ('submitted', 'withdrawn')
  returning id into _proposal;
  if _proposal is null then
    raise exception 'The project owner has already answered your proposal.'
      using errcode = 'B0001';
  end if;

  insert into public.conversations (
    business_id, customer_user_id, customer_name, subject_kind, subject_id, subject_label,
    business_read_at
  ) values (
    _business_id, _project.owner_user_id,
    coalesce(nullif(_project.organisation_name, ''), 'Project owner'),
    'proposal', _proposal, left('Proposal: ' || _project.title, 120), now()
  )
  on conflict (subject_kind, subject_id) do update set last_message_at = now()
  returning id into _conversation;
  insert into public.conversation_messages (conversation_id, sender_user_id, sender_side, body)
  values (_conversation, _uid, 'business', left(btrim(_message), 2000));
  return jsonb_build_object('proposal_id', _proposal, 'conversation_id', _conversation);
end;
$$;

create or replace function public.withdraw_project_proposal(_proposal_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  _row public.project_proposals;
begin
  select * into _row from public.project_proposals where id = _proposal_id for update;
  if not found or not public.has_permission(_row.business_id, 'business.settings') then
    raise exception 'You do not have access to this proposal.' using errcode = 'B0002';
  end if;
  if _row.status = 'withdrawn' then
    return;
  end if;
  if _row.status not in ('submitted', 'shortlisted') then
    raise exception 'This proposal already has an answer.' using errcode = 'B0001';
  end if;
  update public.project_proposals set status = 'withdrawn' where id = _proposal_id;
end;
$$;

-- The project owner shortlists, declines or hires.
create or replace function public.set_project_proposal_status(_proposal_id uuid, _status text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  _row public.project_proposals;
  _project public.talent_projects;
  _conversation uuid;
begin
  select * into _row from public.project_proposals where id = _proposal_id for update;
  if not found then
    raise exception 'You do not have access to this proposal.' using errcode = 'B0002';
  end if;
  select * into _project from public.talent_projects where id = _row.project_id for update;
  if auth.uid() is null or _project.owner_user_id <> auth.uid() then
    raise exception 'You do not have access to this proposal.' using errcode = 'B0002';
  end if;
  if _row.status = _status then
    return;
  end if;
  if _status not in ('shortlisted', 'declined', 'hired') then
    raise exception 'Choose shortlist, decline or hire.' using errcode = 'B0001';
  end if;
  if _row.status not in ('submitted', 'shortlisted') then
    raise exception 'This proposal can no longer be changed.' using errcode = 'B0001';
  end if;
  if _project.status = 'cancelled' or _project.hidden_at is not null then
    raise exception 'This project is no longer active.' using errcode = 'B0001';
  end if;
  if _status in ('shortlisted', 'hired') and _project.status = 'hired' then
    raise exception 'You have already hired someone for this project.' using errcode = 'B0001';
  end if;
  update public.project_proposals set status = _status where id = _proposal_id;
  if _status = 'hired' then
    update public.talent_projects set status = 'hired' where id = _project.id;
  end if;
  select id into _conversation from public.conversations
  where subject_kind = 'proposal' and subject_id = _proposal_id;
  if _conversation is not null then
    insert into public.conversation_messages (conversation_id, sender_user_id, sender_side, body)
    values (
      _conversation, null, 'system',
      case _status
        when 'shortlisted' then 'Your proposal was shortlisted.'
        when 'declined' then 'Your proposal was not chosen this time.'
        else 'You were hired for this project. Agree the details and payment directly.'
      end
    );
    update public.conversations set last_message_at = now() where id = _conversation;
    perform public.notify_talent(
      _row.business_id, 'project_proposal',
      case _status
        when 'shortlisted' then 'Proposal shortlisted'
        when 'declined' then 'Proposal not chosen'
        else 'You were hired'
      end,
      _project.title, _conversation
    );
  end if;
end;
$$;

-- 6. Lists for each side ----------------------------------------------------

create or replace function public.list_my_projects()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((
    select jsonb_agg(
      public.project_public_json(p) || jsonb_build_object(
        'hidden', p.hidden_at is not null,
        'proposals', coalesce((
          select jsonb_agg(jsonb_build_object(
            'id', pp.id,
            'status', pp.status,
            'message', pp.message,
            'price', pp.price,
            'timeline', pp.timeline,
            'created_at', pp.created_at,
            'talent_name', coalesce(tp.display_name, b.name),
            'talent_slug', case when tp.is_published then tp.slug end,
            'conversation_id', c.id
          ) order by pp.created_at)
          from public.project_proposals pp
          join public.businesses b on b.id = pp.business_id
          left join public.talent_profiles tp on tp.business_id = pp.business_id
          left join public.conversations c
            on c.subject_kind = 'proposal' and c.subject_id = pp.id
          where pp.project_id = p.id and pp.status <> 'withdrawn'
        ), '[]'::jsonb)
      ) order by p.created_at desc)
    from public.talent_projects p
    where p.owner_user_id = auth.uid()
  ), '[]'::jsonb)
  where auth.uid() is not null
$$;

create or replace function public.list_my_proposals(_business_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if auth.uid() is null or not public.is_business_member(_business_id) then
    raise exception 'You do not have access to these proposals.' using errcode = 'B0002';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', pp.id,
      'status', pp.status,
      'price', pp.price,
      'timeline', pp.timeline,
      'created_at', pp.created_at,
      'project_id', p.id,
      'project_title', p.title,
      'organisation_name', p.organisation_name,
      'currency', p.currency,
      'project_status', p.status,
      'conversation_id', c.id
    ) order by pp.created_at desc)
    from public.project_proposals pp
    join public.talent_projects p on p.id = pp.project_id
    left join public.conversations c on c.subject_kind = 'proposal' and c.subject_id = pp.id
    where pp.business_id = _business_id
  ), '[]'::jsonb);
end;
$$;

-- 7. Reports and moderation -------------------------------------------------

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

create or replace function public.admin_set_project_hidden(
  _project_id uuid,
  _hidden boolean,
  _reason text
) returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.talent_projects
  set hidden_at = case when _hidden then coalesce(hidden_at, now()) end,
      hidden_reason = case when _hidden then nullif(left(btrim(coalesce(_reason, '')), 500), '') end
  where id = _project_id;
  if not found then
    raise exception 'Project not found.' using errcode = 'B0001';
  end if;
end;
$$;

-- 8. Grants -----------------------------------------------------------------

revoke all on function public.save_talent_project(
  uuid, text, text, text, text, text, text, numeric, numeric, text, date, date, boolean
) from public, anon;
grant execute on function public.save_talent_project(
  uuid, text, text, text, text, text, text, numeric, numeric, text, date, date, boolean
) to authenticated;
revoke all on function public.set_my_project_status(uuid, text) from public, anon;
grant execute on function public.set_my_project_status(uuid, text) to authenticated;
revoke all on function public.list_public_projects(text, text, text, int, int) from public;
grant execute on function public.list_public_projects(text, text, text, int, int)
  to anon, authenticated;
revoke all on function public.get_public_project(uuid) from public;
grant execute on function public.get_public_project(uuid) to anon, authenticated;
revoke all on function public.submit_project_proposal(uuid, uuid, text, numeric, text)
  from public, anon;
grant execute on function public.submit_project_proposal(uuid, uuid, text, numeric, text)
  to authenticated;
revoke all on function public.withdraw_project_proposal(uuid) from public, anon;
grant execute on function public.withdraw_project_proposal(uuid) to authenticated;
revoke all on function public.set_project_proposal_status(uuid, text) from public, anon;
grant execute on function public.set_project_proposal_status(uuid, text) to authenticated;
revoke all on function public.list_my_projects() from public, anon;
grant execute on function public.list_my_projects() to authenticated;
revoke all on function public.list_my_proposals(uuid) from public, anon;
grant execute on function public.list_my_proposals(uuid) to authenticated;
revoke all on function public.report_content(text, uuid, text, text) from public, anon;
grant execute on function public.report_content(text, uuid, text, text) to authenticated;
revoke all on function public.admin_set_project_hidden(uuid, boolean, text)
  from public, anon, authenticated;
grant execute on function public.admin_set_project_hidden(uuid, boolean, text) to service_role;
