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
          pnlRealizzatoTot += info.pnlRealizzato;
        }
      });
    }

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
      if (v === 0) return { testo: formatEuro(0), classe: 'muted' };
      return { testo: formatEuro(v), classe: v >= 0 ? 'green' : 'red' };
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
      const mov = scheda[col][idx];
      if (!info || !mov) return;
      if (tr.dataset.kind === 'close') {
        _scriviPnlChiusura(tr.querySelector('.pnl-riga'), (info.chiusure || [])[+tr.dataset.ch], mov.attivo === false);
      } else if (tr.dataset.kind === 'tot') {
        _scriviTotaleLotto(tr, mov, info);
      }
    });
  }

  // P&L realizzato di una singola chiusura nella sua cella
  function _scriviPnlChiusura(td, det, isOff) {
    if (!td) return;
    const v = det ? det.pnl : NaN;
    if (isOff || !isFinite(v)) {
      td.textContent = '—';
      td.className = 'pnl-riga td-pnl muted';
      return;
    }
    td.textContent = formatEuro(v);
    td.className = 'pnl-riga td-pnl ' + (Math.abs(v) < 0.005 ? 'muted' : (v > 0 ? 'green' : 'red'));
  }

  // Riga TOT del lotto: quantità ancora aperta, fee totali (apertura + chiusure), P&L realizzato
  function _scriviTotaleLotto(tr, mov, info) {
    const residuo = Math.max(0, (mov.quantita || 0) - (info.qChiusa || 0));
    const short = mov.direzione === 'SHORT';
    const tdQ = tr.querySelector('.tot-qta');
    if (tdQ) {
      tdQ.textContent = residuo > 0 ? residuo + ' ' + (short ? 'SHORT' : 'LONG') : '0';
      tdQ.className = 'tot-qta ' + (residuo > 0 ? (short ? 'red' : 'green') : 'muted');
      tdQ.title = residuo > 0 ? 'Quantità ancora aperta' : 'Posizione chiusa';
    }
    const tdF = tr.querySelector('.tot-fee');
    if (tdF) {
      const f = (info.feeOpen || 0) + (info.feeClose || 0);
      tdF.textContent = f ? formatEuro(f) : '—';
      tdF.title = 'Fee totali: apertura e chiusure';
    }
    const tdP = tr.querySelector('.pnl-riga');
    if (tdP) {
      const { testo, classe } = _valoreRlzdRiga(info, mov.attivo === false);
      tdP.textContent = testo;
      tdP.className = 'pnl-riga td-pnl';
      classe.split(' ').forEach(c => { if (c) tdP.classList.add(c); });
      tdP.title = 'P&L realizzato della riga, fee incluse';
    }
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

    // Struttura essenziale, per ogni apertura:
    //  1) riga di apertura: BUY/SELL, Q.tà, Prezzo, Fee
    //  2) sotto, una riga per ogni chiusura: identica ma di direzione contraria
    //  3) riga TOT del lotto: quantità ancora aperta, fee totali, P&L realizzato
    const nuovaCella = (label, cls) => {
      const td = document.createElement('td');
      td.dataset.label = label;
      if (cls) td.className = cls;
      return td;
    };
    const nuovoNumero = (valore, step, conMin) => {
      const inp = document.createElement('input');
      inp.type = 'number'; inp.step = step;
      if (conMin) inp.min = '0';
      inp.value = valore;
      inp.placeholder = '—';
      inp.disabled = backLocked;
      return inp;
    };
    const numeroOVuoto = v => (v === '' ? 0 : (parseFloat(v) || 0));
    const titoloBloccato = 'Imposta il toggle su Back per modificare';

    scheda[col].forEach((mov, idx) => {
      const info = res.righe[idx] || { tipo: 'vuota', qAperta: 0, qChiusa: 0, pnlRealizzato: 0, pnlTotale: 0 };
      const isOn = mov.attivo !== false;
      const qAp = mov.quantita || 0;
      const qCh = Math.min((info.qChiusa) || 0, qAp);
      const isFullyClosed = (qCh >= qAp && qCh > 0);
      const hasOpenQty = (qAp - qCh) > 0;

      // Comprimi chiuse: salta i lotti completamente chiusi
      if (comprimiChiuse && isFullyClosed) return;

      // Comprimi aperte: salta i lotti con qty ancora aperta (verranno riassunti)
      if (comprimiAperte && hasOpenQty) {
        hasOpenForSummary = true;
        return;
      }

      const classiLotto = r => {
        if (isFullyClosed) r.classList.add('row-lotto-chiuso');
        if (!isOn) r.classList.add('row-off');
      };

      // ---------------- 1) APERTURA ----------------
      const tr = document.createElement('tr');
      tr.dataset.idx = idx;
      tr.dataset.kind = 'open';
      tr.classList.add('row-open');
      classiLotto(tr);

      // NASCONDI (vale per tutto il lotto: apertura e chiusure)
      const tdAtt = nuovaCella('Nascondi');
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
      tr.appendChild(tdAtt);

      // TIPO (BUY / SELL)
      const tdTipo = nuovaCella('Tipo');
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
      selTipo.title = backLocked ? titoloBloccato : 'BUY = posizione long, SELL = posizione short';
      selTipo.addEventListener('change', e => {
        scheda[col][idx].direzione = e.target.value;
        // Le chiusure sotto cambiano verso insieme all'apertura
        renderMovimenti(col); calcolaTutto();
      });
      tdTipo.appendChild(selTipo); tr.appendChild(tdTipo);

      // Q.TÀ (sempre modificabile, anche con chiusure registrate)
      const tdQta = nuovaCella('Q.tà');
      const inQta = nuovoNumero((mov.quantita > 0) ? mov.quantita : '', '1', true);
      inQta.addEventListener('input', e => {
        scheda[col][idx].quantita = numeroOVuoto(e.target.value);
        aggiornaCalcolati(col); calcolaTutto();
      });
      // Riga con chiusure: a fine modifica si ridisegna (stato aperta/chiusa, TOT)
      inQta.addEventListener('change', () => {
        if ((parseFloat(scheda[col][idx].chQta) || 0) > 0) { renderMovimenti(col); calcolaTutto(); }
      });
      tdQta.appendChild(inQta); tr.appendChild(tdQta);

      // PREZZO
      const tdPrezzo = nuovaCella('Prezzo');
      const inPrezzo = nuovoNumero((mov.prezzoPulito > 0) ? conv(mov.prezzoPulito) : '', '0.25', false);
      inPrezzo.className = 'prezzo-nominale';
      inPrezzo.title = 'Prezzo di apertura';
      inPrezzo.addEventListener('input', e => {
        scheda[col][idx].prezzoPulito = numeroOVuoto(e.target.value);
        aggiornaCalcolati(col); calcolaTutto();
      });
      tdPrezzo.appendChild(inPrezzo); tr.appendChild(tdPrezzo);

      // FEE di apertura
      const tdFee = nuovaCella('Fee');
      const feeOpVal = (typeof mov.feeOpen === 'number') ? mov.feeOpen : (mov.fee || 0);
      const inFee = nuovoNumero(feeOpVal === 0 ? '' : feeOpVal, '0.01', true);
      inFee.className = 'in-fee';
      inFee.placeholder = '0';
      inFee.title = 'Fee di apertura';
      inFee.addEventListener('input', e => {
        scheda[col][idx].feeOpen = numeroOVuoto(e.target.value);
        delete scheda[col][idx].fee;
        aggiornaCalcolati(col); calcolaTutto();
      });
      tdFee.appendChild(inFee); tr.appendChild(tdFee);

      // P&L: vuoto sull'apertura (il realizzato è sulle chiusure e nel TOT)
      tr.appendChild(nuovaCella('P&L', 'pnl-riga td-pnl muted'));

      // ELIMINA (in fondo a destra): elimina l'apertura con le sue chiusure
      const tdDel = nuovaCella('DEL', 'td-del');
      const btnDel = document.createElement('button');
      btnDel.className = 'btn-del'; btnDel.innerHTML = '🗑';
      btnDel.title = backLocked ? titoloBloccato : 'Elimina riga (con le sue chiusure)';
      btnDel.setAttribute('aria-label', 'Elimina riga');
      btnDel.disabled = backLocked;
      btnDel.addEventListener('click', () => {
        if (backLocked) return;
        const conChiusure = elencoChiusure(scheda[col][idx]).length > 0;
        if (!confirm(conChiusure ? 'Eliminare questa riga e le sue chiusure?' : 'Eliminare questa riga di movimento?')) return;
        scheda[col].splice(idx, 1);
        renderMovimenti(col); calcolaTutto();
      });
      tdDel.appendChild(btnDel);
      tr.appendChild(tdDel);

      tbody.appendChild(tr);

      // ---------------- 2) CHIUSURE ----------------
      const lista = chiusureRiga(mov);
      const direzioneClose = isShort ? 'BUY' : 'SELL';
      lista.forEach((c, k) => {
        const trc = document.createElement('tr');
        trc.dataset.idx = idx;
        trc.dataset.kind = 'close';
        trc.dataset.ch = k;
        trc.classList.add('row-close');
        classiLotto(trc);

        const tdSeg = nuovaCella('', 'td-marker');
        tdSeg.textContent = '↳';
        tdSeg.title = 'Chiusura della riga sopra';
        trc.appendChild(tdSeg);

        // Tipo: sempre il contrario dell'apertura (non si sceglie)
        const tdT = nuovaCella('Tipo');
        const badge = document.createElement('span');
        badge.className = 'tipo-badge';
        badge.dataset.tipo = direzioneClose;
        badge.textContent = direzioneClose;
        badge.title = 'Chiusura: verso contrario all\'apertura';
        tdT.appendChild(badge);
        trc.appendChild(tdT);

        // Modifica di un campo della chiusura k: aggiorna l'elenco e i totali della riga
        const modifica = (campo, valore) => {
          const m = scheda[col][idx];
          const lst = chiusureRiga(m);
          if (!lst[k]) return;
          if (campo === 'q') {
            // Le chiusure della riga non possono superare la quantità aperta
            const altre = lst.reduce((s, x, j) => (j === k ? s : s + (parseFloat(x.q) || 0)), 0);
            valore = Math.min(valore, Math.max(0, (m.quantita || 0) - altre));
          }
          lst[k][campo] = valore;
          sincronizzaChiusure(m);
          if (campo === 'q') aggiornaTitoloChiusure(col);
          aggiornaCalcolati(col); calcolaTutto();
        };

        const tdQ = nuovaCella('Q.tà');
        const inQ = nuovoNumero(c.q > 0 ? c.q : '', '1', true);
        inQ.title = 'Quantità chiusa (al massimo la quantità della riga sopra)';
        inQ.addEventListener('input', e => modifica('q', numeroOVuoto(e.target.value)));
        inQ.addEventListener('change', () => { renderMovimenti(col); calcolaTutto(); });
        tdQ.appendChild(inQ); trc.appendChild(tdQ);

        const tdP = nuovaCella('Prezzo');
        const inP = nuovoNumero(c.px > 0 ? conv(c.px) : '', '0.25', false);
        inP.className = 'prezzo-nominale';
        inP.title = 'Prezzo di chiusura';
        inP.addEventListener('input', e => modifica('px', numeroOVuoto(e.target.value)));
        tdP.appendChild(inP); trc.appendChild(tdP);

        const tdF = nuovaCella('Fee');
        const feeC = Math.round((parseFloat(c.fee) || 0) * 100) / 100;
        const inF = nuovoNumero(feeC === 0 ? '' : feeC, '0.01', true);
        inF.className = 'in-fee';
        inF.placeholder = '0';
        inF.title = 'Fee di chiusura';
        inF.addEventListener('input', e => modifica('fee', numeroOVuoto(e.target.value)));
        tdF.appendChild(inF); trc.appendChild(tdF);

        const tdPnlC = nuovaCella('P&L', 'pnl-riga td-pnl');
        tdPnlC.title = 'P&L realizzato di questa chiusura, fee incluse';
        _scriviPnlChiusura(tdPnlC, (info.chiusure || [])[k], !isOn);
        trc.appendChild(tdPnlC);

        const tdDelC = nuovaCella('DEL', 'td-del');
        const btnDelC = document.createElement('button');
        btnDelC.className = 'btn-del'; btnDelC.innerHTML = '🗑';
        btnDelC.title = backLocked ? titoloBloccato : 'Elimina chiusura (la quantità torna aperta)';
        btnDelC.setAttribute('aria-label', 'Elimina chiusura');
        btnDelC.disabled = backLocked;
        btnDelC.addEventListener('click', () => {
          if (backLocked) return;
          if (!confirm('Eliminare questa chiusura? La quantità torna aperta.')) return;
          const m = scheda[col][idx];
          const lst = chiusureRiga(m);
          lst.splice(k, 1);
          sincronizzaChiusure(m);
          if (!lst.length) delete m.chCosto;
          renderMovimenti(col); calcolaTutto();
        });
        tdDelC.appendChild(btnDelC);
        trc.appendChild(tdDelC);

        tbody.appendChild(trc);
      });

      // ---------------- 3) TOTALE DEL LOTTO ----------------
      // Solo se ci sono chiusure: senza, ripeterebbe la riga di apertura
      if (lista.length) {
        const trt = document.createElement('tr');
        trt.dataset.idx = idx;
        trt.dataset.kind = 'tot';
        trt.classList.add('row-lotto-tot');
        if (!isOn) trt.classList.add('row-off');
        trt.appendChild(nuovaCella(''));
        const tdLbl = nuovaCella('', 'tot-label');
        tdLbl.textContent = 'TOT';
        trt.appendChild(tdLbl);
        trt.appendChild(nuovaCella('Aperta', 'tot-qta'));
        trt.appendChild(nuovaCella(''));
        trt.appendChild(nuovaCella('Fee', 'tot-fee'));
        trt.appendChild(nuovaCella('P&L', 'pnl-riga td-pnl'));
        trt.appendChild(nuovaCella('', 'td-del'));
        _scriviTotaleLotto(trt, mov, info);
        tbody.appendChild(trt);
      }
    });

    // Riga unica di riepilogo aperte (prezzo medio = quello in testata)
    if (comprimiAperte && hasOpenForSummary && res.qtaNetta) {
      const trSum = document.createElement('tr');
      trSum.classList.add('row-summary-aperte');

      trSum.appendChild(nuovaCella(''));

      const tdTipo = nuovaCella('Tipo', 'tot-label');
      tdTipo.textContent = 'PMC';
      tdTipo.title = 'Riga di sintesi: prezzo medio di carico delle posizioni aperte';
      trSum.appendChild(tdTipo);

      // Q.tà netta aperta
      const tdQta = nuovaCella('Q.tà');
      const dir = res.qtaNetta > 0 ? 'LONG' : 'SHORT';
      tdQta.textContent = Math.abs(res.qtaNetta) + ' ' + dir;
      tdQta.className = 'tot-qta ' + (res.qtaNetta > 0 ? 'green' : 'red');
      trSum.appendChild(tdQta);

      // Prezzo medio (stesso della testata)
      const tdPrezzo = nuovaCella('Prezzo');
      const media = isBackCol(col) ? prezzoVistaMES(res.mediaPulita, scheda0) : res.mediaPulita;
      tdPrezzo.textContent = isFinite(media) ? formatPrezzo(media) : '—';
      tdPrezzo.title = 'Prezzo medio di carico (identico a quello in testata)';
      trSum.appendChild(tdPrezzo);

      // Fee delle righe ancora aperte (apertura + chiusure parziali)
      let feeSum = 0;
      (scheda0[col] || []).forEach((m, idx) => {
        const r = res.righe[idx];
        if (!r || m.attivo === false || !(r.qAperta > 0)) return;
        feeSum += ((typeof m.feeOpen === 'number') ? m.feeOpen : (m.fee || 0)) + (r.feeClose || 0);
      });
      const tdFee = nuovaCella('Fee');
      tdFee.textContent = feeSum ? formatEuro(feeSum) : '—';
      tdFee.title = 'Fee delle righe aperte (apertura e chiusure parziali)';
      trSum.appendChild(tdFee);

      trSum.appendChild(nuovaCella('P&L', 'pnl-riga td-pnl muted'));
      trSum.appendChild(nuovaCella('', 'td-del'));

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

// [RIMOSSA: annullaChiusuraRiga («Riapri» ↺ sulla riga) — sostituita dal 🗑
//  su ogni singola riga di chiusura, che riapre solo quella quantità.]
