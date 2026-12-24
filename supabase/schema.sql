-- Mastering — tabella delle strategie salvate nel cloud, per un progetto Supabase nuovo.
-- Esegui nel SQL Editor, poi crea l'account in Authentication > Users (Add user, Auto Confirm User)
-- e disattiva le registrazioni libere in Authentication > Sign In / Providers.
-- Per il database già in uso, nato aperto a tutti: sicurezza-strategie.sql.

create table if not exists public.strategie (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users (id) on delete restrict,
  nome       text not null,
  dati       jsonb not null,
  salvato_il timestamptz not null default now(),
  constraint strategie_user_nome_key unique (user_id, nome)
);

-- Ognuno vede e modifica solo le proprie strategie, dopo il login (js/accesso.js).
-- La chiave «publishable» in config.js è pubblica: da sola non apre niente.
alter table public.strategie enable row level security;

drop policy if exists "strategie_proprie" on public.strategie;
create policy "strategie_proprie" on public.strategie
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

revoke all on table public.strategie from anon;
revoke truncate, references, trigger on table public.strategie from authenticated;
