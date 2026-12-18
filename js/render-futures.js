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

    // 7. Riga TOT in tabella: riprende questi valori (anche da calcolaTutto,
    //    per esempio quando cambia lo spot o si applica uno scenario)
    const trTot = document.querySelector('#body' + col + ' tr.row-col-tot');
    if (trTot) _scriviTotaleColonna(trTot, col, res);
  }

  // [RIMOSSA: _valoreRlzdRiga — il P&L realizzato si legge sulle singole
  //  chiusure e, in totale, nella riga TOT della colonna.]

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

  // Riga TOT della colonna: riprende i valori calcolati da renderRigaTotale
  // (quantità netta, fee totali, P&L posizione); il dettaglio va nel tooltip.
  function _scriviTotaleColonna(tr, col, res) {
    const testo = id => { const e = el(id); return e ? e.textContent : '—'; };
    const colore = id => {
      const e = el(id);
      if (!e) return 'muted';
      if (e.classList.contains('green')) return 'green';
      if (e.classList.contains('red')) return 'red';
      return 'muted';
    };
    const tdQ = tr.querySelector('.tot-qta');
    if (tdQ) {
      tdQ.textContent = res.qtaNetta ? testo('qtaNetta' + col) : '0';
      tdQ.className = 'tot-qta ' + (res.qtaNetta ? colore('qtaNetta' + col) : 'muted');
      tdQ.title = res.qtaNetta ? 'Quantità aperta · ' + testo('deltaLabel' + col) + ' ' + testo('deltaAzCol' + col) : 'Nessuna posizione aperta';
    }
    const tdPmc = tr.querySelector('.tot-pmc');
    if (tdPmc) {
      const media = isBackCol(col) ? prezzoVistaMES(res.mediaPulita, schedaAttiva()) : res.mediaPulita;
      const inPmc = tdPmc.querySelector('input');
      if (inPmc) {
        // Segnaposto = PMC calcolato (senza quello della piattaforma)
        const sch = schedaAttiva();
        const calc = calcolaColonna({ ...sch, pmcOverride: {} }, col).mediaPulita;
        inPmc.placeholder = isFinite(calc) && calc > 0 ? formatPrezzo(calc) : '—';
      } else {
        tdPmc.textContent = (res.qtaAssolutaCorrente > 0 && isFinite(media)) ? formatPrezzo(media) : '';
      }
    }
    const tdF = tr.querySelector('.tot-fee');
    if (tdF) tdF.textContent = testo('feeTot' + col);
    const tdP = tr.querySelector('.tot-pnl');
    if (tdP) {
      tdP.textContent = testo('plPosizione' + col);
      tdP.className = 'pnl-riga td-pnl tot-pnl ' + colore('plPosizione' + col);
      tdP.title = 'P&L posizione · realizzato ' + testo('csPnl' + col) + ' · non realizzato ' + testo('plNonRlzd' + col);
    }
  }

  function renderMovimenti(col) {
    const scheda = schedaAttiva();
    ricalcolaStatiScheda(scheda, col);

    const res = calcolaColonna(scheda, col);
    renderRigaTotale(col, res);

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

    // Struttura essenziale della colonna:
    //  - per ogni apertura: la riga di apertura (BUY/SELL, Q.tà, Prezzo, Fee) e,
    //    subito sotto, le sue chiusure, identiche ma di verso contrario;
    //  - sotto l'apertura più vecchia ancora aperta, una riga vuota dove scrivere
    //    la prossima chiusura (FIFO, come Interactive Brokers);
    //  - in fondo una sola riga TOT: quantità aperta, PMC, fee, P&L.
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
    const nuovoTipo = (dir) => {
      const s = document.createElement('span');
      s.className = 'tipo-testo';
      s.dataset.tipo = dir;
      s.textContent = dir;
      return s;
    };
    const nuovoBottone = (cls, icona, titolo, onClick) => {
      const b = document.createElement('button');
      b.className = cls; b.innerHTML = icona;
      b.title = titolo;
      b.setAttribute('aria-label', titolo);
      b.addEventListener('click', onClick);
      return b;
    };
    const numeroOVuoto = v => (v === '' ? 0 : (parseFloat(v) || 0));
    const titoloBloccato = 'Imposta il toggle su Back per modificare';

    // Dove va la riga per la prossima chiusura: sotto la prima apertura (in ordine)
    // ancora aperta, cioè quella che la chiusura FIFO toccherà per prima
    const apertaCol = res.qtaAssolutaCorrente || 0;
    const idxFifo = (apertaCol > 0 && !backLocked)
      ? scheda[col].findIndex((m, i) => m.attivo !== false && res.righe[i] && res.righe[i].qAperta > 0)
      : -1;
    let rigaNuovaMessa = false;

    // Riga vuota per scrivere una nuova chiusura (FIFO): si registra con Invio o
    // uscendo dalla riga, con quantità e prezzo compilati
    const rigaChiusuraNuova = () => {
      const trn = document.createElement('tr');
      trn.classList.add('row-close', 'row-nuova');
      trn.appendChild(nuovaCella(''));
      const dirClose = res.qtaNetta < 0 ? 'BUY' : 'SELL';
      const tdT = nuovaCella('Tipo');
      tdT.appendChild(nuovoTipo(dirClose));
      trn.appendChild(tdT);

      const inQ = nuovoNumero('', '1', true);
      inQ.placeholder = 'q.tà';
      inQ.title = 'Quantità da chiudere: prima le aperture più vecchie (FIFO). Aperta: ' + apertaCol;
      const inP = nuovoNumero('', '0.25', false);
      inP.placeholder = 'prezzo';
      inP.title = 'Prezzo di chiusura';
      const inF = nuovoNumero('', '0.01', true);
      inF.placeholder = 'fee';
      inF.title = 'Fee di chiusura';
      [inQ, inP, inF].forEach(inp => {
        const td = nuovaCella(inp === inQ ? 'Q.tà' : (inp === inP ? 'Prezzo' : 'Fee'));
        td.appendChild(inp);
        trn.appendChild(td);
      });
      const tdPnl = nuovaCella('P&L', 'pnl-riga td-pnl');
      tdPnl.title = 'Anteprima del P&L di questa chiusura';
      trn.appendChild(tdPnl);
      trn.appendChild(nuovaCella('', 'td-del'));

      const leggi = () => ({ q: parseFloat(inQ.value) || 0, p: parseFloat(inP.value) || 0, f: parseFloat(inF.value) || 0 });
      // Anteprima del P&L: la chiusura si simula su una copia delle righe.
      // «Solo aperte» spento sulle copie: con il toggle acceso il realizzato vale sempre 0.
      const anteprima = () => {
        const { q, p, f } = leggi();
        inQ.classList.toggle('non-valido', q > apertaCol);
        if (q <= 0 || p <= 0 || q > apertaCol) { tdPnl.textContent = ''; return; }
        const sch = schedaAttiva();
        const prima = { ...sch, soloAperte: false };
        const copia = { ...sch, soloAperte: false, [col]: (sch[col] || []).map(m => ({ ...m })) };
        chiudiRighe(copia[col], q, p, f);
        const pnl = calcolaColonna(copia, col).pnlRealizzato - calcolaColonna(prima, col).pnlRealizzato;
        tdPnl.textContent = formatEuro(pnl);
        tdPnl.className = 'pnl-riga td-pnl ' + (pnl > 0 ? 'green' : (pnl < 0 ? 'red' : 'muted'));
      };
      const registra = () => {
        const { q, p, f } = leggi();
        if (q <= 0 || p <= 0) return;
        const apertaOra = calcolaColonna(schedaAttiva(), col).qtaAssolutaCorrente || 0;
        if (q > apertaOra) { inQ.classList.add('non-valido'); return; }
        chiudiRighe(schedaAttiva()[col], q, p, f);   // FIFO: prima le aperture più vecchie
        renderMovimenti(col); calcolaTutto();
      };
      [inQ, inP, inF].forEach(inp => {
        inp.addEventListener('input', anteprima);
        inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); registra(); } });
      });
      trn.addEventListener('focusout', e => {
        if (e.relatedTarget && trn.contains(e.relatedTarget)) return;
        registra();
      });
      return trn;
    };

    scheda[col].forEach((mov, idx) => {
      const info = res.righe[idx] || { tipo: 'vuota', qAperta: 0, qChiusa: 0, pnlRealizzato: 0, pnlTotale: 0 };
      const isOn = mov.attivo !== false;
      const qAp = mov.quantita || 0;
      const qCh = Math.min((info.qChiusa) || 0, qAp);
      const isFullyClosed = (qCh >= qAp && qCh > 0);
      const hasOpenQty = (qAp - qCh) > 0;

      // Comprimi chiuse: salta le aperture completamente chiuse
      if (comprimiChiuse && isFullyClosed) return;

      // Comprimi aperte: salta le aperture con qty ancora aperta (riassunte nel TOT)
      if (comprimiAperte && hasOpenQty) return;

      const classiLotto = r => {
        if (isFullyClosed) r.classList.add('row-lotto-chiuso');
        if (!isOn) r.classList.add('row-off');
      };

      // ---------------- APERTURA ----------------
      const tr = document.createElement('tr');
      tr.dataset.idx = idx;
      tr.dataset.kind = 'open';
      tr.classList.add('row-open');
      classiLotto(tr);

      // NASCONDI (vale per l'apertura e le sue chiusure)
      const tdAtt = nuovaCella('Nascondi', 'td-icona');
      tdAtt.appendChild(nuovoBottone('btn-stato' + (!isOn ? ' chiusa' : ''), isOn ? '👁' : '👁‍🗨',
        isOn ? 'Nascondi riga (esclusa dai conteggi)' : 'Mostra riga', () => {
          scheda[col][idx].attivo = scheda[col][idx].attivo === false;
          renderMovimenti(col); calcolaTutto();
        }));
      tr.appendChild(tdAtt);

      // TIPO (BUY / SELL): sempre modificabile, bloccato solo con il Back in vista Front
      const tdTipo = nuovaCella('Tipo');
      const selTipo = document.createElement('select');
      selTipo.className = 'select-tipo';
      const isShort = mov.direzione === 'SHORT';
      selTipo.dataset.tipo = isShort ? 'SELL' : 'BUY';
      selTipo.innerHTML = `
        <option value="LONG" ${!isShort ? 'selected' : ''}>BUY</option>
        <option value="SHORT" ${isShort ? 'selected' : ''}>SELL</option>
      `;
      selTipo.disabled = backLocked;
      selTipo.title = backLocked ? titoloBloccato : 'BUY = posizione long, SELL = posizione short';
      selTipo.addEventListener('change', e => {
        scheda[col][idx].direzione = e.target.value;
        // Le chiusure sotto cambiano verso insieme all'apertura
        renderMovimenti(col); calcolaTutto();
      });
      tdTipo.appendChild(selTipo); tr.appendChild(tdTipo);

      // Q.TÀ
      const tdQta = nuovaCella('Q.tà');
      const inQta = nuovoNumero((mov.quantita > 0) ? mov.quantita : '', '1', true);
      inQta.addEventListener('input', e => {
        scheda[col][idx].quantita = numeroOVuoto(e.target.value);
        aggiornaCalcolati(col); calcolaTutto();
      });
      // A fine modifica si ridisegna (stato aperta/chiusa, riga per la prossima chiusura)
      inQta.addEventListener('change', () => { renderMovimenti(col); calcolaTutto(); });
      tdQta.appendChild(inQta); tr.appendChild(tdQta);

      // PREZZO
      const tdPrezzo = nuovaCella('Prezzo');
      const inPrezzo = nuovoNumero((mov.prezzoPulito > 0) ? conv(mov.prezzoPulito) : '', '0.25', false);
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
      inFee.placeholder = '0';
      inFee.title = 'Fee di apertura';
      inFee.addEventListener('input', e => {
        scheda[col][idx].feeOpen = numeroOVuoto(e.target.value);
        delete scheda[col][idx].fee;
        aggiornaCalcolati(col); calcolaTutto();
      });
      tdFee.appendChild(inFee); tr.appendChild(tdFee);

      // P&L: vuoto sull'apertura (il realizzato è sulle chiusure)
      tr.appendChild(nuovaCella('P&L', 'pnl-riga td-pnl'));

      // ELIMINA: l'apertura con le sue chiusure
      const tdDel = nuovaCella('DEL', 'td-del td-icona');
      const btnDel = nuovoBottone('btn-del', '🗑', backLocked ? titoloBloccato : 'Elimina riga (con le sue chiusure)', () => {
        if (backLocked) return;
        const conChiusure = elencoChiusure(scheda[col][idx]).length > 0;
        if (!confirm(conChiusure ? 'Eliminare questa riga e le sue chiusure?' : 'Eliminare questa riga di movimento?')) return;
        scheda[col].splice(idx, 1);
        renderMovimenti(col); calcolaTutto();
      });
      btnDel.disabled = backLocked;
      tdDel.appendChild(btnDel);
      tr.appendChild(tdDel);

      tbody.appendChild(tr);

      // ---------------- CHIUSURE (verso contrario) ----------------
      const lista = chiusureRiga(mov);
      const direzioneClose = isShort ? 'BUY' : 'SELL';
      lista.forEach((c, k) => {
        const trc = document.createElement('tr');
        trc.dataset.idx = idx;
        trc.dataset.kind = 'close';
        trc.dataset.ch = k;
        trc.classList.add('row-close');
        classiLotto(trc);

        trc.appendChild(nuovaCella('', 'td-icona'));
        const tdT = nuovaCella('Tipo');
        tdT.appendChild(nuovoTipo(direzioneClose));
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
          aggiornaCalcolati(col); calcolaTutto();
        };

        const tdQ = nuovaCella('Q.tà');
        const inQ = nuovoNumero(c.q > 0 ? c.q : '', '1', true);
        inQ.title = 'Quantità chiusa (al massimo la quantità dell\'apertura)';
        inQ.addEventListener('input', e => modifica('q', numeroOVuoto(e.target.value)));
        inQ.addEventListener('change', () => { renderMovimenti(col); calcolaTutto(); });
        tdQ.appendChild(inQ); trc.appendChild(tdQ);

        const tdP = nuovaCella('Prezzo');
        const inP = nuovoNumero(c.px > 0 ? conv(c.px) : '', '0.25', false);
        inP.title = 'Prezzo di chiusura';
        inP.addEventListener('input', e => modifica('px', numeroOVuoto(e.target.value)));
        tdP.appendChild(inP); trc.appendChild(tdP);

        const tdF = nuovaCella('Fee');
        const feeC = Math.round((parseFloat(c.fee) || 0) * 100) / 100;
        const inF = nuovoNumero(feeC === 0 ? '' : feeC, '0.01', true);
        inF.placeholder = '0';
        inF.title = 'Fee di chiusura';
        inF.addEventListener('input', e => modifica('fee', numeroOVuoto(e.target.value)));
        tdF.appendChild(inF); trc.appendChild(tdF);

        const tdPnlC = nuovaCella('P&L', 'pnl-riga td-pnl');
        _scriviPnlChiusura(tdPnlC, (info.chiusure || [])[k], !isOn);
        trc.appendChild(tdPnlC);

        const tdDelC = nuovaCella('DEL', 'td-del td-icona');
        const btnDelC = nuovoBottone('btn-del', '🗑', backLocked ? titoloBloccato : 'Elimina chiusura (la quantità torna aperta)', () => {
          if (backLocked) return;
          if (!confirm('Eliminare questa chiusura? La quantità torna aperta.')) return;
          const m = scheda[col][idx];
          const lst = chiusureRiga(m);
          lst.splice(k, 1);
          sincronizzaChiusure(m);
          if (!lst.length) delete m.chCosto;
          renderMovimenti(col); calcolaTutto();
        });
        btnDelC.disabled = backLocked;
        tdDelC.appendChild(btnDelC);
        trc.appendChild(tdDelC);

        tbody.appendChild(trc);
      });

      // Riga per la prossima chiusura, sotto l'apertura che la FIFO chiude per prima
      if (idx === idxFifo) {
        tbody.appendChild(rigaChiusuraNuova());
        rigaNuovaMessa = true;
      }
    });

    // Comprimi aperte: le aperture ancora aperte non sono a video; la riga TOT
    // ne riporta quantità e PMC (la vecchia riga di sintesi «PMC» la ripeteva).
    // Aperture compresse: la riga per la prossima chiusura va sopra il TOT
    if (idxFifo >= 0 && !rigaNuovaMessa) tbody.appendChild(rigaChiusuraNuova());

    // ---------------- TOT DELLA COLONNA ----------------
    if (scheda[col].length) {
      const trt = document.createElement('tr');
      trt.classList.add('row-col-tot');
      trt.appendChild(nuovaCella(''));
      const tdL = nuovaCella('', 'tot-label');
      tdL.textContent = 'TOT';
      trt.appendChild(tdL);
      trt.appendChild(nuovaCella('Q.tà', 'tot-qta'));
      // Prezzo: PMC della posizione aperta. Si può scrivere il PMC letto a
      // piattaforma, che sostituisce quello calcolato (vuoto = calcolato).
      const tdPmc = nuovaCella('PMC', 'tot-pmc');
      if (apertaCol > 0 && !backLocked) {
        const ovr = parseFloat((scheda.pmcOverride || {})[col]) || 0;
        const inPmc = nuovoNumero(ovr > 0 ? ovr : '', '0.01', true);
        inPmc.className = 'in-pmc' + (ovr > 0 ? ' pmc-ovr' : '');
        inPmc.title = 'Prezzo medio di carico. Scrivi quello della piattaforma per sostituire il calcolato; vuoto = calcolato';
        inPmc.addEventListener('change', () => {
          const sch = schedaAttiva();
          if (!sch.pmcOverride || typeof sch.pmcOverride !== 'object') sch.pmcOverride = {};
          const v = parseFloat(inPmc.value);
          if (v > 0) sch.pmcOverride[col] = v; else delete sch.pmcOverride[col];
          renderMovimenti(col); calcolaTutto();
        });
        tdPmc.appendChild(inPmc);
      }
      trt.appendChild(tdPmc);
      trt.appendChild(nuovaCella('Fee', 'tot-fee'));
      trt.appendChild(nuovaCella('P&L', 'pnl-riga td-pnl tot-pnl'));
      trt.appendChild(nuovaCella('', 'td-del'));
      tbody.appendChild(trt);
      _scriviTotaleColonna(trt, col, res);
    }
  }

// [RIMOSSI: renderBlocchiChiusure e aggiornaTitoloChiusure — il riquadro
//  «Chiusure FIFO» sotto la colonna è sostituito dalla riga vuota di chiusura
//  in tabella (stessa logica FIFO e stessa anteprima del P&L); il PMC da
//  piattaforma si scrive nella casella prezzo della riga TOT.]

// [RIMOSSA: annullaChiusuraRiga («Riapri» ↺ sulla riga) — sostituita dal 🗑
//  su ogni singola riga di chiusura, che riapre solo quella quantità.]
