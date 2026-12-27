-- 043 — Lot P (admin unique, prestataires N) : schéma workers, helpers, retrait boutique employée

-- ─── workers : N prestataires ───
alter table public.workers drop constraint if exists workers_id_check;

do $$
declare
  r record;
begin
  for r in
    select c.conname
    from pg_constraint c
    join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any (c.conkey)
    where c.conrelid = 'public.workers'::regclass
      and c.contype = 'c'
      and a.attname = 'id'
  loop
    execute format('alter table public.workers drop constraint if exists %I', r.conname);
  end loop;
end
$$;

alter table public.workers
  alter column id set default gen_random_uuid()::text;

alter table public.workers
  add column if not exists first_name text,
  add column if not exists last_name text not null default '',
  add column if not exists active boolean not null default true,
  add column if not exists bookable_online boolean not null default true,
  add column if not exists email text,
  add column if not exists phone text,
  add column if not exists color text,
  add column if not exists deactivated_at timestamptz;

update public.workers
set
  first_name = coalesce(
    nullif(split_part(trim(name), ' ', 1), ''),
    trim(name)),
  last_name = case
    when position(' ' in trim(name)) > 0 then trim(substring(trim(name) from position(' ' in trim(name)) + 1))
    else ''
  end
where first_name is null;

alter table public.workers alter column first_name set not null;

update public.workers set active = true, bookable_online = true where id in ('lina', 't2');

alter table public.workshops alter column proposed_by drop not null;

-- ─── profils : admin peut avoir worker_id (propre agenda) ; employee → tout worker actif ───
alter table public.profiles drop constraint if exists profiles_worker_check;

alter table public.profiles add constraint profiles_worker_check check (
  (role = 'admin')
  or (role = 'employee' and worker_id is not null)
);

-- ─── Helpers auth / salon ───
create or replace function public.current_worker_id()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select p.worker_id
  from public.profiles p
  join public.workers w on w.id = p.worker_id
  where p.id = auth.uid()
    and w.active = true;
$$;

create or replace function public.is_employee()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles p
    join public.workers w on w.id = p.worker_id
    where p.id = auth.uid()
      and p.role = 'employee'
      and w.active = true
  );
$$;

create or replace function public.is_prestataire()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.is_employee();
$$;

revoke all on function public.is_employee() from public, anon, authenticated;
revoke all on function public.is_prestataire() from public, anon, authenticated;
revoke all on function public.current_worker_id() from public, anon, authenticated;

grant execute on function public.is_employee() to authenticated, service_role;
grant execute on function public.is_prestataire() to authenticated, service_role;
grant execute on function public.current_worker_id() to authenticated, service_role;

-- ─── Notifications : destinataire prestataire par worker_id ───
alter table public.notifications
  add column if not exists recipient_worker_id text references public.workers (id) on delete cascade;

update public.notifications n
set recipient_worker_id = n.recipient
where n.recipient <> 'admin'
  and exists (select 1 from public.workers w where w.id = n.recipient);

delete from public.notifications where recipient <> 'admin';

drop policy if exists worker_notifications on public.notifications;
drop policy if exists worker_notifications_update on public.notifications;
drop policy if exists prestataire_notifications_select on public.notifications;
drop policy if exists prestataire_notifications_update on public.notifications;

create policy prestataire_notifications_select on public.notifications
  for select to authenticated
  using (public.is_prestataire() and recipient_worker_id = public.current_worker_id());

create policy prestataire_notifications_update on public.notifications
  for update to authenticated
  using (public.is_prestataire() and recipient_worker_id = public.current_worker_id())
  with check (public.is_prestataire() and recipient_worker_id = public.current_worker_id());

-- ─── Tâches internes : plus d'assignation travailleuse ───
update public.tasks set status = 'disponible'::public.task_status
where status in ('demandee', 'attribuee');

update public.tasks set status = 'terminee'::public.task_status
where status = 'validee';

update public.tasks set assignee = null;

-- ─── RPC / policies boutique & ateliers employée (retrait) ───
drop policy if exists shop_orders_boutique_select on public.shop_orders;
drop policy if exists shop_order_lines_boutique_select on public.shop_order_lines;

drop policy if exists worker_workshops_select on public.workshops;
drop policy if exists worker_workshops_insert on public.workshops;
drop policy if exists worker_workshops_update on public.workshops;
drop policy if exists worker_regs_select on public.workshop_registrations;

drop policy if exists worker_tasks_select on public.tasks;
drop policy if exists worker_read_services on public.services;
drop policy if exists worker_read_workers on public.workers;
drop policy if exists prestataire_read_own_worker on public.workers;

create policy prestataire_read_own_worker on public.workers
  for select to authenticated
  using (public.is_admin() or (public.is_prestataire() and id = public.current_worker_id()));

drop function if exists public.has_boutique_skill();
drop function if exists public.employee_list_shop_orders();
drop function if exists public.employee_transition_shop_order(uuid, public.shop_order_status, text);
drop function if exists public.employee_transition_shop_order(uuid, public.shop_order_status, text, text);
drop function if exists public.employee_pickup_by_order_number(text, text);
drop function if exists public.admin_review_workshop(uuid, text, text);

-- ─── Assertion lot P (EXECUTE helpers / SECURITY DEFINER) ───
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
    raise exception '043: fonction SECURITY DEFINER exécutable par anon: %', r.func_sig;
  end loop;

  for r in
    select p.proname
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in ('is_admin', 'is_employee', 'is_prestataire', 'current_worker_id', 'current_app_role')
      and not has_function_privilege('authenticated', p.oid, 'EXECUTE')
  loop
    raise exception '043: helper % non exécutable par authenticated', r.proname;
  end loop;
end
$$;