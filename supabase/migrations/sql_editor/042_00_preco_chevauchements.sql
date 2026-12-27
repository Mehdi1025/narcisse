-- 042 — Pré-contrôle (optionnel si déjà fait : chevauchements = null)
select string_agg(distinct a.id::text || '<>' || b.id::text, ', ') as chevauchements
from public.reservations a
join public.reservations b
  on a.worker_id is not null
 and b.worker_id is not null
 and a.worker_id = b.worker_id
 and a.id < b.id
 and a.status in ('confirmee', 'en_cours')
 and b.status in ('confirmee', 'en_cours')
 and tstzrange(a.start_at, a.end_at, '[)') && tstzrange(b.start_at, b.end_at, '[)');