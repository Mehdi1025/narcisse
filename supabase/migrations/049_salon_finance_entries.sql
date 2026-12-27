-- 049 — Lot Q4 : encaissements salon (finance_entries)

create table if not exists public.finance_entries (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('salon_encaissement', 'ajustement')),
  amount_cents integer not null,
  currency text not null default 'EUR',
  reservation_id uuid references public.reservations (id) on delete set null,
  payment_method text not null default 'especes',
  note text not null default '',
  recorded_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  constraint finance_entries_amount_nonzero check (amount_cents <> 0)
);

create index if not exists finance_entries_recorded_at_idx on public.finance_entries (recorded_at desc);
create index if not exists finance_entries_reservation_idx on public.finance_entries (reservation_id) where reservation_id is not null;

alter table public.finance_entries enable row level security;

do $$
begin
  if not has_table_privilege('service_role', 'public.finance_entries', 'SELECT') then
    raise exception '049: service_role doit avoir SELECT sur finance_entries';
  end if;
end;
$$;