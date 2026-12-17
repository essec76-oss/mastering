// render-opzioni.js — render opzioni: greche, colonne extra e P&L combinato
// Parte di Mastering (già app.js): l ordine di caricamento è definito in index.html.
//
// Richiesta 4 — Il vecchio checkbox "Includi nei conteggi" è stato eliminato.
// La colonna Stato ora mostra il pulsante NASCONDI / MOSTRA: cliccandolo la
// riga resta visibile ma è esclusa da conteggi, valori numerici e grafico
// (stesso effetto del vecchio checkbox). Lo stato APERTA/CHIUSA resta nel
// dato per compatibilità con i salvataggi, ma non è più editabile da riga.
// Lato (Front/Back): fissato alla creazione, mostrato come badge in sola lettura.

  function formatGreek(v, digits = 3) {
    if (!isFinite(v)) return '—';
    return v.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
  }
  function formatGreekAuto(v, minDig, maxDig) {
    if (!isFinite(v)) return '—';
    return v.toLocaleString('en-US', { minimumFractionDigits: minDig, maximumFractionDigits: maxDig });
  }

  function premioEffettivo(opz) {
    if (opz.premio && opz.premio !== 0) return opz.premio;
    const spot = parseFloat(el('prezzoSpot').value) || 0;
    if (!(spot > 0)) return 0;
    const g = calcolaGrecheOpzione(opz);
    return isFinite(g.price) ? g.price : 0;
  }

  function aggiornaGiorniResidui(tr, opz) {
    const ggCell = tr.querySelector('[data-field="gg"]');
    if (!ggCell) return;
    const gg = giorniResiduiOpzione(opz);
    if (gg === null) {
      ggCell.textContent = '—';
      ggCell.style.color = '';
      return;
    }
    ggCell.textContent = String(gg);
    ggCell.title = '';
    ggCell.style.color = gg < 0 ? 'var(--red)' : (gg <= 7 ? 'var(--yellow)' : 'var(--muted)');
    // 0 DTE: ore e minuti alla scadenza (16:00 New York); dopo la scadenza → rosso
    if (gg === 0) {
      const o = oreResidueOpzione(opz);
      if (o) {
        ggCell.textContent = '0 · ' + o.h + 'h' + String(o.m).padStart(2, '0');
        ggCell.title = 'Tempo residuo alla scadenza delle 16:00 di New York (22:00 in Italia, salvo diverso ora legale)';
      } else {
        ggCell.textContent = '0 · scaduta';
        ggCell.style.color = 'var(--red)';
      }
    }
  }

  // Avviso visivo: opzione (Front o Back) con vol di riga mancante → campo Vol% rosso.
  // Il salvataggio è automatico, quindi non c'è un vero blocco: è solo un
  // promemoria per inserire la vol letta dalla piattaforma.
  function aggiornaAvvisoVol(tr, opz) {
    const input = tr.querySelector('td[data-label="Vol%"] input');
    if (!input) return;
    const mancante = !(parseFloat(opz.vol) > 0);
    input.classList.toggle('input-warning', mancante);
    const lato = stato.modalita === 'azioni' ? '' : (opzioneSuBack(opz) ? ' Back' : ' Front');
    input.title = mancante ? `Opzione${lato}: inserisci la vol di riga letta dalla piattaforma` : '';
  }

  // Riga oscurata (occhio): esclusa da totali, grafico e payoff, ma i suoi
  // valori di riga restano visibili. Copia "come attiva" usata solo per la
  // visualizzazione della singola riga; i calcoli aggregati non la vedono.
  function comeAttiva(opz) {
    return opz && opz.attivo === false ? Object.assign({}, opz, { attivo: true }) : opz;
  }

  function aggiornaExtraOpzione(tr, opz) {
    aggiornaPopRiga(tr, opz); // POP indipendente della riga
    const setG = (f, val, dig) => {
      const cell = tr.querySelector(`[data-field="${f}"]`);
      if (cell) cell.textContent = formatGreek(val, dig);
    };

    // CHIUSA: nasconde i valori calcolati.
    // NASCOSTA (attivo === false): continua a mostrare i dati, solo esclusa dai totali.
    if (opz.stato === 'CHIUSA') {
      setG('intrinseco', NaN, 2);
      setG('temporale', NaN, 2);
      const sc = tr.querySelector('[data-field="pnlScad"]');
      if (sc) { sc.textContent = '—'; sc.classList.remove('green', 'red', 'muted'); sc.classList.add('muted'); }
      const dc = tr.querySelector('[data-field="debitcredit"]');
      if (dc) dc.textContent = '—';
      return;
    }

    const g = calcolaGrecheOpzione(opz);
    setG('intrinseco', g.intrinsic, 2);
    setG('temporale', (isFinite(g.price) && isFinite(g.intrinsic)) ? g.price - g.intrinsic : NaN, 2);

    const sc = tr.querySelector('[data-field="pnlScad"]');
    if (sc) {
      const spotFront = parseFloat(el('prezzoSpot').value) || 0;
      const pnlScad = pnlOpzioneSuScheda(schedaAttiva(), comeAttiva(opz), spotFront, 'expiry', firstExpiryOpzioni(schedaAttiva()));
      sc.textContent = formatEuro(pnlScad);
      sc.classList.remove('green', 'red', 'muted');
      sc.classList.add(pnlScad >= 0 ? 'green' : 'red');
    }

    const dc = tr.querySelector('[data-field="debitcredit"]');
    if (dc) dc.textContent = formatEuro(premioEffettivo(opz) * (opz.qta || 0) * moltOpz(opz));
  }

  // POP indipendente della riga: probabilità che QUESTA opzione, da sola, chiuda
  // in profitto alla SUA scadenza. Stesse regole del POP del riepilogo:
  // lognormale sullo spot del suo lato (Back = spot + basis) con la vol ATM del
  // suo lato, breakeven = strike ± premio, drift r solo per le azioni.
  // Righe chiuse: «—». Righe nascoste con l'occhio: il valore resta visibile.
  function popOpzioneSingola(opz) {
    if (!opz || opz.stato === 'CHIUSA') return null;
    const S0 = spotOpzione(opz);
    const K = parseFloat(opz.strike) || 0;
    const T = opz.scadenza ? anniAllaScadenza(opz.scadenza) : null;
    const vol = volAtmPerLato(opz);
    if (!(S0 > 0) || !(K > 0) || !(T > 0) || !(vol > 0)) return null;
    const premio = premioEffettivo(opz);
    const call = (opz.tipo || 'PUT').toLowerCase() === 'call';
    const be = call ? K + premio : K - premio;
    const rFree = (parseFloat(el('riskFree') && el('riskFree').value) || 0) / 100;
    const mu = ((opz.strumento || 'MES') === 'AZIONI') ? rFree : 0;
    const pSotto = be > 0 ? lognormalCDF(be, S0, vol, T, mu) : 0;
    // In profitto sopra il BE: call comprata, put venduta. Sotto il BE: put comprata, call venduta.
    const compra = opz.pos !== 'SELL';
    const sopra = call === compra;
    return sopra ? 1 - pSotto : pSotto;
  }

  function aggiornaPopRiga(tr, opz) {
    const cell = tr.querySelector('[data-field="pop"]');
    if (!cell) return;
    const p = popOpzioneSingola(opz);
    cell.classList.remove('green', 'red', 'muted');
    if (p === null || !isFinite(p)) { cell.textContent = '—'; cell.classList.add('muted'); return; }
    cell.textContent = (p * 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + '%';
    cell.classList.add(p >= 0.5 ? 'green' : 'red');
  }

  function aggiornaRigaOpzione(idx) {
    const tbody = el('bodyOpzioni');
    const tr = tbody.querySelector(`tr[data-idx="${idx}"]`);
    if (!tr) return;
    const opz = schedaAttiva().opzioni[idx];
    if (!opz) return;

    const tdPnl = tr.querySelector('.pnl-riga[data-label="P&L NOW ($)"]');
    if (tdPnl) {
      const pnl = calcolaPnlOpzione(comeAttiva(opz));
      tdPnl.textContent = formatEuro(pnl);
      tdPnl.classList.remove('green', 'red', 'muted');
      tdPnl.classList.add(pnl >= 0 ? 'green' : 'red');
    }

    aggiornaGiorniResidui(tr, opz);
    aggiornaMoneyness(tr, opz);

    const setG = (sel, val, dig) => {
      const cell = tr.querySelector(sel);
      if (cell) cell.textContent = formatGreek(val, dig);
    };

    // CHIUSA: azzera greche e valori.
    // NASCOSTA: continua a calcolare e mostrare tutto (solo esclusa dai totali).
    if (opz.stato === 'CHIUSA') {
      ['teorico','delta','gamma','vega','theta'].forEach(f => setG(`[data-field="${f}"]`, NaN, 2));
      aggiornaExtraOpzione(tr, opz);
      return;
    }

    const g = calcolaGrecheOpzione(opz);
    const segno = opz.pos === 'SELL' ? -1 : 1;
    const qta = opz.qta || 0;

    setG('[data-field="teorico"]', g.price, 2);

    const setPos = (f, v, minD, maxD) => {
      const cell = tr.querySelector(`[data-field="${f}"]`);
      if (cell) cell.textContent = formatGreekAuto(v, minD, maxD);
    };
    setPos('delta', segno * qta * g.delta, 2, 3);
    setPos('gamma', segno * qta * g.gamma, 2, 4);
    setPos('vega',  segno * qta * g.vega,  2, 3);
    setPos('theta', segno * qta * g.theta, 2, 3);
    aggiornaExtraOpzione(tr, opz);
  }

  function strumentoOpzSelezionato() {
    const sel = el('strumentoOpzioni');
    return sel ? sel.value : 'MES';
  }

  function buildFooterOpzioni() {
    const tfoot = el('footOpzioni');
    if (!tfoot) return;
    tfoot.innerHTML = '';
    const tr = document.createElement('tr');
    tr.className = 'footer-opzioni';
    // Celle vuote prima dei totali: Nascondi, Lato, Pos, Tipo, Q.tà, Strike, Vol%, Scadenza → 8
    // (Premio è dopo M/S: cella vuota tra i totali; la colonna DEL è in fondo)
    for (let i = 0; i < 8; i++) {
      const td = document.createElement('td');
      if (i === 1) td.className = 'td-lato';
      tr.appendChild(td);
    }
    const totCells = [
      { key: 'dte',    label: '' },
      { key: 'ms',     label: '' },
      { key: 'premio', vuota: true },
      { key: 'price',  label: 'PREZZO ATT.' },
      { key: 'delta',  label: 'DELTA' },
      { key: 'gamma',  label: 'GAMMA' },
      { key: 'vega',   label: 'VEGA' },
      { key: 'theta',  label: 'THETA/gg' },
      { key: 'temp',   label: 'VAL. TEMP.' },
      { key: 'intr',   label: 'VAL. INTR.' },
      { key: 'pop',    label: 'POP' },
      { key: 'pnlScad', label: 'P&L SCAD.' },
      { key: 'pnlNow',  label: 'P&L NOW' },
      { key: 'debcred', label: 'DEB/CRED' }
    ];
    totCells.forEach(c => {
      const td = document.createElement('td');
      if (c.vuota) { tr.appendChild(td); return; } // sotto la colonna Premio
      td.dataset.tot = c.key;
      if (c.label) {
        const lbl = document.createElement('span');
        lbl.className = 'tot-label';
        lbl.textContent = c.label;
        td.appendChild(lbl);
      }
      const val = document.createElement('span');
      val.className = 'tot-val';
      val.textContent = '—';
      td.appendChild(val);
      tr.appendChild(td);
    });
    tr.appendChild(document.createElement('td')); // sotto la colonna DEL
    tfoot.appendChild(tr);
  }

  function aggiornaFooterOpzioni(tot) {
    const tfoot = el('footOpzioni');
    if (!tfoot) return;
    const set = (key, txt, cls) => {
      const cell = tfoot.querySelector(`td[data-tot="${key}"] .tot-val`);
      if (!cell) return;
      cell.textContent = txt;
      cell.classList.remove('green', 'red');
      if (cls) cell.classList.add(cls);
    };
    set('delta',  formatGreekAuto(tot.delta, 2, 3));
    set('gamma',  formatGreekAuto(tot.gamma, 2, 4));
    set('vega',   formatGreekAuto(tot.vega, 2, 3));
    set('theta',  formatGreekAuto(tot.theta, 2, 3));
    set('price',  formatGreekAuto(tot.price, 2, 2));
    set('temp',   formatGreekAuto(tot.temp, 2, 2));
    set('intr',   formatGreekAuto(tot.intr, 2, 2));
    if (tot.pop === null || !isFinite(tot.pop)) {
      set('pop', '—');
    } else {
      set('pop', (tot.pop * 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + '%',
          tot.pop >= 0.5 ? 'green' : 'red');
    }
    set('pnlScad', formatEuro(tot.pnlScad), tot.pnlScad >= 0 ? 'green' : 'red');
    set('pnlNow',  formatEuro(tot.pnlNow),  tot.pnlNow >= 0 ? 'green' : 'red');
    set('debcred', formatEuro(tot.debcred));
  }

  function renderOpzioni() {
    const tbody = el('bodyOpzioni');
    tbody.innerHTML = '';
    const strumentoSel = strumentoOpzSelezionato();
    const opzioniScheda = schedaAttiva().opzioni;
    opzioniScheda.forEach((opz, idx) => {
      if ((opz.strumento || 'MES') !== strumentoSel) return;
      const tr = document.createElement('tr');
      tr.dataset.idx = idx;
      if (opz.attivo === false) tr.classList.add('row-off');
      if (opz.stato === 'CHIUSA') tr.classList.add('row-chiusa');

      // Nascondi (richiesta 4: sostituisce il vecchio checkbox "includi"
      // e la vecchia dicitura APERTA/CHIUSA della colonna Stato)
      const tdStato = document.createElement('td');
      tdStato.dataset.label = 'Nascondi';
      const btnStato = document.createElement('button');
      const isNascosta = opz.attivo === false;
      btnStato.className = 'btn-stato' + (isNascosta ? ' chiusa' : '');
      btnStato.innerHTML = isNascosta ? '👁‍🗨' : '👁';
      btnStato.title = isNascosta
        ? 'Mostra riga (inclusa di nuovo nei conteggi)'
        : 'Nascondi riga: resta visibile ma è esclusa da conteggi, valori e grafico';
      btnStato.setAttribute('aria-label', isNascosta ? 'Mostra riga' : 'Nascondi riga');
      btnStato.addEventListener('click', () => {
        const nascosta = opzioniScheda[idx].attivo === false;
        // Mostrare di nuovo una riga non deve aggirare la regola sulle scadenze
        const errore = nascosta &&
          erroreOrdineScadenze(opzioniScheda, idx, opzioniScheda[idx].scadenza);
        if (errore) { alert(errore); return; }
        opzioniScheda[idx].attivo = nascosta;
        renderOpzioni();
        calcolaTutto();
      });
      tdStato.appendChild(btnStato); tr.appendChild(tdStato);

      // DEL
      const tdDel = document.createElement('td');
      tdDel.className = 'td-del';
      tdDel.dataset.label = 'DEL';
      const btnDel = document.createElement('button');
      btnDel.className = 'btn-del'; btnDel.innerHTML = '🗑';
      btnDel.title = 'Elimina riga';
      btnDel.setAttribute('aria-label', 'Elimina riga');
      btnDel.addEventListener('click', () => {
        if (!confirm('Eliminare questa riga di opzione?')) return;
        opzioniScheda.splice(idx, 1); renderOpzioni(); calcolaTutto();
      });
      // Chiudi a un prezzo e trasferisci il P&L nel Cash (cash-trasferimenti.js);
      // sulle righe chiuse in questo modo: ↺ annulla il trasferimento e riapre
      const btnCash = document.createElement('button');
      btnCash.type = 'button';
      if (opz.stato === 'CHIUSA' && opz.chiusura && opz.chiusura.mov) {
        btnCash.className = 'btn-cash-opz btn-cash-annulla';
        btnCash.textContent = '↺';
        btnCash.title = 'Annulla il trasferimento nel Cash e riapri la posizione';
        btnCash.addEventListener('click', () => annullaMovimentoCash(opz.chiusura.mov));
        tdDel.appendChild(btnCash);
      } else if (opz.stato !== 'CHIUSA') {
        btnCash.className = 'btn-cash-opz';
        btnCash.textContent = 'Chiudi';
        btnCash.title = 'Chiudi la posizione a un prezzo e trasferisci il P&L nel Cash';
        btnCash.addEventListener('click', () => chiudiOpzioneInCash(idx));
        tdDel.appendChild(btnCash);
      }
      tdDel.appendChild(btnDel); // aggiunta in fondo alla riga, lontano da Nascondi

      // Lato (Front / Back): fissato alla creazione, sola lettura
      const tdLato = document.createElement('td');
      tdLato.dataset.label = 'Lato';
      tdLato.className = 'td-lato';
      const badgeLato = document.createElement('span');
      const latoOpz = (opz.lato === 'FRONT' || opz.lato === 'BACK') ? opz.lato : null;
      badgeLato.className = 'lato-badge' + (latoOpz === 'BACK' ? ' lato-back' : '');
      badgeLato.textContent = latoOpz === 'FRONT' ? 'Front' : (latoOpz === 'BACK' ? 'Back' : '—');
      badgeLato.title = 'Lato fissato alla creazione (non modificabile)';
      tdLato.appendChild(badgeLato); tr.appendChild(tdLato);

      // Pos
      const tdPos = document.createElement('td');
      tdPos.dataset.label = 'Pos';
      const selPos = document.createElement('select');
      selPos.innerHTML = '<option value="SELL">SELL</option><option value="BUY">BUY</option>';
      selPos.value = opz.pos || 'SELL';
      selPos.addEventListener('change', e => { opzioniScheda[idx].pos = e.target.value; aggiornaRigaOpzione(idx); calcolaTutto(); });
      tdPos.appendChild(selPos); tr.appendChild(tdPos);

      // Tipo
      const tdTipo = document.createElement('td');
      tdTipo.dataset.label = 'Tipo';
      const selTipo = document.createElement('select');
      selTipo.innerHTML = '<option value="PUT">PUT</option><option value="CALL">CALL</option>';
      selTipo.value = opz.tipo || 'PUT';
      selTipo.addEventListener('change', e => { opzioniScheda[idx].tipo = e.target.value; aggiornaRigaOpzione(idx); calcolaTutto(); });
      tdTipo.appendChild(selTipo); tr.appendChild(tdTipo);

      // Q.tà
      const tdQta = document.createElement('td');
      tdQta.dataset.label = 'Q.tà';
      const inQta = document.createElement('input');
      inQta.type = 'number'; inQta.step = '1'; inQta.min = '0'; inQta.value = (opz.qta === '' || opz.qta == null) ? '' : opz.qta;
      inQta.addEventListener('input', e => {
        const v = e.target.value;
        opzioniScheda[idx].qta = v === '' ? 0 : (parseFloat(v) || 0);
        aggiornaRigaOpzione(idx); calcolaTutto();
      });
      tdQta.appendChild(inQta); tr.appendChild(tdQta);

      // K
      const tdK = document.createElement('td');
      tdK.dataset.label = 'Strike';
      const inK = document.createElement('input');
      inK.type = 'number'; inK.step = '1'; inK.value = opz.strike || '';
      inK.addEventListener('input', e => {
        const v = e.target.value;
        opzioniScheda[idx].strike = v === '' ? 0 : (parseFloat(v) || 0);
        aggiornaRigaOpzione(idx); calcolaTutto();
      });
      tdK.appendChild(inK); tr.appendChild(tdK);

      // Premio
      const tdPremio = document.createElement('td');
      tdPremio.dataset.label = 'Premio';
      const inPremio = document.createElement('input');
      inPremio.type = 'number'; inPremio.step = '0.05'; inPremio.value = opz.premio || '';
      inPremio.addEventListener('input', e => {
        const v = e.target.value;
        opzioniScheda[idx].premio = v === '' ? 0 : (parseFloat(v) || 0);
        aggiornaRigaOpzione(idx); calcolaTutto();
      });
      tdPremio.appendChild(inPremio); // aggiunta alla riga dopo M/S (prima del Delta)

      // Vol%
      const tdVol = document.createElement('td');
      tdVol.dataset.label = 'Vol%';
      const inVol = document.createElement('input');
      inVol.type = 'number'; inVol.step = '0.1'; inVol.value = opz.vol || '';
      inVol.placeholder = '—';
      inVol.addEventListener('input', e => {
        const v = e.target.value;
        opzioniScheda[idx].vol = v === '' ? 0 : (parseFloat(v) || 0);
        aggiornaAvvisoVol(tr, opzioniScheda[idx]);
        aggiornaRigaOpzione(idx); calcolaTutto();
      });
      tdVol.appendChild(inVol); tr.appendChild(tdVol);
      aggiornaAvvisoVol(tr, opz);

      // Scadenza: libera, salvo che una Back non può essere più corta di una Front
      const tdScad = document.createElement('td');
      tdScad.dataset.label = 'Scadenza';
      const inScad = document.createElement('input');
      inScad.type = 'date';
      inScad.value = opz.scadenza || '';
      // Scritta da tastiera la data passa da valori intermedi (anno 0002, 0020…):
      // si conferma con Invio o uscendo dal campo; dal calendario è immediata.
      let daTastiera = false;
      const confermaScadenza = () => {
        const opzCorrente = opzioniScheda[idx];
        if (!opzCorrente || inScad.value === (opzCorrente.scadenza || '')) return;
        const errore = erroreOrdineScadenze(opzioniScheda, idx, inScad.value);
        if (errore) {
          inScad.value = opzCorrente.scadenza || ''; // rifiutata: resta la precedente
          alert(errore);
          return;
        }
        opzCorrente.scadenza = inScad.value;
        aggiornaRigaOpzione(idx); calcolaTutto();
      };
      inScad.addEventListener('keydown', e => {
        if (e.key === 'Enter') { daTastiera = false; confermaScadenza(); }
        else if (/^([0-9]|Arrow(Up|Down)|Backspace|Delete)$/.test(e.key)) daTastiera = true;
      });
      inScad.addEventListener('pointerdown', () => { daTastiera = false; });
      inScad.addEventListener('change', () => { if (!daTastiera) confermaScadenza(); });
      inScad.addEventListener('blur', () => { daTastiera = false; confermaScadenza(); });
      tdScad.appendChild(inScad); tr.appendChild(tdScad);

      // DTE (ex GG)
      const tdGG = document.createElement('td');
      tdGG.dataset.label = 'DTE';
      const spanGG = document.createElement('span');
      spanGG.dataset.field = 'gg';
      spanGG.textContent = '—';
      spanGG.style.fontVariantNumeric = 'tabular-nums';
      tdGG.appendChild(spanGG); tr.appendChild(tdGG);
      aggiornaGiorniResidui(tr, opz);

      // M/S
      const tdMS = document.createElement('td');
      tdMS.dataset.label = 'M/S';
      const wrapMS = document.createElement('div');
      wrapMS.className = 'ms-wrap';
      const spanM = document.createElement('span');
      spanM.dataset.field = 'ms';
      spanM.textContent = '—';
      const spanMSigma = document.createElement('span');
      spanMSigma.dataset.field = 'msSigma';
      spanMSigma.className = 'ms-sub';
      wrapMS.appendChild(spanM); wrapMS.appendChild(spanMSigma);
      tdMS.appendChild(wrapMS); tr.appendChild(tdMS);
      tr.appendChild(tdPremio); // Premio subito dopo M/S; poi Prezzo att., poi le greche
      aggiornaMoneyness(tr, opz);

      // DELTA
      const tdDelta = document.createElement('td');
      tdDelta.dataset.label = 'DELTA';
      const spanDelta = document.createElement('span');
      spanDelta.dataset.field = 'delta';
      spanDelta.textContent = '—';
      spanDelta.style.fontVariantNumeric = 'tabular-nums';
      tdDelta.appendChild(spanDelta); tr.appendChild(tdDelta);

      // GAMMA
      const tdGamma = document.createElement('td');
      tdGamma.dataset.label = 'GAMMA';
      const spanGamma = document.createElement('span');
      spanGamma.dataset.field = 'gamma';
      spanGamma.textContent = '—';
      spanGamma.style.fontVariantNumeric = 'tabular-nums';
      tdGamma.appendChild(spanGamma); tr.appendChild(tdGamma);

      // VEGA
      const tdVega = document.createElement('td');
      tdVega.dataset.label = 'VEGA';
      const spanVega = document.createElement('span');
      spanVega.dataset.field = 'vega';
      spanVega.textContent = '—';
      spanVega.style.fontVariantNumeric = 'tabular-nums';
      tdVega.appendChild(spanVega); tr.appendChild(tdVega);

      // THETA/gg
      const tdTheta = document.createElement('td');
      tdTheta.dataset.label = 'THETA/gg';
      const spanTheta = document.createElement('span');
      spanTheta.dataset.field = 'theta';
      spanTheta.textContent = '—';
      spanTheta.style.fontVariantNumeric = 'tabular-nums';
      tdTheta.appendChild(spanTheta); tr.appendChild(tdTheta);

      // PREZZO ATT.
      const tdTeorico = document.createElement('td');
      tdTeorico.dataset.label = 'PREZZO ATT.';
      const spanTeorico = document.createElement('span');
      spanTeorico.dataset.field = 'teorico';
      spanTeorico.textContent = '—';
      spanTeorico.style.fontVariantNumeric = 'tabular-nums';
      tdTeorico.appendChild(spanTeorico); tr.insertBefore(tdTeorico, tdDelta); // dopo Premio, prima del Delta

      // VAL. TEMP.
      const tdVtemp = document.createElement('td');
      tdVtemp.dataset.label = 'VAL. TEMP.';
      const spanVtemp = document.createElement('span');
      spanVtemp.dataset.field = 'temporale';
      spanVtemp.textContent = '—';
      spanVtemp.style.fontVariantNumeric = 'tabular-nums';
      tdVtemp.appendChild(spanVtemp); tr.appendChild(tdVtemp);

      // VAL. INTR.
      const tdVintr = document.createElement('td');
      tdVintr.dataset.label = 'VAL. INTR.';
      const spanVintr = document.createElement('span');
      spanVintr.dataset.field = 'intrinseco';
      spanVintr.textContent = '—';
      spanVintr.style.fontVariantNumeric = 'tabular-nums';
      tdVintr.appendChild(spanVintr); tr.appendChild(tdVintr);

      // POP indipendente della riga (aggiornaPopRiga); nel footer il POP di tutte le opzioni aperte
      const tdPop = document.createElement('td');
      tdPop.dataset.label = 'POP';
      tdPop.dataset.field = 'pop';
      tdPop.style.fontVariantNumeric = 'tabular-nums';
      tr.appendChild(tdPop);

      // P&L SCAD. ($)
      const tdPnlScad = document.createElement('td');
      tdPnlScad.className = 'pnl-riga td-pnl';
      tdPnlScad.dataset.label = 'P&L SCAD. ($)';
      const spanPnlScad = document.createElement('span');
      spanPnlScad.dataset.field = 'pnlScad';
      tdPnlScad.appendChild(spanPnlScad);
      tr.appendChild(tdPnlScad);

      // P&L NOW ($)
      const tdPnl = document.createElement('td');
      tdPnl.className = 'pnl-riga td-pnl';
      tdPnl.dataset.label = 'P&L NOW ($)';
      tr.appendChild(tdPnl);

      // DEBITO/CREDITO ($)
      const tdDebCred = document.createElement('td');
      tdDebCred.dataset.label = 'DEBITO/CREDITO ($)';
      const spanDebCred = document.createElement('span');
      spanDebCred.dataset.field = 'debitcredit';
      spanDebCred.style.fontVariantNumeric = 'tabular-nums';
      tdDebCred.appendChild(spanDebCred); tr.appendChild(tdDebCred);

      // DEL in fondo a destra: cancellare la riga richiede di cercare il pulsante
      tr.appendChild(tdDel);

      // Chiusa a prezzo con P&L nel Cash: riga spenta e non modificabile (si riapre con ↺)
      if (opz.stato === 'CHIUSA' && opz.chiusura) {
        tr.classList.add('row-chiusa-cash');
        tr.querySelectorAll('input, select').forEach(i => { i.disabled = true; });
      }

      tbody.appendChild(tr);
    });
    buildFooterOpzioni();
    aggiornaPnlOpzioni();
  }

  function aggiornaPnlOpzioni() {
    const tbody = el('bodyOpzioni');
    let totDelta = 0, totGamma = 0, totVega = 0, totTheta = 0;
    let totPnlScad = 0, totPnlNow = 0, totDebCred = 0;
    let totPrice = 0, totTemp = 0, totIntr = 0;

    const spot = parseFloat(el('prezzoSpot').value) || 0;
    const firstExp = firstExpiryOpzioni(schedaAttiva());

    tbody.querySelectorAll('tr').forEach((tr) => {
      const idx = Number(tr.dataset.idx);
      const opz = schedaAttiva().opzioni[idx];
      if (!opz) return;

      const tdPnl = tr.querySelector('.pnl-riga[data-label="P&L NOW ($)"]');
      if (tdPnl) {
        // Mostra sempre il P&L della riga (anche se nascosta); solo CHIUSA → —
        if (opz.stato === 'CHIUSA' && opz.chiusura) {
          // Chiusa a prezzo: P&L realizzato, già nel Cash (non entra nei totali)
          const ch = opz.chiusura;
          tdPnl.textContent = formatEuro(parseFloat(ch.pnl) || 0);
          tdPnl.classList.remove('green', 'red', 'muted');
          tdPnl.classList.add((parseFloat(ch.pnl) || 0) >= 0 ? 'green' : 'red', 'rlzd-in-cash');
          tdPnl.title = 'Chiusa a ' + formatPrezzo(parseFloat(ch.prezzo) || 0) +
            (ch.data ? ' il ' + ch.data.split('-').reverse().join('/') : '') +
            ': P&L realizzato trasferito nel Cash, escluso dai totali';
        } else if (opz.stato === 'CHIUSA') {
          tdPnl.textContent = '—';
          tdPnl.classList.remove('green', 'red');
          tdPnl.classList.add('muted');
        } else {
          const pnl = calcolaPnlOpzione(comeAttiva(opz));
          tdPnl.textContent = formatEuro(pnl);
          tdPnl.classList.remove('green', 'red', 'muted');
          tdPnl.classList.add(pnl >= 0 ? 'green' : 'red');
        }
      }

      aggiornaGiorniResidui(tr, opz);
      aggiornaMoneyness(tr, opz);
      aggiornaExtraOpzione(tr, opz);

      const setG = (sel, val, dig) => {
        const cell = tr.querySelector(sel);
        if (cell) cell.textContent = formatGreek(val, dig);
      };

      // CHIUSA: azzera display. NASCOSTA o attiva: mostra greche e PREZZO ATT.
      // I totali NON vengono più accumulati qui: vedi il forEach sulla scheda sotto.
      if (opz.stato === 'CHIUSA') {
        ['teorico','delta','gamma','vega','theta'].forEach(f => setG(`[data-field="${f}"]`, NaN, 2));
      } else {
        const g = calcolaGrecheOpzione(opz);
        const segno = opz.pos === 'SELL' ? -1 : 1;
        const qta = opz.qta || 0;

        setG('[data-field="teorico"]', g.price, 2);
        const setPos = (f, v, minD, maxD) => {
          const cell = tr.querySelector(`[data-field="${f}"]`);
          if (cell) cell.textContent = formatGreekAuto(v, minD, maxD);
        };
        setPos('delta', segno * qta * g.delta, 2, 3);
        setPos('gamma', segno * qta * g.gamma, 2, 4);
        setPos('vega',  segno * qta * g.vega,  2, 3);
        setPos('theta', segno * qta * g.theta, 2, 3);
      }
    });

    // Totali su TUTTE le opzioni attive della scheda, non solo sulle righe
    // visibili con il filtro strumento: footer e grafico restano coerenti.
    schedaAttiva().opzioni.forEach((opz) => {
      if (opz.attivo === false || opz.stato === 'CHIUSA') return;
      const g = calcolaGrecheOpzione(opz);
      const segno = opz.pos === 'SELL' ? -1 : 1;
      const qta = opz.qta || 0;
      if (isFinite(g.delta)) totDelta += segno * qta * g.delta;
      if (isFinite(g.gamma)) totGamma += segno * qta * g.gamma;
      if (isFinite(g.vega))  totVega  += segno * qta * g.vega;
      if (isFinite(g.theta)) totTheta += segno * qta * g.theta;
      if (isFinite(g.price)) {
        totPrice += g.price;
        if (isFinite(g.intrinsic)) {
          totIntr += g.intrinsic;
          totTemp += g.price - g.intrinsic;
        }
      }
      const ps = pnlOpzioneSuScheda(schedaAttiva(), opz, spot, 'expiry', firstExp);
      if (isFinite(ps)) totPnlScad += ps;
      const pn = calcolaPnlOpzione(opz);
      if (isFinite(pn)) totPnlNow += pn;
      totDebCred += premioEffettivo(opz) * qta * moltOpz(opz);
    });

    // v27 — i totali vivono SOLO nel footer della tabella opzioni (#footOpzioni).
    // I riquadri duplicati nell'header della card sono stati rimossi da index.html;
    // il delta totale è mostrato nel riepilogo (vedi grafico.js → aggiornaPayoffPreview).

    aggiornaFooterOpzioni({
      delta: totDelta, gamma: totGamma, vega: totVega, theta: totTheta,
      price: totPrice, temp: totTemp, intr: totIntr,
      pnlScad: totPnlScad, pnlNow: totPnlNow, debcred: totDebCred,
      pop: popSoloOpzioniAperte(schedaAttiva(), spot)
    });
  }

  // POP delle sole opzioni aperte (non CHIUSE, non nascoste) del mondo attivo:
  // stesso calcolo del POP del riepilogo (calcolaPOP: vol ATM, prima scadenza,
  // lognormale) ma sul payoff a scadenza delle sole opzioni, senza futures né cash.
  function popSoloOpzioniAperte(scheda, spot) {
    if (!scheda || !(spot > 0)) return null;
    const mondo = mondoAttivo();
    const aperte = (scheda.opzioni || []).filter(o =>
      o && o.attivo !== false && o.stato !== 'CHIUSA' && mondoOpzione(o) === mondo);
    if (!aperte.length) return null;
    const firstExp = firstExpiryOpzioni(scheda);
    const pnlFn = (S) => aperte.reduce((t, o) => t + pnlOpzioneSuScheda(scheda, o, S, 'expiry', firstExp), 0);

    // Breakeven del payoff solo-opzioni: griglia densa + punti strike
    const scan = scanRangeForBE(spot);
    const lo = Math.max(0.01, Math.min(scan.minS, spot * 0.55));
    const hi = Math.max(scan.maxS, spot * 1.45);
    const basis = parseFloat(scheda.basis) || 0;
    const xs = [];
    const n = 400;
    for (let i = 0; i <= n; i++) xs.push(lo + i * (hi - lo) / n);
    const eps = Math.max((hi - lo) * 1e-4, 1e-6);
    aperte.forEach(o => {
      const k = (parseFloat(o.strike) || 0) - (o.lato === 'BACK' ? basis : 0);
      if (k > lo && k < hi) xs.push(k - eps, k, k + eps);
    });
    const pts = [...new Set(xs)].sort((a, b) => a - b)
      .map(S => ({ S, pnlExpiry: pnlFn(S) }));
    const bes = findBreakevens(pts).filter(b => isFinite(b) && b > 0).sort((a, b) => a - b);

    const res = calcolaPOP(scheda, spot, bes, {}, lo, hi, pnlFn);
    return (res && isFinite(res.total)) ? res.total : null;
  }
