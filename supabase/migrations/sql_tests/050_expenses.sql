-- Scénarios Lot R1 — après 050

do $$
declare
  cid uuid;
  e1 uuid;
  e2 uuid;
begin
  insert into public.recurring_charges (
    label, category, amount_cents, frequency, due_day, start_date
  ) values (
    'Loyer test', 'loyer', 120000, 'mensuelle', 5, '2026-01-01'::date
  )
  returning id into cid;

  e1 := public.pointer_recurring_charge(cid, '2026-03-01'::date);
  if e1 is null then raise exception 'FAIL: pointage sans id'; end if;

  begin
    e2 := public.pointer_recurring_charge(cid, '2026-03-15'::date);
    raise exception 'FAIL: double pointage autorisé';
  exception
    when others then
      if sqlerrm not like '%CHARGE_DEJA_POINTEE%' and position('CHARGE_DEJA_POINTEE' in sqlerrm) = 0 then
        raise exception 'FAIL: attendu CHARGE_DEJA_POINTEE, obtenu %', sqlerrm;
      end if;
  end;

  delete from public.expenses where recurring_charge_id = cid;
  delete from public.recurring_charges where id = cid;
end;
$$;

do $$
declare
  tid uuid;
begin
  insert into public.recurring_charges (
    label, category, amount_cents, frequency, due_day, start_date
  ) values (
    'Trim test', 'assurances', 30000, 'trimestrielle', 10, '2026-01-01'::date
  )
  returning id into tid;

  perform public.pointer_recurring_charge(tid, '2026-01-01'::date);

  begin
    perform public.pointer_recurring_charge(tid, '2026-02-01'::date);
    raise exception 'FAIL: février hors échéance trimestrielle';
  exception
    when others then
      if position('MOIS_HORS_ECHEANCE' in sqlerrm) = 0 then
        raise exception 'FAIL: attendu MOIS_HORS_ECHEANCE, obtenu %', sqlerrm;
      end if;
  end;

  if not public.is_recurring_charge_due_month('trimestrielle', '2026-01-01'::date, '2026-04-01'::date) then
    raise exception 'FAIL: avril devrait être dû';
  end if;

  delete from public.expenses where recurring_charge_id = tid;
  delete from public.recurring_charges where id = tid;
end;
$$;

do $$
begin
  if has_table_privilege('anon', 'public.expenses'::regclass, 'SELECT')
     or has_table_privilege('authenticated', 'public.expenses'::regclass, 'SELECT') then
    raise exception 'FAIL: anon/authenticated ne doit pas lire expenses';
  end if;
  if has_table_privilege('anon', 'public.recurring_charges'::regclass, 'SELECT')
     or has_table_privilege('authenticated', 'public.recurring_charges'::regclass, 'SELECT') then
    raise exception 'FAIL: anon/authenticated ne doit pas lire recurring_charges';
  end if;
  if has_function_privilege('authenticated', 'public.pointer_recurring_charge(uuid,date)'::regprocedure, 'EXECUTE') then
    raise exception 'FAIL: authenticated ne doit pas exécuter pointer_recurring_charge';
  end if;
end;
$$;

select '050_expenses sql_tests OK' as result;