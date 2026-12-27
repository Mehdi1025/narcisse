-- 042 — Étape 1/10 : activer btree_gist (Dashboard → Extensions) si l’étape échoue sur « gist ».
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