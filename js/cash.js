// cash.js — casella Cash: da dove arriva l'importo (storico dei movimenti)
// Parte di Mastering: l'ordine di caricamento è definito in index.html.
//
// Per i calcoli il Cash resta un numero solo, come prima (stato.cash / scheda.par.cash).
// scheda.movimentiCash è l'elenco che lo compone: la somma delle righe è il Cash.
//   { id, tipo: 'opzione', nome, motivo, data, v, calc }  premio di una scadenza registrata
//                                                         (assegnazione.js) o risultato di una
//                                                         chiusura (chiusura.js), id = opzione.esito.id
//   { id, tipo: 'mano', nome, data, v }                   riga scritta a mano, nome = motivo
// v è il valore, modificabile; calc quello calcolato dall'app.
//
// Le chiusure di azioni e futures NON entrano nel Cash: sono già nel P&L realizzato della
// loro colonna, sommarle qui le conterebbe due volte. Il pannello le mostra a parte.

const MOTIVI_CASH = { assegnata: 'ASSEGNATA', esercitata: 'ESERCITATA', scaduta: 'SENZA VALORE', chiusa: 'CHIUSA' };

// ============================================================
// MOVIMENTI
// ============================================================
function _nuovoIdCash() { return Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7); }

function sommaMovimentiCash(lista) { return _aiCentesimi(lista.reduce((t, m) => t + (m.v || 0), 0)); }

function _motivoEsito(o) {
  if (o.esito.tipo !== 'assegnata') return o.esito.tipo; // scaduta (senza valore) o chiusa prima
  return _eVenduta(o) ? 'assegnata' : 'esercitata';
}

// Movimento di un'opzione registrata alla scadenza o chiusa prima
function movimentoDaOpzione(o) {
  const e = o.esito;
  return {
    id: e.id, tipo: 'opzione', nome: _contrattiOpzione(o), motivo: _motivoEsito(o),
    data: e.data || o.scadenza, v: e.cash, calc: e.cash
  };
}

// Elenco della scheda, allineato al numero del Cash. Quello che l'elenco non spiega (Cash
// scritto a mano prima dello storico, o cambiato con una versione che non lo conosce)
// diventa una riga a mano senza motivo: il Cash non cambia.
function movimentiDelCash(scheda) {
  if (!Array.isArray(scheda.movimentiCash)) scheda.movimentiCash = [];
  const lista = scheda.movimentiCash;
  (scheda.opzioni || []).forEach(o => {
    if (o && o.esito && !lista.some(m => m.id === o.esito.id)) lista.push(movimentoDaOpzione(o));
  });
  const scarto = _aiCentesimi(_cashDellaScheda(scheda) - sommaMovimentiCash(lista));
  if (scarto) lista.unshift({ id: _nuovoIdCash(), tipo: 'mano', nome: '', data: '', v: scarto });
  return lista;
}

// Quanto c'è nel Cash per un'opzione registrata (il valore si può correggere nel pannello)
function valoreNelCash(scheda, esito) {
  const m = (scheda.movimentiCash || []).find(x => x.id === esito.id);
  return m ? m.v : esito.cash;
}

// Righe lasciate vuote: via. Senza movimenti la scheda resta com'era prima dello storico
function _pulisciMovimentiCash(scheda) {
  if (!Array.isArray(scheda.movimentiCash)) return;
  scheda.movimentiCash = scheda.movimentiCash.filter(m => m.tipo === 'opzione' || m.v || (m.nome || '').trim());
  if (!scheda.movimentiCash.length) delete scheda.movimentiCash;
}

// Chiusure di azioni e futures della scheda, colonna per colonna: una voce per ogni prezzo
// di chiusura (uno scarico FIFO su più aperture è una vendita sola)
function chiusureNelleColonne(scheda) {
  const voci = [];
  colonneVista().forEach(col => {
    const righe = scheda[col] || [];
    const calcolate = calcolaColonna(scheda, col).righe;
    const totale = { LONG: 0, SHORT: 0 };
    righe.forEach(m => { if (m.attivo !== false) totale[m.direzione] += m.quantita || 0; });
    const gruppi = {};
    righe.forEach((m, idx) => {
      const chiusure = m.attivo === false ? [] : ((calcolate[idx] || {}).chiusure || []);
      chiusure.forEach((c, k) => {
        if (c.off || !(c.q > 0) || !isFinite(c.pnl)) return;
        const da = (elencoChiusure(m)[k] || {}).da || '';
        const chiave = m.direzione + '|' + c.px + '|' + da;
        if (!gruppi[chiave]) voci.push(gruppi[chiave] = { col, dir: m.direzione, px: c.px, da, q: 0, pnl: 0, di: totale[m.direzione], righe: [] });
        const g = gruppi[chiave];
        g.q += c.q;
        g.pnl += c.pnl;
        g.righe.push([idx, k]);
      });
    });
  });
  return voci;
}

// Importo scritto a mano: virgola o punto per i decimali, segno + facoltativo
function _leggiImporto(testo) {
  let s = String(testo).replace(/[\s€$+]/g, '').replace('−', '-');
  const virgola = s.lastIndexOf(','), punto = s.lastIndexOf('.');
  if (virgola > -1 && punto > -1) s = virgola > punto ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  else if (virgola > -1) s = /^-?\d{1,3}(,\d{3})+$/.test(s) ? s.replace(/,/g, '') : s.replace(',', '.');
  return _aiCentesimi(parseFloat(s) || 0);
}

// ============================================================
// CASELLA E PANNELLO
// ============================================================
// La casella mostra il totale; chiamata da aggiornaStileCash ogni volta che il Cash cambia
function aggiornaCasellaCash() {
  const v = parseFloat(el('cash').value) || 0;
  el('cashValore').textContent = formatEuro(v);
  el('btnCash').classList.toggle('pos', v > 0);
  el('btnCash').classList.toggle('neg', v < 0);
}

function _nodo(tag, classe, testo) {
  const n = document.createElement(tag);
  if (classe) n.className = classe;
  if (testo !== undefined) n.textContent = testo;
  if (tag === 'button') n.type = 'button';
  return n;
}
const _segno = v => (Math.abs(v) < 0.005 ? '' : (v > 0 ? ' pos' : ' neg'));

// Un valore è cambiato: il totale torna nel campo Cash e segue la strada di quando si
// scriveva a mano (stato, scheda, calcoli, salvataggio automatico)
function _scriviCash() {
  el('cash').value = sommaMovimentiCash(schedaAttiva().movimentiCash || []);
  el('cash').dispatchEvent(new Event('input'));
  _aggiornaTotaliCash();
}

function _aggiornaTotaliCash() {
  const s = schedaAttiva();
  const cash = parseFloat(el('cash').value) || 0;
  const lista = s.movimentiCash || [];
  const n = lista.length;
  const pop = el('cashPop');
  pop.style.setProperty('--n', Math.max(8, ...lista.map(m => formatDebCred(m.v).length))); // larghezza delle caselle
  pop.querySelector('.cp-conta').textContent = n === 0 ? 'nessun movimento' : (n === 1 ? '1 movimento' : n + ' movimenti');
  const tot = pop.querySelector('.cp-tot b');
  tot.textContent = formatDebCred(cash);
  tot.className = _segno(cash).trim();
  const tutto = pop.querySelector('.cp-somma b');
  if (tutto) {
    const v = cash + chiusureNelleColonne(s).reduce((t, c) => t + c.pnl, 0);
    tutto.textContent = formatDebCred(v);
    tutto.className = _segno(v).trim();
  }
}

// Porta alla riga in tabella e la evidenzia per un momento
function _vaiAllaRiga(nodo) {
  chiudiCash();
  if (!nodo) return;
  nodo.scrollIntoView({ behavior: 'smooth', block: 'center' });
  nodo.classList.add('riga-cercata');
  setTimeout(() => nodo.classList.remove('riga-cercata'), 2000);
}

function _rigaMovimento(scheda, m) {
  const aMano = m.tipo === 'mano';
  const idx = aMano ? -1 : (scheda.opzioni || []).findIndex(o => o.esito && o.esito.id === m.id);
  const riga = _nodo('div', 'cp-riga');

  // Nome: a mano si scrive il motivo; un'opzione porta alla sua riga (se c'è ancora)
  let nome;
  if (aMano) {
    nome = _nodo('input', 'cp-motivo-mano');
    nome.type = 'text';
    nome.value = m.nome;
    nome.placeholder = 'Scrivi il motivo';
    nome.setAttribute('aria-label', 'Motivo del movimento');
    nome.addEventListener('input', () => { m.nome = nome.value; autosalva(); });
  } else {
    nome = _nodo(idx >= 0 ? 'button' : 'span', 'cp-nome', m.nome);
    if (idx >= 0) {
      nome.title = 'Vai all\'opzione in tabella';
      nome.addEventListener('click', () => {
        if (scheda.opzioniChiuseCompresse) comprimiOpzioniChiuse(false);
        _vaiAllaRiga(el('bodyOpzioni').querySelector('tr[data-idx="' + idx + '"]'));
      });
    }
  }
  riga.appendChild(nome);

  // Valore: sempre modificabile
  const cella = _nodo('div', 'cp-valore' + (aMano ? ' con-segno' : ''));
  const inp = _nodo('input');
  inp.type = 'text';
  inp.inputMode = 'decimal';
  inp.enterKeyHint = 'done';
  inp.setAttribute('aria-label', 'Valore');
  const sotto = _nodo('div', 'cp-sotto');
  const mostra = () => {
    if (document.activeElement !== inp) inp.value = formatDebCred(m.v);
    const corretto = !aMano && Math.abs(m.v - m.calc) >= 0.005;
    cella.className = 'cp-valore' + (aMano ? ' con-segno' : '') + _segno(m.v) + (corretto ? ' corretto' : '');
    sotto.hidden = !corretto;
  };
  inp.addEventListener('focus', () => { inp.value = m.v ? String(m.v) : ''; inp.select(); });
  inp.addEventListener('input', () => { m.v = _leggiImporto(inp.value); mostra(); _scriviCash(); });
  inp.addEventListener('blur', () => { mostra(); if (!aMano) { renderOpzioni(); calcolaTutto(); } });
  inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); inp.blur(); } });
  if (aMano) {
    // Il tastierino del telefono può non avere il meno
    const segno = _nodo('button', 'cp-segno', '±');
    segno.title = 'Cambia segno';
    segno.setAttribute('aria-label', 'Cambia segno');
    segno.addEventListener('click', () => { m.v = m.v ? -m.v : 0; inp.value = formatDebCred(m.v); mostra(); _scriviCash(); });
    cella.appendChild(segno);
  }
  cella.appendChild(inp);
  riga.appendChild(cella);

  // Motivo e data
  const info = _nodo('div', 'cp-info');
  info.appendChild(_nodo('span', 'esito-tag' + (aMano ? ' grigia' : ''), aMano ? 'A MANO' : MOTIVI_CASH[m.motivo]));
  if (aMano) {
    const data = _nodo('input', 'cp-data');
    data.type = 'date';
    data.value = m.data;
    data.setAttribute('aria-label', 'Data del movimento');
    data.addEventListener('change', () => { m.data = data.value; autosalva(); });
    info.appendChild(data);
  } else if (m.data) {
    info.appendChild(_nodo('span', '', _dataItaliana(m.data)));
  }
  riga.appendChild(info);

  // Un'opzione ancora in tabella si toglie dal Cash con il suo «annulla»
  if (aMano || idx < 0) {
    const via = _nodo('button', 'cp-link', 'elimina');
    via.addEventListener('click', () => {
      if (m.v && !confirm('Togliere dal Cash ' + (m.nome ? '«' + m.nome + '» ' : '') + '(' + formatDebCred(m.v) + ')?')) return;
      scheda.movimentiCash = scheda.movimentiCash.filter(x => x !== m);
      riga.remove();
      _scriviCash();
      _messaggioVuoto();
    });
    riga.appendChild(via);
  } else {
    riga.appendChild(_nodo('span'));
  }

  if (!aMano) {
    sotto.appendChild(_nodo('span', '', 'calcolato ' + formatDebCred(m.calc)));
    const torna = _nodo('button', 'cp-link', 'ripristina');
    torna.addEventListener('click', () => { m.v = m.calc; inp.value = formatDebCred(m.v); mostra(); renderOpzioni(); _scriviCash(); });
    sotto.appendChild(torna);
    riga.appendChild(sotto);
  }
  mostra();
  return riga;
}

function _messaggioVuoto() {
  const lista = el('cashPop').querySelector('.cp-lista');
  if (lista.children.length) return;
  lista.appendChild(_nodo('p', 'cp-vuoto', 'Qui arrivano i premi delle opzioni su azioni scadute e il risultato di quelle che chiudi con «Chiudi». Il resto lo aggiungi tu, con il motivo.'));
}

function _voceColonna(scheda, c) {
  const azioni = scheda['tipo' + c.col] === 'X';
  const nome = azioni ? 'Azioni' : _tipoLabelCol(scheda['tipo' + c.col], c.col) + (isBackCol(c.col) ? ' (Back)' : '');
  const chiuso = azioni ? (c.q === 1 ? 'chiusa' : 'chiuse') : (c.q === 1 ? 'chiuso' : 'chiusi');
  const riga = _nodo('div', 'cp-riga');
  const vai = _nodo('button', 'cp-nome', nome + ', ' + chiuso + ' ' + c.q + ' di ' + c.di);
  vai.title = 'Vai alla chiusura nella colonna';
  vai.addEventListener('click', () => {
    const corpo = el('body' + colPag(c.col));
    const [idx, k] = c.righe[0];
    _vaiAllaRiga(corpo.querySelector('tr[data-kind="close"][data-idx="' + idx + '"][data-ch="' + k + '"]') || corpo.closest('.column'));
  });
  riga.appendChild(vai);
  riga.appendChild(_nodo('span', 'cp-fisso' + _segno(c.pnl), formatDebCred(c.pnl)));
  const info = _nodo('div', 'cp-info');
  info.appendChild(_nodo('span', 'esito-tag' + (c.da ? '' : ' grigia'), c.da || (c.q < c.di ? 'CHIUSURA PARZIALE' : 'CHIUSURA TOTALE')));
  info.appendChild(_nodo('span', '', 'a ' + formatPrezzo(isBackCol(c.col) ? prezzoVistaBack(c.px, scheda) : c.px)));
  riga.appendChild(info);
  return riga;
}

function _disegnaCash() {
  const s = schedaAttiva();
  const pop = el('cashPop');
  pop.textContent = '';

  const testa = _nodo('div', 'cp-testa');
  testa.appendChild(_nodo('strong', '', 'Storico del Cash'));
  testa.appendChild(_nodo('span', 'cp-conta'));
  pop.appendChild(testa);

  const lista = _nodo('div', 'cp-lista');
  s.movimentiCash.forEach(m => lista.appendChild(_rigaMovimento(s, m)));
  pop.appendChild(lista);
  _messaggioVuoto();

  const piede = _nodo('div', 'cp-piede');
  const agg = _nodo('button', 'cp-aggiungi', '+ Aggiungi movimento');
  agg.addEventListener('click', () => {
    const m = { id: _nuovoIdCash(), tipo: 'mano', nome: '', data: el('dataAnalisi').value || dataOggiIso(), v: 0 };
    s.movimentiCash.push(m);
    const vuoto = lista.querySelector('.cp-vuoto');
    if (vuoto) vuoto.remove();
    const riga = lista.appendChild(_rigaMovimento(s, m));
    _aggiornaTotaliCash();
    riga.querySelector('input').focus();
  });
  piede.appendChild(agg);
  const tot = _nodo('span', 'cp-tot', 'Cash');
  tot.appendChild(_nodo('b'));
  piede.appendChild(tot);
  pop.appendChild(piede);

  const voci = chiusureNelleColonne(s);
  if (voci.length) {
    const altri = _nodo('div', 'cp-altri');
    altri.appendChild(_nodo('strong', '', 'Già contati nelle colonne'));
    altri.appendChild(_nodo('p', '', s.soloAperte
      ? 'Non entrano nel Cash. Con «Solo aperte» acceso ora sono fuori anche dai totali'
      : 'Non entrano nel Cash, per non contarli due volte'));
    voci.forEach(c => altri.appendChild(_voceColonna(s, c)));
    const somma = _nodo('div', 'cp-somma', 'Incassato in tutto');
    somma.appendChild(_nodo('b'));
    altri.appendChild(somma);
    pop.appendChild(altri);
  }
  _aggiornaTotaliCash();
}

// Sul telefono il pannello è largo quanto il riquadro dei parametri, sotto la casella;
// sul PC è allineato alla casella, dal lato dove ci sta
function _posizionaCash() {
  const pop = el('cashPop');
  const box = el('btnCash').getBoundingClientRect();
  const telefono = window.matchMedia('(max-width: 800px)').matches;
  pop.style.top = telefono ? (box.bottom - pop.closest('.price-bar').getBoundingClientRect().top + 7) + 'px' : '';
  pop.classList.toggle('a-sinistra', !telefono && box.right - pop.offsetWidth < 12);
}

function apriCash() {
  movimentiDelCash(schedaAttiva()).sort((a, b) => (a.data || '').localeCompare(b.data || ''));
  _disegnaCash();
  el('cashPop').hidden = false;
  el('btnCash').setAttribute('aria-expanded', 'true');
  _posizionaCash();
}

function chiudiCash() {
  if (el('cashPop').hidden) return;
  if (el('cashPop').contains(document.activeElement)) document.activeElement.blur(); // conferma il valore che si sta scrivendo
  el('cashPop').hidden = true;
  el('btnCash').setAttribute('aria-expanded', 'false');
  _pulisciMovimentiCash(schedaAttiva());
}

el('btnCash').addEventListener('click', () => { if (el('cashPop').hidden) apriCash(); else chiudiCash(); });
// In cattura: si chiude anche se il pulsante premuto ferma la propagazione del clic
document.addEventListener('click', e => { if (!el('gruppoCash').contains(e.target)) chiudiCash(); }, true);
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape' || el('cashPop').hidden) return;
  chiudiCash();
  el('btnCash').focus();
});
window.addEventListener('resize', () => { if (!el('cashPop').hidden) _posizionaCash(); });
aggiornaCasellaCash();
