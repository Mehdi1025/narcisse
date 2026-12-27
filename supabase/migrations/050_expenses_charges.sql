-- 050 — Lot R1 : dépenses, charges fixes, bucket justificatifs (rejouable)

do $$
begin
  if not exists (select 1 from pg_type t join pg_namespace n on n.oid = t.typnamespace where n.nspname = 'public' and t.typname = 'expense_category') then
    create type public.expense_category as enum (
      'loyer', 'energie', 'assurances', 'logiciels_abonnements', 'produits_fournitures',
      'marketing', 'honoraires', 'banque', 'impots_taxes', 'commissions_prestataires', 'autres'
    );
  end if;
  if not exists (select 1 from pg_type t join pg_namespace n on n.oid = t.typnamespace where n.nspname = 'public' and t.typname = 'recurring_charge_frequency') then
    create type public.recurring_charge_frequency as enum ('mensuelle', 'trimestrielle', 'annuelle');
  end if;
  if not exists (select 1 from pg_type t join pg_namespace n on n.oid = t.typnamespace where n.nspname = 'public' and t.typname = 'expense_payment_method') then
    create type public.expense_payment_method as enum ('carte', 'virement', 'prelevement', 'especes', 'autre');
  end if;
end;
$$;

create table if not exists public.recurring_charges (
  id uuid primary key default gen_random_uuid(),
  label text not null check (char_length(trim(label)) > 0),
  category public.expense_category not null,
  amount_cents integer not null check (amount_cents > 0),
  frequency public.recurring_charge_frequency not null,
  due_day integer not null check (due_day >= 1 and due_day <= 28),
  start_date date not null,
  end_date date check (end_date is null or end_date >= start_date),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.expenses (
  id uuid primary key default gen_random_uuid(),
  spent_on date not null,
  label text not null check (char_length(trim(label)) > 0),
  category public.expense_category not null,
  amount_cents integer not null check (amount_cents > 0),
  supplier text not null default '',
  payment_method public.expense_payment_method not null,
  recurring_charge_id uuid references public.recurring_charges (id) on delete set null,
  receipt_path text,
  note text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists expenses_spent_on_idx on public.expenses (spent_on desc);
create index if not exists expenses_category_idx on public.expenses (category);
create unique index if not exists expenses_recurring_charge_month_uidx
  on public.expenses (recurring_charge_id, ((date_trunc('month', spent_on::timestamp))::date))
  where recurring_charge_id is not null;

alter table public.recurring_charges enable row level security;
alter table public.expenses enable row level security;

revoke all on table public.recurring_charges from anon, authenticated;
revoke all on table public.expenses from anon, authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'justificatifs',
  'justificatifs',
  false,
  10485760,
  array['application/pdf', 'image/jpeg', 'image/png', 'image/heic', 'image/heif']::text[]
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Échéance charge fixe : mensuelle tout mois ; trimestrielle (Δ mois % 3) ; annuelle (Δ % 12)
create or replace function public.is_recurring_charge_due_month(
  p_frequency public.recurring_charge_frequency,
  p_start_date date,
  p_month date
)
returns boolean
language sql
immutable
set search_path = public
as $$
  with bounds as (
    select
      date_trunc('month', p_month::timestamp)::date as v_month,
      date_trunc('month', p_start_date::timestamp)::date as v_start
  )
  select case
    when p_frequency = 'mensuelle'::public.recurring_charge_frequency then true
    else mod(
      (extract(year from bounds.v_month)::int * 12 + extract(month from bounds.v_month)::int)
      - (extract(year from bounds.v_start)::int * 12 + extract(month from bounds.v_start)::int),
      case p_frequency
        when 'trimestrielle'::public.recurring_charge_frequency then 3
        when 'annuelle'::public.recurring_charge_frequency then 12
      end
    ) = 0
  end
  from bounds;
$$;

create or replace function public.pointer_recurring_charge(p_charge_id uuid, p_month date)
returns uuid
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  c public.recurring_charges%rowtype;
  v_month date := date_trunc('month', p_month)::date;
  v_spent date;
  eid uuid;
begin
  if p_charge_id is null or p_month is null then
    raise exception 'DONNEES_INVALIDES';
  end if;

  select * into c from public.recurring_charges where id = p_charge_id;
  if not found then raise exception 'CHARGE_INTROUVABLE'; end if;
  if not c.active then raise exception 'CHARGE_INACTIVE'; end if;

  if v_month < date_trunc('month', c.start_date)::date then
    raise exception 'MOIS_AVANT_DEBUT';
  end if;
  if c.end_date is not null and v_month > date_trunc('month', c.end_date)::date then
    raise exception 'MOIS_APRES_FIN';
  end if;

  if not public.is_recurring_charge_due_month(c.frequency, c.start_date, p_month) then
    raise exception 'MOIS_HORS_ECHEANCE';
  end if;

  v_spent := make_date(
    extract(year from v_month)::int,
    extract(month from v_month)::int,
    c.due_day
  );

  if exists (
    select 1
    from public.expenses e
    where e.recurring_charge_id = p_charge_id
      and date_trunc('month', e.spent_on::timestamp)::date = v_month
  ) then
    raise exception 'CHARGE_DEJA_POINTEE';
  end if;

  insert into public.expenses (
    spent_on, label, category, amount_cents, supplier, payment_method, recurring_charge_id, note
  ) values (
    v_spent, c.label, c.category, c.amount_cents, '', 'prelevement', p_charge_id, 'Charge fixe pointée'
  )
  returning id into eid;

  return eid;
end;
$$;

revoke all on function public.pointer_recurring_charge(uuid, date) from public, anon, authenticated;
grant execute on function public.pointer_recurring_charge(uuid, date) to service_role;

-- ─── Assertion lot R (050) ───
do $$
declare
  r record;
  v_missing text;
begin
  for r in
    select p.oid::regprocedure as func_sig
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.prosecdef
      and has_function_privilege('anon', p.oid, 'EXECUTE')
  loop
    raise exception '050: fonction SECURITY DEFINER exécutable par anon: %', r.func_sig;
  end loop;

  for r in
    select p.proname
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in ('is_admin', 'is_employee', 'is_prestataire', 'current_worker_id', 'current_app_role')
      and not has_function_privilege('authenticated', p.oid, 'EXECUTE')
  loop
    raise exception '050: helper % non exécutable par authenticated', r.proname;
  end loop;

  select string_agg(c.relname, ', ' order by c.relname)
    into v_missing
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public'
    and c.relkind in ('r', 'p')
    and not (
      has_table_privilege('service_role', c.oid, 'SELECT')
      and has_table_privilege('service_role', c.oid, 'INSERT')
      and has_table_privilege('service_role', c.oid, 'UPDATE')
      and has_table_privilege('service_role', c.oid, 'DELETE')
    );
  if v_missing is not null then
    raise exception '050: droits service_role manquants sur : %', v_missing;
  end if;

  if has_table_privilege('anon', 'public.recurring_charges'::regclass, 'SELECT')
     or has_table_privilege('authenticated', 'public.recurring_charges'::regclass, 'SELECT') then
    raise exception '050: recurring_charges ne doit pas être lisible par anon/authenticated';
  end if;
  if has_table_privilege('anon', 'public.expenses'::regclass, 'SELECT')
     or has_table_privilege('authenticated', 'public.expenses'::regclass, 'SELECT') then
    raise exception '050: expenses ne doit pas être lisible par anon/authenticated';
  end if;

  if not exists (select 1 from storage.buckets where id = 'justificatifs' and public = false) then
    raise exception '050: bucket justificatifs manquant ou non privé';
  end if;
end;
$$;