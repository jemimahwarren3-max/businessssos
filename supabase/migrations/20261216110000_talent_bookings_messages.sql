-- Phase 2: services and bookings on talent profiles.
-- Adds pricing models, signed-in booking and quote requests (to one talent or
-- several at once), messages tied to a booking or quote with block and report,
-- and reviews that only a customer with a completed booking can leave.
-- Money stays outside the platform. Nothing here takes or holds payment.

-- 1. Pricing models ---------------------------------------------------------

alter table public.services drop constraint if exists services_pricing_type_check;
alter table public.services add constraint services_pricing_type_check
  check (pricing_type in (
    'fixed', 'quote', 'hourly', 'per_session', 'per_event', 'per_person', 'per_project'
  ));

-- 2. Who asked: signed-in customers on bookings and quote requests ----------

create table if not exists public.quote_broadcasts (
  id uuid primary key default gen_random_uuid(),
  requester_user_id uuid not null references auth.users(id) on delete cascade,
  description text not null check (char_length(description) between 10 and 2000),
  preferred_date date,
  created_at timestamptz not null default now()
);
alter table public.quote_broadcasts enable row level security;
drop policy if exists quote_broadcasts_own on public.quote_broadcasts;
create policy quote_broadcasts_own on public.quote_broadcasts
  for select to authenticated using (requester_user_id = auth.uid());
revoke all on public.quote_broadcasts from anon;
grant select on public.quote_broadcasts to authenticated;

alter table public.service_bookings
  add column if not exists requester_user_id uuid references auth.users(id) on delete set null,
  add column if not exists adult_confirmed_at timestamptz;
alter table public.service_requests
  add column if not exists requester_user_id uuid references auth.users(id) on delete set null,
  add column if not exists broadcast_id uuid references public.quote_broadcasts(id) on delete set null,
  add column if not exists adult_confirmed_at timestamptz;

create index if not exists service_bookings_requester_idx
  on public.service_bookings (requester_user_id, starts_at desc)
  where requester_user_id is not null;
create index if not exists service_requests_requester_idx
  on public.service_requests (requester_user_id, created_at desc)
  where requester_user_id is not null;

-- 3. Conversations, messages, reports, reviews -------------------------------

create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  customer_user_id uuid not null references auth.users(id) on delete cascade,
  customer_name text not null default '',
  subject_kind text not null check (subject_kind in ('booking', 'quote')),
  subject_id uuid not null,
  subject_label text not null default '',
  business_blocked_at timestamptz,
  customer_blocked_at timestamptz,
  business_read_at timestamptz,
  customer_read_at timestamptz,
  last_message_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (subject_kind, subject_id)
);
create index if not exists conversations_business_idx
  on public.conversations (business_id, last_message_at desc);
create index if not exists conversations_customer_idx
  on public.conversations (customer_user_id, last_message_at desc);

create table if not exists public.conversation_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  sender_user_id uuid references auth.users(id) on delete set null,
  sender_side text not null check (sender_side in ('business', 'customer')),
  body text not null check (char_length(body) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index if not exists conversation_messages_conversation_idx
  on public.conversation_messages (conversation_id, created_at);
create index if not exists conversation_messages_sender_idx
  on public.conversation_messages (sender_user_id, created_at desc);

create table if not exists public.content_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_user_id uuid not null references auth.users(id) on delete cascade,
  target_kind text not null check (target_kind in ('profile', 'conversation')),
  target_id uuid not null,
  business_id uuid references public.businesses(id) on delete cascade,
  reason text not null
    check (reason in ('spam', 'scam', 'abuse', 'inappropriate', 'impersonation', 'other')),
  detail text not null default '' check (char_length(detail) <= 1000),
  status text not null default 'open' check (status in ('open', 'resolved', 'dismissed')),
  admin_note text,
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  unique (reporter_user_id, target_kind, target_id)
);
create index if not exists content_reports_status_idx
  on public.content_reports (status, created_at desc);

create table if not exists public.talent_reviews (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  booking_id uuid not null unique references public.service_bookings(id) on delete cascade,
  reviewer_user_id uuid not null references auth.users(id) on delete cascade,
  rating integer not null check (rating between 1 and 5),
  body text not null check (char_length(body) between 10 and 1500),
  display_name text not null,
  status text not null default 'published' check (status in ('published', 'hidden')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists talent_reviews_business_idx
  on public.talent_reviews (business_id, status, created_at desc);

alter table public.conversations enable row level security;
alter table public.conversation_messages enable row level security;
alter table public.content_reports enable row level security;
alter table public.talent_reviews enable row level security;

drop policy if exists conversations_parties on public.conversations;
create policy conversations_parties on public.conversations
  for select to authenticated
  using (customer_user_id = auth.uid() or public.is_business_member(business_id));

drop policy if exists conversation_messages_parties on public.conversation_messages;
create policy conversation_messages_parties on public.conversation_messages
  for select to authenticated
  using (exists (
    select 1 from public.conversations c
    where c.id = conversation_id
      and (c.customer_user_id = auth.uid() or public.is_business_member(c.business_id))
  ));

drop policy if exists talent_reviews_read on public.talent_reviews;
drop policy if exists talent_reviews_public on public.talent_reviews;
create policy talent_reviews_public on public.talent_reviews
  for select to anon
  using (status = 'published' and public.talent_profile_visible(business_id));
drop policy if exists talent_reviews_parties on public.talent_reviews;
create policy talent_reviews_parties on public.talent_reviews
  for select to authenticated
  using (
    (status = 'published' and public.talent_profile_visible(business_id))
    or reviewer_user_id = auth.uid()
    or public.is_business_member(business_id)
  );

-- Reports are read by platform admins through service role only.
revoke all on public.conversations, public.conversation_messages,
  public.content_reports, public.talent_reviews from anon, authenticated;
grant select on public.conversations, public.conversation_messages to authenticated;
grant select on public.talent_reviews to anon, authenticated;

-- 4. Helpers -----------------------------------------------------------------

create or replace function public.published_talent_business(_slug text)
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select p.business_id from public.talent_profiles p
  where p.slug = lower(btrim(coalesce(_slug, ''))) and p.is_published
$$;
revoke all on function public.published_talent_business(text) from public, anon, authenticated;

create or replace function public.talent_request_guard(_business_id uuid, _adult boolean)
returns uuid
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  _uid uuid := auth.uid();
begin
  if _uid is null then
    raise exception 'Sign in to send a request.' using errcode = 'B0002';
  end if;
  if _business_id is null then
    raise exception 'That profile is not available.' using errcode = 'B0001';
  end if;
  if not coalesce(_adult, false) then
    raise exception 'Confirm you are 18 or older to send a request.' using errcode = 'B0001';
  end if;
  if exists (
    select 1 from public.business_members m
    where m.business_id = _business_id and m.user_id = _uid
  ) then
    raise exception 'You cannot send a request to your own profile.' using errcode = 'B0001';
  end if;
  return _uid;
end;
$$;
revoke all on function public.talent_request_guard(uuid, boolean) from public, anon, authenticated;

-- Opens the conversation for a booking or quote, and posts the customer's
-- first words when they wrote any.
create or replace function public.open_request_conversation(
  _business_id uuid,
  _customer uuid,
  _customer_name text,
  _kind text,
  _subject_id uuid,
  _label text,
  _first_message text
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  _id uuid;
begin
  insert into public.conversations (
    business_id, customer_user_id, customer_name, subject_kind, subject_id, subject_label,
    customer_read_at
  ) values (
    _business_id, _customer, btrim(_customer_name), _kind, _subject_id, left(_label, 120), now()
  )
  on conflict (subject_kind, subject_id) do update set subject_label = excluded.subject_label
  returning id into _id;
  if length(btrim(coalesce(_first_message, ''))) > 0 then
    insert into public.conversation_messages (conversation_id, sender_user_id, sender_side, body)
    values (_id, _customer, 'customer', left(btrim(_first_message), 2000));
  end if;
  return _id;
end;
$$;
revoke all on function public.open_request_conversation(uuid, uuid, text, text, uuid, text, text)
  from public, anon, authenticated;

create or replace function public.notify_talent(
  _business_id uuid,
  _type text,
  _title text,
  _message text,
  _conversation_id uuid
) returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.notifications (
    business_id, type, title, message, severity, link, entity_type, entity_id
  ) values (
    _business_id, _type, _title, left(_message, 300), 'info',
    '/conversation/' || _conversation_id::text, 'conversation', _conversation_id
  );
end;
$$;
revoke all on function public.notify_talent(uuid, text, text, text, uuid)
  from public, anon, authenticated;

-- 5. Public services, slots and reviews on a talent profile -------------------

create or replace function public.get_public_talent_services(_slug text)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', sv.id,
    'name', sv.name,
    'description', coalesce(sv.description, ''),
    'price', sv.price,
    'currency', b.currency,
    'duration_minutes', sv.duration_minutes,
    'pricing_type', sv.pricing_type,
    'requires_booking', sv.requires_booking,
    'image_url', sv.image_url
  ) order by sv.name), '[]'::jsonb)
  from public.services sv
  join public.businesses b on b.id = sv.business_id
  where sv.business_id = public.published_talent_business(_slug)
    and sv.deleted_at is null and sv.is_active and sv.published
$$;

create or replace function public.list_public_talent_slots(
  _slug text,
  _service_id uuid,
  _on date
) returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  _business uuid := public.published_talent_business(_slug);
begin
  if _business is null or _on is null or _on < current_date or _on > current_date + 120 then
    return '[]'::jsonb;
  end if;
  if not exists (
    select 1 from public.services
    where id = _service_id and business_id = _business
      and deleted_at is null and is_active and published and requires_booking
      and pricing_type <> 'quote'
  ) then
    return '[]'::jsonb;
  end if;
  return coalesce((
    select jsonb_agg(slot order by slot)
    from jsonb_array_elements_text(
      public.list_booking_slots_internal(_business, _service_id, _on, null)
    ) as slot
    where slot::timestamptz > now() + interval '30 minutes'
  ), '[]'::jsonb);
end;
$$;

create or replace function public.get_public_talent_reviews(_slug text)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with b as (select public.published_talent_business(_slug) as id),
  r as (
    select t.* from public.talent_reviews t, b
    where t.business_id = b.id and t.status = 'published'
  )
  select jsonb_build_object(
    'count', (select count(*) from r),
    'average', (select round(avg(rating)::numeric, 1) from r),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', x.id, 'rating', x.rating, 'body', x.body,
        'display_name', x.display_name, 'created_at', x.created_at
      ) order by x.created_at desc)
      from (select * from r order by created_at desc limit 20) x
    ), '[]'::jsonb)
  )
$$;

-- 6. Customer requests --------------------------------------------------------

create or replace function public.request_talent_booking(
  _slug text,
  _service_id uuid,
  _starts_at timestamptz,
  _customer_name text,
  _customer_phone text,
  _notes text,
  _adult_confirmed boolean
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  _business uuid := public.published_talent_business(_slug);
  _uid uuid;
  _svc public.services;
  _ends timestamptz;
  _status text;
  _auto boolean;
  _id uuid;
  _conversation uuid;
begin
  _uid := public.talent_request_guard(_business, _adult_confirmed);
  if length(btrim(coalesce(_customer_name, ''))) < 2 then
    raise exception 'Enter your name.' using errcode = 'B0001';
  end if;
  if length(regexp_replace(coalesce(_customer_phone, ''), '\D', '', 'g')) < 7 then
    raise exception 'Enter a phone number the talent can reach you on.' using errcode = 'B0001';
  end if;
  if (select count(*) from public.service_bookings
      where requester_user_id = _uid and created_at > now() - interval '1 day') >= 10 then
    raise exception 'You have sent many booking requests today. Try again tomorrow.'
      using errcode = 'B0001';
  end if;
  select * into _svc from public.services
  where id = _service_id and business_id = _business
    and deleted_at is null and is_active and published;
  if not found or not _svc.requires_booking or _svc.pricing_type = 'quote' then
    raise exception 'That service cannot be booked by time.' using errcode = 'B0001';
  end if;
  if _starts_at is null or not exists (
    select 1
    from jsonb_array_elements_text(
      public.list_public_talent_slots(_slug, _service_id, (_starts_at at time zone coalesce(
        (select timezone from public.businesses where id = _business), 'Africa/Harare'))::date)
    ) as slot
    where slot::timestamptz = _starts_at
  ) then
    raise exception 'That time is no longer available. Pick another time.' using errcode = 'B0001';
  end if;
  _ends := _starts_at + make_interval(mins => _svc.duration_minutes);
  select coalesce(auto_confirm_bookings, false) into _auto
  from public.business_settings where business_id = _business;
  _status := case when coalesce(_auto, false) then 'confirmed' else 'pending' end;
  insert into public.service_bookings (
    business_id, service_id, customer_name, customer_phone, starts_at, ends_at, status,
    source, notes, requester_user_id, adult_confirmed_at
  ) values (
    _business, _svc.id, btrim(_customer_name), btrim(_customer_phone), _starts_at, _ends,
    _status, 'online', nullif(left(btrim(coalesce(_notes, '')), 1000), ''), _uid, now()
  ) returning id into _id;
  _conversation := public.open_request_conversation(
    _business, _uid, _customer_name, 'booking', _id, _svc.name, _notes
  );
  perform public.notify_talent(
    _business,
    case when _status = 'confirmed' then 'booking.confirmed' else 'booking.request' end,
    case when _status = 'confirmed' then 'New booking' else 'New booking request' end,
    btrim(_customer_name) || ' asked to book ' || _svc.name,
    _conversation
  );
  return jsonb_build_object('booking_id', _id, 'status', _status, 'conversation_id', _conversation);
end;
$$;

create or replace function public.request_talent_quotes(
  _slugs text[],
  _service_id uuid,
  _customer_name text,
  _customer_phone text,
  _description text,
  _preferred_date date,
  _adult_confirmed boolean
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  _uid uuid := auth.uid();
  _targets uuid[];
  _business uuid;
  _broadcast uuid;
  _request uuid;
  _conversation uuid;
  _label text;
  _sent int := 0;
begin
  if _uid is null then
    raise exception 'Sign in to send a request.' using errcode = 'B0002';
  end if;
  select array_agg(distinct b) into _targets
  from unnest(coalesce(_slugs, '{}')) s, lateral (select public.published_talent_business(s) as b) x
  where x.b is not null;
  if coalesce(array_length(_targets, 1), 0) = 0 then
    raise exception 'Choose at least one talent.' using errcode = 'B0001';
  end if;
  if array_length(_targets, 1) > 5 then
    raise exception 'You can ask up to 5 talents at once.' using errcode = 'B0001';
  end if;
  if _service_id is not null and array_length(_targets, 1) > 1 then
    raise exception 'Pick one talent when you ask about a specific service.' using errcode = 'B0001';
  end if;
  if length(btrim(coalesce(_customer_name, ''))) < 2 then
    raise exception 'Enter your name.' using errcode = 'B0001';
  end if;
  if length(regexp_replace(coalesce(_customer_phone, ''), '\D', '', 'g')) < 7 then
    raise exception 'Enter a phone number the talent can reach you on.' using errcode = 'B0001';
  end if;
  if char_length(btrim(coalesce(_description, ''))) < 10 then
    raise exception 'Describe what you need in a sentence or two.' using errcode = 'B0001';
  end if;
  if _preferred_date is not null and _preferred_date < current_date then
    raise exception 'Pick a date that is today or later.' using errcode = 'B0001';
  end if;
  if (select count(*) from public.service_requests
      where requester_user_id = _uid and created_at > now() - interval '1 day') >= 20 then
    raise exception 'You have sent many quote requests today. Try again tomorrow.'
      using errcode = 'B0001';
  end if;
  if _service_id is not null and not exists (
    select 1 from public.services
    where id = _service_id and business_id = _targets[1]
      and deleted_at is null and is_active and published
  ) then
    raise exception 'That service is not available.' using errcode = 'B0001';
  end if;

  if array_length(_targets, 1) > 1 then
    insert into public.quote_broadcasts (requester_user_id, description, preferred_date)
    values (_uid, left(btrim(_description), 2000), _preferred_date)
    returning id into _broadcast;
  end if;

  foreach _business in array _targets loop
    perform public.talent_request_guard(_business, _adult_confirmed);
    insert into public.service_requests (
      business_id, service_id, customer_name, customer_phone, description, preferred_date,
      requester_user_id, broadcast_id, adult_confirmed_at
    ) values (
      _business, _service_id, btrim(_customer_name), btrim(_customer_phone),
      left(btrim(_description), 2000), _preferred_date, _uid, _broadcast, now()
    ) returning id into _request;
    _label := coalesce(
      (select name from public.services where id = _service_id), 'Quote request'
    );
    _conversation := public.open_request_conversation(
      _business, _uid, _customer_name, 'quote', _request, _label, _description
    );
    perform public.notify_talent(
      _business, 'service_request', 'New quote request',
      btrim(_customer_name) || ' asked for a quote', _conversation
    );
    _sent := _sent + 1;
  end loop;
  return jsonb_build_object('sent', _sent, 'broadcast_id', _broadcast);
end;
$$;

create or replace function public.get_my_talent_requests()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'bookings', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', sb.id,
        'status', sb.status,
        'starts_at', sb.starts_at,
        'ends_at', sb.ends_at,
        'service_name', sv.name,
        'talent_name', coalesce(tp.display_name, b.name),
        'talent_slug', case when tp.is_published then tp.slug end,
        'conversation_id', c.id,
        'review', (
          select jsonb_build_object('rating', r.rating, 'body', r.body)
          from public.talent_reviews r where r.booking_id = sb.id
        )
      ) order by sb.starts_at desc)
      from public.service_bookings sb
      join public.services sv on sv.id = sb.service_id
      join public.businesses b on b.id = sb.business_id
      left join public.talent_profiles tp on tp.business_id = sb.business_id
      left join public.conversations c on c.subject_kind = 'booking' and c.subject_id = sb.id
      where sb.requester_user_id = auth.uid()
    ), '[]'::jsonb),
    'quotes', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', sr.id,
        'status', sr.status,
        'created_at', sr.created_at,
        'preferred_date', sr.preferred_date,
        'description', sr.description,
        'service_name', sv.name,
        'talent_name', coalesce(tp.display_name, b.name),
        'talent_slug', case when tp.is_published then tp.slug end,
        'broadcast_id', sr.broadcast_id,
        'conversation_id', c.id
      ) order by sr.created_at desc)
      from public.service_requests sr
      join public.businesses b on b.id = sr.business_id
      left join public.services sv on sv.id = sr.service_id
      left join public.talent_profiles tp on tp.business_id = sr.business_id
      left join public.conversations c on c.subject_kind = 'quote' and c.subject_id = sr.id
      where sr.requester_user_id = auth.uid()
    ), '[]'::jsonb)
  )
  where auth.uid() is not null
$$;

create or replace function public.cancel_my_talent_booking(_booking_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  _row public.service_bookings;
  _conversation uuid;
begin
  select * into _row from public.service_bookings
  where id = _booking_id and requester_user_id = auth.uid()
  for update;
  if not found then
    raise exception 'Booking not found.' using errcode = 'B0002';
  end if;
  if _row.status = 'cancelled' then
    return;
  end if;
  if _row.status not in ('pending', 'confirmed') or _row.starts_at <= now() then
    raise exception 'This booking can no longer be cancelled here. Message the talent instead.'
      using errcode = 'B0001';
  end if;
  update public.service_bookings set status = 'cancelled', updated_at = now()
  where id = _booking_id;
  select id into _conversation from public.conversations
  where subject_kind = 'booking' and subject_id = _booking_id;
  if _conversation is not null then
    perform public.notify_talent(
      _row.business_id, 'booking.cancelled', 'Booking cancelled',
      _row.customer_name || ' cancelled their booking', _conversation
    );
  end if;
end;
$$;

create or replace function public.submit_talent_review(
  _booking_id uuid,
  _rating int,
  _body text
) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  _row public.service_bookings;
begin
  select * into _row from public.service_bookings
  where id = _booking_id and requester_user_id = auth.uid();
  if not found then
    raise exception 'Booking not found.' using errcode = 'B0002';
  end if;
  if _row.status <> 'completed' then
    raise exception 'You can review a booking once the talent marks it completed.'
      using errcode = 'B0001';
  end if;
  if _rating is null or _rating not between 1 and 5 then
    raise exception 'Choose a rating from 1 to 5.' using errcode = 'B0001';
  end if;
  if char_length(btrim(coalesce(_body, ''))) < 10 then
    raise exception 'Write a sentence or two about how it went.' using errcode = 'B0001';
  end if;
  insert into public.talent_reviews (
    business_id, booking_id, reviewer_user_id, rating, body, display_name
  ) values (
    _row.business_id, _row.id, auth.uid(), _rating, left(btrim(_body), 1500),
    split_part(btrim(_row.customer_name), ' ', 1)
  )
  on conflict (booking_id) do update
    set rating = excluded.rating, body = excluded.body, updated_at = now();
end;
$$;

-- 7. Messages -----------------------------------------------------------------

create or replace function public.conversation_side(_conversation_id uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select case
    when c.customer_user_id = auth.uid() then 'customer'
    when public.is_business_member(c.business_id) then 'business'
  end
  from public.conversations c where c.id = _conversation_id
$$;
revoke all on function public.conversation_side(uuid) from public, anon;
grant execute on function public.conversation_side(uuid) to authenticated;

create or replace function public.list_my_conversations(_business_id uuid default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'Sign in to see your messages.' using errcode = 'B0002';
  end if;
  if _business_id is not null and not public.is_business_member(_business_id) then
    raise exception 'You do not have access to these messages.' using errcode = 'B0002';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', c.id,
      'subject_kind', c.subject_kind,
      'subject_label', c.subject_label,
      'other_name', case when _business_id is null
        then coalesce(tp.display_name, b.name) else c.customer_name end,
      'last_message_at', c.last_message_at,
      'last_message', (
        select left(m.body, 140) from public.conversation_messages m
        where m.conversation_id = c.id order by m.created_at desc limit 1
      ),
      'unread', exists (
        select 1 from public.conversation_messages m
        where m.conversation_id = c.id
          and m.sender_side = case when _business_id is null then 'business' else 'customer' end
          and m.created_at > coalesce(
            case when _business_id is null then c.customer_read_at else c.business_read_at end,
            '-infinity'::timestamptz)
      ),
      'closed', c.business_blocked_at is not null or c.customer_blocked_at is not null
    ) order by c.last_message_at desc)
    from public.conversations c
    join public.businesses b on b.id = c.business_id
    left join public.talent_profiles tp on tp.business_id = c.business_id
    where (_business_id is null and c.customer_user_id = auth.uid())
       or (_business_id is not null and c.business_id = _business_id)
    limit 200
  ), '[]'::jsonb);
end;
$$;

create or replace function public.get_conversation(_conversation_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  _side text := public.conversation_side(_conversation_id);
  _c public.conversations;
begin
  if _side is null then
    raise exception 'Conversation not found.' using errcode = 'B0002';
  end if;
  select * into _c from public.conversations where id = _conversation_id;
  if _side = 'customer' then
    update public.conversations set customer_read_at = now() where id = _c.id;
  else
    update public.conversations set business_read_at = now() where id = _c.id;
  end if;
  return jsonb_build_object(
    'id', _c.id,
    'my_side', _side,
    'business_id', _c.business_id,
    'subject_kind', _c.subject_kind,
    'subject_id', _c.subject_id,
    'subject_label', _c.subject_label,
    'customer_name', _c.customer_name,
    'talent_name', (
      select coalesce(tp.display_name, b.name) from public.businesses b
      left join public.talent_profiles tp on tp.business_id = b.id where b.id = _c.business_id
    ),
    'talent_slug', (
      select slug from public.talent_profiles where business_id = _c.business_id and is_published
    ),
    'blocked_by_me', case when _side = 'customer'
      then _c.customer_blocked_at is not null else _c.business_blocked_at is not null end,
    'blocked_by_them', case when _side = 'customer'
      then _c.business_blocked_at is not null else _c.customer_blocked_at is not null end,
    'messages', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', m.id, 'side', m.sender_side, 'body', m.body, 'created_at', m.created_at
      ) order by m.created_at)
      from (
        select * from public.conversation_messages
        where conversation_id = _c.id order by created_at desc limit 300
      ) m
    ), '[]'::jsonb)
  );
end;
$$;

create or replace function public.send_conversation_message(_conversation_id uuid, _body text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  _side text := public.conversation_side(_conversation_id);
  _c public.conversations;
  _id uuid;
begin
  if _side is null then
    raise exception 'Conversation not found.' using errcode = 'B0002';
  end if;
  if char_length(btrim(coalesce(_body, ''))) = 0 then
    raise exception 'Write a message first.' using errcode = 'B0001';
  end if;
  if char_length(btrim(_body)) > 2000 then
    raise exception 'Keep messages under 2000 characters.' using errcode = 'B0001';
  end if;
  select * into _c from public.conversations where id = _conversation_id for update;
  if _c.business_blocked_at is not null or _c.customer_blocked_at is not null then
    raise exception 'This conversation is closed.' using errcode = 'B0001';
  end if;
  if (select count(*) from public.conversation_messages
      where sender_user_id = auth.uid() and created_at > now() - interval '10 minutes') >= 30 then
    raise exception 'You are sending messages very fast. Wait a few minutes.'
      using errcode = 'B0001';
  end if;
  insert into public.conversation_messages (conversation_id, sender_user_id, sender_side, body)
  values (_c.id, auth.uid(), _side, btrim(_body))
  returning id into _id;
  update public.conversations
  set last_message_at = now(),
      customer_read_at = case when _side = 'customer' then now() else customer_read_at end,
      business_read_at = case when _side = 'business' then now() else business_read_at end
  where id = _c.id;
  if _side = 'customer' then
    perform public.notify_talent(
      _c.business_id, 'message.new', 'New message',
      _c.customer_name || ': ' || left(btrim(_body), 120), _c.id
    );
  end if;
  return _id;
end;
$$;

create or replace function public.set_conversation_blocked(_conversation_id uuid, _blocked boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  _side text := public.conversation_side(_conversation_id);
begin
  if _side is null then
    raise exception 'Conversation not found.' using errcode = 'B0002';
  end if;
  if _side = 'customer' then
    update public.conversations
    set customer_blocked_at = case when _blocked then coalesce(customer_blocked_at, now()) end
    where id = _conversation_id;
  else
    update public.conversations
    set business_blocked_at = case when _blocked then coalesce(business_blocked_at, now()) end
    where id = _conversation_id;
  end if;
end;
$$;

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
  elsif _target_kind = 'conversation' then
    if public.conversation_side(_target_id) is null then
      raise exception 'Conversation not found.' using errcode = 'B0002';
    end if;
    select business_id into _business from public.conversations where id = _target_id;
  else
    raise exception 'That cannot be reported.' using errcode = 'B0001';
  end if;
  if _business is null then
    raise exception 'That profile is not available.' using errcode = 'B0001';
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

-- 8. Admin moderation (service role only) -------------------------------------

create or replace function public.admin_list_content_reports(_status text default 'open')
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', r.id,
    'target_kind', r.target_kind,
    'target_id', r.target_id,
    'business_id', r.business_id,
    'business_name', b.name,
    'talent_slug', tp.slug,
    'reason', r.reason,
    'detail', r.detail,
    'status', r.status,
    'admin_note', r.admin_note,
    'created_at', r.created_at
  ) order by r.created_at desc), '[]'::jsonb)
  from (
    select * from public.content_reports
    where _status is null or status = _status
    order by created_at desc limit 300
  ) r
  left join public.businesses b on b.id = r.business_id
  left join public.talent_profiles tp on tp.business_id = r.business_id
$$;

create or replace function public.admin_resolve_content_report(
  _report_id uuid,
  _status text,
  _note text
) returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if _status not in ('open', 'resolved', 'dismissed') then
    raise exception 'Unknown status.' using errcode = 'B0001';
  end if;
  update public.content_reports
  set status = _status,
      admin_note = nullif(left(btrim(coalesce(_note, '')), 1000), ''),
      resolved_at = case when _status = 'open' then null else now() end
  where id = _report_id;
  if not found then
    raise exception 'Report not found.' using errcode = 'B0001';
  end if;
end;
$$;

create or replace function public.admin_set_talent_review_status(_review_id uuid, _status text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if _status not in ('published', 'hidden') then
    raise exception 'Unknown status.' using errcode = 'B0001';
  end if;
  update public.talent_reviews set status = _status, updated_at = now() where id = _review_id;
  if not found then
    raise exception 'Review not found.' using errcode = 'B0001';
  end if;
end;
$$;

-- 9. Grants -------------------------------------------------------------------

revoke all on function public.get_public_talent_services(text) from public;
grant execute on function public.get_public_talent_services(text) to anon, authenticated;
revoke all on function public.list_public_talent_slots(text, uuid, date) from public;
grant execute on function public.list_public_talent_slots(text, uuid, date) to anon, authenticated;
revoke all on function public.get_public_talent_reviews(text) from public;
grant execute on function public.get_public_talent_reviews(text) to anon, authenticated;

revoke all on function public.request_talent_booking(text, uuid, timestamptz, text, text, text, boolean)
  from public, anon;
grant execute on function public.request_talent_booking(text, uuid, timestamptz, text, text, text, boolean)
  to authenticated;
revoke all on function public.request_talent_quotes(text[], uuid, text, text, text, date, boolean)
  from public, anon;
grant execute on function public.request_talent_quotes(text[], uuid, text, text, text, date, boolean)
  to authenticated;
revoke all on function public.get_my_talent_requests() from public, anon;
grant execute on function public.get_my_talent_requests() to authenticated;
revoke all on function public.cancel_my_talent_booking(uuid) from public, anon;
grant execute on function public.cancel_my_talent_booking(uuid) to authenticated;
revoke all on function public.submit_talent_review(uuid, int, text) from public, anon;
grant execute on function public.submit_talent_review(uuid, int, text) to authenticated;

revoke all on function public.list_my_conversations(uuid) from public, anon;
grant execute on function public.list_my_conversations(uuid) to authenticated;
revoke all on function public.get_conversation(uuid) from public, anon;
grant execute on function public.get_conversation(uuid) to authenticated;
revoke all on function public.send_conversation_message(uuid, text) from public, anon;
grant execute on function public.send_conversation_message(uuid, text) to authenticated;
revoke all on function public.set_conversation_blocked(uuid, boolean) from public, anon;
grant execute on function public.set_conversation_blocked(uuid, boolean) to authenticated;
revoke all on function public.report_content(text, uuid, text, text) from public, anon;
grant execute on function public.report_content(text, uuid, text, text) to authenticated;

revoke all on function public.admin_list_content_reports(text) from public, anon, authenticated;
grant execute on function public.admin_list_content_reports(text) to service_role;
revoke all on function public.admin_resolve_content_report(uuid, text, text)
  from public, anon, authenticated;
grant execute on function public.admin_resolve_content_report(uuid, text, text) to service_role;
revoke all on function public.admin_set_talent_review_status(uuid, text)
  from public, anon, authenticated;
grant execute on function public.admin_set_talent_review_status(uuid, text) to service_role;
