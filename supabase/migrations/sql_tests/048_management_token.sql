-- Lot Q3 jeton — après 048

do $$
declare
  tok text := replace(replace(rtrim(encode(extensions.gen_random_bytes(32), 'base64'), '='), '+', '-'), '/', '_');
  h text;
  wid text;
  cid uuid := gen_random_uuid();
  sid text;
  rid uuid;
  res jsonb;
begin
  h := public.salon_management_token_hash(tok);
  if h is null or length(h) <> 64 then raise exception 'FAIL: hash sha256'; end if;

  select public.get_salon_reservation_by_management_token('court') into res;
  if res is not null then raise exception 'FAIL: jeton court'; end if;

  if has_function_privilege('anon', 'public.get_salon_reservation_by_management_token(text)'::regprocedure, 'EXECUTE') then
    raise exception 'FAIL: anon ne doit pas exécuter get token';
  end if;
  if has_function_privilege('authenticated', 'public.cancel_salon_reservation_by_management_token(text)'::regprocedure, 'EXECUTE') then
    raise exception 'FAIL: authenticated ne doit pas annuler par jeton';
  end if;

  select id into wid from public.workers limit 1;
  select id into sid from public.services where active limit 1;
  if wid is null or sid is null then
    raise exception 'SKIP: pas de worker/service pour test annulation';
  end if;

  insert into public.clients (id, name, phone, email) values (cid, 'Jeton', '0600000099', 'jeton@test.fr');
  insert into public.reservations (
    id, client_id, service_id, worker_id, status, start_at, end_at, management_token_hash
  ) values (
    gen_random_uuid(), cid, sid, wid, 'confirmee',
    now() + interval '7 days', now() + interval '7 days 1 hour',
    public.salon_management_token_hash(tok)
  )
  returning id into rid;

  select public.cancel_salon_reservation_by_management_token(tok) into res;
  if (res->>'cancelled_worker_id') is distinct from wid then
    raise exception 'FAIL: cancelled_worker_id non conservé';
  end if;
  if (select worker_id from public.reservations where id = rid) is not null then
    raise exception 'FAIL: worker_id devrait être null après annulation';
  end if;

  delete from public.reservations where id = rid;
  delete from public.clients where id = cid;
end;
$$;

select '048_management_token sql_tests OK' as result;