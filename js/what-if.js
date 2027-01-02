// what-if.js — SCENARIO: la prova veloce «cosa accadrebbe se».
// Sta a metà tra la situazione di adesso e una comparazione: la comparazione si salva e ha dati veri,
// lo Scenario no. Si apre dal pulsante sopra il grafico, si cambiano prezzo, giorni o volatilità e si
// vede lì dentro cosa succederebbe. Fuori (caselle, tabelle, riepilogo) restano sempre i dati veri;
// chiudendolo la prova si cancella.
// Una prova è fatta di cinque variazioni:
// - dPrezzo (% o punti): il nuovo prezzo del sottostante, segnato sul grafico;
// - giorni: la data di analisi avanza di N giorni (P&L Now, greche, POP);
//   diCui e ultimi (solo «Automatica»): quanta parte del calo, in % dello spot, è avvenuta negli ultimi
//   sedute del periodo (da 1 a 5, una settimana). diCui 0 = calo distribuito su tutto il periodo;
//   evento (solo «Automatica»): un crollo già successo (crolli.js), con la volatilità vera di allora;
// - dvStrike: + punti assoluti alla vol di ogni riga (P&L Now e greche);
// - dvAtm: + punti assoluti alla vol ATM (distribuzione → POP);
// - dvStorica: + punti assoluti alla «Vol. storica %» (curva POP del grafico).
// Volatilità «Automatica» (solo S&P 500): con un movimento di prezzo o di tempo la vol ATM e la VI di
// ogni strike si ricavano dal movimento (matematica.js) e ogni punto della P&L Now ha la vol di quel
// prezzo. «A mano»: valgono le ultime tre variazioni.
// Sul grafico la prova ha i colori del P&L Now e delle greche originali (linee continue), tratteggiati.
// I calcoli usano scenarioWhatIf (config.js), letto da anniAllaScadenza,
// volPerOpzione, volAtmPerLato e calcolaPOP (matematica.js) e da volStoricaGrafico (grafico.js), solo dentro
// conScenarioWhatIf: fuori da lì l'app calcola come sempre.
// I numeri sono quelli che darebbe una comparazione con lo stesso prezzo, giorno e volatilità. Con una
// scadenza sola il breakeven non si sposta mai. Con due o più si sposta se si scrive a mano un'altra VI
// (le opzioni che restano vive valgono di più o di meno) o se i giorni superano la prima scadenza (allora
// si guarda alla successiva). La stima automatica vale per P&L Now e greche, non per la linea a scadenza.
// Ogni scheda (Matrice, comparazioni) ha la sua prova: cambiando scheda con Scenario aperto non la
// segue, e la scheda precedente si confronta sempre con i dati reali.
(function () {
  const CAMPI = ['dPrezzo', 'giorni', 'dvStrike', 'dvAtm', 'dvStorica'];
  const A_MANO = ['dvStrike', 'dvAtm', 'dvStorica'];
  const numero = id => parseFloat(el(id) && el(id).value) || 0;

  // Su questo dispositivo restano «I miei scenari» (combinazioni di variazioni), l'unità del prezzo e la
  // scelta Automatica / A mano. La prova in corso sta solo in memoria.
  const CHIAVI = ['mastering_scenari_v2', 'mastering_scenari_v1', 'mastering_whatif_v1'];
  let memoria = { miei: [], unita: 'pct', auto: true };
  try {
    const salvato = CHIAVI.map(k => JSON.parse(localStorage.getItem(k) || 'null')).find(d => d && Array.isArray(d.lista));
    if (salvato) memoria = {
      // Nei salvataggi di prima l'elenco ha anche le voci fisse del vecchio menu: ora sono i campi della pagina
      miei: salvato.lista.filter(s => s && !s.preset && !s.base),
      unita: salvato.unita === 'pt' ? 'pt' : 'pct',
      auto: salvato.auto !== false
    };
  } catch (e) { /* dati non leggibili: si parte senza scenari salvati */ }
  function salva() {
    try { localStorage.setItem(CHIAVI[0], JSON.stringify({ lista: memoria.miei, attivi: [], unita: memoria.unita, auto: memoria.auto })); } catch (e) { /* memoria piena o non disponibile */ }
  }

  // ---- LA PROVA DI OGNI SCHEDA ----
  // scheda → { dPrezzo, unita, giorni, dvStrike, dvAtm, dvStorica, curve }. Vuota a ogni apertura
  let aperto = false, prove = new WeakMap();
  function prova() {
    const s = schedaAttiva();
    if (!prove.has(s)) prove.set(s, { dPrezzo: 0, unita: memoria.unita, giorni: 0, diCui: 0, ultimi: 3, evento: null, dvStrike: 0, dvAtm: 0, dvStorica: 0, curve: null });
    return prove.get(s);
  }

  // Tratto finale più rapido: quota = parte del calo totale (oltre 1 se prima il prezzo era salito).
  // null = calo distribuito su tutto il periodo, o prezzo che non scende
  const SEDUTE_MAX = 5, giorniDaSedute = n => n * 7 / 5;
  function trattoFinale(p) {
    const spot = numero('prezzoSpot'), totale = p.unita === 'pt' ? (spot > 0 ? p.dPrezzo / spot * 100 : 0) : p.dPrezzo;
    if (!(totale < 0) || !(p.diCui > 0) || !(p.ultimi > 0) || giorniDaSedute(p.ultimi) >= p.giorni) return null;
    return { quota: p.diCui / -totale, totale, sedute: p.ultimi, giorni: giorniDaSedute(p.ultimi) };
  }

  window.scenarioAperto = () => aperto;
  // Volatilità «Automatica» scelta, e possibile su questo asset
  window.volAutomaticaAccesa = () => memoria.auto && volAutomaticaPossibile();

  // Variazioni in corso sulla scheda attiva; null = Scenario chiuso o nessuna variazione
  window.scenarioDatiAttivo = function () {
    if (!aperto) return null;
    const p = prova();
    if (!CAMPI.some(c => p[c])) return null;
    const pt = p.unita === 'pt', evento = window.volAutomaticaAccesa() && p.evento ? window.crolli.dati(p.evento) : null;
    return {
      giorni: p.giorni, evento, tratto: evento ? null : trattoFinale(p), dvStrike: p.dvStrike, dvAtm: p.dvAtm, dvStorica: p.dvStorica,
      pct: pt ? 0 : p.dPrezzo, pt: pt ? p.dPrezzo : 0,
      // Vol automatica in corso: accesa, e con un movimento di prezzo o di tempo
      auto: window.volAutomaticaAccesa() && !!(p.giorni || p.dPrezzo)
    };
  };
  // Scenario da disegnare sul grafico. Con «Automatica» la tratteggiata c'è già prima di muovere qualcosa:
  // vale per tutti i prezzi, e il movimento fa scorrere il punto lungo la curva. Serve la Vol ATM e
  // almeno un'opzione aperta, altrimenti sarebbe uguale alla linea continua.
  window.scenarioCurva = function () {
    const sd = window.scenarioDatiAttivo();
    if (sd || !aperto || !window.volAutomaticaAccesa()) return sd;
    if (!(numero('prezzoSpot') > 0) || !(numero('volAtm') > 0 || numero('volAtmBack') > 0) || !aperte().length) return null;
    return { giorni: 0, dvStrike: 0, dvAtm: 0, dvStorica: 0, pct: 0, pt: 0, auto: true };
  };
  // Spot dello scenario: spot × (1 + %) + punti
  window.spotScenarioDati = function (sd, spot) {
    if (!sd || !(spot > 0)) return spot;
    const s = spot * (1 + (sd.pct || 0) / 100) + (sd.pt || 0);
    return s > 0 ? s : spot;
  };
  // Esegue fn con i dati dello scenario: tempo e volatilità come le curve tratteggiate,
  // e lo spot spostato dal movimento di prezzo (campo Prezzo Spot cambiato solo durante
  // il calcolo e poi ripristinato). Senza variazioni in corso esegue fn e basta.
  // sd: uno scenario diverso da quello in corso (divisione tra tempo, prezzo e volatilità).
  window.conDatiScenario = function (fn, sd = window.scenarioDatiAttivo()) {
    if (!sd) return fn();
    const inp = el('prezzoSpot');
    const prima = inp ? inp.value : '';
    const base = parseFloat(prima) || 0;
    const nuovo = window.spotScenarioDati(sd, base);
    const spotPrima = spotSenzaScenario;
    spotSenzaScenario = base > 0 ? base : null;
    // Spot dello scenario solo per il calcolo: la casella a video non cambia. Senza arrotondare: su
    // rame e gas un centesimo vale decine di dollari
    const ripristina = (inp && nuovo > 0 && nuovo !== base) ? valoreTemporaneo(inp, String(nuovo)) : null;
    try {
      return window.conScenarioWhatIf(sd, fn);
    } finally {
      if (ripristina) ripristina();
      spotSenzaScenario = spotPrima;
    }
  };

  // Esegue fn con lo scenario attivo; dopo, l'app torna a calcolare normalmente
  window.conScenarioWhatIf = function (sc, fn) {
    const prima = scenarioWhatIf;
    // Vol automatica: i valori di partenza si leggono senza scenario
    scenarioWhatIf = null;
    const auto = (sc && sc.auto) ? preparaVolAutomatica(sc) : null;
    // sc null: calcolo senza scenario (es. premio di carico delle opzioni senza premio)
    scenarioWhatIf = sc ? { giorni: sc.giorni || 0, dvStrike: sc.dvStrike || 0, dvAtm: sc.dvAtm || 0, dvStorica: sc.dvStorica || 0, auto } : null;
    try { return fn(); } finally { scenarioWhatIf = prima; }
  };

  // Curve della comparazione (versione precedente): spente in automatico quando inizia
  // una variazione sulla scheda; quando finisce tornano come erano prima (curve: { now, expiry } o null).
  function gestisciComparazione(inCorso) {
    const p = prova(), now = el('showNowPrecedente'), exp = el('showExpiryPrecedente');
    if (inCorso && !p.curve) {
      p.curve = { now: now.checked, expiry: exp.checked };
      now.checked = exp.checked = false;
    } else if (!inCorso && p.curve) {
      if (p.curve.now) now.checked = true;
      if (p.curve.expiry) exp.checked = true;
      p.curve = null;
    }
  }

  // Dopo ogni variazione si ridisegnano il grafico e la pagina Scenario: il resto dell'app non cambia
  function aggiorna() {
    gestisciComparazione(!!window.scenarioDatiAttivo());
    inquadraScenario();
    redrawChartFromView();
    window.aggiornaSimulazione();
  }

  // ---- APRI E CHIUDI ----
  let vista = null;   // parte del grafico che si vedeva prima di aprire
  function mostra() {
    const y = window.scrollY;   // dove si era, prima che la pagina cambi altezza
    document.body.classList.toggle('scenario-aperto', aperto);
    ['scTesta', 'scComandi', 'scEsiti'].forEach(id => { el(id).hidden = !aperto; });
    if (!aperto) el('scTempo').hidden = true;   // aperto, decide campi
    el('btnWhatIf').classList.toggle('attivo', aperto);
    el('btnWhatIf').setAttribute('aria-expanded', aperto);
    if (window.vistaScenario) window.vistaScenario(aperto, y);
  }
  function apri() {
    aperto = true;
    vista = { xMin: chartView.xMin, xMax: chartView.xMax, userMoved: chartView.userMoved, sig: chartView._sig };
    mostra();
    aggiorna();
  }
  // La prova si cancella su tutte le schede e il grafico torna com'era prima di aprire
  function chiudi() {
    if (!aperto) return;
    gestisciComparazione(false);
    aperto = false;
    prove = new WeakMap();
    if (vista.sig === chartView._sig) Object.assign(chartView, { xMin: vista.xMin, xMax: vista.xMax, userMoved: vista.userMoved });
    mostra();
    redrawChartFromView();
  }
  window.chiudiScenario = chiudi;   // anche quando si apre un'altra strategia o si azzera il foglio

  // Cambio di scheda (renderScheda): la pagina ha già i dati della scheda nuova, le curve si riallineano
  window.aggiornaScenarioScheda = function () {
    if (!aperto) return;
    gestisciComparazione(!!window.scenarioDatiAttivo());
    redrawChartFromView();
  };

  // ---- LE DUE BARRE: PREZZO E GIORNI ----
  // Sono gli stessi comandi dei campi «Prezzo» e «Giorni». Trascinandole la curva, il punto e le opzioni
  // seguono a ogni fotogramma; appena ci si ferma si aggiorna tutto il resto.
  let trascina = false, quadro = 0, fermata = 0;
  function trascinando() {
    trascina = true;
    gestisciComparazione(!!window.scenarioDatiAttivo());
    if (!quadro) quadro = requestAnimationFrame(() => { quadro = 0; redrawChartFromView(); window.aggiornaSimulazione(); });
    clearTimeout(fermata);
    fermata = setTimeout(() => { trascina = false; redrawChartFromView(); window.aggiornaSimulazione(); }, 150);
  }
  // Sotto il grafico: dalla data di analisi alla scadenza più vicina (estremi in campi)
  function muoviGiorni() {
    prova().giorni = Math.round(el('scTempoBarra').value);
    trascinando();
  }
  // Sopra il grafico, allineata all'asse dei prezzi: la si trascina sul prezzo voluto.
  // Decimali dei punti secondo il prezzo: 7490 → interi, 170 → 0.1, 3.16 → 0.001
  const decimaliPunti = spot => Math.pow(10, Math.max(0, 3 - Math.floor(Math.log10(spot))));
  function muoviCursore() {
    const spot = numero('prezzoSpot'), cur = el('simCursore'), p = prova();
    if (!(spot > 0)) return;
    let S = parseFloat(cur.value);
    if (Math.abs(S - spot) < (cur.max - cur.min) * 0.006) S = spot;   // vicino allo spot si aggancia
    const dec = decimaliPunti(spot);
    p.dPrezzo = p.unita === 'pt' ? Math.round((S - spot) * dec) / dec : Math.round((S / spot - 1) * 1e4) / 100;
    trascinando();
  }

  // Cursore largo quanto l'area del grafico (geometria g dell'ultimo disegno, null = grafico
  // vuoto): il centro del pomello, --pomello in style.css, sta esattamente sul prezzo
  window.allineaCursorePrezzo = function (g) {
    const cur = el('simCursore');
    const ctm = aperto && g && el('payoffChart').getScreenCTM();
    el('simPista').hidden = !ctm;
    if (!ctm) return;
    const pista = el('simPista').getBoundingClientRect();
    const perc = px => (px / pista.width * 100).toFixed(3) + '%';
    cur.style.left = 'calc(' + perc(ctm.a * g.padL + ctm.e - pista.left) + ' - var(--pomello) / 2)';
    cur.style.width = 'calc(' + perc(ctm.a * g.plotW) + ' + var(--pomello))';
    if (trascina) return;
    cur.min = g.xMin; cur.max = g.xMax;
    const spot = numero('prezzoSpot'), S = prezzoScenario() || spot;
    cur.value = S;
    cur.setAttribute('aria-valuetext', formatPrezzo(S));
  };

  // ---- LA PAGINA: COSA CAMBIO ----
  const aperte = () => {
    const mondo = mondoAttivo();
    return (schedaAttiva().opzioni || []).filter(o => o && o.attivo !== false && o.stato !== 'CHIUSA'
      && mondoOpzione(o) === mondo && o.qta > 0 && o.strike > 0 && o.scadenza);
  };
  // Vol con i decimali inseriti (fino a 3), e con il segno dove serve
  const fmt1 = x => x.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 3 });
  // «24 dic»; con l'anno se non è quello della data di analisi
  const dataBreve = d => d.toLocaleDateString('it-IT', { day: 'numeric', month: 'short', year: d.getFullYear() === dataAnalisiDate().getFullYear() ? undefined : 'numeric' });
  // Chiusura n sedute prima della data a cui arriva lo scenario (lunedì-venerdì)
  function seduteIndietro(giorni, n) {
    const d = new Date(dataAnalisiDate()), feriale = () => d.getDay() % 6 !== 0;
    d.setDate(d.getDate() + giorni);
    while (!feriale()) d.setDate(d.getDate() - 1);
    while (n > 0) { d.setDate(d.getDate() - 1); if (feriale()) n--; }
    return d;
  }
  const conSegno = (v, dec) => (v > 0 ? '+' : (v < 0 ? '−' : '')) + Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: dec || 0, maximumFractionDigits: dec || 2 });

  // Accanto a ogni campo il valore che ne esce, calcolato sui dati veri della scheda: in grigio
  // quello di adesso, in giallo con la freccia quello della prova
  function esito(id, testo, variata) {
    el(id).textContent = testo ? (variata ? '→ ' : '') + testo : '';
    el(id).classList.toggle('variata', !!(testo && variata));
  }
  function campi(sd) {
    const p = prova(), spot = numero('prezzoSpot');
    // Se la casella dice già quel numero non si riscrive: mentre si digita («-», «3.») resta com'è
    Object.keys(VOCI).forEach(nome => {
      const casella = el('sc' + nome), v = p[VOCI[nome].campo];
      casella.step = VOCI[nome].passo();
      if (document.activeElement !== casella || numero('sc' + nome) !== v) casella.value = v;
    });
    el('scUnita').value = p.unita;
    esito('scPrezzoEsito', spot > 0 ? formatPrezzo(window.spotScenarioDati(sd, spot)) : '', p.dPrezzo);
    const data = giorni => {
      const d = new Date(dataAnalisiDate());
      d.setDate(d.getDate() + giorni);
      return dataBreve(d);
    };
    const dte = aperte().map(giorniResiduiOpzione).filter(x => x !== null && isFinite(x));
    const resta = dte.map(x => x - p.giorni).filter(x => x >= 0);   // conta la scadenza più vicina tra quelle davanti
    esito('scGiorniEsito', data(p.giorni) + (dte.length ? ' · ' + (resta.length ? Math.min(...resta) + ' DTE' : 'scaduta') : ''), p.giorni);
    // Barra dei giorni: senza una scadenza davanti (solo futures, 0DTE) non c'è
    const fine = Math.min(...dte.filter(x => x > 0)), barra = el('scTempoBarra');
    el('scTempo').hidden = !isFinite(fine);
    if (isFinite(fine)) {
      barra.max = fine;
      barra.value = p.giorni;
      barra.setAttribute('aria-valuetext', data(p.giorni));
      el('scTempoDa').textContent = data(0);
      el('scTempoA').textContent = 'scad. ' + data(fine);
    }
    // Pomello giallo sulla barra che è stata spostata
    el('simPista').classList.toggle('variata', !!p.dPrezzo);
    el('scTempoPista').classList.toggle('variata', !!p.giorni);

    // Volatilità: una scelta sola, la stima l'app (S&P 500) oppure la si scrive
    const possibile = volAutomaticaPossibile(), auto = window.volAutomaticaAccesa();
    el('scVolScelta').hidden = !possibile;
    el('scVolAuto').setAttribute('aria-pressed', auto);
    el('scVolMano').setAttribute('aria-pressed', !auto);
    el('scMano').hidden = auto;
    // «Di cui»: conta solo per la stima, e con almeno due giorni. Sotto, data e prezzi del tratto da
    // confrontare sul grafico: la chiusura da cui parte, contando le sedute all'indietro (senza tener conto dei festivi)
    const tratto = trattoFinale(p);
    el('scRigaCalo').hidden = !auto || p.giorni < 2 || !!p.evento;
    [['scDiCui', p.diCui], ['scUltimi', p.ultimi]].forEach(([id, v]) => {
      if (document.activeElement !== el(id) || (numero(id) || 0) !== v) el(id).value = v;
    });
    const arrivo = window.spotScenarioDati(sd, spot), inizio = tratto ? arrivo + spot * p.diCui / 100 : 0;
    const primaParte = tratto ? Math.round((inizio / spot - 1) * 1000) / 10 : 0;
    el('scCaloEsito').textContent = tratto
      ? dataBreve(seduteIndietro(p.giorni, p.ultimi)) + ' ' + formatPrezzo(inizio) + ' → ' + data(p.giorni) + ' ' + formatPrezzo(arrivo) + ' · prima ' + (primaParte ? conSegno(primaParte, 1) + '%' : 'fermo')
      : (!p.diCui ? '' : (!p.ultimi ? 'scrivi in quante sedute (1-5)' : (giorniDaSedute(p.ultimi) >= p.giorni ? 'troppe sedute per ' + p.giorni + ' giorni' : 'vale solo se il prezzo scende')));
    el('scCaloEsito').classList.toggle('variata', !!tratto);
    const f = numero('volAtm'), b = document.body.classList.contains('modo-azioni') ? 0 : numero('volAtmBack');
    const atm = lato => sd ? window.conDatiScenario(() => volAtmPerLato({ lato })) * 100 : (lato === 'BACK' ? b : f);
    const parti = con => [f > 0 ? con(f, 'FRONT') : '', b > 0 ? 'back ' + con(b, 'BACK') : ''].filter(Boolean).join(' · ');
    if (auto) {
      const stima = (v, lato) => v.toFixed(1) + (Math.abs(atm(lato) - v) >= 0.05 ? ' → ' + atm(lato).toFixed(1) : '');
      const testo = parti(stima);
      el('scVolEsito').textContent = testo || 'manca la Vol ATM %';
      el('scVolEsito').classList.toggle('variata', !testo || testo.includes('→'));
      return;
    }
    esito('scVolEsito', possibile ? '' : 'stima solo sull\'S&P 500', false);
    const vi = aperte().map(o => parseFloat(o.vol) > 0 ? parseFloat(o.vol) : (o.lato === 'BACK' ? b : f)).filter(v => v > 0)
      .map(v => p.dvStrike ? Math.max(0.01, v + p.dvStrike) : v);
    const lo = vi.length ? fmt1(Math.min(...vi)) : '', hi = vi.length ? fmt1(Math.max(...vi)) : '';
    esito('scViEsito', lo === hi ? lo : lo + '–' + hi, p.dvStrike);
    esito('scAtmEsito', parti((v, lato) => fmt1(atm(lato))), p.dvAtm);
    const storica = numero('volStorica');
    esito('scStoricaEsito', storica > 0 ? fmt1(Math.max(0.01, storica + p.dvStorica)) : '', p.dvStorica);
  }

  // ---- LA PAGINA: COSA SUCCEDE ----
  // Dati della strategia com'è adesso o, dentro conDatiScenario, come sarebbe: gli stessi del riepilogo
  function foto(tutto) {
    const s = schedaAttiva(), S = numero('prezzoSpot'), rc = calcolaTutteLeColonne(s);
    const f = { S, now: S > 0 ? pnlCombinatoAt(s, S, 'now', rc) : NaN, scadenza: firstExpiryOpzioni(s) };
    if (!tutto || !(S > 0)) return f;
    const { minS, maxS } = scanRangeForBE(S);
    f.bes = findBreakevensRobust(s, S, minS, maxS, rc);
    const pop = calcolaPOP(s, S, f.bes, rc, minS, maxS);
    f.pop = pop ? pop.total : NaN;
    f.scad = pnlCombinatoAt(s, S, 'expiry', rc);
    f.greche = grecheTotaliAt(s, S, rc);
    f.greche.delta = deltaNettoTotale(s, rc);
    return f;
  }
  // Da dove viene la variazione del P&L Now: prima passano i giorni a prezzo e volatilità fermi, poi si muove
  // il prezzo, il resto è la volatilità. Le tre parti sommano alla variazione tra parentesi.
  // Con una parte sola la riga non compare: direbbe lo stesso numero.
  function partiVariazione(sd, prima, dopo) {
    const riga = el('scParti');
    riga.textContent = '';
    if (!dopo || !isFinite(dopo.now - prima.now)) return;
    const fermo = { ...sd, dvStrike: 0, dvAtm: 0, dvStorica: 0, auto: false };
    const pnl = s => window.conDatiScenario(() => foto(false).now, s);
    const tempo = sd.giorni ? pnl({ ...fermo, pct: 0, pt: 0 }) : prima.now;
    const prezzo = (sd.pct || sd.pt) ? pnl(fermo) : tempo;
    const parti = [['Tempo', tempo - prima.now], ['Prezzo', prezzo - tempo], ['Volatilità', dopo.now - prezzo]]
      .filter(([, v]) => Math.abs(v) >= 0.005);
    if (parti.length < 2) return;
    parti.forEach(([nome, v]) => {
      const parte = document.createElement('span'), valore = document.createElement('b');
      parte.textContent = nome + ' ';
      valore.textContent = conSegno(v, 2);
      valore.className = segno(v);
      parte.append(valore);
      riga.append(parte);
    });
  }
  // Variazione in $. Sopra i 100 $ senza centesimi: è una stima, e la riga sta anche sul telefono
  window.testoVariazione = usd => Math.abs(usd) < 0.005 ? '$0' : (Math.abs(usd) < 100 ? formatDollari(usd)
    : (usd > 0 ? '+$' : '−$') + Math.round(Math.abs(usd)).toLocaleString('en-US'));
  const segno = v => v >= 0.005 ? 'green' : (v <= -0.005 ? 'red' : '');
  const cella = (tr, testo, classe) => { const td = tr.insertCell(); td.textContent = testo; if (classe) td.className = classe; };

  // Una riga per opzione aperta: VI, prezzo teorico e valore in $ prima e dopo. Quello che manca per
  // arrivare alla variazione del P&L viene dai futures o dalle azioni (differenza = P&L dopo − prima)
  function tabellaOpzioni(sd, differenza) {
    const corpo = el('simOpzioniCorpo');
    const opzioni = (isFinite(differenza) && sd && (sd.pct || sd.pt || sd.giorni || sd.dvStrike)) ? aperte() : [];
    const scatto = () => opzioni.map(o => {
      const T = anniAllaScadenza(o.scadenza);
      return { vi: T > 0 ? volPerOpzione(o, spotOpzione(o), T) * 100 : NaN, prezzo: calcolaGrecheOpzione(o).price };
    });
    const prima = scatto(), dopo = window.conDatiScenario(scatto);
    const dec = v => isFinite(v) ? v.toFixed(1) : '—';
    corpo.textContent = '';
    let resto = differenza;
    opzioni.forEach((o, i) => {
      const tr = corpo.insertRow(), usd = (dopo[i].prezzo - prima[i].prezzo) * (o.pos === 'SELL' ? -1 : 1) * o.qta * moltOpz(o);
      resto -= usd;
      cella(tr, (o.pos === 'SELL' ? 'SELL ' : 'BUY ') + (o.qta > 1 ? o.qta + '× ' : '') + ((o.tipo || 'PUT').toUpperCase() === 'CALL' ? 'CALL ' : 'PUT ') + o.strike
        + (o.lato === 'BACK' ? ' back' : ''));
      cella(tr, dec(prima[i].vi) + ' → ' + dec(dopo[i].vi));
      cella(tr, formatPrezzo(prima[i].prezzo) + ' → ' + formatPrezzo(dopo[i].prezzo));
      cella(tr, window.testoVariazione(usd), segno(usd));
    });
    if (Math.abs(resto) >= 0.01) {
      const tr = corpo.insertRow();
      cella(tr, stato.modalita === 'azioni' ? 'Azioni' : 'Futures'); cella(tr, ''); cella(tr, '');
      cella(tr, window.testoVariazione(resto), segno(resto));
    }
    el('simOpzioni').hidden = !corpo.rows.length;
  }

  function tabellaDati(prima, dopo) {
    const corpo = el('scDatiCorpo');
    const pronti = !!(dopo && dopo.greche);
    el('scDati').hidden = !pronti;
    corpo.textContent = el('scNotaBe').textContent = '';
    if (!pronti) return;
    const riga = (nome, testo, colore) => {
      const tr = corpo.insertRow();
      cella(tr, nome); cella(tr, testo(prima)); cella(tr, testo(dopo), colore(dopo));
      return tr;
    };
    riga('P&L a scadenza', f => conSegno(f.scad, 2), f => segno(f.scad));
    riga('Prob. di profitto', f => isFinite(f.pop) ? (f.pop * 100).toFixed(1) + '%' : '—', f => isFinite(f.pop) ? (f.pop >= 0.5 ? 'green' : 'red') : '');
    const be = f => f.bes.map(formatPrezzo).join(' · ') || '—';
    const fermo = prima.bes.length === dopo.bes.length && prima.bes.every((b, i) => Math.abs(b - dopo.bes[i]) < 0.005);
    // Spostato senza superare scadenze: è la VI scritta a mano delle opzioni che restano vive dopo la prima
    el('scNotaBe').textContent = fermo || !dopo.scadenza || dopo.scadenza !== prima.scadenza ? ''
      : 'Il breakeven si sposta perché dopo il ' + dataBreve(parseDataLocal(dopo.scadenza))
        + ' restano opzioni aperte, e il loro valore dipende dalla volatilità.';
    if (prima.bes.length || dopo.bes.length) {
      riga('Breakeven', f => f === dopo && fermo ? 'uguale' : be(f), () => fermo ? 'sc-prima' : '').className = 'a-capo';
    }
    const usd = grecheDollariAccese();
    ['Delta', 'Gamma', 'Vega', 'Theta'].forEach(nome => {
      const k = nome.toLowerCase();
      riga(nome, f => usd ? grecaInDollari(k, f.greche, f.S).importo : conSegno(f.greche[k], 4),
        f => Math.abs(f.greche[k]) < 5e-5 ? '' : (f.greche[k] > 0 ? 'green' : 'red'));
    });
  }

  function nota(sd, prima, dopo) {
    const spot = numero('prezzoSpot');
    if (!(spot > 0)) return 'Scrivi il Prezzo Spot per provare uno scenario.';
    if (!sd && window.scenarioCurva()) return 'La tratteggiata è il P&L Now a ogni prezzo, con la sua volatilità: muovi il prezzo e il punto la segue.';
    if (!sd) return 'Cambia prezzo, giorni o volatilità e vedi qui cosa accadrebbe. I dati veri non si toccano.';
    // Superata la prima scadenza, quello che resta guarda alla successiva
    if (dopo.scadenza && dopo.scadenza !== prima.scadenza) {
      return 'Scadenza ' + dataBreve(parseDataLocal(prima.scadenza)) + ' superata: P&L a scadenza, probabilità e breakeven ora guardano alla prossima, '
        + dataBreve(parseDataLocal(dopo.scadenza)) + '.';
    }
    if (!sd.auto) return '';
    if (sd.evento && (numero('volAtm') > 0 || numero('volAtmBack') > 0)) {
      const p = prova(), uguale = p.giorni === sd.evento.giorni && Math.abs((window.spotScenarioDati(sd, spot) / spot - 1) * 100 - sd.evento.pct) < 0.02;
      return uguale ? window.crolli.nome(p.evento, true) + ': volatilità vera di allora.'
        : 'Prezzo o giorni cambiati: resta la volatilità dell\'evento.';
    }
    if (!(numero('volAtm') > 0 || numero('volAtmBack') > 0)) return 'Per stimare la volatilità serve la Vol ATM %, accanto al Prezzo Spot.';
    return window.spotScenarioDati(sd, spot) / spot < 0.97 && (sd.tratto ? sd.tratto.sedute : sd.giorni) <= 1
      ? 'Oltre il −3% in un giorno la stima della volatilità può sbagliare anche del doppio, in più o in meno.'
      : (window.spotScenarioDati(sd, spot) / spot < 0.97 && sd.giorni > 7 && !sd.tratto ? 'Stima per un calo graduale. Se la fine è più rapida, scrivila in «Di cui».' : '');
  }

  // A ogni ricalcolo (calcolaTutto) e a ogni variazione. Trascinando una barra si aggiornano P&L e
  // opzioni; probabilità, greche e copertura appena ci si ferma, così il movimento resta fluido
  window.aggiornaSimulazione = function () {
    if (!aperto) return;
    const sd = window.scenarioDatiAttivo(), tutto = !trascina;
    el('scPartenza').textContent = schedaAttiva().nome;
    campi(sd);
    const prima = foto(tutto), dopo = sd ? window.conDatiScenario(() => foto(tutto)) : null;
    const diff = dopo ? dopo.now - prima.now : 0;
    const euro = v => isFinite(v) ? conSegno(v, 2) : '—';
    el('scPnlPrima').textContent = dopo ? euro(prima.now) + ' →' : '';
    el('scPnlDopo').textContent = euro((dopo || prima).now);
    el('scPnlDopo').className = segno((dopo || prima).now);
    el('scPnlDiff').textContent = dopo && isFinite(diff) ? '(' + conSegno(diff, 2) + ')' : '';
    partiVariazione(sd, prima, dopo);
    el('scNota').textContent = nota(sd, prima, dopo);
    tabellaOpzioni(sd, diff);
    if (!tutto) return;
    tabellaDati(prima, dopo);
    el('btnScTieni').disabled = !sd;
    if (window.copertura) window.copertura.aggiorna();
    window.crolli.aggiorna(prova().evento, aperte().map(giorniResiduiOpzione).filter(x => x > 0));
  };
  // Un crollo già successo (crolli.js) riempie prezzo e giorni e porta la sua volatilità; null = si toglie
  window.impostaEvento = function (evento) {
    const p = prova(), d = evento && window.crolli.dati(evento);
    CAMPI.concat('diCui').forEach(c => { p[c] = 0; });
    p.evento = d ? evento : null;
    if (d) { p.unita = 'pct'; p.dPrezzo = d.pct; p.giorni = d.giorni; memoria.auto = true; }
    aggiorna();
  };

  // ---- I MIEI SCENARI ----
  // Combinazioni di variazioni da riprovare con un tocco: riempiono i campi della pagina
  function nomeScenario(s) {
    const giorni = s.giorni ? 'tra ' + s.giorni + (s.giorni === 1 ? ' giorno' : ' giorni') + (s.diCui ? ', di cui ' + conSegno(-s.diCui) + '% ' + (s.ultimi === 1 ? 'nell\'ultima seduta' : 'nelle ultime ' + s.ultimi + ' sedute') : '') : '';
    const parti = [
      s.evento ? window.crolli.nome(s.evento) : '',
      [s.dPrezzo ? 'Prezzo ' + conSegno(s.dPrezzo) + (s.unitaPrezzo === 'pt' ? ' punti' : '%') : '', giorni].filter(Boolean).join(' '),
      s.dvStrike ? 'implicita ' + conSegno(s.dvStrike) : '', s.dvAtm ? 'ATM ' + conSegno(s.dvAtm) : '',
      s.dvStorica ? 'storica ' + conSegno(s.dvStorica) : ''
    ].filter(Boolean).join(' · ');
    return parti.charAt(0).toUpperCase() + parti.slice(1);
  }
  function elencoMiei() {
    const lista = el('scMieiLista');
    lista.textContent = '';
    memoria.miei.forEach(s => {
      const riga = document.createElement('li'), nome = nomeScenario(s);
      const tasto = Object.assign(document.createElement('button'), { type: 'button', textContent: nome });
      tasto.addEventListener('click', () => riprova(s));
      const via = Object.assign(document.createElement('button'), { type: 'button', textContent: '🗑', title: 'Elimina' });
      via.setAttribute('aria-label', 'Elimina ' + nome);
      via.addEventListener('click', () => { memoria.miei = memoria.miei.filter(x => x !== s); salva(); elencoMiei(); });
      riga.append(tasto, via);
      lista.appendChild(riga);
    });
    el('scMieiSunto').textContent = memoria.miei.length || '';
  }
  function riprova(s) {
    const p = prova();
    CAMPI.forEach(c => { p[c] = s[c] || 0; });
    p.diCui = s.diCui || 0;
    p.ultimi = s.ultimi || 3;
    p.evento = s.evento && window.crolli.dati(s.evento) ? s.evento : null;
    if (s.dPrezzo) p.unita = s.unitaPrezzo === 'pt' ? 'pt' : 'pct';
    // Con una volatilità scritta vale quella; altrimenti la scelta com'era quando si è tenuto
    if (volAutomaticaPossibile()) memoria.auto = A_MANO.some(c => p[c]) ? false : (s.auto === undefined ? memoria.auto : s.auto);
    salva();
    aggiorna();
  }

  // ---- COMANDI ----
  const VOCI = {
    Prezzo:  { campo: 'dPrezzo', passo: () => prova().unita === 'pt' ? 5 : 0.5 },
    Giorni:  { campo: 'giorni', passo: () => 1 },
    Vi:      { campo: 'dvStrike', passo: () => 1 },
    Atm:     { campo: 'dvAtm', passo: () => 1 },
    Storica: { campo: 'dvStorica', passo: () => 1 }
  };
  Object.keys(VOCI).forEach(nome => {
    const { campo, passo } = VOCI[nome], casella = el('sc' + nome);
    const imposta = v => {
      if (!isFinite(v)) return;
      prova()[campo] = campo === 'giorni' ? Math.max(0, Math.round(v)) : Math.round(v * 1000) / 1000;
      aggiorna();
    };
    casella.addEventListener('input', () => imposta(parseFloat(casella.value || 0)));
    // Uscendo dalla casella si rilegge il valore applicato (es. casella svuotata = 0)
    casella.addEventListener('blur', () => window.aggiornaSimulazione());
    el('sc' + nome + 'Meno').addEventListener('click', () => imposta(prova()[campo] - passo()));
    el('sc' + nome + 'Piu').addEventListener('click', () => imposta(prova()[campo] + passo()));
  });
  // «Di cui»: quanto del calo è avvenuto alla fine, e in quante sedute (al massimo una settimana).
  // Il segno non conta: è sempre un calo
  el('scDiCui').addEventListener('input', () => { prova().diCui = Math.min(99, Math.abs(parseFloat(el('scDiCui').value)) || 0); aggiorna(); });
  el('scUltimi').addEventListener('input', () => { prova().ultimi = Math.min(SEDUTE_MAX, Math.max(0, Math.round(parseFloat(el('scUltimi').value)) || 0)); aggiorna(); });
  ['scDiCui', 'scUltimi'].forEach(id => el(id).addEventListener('blur', () => window.aggiornaSimulazione()));
  // Cambio di unità: resta lo stesso prezzo simulato
  el('scUnita').addEventListener('change', () => {
    const p = prova(), spot = numero('prezzoSpot'), u = el('scUnita').value;
    const dec = spot > 0 ? decimaliPunti(spot) : 100;
    if (spot > 0 && u !== p.unita) p.dPrezzo = u === 'pt' ? Math.round(p.dPrezzo * spot / 100 * dec) / dec : Math.round(p.dPrezzo / spot * 1e4) / 100;
    p.unita = memoria.unita = u;
    salva();
    aggiorna();
  });
  // Automatica: quello che era scritto a mano si azzera, conta la stima
  const scegliVol = auto => {
    memoria.auto = auto;
    prova().evento = null;   // «Automatica» dopo un evento = torna la stima dal movimento
    if (auto) A_MANO.forEach(c => { prova()[c] = 0; });
    salva();
    aggiorna();
  };
  el('scVolAuto').addEventListener('click', () => scegliVol(true));
  el('scVolMano').addEventListener('click', () => scegliVol(false));
  el('btnWhatIf').addEventListener('click', () => { if (aperto) chiudi(); else apri(); });
  el('btnScChiudi').addEventListener('click', chiudi);
  el('btnScAzzera').addEventListener('click', () => window.impostaEvento(null));
  el('simCursore').addEventListener('input', muoviCursore);
  el('scTempoBarra').addEventListener('input', muoviGiorni);
  el('btnScTieni').addEventListener('click', () => {
    const p = prova(), s = { id: 'sc-' + Date.now().toString(36), preset: false, unitaPrezzo: p.unita, auto: window.volAutomaticaAccesa() };
    CAMPI.forEach(c => { s[c] = p[c]; });
    if (s.auto && p.evento) s.evento = p.evento;
    else if (s.auto && trattoFinale(p)) { s.diCui = p.diCui; s.ultimi = p.ultimi; }
    if (!memoria.miei.some(x => nomeScenario(x) === nomeScenario(s))) memoria.miei.push(s);
    salva();
    elencoMiei();
  });
  elencoMiei();
})();
