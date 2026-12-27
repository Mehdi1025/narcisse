-- 045 — Droits de table pour service_role
--
-- Ce projet Supabase n'accorde pas automatiquement les droits sur les tables aux
-- rôles de l'API (la migration 007 compensait déjà à la main, en lecture seule).
-- Les routes admin et les webhooks passent par createAdminClient() (service_role) :
-- sans ces droits, INSERT sur workers et toute lecture de workshops échouent en prod.
--
-- service_role est la clé serveur (jamais exposée au navigateur) et contourne la RLS :
-- lui donner les droits complets sur les tables du schéma public est le fonctionnement
-- standard de Supabase. anon et authenticated ne sont PAS modifiés.

grant select, insert, update, delete on all tables in schema public to service_role;
grant usage, select, update on all sequences in schema public to service_role;

-- Tables et séquences créées plus tard par les migrations (exécutées en tant que postgres)
alter default privileges in schema public grant select, insert, update, delete on tables to service_role;
alter default privileges in schema public grant usage, select, update on sequences to service_role;

-- Contrôle : service_role a les 4 droits sur chaque table du schéma public
do $$
declare
  v_missing text;
begin
  select string_agg(c.relname, ', ' order by c.relname)
    into v_missing
  from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public'
    and c.relkind in ('r', 'p')
    and not (
      has_table_privilege('service_role', c.oid, 'SELECT')
      and has_table_privilege('service_role', c.oid, 'INSERT')
      and has_table_privilege('service_role', c.oid, 'UPDATE')
      and has_table_privilege('service_role', c.oid, 'DELETE')
    );
  if v_missing is not null then
    raise exception '045 : droits service_role manquants sur : %', v_missing;
  end if;
end;
$$;