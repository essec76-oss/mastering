// grafico.js — grafico payoff: range, breakeven, POP, zoom e touch
// Parte di Mastering (già app.js): l ordine di caricamento è definito in index.html.
// v28 — delta a taglia relativa: vedi tipoRiferimentoFut / deltaInRiferimento
//       in render-futures.js (caricato prima di questo file).
  // ============================================================
  // MONDI SEPARATI: AZIONI vs FUTURES (NES/MES/ES)
  // ============================================================
  function mondoDiTipo(tipo) {
    return (tipo === 'X' || tipo === 'AZIONI') ? 'AZIONI' : 'FUT';
  }
  function mondoOpzione(opz) {
    return (opz && (opz.strumento || 'MES')) === 'AZIONI' ? 'AZIONI' : 'FUT';
  }
  // Le opzioni su MES (Back) hanno prezzi in unità Back:
  // per valutarle il sottostante va portato a S + basis.
  // ← MODIFICATO: versione "buona" (priorità lato FRONT/BACK, fallback legacy strumento)
  function opzioneSuBack(opz) {
    if (!opz) return false;
    if (opz.lato === 'BACK') return true;
    if (opz.lato === 'FRONT') return false;
    return (opz.strumento || 'MES') === 'MES';
  }
  // Strike riportato su asse Front (per eventi e ancore del grafico)
  function strikeInFront(opz, basis) {
    const k = parseFloat(opz.strike) || 0;
    return opzioneSuBack(opz) ? k - basis : k;
  }
  function mondoAttivo() {
    return strumentoOpzSelezionato() === 'AZIONI' ? 'AZIONI' : 'FUT';
  }
  function colonnaNelMondo(res) {
    if (!res || !res.tipo || res.tipo === '-') return false;
    return mondoDiTipo(res.tipo) === mondoAttivo();
  }

  // ============================================================
  // PAYOFF COMBINATO
  // ============================================================
  function pnlFutureApertoAt(S, col, res) {
    if (!res) return 0;
    const tipo = res.tipo;
    if (!tipo || tipo === '-') return 0;
    const molt = MOLTIPLICATORI[tipo] || 0;

    const pnlRealizzato = res.pnlRealizzato || 0;

    let pnlAperto = 0;
    if (res.aperte && res.aperte.length) {
      // Righe aperte ciascuna col suo verso (stessa formula di calcolaColonna)
      res.aperte.forEach(r => {
        pnlAperto += (S - r.px) * r.q * r.segno * molt - feeLatoFuture(tipo) * r.q;
      });
    } else if (res.qtaNetta !== 0 && !isNaN(res.mediaPulita)) {
      const segno = res.qtaNetta > 0 ? 1 : -1;
      const q = Math.abs(res.qtaNetta);
      pnlAperto = (S - res.mediaPulita) * q * segno * molt - feeLatoFuture(tipo) * q;
    }

    return pnlRealizzato + pnlAperto;
  }

  function firstExpiryOpzioni(scheda) {
    const mondo = mondoAttivo();
    let minScad = null;
    (scheda.opzioni || []).forEach(o => {
      if (o.attivo === false || o.stato === 'CHIUSA') return;
      if (mondoOpzione(o) !== mondo) return;
      if (!o.scadenza) return;
      const T = anniAllaScadenza(o.scadenza); // in ore: corretto anche a 0 DTE
      if (T == null || T <= 0) return;
      if (minScad === null || o.scadenza < minScad) minScad = o.scadenza;
    });
    return minScad;
  }

  function premioCarico(opz, basis) {
    if (opz.premio && opz.premio !== 0) return opz.premio;
    // Premio vuoto: vale il teorico di oggi allo spot, sempre SENZA scenario
    // (calcolato dentro lo scenario ne annullerebbe l'effetto sul P&L)
    if (scenarioWhatIf && window.conScenarioWhatIf) {
      return window.conScenarioWhatIf(null, () => premioCarico(opz, basis));
    }
    const spotFront = (spotSenzaScenario > 0) ? spotSenzaScenario : (parseFloat(el('prezzoSpot').value) || 0);
    const spot = spotFront + (opzioneSuBack(opz) ? (basis || 0) : 0);
    if (!(spot > 0)) return 0;
    const tipo = (opz.tipo || 'PUT').toLowerCase() === 'call' ? 'call' : 'put';
    const T = opz.scadenza ? anniAllaScadenza(opz.scadenza) : 0;
    const teoSpot = modelPrice(spot, opz, T, tipo);
    return teoSpot === null ? 0 : teoSpot;
  }

  function pnlOpzioneAt(S, opz, mode, firstExpiry, basis) {
    if (opz.attivo === false || opz.stato === 'CHIUSA') return 0;
    const qta = opz.qta || 0;
    if (qta === 0) return 0;
    const K = opz.strike || 0;
    const tipo = (opz.tipo || 'PUT').toLowerCase() === 'call' ? 'call' : 'put';
    const intrinseco = tipo === 'call' ? Math.max(S - K, 0) : Math.max(K - S, 0);

    let valoreOpzione = 0;
    if (mode === 'expiry') {
      if (firstExpiry && opz.scadenza && opz.scadenza > firstExpiry) {
        const Tres = yearsBetween(firstExpiry, opz.scadenza);
        const teo = modelPrice(S, opz, Tres, tipo);
        valoreOpzione = teo === null ? intrinseco : teo;
      } else {
        valoreOpzione = intrinseco;
      }
    } else {
      const T = opz.scadenza ? anniAllaScadenza(opz.scadenza) : 0;
      const teo = modelPrice(S, opz, T, tipo);
      valoreOpzione = teo === null ? intrinseco : teo;
    }

    const premio = premioCarico(opz, basis);
    const side = opz.pos === 'SELL' ? -1 : 1;
    const fee = feeLatoOpzione() * qta;
    return (valoreOpzione - premio) * side * qta * moltOpz(opz) - fee;
  }

  function aggiornaStileCash() {
    const inp = el('cash');
    if (!inp) return;
    const v = parseFloat(inp.value) || 0;
    inp.classList.remove('pos', 'neg');
    if (v > 0) inp.classList.add('pos');
    else if (v < 0) inp.classList.add('neg');
    // Risk-free e dividendo: evidenziati quando contengono un valore diverso da 0
    ['riskFree', 'divYield'].forEach(id => {
      const e = el(id);
      if (e) e.classList.toggle('valorizzato', (parseFloat(e.value) || 0) !== 0);
    });
  }

  // Box "Escludi cash" eliminato: il cash entra sempre nei conteggi.
  // Ogni scheda usa solo il PROPRIO cash: la attiva quello del campo a video,
  // le altre (es. la precedente in comparazione) quello salvato nei loro parametri.
  function cashScheda(scheda) {
    if (scheda === schedaAttiva()) return (typeof stato.cash === 'number') ? stato.cash : 0;
    return parseFloat(scheda && scheda.par && scheda.par.cash) || 0;
  }

  // Esegue fn con i parametri di mercato salvati nella scheda indicata (data analisi,
  // tassi, vol ATM, dividendo e, per la Matrice con 0DTE, l'ora di apertura congelata),
  // poi ripristina i campi. Serve alla scheda «Precedente» in comparazione: resta la
  // fotografia dei propri parametri invece di seguire quelli della scheda attiva.
  function conParametriScheda(scheda, fn) {
    if (!scheda || !scheda.par || scheda === schedaAttiva()) return fn();
    const p = scheda.par;
    const valori = [
      // Spot della scheda: il premio vuoto delle sue opzioni (premioCarico) resta
      // il teorico al SUO spot, non a quello della scheda attiva
      ['prezzoSpot', p.spot],
      ['dataAnalisi', p.dataAnalisi],
      ['riskFree', p.riskFree],
      ['volAtm', p.volAtm],
      ['divYield', p.divYield]
    ];
    const ora = (typeof window.oraCongelataScheda === 'function') ? window.oraCongelataScheda(scheda) : null;
    if (ora) valori.push(['oraAnalisi', ora]);
    const ripristini = [];
    valori.forEach(([id, v]) => {
      const e = el(id);
      if (!e || v === undefined || v === null || v === '') return;
      ripristini.push(valoreTemporaneo(e, v)); // la casella a video non cambia
    });
    // Vol ATM back della scheda (salvata a livello scheda, non in par): anche vuota,
    // così la «Precedente» senza Vol ATM back non prende quella della scheda aperta
    const eVolBack = el('volAtmBack');
    if (eVolBack) ripristini.push(valoreTemporaneo(eVolBack, scheda.volAtmBack));
    // spotSenzaScenario riguarda solo la scheda attiva: qui non deve valere
    const spotSSPrima = spotSenzaScenario;
    spotSenzaScenario = null;
    try {
      return fn();
    } finally {
      spotSenzaScenario = spotSSPrima;
      ripristini.reverse().forEach(r => r());
    }
  }

  function pnlCombinatoAt(scheda, S, mode, rc) {
    let tot = cashScheda(scheda);
    // FIX BASIS: l'ascissa S è in unità Front (spot Front).
    // Il Back ha prezzi in unità Back → per valutarlo, S va portato a livello Back sommando il basis.
    const basisBack = parseFloat(scheda.basis) || 0;
    // Somma il P&L futures di tutte le posizioni (Front e Back) sullo stesso S
    COLONNE_FUT.forEach(col => {
      const res = rc[col];
      if (!colonnaNelMondo(res)) return;
      const Scol = isBackCol(col) ? S + basisBack : S;
      tot += pnlFutureApertoAt(Scol, col, res);
    });
    const mondo = mondoAttivo();
    const firstExp = mode === 'expiry' ? firstExpiryOpzioni(scheda) : null;
    (scheda.opzioni || []).forEach(opz => {
      if (mondoOpzione(opz) !== mondo) return;
      tot += pnlOpzioneSuScheda(scheda, opz, S, mode, firstExp);
    });
    return tot;
  }

  // ============================================================
  // GRECHE DI POSIZIONE SUL GRAFICO (Now)
  // ============================================================
  const GRECHE_GRAFICO = [
    { key: 'delta', chk: 'showGrecaDelta', label: 'Delta', colore: '#a78bfa' },
    { key: 'gamma', chk: 'showGrecaGamma', label: 'Gamma', colore: '#f472b6' },
    { key: 'vega',  chk: 'showGrecaVega',  label: 'Vega',  colore: '#2dd4bf' },
    { key: 'theta', chk: 'showGrecaTheta', label: 'Theta', colore: '#a3e635' },
    { key: 'vanna', chk: 'showGrecaVanna', label: 'Vanna', colore: '#38bdf8' },
    { key: 'charm', chk: 'showGrecaCharm', label: 'Charm', colore: '#f87171' },
    // POP: non è una greca, ma sul grafico si comporta come le greche (vedi probSopraAt)
    { key: 'pop',   chk: 'showGrecaPop',   label: 'POP',   colore: '#f1f5f9' }
  ];

  // Greche totali della scheda con sottostante Front = S (Back = S + basis).
  // Delta: opzioni + futures (stessa scala di deltaNettoTotale).
  // Gamma / vega / theta: solo opzioni (i futures non hanno convessità né vega).
  // Vanna: variazione del delta per +1 punto di vol (stessa unità del vega).
  // Charm: variazione del delta in 1 giorno (stessa unità del theta, come TWS).
  // Gamma, vanna e charm sono variazioni di delta: scalate come il delta (NES/MES/ES).
  function grecheTotaliAt(scheda, S, rc) {
    const mondo = mondoAttivo();
    const basis = parseFloat(scheda.basis) || 0;
    const r = (parseFloat(el('riskFree').value) || 0) / 100;
    const q = (parseFloat(el('divYield') && el('divYield').value) || 0) / 100;
    const divLotto = (mondo === 'AZIONI') ? 100 : 1;
    const tipoRif = (mondo === 'FUT') ? tipoRiferimentoFut(scheda) : null;
    const scala = (tipo) => {
      if (mondo !== 'FUT' || !tipoRif || !TAGLIA_FUT[tipo]) return 1;
      return TAGLIA_FUT[tipo] / TAGLIA_FUT[tipoRif];
    };
    // vegaUsd / thetaUsd / gammaUsd: in valuta (× moltiplicatore di ogni opzione), per il
    // riepilogo e per «Greche $» sul grafico
    const tot = { delta: 0, gamma: 0, vega: 0, theta: 0, vanna: 0, charm: 0, vegaUsd: 0, thetaUsd: 0, gammaUsd: 0 };

    COLONNE_FUT.forEach(col => {
      const res = rc[col];
      if (colonnaNelMondo(res) && res && res.qtaNetta !== 0) {
        tot.delta += (res.qtaNetta / divLotto) * scala(res.tipo);
      }
    });

    (scheda.opzioni || []).forEach(opz => {
      if (opz.attivo === false || opz.stato === 'CHIUSA') return;
      if (mondoOpzione(opz) !== mondo) return;
      const qta = opz.qta || 0;
      if (qta === 0) return;
      const K = parseFloat(opz.strike) || 0;
      const spot = (opz.lato === 'BACK') ? S + basis : S;
      const T = opz.scadenza ? anniAllaScadenza(opz.scadenza) : 0;
      if (!(K > 0) || !(spot > 0) || T == null) return;
      const vol = volPerOpzione(opz);
      const tipo = (opz.tipo || 'PUT').toLowerCase() === 'call' ? 'call' : 'put';
      const azione = (opz.strumento || 'MES') === 'AZIONI';
      const modello = (t, v = vol) => azione
        ? blackScholes(spot, K, Math.max(0, t), v, tipo, r, q)
        : black76(spot, K, Math.max(0, t), v, tipo, r);
      const g = modello(T);
      const theta = T > 0 ? modello(T - 1 / 365).price - g.price : g.theta;
      // Vanna per +1 punto di vol: differenza centrata (±0.5 punti) sul delta
      let vanna = 0;
      if (T > 0 && vol > 0) {
        const vSu = vol + 0.005, vGiu = Math.max(vol - 0.005, vol / 2);
        vanna = (modello(T, vSu).delta - modello(T, vGiu).delta) / ((vSu - vGiu) * 100);
      }
      // Charm: delta fra 1 giorno meno delta di oggi (a 0 DTE si ferma alla scadenza)
      const charm = T > 0 ? modello(T - 1 / 365).delta - g.delta : 0;
      const segno = opz.pos === 'SELL' ? -1 : 1;
      const sc = scala(opz.strumento || 'MES');
      if (isFinite(g.delta)) tot.delta += segno * qta * g.delta * sc;
      if (isFinite(g.gamma)) { tot.gamma += segno * qta * g.gamma * sc; tot.gammaUsd += segno * qta * g.gamma * moltOpz(opz); }
      if (isFinite(g.vega))  { tot.vega  += segno * qta * g.vega; tot.vegaUsd += segno * qta * g.vega * moltOpz(opz); }
      if (isFinite(theta))   { tot.theta += segno * qta * theta;  tot.thetaUsd += segno * qta * theta * moltOpz(opz); }
      if (isFinite(vanna))   tot.vanna += segno * qta * vanna * sc;
      if (isFinite(charm))   tot.charm += segno * qta * charm * sc;
    });
    return tot;
  }

  // ============================================================
  // POP SUL GRAFICO (curva a S discendente, come Prob(P>S) nel programma di riferimento):
  // per ogni prezzo K, probabilità che alla scadenza più vicina il sottostante finisca
  // SOPRA K (sotto = 100 − sopra). Distribuzione lognormale centrata sul prezzo di partenza,
  // con la volatilità storica (casella «Vol. storica %»), non con la Vol ATM.
  // Tempo: scadenza più vicina delle opzioni; solo futures: 30 giorni (come la POP del riepilogo).
  // Drift come la POP: risk-free per le azioni, zero per i futures.
  // Valore in percentuale (0–100), NaN se manca la vol storica o il tempo.
  function volStoricaGrafico() {
    const v = parseFloat(el('volStorica') && el('volStorica').value) || 0;
    // Scenario con variazione della vol storica (punti assoluti): solo dentro conScenarioWhatIf
    return (scenarioWhatIf && v > 0) ? Math.max(0.01, v + (scenarioWhatIf.dvStorica || 0)) : v;
  }
  function probSopraAt(scheda, K, partenza, rc) {
    const volPct = volStoricaGrafico();
    if (!(volPct > 0) || !(partenza > 0) || !(K > 0)) return NaN;
    let T = nearestOptionYears(scheda);
    if (T === null && haFuturiNelMondo(rc)) T = 30 / 365.25;
    if (!(T > 0)) return NaN;
    const rFree = (parseFloat(el('riskFree') && el('riskFree').value) || 0) / 100;
    const mu = (mondoAttivo() === 'AZIONI') ? rFree : 0;
    return (1 - lognormalCDF(K, partenza, volPct / 100, T, mu)) * 100;
  }

  // ============================================================
  // DELTA NETTO (v28)
  // ============================================================
  // Mondo FUT: delta nell'unità del contratto di taglia maggiore della scheda
  //            (NES/MES/ES, opzioni incluse). Scheda con un solo tipo: 1 per contratto.
  // Mondo AZIONI: 100 azioni = delta 1.
  // Opzioni: qta × delta × segno, scalate come lo strumento sottostante.
  function deltaNettoTotale(scheda, rc) {
    let d = 0;
    const mondo = mondoAttivo();

    // Mondo AZIONI: 100 azioni = delta 1
    const divLotto = (mondo === 'AZIONI') ? 100 : 1;

    // Riferimento FUT: contratto di taglia maggiore presente nella scheda
    const tipoRif = (mondo === 'FUT') ? tipoRiferimentoFut(scheda) : null;
    const scala = (tipo) => {
      if (mondo !== 'FUT' || !tipoRif || !TAGLIA_FUT[tipo]) return 1;
      return TAGLIA_FUT[tipo] / TAGLIA_FUT[tipoRif];
    };

    COLONNE_FUT.forEach(col => {
      const res = rc[col];
      if (colonnaNelMondo(res) && res && res.qtaNetta !== 0) {
        d += (res.qtaNetta / divLotto) * scala(res.tipo);
      }
    });

    (scheda.opzioni || []).forEach(opz => {
      if (opz.attivo === false || opz.stato === 'CHIUSA') return;
      if (mondoOpzione(opz) !== mondo) return;
      const g = calcolaGrecheOpzione(opz);
      if (!isFinite(g.delta)) return;
      const segno = opz.pos === 'SELL' ? -1 : 1;
      d += segno * (opz.qta || 0) * g.delta * scala(opz.strumento || 'MES');
    });

    return d;
  }

  // Movimento di prezzo con cui leggere Delta e Gamma: 1 punto. Dove un punto è troppo grande
  // rispetto al prezzo (spot sotto ~16, es. natural gas 3.16) una sua frazione: la potenza
  // di 10 più vicina al 2% dello spot (0.10, 0.01…).
  function passoPunto(spot) {
    if (!(spot > 0)) return 1;
    return Math.min(1, Math.pow(10, Math.round(Math.log10(spot * 0.02))));
  }
  function testoPasso(passo) {
    return passo === 1 ? 'per punto' : 'ogni ' + passo.toFixed(passo < 0.01 ? 4 : 2) + '\u00a0pt';
  }

  // v28 — Sensibilità del P&L per punto (o frazione, vedi passoPunto) del sottostante.
  // Il delta è nell'unità del contratto di riferimento: il P&L per punto
  // è delta × moltiplicatore di quel contratto (mondo AZIONI: lotto da 100).
  function moltiplicatoreDelta() {
    if (mondoAttivo() === 'AZIONI') return 100;
    // Indici: contratto di riferimento NES/MES/ES. Commodities: nessuna taglia
    // di riferimento, vale il moltiplicatore del ticker della scheda.
    const scheda = schedaAttiva();
    return MOLTIPLICATORI[tipoRiferimentoFut(scheda) || scheda['tipo' + chiaveDaPagina('front')]] || 0;
  }
  function deltaSensibilitaPerPunto(delta, spot) {
    const passo = passoPunto(spot);
    const sens = delta * moltiplicatoreDelta() * passo;
    if (!isFinite(sens)) return null;
    const sign = sens >= 0 ? '+' : '−';
    return `(${sign}${Math.abs(sens).toLocaleString('en-US',
      { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${testoPasso(passo)})`;
  }

  // «Greche $» sul grafico: il valore di una greca in dollari (v = greche totali a un prezzo).
  // Delta: P&L per punto (o frazione, vedi passoPunto). Vega e theta: P&L per +1 punto di vol
  // e per 1 giorno. Gamma, vanna e charm: di quanto cambia il Delta in $.
  // Restituisce { importo, unita }; null se non si applica (POP).
  function grecaInDollari(key, v, spot) {
    const passo = passoPunto(spot);
    const dollari = x => {
      if (!isFinite(x)) return '—';
      const dec = Math.abs(x) > 0 && Math.abs(x) < 0.1 ? 4 : 2; // importi piccoli leggibili
      return (x >= 0 ? '+' : '−') + '$' + Math.abs(x).toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec });
    };
    const perPunto = moltiplicatoreDelta() * passo;
    switch (key) {
      case 'delta': return { importo: dollari(v.delta * perPunto), unita: '$ ' + testoPasso(passo) };
      case 'gamma': return { importo: dollari(v.gammaUsd * passo * passo), unita: '$ sul Delta ' + testoPasso(passo) };
      case 'vega':  return { importo: dollari(v.vegaUsd), unita: '$ per +1 punto vol' };
      case 'theta': return { importo: dollari(v.thetaUsd), unita: '$ al giorno' };
      case 'vanna': return { importo: dollari(v.vanna * perPunto), unita: '$ sul Delta per +1 punto vol' };
      case 'charm': return { importo: dollari(v.charm * perPunto), unita: '$ sul Delta in 1 giorno' };
      default: return null;
    }
  }
  function grecheDollariAccese() {
    return !!(el('showGrecheDollari') && el('showGrecheDollari').checked);
  }

  let chartView = {
    userMoved: false,
    xMin: null, xMax: null,
    baseMin: null, baseMax: null,
    lastRc: null, lastRcPrec: null, lastSpot: 0, hasPrecedente: false,
    breakevens: [],
    sigma: null,
    _sig: null,
    _sigContesto: null        // firma del contesto (scheda/sottostante/mondo)
  };
  let chartGeom = null;
  let chartHoverSvg = null;
  let chartInteractSvg = null;
  let windowInteractBound = false;
  let isPanning = false;
  let panStartX = 0;
  let panStartMin = 0;
  let panStartMax = 0;
  let touchGesture = null;
  let chartRedrawScheduled = false;
let rotellaZoomAttiva = false;

  function scheduleChartRedraw() {
    if (chartRedrawScheduled) return;
    chartRedrawScheduled = true;
    requestAnimationFrame(() => {
      chartRedrawScheduled = false;
      redrawChartFromView();
    });
  }

  // Prezzo minimo dell'asse: proporzionale al sottostante. Il vecchio pavimento
  // fisso a 1 bloccava zoom e spostamento sui sottostanti a prezzo basso (es. gas naturale a 3)
  function prezzoMinimoAsse(spot) {
    const ref = spot > 0 ? spot : (chartView.lastSpot > 0 ? chartView.lastSpot : 1);
    return Math.max(ref * 0.001, 1e-6);
  }

  // Larghezza massima raggiungibile con lo zoom −: 6 volte la vista centrata e
  // comunque almeno da ~0 al doppio del prezzo (prima 3-4 volte la vista centrata:
  // con strutture strette l'operazione restava fuori dal grafico)
  function larghezzaMassimaAsse(baseW) {
    const spot = chartView.lastSpot > 0 ? chartView.lastSpot : 0;
    return Math.max(baseW * 6, spot * 2);
  }

  // Strike delle opzioni aperte (su asse Front) della scheda attiva e, se le sue
  // curve sono accese, della comparazione precedente: «Centra» li inquadra tutti
  function strikeDaInquadrare() {
    const mondo = mondoAttivo();
    const out = [];
    const aggiungi = scheda => {
      if (!scheda) return;
      const shift = parseFloat(scheda.basis) || 0;
      (scheda.opzioni || []).forEach(o => {
        if (!o || o.attivo === false || o.stato === 'CHIUSA') return;
        if (mondoOpzione(o) !== mondo) return;
        const k = strikeInFront(o, shift);
        if (isFinite(k) && k > 0) out.push(k);
      });
    };
    aggiungi(schedaAttiva());
    const precAccesa = ['showExpiryPrecedente', 'showNowPrecedente'].some(id => el(id) && el(id).checked);
    if (precAccesa) aggiungi(schedaPrecedente());
    return out;
  }

  function defaultChartRange(spot) {
    const rangePct = 0.12;
    let minS = spot * (1 - rangePct);
    let maxS = spot * (1 + rangePct);
    // minimo proporzionale al prezzo (vale per futures, azioni e titoli a basso prezzo)
    const minHalf = Math.max(spot * 0.04, 0.01);
    if (maxS - minS < minHalf * 2) {
      minS = spot - minHalf;
      maxS = spot + minHalf;
    }
    return { minS: Math.max(prezzoMinimoAsse(spot), minS), maxS };
  }

  function collectStructureAnchors(spot, scheda) {
    const pts = [spot];
    const target = scheda || schedaAttiva();
    if (!target) return pts.filter(p => isFinite(p) && p > 0);
    // FIX BASIS: i prezzi del Back sono in unità Back. Per ancorare il grafico
    // (ascissa in unità Front) vanno portati a livello Front sottraendo il basis.
    const shiftBack = parseFloat(target.basis) || 0;
    COLONNE_FUT.forEach(col => {
      const res = calcolaColonna(target, col);
      if (!colonnaNelMondo(res)) return;
      const shift = isBackCol(col) ? shiftBack : 0;
      if (res && !isNaN(res.mediaPulita) && res.qtaNetta !== 0) pts.push(res.mediaPulita - shift);
      (target[col] || []).forEach((m, mi) => {
        if (m.attivo === false) return;
        if (target.soloAperte && ((res.righe[mi] && res.righe[mi].qChiusa) || 0) >= (m.quantita || 0)) return;
        if (m.prezzoPulito > 0) pts.push(m.prezzoPulito - shift);
      });
    });
    const mondo = mondoAttivo();
    (target.opzioni || []).forEach(o => {
      if (o.attivo === false) return;
      if (mondoOpzione(o) !== mondo) return;
      const k = strikeInFront(o, shiftBack);
      if (k > 0) pts.push(k);
    });
    return pts.filter(p => isFinite(p) && p > 0);
  }

  function scanRangeForBE(spot) {
    const pav = prezzoMinimoAsse(spot);
    let minS = Math.max(pav, spot * 0.55);
    let maxS = spot * 1.45;
    const anchors = collectStructureAnchors(spot, schedaAttiva());
    const prec = schedaPrecedente();
    if (prec) {
      collectStructureAnchors(spot, prec).forEach(a => anchors.push(a));
    }
    anchors.forEach(a => {
      minS = Math.min(minS, Math.max(pav, a * 0.7));
      maxS = Math.max(maxS, a * 1.3);
    });
    return { minS, maxS };
  }

  function centeredChartRange(spot, bes, strikes) {
    const valid = (bes || []).filter(b => isFinite(b) && b > 0).sort((a, b) => a - b);
    // scala di riferimento della struttura: usa il BE se c'è, altrimenti lo spot.
    // Serve per minimi proporzionali al prezzo (5$ come 5000$).
    const ref = valid.length ? valid[valid.length - 1] : spot;
    const minHalf = Math.max(ref * 0.04, 0.01);

    let center, half;

    if (valid.length === 0) {
      const def = defaultChartRange(spot);
      center = (def.minS + def.maxS) / 2;
      half = (def.maxS - def.minS) / 2;
    } else if (valid.length === 1) {
      center = valid[0];
      const dist = Math.abs(spot - center);
      half = Math.max(dist * 1.6, minHalf);
    } else {
      const lo = valid[0];
      const hi = valid[valid.length - 1];
      center = (lo + hi) / 2;
      const span = Math.max(hi - lo, minHalf * 2);
      half = (span / 2) * 1.45;
    }

    // lo spot deve restare visibile, allargando in modo simmetrico
    const distSpot = Math.abs(spot - center);
    if (distSpot > half * 0.9) half = distSpot * 1.1;

    let minS = center - half;
    let maxS = center + half;

    // Tutta l'operazione nel grafico: allarga fino agli strike fuori dalla zona dei breakeven
    const ks = (strikes || []).filter(k => isFinite(k) && k > 0);
    if (ks.length) {
      const kLo = Math.min(...ks), kHi = Math.max(...ks);
      const pad = (Math.max(maxS, kHi) - Math.min(minS, kLo)) * 0.08;
      if (kLo - pad < minS) minS = kLo - pad;
      if (kHi + pad > maxS) maxS = kHi + pad;
    }

    const pav = prezzoMinimoAsse(spot);
    if (minS < pav) { maxS += pav - minS; minS = pav; }

    return { minS, maxS };
  }

  function zoomChartByFactor(factor) {
    if (chartView.xMin == null || chartView.xMax == null) return;
    const mid = (chartView.xMin + chartView.xMax) / 2;
    let half = (chartView.xMax - chartView.xMin) / 2 * factor;
    const baseW = (chartView.baseMax - chartView.baseMin) || half * 2;
    half = Math.max(baseW * 0.04 / 2, Math.min(larghezzaMassimaAsse(baseW) / 2, half));
    let newMin = mid - half;
    let newMax = mid + half;
    const pav = prezzoMinimoAsse();
    if (newMin < pav) {
      newMax += (pav - newMin);
      newMin = pav;
    }
    chartView.xMin = newMin;
    chartView.xMax = newMax;
    chartView.userMoved = true;
    redrawChartFromView();
  }

  function fitChartToStructure() {
    if (!(chartView.lastSpot > 0)) return;
    const spot = chartView.lastSpot;
    const scheda = schedaAttiva();
    const rc = calcolaTutteLeColonne(scheda);
    
    const scan = scanRangeForBE(spot);
    const bes = findBreakevensRobust(scheda, spot, scan.minS, scan.maxS, rc);
    
    chartView.breakevens = bes;
    const popAttiva = calcolaPOP(scheda, spot, bes, rc, scan.minS, scan.maxS);
    // Con uno scenario acceso le etichette BE e POP mostrano i dati dello scenario
    // (le aggiorna calcolaTutto): qui solo senza scenario
    if (!(window.scenarioDatiAttivo && window.scenarioDatiAttivo())) {
      updateBreakevenLabels(bes, spot);
      updatePOPLabel(popAttiva);
      updateToccoLabel(calcolaTocco(scheda, spot, bes, rc));
    }
    scheda.popUltima = (popAttiva && isFinite(popAttiva.total)) ? popAttiva.total : null;
    const centered = centeredChartRange(spot, bes, strikeDaInquadrare());
    chartView.userMoved = false;
    chartView.xMin = centered.minS;
    chartView.xMax = centered.maxS;
    chartView.baseMin = centered.minS;
    chartView.baseMax = centered.maxS;
    
    redrawChartFromView();
  }

  function collectPayoffEvents(scheda, minS, maxS, rc) {
    const events = new Set([minS, maxS]);
    const mondo = mondoAttivo();
    // FIX BASIS: i prezzi del Back sono in unità Back. Gli "eventi" del grafico
    // (ascissa in unità Front) vanno portati a livello Front sottraendo il basis.
    const shiftBack = parseFloat(scheda.basis) || 0;
    (scheda.opzioni || []).forEach(o => {
      if (o.attivo === false || o.stato === 'CHIUSA') return;
      if (mondoOpzione(o) !== mondo) return;
      const k = strikeInFront(o, shiftBack);
      if (k > 0) events.add(k);
    });
    COLONNE_FUT.forEach(col => {
      const res = rc[col];
      if (!colonnaNelMondo(res)) return;
      const shift = isBackCol(col) ? shiftBack : 0;
      if (res && !isNaN(res.mediaPulita) && res.qtaNetta !== 0) events.add(res.mediaPulita - shift);
      (scheda[col] || []).forEach((m, mi) => {
        if (m.attivo === false) return;
        if (scheda.soloAperte && ((res.righe[mi] && res.righe[mi].qChiusa) || 0) >= (m.quantita || 0)) return;
        if (m.prezzoPulito > 0) events.add(m.prezzoPulito - shift);
      });
    });
    return events;
  }

  function buildPayoffPoints(scheda, minS, maxS, rc) {
    const n = 220;
    const events = collectPayoffEvents(scheda, minS, maxS, rc);
    const xs = [];
    for (let i = 0; i <= n; i++) xs.push(minS + i * (maxS - minS) / n);
    events.forEach(e => {
      if (isFinite(e) && e >= minS && e <= maxS) xs.push(e);
    });
    const sorted = [...new Set(xs.map(x => +x))].filter(x => isFinite(x)).sort((a, b) => a - b);
    return sorted.map(S => ({
      S,
      pnlExpiry: pnlCombinatoAt(scheda, S, 'expiry', rc),
      pnlNow:    pnlCombinatoAt(scheda, S, 'now',    rc)
    }));
  }

  function buildCurveSets(minS, maxS) {
    const sets = [];
    const prec = schedaPrecedente();
    if (prec) {
      const rc = calcolaTutteLeColonne(prec);
      sets.push({
        nome: prec.nome,
        ruolo: 'precedente',
        colore: COLORE_PRECEDENTE,
        // Curva calcolata con i parametri della scheda precedente (data, ora, tassi, vol)
        pts: conParametriScheda(prec, () => buildPayoffPoints(prec, minS, maxS, rc)),
        rc,
        scheda: prec
      });
    }
    const att = schedaAttiva();
    const rc = calcolaTutteLeColonne(att);
    sets.push({
      nome: att.nome,
      ruolo: 'corrente',
      colore: COLORE_CORRENTE,
      pts: buildPayoffPoints(att, minS, maxS, rc),
      rc,
      scheda: att
    });
    return sets;
  }

  function findBreakevens(pts) {
    const out = [];
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1].pnlExpiry;
      const b = pts[i].pnlExpiry;
      if (!isFinite(a) || !isFinite(b)) continue;
      if ((a <= 0 && b > 0) || (a >= 0 && b < 0)) {
        const frac = a === b ? 0 : (0 - a) / (b - a);
        out.push(pts[i - 1].S + frac * (pts[i].S - pts[i - 1].S));
      }
      if (b === 0 && i + 1 < pts.length) {
        const c = pts[i + 1].pnlExpiry;
        if (isFinite(c) && ((a > 0 && c > 0) || (a < 0 && c < 0))) out.push(pts[i].S);
      }
    }
    if (pts.length > 1 && pts[0].pnlExpiry === 0 && pts[1].pnlExpiry > 0) {
      out.push(pts[0].S);
    }
    return out;
  }

  function buildPayoffPointsDense(scheda, minS, maxS, rc) {
    const n = 200;
    const events = collectPayoffEvents(scheda, minS, maxS, rc);
    const grid = [];
    for (let i = 0; i <= n; i++) grid.push(minS + i * (maxS - minS) / n);
    const eps = Math.max((maxS - minS) * 1e-4, 1e-6);
    events.forEach(e => {
      const v = Math.min(maxS, Math.max(minS, e));
      grid.push(v - eps, v, v + eps);
    });
    const xs = [...new Set(grid.filter(x => isFinite(x) && x >= minS && x <= maxS))].sort((a, b) => a - b);
    return xs.map(S => ({ S, pnlExpiry: pnlCombinatoAt(scheda, S, 'expiry', rc) }));
  }

  // ============================================================
  // ESTREMI DEL PAYOFF A SCADENZA (riepilogo «Payoff a scadenza»)
  // Per i prezzi a sinistra dello spot (sotto) e a destra (sopra): massimo
  // profitto e massima perdita del P&L a scadenza. A destra possono essere
  // illimitati: lo si vede dalla pendenza della curva oltre l'ultimo strike.
  // A sinistra il prezzo si ferma a zero, quindi sono sempre finiti.
  // Picchi = massimi locali stretti (punta di butterfly, straddle, calendar…);
  // i tratti piatti (es. il massimo di un vertical) non sono picchi.
  // ============================================================
  function analisiPayoffScadenza(scheda, spot, rc) {
    if (!scheda || !(spot > 0)) return null;
    const pnl = S => pnlCombinatoAt(scheda, S, 'expiry', rc);
    const ancore = collectStructureAnchors(spot, scheda).filter(a => isFinite(a) && a > 0);
    // Prezzo praticamente zero: con spot × 1e-4 (es. 0.53 su 5287) la perdita massima
    // di una put venduta risultava sottostimata di qualche dollaro
    const sMin = Math.max(1e-12, spot * 1e-9);
    const sMax = Math.max(spot, ...ancore) * 3;
    const N = 800;
    const punti = new Set([sMin, spot, sMax]);
    for (let i = 0; i <= N; i++) punti.add(sMin + (sMax - sMin) * i / N);
    ancore.forEach(a => { if (a >= sMin && a <= sMax) punti.add(a); });  // strike e prezzi medi esatti
    const S = [...punti].sort((a, b) => a - b);
    const P = S.map(pnl);
    const finiti = P.filter(v => isFinite(v));
    if (!finiti.length) return null;
    const scala = Math.max(1, ...finiti.map(Math.abs));
    const tol = scala * 1e-7;

    // Coda destra: la curva oltre sMax sale (profitto illimitato) o scende (perdita illimitata)
    const pUltimo = P[P.length - 1], pLontano = pnl(sMax * 2);
    const coda = (isFinite(pUltimo) && isFinite(pLontano)) ? pLontano - pUltimo : 0;
    const soglia = scala * 1e-6 + 0.005;
    const profIllimitato = coda > soglia, perdIllimitata = coda < -soglia;

    const estremi = dentro => {
      let max = -Infinity, min = Infinity;
      S.forEach((s, i) => {
        if (!dentro(s) || !isFinite(P[i])) return;
        if (P[i] > max) max = P[i];
        if (P[i] < min) min = P[i];
      });
      return { max, min };
    };
    const sx = estremi(s => s <= spot);
    const dx = estremi(s => s >= spot);
    if (profIllimitato) dx.max = Infinity;
    if (perdIllimitata) dx.min = -Infinity;

    // Picchi: tratti (anche di un solo punto) più alti di entrambi i vicini e
    // stretti; poi rifinitura fine attorno al punto più alto
    const tratti = [];
    S.forEach((s, i) => {
      if (!isFinite(P[i])) return;
      const ult = tratti[tratti.length - 1];
      if (ult && Math.abs(P[i] - ult.v) <= tol) ult.fine = i;
      else tratti.push({ inizio: i, fine: i, v: P[i] });
    });
    const picchi = [];
    for (let k = 1; k < tratti.length - 1; k++) {
      const a = tratti[k - 1], b = tratti[k], c = tratti[k + 1];
      if (!(b.v > a.v + tol && b.v > c.v + tol)) continue;
      if (S[b.fine] - S[b.inizio] > spot * 0.002) continue;       // tratto piatto, non punta
      const lo = S[Math.max(0, b.inizio - 1)], hi = S[Math.min(S.length - 1, b.fine + 1)];
      let sBest = S[b.inizio], vBest = b.v;
      for (let j = 0; j <= 60; j++) {
        const s = lo + (hi - lo) * j / 60, v = pnl(s);
        if (isFinite(v) && v > vBest) { vBest = v; sBest = s; }
      }
      picchi.push({ S: sBest, pnl: vBest });
    }

    return {
      sx: { maxProfitto: sx.max, maxPerdita: sx.min },
      dx: { maxProfitto: dx.max, maxPerdita: dx.min },
      maxProfitto: Math.max(sx.max, dx.max),
      maxPerdita: Math.min(sx.min, dx.min),
      picchi
    };
  }

  function findBreakevensRobust(scheda, spot, minS, maxS, rc) {
    let lo = Math.max(0.01, Math.min(minS, spot * 0.55));
    let hi = Math.max(maxS, spot * 1.45);
    if (!(hi > lo)) return [];
    let bes = [];
    for (let iter = 0; iter < 6; iter++) {
      const pts = buildPayoffPointsDense(scheda, lo, hi, rc);
      bes = findBreakevens(pts);
      const p0 = pts[0], p1 = pts[1], pN = pts[pts.length - 1], pN1 = pts[pts.length - 2];
      let expLo = false, expHi = false, newLo = lo, newHi = hi;
      if (p0 && p1 && isFinite(p0.pnlExpiry) && isFinite(p1.pnlExpiry) && p1.S > p0.S) {
        const m = (p1.pnlExpiry - p0.pnlExpiry) / (p1.S - p0.S);
        if (Math.abs(m) > 1e-12) {
          const z = p0.S - p0.pnlExpiry / m;
          if (z < lo && z > 0) { expLo = true; newLo = Math.max(0.01, z * 0.98); }
        }
      }
      if (pN && pN1 && isFinite(pN.pnlExpiry) && isFinite(pN1.pnlExpiry) && pN.S > pN1.S) {
        const m = (pN.pnlExpiry - pN1.pnlExpiry) / (pN.S - pN1.S);
        if (Math.abs(m) > 1e-12) {
          const z = pN.S - pN.pnlExpiry / m;
          if (z > hi && isFinite(z) && z < hi * 50) { expHi = true; newHi = z * 1.02; }
        }
      }
      if (!expLo && !expHi) break;
      lo = newLo; hi = newHi;
    }
    bes = bes.filter(b => isFinite(b) && b > 0).sort((a, b) => a - b);
    const out = [];
    bes.forEach(b => {
      const ref = spot > 0 ? spot : (Math.abs(b) || 1);
      if (!out.length || Math.abs(b - out[out.length - 1]) > ref * 0.001) out.push(b);
    });
    return out;
  }

  // Richiesta 1 — Distanza del breakeven dallo spot in deviazioni standard.
  // Stesso criterio delle bande σ del grafico: Vol ATM e orizzonte della
  // prima scadenza opzioni attive (o 30 giorni se ci sono solo futures).
  function beSigmaDistance(v, spot) {
    if (v == null || !isFinite(v) || !(spot > 0)) return null;
    const volBase = parseFloat(el('volAtm') && el('volAtm').value) || 0;
    // Dati con lo scenario: + variazione VI ATM, come la POP
    const volPct = (scenarioWhatIf && volBase > 0) ? Math.max(0.01, volBase + (scenarioWhatIf.dvAtm || 0)) : volBase;
    const vol = volPct / 100;
    if (!(vol > 0)) return null;
    let T = nearestOptionYears(schedaAttiva());
    if (T === null) T = 30 / 365.25;
    if (!(T > 0)) return null;
    const s1 = spot * vol * Math.sqrt(T);
    if (!(s1 > 0)) return null;
    return (v - spot) / s1;
  }

  function updateBreakevenLabels(bes, spot) {
    const beInfEl = el('beInf');
    const beSupEl = el('beSup');
    const beInfPtsEl = el('beInfDist');
    const beSupPtsEl = el('beSupDist');
    const beInfPctEl = el('beInfPct');
    const beSupPctEl = el('beSupPct');
    const beInfSigEl = el('beInfSigma');
    const beSupSigEl = el('beSupSigma');
    if (!beInfEl || !beSupEl) return;

    const fmtNum = (v) => v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

    // Valore del breakeven (prezzo assoluto)
    const fmtVal = (v) => (v == null || !isFinite(v)) ? '—' : fmtNum(v);

    // Distanza dallo spot in punti (con segno)
    const fmtPts = (v) => {
      if (v == null || !isFinite(v) || !(spot > 0)) return '—';
      const dist = v - spot;
      const sign = dist >= 0 ? '+' : '−';
      return `${sign}${fmtNum(Math.abs(dist))} pt`;
    };

    // Distanza dallo spot in percentuale (con segno)
    const fmtPct = (v) => {
      if (v == null || !isFinite(v) || !(spot > 0)) return '—';
      const pct = ((v - spot) / spot) * 100;
      const sign = pct >= 0 ? '+' : '−';
      return `${sign}${fmtNum(Math.abs(pct))}%`;
    };

    // Richiesta 1 — Distanza dallo spot in deviazioni standard (con segno)
    const fmtSigma = (v) => {
      const sig = beSigmaDistance(v, spot);
      if (sig === null || !isFinite(sig)) return '—';
      const sign = sig >= 0 ? '+' : '−';
      return `${sign}${Math.abs(sig).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}σ`;
    };

    const setBlock = (valEl, ptsEl, pctEl, sigEl, v) => {
      valEl.textContent = fmtVal(v);
      const tabEl = el(valEl.id + 'Tab'); // prezzo ripetuto nella tabella del riquadro Breakeven
      if (tabEl) tabEl.textContent = fmtVal(v);
      if (ptsEl) ptsEl.textContent = fmtPts(v);
      if (pctEl) pctEl.textContent = fmtPct(v);
      if (sigEl) sigEl.textContent = fmtSigma(v);
    };

    if (!bes.length || !(spot > 0)) {
      setBlock(beInfEl, beInfPtsEl, beInfPctEl, beInfSigEl, null);
      setBlock(beSupEl, beSupPtsEl, beSupPctEl, beSupSigEl, null);
      return;
    }

    const sorted = [...bes].filter(Number.isFinite).sort((a, b) => a - b);

    let inf = null, sup = null;
    if (sorted.length === 1) {
      if (sorted[0] < spot) inf = sorted[0];
      else sup = sorted[0];
    } else {
      inf = sorted[0];
      sup = sorted[sorted.length - 1];
    }

    setBlock(beInfEl, beInfPtsEl, beInfPctEl, beInfSigEl, inf);
    setBlock(beSupEl, beSupPtsEl, beSupPctEl, beSupSigEl, sup);
  }

  // Riepilogo: riquadri «Greche allo spot», «Scenario a scadenza» e mappa dei BE
  function aggiornaRiquadriRiepilogo(scheda, rc, spot, bes) {
    const set = (id, txt, segno) => {
      const e = el(id);
      if (!e) return;
      e.textContent = txt;
      e.classList.remove('pos', 'neg');
      if (segno > 0) e.classList.add('pos');
      else if (segno < 0) e.classList.add('neg');
    };
    const conSegno = (v, dig) => !isFinite(v) ? '—'
      : (v > 0 ? '+' : (v < 0 ? '−' : '')) + Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: dig, maximumFractionDigits: dig });
    const mappa = el('rgMappa');
    const nota = el('rgBeNota');

    if (!(spot > 0)) {
      ['rgDelta', 'rgDeltaL', 'rgGamma', 'rgGammaL', 'rgVega', 'rgVegaL', 'rgTheta', 'rgThetaL',
       'rgVanna', 'rgCharm', 'rgSpot', 'rgVol', 'rgDte', 'rgMov', 'rgPnlGiu', 'rgPnlSu',
       'rgMaxProfSx', 'rgMaxProfDx', 'rgMaxPerdSx', 'rgMaxPerdDx', 'rgPicchi'].forEach(id => set(id, '—', 0));
      if (mappa) mappa.innerHTML = '';
      if (nota) nota.textContent = 'distanze dallo spot';
      return;
    }
    if (nota) nota.textContent = 'distanze dallo spot ' + formatPrezzo(spot);

    // Greche allo spot (delta come nella colonna Valore)
    const g = grecheTotaliAt(scheda, spot, rc);
    const delta = deltaNettoTotale(scheda, rc);
    set('rgDelta', conSegno(delta, 4), delta);
    const sens = deltaSensibilitaPerPunto(delta, spot);
    set('rgDeltaL', sens ? sens.replace(/[()]/g, '') : '—', sens ? delta : 0);
    set('rgGamma', conSegno(g.gamma, 4), g.gamma);
    // Di quanto cambia il delta per ogni punto (o frazione di punto)
    const passo = passoPunto(spot);
    set('rgGammaL', isFinite(g.gamma) ? 'delta ' + conSegno(g.gamma * passo, 4) + ' ' + testoPasso(passo) : '—', g.gamma);
    set('rgVega', conSegno(g.vega, 4), g.vega);
    set('rgVegaL', conSegno(g.vegaUsd, 2) + ' per +1 punto vol', 0);
    set('rgTheta', conSegno(g.theta, 4), g.theta);
    set('rgThetaL', conSegno(g.thetaUsd, 2) + ' al giorno', 0);
    set('rgVanna', conSegno(g.vanna, 4), g.vanna);
    set('rgCharm', conSegno(g.charm, 4), g.charm);

    // Scenario: dati da cui nascono BE e σ
    set('rgSpot', formatPrezzo(spot), 0);
    const volBaseR = parseFloat(el('volAtm') && el('volAtm').value) || 0;
    // Con lo scenario: la Vol ATM usata (casella + variazione VI ATM)
    const volPct = (scenarioWhatIf && volBaseR > 0) ? Math.max(0.01, volBaseR + (scenarioWhatIf.dvAtm || 0)) : volBaseR;
    set('rgVol', volPct > 0 ? volPct.toLocaleString('en-US', { maximumFractionDigits: 2 }) + '%' : '—', 0);
    const T = nearestOptionYears(scheda);
    let dteTxt = '— (σ su 30 giorni)';
    if (T !== null) {
      const gg = T * 365;
      if (gg >= 1) dteTxt = gg.toLocaleString('en-US', { maximumFractionDigits: 1 }) + ' DTE';
      else {
        const min = Math.round(gg * 1440);
        dteTxt = '0 DTE · ' + Math.floor(min / 60) + 'h' + String(min % 60).padStart(2, '0');
      }
    }
    set('rgDte', dteTxt, 0);

    // Payoff a scadenza: max profitto / max perdita a sinistra e a destra, picchi
    const an = analisiPayoffScadenza(scheda, spot, rc);
    const eps = 0.005;
    const txtProf = v => v === Infinity ? 'illimitato' : (!isFinite(v) ? '—' : (v > eps ? conSegno(v, 2) : 'nessuno'));
    const txtPerd = v => v === -Infinity ? 'illimitata' : (!isFinite(v) ? '—' : (v < -eps ? conSegno(v, 2) : 'nessuna'));
    if (an) {
      set('rgMaxProfSx', txtProf(an.sx.maxProfitto), an.sx.maxProfitto > eps ? 1 : 0);
      set('rgMaxProfDx', txtProf(an.dx.maxProfitto), an.dx.maxProfitto > eps ? 1 : 0);
      set('rgMaxPerdSx', txtPerd(an.sx.maxPerdita), an.sx.maxPerdita < -eps ? -1 : 0);
      set('rgMaxPerdDx', txtPerd(an.dx.maxPerdita), an.dx.maxPerdita < -eps ? -1 : 0);
      set('rgPicchi', an.picchi.length
        ? an.picchi.slice(0, 4).map(p => formatPrezzo(p.S) + ' → ' + conSegno(p.pnl, 2)).join(' · ')
        : 'nessuno', 0);
    } else {
      ['rgMaxProfSx', 'rgMaxProfDx', 'rgMaxPerdSx', 'rgMaxPerdDx', 'rgPicchi'].forEach(id => set(id, '—', 0));
    }

    const sb = sigmaBandsAt(spot, rc);
    const mov = el('rgMov');
    if (!sb) {
      set('rgMov', '—', 0); set('rgPnlGiu', '—', 0); set('rgPnlSu', '—', 0);
      if (mappa) mappa.innerHTML = '';
      return;
    }
    if (mov) mov.innerHTML = '±' + formatPrezzo(sb.s1) + ' pt <span class="rg-sub">(' +
      formatPrezzo(sb.lo1) + ' – ' + formatPrezzo(sb.hi1) + ')</span>';
    const pGiu = pnlCombinatoAt(scheda, sb.lo1, 'expiry', rc);
    const pSu = pnlCombinatoAt(scheda, sb.hi1, 'expiry', rc);
    set('rgPnlGiu', isFinite(pGiu) ? (pGiu > 0 ? '+' : '') + formatEuro(pGiu) : '—', pGiu);
    set('rgPnlSu', isFinite(pSu) ? (pSu > 0 ? '+' : '') + formatEuro(pSu) : '—', pSu);

    // Mappa da −2σ a +2σ: fondo rosso = in perdita a scadenza, verde = in profitto,
    // parentesi gialla con tacche = fascia ±1σ; linee: spot (azzurra) e BE (verdi); legenda sotto
    if (!mappa) return;
    const lo = sb.lo2, hi = sb.hi2, w = hi - lo;
    if (!(w > 0)) { mappa.innerHTML = ''; return; }
    const pos = x => Math.max(0, Math.min(100, (x - lo) / w * 100));
    let html = '<div class="rm-track"></div>' +
      `<div class="rm-band" style="left:${pos(sb.lo1)}%;width:${pos(sb.hi1) - pos(sb.lo1)}%"></div>`;
    [sb.lo1, sb.hi1].forEach(x => { html += `<div class="rm-sigma" style="left:${pos(x)}%"></div>`; });
    const N = 160;
    let inizio = null;
    for (let i = 0; i <= N; i++) {
      const x = lo + w * i / N;
      const prof = pnlCombinatoAt(scheda, x, 'expiry', rc) > 0;
      if (prof && inizio === null) inizio = i;
      if ((!prof || i === N) && inizio !== null) {
        const fine = prof ? i : i - 1;
        if (fine > inizio) html += `<div class="rm-zona" style="left:${inizio / N * 100}%;width:${(fine - inizio) / N * 100}%"></div>`;
        inizio = null;
      }
    }
    const beIn = (bes || []).filter(b => isFinite(b) && b >= lo && b <= hi);
    const haSopra = beIn.some(b => b > spot), haSotto = beIn.some(b => b < spot);
    html += `<div class="rm-mark" style="left:${pos(spot)}%;background:var(--accent)"></div>`;
    beIn.forEach(b => { html += `<div class="rm-mark" style="left:${pos(b)}%;background:var(--green)"></div>`; });
    html += `<span class="rm-lab sx" style="left:0">−2σ<span class="rm-prezzo"> ${formatPrezzo(lo)}</span></span>`;
    html += `<span class="rm-lab dx" style="left:100%">+2σ<span class="rm-prezzo"> ${formatPrezzo(hi)}</span></span>`;
    html += `<span class="rm-lab rm-lab-sigma" style="left:${pos(sb.lo1)}%">−1σ<span class="rm-prezzo"> ${formatPrezzo(sb.lo1)}</span></span>`;
    html += `<span class="rm-lab rm-lab-sigma" style="left:${pos(sb.hi1)}%">+1σ<span class="rm-prezzo"> ${formatPrezzo(sb.hi1)}</span></span>`;
    const clsSpot = (haSopra && !haSotto) ? 'dx' : ((haSotto && !haSopra) ? 'sx' : '');
    const padSpot = clsSpot === 'dx' ? 'padding-right:6px;' : (clsSpot === 'sx' ? 'padding-left:6px;' : '');
    html += `<span class="rm-lab ${clsSpot}" style="left:${pos(spot)}%;${padSpot}color:var(--accent)">Spot ${formatPrezzo(spot)}</span>`;
    beIn.forEach(b => {
      const c = b > spot ? 'sx' : 'dx';
      const pad = c === 'sx' ? 'padding-left:6px;' : 'padding-right:6px;';
      html += `<span class="rm-lab ${c}" style="left:${pos(b)}%;${pad}top:-14px;color:var(--green)">BE ${formatPrezzo(b)}</span>`;
    });
    html += '<div class="rm-legenda">' +
      '<span><i class="rm-sw rm-sw-prof"></i>In profitto a scadenza</span>' +
      '<span><i class="rm-sw rm-sw-perd"></i>In perdita a scadenza</span>' +
      '<span><i class="rm-sw rm-sw-sigma"></i>Fascia ±1σ (≈68% di probabilità)</span>' +
      '<span><i class="rm-sw rm-sw-spot"></i>Spot</span>' +
      '<span><i class="rm-sw rm-sw-be"></i>Breakeven</span>' +
      '</div>';
    mappa.innerHTML = html;
  }

  function aggiornaTogglePrecedente() {
    const grp = el('ctrlGroupPrecedente');
    if (!grp) return;
    const hasPrec = !!schedaPrecedente();
    grp.style.display = hasPrec ? '' : 'none';
  }

  // Riepilogo in comparazione: PL NOW / SCADENZA / POP della precedente vs corrente
  function aggiornaHeaderComparazione(spot) {
    const box = el('cmpHeader');
    if (box) { box.style.display = 'none'; box.innerHTML = ''; }

    const elNow = el('pnlNowCmp');
    const elScad = el('pnlScadCmp');
    const elPop = el('popCmp');
    const nascondi = () => {
      [elNow, elScad, elPop].forEach(n => {
        if (n) { n.style.display = 'none'; n.innerHTML = ''; }
      });
    };

    const prec = schedaPrecedente();
    if (!prec || !(spot > 0)) { nascondi(); return; }

    const rcp = calcolaTutteLeColonne(prec);
    // Lo scenario vale solo per la scheda su cui è applicato: la precedente si
    // calcola sempre con i suoi dati reali (niente tempo, VI o prezzo dello scenario).
    // «vs <precedente>» = valori come appaiono sulla SUA scheda: al suo spot, con la sua
    // data e le sue vol. Con lo spot della scheda attiva il P&L sarebbe un ibrido
    // (prezzo di oggi, data e vol della precedente) che non compare da nessuna parte.
    const spotAttivo = (typeof spotSenzaScenario === 'number' && spotSenzaScenario > 0) ? spotSenzaScenario : spot;
    const spotPrec = parseFloat(prec.par && prec.par.spot);
    const spotP = spotPrec > 0 ? spotPrec : spotAttivo;
    const senzaScenario = fn => (window.conScenarioWhatIf ? window.conScenarioWhatIf(null, fn) : fn());
    const pnlNowP = senzaScenario(() => conParametriScheda(prec, () => pnlCombinatoAt(prec, spotP, 'now', rcp)));
    const pnlScadP = senzaScenario(() => conParametriScheda(prec, () => pnlCombinatoAt(prec, spotP, 'expiry', rcp)));

    const nomePrec = prec.nome || 'Precedente';

    // Valori correnti già scritti nel riepilogo da calcolaTutto / updatePOPLabel
    const parseEuroTxt = (txt) => {
      if (!txt || txt === '—') return NaN;
      // formatEuro usa separatore migliaia en-US (virgola) e punto decimale
      const n = parseFloat(String(txt).replace(/,/g, '').replace(/[^\d.-]/g, ''));
      return isFinite(n) ? n : NaN;
    };
    const pnlNowC = el('pnlNowTot') ? parseEuroTxt(el('pnlNowTot').textContent) : NaN;
    const pnlScadC = el('pnlScadenzaTot') ? parseEuroTxt(el('pnlScadenzaTot').textContent) : NaN;

    const fmtEuro = (v) => isFinite(v) ? formatEuro(v) : '—';
    const esc = (t) => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    // Etichetta «vs <scheda>» sopra, poi due caselle: valore precedente e Δ (corrente − precedente)
    const htmlCaselle = (prevTxt, prevCls, deltaTxt, deltaCls) =>
      `<span class="rg-cmp-nome">vs ${esc(nomePrec)}</span>` +
      `<span class="rg-cmp-caselle">` +
        `<span class="rg-cmp-box ${prevCls}" title="Valore della scheda precedente">${prevTxt}</span>` +
        `<span class="rg-cmp-box ${deltaCls}" title="Differenza: corrente − precedente">${deltaTxt}</span>` +
      `</span>`;
    const htmlPnl = (prev, cur) => {
      const ok = isFinite(cur) && isFinite(prev);
      const d = ok ? cur - prev : NaN;
      return htmlCaselle(fmtEuro(prev), classeSegno(prev),
        ok ? 'Δ ' + (Math.round(d * 100) > 0 ? '+' : '') + formatEuro(d) : 'Δ —', classeSegno(d));
    };

    if (elNow) {
      elNow.style.display = '';
      elNow.innerHTML = htmlPnl(pnlNowP, pnlNowC);
    }
    if (elScad) {
      elScad.style.display = '';
      elScad.innerHTML = htmlPnl(pnlScadP, pnlScadC);
    }

    // POP: totale in [0,1]
    let popC = NaN;
    const popTxt = el('popValue') ? el('popValue').textContent : '';
    if (popTxt && popTxt !== '—') {
      const n = parseFloat(popTxt.replace(/,/g, '').replace('%', '').trim());
      if (isFinite(n)) popC = n / 100;
    }
    let popPrev = (typeof prec.popUltima === 'number' && isFinite(prec.popUltima)) ? prec.popUltima : NaN;
    if (!isFinite(popPrev)) {
      // POP della precedente non ancora calcolata (si calcola quando la scheda è attiva,
      // es. strategia appena riaperta): si calcola qui con i suoi dati e il suo spot
      const inpBack = el('volAtmBack');
      const vb = prec.volAtmBack;
      const ripBack = (inpBack && vb !== undefined && vb !== null && vb !== '') ? valoreTemporaneo(inpBack, vb) : null;
      try {
        const p = senzaScenario(() => conParametriScheda(prec, () => {
          const sc = scanRangeForBE(spotP);
          const bes = findBreakevensRobust(prec, spotP, sc.minS, sc.maxS, rcp);
          return calcolaPOP(prec, spotP, bes, rcp, sc.minS, sc.maxS);
        }));
        if (p && isFinite(p.total)) { popPrev = p.total; prec.popUltima = p.total; }
      } finally {
        if (ripBack) ripBack();
      }
    }
    const fmtPop = (v) => isFinite(v)
      ? (v * 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + '%'
      : '—';
    let deltaPopTxt = 'Δ —', deltaPopCls = 'muted';
    if (isFinite(popC) && isFinite(popPrev)) {
      const dPts = (popC - popPrev) * 100; // punti percentuali
      deltaPopCls = classeSegno(dPts);
      const sign = Math.round(dPts * 100) > 0 ? '+' : '';
      deltaPopTxt = `Δ ${sign}${dPts.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} pt`;
    }
    if (elPop) {
      elPop.style.display = '';
      elPop.innerHTML = htmlCaselle(fmtPop(popPrev), isFinite(popPrev) ? 'pop' : 'muted', deltaPopTxt, deltaPopCls);
    }
  }

  function redrawChartFromView() {
    // Etichette Corrente/Precedente attenuate se la visione è tutta spenta
    // (serve anche quando lo Scenario spegne da solo le curve della comparazione)
    if (typeof window.aggiornaEtichetteVisioni === 'function') window.aggiornaEtichetteVisioni();
    const { xMin, xMax, lastSpot, breakevens } = chartView;
    if (!(lastSpot > 0) || xMin == null || xMax == null) return;
    const showExpiryC = el('showExpiryCorrente')   ? el('showExpiryCorrente').checked   : true;
    const showNowC    = el('showNowCorrente')      ? el('showNowCorrente').checked      : true;
    const showExpiryP = el('showExpiryPrecedente') ? el('showExpiryPrecedente').checked : true;
    const showNowP    = el('showNowPrecedente')    ? el('showNowPrecedente').checked    : true;
    const curveSets = buildCurveSets(xMin, xMax);
    // ← MODIFICATO: rimossa la coda ", stato.attiva"
    drawPayoffChart(
      curveSets, lastSpot,
      { showExpiryC, showNowC, showExpiryP, showNowP },
      breakevens || [], chartView.sigma
    );
  }

  function resetChartZoom() {
    fitChartToStructure();
  }

  function _firmaScheda(scheda) {
    const parts = [`sa:${scheda.soloAperte ? 1 : 0}`, `pmc:${JSON.stringify(scheda.pmcOverride || {})}`];
    COLONNE_FUT.forEach(col => {
      const res = calcolaColonna(scheda, col);
      parts.push(`${res.tipo}:${res.qtaNetta}:${res.mediaPulita || 0}:${res.pnlRealizzato || 0}`);
      (scheda[col] || []).forEach(m => {
        parts.push(`${m.attivo !== false ? 1 : 0}:${m.direzione}:${m.quantita}:${m.prezzoPulito}:${m.stato || 'APERTA'}:${m.chQta || 0}:${m.chPxQ || 0}:${m.chFee || 0}:${m.chCosto || ''}`);
      });
    });
    (scheda.opzioni || []).forEach(o => {
      parts.push(`${o.attivo !== false ? 1 : 0}:${o.pos}:${o.tipo}:${o.qta}:${o.strike}:${o.premio}:${o.stato}:${o.vol}:${o.scadenza}:${o.rlzd}:${o.strumento || 'MES'}:${o.lato || 'FRONT'}`);
    });
    return parts.join('|');
  }

  function structureSignature() {
    const parts = [`${stato.schede.length}:${stato.attiva}`];
    parts.push('M:' + mondoAttivo());
    parts.push('C:' + _firmaScheda(schedaAttiva()));
    const prec = schedaPrecedente();
    if (prec) parts.push('P:' + _firmaScheda(prec));
    parts.push(`cash:${(typeof stato.cash === 'number') ? stato.cash : 0}`);
    parts.push(`fee:${commissioniAttive() ? 1 : 0}`);
    // FIX BASIS: il basis modifica la curva → deve invalidare la firma così
    // il grafico si riadatta quando l'utente lo cambia (e per la scheda precedente).
    const att = schedaAttiva();
    parts.push(`basis:${(att && att.basis) || 0}`);
    if (prec) parts.push(`basisP:${prec.basis || 0}`);
    return parts.join('|');
  }

  function _firmaContesto() {
    // Cambia quando l'utente passa ad un'altra scheda, cambia sottostante o cambia mondo
    const scheda = schedaAttiva();
    const nomeScheda = scheda ? (scheda.nome || '') : '';
    const spotEl = el('prezzoSpot');
    const spot = spotEl ? (parseFloat(spotEl.value) || 0) : 0;
    return [
      stato.attiva,
      nomeScheda,
      mondoAttivo(),
      spot
    ].join('|');
  }

  function aggiornaPayoffPreview(scheda, rc) {
    const spot = parseFloat(el('prezzoSpot').value) || 0;
    // v27 — Delta netto spostato nel riepilogo (#deltaTot + #deltaSens),
    // rimosso il vecchio #payoffDeltaNetto dai controlli del grafico.
    const deltaEl = el('deltaTot');
    const deltaSensEl = el('deltaSens');
    aggiornaTogglePrecedente();

    if (!(spot > 0)) {
      if (deltaEl) deltaEl.textContent = '—';
      if (deltaSensEl) deltaSensEl.textContent = '';
      chartView.lastSpot = 0;
      chartView.breakevens = [];
      chartView._sig = null;
      chartView._sigContesto = null;
      chartView.hasPrecedente = false;
      updateBreakevenLabels([], 0);
      updatePOPLabel(null);
      updateToccoLabel(null);
      aggiornaHeaderComparazione(spot);
      aggiornaRiquadriRiepilogo(scheda, rc, spot, []);
      chartView.sigma = null;
      // ← MODIFICATO: rimossa la coda ", stato.attiva"
      drawPayoffChart([], spot, { showExpiryC: false, showNowC: false, showExpiryP: false, showNowP: false }, [], null);
      return;
    }

    const prec = schedaPrecedente();
    const rcPrec = prec ? calcolaTutteLeColonne(prec) : null;

    chartView.lastRc = rc;
    chartView.lastRcPrec = rcPrec;
    chartView.hasPrecedente = !!prec;
    chartView.lastSpot = spot;

    // Se cambia il contesto (scheda attiva, sottostante, mondo), sblocca il ri-centraggio
    const sigContesto = _firmaContesto();
    if (sigContesto !== chartView._sigContesto) {
      chartView._sigContesto = sigContesto;
      chartView.userMoved = false;
    }

    const scan = scanRangeForBE(spot);
    const scanMin = scan.minS, scanMax = scan.maxS;
    // Breakeven e POP reali: servono al grafico e alla comparazione tra schede
    chartView.breakevens = findBreakevensRobust(scheda, spot, scanMin, scanMax, rc);
    const popAttiva = calcolaPOP(scheda, spot, chartView.breakevens, rc, scanMin, scanMax);
    scheda.popUltima = (popAttiva && isFinite(popAttiva.total)) ? popAttiva.total : null;

    // Dati del riepilogo (delta, BE, POP, comparazione, riquadri): con uno scenario
    // acceso seguono le sue variazioni (spot spostato, tempo, volatilità)
    const conDati = (typeof window.conDatiScenario === 'function') ? window.conDatiScenario : (fn => fn());
    conDati(() => {
      const inScenario = !!(window.scenarioDatiAttivo && window.scenarioDatiAttivo());
      const spotD = parseFloat(el('prezzoSpot').value) || spot;
      const rcD = inScenario ? calcolaTutteLeColonne(scheda) : rc;
      let besD = chartView.breakevens, popD = popAttiva;
      if (inScenario) {
        const scanD = scanRangeForBE(spotD);
        besD = findBreakevensRobust(scheda, spotD, scanD.minS, scanD.maxS, rcD);
        popD = calcolaPOP(scheda, spotD, besD, rcD, scanD.minS, scanD.maxS);
      }
      const delta = deltaNettoTotale(scheda, rcD);
      if (deltaEl) {
        deltaEl.textContent = formatGreek(delta, 4);
        deltaEl.style.color = delta >= 0 ? 'var(--green)' : 'var(--red)';
      }
      if (deltaSensEl) {
        const sensTxt = deltaSensibilitaPerPunto(delta, spotD);
        deltaSensEl.textContent = sensTxt || '';
        deltaSensEl.style.color = delta >= 0 ? 'var(--green)' : 'var(--red)';
      }
      updateBreakevenLabels(besD, spotD);
      updatePOPLabel(popD);
      updateToccoLabel(calcolaTocco(scheda, spotD, besD, rcD));
      // Riepilogo comparazione: va chiamato dopo updatePOPLabel
      aggiornaHeaderComparazione(spotD);
      aggiornaRiquadriRiepilogo(scheda, rcD, spotD, besD);
    });

    const sig = structureSignature();
    const structureChanged = sig !== chartView._sig;
    chartView._sig = sig;

    if (chartView.xMin == null || (structureChanged && !chartView.userMoved)) {
      const centered = centeredChartRange(spot, chartView.breakevens, strikeDaInquadrare());
      chartView.xMin = centered.minS;
      chartView.xMax = centered.maxS;
      chartView.baseMin = centered.minS;
      chartView.baseMax = centered.maxS;
    }

    const showExpiryC = el('showExpiryCorrente')   ? el('showExpiryCorrente').checked   : true;
    const showNowC    = el('showNowCorrente')      ? el('showNowCorrente').checked      : true;
    const showExpiryP = el('showExpiryPrecedente') ? el('showExpiryPrecedente').checked : true;
    const showNowP    = el('showNowPrecedente')    ? el('showNowPrecedente').checked    : true;

    chartView.sigma = sigmaBandsAt(spot, rc);
    const curveSets = buildCurveSets(chartView.xMin, chartView.xMax);
    // ← MODIFICATO: rimossa la coda ", stato.attiva"
    drawPayoffChart(
      curveSets, spot,
      { showExpiryC, showNowC, showExpiryP, showNowP },
      chartView.breakevens, chartView.sigma
    );
  }

  function _visibilitaCurve(flags, hasPrecedente) {
    return {
      corrente:   { expiry: !!flags.showExpiryC, now: !!flags.showNowC },
      precedente: { expiry: hasPrecedente && !!flags.showExpiryP, now: hasPrecedente && !!flags.showNowP }
    };
  }

  // ← MODIFICATO: rimosso il parametro attivaIdx (non utilizzato nel corpo)
  function drawPayoffChart(curveSets, spot, flags, breakevens, sigma) {
    const svg = el('payoffChart');
    if (!svg) return;
    breakevens = breakevens || [];
    curveSets = curveSets || [];
    flags = flags || { showExpiryC: true, showNowC: true, showExpiryP: true, showNowP: true };

    // Su schermi stretti (mobile) l'area di disegno usa le dimensioni reali del grafico:
    // con il viewBox fisso 920×570 i testi diventavano di 3-4 px.
    const box = svg.getBoundingClientRect();
    const stretto = box.width > 0 && box.width < 700;
    // Su desktop l'altezza la decide il CSS (limite sulla finestra): il disegno segue il riquadro.
    // Scala di base = larghezza su 920 unità, ridotta se il riquadro è basso, così restano
    // almeno 250 unità in altezza (ci sta il tooltip anche con tutte le greche).
    const adatta = !stretto && box.height > 0 &&
      getComputedStyle(svg).getPropertyValue('--altezza-adattiva').trim() === '1';
    const scala = adatta ? Math.min(box.width / 920, box.height / 250) : 1;
    const W = stretto ? Math.round(box.width) : (adatta ? Math.round(box.width / scala) : 920);
    const H = stretto ? Math.round(box.height > 0 ? box.height : 400)
      : (adatta ? Math.round(box.height / scala) : 570);
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    const padL = stretto ? 40 : 58, padR = stretto ? 8 : 18, padT = 28, padB = 32;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    const corrente = curveSets.find(cs => cs.ruolo === 'corrente') || curveSets[curveSets.length - 1] || null;
    const precedente = curveSets.find(cs => cs.ruolo === 'precedente') || null;

    const pts = corrente ? corrente.pts : [];
    if (!pts.length) {
      chartGeom = null;
      svg.innerHTML = `<text x="${W/2}" y="${H/2}" fill="#8b93a7" font-size="13" text-anchor="middle">Inserisci una posizione per vedere il payoff</text>`;
      return;
    }

    const hasPrec = !!precedente;
    const vis = _visibilitaCurve(flags, hasPrec);

    const xs = pts.map(p => p.S);
    let ys = [];
    if (vis.corrente.expiry) ys = ys.concat(corrente.pts.map(p => p.pnlExpiry));
    if (vis.corrente.now)    ys = ys.concat(corrente.pts.map(p => p.pnlNow));
    if (precedente) {
      if (vis.precedente.expiry) ys = ys.concat(precedente.pts.map(p => p.pnlExpiry));
      if (vis.precedente.now)    ys = ys.concat(precedente.pts.map(p => p.pnlNow));
    }
    const payoffVisibile = ys.length > 0;
    if (!ys.length) ys = [0];

    // Greche di posizione (scheda corrente, Now) calcolate una volta sola:
    // servono per l'asse (payoff nascosto), per le curve e per il tooltip.
    const grecheAttive = GRECHE_GRAFICO.filter(g => el(g.chk) && el(g.chk).checked);
    // La POP ha un calcolo suo: si aggiunge ai valori delle greche solo se accesa
    const conPop = grecheAttive.some(g => g.key === 'pop');
    const conGreche = grecheAttive.some(g => g.key !== 'pop');
    // partenza = prezzo da cui parte la distribuzione della POP (spot o prezzo dello scenario)
    const valoriAt = (S, greche, pop, partenza) => {
      const v = greche ? grecheTotaliAt(corrente.scheda, S, corrente.rc) : {};
      if (pop) v.pop = probSopraAt(corrente.scheda, S, partenza, corrente.rc);
      return v;
    };
    const gtot = (grecheAttive.length && corrente.scheda && corrente.rc)
      ? pts.map(p => valoriAt(p.S, conGreche, conPop, spot)) : null;
    // Payoff nascosto + una sola greca accesa: l'asse Y diventa quello reale della greca.
    // Payoff visibile (o più greche insieme): ogni greca ha una scala propria a tutta altezza.
    // Scenari what-if accesi (solo scheda corrente): P&L Now e greche ricalcolati con
    // vol e tempo spostati (what-if.js); POP dello scenario per il tooltip.
    // La P&L Now dello scenario segue il pulsante «Now (teorico)»: spento il Now
    // originale, sparisce anche quella (le greche seguono i propri pulsanti).
    const pnlScenari = !!vis.corrente.now;
    const scenari = (typeof window.whatIfAttivi === 'function' && corrente.scheda && corrente.rc)
      ? window.whatIfAttivi().map(sc => window.conScenarioWhatIf(sc, () => {
          // Curve proprie solo se cambiano davvero: VI (strike) o tempo. VI ATM e prezzo
          // non spostano la P&L Now: cambiano il POP (e il prezzo ha il suo segno sul grafico).
          const curva = !!(sc.dvStrike || sc.giorni > 0);
          let sPrezzo = null;
          if (sc.dPrezzo) {
            // Nuovo prezzo: spot × (1 + %) + punti (anche con più scenari sommati)
            const s2 = window.spotScenarioDati ? window.spotScenarioDati(sc, spot) : spot;
            if (s2 > 0) sPrezzo = s2;
          }
          // Curva POP dello scenario (vol storica: le VI non la toccano): cambia con lo
          // scostamento temporale, con il movimento di prezzo (la S parte dal nuovo prezzo)
          // e con la variazione della vol storica (voce «Volatilità storica»)
          const curvaPop = conPop && !!(sc.giorni > 0 || sPrezzo || sc.dvStorica);
          // POP dello scenario: con tempo o VI cambiano anche i breakeven (es. calendar),
          // ricalcolati come nel riepilogo
          let besSc = breakevens;
          if (curva) {
            const scanSc = scanRangeForBE(sPrezzo || spot);
            besSc = findBreakevensRobust(corrente.scheda, sPrezzo || spot, scanSc.minS, scanSc.maxS, corrente.rc);
          }
          const popSc = calcolaPOP(corrente.scheda, sPrezzo || spot, besSc, corrente.rc);
          return {
            nome: sc.nome, dash: sc.dash, sPrezzo,
            pnl: (curva && pnlScenari) ? pts.map(p => pnlCombinatoAt(corrente.scheda, p.S, 'now', corrente.rc)) : null,
            pnlPrezzo: (sPrezzo && pnlScenari) ? pnlCombinatoAt(corrente.scheda, sPrezzo, 'now', corrente.rc) : null,
            greche: ((curva && conGreche) || curvaPop)
              ? pts.map(p => valoriAt(p.S, curva && conGreche, curvaPop, sPrezzo || spot)) : null,
            pop: (popSc && isFinite(popSc.total)) ? popSc.total : null
          };
        }))
      : [];
    // POP attuale, per confronto con quello degli scenari (legenda)
    const popAttuale = scenari.length ? (() => {
      const p0 = calcolaPOP(corrente.scheda, spot, breakevens, corrente.rc);
      return (p0 && isFinite(p0.total)) ? p0.total : null;
    })() : null;
    if (pnlScenari) scenari.forEach(sc => { if (sc.pnl) ys = ys.concat(sc.pnl.filter(v => isFinite(v))); });

    const grecaSolaReale = !!gtot && !payoffVisibile && grecheAttive.length === 1;
    const asseYNascosto = !!gtot && !payoffVisibile && grecheAttive.length > 1;
    // POP da sola (payoff nascosto): asse Y reale in percentuale, da 0% a 100%
    const popSolaReale = grecaSolaReale && grecheAttive[0].key === 'pop';
    if (grecaSolaReale) {
      const k = grecheAttive[0].key;
      ys = gtot.map(g => g[k]).filter(v => isFinite(v));
      scenari.forEach(sc => { if (sc.greche) ys = ys.concat(sc.greche.map(g => g[k]).filter(v => isFinite(v))); });
    }
    if (!ys.length) ys = [0];

    const xMin = Math.min(...xs), xMax = Math.max(...xs);
    let yMin = Math.min(0, ...ys), yMax = Math.max(0, ...ys);
    const yPad = (yMax - yMin) * 0.10 || (grecaSolaReale ? 1 : 10);
    yMin -= yPad; yMax += yPad;
    if (!grecaSolaReale && yMax - yMin < 20) { yMin = -10; yMax = 10; }
    if (popSolaReale) { yMin = -4; yMax = 104; }

    const xPix = x => padL + ((x - xMin) / (xMax - xMin || 1)) * plotW;
    const yPix = y => padT + (1 - (y - yMin) / (yMax - yMin || 1)) * plotH;

    const pathFrom = (ptsArr, key) =>
      ptsArr.map((p, i) => `${i === 0 ? 'M' : 'L'} ${xPix(p.S).toFixed(1)} ${yPix(p[key]).toFixed(1)}`).join(' ');

    let svgContent = '';

    // Quadrettatura su numeri tondi: linee principali (con valore) e, a metà, sottogriglia leggera.
    // maxRighe = numero massimo indicativo di intervalli principali sull'asse.
    const griglia = (min, max, maxRighe) => {
      const grezzo = (max - min) / maxRighe || 1;
      const base = Math.pow(10, Math.floor(Math.log10(grezzo)));
      const passo = [1, 2, 2.5, 5, 10].map(m => m * base).find(v => v >= grezzo * 0.999999);
      let dec = 0; // decimali necessari per scrivere il passo (es. 0.25 → 2)
      while (dec < 8 && Math.abs(passo * 10 ** dec - Math.round(passo * 10 ** dec)) > 1e-6) dec++;
      const mezzo = passo / 2;
      const linee = [];
      for (let k = Math.ceil(min / mezzo); k * mezzo <= max; k++) {
        linee.push({ v: k * mezzo, principale: k % 2 === 0, dec });
      }
      return linee;
    };
    const stileGriglia = principale => 'stroke="#2a2f3a" ' + (principale ? 'stroke-dasharray="3,3"' : 'stroke-opacity="0.45"');

    griglia(yMin, yMax, 8).forEach(({ v, principale, dec }) => {
      const py = yPix(v);
      svgContent += `<line x1="${padL}" y1="${py}" x2="${W - padR}" y2="${py}" ${stileGriglia(principale)}/>`;
      if (!principale || asseYNascosto) return;
      // Su mobile scala compatta (es. -4.5k) per lasciare più spazio al grafico
      const yTxt = (stretto && Math.abs(v) >= 1000)
        ? (v / 1000).toLocaleString('en-US', { maximumFractionDigits: 3 }) + 'k'
        : v.toFixed(dec) + (popSolaReale ? '%' : '');
      svgContent += `<text x="${padL - (stretto ? 4 : 6)}" y="${py + 3}" fill="#8b93a7" font-size="10" text-anchor="end">${yTxt}</text>`;
    });

    // Su mobile meno etichette per non sovrapporle
    griglia(xMin, xMax, stretto ? 6 : 12).forEach(({ v, principale, dec }) => {
      const px = xPix(v);
      svgContent += `<line x1="${px}" y1="${padT}" x2="${px}" y2="${H - padB}" ${stileGriglia(principale)}/>`;
      if (!principale) return;
      // Vicino ai bordi l'etichetta si allinea verso l'interno per non essere tagliata
      const anc = px < padL + 14 ? 'start' : (px > W - padR - 14 ? 'end' : 'middle');
      svgContent += `<text x="${px}" y="${H - padB + 16}" fill="#8b93a7" font-size="10" text-anchor="${anc}">${v.toFixed(dec)}</text>`;
    });

    const nSDsel = el('nSD');
    const nSD = nSDsel ? Math.max(1, Math.min(10, parseInt(nSDsel.value) || 2)) : 2;
    const nascondiSigma = !!(el('showSigma') && el('showSigma').checked);
    if (sigma && !nascondiSigma && sigma.s1 > 0) {
      for (let k = 1; k <= nSD; k++) {
        const op = Math.max(0.15, 0.9 - (k - 1) * 0.08).toFixed(2);
        [[spot - k * sigma.s1, '\u2212' + k + '\u03c3'], [spot + k * sigma.s1, '+' + k + '\u03c3']].forEach(pair => {
          const v = pair[0], txt = pair[1];
          if (v < xMin || v > xMax) return;
          const tx = xPix(v);
                   svgContent += `<line x1="${tx}" y1="${padT}" x2="${tx}" y2="${H - padB}" stroke="#2ecc71" stroke-width="1.2" stroke-dasharray="4,3" stroke-opacity="${op}"/>`;
          svgContent += `<text x="${tx}" y="${padT - 8}" fill="#2ecc71" fill-opacity="${op}" font-size="9" text-anchor="middle">${txt}</text>`;
        });
      }
    }

    const zeroY = yPix(0);
    svgContent += `<line x1="${padL}" y1="${zeroY}" x2="${W - padR}" y2="${zeroY}" stroke="#8b93a7" stroke-width="1"/>`;

    if (vis.corrente.expiry) {
      const areaPath = `${pathFrom(corrente.pts, 'pnlExpiry')} L ${xPix(xMax)} ${zeroY} L ${xPix(xMin)} ${zeroY} Z`;
      const clipPosH = Math.max(0, zeroY - padT);
      const clipNegH = Math.max(0, H - padB - zeroY);
      svgContent += `
        <defs>
          <clipPath id="clipPos"><rect x="${padL}" y="${padT}" width="${plotW}" height="${clipPosH}"/></clipPath>
          <clipPath id="clipNeg"><rect x="${padL}" y="${zeroY}" width="${plotW}" height="${clipNegH}"/></clipPath>
        </defs>
        <path d="${areaPath}" fill="#2ecc71" fill-opacity="0.12" clip-path="url(#clipPos)" stroke="none"/>
        <path d="${areaPath}" fill="#e74c3c" fill-opacity="0.12" clip-path="url(#clipNeg)" stroke="none"/>
      `;
    }

    if (precedente) {
      if (vis.precedente.expiry) {
        svgContent += `<path d="${pathFrom(precedente.pts, 'pnlExpiry')}" fill="none" stroke="${precedente.colore}" stroke-width="1.4" stroke-dasharray="6,3" opacity="0.9"/>`;
      }
      if (vis.precedente.now) {
        svgContent += `<path d="${pathFrom(precedente.pts, 'pnlNow')}" fill="none" stroke="${precedente.colore}" stroke-width="1.1" stroke-dasharray="3,3" opacity="0.7"/>`;
      }
    }
    if (vis.corrente.expiry) {
      svgContent += `<path d="${pathFrom(corrente.pts, 'pnlExpiry')}" fill="none" stroke="${corrente.colore}" stroke-width="1.8"/>`;
    }
    if (vis.corrente.now) {
      // P&L Now della scheda corrente: SEMPRE linea continua (più sottile della scadenza).
      // Il tratteggio è riservato agli scenari what-if (stesso colore) e alla scheda precedente.
      svgContent += `<path d="${pathFrom(corrente.pts, 'pnlNow')}" fill="none" stroke="${corrente.colore}" stroke-width="1.2" opacity="0.85"/>`;
    }
    // Scenari what-if: P&L Now con vol e tempo spostati, stesso colore del P&L Now
    // originale, tratteggiato (il tipo di tratteggio distingue gli scenari tra loro)
    if (pnlScenari) scenari.forEach(sc => {
      if (!sc.pnl) return;
      const d = corrente.pts.map((p, i) =>
        `${i === 0 ? 'M' : 'L'} ${xPix(p.S).toFixed(1)} ${yPix(sc.pnl[i]).toFixed(1)}`).join(' ');
      svgContent += `<path d="${d}" fill="none" stroke="${corrente.colore}" stroke-width="1.4" stroke-dasharray="${sc.dash}" stroke-linecap="round" opacity="0.95"/>`;
    });
    // Greche di posizione (scheda corrente, Now): stesso riquadro del payoff.
    // Ogni greca ha una scala propria (solo grafica) a tutta altezza: minimo in basso,
    // massimo in alto, zero sempre compreso. Lo zero NON coincide con quello del P&L:
    // i due estremi sono scritti a destra, il valore esatto è nel tooltip.
    const grecheY = {}; // per ogni greca disegnata: valore → pixel
    if (gtot) {
      grecheAttive.forEach((gr, n) => {
        const vals = gtot.map(g => g[gr.key]);
        // Versioni what-if della greca: stessa scala della greca base
        // (uno scenario può avere solo la POP o solo le greche: si usa solo se ha questa curva)
        const valsSc = scenari.filter(sc => sc.greche && sc.greche.length && (gr.key in sc.greche[0]))
          .map(sc => ({ sc, v: sc.greche.map(g => g[gr.key]) }));
        const tutti = vals.concat(...valsSc.map(o => o.v)).filter(v => isFinite(v));
        const isPop = gr.key === 'pop';
        // POP senza vol storica (o senza scadenza): avviso al posto della curva
        if (isPop && !tutti.length) {
          const motivo = volStoricaGrafico() > 0 ? 'serve una scadenza' : 'inserisci la Vol. storica %';
          svgContent += `<text x="${W - padR - 4}" y="${padT + 14 + n * 12}" fill="${gr.colore}" font-size="10" font-weight="600" text-anchor="end">POP: ${motivo}</text>`;
          return;
        }
        // POP: scala fissa da 0% (in basso) a 100% (in alto), come le greche a tutta altezza
        const gMax = isPop ? 100 : Math.max(0, ...tutti), gMin = isPop ? 0 : Math.min(0, ...tutti);
        if (!(gMax > 0 || gMin < 0)) return; // greca nulla: niente da disegnare
        // Payoff nascosto e una sola greca: vale l'asse Y reale
        const gy = grecaSolaReale ? yPix : v => padT + plotH * (0.08 + 0.84 * (1 - (v - gMin) / (gMax - gMin)));
        grecheY[gr.key] = gy;
        const d = corrente.pts.map((p, i) =>
          `${i === 0 ? 'M' : 'L'} ${xPix(p.S).toFixed(1)} ${gy(vals[i]).toFixed(1)}`).join(' ');
        svgContent += `<path d="${d}" fill="none" stroke="${gr.colore}" stroke-width="1.6" stroke-linejoin="round" opacity="0.95"/>`;
        valsSc.forEach(o => {
          const dS = corrente.pts.map((p, i) =>
            `${i === 0 ? 'M' : 'L'} ${xPix(p.S).toFixed(1)} ${gy(o.v[i]).toFixed(1)}`).join(' ');
          // Greca dello scenario: stesso colore della greca, tratteggio dello scenario
          svgContent += `<path d="${dS}" fill="none" stroke="${gr.colore}" stroke-width="1.3" stroke-dasharray="${o.sc.dash}" stroke-linecap="round" opacity="0.9"/>`;
        });
        const scritta = (y, testo) => {
          svgContent += `<text x="${W - padR - 4}" y="${y}" fill="${gr.colore}" font-size="10" font-weight="600" text-anchor="end">${testo}</text>`;
        };
        if (grecaSolaReale) {
          scritta(Math.min(H - padB - 4, Math.max(padT + 10, gy(vals[vals.length - 1]) - 5)), gr.label);
        } else {
          // Estremi: con più greche le scritte si impilano per non sovrapporsi
          const num = v => isPop
            ? v.toFixed(0) + '%'
            : v.toLocaleString('en-US', { maximumSignificantDigits: 3 });
          scritta(gy(gMax) - 5 + n * 12, `${gr.label} ${num(gMax)}`);
          scritta(gy(gMin) - 5 - n * 12, `${gr.label} ${num(gMin)}`);
        }
      });
    }
    // Etichette di prezzo (Spot, BE): con decimali, non arrotondate all'intero.
    // Prezzi sotto 10 (es. natural gas 2.655): fino a 3 decimali; gli altri 2.
    const etichettaPrezzo = v => v.toLocaleString('en-US',
      { minimumFractionDigits: 2, maximumFractionDigits: Math.abs(v) < 10 ? 3 : 2 });
    const showBEFlag = el('showBE') ? el('showBE').checked : true;
    if (showBEFlag) breakevens.forEach((be) => {
      if (be < xMin || be > xMax) return;
      const bx = xPix(be);
      svgContent += `<line x1="${bx}" y1="${padT}" x2="${bx}" y2="${H - padB}" stroke="#f1c40f" stroke-width="1.4" stroke-dasharray="5,3" stroke-opacity="0.9"/>`;
      svgContent += `<text x="${bx + 3}" y="${H - padB - 6}" fill="#f1c40f" font-size="10" text-anchor="start">BE ${etichettaPrezzo(be)}</text>`;
    });

    if (spot >= xMin && spot <= xMax) {
      const sx = xPix(spot);
      svgContent += `<line x1="${sx}" y1="${padT}" x2="${sx}" y2="${H - padB}" stroke="#4f8cff" stroke-width="1.5" stroke-dasharray="4,3"/>`;
      svgContent += `<text x="${sx}" y="${padT - 8}" fill="#4f8cff" font-size="11" text-anchor="middle">Spot ${etichettaPrezzo(spot)}</text>`;
    }

    // Comparazione: linea del prezzo (spot) della scheda precedente, in ambra come la sua curva.
    // Compare solo se almeno una curva della precedente è accesa; l'etichetta sta dentro il
    // grafico (non sopra) per non sovrapporsi a quella dello Spot corrente.
    if (precedente && precedente.scheda && precedente.scheda.par && (vis.precedente.expiry || vis.precedente.now)) {
      const spotPrec = parseFloat(precedente.scheda.par.spot);
      if (isFinite(spotPrec) && spotPrec > 0 && spotPrec >= xMin && spotPrec <= xMax) {
        const spx = xPix(spotPrec);
        svgContent += `<line x1="${spx}" y1="${padT}" x2="${spx}" y2="${H - padB}" stroke="${precedente.colore}" stroke-width="1.5" stroke-dasharray="4,3" opacity="0.9"/>`;
        svgContent += `<text x="${spx + 3}" y="${padT + 12}" fill="${precedente.colore}" font-size="10" text-anchor="start">Spot prec. ${etichettaPrezzo(spotPrec)}</text>`;
      }
    }

    // Scenari con movimento di prezzo: linea sul nuovo prezzo (tratteggio dello scenario,
    // colore del P&L Now) e punto sulla P&L Now dello scenario con prezzo e valore.
    // Seguono il pulsante «Now (teorico)» come le curve degli scenari.
    if (pnlScenari) scenari.forEach(sc => {
      if (!sc.sPrezzo || !isFinite(sc.pnlPrezzo) || sc.sPrezzo < xMin || sc.sPrezzo > xMax) return;
      const px = xPix(sc.sPrezzo), py = Math.max(padT, Math.min(H - padB, yPix(sc.pnlPrezzo)));
      svgContent += `<line x1="${px.toFixed(1)}" y1="${padT}" x2="${px.toFixed(1)}" y2="${H - padB}" stroke="${corrente.colore}" stroke-width="1.2" stroke-dasharray="${sc.dash}" opacity="0.8"/>`;
      svgContent += `<circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="4" fill="#0d1117" stroke="${corrente.colore}" stroke-width="2"/>`;
      const aDestra = px < padL + plotW * 0.6;
      const segno = sc.pnlPrezzo >= 0 ? '+' : '';
      const testo = `${sc.nome} · ${formatPrezzo(sc.sPrezzo)} · P&amp;L ${segno}${sc.pnlPrezzo.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
      svgContent += `<text x="${(aDestra ? px + 7 : px - 7).toFixed(1)}" y="${(py - 9).toFixed(1)}" fill="${corrente.colore}" font-size="11" font-weight="600" text-anchor="${aDestra ? 'start' : 'end'}" stroke="#0d1117" stroke-width="3" paint-order="stroke">${testo}</text>`;
    });

    svgContent += `<rect x="${padL}" y="${padT}" width="${plotW}" height="${plotH}" fill="none" stroke="#2a2f3a"/>`;

    svgContent += `
      <g id="hoverLayer" style="pointer-events:none;">
        <line id="hoverLine" x1="0" y1="${padT}" x2="0" y2="${H - padB}" stroke="#7d8590" stroke-width="1" stroke-dasharray="3,3" style="display:none"/>
        <line id="hoverLineH" x1="${padL}" y1="0" x2="${W - padR}" y2="0" stroke="#7d8590" stroke-width="1" stroke-dasharray="3,3" style="display:none"/>
        <rect id="hoverYBox" x="1" y="0" width="${padL - 2}" height="16" rx="3" fill="#0f1115" stroke="#7d8590" stroke-width="1" style="display:none"/>
        <text id="hoverYText" x="${padL - (stretto ? 4 : 6)}" y="0" fill="#e6e8ee" font-size="10" text-anchor="end" style="display:none"></text>
        <circle id="hoverDotCorrente" cx="0" cy="0" r="4" fill="${corrente.colore}" stroke="#0c0e12" stroke-width="1.5" style="display:none"/>
        <circle id="hoverDotPrecedente" cx="0" cy="0" r="4" fill="${precedente ? precedente.colore : '#fb923c'}" stroke="#0c0e12" stroke-width="1.5" style="display:none"/>
        <rect id="hoverBox" x="0" y="0" width="200" height="72" rx="5" fill="#0f1115" stroke="#2a2f3a" stroke-width="1" style="display:none"/>
        <circle id="hoverPallinoC" cx="0" cy="0" r="4" fill="${corrente.colore}" style="display:none"/>
        <circle id="hoverPallinoP" cx="0" cy="0" r="4" fill="none" stroke="${precedente ? precedente.colore : '#fb923c'}" stroke-width="1.5" style="display:none"/>
        <text id="hoverTextPrezzo" x="0" y="0" fill="#a8b0c0" font-size="11" font-family="Segoe UI, Roboto, sans-serif" style="display:none"></text>
        <text id="hoverTextCorrente" x="0" y="0" fill="#e6e8ee" font-size="11" font-family="Segoe UI, Roboto, sans-serif" style="display:none"></text>
        <text id="hoverTextPrecedente" x="0" y="0" fill="#e6e8ee" font-size="11" font-family="Segoe UI, Roboto, sans-serif" style="display:none"></text>
      </g>
    `;

    svg.innerHTML = svgContent;

    chartGeom = {
      W, H, padL, padR, padT, padB, plotW, plotH,
      xMin, xMax, yMin, yMax, xPix, yPix,
      ptsCorrente: corrente.pts,
      ptsPrecedente: precedente ? precedente.pts : null,
      nomeCorrente: corrente.nome,
      nomePrecedente: precedente ? precedente.nome : null,
      vis,
      activeColor: corrente.colore,
      colorePrecedente: precedente ? precedente.colore : '#fb923c',
      // Valore scritto sull'asse accanto alla linea orizzontale (null = asse senza valori)
      etichettaY: asseYNascosto ? null : v => {
        if (popSolaReale) return v.toFixed(1) + '%';
        if (grecaSolaReale) return v.toLocaleString('en-US', { maximumSignificantDigits: 3 });
        return (stretto && Math.abs(v) >= 1000) ? (v / 1000).toFixed(2) + 'k' : String(Math.round(v));
      },
      greche: gtot ? { attive: grecheAttive.filter(g => grecheY[g.key]), valori: gtot, y: grecheY } : null,
      scenari,
      payoffVisibile
    };

    // Legenda degli scenari accesi: tratteggio dello scenario (colori: quelli del P&L Now
    // e delle greche) e POP dello scenario, che non dipende dal cursore (accanto il POP attuale).
    // Nomi generati dall'app: solo numeri.
    const legWI = el('legendWhatIf');
    if (legWI) {
      const pct = p => (p !== null && isFinite(p)) ? (p * 100).toFixed(1) + '%' : '—';
      legWI.innerHTML = scenari.map(sc =>
        `<span><svg width="34" height="6" aria-hidden="true"><line x1="1" y1="3" x2="33" y2="3" stroke="currentColor" stroke-width="2" stroke-dasharray="${sc.dash}" stroke-linecap="round"/></svg> Scenario ${sc.nome} · POP ${pct(sc.pop)}</span>`
      ).join('') + (scenari.length ? `<span>POP attuale ${pct(popAttuale)}</span>` : '');
    }

    bindChartHover();
  }

  function clearChartHover() {
    ['hoverLine', 'hoverLineH', 'hoverYBox', 'hoverYText', 'hoverDotCorrente', 'hoverDotPrecedente', 'hoverBox',
     'hoverPallinoC', 'hoverPallinoP',
     'hoverTextPrezzo', 'hoverTextCorrente', 'hoverTextPrecedente'].forEach(id => {
      const e = document.getElementById(id);
      if (e) e.style.display = 'none';
    });
    // Righe del tooltip create a ogni passaggio: via anche loro, insieme al riquadro
    document.querySelectorAll('#hoverLayer text[data-hover-row]').forEach(n => n.remove());
    // Proiezioni sugli assi (pallini, linee, etichette di P&L e prezzo)
    document.querySelectorAll('#hoverLayer [data-hover-proj]').forEach(n => n.remove());
  }

  // Valori proiettati sugli assi all'altezza dei pallini (intersezione tra la verticale
  // del cursore e le curve), non più in un riquadro:
  // - P&L sull'asse sinistro, esattamente in linea con il proprio pallino; le etichette
  //   coprono i numeri fissi dell'asse e scorrono su e giù con il cursore.
  //   Scadenza = etichetta piena (come la linea spessa), Now = etichetta bordata
  //   (linea sottile), scenari = bordo tratteggiato. Colori delle curve.
  // - Con «Greche $» acceso, anche le greche accese: importo in $ sull'asse sinistro, in linea
  //   con il pallino sulla curva della greca (nome e colore della greca; scenari tratteggiati).
  // - Prezzo sull'asse in basso, sotto la linea verticale.
  // Etichette troppo vicine si scostano quanto basta per non sovrapporsi.
  function disegnaProiezioni(layer, px, nearestC, nearestP, iC, fmt) {
    const g = chartGeom;
    if (!layer || !g) return;
    layer.querySelectorAll('[data-hover-proj]').forEach(n => n.remove());
    const NS = 'http://www.w3.org/2000/svg';
    const crea = (tag, attr) => {
      const n = document.createElementNS(NS, tag);
      n.setAttribute('data-hover-proj', '');
      Object.keys(attr).forEach(k => n.setAttribute(k, attr[k]));
      layer.appendChild(n);
      return n;
    };
    const misura = t => {
      const w = t.getComputedTextLength ? t.getComputedTextLength() : 0;
      return w > 0 ? w : t.textContent.length * 6.2;
    };
    const { padL, padR, padT, padB, W, H, yPix, vis } = g;
    const font = 'Segoe UI, Roboto, sans-serif';

    // Prezzo sull'asse in basso (3 decimali sotto 10, es. natural gas)
    const S = nearestC.S;
    const tP = crea('text', { y: H - padB + 15, fill: '#0c0e12', 'font-size': 11, 'font-weight': 700,
      'font-family': font, 'text-anchor': 'middle' });
    tP.textContent = S.toLocaleString('en-US',
      { minimumFractionDigits: 2, maximumFractionDigits: Math.abs(S) < 10 ? 3 : 2 });
    const wP = misura(tP) + 12;
    const xP = Math.max(padL + wP / 2, Math.min(W - padR - wP / 2, px));
    tP.setAttribute('x', xP);
    layer.insertBefore(crea('rect', { x: xP - wP / 2, y: H - padB + 2, width: wP, height: 17, rx: 3,
      fill: '#a8b0c0' }), tP);

    const voci = [];
    // P&L sull'asse sinistro (solo se l'asse mostra il P&L)
    const aggiungi = (v, colore, tipo) => {
      if (g.etichettaY && isFinite(v)) voci.push({ v, colore, tipo, yDot: yPix(v), testo: fmt(v) });
    };
    if (vis.corrente.expiry) aggiungi(nearestC.pnlExpiry, g.activeColor, 'scad');
    if (vis.corrente.now) aggiungi(nearestC.pnlNow, g.activeColor, 'now');
    if (nearestP && vis.precedente) {
      if (vis.precedente.expiry) aggiungi(nearestP.pnlExpiry, g.colorePrecedente, 'scad');
      if (vis.precedente.now) aggiungi(nearestP.pnlNow, g.colorePrecedente, 'now');
    }
    if (iC >= 0 && vis.corrente.now) (g.scenari || []).forEach(sc =>
      aggiungi(sc.pnl ? sc.pnl[iC] : NaN, g.activeColor, 'scenario'));
    // Now uguale alla scadenza della stessa curva (es. solo futures): una sola etichetta
    for (let i = voci.length - 1; i >= 0; i--) {
      const vc = voci[i];
      if (vc.tipo !== 'now') continue;
      if (voci.some(a => a.tipo === 'scad' && a.colore === vc.colore && Math.abs(a.v - vc.v) < 0.005)) voci.splice(i, 1);
    }
    // Greche in dollari: ogni curva ha la sua scala, il pallino sta sulla curva della greca
    if (g.greche && iC >= 0 && grecheDollariAccese()) g.greche.attive.forEach(gr => {
      const aggiungiGreca = (valori, tipo) => {
        const d = valori && isFinite(valori[gr.key]) ? grecaInDollari(gr.key, valori, chartView.lastSpot) : null;
        if (d) voci.push({ colore: gr.colore, tipo, yDot: g.greche.y[gr.key](valori[gr.key]), testo: gr.label + ' ' + d.importo });
      };
      aggiungiGreca(g.greche.valori[iC], 'greca');
      (g.scenari || []).forEach(sc => aggiungiGreca(sc.greche && sc.greche[iC], 'scenario'));
    });
    if (!voci.length) return;
    // Pallini pieni (scadenza) disegnati sopra quelli bordati
    voci.sort((a, b) => (a.tipo === 'scad') - (b.tipo === 'scad'));

    const hE = 16;
    const yAlto = padT, yBasso = H - padB;
    voci.forEach(vc => {
      vc.dentro = vc.yDot >= yAlto && vc.yDot <= yBasso;
      vc.yEt = Math.max(yAlto + hE / 2, Math.min(yBasso - hE / 2, vc.yDot));
    });
    // Linee di proiezione dal pallino all'asse, poi i pallini
    voci.forEach(vc => {
      if (!vc.dentro) return;
      crea('line', { x1: padL, y1: vc.yDot, x2: px, y2: vc.yDot, stroke: vc.colore,
        'stroke-width': 1, 'stroke-dasharray': '2,3', opacity: 0.6 });
    });
    voci.forEach(vc => {
      if (!vc.dentro) return;
      if (vc.tipo === 'scad') crea('circle', { cx: px, cy: vc.yDot, r: 4, fill: vc.colore, stroke: '#0c0e12', 'stroke-width': 1.5 });
      else crea('circle', { cx: px, cy: vc.yDot, r: 3.5, fill: '#0c0e12', stroke: vc.colore, 'stroke-width': 1.5 });
    });
    // Etichette: dall'alto in basso, scostate quanto basta per non sovrapporsi
    const ord = voci.slice().sort((a, b) => a.yEt - b.yEt);
    for (let i = 1; i < ord.length; i++) ord[i].yEt = Math.max(ord[i].yEt, ord[i - 1].yEt + hE);
    if (ord[ord.length - 1].yEt > yBasso - hE / 2) {
      ord[ord.length - 1].yEt = yBasso - hE / 2;
      for (let i = ord.length - 2; i >= 0; i--) ord[i].yEt = Math.min(ord[i].yEt, ord[i + 1].yEt - hE);
    }
    ord.forEach(vc => {
      const pieno = vc.tipo === 'scad';
      const t = crea('text', { y: vc.yEt + 3.5, fill: pieno ? '#0c0e12' : vc.colore, 'font-size': 10,
        'font-weight': pieno ? 700 : 600, 'font-family': font, 'text-anchor': 'end' });
      t.textContent = vc.testo;
      const w = Math.max(padL - 2, misura(t) + 10);
      t.setAttribute('x', 1 + w - 5);
      const r = crea('rect', { x: 1, y: vc.yEt - hE / 2, width: w, height: hE, rx: 3,
        fill: pieno ? vc.colore : '#0f1115', stroke: vc.colore, 'stroke-width': 1 });
      if (vc.tipo === 'scenario') r.setAttribute('stroke-dasharray', '3,2');
      layer.insertBefore(r, t);
    });
  }

  // Tooltip in posizione fissa (non segue il mouse): nell'angolo del grafico dove
  // le curve visibili passano di meno (a pari merito: in basso a sinistra, in basso
  // a destra, in alto a sinistra, in alto a destra). Scelto una volta per disegno e
  // dimensione del riquadro, così resta fermo mentre il cursore si sposta.
  function angoloTooltip(boxW, boxH) {
    const g = chartGeom;
    // Con le greche in $ proiettate a sinistra, il riquadro lascia spazio alle loro etichette
    const spazioSx = (g.greche && grecheDollariAccese()) ? 70 : 0;
    const chiave = boxW + 'x' + boxH + 'x' + spazioSx;
    if (g._angoloTooltip && g._angoloTooltip.chiave === chiave) return g._angoloTooltip;
    const m = 6;
    const xDx = Math.max(2, g.W - g.padR - m - boxW), xSx = Math.min(g.padL + m + spazioSx, Math.max(g.padL + m, xDx));
    const yAlto = g.padT + m, yBasso = Math.max(g.padT + m, g.H - g.padB - m - boxH);
    const angoli = [
      { x: xSx, y: yBasso }, { x: xDx, y: yBasso },
      { x: xSx, y: yAlto }, { x: xDx, y: yAlto }
    ];
    // Punti (in pixel) delle curve visibili: payoff, precedente, scenari, greche
    const punti = [];
    const aggiungi = (pts, k) => (pts || []).forEach(p => {
      if (isFinite(p[k])) punti.push([g.xPix(p.S), g.yPix(p[k])]);
    });
    if (g.vis.corrente.expiry) aggiungi(g.ptsCorrente, 'pnlExpiry');
    if (g.vis.corrente.now) aggiungi(g.ptsCorrente, 'pnlNow');
    if (g.ptsPrecedente && g.vis.precedente) {
      if (g.vis.precedente.expiry) aggiungi(g.ptsPrecedente, 'pnlExpiry');
      if (g.vis.precedente.now) aggiungi(g.ptsPrecedente, 'pnlNow');
    }
    if (g.vis.corrente.now) (g.scenari || []).forEach(sc => {
      if (sc.pnl) g.ptsCorrente.forEach((p, i) => {
        if (isFinite(sc.pnl[i])) punti.push([g.xPix(p.S), g.yPix(sc.pnl[i])]);
      });
    });
    if (g.greche) g.greche.attive.forEach(gr => {
      g.ptsCorrente.forEach((p, i) => {
        const v = g.greche.valori[i] ? g.greche.valori[i][gr.key] : NaN;
        if (isFinite(v)) punti.push([g.xPix(p.S), g.greche.y[gr.key](v)]);
      });
    });
    let migliore = angoli[0], minimo = Infinity;
    angoli.forEach(a => {
      let n = 0;
      punti.forEach(([x, y]) => {
        if (x >= a.x - 4 && x <= a.x + boxW + 4 && y >= a.y - 4 && y <= a.y + boxH + 4) n++;
      });
      if (n < minimo) { minimo = n; migliore = a; }
    });
    g._angoloTooltip = { chiave, x: migliore.x, y: migliore.y };
    return g._angoloTooltip;
  }

  function handleChartHover(e) {
    if (!chartGeom || !chartGeom.ptsCorrente || !chartGeom.ptsCorrente.length) return;
    const svg = el('payoffChart');
    if (!svg) return;

    const pt = svg.createSVGPoint();
    pt.x = e.clientX;
    pt.y = e.clientY;
    const ctm = svg.getScreenCTM();
    if (!ctm) return;
    const svgPt = pt.matrixTransform(ctm.inverse());

    const { padL, padR, padT, padB, W, H, xMin, xMax, xPix,
            ptsCorrente, ptsPrecedente } = chartGeom;

    if (svgPt.x < padL || svgPt.x > W - padR || svgPt.y < padT || svgPt.y > H - padB) {
      clearChartHover();
      return;
    }

    const S = xMin + ((svgPt.x - padL) / (W - padL - padR)) * (xMax - xMin);

    let nearestC = ptsCorrente[0];
    let bestC = Infinity;
    for (const p of ptsCorrente) {
      const d = Math.abs(p.S - S);
      if (d < bestC) { bestC = d; nearestC = p; }
    }

    let nearestP = null;
    if (ptsPrecedente && ptsPrecedente.length) {
      let bestP = Infinity;
      for (const p of ptsPrecedente) {
        const d = Math.abs(p.S - nearestC.S);
        if (d < bestP) { bestP = d; nearestP = p; }
      }
    }

    const px = xPix(nearestC.S);
    const line = document.getElementById('hoverLine');
    if (!line) return;

    line.setAttribute('x1', px);
    line.setAttribute('x2', px);
    line.style.display = '';

    // Niente linea orizzontale all'altezza del cursore: i valori si proiettano
    // sull'asse dai pallini sulle curve (vedi disegnaProiezioni)
    ['hoverLineH', 'hoverYBox', 'hoverYText', 'hoverDotCorrente', 'hoverDotPrecedente'].forEach(id => {
      const n = document.getElementById(id);
      if (n) n.style.display = 'none';
    });

    const box = document.getElementById('hoverBox');
    const palC = document.getElementById('hoverPallinoC');
    const palP = document.getElementById('hoverPallinoP');
    const tPrezzo = document.getElementById('hoverTextPrezzo');
    const tCorr = document.getElementById('hoverTextCorrente');
    const tPrec = document.getElementById('hoverTextPrecedente');
    if (!box || !tPrezzo || !tCorr) return;

    const fmt = v => (v >= 0 ? '+' : '') + v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

    // Prezzo e P&L (comparazione, precedente, scenari): proiettati sugli assi
    // all'altezza dei pallini, non più nel riquadro
    const iC = ptsCorrente.indexOf(nearestC);
    const layer = document.getElementById('hoverLayer');
    disegnaProiezioni(layer, px, nearestC, nearestP, iC, fmt);

    // Nel riquadro restano solo le greche accese, nella loro unità (scale diverse dal P&L)
    const righe = [];

    // Greche accese: valore reale (non scalato) al prezzo del cursore
    const gh = chartGeom.greche;
    if (gh && gh.attive.length) {
      const iG = ptsCorrente.indexOf(nearestC);
      const vG = iG >= 0 ? gh.valori[iG] : null;
      const dollariAccesi = grecheDollariAccese();
      if (vG) {
        gh.attive.forEach(gr => {
          const v = vG[gr.key];
          if (!isFinite(v)) return;
          // POP: probabilità di finire sopra (la curva) e sotto il prezzo del cursore; greche con segno
          const fmtG = x => gr.key === 'pop'
            ? `sopra ${x.toFixed(2)}% · sotto ${(100 - x).toFixed(2)}%`
            : (x >= 0 ? '+' : '') + x.toLocaleString('en-US', { minimumFractionDigits: 4, maximumFractionDigits: 4 });
          const txt = fmtG(v);
          // «Greche $» acceso: gli importi sono proiettati sull'asse sinistro (disegnaProiezioni),
          // qui resta accanto a ogni greca a cosa si riferiscono quei dollari
          const d = dollariAccesi ? grecaInDollari(gr.key, vG, chartView.lastSpot) : null;
          righe.push({ tipo: 'greca', colore: gr.colore, testo: `${gr.label}  ${txt}`, extra: d ? d.unita : '' });
          // Stessa greca negli scenari what-if accesi
          (chartGeom.scenari || []).forEach(sc => {
            const vs = sc.greche && sc.greche[iG] ? sc.greche[iG][gr.key] : NaN;
            if (!isFinite(vs)) return;
            righe.push({ tipo: 'greca', colore: gr.colore,
              testo: `${gr.label} · ${sc.nome}  ${fmtG(vs)}` });
          });
        });
      }
    }

    // Nessuna greca accesa: niente riquadro
    if (!righe.length) {
      ['hoverBox', 'hoverPallinoC', 'hoverPallinoP', 'hoverTextPrezzo', 'hoverTextCorrente', 'hoverTextPrecedente']
        .forEach(id => { const n = document.getElementById(id); if (n) n.style.display = 'none'; });
      if (layer) layer.querySelectorAll('text[data-hover-row]').forEach(n => n.remove());
      return;
    }

    // Riquadro più largo se una riga è lunga (greche con l'unità dei $)
    const boxW = Math.max(210, ...righe.map(r => 28 + 6 * (r.testo.length + (r.extra ? r.extra.length : 0))));
    const boxH = 8 + righe.length * 15;
    // Posizione fissa nell'angolo più libero (vedi angoloTooltip), non legata al mouse
    const { x: boxX, y: boxY } = angoloTooltip(boxW, boxH);

    box.setAttribute('x', boxX);
    box.setAttribute('y', boxY);
    box.setAttribute('width', boxW);
    box.setAttribute('height', boxH);
    box.style.display = '';

    if (palC && palP) {
      let idxCorr = -1, idxPrec = -1;
      for (let i = 0; i < righe.length; i++) {
        if (righe[i].tipo === 'corrente' && idxCorr < 0) idxCorr = i;
        if (righe[i].tipo === 'precedente' && idxPrec < 0) idxPrec = i;
      }
      if (idxCorr >= 0) {
        palC.setAttribute('cx', boxX + 10);
        palC.setAttribute('cy', boxY + 16 + idxCorr * 15);
        palC.style.display = '';
      } else {
        palC.style.display = 'none';
      }
      if (idxPrec >= 0) {
        palP.setAttribute('cx', boxX + 10);
        palP.setAttribute('cy', boxY + 16 + idxPrec * 15);
        palP.style.display = '';
      } else {
        palP.style.display = 'none';
      }
    }

    if (layer) {
      layer.querySelectorAll('text[data-hover-row]').forEach(n => n.remove());
      for (let i = 0; i < righe.length; i++) {
        const r = righe[i];
        const t = document.createElementNS('http://www.w3.org/2000/svg', 'text');
        t.setAttribute('data-hover-row', String(i));
        t.setAttribute('font-size', '11');
        t.setAttribute('font-family', 'Segoe UI, Roboto, sans-serif');
        const hasPallino = (r.tipo === 'corrente' || r.tipo === 'precedente');
        t.setAttribute('x', boxX + (hasPallino ? 22 : 10));
        t.setAttribute('y', boxY + 16 + i * 15);
        t.textContent = r.testo.replace(/^[●○]\s*/, '');
        if (r.extra) {
          const ts = document.createElementNS('http://www.w3.org/2000/svg', 'tspan');
          ts.setAttribute('dx', '10');
          ts.setAttribute('fill', '#a8b0c0');
          ts.textContent = r.extra;
          t.appendChild(ts);
        }
        if (r.tipo === 'prezzo') t.setAttribute('fill', '#a8b0c0');
        else if (r.tipo === 'corrente') t.setAttribute('fill', chartGeom.activeColor);
        else if (r.tipo === 'greca') t.setAttribute('fill', r.colore);
        else t.setAttribute('fill', '#fb923c');
        layer.appendChild(t);
      }
      [tPrezzo, tCorr, tPrec].forEach(t => { if (t) t.style.display = 'none'; });
    }
  }

  function touchPointFrac(svg, t0, t1) {
    if (!chartGeom) return null;
    const pt = svg.createSVGPoint();
    pt.x = (t0.clientX + t1.clientX) / 2;
    pt.y = (t0.clientY + t1.clientY) / 2;
    const ctm = svg.getScreenCTM();
    if (!ctm) return null;
    const sp = pt.matrixTransform(ctm.inverse());
    const plotW = chartGeom.W - chartGeom.padL - chartGeom.padR;
    return Math.max(0, Math.min(1, (sp.x - chartGeom.padL) / plotW));
  }

  function buildTwoFingerGesture(svg, touches) {
    const t0 = touches[0], t1 = touches[1];
    if (chartView.xMin == null) return { mode: 'hover' };
    const frac = touchPointFrac(svg, t0, t1);
    if (frac == null) return { mode: 'hover' };
    const startW = chartView.xMax - chartView.xMin;
    return {
      mode: 'two',
      startDist: Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY) || 1,
      startW,
      anchorS: chartView.xMin + frac * startW
    };
  }

  function bindChartHover() {
    const svg = el('payoffChart');
    if (!svg) return;

    // --- Listener hover: riagganciati se l'SVG è stato ricreato ---
    if (chartHoverSvg !== svg) {
      svg.addEventListener('mousemove', (e) => {
        if (isPanning || touchGesture) return;
        handleChartHover(e);
      });
      svg.addEventListener('mouseleave', () => {
        clearChartHover();
        if (isPanning) {
          isPanning = false;
          svg.style.cursor = 'crosshair';
        }
      });
      chartHoverSvg = svg;
    }

    // --- Listener interazione su SVG e bottoni: riagganciati se ricreati ---
    if (chartInteractSvg !== svg) {
      svg.addEventListener('wheel', (e) => {
        if (!rotellaZoomAttiva && !e.ctrlKey && !e.metaKey) return; // lascia scorrere la pagina
        e.preventDefault();
        if (!chartGeom || chartView.xMin == null) return;

        const pt = svg.createSVGPoint();
        pt.x = e.clientX; pt.y = e.clientY;
        const ctm = svg.getScreenCTM();
        if (!ctm) return;
        const svgPt = pt.matrixTransform(ctm.inverse());

        const { padL, W, padR } = chartGeom;
        const plotW = W - padL - padR;
        const frac = Math.max(0, Math.min(1, (svgPt.x - padL) / plotW));
        const cursorS = chartView.xMin + frac * (chartView.xMax - chartView.xMin);

        const factor = e.deltaY < 0 ? 0.85 : 1.18;
        let newWidth = (chartView.xMax - chartView.xMin) * factor;
        const baseW = (chartView.baseMax - chartView.baseMin) || newWidth;
        newWidth = Math.max(baseW * 0.05, Math.min(larghezzaMassimaAsse(baseW), newWidth));

        let newMin = cursorS - frac * newWidth;
        let newMax = newMin + newWidth;
        const pav = prezzoMinimoAsse();
        if (newMin < pav) { newMin = pav; newMax = newMin + newWidth; }

        chartView.xMin = newMin;
        chartView.xMax = newMax;
        chartView.userMoved = true;
        clearChartHover();
        scheduleChartRedraw();
      }, { passive: false });

      svg.addEventListener('mousedown', (e) => {
        if (e.button !== 0 || !chartGeom) return;
        isPanning = true;
        panStartX = e.clientX;
        panStartMin = chartView.xMin;
        panStartMax = chartView.xMax;
        svg.style.cursor = 'grabbing';
        clearChartHover();
        e.preventDefault();
      });

      svg.addEventListener('touchstart', (e) => {
        if (!chartGeom || chartView.xMin == null) return;
        if (e.touches.length === 1) {
          touchGesture = { mode: 'hover' };
          handleChartHover(e.touches[0]);
        } else if (e.touches.length >= 2) {
          touchGesture = buildTwoFingerGesture(svg, e.touches);
        }
      }, { passive: true });

      svg.addEventListener('touchmove', (e) => {
        e.preventDefault();
        if (!touchGesture || !chartGeom) return;

        if (touchGesture.mode === 'hover') {
          if (e.touches.length === 1) {
            handleChartHover(e.touches[0]);
          } else if (e.touches.length >= 2) {
            touchGesture = buildTwoFingerGesture(svg, e.touches);
          }
          return;
        }

        if (touchGesture.mode === 'two' && e.touches.length === 2) {
          const t0 = e.touches[0], t1 = e.touches[1];
          const curDist = Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY);
          if (!(curDist > 0) || !(touchGesture.startDist > 0)) return;
          let newW = touchGesture.startW * (touchGesture.startDist / curDist);
          const baseW = (chartView.baseMax - chartView.baseMin) || touchGesture.startW;
          newW = Math.max(baseW * 0.05, Math.min(larghezzaMassimaAsse(baseW), newW));
          const frac = touchPointFrac(svg, t0, t1);
          if (frac == null) return;
          let newMin = touchGesture.anchorS - frac * newW;
          let newMax = newMin + newW;
          const pav = prezzoMinimoAsse();
          if (newMin < pav) { newMin = pav; newMax = newMin + newW; }
          chartView.xMin = newMin;
          chartView.xMax = newMax;
          chartView.userMoved = true;
          scheduleChartRedraw();
        }
      }, { passive: false });

      svg.addEventListener('touchend', (e) => {
        if (e.touches.length === 0) {
          touchGesture = null;
          clearChartHover();
        } else if (e.touches.length === 1 && chartView.xMin != null) {
          touchGesture = { mode: 'hover' };
          handleChartHover(e.touches[0]);
        }
      }, { passive: true });

      svg.addEventListener('touchcancel', () => { touchGesture = null; clearChartHover(); }, { passive: true });

      svg.addEventListener('dblclick', (e) => {
        e.preventDefault();
        resetChartZoom();
      });

      const btnFit = el('btnFitView');
      if (btnFit) btnFit.addEventListener('click', fitChartToStructure);
      const btnIn = el('btnZoomIn');
      if (btnIn) btnIn.addEventListener('click', () => zoomChartByFactor(0.75));
      const btnOut = el('btnZoomOut');
      if (btnOut) btnOut.addEventListener('click', () => zoomChartByFactor(1.35));

      chartInteractSvg = svg;
    }

    // --- Listener su window: una sola volta, mai duplicati ---
    if (!windowInteractBound) {
      window.addEventListener('mousemove', (e) => {
        if (!isPanning || !chartGeom) return;
        const { plotW } = chartGeom;
        const dxPx = e.clientX - panStartX;
        const range = panStartMax - panStartMin;
        const dxS = -(dxPx / plotW) * range;
        let newMin = panStartMin + dxS;
        let newMax = panStartMax + dxS;
        const pav = prezzoMinimoAsse();
        if (newMin < pav) {
          const shift = pav - newMin;
          newMin += shift;
          newMax += shift;
        }
        chartView.xMin = newMin;
        chartView.xMax = newMax;
        chartView.userMoved = true;
        scheduleChartRedraw();
      });

      window.addEventListener('mouseup', () => {
        if (!isPanning) return;
        isPanning = false;
        const svgEl = el('payoffChart');
        if (svgEl) svgEl.style.cursor = 'crosshair';
      });

      windowInteractBound = true;
    }
  }
