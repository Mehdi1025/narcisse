-- Lot Q3 jeton — après 048

do $$
declare
  tok text;
  payload jsonb;
  rid uuid;
begin
  select public.get_salon_reservation_by_management_token('court') into payload;
  if payload is not null then raise exception 'FAIL: jeton court ne doit pas retourner'; end if;

  select management_token, id into tok, rid
  from public.reservations
  order by created_at desc
  limit 1;

  if tok is null then
    raise notice 'SKIP: aucune réservation pour test jeton';
    return;
  end if;

  select public.get_salon_reservation_by_management_token(tok) into payload;
  if payload is null or payload->>'id' is null then
    raise exception 'FAIL: jeton valide introuvable';
  end if;
end;
$$;

select '048_management_token sql_tests OK' as result;