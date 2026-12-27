# Mastering

Gestione simultanea di futures NES / MES / ES / X e opzioni (MES, ES, AZIONI) — metodo prezzo medio (IBKR):
payoff combinato a scadenza e Now, breakeven, strike, POP, bande sigma, greche di posizione e schede multi-scenario (Matrice + comparazioni).

## Struttura

- `index.html` — interfaccia e ordine di caricamento degli script
- `css/style.css` — stili
- `js/` — moduli JavaScript (nessun bundler: script classici caricati in ordine da `index.html`)

## Moduli (ordine di caricamento)

1. `config.js` — costanti, moltiplicatori, stato iniziale e helper DOM
2. `matematica.js` — modelli Black-76 / Black-Scholes, probabilità e helper data
3. `futures.js` — calcolo colonna futures: prezzo medio e P&L
4. `opzioni.js` — P&L opzioni: valore nominale, singola riga, totale
5. `render-futures.js` — render tabelle futures e righe totali
6. `render-opzioni.js` — render opzioni: greche, colonne extra e P&L combinato
7. `grafico.js` — grafico payoff: range, breakeven, POP, zoom e touch
8. `calcola-tutto.js` — ricalcolo globale e header di riepilogo
9. `schede.js` — schede multi-scenario: Matrice e comparazioni
10. `storage.js` — persistenza localStorage, migrazioni e stato di salvataggio
11. `eventi.js` — binding degli eventi interfaccia
12. `main.js` — avvio: valori di default e primo render

## Chiavi interne delle colonne futures

Ogni modalità ha le sue chiavi (`scheda[chiave]`, più `tipo<chiave>`, `comprimiChiuse<chiave>`,
`comprimiAperte<chiave>`, `colonneVisibili[chiave]`, `pmcOverride[chiave]`):

| Modalità | Chiavi |
|---|---|
| Futures su indici | `front`, `front_2`, `back`, `back_2` |
| Futures su indici: VIX | `front`, `back` |
| Opzioni su indici: SPX | nessuna: solo opzioni |
| Azioni | `azioni` |
| Commodities | `commodities_front`, `commodities_back` |

`NES`, `MES`, `ES`, `VIX`, `X` e i ticker delle commodities sono nomi di **strumento**, non di colonna.
Il VIX ha una modalità sua perché ha un altro prezzo: 100 $ a punto (mini future VXM e opzioni sull'indice).
Le opzioni SPX si calcolano come quelle su azioni (`suSpot`, config.js) ma si chiudono in contanti: niente
assegnazione alla scadenza e nessuna colonna. Cambiando asset tra Azioni e SPX le righe restano.
Cambiando asset, `portaSchedaInModalita` (futures.js) porta le colonne di ogni scheda sulle chiavi
della nuova modalità. I salvataggi vecchi (colonne `NES` e `MES`) si convertono al caricamento (`migraScheda`).

## Opzioni su azioni scadute

`js/assegnazione.js`: quando una comparazione ha la data dopo la scadenza di un'opzione ancora aperta,
la finestra «Opzione scaduta» chiede il prezzo a scadenza e propone com'è finita.

- **Assegnata** (comprata: **esercitata**) — il premio va nel Cash e nella colonna Azioni entra il
  movimento allo strike, 100 azioni a contratto: call venduta e put comprata vendono, call comprata e
  put venduta comprano. Se c'è una posizione di verso contrario la chiude (FIFO), il resto apre.
- **Senza valore** — il premio va nel Cash, nessun movimento.

L'opzione resta in tabella `CHIUSA` con `opzione.esito`, che serve anche per «annulla»: «Comprimi chiuse»
la nasconde (solo a video), il cestino la elimina lasciando premio nel Cash e azioni. Il P&L totale
della scheda non cambia. La Matrice, i futures e il giorno della scadenza (0 DTE) non sono toccati.

## Chiudere un'opzione prima della scadenza

`js/chiusura.js`: «Chiudi» sulla riga (sul PC sotto il prezzo attuale, sul telefono accanto al cestino)
chiede il prezzo di chiusura e quanti contratti. Il risultato (premio contro prezzo, per il moltiplicatore)
va nel Cash e la riga resta `CHIUSA` con `esito.tipo = 'chiusa'`, fuori da tutti i conteggi; «annulla» la
riapre. Una chiusura parziale divide la riga: i contratti chiusi passano in una riga nuova.
Vale per azioni, indici e commodities.

## Storico del Cash

`js/cash.js`: la casella Cash mostra il totale e, con un clic, da dove arriva.

- Per i calcoli il Cash resta un numero solo (`par.cash` della scheda). `scheda.movimentiCash` è
  l'elenco che lo compone: i premi delle opzioni registrate alla scadenza (motivo, data, collegamento
  alla riga, valore correggibile) e le righe scritte a mano con il loro motivo.
- Il Cash già presente nelle strategie diventa una riga a mano da spiegare: il numero non cambia.
- Le chiusure di azioni e futures non entrano nel Cash, perché sono già nel P&L realizzato della
  colonna: il pannello le mostra a parte, con il totale incassato.
- Ogni comparazione ha il suo elenco: eredita quello della scheda di partenza.

## Scenario: sposta il prezzo, la vol si ricalcola

Sopra il grafico c'è la barra «Prezzo … in … giorni», con un cursore allineato all'asse dei prezzi.
Comanda le voci «Prezzo» e «Tempo» dello Scenario sulla scheda attiva (`js/what-if.js`); sotto il
grafico una tabella mostra vol, prezzo e valore di ogni opzione prima e dopo.

Con «Vol automatica» accesa, su NES, MES, ES e SPX, la vol segue il movimento (`js/matematica.js`):

1. `dvAtm30` — dal movimento in %, dai giorni e dalla Vol ATM di partenza, i punti di vol ATM a 30 giorni.
2. `volAtmDopo` — la stessa variazione portata alla scadenza dell'opzione, con `(33 / (DTE + 3))^0.42`:
   a 9 giorni una volta e mezza il movimento a 30, a 90 due terzi.
3. `viDaCurva` — la VI dello strike dalla vol ATM, dalla distanza in deviazioni standard e dai giorni.
   Alla VI inserita si somma solo la differenza tra curva dopo e curva prima: a prezzo e tempo fermi
   non cambia niente.

Ogni punto della P&L Now tratteggiata usa la vol di quel prezzo. Le variazioni di VI e Vol ATM scritte a
mano nel menu Scenario vincono su quelle automatiche. Negli altri asset la vol resta quella inserita.

Sono stime. Regola del prezzo: S&P 500 e VIX dal 2000, movimenti da 1 a 10 sedute; curva degli strike:
opzioni SPX e 72 letture reali di MES ed ES. Su 18 variazioni reali l'errore tipico sul prezzo
dell'opzione è il 9% nei cali (23% a VI ferma) e il 23% nei rialzi (30% a VI ferma). Un calo di oltre il
4% in un giorno partendo da un mercato calmo ha un solo precedente, e lì la vol salì il doppio della stima.

## Strategie nel cloud e accesso

Le strategie salvate stanno nella tabella `strategie` di Supabase e si aprono solo dopo il login
(email e password, `js/accesso.js`). Ogni riga ha un proprietario (`user_id`) e i permessi del database
mostrano a ognuno solo le sue. La chiave in `js/config.js` è pubblica e da sola non apre niente.
Calcoli, grafico, «Esporta file» e «Importa file» funzionano anche senza accesso.

- `supabase/schema.sql` — tabella e permessi per un progetto nuovo.
- `supabase/sicurezza-strategie.sql` — da eseguire una volta sul database nato aperto: copia di sicurezza,
  proprietario delle strategie esistenti, permessi.
- Gli account si creano da Supabase: Authentication → Users → Add user → Create new user, con
  «Auto Confirm User». Le registrazioni libere vanno tenute spente (Authentication → Sign In / Providers).

## Nota tecnica

I moduli derivano dalla suddivisione del vecchio `js/app.js` lungo le sezioni originali del file.
La concatenazione dei moduli nell'ordine 1–12 riproduce **esattamente** il codice precedente
(ricostruzione byte-identica e `node --check` su ogni modulo verificati in CI al momento dello split).
Si usano script classici (non ES module) e nessun bundler: la pagina funziona anche aprendo
`index.html` direttamente da disco (`file://`).

## Deploy automatico (Vercel)

Il sito è pubblicato su Vercel tramite l'**integrazione nativa Git** (nessun segreto,
nessun workflow di deploy): a ogni push su `main` Vercel pubblica automaticamente
la produzione, e ogni pull request riceve un URL di anteprima isolato.

### Setup una tantum (una sola volta, ~2 minuti)

1. Apri [vercel.com/new](https://vercel.com/new) e importa la repo `mastering`
   (autorete il **Vercel GitHub App** su tutte le repo o solo su questa quando richiesto).
2. Nella schermata di import **nessuna impostazione da cambiare**: Vercel rileva il sito
   statico puro (`vercel.json` dichiara già `framework: null`, nessuna build).
3. Clicca **Deploy**. Fatto.

Da quel momento: push su `main` → produzione aggiornata; PR aperta → URL di preview;
rollback istantneo disponibile dalla dashboard Vercel in un click.
La CI (`ci.yml`) continua a validare i moduli su ogni PR e push, indipendente dal deploy.
