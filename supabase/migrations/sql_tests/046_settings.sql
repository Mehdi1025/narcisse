-- Scénarios Lot Q1 — après 046 (exécuter en tant que postgres, base de test migrations)

\set ON_ERROR_STOP on

-- Horizon élargi pour les dates fixes de test
update public.shop_settings set value = '2000'::jsonb where key = 'salon_horizon_days';

-- 1) Dimanche → refus
do $$
begin
  perform public.salon_validate_online_slot(
    timestamptz '2030-06-02 10:00:00+02', -- dimanche Paris
    timestamptz '2030-06-02 11:00:00+02'
  );
  raise exception 'FAIL: dimanche aurait dû être refusé';
exception
  when others then
    if sqlerrm not like '%HORS_OUVERTURE%' and sqlerrm not like '%FERMETURE%' then
      raise;
    end if;
end;
$$;

-- 2) Fermeture salon
insert into public.salon_closures (start_at, end_at, reason)
values (timestamptz '2030-06-03 00:00:00+02', timestamptz '2030-06-04 00:00:00+02', 'test');

do $$
begin
  perform public.salon_validate_online_slot(
    timestamptz '2030-06-03 14:00:00+02',
    timestamptz '2030-06-03 15:00:00+02'
  );
  raise exception 'FAIL: fermeture aurait dû bloquer';
exception
  when others then
    if sqlerrm not like '%FERMETURE_SALON%' then raise; end if;
end;
$$;

delete from public.salon_closures where reason = 'test';

-- 3) Prestation désactivée en ligne
update public.services set active = false where id = 'visage';
do $$
begin
  perform public.create_salon_reservation(
    'Test', '0600000001', 't@example.com', 'visage',
    timestamptz '2030-06-03 14:00:00+02', null, 'en_ligne'
  );
  raise exception 'FAIL: prestation inactive aurait dû être refusée';
exception
  when others then
    if sqlerrm not like '%PRESTATION_INACTIVE%' then raise; end if;
end;
$$;
update public.services set active = true where id = 'visage';

-- 4) Délai minimum modifiable
update public.shop_settings set value = '120'::jsonb where key = 'salon_min_lead_minutes';
do $$
begin
  perform public.salon_validate_online_slot(
    now() + interval '60 minutes',
    now() + interval '120 minutes'
  );
  raise exception 'FAIL: lead 120 min aurait dû bloquer un créneau à +60min';
exception
  when others then
    if sqlerrm not like '%CRENEAU_PASSE%' then raise; end if;
end;
$$;
update public.shop_settings set value = '30'::jsonb where key = 'salon_min_lead_minutes';
update public.shop_settings set value = '90'::jsonb where key = 'salon_horizon_days';

-- 5) anon / authenticated : pas d'accès tables 046
do $$
begin
  if has_table_privilege('anon', 'public.salon_closures'::regclass, 'SELECT') then
    raise exception 'FAIL: anon ne doit pas SELECT salon_closures';
  end if;
  if has_table_privilege('authenticated', 'public.salon_opening_hours'::regclass, 'INSERT') then
    raise exception 'FAIL: authenticated ne doit pas INSERT salon_opening_hours';
  end if;
end;
$$;

select '046_settings sql_tests OK' as result;