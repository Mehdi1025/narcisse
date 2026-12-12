-- 038 — Salon : e-mail cliente, RLS employée, RPC création / affectation

alter table public.clients
  add column if not exists email text;

update public.clients set email = lower(trim(email)) where email is not null;

create unique index if not exists clients_email_lower_idx
  on public.clients (lower(email))
  where email is not null and length(trim(email)) > 0;

alter table public.reservations
  add column if not exists confirmation_email_sent_at timestamptz;

insert into public.shop_settings (key, value)
values ('salon_buffer_minutes', '10'::jsonb)
on conflict (key) do nothing;

-- RLS employée (supprimée en 004)
drop policy if exists worker_reservations_select on public.reservations;
drop policy if exists worker_reservations_update on public.reservations;

create policy worker_reservations_select on public.reservations
  for select to authenticated
  using (public.is_employee() and worker_id = public.current_worker_id());

create policy worker_reservations_update on public.reservations
  for update to authenticated
  using (public.is_employee() and worker_id = public.current_worker_id())
  with check (public.is_employee() and worker_id = public.current_worker_id());

create or replace function public.salon_buffer_minutes()
returns int
language sql
stable
set search_path = public
as $$
  select coalesce(
    (select (value #>> '{}')::int from public.shop_settings where key = 'salon_buffer_minutes' limit 1),
    10
  );
$$;

create or replace function public.salon_can_assign_worker(
  p_worker_id text,
  p_service_id text,
  p_start timestamptz,
  p_end timestamptz,
  p_ignore_id uuid default null
)
returns boolean
language plpgsql
stable
set search_path = public
as $$
declare
  w public.workers%rowtype;
  buf interval;
  local_ts timestamp;
  dow int;
  h0 numeric;
  h1 numeric;
begin
  select * into w from public.workers where id = p_worker_id;
  if not found then return false; end if;
  if not (p_service_id = any (w.service_ids)) then return false; end if;

  local_ts := p_start at time zone 'Europe/Paris';
  dow := extract(dow from local_ts)::int;
  if not (dow = any (w.work_days)) then return false; end if;

  h0 := extract(hour from local_ts) + extract(minute from local_ts) / 60.0;
  h1 := extract(hour from (p_end at time zone 'Europe/Paris'))
    + extract(minute from (p_end at time zone 'Europe/Paris')) / 60.0
    + case when (p_end at time zone 'Europe/Paris')::date <> local_ts::date then 24 else 0 end;
  if h0 < w.hours_start or h1 > w.hours_end then return false; end if;

  buf := make_interval(mins => public.salon_buffer_minutes());

  if exists (
    select 1 from public.reservations r
    where r.worker_id = p_worker_id
      and r.status in ('confirmee', 'en_cours')
      and (p_ignore_id is null or r.id <> p_ignore_id)
      and tstzrange(r.start_at - buf, r.end_at + buf, '[)') && tstzrange(p_start, p_end, '[)')
  ) then return false; end if;

  if exists (
    select 1 from public.unavailabilities u
    where u.worker_id = p_worker_id
      and u.status = 'validee'
      and tstzrange(u.start_at, u.end_at, '[)') && tstzrange(p_start, p_end, '[)')
  ) then return false; end if;

  return true;
end;
$$;

create or replace function public.create_salon_reservation(
  p_client_name text,
  p_client_phone text,
  p_client_email text,
  p_service_id text,
  p_start_at timestamptz,
  p_preference text default null,
  p_source public.reservation_source default 'en_ligne'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text := trim(p_client_name);
  v_phone text := trim(p_client_phone);
  v_email text := lower(trim(p_client_email));
  dur int;
  v_end timestamptz;
  cid uuid;
  wid text;
  st public.reservation_status;
  rid uuid;
  r public.reservations%rowtype;
begin
  if length(v_name) < 2 then raise exception 'Nom invalide'; end if;
  if length(v_phone) < 6 then raise exception 'Téléphone invalide'; end if;
  if v_email !~ '^[^@]+@[^@]+\.[^@]+$' then raise exception 'E-mail invalide'; end if;

  select duration_minutes into dur from public.services where id = p_service_id;
  if not found then raise exception 'Prestation introuvable'; end if;

  v_end := p_start_at + make_interval(mins => dur);

  select id into cid from public.clients where lower(email) = v_email;
  if found then
    update public.clients set name = v_name, phone = v_phone, email = v_email where id = cid;
  else
    insert into public.clients (name, phone, email) values (v_name, v_phone, v_email) returning id into cid;
  end if;

  wid := null;
  st := 'a_affecter';

  if p_preference is not null and trim(p_preference) <> '' then
    if public.salon_can_assign_worker(p_preference, p_service_id, p_start_at, v_end, null) then
      wid := p_preference;
      st := 'confirmee';
    end if;
  elsif p_source = 'comptoir' then
    null;
  else
  end if;

  insert into public.reservations (
    client_id, service_id, start_at, end_at, worker_id, preference, status, source
  ) values (
    cid, p_service_id, p_start_at, v_end, wid,
    nullif(trim(p_preference), ''), st, p_source
  ) returning * into r;

  return jsonb_build_object(
    'id', r.id,
    'status', r.status,
    'worker_id', r.worker_id,
    'start_at', r.start_at,
    'end_at', r.end_at
  );
end;
$$;

create or replace function public.assign_salon_reservation(
  p_reservation_id uuid,
  p_worker_id text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  r public.reservations%rowtype;
begin
  if not public.is_admin() then raise exception 'Accès réservé à l''administration'; end if;

  select * into r from public.reservations where id = p_reservation_id for update;
  if not found then raise exception 'Réservation introuvable'; end if;
  if r.status = 'annulee' then raise exception 'Réservation annulée'; end if;

  if not public.salon_can_assign_worker(p_worker_id, r.service_id, r.start_at, r.end_at, r.id) then
    raise exception 'Créneau impossible pour cette travailleuse';
  end if;

  update public.reservations
  set worker_id = p_worker_id, status = 'confirmee'
  where id = p_reservation_id
  returning * into r;

  return jsonb_build_object('id', r.id, 'status', r.status, 'worker_id', r.worker_id);
end;
$$;

grant execute on function public.salon_buffer_minutes() to service_role, authenticated;
grant execute on function public.salon_can_assign_worker(text, text, timestamptz, timestamptz, uuid) to service_role, authenticated;
grant execute on function public.create_salon_reservation(text, text, text, text, timestamptz, text, public.reservation_source) to service_role;
grant execute on function public.assign_salon_reservation(uuid, text) to service_role, authenticated;