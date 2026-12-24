-- Mastering — chiude la tabella «strategie»: ognuno vede e modifica solo le proprie, dopo il login.
--
-- Da eseguire UNA volta sul database già in uso, quando:
--   1. in produzione c'è l'app con il login (js/accesso.js);
--   2. con l'account è stato fatto almeno un accesso.
-- L'app senza login, dopo questo script, non legge più le strategie.
--
-- È un blocco unico: se un controllo non passa si ferma e non cambia niente.
-- Per un progetto nuovo basta schema.sql, che nasce già chiuso.

do $$
declare
  v_utente uuid;
  v_prima  int;
  v_dopo   int;
begin
  -- Proprietario delle strategie già salvate: l'unico account del progetto
  if (select count(*) from auth.users) <> 1 then
    raise exception 'Serve un solo account in Authentication > Users (ora sono %)', (select count(*) from auth.users);
  end if;
  select id into v_utente from auth.users where last_sign_in_at is not null;
  if v_utente is null then
    raise exception 'L''account non ha ancora fatto il login: prima prova l''accesso dall''app';
  end if;
  select count(*) into v_prima from public.strategie;

  -- 1. Copia di sicurezza, in uno schema che l'app non può raggiungere
  create schema if not exists backup;
  revoke all on schema backup from public, anon, authenticated;
  create table backup.strategie_prima_del_login as table public.strategie;
  alter table backup.strategie_prima_del_login enable row level security;

  -- 2. Ogni strategia ha un proprietario. «on delete restrict»: un account con
  --    strategie salvate non si può cancellare, così non se le porta via.
  alter table public.strategie
    add column user_id uuid references auth.users (id) on delete restrict;
  update public.strategie set user_id = v_utente;
  alter table public.strategie alter column user_id set default auth.uid();
  alter table public.strategie alter column user_id set not null;

  -- 3. Il nome è unico per utente, non più in assoluto
  alter table public.strategie drop constraint strategie_nome_key;
  alter table public.strategie add constraint strategie_user_nome_key unique (user_id, nome);

  -- 4. Permessi: via la policy aperta, solo l'utente collegato e solo sulle sue righe
  drop policy "strategie_open" on public.strategie;
  create policy "strategie_proprie" on public.strategie
    for all to authenticated
    using ((select auth.uid()) = user_id)
    with check ((select auth.uid()) = user_id);
  revoke all on table public.strategie from anon;
  revoke truncate, references, trigger on table public.strategie from authenticated;

  -- Nessuna strategia persa per strada
  select count(*) into v_dopo from public.strategie where user_id = v_utente;
  if v_dopo <> v_prima then
    raise exception 'Strategie prima: %, dopo: %. Annullo tutto', v_prima, v_dopo;
  end if;
end $$;
