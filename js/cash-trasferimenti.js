// cash-trasferimenti.js — «Trasferisci nel Cash»: il P&L realizzato di futures chiusi
// e di opzioni chiuse a un prezzo passa nel Cash della scheda attiva, con storico.
// Parte di Mastering: l'ordine di caricamento è definito in index.html.
//
// Regole:
// - Futures: pulsante «→ Cash» accanto al P&L RLZD della colonna. Il modale propone il
//   realizzato non ancora trasferito (modificabile con il valore della piattaforma).
//   Le righe restano visibili, segnate «in cash» (m.inCash), ed escono dai totali.
// - Opzioni: pulsante «Chiudi» sulla riga. Il modale chiede prezzo di chiusura
//   (proposto il Prezzo att.), quantità e fee e calcola il P&L. La riga chiusa resta
//   visibile (stato CHIUSA + opz.chiusura); con chiusura parziale si separa la quantità chiusa.
// - Ogni trasferimento si somma al Cash e finisce nello storico della scheda (scheda.cashMov),
//   visibile passando il mouse sul Cash. Dallo storico (o da ↺ sulla riga opzione) si annulla:
//   l'importo esce dal Cash e la posizione torna com'era.

  function r2Cash(v) { return Math.round((parseFloat(v) || 0) * 100) / 100; }

  function nuovoIdMovCash() {
    return 'm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  }

  function oraAdessoCash() {
    const d = new Date();
    return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  }

  function movimentiCash(scheda) {
    if (!scheda) return [];
    if (!Array.isArray(scheda.cashMov)) scheda.cashMov = [];
    return scheda.cashMov;
  }

  // Somma un importo al Cash della scheda attiva passando dal campo, così valgono
  // gli stessi aggiornamenti dell'inserimento a mano (stato, parametri della scheda, colori, ricalcolo)
  function aggiungiAlCash(delta) {
    const inp = el('cash');
    if (!inp) return;
    const nuovo = r2Cash((parseFloat(inp.value) || 0) + (parseFloat(delta) || 0));
    inp.value = nuovo;
    inp.dispatchEvent(new Event('input', { bubbles: true }));
  }

  function nomeColonnaCash(scheda, col) {
    const nomi = { NES: 'Front', front_2: 'Front 2', MES: 'Back', back_2: 'Back 2' };
    const nome = (col === 'NES' && stato.modalita === 'azioni') ? 'Azioni' : (nomi[col] || col);
    const tipo = scheda && scheda['tipo' + col];
    const strumento = (typeof _tipoLabelCol === 'function') ? _tipoLabelCol(tipo, col) : (tipo || col);
    return (strumento && strumento !== col && strumento !== 'AZIONI') ? nome + ' · ' + strumento : nome;
  }

  function descriviOpzioneCash(opz, qta) {
    const lato = stato.modalita === 'azioni' ? '' : (opz.lato === 'BACK' ? ' Back' : ' Front');
    const scad = opz.scadenza ? ' · scad. ' + opz.scadenza.split('-').reverse().join('/') : '';
    return (opz.pos || 'SELL') + ' ' + qta + ' ' + (opz.tipo || 'PUT') + ' ' + (opz.strike || '—') +
      ' · ' + (opz.strumento || 'MES') + lato + scad;
  }

  function classeSegnoCash(v) { return v > 0 ? 'green' : (v < 0 ? 'red' : 'muted'); }

  // ============================================================
  // MODALE
  // ============================================================
  // cfg: { titolo, sub, campi (html), calcola(box) → { importo, valido, html }, conferma(importo) }
  let _cashModaleCfg = null;

  function apriModaleCash(cfg) {
    const ov = el('modalCashOverlay');
    if (!ov) return;
    _cashModaleCfg = cfg;
    el('modalCashTitolo').textContent = cfg.titolo;
    el('modalCashSub').textContent = cfg.sub || '';
    const box = el('modalCashCampi');
    box.innerHTML = cfg.campi;
    box.querySelectorAll('input').forEach(i => i.addEventListener('input', aggiornaModaleCash));
    aggiornaModaleCash();
    ov.style.display = 'flex';
    ov.setAttribute('aria-hidden', 'false');
    const primo = box.querySelector('input');
    if (primo) { primo.focus(); primo.select(); }
  }

  function chiudiModaleCash() {
    const ov = el('modalCashOverlay');
    if (!ov) return;
    ov.style.display = 'none';
    ov.setAttribute('aria-hidden', 'true');
    _cashModaleCfg = null;
  }

  function aggiornaModaleCash() {
    if (!_cashModaleCfg) return null;
    const r = _cashModaleCfg.calcola(el('modalCashCampi'));
    const cashOra = parseFloat(el('cash').value) || 0;
    let html = r.html || '';
    if (r.valido) {
      const dopo = r2Cash(cashOra + r.importo);
      html += '<div class="cash-riep-riga">Cash: <span class="' + classeSegnoCash(cashOra) + '">' + formatEuro(cashOra) +
        '</span> → <strong class="' + classeSegnoCash(dopo) + '">' + formatEuro(dopo) + '</strong></div>';
    }
    el('modalCashRiepilogo').innerHTML = html;
    el('modalCashConferma').disabled = !r.valido;
    return r;
  }

  function confermaModaleCash() {
    if (!_cashModaleCfg) return;
    const r = aggiornaModaleCash();
    if (!r || !r.valido) return;
    const cfg = _cashModaleCfg;
    chiudiModaleCash();
    cfg.conferma(r2Cash(r.importo), r);
  }

  (function collegaModaleCash() {
    const ov = el('modalCashOverlay');
    if (!ov) return;
    el('modalCashAnnulla').addEventListener('click', chiudiModaleCash);
    el('modalCashConferma').addEventListener('click', confermaModaleCash);
    ov.addEventListener('click', e => { if (e.target === ov) chiudiModaleCash(); });
    ov.addEventListener('keydown', e => {
      if (e.key === 'Escape') { e.preventDefault(); chiudiModaleCash(); }
      else if (e.key === 'Enter') { e.preventDefault(); confermaModaleCash(); }
    });
  })();

  // ============================================================
  // FUTURES: pulsante «→ Cash» accanto al P&L RLZD della colonna
  // ============================================================
  function aggiornaPulsanteCashColonna(col, res) {
    const pnlEl = el('csPnl' + col);
    const item = pnlEl && pnlEl.parentNode;
    if (!item) return;
    let btn = item.querySelector('.btn-cash-col');
    if (!btn) {
      btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn-cash-col';
      btn.textContent = '→ Cash';
      btn.addEventListener('click', () => trasferisciColonnaInCash(col));
      item.appendChild(btn);
    }
    const q = (res && res.qDaTrasferire) || 0;
    const pnl = (res && res.pnlDaTrasferire) || 0;
    const visibile = q > 0 || Math.abs(pnl) >= 0.005;
    btn.style.display = visibile ? '' : 'none';
    btn.title = 'Trasferisci nel Cash il P&L realizzato non ancora trasferito (' + formatEuro(pnl) +
      (q > 0 ? ', ' + q + ' contratti chiusi' : '') + '). Le righe restano visibili, segnate «in cash».';
  }

  function trasferisciColonnaInCash(col) {
    const scheda = schedaAttiva();
    const res = calcolaColonna(scheda, col);
    const pnl = r2Cash(res.pnlDaTrasferire || 0);
    const q = res.qDaTrasferire || 0;
    if (!(q > 0) && Math.abs(pnl) < 0.005) return;
    const nome = nomeColonnaCash(scheda, col);
    apriModaleCash({
      titolo: 'Trasferisci nel Cash',
      sub: nome + ' — chiusure non ancora nel Cash: ' + q + (q === 1 ? ' contratto' : ' contratti'),
      campi:
        '<div class="cash-campo"><span class="cash-etichetta">P&amp;L calcolato dall\'app</span>' +
        '<span class="cash-valore ' + classeSegnoCash(pnl) + '">' + formatEuro(pnl) + '</span></div>' +
        '<label class="cash-campo"><span class="cash-etichetta">P&amp;L da trasferire</span>' +
        '<input type="number" lang="en-US" step="0.01" class="cash-input" data-campo="importo" value="' + pnl + '"></label>' +
        '<p class="cash-nota">Puoi correggerlo con il valore letto in piattaforma. Positivo = profitto, negativo = perdita.</p>',
      calcola(box) {
        const v = box.querySelector('[data-campo="importo"]').value;
        const importo = parseFloat(v);
        return { importo, valido: v !== '' && isFinite(importo) };
      },
      conferma(importo) {
        const id = nuovoIdMovCash();
        const ora = calcolaColonna(scheda, col);
        ora.righe.forEach((info, idx) => {
          const m = scheda[col][idx];
          if (!m || m.attivo === false || !(info.qChiusa > 0)) return;
          const dq = info.qChiusa - (info.qInCash || 0);
          const dp = (info.pnlRealizzato || 0) - (info.pnlInCash || 0);
          if (dq <= 0 && Math.abs(dp) < 0.005) return;
          if (!Array.isArray(m.inCash)) m.inCash = [];
          m.inCash.push({ mov: id, q: Math.max(0, dq), pnl: dp });
        });
        movimentiCash(scheda).push({
          id, data: dataOggiIso(), ora: oraAdessoCash(), tipo: 'futures', col,
          origine: nome + ' · ' + q + (q === 1 ? ' contratto' : ' contratti'),
          importo, calcolato: pnl
        });
        aggiungiAlCash(importo);
        renderMovimenti(col);
        calcolaTutto();
        if (typeof mostraStatus === 'function') mostraStatus('✓ ' + formatEuro(importo) + ' trasferiti nel Cash');
      }
    });
  }

  // ============================================================
  // OPZIONI: chiusura a un prezzo e trasferimento nel Cash
  // ============================================================
  function chiudiOpzioneInCash(idx) {
    const scheda = schedaAttiva();
    const opz = scheda.opzioni[idx];
    if (!opz || opz.stato === 'CHIUSA') return;
    const qtaRiga = parseFloat(opz.qta) || 0;
    if (!(qtaRiga > 0)) { alert('La riga non ha quantità da chiudere.'); return; }
    const basis = parseFloat(scheda.basis) || 0;
    const premio = parseFloat(premioCarico(opz, basis)) || 0;
    const g = calcolaGrecheOpzione(opz);
    const teorico = (g && isFinite(g.price)) ? Math.max(0, r2Cash(g.price)) : 0;
    const molt = moltOpz(opz) || 1;
    const side = opz.pos === 'SELL' ? -1 : 1;
    apriModaleCash({
      titolo: 'Chiudi opzione e trasferisci nel Cash',
      sub: descriviOpzioneCash(opz, qtaRiga) + ' · premio ' + formatPrezzo(premio),
      campi:
        '<label class="cash-campo"><span class="cash-etichetta">Prezzo di chiusura</span>' +
        '<input type="number" lang="en-US" step="0.05" min="0" class="cash-input" data-campo="prezzo" value="' + teorico + '"></label>' +
        '<p class="cash-nota">Proposto il Prezzo att. (' + formatPrezzo(teorico) + '). 0 = scaduta senza valore.</p>' +
        '<label class="cash-campo"><span class="cash-etichetta">Quantità</span>' +
        '<input type="number" lang="en-US" step="1" min="1" max="' + qtaRiga + '" class="cash-input" data-campo="qta" value="' + qtaRiga + '"></label>' +
        '<label class="cash-campo"><span class="cash-etichetta">Fee totali</span>' +
        '<input type="number" lang="en-US" step="0.01" min="0" class="cash-input" data-campo="fee" value="0"></label>',
      calcola(box) {
        const vPx = box.querySelector('[data-campo="prezzo"]').value;
        const px = parseFloat(vPx);
        const q = parseFloat(box.querySelector('[data-campo="qta"]').value);
        const fee = parseFloat(box.querySelector('[data-campo="fee"]').value) || 0;
        if (vPx === '' || !isFinite(px) || px < 0) {
          return { valido: false, html: '<div class="cash-riep-riga muted">Inserisci il prezzo di chiusura.</div>' };
        }
        if (!(q > 0) || q > qtaRiga || Math.floor(q) !== q) {
          return { valido: false, html: '<div class="cash-riep-riga red">Quantità tra 1 e ' + qtaRiga + '.</div>' };
        }
        const importo = r2Cash((px - premio) * side * q * molt - fee);
        const html = '<div class="cash-riep-pl">P&amp;L realizzato: <strong class="' + classeSegnoCash(importo) + '">' +
          formatEuro(importo) + '</strong></div>' +
          '<div class="cash-riep-riga muted">(' + formatPrezzo(px) + ' − ' + formatPrezzo(premio) + ') × ' +
          q + ' q.tà × ' + molt + ' molt. × ' + (side < 0 ? '(−1 SELL)' : '(+1 BUY)') +
          (fee ? ' − fee ' + formatEuro(fee) : '') + '</div>';
        return { importo, valido: true, html, px, q, fee };
      },
      conferma(importo, r) {
        const px = r.px, q = r.q, fee = r.fee;
        const id = nuovoIdMovCash();
        const chiusura = { mov: id, prezzo: px, qta: q, fee, pnl: importo, data: dataOggiIso() };
        if (!opz.uid) opz.uid = nuovoIdMovCash();
        if (q < qtaRiga) {
          // Chiusura parziale: la quantità chiusa diventa una riga a sé, subito sotto
          const chiusa = Object.assign({}, opz, { qta: q, stato: 'CHIUSA', chiusura });
          opz.qta = qtaRiga - q;
          scheda.opzioni.splice(scheda.opzioni.indexOf(opz) + 1, 0, chiusa);
        } else {
          opz.stato = 'CHIUSA';
          opz.chiusura = chiusura;
        }
        movimentiCash(scheda).push({
          id, data: chiusura.data, ora: oraAdessoCash(), tipo: 'opzione',
          origine: descriviOpzioneCash(opz, q) + ' @ ' + formatPrezzo(px),
          importo, calcolato: importo
        });
        aggiungiAlCash(importo);
        renderOpzioni();
        calcolaTutto();
        if (typeof mostraStatus === 'function') mostraStatus('✓ Opzione chiusa: ' + formatEuro(importo) + ' nel Cash');
      }
    });
  }

  // ============================================================
  // ANNULLA un trasferimento: l'importo esce dal Cash, la posizione torna com'era
  // ============================================================
  function stessaOpzioneCash(a, b) {
    return a.uid === b.uid && a.pos === b.pos && a.tipo === b.tipo && a.strike === b.strike &&
      a.scadenza === b.scadenza && a.premio === b.premio && a.lato === b.lato &&
      (a.strumento || 'MES') === (b.strumento || 'MES');
  }

  function annullaMovimentoCash(id, senzaConferma) {
    const scheda = schedaAttiva();
    const lista = movimentiCash(scheda);
    const mov = lista.find(m => m.id === id);
    if (!mov) return;
    // Righe del trasferimento ancora presenti? (possono essere state cancellate nel frattempo)
    const righePresenti =
      COLONNE_FUT.some(col => (scheda[col] || []).some(m => Array.isArray(m.inCash) && m.inCash.some(t => t.mov === id))) ||
      (scheda.opzioni || []).some(o => o.chiusura && o.chiusura.mov === id);
    const dettaglio = righePresenti
      ? 'L\'importo esce dal Cash e la posizione torna come prima del trasferimento.'
      : 'Attenzione: le righe di questo trasferimento sono state cancellate, quindi l\'importo esce solo dal Cash.';
    if (!senzaConferma && !confirm('Annullare il trasferimento di ' + formatEuro(mov.importo) + ' (' + mov.origine + ')?\n\n' +
      dettaglio)) return;
    // Futures: tolgono la quota segnata «in cash» da questo movimento
    COLONNE_FUT.forEach(col => (scheda[col] || []).forEach(m => {
      if (!Array.isArray(m.inCash)) return;
      m.inCash = m.inCash.filter(t => t.mov !== id);
      if (!m.inCash.length) delete m.inCash;
    }));
    // Opzioni: la riga si riapre; se era una chiusura parziale torna nella riga di origine
    const opzioni = scheda.opzioni || [];
    for (let i = opzioni.length - 1; i >= 0; i--) {
      const o = opzioni[i];
      if (!o.chiusura || o.chiusura.mov !== id) continue;
      const origine = o.uid ? opzioni.find((x, j) => j !== i && x.stato !== 'CHIUSA' && stessaOpzioneCash(x, o)) : null;
      if (origine) {
        origine.qta = (parseFloat(origine.qta) || 0) + (parseFloat(o.qta) || 0);
        opzioni.splice(i, 1);
      } else {
        o.stato = 'APERTA';
        delete o.chiusura;
      }
    }
    scheda.cashMov = lista.filter(m => m.id !== id);
    aggiungiAlCash(-(parseFloat(mov.importo) || 0));
    COLONNE_FUT.forEach(c => renderMovimenti(c));
    renderOpzioni();
    calcolaTutto();
    aggiornaPannelloCash();
    if (typeof mostraStatus === 'function') mostraStatus('↺ Trasferimento annullato');
  }

  // ============================================================
  // STORICO del Cash: passando il mouse sul campo Cash
  // ============================================================
  function gruppoCash() {
    const inp = el('cash');
    return inp ? inp.closest('.param-group') : null;
  }

  function aggiornaBadgeCash() {
    const g = gruppoCash();
    if (!g) return;
    g.classList.add('cash-group');
    let badge = g.querySelector('.cash-badge');
    if (!badge) {
      badge = document.createElement('button');
      badge.type = 'button';
      badge.className = 'cash-badge';
      badge.addEventListener('click', e => {
        e.stopPropagation();
        g.classList.toggle('cash-storico-fisso');
        aggiornaPannelloCash();
      });
      const label = g.querySelector('.label');
      if (label) label.after(badge); else g.prepend(badge);
    }
    const n = movimentiCash(schedaAttiva()).length;
    badge.textContent = n + ' mov.';
    badge.title = 'Storico del Cash: ' + n + (n === 1 ? ' trasferimento' : ' trasferimenti') + ' (clic per tenerlo aperto)';
    badge.style.display = n ? '' : 'none';
    if (!n) g.classList.remove('cash-storico-aperto', 'cash-storico-fisso');
  }

  function aggiornaPannelloCash() {
    const g = gruppoCash();
    if (!g) return;
    let pan = g.querySelector('.cash-storico');
    if (!pan) {
      pan = document.createElement('div');
      pan.className = 'cash-storico';
      pan.addEventListener('click', e => {
        const b = e.target.closest('[data-annulla]');
        if (b) annullaMovimentoCash(b.dataset.annulla);
      });
      g.appendChild(pan);
    }
    const lista = movimentiCash(schedaAttiva());
    const cash = parseFloat(el('cash').value) || 0;
    const somma = lista.reduce((s, m) => s + (parseFloat(m.importo) || 0), 0);
    const altro = r2Cash(cash - somma);
    let html = '<div class="cash-storico-titolo">Storico Cash · ' + (schedaAttiva().nome || 'Matrice') + '</div>';
    lista.forEach(m => {
      const d = (m.data || '').split('-').reverse().join('/');
      html += '<div class="cash-storico-riga">' +
        '<span class="cs-data">' + d + (m.ora ? ' ' + m.ora : '') + '</span>' +
        '<span class="cs-orig"></span>' +
        '<span class="cs-imp ' + classeSegnoCash(m.importo) + '">' + formatEuro(m.importo) + '</span>' +
        '<button type="button" class="cs-annulla" data-annulla="' + m.id + '" title="Annulla il trasferimento: l\'importo esce dal Cash e la posizione torna com\'era">↺</button>' +
        '</div>';
    });
    if (Math.abs(altro) >= 0.005) {
      html += '<div class="cash-storico-riga cs-altro"><span class="cs-data"></span><span class="cs-orig">Altro (inserito a mano)</span>' +
        '<span class="cs-imp ' + classeSegnoCash(altro) + '">' + formatEuro(altro) + '</span><span></span></div>';
    }
    html += '<div class="cash-storico-riga cs-tot"><span class="cs-data"></span><span class="cs-orig">Totale Cash</span>' +
      '<span class="cs-imp ' + classeSegnoCash(cash) + '">' + formatEuro(cash) + '</span><span></span></div>';
    pan.innerHTML = html;
    // Origine scritta come testo (può contenere caratteri qualsiasi)
    pan.querySelectorAll('.cash-storico-riga .cs-orig').forEach((s, i) => {
      if (lista[i]) s.textContent = lista[i].origine || '';
    });
  }

  (function collegaStoricoCash() {
    const g = gruppoCash();
    if (!g) return;
    const inp = el('cash');
    let titolo = inp.title;
    let timer = null;
    g.addEventListener('mouseenter', () => {
      clearTimeout(timer);
      if (!movimentiCash(schedaAttiva()).length) return;
      aggiornaPannelloCash();
      if (inp.title) { titolo = inp.title; inp.title = ''; } // niente doppio tooltip
      g.classList.add('cash-storico-aperto');
    });
    g.addEventListener('mouseleave', () => {
      timer = setTimeout(() => {
        g.classList.remove('cash-storico-aperto');
        if (!inp.title) inp.title = titolo;
      }, 250);
    });
    document.addEventListener('click', e => {
      if (!g.contains(e.target)) g.classList.remove('cash-storico-fisso');
    });
    aggiornaBadgeCash();
  })();
