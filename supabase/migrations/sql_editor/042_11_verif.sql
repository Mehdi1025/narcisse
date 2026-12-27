-- 042 — Vérification (optionnel)
select proname
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and proname in (
    'transition_salon_reservation',
    'salon_validate_online_slot',
    'salon_pick_auto_worker',
    'create_salon_reservation'
  )
order by proname;