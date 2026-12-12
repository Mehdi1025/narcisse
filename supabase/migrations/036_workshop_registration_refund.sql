-- 036 — Payment Intent atelier + remboursement

alter table public.workshop_registrations
  add column if not exists stripe_payment_intent_id text,
  add column if not exists refunded_at timestamptz;

create index if not exists workshop_registrations_stripe_pi_idx
  on public.workshop_registrations (stripe_payment_intent_id)
  where stripe_payment_intent_id is not null;

drop function if exists public.confirm_workshop_registration_payment(uuid, text);

create or replace function public.confirm_workshop_registration_payment(
  p_registration_id uuid,
  p_stripe_session_id text default null,
  p_stripe_payment_intent_id text default null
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
    stripe_checkout_session_id = coalesce(nullif(trim(p_stripe_session_id), ''), stripe_checkout_session_id),
    stripe_payment_intent_id = coalesce(nullif(trim(p_stripe_payment_intent_id), ''), stripe_payment_intent_id)
  where id = p_registration_id
  returning * into r;

  return jsonb_build_object('id', r.id, 'status', st, 'waitlist_position', pos);
end;
$$;

grant execute on function public.confirm_workshop_registration_payment(uuid, text, text) to service_role;