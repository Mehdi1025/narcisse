-- 046 — Lot Q1 : paramètres salon, prestations enrichies, horaires & fermetures

-- ─── services ───
alter table public.services
  add column if not exists price_cents integer,
  add column if not exists active boolean not null default true,
  add column if not exists bookable_online boolean not null default true,
  add column if not exists description text not null default '',
  add column if not exists sort_order integer not null default 0,
  add column if not exists updated_at timestamptz not null default now();

create or replace function public.services_set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists services_updated_at on public.services;
create trigger services_updated_at
  before update on public.services
  for each row execute function public.services_set_updated_at();

-- ─── horaires d'ouverture salon ───
create table if not exists public.salon_opening_hours (
  dow smallint primary key check (dow between 0 and 6),
  open_time time,
  close_time time,
  closed boolean not null default false,
  constraint salon_opening_hours_times check (
    closed or (open_time is not null and close_time is not null and open_time < close_time)
  )
);

insert into public.salon_opening_hours (dow, open_time, close_time, closed) values
  (0, null, null, true),
  (1, time '09:00', time '19:00', false),
  (2, time '09:00', time '19:00', false),
  (3, time '09:00', time '19:00', false),
  (4, time '09:00', time '19:00', false),
  (5, time '09:00', time '19:00', false),
  (6, time '09:00', time '19:00', false)
on conflict (dow) do nothing;

-- ─── fermetures exceptionnelles ───
create table if not exists public.salon_closures (
  id uuid primary key default gen_random_uuid(),
  start_at timestamptz not null,
  end_at timestamptz not null,
  reason text not null default '',
  created_at timestamptz not null default now(),
  constraint salon_closures_range check (end_at > start_at)
);

create index if not exists salon_closures_range_idx on public.salon_closures using gist (tstzrange(start_at, end_at, '[)'));

alter table public.salon_opening_hours enable row level security;
alter table public.salon_closures enable row level security;
-- Pas de policy : accès via routes admin (service_role) uniquement.

-- ─── réglages réservation (shop_settings) ───
insert into public.shop_settings (key, value) values
  ('salon_min_lead_minutes', '30'::jsonb),
  ('salon_horizon_days', '90'::jsonb),
  ('salon_cancel_min_hours', '24'::jsonb)
on conflict (key) do nothing;

create or replace function public.salon_setting_int(p_key text, p_default integer)
returns integer
language sql
stable
set search_path = public
as $$
  select coalesce(
    (select (value #>> '{}')::int from public.shop_settings where key = p_key limit 1),
    p_default
  );
$$;

revoke all on function public.salon_setting_int(text, integer) from public, anon, authenticated;
grant execute on function public.salon_setting_int(text, integer) to service_role;

-- ─── clients : sécurité doublons e-mail (index unique déjà en 038) ───
do $$
declare
  v_dupes text;
begin
  select string_agg(lower(email), ', ')
    into v_dupes
  from (
    select lower(email) as email
    from public.clients
    where email is not null and length(trim(email)) > 0
    group by lower(email)
    having count(*) > 1
  ) d;
  if v_dupes is not null then
    raise exception '046 : doublons clients.email détectés — fusionnez avant migration : %', v_dupes;
  end if;
end;
$$;

-- ─── helpers créneaux salon ───
create or replace function public.salon_slot_within_opening_hours(p_start timestamptz, p_end timestamptz)
returns boolean
language plpgsql
stable
set search_path = public
as $$
declare
  local_start timestamp;
  local_end timestamp;
  v_dow int;
  oh public.salon_opening_hours%rowtype;
  h0 numeric;
  h1 numeric;
  h_open numeric;
  h_close numeric;
begin
  local_start := p_start at time zone 'Europe/Paris';
  local_end := p_end at time zone 'Europe/Paris';
  v_dow := extract(dow from local_start)::int;
  select * into oh from public.salon_opening_hours where salon_opening_hours.dow = v_dow;
  if not found or oh.closed then return false; end if;

  h0 := extract(hour from local_start) + extract(minute from local_start) / 60.0;
  h1 := extract(hour from local_end) + extract(minute from local_end) / 60.0
    + case when local_end::date <> local_start::date then 24 else 0 end;
  h_open := extract(hour from oh.open_time) + extract(minute from oh.open_time) / 60.0;
  h_close := extract(hour from oh.close_time) + extract(minute from oh.close_time) / 60.0;

  return h0 >= h_open and h1 <= h_close;
end;
$$;

create or replace function public.salon_slot_overlaps_closure(p_start timestamptz, p_end timestamptz)
returns boolean
language sql
stable
set search_path = public
as $$
  select exists (
    select 1 from public.salon_closures c
    where tstzrange(c.start_at, c.end_at, '[)') && tstzrange(p_start, p_end, '[)')
  );
$$;

drop function if exists public.salon_validate_online_slot(timestamptz);

create or replace function public.salon_validate_online_slot(p_start timestamptz, p_end timestamptz)
returns void
language plpgsql
stable
set search_path = public
as $$
declare
  local_ts timestamp;
  mins int;
  lead_min int := public.salon_setting_int('salon_min_lead_minutes', 30);
  horizon_days int := public.salon_setting_int('salon_horizon_days', 90);
begin
  if p_start <= now() + make_interval(mins => lead_min) then
    raise exception 'CRENEAU_PASSE';
  end if;
  if p_start > now() + make_interval(days => horizon_days) then
    raise exception 'CRENEAU_TROP_LOIN';
  end if;
  local_ts := p_start at time zone 'Europe/Paris';
  mins := (extract(hour from local_ts)::int * 60 + extract(minute from local_ts)::int);
  if mins % 15 <> 0 then
    raise exception 'CRENEAU_INVALIDE';
  end if;
  if p_end is not null then
    if not public.salon_slot_within_opening_hours(p_start, p_end) then
      raise exception 'HORS_OUVERTURE';
    end if;
    if public.salon_slot_overlaps_closure(p_start, p_end) then
      raise exception 'FERMETURE_SALON';
    end if;
  end if;
end;
$$;

revoke all on function public.salon_validate_online_slot(timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function public.salon_validate_online_slot(timestamptz, timestamptz) to service_role;

-- ─── affectation worker (horaires salon + prestation active) ───
create or replace function public.salon_can_assign_worker(
  p_worker_id text,
  p_service_id text,
  p_start timestamptz,
  p_end timestamptz,
  p_ignore_id uuid default null,
  p_require_bookable_online boolean default false
)
returns boolean
language plpgsql
stable
set search_path = public
as $$
declare
  w public.workers%rowtype;
  svc public.services%rowtype;
  buf interval;
  local_ts timestamp;
  dow int;
  h0 numeric;
  h1 numeric;
begin
  select * into svc from public.services where id = p_service_id;
  if not found or not svc.active then return false; end if;
  if p_require_bookable_online and not svc.bookable_online then return false; end if;

  if not public.salon_slot_within_opening_hours(p_start, p_end) then return false; end if;
  if public.salon_slot_overlaps_closure(p_start, p_end) then return false; end if;

  select * into w from public.workers where id = p_worker_id;
  if not found then return false; end if;
  if not w.active then return false; end if;
  if p_require_bookable_online and not w.bookable_online then return false; end if;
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

revoke all on function public.salon_can_assign_worker(text, text, timestamptz, timestamptz, uuid, boolean) from public, anon, authenticated;
grant execute on function public.salon_can_assign_worker(text, text, timestamptz, timestamptz, uuid, boolean) to authenticated, service_role;

-- ─── create_salon_reservation (contrôles prestation + validate avec fin) ───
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
  svc public.services%rowtype;
  dur int;
  v_end timestamptz;
  cid uuid;
  wid text;
  st public.reservation_status;
  r public.reservations%rowtype;
  existing_name text;
  existing_phone text;
  note_extra text := '';
  res_note text := null;
  auto_assigned boolean := false;
  candi text;
begin
  if length(v_name) < 2 then raise exception 'Nom invalide'; end if;
  if length(v_phone) < 6 then raise exception 'Téléphone invalide'; end if;
  if v_email !~ '^[^@]+@[^@]+\.[^@]+$' then raise exception 'E-mail invalide'; end if;

  select * into svc from public.services where id = p_service_id;
  if not found then raise exception 'Prestation introuvable'; end if;
  if p_source = 'en_ligne' then
    if not svc.active then raise exception 'PRESTATION_INACTIVE'; end if;
    if not svc.bookable_online then raise exception 'PRESTATION_NON_RESERVABLE'; end if;
  end if;
  dur := svc.duration_minutes;
  v_end := p_start_at + make_interval(mins => dur);

  if p_source = 'en_ligne' then
    perform public.salon_validate_online_slot(p_start_at, v_end);
  elsif p_source = 'comptoir' then
    if p_start_at < now() - interval '12 hours' then
      raise exception 'CRENEAU_PASSE';
    end if;
  end if;

  select id into cid from public.clients where lower(email) = v_email;
  if found then
    select c.name, c.phone into existing_name, existing_phone from public.clients c where c.id = cid;
    update public.clients
    set
      name = coalesce(nullif(trim(name), ''), v_name),
      phone = coalesce(nullif(trim(phone), ''), v_phone),
      email = v_email
    where id = cid;
    if lower(trim(coalesce(existing_name, ''))) <> lower(v_name)
       or public.salon_normalize_phone(existing_phone) <> public.salon_normalize_phone(v_phone) then
      note_extra := E'\nCoordonnées saisies en ligne : ' || v_name || ' / ' || v_phone;
    end if;
  else
    insert into public.clients (name, phone, email) values (v_name, v_phone, v_email) returning id into cid;
  end if;

  wid := null;
  st := 'a_affecter';

  if p_source = 'en_ligne' then
    if p_preference is not null and trim(p_preference) <> '' then
      perform pg_advisory_xact_lock(hashtext('salon_worker_' || trim(p_preference)));
      if not public.salon_can_assign_worker(trim(p_preference), p_service_id, p_start_at, v_end, null, true) then
        raise exception 'CRENEAU_INDISPONIBLE';
      end if;
      wid := trim(p_preference);
      st := 'confirmee';
    else
      for candi in
        select w.id
        from public.workers w
        where w.active
          and w.bookable_online
          and p_service_id = any (w.service_ids)
        order by w.id
      loop
        perform pg_advisory_xact_lock(hashtext('salon_worker_' || candi));
      end loop;
      wid := public.salon_pick_auto_worker(p_service_id, p_start_at, v_end);
      if wid is null then
        raise exception 'CRENEAU_INDISPONIBLE';
      end if;
      st := 'confirmee';
      auto_assigned := true;
    end if;
  elsif p_source = 'comptoir' then
    if p_preference is not null and trim(p_preference) <> '' then
      perform pg_advisory_xact_lock(hashtext('salon_worker_' || trim(p_preference)));
      if public.salon_can_assign_worker(trim(p_preference), p_service_id, p_start_at, v_end, null, false) then
        wid := trim(p_preference);
        st := 'confirmee';
      end if;
    end if;
  end if;

  if note_extra <> '' then
    res_note := trim(both E'\n ' from note_extra);
  end if;

  insert into public.reservations (
    client_id, service_id, start_at, end_at, worker_id, preference, status, source, note
  ) values (
    cid, p_service_id, p_start_at, v_end, wid,
    nullif(trim(p_preference), ''), st, p_source, res_note
  ) returning * into r;

  return jsonb_build_object(
    'id', r.id,
    'status', r.status,
    'worker_id', r.worker_id,
    'start_at', r.start_at,
    'end_at', r.end_at,
    'auto_assigned', auto_assigned
  );
end;
$$;

-- ─── Assertion lot Q (046) ───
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
    raise exception '046: fonction SECURITY DEFINER exécutable par anon: %', r.func_sig;
  end loop;

  for r in
    select p.proname
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in ('is_admin', 'is_employee', 'is_prestataire', 'current_worker_id', 'current_app_role')
      and not has_function_privilege('authenticated', p.oid, 'EXECUTE')
  loop
    raise exception '046: helper % non exécutable par authenticated', r.proname;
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
    raise exception '046: droits service_role manquants sur : %', v_missing;
  end if;

  if has_table_privilege('anon', 'public.salon_opening_hours'::regclass, 'SELECT')
     or has_table_privilege('authenticated', 'public.salon_opening_hours'::regclass, 'SELECT') then
    raise exception '046: salon_opening_hours ne doit pas être lisible par anon/authenticated';
  end if;
  if has_table_privilege('anon', 'public.salon_closures'::regclass, 'SELECT')
     or has_table_privilege('authenticated', 'public.salon_closures'::regclass, 'SELECT') then
    raise exception '046: salon_closures ne doit pas être lisible par anon/authenticated';
  end if;
end;
$$;