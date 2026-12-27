-- Lot R2 — après 051

do $$
declare
  wid text;
  sid text := 'visage';
  cid uuid;
  r1 uuid := gen_random_uuid();
  r2 uuid := gen_random_uuid();
  r3 uuid := gen_random_uuid();
  cl uuid := gen_random_uuid();
  st uuid;
  m date := '2026-06-01'::date;
begin
  select id into wid from public.workers limit 1;
  if wid is null then raise exception 'SKIP: aucun worker'; end if;

  update public.workers set commission_rate = 40.00 where id = wid;
  insert into public.worker_service_rates (worker_id, service_id, rate)
  values (wid, sid, 50.00)
  on conflict (worker_id, service_id) do update set rate = 50.00;

  insert into public.clients (id, name, phone) values (cl, 'Comm test', '0600000091');

  insert into public.reservations (id, client_id, service_id, worker_id, status, start_at, end_at, management_token_hash)
  values
    (r1, cl, sid, wid, 'terminee', '2026-06-10 10:00+00', '2026-06-10 11:00+00', encode(extensions.digest(r1::text, 'sha256'), 'hex')),
    (r2, cl, 'consultation', wid, 'terminee', '2026-06-12 10:00+00', '2026-06-12 11:00+00', encode(extensions.digest(r2::text, 'sha256'), 'hex')),
    (r3, cl, sid, wid, 'terminee', '2026-06-14 10:00+00', '2026-06-14 11:00+00', encode(extensions.digest(r3::text, 'sha256'), 'hex'));

  insert into public.finance_entries (kind, amount_cents, reservation_id, payment_method, recorded_at)
  values
    ('salon_encaissement', 10000, r1, 'carte', '2026-06-10 12:00+00'),
    ('salon_encaissement', 6000, r2, 'carte', '2026-06-12 12:00+00'),
    ('salon_encaissement', 0, r3, 'offert', '2026-06-14 12:00+00');

  st := public.build_prestataire_statement(wid, m);

  if (select commission_cents from public.prestataire_statement_lines where statement_id = st and reservation_id = r1) <> 5000 then
    raise exception 'FAIL: commission 50%% sur 100€';
  end if;
  if (select commission_cents from public.prestataire_statement_lines where statement_id = st and reservation_id = r2) <> 2400 then
    raise exception 'FAIL: commission 40%% sur 60€';
  end if;
  if (select commission_cents from public.prestataire_statement_lines where statement_id = st and reservation_id = r3) <> 0 then
    raise exception 'FAIL: offert 0€';
  end if;

  perform public.validate_prestataire_statement(st);
  begin
    perform public.build_prestataire_statement(wid, m);
    raise exception 'FAIL: RELEVE_FIGE attendu';
  exception when others then
    if position('RELEVE_FIGE' in sqlerrm) = 0 then raise; end if;
  end;

  perform public.pay_prestataire_statement(st, 'VIR-TEST');
  if (select count(*) from public.expenses where prestataire_statement_id = st) <> 1 then
    raise exception 'FAIL: une seule dépense commission';
  end if;

  delete from public.expenses where prestataire_statement_id = st;
  delete from public.prestataire_statement_lines where statement_id = st;
  delete from public.prestataire_statements where id = st;
  delete from public.finance_entries where reservation_id in (r1, r2, r3);
  delete from public.reservations where id in (r1, r2, r3);
  delete from public.clients where id = cl;
end;
$$;

do $$
declare
  wid text;
begin
  select id into wid from public.workers limit 1;
  update public.workers set commission_rate = null where id = wid;
  begin
    perform public.build_prestataire_statement(wid, '2026-07-01'::date);
    raise exception 'FAIL: TAUX_MANQUANT';
  exception when others then
    if position('TAUX_MANQUANT' in sqlerrm) = 0 then raise; end if;
  end;
  update public.workers set commission_rate = 40.00 where id = wid;
end;
$$;

select '051_commissions sql_tests OK' as result;