-- 032a — Valeur enum (à exécuter SEULE, puis Run, avant 033)
-- PostgreSQL interdit d'utiliser une nouvelle valeur enum dans la même transaction.

alter type public.workshop_registration_status add value if not exists 'pending_payment';