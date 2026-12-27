-- 051 — Lot R2 : commissions et relevés prestataires

do $$
begin
  if not exists (select 1 from pg_type t join pg_namespace n on n.oid = t.typnamespace where n.nspname = 'public' and t.typname = 'prestataire_statement_status') then
    create type public.prestataire_statement_status as enum ('brouillon', 'valide', 'paye');
  end if;
end;
$$;

alter table public.workers
  add column if not exists commission_rate numeric(5, 2) check (commission_rate is null or (commission_rate >= 0 and commission_rate <= 100));

create table if not exists public.worker_service_rates (
  worker_id text not null references public.workers (id) on delete cascade,
  service_id text not null references public.services (id) on delete cascade,
  rate numeric(5, 2) not null check (rate >= 0 and rate <= 100),
  primary key (worker_id, service_id)
);

create table if not exists public.prestataire_statements (
  id uuid primary key default gen_random_uuid(),
  worker_id text not null references public.workers (id) on delete restrict,
  period_month date not null check (period_month = date_trunc('month', period_month)::date),
  status public.prestataire_statement_status not null default 'brouillon',
  total_base_cents integer not null default 0,
  total_commission_cents integer not null default 0,
  validated_at timestamptz,
  paid_at timestamptz,
  payment_reference text,
  created_at timestamptz not null default now(),
  unique (worker_id, period_month)
);

create table if not exists public.prestataire_statement_lines (
  id uuid primary key default gen_random_uuid(),
  statement_id uuid not null references public.prestataire_statements (id) on delete cascade,
  reservation_id uuid not null references public.reservations (id) on delete restrict,
  performed_at timestamptz not null,
  service_name text not null,
  base_cents integer not null,
  rate numeric(5, 2) not null,
  commission_cents integer not null,
  unique (statement_id, reservation_id)
);

alter table public.expenses
  add column if not exists prestataire_statement_id uuid references public.prestataire_statements (id) on delete set null;

create unique index if not exists expenses_prestataire_statement_uidx
  on public.expenses (prestataire_statement_id)
  where prestataire_statement_id is not null;

alter table public.worker_service_rates enable row level security;
alter table public.prestataire_statements enable row level security;
alter table public.prestataire_statement_lines enable row level security;

revoke all on table public.worker_service_rates from anon, authenticated;
revoke all on table public.prestataire_statements from anon, authenticated;
revoke all on table public.prestataire_statement_lines from anon, authenticated;

create or replace function public.build_prestataire_statement(p_worker_id text, p_period_month date)
returns uuid
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_month date := date_trunc('month', p_period_month)::date;
  sid uuid;
  st public.prestataire_statements%rowtype;
  r record;
  v_rate numeric(5, 2);
  v_base int;
  v_comm int;
  v_total_base int := 0;
  v_total_comm int := 0;
begin
  select * into st from public.prestataire_statements
  where worker_id = p_worker_id and period_month = v_month for update;
  if found and st.status in ('valide', 'paye') then
    raise exception 'RELEVE_FIGE';
  end if;

  if not found then
    insert into public.prestataire_statements (worker_id, period_month, status)
    values (p_worker_id, v_month, 'brouillon')
    returning id into sid;
  else
    sid := st.id;
    delete from public.prestataire_statement_lines where statement_id = sid;
  end if;

  for r in
    select
      res.id as reservation_id,
      res.start_at as performed_at,
      s.name as service_name,
      s.id as service_id,
      coalesce(sum(fe.amount_cents), 0)::int as base_cents
    from public.reservations res
    join public.services s on s.id = res.service_id
    join public.finance_entries fe on fe.reservation_id = res.id
    where res.worker_id = p_worker_id
      and res.status = 'terminee'
      and fe.kind in ('salon_encaissement', 'ajustement')
      and date_trunc(
        'month',
        timezone('Europe/Paris', fe.recorded_at)
      )::date = v_month
    group by res.id, res.start_at, s.name, s.id
    having count(fe.id) > 0
  loop
    select wsr.rate into v_rate
    from public.worker_service_rates wsr
    where wsr.worker_id = p_worker_id and wsr.service_id = r.service_id;

    if v_rate is null then
      select w.commission_rate into v_rate from public.workers w where w.id = p_worker_id;
    end if;

    if v_rate is null then
      raise exception 'TAUX_MANQUANT';
    end if;

    v_base := r.base_cents;
    v_comm := round((v_base::numeric * v_rate / 100), 0)::int;

    insert into public.prestataire_statement_lines (
      statement_id, reservation_id, performed_at, service_name, base_cents, rate, commission_cents
    ) values (
      sid, r.reservation_id, r.performed_at, r.service_name, v_base, v_rate, v_comm
    );

    v_total_base := v_total_base + v_base;
    v_total_comm := v_total_comm + v_comm;
  end loop;

  update public.prestataire_statements
  set total_base_cents = v_total_base, total_commission_cents = v_total_comm, status = 'brouillon'
  where id = sid;

  return sid;
end;
$$;

create or replace function public.validate_prestataire_statement(p_statement_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  st public.prestataire_statements%rowtype;
begin
  select * into st from public.prestataire_statements where id = p_statement_id for update;
  if not found then raise exception 'RELEVE_INTROUVABLE'; end if;
  if st.status <> 'brouillon' then raise exception 'RELEVE_FIGE'; end if;
  update public.prestataire_statements
  set status = 'valide', validated_at = now()
  where id = p_statement_id;
end;
$$;

create or replace function public.pay_prestataire_statement(p_statement_id uuid, p_payment_reference text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  st public.prestataire_statements%rowtype;
  wname text;
begin
  select * into st from public.prestataire_statements where id = p_statement_id for update;
  if not found then raise exception 'RELEVE_INTROUVABLE'; end if;
  if st.status = 'paye' then raise exception 'RELEVE_DEJA_PAYE'; end if;
  if st.status <> 'valide' then raise exception 'RELEVE_NON_VALIDE'; end if;

  if exists (select 1 from public.expenses e where e.prestataire_statement_id = p_statement_id) then
    raise exception 'DEPENSE_DEJA_CREEE';
  end if;

  select name into wname from public.workers where id = st.worker_id;

  update public.prestataire_statements
  set status = 'paye', paid_at = now(), payment_reference = coalesce(nullif(trim(p_payment_reference), ''), payment_reference)
  where id = p_statement_id;

  if st.total_commission_cents > 0 then
    insert into public.expenses (
      spent_on, label, category, amount_cents, supplier, payment_method, prestataire_statement_id, note
    ) values (
      (st.period_month + interval '1 month' + interval '4 days')::date,
      'Commissions — ' || coalesce(wname, st.worker_id),
      'commissions_prestataires',
      st.total_commission_cents,
      coalesce(wname, ''),
      'virement',
      p_statement_id,
      coalesce('Réf. ' || nullif(trim(p_payment_reference), ''), '')
    );
  end if;
end;
$$;

revoke all on function public.build_prestataire_statement(text, date) from public, anon, authenticated;
revoke all on function public.validate_prestataire_statement(uuid) from public, anon, authenticated;
revoke all on function public.pay_prestataire_statement(uuid, text) from public, anon, authenticated;
grant execute on function public.build_prestataire_statement(text, date) to service_role;
grant execute on function public.validate_prestataire_statement(uuid) to service_role;
grant execute on function public.pay_prestataire_statement(uuid, text) to service_role;

do $$
declare
  r record;
begin
  for r in
    select p.oid::regprocedure as func_sig
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prosecdef and has_function_privilege('anon', p.oid, 'EXECUTE')
  loop
    raise exception '051: fonction SECURITY DEFINER exécutable par anon: %', r.func_sig;
  end loop;

  if has_table_privilege('anon', 'public.prestataire_statements'::regclass, 'SELECT')
     or has_table_privilege('authenticated', 'public.prestataire_statements'::regclass, 'SELECT') then
    raise exception '051: prestataire_statements lisible anon/auth';
  end if;
end;
$$;