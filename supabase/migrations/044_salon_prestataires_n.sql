-- 044 — Salon : N prestataires actifs / réservable en ligne + correctifs audit (LOT_P_044_AUDIT_FIXES)

-- Pré-contrôle chevauchements (résultat null = OK) — sql_editor/042_00_preco_chevauchements.sql

drop function if exists public.salon_can_assign_worker(text, text, timestamptz, timestamptz, uuid);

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
  buf interval;
  local_ts timestamp;
  dow int;
  h0 numeric;
  h1 numeric;
begin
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

create or replace function public.salon_pick_auto_worker(
  p_service_id text,
  p_start timestamptz,
  p_end timestamptz
)
returns text
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  wid text;
begin
  select w.id into wid
  from public.workers w
  where w.active
    and w.bookable_online
    and p_service_id = any (w.service_ids)
    and public.salon_can_assign_worker(w.id, p_service_id, p_start, p_end, null, true)
  order by (
    select coalesce(sum(extract(epoch from (r.end_at - r.start_at)) / 60.0), 0)
    from public.reservations r
    where r.worker_id = w.id
      and r.status in ('confirmee', 'en_cours')
      and (r.start_at at time zone 'Europe/Paris')::date = (p_start at time zone 'Europe/Paris')::date
  ), w.id
  limit 1;
  return wid;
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

  select duration_minutes into dur from public.services where id = p_service_id;
  if not found then raise exception 'Prestation introuvable'; end if;

  v_end := p_start_at + make_interval(mins => dur);

  if p_source = 'en_ligne' then
    perform public.salon_validate_online_slot(p_start_at);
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

create or replace function public.transition_salon_reservation(
  p_id uuid,
  p_status public.reservation_status,
  p_note text default null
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

  return jsonb_build_object('id', r.id, 'status', r.status, 'worker_id', r.worker_id);
end;
$$;

revoke all on function public.salon_can_assign_worker(text, text, timestamptz, timestamptz, uuid, boolean) from public, anon, authenticated;
grant execute on function public.salon_can_assign_worker(text, text, timestamptz, timestamptz, uuid, boolean) to authenticated, service_role;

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
    raise exception '044: fonction SECURITY DEFINER exécutable par anon: %', r.func_sig;
  end loop;

  for r in
    select p.proname
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in ('is_admin', 'is_employee', 'is_prestataire', 'current_worker_id', 'current_app_role')
      and not has_function_privilege('authenticated', p.oid, 'EXECUTE')
  loop
    raise exception '044: helper % non exécutable par authenticated', r.proname;
  end loop;
end
$$;