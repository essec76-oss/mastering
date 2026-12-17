// render-futures.js — render righe futures/azioni
// Parte di Mastering: l'ordine di caricamento è definito in index.html.

  const TAGLIA_FUT = { NES: 0.01, MES: 0.1, ES: 1 };

  function _tipoLabelCol(tipo, col) {
    if (tipo === 'X') return 'AZIONI';
    if (!tipo || tipo === '-') return col;
    return tipo;
  }

  // [RIMOSSA: deltaRiga — codice morto, sostituita da deltaInRiferimento
  //  chiamata inline in renderRigaTotale.]

  function tipoRiferimentoFut(scheda) {
    const candidati = [];
    COLONNE_FUT.forEach(col => {
      const tipo = scheda['tipo' + col];
      const haPosizione = (calcolaColonna(scheda, col).qtaAssolutaCorrente || 0) > 0;
      if (haPosizione && TAGLIA_FUT[tipo]) candidati.push(tipo);
    });
    (scheda.opzioni || []).forEach(o => {
      if (o.attivo === false || o.stato === 'CHIUSA') return;
      const s = o.strumento || 'MES';
      if (TAGLIA_FUT[s]) candidati.push(s);
    });
    let best = null;
    candidati.forEach(t => {
      if (!best || TAGLIA_FUT[t] > TAGLIA_FUT[best]) best = t;
    });
    return best;
  }

  function deltaInRiferimento(qtaNetta, tipo, tipoRif) {
    if (!tipoRif || !TAGLIA_FUT[tipo]) return qtaNetta;
    return qtaNetta * TAGLIA_FUT[tipo] / TAGLIA_FUT[tipoRif];
  }

  function ricalcolaStatiScheda(scheda, col) {
    const movimenti = scheda[col] || [];
    const res = calcolaColonna(scheda, col);
    movimenti.forEach((m, idx) => {
      const qCh = (res.righe[idx] && res.righe[idx].qChiusa) || 0;
      m.stato = qCh > 0 ? 'CHIUSA' : 'APERTA';
    });
  }

  function ricalcolaStatiSchedaAttiva() {
    const scheda = schedaAttiva();
    if (!scheda) return;
    COLONNE_FUT.forEach(col => ricalcolaStatiScheda(scheda, col));
  }

  // [RIMOSSA: calcolaFeeStimate — codice morto, mai chiamata. Inoltre leggeva
  //  m.feeOpen/m.feeClose che migraMov() ha già consolidato in m.fee.]

  // Vista Front del Back (solo visuale): prezzo Back − basis.
  // Il basis è definito come Back − Front (vedi calcolaColonna).
  function basisScheda(scheda) {
    return parseFloat(scheda && scheda.basis) || 0;
  }
  function inVistaFrontMES(scheda) {
    return !!scheda && scheda.toggleBackView === false;
  }
  function prezzoVistaMES(p, scheda) {
    if (!(p > 0) || !inVistaFrontMES(scheda)) return p;
    return Math.round((p - basisScheda(scheda)) * 10000) / 10000;
  }

  function renderRigaTotale(col, res) {
    const scheda = schedaAttiva();
    const prezzoEl = el('csPrezzo' + col);
    if (prezzoEl) {
      if (isBackCol(col)) {
        const media = prezzoVistaMES(res.mediaPulita, scheda);
        prezzoEl.textContent = isFinite(media) ? formatPrezzo(media) : '—';
      } else {
        prezzoEl.textContent = isNaN(res.mediaPulita) ? '—' : formatPrezzo(res.mediaPulita);
      }
    }

    // 1. QUANTITÀ NETTA
    const qnEl = el('qtaNetta' + col);
    if (qnEl) {
      if (!res.qtaNetta) {
        qnEl.textContent = '—';
        qnEl.className = 'value muted';
      } else {
        const dir = res.qtaNetta > 0 ? 'LONG' : 'SHORT';
        qnEl.textContent = Math.abs(res.qtaNetta) + ' ' + dir;
        qnEl.className = 'value ' + (res.qtaNetta > 0 ? 'green' : 'red');
      }
    }

    // 2. DELTA
    const dEl = el('deltaAzCol' + col);
    const dLabelEl = el('deltaLabel' + col);
    if (dEl) {
      const tipoLabel = _tipoLabelCol(res.tipo, col);
      if (res.tipo === 'X') {
        if (dLabelEl) dLabelEl.textContent = 'Delta azioni';
        if (res.qtaNetta !== 0) {
          const dAz = res.qtaNetta / 100;
          dEl.textContent = formatGreek(dAz, 2);
          dEl.className = 'value ' + (dAz >= 0 ? 'green' : 'red');
        } else {
          dEl.textContent = '—';
          dEl.className = 'value muted';
        }
      } else {
        if (dLabelEl) dLabelEl.textContent = 'Delta ' + tipoLabel;
        if (res.qtaNetta !== 0) {
          const tipoRif = tipoRiferimentoFut(scheda);
          const dRif = deltaInRiferimento(res.qtaNetta, res.tipo, tipoRif);
          dEl.textContent = formatGreek(dRif, 2);
          dEl.className = 'value ' + (dRif >= 0 ? 'green' : 'red');
        } else {
          dEl.textContent = '—';
          dEl.className = 'value muted';
        }
      }
    }

    // 3. CALCOLO P&L REALIZZATO (Somma colonna RLZD)
    let pnlRealizzatoTot = 0;
    if (!scheda.soloAperte && res.righe && Array.isArray(res.righe)) {
      res.righe.forEach(info => {
        if (info && info.pnlRealizzato) {
          // La parte già trasferita nel Cash non si conta qui (è nel Cash)
          pnlRealizzatoTot += info.pnlRealizzato - (info.pnlInCash || 0);
        }
      });
    }
    if (typeof aggiornaPulsanteCashColonna === 'function') aggiornaPulsanteCashColonna(col, res);

    // 4. P&L NON REALIZZATO (calcolato in calcolaColonna con prezzo medio e spot)
    const pnlNonRealizzatoTot = res.pnlAperto || 0;

    // 5. AGGIORNAMENTO HTML
    // P&L RLZD
    const pnlEl = el('csPnl' + col);
    if (pnlEl) {
      pnlEl.textContent = formatEuro(pnlRealizzatoTot);
      pnlEl.className = 'value ' + (pnlRealizzatoTot === 0 ? 'yellow' : (pnlRealizzatoTot >= 0 ? 'green' : 'red'));
    }

    // P&L NON RLZD
    const pnlNonRlzdEl = el('plNonRlzd' + col);
    if (pnlNonRlzdEl) {
      pnlNonRlzdEl.textContent = formatEuro(pnlNonRealizzatoTot);
      pnlNonRlzdEl.className = 'value ' + (pnlNonRealizzatoTot === 0 ? 'yellow' : (pnlNonRealizzatoTot >= 0 ? 'green' : 'red'));
    }

    // P&L POSIZIONE (TOTALE: Realizzato + Non Realizzato)
    const pnlPosEl = el('plPosizione' + col);
    if (pnlPosEl) {
      const pnlPosizioneComplessivo = pnlRealizzatoTot + pnlNonRealizzatoTot;
      pnlPosEl.textContent = formatEuro(pnlPosizioneComplessivo);
      pnlPosEl.className = 'value ' + (pnlPosizioneComplessivo === 0 ? 'yellow' : (pnlPosizioneComplessivo >= 0 ? 'green' : 'red'));
    }

    // 6. FEE TOTALI della colonna (apertura + chiusura)
    const feeTotEl = el('feeTot' + col);
    if (feeTotEl) {
      const feeTot = res.feeTotali || 0;
      feeTotEl.textContent = feeTot === 0 ? '—' : formatEuro(feeTot);
      feeTotEl.className = 'value ' + (feeTot === 0 ? 'muted' : 'red');
    }
  }

  function _valoreRlzdRiga(info, isOff) {
    if (isOff) return { testo: '—', classe: 'muted' };
    if (!info) return { testo: '—', classe: 'muted' };
    if (info.tipo === 'apertura' || info.tipo === 'vuota' || info.tipo === 'off') {
      return { testo: '—', classe: 'muted' };
    }
    if (info.tipo === 'chiusura' || info.tipo === 'mista') {
      const v = info.pnlRealizzato || 0;
      // Trasferito nel Cash: tutto (badge «in cash») o solo una parte (chiusure successive)
      const inCash = info.pnlInCash || 0;
      const qInCash = info.qInCash || 0;
      let extra = '';
      if (qInCash > 0) extra = (Math.abs(v - inCash) < 0.005) ? ' rlzd-in-cash' : ' rlzd-parz-cash';
      if (v === 0) return { testo: formatEuro(0), classe: 'muted' + extra };
      return { testo: formatEuro(v), classe: (v >= 0 ? 'green' : 'red') + extra };
    }
    return { testo: '—', classe: 'muted' };
  }

  function aggiornaCalcolati(col) {
    const scheda = schedaAttiva();
    const res = calcolaColonna(scheda, col);
    renderRigaTotale(col, res);

    const tbody = el('body' + col);
    // Con «Comprimi chiuse/aperte» alcune righe non sono a video: l'indice del
    // movimento è sulla riga (data-idx), non la sua posizione nella tabella
    tbody.querySelectorAll('tr[data-idx]').forEach(tr => {
      const idx = +tr.dataset.idx;
      const info = res.righe[idx];
      if (!info || !scheda[col][idx]) return;
      const isOff = scheda[col][idx].attivo === false;

      const tdPnl = tr.querySelector('.pnl-riga');
      if (tdPnl) {
        const { testo, classe } = _valoreRlzdRiga(info, isOff);
        tdPnl.textContent = testo;
        tdPnl.className = 'pnl-riga ' + classe;
      }
    });
  }

  function renderMovimenti(col) {
    const scheda = schedaAttiva();
    ricalcolaStatiScheda(scheda, col);

    const res = calcolaColonna(scheda, col);
    renderRigaTotale(col, res);
    renderBlocchiChiusure(col, res);

    // Back bloccato in modifica se toggle visuale è su Front
    const backLocked = (isBackCol(col) && scheda.toggleBackView === false);

    const scheda0 = schedaAttiva();
    const conv = (x) => isBackCol(col) ? prezzoVistaMES(x, scheda0) : x;

    const tbody = el('body' + col);
    tbody.innerHTML = '';

    if (typeof syncFrontBackUI === 'function') syncFrontBackUI();
    if (typeof syncCompressUI === 'function') syncCompressUI(col);

    // Flag di compressione visuale (solo UI, non alterano i calcoli)
    const comprimiChiuse = !!(scheda['comprimiChiuse' + col]);
    const comprimiAperte = !!(scheda['comprimiAperte' + col]);
    let hasOpenForSummary = false;

    scheda[col].forEach((mov, idx) => {
      const info = res.righe[idx] || { tipo: 'vuota', qAperta: 0, qChiusa: 0, pnlRealizzato: 0, pnlTotale: 0 };
      const tr = document.createElement('tr');
      tr.dataset.idx = idx;

      const isOn = mov.attivo !== false;
      const qAp = mov.quantita || 0;
      const qCh = Math.min((info.qChiusa) || 0, qAp);
      const isFullyClosed = (qCh >= qAp && qCh > 0);
      const hasOpenQty = (qAp - qCh) > 0;

      // Comprimi chiuse: salta le righe completamente chiuse
      if (comprimiChiuse && isFullyClosed) return;

      // Comprimi aperte: salta le righe con qty ancora aperta (verranno riassunte)
      if (comprimiAperte && hasOpenQty) {
        hasOpenForSummary = true;
        return;
      }

      if (qCh > 0 && qCh < qAp) tr.classList.add('row-mista');
      else if (isFullyClosed) tr.classList.add('row-chiusa');
      if (!isOn) tr.classList.add('row-off');

      // Riga chiusa (anche parzialmente): più grigia
      if (isFullyClosed) tr.style.opacity = '0.45';
      else if (qCh > 0) tr.style.opacity = '0.75';

      // DEL (la cella va in fondo alla riga: vedi dopo RLZD)
      const tdDel = document.createElement('td');
      tdDel.className = 'td-del';
      tdDel.dataset.label = 'DEL';
      const btnDel = document.createElement('button');
      btnDel.className = 'btn-del'; btnDel.innerHTML = '🗑';
      btnDel.title = backLocked ? 'Imposta il toggle su Back per modificare' : 'Elimina riga';
      btnDel.setAttribute('aria-label', 'Elimina riga');
      btnDel.disabled = backLocked;
      btnDel.addEventListener('click', () => {
        if (backLocked) return;
        if (!confirm('Eliminare questa riga di movimento?')) return;
        scheda[col].splice(idx, 1);
        renderMovimenti(col); calcolaTutto();
      });
      tdDel.appendChild(btnDel); // aggiunta in fondo alla riga, lontano da Nascondi

      // NASCONDI + RIAPRI
      const tdAtt = document.createElement('td');
      tdAtt.dataset.label = 'Nascondi';
      const btnNascondi = document.createElement('button');
      btnNascondi.className = 'btn-stato' + (!isOn ? ' chiusa' : '');
      btnNascondi.innerHTML = isOn ? '👁' : '👁‍🗨';
      btnNascondi.title = isOn ? 'Nascondi riga (esclusa dai conteggi)' : 'Mostra riga';
      btnNascondi.setAttribute('aria-label', isOn ? 'Nascondi riga' : 'Mostra riga');
      btnNascondi.addEventListener('click', () => {
        scheda[col][idx].attivo = scheda[col][idx].attivo === false;
        renderMovimenti(col); calcolaTutto();
      });
      tdAtt.appendChild(btnNascondi);

      // RIAPRI (solo se la riga è chiusa o parzialmente chiusa)
      if (qCh > 0) {
        const btnRiapri = document.createElement('button');
        btnRiapri.className = 'btn-stato btn-riapri';
        btnRiapri.innerHTML = '↺';
        btnRiapri.title = 'Riapri posizione: annulla la chiusura e ripristina la riga aperta';
        btnRiapri.setAttribute('aria-label', 'Riapri posizione');
        btnRiapri.addEventListener('click', () => {
          annullaChiusuraRiga(col, idx);
          renderMovimenti(col);
          calcolaTutto();
        });
        tdAtt.appendChild(btnRiapri);
      }
      tr.appendChild(tdAtt);

      // TIPO (BUY / SELL)
      const tdTipo = document.createElement('td');
      tdTipo.dataset.label = 'Tipo';
      const selTipo = document.createElement('select');
      selTipo.className = 'select-tipo';
      const isShort = mov.direzione === 'SHORT';
      selTipo.dataset.tipo = isShort ? 'SELL' : 'BUY';
      selTipo.innerHTML = `
        <option value="LONG" ${!isShort ? 'selected' : ''}>BUY</option>
        <option value="SHORT" ${isShort ? 'selected' : ''}>SELL</option>
      `;
      // Sempre modificabile (anche con quantità inserita o riga chiusa): si può
      // correggere un movimento senza eliminarlo e ricrearlo. Bloccato solo con
      // il Back in vista Front.
      selTipo.disabled = backLocked;
      selTipo.title = backLocked
        ? 'Imposta il toggle su Back per modificare'
        : 'BUY = posizione long, SELL = posizione short';
      selTipo.addEventListener('change', e => {
        scheda[col][idx].direzione = e.target.value;
        e.target.dataset.tipo = e.target.value === 'SHORT' ? 'SELL' : 'BUY';
        aggiornaCalcolati(col); calcolaTutto();
      });
      tdTipo.appendChild(selTipo); tr.appendChild(tdTipo);

      // QTA OPEN
      const tdQta = document.createElement('td');
      tdQta.dataset.label = 'Q.tà';
      const inQta = document.createElement('input');
      inQta.type = 'number'; inQta.step = '1'; inQta.min = '0';
      inQta.value = (mov.quantita > 0) ? mov.quantita : '';
      inQta.placeholder = '—';
      // Sempre modificabile, anche con una chiusura registrata sulla riga
      inQta.disabled = backLocked;
      inQta.addEventListener('input', e => {
        const q = (e.target.value === '' ? 0 : (parseFloat(e.target.value) || 0));
        scheda[col][idx].quantita = q;
        aggiornaCalcolati(col); calcolaTutto();
      });
      // Riga con chiusura: a fine modifica si ridisegna (stato aperta/chiusa, Q.tà Close)
      inQta.addEventListener('change', () => {
        if ((parseFloat(scheda[col][idx].chQta) || 0) > 0) { renderMovimenti(col); calcolaTutto(); }
      });
      tdQta.appendChild(inQta); tr.appendChild(tdQta);

      // PREZZO OPEN
      const tdPrezzo = document.createElement('td');
      tdPrezzo.dataset.label = 'Prezzo Open';
      const inPrezzo = document.createElement('input');
      inPrezzo.type = 'number'; inPrezzo.step = '0.25';
      inPrezzo.className = 'prezzo-nominale';
      inPrezzo.value = (mov.prezzoPulito > 0) ? conv(mov.prezzoPulito) : '';
      inPrezzo.placeholder = '—';
      inPrezzo.disabled = backLocked; // sempre modificabile, anche con riga chiusa
      inPrezzo.addEventListener('input', e => {
        scheda[col][idx].prezzoPulito = e.target.value === '' ? 0 : (parseFloat(e.target.value) || 0);
        aggiornaCalcolati(col); calcolaTutto();
      });
      tdPrezzo.appendChild(inPrezzo); tr.appendChild(tdPrezzo);

      // FEE OP. (dopo Prezzo Open) — editabile anche dopo chiusura
      const tdFeeOp = document.createElement('td');
      tdFeeOp.dataset.label = 'Fee Op.';
      const inFeeOp = document.createElement('input');
      inFeeOp.type = 'number';
      inFeeOp.step = '0.01';
      inFeeOp.min = '0';
      inFeeOp.className = 'in-fee';
      const feeOpVal = (typeof mov.feeOpen === 'number') ? mov.feeOpen : (mov.fee || 0);
      inFeeOp.value = (feeOpVal === 0) ? '' : feeOpVal;
      inFeeOp.placeholder = '0';
      inFeeOp.title = 'Fee di apertura';
      inFeeOp.disabled = backLocked;
      inFeeOp.addEventListener('input', e => {
        scheda[col][idx].feeOpen = e.target.value === '' ? 0 : (parseFloat(e.target.value) || 0);
        delete scheda[col][idx].fee;
        aggiornaCalcolati(col);
        calcolaTutto();
      });
      tdFeeOp.appendChild(inFeeOp);
      tr.appendChild(tdFeeOp);

      // QTA CLOSE (editabile se la riga è chiusa; 0 = riapre completamente)
      const tdQtaC = document.createElement('td');
      tdQtaC.dataset.label = 'Q.tà Close';
      const inQtaC = document.createElement('input');
      inQtaC.type = 'number';
      inQtaC.step = '1';
      inQtaC.min = '0';
      inQtaC.max = String(qAp);
      inQtaC.value = qCh || '';
      inQtaC.placeholder = '0';
      inQtaC.disabled = true;
      inQtaC.title = 'Calcolata dalle chiusure (FIFO): usa il blocco «Chiusure» sotto la colonna.';
      tdQtaC.appendChild(inQtaC); tr.appendChild(tdQtaC);

      // PREZZO CLOSE (editabile solo se la riga ha già una chiusura)
      const tdPrezzoC = document.createElement('td');
      tdPrezzoC.dataset.label = 'Prezzo Close';
      const inPrezzoC = document.createElement('input');
      inPrezzoC.type = 'number';
      inPrezzoC.step = '0.25';
      inPrezzoC.className = 'prezzo-nominale';
      inPrezzoC.value = info.prezzoCloseMedio ? conv(info.prezzoCloseMedio) : '';
      inPrezzoC.placeholder = '—';
      inPrezzoC.disabled = true;
      inPrezzoC.title = 'Prezzo medio di chiusura (FIFO): calcolato dalle chiusure.';
      tdPrezzoC.appendChild(inPrezzoC); tr.appendChild(tdPrezzoC);

      // FEE CL.
      const tdFeeCl = document.createElement('td');
      tdFeeCl.dataset.label = 'Fee Cl.';
      const inFeeCl = document.createElement('input');
      inFeeCl.type = 'number';
      inFeeCl.step = '0.01';
      inFeeCl.min = '0';
      inFeeCl.className = 'in-fee';
      const feeClVal = info.feeClose || 0;
      inFeeCl.value = (feeClVal === 0) ? '' : feeClVal;
      inFeeCl.placeholder = '0';
      inFeeCl.title = 'Fee di chiusura';
      inFeeCl.disabled = true;
      inFeeCl.title = 'Fee di chiusura: calcolata dalle chiusure (FIFO).';
      tdFeeCl.appendChild(inFeeCl);
      tr.appendChild(tdFeeCl);

      // RLZD
      const tdRlzd = document.createElement('td');
      tdRlzd.className = 'pnl-riga td-pnl';
      tdRlzd.dataset.label = 'RLZD';
      tdRlzd.title = 'P&L realizzato calcolato sul prezzo medio di carico al momento dello scarico.';
      const { testo, classe } = _valoreRlzdRiga(info, !isOn);
      tdRlzd.textContent = testo;
      classe.split(' ').forEach(c => { if (c) tdRlzd.classList.add(c); });
      if ((info.qInCash || 0) > 0) {
        tdRlzd.title = 'Trasferito nel Cash: ' + formatEuro(info.pnlInCash || 0) +
          ' (' + info.qInCash + ' contratti). Non entra più nei totali della colonna. Per annullare: storico del Cash.';
      }
      tr.appendChild(tdRlzd);

      // DEL in fondo a destra: cancellare la riga richiede di cercare il pulsante
      tr.appendChild(tdDel);

      tbody.appendChild(tr);
    });

    // Riga unica di riepilogo aperte (prezzo medio = quello in testata)
    if (comprimiAperte && hasOpenForSummary && res.qtaNetta) {
      const trSum = document.createElement('tr');
      trSum.classList.add('row-summary-aperte');
      trSum.style.fontWeight = '700';
      trSum.style.background = 'rgba(79,140,255,0.08)';

      // Nascondi vuoto
      const tdAtt = document.createElement('td');
      trSum.appendChild(tdAtt);

      // Tipo
      const tdTipo = document.createElement('td');
      tdTipo.dataset.label = 'Tipo';
      tdTipo.textContent = 'PMC';
      tdTipo.title = 'Riga di sintesi: prezzo medio di carico delle posizioni aperte';
      trSum.appendChild(tdTipo);

      // Q.tà netta aperta
      const tdQta = document.createElement('td');
      tdQta.dataset.label = 'Q.tà';
      const dir = res.qtaNetta > 0 ? 'LONG' : 'SHORT';
      tdQta.textContent = Math.abs(res.qtaNetta) + ' ' + dir;
      tdQta.className = res.qtaNetta > 0 ? 'green' : 'red';
      trSum.appendChild(tdQta);

      // Prezzo medio (stesso della testata)
      const tdPrezzo = document.createElement('td');
      tdPrezzo.dataset.label = 'Prezzo Open';
      const media = isBackCol(col) ? prezzoVistaMES(res.mediaPulita, scheda0) : res.mediaPulita;
      tdPrezzo.textContent = isFinite(media) ? formatPrezzo(media) : '—';
      tdPrezzo.title = 'Prezzo medio di carico (identico a quello in testata)';
      trSum.appendChild(tdPrezzo);

      // Fee Op. —
      // Totali delle fee sulle righe ancora aperte (apertura) e delle relative chiusure
      let feeOpSum = 0, feeClSum = 0;
      (scheda0[col] || []).forEach((m, idx) => {
        const r = res.righe[idx];
        if (!r || m.attivo === false || !(r.qAperta > 0)) return;
        feeOpSum += (typeof m.feeOpen === 'number') ? m.feeOpen : (m.fee || 0);
        feeClSum += r.feeClose || 0;
      });
      const tdFeeOp = document.createElement('td');
      tdFeeOp.textContent = feeOpSum ? formatEuro(feeOpSum) : '—';
      tdFeeOp.title = 'Somma delle fee di apertura sulle righe aperte';
      trSum.appendChild(tdFeeOp);

      // Q.tà chiusa —
      const tdQtaC = document.createElement('td');
      tdQtaC.textContent = '—';
      trSum.appendChild(tdQtaC);

      // Prezzo Close —
      const tdPrezzoC = document.createElement('td');
      tdPrezzoC.textContent = '—';
      trSum.appendChild(tdPrezzoC);

      // Fee —
      const tdFee = document.createElement('td');
      tdFee.textContent = feeClSum ? formatEuro(feeClSum) : '—';
      tdFee.title = 'Somma delle fee di chiusura sulle righe aperte';
      trSum.appendChild(tdFee);

      // RLZD —
      const tdRlzd = document.createElement('td');
      tdRlzd.className = 'pnl-riga muted';
      tdRlzd.textContent = '—';
      trSum.appendChild(tdRlzd);

      // DEL vuoto (in fondo, come nelle righe)
      const tdDel = document.createElement('td');
      tdDel.className = 'td-del';
      trSum.appendChild(tdDel);

      tbody.appendChild(trSum);
    }
  }

// ============================================================
// BLOCCO CHIUSURE (FIFO) — sotto ogni colonna, come Interactive Brokers
// ============================================================
// La chiusura si inserisce una sola volta sulla colonna (quantità, prezzo, fee):
// le righe aperte più vecchie vengono chiuse per prime.
function renderBlocchiChiusure(col, res) {
  const scheda = schedaAttiva();
  const btnAdd = document.querySelector('.btn-add[data-col="' + col + '"]');
  if (!btnAdd || !btnAdd.parentNode) return;
  let box = document.getElementById('chiusure-' + col);
  if (!box) {
    box = document.createElement('div');
    box.id = 'chiusure-' + col;
    box.className = 'chiusure-box';
    btnAdd.parentNode.insertBefore(box, btnAdd);
  }
  box.innerHTML = '';

  const backLocked = isBackCol(col) && scheda.toggleBackView === false;
  const aperta = (res && res.qtaAssolutaCorrente) || 0;

  const titolo = document.createElement('div');
  titolo.className = 'chiusure-titolo';
  titolo.textContent = 'Chiusure FIFO · quantità aperta: ' + aperta;
  box.appendChild(titolo);


  const form = document.createElement('div');
  form.className = 'chiusura-form';
  const mk = (ph, step, min) => {
    const inp = document.createElement('input');
    inp.type = 'number'; inp.step = step; inp.min = min; inp.placeholder = ph;
    inp.disabled = backLocked;
    return inp;
  };
  const inQ = mk('Q.tà', '1', '0');
  const inP = mk('Prezzo', '0.25', '0');
  const inF = mk('Fee', '0.01', '0');
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'btn';
  btn.textContent = 'Chiudi (FIFO)';
  btn.disabled = backLocked;
  btn.addEventListener('click', () => {
    const q = parseFloat(inQ.value) || 0;
    const p = parseFloat(inP.value) || 0;
    const f = parseFloat(inF.value) || 0;
    if (q <= 0 || p <= 0) return;
    const apertaOra = calcolaColonna(scheda, col).qtaAssolutaCorrente || 0;
    if (q > apertaOra) {
      alert('La quantità di chiusura (' + q + ') supera la quantità aperta (' + apertaOra + ').');
      return;
    }
    chiudiRighe(schedaAttiva()[col], q, p, f);   // FIFO: la chiusura va sulle righe aperte più vecchie
    renderMovimenti(col); calcolaTutto();
  });
  // PMC da piattaforma: se compilato sostituisce il prezzo medio di carico dell'header di questa colonna
  const inPmc = mk('PMC piattaforma', '0.01', '0');
  inPmc.className = 'in-pmc';
  inPmc.title = 'Prezzo medio di carico letto a piattaforma. Se compilato sostituisce il PMC dell\'header della colonna. Vuoto = PMC calcolato.';
  const ovrAttuale = parseFloat((schedaAttiva().pmcOverride || {})[col]) || 0;
  inPmc.value = ovrAttuale > 0 ? ovrAttuale : '';
  inPmc.addEventListener('change', () => {
    const sch = schedaAttiva();
    if (!sch.pmcOverride || typeof sch.pmcOverride !== 'object') sch.pmcOverride = {};
    const v = parseFloat(inPmc.value);
    if (v > 0) sch.pmcOverride[col] = v; else delete sch.pmcOverride[col];
    renderMovimenti(col); calcolaTutto();
  });
  form.appendChild(inQ); form.appendChild(inP); form.appendChild(inF); form.appendChild(btn); form.appendChild(inPmc);
  box.appendChild(form);

  // Anteprima del P&L di chiusura, aggiornata mentre si digita (stessa logica FIFO della chiusura)
  const anteprima = document.createElement('div');
  anteprima.className = 'chiusura-anteprima muted';
  anteprima.textContent = 'P&L di chiusura: —';
  const aggiornaAnteprima = () => {
    const sch = schedaAttiva();
    const q = parseFloat(inQ.value) || 0;
    const p = parseFloat(inP.value) || 0;
    const f = parseFloat(inF.value) || 0;
    const aperta = calcolaColonna(sch, col).qtaAssolutaCorrente || 0;
    if (q <= 0 || p <= 0 || q > aperta) {
      anteprima.textContent = 'P&L di chiusura: —';
      anteprima.className = 'chiusura-anteprima muted';
      return;
    }
    // Copia delle righe: la chiusura si simula senza toccare i dati reali.
    // «Solo aperte» spento sulle copie: con il toggle acceso il realizzato vale
    // sempre 0 e l'anteprima mostrerebbe 0 qualunque chiusura.
    const prima = { ...sch, soloAperte: false };
    const copia = { ...sch, soloAperte: false, [col]: (sch[col] || []).map(m => ({ ...m })) };
    chiudiRighe(copia[col], q, p, f);
    const pnl = calcolaColonna(copia, col).pnlRealizzato - calcolaColonna(prima, col).pnlRealizzato;
    anteprima.textContent = 'P&L di chiusura: ' + formatEuro(pnl);
    anteprima.className = 'chiusura-anteprima ' + (pnl > 0 ? 'green' : (pnl < 0 ? 'red' : 'muted'));
  };
  [inQ, inP, inF].forEach(inp => inp.addEventListener('input', aggiornaAnteprima));
  box.appendChild(anteprima);
}

// Aggiorna solo il titolo (quantità aperta) del blocco, senza ricostruire il form
function aggiornaTitoloChiusure(col) {
  const box = document.getElementById('chiusure-' + col);
  if (!box) return;
  const t = box.querySelector('.chiusure-titolo');
  if (!t) return;
  const aperta = calcolaColonna(schedaAttiva(), col).qtaAssolutaCorrente || 0;
  t.textContent = 'Chiusure FIFO · quantità aperta: ' + aperta;
}

// «Riapri» di una riga: annulla la chiusura registrata su quella riga.
function annullaChiusuraRiga(col, idx) {
  const m = schedaAttiva()[col][idx];
  if (!m || !((parseFloat(m.chQta) || 0) > 0)) return;
  // Chiusura il cui P&L è già nel Cash: riaprirla lascerebbe nel Cash un realizzato che non c'è più
  if (Array.isArray(m.inCash) && m.inCash.length) {
    alert('Il P&L di questa chiusura è già stato trasferito nel Cash.\n\nPrima annulla il trasferimento dallo storico del Cash (passa il mouse sul campo Cash), poi riapri la riga.');
    return;
  }
  const qChiusa = Math.min(parseFloat(m.chQta) || 0, m.quantita || 0);
  if (!confirm('Riaprire la riga ' + (idx + 1) + ' annullando la sua chiusura (' + qChiusa + ' contratti)?')) return;
  azzeraChiusuraRiga(m);
  renderMovimenti(col); calcolaTutto();
}
