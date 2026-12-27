do $$
begin
  insert into public.finance_entries (kind, amount_cents, note)
  values ('ajustement', 100, 'test');
  delete from public.finance_entries where note = 'test';
end;
$$;

select '049_finance sql_tests OK' as result;