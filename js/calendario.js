// ============================================================
// CALENDARIO OPERAZIONI — pannello a tutta pagina (pulsante «Calendario»)
// Mostra le strategie salvate con «Mostra nel calendario», raggruppate per mese
// di scadenza. Le righe vengono dalle schede della strategia:
//   «Iniziale» = Matrice alla data iniziale della strategia
//   ultima comparazione (se esiste) = ultima scheda alla data di oggi
// Totali per mese e generale sulla riga più recente.
// Max profitto / max perdita = estremi del P&L a scadenza (analisiPayoffScadenza);
// ROE e PmG sul max profitto.
// PmG dei totali = somma dei PmG delle operazioni: è il rendimento giornaliero
// finché sono aperte tutte insieme, cioè fino alla scadenza minima.
// Totali: anche «P&L a scadenza» in scenario prudente (rischio definito → max perdita,
// perdita illimitata → premio incassato) e il suo PmG dalla prima apertura
// alla scadenza più lontana.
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
function _calClasse(v) {
  if (v === Infinity) return 'pos';
  if (v === -Infinity) return 'neg';
  v = _calNum(v); return v === null || v === 0 ? '' : (v > 0 ? 'pos' : 'neg');
}
// Max profitto / max perdita: illimitati o assenti
function _calMaxProf(v) {
  if (v === Infinity) return 'illimitato';
  v = _calNum(v);
  return v === null ? '—' : (v > 0.005 ? _calSoldi(v, true) : 'nessuno');
}
function _calMaxPerd(v) {
  if (v === -Infinity) return 'illimitata';
  v = _calNum(v);
  return v === null ? '—' : (v < -0.005 ? _calSoldi(v, true) : 'nessuna');
}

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

// Valori di una riga. f = fotografia della scheda (data = data di analisi usata);
// inizio = data iniziale della strategia: giorni totali per il PmG
function _calValori(f, inizio) {
  // Profitto ipotetico = max profitto a scadenza (Infinity se illimitato)
  const maxProf = f.maxProfitto === Infinity ? Infinity : _calNum(f.maxProfitto);
  const maxPerd = f.maxPerdita === -Infinity ? -Infinity : _calNum(f.maxPerdita);
  const prof = (maxProf !== null && isFinite(maxProf)) ? maxProf : null;   // per ROE / PmG / totali
  const marg = _calNum(f.margine);
  const giorniTot = _calGiorni(inizio, f.scadenza);
  return {
    data: f.data, prezziDel: f.prezziDel || '', scheda: f.scheda || '', gambe: _calGambe(f),
    spot: f.spot, volAtm: f.volAtm, scadenza: f.scadenza, dte: _calGiorni(f.data, f.scadenza),
    maxProf, maxPerd, prof,
    pop: f.pop, be: Array.isArray(f.be) ? f.be : [], beSigma: f.beSigma, delta: f.delta,
    margine: marg,
    roe: (prof !== null && marg) ? prof / marg : null,
    pmg: (prof !== null && giorniTot > 0) ? prof / giorniTot : null
  };
}

// tipo = 'iniziale' (Matrice alla data iniziale) | 'ultima' (ultima comparazione a oggi)
// sola = strategia senza comparazioni: la riga iniziale è anche quella attuale
function _calRiga(nome, tipo, v, ticker, sola) {
  const primo = tipo === 'iniziale';
  // Ultima comparazione: calcolata a oggi; se i prezzi sono di un altro giorno lo si indica
  const prezzi = (!primo && v.prezziDel && v.prezziDel !== v.data)
    ? ` <span class="cal-foto" title="S e Vol ATM sono quelli salvati il ${_calData(v.prezziDel)} in «${_calEsc(v.scheda)}»: per aggiornarli apri la strategia, inserisci i prezzi e risalva">prezzi del ${_calData(v.prezziDel)}</span>`
    : '';
  const dataTxt = _calData(v.data) + prezzi;
  const be = v.be.length ? v.be.map(_calPrezzo).join(' / ') : '—';
  const sig = _calNum(v.beSigma);
  const etichetta = primo ? 'Iniziale' : (v.scheda || 'Ultima comparazione');
  return `<tr class="cal-riga cal-${tipo}${sola ? ' cal-sola' : ''}" data-nome="${_calEsc(nome)}" title="Apri «${_calEsc(nome)}» in Mastering">` +
    `<td class="cal-nome">${primo ? '<strong>' + _calEsc(nome) + '</strong>' + (ticker ? ' <span class="cal-ticker">' + _calEsc(ticker) + '</span>' : '') : ''}</td>` +
    `<td class="cal-gambe">${_calEsc(v.gambe)}</td>` +
    `<td class="cal-tipo">${_calEsc(etichetta)}</td>` +
    `<td>${dataTxt}</td>` +
    `<td class="num">${_calPrezzo(v.spot)}</td>` +
    `<td class="num">${_calNum(v.volAtm) === null ? '—' : v.volAtm + '%'}</td>` +
    `<td>${_calData(v.scadenza)}</td>` +
    `<td class="num">${v.dte === null ? '—' : v.dte}</td>` +
    `<td class="num ${_calClasse(v.maxProf)}">${_calMaxProf(v.maxProf)}</td>` +
    `<td class="num ${_calClasse(v.maxPerd)}">${_calMaxPerd(v.maxPerd)}</td>` +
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
  let prof = 0, nProf = 0, perd = 0, nPerd = 0, marg = 0, pmg = 0, nPmg = 0;
  let profInf = false, perdInf = false;
  // PmG: finestra in cui le operazioni sono aperte tutte insieme
  // (dall'ultima apertura alla scadenza minima)
  let pmgScadMin = '', pmgInizioMax = '';
  // Totali sulla riga più recente (ultima comparazione, o la Matrice se non ce ne sono)
  ops.forEach(o => {
    const c = o.corrente;
    if (c.maxProf === Infinity) profInf = true;
    else if (c.prof !== null) { prof += c.prof; nProf++; }
    if (c.maxPerd === -Infinity) perdInf = true;
    else if (c.maxPerd !== null && c.maxPerd < 0) { perd += c.maxPerd; nPerd++; }
    if (c.margine !== null) marg += c.margine;
    if (c.pmg !== null) {
      pmg += c.pmg; nPmg++;
      if (o.scadenza && (!pmgScadMin || o.scadenza < pmgScadMin)) pmgScadMin = o.scadenza;
      if (o.inizio && (!pmgInizioMax || o.inizio > pmgInizioMax)) pmgInizioMax = o.inizio;
    }
  });
  const roe = (nProf && marg) ? prof / marg : null;

  // P&L totale a scadenza (scenario prudente): ogni operazione a rischio definito
  // conta il suo P&L minimo a scadenza (es. vertical in perdita); quelle con perdita
  // illimitata (es. call venduta scoperta) contano il premio incassato (max profitto).
  // PmG a scadenza: sui giorni dalla prima apertura alla scadenza più lontana.
  let pnlScad = 0, nScad = 0, nScadND = 0, inizioMin = '', scadMax = '';
  ops.forEach(o => {
    const c = o.corrente;
    let v = null;
    if (_calNum(c.maxPerd) !== null) v = c.maxPerd;                       // rischio definito
    else if (c.maxPerd === -Infinity && c.prof !== null) v = c.prof;     // perdita illimitata: premio
    if (v === null) { nScadND++; return; }
    pnlScad += v; nScad++;
    if (o.inizio && (!inizioMin || o.inizio < inizioMin)) inizioMin = o.inizio;
    if (o.scadenza && (!scadMax || o.scadenza > scadMax)) scadMax = o.scadenza;
  });
  const giorniScad = (inizioMin && scadMax) ? _calGiorni(inizioMin, scadMax) : null;
  const pmgScad = (nScad && giorniScad > 0) ? pnlScad / giorniScad : null;
  const notaND = nScadND ? ` (${nScadND} n.d.)` : '';
  const titoloScad = 'P&L totale a scadenza, scenario prudente: le operazioni a rischio definito (es. vertical) ' +
    'contano la loro max perdita, quelle con perdita illimitata (es. call venduta scoperta) il premio incassato.' +
    (nScadND ? ` ${nScadND} operazione/i senza dati sufficienti esclusa/e.` : '');
  const labPmg = pmgScadMin ? 'PmG fino al ' + _calData(pmgScadMin) : 'PmG';
  const titoloPmg = 'Somma dei PmG delle singole operazioni (max profitto / giorni dall\'apertura alla scadenza): ' +
    'è quanto rende il portafoglio al giorno finché le operazioni sono aperte tutte insieme, ' +
    'cioè fino alla scadenza minima' + (pmgScadMin ? ' (' + _calData(pmgScadMin) + ')' : '') +
    '. Dopo quella data la prima operazione scade e il PmG cambia.' +
    ((pmgInizioMax && pmgScadMin && pmgInizioMax >= pmgScadMin)
      ? ' Attenzione: l\'ultima operazione è stata aperta il ' + _calData(pmgInizioMax) +
        ', non prima della scadenza minima: le operazioni non sono mai aperte tutte insieme.'
      : '');
  const titoloPmgScad = 'P&L a scadenza diviso i giorni dalla prima apertura (' + _calData(inizioMin) +
    ') alla scadenza più lontana (' + _calData(scadMax) + ')' + (giorniScad > 0 ? ': ' + giorniScad + ' giorni.' : '.');

  const voce = (lab, val, cls, titolo) => `<span class="cal-tot-voce"${titolo ? ` title="${_calEsc(titolo)}"` : ''}><span class="cal-tot-lab">${lab}</span><strong class="${cls || ''}">${val}</strong></span>`;
  // Se una strategia ha profitto o perdita illimitati, il totale lo indica accanto alla somma delle altre
  const totProf = (nProf ? _calSoldi(prof, true) : '') + (profInf ? (nProf ? ' + ' : '') + 'illimitato' : '');
  const totPerd = (nPerd ? _calSoldi(perd, true) : '') + (perdInf ? (nPerd ? ' + ' : '') + 'illimitata' : '');
  return `<div class="cal-totali">` +
    `<span class="cal-tot-titolo">${etichetta}</span>` +
    voce('Operazioni', String(ops.length)) +
    voce('Max profitto', totProf || '—', profInf ? 'pos' : _calClasse(prof)) +
    voce('Max perdita', totPerd || '—', perdInf ? 'neg' : _calClasse(perd)) +
    voce('Margine', marg ? _calSoldi(marg) : '—') +
    voce('ROE', _calPct(roe), _calClasse(roe)) +
    voce(labPmg, nPmg ? _calSoldi(pmg, true) + '/g' : '—', _calClasse(pmg), titoloPmg) +
    voce('P&L a scadenza', nScad ? _calSoldi(pnlScad, true) + notaND : '—', _calClasse(pnlScad), titoloScad) +
    voce('PmG a scadenza', pmgScad !== null ? _calSoldi(pmgScad, true) + '/g' : '—', _calClasse(pmgScad), titoloPmgScad) +
    '</div>';
}

async function renderCalendario() {
  const corpo = el('calCorpo');
  if (!corpo) return;
  corpo.innerHTML = '<p class="cal-vuoto">Caricamento…</p>';
  const tutte = await mappaSalvatiDati();

  // Solo le strategie spuntate per il calendario. Righe dalle schede:
  // Matrice alla data iniziale; ultima comparazione (se c'è) alla data di oggi
  const ops = [];
  Object.keys(tutte).forEach(nome => {
    const d = tutte[nome];
    if (!d || d.calendario !== true || !Array.isArray(d.schede) || !d.schede.length) return;
    const fi = fotografiaSchedaDaDati(d, nome, 0, 'iniziale');
    if (!fi) return;
    const n = d.schede.length;
    const fu = n > 1 ? fotografiaSchedaDaDati(d, nome, n - 1, 'oggi') : null;
    const inizio = fi.data;   // data iniziale della strategia
    const iniziale = _calValori(fi, inizio);
    const ultima = fu ? _calValori(fu, inizio) : null;
    ops.push({
      nome, conto: contoDi(d), inizio,
      scadenza: (fu || fi).scadenza || '',
      ticker: _calTicker(fu || fi),
      iniziale, ultima, corrente: ultima || iniziale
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
    '<th class="num">Vol ATM</th><th>Scad.</th><th class="num">DTE</th><th class="num">Max profitto</th><th class="num">Max perdita</th>' +
    '<th class="num">POP</th><th class="num">BE</th><th class="num">BE σ</th><th class="num">Delta</th>' +
    '<th class="num">Margine</th><th class="num">ROE</th><th class="num">PmG</th></tr></thead>';

  let html = _calTotali(visibili, 'Totale');
  chiavi.forEach(k => {
    const lista = gruppi[k].sort((x, y) => (x.scadenza || '').localeCompare(y.scadenza || '') || x.nome.localeCompare(y.nome));
    const titolo = k === 'senza' ? 'Senza scadenza' : CAL_MESI[parseInt(k.slice(5, 7), 10) - 1] + ' ' + k.slice(0, 4);
    html += '<section class="cal-mese">' + _calTotali(lista, titolo) +
      '<div class="cal-tabella-box"><table class="cal-tabella">' + intest + '<tbody>' +
      lista.map(o => _calRiga(o.nome, 'iniziale', o.iniziale, o.ticker, !o.ultima) +
                     (o.ultima ? _calRiga(o.nome, 'ultima', o.ultima, o.ticker) : '')).join('') +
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
