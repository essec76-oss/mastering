// render-futures.js — render righe futures/azioni
// Parte di Mastering: l'ordine di caricamento è definito in index.html.

  const TAGLIA_FUT = { NES: 0.01, MES: 0.1, ES: 1 };

  // Etichetta del delta di una colonna senza ticker (Front → «NES», Back → «MES», le colonne 2 col loro nome)
  const ETICHETTA_COLONNA = {
    front: 'NES', azioni: 'NES', commodities_front: 'NES',
    back: 'MES', commodities_back: 'MES', front_2: 'front_2', back_2: 'back_2'
  };
  function _tipoLabelCol(tipo, col) {
    if (tipo === 'X') return 'AZIONI';
    if (!tipo || tipo === '-') return ETICHETTA_COLONNA[col] || col;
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
  function inVistaFrontBack(scheda) {
    return !!scheda && scheda.toggleBackView === false;
  }
  function prezzoVistaBack(p, scheda) {
    if (!(p > 0) || !inVistaFrontBack(scheda)) return p;
    return Math.round((p - basisScheda(scheda)) * 10000) / 10000;
  }

  function renderRigaTotale(col, res) {
    const scheda = schedaAttiva();
    const prezzoEl = el('csPrezzo' + colPag(col));
    if (prezzoEl) {
      if (isBackCol(col)) {
        const media = prezzoVistaBack(res.mediaPulita, scheda);
        prezzoEl.textContent = isFinite(media) ? formatPrezzo(media) : '—';
      } else {
        prezzoEl.textContent = isNaN(res.mediaPulita) ? '—' : formatPrezzo(res.mediaPulita);
      }
      // PMC della piattaforma (clic sulla @): in blu con l'etichetta «PIATTAFORMA»
      const contenitore = prezzoEl.parentElement;
      const aperta = (res.qtaAssolutaCorrente || 0) > 0;
      const usaPmc = aperta && (parseFloat((scheda.pmcOverride || {})[col]) || 0) > 0;
      const bloccato = isBackCol(col) && scheda.toggleBackView === false;
      prezzoEl.classList.toggle('pmc-piattaforma', usaPmc);
      let tag = contenitore.querySelector('.tag-pmc');
      if (usaPmc && !tag) {
        tag = document.createElement('span');
        tag.className = 'tag-pmc';
        tag.textContent = 'PIATTAFORMA';
        contenitore.insertBefore(tag, contenitore.firstChild);
      } else if (!usaPmc && tag) {
        tag.remove();
      }
      contenitore.classList.toggle('pmc-modificabile', aperta && !bloccato);
      contenitore.title = (aperta && !bloccato)
        ? (usaPmc ? 'PMC della piattaforma. Clic per cambiarlo; vuoto = calcolato'
                  : 'Prezzo medio di carico. Clic per scrivere quello della piattaforma')
        : '';
    }

    // 1. QUANTITÀ NETTA
    const qnEl = el('qtaNetta' + colPag(col));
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
    const dEl = el('deltaAzCol' + colPag(col));
    const dLabelEl = el('deltaLabel' + colPag(col));
    if (dEl) {
      const tipoLabel = _tipoLabelCol(res.tipo, col);
      if (res.tipo === 'X') {
        if (dLabelEl) dLabelEl.textContent = 'Delta azioni';
        if (res.qtaNetta !== 0) {
          const dAz = res.qtaNetta / 100;
          dEl.textContent = formatGreek(dAz, 4);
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
          dEl.textContent = formatGreek(dRif, 4);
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
    const pnlEl = el('csPnl' + colPag(col));
    if (pnlEl) {
      pnlEl.textContent = formatEuro(pnlRealizzatoTot);
      pnlEl.className = 'value ' + (pnlRealizzatoTot === 0 ? 'yellow' : (pnlRealizzatoTot >= 0 ? 'green' : 'red'));
    }

    // P&L NON RLZD
    const pnlNonRlzdEl = el('plNonRlzd' + colPag(col));
    if (pnlNonRlzdEl) {
      pnlNonRlzdEl.textContent = formatEuro(pnlNonRealizzatoTot);
      pnlNonRlzdEl.className = 'value ' + (pnlNonRealizzatoTot === 0 ? 'yellow' : (pnlNonRealizzatoTot >= 0 ? 'green' : 'red'));
    }

    // P&L POSIZIONE (TOTALE: Realizzato + Non Realizzato)
    const pnlPosEl = el('plPosizione' + colPag(col));
    if (pnlPosEl) {
      const pnlPosizioneComplessivo = pnlRealizzatoTot + pnlNonRealizzatoTot;
      pnlPosEl.textContent = formatEuro(pnlPosizioneComplessivo);
      pnlPosEl.className = 'value ' + (pnlPosizioneComplessivo === 0 ? 'yellow' : (pnlPosizioneComplessivo >= 0 ? 'green' : 'red'));
    }

    // 6. FEE TOTALI della colonna (apertura + chiusura)
    const feeTotEl = el('feeTot' + colPag(col));
    if (feeTotEl) {
      const feeTot = res.feeTotali || 0;
      feeTotEl.textContent = feeTot === 0 ? '—' : formatEuro(feeTot);
      feeTotEl.className = 'value ' + (feeTot === 0 ? 'muted' : 'red');
    }

    // 7. I totali restano su una riga anche con valori lunghi
    adattaPiedeColonna(col);
  }

  // Totali sotto la tabella su una riga: se non ci stanno, caratteri e spazi si
  // stringono quanto basta (variabile CSS --sp, minimo 0.7); sotto quel minimo
  // (colonna molto stretta) vanno a capo. Su telefono hanno il loro layout.
  function adattaPiedeColonna(col) {
    const corpo = el('body' + colPag(col));
    const box = corpo && corpo.closest('.movimenti');
    const piede = box && box.querySelector('.col-footer');
    if (!piede || !piede.offsetParent) return;
    piede.classList.remove('a-capo');
    piede.style.setProperty('--sp', '1');
    if (window.matchMedia && window.matchMedia('(max-width: 800px)').matches) return;
    const trabocca = () => piede.scrollWidth > piede.clientWidth + 1;
    if (!trabocca()) return;
    let sp = Math.max(0.7, Math.floor(piede.clientWidth / piede.scrollWidth * 100) / 100);
    piede.style.setProperty('--sp', String(sp));
    while (trabocca() && sp > 0.7) {
      sp = Math.max(0.7, Math.round((sp - 0.02) * 100) / 100);
      piede.style.setProperty('--sp', String(sp));
    }
    if (trabocca()) { piede.style.setProperty('--sp', '1'); piede.classList.add('a-capo'); }
  }
  // Cambiando la larghezza della finestra si riadattano tutte le colonne
  let _timerPiede = null;
  window.addEventListener('resize', () => {
    clearTimeout(_timerPiede);
    _timerPiede = setTimeout(() => colonneVista().forEach(c => adattaPiedeColonna(c)), 120);
  });

  // [RIMOSSA: _valoreRlzdRiga — il P&L realizzato ora è sulle singole righe
  //  di chiusura (_scriviPnlChiusura).]

  function aggiornaCalcolati(col) {
    const scheda = schedaAttiva();
    const res = calcolaColonna(scheda, col);
    renderRigaTotale(col, res);

    const tbody = el('body' + colPag(col));
    // Con «Comprimi chiuse/aperte» alcune righe non sono a video: l'indice del
    // movimento è sulla riga (data-idx), non la sua posizione nella tabella
    tbody.querySelectorAll('tr[data-idx]').forEach(tr => {
      const idx = +tr.dataset.idx;
      const info = res.righe[idx];
      if (!info || !scheda[col][idx]) return;
      if (tr.dataset.kind !== 'close') return;   // sull'apertura il RLZD è sempre «—»
      const det = (info.chiusure || [])[+tr.dataset.ch];
      _scriviPnlChiusura(tr.querySelector('td[data-label="RLZD"]'), det, scheda[col][idx].attivo === false || !!(det && det.off));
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

  function renderMovimenti(col) {
    const scheda = schedaAttiva();
    ricalcolaStatiScheda(scheda, col);

    const res = calcolaColonna(scheda, col);
    renderRigaTotale(col, res);

    // Back bloccato in modifica se toggle visuale è su Front
    const backLocked = (isBackCol(col) && scheda.toggleBackView === false);

    const scheda0 = schedaAttiva();
    const conv = (x) => isBackCol(col) ? prezzoVistaBack(x, scheda0) : x;

    const tbody = el('body' + colPag(col));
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

      // Le vendite (chiusure) sono righe a sé sotto l'apertura: l'apertura chiusa
      // del tutto resta attenuata come prima, insieme alle sue righe di chiusura
      const statoRiga = r => {
        if (isFullyClosed) r.classList.add('row-chiusa'); // attenuata nel CSS, tranne il RLZD
        if (!isOn) r.classList.add('row-off');
      };
      tr.dataset.kind = 'open';
      statoRiga(tr);

      // Riga di verso contrario alla posizione aperta (SELL su una colonna long,
      // BUY su una short) = scarico: uscendo dalla riga, o con Invio, con
      // quantità e prezzo compilati diventa una chiusura FIFO sotto le aperture
      if (!backLocked) {
        tr.addEventListener('focusout', e => {
          if (e.relatedTarget && tr.contains(e.relatedTarget)) return;
          scaricoDaRiga(col, idx);
        });
        tr.addEventListener('keydown', e => {
          if (e.key === 'Enter' && e.target.tagName === 'INPUT') { e.preventDefault(); scaricoDaRiga(col, idx); }
        });
      }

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
        const conChiusure = elencoChiusure(scheda[col][idx]).length > 0;
        if (!confirm(conChiusure ? 'Eliminare questa riga e le sue chiusure?' : 'Eliminare questa riga di movimento?')) return;
        scheda[col].splice(idx, 1);
        renderMovimenti(col); calcolaTutto();
      });
      tdDel.appendChild(btnDel); // aggiunta in fondo alla riga, lontano da Nascondi

      // NASCONDI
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
        renderMovimenti(col); calcolaTutto();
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
      // Riga con chiusure: a fine modifica si ridisegna (stato aperta/chiusa)
      inQta.addEventListener('change', () => {
        if ((parseFloat(scheda[col][idx].chQta) || 0) > 0) { renderMovimenti(col); calcolaTutto(); }
      });
      tdQta.appendChild(inQta); tr.appendChild(tdQta);

      // PREZZO OPEN
      const tdPrezzo = document.createElement('td');
      tdPrezzo.dataset.label = 'Prezzo';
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
      tdFeeOp.dataset.label = 'Fee';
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

      // RLZD: sull'apertura non c'è realizzato (è sulle righe di chiusura sotto)
      const tdRlzd = document.createElement('td');
      tdRlzd.className = 'pnl-riga td-pnl muted';
      tdRlzd.dataset.label = 'RLZD';
      tdRlzd.textContent = '—';
      tr.appendChild(tdRlzd);

      // DEL in fondo a destra: cancellare la riga richiede di cercare il pulsante
      tr.appendChild(tdDel);
      if (mov.da) segnaProvenienza(tr, mov.da); // arrivata da un'opzione assegnata

      tbody.appendChild(tr);

      // CHIUSURE: una riga per ogni vendita (o acquisto, se l'apertura è SELL),
      // con le stesse colonne dell'apertura e il suo P&L realizzato
      const lista = chiusureRiga(mov);
      const dirClose = isShort ? 'BUY' : 'SELL';
      lista.forEach((c, k) => {
        const trc = document.createElement('tr');
        trc.dataset.idx = idx;
        trc.dataset.kind = 'close';
        trc.dataset.ch = k;
        trc.classList.add('row-chiusura');
        statoRiga(trc);

        // 👁: nasconde/mostra questa chiusura. Nascosta conta come non fatta:
        // la quantità torna aperta e il suo P&L esce dai totali
        const chOn = !c.off;
        if (!chOn) trc.classList.add('row-off');
        const tdR = document.createElement('td');
        tdR.dataset.label = 'Nascondi';
        const btnR = document.createElement('button');
        btnR.className = 'btn-stato' + (!chOn ? ' chiusa' : '');
        btnR.innerHTML = chOn ? '👁' : '👁‍🗨';
        btnR.title = backLocked ? 'Imposta il toggle su Back per modificare'
          : (chOn ? 'Nascondi questa chiusura (conta come non fatta: la quantità torna aperta)' : 'Mostra questa chiusura');
        btnR.setAttribute('aria-label', chOn ? 'Nascondi chiusura' : 'Mostra chiusura');
        btnR.disabled = backLocked;
        btnR.addEventListener('click', () => nascondiChiusura(col, idx, k));
        tdR.appendChild(btnR);
        trc.appendChild(tdR);

        // Tipo: sempre il contrario dell'apertura
        const tdT = document.createElement('td');
        tdT.dataset.label = 'Tipo';
        const selC = document.createElement('select');
        selC.className = 'select-tipo';
        selC.dataset.tipo = dirClose;
        selC.innerHTML = '<option>' + dirClose + '</option>';
        selC.disabled = backLocked;
        selC.title = 'Chiusura: verso contrario all\'apertura';
        tdT.appendChild(selC);
        trc.appendChild(tdT);

        // Modifica di un campo della chiusura k (sempre modificabile come le aperture)
        const modifica = (campo, valore) => {
          const m = scheda[col][idx];
          const lst = chiusureRiga(m);
          if (!lst[k]) return;
          if (campo === 'q') {
            // Le chiusure di una riga non superano la sua quantità
            const altre = lst.reduce((sum, x, j) => (j === k || x.off ? sum : sum + (parseFloat(x.q) || 0)), 0);
            valore = Math.min(valore, Math.max(0, (m.quantita || 0) - altre));
          }
          lst[k][campo] = valore;
          sincronizzaChiusure(m);
          aggiornaCalcolati(col); calcolaTutto();
        };
        const numero = (label, valore, step, cls, campo, titolo) => {
          const td = document.createElement('td');
          td.dataset.label = label;
          const inp = document.createElement('input');
          inp.type = 'number'; inp.step = step;
          if (campo !== 'px') inp.min = '0';
          if (cls) inp.className = cls;
          inp.value = valore;
          inp.placeholder = campo === 'fee' ? '0' : '—';
          inp.title = titolo;
          inp.disabled = backLocked;
          inp.addEventListener('input', e => modifica(campo, e.target.value === '' ? 0 : (parseFloat(e.target.value) || 0)));
          if (campo === 'q') inp.addEventListener('change', () => { renderMovimenti(col); calcolaTutto(); });
          td.appendChild(inp);
          trc.appendChild(td);
        };
        const feeC = Math.round((parseFloat(c.fee) || 0) * 100) / 100;
        numero('Q.tà', c.q > 0 ? c.q : '', '1', '', 'q', 'Quantità chiusa (al massimo la quantità dell\'apertura)');
        numero('Prezzo', c.px > 0 ? conv(c.px) : '', '0.25', 'prezzo-nominale', 'px', 'Prezzo di chiusura');
        numero('Fee', feeC === 0 ? '' : feeC, '0.01', 'in-fee', 'fee', 'Fee di chiusura');

        const tdP = document.createElement('td');
        tdP.dataset.label = 'RLZD';
        tdP.title = 'P&L realizzato di questa chiusura, fee incluse';
        _scriviPnlChiusura(tdP, (info.chiusure || [])[k], !isOn || !chOn);
        trc.appendChild(tdP);

        const tdDelC = document.createElement('td');
        tdDelC.className = 'td-del';
        tdDelC.dataset.label = 'DEL';
        const btnDelC = document.createElement('button');
        btnDelC.className = 'btn-del'; btnDelC.innerHTML = '🗑';
        btnDelC.title = backLocked ? 'Imposta il toggle su Back per modificare' : 'Elimina chiusura: la quantità torna aperta';
        btnDelC.setAttribute('aria-label', 'Elimina chiusura');
        btnDelC.disabled = backLocked;
        btnDelC.addEventListener('click', () => eliminaChiusura(col, idx, k));
        tdDelC.appendChild(btnDelC);
        trc.appendChild(tdDelC);
        if (c.da) segnaProvenienza(trc, c.da);

        tbody.appendChild(trc);
      });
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
      tdPrezzo.dataset.label = 'Prezzo';
      const media = isBackCol(col) ? prezzoVistaBack(res.mediaPulita, scheda0) : res.mediaPulita;
      tdPrezzo.textContent = isFinite(media) ? formatPrezzo(media) : '—';
      tdPrezzo.title = 'Prezzo medio di carico (identico a quello in testata)';
      trSum.appendChild(tdPrezzo);

      // Fee delle righe ancora aperte (apertura e chiusure parziali)
      let feeSum = 0;
      (scheda0[col] || []).forEach((m, idx) => {
        const r = res.righe[idx];
        if (!r || m.attivo === false || !(r.qAperta > 0)) return;
        feeSum += ((typeof m.feeOpen === 'number') ? m.feeOpen : (m.fee || 0)) + (r.feeClose || 0);
      });
      const tdFee = document.createElement('td');
      tdFee.dataset.label = 'Fee';
      tdFee.textContent = feeSum ? formatEuro(feeSum) : '—';
      tdFee.title = 'Fee delle righe aperte (apertura e chiusure parziali)';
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

    // «+»: aggiunge un movimento; sta sotto l'ultima riga, nella colonna dell'occhio
    const trAdd = document.createElement('tr');
    trAdd.className = 'row-aggiungi';
    const tdAdd = document.createElement('td');
    const btnAdd = document.createElement('button');
    btnAdd.type = 'button';
    btnAdd.className = 'btn-stato btn-add-riga';
    btnAdd.dataset.col = col;
    btnAdd.textContent = '+';
    btnAdd.disabled = backLocked;
    btnAdd.title = backLocked ? 'Imposta il toggle su Back per inserire posizioni sul Back' : 'Aggiungi movimento';
    btnAdd.setAttribute('aria-label', 'Aggiungi movimento');
    btnAdd.addEventListener('click', () => aggiungiMovimentoFutures(col));
    tdAdd.appendChild(btnAdd);
    trAdd.appendChild(tdAdd);
    const tdResto = document.createElement('td');
    tdResto.colSpan = 6;
    trAdd.appendChild(tdResto);
    tbody.appendChild(trAdd);
  }

// [RIMOSSI: renderBlocchiChiusure e aggiornaTitoloChiusure — il riquadro
//  «Chiusure FIFO» sotto la colonna non c'è più. Una chiusura si inserisce con il
//  «+» e il verso contrario (scaricoDaRiga, stessa logica FIFO); il PMC della
//  piattaforma si scrive cliccando la @ in testa alla colonna (modificaPmcTestata).]

// ============================================================
// PMC DELLA PIATTAFORMA — clic sulla @ in testa alla colonna
// ============================================================
// Il valore scritto sostituisce il prezzo medio di carico calcolato della colonna
// (scheda.pmcOverride[col], come faceva il campo «PMC piattaforma»); vuoto = calcolato.
function modificaPmcTestata(col) {
  const scheda = schedaAttiva();
  const strong = el('csPrezzo' + colPag(col));
  if (!scheda || !strong) return;
  const contenitore = strong.parentElement;
  if (contenitore.querySelector('input')) return;            // già in modifica
  if (isBackCol(col) && scheda.toggleBackView === false) return;   // Back in vista Front: bloccato
  const res = calcolaColonna(scheda, col);
  if (!((res.qtaAssolutaCorrente || 0) > 0)) return;          // niente posizione aperta, niente PMC
  const calcolato = calcolaColonna({ ...scheda, pmcOverride: {} }, col).mediaPulita;
  const ovr = parseFloat((scheda.pmcOverride || {})[col]) || 0;

  const inp = document.createElement('input');
  inp.type = 'number'; inp.step = '0.01'; inp.min = '0';
  inp.className = 'in-pmc-testata';
  inp.value = ovr > 0 ? ovr : '';
  inp.placeholder = isFinite(calcolato) ? formatPrezzo(calcolato) : '—';
  inp.setAttribute('lang', 'en-US');
  inp.setAttribute('aria-label', 'PMC piattaforma');
  const nota = document.createElement('div');
  nota.className = 'nota-pmc-testata';
  nota.textContent = 'PMC piattaforma · Invio per confermare · vuoto = calcolato';

  strong.style.display = 'none';
  strong.insertAdjacentElement('afterend', inp);
  contenitore.appendChild(nota);
  contenitore.classList.add('in-modifica');
  inp.focus();
  inp.select();

  let chiuso = false;
  const chiudi = (salva) => {
    if (chiuso) return;
    chiuso = true;
    if (salva) {
      const sch = schedaAttiva();
      if (!sch.pmcOverride || typeof sch.pmcOverride !== 'object') sch.pmcOverride = {};
      const v = parseFloat(inp.value);
      if (v > 0) sch.pmcOverride[col] = v; else delete sch.pmcOverride[col];
    }
    inp.remove(); nota.remove();
    strong.style.display = '';
    contenitore.classList.remove('in-modifica');
    renderMovimenti(col); calcolaTutto();
  };
  inp.addEventListener('keydown', e => {
    if (e.key === 'Enter') { e.preventDefault(); chiudi(true); }
    else if (e.key === 'Escape') { e.preventDefault(); chiudi(false); }
  });
  inp.addEventListener('blur', () => chiudi(true));
}
document.addEventListener('click', e => {
  const sp = e.target.closest && e.target.closest('.cs-prezzo');
  if (!sp || e.target.tagName === 'INPUT') return;
  const strong = sp.querySelector('strong[id^="csPrezzo"]');
  if (strong) modificaPmcTestata(chiaveDaPagina(strong.id.slice('csPrezzo'.length)));  // l'id porta la colonna della pagina
});

// Riga nuova di verso contrario alla posizione aperta: è uno scarico.
// La riga si toglie e la sua quantità, il prezzo e la fee diventano una
// chiusura FIFO sulle aperture (prima le più vecchie), con il suo RLZD.
const _avvisiScarico = new WeakMap();   // riga → ultimo avviso mostrato (niente avvisi ripetuti)
function scaricoDaRiga(col, idx) {
  const scheda = schedaAttiva();
  const movimenti = scheda[col] || [];
  const m = movimenti[idx];
  if (!m || m.attivo === false) return false;
  const q = parseFloat(m.quantita) || 0;
  const px = parseFloat(m.prezzoPulito) || 0;
  if (q <= 0 || px <= 0) return false;
  // Un'apertura che ha già chiusure sotto resta un'apertura
  if (elencoChiusure(m).length) return false;
  // Posizione aperta delle altre righe della colonna
  const netta = calcolaColonna({ ...scheda, [col]: movimenti.filter((_, i) => i !== idx) }, col).qtaNetta || 0;
  const contraria = (netta > 0 && m.direzione === 'SHORT') || (netta < 0 && m.direzione === 'LONG');
  if (!contraria) return false;
  const aperta = Math.abs(netta);
  if (q > aperta + 1e-9) {
    const chiave = q + '|' + aperta;
    if (_avvisiScarico.get(m) !== chiave) {
      _avvisiScarico.set(m, chiave);
      alert('Questa riga chiude ' + q + ', ma la posizione aperta è ' + aperta + '. Correggi la quantità (al massimo ' + aperta + ').');
    }
    return false;
  }
  const fee = (typeof m.feeOpen === 'number') ? m.feeOpen : (parseFloat(m.fee) || 0);
  movimenti.splice(idx, 1);
  chiudiRighe(movimenti, q, px, fee);   // FIFO: prima le aperture più vecchie
  renderMovimenti(col); calcolaTutto();
  return true;
}

// 🗑 su una riga di chiusura: elimina quella chiusura, la quantità torna aperta
function eliminaChiusura(col, idx, k) {
  const m = schedaAttiva()[col][idx];
  if (!m) return;
  const lista = chiusureRiga(m);
  const c = lista[k];
  if (!c) return;
  if (!confirm('Eliminare questa chiusura (' + (parseFloat(c.q) || 0) + ')? La quantità torna aperta.')) return;
  lista.splice(k, 1);
  sincronizzaChiusure(m);
  if (!lista.some(x => !x.off)) delete m.chCosto;
  renderMovimenti(col); calcolaTutto();
}

// 👁 su una riga di chiusura: nasconde (conta come non fatta) o mostra di nuovo
function nascondiChiusura(col, idx, k) {
  const m = schedaAttiva()[col][idx];
  if (!m) return;
  const lista = chiusureRiga(m);
  const c = lista[k];
  if (!c) return;
  if (c.off) {
    // Riattivarla non può portare le chiusure oltre la quantità dell'apertura
    // (nel frattempo un'altra vendita potrebbe aver chiuso la stessa quantità)
    const attive = lista.reduce((sum, x) => (x.off ? sum : sum + (parseFloat(x.q) || 0)), 0);
    const libera = (m.quantita || 0) - attive;
    if ((parseFloat(c.q) || 0) > libera + 1e-9) {
      alert('Non posso riattivare questa chiusura: su questa riga restano aperti ' + Math.max(0, libera) + ', la chiusura ne chiede ' + (parseFloat(c.q) || 0) + '.');
      return;
    }
    delete c.off;
  } else {
    c.off = true;
  }
  sincronizzaChiusure(m);
  renderMovimenti(col); calcolaTutto();
}
