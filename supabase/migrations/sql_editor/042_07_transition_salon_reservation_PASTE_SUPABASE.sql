-- SUPABASE tout le fichier Ctrl+A puis Run (un point-virgule seulement a la toute fin)
do $paste07$
begin
  execute replace($stmt$
create or replace function public.transition_salon_reservation(
  p_id uuid,
  p_status public.reservation_status,
  p_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $body$
declare
  r public.reservations%rowtype@@
  admin boolean := public.is_admin()@@
  mine boolean@@
begin
  if p_status = 'confirmee' then
    raise exception 'Transition interdite — utilisez l''affectation'@@
  end if@@

  select * into r from public.reservations where id = p_id for update@@
  if not found then raise exception 'Réservation introuvable'@@ end if@@

  mine := r.worker_id is not null and r.worker_id = public.current_worker_id()@@

  if p_status in ('en_cours', 'absence', 'terminee') and r.worker_id is null then
    raise exception 'Affectation requise'@@
  end if@@

  if admin then
    if r.status = 'confirmee' and p_status not in ('en_cours', 'annulee', 'absence') then
      raise exception 'Transition non autorisée'@@
    elsif r.status = 'en_cours' and p_status <> 'terminee' then
      raise exception 'Transition non autorisée'@@
    elsif r.status = 'a_affecter' and p_status <> 'annulee' then
      raise exception 'Transition non autorisée'@@
    elsif r.status not in ('confirmee', 'en_cours', 'a_affecter') then
      raise exception 'Transition non autorisée'@@
    end if@@
  elsif public.is_employee() and mine then
    if p_status = 'annulee' then raise exception 'Transition non autorisée'@@ end if@@
    if r.status = 'confirmee' and p_status not in ('en_cours', 'absence') then
      raise exception 'Transition non autorisée'@@
    elsif r.status = 'en_cours' and p_status <> 'terminee' then
      raise exception 'Transition non autorisée'@@
    elsif r.status not in ('confirmee', 'en_cours') then
      raise exception 'Transition non autorisée'@@
    end if@@
  else
    raise exception 'Accès refusé'@@
  end if@@

  if p_status in ('en_cours', 'terminee') and r.worker_id is not null then
    perform pg_advisory_xact_lock(hashtext('salon_worker_' || r.worker_id))@@
    if not public.salon_can_assign_worker(r.worker_id, r.service_id, r.start_at, r.end_at, r.id) then
      raise exception 'CRENEAU_INDISPONIBLE'@@
    end if@@
  end if@@

  update public.reservations
  set
    status = p_status,
    worker_id = case when p_status = 'annulee' and admin then null else worker_id end,
    note = case
      when p_note is not null and trim(p_note) <> '' then
        trim(both E'\n' from coalesce(note, '') || E'\n' || trim(p_note))
      else note
    end
  where id = p_id
  returning * into r@@

  return jsonb_build_object('id', r.id, 'status', r.status, 'worker_id', r.worker_id)@@
end@@
$body$@@
$stmt$, '@@', chr(59))
end
$paste07$;