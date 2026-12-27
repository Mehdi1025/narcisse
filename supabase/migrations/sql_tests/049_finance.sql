do $$
declare
  rid uuid;
begin
  insert into public.finance_entries (kind, amount_cents, payment_method, note)
  values ('ajustement', 100, 'especes', 'test');
  begin
    insert into public.finance_entries (kind, amount_cents, payment_method) values ('ajustement', 1, 'bitcoin');
    raise exception 'FAIL: payment_method non contrôlé';
  exception when check_violation then null;
  end;

  select id into rid from public.reservations where status = 'terminee' limit 1;
  if rid is not null then
    insert into public.finance_entries (kind, amount_cents, reservation_id, payment_method)
    values ('salon_encaissement', 5500, rid, 'carte');
    if not exists (
      select 1 from public.finance_entries_all
      where ref_id = rid::text and channel = 'salon' and amount_cents = 5500
    ) then
      raise exception 'FAIL: vue finance_entries_all salon';
    end if;
    delete from public.finance_entries where reservation_id = rid and kind = 'salon_encaissement';
  end if;

  delete from public.finance_entries where note = 'test';
  if not has_table_privilege('service_role', 'public.finance_entries_all'::regclass, 'SELECT') then
    raise exception 'FAIL: vue finance_entries_all';
  end if;
end;
$$;

select '049_finance sql_tests OK' as result;