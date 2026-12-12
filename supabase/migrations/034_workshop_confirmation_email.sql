-- 034 — e-mail confirmation inscription atelier (idempotent)

alter table public.workshop_registrations
  add column if not exists confirmation_email_sent_at timestamptz;