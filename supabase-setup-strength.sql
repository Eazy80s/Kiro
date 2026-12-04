-- ============================================================
--  Krafttraining — einmaliges Supabase-Setup (Geräte-Sync)
--  Ausführen in: Supabase-Dashboard → SQL Editor → New query → Run
--
--  Eigene Tabelle, damit die Krafttraining-Daten getrennt vom
--  Studien-Tracker (Tabelle app_state) liegen — ein Konto, aber je App
--  eine eigene Zeile pro Nutzer. Geschützt per Row-Level-Security.
--
--  Du brauchst dafür KEINEN zweiten Login: Die Supabase-Anmeldung aus
--  dem Launcher/Studien-Tracker gilt origin-weit auch hier.
-- ============================================================

-- 1) Tabelle: eine Zeile pro Nutzer (kompletter Krafttraining-Zustand als JSON)
create table if not exists public.strength_state (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  data       jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- 2) Row-Level-Security aktivieren: jeder sieht/ändert NUR seine eigene Zeile
alter table public.strength_state enable row level security;

-- 3) Zugriffsregeln (idempotent: erst löschen, dann neu anlegen)
drop policy if exists "own row select" on public.strength_state;
drop policy if exists "own row insert" on public.strength_state;
drop policy if exists "own row update" on public.strength_state;

create policy "own row select" on public.strength_state
  for select using (auth.uid() = user_id);

create policy "own row insert" on public.strength_state
  for insert with check (auth.uid() = user_id);

create policy "own row update" on public.strength_state
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Fertig. Danach in der Krafttraining-App (Einstellungen → Synchronisierung)
-- mit derselben E-Mail wie im Launcher anmelden.
