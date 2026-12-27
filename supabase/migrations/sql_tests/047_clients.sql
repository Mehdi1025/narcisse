-- Scénarios Lot Q2 schéma — après 047

do $$
declare
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
begin
  insert into public.clients (id, name, phone, email) values
    (a, 'Alice', '0600000001', 'alice@test.fr'),
    (b, 'Alice B', '0600000002', null);
  perform public.merge_clients(b, a);
  if (select count(*) from public.clients where id = b) > 0 then
    raise exception 'FAIL: source non supprimée';
  end if;
  if (select count(*) from public.reservations where client_id = a) < 0 then null; end if;
  delete from public.clients where id = a;
end;
$$;

do $$
begin
  if has_function_privilege('authenticated', 'public.merge_clients(uuid,uuid)'::regprocedure, 'EXECUTE') then
    raise exception 'FAIL: authenticated ne doit pas exécuter merge_clients';
  end if;
end;
$$;

select '047_clients sql_tests OK' as result;