-- 039 — Rappel e-mail J-1 rendez-vous salon

alter table public.reservations
  add column if not exists reminder_email_sent_at timestamptz;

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

grant execute on function public.list_salon_reminder_reservation_ids() to service_role;