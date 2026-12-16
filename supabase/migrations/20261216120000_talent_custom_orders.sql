-- Phase 3: creator commerce on talent profiles.
-- Products already sell through the talent's own shop (store orders, where the
-- seller records payment before a sale is made). This adds:
--   1. Custom orders: a signed-in adult asks a talent to make something, the
--      talent sends a price, the customer accepts, and the talent moves it
--      through making, ready and completed. The talent records payment
--      themselves; nothing here takes or holds money.
--   2. A list of the signed-in shopper's own shop orders across every shop.

-- 1. Custom orders ----------------------------------------------------------

alter table public.conversations drop constraint if exists conversations_subject_kind_check;
alter table public.conversations add constraint conversations_subject_kind_check
  check (subject_kind in ('booking', 'quote', 'custom_order'));

alter table public.conversation_messages
  drop constraint if exists conversation_messages_sender_side_check;
alter table public.conversation_messages add constraint conversation_messages_sender_side_check
  check (sender_side in ('business', 'customer', 'system'));

create table if not exists public.talent_custom_orders (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  customer_user_id uuid not null references auth.users(id) on delete cascade,
  customer_name text not null,
  customer_phone text not null,
  product_id uuid references public.products(id) on delete set null,
  product_name text,
  description text not null check (char_length(description) between 10 and 2000),
  needed_by date,
  fulfilment text not null check (fulfilment in ('pickup', 'delivery', 'either')),
  status text not null default 'requested' check (status in (
    'requested', 'quoted', 'accepted', 'in_progress', 'ready', 'completed',
    'declined', 'cancelled'
  )),
  quoted_price numeric(14,2) check (quoted_price is null or quoted_price > 0),
  currency text,
  quote_note text,
  quoted_at timestamptz,
  accepted_at timestamptz,
  payment_status text not null default 'unpaid' check (payment_status in ('unpaid', 'paid')),
  payment_recorded_at timestamptz,
  payment_recorded_by uuid references auth.users(id) on delete set null,
  payment_note text,
  completed_at timestamptz,
  adult_confirmed_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint talent_custom_orders_completed_paid
    check (status <> 'completed' or payment_status = 'paid')
);
create index if not exists talent_custom_orders_business_idx
  on public.talent_custom_orders (business_id, created_at desc);
create index if not exists talent_custom_orders_customer_idx
  on public.talent_custom_orders (customer_user_id, created_at desc);
drop trigger if exists talent_custom_orders_updated on public.talent_custom_orders;
create trigger talent_custom_orders_updated before update on public.talent_custom_orders
  for each row execute function public.set_updated_at();

alter table public.talent_custom_orders enable row level security;
drop policy if exists talent_custom_orders_parties on public.talent_custom_orders;
create policy talent_custom_orders_parties on public.talent_custom_orders
  for select to authenticated
  using (customer_user_id = auth.uid() or public.is_business_member(business_id));
revoke all on public.talent_custom_orders from anon;
grant select on public.talent_custom_orders to authenticated;
grant all on public.talent_custom_orders to service_role;

-- Payment records are audited.
alter table public.audit_logs drop constraint if exists audit_logs_action_check;
alter table public.audit_logs
  add constraint audit_logs_action_check check (
    action in (
      'business.created', 'product.created', 'products.imported',
      'inventory.adjusted', 'customer.created', 'quote.status_changed',
      'expense.created', 'expense.deleted', 'expenses.imported', 'sales.imported',
      'sale.created', 'invoice.created', 'invoice.status_changed',
      'payment.recorded', 'quote.created', 'quote.converted', 'data.exported',
      'supplier.created', 'supplier.updated', 'supplier.deleted',
      'purchase_order.created', 'sales.imported_detailed', 'customers.imported',
      'team.invited', 'team.invite_revoked', 'team.role_changed', 'team.member_removed',
      'team.staff_created', 'team.staff_password_reset', 'team.shop_password_set',
      'team.permission_changed', 'purchase_order.status_changed', 'sale.refunded',
      'recurring_invoice.created', 'team.commission_rate_set',
      'storefront.saved', 'storefront.published', 'storefront.unpublished',
      'storefront.marketplace',
      'store_order.created', 'store_order.updated', 'store_order.paid', 'store_order.cancelled',
      'store_order.claimed', 'store_order.proof_submitted', 'store_order.proof_rejected',
      'store_order.seller_payment_confirmed',
      'store_complaint.created', 'store_review.created', 'store_listing_report.created',
      'location.created', 'location.updated', 'location.deactivated',
      'cash_session.opened', 'cash_session.closed', 'cash.pay_in', 'cash.pay_out',
      'service.created', 'service.updated', 'booking.created',
      'platform_access.approved', 'platform_access.declined', 'platform_access.ended',
      'custom_order.payment_recorded'
    )
  ) not valid;


create or replace function public.custom_order_note(_order_id uuid, _body text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  _conversation uuid;
begin
  select id into _conversation from public.conversations
  where subject_kind = 'custom_order' and subject_id = _order_id;
  if _conversation is null then
    return;
  end if;
  insert into public.conversation_messages (conversation_id, sender_user_id, sender_side, body)
  values (_conversation, null, 'system', left(_body, 2000));
  update public.conversations set last_message_at = now() where id = _conversation;
end;
$$;
revoke all on function public.custom_order_note(uuid, text) from public, anon, authenticated;

create or replace function public.request_custom_order(
  _slug text,
  _product_id uuid,
  _customer_name text,
  _customer_phone text,
  _description text,
  _needed_by date,
  _fulfilment text,
  _adult_confirmed boolean
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  _business uuid := public.published_talent_business(_slug);
  _uid uuid;
  _product_name text;
  _order uuid;
  _conversation uuid;
begin
  _uid := public.talent_request_guard(_business, _adult_confirmed);
  if length(btrim(coalesce(_customer_name, ''))) < 2 then
    raise exception 'Enter your name.' using errcode = 'B0001';
  end if;
  if length(regexp_replace(coalesce(_customer_phone, ''), '\D', '', 'g')) < 7 then
    raise exception 'Enter a phone number the talent can reach you on.' using errcode = 'B0001';
  end if;
  if char_length(btrim(coalesce(_description, ''))) < 10 then
    raise exception 'Describe what you would like made in a sentence or two.'
      using errcode = 'B0001';
  end if;
  if _needed_by is not null and _needed_by < current_date then
    raise exception 'Pick a date that is today or later.' using errcode = 'B0001';
  end if;
  if coalesce(_fulfilment, '') not in ('pickup', 'delivery', 'either') then
    raise exception 'Choose collection, delivery or either.' using errcode = 'B0001';
  end if;
  if (select count(*) from public.talent_custom_orders
      where customer_user_id = _uid and created_at > now() - interval '1 day') >= 20 then
    raise exception 'You have sent many custom order requests today. Try again tomorrow.'
      using errcode = 'B0001';
  end if;
  if _product_id is not null then
    select p.name into _product_name
    from public.products p
    join public.product_listings l on l.product_id = p.id and l.published
    where p.id = _product_id and p.business_id = _business;
    if _product_name is null then
      raise exception 'That product is not available.' using errcode = 'B0001';
    end if;
  end if;

  insert into public.talent_custom_orders (
    business_id, customer_user_id, customer_name, customer_phone, product_id, product_name,
    description, needed_by, fulfilment, adult_confirmed_at
  ) values (
    _business, _uid, btrim(_customer_name), btrim(_customer_phone), _product_id, _product_name,
    left(btrim(_description), 2000), _needed_by, _fulfilment, now()
  ) returning id into _order;

  _conversation := public.open_request_conversation(
    _business, _uid, _customer_name, 'custom_order', _order,
    coalesce('Custom ' || _product_name, 'Custom order'), _description
  );
  perform public.notify_talent(
    _business, 'custom_order', 'New custom order request',
    btrim(_customer_name) || ' asked for a custom order', _conversation
  );
  return jsonb_build_object('order_id', _order, 'conversation_id', _conversation);
end;
$$;

create or replace function public.list_talent_custom_orders(_business_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if auth.uid() is null or not public.has_permission(_business_id, 'orders.manage') then
    raise exception 'You do not have access to custom orders.' using errcode = 'B0002';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', o.id,
      'status', o.status,
      'customer_name', o.customer_name,
      'customer_phone', o.customer_phone,
      'product_name', o.product_name,
      'description', o.description,
      'needed_by', o.needed_by,
      'fulfilment', o.fulfilment,
      'quoted_price', o.quoted_price,
      'currency', o.currency,
      'quote_note', o.quote_note,
      'payment_status', o.payment_status,
      'payment_recorded_at', o.payment_recorded_at,
      'created_at', o.created_at,
      'conversation_id', c.id
    ) order by o.created_at desc)
    from public.talent_custom_orders o
    left join public.conversations c on c.subject_kind = 'custom_order' and c.subject_id = o.id
    where o.business_id = _business_id
  ), '[]'::jsonb);
end;
$$;

-- The talent sends or changes a price while the request is open.
create or replace function public.quote_talent_custom_order(
  _order_id uuid,
  _price numeric,
  _note text
) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  _row public.talent_custom_orders;
  _currency text;
begin
  select * into _row from public.talent_custom_orders where id = _order_id for update;
  if not found or not public.has_permission(_row.business_id, 'orders.manage') then
    raise exception 'You do not have access to this custom order.' using errcode = 'B0002';
  end if;
  if _row.status not in ('requested', 'quoted') then
    raise exception 'This order already has an answer.' using errcode = 'B0001';
  end if;
  if _price is null or _price <= 0 or _price > 100000000 then
    raise exception 'Enter a price above zero.' using errcode = 'B0001';
  end if;
  select coalesce(nullif(btrim(b.currency), ''), 'USD') into _currency
  from public.businesses b where b.id = _row.business_id;
  update public.talent_custom_orders
  set status = 'quoted', quoted_price = round(_price, 2), currency = _currency,
      quote_note = nullif(left(btrim(coalesce(_note, '')), 500), ''), quoted_at = now()
  where id = _order_id;
  perform public.custom_order_note(
    _order_id, 'Price sent: ' || _currency || ' ' || to_char(round(_price, 2), 'FM999999999990.00')
  );
end;
$$;

-- The talent moves an order along, or declines or cancels it.
create or replace function public.set_talent_custom_order_status(_order_id uuid, _status text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  _row public.talent_custom_orders;
  _allowed boolean;
  _label text;
begin
  select * into _row from public.talent_custom_orders where id = _order_id for update;
  if not found or not public.has_permission(_row.business_id, 'orders.manage') then
    raise exception 'You do not have access to this custom order.' using errcode = 'B0002';
  end if;
  if _row.status = _status then
    return;
  end if;
  _allowed := case _status
    when 'declined' then _row.status in ('requested', 'quoted')
    when 'in_progress' then _row.status = 'accepted'
    when 'ready' then _row.status in ('accepted', 'in_progress')
    when 'completed' then _row.status in ('in_progress', 'ready')
    when 'cancelled' then _row.status in ('accepted', 'in_progress', 'ready')
    else false
  end;
  if not _allowed then
    raise exception 'That step is not available for this order now.' using errcode = 'B0001';
  end if;
  if _status = 'completed' and _row.payment_status <> 'paid' then
    raise exception 'Record the payment before you mark the order completed.'
      using errcode = 'B0001';
  end if;
  update public.talent_custom_orders
  set status = _status,
      completed_at = case when _status = 'completed' then now() else completed_at end
  where id = _order_id;
  _label := case _status
    when 'declined' then 'The talent declined this order.'
    when 'in_progress' then 'The talent started making this order.'
    when 'ready' then 'The order is ready.'
    when 'completed' then 'The order is completed.'
    else 'The talent cancelled this order.'
  end;
  perform public.custom_order_note(_order_id, _label);
end;
$$;

-- The talent records that they received payment, outside the platform.
create or replace function public.record_talent_custom_order_payment(_order_id uuid, _note text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  _row public.talent_custom_orders;
begin
  select * into _row from public.talent_custom_orders where id = _order_id for update;
  if not found or not public.has_permission(_row.business_id, 'payments.record') then
    raise exception 'You do not have access to record payments.' using errcode = 'B0002';
  end if;
  if _row.payment_status = 'paid' then
    return;
  end if;
  if _row.status not in ('accepted', 'in_progress', 'ready') then
    raise exception 'Record payment once the customer has accepted the price.'
      using errcode = 'B0001';
  end if;
  update public.talent_custom_orders
  set payment_status = 'paid', payment_recorded_at = now(), payment_recorded_by = auth.uid(),
      payment_note = nullif(left(btrim(coalesce(_note, '')), 300), '')
  where id = _order_id;
  insert into public.audit_logs (business_id, user_id, action, entity_type, entity_id, summary)
  values (
    _row.business_id, auth.uid(), 'custom_order.payment_recorded', 'talent_custom_order',
    _order_id, 'Payment recorded for a custom order'
  );
  perform public.custom_order_note(_order_id, 'The talent recorded your payment as received.');
end;
$$;

-- The customer accepts or turns down a price, or cancels before accepting.
create or replace function public.respond_my_custom_order(_order_id uuid, _action text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  _row public.talent_custom_orders;
begin
  select * into _row from public.talent_custom_orders where id = _order_id for update;
  if not found or auth.uid() is null or _row.customer_user_id <> auth.uid() then
    raise exception 'You do not have access to this custom order.' using errcode = 'B0002';
  end if;
  if _action = 'accept' then
    if _row.status = 'accepted' then
      return;
    end if;
    if _row.status <> 'quoted' then
      raise exception 'There is no price to accept yet.' using errcode = 'B0001';
    end if;
    update public.talent_custom_orders set status = 'accepted', accepted_at = now()
    where id = _order_id;
    perform public.custom_order_note(_order_id, 'The customer accepted the price.');
    perform public.notify_talent(
      _row.business_id, 'custom_order', 'Custom order accepted',
      _row.customer_name || ' accepted your price',
      (select id from public.conversations
       where subject_kind = 'custom_order' and subject_id = _order_id)
    );
  elsif _action = 'cancel' then
    if _row.status = 'cancelled' then
      return;
    end if;
    if _row.status not in ('requested', 'quoted') then
      raise exception 'Message the talent to change an order they are already making.'
        using errcode = 'B0001';
    end if;
    update public.talent_custom_orders set status = 'cancelled' where id = _order_id;
    perform public.custom_order_note(_order_id, 'The customer cancelled this request.');
  else
    raise exception 'Choose accept or cancel.' using errcode = 'B0001';
  end if;
end;
$$;

-- Status notes count as unread for both sides.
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
          and m.sender_side in ('system', case when _business_id is null then 'business' else 'customer' end)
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


-- 2. The shopper's own orders across every shop -----------------------------

create or replace function public.get_my_shop_orders()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((
    select jsonb_agg(x.item order by x.created_at desc)
    from (
      select o.created_at, jsonb_build_object(
        'reference', o.reference,
        'store_slug', sf.slug,
        'store_name', coalesce(nullif(btrim(sf.store_name), ''), b.name),
        'fulfilment_status', o.fulfilment_status,
        'payment_status', o.payment_status,
        'fulfilment_method', o.fulfilment_method,
        'total', o.total,
        'currency', o.currency,
        'created_at', o.created_at
      ) as item
      from public.store_orders o
      join public.businesses b on b.id = o.business_id
      join public.storefronts sf on sf.business_id = o.business_id
      where o.shopper_user_id = auth.uid()
      order by o.created_at desc
      limit 50
    ) x
  ), '[]'::jsonb)
  where auth.uid() is not null
$$;

-- 3. Custom orders in the customer's requests --------------------------------

create or replace function public.get_my_talent_custom_orders()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', o.id,
      'status', o.status,
      'created_at', o.created_at,
      'product_name', o.product_name,
      'description', o.description,
      'needed_by', o.needed_by,
      'fulfilment', o.fulfilment,
      'quoted_price', o.quoted_price,
      'currency', o.currency,
      'quote_note', o.quote_note,
      'payment_status', o.payment_status,
      'talent_name', coalesce(tp.display_name, b.name),
      'talent_slug', case when tp.is_published then tp.slug end,
      'conversation_id', c.id
    ) order by o.created_at desc)
    from public.talent_custom_orders o
    join public.businesses b on b.id = o.business_id
    left join public.talent_profiles tp on tp.business_id = o.business_id
    left join public.conversations c on c.subject_kind = 'custom_order' and c.subject_id = o.id
    where o.customer_user_id = auth.uid()
  ), '[]'::jsonb)
  where auth.uid() is not null
$$;

revoke all on function public.request_custom_order(text, uuid, text, text, text, date, text, boolean)
  from public, anon;
grant execute on function public.request_custom_order(text, uuid, text, text, text, date, text, boolean)
  to authenticated;
revoke all on function public.list_talent_custom_orders(uuid) from public, anon;
grant execute on function public.list_talent_custom_orders(uuid) to authenticated;
revoke all on function public.quote_talent_custom_order(uuid, numeric, text) from public, anon;
grant execute on function public.quote_talent_custom_order(uuid, numeric, text) to authenticated;
revoke all on function public.set_talent_custom_order_status(uuid, text) from public, anon;
grant execute on function public.set_talent_custom_order_status(uuid, text) to authenticated;
revoke all on function public.record_talent_custom_order_payment(uuid, text) from public, anon;
grant execute on function public.record_talent_custom_order_payment(uuid, text) to authenticated;
revoke all on function public.respond_my_custom_order(uuid, text) from public, anon;
grant execute on function public.respond_my_custom_order(uuid, text) to authenticated;
revoke all on function public.get_my_shop_orders() from public, anon;
grant execute on function public.get_my_shop_orders() to authenticated;
revoke all on function public.get_my_talent_custom_orders() from public, anon;
grant execute on function public.get_my_talent_custom_orders() to authenticated;
