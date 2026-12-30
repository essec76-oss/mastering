// config.js — costanti, moltiplicatori, stato iniziale e helper DOM
// Parte di Mastering: l'ordine di caricamento dei moduli è definito in index.html.

// v24 — Commissioni: attive SOLO su NES. Tutti gli altri strumenti
//   (MES, ES, X e opzioni MES/ES/AZIONI) sono simulati commission-free:
//   P&L lordo. Obiettivo: isolare il costo commissionale sul Nano E-mini.
// v23 — futures X (azioni): moltiplicatore ×1 (q.tà 1 = 1 singola azione).
//   Le OPZIONI AZIONI restano ×100 (MOLTIPLICATORI_OPZ): un contratto di
//   opzione muove sempre 100 azioni, quindi 100 q.tà di futures X coprono
//   1 contratto di opzione.
// v29 — Commodities: aggiunti tutti i ticker (ZM, ZW, ZC, ecc.) con i
//   relativi moltiplicatori. Lo stesso moltiplicatore è replicato per le
//   opzioni, così il cambio ticker non genera "NaN".

// Notazione anglosassone: i campi numerici (anche quelli creati dinamicamente)
// ricevono lang="en-US" così il separatore decimale è il punto (es. 20.5).
(function () {
  function applica(root) {
    if (!root || !root.querySelectorAll) return;
    if (root.matches && root.matches('input[type="number"]')) root.lang = 'en-US';
    root.querySelectorAll('input[type="number"]').forEach(function (i) { i.lang = 'en-US'; });
  }
  new MutationObserver(function (muts) {
    muts.forEach(function (m) { m.addedNodes.forEach(applica); });
  }).observe(document.documentElement, { childList: true, subtree: true });
})();

// Valore temporaneo di un campo durante un calcolo (es. parametri della scheda
// «Precedente», spot dello scenario). Il calcolo legge e.value = v, ma il testo nella
// casella non viene toccato: riscriverlo e poi ripristinarlo cancellava il punto
// decimale mentre si digitava (es. «20.» diventava «20» e poi «205»).
// Restituisce la funzione che ripristina il campo (chiamarle in ordine inverso).
function valoreTemporaneo(e, v) {
  const prima = Object.getOwnPropertyDescriptor(e, 'value');
  let val = (v === undefined || v === null) ? '' : String(v);
  Object.defineProperty(e, 'value', {
    configurable: true,
    get: function () { return val; },
    set: function (x) { val = (x === undefined || x === null) ? '' : String(x); }
  });
  return function () {
    if (prima) Object.defineProperty(e, 'value', prima);
    else delete e.value;
  };
}

// Moltiplicatori futures
const MOLTIPLICATORI = {
  // Indici
  NES: 0.5, MES: 5, ES: 50, 
  // Azioni
  X: 1, 
  // VIX: modalità a parte. 100 $ a punto, il future piccolo (VXM); quello grande (VX) vale 1000 $
  VIX: 100,
  // SPX: solo opzioni, l'indice non si compra. Il numero serve all'elenco delle strategie
  SPX: 100,
  // Commodities
  ZM: 100,
  ZW: 50,
  ZC: 50,
  ZL: 600,
  ZS: 50,
  KE: 50,
  LE: 400,
  GF: 500,
  HE: 400,
  RB: 42000,
  NG: 10000,
  HO: 42000,
  CL: 1000,
  SI: 5000,
  GC: 100,
  PL: 50,
  HG: 25000,
  CC: 10,
  KC: 375,
  CT: 500,
  OJ: 150,
  SB: 1120
};

// Whitelist commissioni futures: solo NES paga fee in questa simulazione.
const STRUMENTI_CON_COMMISSIONI = ['NES'];

// Commissioni per lato (apertura o chiusura), in $ per contratto.
const FEE_FUTURES_LATO = 1.205; // NES
// FEE_OPTION_LATO non più usata: le opzioni sono commission-free in questa sim.
// const FEE_OPTION_LATO = 1.00;

// Moltiplicatori opzioni
const MOLTIPLICATORI_OPZ = { 
  MES: 5, 
  ES: 50, 
  AZIONI: 100,
  SPX: 100,
  VIX: 100,
  // Opzioni Commodities (stessi moltiplicatori dei futures)
  ZM: 100,
  ZW: 50,
  ZC: 50,
  ZL: 600,
  ZS: 50,
  KE: 50,
  LE: 400,
  GF: 500,
  HE: 400,
  RB: 42000,
  NG: 10000,
  HO: 42000,
  CL: 1000,
  SI: 5000,
  GC: 100,
  PL: 50,
  HG: 25000,
  CC: 10,
  KC: 375,
  CT: 500,
  OJ: 150,
  SB: 1120
};

function moltOpz(opz) { return MOLTIPLICATORI_OPZ[(opz && opz.strumento) || 'MES']; }

// Opzioni sul prezzo spot (Black-Scholes con tasso e dividendo, lotto da 100): azioni e indice SPX.
// Tutte le altre sono su futures (Black-76)
function suSpot(strumento) { return strumento === 'AZIONI' || strumento === 'SPX'; }
// Asset senza Front e Back
function modalitaSuSpot() { return stato.modalita === 'azioni' || stato.modalita === 'opzioni-spx'; }

function commissioniAttive() {
  // v27 — il toggle "Commissioni (solo NES)" è stato rimosso: le fee
  // non entrano più nei calcoli (P&L lordo). Le fee stimate sono
  // mostrate nell'header di colonna (render-futures.js).
  return false;
}
// Fee futures per lato: 0 se il toggle è spento, 0 se lo strumento non
// è in whitelist (MES / ES / X), altrimenti FEE_FUTURES_LATO (NES).
function feeLatoFuture(tipo) {
  if (!commissioniAttive()) return 0;
  if (!STRUMENTI_CON_COMMISSIONI.includes(tipo)) return 0;
  return FEE_FUTURES_LATO;
}
// Fee opzioni per lato: sempre 0 (le opzioni del tool sono MES/ES/AZIONI,
// mai NES: nessuno strumento opzionabile paga commissioni in questa sim).
function feeLatoOpzione() {
  return 0;
}

const STORAGE_KEY = 'mastering_v20';
const STORAGE_KEYS_LEGACY = ['mastering_v19', 'mastering_v18', 'mastering_v17', 'mastering_v16', 'mastering_v15', 'mastering_v14', 'mastering_v13', 'mastering_v12', 'mastering_v11'];

// --- Supabase: strategie nel cloud ---
// La chiave «publishable» è pubblica per natura: da sola non apre niente, i permessi
// sono nel database (supabase/schema.sql) e valgono solo dopo il login (accesso.js).
const SUPABASE_URL = 'https://twulifdttpamrmjvpwia.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_AlJOIOMpTdqBA43Ugcd1Lg_V70uVRXP';
const CHIAVE_ACCESSO = 'mastering_accesso'; // accesso salvato su questo dispositivo

// --- Colori del grafico di confronto (v25) ---
// Azzurro = scheda corrente (attiva); Ambra = scheda precedente (confronto).
// Ambra scelta più chiara di #f97316 (tema tab comparazione) per non confondere
// la curva "precedente" con la tab attiva quando la scheda è una comparazione.
const COLORE_CORRENTE   = '#22b8f0'; // azzurro
const COLORE_PRECEDENTE = '#fb923c'; // ambra

// Modalità globale della pagina (selettore padre in alto a sx)
// 'azioni' | 'futures-indici' | 'futures-vix' | 'opzioni-spx' | 'futures-commodities'
const MODALITA_DEFAULT = 'azioni';

// Una scheda = uno scenario completo (colonne futures + opzioni).
// La scheda 0 è la "Matrice": non può essere rimossa.
// Nasce con le colonne dei futures su indici (front, front_2, back, back_2): scegliendo
// l'asset applicaModalita le porta sulle chiavi della modalità (azioni; commodities_front/back).
function nuovaScheda(nome) {
  return {
    nome: nome || 'Matrice',
    // Struttura nuova: nessun ticker preimpostato ('-') e colonne futures chiuse
    tipofront: '-', tipoback: '-',
    colonneVisibili: { front: false, front_2: false, back: false, back_2: false },
    front: [], back: [],
    // v30 — seconda Front (front_2) e seconda Back (back_2); tipo '-' = colonna non attiva
    tipofront_2: '-', tipoback_2: '-',
    front_2: [], back_2: [],
    opzioni: [],
    strumentoOpzioni: '-',
    // Front/Back: basis = scostamento prezzo Back rispetto al Front (contango/backwardation)
    // toggleBackView = true → mostra prezzi reali del Back; false → mostra prezzi Front (solo visuale)
    basis: 0,
    toggleBackView: true
  };
}

const stato = {
  schede: [nuovaScheda('Matrice')],
  attiva: 0,
  prezzoSpot: 7700,
  cash: 0,
  cashEscluso: false,
  note: '',     // appunti liberi della strategia (pulsante «Note»)
  conto: '',    // 'reale' | 'demo' — scelto al salvataggio; '' = non ancora scelto
  coperturaVix: '', // nome della strategia VIX salvata che copre questa (copertura.js)
  target: false, // «Conta nel target mensile» (spunta nella finestra di salvataggio, solo conto Reale)
  modalita: ''  // vuoto = nessuna scelta; UI bloccata fino a selezione
};

function schedaAttiva() { return stato.schede[stato.attiva] || stato.schede[0]; }

const el = id => document.getElementById(id);

// Scenario what-if in corso di calcolo (null = nessuno). Lo imposta solo
// conScenarioWhatIf (what-if.js) mentre disegna le curve dello scenario:
// { giorni, dvStrike, dvAtm, dvStorica } — giorni in avanti, variazioni di vol in punti assoluti;
// auto = vol automatica: vol ATM e VI ricavate dal movimento di prezzo (matematica.js), o null.
let scenarioWhatIf = null;
// Spot senza scenario, valorizzato solo mentre i dati sono calcolati con uno scenario
// di prezzo (conDatiScenario in what-if.js): serve al premio di carico delle opzioni
// senza premio, che resta il teorico allo spot reale.
let spotSenzaScenario = null;
