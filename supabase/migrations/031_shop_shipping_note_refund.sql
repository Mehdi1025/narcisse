-- 031 — note expédition client, statut remboursement, payment intent

alter table public.shop_orders add column if not exists shipping_note text;
alter table public.shop_orders add column if not exists stripe_payment_intent_id text;

alter type public.shop_payment_status add value if not exists 'refunding';

create index if not exists shop_orders_stripe_pi_idx on public.shop_orders (stripe_payment_intent_id)
  where stripe_payment_intent_id is not null;

drop function if exists public.employee_transition_shop_order(uuid, public.shop_order_status, text, text);

create or replace function public.employee_transition_shop_order(
  p_order_id uuid,
  p_status public.shop_order_status,
  p_confirm_name text default null,
  p_shipping_note text default null
)
returns public.shop_orders
language plpgsql
security definer
set search_path = public
as $$
declare
  o public.shop_orders%rowtype;
  ship_note text;
begin
  if not public.has_boutique_skill() then
    raise exception 'Accès réservé à l''équipe boutique';
  end if;

  select * into o from public.shop_orders where id = p_order_id for update;
  if not found then
    raise exception 'Commande introuvable';
  end if;

  if o.payment_status <> 'paid' then
    raise exception 'Commande non payée';
  end if;

  if p_status = 'preparing' and o.status in ('paid', 'preparing') then
    null;
  elsif p_status = 'ready_pickup' and o.fulfillment = 'pickup' and o.status in ('preparing', 'paid') then
    null;
  elsif p_status = 'shipped' and o.fulfillment = 'shipping' and o.status in ('preparing', 'paid') then
    null;
  elsif p_status = 'delivered' and o.fulfillment = 'pickup' and o.status = 'ready_pickup' then
    if public.normalize_person_name(p_confirm_name) <> public.normalize_person_name(o.customer_name) then
      raise exception 'Le nom ne correspond pas à la commande';
    end if;
  elsif p_status = 'delivered' and o.fulfillment = 'shipping' and o.status = 'shipped' then
    null;
  else
    raise exception 'Transition non autorisée';
  end if;

  ship_note := nullif(trim(coalesce(p_shipping_note, '')), '');

  update public.shop_orders
  set
    status = p_status,
    shipping_note = case
      when p_status = 'shipped' and ship_note is not null then ship_note
      else shipping_note
    end,
    updated_at = now()
  where id = p_order_id
  returning * into o;

  return o;
end;
$$;

grant execute on function public.employee_transition_shop_order(uuid, public.shop_order_status, text, text) to authenticated;

drop function if exists public.complete_shop_order_payment(uuid, text);

create or replace function public.complete_shop_order_payment(
  p_order_id uuid,
  p_stripe_session_id text default null,
  p_stripe_payment_intent_id text default null
)
returns public.shop_orders
language plpgsql
security definer
set search_path = public
as $$
declare
  o public.shop_orders%rowtype;
begin
  select * into o from public.shop_orders where id = p_order_id for update;
  if not found then
    raise exception 'Commande introuvable';
  end if;
  if o.payment_status = 'paid' then
    return o;
  end if;

  if o.status in ('cancelled', 'refunded')
     or o.payment_status in ('failed', 'refunded') then
    raise exception 'Commande annulée — paiement refusé';
  end if;

  if o.status <> 'pending_payment' then
    raise exception 'Statut commande incompatible avec le paiement';
  end if;

  perform public.commit_reserved_stock_for_order(p_order_id);

  update public.shop_orders
  set
    status = 'preparing'::public.shop_order_status,
    payment_status = 'paid',
    stripe_checkout_session_id = coalesce(p_stripe_session_id, stripe_checkout_session_id),
    stripe_payment_intent_id = coalesce(nullif(trim(p_stripe_payment_intent_id), ''), stripe_payment_intent_id),
    paid_at = coalesce(paid_at, now())
  where id = p_order_id
  returning * into o;

  return o;
end;
$$;

grant execute on function public.complete_shop_order_payment(uuid, text, text) to service_role;