-- 042 — Étape 2/10 (SQL Editor : pas de « ; » dans le corps de la fonction)
create or replace function public.salon_normalize_phone(p text)
returns text
language sql
immutable
as $fn$
  select regexp_replace(coalesce(p, ''), '[^0-9+]', '', 'g')
$fn$;