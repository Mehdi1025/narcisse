-- 033 — Tarif atelier + inscription payante Stripe (après 032a enum)

alter table public.workshops
  add column if not exists price_cents int not null default 0;

alter table public.workshops
  drop constraint if exists workshops_price_cents_check;

alter table public.workshops
  add constraint workshops_price_cents_check check (price_cents >= 0 and price_cents <= 500000);

alter table public.workshop_registrations
  add column if not exists stripe_checkout_session_id text,
  add column if not exists paid_at timestamptz;

create index if not exists workshop_registrations_pending_idx
  on public.workshop_registrations (workshop_id, status)
  where status = 'pending_payment';

create or replace function public.register_for_workshop(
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
  taken int;
  st public.workshop_registration_status;
  pos int;
  rid uuid;
begin
  if p_full_name is null or trim(p_full_name) = '' or p_email is null or trim(p_email) = '' then
    raise exception 'Nom et e-mail requis';
  end if;

  select * into w from workshops where id = p_workshop_id and status = 'published' and ends_at > now();
  if not found then
    raise exception 'Atelier indisponible';
  end if;

  if coalesce(w.price_cents, 0) > 0 then
    raise exception 'Paiement en ligne requis pour cet atelier';
  end if;

  if exists (
    select 1 from workshop_registrations
    where workshop_id = p_workshop_id and lower(email) = lower(trim(p_email))
      and status <> 'cancelled'
  ) then
    raise exception 'Cette adresse est déjà inscrite';
  end if;

  select count(*)::int into taken from workshop_registrations
    where workshop_id = p_workshop_id and status in ('registered', 'attended');

  if taken < w.capacity then
    st := 'registered';
    pos := null;
  else
    st := 'waitlist';
    select coalesce(max(waitlist_position), 0) + 1 into pos from workshop_registrations
      where workshop_id = p_workshop_id and status = 'waitlist';
  end if;

  insert into workshop_registrations (workshop_id, full_name, email, phone, status, waitlist_position)
  values (p_workshop_id, trim(p_full_name), lower(trim(p_email)), nullif(trim(p_phone), ''), st, pos)
  returning id into rid;

  return jsonb_build_object('id', rid, 'status', st, 'waitlist_position', pos);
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
  taken int;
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

  select count(*)::int into taken from workshop_registrations
    where workshop_id = p_workshop_id
      and status in ('registered', 'attended', 'pending_payment');

  if taken >= w.capacity then
    raise exception 'Complet — inscrivez-vous sur la liste d''attente après ouverture des places (atelier gratuit) ou contactez le salon';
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

create or replace function public.confirm_workshop_registration_payment(
  p_registration_id uuid,
  p_stripe_session_id text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  r public.workshop_registrations%rowtype;
  w public.workshops%rowtype;
  taken int;
  st public.workshop_registration_status;
  pos int;
begin
  select * into r from workshop_registrations where id = p_registration_id for update;
  if not found then
    raise exception 'Inscription introuvable';
  end if;

  if r.status in ('registered', 'waitlist', 'attended') and r.paid_at is not null then
    return jsonb_build_object('id', r.id, 'status', r.status, 'waitlist_position', r.waitlist_position, 'already', true);
  end if;

  if r.status <> 'pending_payment' then
    raise exception 'Inscription non en attente de paiement';
  end if;

  select * into w from workshops where id = r.workshop_id;
  if w.status <> 'published' or w.ends_at <= now() then
    raise exception 'Atelier indisponible';
  end if;

  select count(*)::int into taken from workshop_registrations
    where workshop_id = r.workshop_id and status in ('registered', 'attended');

  if taken < w.capacity then
    st := 'registered';
    pos := null;
  else
    st := 'waitlist';
    select coalesce(max(waitlist_position), 0) + 1 into pos from workshop_registrations
      where workshop_id = r.workshop_id and status = 'waitlist';
  end if;

  update workshop_registrations
  set
    status = st,
    waitlist_position = pos,
    paid_at = coalesce(paid_at, now()),
    stripe_checkout_session_id = coalesce(nullif(trim(p_stripe_session_id), ''), stripe_checkout_session_id)
  where id = p_registration_id
  returning * into r;

  return jsonb_build_object('id', r.id, 'status', st, 'waitlist_position', pos);
end;
$$;

create or replace function public.cancel_workshop_registration_pending(p_registration_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update workshop_registrations
  set status = 'cancelled'
  where id = p_registration_id and status = 'pending_payment';
end;
$$;

grant execute on function public.start_paid_workshop_registration(uuid, text, text, text) to anon, authenticated;
grant execute on function public.confirm_workshop_registration_payment(uuid, text) to service_role;
grant execute on function public.cancel_workshop_registration_pending(uuid) to service_role;