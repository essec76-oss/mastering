// ============================================================
// CALENDARIO OPERAZIONI — pannello a tutta pagina (pulsante «Calendario»)
// Mostra le strategie salvate con «Mostra nel calendario», raggruppate per mese
// di scadenza. Ogni strategia ha due righe: «Apertura» (fotografia registrata al
// primo salvataggio, ferma) e «Oggi» (fotografia dell'ultimo salvataggio, con i
// giorni alla scadenza ricalcolati da oggi). Totali per mese e generale.
// Profitto ipotetico = P&L a scadenza allo spot della fotografia.
// ============================================================

// Conto mostrato nel calendario: 'reale' | 'demo' | 'nc'
let calConto = 'reale';

const CAL_MESI = ['Gennaio', 'Febbraio', 'Marzo', 'Aprile', 'Maggio', 'Giugno',
  'Luglio', 'Agosto', 'Settembre', 'Ottobre', 'Novembre', 'Dicembre'];

// Formattazione: null / non numerico = «—»
function _calNum(v) { return (typeof v === 'number' && isFinite(v)) ? v : null; }
function _calSoldi(v, segno) {
  v = _calNum(v);
  if (v === null) return '—';
  const s = '$' + Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return v < 0 ? '−' + s : (segno && v > 0 ? '+' + s : s);
}
function _calPrezzo(v) {
  v = _calNum(v);
  return v === null ? '—' : v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
function _calPct(v, dec) {
  v = _calNum(v);
  return v === null ? '—' : (v * 100).toFixed(dec === undefined ? 1 : dec) + '%';
}
function _calData(iso) {
  if (!iso || typeof iso !== 'string') return '—';
  const p = iso.slice(0, 10).split('-');
  return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0].slice(2) : iso;
}
function _calGiorni(daIso, aIso) {
  const a = Date.parse(daIso), b = Date.parse(aIso);
  return (isFinite(a) && isFinite(b)) ? Math.round((b - a) / 86400000) : null;
}
function _calEsc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function _calClasse(v) { v = _calNum(v); return v === null || v === 0 ? '' : (v > 0 ? 'pos' : 'neg'); }

// Descrizione delle gambe: «SELL CALL 1200 ×1»
function _calGambe(f) {
  const opz = (f && Array.isArray(f.opzioni)) ? f.opzioni : [];
  if (!opz.length) return '—';
  return opz.map(o => [o.pos, o.tipo, o.strike].filter(Boolean).join(' ') + ' ×' + (o.qta || 0)).join(' + ');
}
function _calTicker(f) {
  const o = (f && Array.isArray(f.opzioni) && f.opzioni[0]) || null;
  return o && o.strumento ? o.strumento : '';
}

// Data d'inizio dell'operazione: «Data di apertura» (o data analisi iniziale) registrata
// con la fotografia; se manca, il giorno della fotografia
function _calInizio(f) { return (f && (f.dataInizio || f.data)) || ''; }

// Valori di una riga (apertura o oggi). giorniTot = giorni totali dell'operazione (per il PmG)
function _calValori(f, oggi, giorniTot) {
  const pnl = _calNum(f.pnlScadenza);
  const marg = _calNum(f.margine);
  // Apertura: data e giorni alla scadenza dall'inizio dell'operazione; Oggi: da oggi
  const dte = oggi ? _calGiorni(dataOggiIso(), f.scadenza) : _calGiorni(_calInizio(f), f.scadenza);
  return {
    data: oggi ? f.data : _calInizio(f), dataFoto: f.data, prezziDel: f.prezziDel || '',
    spot: f.spot, volAtm: f.volAtm, scadenza: f.scadenza, dte,
    pnl, pop: f.pop, be: Array.isArray(f.be) ? f.be : [], beSigma: f.beSigma, delta: f.delta,
    margine: marg,
    roe: (pnl !== null && marg) ? pnl / marg : null,
    pmg: (pnl !== null && giorniTot > 0) ? pnl / giorniTot : null
  };
}

function _calRiga(nome, tipo, v, gambe, ticker) {
  const primo = tipo === 'apertura';
  // Apertura: se i valori sono stati registrati in un giorno diverso dalla data
  // di apertura, lo si indica accanto (S, Vol ATM, POP… sono di quel giorno)
  const foto = (primo && v.dataFoto && v.dataFoto !== v.data)
    ? ` <span class="cal-foto" title="S, Vol ATM, POP e gli altri valori di questa riga sono stati registrati il ${_calData(v.dataFoto)}">valori del ${_calData(v.dataFoto)}</span>`
    : '';
  // Oggi: ricalcolata a oggi; se S e Vol ATM sono di un salvataggio precedente lo si indica
  const prezzi = (!primo && v.prezziDel && v.prezziDel !== v.data)
    ? ` <span class="cal-foto" title="S e Vol ATM sono quelli salvati il ${_calData(v.prezziDel)}: per aggiornarli apri la strategia, inserisci i prezzi e risalva">prezzi del ${_calData(v.prezziDel)}</span>`
    : '';
  const dataTxt = primo ? _calData(v.data) + foto : _calData(v.data) + prezzi;
  const be = v.be.length ? v.be.map(_calPrezzo).join(' / ') : '—';
  const sig = _calNum(v.beSigma);
  return `<tr class="cal-riga cal-${tipo}" data-nome="${_calEsc(nome)}" title="Apri «${_calEsc(nome)}» in Mastering">` +
    `<td class="cal-nome">${primo ? '<strong>' + _calEsc(nome) + '</strong>' + (ticker ? ' <span class="cal-ticker">' + _calEsc(ticker) + '</span>' : '') : ''}</td>` +
    `<td class="cal-gambe">${primo ? _calEsc(gambe) : ''}</td>` +
    `<td class="cal-tipo">${primo ? 'Apertura' : 'Oggi'}</td>` +
    `<td>${dataTxt}</td>` +
    `<td class="num">${_calPrezzo(v.spot)}</td>` +
    `<td class="num">${_calNum(v.volAtm) === null ? '—' : v.volAtm + '%'}</td>` +
    `<td>${_calData(v.scadenza)}</td>` +
    `<td class="num">${v.dte === null ? '—' : v.dte}</td>` +
    `<td class="num ${_calClasse(v.pnl)}">${_calSoldi(v.pnl, true)}</td>` +
    `<td class="num">${_calPct(v.pop, 2)}</td>` +
    `<td class="num">${be}</td>` +
    `<td class="num">${sig === null ? '—' : (sig > 0 ? '+' : '') + sig.toFixed(2) + 'σ'}</td>` +
    `<td class="num">${_calNum(v.delta) === null ? '—' : v.delta.toFixed(3)}</td>` +
    `<td class="num">${_calSoldi(v.margine)}</td>` +
    `<td class="num ${_calClasse(v.roe)}">${_calPct(v.roe)}</td>` +
    `<td class="num ${_calClasse(v.pmg)}">${_calSoldi(v.pmg, true)}</td>` +
    '</tr>';
}

// Riquadro dei totali (mese o generale)
function _calTotali(ops, etichetta) {
  let pnl = 0, marg = 0, pmg = 0, nPnl = 0;
  ops.forEach(o => {
    if (o.oggi.pnl !== null) { pnl += o.oggi.pnl; nPnl++; }
    if (o.oggi.margine !== null) marg += o.oggi.margine;
    if (o.oggi.pmg !== null) pmg += o.oggi.pmg;
  });
  const roe = (nPnl && marg) ? pnl / marg : null;
  const voce = (lab, val, cls) => `<span class="cal-tot-voce"><span class="cal-tot-lab">${lab}</span><strong class="${cls || ''}">${val}</strong></span>`;
  return `<div class="cal-totali">` +
    `<span class="cal-tot-titolo">${etichetta}</span>` +
    voce('Operazioni', String(ops.length)) +
    voce('Profitto ipotetico', nPnl ? _calSoldi(pnl, true) : '—', _calClasse(pnl)) +
    voce('Margine', marg ? _calSoldi(marg) : '—') +
    voce('ROE', _calPct(roe), _calClasse(roe)) +
    voce('PmG', pmg ? _calSoldi(pmg, true) + '/g' : '—', _calClasse(pmg)) +
    '</div>';
}

async function renderCalendario() {
  const corpo = el('calCorpo');
  if (!corpo) return;
  corpo.innerHTML = '<p class="cal-vuoto">Caricamento…</p>';
  const tutte = await mappaSalvatiDati();

  // Solo le strategie spuntate per il calendario, con almeno una fotografia
  const ops = [];
  Object.keys(tutte).forEach(nome => {
    const d = tutte[nome];
    if (!d || d.calendario !== true) return;
    const a = (d.apertura && typeof d.apertura === 'object') ? d.apertura : null;
    const salvato = (d.ultimo && typeof d.ultimo === 'object') ? d.ultimo : a;
    if (!a && !salvato) return;
    // «Oggi» ricalcolato con la data di oggi e gli ultimi prezzi salvati;
    // se il ricalcolo non riesce si usa la fotografia dell'ultimo salvataggio
    const live = fotografiaOggiDaDati(d, nome);
    const u = live ? Object.assign(live, { prezziDel: (salvato && salvato.data) || '' }) : salvato;
    // Data di apertura: quella della strategia in Mastering (data analisi iniziale)
    const inizio = (live && live.dataInizio) || _calInizio(a || salvato);
    const ap = Object.assign({}, a || salvato, { dataInizio: inizio });
    // Giorni totali dell'operazione: dalla data di apertura alla scadenza
    const giorniTot = _calGiorni(_calInizio(ap), ap.scadenza);
    ops.push({
      nome, conto: contoDi(d),
      scadenza: (u && u.scadenza) || ap.scadenza || '',
      gambe: _calGambe(u || ap), ticker: _calTicker(u || ap),
      apertura: _calValori(ap, false, giorniTot),
      oggi: _calValori(u || ap, true, giorniTot)
    });
  });

  // Schede Reali / Demo / Da classificare con i conteggi
  const conteggi = { reale: 0, demo: 0, nc: 0 };
  ops.forEach(o => { conteggi[o.conto]++; });
  if (calConto === 'nc' && !conteggi.nc) calConto = 'reale';
  const tabs = el('calTabs');
  if (tabs) {
    tabs.innerHTML = '';
    CONTI_LISTA.forEach(c => {
      if (c.id === 'nc' && !conteggi.nc) return;
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'conto-tab conto-tab-' + c.id + (c.id === calConto ? ' attiva' : '');
      b.dataset.conto = c.id;
      b.innerHTML = c.label + ' <span class="conto-tab-n">' + conteggi[c.id] + '</span>';
      tabs.appendChild(b);
    });
  }

  const visibili = ops.filter(o => o.conto === calConto);
  if (!visibili.length) {
    corpo.innerHTML = '<p class="cal-vuoto">' + (ops.length
      ? 'Nessuna operazione in questo conto.'
      : 'Nessuna strategia nel calendario. Quando salvi in cloud, spunta «Mostra nel calendario».') + '</p>';
    return;
  }

  // Raggruppamento per mese di scadenza (AAAA-MM), in ordine cronologico
  const gruppi = {};
  visibili.forEach(o => {
    const k = /^\d{4}-\d{2}/.test(o.scadenza) ? o.scadenza.slice(0, 7) : 'senza';
    (gruppi[k] = gruppi[k] || []).push(o);
  });
  const chiavi = Object.keys(gruppi).sort((x, y) => x === 'senza' ? 1 : (y === 'senza' ? -1 : x.localeCompare(y)));

  const intest = '<thead><tr><th>Strategia</th><th>Operazione</th><th></th><th>Data</th><th class="num">S</th>' +
    '<th class="num">Vol ATM</th><th>Scad.</th><th class="num">DTE</th><th class="num">Profitto ipot.</th>' +
    '<th class="num">POP</th><th class="num">BE</th><th class="num">BE σ</th><th class="num">Delta</th>' +
    '<th class="num">Margine</th><th class="num">ROE</th><th class="num">PmG</th></tr></thead>';

  let html = _calTotali(visibili, 'Totale');
  chiavi.forEach(k => {
    const lista = gruppi[k].sort((x, y) => (x.scadenza || '').localeCompare(y.scadenza || '') || x.nome.localeCompare(y.nome));
    const titolo = k === 'senza' ? 'Senza scadenza' : CAL_MESI[parseInt(k.slice(5, 7), 10) - 1] + ' ' + k.slice(0, 4);
    html += '<section class="cal-mese">' + _calTotali(lista, titolo) +
      '<div class="cal-tabella-box"><table class="cal-tabella">' + intest + '<tbody>' +
      lista.map(o => _calRiga(o.nome, 'apertura', o.apertura, o.gambe, o.ticker) +
                     _calRiga(o.nome, 'oggi', o.oggi, o.gambe, o.ticker)).join('') +
      '</tbody></table></div></section>';
  });
  corpo.innerHTML = html;
}

function apriCalendario() {
  const ov = el('calendarioOverlay');
  if (!ov) return;
  // Si apre sul conto della strategia corrente (nuova o da classificare: Reali)
  calConto = (stato.conto === 'reale' || stato.conto === 'demo') ? stato.conto : 'reale';
  ov.style.display = 'flex';
  ov.setAttribute('aria-hidden', 'false');
  document.body.classList.add('cal-aperto');
  renderCalendario();
}
function chiudiCalendario() {
  const ov = el('calendarioOverlay');
  if (!ov) return;
  ov.style.display = 'none';
  ov.setAttribute('aria-hidden', 'true');
  document.body.classList.remove('cal-aperto');
}
function _calendarioAperto() {
  const ov = el('calendarioOverlay');
  return !!ov && ov.style.display !== 'none';
}

if (el('btnCalendario')) el('btnCalendario').addEventListener('click', apriCalendario);
if (el('calChiudi')) el('calChiudi').addEventListener('click', chiudiCalendario);
if (el('calTabs')) el('calTabs').addEventListener('click', e => {
  const t = e.target.closest('[data-conto]');
  if (!t || t.dataset.conto === calConto) return;
  calConto = t.dataset.conto;
  renderCalendario();
});
// Clic su una riga: apre la strategia in Mastering
if (el('calCorpo')) el('calCorpo').addEventListener('click', async e => {
  const r = e.target.closest('tr[data-nome]');
  if (!r) return;
  chiudiCalendario();
  await caricaSalvato(r.dataset.nome);
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && _calendarioAperto()) chiudiCalendario();
});
