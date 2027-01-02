// crolli.js — CROLLI GIÀ SUCCESSI, dentro Scenario (solo S&P 500: NES, MES, ES, SPX).
// Ogni evento è una discesa vera dell'S&P 500 con alcuni momenti: il crollo e i mesi dopo. Toccandolo la
// pagina Scenario prende calo, giorni e volatilità di allora (matematica.js, volAtmEvento): non è una stima
// dal movimento ma la variazione vera degli indici VIX a 30 giorni, 3, 6 e 12 mesi.
// Sotto l'elenco si prova una put ES venduta nel momento scelto, molto lontana e a scadenza lunga, e si vede
// quanto sarebbe valsa nei momenti dopo. Non entra nella strategia aperta: è una prova a parte.
// Per aggiungere un evento basta una voce in CROLLI.
(function () {
  // Chiusure: [data, S&P 500, VIX, VIX3M, VIX6M, VIX1Y, momento]. Fonte: serie storiche Cboe
  const CROLLI = [
    { id: 'carry', nome: 'Carry trade', quando: 'agosto 2024', inizio: ['2024-07-31', 5522.3, 16.36, 16.97, 18.32, 19.25], punti: [
      ['2024-08-05', 5186.33, 38.57, 33.71, 30.28, 26.38, 'crollo'],
      ['2024-09-05', 5503.41, 19.9, 20.93, 21.45, 22.43, 'un mese dopo'],
      ['2024-11-05', 5782.76, 20.49, 20.19, 20.85, 21.51, 'tre mesi dopo'],
      ['2025-02-05', 6061.48, 15.77, 17.96, 19.24, 19.93, 'sei mesi dopo']
    ] },
    { id: 'dazi', nome: 'Liberation Day', quando: 'aprile 2025', inizio: ['2025-04-02', 5670.97, 21.51, 21.45, 21.89, 21.4], punti: [
      ['2025-04-04', 5074.08, 45.31, 36.71, 32.55, 29.22, 'due sedute'],
      ['2025-04-08', 4982.77, 52.33, 41.5, 35.77, 30.69, 'minimo'],
      ['2025-05-08', 5663.94, 22.48, 23.76, 24.6, 24.61, 'un mese dopo'],
      ['2025-07-08', 6225.52, 16.81, 19.58, 21.11, 22.2, 'tre mesi dopo'],
      ['2025-10-08', 6753.72, 16.3, 19.26, 21.36, 22.81, 'sei mesi dopo']
    ] },
    { id: 'covid1', nome: 'Covid, primo crollo', quando: 'febbraio 2020', inizio: ['2020-02-19', 3386.15, 14.38, 15.82, 16.76, 17.56], punti: [
      ['2020-02-28', 2954.22, 40.11, 29.85, 25.91, 23.14, 'primo crollo'],
      ['2020-03-16', 2386.13, 82.69, 67.7, 55.4, 41.47, 'VIX massimo'],
      ['2020-03-23', 2237.4, 61.59, 56.64, 46.59, 36.37, 'minimo'],
      ['2020-04-23', 2797.8, 41.38, 40.86, 39.16, 34.8, 'un mese dopo'],
      ['2020-06-23', 3131.29, 31.37, 33.06, 34.17, 30.94, 'tre mesi dopo'],
      ['2020-09-23', 3236.92, 28.58, 33.28, 33.49, 33.26, 'sei mesi dopo']
    ] },
    { id: 'covid', nome: 'Covid completo', quando: 'marzo 2020', inizio: ['2020-02-19', 3386.15, 14.38, 15.82, 16.76, 17.56], punti: [
      ['2020-03-23', 2237.4, 61.59, 56.64, 46.59, 36.37, 'minimo'],
      ['2020-04-23', 2797.8, 41.38, 40.86, 39.16, 34.8, 'un mese dopo'],
      ['2020-06-23', 3131.29, 31.37, 33.06, 34.17, 30.94, 'tre mesi dopo'],
      ['2020-09-23', 3236.92, 28.58, 33.28, 33.49, 33.26, 'sei mesi dopo']
    ] },
    { id: 'orso22', nome: 'Ribasso lento', quando: '2022', inizio: ['2022-01-03', 4796.56, 16.6, 21.53, 24.74, 27.27], punti: [
      ['2022-01-27', 4326.51, 30.49, 30.87, 30.27, 29.89, 'prima discesa'],
      ['2022-03-07', 4201.09, 36.45, 35.74, 34.53, 32.15, 'VIX massimo'],
      ['2022-06-16', 3666.77, 32.95, 33.49, 33.92, 33.29, 'minimo di giugno'],
      ['2022-10-12', 3577.03, 33.57, 33.13, 33.44, 33.04, 'minimo'],
      ['2023-01-12', 3983.17, 18.83, 21.58, 23.49, 25.04, 'tre mesi dopo'],
      ['2023-04-12', 4091.95, 19.09, 21.05, 23.13, 24.16, 'sei mesi dopo']
    ] }
  ];
  const ES = 50;                       // $ a punto
  const CHIAVE = 'mastering_crolli_put_v1';
  const CAMPI = { Strike: 1550, Giorni: 400, Contratti: 1, Margine: 500, Minimo: 120 };
  let put = { ...CAMPI };
  try { put = { ...CAMPI, ...JSON.parse(localStorage.getItem(CHIAVE) || '{}') }; } catch (e) { /* si parte dai valori di base */ }

  const numero = id => parseFloat(el(id) && el(id).value) || 0;
  const giorniTra = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
  const conSegno = (v, dec) => (v > 0 ? '+' : (v < 0 ? '−' : '')) + Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec });
  const dollari = v => '$' + Math.round(v).toLocaleString('en-US');
  const data = iso => parseDataLocal(iso).toLocaleDateString('it-IT', { day: 'numeric', month: 'short', year: 'numeric' });

  const trova = id => CROLLI.find(c => c.id === id);
  // Calo (%, due decimali come il campo Prezzo) e giorni di calendario dall'inizio a quel momento
  const calo = (c, p) => Math.round((p[1] / c.inizio[1] - 1) * 1e4) / 100;
  const durata = (c, p) => giorniTra(c.inizio[0], p[0]);

  // evento = { id, m }: quale crollo e quale momento. Dati per matematica.js; null se non c'è più in elenco
  function dati(evento) {
    const c = trova(evento.id), p = c && c.punti[evento.m];
    return p ? { pct: calo(c, p), giorni: durata(c, p), prima: c.inizio.slice(2, 6), dopo: p.slice(2, 6) } : null;
  }
  const nome = (evento, soloNome) => { const c = trova(evento.id); return !c ? '' : c.nome + (soloNome ? '' : ', ' + data(c.punti[evento.m][0])); };

  // ---- ELENCO E MOMENTO ----
  // Un momento oltre la scadenza più vicina non si può provare: l'opzione sarebbe scaduta prima, a un altro prezzo
  let limite = Infinity, inCorso = null;
  const provabile = (c, p) => durata(c, p) <= limite;

  function elenco(evento) {
    const lista = el('croLista');
    lista.textContent = '';
    CROLLI.forEach(c => {
      const m = c.punti.findIndex(p => provabile(c, p)), p = c.punti[Math.max(m, 0)], riga = document.createElement('li');
      const tasto = Object.assign(document.createElement('button'), { type: 'button', textContent: c.nome, disabled: m < 0 });
      tasto.setAttribute('aria-pressed', !!evento && evento.id === c.id);
      const sunto = document.createElement('small');
      sunto.textContent = m < 0 ? 'serve una scadenza oltre ' + durata(c, p) + ' giorni' : c.quando + ' · ' + conSegno(calo(c, p), 1) + '% in ' + durata(c, p) + ' gg';
      tasto.append(sunto);
      tasto.addEventListener('click', () => {
        window.impostaEvento({ id: c.id, m });
        // I risultati stanno più in alto: se non si vedono si torna su
        const r = el('scPnlDopo').getBoundingClientRect();
        if (r.top < 60 || r.bottom > window.innerHeight - 60) el('scenarioArea').scrollIntoView({ block: 'start' });
      });
      riga.append(tasto);
      lista.append(riga);
    });
    el('croSunto').textContent = evento ? trova(evento.id).nome : '';
  }
  function momenti(evento) {
    el('scRigaEvento').hidden = !evento;
    if (!evento) return;
    const c = trova(evento.id), sel = el('scMomento');
    sel.textContent = '';
    c.punti.forEach((p, i) => {
      const o = new Option(data(p[0]) + ', ' + p[6], i);
      o.disabled = !provabile(c, p);
      if (o.disabled) o.text += ' (dopo la tua scadenza)';
      sel.add(o);
    });
    sel.value = evento.m;
  }

  // ---- PUT VENDUTA NEL CROLLO ----
  // Prezzo in punti: S&P 500 riportato al tuo spot, vol di allora alla scadenza che resta, curva degli strike
  function prezzoPut(S, K, indici, dte) {
    if (dte <= 0) return Math.max(K - S, 0);
    const vi = viDaCurva(S, K, QUOTA_ATM_VIX * indiceVixA(indici, dte), dte);
    return black76(S, K, dte / 365, Math.max(vi, 1) / 100, 'put', numero('riskFree') / 100).price;
  }
  function provaPut(evento) {
    const spot = numero('prezzoSpot');
    el('croPut').hidden = !evento || !(spot > 0);
    if (el('croPut').hidden) return;
    Object.keys(CAMPI).forEach(k => { if (document.activeElement !== el('cro' + k)) el('cro' + k).value = put[k]; });
    const c = trova(evento.id), p = c.punti[evento.m], dopo = c.punti.slice(evento.m + 1);
    const S = q => spot * q[1] / c.inizio[1];
    el('croQuando').textContent = 'Venduta il ' + data(p[0]) + ' (' + p[6] + '), con ES a ' + formatPrezzo(S(p)) + '. Per un altro giorno cambia «Evento» in alto.';
    ['croEsito', 'croStrikeMin', 'croNota', 'croCorpo'].forEach(id => { el(id).textContent = ''; });
    el('croTabella').hidden = true;
    const { Strike: K, Giorni: gg, Contratti: n, Margine: margine, Minimo: minimo } = put;
    if (!(K > 0 && gg > 0 && n > 0)) { el('croEsito').textContent = 'Scrivi strike, giorni e contratti.'; return; }

    const molt = ES * n, venduta = prezzoPut(S(p), K, p.slice(2, 6), gg), incasso = venduta * molt;
    el('croEsito').textContent = 'Incasso stimato ' + dollari(incasso) + (margine > 0 ? ' · ' + Math.round(incasso / margine * 100) + '% del margine in ' + gg + ' giorni' : '')
      + (minimo > 0 && incasso < minimo ? ' · sotto il minimo' : '');
    el('croEsito').className = 'sc-stima ' + (minimo > 0 ? (incasso < minimo ? 'sotto' : 'sopra') : '');
    // Lo strike più lontano che incassa ancora il minimo, a passi di 50 punti
    if (minimo > 0) {
      let k = 50;
      while (k < S(p) && prezzoPut(S(p), k, p.slice(2, 6), gg) * molt < minimo) k += 50;
      el('croStrikeMin').textContent = 'Strike più basso che incassa almeno ' + dollari(minimo) + ', secondo la stima: ' + k.toLocaleString('en-US');
    }

    let peggio = null;
    dopo.forEach(q => {
      const passati = giorniTra(p[0], q[0]), prezzo = prezzoPut(S(q), K, q.slice(2, 6), gg - passati), pnl = (venduta - prezzo) * molt;
      if (passati > gg) return;
      if (!peggio || pnl < peggio.pnl) peggio = { pnl, q };
      const tr = el('croCorpo').insertRow();
      [data(q[0]), conSegno((S(q) / S(p) - 1) * 100, 1) + '%', formatPrezzo(prezzo), window.testoVariazione(pnl)].forEach((t, i) => {
        const td = tr.insertCell();
        td.textContent = t;
        if (i === 3) td.className = pnl > 0 ? 'green' : (pnl < 0 ? 'red' : '');
      });
    });
    el('croTabella').hidden = !el('croCorpo').rows.length;
    const avvisi = [];
    if (peggio && peggio.pnl < 0) avvisi.push('Momento peggiore ' + window.testoVariazione(peggio.pnl) + ' il ' + data(peggio.q[0]) + (margine > 0 && -peggio.pnl > margine ? ': più del margine.' : '.'));
    avvisi.push('Stima: la curva degli strike è controllata fino al 31% sotto il prezzo e a 160 giorni. Denaro, lettera e margine veri si leggono dal broker, e nei crolli il margine può salire.');
    el('croNota').textContent = avvisi.join(' ');
  }

  // A ogni ricalcolo della pagina Scenario (what-if.js); dte = giorni alle scadenze delle opzioni aperte
  function aggiorna(evento, dte) {
    const possibile = volAutomaticaPossibile();
    el('crolli').hidden = !possibile;
    limite = dte.length ? Math.min(...dte) : Infinity;
    const ev = possibile && evento && window.volAutomaticaAccesa() && dati(evento) ? evento : null;
    inCorso = ev;
    elenco(ev);
    momenti(ev);
    provaPut(ev);
  }

  Object.keys(CAMPI).forEach(k => el('cro' + k).addEventListener('input', () => {
    put[k] = Math.max(0, parseFloat(el('cro' + k).value) || 0);
    try { localStorage.setItem(CHIAVE, JSON.stringify(put)); } catch (e) { /* memoria piena o non disponibile */ }
    window.aggiornaSimulazione();
  }));
  el('scMomento').addEventListener('change', () => {
    window.impostaEvento({ id: inCorso.id, m: +el('scMomento').value });
  });
  el('btnScEventoVia').addEventListener('click', () => window.impostaEvento(null));

  window.crolli = { dati, nome, aggiorna };
})();
