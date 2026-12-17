// ============================================================
// TARGET MENSILE — pannello a tutta pagina (pulsante «Target»)
// Capitale × target % = obiettivo mensile. Contano solo le strategie salvate
// con «Conta nel target» e ancora in corso oggi (scadenza non passata).
// Per ognuna, sull'ultima scheda (ultima comparazione, o la Matrice):
//   profitto  = max profitto del P&L a scadenza (analisiPayoffScadenza)
//   giorni    = dalla data iniziale della strategia (Matrice) alla scadenza
//   PmG       = profitto / giorni
//   al mese   = PmG × 30 (mese fisso di 30 giorni)
// Target in corso = somma dei «al mese» / obiettivo mensile.
// Capitale e target % restano su questo dispositivo (localStorage).
// ============================================================

const STORAGE_TARGET = 'mastering_target_v1';
const TGT_GIORNI_MESE = 30;

// Conto mostrato nel pannello: 'reale' | 'demo' | 'nc'
let tgtConto = 'reale';

function _tgtImpostazioni() {
  try {
    const o = JSON.parse(localStorage.getItem(STORAGE_TARGET)) || {};
    return { capitale: o.capitale || '', pct: o.pct || '' };
  } catch (e) { return { capitale: '', pct: '' }; }
}
function _tgtSalvaImpostazioni(capitale, pct) {
  try { localStorage.setItem(STORAGE_TARGET, JSON.stringify({ capitale, pct })); }
  catch (e) { /* spazio pieno o storage bloccato: resta solo a video */ }
}
// Numero da casella: accetta anche la virgola
function _tgtLeggiNum(id) {
  const e = el(id);
  if (!e) return null;
  const v = parseFloat(String(e.value).replace(',', '.'));
  return isFinite(v) ? v : null;
}

// Formattazione (notazione anglosassone): null / non numerico = «—»
function _tgtNum(v) { return (typeof v === 'number' && isFinite(v)) ? v : null; }
function _tgtSoldi(v, segno) {
  v = _tgtNum(v);
  if (v === null) return '—';
  const s = Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return v < 0 ? '−' + s : (segno && v > 0 ? '+' + s : s);
}
function _tgtPct(v) {
  v = _tgtNum(v);
  return v === null ? '—' : (v * 100).toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '%';
}
function _tgtData(iso) {
  if (!iso || typeof iso !== 'string') return '—';
  const p = iso.slice(0, 10).split('-');
  return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0].slice(2) : iso;
}
function _tgtGiorni(daIso, aIso) {
  const a = Date.parse(daIso), b = Date.parse(aIso);
  return (isFinite(a) && isFinite(b)) ? Math.round((b - a) / 86400000) : null;
}
function _tgtEsc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// Dati di una strategia salvata per il target, calcolati sull'ultima scheda in un
// contesto temporaneo (come le anteprime): la pagina non cambia.
// → { inizio, scadenza, profitto (Infinity = illimitato, null = non calcolabile), ticker, gambe }
function _tgtDatiStrategia(dati) {
  if (!dati || !Array.isArray(dati.schede) || !dati.schede.length) return null;
  const campi = ['prezzoSpot', 'riskFree', 'volAtm', 'divYield', 'dataAnalisi', 'dataAnalisiIniziale',
                 'strumentoOpzioni', 'tipoNES', 'tipoMES', 'cash'];
  const bk = {};
  campi.forEach(id => { const e = el(id); if (e) bk[id] = e.value; });
  const bkStato = { schede: stato.schede, attiva: stato.attiva, cash: stato.cash };
  const primo = (...xs) => { for (const x of xs) if (x !== undefined && x !== null && x !== '') return x; return ''; };
  const metti = (id, v) => { if (el(id)) el(id).value = v; };
  let out = null;
  try {
    stato.schede = dati.schede.map(migraScheda);
    const idx = stato.schede.length - 1;          // ultima comparazione (o Matrice)
    stato.attiva = idx;
    const s = stato.schede[idx];
    const par = s.par || {};
    const par0 = stato.schede[0].par || {};       // Matrice
    const inizio = primo(par0.dataAnalisiIniziale, dati.dataAnalisiIniziale, par0.dataAnalisi, dati.dataAnalisi);
    metti('prezzoSpot', primo(par.spot, dati.prezzoSpot));
    metti('riskFree', primo(par.riskFree, dati.riskFree, 0));
    metti('volAtm', primo(par.volAtm, dati.volAtm));
    metti('divYield', primo(par.divYield, dati.divYield, 0));
    metti('dataAnalisiIniziale', inizio);
    metti('dataAnalisi', primo(par.dataAnalisi, dati.dataAnalisi, dataOggiIso()));
    metti('cash', primo(par.cash, dati.cash, 0));
    stato.cash = parseFloat(primo(par.cash, dati.cash, 0)) || 0;
    metti('strumentoOpzioni', s.strumentoOpzioni || 'MES');
    metti('tipoNES', s.tipoNES || 'NES');
    metti('tipoMES', s.tipoMES || 'MES');

    // Opzioni ancora aperte: la scadenza dell'operazione è la più lontana
    const opz = (s.opzioni || []).filter(o => o.attivo !== false && o.stato !== 'CHIUSA' && (parseFloat(o.qta) || 0) > 0);
    const scad = opz.map(o => o.scadenza).filter(Boolean).sort();
    const scadenza = scad.length ? scad[scad.length - 1] : '';
    const ticker = (opz[0] && opz[0].strumento) || '';
    const gambe = opz.map(o => [o.pos, o.tipo, o.strike].filter(Boolean).join(' ') + ' ×' + (o.qta || 0)).join(' + ');

    // Spot: quello salvato; se manca, lo strike più alto (serve solo da riferimento)
    let spot = parseFloat(primo(par.spot, dati.prezzoSpot));
    if (!(spot > 0)) spot = Math.max(0, ...opz.map(o => parseFloat(o.strike) || 0));
    let profitto = null;
    if (spot > 0) {
      const rc = calcolaTutteLeColonne(s);
      const an = analisiPayoffScadenza(s, spot, rc);
      if (an) profitto = an.maxProfitto === Infinity ? Infinity : _tgtNum(an.maxProfitto);
    }
    out = { inizio, scadenza, profitto, ticker, gambe };
  } catch (e) {
    out = null;
  } finally {
    campi.forEach(id => { if (el(id) && bk[id] !== undefined) el(id).value = bk[id]; });
    stato.schede = bkStato.schede;
    stato.attiva = bkStato.attiva;
    stato.cash = bkStato.cash;
  }
  return out;
}

// Obiettivo mensile dalle caselle (null se incompleto)
function _tgtObiettivo() {
  const cap = _tgtLeggiNum('tgtCapitale'), pct = _tgtLeggiNum('tgtPct');
  return (cap > 0 && pct > 0) ? cap * pct / 100 : null;
}

// Operazioni con la spunta, già calcolate (si ricalcolano a ogni apertura del pannello)
let _tgtOps = [];

async function caricaTarget() {
  const corpo = el('tgtCorpo');
  if (corpo) corpo.innerHTML = '<p class="tgt-vuoto">Caricamento…</p>';
  const tutte = await mappaSalvatiDati();
  const oggi = dataOggiIso();
  _tgtOps = [];
  Object.keys(tutte).forEach(nome => {
    const d = tutte[nome];
    if (!d || d.target !== true) return;
    const t = _tgtDatiStrategia(d);
    if (!t) return;
    const giorni = _tgtGiorni(t.inizio, t.scadenza);
    let motivo = '';
    if (!t.scadenza) motivo = 'nessuna opzione aperta con scadenza';
    else if (t.scadenza < oggi) motivo = 'scaduta il ' + _tgtData(t.scadenza);
    else if (t.inizio && t.inizio > oggi) motivo = 'apre il ' + _tgtData(t.inizio);
    else if (t.profitto === Infinity) motivo = 'profitto illimitato: non stimabile';
    else if (t.profitto === null) motivo = 'profitto non calcolabile';
    else if (!(t.profitto > 0)) motivo = 'nessun profitto a scadenza';
    // Stessa data di apertura e scadenza (0DTE): conta come 1 giorno
    const gg = (giorni !== null) ? Math.max(1, giorni) : null;
    const pmg = (!motivo && gg) ? t.profitto / gg : null;
    _tgtOps.push({
      nome, conto: contoDi(d), inizio: t.inizio, scadenza: t.scadenza, giorni: gg,
      profitto: t.profitto, ticker: t.ticker, gambe: t.gambe,
      pmg, mese: pmg !== null ? pmg * TGT_GIORNI_MESE : null,
      motivo: motivo || (pmg === null ? 'data iniziale mancante' : '')
    });
  });
  renderTarget();
}

function renderTarget() {
  const corpo = el('tgtCorpo');
  if (!corpo) return;
  const obiettivo = _tgtObiettivo();
  if (el('tgtObiettivo')) el('tgtObiettivo').textContent = obiettivo !== null ? _tgtSoldi(obiettivo) : '—';

  // Schede Reali / Demo / Da classificare con i conteggi
  const conteggi = { reale: 0, demo: 0, nc: 0 };
  _tgtOps.forEach(o => { conteggi[o.conto]++; });
  if (tgtConto === 'nc' && !conteggi.nc) tgtConto = 'reale';
  const tabs = el('tgtTabs');
  if (tabs) {
    tabs.innerHTML = '';
    CONTI_LISTA.forEach(c => {
      if (c.id === 'nc' && !conteggi.nc) return;
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'conto-tab conto-tab-' + c.id + (c.id === tgtConto ? ' attiva' : '');
      b.dataset.conto = c.id;
      b.innerHTML = c.label + ' <span class="conto-tab-n">' + conteggi[c.id] + '</span>';
      tabs.appendChild(b);
    });
  }

  const delConto = _tgtOps.filter(o => o.conto === tgtConto);
  const inCorso = delConto.filter(o => !o.motivo).sort((a, b) => (b.mese || 0) - (a.mese || 0));
  const fuori = delConto.filter(o => o.motivo).sort((a, b) => (b.scadenza || '').localeCompare(a.scadenza || ''));

  // Indicatore: quanto del target coprono oggi le operazioni in corso
  const totMese = inCorso.reduce((s, o) => s + o.mese, 0);
  const totPmg = inCorso.reduce((s, o) => s + o.pmg, 0);
  const quota = obiettivo ? totMese / obiettivo : null;
  const larghezza = quota !== null ? Math.max(0, Math.min(100, quota * 100)) : 0;
  let html = '<div class="tgt-indicatore">' +
    '<div class="tgt-ind-testa"><span class="tgt-ind-lab">Target in corso</span>' +
    `<strong class="tgt-ind-pct${quota !== null && quota >= 1 ? ' pieno' : ''}">${quota !== null ? _tgtPct(quota) : '—'}</strong></div>` +
    `<div class="tgt-barra"><div class="tgt-barra-pieno${quota !== null && quota >= 1 ? ' pieno' : ''}" style="width:${larghezza}%"></div></div>` +
    `<div class="tgt-ind-dett"><span><b>${_tgtSoldi(totMese)}</b> / ${obiettivo !== null ? _tgtSoldi(obiettivo) : '—'} al mese</span>` +
    `<span>${_tgtSoldi(totPmg)} al giorno</span><span>${inCorso.length} operazion${inCorso.length === 1 ? 'e' : 'i'} in corso</span></div>` +
    (obiettivo === null ? '<p class="tgt-nota">Inserisci capitale e target % per vedere la percentuale.</p>' : '') +
    '</div>';

  if (!delConto.length) {
    html += '<p class="tgt-vuoto">' + (_tgtOps.length
      ? 'Nessuna operazione nel target in questo conto.'
      : 'Nessuna operazione nel target. Quando salvi in cloud, spunta «Conta nel target».') + '</p>';
    corpo.innerHTML = html;
    return;
  }

  if (inCorso.length) {
    html += '<div class="tgt-tabella-box"><table class="tgt-tabella"><thead><tr>' +
      '<th>Strategia</th><th>Apertura</th><th>Scadenza</th><th class="num">Giorni</th>' +
      '<th class="num">Profitto a scad.</th><th class="num">PmG</th><th class="num">Al mese</th><th class="num">% target</th>' +
      '</tr></thead><tbody>' +
      inCorso.map(o => `<tr class="tgt-riga" data-nome="${_tgtEsc(o.nome)}" title="${_tgtEsc(o.gambe || o.nome)} — clic per aprire">` +
        `<td><strong>${_tgtEsc(o.nome)}</strong>${o.ticker ? ' <span class="tgt-ticker">' + _tgtEsc(o.ticker) + '</span>' : ''}</td>` +
        `<td>${_tgtData(o.inizio)}</td><td>${_tgtData(o.scadenza)}</td>` +
        `<td class="num">${o.giorni}</td>` +
        `<td class="num pos">${_tgtSoldi(o.profitto, true)}</td>` +
        `<td class="num">${_tgtSoldi(o.pmg)}</td>` +
        `<td class="num"><strong>${_tgtSoldi(o.mese)}</strong></td>` +
        `<td class="num">${obiettivo ? _tgtPct(o.mese / obiettivo) : '—'}</td>` +
        '</tr>').join('') +
      '</tbody></table></div>';
  }
  if (fuori.length) {
    html += '<h4 class="tgt-sotto">Fuori dal conteggio</h4>' +
      '<div class="tgt-tabella-box"><table class="tgt-tabella tgt-fuori"><tbody>' +
      fuori.map(o => `<tr class="tgt-riga" data-nome="${_tgtEsc(o.nome)}" title="Clic per aprire">` +
        `<td><strong>${_tgtEsc(o.nome)}</strong>${o.ticker ? ' <span class="tgt-ticker">' + _tgtEsc(o.ticker) + '</span>' : ''}</td>` +
        `<td>${_tgtEsc(o.motivo)}</td></tr>`).join('') +
      '</tbody></table></div>';
  }
  corpo.innerHTML = html;
}

function apriTarget() {
  const ov = el('targetOverlay');
  if (!ov) return;
  const imp = _tgtImpostazioni();
  if (el('tgtCapitale')) el('tgtCapitale').value = imp.capitale;
  if (el('tgtPct')) el('tgtPct').value = imp.pct;
  // Si apre sul conto della strategia corrente (nuova o da classificare: Reali)
  tgtConto = (stato.conto === 'reale' || stato.conto === 'demo') ? stato.conto : 'reale';
  ov.style.display = 'flex';
  ov.setAttribute('aria-hidden', 'false');
  document.body.classList.add('tgt-aperto');
  caricaTarget();
}
function chiudiTarget() {
  const ov = el('targetOverlay');
  if (!ov) return;
  ov.style.display = 'none';
  ov.setAttribute('aria-hidden', 'true');
  document.body.classList.remove('tgt-aperto');
}
function _targetAperto() {
  const ov = el('targetOverlay');
  return !!ov && ov.style.display !== 'none';
}

if (el('btnTarget')) el('btnTarget').addEventListener('click', apriTarget);
if (el('tgtChiudi')) el('tgtChiudi').addEventListener('click', chiudiTarget);
['tgtCapitale', 'tgtPct'].forEach(id => {
  if (el(id)) el(id).addEventListener('input', () => {
    _tgtSalvaImpostazioni(el('tgtCapitale').value.trim(), el('tgtPct').value.trim());
    renderTarget();
  });
});
if (el('tgtTabs')) el('tgtTabs').addEventListener('click', e => {
  const t = e.target.closest('[data-conto]');
  if (!t || t.dataset.conto === tgtConto) return;
  tgtConto = t.dataset.conto;
  renderTarget();
});
// Clic su una riga: apre la strategia in Mastering
if (el('tgtCorpo')) el('tgtCorpo').addEventListener('click', async e => {
  const r = e.target.closest('tr[data-nome]');
  if (!r) return;
  chiudiTarget();
  await caricaSalvato(r.dataset.nome);
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && _targetAperto()) chiudiTarget();
});
