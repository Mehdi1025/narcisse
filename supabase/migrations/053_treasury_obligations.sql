-- 053 — Lot R4 : trésorerie, obligations, pilotage (données) + ajustement RDV sécurisé

do $$
begin
  if not exists (
    select 1 from pg_type t join pg_namespace n on n.oid = t.typnamespace
    where n.nspname = 'public' and t.typname = 'obligation_category'
  ) then
    create type public.obligation_category as enum (
      'fiscal', 'social', 'assurance', 'bail', 'hygiene', 'autre'
    );
  end if;
  if not exists (
    select 1 from pg_type t join pg_namespace n on n.oid = t.typnamespace
    where n.nspname = 'public' and t.typname = 'obligation_recurrence'
  ) then
    create type public.obligation_recurrence as enum ('aucune', 'mensuelle', 'trimestrielle', 'annuelle');
  end if;
end;
$$;

alter table public.services
  add column if not exists consumables_cost_cents integer check (consumables_cost_cents is null or consumables_cost_cents >= 0);

alter table public.products
  add column if not exists cost_cents integer check (cost_cents is null or cost_cents >= 0);

insert into public.shop_settings (key, value) values
  ('treasury_balance_cents', '0'::jsonb),
  ('treasury_balance_date', to_jsonb(current_date::text)),
  ('treasury_alert_cents', '0'::jsonb),
  ('commission_payment_day', '5'::jsonb)
on conflict (key) do nothing;

create table if not exists public.obligations (
  id uuid primary key default gen_random_uuid(),
  label text not null check (char_length(trim(label)) > 0),
  category public.obligation_category not null,
  due_date date not null,
  recurrence public.obligation_recurrence not null default 'aucune',
  remind_days_before integer not null default 7 check (remind_days_before >= 0 and remind_days_before <= 90),
  done_at timestamptz,
  note text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists obligations_due_date_idx on public.obligations (due_date) where done_at is null;

create table if not exists public.cron_alert_sent (
  alert_key text primary key,
  sent_at timestamptz not null default now()
);

alter table public.obligations enable row level security;
alter table public.cron_alert_sent enable row level security;

revoke all on table public.obligations from anon, authenticated;
revoke all on table public.cron_alert_sent from anon, authenticated;

create or replace function public.apply_reservation_ajustement(
  p_reservation_id uuid,
  p_amount_cents integer,
  p_payment_method text,
  p_note text default ''
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  r public.reservations%rowtype;
  v_sum integer;
  eid uuid;
begin
  if p_reservation_id is null then
    raise exception 'DONNEES_INVALIDES';
  end if;
  if p_amount_cents is null or p_amount_cents >= 0 then
    raise exception 'MONTANT_AJUSTEMENT_INVALIDE';
  end if;
  if p_payment_method is null or p_payment_method not in ('carte', 'especes', 'autre') then
    raise exception 'MOYEN_PAIEMENT_INVALIDE';
  end if;

  select * into r from public.reservations where id = p_reservation_id for update;
  if not found then raise exception 'RESERVATION_INTROUVABLE'; end if;
  if r.status <> 'terminee' then raise exception 'RESERVATION_NON_TERMINEE'; end if;

  select coalesce(sum(fe.amount_cents), 0)::int into v_sum
  from public.finance_entries fe
  where fe.reservation_id = p_reservation_id
    and fe.kind in ('salon_encaissement', 'ajustement');

  if v_sum + p_amount_cents < 0 then
    raise exception 'AJUSTEMENT_DEPASSE_ENCAISSE';
  end if;

  insert into public.finance_entries (
    kind, amount_cents, currency, reservation_id, payment_method, note
  ) values (
    'ajustement',
    p_amount_cents,
    'EUR',
    p_reservation_id,
    p_payment_method,
    coalesce(nullif(trim(p_note), ''), '')
  )
  returning id into eid;

  return eid;
end;
$$;

revoke all on function public.apply_reservation_ajustement(uuid, integer, text, text) from public, anon, authenticated;
grant execute on function public.apply_reservation_ajustement(uuid, integer, text, text) to service_role;

create or replace function public.complete_obligation(p_obligation_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  o public.obligations%rowtype;
  nid uuid;
  nd date;
begin
  select * into o from public.obligations where id = p_obligation_id for update;
  if not found then raise exception 'OBLIGATION_INTROUVABLE'; end if;
  if o.done_at is not null then raise exception 'OBLIGATION_DEJA_FAITE'; end if;

  update public.obligations set done_at = now() where id = p_obligation_id;

  if o.recurrence = 'aucune'::public.obligation_recurrence then
    return null;
  end if;

  nd := case o.recurrence
    when 'mensuelle'::public.obligation_recurrence then (o.due_date + interval '1 month')::date
    when 'trimestrielle'::public.obligation_recurrence then (o.due_date + interval '3 months')::date
    when 'annuelle'::public.obligation_recurrence then (o.due_date + interval '1 year')::date
  end;

  insert into public.obligations (label, category, due_date, recurrence, remind_days_before, note)
  values (o.label, o.category, nd, o.recurrence, o.remind_days_before, o.note)
  returning id into nid;

  return nid;
end;
$$;

revoke all on function public.complete_obligation(uuid) from public, anon, authenticated;
grant execute on function public.complete_obligation(uuid) to service_role;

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
      and has_function_privilege('anon', p.oid, 'EXECUTE')
  loop
    raise exception '053: fonction SECURITY DEFINER exécutable par anon: %', r.func_sig;
  end loop;

  if has_table_privilege('anon', 'public.obligations'::regclass, 'SELECT')
     or has_table_privilege('authenticated', 'public.obligations'::regclass, 'SELECT') then
    raise exception '053: obligations lisible anon/auth';
  end if;
end;
$$;