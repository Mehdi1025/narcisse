-- 042 — Étape 4/10 (SQL Editor : language sql, pas de variable wid)
create or replace function public.salon_pick_auto_worker(
  p_service_id text,
  p_start timestamptz,
  p_end timestamptz
)
returns text
language sql
stable
security definer
set search_path = public
as $fn$
  select w.id
  from public.workers w
  where p_service_id = any (w.service_ids)
    and public.salon_can_assign_worker(w.id, p_service_id, p_start, p_end, null)
  order by (
    select coalesce(sum(extract(epoch from (r.end_at - r.start_at)) / 60.0), 0)
    from public.reservations r
    where r.worker_id = w.id
      and r.status in ('confirmee', 'en_cours')
      and (r.start_at at time zone 'Europe/Paris')::date = (p_start at time zone 'Europe/Paris')::date
  ), w.id
  limit 1
$fn$;