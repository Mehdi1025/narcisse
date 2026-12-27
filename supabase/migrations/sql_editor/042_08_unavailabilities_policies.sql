-- 042 — Étape 8/10
drop policy if exists worker_unavail on public.unavailabilities;

create policy worker_unavail_select on public.unavailabilities
  for select to authenticated
  using (worker_id = public.current_worker_id() or public.is_admin());

create policy worker_unavail_insert on public.unavailabilities
  for insert to authenticated
  with check (worker_id = public.current_worker_id() and status = 'en_attente');

create policy worker_unavail_delete on public.unavailabilities
  for delete to authenticated
  using (worker_id = public.current_worker_id() and status = 'en_attente');