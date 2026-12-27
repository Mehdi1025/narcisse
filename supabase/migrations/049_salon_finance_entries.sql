-- 049 — Lot Q4 : encaissements salon + vue consolidée finances

drop view if exists public.finance_entries_all;
drop table if exists public.finance_entries cascade;

create table public.finance_entries (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('salon_encaissement', 'ajustement')),
  amount_cents integer not null,
  currency text not null default 'EUR',
  reservation_id uuid references public.reservations (id) on delete set null,
  payment_method text not null check (payment_method in ('carte', 'especes', 'autre', 'offert')),
  note text not null default '',
  recorded_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  constraint finance_entries_amount_nonzero check (
    amount_cents <> 0
    or (kind = 'salon_encaissement' and payment_method = 'offert')
  )
);

alter table public.workshop_registrations
  add column if not exists amount_paid_cents integer check (amount_paid_cents is null or amount_paid_cents >= 0);

update public.workshop_registrations wr
set amount_paid_cents = w.price_cents
from public.workshops w
where w.id = wr.workshop_id
  and wr.paid_at is not null
  and wr.amount_paid_cents is null
  and wr.status not in ('cancelled', 'pending_payment');

create index finance_entries_recorded_at_idx on public.finance_entries (recorded_at desc);
create index finance_entries_reservation_idx on public.finance_entries (reservation_id) where reservation_id is not null;

alter table public.finance_entries enable row level security;

create or replace view public.finance_entries_all as
select
  fe.id,
  'salon'::text as channel,
  coalesce(s.pole, 'physique')::text as pole,
  fe.kind,
  fe.amount_cents,
  fe.payment_method,
  fe.recorded_at,
  fe.reservation_id as ref_id,
  'reservation'::text as ref_type,
  coalesce(fe.note, '') as label
from public.finance_entries fe
left join public.reservations r on r.id = fe.reservation_id
left join public.services s on s.id = r.service_id

union all

select
  o.id,
  'boutique'::text,
  'boutique'::text,
  'boutique_encaissement'::text,
  o.total_cents,
  'carte'::text,
  o.paid_at,
  o.id,
  'shop_order'::text,
  o.order_number
from public.shop_orders o
where o.payment_status in ('paid', 'refunded')
  and o.paid_at is not null

union all

select
  o.id,
  'boutique'::text,
  'boutique'::text,
  'boutique_remboursement'::text,
  -o.total_cents,
  'carte'::text,
  o.refunded_at,
  o.id,
  'shop_order'::text,
  o.order_number
from public.shop_orders o
where o.refunded_at is not null

union all

select
  wr.id,
  'atelier'::text,
  'sociale'::text,
  'atelier_encaissement'::text,
  coalesce(wr.amount_paid_cents, w.price_cents),
  'carte'::text,
  wr.paid_at,
  wr.id,
  'workshop_registration'::text,
  w.title
from public.workshop_registrations wr
join public.workshops w on w.id = wr.workshop_id
where wr.paid_at is not null
  and wr.status not in ('cancelled', 'pending_payment')

union all

select
  wr.id,
  'atelier'::text,
  'sociale'::text,
  'atelier_remboursement'::text,
  -coalesce(wr.amount_paid_cents, w.price_cents),
  'carte'::text,
  wr.refunded_at,
  wr.id,
  'workshop_registration'::text,
  w.title
from public.workshop_registrations wr
join public.workshops w on w.id = wr.workshop_id
where wr.refunded_at is not null;

revoke all on public.finance_entries_all from public, anon, authenticated;
grant select on public.finance_entries_all to service_role;

drop function if exists public.transition_salon_reservation(uuid, public.reservation_status, text);

create or replace function public.transition_salon_reservation(
  p_id uuid,
  p_status public.reservation_status,
  p_note text default null,
  p_amount_cents integer default null,
  p_payment_method text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  r public.reservations%rowtype;
  admin boolean := public.is_admin();
  mine boolean;
  amt int := null;
  meth text := null;
begin
  if p_status = 'confirmee' then
    raise exception 'Transition interdite — utilisez l''affectation';
  end if;

  select * into r from public.reservations where id = p_id for update;
  if not found then raise exception 'Réservation introuvable'; end if;

  mine := r.worker_id is not null and r.worker_id = public.current_worker_id();

  if p_status in ('en_cours', 'absence', 'terminee') and r.worker_id is null then
    raise exception 'Affectation requise';
  end if;

  if admin then
    if r.status = 'confirmee' and p_status not in ('en_cours', 'annulee', 'absence') then
      raise exception 'Transition non autorisée';
    elsif r.status = 'en_cours' and p_status <> 'terminee' then
      raise exception 'Transition non autorisée';
    elsif r.status = 'a_affecter' and p_status <> 'annulee' then
      raise exception 'Transition non autorisée';
    elsif r.status not in ('confirmee', 'en_cours', 'a_affecter') then
      raise exception 'Transition non autorisée';
    end if;
  elsif public.is_prestataire() and mine then
    if p_status = 'annulee' then raise exception 'Transition non autorisée'; end if;
    if r.status = 'confirmee' and p_status not in ('en_cours', 'absence') then
      raise exception 'Transition non autorisée';
    elsif r.status = 'en_cours' and p_status <> 'terminee' then
      raise exception 'Transition non autorisée';
    elsif r.status not in ('confirmee', 'en_cours') then
      raise exception 'Transition non autorisée';
    end if;
  else
    raise exception 'Accès refusé';
  end if;

  if p_status in ('en_cours', 'terminee') and r.worker_id is not null then
    perform pg_advisory_xact_lock(hashtext('salon_worker_' || r.worker_id));
  end if;

  if p_status = 'terminee' then
    if admin then
      amt := p_amount_cents;
      meth := nullif(trim(coalesce(p_payment_method, '')), '');
      if amt is null or amt < 0 then raise exception 'ENCAISSEMENT_REQUIS'; end if;
      if amt = 0 then
        if meth is distinct from 'offert' then raise exception 'MOYEN_PAIEMENT_INVALIDE'; end if;
      elsif meth is null or meth not in ('carte', 'especes', 'autre') then
        raise exception 'MOYEN_PAIEMENT_INVALIDE';
      end if;
    elsif public.is_prestataire() then
      amt := p_amount_cents;
      meth := nullif(trim(coalesce(p_payment_method, '')), '');
      if amt is not null and amt > 0 then
        if meth is null or meth not in ('carte', 'especes', 'autre') then raise exception 'MOYEN_PAIEMENT_INVALIDE'; end if;
      else
        amt := null;
        meth := null;
      end if;
    end if;
  end if;

  update public.reservations
  set
    status = p_status,
    worker_id = case when p_status = 'annulee' and admin then null else worker_id end,
    note = case
      when p_note is not null and trim(p_note) <> '' then
        trim(both E'\n' from coalesce(note, '') || E'\n' || trim(p_note))
      else note
    end
  where id = p_id
  returning * into r;

  if p_status = 'terminee' and amt is not null and meth is not null and (amt > 0 or meth = 'offert') then
    if not exists (select 1 from public.finance_entries where reservation_id = r.id and kind = 'salon_encaissement') then
      insert into public.finance_entries (kind, amount_cents, reservation_id, payment_method, recorded_at)
      values ('salon_encaissement', amt, r.id, meth, now());
    end if;
  end if;

  return jsonb_build_object('id', r.id, 'status', r.status, 'worker_id', r.worker_id);
end;
$$;

revoke all on function public.transition_salon_reservation(uuid, public.reservation_status, text, integer, text) from public, anon;
grant execute on function public.transition_salon_reservation(uuid, public.reservation_status, text, integer, text) to authenticated, service_role;

drop function if exists public.confirm_workshop_registration_payment(uuid, text, text);

create or replace function public.confirm_workshop_registration_payment(
  p_registration_id uuid,
  p_stripe_session_id text default null,
  p_stripe_payment_intent_id text default null,
  p_amount_cents integer default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  r public.workshop_registrations%rowtype;
  w public.workshops%rowtype;
  taken int;
  st public.workshop_registration_status;
  pos int;
  amt int;
begin
  select * into r from workshop_registrations where id = p_registration_id for update;
  if not found then
    raise exception 'Inscription introuvable';
  end if;

  if r.status in ('registered', 'waitlist', 'attended') and r.paid_at is not null then
    return jsonb_build_object('id', r.id, 'status', r.status, 'waitlist_position', r.waitlist_position, 'already', true);
  end if;

  if r.status <> 'pending_payment' then
    raise exception 'Inscription non en attente de paiement';
  end if;

  select * into w from workshops where id = r.workshop_id;
  if w.status <> 'published' or w.ends_at <= now() then
    raise exception 'Atelier indisponible';
  end if;

  amt := coalesce(p_amount_cents, w.price_cents);
  if amt is null or amt < 0 then
    raise exception 'Montant atelier invalide';
  end if;

  select count(*)::int into taken from workshop_registrations
    where workshop_id = r.workshop_id and status in ('registered', 'attended');

  if taken < w.capacity then
    st := 'registered';
    pos := null;
  else
    st := 'waitlist';
    select coalesce(max(waitlist_position), 0) + 1 into pos from workshop_registrations
      where workshop_id = r.workshop_id and status = 'waitlist';
  end if;

  update workshop_registrations
  set
    status = st,
    waitlist_position = pos,
    paid_at = coalesce(paid_at, now()),
    amount_paid_cents = coalesce(amount_paid_cents, amt),
    stripe_checkout_session_id = coalesce(nullif(trim(p_stripe_session_id), ''), stripe_checkout_session_id),
    stripe_payment_intent_id = coalesce(nullif(trim(p_stripe_payment_intent_id), ''), stripe_payment_intent_id)
  where id = p_registration_id
  returning * into r;

  return jsonb_build_object('id', r.id, 'status', st, 'waitlist_position', pos);
end;
$$;

revoke all on function public.confirm_workshop_registration_payment(uuid, text, text, integer) from public, anon, authenticated;
grant execute on function public.confirm_workshop_registration_payment(uuid, text, text, integer) to service_role;

-- ─── Assertion lot Q (049) ───
do $$
declare
  r record;
  v_missing text;
begin
  for r in
    select p.oid::regprocedure as func_sig
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prosecdef and has_function_privilege('anon', p.oid, 'EXECUTE')
  loop
    raise exception '049: fonction SECURITY DEFINER exécutable par anon: %', r.func_sig;
  end loop;

  for r in
    select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in ('is_admin', 'is_employee', 'is_prestataire', 'current_worker_id', 'current_app_role')
      and not has_function_privilege('authenticated', p.oid, 'EXECUTE')
  loop
    raise exception '049: helper % non exécutable par authenticated', r.proname;
  end loop;

  select string_agg(c.relname, ', ' order by c.relname) into v_missing
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind in ('r', 'p')
    and not (
      has_table_privilege('service_role', c.oid, 'SELECT')
      and has_table_privilege('service_role', c.oid, 'INSERT')
      and has_table_privilege('service_role', c.oid, 'UPDATE')
      and has_table_privilege('service_role', c.oid, 'DELETE')
    );
  if v_missing is not null then
    raise exception '049: droits service_role manquants sur : %', v_missing;
  end if;

  if has_table_privilege('anon', 'public.finance_entries'::regclass, 'SELECT')
     or has_table_privilege('authenticated', 'public.finance_entries'::regclass, 'SELECT') then
    raise exception '049: finance_entries ne doit pas être lisible par anon/authenticated';
  end if;
  if has_table_privilege('anon', 'public.finance_entries_all'::regclass, 'SELECT')
     or has_table_privilege('authenticated', 'public.finance_entries_all'::regclass, 'SELECT') then
    raise exception '049: finance_entries_all ne doit pas être lisible par anon/authenticated';
  end if;
  if not has_table_privilege('service_role', 'public.finance_entries_all'::regclass, 'SELECT') then
    raise exception '049: service_role doit lire finance_entries_all';
  end if;
end;
$$;