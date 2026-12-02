-- 030 — refuser de valider le paiement d'une commande annulée (webhook doit rembourser)

create or replace function public.complete_shop_order_payment(
  p_order_id uuid,
  p_stripe_session_id text default null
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
    paid_at = coalesce(paid_at, now())
  where id = p_order_id
  returning * into o;

  return o;
end;
$$;