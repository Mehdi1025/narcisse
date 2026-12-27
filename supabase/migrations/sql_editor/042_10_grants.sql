-- 042 — Étape 10/10
revoke all on function public.salon_validate_online_slot(timestamptz) from public, anon, authenticated;
revoke all on function public.salon_pick_auto_worker(text, timestamptz, timestamptz) from public, anon, authenticated;
revoke all on function public.salon_normalize_phone(text) from public, anon, authenticated;

grant execute on function public.salon_normalize_phone(text) to service_role;
grant execute on function public.salon_validate_online_slot(timestamptz) to service_role;
grant execute on function public.salon_pick_auto_worker(text, timestamptz, timestamptz) to service_role;

revoke all on function public.create_salon_reservation(text, text, text, text, timestamptz, text, public.reservation_source) from public, anon, authenticated;
grant execute on function public.create_salon_reservation(text, text, text, text, timestamptz, text, public.reservation_source) to service_role;

revoke all on function public.assign_salon_reservation(uuid, text) from public, anon, authenticated;
grant execute on function public.assign_salon_reservation(uuid, text) to authenticated, service_role;

revoke all on function public.transition_salon_reservation(uuid, public.reservation_status, text) from public, anon, authenticated;
grant execute on function public.transition_salon_reservation(uuid, public.reservation_status, text) to authenticated, service_role;

revoke all on function public.list_salon_reminder_reservation_ids() from public, anon, authenticated;
grant execute on function public.list_salon_reminder_reservation_ids() to service_role;