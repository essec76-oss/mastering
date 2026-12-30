// eventi.js — binding degli eventi interfaccia
// Parte di Mastering (già app.js): l ordine di caricamento è definito in index.html.

// ============================================================
// CATALOGO COMMODITIES (moltiplicatori inclusi)
// ============================================================
const COMMODITIES = {
  // Agricoli
  ZM: { nome: 'Soybean Meal', molt: 100 },
  ZW: { nome: 'Wheat', molt: 50 },
  ZC: { nome: 'Corn', molt: 50 },
  ZL: { nome: 'Soybean Oil', molt: 600 },
  ZS: { nome: 'Soybean', molt: 50 },
  KE: { nome: 'KC Wheat', molt: 50 },
  // Carni
  LE: { nome: 'Live Cattle', molt: 400 },
  GF: { nome: 'Feeder Cattle', molt: 500 },
  HE: { nome: 'Lean Hogs', molt: 400 },
  // Energetici
  RB: { nome: 'RBOB Gasoline', molt: 42000 },
  NG: { nome: 'Natural Gas', molt: 10000 },
  HO: { nome: 'Heating Oil', molt: 42000 },
  CL: { nome: 'Crude Oil', molt: 1000 },
  // Metalli
  SI: { nome: 'Silver', molt: 5000 },
  GC: { nome: 'Gold', molt: 100 },
  PL: { nome: 'Platinum', molt: 50 },
  HG: { nome: 'Copper', molt: 25000 },
  // Softs / Altri
  CC: { nome: 'Cocoa', molt: 10 },
  KC: { nome: 'Coffee', molt: 375 },
  CT: { nome: 'Cotton', molt: 500 },
  OJ: { nome: 'Orange Juice', molt: 150 },
  SB: { nome: 'Sugar', molt: 1120 }
};

// Popola MOLTIPLICATORI (definito in config.js) con i ticker commodities
// per compatibilità con futures.js e opzioni.js
if (typeof MOLTIPLICATORI !== 'undefined') {
  Object.entries(COMMODITIES).forEach(([k, v]) => {
    MOLTIPLICATORI[k] = v.molt;
  });
}

// ============================================================
// EVENTI BASE
// ============================================================
el('prezzoSpot').addEventListener('input', () => {
  colonneVista().forEach(c => aggiornaCalcolati(c));
  calcolaTutto();
});
el('riskFree').addEventListener('input', () => {
  aggiornaStileCash();
  calcolaTutto();
});
if (el('volAtm')) el('volAtm').addEventListener('input', () => {
  calcolaTutto();
});
if (el('divYield')) el('divYield').addEventListener('input', () => {
  aggiornaStileCash();
  calcolaTutto();
});
// Vol storica: la usa solo la curva POP del grafico
if (el('volStorica')) el('volStorica').addEventListener('input', () => {
  redrawChartFromView();
  // Scenario «Volatilità storica»: il valore giallo sotto la casella segue la digitazione
  if (typeof aggiornaIndicatoriScenario === 'function') aggiornaIndicatoriScenario();
});
if (el('cash')) el('cash').addEventListener('input', () => {
  stato.cash = parseFloat(el('cash').value) || 0;
  aggiornaStileCash();
  calcolaTutto();
});
if (el('dataAnalisi')) el('dataAnalisi').addEventListener('change', () => {
  calcolaTutto();
});

// ============================================================
// Ridisegna il grafico se cambiano le dimensioni del riquadro (rotazione, finestra)
// ============================================================
(function () {
  let ultimaMisura = '', t = null;
  window.addEventListener('resize', () => {
    clearTimeout(t);
    t = setTimeout(() => {
      const svg = el('payoffChart');
      const r = svg ? svg.getBoundingClientRect() : null;
      const misura = r && r.width ? Math.round(r.width) + 'x' + Math.round(r.height) : '';
      if (misura && misura !== ultimaMisura) { ultimaMisura = misura; calcolaTutto(); }
    }, 200);
  });
})();

// ============================================================
// ORA ANALISI (0 DTE): segue l'orologio, aggiornata ogni minuto.
// Modificata a mano → resta fissa (simulazione); «Adesso» torna all'orologio.
// ============================================================
let oraAnalisiLive = true;
function _oraAttualeHHMM() {
  const d = new Date();
  return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
}
function impostaOraAnalisiLive(attiva) {
  oraAnalisiLive = !!attiva;
  const btn = el('btnOraAdesso');
  if (btn) btn.classList.toggle('on', oraAnalisiLive);
  if (oraAnalisiLive && el('oraAnalisi')) el('oraAnalisi').value = _oraAttualeHHMM();
}
if (el('oraAnalisi')) {
  impostaOraAnalisiLive(true);
  el('oraAnalisi').addEventListener('change', () => {
    impostaOraAnalisiLive(!el('oraAnalisi').value); // campo svuotato = torna all'orologio
    calcolaTutto();
  });
  if (el('btnOraAdesso')) el('btnOraAdesso').addEventListener('click', () => {
    impostaOraAnalisiLive(true);
    calcolaTutto();
  });
  setInterval(() => {
    if (!oraAnalisiLive) return;
    const ora = _oraAttualeHHMM();
    if (el('oraAnalisi').value === ora) return;
    el('oraAnalisi').value = ora;
    calcolaTutto(); // il tempo residuo cambia: aggiorna prezzi, greche, POP e grafico
  }, 15000);
}

if (el('showExpiryCorrente'))   el('showExpiryCorrente').addEventListener('change',   () => redrawChartFromView());
if (el('showNowCorrente'))      el('showNowCorrente').addEventListener('change',      () => redrawChartFromView());
if (el('showExpiryPrecedente')) el('showExpiryPrecedente').addEventListener('change', () => redrawChartFromView());
if (el('showNowPrecedente'))    el('showNowPrecedente').addEventListener('change',    () => redrawChartFromView());

// Clic sulla parola «Corrente» / «Precedente»: spegne con un clic unico tutta la visione
// (P&L a scadenza + Now teorico). Se è già tutta spenta, la riaccende.
// Il gruppo si attenua quando entrambe le curve sono spente.
const VISIONI_GRAFICO = [
  { gruppo: 'ctrlGroupCorrente',   expiry: 'showExpiryCorrente',   now: 'showNowCorrente' },
  { gruppo: 'ctrlGroupPrecedente', expiry: 'showExpiryPrecedente', now: 'showNowPrecedente' }
];
window.aggiornaEtichetteVisioni = function () {
  VISIONI_GRAFICO.forEach(v => {
    const g = el(v.gruppo), exp = el(v.expiry), now = el(v.now);
    if (!g || !exp || !now) return;
    g.classList.toggle('spenta', !exp.checked && !now.checked);
  });
};
VISIONI_GRAFICO.forEach(v => {
  const g = el(v.gruppo);
  const etichetta = g && g.querySelector('.ctrl-label');
  if (!etichetta) return;
  const commuta = () => {
    const exp = el(v.expiry), now = el(v.now);
    if (!exp || !now) return;
    const accendi = !exp.checked && !now.checked; // tutto spento → riaccende; altrimenti spegne tutto
    exp.checked = accendi;
    now.checked = accendi;
    window.aggiornaEtichetteVisioni();
    redrawChartFromView();
  };
  etichetta.addEventListener('click', commuta);
  etichetta.addEventListener('keydown', e => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); commuta(); }
  });
  [v.expiry, v.now].forEach(id => { if (el(id)) el(id).addEventListener('change', window.aggiornaEtichetteVisioni); });
});
window.aggiornaEtichetteVisioni();
if (el('showBE'))     el('showBE').addEventListener('change', () => redrawChartFromView());
if (el('showStrike')) el('showStrike').addEventListener('change', () => redrawChartFromView());
if (el('showSigma'))  el('showSigma').addEventListener('change', () => redrawChartFromView());
if (el('nSD'))        el('nSD').addEventListener('change', () => redrawChartFromView());
['showGrecaDelta','showGrecaGamma','showGrecaVega','showGrecaTheta','showGrecaVanna','showGrecaCharm','showGrecaPop'].forEach(id => {
  if (el(id)) el(id).addEventListener('change', () => redrawChartFromView());
});
// «Greche $»: dollari sul grafico e nella tabella opzioni (righe e totale). La riga del totale
// compare sopra il grafico: la pagina scorre di altrettanto, così il pulsante resta sotto il mouse.
if (el('showGrecheDollari')) el('showGrecheDollari').addEventListener('change', e => {
  const pulsante = e.target.closest('.toggle-pill');
  const prima = pulsante.getBoundingClientRect().top;
  calcolaTutto(); // riscrive tabella opzioni e grafico (anche con uno scenario acceso)
  window.scrollBy(0, pulsante.getBoundingClientRect().top - prima);
});
// Spiegazione delle greche: se il pulsante è vicino al bordo destro
// il riquadro si apre verso sinistra, così non esce dallo schermo.
document.querySelectorAll('.toggle-pill[data-tip]').forEach(pill => {
  pill.addEventListener('mouseenter', () => {
    const r = pill.getBoundingClientRect();
    pill.classList.toggle('tip-sinistra', r.left + 330 > window.innerWidth);
  });
});

// ============================================================
// GESTIONE TICKER / SOTTOTITOLO
// ============================================================
function descriviCommodity(ticker) {
  if (ticker === '-') return 'Futures su commodities — scegli il ticker';
  const c = COMMODITIES[ticker];
  if (!c) return ticker + ' futures — metodo prezzo medio (IBKR)';
  return ticker + ' — ' + c.nome + ' futures (×' + c.molt + ') — metodo prezzo medio (IBKR)';
}

function propagaTickerCommodity(ticker, sourceCol) {
  const scheda = schedaAttiva();
  scheda.tipocommodities_front = ticker;
  scheda.tipocommodities_back = ticker;
  scheda.strumentoOpzioni = ticker;

  // Aggiorna visivamente i select (sourceCol = colonna della pagina che ha cambiato)
  if (sourceCol !== 'front' && el('tipofront')) el('tipofront').value = ticker;
  if (sourceCol !== 'back' && el('tipoback')) el('tipoback').value = ticker;
  if (sourceCol !== 'OPZ' && el('strumentoOpzioni')) el('strumentoOpzioni').value = ticker;

  const sub = el('subtitle');
  if (sub) sub.textContent = descriviCommodity(ticker);
}

// v30 — selettori strumento della seconda Front e della seconda Back ('-' = non attiva)
['front_2', 'back_2'].forEach(col => {
  const sel = el('tipo' + col);
  if (!sel) return;
  sel.addEventListener('change', e => {
    schedaAttiva()['tipo' + col] = e.target.value;
    renderMovimenti(col); calcolaTutto();
    completaRigheFuturesInAttesa();
  });
});

// Selettori strumento della Front e della Back: il valore va sulla colonna della modalità attiva
// (front/back sui futures su indici, azioni, commodities_front/commodities_back)
el('tipofront').addEventListener('change', e => {
  schedaAttiva()['tipo' + chiaveDaPagina('front')] = e.target.value;
  if (stato.modalita === 'futures-commodities') {
    propagaTickerCommodity(e.target.value, 'front');
  }
  colonneVista().filter(c => RUOLO_COLONNA[c] === 'F' || RUOLO_COLONNA[c] === 'F2').forEach(c => renderMovimenti(c));
  calcolaTutto();
  completaRigheFuturesInAttesa();
});

el('tipoback').addEventListener('change', e => {
  schedaAttiva()['tipo' + chiaveDaPagina('back')] = e.target.value;
  if (stato.modalita === 'futures-commodities') {
    propagaTickerCommodity(e.target.value, 'back');
  }
  colonneVista().filter(c => RUOLO_COLONNA[c] === 'B' || RUOLO_COLONNA[c] === 'B2').forEach(c => renderMovimenti(c));
  calcolaTutto();
  completaRigheFuturesInAttesa();
});

el('strumentoOpzioni').addEventListener('change', e => {
  schedaAttiva().strumentoOpzioni = e.target.value;
  if (stato.modalita === 'futures-commodities') {
    propagaTickerCommodity(e.target.value, 'OPZ');
  }
  renderOpzioni();
  calcolaTutto();
  completaRigheFuturesInAttesa();
});

// ============================================================
// SELETTORE MODALITÀ GLOBALE
// ============================================================
function _riempiSelectTipo(sel, opzioni, valore) {
  if (!sel) return;
  sel.innerHTML = '';
  opzioni.forEach(o => {
    const opt = document.createElement('option');
    opt.value = o.value;
    opt.textContent = o.label;
    sel.appendChild(opt);
  });
  const esiste = opzioni.some(o => o.value === valore);
  sel.value = esiste ? valore : (opzioni[0] ? opzioni[0].value : '');
}
// Blocca/sblocca l'area di lavoro finché non è scelto un asset (modalità globale).
// Restano usabili: selettore asset, Reset, Carica/Importa da cloud o file.
function setUIBloccata(locked) {
  document.body.classList.toggle('modalita-locked', !!locked);
  const sub = el('subtitle');
  if (locked && sub) {
    sub.textContent = 'Seleziona un asset per iniziare — Azioni, Futures su indici o Commodities';
  }
  // Con «Scegli asset» non si può salvare/esportare un foglio vuoto
  const salvaIds = ['nomeStrategia', 'btnSalvaCome', 'btnEsporta'];
  salvaIds.forEach(id => {
    const n = el(id);
    if (n) n.disabled = !!locked;
  });
  if (locked && el('nomeStrategia')) el('nomeStrategia').value = '';
}

// v30 — le colonne extra (front_2 / back_2) usano le stesse opzioni strumento delle
// colonne base (front per la Front, back per la Back) e restano '-' se non attive.
// Esistono solo sui futures su indici.
function sincronizzaColonneExtra(scheda) {
  if (!scheda || stato.modalita !== 'futures-indici') return;
  [['front_2', 'front'], ['back_2', 'back']].forEach(([col, base]) => {
    const sel = el('tipo' + col);
    const selBase = el('tipo' + base);
    if (!sel || !selBase) return;
    const opts = [{ value: '-', label: '-' }].concat(
      Array.from(selBase.options)
        .filter(o => o.value !== '-')
        .map(o => ({ value: o.value, label: o.textContent }))
    );
    const cur = opts.some(o => o.value === scheda['tipo' + col]) ? scheda['tipo' + col] : '-';
    _riempiSelectTipo(sel, opts, cur);
    sel.disabled = selBase.disabled;
    scheda['tipo' + col] = cur;
  });
}

function applicaModalita(mod) {
  const valore = (mod == null ? '' : String(mod)).trim();
  stato.modalita = valore;

  // Nessuna modalità: blocca l'UI e non toccare tipi/righe
  if (!valore) {
    setUIBloccata(true);
    if (el('modalitaGlobale') && el('modalitaGlobale').value !== '') {
      el('modalitaGlobale').value = '';
    }
    return;
  }

  setUIBloccata(false);
  // Le colonne di ogni scheda passano sulle chiavi della modalità scelta
  // (front/back, azioni, commodities_front/commodities_back)
  stato.schede.forEach(s => portaSchedaInModalita(s, valore));
  const selFront = el('tipofront');
  const selBack = el('tipoback');
  const selOpz = el('strumentoOpzioni');
  const sub = el('subtitle');
  const scheda = schedaAttiva();

  if (stato.modalita === 'azioni') {
    _riempiSelectTipo(selFront, [{ value: 'X', label: 'AZIONI' }], 'X');
    _riempiSelectTipo(selBack, [{ value: 'X', label: 'AZIONI' }], 'X');
    if (selFront) selFront.disabled = true;
    if (selBack) selBack.disabled = true;
    if (selOpz) {
      selOpz.innerHTML = '<option value="AZIONI">AZIONI</option>';
      selOpz.value = 'AZIONI';
      selOpz.disabled = true;
    }
    scheda.tipoazioni = 'X';
    scheda.strumentoOpzioni = 'AZIONI';
    stato.schede.forEach(s => {
      s.tipoazioni = 'X';
      s.strumentoOpzioni = 'AZIONI';
    });
    convertiOpzioniSpot('SPX', 'AZIONI');
    if (sub) sub.textContent = 'Azioni — simulatore azioni + opzioni su azioni — metodo prezzo medio (IBKR)';

  } else if (stato.modalita === 'opzioni-spx') {
    // Solo opzioni sull'indice, chiuse in contanti: niente azioni assegnate e niente colonne
    [selFront, selBack].forEach(sel => _riempiSelectTipo(sel, [{ value: '-', label: '-' }], '-'));
    _riempiSelectTipo(selOpz, [{ value: 'SPX', label: 'SPX (×' + MOLTIPLICATORI_OPZ.SPX + ')' }], 'SPX');
    [selFront, selBack, selOpz].forEach(sel => { if (sel) sel.disabled = true; });
    stato.schede.forEach(s => { s.strumentoOpzioni = 'SPX'; });
    convertiOpzioniSpot('AZIONI', 'SPX');
    if (sub) sub.textContent = 'SPX — opzioni sull\'indice S&P 500 (×' + MOLTIPLICATORI_OPZ.SPX + '), chiuse in contanti a scadenza';

  } else if (stato.modalita === 'futures-indici') {
    const optsIndici = [
      { value: '-', label: '-' },
      { value: 'NES', label: 'NES' },
      { value: 'MES', label: 'MES' },
      { value: 'ES', label: 'ES' }
    ];
    // Nessun ticker preimpostato: lo sceglie l'utente
    const curFront = (scheda.tipofront === 'X' || COMMODITIES[scheda.tipofront]) ? '-' : (scheda.tipofront || '-');
    const curBack = (scheda.tipoback === 'X' || COMMODITIES[scheda.tipoback]) ? '-' : (scheda.tipoback || '-');
    _riempiSelectTipo(selFront, optsIndici, curFront);
    _riempiSelectTipo(selBack, optsIndici, curBack);
    if (selFront) selFront.disabled = false;
    if (selBack) selBack.disabled = false;
    if (selOpz) {
      selOpz.innerHTML = '<option value="-">-</option><option value="MES">MES</option><option value="ES">ES</option>';
      // Se ci sono già opzioni ma manca lo strumento, usa il loro: non devono sparire
      const validi = ['MES', 'ES'];
      const dalleOpzioni = (scheda.opzioni || []).map(o => o.strumento || 'MES').find(t => validi.includes(t));
      selOpz.value = validi.includes(scheda.strumentoOpzioni) ? scheda.strumentoOpzioni : (dalleOpzioni || '-');
      selOpz.disabled = false;
    }
    scheda.tipofront = selFront ? selFront.value : '-';
    scheda.tipoback = selBack ? selBack.value : '-';
    scheda.strumentoOpzioni = selOpz ? selOpz.value : '-';
    if (sub) sub.textContent = 'NES / MES / ES — Nano, Micro & E-mini futures ES500 — metodo prezzo medio (IBKR)';

  } else if (stato.modalita === 'futures-vix') {
    // Un indice a parte, con il suo prezzo: niente a che fare con NES/MES/ES. Un solo contratto
    [selFront, selBack, selOpz].forEach(sel => {
      _riempiSelectTipo(sel, [{ value: 'VIX', label: 'VIX (×' + MOLTIPLICATORI.VIX + ')' }], 'VIX');
      if (sel) sel.disabled = true;
    });
    stato.schede.forEach(s => { s.tipofront = 'VIX'; s.tipoback = 'VIX'; s.strumentoOpzioni = 'VIX'; });
    if (sub) sub.textContent = 'VIX — mini futures VXM e opzioni sull\'indice (×' + MOLTIPLICATORI.VIX + ') — metodo prezzo medio (IBKR)';

  } else if (stato.modalita === 'futures-commodities') {
    const optsComm = [{ value: '-', label: '-' }].concat(Object.keys(COMMODITIES).map(k => ({
      value: k, label: k + ' (×' + COMMODITIES[k].molt + ')'
    })));

    // Nessun ticker preimpostato: vale quello già presente nella scheda, altrimenti '-'
    const curTicker = [scheda.tipocommodities_front, scheda.tipocommodities_back, scheda.strumentoOpzioni]
      .concat((scheda.opzioni || []).map(o => o.strumento))
      .find(t => COMMODITIES[t]) || '-';

    _riempiSelectTipo(selFront, optsComm, curTicker);
    _riempiSelectTipo(selBack, optsComm, curTicker);
    _riempiSelectTipo(selOpz, optsComm, curTicker);

    if (selFront) selFront.disabled = false;
    if (selBack) selBack.disabled = false;
    if (selOpz) selOpz.disabled = false;

    scheda.tipocommodities_front = curTicker;
    scheda.tipocommodities_back = curTicker;
    scheda.strumentoOpzioni = curTicker;

    // Aggiorna tutte le schede per evitare mix
    stato.schede.forEach(s => {
      if (!COMMODITIES[s.tipocommodities_front]) s.tipocommodities_front = curTicker;
      if (!COMMODITIES[s.tipocommodities_back]) s.tipocommodities_back = curTicker;
      if (!COMMODITIES[s.strumentoOpzioni]) s.strumentoOpzioni = curTicker;
    });

    if (sub) sub.textContent = descriviCommodity(curTicker);
  }

  // Azioni e SPX: niente Front/Back — una sola colonna «Azioni» (SPX nessuna) e opzioni normali
  const azioni = modalitaSuSpot();
  document.body.classList.toggle('modo-azioni', azioni);
  if (azioni) opzioniAzioniTutteFront();
  if (el('rolefront')) el('rolefront').textContent = azioni ? 'Azioni' : 'Front';
  if (el('btnAddOpzione')) el('btnAddOpzione').textContent = azioni ? '+ Aggiungi opzione' : '+ Aggiungi opzione Front';

  sincronizzaColonneExtra(scheda);
  colonneVista().forEach(c => renderMovimenti(c));
  renderOpzioni();
  calcolaTutto();
}

// Le opzioni su azioni e su SPX si calcolano allo stesso modo: passando da un asset all'altro
// le righe restano, con gli stessi numeri
function convertiOpzioniSpot(da, a) {
  stato.schede.forEach(s => {
    (s.opzioni || []).forEach(o => { if (o && o.strumento === da) o.strumento = a; });
  });
}

// Modalità Azioni e SPX: rende Front tutte le opzioni, in ogni scheda. Le righe delle colonne
// futures sono già state unite nella colonna «azioni» da portaSchedaInModalita
// (il PMC da piattaforma si azzera dove le righe sono state unite).
function opzioniAzioniTutteFront() {
  stato.schede.forEach(s => {
    (s.opzioni || []).forEach(o => { if (o && o.lato === 'BACK') o.lato = 'FRONT'; });
  });
}

if (el('modalitaGlobale')) {
  el('modalitaGlobale').addEventListener('change', e => {
    applicaModalita(e.target.value);
  });
  // Non forzare un default qui: main.js / carica() decidono il valore iniziale
  applicaModalita(el('modalitaGlobale').value || stato.modalita || '');
}
// ============================================================
// FRONT / BACK — basis + toggle visuale
// ============================================================
function syncFrontBackUI() {
  const scheda = schedaAttiva();
  if (!scheda) return;

  // Filtro "solo aperte": rispecchia lo stato della scheda attiva
  const soloAp = el('soloAperteToggle');
  if (soloAp) soloAp.checked = !!scheda.soloAperte;

  // Basis
  const basisEl = el('basisInput');
  if (basisEl && document.activeElement !== basisEl) {
    basisEl.value = (scheda.basis != null && scheda.basis !== '') ? scheda.basis : 0;
  }

  // Toggle stato
  const onBack = scheda.toggleBackView !== false; // default true
  const btn = el('toggleFrontBack');
  if (btn) {
    btn.setAttribute('aria-pressed', onBack ? 'true' : 'false');
    btn.classList.toggle('on-back', onBack);
    btn.classList.toggle('on-front', !onBack);
  }
  const tfbFront = el('tfbFront');
  const tfbBack = el('tfbBack');
  if (tfbFront) tfbFront.classList.toggle('active', !onBack);
  if (tfbBack) tfbBack.classList.toggle('active', onBack);

  // Blocca inserimento/modifica sul Back se toggle su Front
  colonneVista().filter(isBackCol).forEach(c => {
    const btnAddBack = document.querySelector(`.btn-add-riga[data-col="${c}"]`);
    if (btnAddBack) {
      btnAddBack.disabled = !onBack;
      btnAddBack.title = onBack
        ? 'Aggiungi movimento sul Back'
        : 'Imposta il toggle su Back per inserire posizioni sul Back';
    }
    const colBack = el('col' + colPag(c));
    if (colBack) colBack.classList.toggle('back-locked', !onBack);
  });

  // Aggiorna etichette/stato dei pulsanti Comprimi/Espandi
  if (typeof syncCompressUI === 'function') syncCompressUI();
}

if (el('basisInput')) {
  el('basisInput').addEventListener('input', e => {
    const scheda = schedaAttiva();
    if (!scheda) return;
    scheda.basis = e.target.value === '' ? 0 : (parseFloat(e.target.value) || 0);
    // Il basis entra nello spot del Back: cambia P&L, prezzi Front e grafico
    colonneVista().filter(isBackCol).forEach(c => renderMovimenti(c));
    calcolaTutto();
  });
}

// Vol ATM Back: il valore digitato nell'header va salvato sulla scheda attiva (persiste al salvataggio)
if (el('volAtmBack')) {
  el('volAtmBack').addEventListener('input', e => {
    const scheda = schedaAttiva();
    if (!scheda) return;
    scheda.volAtmBack = e.target.value;
    calcolaTutto();
  });
}

if (el('toggleFrontBack')) {
  el('toggleFrontBack').addEventListener('click', () => {
    const scheda = schedaAttiva();
    if (!scheda) return;
    scheda.toggleBackView = !(scheda.toggleBackView !== false);
    syncFrontBackUI();
    colonneVista().filter(isBackCol).forEach(c => renderMovimenti(c));
    completaRigheFuturesInAttesa();
    autosalva(); // lo stato del toggle resta anche chiudendo la pagina
  });
}

// ============================================================
// FILTRO SOLO OPZIONI APERTE
// ============================================================
if (el('soloAperteToggle')) {
  el('soloAperteToggle').addEventListener('change', e => {
    const scheda = schedaAttiva();
    if (!scheda) return;
    scheda.soloAperte = e.target.checked;
    calcolaTutto();
  });
}

// ============================================================
// COMPRIMI / ESPANDI CHIUSE e APERTE (per colonna Front/Back)
// ============================================================
function syncCompressUI(col) {
  const scheda = schedaAttiva();
  if (!scheda) return;
  const cols = col ? [col] : colonneVista();
  cols.forEach(c => {
    const btnC = el('btnComprimiChiuse' + colPag(c));
    const btnA = el('btnComprimiAperte' + colPag(c));
    const chiuseOn = !!(scheda['comprimiChiuse' + c]);
    const aperteOn = !!(scheda['comprimiAperte' + c]);
    if (btnC) {
      btnC.textContent = chiuseOn ? 'Espandi chiuse' : 'Comprimi chiuse';
      btnC.classList.toggle('active', chiuseOn);
      btnC.setAttribute('aria-pressed', chiuseOn ? 'true' : 'false');
    }
    if (btnA) {
      btnA.textContent = aperteOn ? 'Espandi aperte' : 'Comprimi aperte';
      btnA.classList.toggle('active', aperteOn);
      btnA.setAttribute('aria-pressed', aperteOn ? 'true' : 'false');
    }
  });
}

el('btnComprimiOpzioni').addEventListener('click', () => comprimiOpzioniChiuse(!schedaAttiva().opzioniChiuseCompresse));

document.querySelectorAll('.compress-btn[data-col]').forEach(btn => {
  btn.addEventListener('click', () => {
    const scheda = schedaAttiva();
    if (!scheda) return;
    const col = chiaveDaPagina(btn.dataset.col); // il pulsante porta la colonna della pagina
    const kind = btn.dataset.kind; // 'chiuse' | 'aperte'
    const key = (kind === 'chiuse' ? 'comprimiChiuse' : 'comprimiAperte') + col;
    impostaCompressione(key, !scheda[key]); // vale anche per le comparazioni dopo
    renderMovimenti(col);
    // Nessun ricalcolo necessario: è solo visuale (ma va salvato)
    autosalva();
  });
});

// ============================================================
// ALTRI EVENTI
// ============================================================
// «+» sotto l'ultima riga di una colonna futures (al posto della barra
// «+ Aggiungi movimento»): il pulsante è creato da renderMovimenti
function aggiungiMovimentoFutures(col) {
  // Blocco: non permettere inserimento sul Back se toggle è su Front
  if (isBackCol(col)) {
    const scheda = schedaAttiva();
    if (scheda && scheda.toggleBackView === false) {
      alert('Imposta il toggle su Back per inserire posizioni sul Back (prezzi reali).');
      return;
    }
  }
  // Senza ticker non c'è il moltiplicatore: prima si sceglie lo strumento
  if ((schedaAttiva()['tipo' + col] || '-') === '-') {
    alert('Scegli prima il ticker in testa alla colonna.');
    return;
  }
  schedaAttiva()[col].push(nuovoMovimentoFutures('LONG'));
  renderMovimenti(col); calcolaTutto();
}

// Apertura di una colonna futures dal menu «Colonne»: se è vuota si crea subito
// la prima riga (come il «+» sotto le righe). Senza ticker la riga resta
// in attesa e si crea appena si sceglie il ticker. Valgono le stesse regole
// del pulsante (ticker obbligatorio, Back solo con toggle su Back).
const righeFuturesInAttesa = new WeakMap(); // scheda → Set di colonne in attesa
function rigaAutomaticaFutures(col) {
  const s = schedaAttiva();
  if (!s || !Array.isArray(s[col]) || s[col].length > 0) return true;
  if (isBackCol(col) && s.toggleBackView === false) return false;
  if ((s['tipo' + col] || '-') === '-') return false;
  s[col].push(nuovoMovimentoFutures('LONG'));
  renderMovimenti(col); calcolaTutto();
  return true;
}
function colonnaFuturesAperta(col, aperta) {
  const s = schedaAttiva();
  if (!s) return;
  if (!righeFuturesInAttesa.has(s)) righeFuturesInAttesa.set(s, new Set());
  const attesa = righeFuturesInAttesa.get(s);
  if (!aperta) { attesa.delete(col); return; }
  if (rigaAutomaticaFutures(col)) attesa.delete(col); else attesa.add(col);
}
function completaRigheFuturesInAttesa() {
  const s = schedaAttiva();
  const attesa = s && righeFuturesInAttesa.get(s);
  if (!attesa) return;
  Array.from(attesa).forEach(col => { if (rigaAutomaticaFutures(col)) attesa.delete(col); });
}

// Crea una nuova opzione con il lato scelto dal pulsante (Front o Back).
// Il lato è fissato alla creazione e non è modificabile dalla riga.
function creaOpzione(lato) {
  const strumento = strumentoOpzSelezionato();
  if (!strumento || strumento === '-') {
    alert('Scegli prima il ticker delle opzioni.');
    return;
  }
  schedaAttiva().opzioni.push({
    attivo: true, strumento: strumento,
    lato: lato,
pos: 'SELL', tipo: 'PUT', qta: '', assgn: false,
strike: '', rlzd: '', premio: '', vol: '',
scadenza: '',
    stato: 'APERTA'
  });
  renderOpzioni(); calcolaTutto();
}

el('btnAddOpzione').addEventListener('click', () => creaOpzione('FRONT'));
if (el('btnAddOpzioneBack')) {
  el('btnAddOpzioneBack').addEventListener('click', () => creaOpzione('BACK'));
}

el('btnCreaComp').addEventListener('click', creaComparazione);
// reset() senza argomenti: chiede sempre conferma (l'evento del click non deve contare come «salta»)
el('btnReset').addEventListener('click', () => reset());

if (el('btnSalvaCome')) el('btnSalvaCome').addEventListener('click', () => salvaConNome(el('nomeStrategia').value));
if (el('nomeStrategia')) el('nomeStrategia').addEventListener('input', e => {
  const inp = e.target;
  const pos = inp.selectionStart;
  inp.value = inp.value.toUpperCase();
  inp.setSelectionRange(pos, pos);
});

// ============================================================
// MODALE SCELTA STRATEGIA (carica / elimina)
// ============================================================
// Il menu a tendina è stato rimosso: il pulsante «Carica da cloud»
// apre una finestra di scelta; la conferma carica la strategia
// selezionata. Anche «Elimina» usa la stessa finestra (conferma: Elimina).
let _modaleStrategieModo = 'carica';
let _modaleStrategieSelezione = null;

async function apriModaleStrategie(modo) {
  if (!(await richiediAccesso(modo === 'elimina'
    ? 'Accedi per eliminare una strategia dal cloud.'
    : 'Accedi per aprire le tue strategie nel cloud.'))) return;
  _modaleStrategieModo = modo || 'carica';
  _modaleStrategieSelezione = null;
  const ov = el('modalStrategieOverlay');
  if (!ov) return;

  const isElimina = _modaleStrategieModo === 'elimina';

  const titolo = el('modalStrategieTitolo');
  if (titolo) titolo.textContent = isElimina
    ? 'Elimina strategia salvata'
    : 'Carica strategia da cloud';

  const sub = el('modalStrategieSub');
  if (sub) sub.textContent = isElimina
    ? 'Seleziona la strategia da eliminare in modo permanente'
    : 'Seleziona una strategia, poi conferma';

  const conferma = el('modalStrategieConferma');
  if (conferma) {
    conferma.textContent = isElimina ? 'Elimina' : 'Carica';
    conferma.disabled = true;
    conferma.classList.toggle('danger', isElimina);
    conferma.classList.toggle('primary', !isElimina);
  }

  const cerca = el('modalStrategieCerca');
  if (cerca) cerca.value = '';

  // Si apre sul conto della strategia corrente (nuova o da classificare: Reali)
  contoLista = (stato.conto === 'reale' || stato.conto === 'demo') ? stato.conto : 'reale';

  ov.style.display = 'flex';
  ov.setAttribute('aria-hidden', 'false');
  renderListaSalvate('').then(() => {
    _modaleEvidenziaSelezione();
    if (cerca) cerca.focus();
  });
}

function chiudiModaleStrategie() {
  const ov = el('modalStrategieOverlay');
  if (ov) {
    ov.style.display = 'none';
    ov.setAttribute('aria-hidden', 'true');
  }
  _modaleStrategieSelezione = null;
}

function _modaleEvidenziaSelezione() {
  const box = el('modalListaStrategie');
  if (box) {
    box.querySelectorAll('.strategia-row').forEach(r => {
      const sel = r.dataset.nome === _modaleStrategieSelezione;
      r.classList.toggle('selected', sel);
      // Feedback visivo diretto (inline style, immune a conflitti CSS)
      r.style.background = sel ? 'rgba(79,140,255,.22)' : '';
      r.style.borderLeft = sel ? '4px solid var(--accent, #4f8cff)' : '4px solid transparent';
      r.style.color = sel ? 'var(--text, #e6e8ee)' : '';
      r.style.fontWeight = sel ? '700' : '';
      // Aggiorna solo il nome (la sparkline nella riga non viene toccata)
      const nm = r.querySelector('.strategia-nome');
      if (nm) nm.textContent = (sel ? '✓ ' : '') + r.dataset.nome;
    });
  }
  const conferma = el('modalStrategieConferma');
  if (conferma) conferma.disabled = !_modaleStrategieSelezione;
}

async function _modaleConfermaAzione() {
  const nome = _modaleStrategieSelezione;
  if (!nome) return;
  if (_modaleStrategieModo === 'elimina') {
    // Annulla nella conferma: nessuna eliminazione, la pagina resta com'è
    if (!(await eliminaSalvato(nome))) return;
    chiudiModaleStrategie();
    // azzera la pagina di lavoro come «Reset», senza una seconda conferma
    reset(true);
  } else {
    chiudiModaleStrategie();
    await caricaSalvato(nome);
  }
}

if (el('btnCaricaSalvato')) el('btnCaricaSalvato').addEventListener('click', () => apriModaleStrategie('carica'));
if (el('btnEliminaSalvato')) el('btnEliminaSalvato').addEventListener('click', () => apriModaleStrategie('elimina'));
if (el('modalStrategieAnnulla')) el('modalStrategieAnnulla').addEventListener('click', chiudiModaleStrategie);
if (el('modalStrategieOverlay')) el('modalStrategieOverlay').addEventListener('click', e => {
  if (e.target === e.currentTarget) chiudiModaleStrategie();
});
if (el('modalStrategieConferma')) el('modalStrategieConferma').addEventListener('click', _modaleConfermaAzione);
let _ricercaSeq = 0;
if (el('modalStrategieCerca')) el('modalStrategieCerca').addEventListener('input', e => {
  const seq = ++_ricercaSeq;
  renderListaSalvate(e.target.value).then(() => {
    if (seq === _ricercaSeq) _modaleEvidenziaSelezione();
  });
});
// Schede Reali / Demo / Da classificare: cambiando scheda la selezione si azzera
const _tabsConto = el('modalContoTabs');
if (_tabsConto) _tabsConto.addEventListener('click', e => {
  const t = e.target.closest('[data-conto]');
  if (!t || t.dataset.conto === contoLista) return;
  contoLista = t.dataset.conto;
  _modaleStrategieSelezione = null;
  const seq = ++_ricercaSeq;
  renderListaSalvate(el('modalStrategieCerca') ? el('modalStrategieCerca').value : '').then(() => {
    if (seq === _ricercaSeq) _modaleEvidenziaSelezione();
  });
});
const _boxModaleStrategie = el('modalListaStrategie');
if (_boxModaleStrategie) {
  _boxModaleStrategie.addEventListener('click', e => {
    const r = e.target.closest('.strategia-row');
    if (!r) return;
    _modaleStrategieSelezione = r.dataset.nome;
    _modaleEvidenziaSelezione();
  });
  _boxModaleStrategie.addEventListener('dblclick', e => {
    const r = e.target.closest('.strategia-row');
    if (!r) return;
    _modaleStrategieSelezione = r.dataset.nome;
    _modaleConfermaAzione();
  });
}
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') chiudiModaleStrategie();
});

// ============================================================
// CONTO DELLA STRATEGIA — Reale / Demo, scelto nella finestra di salvataggio
// ============================================================
// Etichetta REALE / DEMO accanto al titolo e bordo del nome nel colore del conto
function aggiornaConto() {
  const c = stato.conto;
  document.body.classList.toggle('conto-reale', c === 'reale');
  document.body.classList.toggle('conto-demo', c === 'demo');
  // Etichetta TARGET: strategia reale che concorre al target mensile
  const bt = el('badgeTarget');
  if (bt) bt.hidden = !(c === 'reale' && stato.target);
  // Righe «Al mese» e «Quota del target» nel riepilogo
  if (window.targetMensile) window.targetMensile.aggiornaQuota();
  const badge = el('badgeConto');
  if (!badge) return;
  badge.hidden = c !== 'reale' && c !== 'demo';
  badge.className = 'badge-conto' + (c ? ' ' + c : '');
  badge.textContent = c === 'demo' ? 'DEMO' : (c === 'reale' ? 'REALE' : '');
  badge.title = c === 'demo' ? 'Stai lavorando su una strategia del conto demo'
    : (c === 'reale' ? 'Stai lavorando su una strategia del conto reale' : '');
}

// Target mensile: la spunta è ammessa con almeno un'opzione con scadenza
// nell'ultima scheda (profitto a scadenza stimabile → in corso), oppure se la
// strategia è chiusa (nessuna posizione aperta: es. azioni vendute → realizzato).
// Azioni o futures ancora aperti senza opzioni non hanno tempo: niente spunta.
function strategiaSenzaPosizioni(s) {
  if (!s) return false;
  const opzAperte = (s.opzioni || []).some(o => o && o.attivo !== false && o.stato !== 'CHIUSA' && (parseFloat(o.qta) || 0) > 0);
  if (opzAperte) return false;
  const rc = calcolaTutteLeColonne(s);
  return !COLONNE_FUT.some(c => rc[c] && rc[c].tipo && rc[c].tipo !== '-' && rc[c].qtaNetta);
}
function puoContareNelTarget() {
  const ultima = stato.schede[stato.schede.length - 1];
  const conScadenza = !!(ultima && Array.isArray(ultima.opzioni)
    && ultima.opzioni.some(o => o && o.stato !== 'CHIUSA' && o.scadenza));
  return conScadenza || strategiaSenzaPosizioni(ultima);
}

// Finestra di salvataggio: Reale o Demo (il conto attuale è evidenziato); il clic salva
let _contoNomeDaSalvare = '';
function apriSceltaConto(nome) {
  const ov = el('modalContoOverlay');
  if (!ov) return;
  _contoNomeDaSalvare = nome;
  if (el('modalContoTitolo')) el('modalContoTitolo').textContent = 'Salva «' + nome + '» in cloud';
  // Spunta «Conta nel target mensile»: parte dal valore della strategia
  const tgt = el('salvaTarget');
  if (tgt) {
    const ammessa = puoContareNelTarget();
    tgt.disabled = !ammessa;
    tgt.checked = ammessa && !!stato.target;
    tgt.closest('.conto-target').classList.toggle('disattiva', !ammessa);
    const chiusa = ammessa && strategiaSenzaPosizioni(stato.schede[stato.schede.length - 1]);
    el('salvaTargetNota').textContent = !ammessa
      ? 'Azioni e futures senza opzioni: la spunta si attiva quando la posizione è chiusa (il profitto entra nel realizzato).'
      : (chiusa
        ? 'Posizione chiusa: il P&L entra nel realizzato del target. Vale solo con il conto Reale.'
        : 'Vale solo con il conto Reale: se salvi in Demo non conta.');
  }
  let attuale = null;
  document.querySelectorAll('#modalContoScelta .conto-opzione').forEach(b => {
    const on = b.dataset.conto === stato.conto;
    b.classList.toggle('attuale', on);
    if (on) attuale = b;
  });
  if (el('modalContoSub')) el('modalContoSub').textContent = attuale
    ? 'In quale conto va questa strategia? Quello attuale è evidenziato: Invio per confermarlo.'
    : 'In quale conto va questa strategia?';
  ov.style.display = 'flex';
  ov.setAttribute('aria-hidden', 'false');
  // Invio conferma il conto attuale
  if (attuale) attuale.focus();
}
function _sceltaContoAperta() {
  const ov = el('modalContoOverlay');
  return !!ov && ov.style.display !== 'none';
}
function chiudiSceltaConto() {
  const ov = el('modalContoOverlay');
  if (!ov) return;
  ov.style.display = 'none';
  ov.setAttribute('aria-hidden', 'true');
}
if (el('modalContoScelta')) el('modalContoScelta').addEventListener('click', e => {
  const b = e.target.closest('.conto-opzione');
  if (!b) return;
  const tgt = el('salvaTarget');
  chiudiSceltaConto();
  salvaConNome(_contoNomeDaSalvare, b.dataset.conto, !!(tgt && tgt.checked && !tgt.disabled));
});
if (el('modalContoAnnulla')) el('modalContoAnnulla').addEventListener('click', chiudiSceltaConto);
if (el('modalContoOverlay')) el('modalContoOverlay').addEventListener('click', e => {
  if (e.target === e.currentTarget) chiudiSceltaConto();
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && _sceltaContoAperta()) chiudiSceltaConto();
});
aggiornaConto();

// ============================================================
// NOTE DELLA STRATEGIA — appunti liberi salvati con la strategia
// ============================================================
// Evidenzia il pulsante «Note» quando ci sono appunti e ne mostra l'inizio nel tooltip
function aggiornaPulsanteNote() {
  const b = el('btnNote');
  if (!b) return;
  const testo = (stato.note || '').trim();
  b.classList.toggle('ha-note', !!testo);
  b.title = testo
    ? 'Note della strategia:\n' + (testo.length > 200 ? testo.slice(0, 200) + '…' : testo)
    : 'Appunti della strategia (profitto, margine, idee…): si salvano insieme alla strategia';
}

function apriModaleNote() {
  const ov = el('modalNoteOverlay');
  if (!ov) return;
  const nome = el('nomeStrategia') ? el('nomeStrategia').value.trim() : '';
  if (el('modalNoteTitolo')) el('modalNoteTitolo').textContent = nome ? 'Note — ' + nome : 'Note';
  const ta = el('noteTesto');
  if (ta) ta.value = stato.note || '';
  ov.style.display = 'flex';
  ov.setAttribute('aria-hidden', 'false');
  if (ta) { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); }
}

function _modaleNoteAperta() {
  const ov = el('modalNoteOverlay');
  return !!ov && ov.style.display !== 'none';
}

function chiudiModaleNote() {
  const ov = el('modalNoteOverlay');
  if (!ov) return;
  ov.style.display = 'none';
  ov.setAttribute('aria-hidden', 'true');
}

// Annulla: se il testo è cambiato chiede conferma prima di perdere le modifiche
function annullaModaleNote() {
  const ta = el('noteTesto');
  const cambiato = ta && ta.value !== (stato.note || '');
  if (cambiato && !confirm('Chiudere senza salvare le modifiche alle note?')) return;
  chiudiModaleNote();
}

function salvaModaleNote() {
  const ta = el('noteTesto');
  stato.note = ta ? ta.value : '';
  aggiornaPulsanteNote();
  autosalva();
  chiudiModaleNote();
  mostraStatus('✓ Note aggiornate — «Salva in cloud» per conservarle nella strategia');
}

if (el('btnNote')) el('btnNote').addEventListener('click', apriModaleNote);
if (el('noteAnnulla')) el('noteAnnulla').addEventListener('click', annullaModaleNote);
if (el('noteSalva')) el('noteSalva').addEventListener('click', salvaModaleNote);
// Ctrl/Cmd + Invio salva; Esc equivale ad Annulla
if (el('noteTesto')) el('noteTesto').addEventListener('keydown', e => {
  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); salvaModaleNote(); }
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && _modaleNoteAperta()) annullaModaleNote();
});
aggiornaPulsanteNote();

// Legge il file scelto dall'input e lo passa a importaDaJson
function importaDaInputFile(file) {
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (e) => {
    try {
      importaDaJson(e.target.result);
    } catch (err) {
      mostraStatus('File JSON non valido o corrotto', true);
    }
  };
  reader.onerror = () => mostraStatus('Errore durante la lettura del file', true);
  reader.readAsText(file);
}

if (el('btnEsporta')) el('btnEsporta').addEventListener('click', esportaFile);
if (el('btnImporta')) el('btnImporta').addEventListener('click', () => el('fileImporta').click());
if (el('fileImporta')) el('fileImporta').addEventListener('change', e => {
  const f = e.target.files && e.target.files[0];
  if (f) importaDaInputFile(f);
  e.target.value = '';
});

const btnModalitaZoom = el('btnModalitaZoom');
if (btnModalitaZoom) btnModalitaZoom.addEventListener('click', () => {
  rotellaZoomAttiva = !rotellaZoomAttiva;
  btnModalitaZoom.textContent = rotellaZoomAttiva ? 'Scroll zoom: ON' : 'Scroll zoom: OFF';
  btnModalitaZoom.classList.toggle('primary', rotellaZoomAttiva);
});

// NOTA (fix avvio): qui c'era `renderListaSalvate('')`, che a OGNI apertura
// di pagina scaricava da Supabase tutte le strategie salvate e calcolava
// le anteprime sparkline della modale. La lista ora viene scaricata e
// costruita SOLO quando la modale viene aperta (vedi apriModaleStrategie).

// Margine digitabile → ricalcola ROI
if (el('margineInput')) {
  el('margineInput').addEventListener('input', () => {
    // salva nella scheda attiva
    const s = schedaAttiva();
    if (s) {
      if (!s.par) s.par = {};
      s.par.margine = el('margineInput').value;
    }
    calcolaTutto();
  });
}

