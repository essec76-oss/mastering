// calcola-tutto.js — ricalcolo globale e header di riepilogo
// Parte di Mastering (già app.js): l ordine di caricamento è definito in index.html.

// ============================================================
// CALCOLA TUTTO
// ============================================================
// Colore di un valore nel riepilogo: verde se positivo, rosso se negativo,
// giallo se zero (arrotondato ai centesimi mostrati), grigio se assente
function classeSegno(v) {
  if (!isFinite(v)) return 'muted';
  const r = Math.round(v * 100) / 100;
  return r > 0 ? 'green' : (r < 0 ? 'red' : 'zero');
}

function calcolaTutto() {
  const scheda = schedaAttiva();

  // v26 — Modello transazionale: ricalcola gli stati (APERTA/CHIUSA)
  // delle colonne futures in base alla direzione rispetto alla posizione netta.
  // Il campo `stato` resta nel dato per compatibilità salvataggi, ma
  // non è più editabile dall'utente (niente pulsante sulla riga).
  if (typeof ricalcolaStatiSchedaAttiva === 'function') {
    ricalcolaStatiSchedaAttiva();
  }

  // 0 DTE: «Ora analisi» e indicatore «0DTE mod» visibili solo se almeno
  // un'opzione scade nella data analisi; le altre opzioni restano a giorni interi.
  if (el('gruppo0DTE')) el('gruppo0DTE').style.display = ci0DTE(scheda) ? 'flex' : 'none';

  // rc reale: serve al grafico (curve originali; quelle dello scenario si
  // calcolano a parte, tratteggiate)
  const rc = calcolaTutteLeColonne(scheda);

  // Dati (colonne futures, tabella opzioni, riepilogo): con uno scenario acceso
  // seguono le sue variazioni di tempo, volatilità e prezzo (conDatiScenario)
  const conDati = (typeof window.conDatiScenario === 'function') ? window.conDatiScenario : (fn => fn());
  conDati(() => {
  const inScenario = !!(window.scenarioDatiAttivo && window.scenarioDatiAttivo());
  const rcD = inScenario ? calcolaTutteLeColonne(scheda) : rc;

  colonneVista().forEach(col => renderRigaTotale(col, rcD[col]));

  // v27 — il riquadro "P&L Opzioni" dell'header è stato rimosso:
  // il totale P&L NOW delle opzioni vive solo nel footer della tabella.
  // Aggiorna greche e P&L di ogni riga opzione (popola anche il footer).
  aggiornaPnlOpzioni();

  // Riepilogo minimale: PL AT NOW e PL A SCADENZA
  // AT NOW  = teorico Black-76 allo spot attuale (profitto se chiudessi ora)
  // A SCADENZA = intrinseco alle scadenze + teorico residuale (calendar)
  // Entrambi includono futures + opzioni + cash
  const spotVal = parseFloat(el('prezzoSpot').value) || 0;
  const pnlNowVal = spotVal > 0 ? pnlCombinatoAt(scheda, spotVal, 'now', rcD) : NaN;
  const pnlScad = spotVal > 0 ? pnlCombinatoAt(scheda, spotVal, 'expiry', rcD) : NaN;
  const pnlNowEl = el('pnlNowTot');
  pnlNowEl.textContent = formatEuro(pnlNowVal);
  pnlNowEl.className = 'rg-val big ' + classeSegno(pnlNowVal);
  const pnlScadEl = el('pnlScadenzaTot');
  pnlScadEl.textContent = formatEuro(pnlScad);
  pnlScadEl.className = 'rg-val big ' + classeSegno(pnlScad);

  // --- ROI = PL a scadenza / Margine ---
  // Va chiamato qui, dopo che pnlScad è stato definito.
  aggiornaROI(pnlScad);

  // PmG (Profitto medio giornaliero), in tutte le modalità: calcolato
  // scheda per scheda (non sulla Matrice) e visibile solo se la scheda
  // attiva ha almeno un'opzione attiva con scadenza (mai sui soli futures).
  aggiornaPmG();
  });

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
  aggiornaPayoffPreview(scheda, rc);
  aggiornaLegendaGrafico();

  // S back = spot Front ± Basis
  aggiornaSBack();

  // Avviso nel riepilogo quando i dati seguono uno scenario
  aggiornaAvvisoScenarioDati();
  aggiornaIndicatoriScenario();
  // Barra del prezzo sopra il grafico e variazione delle opzioni sotto
  if (window.aggiornaSimulazione) window.aggiornaSimulazione();

  // Autosave (debounce): ogni modifica viene comunque persistita
  autosalva();
}

// ============================================================
// AVVISO «DATI CON SCENARIO» nel riepilogo
// ============================================================
function aggiornaAvvisoScenarioDati() {
  const box = el('rgScenarioDati');
  const sd = (window.scenarioDatiAttivo && window.scenarioDatiAttivo()) || null;
  document.body.classList.toggle('dati-scenario', !!sd);
  if (!box) return;
  if (!sd) { box.hidden = true; box.textContent = ''; return; }
  const spot = parseFloat(el('prezzoSpot').value) || 0;
  const spotSc = window.spotScenarioDati ? window.spotScenarioDati(sd, spot) : spot;
  const prezzo = (spotSc !== spot && spot > 0)
    ? ' · spot ' + formatPrezzo(spot) + ' → ' + formatPrezzo(spotSc)
    : '';
  box.textContent = 'Dati calcolati con lo scenario: ' + sd.nomi.join(' + ') + prezzo +
    (sd.auto ? '. Volatilità ricavata dal movimento di prezzo' : '') +
    '. Il grafico mostra l\'originale (linea continua) e lo scenario (linea tratteggiata).';
  box.hidden = false;
}

// ============================================================
// VALORI DELLO SCENARIO sotto le caselle (S, Vol ATM front/back, Vol% di riga)
// ============================================================
// Le caselle restano col valore inserito a mano; con uno scenario attivo
// compare sotto, in giallo, il valore usato nei calcoli («→ 30.0»).
function aggiornaIndicatoriScenario() {
  document.querySelectorAll('.sc-val').forEach(n => n.remove());
  const sd = (window.scenarioDatiAttivo && window.scenarioDatiAttivo()) || null;
  if (!sd) return;
  // Vol con i decimali inseriti (fino a 3, es. 15.938 → 25.938)
  const fmt1 = v => v.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 3 });
  const aggiungi = (inp, testo, title) => {
    if (!inp) return;
    const s = document.createElement('span');
    s.className = 'sc-val';
    s.textContent = '→ ' + testo;
    s.title = title;
    inp.insertAdjacentElement('afterend', s);
  };

  // Prezzo Spot (movimento di prezzo)
  const inS = el('prezzoSpot');
  const spot = parseFloat(inS && inS.value) || 0;
  const spotSc = window.spotScenarioDati ? window.spotScenarioDati(sd, spot) : spot;
  if (spot > 0 && spotSc !== spot) {
    aggiungi(inS, formatPrezzo(spotSc), 'Prezzo usato dallo scenario. La casella resta il tuo valore.');
  }

  // Vol ATM front e back (variazione VI ATM in punti assoluti, o vol automatica)
  const auto1 = v => fmt1(Math.round(v * 10) / 10);
  const titoloAuto = 'stimata dal movimento di prezzo (vol automatica). La casella resta il tuo valore.';
  if (sd.dvAtm || sd.auto) {
    [['volAtm', 'FRONT'], ['volAtmBack', 'BACK']].forEach(([id, lato]) => {
      const inp = el(id);
      const v = parseFloat(inp && inp.value) || 0;
      if (!(v > 0)) return;
      if (sd.dvAtm) aggiungi(inp, fmt1(Math.max(0.01, v + sd.dvAtm)), 'Vol ATM usata dallo scenario (' + (sd.dvAtm > 0 ? '+' : '') + sd.dvAtm + ' punti). La casella resta il tuo valore.');
      else aggiungi(inp, auto1(window.conDatiScenario(() => volAtmPerLato({ lato })) * 100), 'Vol ATM ' + titoloAuto);
    });
  }

  // Vol storica (variazione vol storica, punti assoluti): la usa la curva POP del grafico
  if (sd.dvStorica) {
    const inp = el('volStorica');
    const v = parseFloat(inp && inp.value) || 0;
    if (v > 0) aggiungi(inp, fmt1(Math.max(0.01, v + sd.dvStorica)), 'Vol storica usata dallo scenario (' + (sd.dvStorica > 0 ? '+' : '') + sd.dvStorica + ' punti) per la curva POP del grafico. La casella resta il tuo valore.');
  }

  // Vol% di riga (variazione VI strike in punti assoluti, o vol automatica); riga senza vol → Vol ATM del lato
  if (sd.dvStrike || sd.auto) {
    const scheda = schedaAttiva();
    document.querySelectorAll('#bodyOpzioni tr[data-idx]').forEach(tr => {
      const opz = scheda && scheda.opzioni ? scheda.opzioni[Number(tr.dataset.idx)] : null;
      const inp = tr.querySelector('td[data-label="Vol%"] input');
      if (!opz || !inp || opz.stato === 'CHIUSA') return;
      const vRiga = parseFloat(opz.vol) || 0;
      const base = vRiga > 0 ? vRiga : (parseFloat(el(opz.lato === 'BACK' ? 'volAtmBack' : 'volAtm').value) || 0);
      if (!(base > 0)) return;
      if (!sd.dvStrike) {
        const vi = window.conDatiScenario(() => volPerOpzione(opz, spotOpzione(opz), opz.scadenza ? anniAllaScadenza(opz.scadenza) : 0));
        aggiungi(inp, auto1(vi * 100), 'Vol ' + titoloAuto);
      } else aggiungi(inp, fmt1(Math.max(0.01, base + sd.dvStrike)), 'Vol usata dallo scenario (' + (sd.dvStrike > 0 ? '+' : '') + sd.dvStrike + ' punti). La casella resta il tuo valore.');
    });
  }
}

// ============================================================
// PmG — PROFITTO MEDIO GIORNALIERO
// ============================================================
// I parametri sono per-scheda (parametri-scheda.js li salva in scheda.par).
// Quando sei in una comparazione gli input della pagina contengono i parametri
// di QUELLA scheda: per la Matrice si legge sempre da matrice.par.
function parMatrice(matrice) {
  return (matrice && matrice.par) ? matrice.par : null;
}

// Data analisi INIZIALE della Matrice (immutabile): è il punto di partenza
// dell'operazione e determina la durata completa per il PmG.
// Se non viene passata la matrice, usa automaticamente la Matrice (stato.schede[0]).
function dataAnalisiInizialeMatrice(matrice) {
  const m = matrice || (typeof stato !== 'undefined' ? stato.schede[0] : null);
  if (!m) return dataOggiIso();
  const p = parMatrice(m);
  if (p && p.dataAnalisiIniziale) return p.dataAnalisiIniziale;
  if (p && p.dataAnalisi) return p.dataAnalisi;
  return el('dataAnalisi') ? el('dataAnalisi').value : dataOggiIso();
}

// PmG = PL a scadenza della scheda attiva / giorni totali dell'operazione
// (data analisi iniziale → prima scadenza delle opzioni attive).
// Il PL a scadenza combina TUTTI i totali della scheda: colonne
// azioni/futures (P&L realizzato + aperto al prezzo medio), opzioni
// (intrinseco alla prima scadenza + teorico residuo per le calendar)
// e cash. Mostra «—» se la scheda non ha opzioni attive con scadenza.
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
    .filter(d => !isNaN(d.getTime()));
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
  if (!visibile) {
    if (window.targetMensile) window.targetMensile.aggiornaQuota(NaN);
    return;
  }

  const giorni = giorniTotaliScheda(scheda);
  const spot = parseFloat(el('prezzoSpot').value) || 0;
  let pnlScad = NaN;
  if (spot > 0) {
    const rc = calcolaTutteLeColonne(scheda);
    pnlScad = pnlCombinatoAt(scheda, spot, 'expiry', rc);
  }

  const pmg = (giorni > 0 && isFinite(pnlScad)) ? pnlScad / giorni : NaN;
  val.textContent = isFinite(pmg) ? formatEuro(pmg) + ' /gg' : '—';
  val.className = 'rg-val ' + classeSegno(pmg);
  // Target mensile: contributo della strategia (PmG × 30) e quota del target
  if (window.targetMensile) window.targetMensile.aggiornaQuota(pmg);
}

// ============================================================
// S BACK = spot Front ± Basis (sola lettura)
// Basis positivo: sommato. Basis negativo: sottratto (già nel segno).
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
  out.textContent = sBack.toLocaleString('en-US', {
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
