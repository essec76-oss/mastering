// what-if.js — scenari sul grafico di payoff (nell'interfaccia: «Scenario»).
// Ogni scenario può combinare:
// - scostamento temporale: la data di analisi avanza di N giorni (P&L Now, greche, POP);
// - variazione VI (strike): + punti assoluti alla vol di ogni riga (P&L Now e greche);
// - variazione VI ATM: + punti assoluti alla vol ATM (distribuzione → POP dello scenario);
// - variazione vol storica: + punti assoluti alla «Vol. storica %» (curva POP del grafico);
// - movimento di prezzo (% o punti): segna il nuovo prezzo sul grafico con il P&L Now
//   in quel punto e calcola il POP partendo da lì (la curva P&L non dipende dallo spot).
// Curve e segni dello scenario hanno lo stesso colore del P&L Now e delle greche originali
// (che restano continue) e sono tratteggiati. Con più scenari accesi si disegna sempre
// UNA sola curva con le variazioni sommate, la stessa usata per i dati del riepilogo.
// I calcoli usano scenarioWhatIf (config.js), letto da anniAllaScadenza,
// volPerOpzione, volAtmPerLato e calcolaPOP (matematica.js) e da volStoricaGrafico (grafico.js), solo dentro
// conScenarioWhatIf: fuori da lì l'app calcola come sempre.
// Lo scenario vale SOLO per la scheda su cui è applicato: ogni scheda (Matrice,
// comparazioni) ha le sue voci accese con i loro valori; cambiando scheda lo
// scenario non la segue e la scheda precedente si confronta sempre con i dati reali.
// Le voci del menu (valori proposti e personalizzati) sono salvate su questo
// dispositivo; quali sono accese per ogni scheda resta solo in memoria.
(function () {
  const CHIAVE = 'mastering_scenari_v2';
  // Anteprime precedenti: se ne recuperano gli scenari personalizzati
  const CHIAVI_VECCHIE = ['mastering_scenari_v1', 'mastering_whatif_v1'];
  // Gli scenari usano gli stessi colori del P&L Now e delle greche originali (linee continue):
  // sono sempre tratteggiati e il tipo di tratteggio li distingue tra loro.
  const TRATTI = { tratteggio: '7,4', punto: '1.5,3.5', trattopunto: '9,3,1.5,3', lungo: '14,6', fitto: '3,3' };

  // Le voci fisse sotto «Scenario»: una per tipo, valore modificabile direttamente nel
  // menu (− / + o digitando, anche negativo; il tempo da 0 in su), tratteggio fisso per tipo.
  // Vol storica: + punti alla «Vol. storica %», muove solo la curva POP del grafico.
  const DIM = {
    vi:      { etichetta: 'Volatilità implicita', campo: 'dvStrike', unita: 'punti', passo: 1 },
    atm:     { etichetta: 'Volatilità ATM', campo: 'dvAtm', unita: 'punti', passo: 1 },
    storica: { etichetta: 'Volatilità storica', campo: 'dvStorica', unita: 'punti', passo: 1 },
    tempo:   { etichetta: 'Tempo', campo: 'giorni', unita: 'giorni', passo: 1, min: 0, intero: true },
    prezzo:  { etichetta: 'Prezzo', campo: 'dPrezzo', passo: 0.5, passoPunti: 5 } // unità: % o punti
  };
  function predefiniti() {
    const p = (id, dim, valori, stile) => Object.assign(
      { id, dim, preset: true, giorni: 0, dvStrike: 0, dvAtm: 0, dvStorica: 0, dPrezzo: 0, unitaPrezzo: 'pct', stile }, valori);
    return [
      p('p-vi', 'vi', { dvStrike: 10 }, 'tratteggio'),
      p('p-atm', 'atm', { dvAtm: 10 }, 'lungo'),
      p('p-storica', 'storica', { dvStorica: 10 }, 'punto'),
      p('p-tempo', 'tempo', { giorni: 7 }, 'trattopunto'),
      p('p-prezzo', 'prezzo', { dPrezzo: 1 }, 'fitto')
    ];
  }

  // Scenario con tutti i campi (anche se salvato da una versione precedente)
  function normalizza(s) {
    return {
      id: s.id, preset: !!s.preset, dim: s.dim,
      giorni: s.giorni || 0, dvStrike: s.dvStrike || 0, dvAtm: s.dvAtm || 0, dvStorica: s.dvStorica || 0,
      dPrezzo: s.dPrezzo || 0, unitaPrezzo: s.unitaPrezzo === 'pt' ? 'pt' : 'pct',
      stile: TRATTI[s.stile] ? s.stile : null
    };
  }

  let stato_wi = { lista: predefiniti(), attivi: [] };
  try {
    const salvato = JSON.parse(localStorage.getItem(CHIAVE) || 'null');
    if (salvato && Array.isArray(salvato.lista)) {
      // Le voci fisse ci sono sempre (le nuove con i valori predefiniti), con i valori salvati; poi i personalizzati
      const base = predefiniti().map(d => {
        const v = salvato.lista.find(s => s && s.id === d.id);
        return v ? Object.assign(normalizza(v), { preset: true, dim: d.dim, stile: d.stile }) : d;
      });
      const pers = salvato.lista.filter(s => s && !s.preset).map(normalizza);
      stato_wi = { lista: base.concat(pers), attivi: Array.isArray(salvato.attivi) ? salvato.attivi : [] };
    } else {
      // Prima apertura: voci fisse + personalizzati creati nelle anteprime precedenti
      for (const k of CHIAVI_VECCHIE) {
        const vecchio = JSON.parse(localStorage.getItem(k) || 'null');
        if (!vecchio || !Array.isArray(vecchio.lista)) continue;
        const pers = vecchio.lista.filter(s => s && !s.base && !s.preset).map(s => Object.assign(normalizza(s), { preset: false }));
        stato_wi.lista = stato_wi.lista.concat(pers);
        stato_wi.attivi = (Array.isArray(vecchio.attivi) ? vecchio.attivi : []).filter(id => pers.some(s => s.id === id));
        break;
      }
    }
  } catch (e) { /* dati non leggibili: restano i preimpostati */ }
  // All'apertura dell'app lo scenario parte sempre spento (restano i valori delle voci)
  stato_wi.attivi = [];
  // Tratteggio meno usato dagli scenari esistenti (così, a parità di colore,
  // gli scenari si distinguono il più possibile)
  function stileLibero() {
    const uso = {};
    Object.keys(TRATTI).forEach(k => { uso[k] = 0; });
    stato_wi.lista.forEach(s => { if (uso[s.stile] !== undefined) uso[s.stile]++; });
    return Object.keys(TRATTI).reduce((a, k) => (uso[k] < uso[a] ? k : a), 'tratteggio');
  }
  // Uno stile non previsto (es. «Tinta unita», riservata all'originale) prende il primo tratteggio libero
  stato_wi.lista.forEach(s => { if (!s.stile) s.stile = stileLibero(); });

  function salva() {
    // Le voci accese sono per scheda e non si salvano (all'avvio lo scenario è spento)
    try { localStorage.setItem(CHIAVE, JSON.stringify({ lista: stato_wi.lista, attivi: [] })); } catch (e) { /* memoria piena o non disponibile */ }
  }

  // ---- SCENARIO PER SCHEDA ----
  // scheda → { attivi: [id], valori: { id: valori della voce su quella scheda }, precedenti }
  // (WeakMap: una strategia richiamata ha schede nuove, quindi parte senza scenario)
  const perScheda = new WeakMap();
  function corrente() {
    const s = (typeof schedaAttiva === 'function') ? schedaAttiva() : null;
    if (!s) return { attivi: [], valori: {}, precedenti: null };
    let c = perScheda.get(s);
    if (!c) { c = { attivi: [], valori: {}, precedenti: null }; perScheda.set(s, c); }
    return c;
  }
  const copiaValori = s => ({
    giorni: s.giorni || 0, dvStrike: s.dvStrike || 0, dvAtm: s.dvAtm || 0, dvStorica: s.dvStorica || 0,
    dPrezzo: s.dPrezzo || 0, unitaPrezzo: s.unitaPrezzo === 'pt' ? 'pt' : 'pct'
  });
  // Voce con i valori della scheda attiva se lì è accesa, altrimenti quelli proposti dal menu
  function eff(def) {
    const v = corrente().valori[def.id];
    return v ? Object.assign({}, def, v) : def;
  }
  function eAccesa(id) { return corrente().attivi.includes(id); }
  // Voci accese sulla scheda attiva, con i loro valori
  function accesiScheda() {
    const c = corrente();
    return c.attivi.map(id => {
      const def = stato_wi.lista.find(s => s.id === id);
      const v = c.valori[id];
      return def ? Object.assign({}, def, v || {}) : (v ? Object.assign({ id, preset: false }, v) : null);
    }).filter(Boolean);
  }
  function accendi(def) {
    const c = corrente();
    if (!c.attivi.includes(def.id)) c.attivi.push(def.id);
    if (!c.valori[def.id]) c.valori[def.id] = copiaValori(eff(def));
  }
  function spegni(id) {
    const c = corrente();
    c.attivi = c.attivi.filter(x => x !== id);
    delete c.valori[id];
  }
  function spegniTutto() {
    const c = corrente();
    c.attivi = [];
    c.valori = {};
  }

  const conSegno = v => (v > 0 ? '+' : (v < 0 ? '−' : '')) + Math.abs(v).toLocaleString('en-US', { maximumFractionDigits: 2 });

  // Nome generato dai valori, es. «VI +10», «VI ATM −10», «Tempo +7 gg», «Prezzo +1%»,
  // «Tempo +20 gg, VI +11». VI = vol di riga (strike): muove P&L Now e greche.
  // VI ATM = vol ATM: muove il POP. Prezzo: nuovo prezzo segnato sul grafico.
  function nomeScenario(s) {
    if (s.preset && DIM[s.dim]) {
      if (s.dim === 'vi') return 'VI ' + conSegno(s.dvStrike || 0);
      if (s.dim === 'atm') return 'VI ATM ' + conSegno(s.dvAtm || 0);
      if (s.dim === 'storica') return 'Vol storica ' + conSegno(s.dvStorica || 0);
      if (s.dim === 'tempo') return 'Tempo +' + (s.giorni || 0) + (s.giorni === 1 ? ' g' : ' gg');
      return 'Prezzo ' + conSegno(s.dPrezzo || 0) + (s.unitaPrezzo === 'pt' ? ' pt' : '%');
    }
    const parti = [];
    if (s.giorni > 0) parti.push('Tempo +' + s.giorni + (s.giorni === 1 ? ' g' : ' gg'));
    if (s.dvStrike) parti.push('VI ' + conSegno(s.dvStrike));
    if (s.dvAtm) parti.push('VI ATM ' + conSegno(s.dvAtm));
    if (s.dvStorica) parti.push('Vol storica ' + conSegno(s.dvStorica));
    if (s.dPrezzo) parti.push('Prezzo ' + conSegno(s.dPrezzo) + (s.unitaPrezzo === 'pt' ? ' pt' : '%'));
    return parti.length ? parti.join(', ') : 'Nessuna variazione';
  }

  // Scenari accesi, pronti per il grafico: sempre UNA sola curva. Con più scenari
  // accesi le variazioni si sommano (tempo, VI, VI ATM, prezzo in % e in punti),
  // come i dati del riepilogo (scenarioDatiAttivo).
  window.whatIfAttivi = function () {
    const acc = accesiScheda();
    if (!acc.length) return [];
    const tot = { giorni: 0, dvStrike: 0, dvAtm: 0, dvStorica: 0, pct: 0, pt: 0 };
    acc.forEach(s => {
      tot.giorni += s.giorni || 0;
      tot.dvStrike += s.dvStrike || 0;
      tot.dvAtm += s.dvAtm || 0;
      tot.dvStorica += s.dvStorica || 0;
      if (s.dPrezzo) { if (s.unitaPrezzo === 'pt') tot.pt += s.dPrezzo; else tot.pct += s.dPrezzo; }
    });
    const conVar = acc.filter(haVariazione);
    const nome = acc.length === 1 ? nomeScenario(acc[0])
      : (conVar.length ? conVar.map(nomeScenario).join(' + ') : nomeScenario(acc[0]));
    return [Object.assign(tot, {
      dPrezzo: (tot.pct || tot.pt) ? 1 : 0,   // c'è un movimento di prezzo (spot: spotScenarioDati)
      nome,
      dash: acc.length === 1 ? (TRATTI[acc[0].stile] || TRATTI.tratteggio) : TRATTI.tratteggio
    })];
  };

  // Esegue fn con lo scenario attivo; dopo, l'app torna a calcolare normalmente
  window.conScenarioWhatIf = function (sc, fn) {
    const prima = scenarioWhatIf;
    // sc null: calcolo senza scenario (es. premio di carico delle opzioni senza premio)
    scenarioWhatIf = sc ? { giorni: sc.giorni || 0, dvStrike: sc.dvStrike || 0, dvAtm: sc.dvAtm || 0, dvStorica: sc.dvStorica || 0 } : null;
    try { return fn(); } finally { scenarioWhatIf = prima; }
  };

  // Ricalcolo dopo un cambio di scenario: anche i dati (tabelle e riepilogo)
  // seguono lo scenario, quindi si ricalcola tutto (che ridisegna anche il grafico)
  function ricalcola() {
    if (typeof calcolaTutto === 'function') calcolaTutto();
    else if (typeof redrawChartFromView === 'function') redrawChartFromView();
  }

  function aggiornaSenzaMenu() {
    salva();
    aggiornaPulsante();
    ricalcola();
  }

  function ridisegna() {
    salva();
    aggiornaPulsante();
    if (!el('whatIfMenu').hidden) disegnaMenu();
    ricalcola();
  }

  // Scenario acceso con almeno una variazione diversa da zero
  function haVariazione(s) {
    return !!((s.giorni || 0) || (s.dvStrike || 0) || (s.dvAtm || 0) || (s.dvStorica || 0) || (s.dPrezzo || 0));
  }

  // DATI CON LO SCENARIO — gli scenari accesi con una variazione si sommano:
  // giorni, VI di riga, VI ATM, movimento di prezzo (% sullo spot e punti).
  // null = nessuna variazione in corso: i dati restano quelli reali.
  window.scenarioDatiAttivo = function () {
    const acc = accesiScheda().filter(haVariazione);
    if (!acc.length) return null;
    const sd = { giorni: 0, dvStrike: 0, dvAtm: 0, dvStorica: 0, pct: 0, pt: 0, nomi: acc.map(nomeScenario) };
    acc.forEach(s => {
      sd.giorni += s.giorni || 0;
      sd.dvStrike += s.dvStrike || 0;
      sd.dvAtm += s.dvAtm || 0;
      sd.dvStorica += s.dvStorica || 0;
      if (s.dPrezzo) { if (s.unitaPrezzo === 'pt') sd.pt += s.dPrezzo; else sd.pct += s.dPrezzo; }
    });
    return sd;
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
  window.conDatiScenario = function (fn) {
    const sd = window.scenarioDatiAttivo();
    if (!sd) return fn();
    const inp = el('prezzoSpot');
    const prima = inp ? inp.value : '';
    const base = parseFloat(prima) || 0;
    const nuovo = window.spotScenarioDati(sd, base);
    const spotPrima = spotSenzaScenario;
    spotSenzaScenario = base > 0 ? base : null;
    // Spot dello scenario solo per il calcolo: la casella a video non cambia
    const ripristina = (inp && nuovo > 0 && nuovo !== base)
      ? valoreTemporaneo(inp, String(Math.round(nuovo * 100) / 100))
      : null;
    try {
      return window.conScenarioWhatIf(sd, fn);
    } finally {
      if (ripristina) ripristina();
      spotSenzaScenario = spotPrima;
    }
  };

  // Curve della comparazione (versione precedente): spente in automatico quando inizia
  // una variazione di scenario sulla scheda; quando lo scenario si azzera tornano come
  // erano prima. Lo stato salvato è della scheda (precedenti: { now, expiry } o null).
  // Ritorna true se ha cambiato le curve (serve ridisegnare il grafico).
  function gestisciComparazione(inCorso) {
    const c = corrente();
    const now = el('showNowPrecedente'), exp = el('showExpiryPrecedente');
    if (inCorso && !c.precedenti) {
      c.precedenti = { now: now ? now.checked : false, expiry: exp ? exp.checked : false };
      if (now) now.checked = false;
      if (exp) exp.checked = false;
      return c.precedenti.now || c.precedenti.expiry;
    } else if (!inCorso && c.precedenti) {
      if (now && c.precedenti.now) now.checked = true;
      if (exp && c.precedenti.expiry) exp.checked = true;
      const cambiate = c.precedenti.now || c.precedenti.expiry;
      c.precedenti = null;
      return cambiate;
    }
    return false;
  }

  function aggiornaPulsante() {
    const accesi = accesiScheda();
    const btn = el('btnWhatIf');
    btn.textContent = accesi.length === 0 ? 'Scenario ▾'
      : (accesi.length === 1 ? nomeScenario(accesi[0]) + ' ▾' : 'Scenari (' + accesi.length + ') ▾');
    btn.classList.toggle('attivo', accesi.length > 0);
    el('btnWhatIfX').hidden = accesi.length === 0;
    // Variazione in corso: pulsante giallo acceso ed etichetta con le variazioni attive
    const variazioni = accesi.filter(haVariazione);
    const inCorso = variazioni.length > 0;
    btn.classList.toggle('variazione', inCorso);
    el('btnWhatIfX').classList.toggle('variazione', inCorso);
    const st = el('whatIfStato');
    if (st) {
      st.hidden = !inCorso;
      st.textContent = inCorso ? 'Variazione in corso: ' + variazioni.map(nomeScenario).join(' · ') : '';
    }
    return gestisciComparazione(inCorso);
  }

  // Spegne tutti gli scenari di tutte le schede (es. all'apertura di una strategia salvata)
  window.azzeraScenari = function () {
    if (typeof stato === 'object' && stato && Array.isArray(stato.schede)) stato.schede.forEach(s => perScheda.delete(s));
    salva();
    aggiornaPulsante();
    chiudiMenu();
  };

  // Cambio di scheda (renderScheda): pulsante, etichetta e menu seguono lo scenario
  // della scheda attiva. I dati sono già stati ricalcolati con quello giusto.
  window.aggiornaScenarioScheda = function () {
    const ridisegnare = aggiornaPulsante();
    if (!el('whatIfMenu').hidden) disegnaMenu();
    if (ridisegnare && typeof redrawChartFromView === 'function') redrawChartFromView();
  };

  // ANTEPRIMA nel menu e nella finestra: i valori che escono dalla variazione digitata,
  // calcolati sui dati reali della scheda attiva (le caselle a video non cambiano).
  // dim: 'prezzo' (spot), 'atm' (Vol ATM front e back), 'storica' (Vol. storica),
  // 'vi' (vol delle opzioni), 'tempo' (data e DTE). Vol con i decimali inseriti (fino a 3).
  const fmt1 = x => x.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 3 });
  function testoAnteprima(dim, valore, unita) {
    const v = parseFloat(valore);
    if (!isFinite(v) || v === 0) return '';
    const num = id => parseFloat(el(id) && el(id).value) || 0;
    if (dim === 'prezzo') {
      const spot = num('prezzoSpot');
      const nuovo = unita === 'pt' ? spot + v : spot * (1 + v / 100);
      return (spot > 0 && nuovo > 0) ? '→ ' + formatPrezzo(nuovo) : '';
    }
    if (dim === 'storica') {
      const s = num('volStorica');
      return s > 0 ? '→ ' + fmt1(Math.max(0.01, s + v)) : '';
    }
    if (dim === 'atm') {
      const parti = [];
      const f = num('volAtm'), b = num('volAtmBack');
      if (f > 0) parti.push(fmt1(Math.max(0.01, f + v)));
      if (b > 0 && !document.body.classList.contains('modo-azioni')) parti.push('back ' + fmt1(Math.max(0.01, b + v)));
      return parti.length ? '→ ' + parti.join(' · ') : '';
    }
    const scheda = (typeof schedaAttiva === 'function') ? schedaAttiva() : null;
    const opz = ((scheda && scheda.opzioni) || []).filter(o => o && o.stato !== 'CHIUSA' && parseFloat(o.strike) > 0);
    if (dim === 'vi') {
      // vol di riga (o Vol ATM del suo lato se la riga non ce l'ha) + variazione
      const vals = opz.map(o => {
        const r = parseFloat(o.vol) || 0;
        const base = r > 0 ? r : num(o.lato === 'BACK' ? 'volAtmBack' : 'volAtm');
        return base > 0 ? Math.max(0.01, base + v) : null;
      }).filter(x => x !== null);
      if (!vals.length) return '';
      const lo = fmt1(Math.min(...vals)), hi = fmt1(Math.max(...vals));
      return '→ ' + (lo === hi ? lo : lo + '–' + hi);
    }
    if (dim === 'tempo') {
      const g = Math.max(0, Math.round(v));
      const d = new Date(dataAnalisiDate());
      d.setDate(d.getDate() + g);
      const data = String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0') + '/' + d.getFullYear();
      const dte = opz.filter(o => o.scadenza).map(giorniResiduiOpzione).filter(x => x !== null && isFinite(x));
      if (!dte.length) return '→ ' + data;
      const min = Math.min(...dte) - g;   // opzione con la scadenza più vicina
      return '→ ' + data + ' · ' + (min >= 0 ? min + ' DTE' : 'scaduta');
    }
    return '';
  }

  function voce(s) {
    const riga = document.createElement('div');
    riga.className = 'wi-voce';
    const lab = document.createElement('label');
    const chk = document.createElement('input');
    chk.type = 'checkbox';
    chk.checked = eAccesa(s.id);
    chk.addEventListener('change', () => {
      if (chk.checked) accendi(s); else spegni(s.id);
      ridisegna();
    });
    // Campione del tratteggio dello scenario
    const NS = 'http://www.w3.org/2000/svg';
    const sw = document.createElementNS(NS, 'svg');
    sw.setAttribute('class', 'wi-tratto');
    sw.setAttribute('width', '34'); sw.setAttribute('height', '6'); sw.setAttribute('aria-hidden', 'true');
    const ln = document.createElementNS(NS, 'line');
    [['x1', '1'], ['y1', '3'], ['x2', '33'], ['y2', '3'], ['stroke', 'currentColor'], ['stroke-width', '2'],
     ['stroke-linecap', 'round'], ['stroke-dasharray', TRATTI[s.stile] || TRATTI.tratteggio]].forEach(([k, v]) => ln.setAttribute(k, v));
    sw.appendChild(ln);
    const nome = document.createElement('span');
    nome.textContent = (s.preset && DIM[s.dim]) ? DIM[s.dim].etichetta : nomeScenario(eff(s));
    lab.append(chk, sw, nome);
    if (s.preset && DIM[s.dim]) {
      const reg = regolatore(s, chk);
      riga.append(lab, reg);
      if (reg._anteprima) riga.appendChild(reg._anteprima);   // a capo, sotto il regolatore
      return riga;
    }
    const mod = document.createElement('button');
    mod.type = 'button';
    mod.textContent = '✎';
    mod.title = 'Modifica';
    mod.setAttribute('aria-label', 'Modifica ' + nomeScenario(eff(s)));
    mod.addEventListener('click', () => apriDialogo(s));
    const del = document.createElement('button');
    del.type = 'button';
    del.textContent = '🗑';
    del.title = 'Elimina';
    del.setAttribute('aria-label', 'Elimina ' + nomeScenario(eff(s)));
    del.addEventListener('click', () => {
      stato_wi.lista = stato_wi.lista.filter(x => x !== s);
      // Lo scenario eliminato si spegne su tutte le schede
      (stato.schede || []).forEach(sch => {
        const c = perScheda.get(sch);
        if (c) { c.attivi = c.attivi.filter(id => id !== s.id); delete c.valori[s.id]; }
      });
      ridisegna();
    });
    riga.append(lab, mod, del);
    return riga;
  }

  // − valore + (e unità per il prezzo): cambia il valore della voce fissa senza finestre.
  // Il grafico si aggiorna subito; se la voce era spenta, si accende. Il valore vale
  // per la scheda attiva (e resta proposto nel menu per le altre, che non cambiano).
  function regolatore(s, chk) {
    const d = DIM[s.dim];
    const box = document.createElement('span');
    box.className = 'wi-step';
    const bottone = (testo, aria) => {
      const b = document.createElement('button');
      b.type = 'button'; b.textContent = testo; b.setAttribute('aria-label', aria);
      return b;
    };
    const meno = bottone('−', 'Diminuisci ' + d.etichetta);
    const piu = bottone('+', 'Aumenta ' + d.etichetta);
    const inp = document.createElement('input');
    inp.type = 'number';
    inp.setAttribute('lang', 'en-US');
    inp.setAttribute('aria-label', d.etichetta);
    if (d.min !== undefined) inp.min = String(d.min);
    const passo = () => (s.dim === 'prezzo' && eff(s).unitaPrezzo === 'pt') ? d.passoPunti : d.passo;
    // Anteprima del valore che esce (gialla se la voce è accesa, grigia se spenta)
    const prev = document.createElement('span');
    prev.className = 'wi-anteprima';
    const aggiornaPrev = v => {
      prev.textContent = testoAnteprima(s.dim, v, eff(s).unitaPrezzo === 'pt' ? 'pt' : 'pct');
      prev.classList.toggle('spenta', !chk.checked);
    };
    box._anteprima = prev;
    const mostra = () => { inp.value = String(eff(s)[d.campo] || 0); inp.step = String(passo()); aggiornaPrev(eff(s)[d.campo] || 0); };
    const applica = v => {
      if (!isFinite(v)) return;
      if (d.min !== undefined) v = Math.max(d.min, v);
      v = d.intero ? Math.round(v) : Math.round(v * 100) / 100;
      s[d.campo] = v;                       // valore proposto dal menu
      accendi(s);                           // acceso sulla scheda attiva
      chk.checked = true;
      Object.assign(corrente().valori[s.id], { [d.campo]: v, unitaPrezzo: s.unitaPrezzo === 'pt' ? 'pt' : 'pct' });
      aggiornaPrev(v);
      aggiornaSenzaMenu();
    };
    inp.addEventListener('input', () => applica(parseFloat(inp.value)));
    inp.addEventListener('change', mostra);
    meno.addEventListener('click', () => { applica((eff(s)[d.campo] || 0) - passo()); mostra(); });
    piu.addEventListener('click', () => { applica((eff(s)[d.campo] || 0) + passo()); mostra(); });
    box.append(meno, inp, piu);
    if (s.dim === 'prezzo') {
      const u = document.createElement('select');
      u.setAttribute('aria-label', 'Unità del movimento di prezzo');
      [['pct', '%'], ['pt', 'punti']].forEach(([v, t]) => {
        const o = document.createElement('option'); o.value = v; o.textContent = t; u.appendChild(o);
      });
      u.value = eff(s).unitaPrezzo === 'pt' ? 'pt' : 'pct';
      u.addEventListener('change', () => {
        const v = eff(s)[d.campo] || 0;
        s.unitaPrezzo = u.value;
        if (corrente().valori[s.id]) corrente().valori[s.id].unitaPrezzo = u.value;
        mostra(); applica(v);
      });
      box.appendChild(u);
    } else {
      const u = document.createElement('span');
      u.className = 'wi-unita';
      u.textContent = d.unita;
      box.appendChild(u);
    }
    mostra();
    return box;
  }

  function disegnaMenu() {
    const box = el('whatIfVoci');
    box.innerHTML = '';
    // Voci fisse subito sotto «Scenario»; quelli creati dall'utente sotto «Personalizzati»
    stato_wi.lista.filter(s => s.preset).forEach(s => box.appendChild(voce(s)));
    const pers = stato_wi.lista.filter(s => !s.preset);
    if (pers.length) {
      const t = document.createElement('div');
      t.className = 'wi-sezione';
      t.textContent = 'Personalizzati';
      box.appendChild(t);
      pers.forEach(s => box.appendChild(voce(s)));
    }
  }

  function apriMenu() {
    disegnaMenu();
    el('whatIfMenu').hidden = false;
    el('btnWhatIf').setAttribute('aria-expanded', 'true');
  }
  function chiudiMenu() {
    if (el('whatIfMenu').hidden) return;
    el('whatIfMenu').hidden = true;
    el('btnWhatIf').setAttribute('aria-expanded', 'false');
  }

  // Finestra Aggiungi / Modifica
  let inModifica = null;
  function apriDialogo(s) {
    chiudiMenu();
    inModifica = s || null;
    el('whatIfTitolo').textContent = s ? 'Modifica scenario' : 'Aggiungi scenario';
    el('wiSalva').textContent = s ? 'Salva' : 'Aggiungi';
    const v = s ? eff(s) : null;   // valori della scheda attiva se lì è acceso
    el('wiGiorni').value = v && v.giorni ? v.giorni : '';
    el('wiStrike').value = v && v.dvStrike ? v.dvStrike : '';
    el('wiAtm').value = v && v.dvAtm ? v.dvAtm : '';
    el('wiStorica').value = v && v.dvStorica ? v.dvStorica : '';
    el('wiPrezzo').value = v && v.dPrezzo ? v.dPrezzo : '';
    el('wiPrezzoUnita').value = v && v.unitaPrezzo === 'pt' ? 'pt' : 'pct';
    el('wiStile').value = s && TRATTI[s.stile] ? s.stile : stileLibero();
    aggiornaAnteprimeDialogo();
    const ov = el('whatIfOverlay');
    ov.style.display = 'flex';
    ov.setAttribute('aria-hidden', 'false');
    el('wiGiorni').focus();
  }
  // Anteprima sotto ogni campo della finestra, aggiornata mentre si digita
  function aggiornaAnteprimeDialogo() {
    const u = el('wiPrezzoUnita').value === 'pt' ? 'pt' : 'pct';
    [['wiAntGiorni', 'tempo', 'wiGiorni'], ['wiAntStrike', 'vi', 'wiStrike'], ['wiAntAtm', 'atm', 'wiAtm'],
     ['wiAntStorica', 'storica', 'wiStorica'], ['wiAntPrezzo', 'prezzo', 'wiPrezzo']].forEach(([idOut, dim, idIn]) => {
      const o = el(idOut);
      if (o) o.textContent = testoAnteprima(dim, el(idIn).value, u);
    });
  }
  ['wiGiorni', 'wiStrike', 'wiAtm', 'wiStorica', 'wiPrezzo'].forEach(id => el(id).addEventListener('input', aggiornaAnteprimeDialogo));
  el('wiPrezzoUnita').addEventListener('change', aggiornaAnteprimeDialogo);
  function chiudiDialogo() {
    const ov = el('whatIfOverlay');
    ov.style.display = 'none';
    ov.setAttribute('aria-hidden', 'true');
    inModifica = null;
  }
  function salvaDialogo() {
    const num = id => { const v = parseFloat(el(id).value); return isFinite(v) ? v : 0; };
    const dati = {
      giorni: Math.max(0, Math.round(num('wiGiorni'))),
      dvStrike: num('wiStrike'),
      dvAtm: num('wiAtm'),
      dvStorica: num('wiStorica'),
      dPrezzo: num('wiPrezzo'),
      unitaPrezzo: el('wiPrezzoUnita').value === 'pt' ? 'pt' : 'pct',
      stile: el('wiStile').value
    };
    if (inModifica) {
      Object.assign(inModifica, dati); // un preimpostato modificato resta al suo posto
      // Acceso sulla scheda attiva: prende i nuovi valori (le altre schede non cambiano)
      const v = corrente().valori[inModifica.id];
      if (v) Object.assign(v, copiaValori(dati));
    } else {
      const nuovo = Object.assign({ id: 'sc-' + Date.now().toString(36), preset: false }, dati);
      stato_wi.lista.push(nuovo);
      accendi(nuovo); // appena creato si accende sulla scheda attiva
    }
    chiudiDialogo();
    ridisegna();
  }

  el('btnWhatIf').addEventListener('click', ev => {
    ev.stopPropagation();
    if (el('whatIfMenu').hidden) apriMenu(); else chiudiMenu();
  });
  // × e «Azzera»: spengono lo scenario della scheda attiva (le altre restano come sono)
  el('btnWhatIfX').addEventListener('click', () => { spegniTutto(); ridisegna(); });
  el('btnWhatIfAzzera').addEventListener('click', () => { spegniTutto(); ridisegna(); });
  el('btnWhatIfAggiungi').addEventListener('click', () => apriDialogo(null));
  el('whatIfMenu').addEventListener('click', ev => ev.stopPropagation());
  document.addEventListener('click', chiudiMenu);
  el('wiAnnulla').addEventListener('click', chiudiDialogo);
  el('wiSalva').addEventListener('click', salvaDialogo);
  el('whatIfOverlay').addEventListener('click', ev => { if (ev.target === el('whatIfOverlay')) chiudiDialogo(); });
  document.addEventListener('keydown', ev => {
    if (ev.key !== 'Escape') return;
    if (el('whatIfOverlay').style.display === 'flex') chiudiDialogo(); else chiudiMenu();
  });
  el('whatIfOverlay').addEventListener('keydown', ev => {
    if (ev.key === 'Enter' && ev.target.tagName === 'INPUT') salvaDialogo();
  });

  aggiornaPulsante();
})();
