-- Game simulator ecografico: casi segnalati dai docenti (versione 3, 16/12/2026).
-- Da eseguire una volta in Supabase > SQL Editor > New query > Run, dopo schema.sql. Non contiene segreti. Si può rieseguire senza danni.
-- Crea: la tabella "proposte" (un caso segnalato per riga, tutto il modulo in "data") e lo spazio file privato "proposte"
-- (immagini, clip e documenti caricati dai docenti). Solo i docenti (utenti con accesso) leggono e scrivono; i partecipanti non vedono nulla.

create table if not exists public.proposte (
  id          uuid primary key,
  autore      text check (autore is null or char_length(autore) <= 200),
  stato       text not null default 'segnalato' check (stato in ('segnalato','sviluppo','attivo')),
  data        jsonb not null default '{}'::jsonb check (pg_column_size(data) < 400000),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz                      -- valorizzato = nel cestino ("Eliminati"), si può ripristinare
);
create index if not exists proposte_upd_idx on public.proposte (updated_at desc);

alter table public.proposte enable row level security;
revoke all on public.proposte from anon;
grant select, insert, update, delete on public.proposte to authenticated;
drop policy if exists "docenti gestiscono i casi segnalati" on public.proposte;
create policy "docenti gestiscono i casi segnalati" on public.proposte for all to authenticated using (true) with check (true);

-- Spazio file privato: 50 MB per file (limite del piano Free)
insert into storage.buckets (id, name, public, file_size_limit)
values ('proposte', 'proposte', false, 52428800)
on conflict (id) do update set public = false, file_size_limit = 52428800;

drop policy if exists "docenti leggono i file dei casi segnalati" on storage.objects;
create policy "docenti leggono i file dei casi segnalati" on storage.objects for select to authenticated using (bucket_id = 'proposte');
drop policy if exists "docenti caricano i file dei casi segnalati" on storage.objects;
create policy "docenti caricano i file dei casi segnalati" on storage.objects for insert to authenticated with check (bucket_id = 'proposte');
drop policy if exists "docenti aggiornano i file dei casi segnalati" on storage.objects;
create policy "docenti aggiornano i file dei casi segnalati" on storage.objects for update to authenticated using (bucket_id = 'proposte') with check (bucket_id = 'proposte');
drop policy if exists "docenti eliminano i file dei casi segnalati" on storage.objects;
create policy "docenti eliminano i file dei casi segnalati" on storage.objects for delete to authenticated using (bucket_id = 'proposte');
