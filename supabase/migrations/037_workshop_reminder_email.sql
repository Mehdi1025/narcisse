-- 037 — Rappel e-mail J-1 (inscriptions confirmées)

alter table public.workshop_registrations
  add column if not exists reminder_email_sent_at timestamptz;

create or replace function public.list_workshop_reminder_registration_ids()
returns setof uuid
language sql
security definer
set search_path = public
as $$
  select r.id
  from public.workshop_registrations r
  join public.workshops w on w.id = r.workshop_id
  where w.status = 'published'
    and w.starts_at > now()
    and r.status = 'registered'
    and r.reminder_email_sent_at is null
    and (w.starts_at at time zone 'Europe/Paris')::date
      = ((now() at time zone 'Europe/Paris')::date + interval '1 day')::date;
$$;

grant execute on function public.list_workshop_reminder_registration_ids() to service_role;