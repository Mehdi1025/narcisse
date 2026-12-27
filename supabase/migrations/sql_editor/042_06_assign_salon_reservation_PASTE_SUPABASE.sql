-- SUPABASE tout le fichier Ctrl+A puis Run (un point-virgule seulement a la toute fin)
do $paste06$
begin
  execute replace($stmt$
create or replace function public.assign_salon_reservation(
  p_reservation_id uuid,
  p_worker_id text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $body$
declare
  r public.reservations%rowtype@@
begin
  if not public.is_admin() then raise exception 'Accès réservé à l''administration'@@ end if@@

  select * into r from public.reservations where id = p_reservation_id for update@@
  if not found then raise exception 'Réservation introuvable'@@ end if@@
  if r.status = 'annulee' then raise exception 'Réservation annulée'@@ end if@@

  perform pg_advisory_xact_lock(hashtext('salon_worker_' || p_worker_id))@@

  if not public.salon_can_assign_worker(p_worker_id, r.service_id, r.start_at, r.end_at, r.id) then
    raise exception 'CRENEAU_INDISPONIBLE'@@
  end if@@

  update public.reservations
  set worker_id = p_worker_id, status = 'confirmee'
  where id = p_reservation_id
  returning * into r@@

  return jsonb_build_object('id', r.id, 'status', r.status, 'worker_id', r.worker_id)@@
end@@
$body$@@
$stmt$, '@@', chr(59))
end
$paste06$;