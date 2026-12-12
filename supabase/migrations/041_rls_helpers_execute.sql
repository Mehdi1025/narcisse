-- 041 — Helpers RLS : EXECUTE pour authenticated (rétabli après sweep 040)
-- Les policies RLS appellent is_admin(), is_employee(), current_worker_id(), current_app_role().
-- Sans EXECUTE pour authenticated, tout accès back-office → permission denied.

revoke all on function public.is_admin() from public, anon;
revoke all on function public.is_employee() from public, anon;
revoke all on function public.current_worker_id() from public, anon;
revoke all on function public.current_app_role() from public, anon;

grant execute on function public.is_admin() to authenticated, service_role;
grant execute on function public.is_employee() to authenticated, service_role;
grant execute on function public.current_worker_id() to authenticated, service_role;
grant execute on function public.current_app_role() to authenticated, service_role;