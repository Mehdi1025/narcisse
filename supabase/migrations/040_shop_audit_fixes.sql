-- 040 — Audit boutique (déc. 2026) : sécurité EXECUTE, rate limit, ORDER_CANCELLED, refunded_at

-- ── Colonnes boutique ──
alter table public.shop_orders add column if not exists refunded_at timestamptz;

-- ── Rate limit : fenêtre paramétrable (correctif 8) ──
create or replace function public.check_rate_limit(
  p_bucket text,
  p_max_hits int,
  p_window_seconds int default 60
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  win timestamptz := to_timestamp(
    floor(extract(epoch from now()) / greatest(p_window_seconds, 1))
    * greatest(p_window_seconds, 1)
  );
  cnt int;
begin
  delete from public.api_rate_limits where window_start < now() - interval '2 hours';

  insert into public.api_rate_limits (bucket, window_start, hit_count)
  values (p_bucket, win, 1)
  on conflict (bucket, window_start) do update
    set hit_count = public.api_rate_limits.hit_count + 1
  returning hit_count into cnt;

  return cnt <= p_max_hits;
end;
$$;

-- ── Paiement commande : code ORDER_CANCELLED (correctifs 1 / 6) ──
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
    raise exception 'ORDER_CANCELLED' using errcode = 'P0001';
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

-- Anciennes surcharges RPC ateliers (ne plus exposer)
drop function if exists public.confirm_workshop_registration_payment(uuid, text);

-- ═════ Durcissement EXECUTE : toutes les fonctions SECURITY DEFINER du schéma public ═════
do $$
declare
  r record;
begin
  for r in
    select p.oid::regprocedure as func_sig
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.prosecdef
  loop
    execute format('revoke all on function %s from public', r.func_sig);
    execute format('revoke all on function %s from anon', r.func_sig);
    execute format('revoke all on function %s from authenticated', r.func_sig);
  end loop;
end
$$;

-- service_role uniquement (appels createAdminClient / cron / webhook)
grant execute on function public.check_rate_limit(text, int, int) to service_role;

grant execute on function public.complete_shop_order_payment(uuid, text, text) to service_role;

grant execute on function public.restore_stock_for_paid_order(uuid, text) to service_role;

grant execute on function public.reserve_stock_for_order(uuid, int) to service_role;
grant execute on function public.commit_reserved_stock_for_order(uuid) to service_role;
grant execute on function public.release_stock_reservation_for_order(uuid, text) to service_role;
grant execute on function public.release_expired_stock_reservations() to service_role;
grant execute on function public.generate_shop_order_number() to service_role;

grant execute on function public.get_shop_order_by_tracking_token(text) to service_role;

grant execute on function public.register_for_workshop(uuid, text, text, text) to service_role;
grant execute on function public.start_paid_workshop_registration(uuid, text, text, text) to service_role;
grant execute on function public.confirm_workshop_registration_payment(uuid, text, text) to service_role;
grant execute on function public.cancel_workshop_registration_pending(uuid) to service_role;
grant execute on function public.renumber_workshop_waitlist(uuid) to service_role;
grant execute on function public.promote_workshop_waitlist(uuid) to service_role;
grant execute on function public.list_workshop_reminder_registration_ids() to service_role;

grant execute on function public.create_salon_reservation(text, text, text, text, timestamptz, text, public.reservation_source) to service_role;
grant execute on function public.list_salon_reminder_reservation_ids() to service_role;

-- authenticated (+ service_role si besoin outillage)
grant execute on function public.has_boutique_skill() to authenticated;
grant execute on function public.employee_list_shop_orders() to authenticated;
grant execute on function public.employee_transition_shop_order(uuid, public.shop_order_status, text, text) to authenticated;
grant execute on function public.employee_pickup_by_order_number(text, text) to authenticated;

grant execute on function public.assign_salon_reservation(uuid, text) to authenticated;
grant execute on function public.salon_can_assign_worker(text, text, timestamptz, timestamptz, uuid) to authenticated;

grant execute on function public.adjust_product_stock(uuid, int, public.stock_movement_reason, text) to authenticated;
grant execute on function public.set_product_stock(uuid, int, text) to authenticated;
grant execute on function public.admin_list_workshops() to authenticated;
grant execute on function public.admin_review_workshop(uuid, text, text) to authenticated;
grant execute on function public.get_my_profile() to authenticated;

-- salon_buffer_minutes (pas security definer, mais retirer anon / public)
revoke all on function public.salon_buffer_minutes() from public, anon;
grant execute on function public.salon_buffer_minutes() to authenticated, service_role;

-- service_role sur les RPC admin internes (doublon harmless avec grants ci-dessus)
grant execute on function public.has_boutique_skill() to service_role;
grant execute on function public.employee_list_shop_orders() to service_role;
grant execute on function public.employee_transition_shop_order(uuid, public.shop_order_status, text, text) to service_role;
grant execute on function public.employee_pickup_by_order_number(text, text) to service_role;
grant execute on function public.assign_salon_reservation(uuid, text) to service_role;
grant execute on function public.salon_can_assign_worker(text, text, timestamptz, timestamptz, uuid) to service_role;
grant execute on function public.adjust_product_stock(uuid, int, public.stock_movement_reason, text) to service_role;
grant execute on function public.set_product_stock(uuid, int, text) to service_role;
grant execute on function public.admin_list_workshops() to service_role;
grant execute on function public.admin_review_workshop(uuid, text, text) to service_role;
grant execute on function public.get_my_profile() to service_role;