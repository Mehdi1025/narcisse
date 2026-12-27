-- 052 — Lot R3 : dossier documents prestataires (rejouable)

do $$
begin
  if not exists (
    select 1 from pg_type t join pg_namespace n on n.oid = t.typnamespace
    where n.nspname = 'public' and t.typname = 'prestataire_document_type'
  ) then
    create type public.prestataire_document_type as enum (
      'siret', 'rc_pro', 'diplome', 'contrat', 'piece_identite', 'autre'
    );
  end if;
  if not exists (
    select 1 from pg_type t join pg_namespace n on n.oid = t.typnamespace
    where n.nspname = 'public' and t.typname = 'prestataire_document_uploaded_by'
  ) then
    create type public.prestataire_document_uploaded_by as enum ('admin', 'prestataire');
  end if;
end;
$$;

create table if not exists public.prestataire_documents (
  id uuid primary key default gen_random_uuid(),
  worker_id text not null references public.workers (id) on delete cascade,
  doc_type public.prestataire_document_type not null,
  label text not null default '',
  file_path text,
  expires_at date,
  uploaded_by public.prestataire_document_uploaded_by not null,
  created_at timestamptz not null default now()
);

create index if not exists prestataire_documents_worker_idx on public.prestataire_documents (worker_id);
create index if not exists prestataire_documents_expires_idx on public.prestataire_documents (expires_at)
  where expires_at is not null;

alter table public.prestataire_documents enable row level security;

revoke all on table public.prestataire_documents from anon, authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'prestataires',
  'prestataires',
  false,
  10485760,
  array['application/pdf', 'image/jpeg', 'image/png', 'image/heic', 'image/heif']::text[]
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- ─── Assertion lot R (052) ───
do $$
declare
  r record;
begin
  for r in
    select p.oid::regprocedure as func_sig
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.prosecdef
      and has_function_privilege('anon', p.oid, 'EXECUTE')
  loop
    raise exception '052: fonction SECURITY DEFINER exécutable par anon: %', r.func_sig;
  end loop;

  if has_table_privilege('anon', 'public.prestataire_documents'::regclass, 'SELECT')
     or has_table_privilege('authenticated', 'public.prestataire_documents'::regclass, 'SELECT') then
    raise exception '052: prestataire_documents lisible anon/auth';
  end if;

  if not exists (select 1 from storage.buckets where id = 'prestataires' and public = false) then
    raise exception '052: bucket prestataires manquant ou non privé';
  end if;
end;
$$;