# Mastering

Gestione simultanea di futures NES / MES / ES / X e opzioni (MES, ES, AZIONI) — metodo prezzo medio (IBKR):
payoff combinato a scadenza e Now, breakeven, strike, POP, bande sigma, greche di posizione e schede multi-scenario (Matrice + comparazioni).

## Struttura

- `index.html` — interfaccia e ordine di caricamento degli script
- `css/style.css` — stili
- `js/` — moduli JavaScript (nessun bundler: script classici caricati in ordine da `index.html`)
- `css/telefono.css` — solo telefono: una vista alla volta con la barra in basso
- `manifest.webmanifest`, `icone/` — app installabile sulla Home del telefono (nome, colori, icone)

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

## Telefono: una vista alla volta

Sul telefono (dita e schermo stretto, anche girato) la pagina lunga diventa quattro viste con la barra in
basso: Grafico, Riepilogo, Posizioni, Strategie. `js/viste.js` scrive la vista aperta in `body[data-vista]`,
`css/telefono.css` decide cosa mostra ognuna. Quando vale lo dice il `media` di quel foglio in `index.html`:
su PC (anche con la finestra stretta) e tablet non si applica e la pagina resta intera.
Un blocco nuovo della pagina va assegnato alla sua vista in `css/telefono.css`, altrimenti si vede in tutte.

In Strategie c'è l'elenco delle strategie salvate (stesso disegno della finestra: `disegnaListaSalvate` in
`storage.js`): un tocco apre la strategia sul Grafico. Se il foglio ha modifiche non salvate nel cloud si chiede
prima; non contano Prezzo Spot, Vol ATM e le scelte di sola visualizzazione. L'elenco si rilegge entrando nella
vista, se ha più di un minuto.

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

## Comprimi chiuse / aperte tra le schede

Ogni comparazione segue la scheda precedente: la scelta fatta in una scheda vale per lei e per quelle dopo,
fino alla prima che ha un cambio suo, e da lì in avanti vale quello (`impostaCompressione`, schede.js). Riguarda
«Comprimi chiuse» delle opzioni e «Comprimi chiuse / aperte» delle colonne. In ogni scheda è salvato il valore da
mostrare; `cambio_<chiave>` segna le schede in cui la scelta è stata fatta. «Solo aperte» invece resta di ogni scheda.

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

## Scenario: la prova veloce

Scenario sta a metà tra la situazione di adesso e una comparazione: dice cosa accadrebbe se, senza
salvare niente (`js/what-if.js`). Il pulsante sopra il grafico lo apre: un pannello accanto al grafico
sul PC, una pagina sul telefono. Regole:

- Comandi e risultati stanno solo lì dentro, e ogni valore compare una volta sola. Fuori (caselle, tabelle,
  riepilogo) ci sono sempre i dati veri; sul grafico la prova è la curva tratteggiata.
- «Cosa cambio»: prezzo, giorni e volatilità, «Automatica» o «A mano» (implicita, ATM, storica). Accanto a
  ogni campo il valore che ne esce.
- Prezzo e giorni si spostano anche con due barre attorno al grafico: sopra il prezzo, allineata all'asse;
  sotto i giorni, dalla data di analisi alla scadenza più vicina. Grafico e barre stanno in una schermata.
- «Cosa succede»: P&L Now, ogni opzione, P&L a scadenza, probabilità e greche, adesso e nello scenario. In fondo
  alla barra dei giorni si è alla chiusura della scadenza, e la probabilità è 0% o 100%.
- Sotto il P&L Now la variazione è divisa tra tempo, prezzo e volatilità: prima passano i giorni a prezzo e
  volatilità fermi, poi si muove il prezzo, il resto è la volatilità. Con una parte sola la riga non compare.
- I numeri sono quelli che darebbe una comparazione con lo stesso prezzo, giorno e volatilità. Con una scadenza
  sola il breakeven non si sposta mai. Con due o più (calendar, diagonali) si sposta in due casi, e una nota lo
  dice: si scrive a mano un'altra VI, e le opzioni che restano vive dopo la prima scadenza valgono di più o di
  meno; oppure i giorni superano quella scadenza, e P&L a scadenza, probabilità e breakeven passano alla successiva.
  La volatilità «Automatica» muove P&L Now e greche, non la linea a scadenza.
- «Di più»: Volatilità nei rialzi, Copertura VIX, «I miei scenari» (combinazioni di variazioni da riprovare con
  un tocco; restano sul dispositivo e non contengono la situazione).
- Ogni scheda ha la sua prova. Chiudendo Scenario, o aprendo un'altra strategia, le prove si cancellano e
  il grafico torna com'era.

### Volatilità automatica

Con «Automatica», su NES, MES, ES e SPX, la vol segue il movimento (`js/matematica.js`):

1. `dvAtm30` — dal movimento in %, dai giorni e dalla Vol ATM di partenza, i punti di vol ATM a 30 giorni.
2. `volAtmDopo` — la stessa variazione portata alla scadenza dell'opzione, con `(33 / (DTE + 3))^0.42`:
   a 9 giorni una volta e mezza il movimento a 30, a 90 due terzi.
3. `viDaCurva` — la VI dello strike dalla vol ATM, dalla distanza in deviazioni standard e dai giorni.
   Alla VI inserita si somma solo la differenza tra curva dopo e curva prima: a prezzo e tempo fermi
   non cambia niente.

Fino al 10% conta il movimento vero; oltre, `movimentoPerVol` lo rallenta e non lo fa mai superare il 20%: più in là
la regola non è tarata (in 10 sedute l'S&P 500 non ci è quasi mai arrivato) e a prezzi lontanissimi dava VI
impossibili, con la P&L Now a onde e anche sotto il P&L a scadenza. Così ai bordi del grafico le due linee si
ricongiungono.

Ogni punto della P&L Now tratteggiata usa la vol di quel prezzo: muovendo il prezzo il punto scorre sulla
curva, che cambia forma solo con i giorni, con una VI scritta a mano o con VIX e future VIX. Per questo la
curva si vede appena si apre Scenario, con il punto sullo spot (`scenarioCurva`, `js/what-if.js`). Negli altri asset la vol resta quella
inserita, salvo le variazioni scritte a mano.

Sono stime. Regola del prezzo: S&P 500 e VIX dal 2000, movimenti da 1 a 10 sedute; curva degli strike:
opzioni SPX e 72 letture reali di MES ed ES. Su 18 variazioni reali l'errore tipico sul prezzo
dell'opzione è il 9% nei cali (23% a VI ferma) e il 23% nei rialzi (30% a VI ferma). I cali di oltre il
4% in un giorno partendo da un mercato calmo sono rarissimi: in uno la vol salì il doppio della stima, il
5 novembre 2026 (S&P 500 −4.4%) il VIX salì di 11.6 punti contro i 10.9 della regola.

«Volatilità nei rialzi», sotto «Di più»: VIX (l'indice) e future VIX a due mesi (il secondo in scadenza,
non il front, che segue troppo da vicino l'indice), facoltativi. Con entrambi inseriti i rialzi
usano una regola che parte dal livello del VIX e dal suo rapporto con il future (`dvAtm30`, parametri
`rapporto` e `vix`). Tarata su S&P 500 e VIX dal 2007 a settembre 2026, movimenti da 1 a 10 sedute; ottobre-
dicembre 2026 è rimasto fuori per la prova. Errore tipico nei rialzi oltre l'1%, in punti di VIX:

| Periodo | Senza i due valori | Regola di prima | Regola di adesso |
|---|---|---|---|
| 2007 - settembre 2026 | 1.46 | 1.32 | 1.20 |
| ottobre - dicembre 2026 (prova) | 3.33 | 2.57 | 1.59 |

Provata anche sulle opzioni MES vere di dicembre 2026 (scadenze 29 gennaio e 19 marzo, dato orario di TWS),
mai usate per tararla: nei rialzi oltre l'1% l'errore sul prezzo dell'opzione passa dal 20% al 12% del
movimento, contro il 14% a VI ferma. Con la regola di prima la VI dello strike saliva di mezzo punto, mentre
quella vera scendeva di uno: a VI ferma si sbagliava meno. Nei cali le stime non cambiano (12%, 11% a VI ferma).
I due valori sono della scheda (`vixOggi`, `vixFuturo`) e una nuova comparazione parte senza, perché
valgono per quel giorno.

Verifica più ampia, sulle opzioni ES dal 5 ottobre al 31 dicembre 2026 (stessa vol delle MES, dato orario di
TWS, scadenze 29 gennaio, 26 febbraio, 19 marzo e 17 giugno, movimenti oltre l'1% in 1-10 sedute). Errore sul
prezzo dell'opzione, in % del movimento:

| | A VI ferma | Regola di prima | Regola di adesso |
|---|---|---|---|
| Rialzi | 24 | 23 | 17.5 |
| Cali | 15 | 13 | 13 |

«Di cui −X% nelle ultime N sedute» (`diCui`, `ultimi` da 1 a 5, dai due giorni in su): il calo totale resta quello di «Prezzo», ma
la parte finale avviene in N sedute (× 7/5 giorni di calendario). La data mostrata conta i giorni feriali, non i festivi. Prima si stima la vol dopo il calo graduale, poi da lì quella dopo il tratto
rapido (`volAtmDopoTratti`). A 0 vale tutto il periodo. Verifica sui cali oltre il 2% in 8-45 giorni delle opzioni ES da luglio
a dicembre 2026 (ore 18 UTC, quattro scadenze, 677 coppie di date), errore sul prezzo in % del movimento: tutto il periodo 11.7,
con il calo vero delle ultime 1-5 sedute 12.4, 12.0, 11.2, 11.9 e 12.9, tutto il calo messo negli ultimi 7 giorni 22.9.
Serve quindi a descrivere un movimento, non a rendere la stima più precisa in media.

Caso limite: put MES 4450 dal 10 luglio al 7 agosto 2024 (−7.4% in 28 giorni, VIX da 12.9 a 27.9), P&L vero −515, stima −300
su tutto il periodo e −420 con il 5.5% nelle ultime 3 sedute. Partendo da una vol molto bassa (VIX sotto 13) e oltre le 10 sedute la regola sta bassa di 1-2 punti di
VIX (1999-2018). Ripartendo dalla lettura reale del 2 agosto la stima è −485: con l'operazione in corso conviene aprire
Scenario dall'ultima comparazione. Una correzione fissa è stata provata e non messa: sul 2024 recupera 47 $ su 214 e sulle ES
del 2026 l'errore passa da 11.9 a 12.5.

**Crolli già successi** (`js/crolli.js`): carry trade 2024, Liberation Day 2025, Covid (primo crollo e completo), ribasso del 2022,
ognuno con il crollo e i mesi dopo. Un tocco riempie prezzo e giorni e usa la volatilità vera di allora: alla Vol ATM si sommano
i punti guadagnati dagli indici VIX a 30 giorni, 3, 6 e 12 mesi alla stessa scadenza (`volAtmEvento`, × 0.77), poi la curva degli
strike. Sulle sette letture reali della put MES 4450 dell'estate 2024 (21 coppie) l'errore medio sulla VI è 0.5 punti e sul P&L
di 2 contratti 28 $; la regola prezzo → vol, sui cali, sbaglia di 1.6 punti e 94 $. I momenti oltre la scadenza più vicina non si
provano: l'opzione sarebbe scaduta prima, a un altro prezzo. Per aggiungere un evento basta una voce in `CROLLI`.
«Vendere una put ES nel crollo»: incasso, percentuale sul margine scritto, strike più basso che incassa il minimo voluto e P&L nei
momenti dopo. È una prova a parte, non entra nella strategia. La curva degli strike è controllata fino al 31% sotto il prezzo e a
160 giorni: su strike più lontani e scadenze di un anno i valori sono un ordine di grandezza.

Limiti noti: nei rialzi la stima resta prudente (a fine 2026 la vol è scesa ancora di più); nei crolli oltre il
3% in una sola seduta esagera. Il 5 novembre la vol ATM di gennaio salì di 3.3 punti contro i 6.1 stimati,
perché in un crollo le opzioni si muovono meno del VIX. Con due soli casi la regola non è stata cambiata.

La distribuzione tra le scadenze `(33 / (DTE + 3))^0.42` è confermata: rispetto al VIX l'indice a 9 giorni si
muove 1.4-1.5 volte (regola 1.53), a tre mesi 0.65 (0.64), a sei mesi 0.48 (0.49). Sulle ES le quattro
scadenze, riportate a 30 giorni con questa regola, danno lo stesso movimento (+5.1, +5.1, +5.2 e +5.0 punti nei
cali dal 3 al 5%).

### Copertura VIX

Nella pagina Scenario, su NES, MES, ES e SPX, sotto «Di più» si sceglie una strategia VIX salvata
(`js/copertura.js`): spostando l'S&P 500 si vede la variazione della strategia aperta, della copertura
e delle due insieme. La strategia VIX si legge soltanto. Il nome scelto si salva con la
strategia aperta (`coperturaVix`); il prezzo del future si può aggiornare lì, senza toccare quella salvata.

`futureVixDopo` (`js/matematica.js`) stima il future VIX da movimento, giorni, prezzo di partenza e scadenza
dell'opzione. Tarata su S&P 500 e future VIX da aprile 2007 a settembre 2026, movimenti da 1 a 21 sedute.
Rifacendo la taratura solo fino al 2017 e provandola sugli anni dopo, nei cali dal 3 al 5% la stima mediana
è +1.5 / +2.0 punti contro +1.6 / +2.0 reali; sul singolo caso l'errore tipico è poco meno della metà del
movimento, per questo si mostra la fascia in cui cade una volta su due. In due crolli improvvisi da un
mercato calmo (febbraio 2018, agosto 2024) il future è salito 3-4 volte la stima. La VI delle opzioni VIX
resta quella inserita, ed è la scelta giusta: quando il VIX sale la sua vol cresce, ma il future si avvicina allo
strike, dove la vol è più bassa, e i due effetti quasi si annullano. Verificato su 24 call VIX (scadenze 20
gennaio, 17 febbraio e 17 marzo, strike da 16 a 45) dal 5 novembre al 31 dicembre 2026: per gli strike da 18 a 35
la VI cambia in media di 1-3 punti e l'errore sul prezzo è l'11% del movimento; nessuna delle regole provate
scende sotto il 10%. Pesa molto di più la stima del future: nello stesso periodo nei cali è stata centrata
(+1.30 punti contro +1.35 veri, febbraio), nei rialzi prudente (-1.4 contro -2.0).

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
