-- 042 — Salon : fuseau / validation / verrous / RLS indispos / transitions
--
-- ████████████████████████████████████████████████████████████████████████████
-- █  SUPABASE SQL EDITOR : NE PAS EXÉCUTER CE FICHIER (042_salon_hardening)   █
-- █  L’éditeur coupe sur « ; » → erreurs « if overlaps » ou « relation wid »   █
-- █  Utiliser : supabase/migrations/sql_editor/042_01 … 042_10 (un Run chacun)█
-- █  Référence git / CLI supabase db push : ce fichier complet est OK         █
-- ████████████████████████████████████████████████████████████████████████████
--
-- Pré-contrôle chevauchements : sql_editor/042_00 (null = OK).

-- ═══ 1. Chevauchements (pré-contrôle obligatoire, PAS de bloc do $$ ici) ═══
-- SQL Editor : n’utilisez PAS ce fichier — requêtes séparées dans migrations/sql_editor/042_01 … 042_10
-- Pré-contrôle : sql_editor/042_00_preco_chevauchements.sql (résultat null = OK)

create extension if not exists btree_gist with schema extensions;

alter table public.reservations
  drop constraint if exists reservations_no_overlap;

alter table public.reservations
  add constraint reservations_no_overlap
  exclude using gist (
    worker_id with =,
    tstzrange(start_at, end_at, '[)') with &&
  )
  where (status in ('confirmee', 'en_cours') and worker_id is not null);

alter table public.reservations
  add column if not exists cancellation_email_sent_at timestamptz;

drop policy if exists worker_reservations_update on public.reservations;

-- ─── Helpers internes ───

create or replace function public.salon_normalize_phone(p text)
returns text
language sql
immutable
as $$
  select regexp_replace(coalesce(p, ''), '[^0-9+]', '', 'g');
$$;

create or replace function public.salon_validate_online_slot(p_start timestamptz)
returns void
language plpgsql
stable
set search_path = public
as $$
declare
  local_ts timestamp;
  mins int;
begin
  if p_start <= now() + interval '30 minutes' then
    raise exception 'CRENEAU_PASSE';
  end if;
  if p_start > now() + interval '90 days' then
    raise exception 'CRENEAU_TROP_LOIN';
  end if;
  local_ts := p_start at time zone 'Europe/Paris';
  mins := (extract(hour from local_ts)::int * 60 + extract(minute from local_ts)::int);
  if mins % 15 <> 0 then
    raise exception 'CRENEAU_INVALIDE';
  end if;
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
  where p_service_id = any (w.service_ids)
    and public.salon_can_assign_worker(w.id, p_service_id, p_start, p_end, null)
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
      if not public.salon_can_assign_worker(trim(p_preference), p_service_id, p_start_at, v_end, null) then
        raise exception 'CRENEAU_INDISPONIBLE';
      end if;
      wid := trim(p_preference);
      st := 'confirmee';
    else
      perform pg_advisory_xact_lock(hashtext('salon_worker_' || 'lina'));
      perform pg_advisory_xact_lock(hashtext('salon_worker_' || 't2'));
      wid := public.salon_pick_auto_worker(p_service_id, p_start_at, v_end);
      if wid is null then
        raise exception 'CRENEAU_INDISPONIBLE';
      end if;
      st := 'confirmee';
    end if;
  elsif p_source = 'comptoir' then
    if p_preference is not null and trim(p_preference) <> '' then
      if public.salon_can_assign_worker(trim(p_preference), p_service_id, p_start_at, v_end, null) then
        wid := trim(p_preference);
        st := 'confirmee';
      end if;
    end if;
  end if;

  if note_extra <> '' then
    res_note := trim(note_extra);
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

  perform pg_advisory_xact_lock(hashtext('salon_worker_' || p_worker_id));

  if not public.salon_can_assign_worker(p_worker_id, r.service_id, r.start_at, r.end_at, r.id) then
    raise exception 'CRENEAU_INDISPONIBLE';
  end if;

  update public.reservations
  set worker_id = p_worker_id, status = 'confirmee'
  where id = p_reservation_id
  returning * into r;

  return jsonb_build_object('id', r.id, 'status', r.status, 'worker_id', r.worker_id);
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
  elsif public.is_employee() and mine then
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
    if not public.salon_can_assign_worker(r.worker_id, r.service_id, r.start_at, r.end_at, r.id) then
      raise exception 'CRENEAU_INDISPONIBLE';
    end if;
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

-- Indisponibilités : l'employée ne peut plus s'auto-valider
drop policy if exists worker_unavail on public.unavailabilities;

create policy worker_unavail_select on public.unavailabilities
  for select to authenticated
  using (worker_id = public.current_worker_id() or public.is_admin());

create policy worker_unavail_insert on public.unavailabilities
  for insert to authenticated
  with check (worker_id = public.current_worker_id() and status = 'en_attente');

create policy worker_unavail_delete on public.unavailabilities
  for delete to authenticated
  using (worker_id = public.current_worker_id() and status = 'en_attente');

create or replace function public.list_salon_reminder_reservation_ids()
returns setof uuid
language sql
security definer
set search_path = public
as $$
  select r.id
  from public.reservations r
  where r.status = 'confirmee'
    and r.start_at > now()
    and r.reminder_email_sent_at is null
    and (r.start_at at time zone 'Europe/Paris')::date
      = ((now() at time zone 'Europe/Paris')::date + interval '1 day')::date;
$$;

revoke all on function public.salon_validate_online_slot(timestamptz) from public, anon, authenticated;
revoke all on function public.salon_pick_auto_worker(text, timestamptz, timestamptz) from public, anon, authenticated;
revoke all on function public.salon_normalize_phone(text) from public, anon, authenticated;

grant execute on function public.salon_normalize_phone(text) to service_role;
grant execute on function public.salon_validate_online_slot(timestamptz) to service_role;
grant execute on function public.salon_pick_auto_worker(text, timestamptz, timestamptz) to service_role;

revoke all on function public.create_salon_reservation(text, text, text, text, timestamptz, text, public.reservation_source) from public, anon, authenticated;
grant execute on function public.create_salon_reservation(text, text, text, text, timestamptz, text, public.reservation_source) to service_role;

revoke all on function public.assign_salon_reservation(uuid, text) from public, anon, authenticated;
grant execute on function public.assign_salon_reservation(uuid, text) to authenticated, service_role;

revoke all on function public.transition_salon_reservation(uuid, public.reservation_status, text) from public, anon, authenticated;
grant execute on function public.transition_salon_reservation(uuid, public.reservation_status, text) to authenticated, service_role;

revoke all on function public.list_salon_reminder_reservation_ids() from public, anon, authenticated;
grant execute on function public.list_salon_reminder_reservation_ids() to service_role;