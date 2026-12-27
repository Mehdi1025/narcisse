-- 047 — Lot Q2 schéma clients + hygiène EXECUTE (046) + retour comptoir

create extension if not exists pgcrypto with schema extensions;
do $$
begin
  if exists (
    select 1 from pg_extension e
    join pg_namespace n on n.oid = e.extnamespace
    where e.extname = 'pgcrypto' and n.nspname <> 'extensions'
  ) then
    alter extension pgcrypto set schema extensions;
  end if;
end;
$$;

alter table public.clients
  add column if not exists notes text not null default '',
  add column if not exists marketing_consent boolean not null default false,
  add column if not exists anonymized_at timestamptz,
  add column if not exists updated_at timestamptz not null default now();

create or replace function public.clients_set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists clients_updated_at on public.clients;
create trigger clients_updated_at
  before update on public.clients
  for each row execute function public.clients_set_updated_at();

-- Hygiène 046 : helpers internes, pas d'EXECUTE anon/public/authenticated
revoke all on function public.salon_slot_within_opening_hours(timestamptz, timestamptz) from public, anon, authenticated;
revoke all on function public.salon_slot_overlaps_closure(timestamptz, timestamptz) from public, anon, authenticated;
revoke all on function public.services_set_updated_at() from public, anon, authenticated;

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
    raise exception '047 : doublons clients.email : %', v_dupes;
  end if;
end;
$$;

-- ─── Fusion clientes (service_role uniquement) ───
create or replace function public.merge_clients(p_source uuid, p_into uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  src public.clients%rowtype;
  tgt public.clients%rowtype;
  v_email text;
begin
  if p_source = p_into then
    raise exception 'FUSION_MEME_FICHE';
  end if;

  select * into src from public.clients where id = p_source for update;
  if not found then raise exception 'FUSION_SOURCE_INTROUVABLE'; end if;
  select * into tgt from public.clients where id = p_into for update;
  if not found then raise exception 'FUSION_CIBLE_INTROUVABLE'; end if;

  if src.email is not null and tgt.email is not null and lower(trim(src.email)) <> lower(trim(tgt.email)) then
    raise exception 'FUSION_EMAIL_DIFFERENT';
  end if;

  v_email := coalesce(tgt.email, src.email);

  update public.reservations set client_id = p_into where client_id = p_source;

  update public.clients set email = null where id = p_source;

  update public.clients set
    name = coalesce(nullif(trim(tgt.name), ''), src.name),
    phone = coalesce(nullif(trim(tgt.phone), ''), src.phone),
    email = v_email,
    notes = trim(both E'\n' from coalesce(nullif(trim(tgt.notes), ''), '') ||
      case when trim(src.notes) <> '' then E'\n[Fusion ' || to_char(now(), 'YYYY-MM-DD') || '] ' || trim(src.notes) else '' end)
  where id = p_into;

  delete from public.clients where id = p_source;
end;
$$;

create or replace function public.anonymize_client(p_client_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  c public.clients%rowtype;
  em text;
  anon_email text;
begin
  select * into c from public.clients where id = p_client_id for update;
  if not found then raise exception 'CLIENT_INTROUVABLE'; end if;
  if c.anonymized_at is not null then raise exception 'DEJA_ANONYMISEE'; end if;

  if exists (
    select 1 from public.reservations r
    where r.client_id = p_client_id and r.status <> 'annulee' and r.start_at >= now()
  ) then
    raise exception 'ANONYMISATION_RDV_A_VENIR';
  end if;

  em := lower(trim(coalesce(c.email, '')));
  if em <> '' and exists (
    select 1
    from public.workshop_registrations wr
    join public.workshops w on w.id = wr.workshop_id
    where lower(wr.email) = em
      and wr.status <> 'cancelled'
      and w.starts_at >= now()
  ) then
    raise exception 'ANONYMISATION_ATELIER_A_VENIR';
  end if;

  anon_email := left(p_client_id::text, 8) || '@anonymise.local';

  update public.clients set
    name = 'Cliente anonymisée',
    phone = '—',
    email = null,
    notes = '',
    marketing_consent = false,
    anonymized_at = now()
  where id = p_client_id;

  if em <> '' then
    update public.shop_orders set
      customer_name = 'Anonyme',
      customer_email = anon_email,
      customer_phone = '—',
      shipping_line1 = null,
      shipping_line2 = null,
      shipping_postal_code = null,
      shipping_city = null
    where lower(customer_email) = em;

    update public.workshop_registrations set
      full_name = 'Anonyme',
      email = anon_email,
      phone = null
    where lower(email) = em;
  end if;
end;
$$;

revoke all on function public.anonymize_client(uuid) from public, anon, authenticated;
grant execute on function public.anonymize_client(uuid) to service_role;

revoke all on function public.merge_clients(uuid, uuid) from public, anon, authenticated;
grant execute on function public.merge_clients(uuid, uuid) to service_role;

-- ─── create_salon_reservation : indicateur comptoir préférence non honorée ───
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
    client_id, service_id, start_at, end_at, worker_id, preference, status, source, note
  ) values (
    cid, p_service_id, p_start_at, v_end, wid,
    pref, st, p_source, res_note
  ) returning * into r;

  return jsonb_build_object(
    'id', r.id,
    'status', r.status,
    'worker_id', r.worker_id,
    'start_at', r.start_at,
    'end_at', r.end_at,
    'auto_assigned', auto_assigned,
    'preference_unavailable', (p_source = 'comptoir' and pref is not null and wid is null)
  );
end;
$$;

-- ─── Assertion lot Q (047, même couverture que 046) ───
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
    raise exception '047: fonction SECURITY DEFINER exécutable par anon: %', r.func_sig;
  end loop;

  for r in
    select p.proname
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in ('is_admin', 'is_employee', 'is_prestataire', 'current_worker_id', 'current_app_role')
      and not has_function_privilege('authenticated', p.oid, 'EXECUTE')
  loop
    raise exception '047: helper % non exécutable par authenticated', r.proname;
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
    raise exception '047: droits service_role manquants sur : %', v_missing;
  end if;

  if has_function_privilege('anon', 'public.merge_clients(uuid,uuid)'::regprocedure, 'EXECUTE') then
    raise exception '047: merge_clients ne doit pas être exécutable par anon';
  end if;
  if has_function_privilege('anon', 'public.anonymize_client(uuid)'::regprocedure, 'EXECUTE') then
    raise exception '047: anonymize_client ne doit pas être exécutable par anon';
  end if;
  if has_function_privilege('anon', 'public.salon_slot_within_opening_hours(timestamptz,timestamptz)'::regprocedure, 'EXECUTE') then
    raise exception '047: salon_slot_within_opening_hours ne doit pas être exécutable par anon';
  end if;
  if not exists (
    select 1 from pg_extension e join pg_namespace n on n.oid = e.extnamespace
    where e.extname = 'pgcrypto' and n.nspname = 'extensions'
  ) then
    raise exception '047: pgcrypto doit être dans le schéma extensions';
  end if;
end;
$$;