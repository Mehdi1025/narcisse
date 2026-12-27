-- Scénarios Lot Q2 — après 047

do $$
declare
  tgt uuid := gen_random_uuid();
  src uuid := gen_random_uuid();
begin
  insert into public.clients (id, name, phone, email) values
    (tgt, 'Cible', '0600000001', null),
    (src, 'Source', '0600000002', 'merge-test@test.fr');
  perform public.merge_clients(src, tgt);
  if (select email from public.clients where id = tgt) <> 'merge-test@test.fr' then
    raise exception 'FAIL: email non transféré';
  end if;
  if exists (select 1 from public.clients where id = src) then
    raise exception 'FAIL: source non supprimée';
  end if;
  delete from public.clients where id = tgt;
end;
$$;

do $$
declare
  cid uuid := gen_random_uuid();
  em text := 'anon-shop-' || left(cid::text, 8) || '@test.fr';
  anon_em text;
begin
  insert into public.clients (id, name, phone, email) values (cid, 'Anon Test', '0611111111', em);
  insert into public.shop_orders (
    id, order_number, status, payment_status, fulfillment, tracking_token,
    customer_name, customer_email, customer_phone, subtotal_cents, total_cents
  ) values (
    gen_random_uuid(), 'T-' || replace(left(cid::text, 12), '-', ''),
    'preparing', 'paid', 'pickup',
    replace(rtrim(encode(extensions.gen_random_bytes(24), 'base64'), '='), '+', '-'),
    'Marie', em, '0611111111', 4200, 4200
  );
  perform public.anonymize_client(cid);
  anon_em := left(cid::text, 8) || '@anonymise.local';
  if not exists (
    select 1 from public.shop_orders
    where customer_email = anon_em and customer_name = 'Anonyme' and total_cents = 4200
  ) then
    raise exception 'FAIL: shop_orders non anonymisées';
  end if;
  delete from public.shop_orders where customer_email = anon_em;
end;
$$;

do $$
begin
  if has_function_privilege('authenticated', 'public.merge_clients(uuid,uuid)'::regprocedure, 'EXECUTE') then
    raise exception 'FAIL: authenticated ne doit pas exécuter merge_clients';
  end if;
  if has_function_privilege('authenticated', 'public.anonymize_client(uuid)'::regprocedure, 'EXECUTE') then
    raise exception 'FAIL: authenticated ne doit pas exécuter anonymize_client';
  end if;
end;
$$;

select '047_clients sql_tests OK' as result;