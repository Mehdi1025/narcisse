-- 048 — Lot Q3 : jeton de gestion RDV (lien e-mail / page invité)

alter table public.reservations
  add column if not exists management_token text;

update public.reservations
set management_token = replace(replace(rtrim(encode(gen_random_bytes(32), 'base64'), '='), '+', '-'), '/', '_')
where management_token is null;

alter table public.reservations
  alter column management_token set not null;

create unique index if not exists reservations_management_token_uidx on public.reservations (management_token);

create or replace function public.salon_generate_management_token()
returns text
language sql
volatile
set search_path = public
as $$
  select replace(replace(rtrim(encode(gen_random_bytes(32), 'base64'), '='), '+', '-'), '/', '_');
$$;

revoke all on function public.salon_generate_management_token() from public, anon, authenticated;

create or replace function public.get_salon_reservation_by_management_token(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
stable
as $$
declare
  r public.reservations%rowtype;
  svc_name text;
  worker_name text;
  cancel_min int := public.salon_setting_int('salon_cancel_min_hours', 24);
  can_cancel boolean;
begin
  if p_token is null or length(trim(p_token)) < 16 then return null; end if;

  select * into r from public.reservations where management_token = trim(p_token);
  if not found then return null; end if;

  select s.name into svc_name from public.services s where s.id = r.service_id;
  if r.worker_id is not null then
    select w.name into worker_name from public.workers w where w.id = r.worker_id;
  end if;

  can_cancel := r.status in ('confirmee', 'a_affecter', 'en_cours')
    and r.start_at > now() + make_interval(hours => cancel_min);

  return jsonb_build_object(
    'id', r.id,
    'status', r.status,
    'start_at', r.start_at,
    'end_at', r.end_at,
    'service_name', svc_name,
    'worker_name', worker_name,
    'can_cancel', can_cancel,
    'cancel_min_hours', cancel_min
  );
end;
$$;

revoke all on function public.get_salon_reservation_by_management_token(text) from public;
grant execute on function public.get_salon_reservation_by_management_token(text) to anon, authenticated, service_role;

create or replace function public.cancel_salon_reservation_by_management_token(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  r public.reservations%rowtype;
  cancel_min int := public.salon_setting_int('salon_cancel_min_hours', 24);
begin
  if p_token is null or length(trim(p_token)) < 16 then
    raise exception 'JETON_INVALIDE';
  end if;

  select * into r from public.reservations where management_token = trim(p_token) for update;
  if not found then raise exception 'JETON_INVALIDE'; end if;

  if r.status in ('terminee', 'annulee', 'absence') then
    raise exception 'RDV_TERMINE';
  end if;
  if r.start_at <= now() + make_interval(hours => cancel_min) then
    raise exception 'ANNULATION_TROP_TARD';
  end if;

  update public.reservations
  set status = 'annulee', worker_id = null
  where id = r.id;

  return jsonb_build_object('id', r.id, 'status', 'annulee');
end;
$$;

revoke all on function public.cancel_salon_reservation_by_management_token(text) from public;
grant execute on function public.cancel_salon_reservation_by_management_token(text) to anon, authenticated, service_role;

-- ─── create_salon_reservation : jeton à la création ───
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
  pref text := nullif(trim(coalesce(p_preference, '')), '');
  mgmt text := public.salon_generate_management_token();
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
    if pref is not null then
      perform pg_advisory_xact_lock(hashtext('salon_worker_' || pref));
      if not public.salon_can_assign_worker(pref, p_service_id, p_start_at, v_end, null, true) then
        raise exception 'CRENEAU_INDISPONIBLE';
      end if;
      wid := pref;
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
    if pref is not null then
      perform pg_advisory_xact_lock(hashtext('salon_worker_' || pref));
      if public.salon_can_assign_worker(pref, p_service_id, p_start_at, v_end, null, false) then
        wid := pref;
        st := 'confirmee';
      end if;
    end if;
  end if;

  if note_extra <> '' then
    res_note := trim(both E'\n ' from note_extra);
  end if;

  insert into public.reservations (
    client_id, service_id, start_at, end_at, worker_id, preference, status, source, note, management_token
  ) values (
    cid, p_service_id, p_start_at, v_end, wid,
    pref, st, p_source, res_note, mgmt
  ) returning * into r;

  return jsonb_build_object(
    'id', r.id,
    'status', r.status,
    'worker_id', r.worker_id,
    'start_at', r.start_at,
    'end_at', r.end_at,
    'management_token', r.management_token,
    'auto_assigned', auto_assigned,
    'preference_unavailable', (p_source = 'comptoir' and pref is not null and wid is null)
  );
end;
$$;

do $$
begin
  if not has_function_privilege('anon', 'public.get_salon_reservation_by_management_token(text)'::regprocedure, 'EXECUTE') then
    raise exception '048: get_salon_reservation_by_management_token doit être exécutable par anon';
  end if;
  if has_function_privilege('anon', 'public.salon_generate_management_token()'::regprocedure, 'EXECUTE') then
    raise exception '048: salon_generate_management_token ne doit pas être exécutable par anon';
  end if;
end;
$$;