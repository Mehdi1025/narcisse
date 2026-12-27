-- Lot R3 — après 052

do $$
declare
  wid text;
  did uuid;
begin
  select id into wid from public.workers limit 1;
  if wid is null then raise exception 'SKIP: aucun worker'; end if;

  insert into public.prestataire_documents (
    worker_id, doc_type, label, file_path, expires_at, uploaded_by
  ) values (
    wid, 'rc_pro', 'RC test', wid || '/00000000-0000-0000-0000-000000000001.pdf', '2027-01-01', 'admin'
  )
  returning id into did;

  if has_table_privilege('anon', 'public.prestataire_documents'::regclass, 'SELECT') then
    raise exception 'FAIL: anon SELECT prestataire_documents';
  end if;
  if has_table_privilege('authenticated', 'public.prestataire_documents'::regclass, 'SELECT') then
    raise exception 'FAIL: authenticated SELECT prestataire_documents';
  end if;

  delete from public.prestataire_documents where id = did;
end;
$$;

select '052_prestataire_documents sql_tests OK' as result;