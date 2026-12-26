// chiusura.js — chiudere un'opzione prima della scadenza
// Parte di Mastering: l'ordine di caricamento è definito in index.html.
//
// «Chiudi» sulla riga chiede a che prezzo è stata chiusa. Il risultato (premio contro prezzo di
// chiusura) va nel Cash con il suo movimento nello storico (cash.js) e la riga resta in tabella
// come CHIUSA, fuori da tutti i conteggi, con opz.esito = { tipo: 'chiusa', id, px, cash, data }.
// «annulla» la riapre (annullaEsito, assegnazione.js).
//
// Chiudendo solo una parte dei contratti la riga si divide: quelli ancora aperti restano nella
// loro, i chiusi passano in una riga nuova subito sotto (esito.parte).
//
// Vale per azioni, indici e commodities.

let _chiusura = null; // finestra aperta: { o, q, px, premio }, null = non ancora scritto

// ============================================================
// REGOLE
// ============================================================
// Risultato: per una venduta premio − prezzo di chiusura, per una comprata il contrario
function _risultatoChiusura(o, q, px, premio) { return _premioNelCash({ ...o, qta: q }, premio - px); }

// Contratti rimasti aperti della stessa opzione, dopo una chiusura parziale
function _rigaGemella(scheda, o) {
  const campi = ['strumento', 'lato', 'pos', 'tipo', 'strike', 'scadenza', 'premio'];
  return (scheda.opzioni || []).find(x => x !== o && x.attivo !== false && x.stato !== 'CHIUSA'
    && campi.every(c => String(x[c]) === String(o[c])));
}

// Chiude q contratti dell'opzione nella scheda a video
function chiudiOpzione(o, q, px, premio) {
  const s = schedaAttiva();
  const movimenti = movimentiDelCash(s);
  // La Matrice ha la data dell'apertura: lì vale oggi. Dopo la scadenza non si chiude più niente
  const data = s === stato.schede[0] ? dataOggiIso() : el('dataAnalisi').value;
  const esito = {
    tipo: 'chiusa', id: _nuovoIdCash(), px,
    cash: _risultatoChiusura(o, q, px, premio),
    data: o.scadenza && o.scadenza < data ? o.scadenza : data
  };
  o.premio = premio;
  let chiusa = o;
  const resto = Math.round((parseFloat(o.qta) - q) * 1e6) / 1e6;
  if (resto > 0) {
    chiusa = { ...o, qta: q };
    o.qta = resto;
    esito.parte = true;
    s.opzioni.splice(s.opzioni.indexOf(o) + 1, 0, chiusa);
  }
  chiusa.stato = 'CHIUSA';
  chiusa.esito = esito;
  movimenti.push(movimentoDaOpzione(chiusa));
  _scriviParametri(s, { cash: sommaMovimentiCash(movimenti) });
  renderOpzioni();
  calcolaTutto();
  mostraStatus('✓ ' + _nomeOpzione(o) + ' chiusa: ' + formatDebCred(esito.cash) + ' nel Cash');
}

// ============================================================
// PULSANTE NELLA RIGA
// ============================================================
// Sul PC sotto il prezzo attuale, sul telefono in fondo alla riga accanto al cestino
function aggiungiChiudi(tdPrezzo, tdDel, o) {
  [[tdPrezzo, 'chiudi-link', 'append'], [tdDel, 'chiudi-btn', 'prepend']].forEach(([td, classe, come]) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = classe;
    b.textContent = 'Chiudi';
    b.title = 'Chiudi l\'opzione prima della scadenza: scrivi il prezzo, il risultato va nel Cash';
    b.addEventListener('click', () => apriChiusura(o));
    td.classList.add('con-chiudi');
    td[come](b);
  });
}

// ============================================================
// FINESTRA «CHIUDI OPZIONE»
// ============================================================
const _prezzoOpzione = v => v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 4 });
const _scritto = campo => { const v = parseFloat(campo.value); return v >= 0 ? v : null; };

function apriChiusura(o) {
  const qta = parseFloat(o.qta) || 0;
  if (!(qta > 0) || !(parseFloat(o.strike) > 0)) { mostraStatus('Scrivi prima quantità e strike', true); return; }
  const premio = parseFloat(o.premio) || 0;
  _chiusura = { o, q: qta, px: null, premio: premio > 0 ? premio : null };

  el('modalChiusuraSub').textContent = _contrattiOpzione(o) + (o.scadenza ? ', scade il ' + _dataItaliana(o.scadenza) : '')
    + (stato.attiva === 0 ? '. Sei nella Matrice: per tenerla com\'era all\'apertura, chiudila in una comparazione.' : '');
  el('chiusuraQtaRiga').hidden = !(qta > 1);
  el('chiusuraQtaDi').textContent = 'su ' + qta;
  el('chiusuraQta').value = qta;
  el('chiusuraQta').max = qta;
  el('chiusuraPrezzo').value = '';
  el('chiusuraPremioRiga').hidden = premio > 0;
  el('chiusuraPremio').value = '';
  // Prezzo teorico senza lo scenario eventualmente acceso
  const g = window.conScenarioWhatIf ? window.conScenarioWhatIf(null, () => calcolaGrecheOpzione(o)) : calcolaGrecheOpzione(o);
  el('chiusuraAttuale').textContent = g && isFinite(g.price)
    ? 'prezzo attuale nell\'app: ' + g.price.toLocaleString('en-US', { minimumFractionDigits: 3, maximumFractionDigits: 3 })
    : 'quello del tuo ordine';

  const ov = el('modalChiusuraOverlay');
  ov.style.display = 'flex';
  ov.setAttribute('aria-hidden', 'false');
  _aggiornaChiusura();
  el('chiusuraPrezzo').focus();
}

function _aggiornaChiusura() {
  const { o, q, px, premio } = _chiusura;
  const qOk = q > 0 && q <= parseFloat(o.qta);
  const ok = qOk && px !== null && premio !== null;
  el('chiusuraQta').classList.toggle('input-warning', !qOk);
  el('chiusuraPremio').classList.toggle('input-warning', premio === null);
  el('chiusuraConferma').disabled = !ok;
  const effetti = el('chiusuraEffetti');
  if (!ok) {
    effetti.innerHTML = '<dt>Risultato</dt><dd><i>—</i></dd><dt>Cash</dt><dd><i>—</i></dd>';
    return;
  }
  const v = _risultatoChiusura(o, q, px, premio);
  const prima = _cashDellaScheda(schedaAttiva());
  const [a, b] = _eVenduta(o) ? [premio, px] : [px, premio];
  const conto = `(${_prezzoOpzione(a)} − ${_prezzoOpzione(b)})${q === 1 ? '' : ' × ' + q} × ${moltOpz(o).toLocaleString('en-US')}`;
  const colore = x => (x > 0 ? 'green' : (x < 0 ? 'red' : 'yellow'));
  const dopo = _aiCentesimi(prima + v);
  effetti.innerHTML = `<dt>${conto}</dt><dd class="scad-risultato ${colore(v)}">${formatDebCred(v)}</dd>`
    + `<dt>Cash</dt><dd><i>${formatEuro(prima)} →</i> <span class="${colore(dopo)}">${formatDebCred(dopo)}</span></dd>`;
}

function _fineChiusura(conferma) {
  if (!_chiusura || (conferma && el('chiusuraConferma').disabled)) return;
  const { o, q, px, premio } = _chiusura;
  _chiusura = null;
  const ov = el('modalChiusuraOverlay');
  ov.style.display = 'none';
  ov.setAttribute('aria-hidden', 'true');
  if (conferma) chiudiOpzione(o, q, px, premio);
}

el('chiusuraCorpo').addEventListener('input', () => {
  _chiusura.q = parseFloat(el('chiusuraQta').value) || 0;
  _chiusura.px = _scritto(el('chiusuraPrezzo'));
  if (!el('chiusuraPremioRiga').hidden) _chiusura.premio = _scritto(el('chiusuraPremio'));
  _aggiornaChiusura();
});
// Invio: sul PC conferma; sul telefono chiude la tastiera, così si vede il risultato
el('chiusuraCorpo').addEventListener('keydown', e => {
  if (e.key !== 'Enter' || e.target.tagName !== 'INPUT') return;
  e.preventDefault();
  if (window.matchMedia('(pointer: coarse)').matches) e.target.blur();
  else _fineChiusura(true);
});
el('chiusuraConferma').addEventListener('click', () => _fineChiusura(true));
el('chiusuraAnnulla').addEventListener('click', () => _fineChiusura(false));
el('modalChiusuraOverlay').addEventListener('click', e => { if (e.target === e.currentTarget) _fineChiusura(false); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') _fineChiusura(false); });
