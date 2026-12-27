-- 042 — Étape 9/10 (SQL Editor : pas de « ; » dans le corps)
create or replace function public.list_salon_reminder_reservation_ids()
returns setof uuid
language sql
security definer
set search_path = public
as $fn$
  select r.id
  from public.reservations r
  where r.status = 'confirmee'
    and r.start_at > now()
    and r.reminder_email_sent_at is null
    and (r.start_at at time zone 'Europe/Paris')::date
      = ((now() at time zone 'Europe/Paris')::date + interval '1 day')::date
$fn$;