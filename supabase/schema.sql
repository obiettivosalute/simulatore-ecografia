-- Game simulator ecografico: tabelle e regole di accesso per Supabase (versione 2, 13/12/2026).
-- Da eseguire una volta in Supabase > SQL Editor > New query > Run. Non contiene segreti. Si può rieseguire senza danni.
-- Novità: ogni partita ("game") di un caso ha un proprio ID e raccoglie stato, iscritti, risposte e riepilogo finale (storico).

-- Game: lobby (sala d'attesa) -> running (in corso) -> ended (analisi di gruppo, resta nello storico)
create table if not exists public.games (
  id           uuid primary key default gen_random_uuid(),
  case_id      text not null check (char_length(case_id) <= 40),
  status       text not null default 'lobby' check (status in ('lobby','running','ended')),
  started_at   timestamptz,
  ended_at     timestamptz,
  reveal       boolean not null default false,      -- il docente ha mostrato la diagnosi
  partecipanti integer,
  summary      jsonb,                               -- riepilogo scritto alla chiusura: percentuali, classifica anonima, copia del caso
  created_at   timestamptz not null default now()
);
create index if not exists games_case_idx on public.games (case_id, created_at desc);

-- Iscritti a un game (solo ID anonimo casuale)
create table if not exists public.players (
  game_id    uuid not null references public.games(id) on delete cascade,
  anon_id    text not null check (char_length(anon_id) <= 12),
  created_at timestamptz not null default now(),
  primary key (game_id, anon_id)
);

-- Risposte dei partecipanti (una riga per invio, anonime)
create table if not exists public.responses (
  id         uuid primary key default gen_random_uuid(),
  case_id    text not null check (char_length(case_id) <= 40),
  anon_id    text check (anon_id is null or char_length(anon_id) <= 12),
  payload    jsonb not null check (pg_column_size(payload) < 8000),
  created_at timestamptz not null default now()
);
alter table public.responses add column if not exists game_id uuid references public.games(id) on delete cascade;
create index if not exists responses_case_idx on public.responses (case_id);
create unique index if not exists responses_game_anon_idx on public.responses (game_id, anon_id);

alter table public.games     enable row level security;
alter table public.players   enable row level security;
alter table public.responses enable row level security;

grant select on public.games to anon, authenticated;
grant insert, update, delete on public.games to authenticated;
grant insert on public.players to anon, authenticated;
grant select, delete on public.players to authenticated;
grant insert on public.responses to anon, authenticated;
grant select, delete on public.responses to authenticated;

-- Game: tutti lo leggono (il telefono deve sapere se è aperto, in corso o concluso, e a fine game legge il riepilogo);
-- solo il docente lo crea, lo avvia, lo conclude e lo elimina.
drop policy if exists "tutti leggono i game" on public.games;
create policy "tutti leggono i game" on public.games for select to anon, authenticated using (true);
drop policy if exists "docente gestisce i game" on public.games;
create policy "docente gestisce i game" on public.games for all to authenticated using (true) with check (true);

-- Partecipante (senza accesso): può solo iscriversi a un game non concluso...
drop policy if exists "partecipanti si iscrivono" on public.players;
create policy "partecipanti si iscrivono" on public.players for insert to anon, authenticated
  with check (exists (select 1 from public.games g where g.id = players.game_id and g.status in ('lobby','running')));
drop policy if exists "docente legge gli iscritti" on public.players;
create policy "docente legge gli iscritti" on public.players for select to authenticated using (true);
drop policy if exists "docente elimina gli iscritti" on public.players;
create policy "docente elimina gli iscritti" on public.players for delete to authenticated using (true);

-- ...e inviare le risposte, solo mentre il game è in corso. Non può leggere le risposte degli altri.
drop policy if exists "partecipanti inviano" on public.responses;
create policy "partecipanti inviano" on public.responses for insert to anon, authenticated
  with check (exists (select 1 from public.games g where g.id = responses.game_id and g.status = 'running'));
drop policy if exists "docente legge" on public.responses;
create policy "docente legge" on public.responses for select to authenticated using (true);
drop policy if exists "docente azzera" on public.responses;
create policy "docente azzera" on public.responses for delete to authenticated using (true);

-- La vecchia tabella case_state (versione 1) non serve più: resta dov'è, inutilizzata.

-- IMPORTANTE: "docente" = qualunque utente con accesso. Perciò in Authentication > Sign In / Providers
-- va DISATTIVATO "Allow new users to sign up": gli unici utenti sono quelli creati a mano dal pannello.
