-- Lot R4 — après 053 (ajustement plafonné)

do $$
declare
  wid text;
  cl uuid := gen_random_uuid();
  rid uuid := gen_random_uuid();
  eid uuid;
begin
  select id into wid from public.workers limit 1;
  if wid is null then raise exception 'SKIP: aucun worker'; end if;

  insert into public.clients (id, name, phone) values (cl, 'Ajust test', '0600000092');

  insert into public.reservations (
    id, client_id, service_id, worker_id, status, start_at, end_at, management_token_hash
  ) values (
    rid, cl, 'visage', wid, 'terminee',
    '2026-08-10 10:00+00', '2026-08-10 11:00+00',
    encode(extensions.digest(rid::text, 'sha256'), 'hex')
  );

  insert into public.finance_entries (kind, amount_cents, reservation_id, payment_method, recorded_at)
  values ('salon_encaissement', 10000, rid, 'carte', '2026-08-10 12:00+00');

  eid := public.apply_reservation_ajustement(rid, -4000, 'carte', 'Remboursement partiel');
  if eid is null then raise exception 'FAIL: ajustement sans id'; end if;

  begin
    perform public.apply_reservation_ajustement(rid, -7000, 'carte', 'Trop');
    raise exception 'FAIL: ajustement excédentaire autorisé';
  exception
    when others then
      if position('AJUSTEMENT_DEPASSE_ENCAISSE' in sqlerrm) = 0 then
        raise exception 'FAIL: attendu AJUSTEMENT_DEPASSE_ENCAISSE, obtenu %', sqlerrm;
      end if;
  end;

  delete from public.finance_entries where reservation_id = rid;
  delete from public.reservations where id = rid;
  delete from public.clients where id = cl;
end;
$$;

do $$
declare
  oid uuid;
  nid uuid;
begin
  insert into public.obligations (label, category, due_date, recurrence)
  values ('Test mensuel', 'autre', '2026-12-01', 'mensuelle')
  returning id into oid;

  nid := public.complete_obligation(oid);
  if nid is null then raise exception 'FAIL: occurrence suivante attendue'; end if;

  delete from public.obligations where id in (oid, nid);
end;
$$;

select '053_treasury sql_tests OK' as result;