// what-if.js — scenari what-if sul grafico di payoff.
// Ogni scenario ricalcola la curva P&L Now (e le greche accese) della scheda
// corrente con:
// - scostamento temporale: la data di analisi avanza di N giorni;
// - variazione VI strike: + punti assoluti alla vol di ogni riga (prezzi, P&L, greche);
// - variazione VI ATM: + punti assoluti alla vol ATM (distribuzione → POP dello scenario).
// I calcoli usano scenarioWhatIf (config.js), letto da anniAllaScadenza,
// volPerOpzione, volAtmPerLato e calcolaPOP (matematica.js), solo dentro
// conScenarioWhatIf: fuori da lì l'app calcola come sempre.
// Gli scenari (e quali sono accesi) sono salvati su questo dispositivo.
(function () {
  const CHIAVE = 'mastering_whatif_v1';
  // Colori diversi dalla scheda corrente (azzurro), dalla precedente (arancio) e dalle greche
  const COLORI = ['#e879f9', '#facc15', '#cbd5e1', '#fca5a5', '#86efac', '#fdba74'];
  const TRATTI = { punto: '1.5,3.5', tratteggio: '7,4', continua: '' };

  function predefiniti() {
    return [
      { id: 'base-piu', base: true, giorni: 0, dvStrike: 10, dvAtm: 10, stile: 'punto' },
      { id: 'base-meno', base: true, giorni: 0, dvStrike: -10, dvAtm: -10, stile: 'punto' }
    ];
  }

  let stato_wi = { lista: predefiniti(), attivi: [] };
  try {
    const salvato = JSON.parse(localStorage.getItem(CHIAVE) || 'null');
    if (salvato && Array.isArray(salvato.lista)) {
      stato_wi = { lista: salvato.lista, attivi: Array.isArray(salvato.attivi) ? salvato.attivi : [] };
    }
  } catch (e) { /* dati non leggibili: restano i predefiniti */ }

  function salva() {
    try { localStorage.setItem(CHIAVE, JSON.stringify(stato_wi)); } catch (e) { /* memoria piena o non disponibile */ }
  }

  const conSegno = v => (v > 0 ? '+' : (v < 0 ? '−' : '')) + Math.abs(v).toLocaleString('en-US', { maximumFractionDigits: 2 });

  // Nome generato dai valori, es. «VI +10», «Tempo +20, VI +11», «VI strike +5, VI ATM +2»
  function nomeScenario(s) {
    const parti = [];
    if (s.giorni > 0) parti.push('Tempo +' + s.giorni + (s.giorni === 1 ? ' g' : ' gg'));
    if (s.dvStrike === s.dvAtm) {
      if (s.dvStrike) parti.push('VI ' + conSegno(s.dvStrike));
    } else {
      if (s.dvStrike) parti.push('VI strike ' + conSegno(s.dvStrike));
      if (s.dvAtm) parti.push('VI ATM ' + conSegno(s.dvAtm));
    }
    return parti.length ? parti.join(', ') : 'Nessuna variazione';
  }

  function coloreDi(s) { return COLORI[Math.max(0, stato_wi.lista.indexOf(s)) % COLORI.length]; }

  // Scenari accesi, pronti per il grafico
  window.whatIfAttivi = function () {
    return stato_wi.lista.filter(s => stato_wi.attivi.includes(s.id)).map(s => ({
      giorni: s.giorni || 0, dvStrike: s.dvStrike || 0, dvAtm: s.dvAtm || 0,
      nome: nomeScenario(s), colore: coloreDi(s), dash: TRATTI[s.stile] !== undefined ? TRATTI[s.stile] : TRATTI.punto
    }));
  };

  // Esegue fn con lo scenario attivo; dopo, l'app torna a calcolare normalmente
  window.conScenarioWhatIf = function (sc, fn) {
    const prima = scenarioWhatIf;
    scenarioWhatIf = { giorni: sc.giorni || 0, dvStrike: sc.dvStrike || 0, dvAtm: sc.dvAtm || 0 };
    try { return fn(); } finally { scenarioWhatIf = prima; }
  };

  function ridisegna() {
    salva();
    aggiornaPulsante();
    if (!el('whatIfMenu').hidden) disegnaMenu();
    if (typeof redrawChartFromView === 'function') redrawChartFromView();
  }

  function aggiornaPulsante() {
    const accesi = stato_wi.lista.filter(s => stato_wi.attivi.includes(s.id));
    const btn = el('btnWhatIf');
    btn.textContent = accesi.length === 0 ? 'What-if ▾'
      : (accesi.length === 1 ? nomeScenario(accesi[0]) + ' ▾' : 'What-if (' + accesi.length + ') ▾');
    btn.classList.toggle('attivo', accesi.length > 0);
    el('btnWhatIfX').hidden = accesi.length === 0;
  }

  function voce(s) {
    const riga = document.createElement('div');
    riga.className = 'wi-voce';
    const lab = document.createElement('label');
    const chk = document.createElement('input');
    chk.type = 'checkbox';
    chk.checked = stato_wi.attivi.includes(s.id);
    chk.addEventListener('change', () => {
      stato_wi.attivi = stato_wi.attivi.filter(id => id !== s.id);
      if (chk.checked) stato_wi.attivi.push(s.id);
      ridisegna();
    });
    const sw = document.createElement('span');
    sw.className = 'wi-colore';
    sw.style.borderTopColor = coloreDi(s);
    sw.style.borderTopStyle = s.stile === 'continua' ? 'solid' : (s.stile === 'tratteggio' ? 'dashed' : 'dotted');
    const nome = document.createElement('span');
    nome.textContent = nomeScenario(s);
    lab.append(chk, sw, nome);
    const mod = document.createElement('button');
    mod.type = 'button';
    mod.textContent = '✎';
    mod.title = 'Modifica';
    mod.setAttribute('aria-label', 'Modifica ' + nomeScenario(s));
    mod.addEventListener('click', () => apriDialogo(s));
    const del = document.createElement('button');
    del.type = 'button';
    del.textContent = '🗑';
    del.title = 'Elimina';
    del.setAttribute('aria-label', 'Elimina ' + nomeScenario(s));
    del.addEventListener('click', () => {
      stato_wi.lista = stato_wi.lista.filter(x => x !== s);
      stato_wi.attivi = stato_wi.attivi.filter(id => id !== s.id);
      ridisegna();
    });
    riga.append(lab, mod, del);
    return riga;
  }

  function disegnaMenu() {
    const box = el('whatIfVoci');
    box.innerHTML = '';
    [['Base', stato_wi.lista.filter(s => s.base)], ['Personalizzato', stato_wi.lista.filter(s => !s.base)]]
      .forEach(([titolo, voci]) => {
        if (!voci.length) return;
        const t = document.createElement('div');
        t.className = 'wi-sezione';
        t.textContent = titolo;
        box.appendChild(t);
        voci.forEach(s => box.appendChild(voce(s)));
      });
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
    el('whatIfTitolo').textContent = s ? 'Modifica what-if' : 'Aggiungi what-if';
    el('wiSalva').textContent = s ? 'Salva' : 'Aggiungi';
    el('wiGiorni').value = s && s.giorni ? s.giorni : '';
    el('wiStrike').value = s && s.dvStrike ? s.dvStrike : '';
    el('wiAtm').value = s && s.dvAtm ? s.dvAtm : '';
    el('wiStile').value = s ? (s.stile || 'punto') : 'punto';
    const ov = el('whatIfOverlay');
    ov.style.display = 'flex';
    ov.setAttribute('aria-hidden', 'false');
    el('wiGiorni').focus();
  }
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
      stile: el('wiStile').value
    };
    if (inModifica) {
      Object.assign(inModifica, dati);
      inModifica.base = false; // un preimpostato modificato passa tra i personalizzati
    } else {
      const nuovo = Object.assign({ id: 'wi-' + Date.now().toString(36), base: false }, dati);
      stato_wi.lista.push(nuovo);
      stato_wi.attivi.push(nuovo.id); // appena creato si accende
    }
    chiudiDialogo();
    ridisegna();
  }

  el('btnWhatIf').addEventListener('click', ev => {
    ev.stopPropagation();
    if (el('whatIfMenu').hidden) apriMenu(); else chiudiMenu();
  });
  el('btnWhatIfX').addEventListener('click', () => { stato_wi.attivi = []; ridisegna(); });
  el('btnWhatIfAzzera').addEventListener('click', () => { stato_wi.attivi = []; ridisegna(); });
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
