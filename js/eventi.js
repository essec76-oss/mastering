// eventi.js — binding degli eventi interfaccia
// Parte di Mastering (già app.js): l ordine di caricamento è definito in index.html.
// v30 — 4 colonne: front_1, front_2, back_1, back_2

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

if (typeof MOLTIPLICATORI !== 'undefined') {
  Object.entries(COMMODITIES).forEach(([k, v]) => {
    MOLTIPLICATORI[k] = v.molt;
  });
}

// ============================================================
// EVENTI BASE
// ============================================================
el('prezzoSpot').addEventListener('input', () => {
  COLONNE.forEach(col => aggiornaCalcolati(col));
  calcolaTutto();
});
el('riskFree').addEventListener('input', () => {
  calcolaTutto();
});
if (el('volAtm')) el('volAtm').addEventListener('input', () => {
  calcolaTutto();
});
if (el('divYield')) el('divYield').addEventListener('input', () => {
  calcolaTutto();
});
if (el('cash')) el('cash').addEventListener('input', () => {
  stato.cash = parseFloat(el('cash').value) || 0;
  aggiornaStileCash();
  calcolaTutto();
});
if (el('dataAnalisi')) el('dataAnalisi').addEventListener('change', () => {
  calcolaTutto();
});

if (el('showExpiryCorrente'))   el('showExpiryCorrente').addEventListener('change',   () => redrawChartFromView());
if (el('showNowCorrente'))      el('showNowCorrente').addEventListener('change',      () => redrawChartFromView());
if (el('showExpiryPrecedente')) el('showExpiryPrecedente').addEventListener('change', () => redrawChartFromView());
if (el('showNowPrecedente'))    el('showNowPrecedente').addEventListener('change',    () => redrawChartFromView());
if (el('showBE'))     el('showBE').addEventListener('change', () => redrawChartFromView());
if (el('showSigma'))  el('showSigma').addEventListener('change', () => redrawChartFromView());
if (el('nSD'))        el('nSD').addEventListener('change', () => redrawChartFromView());

// ============================================================
// GESTIONE TICKER / SOTTOTITOLO
// ============================================================
function descriviCommodity(ticker) {
  const c = COMMODITIES[ticker];
  if (!c) return ticker + ' futures — metodo prezzo medio (IBKR)';
  return ticker + ' — ' + c.nome + ' futures (×' + c.molt + ') — metodo prezzo medio (IBKR)';
}

function propagaTickerCommodity(ticker, sourceCol) {
  const scheda = schedaAttiva();
  COLONNE.forEach(col => { scheda['tipo' + col] = ticker; });
  scheda.strumentoOpzioni = ticker;

  COLONNE.forEach(col => {
    if (sourceCol !== col && el('tipo' + col)) el('tipo' + col).value = ticker;
  });
  if (sourceCol !== 'OPZ' && el('strumentoOpzioni')) el('strumentoOpzioni').value = ticker;

  const sub = el('subtitle');
  if (sub) sub.textContent = descriviCommodity(ticker);
}

COLONNE.forEach(col => {
  const sel = el('tipo' + col);
  if (!sel) return;
  sel.addEventListener('change', e => {
    schedaAttiva()['tipo' + col] = e.target.value;
    if (stato.modalita === 'futures-commodities') {
      propagaTickerCommodity(e.target.value, col);
    }
    renderMovimenti(col); calcolaTutto();
  });
});

el('strumentoOpzioni').addEventListener('change', e => {
  schedaAttiva().strumentoOpzioni = e.target.value;
  if (stato.modalita === 'futures-commodities') {
    propagaTickerCommodity(e.target.value, 'OPZ');
  }
  renderOpzioni();
  calcolaTutto();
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

function setUIBloccata(locked) {
  document.body.classList.toggle('modalita-locked', !!locked);
  const sub = el('subtitle');
  if (locked && sub) {
    sub.textContent = 'Seleziona un asset per iniziare — Azioni, Futures su indici o Commodities';
  }
  const salvaIds = ['nomeStrategia', 'btnSalvaCome', 'btnEsporta'];
  salvaIds.forEach(id => {
    const n = el(id);
    if (n) n.disabled = !!locked;
  });
  if (locked && el('nomeStrategia')) el('nomeStrategia').value = '';
}

function applicaModalita(mod) {
  const valore = (mod == null ? '' : String(mod)).trim();
  stato.modalita = valore;

  if (!valore) {
    setUIBloccata(true);
    if (el('modalitaGlobale') && el('modalitaGlobale').value !== '') {
      el('modalitaGlobale').value = '';
    }
    return;
  }

  setUIBloccata(false);
  const selOpz = el('strumentoOpzioni');
  const sub = el('subtitle');
  const scheda = schedaAttiva();

  if (stato.modalita === 'azioni') {
    COLONNE.forEach(col => {
      const sel = el('tipo' + col);
      _riempiSelectTipo(sel, [{ value: 'X', label: 'AZIONI' }], 'X');
      if (sel) sel.disabled = true;
      scheda['tipo' + col] = 'X';
    });
    if (selOpz) {
      selOpz.innerHTML = '<option value="AZIONI">AZIONI</option>';
      selOpz.value = 'AZIONI';
      selOpz.disabled = true;
    }
    scheda.strumentoOpzioni = 'AZIONI';
    stato.schede.forEach(s => {
      COLONNE.forEach(col => { s['tipo' + col] = 'X'; });
      s.strumentoOpzioni = 'AZIONI';
    });
    if (sub) sub.textContent = 'Azioni — simulatore azioni + opzioni su azioni — metodo prezzo medio (IBKR)';

  } else if (stato.modalita === 'futures-indici') {
    const optsIndici = [
      { value: '-', label: '-' },
      { value: 'NES', label: 'NES' },
      { value: 'MES', label: 'MES' },
      { value: 'ES', label: 'ES' }
    ];
    COLONNE.forEach(col => {
      const sel = el('tipo' + col);
      const curTipo = scheda['tipo' + col];
      const cur = (curTipo === 'X' || COMMODITIES[curTipo]) ? (isColonnaBack(col) ? 'MES' : 'NES') : (curTipo || (isColonnaBack(col) ? 'MES' : 'NES'));
      _riempiSelectTipo(sel, optsIndici, cur);
      if (sel) sel.disabled = false;
      scheda['tipo' + col] = sel ? sel.value : cur;
    });
    if (selOpz) {
      selOpz.innerHTML = '<option value="MES">MES</option><option value="ES">ES</option>';
      const curOpz = (scheda.strumentoOpzioni === 'AZIONI') ? 'MES' : (scheda.strumentoOpzioni || 'MES');
      selOpz.value = (curOpz === 'ES') ? 'ES' : 'MES';
      selOpz.disabled = false;
    }
    scheda.strumentoOpzioni = selOpz ? selOpz.value : 'MES';
    if (sub) sub.textContent = 'NES / MES / ES — Nano, Micro & E-mini futures ES500 — metodo prezzo medio (IBKR)';

  } else if (stato.modalita === 'futures-commodities') {
    const optsComm = Object.keys(COMMODITIES).map(k => ({
      value: k, label: k + ' (×' + COMMODITIES[k].molt + ')'
    }));

    const tipo0 = scheda.tipofront_1 || scheda.tipoNES;
    const curTicker = (COMMODITIES[tipo0] && tipo0 !== 'X') ? tipo0 : 'ZW';

    COLONNE.forEach(col => {
      const sel = el('tipo' + col);
      _riempiSelectTipo(sel, optsComm, curTicker);
      if (sel) sel.disabled = false;
      scheda['tipo' + col] = curTicker;
    });
    _riempiSelectTipo(selOpz, optsComm, curTicker);
    if (selOpz) selOpz.disabled = false;
    scheda.strumentoOpzioni = curTicker;

    stato.schede.forEach(s => {
      COLONNE.forEach(col => {
        if (!COMMODITIES[s['tipo' + col]]) s['tipo' + col] = curTicker;
      });
      if (!COMMODITIES[s.strumentoOpzioni]) s.strumentoOpzioni = curTicker;
    });

    if (sub) sub.textContent = descriviCommodity(curTicker);
  }

  COLONNE.forEach(col => renderMovimenti(col));
  renderOpzioni();
  calcolaTutto();
}

if (el('modalitaGlobale')) {
  el('modalitaGlobale').addEventListener('change', e => {
    applicaModalita(e.target.value);
  });
  applicaModalita(el('modalitaGlobale').value || stato.modalita || '');
}

// ============================================================
// FRONT / BACK — basis + toggle visuale
// ============================================================
function syncFrontBackUI() {
  const scheda = schedaAttiva();
  if (!scheda) return;

  const soloAp = el('soloAperteToggle');
  if (soloAp) soloAp.checked = !!scheda.soloAperte;

  const basisEl = el('basisInput');
  if (basisEl && document.activeElement !== basisEl) {
    basisEl.value = (scheda.basis != null && scheda.basis !== '') ? scheda.basis : 0;
  }

  const onBack = scheda.toggleBackView !== false;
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

  COLONNE_BACK.forEach(col => {
    const btnAdd = document.querySelector('.btn-add[data-col="' + col + '"]');
    if (btnAdd) {
      btnAdd.disabled = !onBack;
      btnAdd.title = onBack
        ? 'Aggiungi movimento sul Back'
        : 'Imposta il toggle su Back per inserire posizioni sul Back';
    }
    const colEl = el('col' + col);
    if (colEl) colEl.classList.toggle('back-locked', !onBack);
  });

  if (typeof syncCompressUI === 'function') syncCompressUI();
}

if (el('basisInput')) {
  el('basisInput').addEventListener('input', e => {
    const scheda = schedaAttiva();
    if (!scheda) return;
    scheda.basis = e.target.value === '' ? 0 : (parseFloat(e.target.value) || 0);
    COLONNE_BACK.forEach(col => renderMovimenti(col));
    calcolaTutto();
  });
}

if (el('toggleFrontBack')) {
  el('toggleFrontBack').addEventListener('click', () => {
    const scheda = schedaAttiva();
    if (!scheda) return;
    scheda.toggleBackView = !(scheda.toggleBackView !== false);
    syncFrontBackUI();
    COLONNE_BACK.forEach(col => renderMovimenti(col));
  });
}

if (el('soloAperteToggle')) {
  el('soloAperteToggle').addEventListener('change', e => {
    const scheda = schedaAttiva();
    if (!scheda) return;
    scheda.soloAperte = e.target.checked;
    calcolaTutto();
  });
}

function syncCompressUI(col) {
  const scheda = schedaAttiva();
  if (!scheda) return;
  const cols = col ? [col] : COLONNE;
  cols.forEach(c => {
    const btnC = el('btnComprimiChiuse' + c);
    const btnA = el('btnComprimiAperte' + c);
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

document.querySelectorAll('.compress-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    const scheda = schedaAttiva();
    if (!scheda) return;
    const col = btn.dataset.col;
    const kind = btn.dataset.kind;
    const key = (kind === 'chiuse' ? 'comprimiChiuse' : 'comprimiAperte') + col;
    scheda[key] = !scheda[key];
    renderMovimenti(col);
  });
});

document.querySelectorAll('.btn-add[data-col]').forEach(btn => {
  btn.addEventListener('click', () => {
    const col = btn.dataset.col;
    if (isColonnaBack(col)) {
      const scheda = schedaAttiva();
      if (scheda && scheda.toggleBackView === false) {
        alert('Imposta il toggle su Back per inserire posizioni sul Back (prezzi reali).');
        return;
      }
    }
    schedaAttiva()[col].push(nuovoMovimentoFutures('LONG'));
    renderMovimenti(col); calcolaTutto();
  });
});

function creaOpzione(lato) {
  schedaAttiva().opzioni.push({
    attivo: true, strumento: strumentoOpzSelezionato(),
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
el('btnReset').addEventListener('click', reset);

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
let _modaleStrategieModo = 'carica';
let _modaleStrategieSelezione = null;

function apriModaleStrategie(modo) {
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
      r.setAttribute('aria-selected', sel ? 'true' : 'false');
    });
  }
  const conferma = el('modalStrategieConferma');
  if (conferma) conferma.disabled = !_modaleStrategieSelezione;
}

function _modaleConfermaAzione() {
  const nome = _modaleStrategieSelezione;
  if (!nome) return;
  chiudiModaleStrategie();
  if (_modaleStrategieModo === 'elimina') eliminaSalvato(nome);
  else caricaSalvato(nome);
}

if (el('btnCaricaCloud')) el('btnCaricaCloud').addEventListener('click', () => apriModaleStrategie('carica'));
if (el('btnElimina')) el('btnElimina').addEventListener('click', () => apriModaleStrategie('elimina'));
if (el('modalStrategieChiudi')) el('modalStrategieChiudi').addEventListener('click', chiudiModaleStrategie);
if (el('modalStrategieAnnulla')) el('modalStrategieAnnulla').addEventListener('click', chiudiModaleStrategie);
if (el('modalStrategieConferma')) el('modalStrategieConferma').addEventListener('click', _modaleConfermaAzione);
if (el('modalStrategieOverlay')) {
  el('modalStrategieOverlay').addEventListener('click', e => {
    if (e.target === el('modalStrategieOverlay')) chiudiModaleStrategie();
  });
}
if (el('modalStrategieCerca')) {
  el('modalStrategieCerca').addEventListener('input', e => {
    renderListaSalvate(e.target.value).then(_modaleEvidenziaSelezione);
  });
}
if (el('modalListaStrategie')) {
  el('modalListaStrategie').addEventListener('click', e => {
    const row = e.target.closest('.strategia-row');
    if (!row) return;
    _modaleStrategieSelezione = row.dataset.nome;
    _modaleEvidenziaSelezione();
  });
  el('modalListaStrategie').addEventListener('dblclick', e => {
    const row = e.target.closest('.strategia-row');
    if (!row) return;
    _modaleStrategieSelezione = row.dataset.nome;
    _modaleConfermaAzione();
  });
}

if (el('btnEsporta')) el('btnEsporta').addEventListener('click', esportaFile);
if (el('btnImporta')) el('btnImporta').addEventListener('click', () => {
  const inp = el('inputImporta');
  if (inp) inp.click();
});
if (el('inputImporta')) el('inputImporta').addEventListener('change', importaDaInputFile);

// ============================================================
// SCADENZE OPZIONI HELPERS
// ============================================================
function dateToIso(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return y + '-' + m + '-' + day;
}

function terzoVenerdi(year, month0) {
  const d = new Date(year, month0, 1);
  let count = 0;
  while (d.getMonth() === month0) {
    if (d.getDay() === 5) {
      count++;
      if (count === 3) return new Date(d);
    }
    d.setDate(d.getDate() + 1);
  }
  return null;
}

function prossimaScadenzaFront(fromDate) {
  const d = fromDate ? new Date(fromDate + 'T00:00:00') : new Date();
  let y = d.getFullYear();
  let m = d.getMonth();
  for (let i = 0; i < 24; i++) {
    const tv = terzoVenerdi(y, m);
    if (tv && tv >= d) return dateToIso(tv);
    m++;
    if (m > 11) { m = 0; y++; }
  }
  return dateToIso(d);
}

function scadenzaFrontIso(scheda) {
  const ops = (scheda && scheda.opzioni) || [];
  const fronts = ops.filter(o => o && o.attivo !== false && o.lato !== 'BACK' && o.scadenza)
    .map(o => o.scadenza).sort();
  return fronts[0] || null;
}

function erroreScadenzaLato(lato, scadenza, scheda) {
  if (!scadenza) return null;
  const front = scadenzaFrontIso(scheda);
  if (lato === 'BACK' && front && scadenza <= front) {
    return 'La scadenza Back deve essere successiva alla scadenza Front (' + front + ').';
  }
  return null;
}

function scadenzaDefaultPerLato(lato, scheda) {
  let iso = prossimaScadenzaFront();
  if (lato === 'BACK') {
    const front = scadenzaFrontIso(scheda);
    if (front && iso <= front) {
      const f = new Date(front + 'T00:00:00');
      f.setDate(f.getDate() + 1);
      iso = dateToIso(f);
    }
  }
  return iso;
}
