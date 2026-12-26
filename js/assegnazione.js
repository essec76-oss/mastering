// assegnazione.js — opzioni su azioni scadute: assegnate (o esercitate) oppure senza valore
// Parte di Mastering: l'ordine di caricamento è definito in index.html.
//
// Quando una comparazione ha la data dopo la scadenza di un'opzione ancora aperta si chiede
// com'è finita (finestra «Opzione scaduta»):
// - assegnata / esercitata: il premio va nel Cash e nella colonna Azioni entra il movimento
//   allo strike, 100 azioni a contratto. Se c'è una posizione di verso contrario è uno scarico
//   FIFO, come con il «+»; la quantità che avanza apre una posizione nuova;
// - senza valore: il premio va nel Cash, nessun movimento sulle azioni.
// L'opzione resta in tabella come CHIUSA (fuori da tutti i conteggi) con opz.esito, che dice
// com'è finita e permette di annullare. Il P&L totale della scheda non cambia: il premio passa
// dall'opzione al Cash, il valore intrinseco alle azioni. (Con il PMC della piattaforma scritto
// a mano, lo scarico usa il prezzo di carico delle righe: come con il «+».)
//
// Vale solo per le azioni. Fino al giorno della scadenza compreso (0 DTE) non cambia niente.

// Opzioni scadute per cui si è scelto «Non ora»: la finestra non si riapre da sola
const _scadenzeRimandate = new WeakSet();
let _finestraScadenze = null;   // finestra aperta: { scheda, gruppi, contesto, risolvi }

const _aiCentesimi = v => Math.round(v * 100) / 100;
const _dataItaliana = iso => iso.split('-').reverse().join('/');

// ============================================================
// REGOLE
// ============================================================
// Opzioni su azioni aperte e già scadute alla data della scheda. La Matrice è la
// fotografia dell'apertura: lì non si registra niente.
function scadenzeDaRegistrare(scheda) {
  if (stato.modalita !== 'azioni' || !scheda || scheda === stato.schede[0]) return [];
  const data = scheda.par && scheda.par.dataAnalisi;
  if (!data) return [];
  return (scheda.opzioni || []).filter(o => o && o.attivo !== false && o.stato !== 'CHIUSA'
    && o.strumento === 'AZIONI' && o.scadenza && o.scadenza < data
    && parseFloat(o.qta) > 0 && parseFloat(o.strike) > 0);
}

const _eCall = o => String(o.tipo).toUpperCase() === 'CALL';
const _eVenduta = o => o.pos === 'SELL';
function _nomeOpzione(o) { return (_eCall(o) ? 'CALL ' : 'PUT ') + parseFloat(o.strike); }
// «SELL 1 CALL 100»; sui futures con lo strumento: «SELL 1 MES CALL 7350»
function _contrattiOpzione(o) {
  return (_eVenduta(o) ? 'SELL ' : 'BUY ') + parseFloat(o.qta) + ' ' + (o.strumento === 'AZIONI' ? '' : (o.strumento || 'MES') + ' ') + _nomeOpzione(o);
}

// Verso del movimento sulle azioni: call venduta e put comprata vendono allo strike,
// call comprata e put venduta comprano
function _versoAzioni(o) { return _eCall(o) === _eVenduta(o) ? 'SHORT' : 'LONG'; }

// Quello che l'opzione porta nel Cash alla scadenza: premio incassato (+) o pagato (−)
function _premioNelCash(o, premio) {
  const qta = parseFloat(o.qta) || 0;
  return _aiCentesimi((_eVenduta(o) ? 1 : -1) * (premio || 0) * qta * moltOpz(o) - feeLatoOpzione() * qta);
}

// Movimento allo strike sulla colonna Azioni della scheda (senza fee).
// Restituisce quante azioni chiudono una posizione e quante ne aprono una nuova.
function _muoviAzioni(scheda, dir, q, px, da, id) {
  scheda.tipoazioni = 'X';
  const prima = calcolaColonna(scheda, 'azioni').qtaAssolutaCorrente || 0;
  const righe = (scheda.azioni || []).filter(m => (m.quantita || 0) > 0 || (m.prezzoPulito || 0) > 0); // via le righe vuote
  scheda.azioni = righe;

  // Scarico FIFO sulle aperture di verso contrario
  const contrarie = righe.filter(m => m.attivo !== false && m.direzione !== dir);
  const giaChiuse = contrarie.map(m => elencoChiusure(m).length);
  const chiuse = chiudiRighe(contrarie, q, px, 0);
  contrarie.forEach((m, i) => elencoChiusure(m).slice(giaChiuse[i]).forEach(c => { c.da = da; c.idEsito = id; }));

  // Il resto è una posizione nuova
  const nuove = q - chiuse;
  if (nuove > 0) {
    const m = nuovoMovimentoFutures(dir);
    m.quantita = nuove;
    m.prezzoPulito = px;
    m.da = da;
    m.idEsito = id;
    righe.push(m);
  }

  // PMC della piattaforma scritto a mano: vale per la posizione che c'era. Se quella non c'è
  // più si toglie; se si aggiungono azioni diventa la media con lo strike.
  const pmc = parseFloat((scheda.pmcOverride || {}).azioni) || 0;
  if (pmc > 0) {
    if (!prima || (chiuse && chiuse >= prima)) delete scheda.pmcOverride.azioni;
    else if (!chiuse) scheda.pmcOverride.azioni = Math.round((pmc * prima + px * nuove) / (prima + nuove) * 1e4) / 1e4;
  }
  return { chiuse, nuove };
}

// Scrive Cash e Spot nella scheda e, se è quella a video, anche nei campi della pagina
function _scriviParametri(scheda, valori) {
  scheda.par = scheda.par || {};
  if (valori.cash !== undefined) scheda.par.cash = String(valori.cash);
  if (valori.spot !== undefined) scheda.par.spot = String(valori.spot);
  if (scheda !== schedaAttiva()) return;
  if (valori.cash !== undefined) {
    el('cash').value = valori.cash;
    stato.cash = valori.cash;
    aggiornaStileCash();
  }
  if (valori.spot !== undefined) el('prezzoSpot').value = valori.spot;
}

function _cashDellaScheda(scheda) {
  return scheda === schedaAttiva() ? (stato.cash || 0) : (parseFloat(scheda.par && scheda.par.cash) || 0);
}

// Registra com'è finita ogni opzione. scelte: [{ o, assegnata, premio, px }]
function registraScadenze(scheda, scelte) {
  const movimenti = movimentiDelCash(scheda); // storico del Cash (cash.js)
  scelte.slice().sort((a, b) => a.o.scadenza.localeCompare(b.o.scadenza)).forEach(({ o, assegnata, premio, px }, i) => {
    const id = Date.now().toString(36) + '-' + i;
    const esito = { tipo: assegnata ? 'assegnata' : 'scaduta', id, px: px > 0 ? px : null, cash: _premioNelCash(o, premio) };
    if (assegnata) {
      esito.dir = _versoAzioni(o);
      esito.q = (parseFloat(o.qta) || 0) * moltOpz(o);
      const pmcPrima = (scheda.pmcOverride || {}).azioni;
      _muoviAzioni(scheda, esito.dir, esito.q, parseFloat(o.strike), 'da ' + _nomeOpzione(o), id);
      if (pmcPrima !== (scheda.pmcOverride || {}).azioni) esito.pmc = pmcPrima;
    }
    o.premio = premio || 0;
    o.stato = 'CHIUSA';
    o.esito = esito;
    movimenti.push(movimentoDaOpzione(o));
  });
  _scriviParametri(scheda, { cash: sommaMovimentiCash(movimenti) });
}

// Annulla la registrazione di un'opzione della scheda a video: torna aperta, il premio (o il
// risultato di una chiusura prima della scadenza, chiusura.js) esce dal Cash e il movimento
// sulle azioni si toglie
function annullaEsito(idx) {
  const s = schedaAttiva();
  const o = s.opzioni[idx];
  const e = o && o.esito;
  if (!e) return;
  const chiusa = e.tipo === 'chiusa';
  // Riaprire una riga non deve aggirare la regola sulle scadenze (come con l'occhio)
  const errore = chiusa && erroreOrdineScadenze(s.opzioni, idx, o.scadenza);
  if (errore) { alert(errore); return; }
  const aperta = (s.azioni || []).find(m => m.idEsito === e.id);
  if (aperta && elencoChiusure(aperta).length) {
    alert('Le azioni arrivate da questa ' + _nomeOpzione(o) + ' sono già state chiuse, anche solo in parte.\n\nTogli prima quella chiusura, poi annulla.');
    return;
  }
  if (!confirm('Annullare?\n\nLa ' + _nomeOpzione(o) + ' torna aperta e ' + (chiusa ? 'il risultato' : 'il premio') + ' esce dal Cash'
    + (e.tipo === 'assegnata' ? '; il movimento sulle azioni si toglie.' : '.'))) return;
  (s.azioni || []).forEach(m => {
    if (!Array.isArray(m.chiusure) || !m.chiusure.some(c => c.idEsito === e.id)) return;
    m.chiusure = m.chiusure.filter(c => c.idEsito !== e.id);
    sincronizzaChiusure(m);
    if (!m.chiusure.some(c => !c.off)) delete m.chCosto;
  });
  s.azioni = (s.azioni || []).filter(m => m.idEsito !== e.id);
  if (e.pmc > 0) s.pmcOverride = { ...(s.pmcOverride || {}), azioni: e.pmc };
  s.movimentiCash = movimentiDelCash(s).filter(m => m.id !== e.id);
  _scriviParametri(s, { cash: sommaMovimentiCash(s.movimentiCash) });
  // Chiusa solo in parte: i contratti tornano nella riga rimasta aperta
  const gemella = e.parte && _rigaGemella(s, o);
  if (gemella) {
    gemella.qta = Math.round((parseFloat(gemella.qta) + parseFloat(o.qta)) * 1e6) / 1e6;
    s.opzioni.splice(idx, 1);
  } else {
    o.stato = 'APERTA';
    delete o.esito;
    if (!chiusa) _scadenzeRimandate.add(o);
  }
  _ridisegnaDopoScadenze();
  mostraStatus('✓ ' + _nomeOpzione(o) + ' di nuovo aperta');
}

function _ridisegnaDopoScadenze() {
  if (stato.modalita === 'azioni') renderMovimenti('azioni');
  renderOpzioni();
  calcolaTutto();
}

// ============================================================
// FINESTRA «OPZIONE SCADUTA»
// ============================================================
// Chiede com'è finita per tutte le opzioni scadute della scheda e la registra.
// contesto.spotDel: data a cui è fermo lo Spot della scheda (null = già aggiornato a mano);
// contesto.stimati: opzioni senza premio inserito, col prezzo teorico al suo posto.
// Promise<boolean>: true = registrate, false = «Non ora».
function chiediScadenze(scheda, contesto) {
  const perData = {};
  scadenzeDaRegistrare(scheda).forEach(o => { (perData[o.scadenza] = perData[o.scadenza] || []).push(o); });
  const date = Object.keys(perData).sort();
  const spot = parseFloat(scheda.par.spot) || 0;
  const gruppi = date.map((data, i) => {
    // Prezzo già noto: lo Spot è di quel giorno, oppure è stato aggiornato dopo la scadenza più recente
    const noto = contesto.spotDel === data || (contesto.spotDel === null && i === date.length - 1);
    return {
      data, px: noto && spot > 0 ? spot : 0,
      voci: perData[data].map(o => {
        const premio = parseFloat(o.premio) || 0;
        const stimato = (contesto.stimati || []).includes(o);
        return { o, premio, chiediPremio: stimato || !(premio > 0), stimato, assegnata: null, aMano: false };
      })
    };
  });
  return new Promise(risolvi => {
    _finestraScadenze = { scheda, gruppi, contesto, risolvi };
    _disegnaScadenze();
    const ov = el('modalScadenzaOverlay');
    ov.style.display = 'flex';
    ov.setAttribute('aria-hidden', 'false');
    const primo = el('scadenzaCorpo').querySelector('input');
    if (primo) { primo.focus(); primo.select(); }
  });
}

function _disegnaScadenze() {
  const { gruppi } = _finestraScadenze;
  const piuDate = gruppi.length > 1;
  const piuOpzioni = piuDate || gruppi[0].voci.length > 1;
  el('modalScadenzaTitolo').textContent = piuOpzioni ? 'Opzioni scadute' : 'Opzione scaduta';
  el('modalScadenzaSub').textContent = piuDate
    ? 'Queste scadenze sono passate: com\'è finita?'
    : 'La scadenza del ' + _dataItaliana(gruppi[0].data) + ' è passata: com\'è finita?';
  el('scadenzaCorpo').innerHTML = gruppi.map((g, i) => `
    <div class="scad-prezzo">
      <label for="scadPrezzo${i}">Prezzo a scadenza<small>${piuDate ? 'chiusura del ' + _dataItaliana(g.data) : 'chiusura di quel giorno'}</small></label>
      <input type="number" id="scadPrezzo${i}" data-g="${i}" step="0.01" min="0" placeholder="—" enterkeyhint="done" value="${g.px > 0 ? g.px : ''}">
    </div>` + g.voci.map((v, k) => `
    <div class="scad-opz" data-g="${i}" data-v="${k}">
      <div class="scad-nome">${_eVenduta(v.o) ? 'SELL' : 'BUY'} ${parseFloat(v.o.qta)} ${_nomeOpzione(v.o)}<span class="scad-ms"></span></div>
      ${v.chiediPremio ? `<label class="scad-premio">Premio ${v.stimato ? 'stimato: scrivi quello vero' : 'mancante: scrivilo qui'}
        <input type="number" data-premio step="0.01" min="0" placeholder="—" enterkeyhint="done" value="${v.premio > 0 ? v.premio : ''}"></label>` : ''}
      <div class="scad-scelta" role="group" aria-label="Com'è finita la ${_nomeOpzione(v.o)}">
        <button type="button" data-esito="si">${_eVenduta(v.o) ? 'Assegnata' : 'Esercitata'}</button>
        <button type="button" data-esito="no">Senza valore</button>
      </div>
    </div>`).join('')).join('') + '<dl class="scad-effetti" id="scadenzaEffetti"></dl>';
  _aggiornaScadenze();
}

// Scelte proposte dal prezzo (finché non si sceglie a mano), effetti e pulsante Conferma
function _aggiornaScadenze() {
  const { scheda, gruppi } = _finestraScadenze;
  gruppi.forEach((g, i) => g.voci.forEach((v, k) => {
    const strike = parseFloat(v.o.strike);
    const itm = _eCall(v.o) ? g.px > strike : g.px < strike;
    if (!v.aMano) v.assegnata = g.px > 0 ? itm : null;
    const box = el('scadenzaCorpo').querySelector(`.scad-opz[data-g="${i}"][data-v="${k}"]`);
    const ms = box.querySelector('.scad-ms');
    ms.textContent = !(g.px > 0) ? '' : (g.px === strike ? 'ATM' : (itm ? 'ITM' : 'OTM'));
    ms.className = 'scad-ms ' + ms.textContent.toLowerCase();
    box.querySelectorAll('[data-esito]').forEach(b => {
      const on = v.assegnata !== null && v.assegnata === (b.dataset.esito === 'si');
      b.classList.toggle('attuale', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    const premio = box.querySelector('[data-premio]');
    if (premio) premio.classList.toggle('input-warning', !(v.premio > 0));
  }));

  const voci = gruppi.flatMap(g => g.voci);
  const complete = voci.every(v => v.assegnata !== null);
  el('scadenzaConferma').disabled = !complete;
  const effetti = el('scadenzaEffetti');
  if (!complete) {
    effetti.innerHTML = '<dt>Cash</dt><dd><i>—</i></dd><dt>Azioni</dt><dd><i>—</i></dd>';
    return;
  }
  const cash = _aiCentesimi(voci.reduce((t, v) => t + _premioNelCash(v.o, v.premio), 0));
  const nota = voci.some(v => !(v.premio > 0)) ? 'premio mancante'
    : (voci.every(v => _eVenduta(v.o)) ? (voci.length > 1 ? 'premi incassati' : 'premio incassato')
      : (!voci.some(v => _eVenduta(v.o)) ? (voci.length > 1 ? 'premi pagati' : 'premio pagato') : 'premi, netto'));
  // Movimenti provati su una copia della colonna: dicono anche se chiudono azioni in carico
  const copia = { ...scheda, azioni: JSON.parse(JSON.stringify(scheda.azioni || [])), pmcOverride: {} };
  const movimenti = voci.filter(v => v.assegnata).map(v => {
    const dir = _versoAzioni(v.o), q = parseFloat(v.o.qta) * moltOpz(v.o), px = parseFloat(v.o.strike);
    const { chiuse, nuove } = _muoviAzioni(copia, dir, q, px, '', '');
    const cosa = !chiuse ? '' : (nuove ? `ne chiude ${chiuse} ` : 'chiude quelle in carico ');
    return `<dd><i>${cosa}</i><span class="${dir === 'SHORT' ? 'red' : 'green'}">${dir === 'SHORT' ? 'SELL' : 'BUY'}</span> ${q} a ${formatPrezzo(px)}</dd>`;
  });
  effetti.innerHTML = `<dt>Cash</dt><dd><i>${nota}</i> <span class="${cash > 0 ? 'green' : (cash < 0 ? 'red' : 'yellow')}">${formatDebCred(cash)}</span></dd>`
    + '<dt>Azioni</dt>' + (movimenti.join('') || '<dd><i>nessun movimento</i></dd>');
}

function _chiudiScadenze(conferma) {
  if (!_finestraScadenze) return;
  const { scheda, gruppi, contesto, risolvi } = _finestraScadenze;
  if (conferma && el('scadenzaConferma').disabled) return;
  _finestraScadenze = null;
  const ov = el('modalScadenzaOverlay');
  ov.style.display = 'none';
  ov.setAttribute('aria-hidden', 'true');
  el('scadenzaCorpo').innerHTML = '';
  if (!conferma) {
    gruppi.forEach(g => g.voci.forEach(v => _scadenzeRimandate.add(v.o)));
    risolvi(false);
    return;
  }
  registraScadenze(scheda, gruppi.flatMap(g => g.voci.map(v => ({ o: v.o, assegnata: v.assegnata, premio: v.premio, px: g.px }))));
  // Il prezzo a scadenza è più recente dello Spot della scheda: lo sostituisce
  const ultimo = gruppi.filter(g => g.px > 0).pop();
  if (ultimo && contesto.spotDel && contesto.spotDel <= ultimo.data) _scriviParametri(scheda, { spot: ultimo.px });
  risolvi(true);
}

// Finestra per la scheda a video: data portata a mano dopo la scadenza, o clic su «scaduta»
function apriScadenzeScheda() {
  const s = schedaAttiva();
  if (_finestraScadenze || !scadenzeDaRegistrare(s).length) return;
  const prima = stato.schede[stato.attiva - 1];
  const spotFermo = !!(prima && prima.par) && parseFloat(prima.par.spot) === parseFloat(s.par.spot);
  chiediScadenze(s, { spotDel: spotFermo ? (prima.par.dataAnalisi || '') : null }).then(registrate => {
    if (!registrate) return;
    _ridisegnaDopoScadenze();
    mostraStatus('✓ Scadenza registrata');
  });
}

el('scadenzaCorpo').addEventListener('input', e => {
  const v = Math.max(0, parseFloat(e.target.value) || 0);
  const box = e.target.closest('.scad-opz');
  if (box) _finestraScadenze.gruppi[+box.dataset.g].voci[+box.dataset.v].premio = v;
  else _finestraScadenze.gruppi[+e.target.dataset.g].px = v;
  _aggiornaScadenze();
});
el('scadenzaCorpo').addEventListener('click', e => {
  const b = e.target.closest('[data-esito]');
  if (!b) return;
  const box = b.closest('.scad-opz');
  const v = _finestraScadenze.gruppi[+box.dataset.g].voci[+box.dataset.v];
  v.assegnata = b.dataset.esito === 'si';
  v.aMano = true;
  _aggiornaScadenze();
});
// Invio: sul PC conferma; sul telefono chiude la tastiera, così si vede la proposta
el('scadenzaCorpo').addEventListener('keydown', e => {
  if (e.key !== 'Enter' || e.target.tagName !== 'INPUT') return;
  e.preventDefault();
  if (window.matchMedia('(pointer: coarse)').matches) e.target.blur();
  else _chiudiScadenze(true);
});
el('scadenzaConferma').addEventListener('click', () => _chiudiScadenze(true));
el('scadenzaNonOra').addEventListener('click', () => _chiudiScadenze(false));
el('modalScadenzaOverlay').addEventListener('click', e => { if (e.target === e.currentTarget) _chiudiScadenze(false); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') _chiudiScadenze(false); });

// Data analisi di una comparazione portata a mano dopo la scadenza: la finestra si apre da sola
// (una volta: dopo «Non ora» resta il clic su «scaduta» nella riga). Scritta da tastiera la data
// passa da valori intermedi: si aspetta Invio o l'uscita dal campo, dal calendario è immediata.
(function () {
  const campo = el('dataAnalisi');
  let daTastiera = false;
  const controlla = () => {
    daTastiera = false;
    if (scadenzeDaRegistrare(schedaAttiva()).some(o => !_scadenzeRimandate.has(o))) apriScadenzeScheda();
  };
  campo.addEventListener('keydown', e => {
    if (e.key === 'Enter') { if (daTastiera) controlla(); }
    else if (/^([0-9]|Arrow(Up|Down)|Backspace|Delete)$/.test(e.key)) daTastiera = true;
  });
  campo.addEventListener('pointerdown', () => { daTastiera = false; });
  campo.addEventListener('change', () => { if (!daTastiera) controlla(); });
  campo.addEventListener('blur', () => { if (daTastiera) controlla(); });
})();

// ============================================================
// RIGHE IN TABELLA
// ============================================================
// Riga di un'opzione registrata: al posto dei valori calcolati c'è com'è finita
function mostraEsitoRiga(tr, opz, idx) {
  const e = opz.esito;
  tr.classList.remove('row-off');
  tr.classList.add('opz-registrata');
  tr.title = 'Opzione chiusa' + (e.tipo === 'chiusa' ? '' : ' alla scadenza') + ': non entra in nessun calcolo, la riga resta come storico';
  tr.querySelectorAll('select, input').forEach(c => { c.disabled = true; c.classList.remove('input-warning'); });
  tr.querySelector('.btn-stato').disabled = true; // già fuori dai conteggi: l'occhio non serve
  const calcolate = [];
  for (let td = tr.querySelector('td[data-label="Premio"]').nextElementSibling; td && !td.classList.contains('td-del'); td = td.nextElementSibling) calcolate.push(td);
  calcolate.forEach(td => td.classList.add('cella-calcolata'));
  const td = document.createElement('td');
  td.className = 'td-esito';
  td.colSpan = calcolate.length;
  const etichetta = MOTIVI_CASH[_motivoEsito(opz)];
  const cash = valoreNelCash(schedaAttiva(), e);
  td.innerHTML = `<div class="riga-esito"><span class="esito-tag">${etichetta}</span>
    <span class="esito-testo">${e.tipo === 'chiusa' ? `a <b>${_prezzoOpzione(e.px)}</b>, ` : 'premio '}<b class="${cash > 0 ? 'green' : (cash < 0 ? 'red' : 'yellow')}">${formatDebCred(cash)}</b> nel Cash${e.tipo === 'assegnata'
      ? `, <b>${e.dir === 'SHORT' ? 'SELL' : 'BUY'} ${e.q}</b> azioni a <b>${formatPrezzo(parseFloat(opz.strike))}</b>` : ''}</span></div>`;
  const annulla = document.createElement('button');
  annulla.type = 'button';
  annulla.className = 'esito-annulla';
  annulla.textContent = 'annulla';
  annulla.title = e.tipo === 'chiusa' ? 'L\'opzione torna aperta e il risultato esce dal Cash'
    : 'L\'opzione torna aperta, il premio esce dal Cash e il movimento sulle azioni si toglie';
  annulla.addEventListener('click', () => annullaEsito(idx));
  td.firstChild.appendChild(annulla);
  tr.insertBefore(td, calcolate[0]);
}

// Riga della colonna Azioni arrivata da un'opzione: etichetta «da CALL 100»
// (sul PC dentro la casella Q.tà, sul telefono in fondo alla scheda della riga)
function segnaProvenienza(tr, testo) {
  [['pc', 'td[data-label="Q.tà"]'], ['tel', 'td.td-del']].forEach(([dove, cella]) => {
    const tag = document.createElement('span');
    tag.className = 'esito-tag tag-da ' + dove;
    tag.textContent = testo;
    tr.querySelector(cella).appendChild(tag);
  });
}

// «scaduta» nella colonna DTE: riapre la finestra
el('bodyOpzioni').addEventListener('click', e => { if (e.target.closest('.gg-scaduta')) apriScadenzeScheda(); });
