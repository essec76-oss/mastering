// copertura.js — COPERTURA VIX dello Scenario (solo S&P 500: NES, MES, ES, SPX).
// Nella pagina Scenario, sotto «Di più», si affianca alla strategia aperta una strategia
// VIX salvata: dal movimento dell'S&P 500 si stima il future del VIX (matematica.js,
// futureVixDopo) e si vede quanto guadagnano o perdono insieme.
// La strategia VIX resta a parte: qui si legge soltanto, nell'ultima scheda salvata.
// La VI delle sue opzioni resta quella inserita. Il nome scelto si salva con la strategia
// aperta (stato.coperturaVix); il prezzo del future si può correggere, vale finché l'app è aperta.
// Sopra c'è «Volatilità nei rialzi»: VIX e future VIX a due mesi, facoltativi, dicono alla vol automatica
// se il mercato arriva da uno spavento (dvAtm30). Sono della scheda e non passano alla comparazione dopo.
(function () {
  let salvate = null;        // nome → ultima scheda di ogni strategia VIX salvata; null = non ancora lette
  const prezzi = new Map();  // nome → prezzo del future corretto a mano
  const DTE_FUTURE = 30;     // giorni alla scadenza di un lato senza opzioni (futures VXM: la scadenza non è salvata)

  const numero = id => parseFloat(el(id) && el(id).value) || 0;
  const eVix = d => d && Array.isArray(d.schede) && d.schede.length
    && (d.modalitaGlobale || deduciModalita(d.schede[d.schede.length - 1])) === 'futures-vix';

  // Strategie appena lette dal cloud (target.js: all'avvio, dopo l'accesso, un salvataggio, un'eliminazione)
  function strategie(tutte) {
    salvate = {};
    Object.keys(tutte).sort((a, b) => a.localeCompare(b)).forEach(nome => {
      const d = tutte[nome];
      if (!eVix(d)) return;
      const s = migraScheda(JSON.parse(JSON.stringify(d.schede[d.schede.length - 1])));
      const spot = parseFloat(s.par && s.par.spot);
      salvate[nome] = {
        s, spot: spot > 0 ? spot : (parseFloat(d.prezzoSpot) || 0),
        riskFree: (s.par && s.par.riskFree) || d.riskFree || 0,
        volAtm: (s.par && s.par.volAtm) || d.volAtm || '',
        basis: parseFloat(s.basis) || 0
      };
    });
    aggiorna();
  }

  const aperta = o => o && o.attivo !== false && o.stato !== 'CHIUSA' && o.qta > 0 && o.strike > 0 && o.scadenza;

  // P&L Now e prezzo di ogni opzione della strategia VIX con il Front a F e il Back a F + basis.
  // Contesto temporaneo: la pagina e la strategia aperta non cambiano. La data è quella della scheda aperta.
  function foto(v, F, basis, giorni, F0) {
    const bk = { schede: stato.schede, attiva: stato.attiva, cash: stato.cash, spotSS: spotSenzaScenario, basis: v.s.basis };
    const ripristini = [];
    try {
      [['prezzoSpot', F], ['basisInput', basis], ['riskFree', v.riskFree], ['volAtm', v.volAtm],
        ['volAtmBack', v.s.volAtmBack], ['strumentoOpzioni', 'VIX']]
        .forEach(([id, x]) => { const e = el(id); if (e) ripristini.push(valoreTemporaneo(e, x)); });
      stato.schede = [v.s]; stato.attiva = 0; stato.cash = 0;
      v.s.basis = basis;
      spotSenzaScenario = F0;   // premio vuoto = teorico al prezzo di partenza
      return window.conScenarioWhatIf(giorni ? { giorni } : null, () => ({
        pnl: pnlCombinatoAt(v.s, F, 'now', calcolaTutteLeColonne(v.s)),
        opzioni: (v.s.opzioni || []).filter(aperta).map(o => {
          const T = anniAllaScadenza(o.scadenza);
          return { o, vi: T > 0 ? volPerOpzione(o) * 100 : NaN, prezzo: calcolaGrecheOpzione(o).price };
        })
      }));
    } finally {
      ripristini.reverse().forEach(r => r());
      v.s.basis = bk.basis;
      stato.schede = bk.schede; stato.attiva = bk.attiva; stato.cash = bk.cash; spotSenzaScenario = bk.spotSS;
    }
  }

  function calcola(v, F0, pct, giorni) {
    const opzioni = (v.s.opzioni || []).filter(aperta);
    // Ogni lato segue la sua scadenza più vicina
    const dopo = (F, back) => {
      const dte = opzioni.filter(o => (o.lato === 'BACK') === back)
        .map(o => anniAllaScadenza(o.scadenza) * 365).filter(d => d > 0);
      return futureVixDopo(F, pct, giorni, dte.length ? Math.min(...dte) : DTE_FUTURE);
    };
    const front = dopo(F0, false), back = dopo(F0 + v.basis, true);
    const prima = foto(v, F0, v.basis, 0, F0);
    const poi = foto(v, front.F, back.F - front.F, giorni, F0);
    return { prima, poi, soloBack: opzioni.length > 0 && opzioni.every(o => o.lato === 'BACK'), front, back };
  }

  // Variazione del P&L Now della strategia aperta (opzioni e futures) con lo scenario
  function variazioneAperta() {
    const calc = () => pnlCombinatoAt(schedaAttiva(), numero('prezzoSpot'), 'now', calcolaTutteLeColonne(schedaAttiva()));
    return window.conDatiScenario(calc) - window.conScenarioWhatIf(null, calc);
  }

  function menu() {
    const sel = el('copStrategia'), scelta = stato.coperturaVix || '';
    const nomi = Object.keys(salvate || {});
    const voci = [['', nomi.length ? 'Nessuna' : 'Nessuna strategia VIX salvata']].concat(nomi.map(n => [n, n]));
    if (scelta && !nomi.includes(scelta)) voci.push([scelta, scelta + (salvate ? ' (non trovata)' : '')]);
    const firma = JSON.stringify(voci);
    if (sel.dataset.firma !== firma) {
      sel.dataset.firma = firma;
      sel.textContent = '';
      voci.forEach(([v, t]) => sel.add(new Option(t, v)));
    }
    sel.value = scelta;
  }

  // Mese del secondo future VIX in scadenza dopo una data: ogni future scade 30 giorni prima del
  // terzo venerdì del mese seguente
  function meseFuturoVix(iso) {
    const giorno = 864e5, d = new Date((iso || dataOggiIso()) + 'T00:00:00Z');
    for (let i = 0, n = 0; i < 5; i++) {
      const dopo = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + i + 1, 1));
      const venerdi3 = dopo.getTime() + ((5 - dopo.getUTCDay() + 7) % 7 + 14) * giorno;
      if (venerdi3 - 30 * giorno > d.getTime() && ++n === 2) {
        return new Date(venerdi3 - 30 * giorno).toLocaleDateString('it-IT', { month: 'long', timeZone: 'UTC' });
      }
    }
    return 'a 2 mesi';
  }

  // Volatilità nei rialzi: VIX e future VIX della scheda, e quanto cambiano la vol ATM stimata
  function aggiornaRimbalzo(sd) {
    const mostra = window.volAutomaticaAccesa() && (numero('volAtm') > 0 || numero('volAtmBack') > 0);
    el('rimbalzo').hidden = !mostra;
    if (!mostra) return;
    const s = schedaAttiva();
    ['vixOggi', 'vixFuturo'].forEach(id => { if (document.activeElement !== el(id)) el(id).value = s[id] || ''; });
    el('vixFuturoNome').textContent = 'Future VIX ' + meseFuturoVix(el('dataAnalisi').value);
    const r = rapportoVix(s);
    el('rimbalzoSunto').textContent = r ? 'VIX ' + s.vixOggi + ' · future ' + s.vixFuturo : '';   // si leggono anche a riga chiusa
    const spot = numero('prezzoSpot'), dopo = window.spotScenarioDati(sd, spot), rialzo = dopo > spot;
    let esito = '';
    if (r && rialzo) {
      const lato = numero('volAtm') > 0 ? 'FRONT' : 'BACK';
      const atm = () => (window.conDatiScenario(() => volAtmPerLato({ lato })) * 100).toFixed(1);
      const con = atm(), vix = s.vixOggi;
      s.vixOggi = 0;                       // la stessa stima senza i due valori
      try { esito = 'Vol ATM stimata ' + con + ', senza i due valori ' + atm(); } finally { s.vixOggi = vix; }
    }
    el('rimbalzoEsito').textContent = esito;
    el('rimbalzoNota').textContent = dopo < spot ? 'Il prezzo scende: questi due valori non contano.'
      : !r ? 'Facoltativi: se mancano, l\'app usa una stima media.'
        : (r < 0.95 ? 'VIX sopra il future: il mercato arriva da uno spavento, se sale la volatilità scende parecchio.'
          : r > 1.05 ? 'VIX sotto il future: mercato calmo, se sale la volatilità scende poco.'
            : 'VIX e future quasi alla pari.') + (rialzo ? '' : ' Contano solo se il prezzo sale.');
  }

  // A ogni ricalcolo della pagina Scenario (what-if.js, aggiornaSimulazione)
  function aggiorna() {
    if (!window.scenarioAperto()) return;
    const sd = window.scenarioDatiAttivo(), spot = numero('prezzoSpot');
    aggiornaRimbalzo(sd);
    el('copertura').hidden = !(volAutomaticaPossibile() && spot > 0);
    el('copSunto').textContent = '';
    el('copSunto').className = 'sc-sunto';
    if (el('copertura').hidden) return;
    const accesso = serveAccesso();
    el('copAccedi').hidden = !accesso;
    el('copStrategia').hidden = accesso;
    menu();
    const nome = stato.coperturaVix, v = !accesso && salvate && salvate[nome];
    const F0 = v ? (prezzi.get(nome) || v.spot) : 0;
    el('copPrezzoGruppo').hidden = !v;
    el('copTabella').hidden = true;
    el('copNota').textContent = '';
    if (!v) return;
    if (document.activeElement !== el('copPrezzo')) el('copPrezzo').value = F0 || '';
    el('copPrezzoEsito').textContent = '';
    el('copSunto').textContent = nome;
    if (!(F0 > 0)) { el('copNota').textContent = 'Scrivi il prezzo del future VIX per calcolarla.'; return; }
    if (!(sd && (sd.pct || sd.pt || sd.giorni))) { el('copNota').textContent = 'Sposta il prezzo o i giorni per vedere quanto copre.'; return; }

    const pct = (window.spotScenarioDati(sd, spot) / spot - 1) * 100;
    const c = calcola(v, F0, pct, sd.giorni || 0);
    // Con sole opzioni Back si mostra il future del Back, quello che le muove
    const m = c.soloBack ? c.back : c.front;
    el('copPrezzoEsito').textContent = '→ ' + (c.soloBack ? 'back ' : '') + m.F.toFixed(2);
    el('copNota').textContent = 'Stima: una volta su due il future finisce tra ' + m.basso.toFixed(1) + ' e ' + m.alto.toFixed(1)
      + '. La vol delle opzioni VIX resta quella inserita.';

    const corpo = el('copCorpo');
    corpo.textContent = '';
    const cella = (tr, testo, classe, larga) => {
      const td = tr.insertCell();
      td.textContent = testo;
      if (classe) td.className = classe;
      if (larga) td.colSpan = larga;
    };
    const dollari = (tr, usd) => cella(tr, window.testoVariazione(usd), usd >= 0.005 ? 'green' : (usd <= -0.005 ? 'red' : ''));
    const dec = x => isFinite(x) ? x.toFixed(1) : '—';
    c.prima.opzioni.forEach((p, i) => {
      const o = p.o, d = c.poi.opzioni[i], tr = corpo.insertRow();
      cella(tr, (o.pos === 'SELL' ? 'SELL ' : 'BUY ') + (o.qta > 1 ? o.qta + '× ' : '') + (o.tipo || 'PUT').toUpperCase() + ' ' + o.strike
        + ' VIX' + (o.lato === 'BACK' ? ' back' : ''));
      cella(tr, dec(p.vi));   // non cambia: resta quella inserita
      cella(tr, formatPrezzo(p.prezzo) + ' → ' + formatPrezzo(d.prezzo));
      dollari(tr, (d.prezzo - p.prezzo) * (o.pos === 'SELL' ? -1 : 1) * o.qta * moltOpz(o));
    });
    const questa = variazioneAperta(), vix = c.poi.pnl - c.prima.pnl;
    [['Questa strategia', questa], ['Copertura VIX', vix], ['Insieme', questa + vix]].forEach(([testo, usd], i) => {
      const tr = corpo.insertRow();
      tr.className = i === 2 ? 'cop-totale insieme' : 'cop-totale';
      cella(tr, testo, '', 3);
      dollari(tr, usd);
    });
    el('copTabella').hidden = false;
    // Il risultato insieme si legge anche a riga chiusa
    el('copSunto').textContent = 'insieme ' + window.testoVariazione(questa + vix);
    el('copSunto').classList.add(questa + vix >= 0 ? 'green' : 'red');
  }

  el('copStrategia').addEventListener('change', e => {
    stato.coperturaVix = e.target.value;
    autosalva();
    aggiorna();
  });
  el('copPrezzo').addEventListener('input', e => {
    const x = parseFloat(e.target.value);
    if (x > 0) prezzi.set(stato.coperturaVix, x); else prezzi.delete(stato.coperturaVix);
    aggiorna();
  });
  el('copPrezzo').addEventListener('blur', aggiorna);   // vuota: torna il prezzo salvato con la strategia
  ['vixOggi', 'vixFuturo'].forEach(id => el(id).addEventListener('input', e => {
    const x = parseFloat(e.target.value);
    if (x > 0) schedaAttiva()[id] = x; else delete schedaAttiva()[id];
    calcolaTutto();
    autosalva();
  }));
  el('copAccedi').addEventListener('click', () => richiediAccesso());

  window.copertura = { strategie, aggiorna };
})();
