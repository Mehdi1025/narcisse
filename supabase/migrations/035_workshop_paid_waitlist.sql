-- 035 — file d'attente ateliers payants + promotion auto

create or replace function public.renumber_workshop_waitlist(p_workshop_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  rec record;
  n int := 0;
begin
  for rec in
    select id from workshop_registrations
    where workshop_id = p_workshop_id and status = 'waitlist'
    order by waitlist_position nulls last, created_at
    for update
  loop
    n := n + 1;
    update workshop_registrations set waitlist_position = n where id = rec.id;
  end loop;
end;
$$;

create or replace function public.promote_workshop_waitlist(p_workshop_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  w public.workshops%rowtype;
  taken int;
  rid uuid;
begin
  select * into w from public.workshops where id = p_workshop_id for update;
  if not found then
    return null;
  end if;

  select count(*)::int into taken from public.workshop_registrations
    where workshop_id = p_workshop_id and status in ('registered', 'attended');

  if taken >= w.capacity then
    return null;
  end if;

  select id into rid from public.workshop_registrations
    where workshop_id = p_workshop_id and status = 'waitlist'
    order by waitlist_position nulls last, created_at
    limit 1
    for update skip locked;

  if rid is null then
    return null;
  end if;

  update public.workshop_registrations
  set status = 'registered', waitlist_position = null
  where id = rid;

  perform public.renumber_workshop_waitlist(p_workshop_id);
  return rid;
end;
$$;

create or replace function public.start_paid_workshop_registration(
  p_workshop_id uuid,
  p_full_name text,
  p_email text,
  p_phone text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  w public.workshops%rowtype;
  rid uuid;
begin
  if p_full_name is null or trim(p_full_name) = '' or p_email is null or trim(p_email) = '' then
    raise exception 'Nom et e-mail requis';
  end if;

  select * into w from workshops where id = p_workshop_id and status = 'published' and ends_at > now();
  if not found then
    raise exception 'Atelier indisponible';
  end if;

  if coalesce(w.price_cents, 0) <= 0 then
    raise exception 'Cet atelier est gratuit — inscription directe';
  end if;

  if exists (
    select 1 from workshop_registrations
    where workshop_id = p_workshop_id and lower(email) = lower(trim(p_email))
      and status <> 'cancelled'
  ) then
    raise exception 'Cette adresse est déjà inscrite';
  end if;

  insert into workshop_registrations (
    workshop_id, full_name, email, phone, status, waitlist_position
  )
  values (
    p_workshop_id, trim(p_full_name), lower(trim(p_email)), nullif(trim(p_phone), ''),
    'pending_payment', null
  )
  returning id into rid;

  return jsonb_build_object(
    'id', rid,
    'price_cents', w.price_cents,
    'workshop_title', w.title
  );
end;
$$;

grant execute on function public.renumber_workshop_waitlist(uuid) to service_role;
grant execute on function public.promote_workshop_waitlist(uuid) to service_role;