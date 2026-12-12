-- Simulatore ecografico in aula: tabelle e regole di accesso per Supabase.
-- Da incollare ed eseguire una volta in Supabase > SQL Editor > New query > Run.
-- Non contiene segreti. Si può rieseguire senza danni.

-- Risposte dei partecipanti (una riga per invio, anonime)
create table if not exists public.responses (
  id         uuid primary key default gen_random_uuid(),
  case_id    text not null check (char_length(case_id) <= 40),
  anon_id    text check (anon_id is null or char_length(anon_id) <= 12),
  payload    jsonb not null check (pg_column_size(payload) < 8000),
  created_at timestamptz not null default now()
);
create index if not exists responses_case_idx on public.responses (case_id);

-- Stato di ogni caso: raccolta chiusa, soluzione mostrata
create table if not exists public.case_state (
  case_id    text primary key check (char_length(case_id) <= 40),
  closed     boolean not null default false,
  reveal     boolean not null default false,
  updated_at timestamptz not null default now()
);

alter table public.responses  enable row level security;
alter table public.case_state enable row level security;

grant insert on public.responses to anon, authenticated;
grant select, delete on public.responses to authenticated;
grant select on public.case_state to anon, authenticated;
grant insert, update, delete on public.case_state to authenticated;

-- Partecipante (senza accesso): può solo inviare, e solo se il caso non è chiuso. Non può leggere le risposte.
drop policy if exists "partecipanti inviano" on public.responses;
create policy "partecipanti inviano" on public.responses for insert to anon, authenticated
  with check (not exists (select 1 from public.case_state s where s.case_id = responses.case_id and s.closed));

-- Docente (con accesso): legge e azzera le risposte.
drop policy if exists "docente legge" on public.responses;
create policy "docente legge" on public.responses for select to authenticated using (true);
drop policy if exists "docente azzera" on public.responses;
create policy "docente azzera" on public.responses for delete to authenticated using (true);

-- Stato del caso: tutti lo leggono (il telefono deve sapere se il caso è chiuso), solo il docente lo cambia.
drop policy if exists "tutti leggono lo stato" on public.case_state;
create policy "tutti leggono lo stato" on public.case_state for select to anon, authenticated using (true);
drop policy if exists "docente cambia lo stato" on public.case_state;
create policy "docente cambia lo stato" on public.case_state for all to authenticated using (true) with check (true);

-- IMPORTANTE: "docente" = qualunque utente con accesso. Perciò in Authentication > Sign In / Providers
-- va DISATTIVATO "Allow new users to sign up": gli unici utenti sono quelli creati a mano dal pannello.
