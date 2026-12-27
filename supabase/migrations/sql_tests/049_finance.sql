do $$
declare
  rid uuid;
  o1 uuid := gen_random_uuid();
  o2 uuid := gen_random_uuid();
  line_cnt int;
  line_sum bigint;
  tok1 text := replace(rtrim(encode(extensions.gen_random_bytes(24), 'base64'), '='), '+', '-');
  tok2 text := replace(rtrim(encode(extensions.gen_random_bytes(24), 'base64'), '='), '+', '-');
begin
  insert into public.finance_entries (kind, amount_cents, payment_method, note)
  values ('ajustement', 100, 'especes', 'test');
  begin
    insert into public.finance_entries (kind, amount_cents, payment_method) values ('ajustement', 1, 'bitcoin');
    raise exception 'FAIL: payment_method non contrôlé';
  exception when check_violation then null;
  end;

  insert into public.shop_orders (
    id, order_number, status, payment_status, fulfillment, tracking_token,
    customer_name, customer_email, subtotal_cents, total_cents,
    paid_at, refunded_at
  ) values (
    o1, 'T-049-50', 'preparing', 'refunded', 'pickup', tok1,
    'A', 'a049@test.fr', 5000, 5000,
    timestamptz '2025-01-05 12:00:00+01', timestamptz '2025-01-08 12:00:00+01'
  );

  insert into public.shop_orders (
    id, order_number, status, payment_status, fulfillment, tracking_token,
    customer_name, customer_email, subtotal_cents, total_cents,
    paid_at
  ) values (
    o2, 'T-049-30', 'preparing', 'paid', 'pickup', tok2,
    'B', 'b049@test.fr', 3000, 3000,
    timestamptz '2025-01-06 12:00:00+01'
  );

  select count(*)::int, coalesce(sum(amount_cents), 0)::bigint
  into line_cnt, line_sum
  from public.finance_entries_all
  where channel = 'boutique' and ref_id in (o1, o2);

  if line_cnt <> 3 then
    raise exception 'FAIL: attendu 3 lignes boutique, obtenu %', line_cnt;
  end if;
  if line_sum <> 3000 then
    raise exception 'FAIL: total boutique attendu 3000, obtenu %', line_sum;
  end if;

  delete from public.shop_orders where id in (o1, o2);

  select id into rid from public.reservations where status = 'terminee' limit 1;
  if rid is not null then
    insert into public.finance_entries (kind, amount_cents, reservation_id, payment_method)
    values ('salon_encaissement', 5500, rid, 'carte');
    if not exists (
      select 1 from public.finance_entries_all
      where ref_id = rid and channel = 'salon' and amount_cents = 5500
    ) then
      raise exception 'FAIL: vue finance_entries_all salon';
    end if;
    delete from public.finance_entries where reservation_id = rid and kind = 'salon_encaissement';
  end if;

  begin
    insert into public.finance_entries (kind, amount_cents, payment_method, reservation_id)
    select 'salon_encaissement', 0, 'offert', id from public.reservations limit 1;
  exception when others then
    raise exception 'FAIL: encaissement offert 0 non accepté';
  end;
  delete from public.finance_entries where payment_method = 'offert' and amount_cents = 0;

  delete from public.finance_entries where note = 'test';
  if not has_table_privilege('service_role', 'public.finance_entries_all'::regclass, 'SELECT') then
    raise exception 'FAIL: vue finance_entries_all';
  end if;
end;
$$;

select '049_finance sql_tests OK' as result;