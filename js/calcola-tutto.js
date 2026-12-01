// calcola-tutto.js — ricalcolo globale e header di riepilogo
// Parte di Mastering (già app.js): l ordine di caricamento è definito in index.html.
// v30 — 4 colonne: front_1, front_2, back_1, back_2

// ============================================================
// CALCOLA TUTTO
// ============================================================
function calcolaTutto() {
  const scheda = schedaAttiva();

  // v26 — Modello transazionale: ricalcola gli stati (APERTA/CHIUSA)
  // Il campo `stato` resta nel dato per compatibilità salvataggi, ma
  // non è più editabile dall'utente (niente pulsante sulla riga).
  if (typeof ricalcolaStatiSchedaAttiva === 'function') {
    ricalcolaStatiSchedaAttiva();
  }

  // Calcola e renderizza tutte le 4 colonne
  const resByCol = {};
  COLONNE.forEach(col => {
    resByCol[col] = calcolaColonna(scheda, col);
    renderRigaTotale(col, resByCol[col]);
  });

  // Compatibilità: resNES / resMES = prima colonna Front / Back
  // (usati da chiamate legacy; pnlCombinatoAt ora usa resByCol)
  const resNES = resByCol['front_1'] || resByCol['NES'];
  const resMES = resByCol['back_1']  || resByCol['MES'];

  // v27 — il riquadro "P&L Opzioni" dell'header è stato rimosso:
  // il totale P&L NOW delle opzioni vive solo nel footer della tabella.
  // Aggiorna greche e P&L di ogni riga opzione (popola anche il footer).
  aggiornaPnlOpzioni();

  // Riepilogo minimale: PL AT NOW e PL A SCADENZA
  // AT NOW  = teorico Black-76 allo spot attuale (profitto se chiudessi ora)
  // A SCADENZA = intrinseco alle scadenze + teorico residuale (calendar)
  // Entrambi includono futures + opzioni + cash
  const spotVal = parseFloat(el('prezzoSpot').value) || 0;
  const pnlNowVal = spotVal > 0 ? pnlCombinatoAt(scheda, spotVal, 'now', resByCol) : NaN;
  const pnlScad = spotVal > 0 ? pnlCombinatoAt(scheda, spotVal, 'expiry', resByCol) : NaN;
  const pnlNowEl = el('pnlNowTot');
  pnlNowEl.textContent = formatEuro(pnlNowVal);
  pnlNowEl.className = 'rg-val big ' + (!isFinite(pnlNowVal) ? 'muted' : (pnlNowVal >= 0 ? 'green' : 'red'));
  const pnlScadEl = el('pnlScadenzaTot');
  pnlScadEl.textContent = formatEuro(pnlScad);
  pnlScadEl.className = 'rg-val big ' + (!isFinite(pnlScad) ? 'muted' : (pnlScad >= 0 ? 'green' : 'red'));

  // --- ROI = PL a scadenza / Margine ---
  // Va chiamato qui, dopo che pnlScad è stato definito.
  aggiornaROI(pnlScad);

  // v29 — PmG (Profitto medio giornaliero)
  aggiornaPmG();

  function aggiornaROI(pnlScad) {
    const input = el('margineInput');
    const out = el('roiValue');
    if (!input || !out) return;

    const margine = parseFloat(input.value);
    if (!isFinite(margine) || margine <= 0 || !isFinite(pnlScad)) {
      out.textContent = '—';
      out.className = 'rg-val muted';
      return;
    }

    const roi = (pnlScad / margine) * 100;
    out.textContent = (roi >= 0 ? '+' : '') + roi.toFixed(1) + ' %';
    out.className = 'rg-val ' + (roi >= 0 ? 'green' : 'red');
  }

  // Aggiorna anteprima payoff (tutte le schede), breakeven,
  // delta totale nel riepilogo e legenda colori
  aggiornaPayoffPreview(scheda, resByCol);
  aggiornaLegendaGrafico();

  // S back = spot Front ± Basis
  aggiornaSBack();

  // Autosave (debounce): ogni modifica viene comunque persistita
  autosalva();
}

// ============================================================
// PmG — PROFITTO MEDIO GIORNALIERO
// ============================================================
function parMatrice(matrice) {
  return (matrice && matrice.par) ? matrice.par : null;
}

function dataAnalisiInizialeMatrice(matrice) {
  const m = matrice || (typeof stato !== 'undefined' ? stato.schede[0] : null);
  if (!m) return dataOggiIso();
  const p = parMatrice(m);
  if (p && p.dataAnalisiIniziale) return p.dataAnalisiIniziale;
  if (p && p.dataAnalisi) return p.dataAnalisi;
  return el('dataAnalisi') ? el('dataAnalisi').value : dataOggiIso();
}

function giorniTotaliMatrice() {
  const matrice = stato.schede[0];
  if (!matrice || !Array.isArray(matrice.opzioni)) return 0;
  const scadenze = matrice.opzioni
    .filter(o => o && o.attivo !== false && o.scadenza)
    .map(o => new Date(o.scadenza + 'T00:00:00'))
    .filter(d => !isNaN(d.getTime()));
  if (!scadenze.length) return 0;
  const prima = new Date(Math.min(...scadenze));
  const iniziale = new Date(dataAnalisiInizialeMatrice(matrice) + 'T00:00:00');
  return Math.max(0, Math.round((prima - iniziale) / 86400000));
}

function matriceHaOpzioniAttive() {
  const matrice = stato.schede[0];
  if (!matrice || !Array.isArray(matrice.opzioni)) return false;
  return matrice.opzioni.some(o =>
    o && o.attivo !== false && o.stato !== 'CHIUSA' && o.scadenza
  );
}

function schedaHaOpzioniAttive(scheda) {
  if (!scheda || !Array.isArray(scheda.opzioni)) return false;
  return scheda.opzioni.some(o =>
    o && o.attivo !== false && o.stato !== 'CHIUSA' && o.scadenza
  );
}

function dataAnalisiInizialeScheda(scheda) {
  const p = scheda && scheda.par;
  if (p && p.dataAnalisiIniziale) return p.dataAnalisiIniziale;
  if (p && p.dataAnalisi) return p.dataAnalisi;
  return el('dataAnalisi') ? el('dataAnalisi').value : dataOggiIso();
}

function giorniTotaliScheda(scheda) {
  const scadenze = (scheda.opzioni || [])
    .filter(o => o && o.attivo !== false && o.stato !== 'CHIUSA' && o.scadenza)
    .map(o => new Date(o.scadenza + 'T00:00:00'))
    .filter(d => !isNaNd.getTime()));
  if (!scadenze.length) return 0;
  const prima = new Date(Math.min(...scadenze));
  const iniziale = new Date(dataAnalisiInizialeScheda(scheda) + 'T00:00:00');
  return Math.max(0, Math.round((prima - iniziale) / 86400000));
}

function aggiornaPmG() {
  const label = el('pmgLabel');
  const val = el('pmgValue');
  if (!label || !val) return;

  const scheda = schedaAttiva();
  const visibile = schedaHaOpzioniAttive(scheda);
  label.style.display = visibile ? '' : 'none';
  val.style.display = visibile ? '' : 'none';
  if (!visibile) return;

  const giorni = giorniTotaliScheda(scheda);
  const spot = parseFloat(el('prezzoSpot').value) || 0;
  let pnlScad = NaN;
  if (spot > 0) {
    const resByCol = {};
    COLONNE.forEach(col => { resByCol[col] = calcolaColonna(scheda, col); });
    pnlScad = pnlCombinatoAt(scheda, spot, 'expiry', resByCol);
  }

  const pmg = (giorni > 0 && isFinite(pnlScad)) ? pnlScad / giorni : NaN;
  val.textContent = isFinite(pmg) ? formatEuro(pmg) + ' /gg' : '—';
  val.className = 'rg-val ' + (!isFinite(pmg) ? 'muted' : (pmg >= 0 ? 'green' : 'red'));
}

// ============================================================
// S BACK = spot Front ± Basis (sola lettura)
// ============================================================
function aggiornaSBack() {
  const out = el('sBackValue');
  if (!out) return;
  const spot = parseFloat(el('prezzoSpot').value);
  const basis = parseFloat(el('basisInput').value) || 0;
  if (!isFinite(spot) || spot <= 0) {
    out.textContent = '—';
    return;
  }
  const sBack = spot + basis;
  out.textContent = sBack.toLocaleString('it-IT', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
}

// Si aggiorna da sola quando cambiano spot o basis
['prezzoSpot', 'basisInput'].forEach(id => {
  const e = el(id);
  if (e) e.addEventListener('input', aggiornaSBack);
});

// Valore iniziale al caricamento
aggiornaSBack();
