-- 042 — Étape 3/10 — à lancer avec psql ou scripts/apply-042-sql-editor.ps1 (pas l’éditeur web)
create or replace function public.salon_validate_online_slot(p_start timestamptz)
returns void
language plpgsql
stable
set search_path = public
as $body$
declare
  local_ts timestamp;
  mins int;
begin
  if p_start <= now() + interval '30 minutes' then
    raise exception 'CRENEAU_PASSE';
  end if;
  if p_start > now() + interval '90 days' then
    raise exception 'CRENEAU_TROP_LOIN';
  end if;
  local_ts := p_start at time zone 'Europe/Paris';
  mins := (extract(hour from local_ts)::int * 60 + extract(minute from local_ts)::int);
  if mins % 15 <> 0 then
    raise exception 'CRENEAU_INVALIDE';
  end if;
end;
$body$;