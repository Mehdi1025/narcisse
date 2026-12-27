-- SUPABASE tout le fichier Ctrl+A puis Run (un point-virgule seulement a la toute fin)
do $paste05$
begin
  execute replace($stmt$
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
as $body$
declare
  v_name text := trim(p_client_name)@@
  v_phone text := trim(p_client_phone)@@
  v_email text := lower(trim(p_client_email))@@
  dur int@@
  v_end timestamptz@@
  cid uuid@@
  wid text@@
  st public.reservation_status@@
  r public.reservations%rowtype@@
  existing_name text@@
  existing_phone text@@
  note_extra text := ''@@
  res_note text := null@@
begin
  if length(v_name) < 2 then raise exception 'Nom invalide'@@ end if@@
  if length(v_phone) < 6 then raise exception 'Téléphone invalide'@@ end if@@
  if v_email !~ '^[^@]+@[^@]+\.[^@]+$' then raise exception 'E-mail invalide'@@ end if@@

  select duration_minutes into dur from public.services where id = p_service_id@@
  if not found then raise exception 'Prestation introuvable'@@ end if@@

  v_end := p_start_at + make_interval(mins => dur)@@

  if p_source = 'en_ligne' then
    perform public.salon_validate_online_slot(p_start_at)@@
  elsif p_source = 'comptoir' then
    if p_start_at < now() - interval '12 hours' then
      raise exception 'CRENEAU_PASSE'@@
    end if@@
  end if@@

  select id into cid from public.clients where lower(email) = v_email@@
  if found then
    select c.name, c.phone into existing_name, existing_phone from public.clients c where c.id = cid@@
    update public.clients
    set
      name = coalesce(nullif(trim(name), ''), v_name),
      phone = coalesce(nullif(trim(phone), ''), v_phone),
      email = v_email
    where id = cid@@
    if lower(trim(coalesce(existing_name, ''))) <> lower(v_name)
       or public.salon_normalize_phone(existing_phone) <> public.salon_normalize_phone(v_phone) then
      note_extra := E'\nCoordonnées saisies en ligne : ' || v_name || ' / ' || v_phone@@
    end if@@
  else
    insert into public.clients (name, phone, email) values (v_name, v_phone, v_email) returning id into cid@@
  end if@@

  wid := null@@
  st := 'a_affecter'@@

  if p_source = 'en_ligne' then
    if p_preference is not null and trim(p_preference) <> '' then
      perform pg_advisory_xact_lock(hashtext('salon_worker_' || trim(p_preference)))@@
      if not public.salon_can_assign_worker(trim(p_preference), p_service_id, p_start_at, v_end, null) then
        raise exception 'CRENEAU_INDISPONIBLE'@@
      end if@@
      wid := trim(p_preference)@@
      st := 'confirmee'@@
    else
      perform pg_advisory_xact_lock(hashtext('salon_worker_' || 'lina'))@@
      perform pg_advisory_xact_lock(hashtext('salon_worker_' || 't2'))@@
      wid := public.salon_pick_auto_worker(p_service_id, p_start_at, v_end)@@
      if wid is null then
        raise exception 'CRENEAU_INDISPONIBLE'@@
      end if@@
      st := 'confirmee'@@
    end if@@
  elsif p_source = 'comptoir' then
    if p_preference is not null and trim(p_preference) <> '' then
      if public.salon_can_assign_worker(trim(p_preference), p_service_id, p_start_at, v_end, null) then
        wid := trim(p_preference)@@
        st := 'confirmee'@@
      end if@@
    end if@@
  end if@@

  if note_extra <> '' then
    res_note := trim(note_extra)@@
  end if@@

  insert into public.reservations (
    client_id, service_id, start_at, end_at, worker_id, preference, status, source, note
  ) values (
    cid, p_service_id, p_start_at, v_end, wid,
    nullif(trim(p_preference), ''), st, p_source, res_note
  ) returning * into r@@

  return jsonb_build_object(
    'id', r.id,
    'status', r.status,
    'worker_id', r.worker_id,
    'start_at', r.start_at,
    'end_at', r.end_at
  )@@
end@@
$body$@@
$stmt$, '@@', chr(59))
end
$paste05$;