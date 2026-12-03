// futures.js — calcolo colonna futures: prezzo medio e P&L
// Parte di Mastering: l'ordine di caricamento è definito in index.html.

  // Colonne futures: 1a Front = NES, 1a Back = MES, 2a Front = front_2, 2a Back = back_2.
  // La Back (MES, back_2) è valutata a spot + basis; la Front a spot puro.
  const COLONNE_FUT = ['NES', 'front_2', 'MES', 'back_2'];
  function isBackCol(col) { return col === 'MES' || col === 'back_2'; }
  // Risultati di tutte le colonne futures di una scheda, indicizzati per chiave colonna
  function calcolaTutteLeColonne(scheda) {
    const rc = {};
    COLONNE_FUT.forEach(c => { rc[c] = calcolaColonna(scheda, c); });
    return rc;
  }
  // True se almeno una colonna futures ha posizione netta non nulla nel mondo attivo
  function haFuturiNelMondo(rc) {
    return COLONNE_FUT.some(c => colonnaNelMondo(rc[c]) && rc[c] && rc[c].qtaNetta !== 0);
  }

  function risolviMoltiplicatore(scheda, col) {
    const tipo = scheda['tipo' + col];
    return MOLTIPLICATORI[tipo];
  }

  function nuovoMovimentoFutures(direzione) {
    return {
      attivo: true,
      direzione: direzione || 'LONG',
      quantita: 0,
      prezzoPulito: 0,
      direzioneClose: (direzione || 'LONG') === 'LONG' ? 'SHORT' : 'LONG',
      quantitaChiusa: 0,
      prezzoClose: 0,
      feeOpen: 0,
      feeClose: 0
    };
  }

  function direzioneInversa(d) {
    return d === 'LONG' ? 'SHORT' : 'LONG';
  }

  // ============================================================
  // CHIUSURE FIFO (come Interactive Brokers)
  // ============================================================
  // Le chiusure sono a livello di colonna: scheda['chiusure' + col] = [{ qta, prezzo, fee, lotIdx?, costo? }]
  // in ordine cronologico.
  //  - senza lotIdx: la quantità si applica FIFO alle righe aperte più vecchie (ordine dell'array)
  //  - con lotIdx (solo dati legacy): si applica alla sola riga indicata, con costo = prezzo medio di scarico
  // Le chiusure legate a una riga vengono applicate per prime, poi quelle FIFO.
  function chiusureDi(scheda, col) {
    const c = scheda && scheda['chiusure' + col];
    return Array.isArray(c) ? c : [];
  }

  // Ripartisce le chiusure sulle righe: per ogni riga ritorna { q, pnl, pxq, fee }
  // - q: quantità chiusa; pnl: P&L realizzato; pxq: prezzo × quantità (per il prezzo medio di chiusura); fee: fee di chiusura
  function allocaChiusure(scheda, col, movimenti, molt, sporco) {
    const out = movimenti.map(() => ({ q: 0, pnl: 0, pxq: 0, fee: 0 }));
    const rem = movimenti.map(m => (m.attivo === false ? 0 : (m.quantita || 0)));
    const chiusure = chiusureDi(scheda, col);

    const applica = (ev, idx, take) => {
      if (take <= 0) return;
      const m = movimenti[idx];
      const segno = m.direzione === 'LONG' ? 1 : -1;
      const costo = (typeof ev.costo === 'number') ? ev.costo : sporco[idx];
      const prezzo = parseFloat(ev.prezzo) || 0;
      const qEv = parseFloat(ev.qta) || 0;
      const feeEv = parseFloat(ev.fee) || 0;
      const feePezzo = qEv > 0 ? feeEv * take / qEv : 0;
      out[idx].q += take;
      out[idx].pnl += (prezzo - costo) * take * segno * molt - feePezzo;
      out[idx].pxq += prezzo * take;
      out[idx].fee += feePezzo;
      rem[idx] -= take;
    };

    // 1) chiusure legate a una riga (legacy)
    chiusure.forEach(ev => {
      if (ev.lotIdx === undefined || ev.lotIdx === null) return;
      const idx = ev.lotIdx;
      if (idx < 0 || idx >= movimenti.length || rem[idx] <= 0) return;
      applica(ev, idx, Math.min(parseFloat(ev.qta) || 0, rem[idx]));
    });

    // 2) chiusure FIFO: le righe aperte più vecchie per prime
    chiusure.forEach(ev => {
      if (ev.lotIdx !== undefined && ev.lotIdx !== null) return;
      let need = parseFloat(ev.qta) || 0;
      for (let idx = 0; idx < movimenti.length && need > 0; idx++) {
        if (rem[idx] <= 0) continue;
        const take = Math.min(rem[idx], need);
        applica(ev, idx, take);
        need -= take;
      }
    });

    return out;
  }

  // Chiusure legacy (una per riga, col prezzo medio di scarico) → eventi a riga fissa.
  // Usata dalla migrazione: preserva il P&L realizzato dei salvataggi precedenti.
  function chiusureLegacy(movimenti) {
    const eventi = [];
    movimenti.forEach((m, idx) => {
      const qAp = m.quantita || 0;
      const qCh = Math.min(m.quantitaChiusa || 0, qAp);
      if (qCh <= 0) return;
      const ev = {
        lotIdx: idx,
        qta: qCh,
        prezzo: m.prezzoClose || 0,
        fee: 0
      };
      if (m.prezzoMedioChiusura && m.prezzoMedioChiusura.prezzo) ev.costo = m.prezzoMedioChiusura.prezzo;
      eventi.push(ev);
    });
    return eventi;
  }

  function calcolaColonna(scheda, col) {
    const movimenti = scheda[col];
    const tipo = scheda['tipo' + col];

    if (tipo === '-' || !movimenti || movimenti.length === 0) {
      return { righe: [], mediaPulita: NaN, pnlAperto: 0, pnlRealizzato: 0,
        pnlTotale: 0, qtaNetta: 0, qtaAssolutaCorrente: 0, tipo, feeTotali: 0 };
    }

    const molt = risolviMoltiplicatore(scheda, col);
    const spotFront = parseFloat(el('prezzoSpot').value) || 0;
    // Back (MES, back_2): contango/backwardation → valuta al livello Front + basis
    // così il P&L del Back non è distorto dallo spot di Front puro.
    const basis = isBackCol(col) ? (parseFloat(scheda.basis) || 0) : 0;
    const spot = isBackCol(col) ? (spotFront + basis) : spotFront;

    const sporco = prezzoSporcoRighe(movimenti, molt);

    const alloc = allocaChiusure(scheda, col, movimenti, molt, sporco);

    let qtaNetta = 0;
    let sommaPulitaPesata = 0;
    let qtaAssolutaCorrente = 0;
    let pnlRealizzatoTot = 0;
    let feeTotAttive = 0;

    const righe = movimenti.map(m => ({
      tipo: 'vuota', qOriginale: m.quantita || 0, prezzo: m.prezzoPulito || 0,
      direzione: m.direzione, stato: 'APERTA',
      qAperta: 0, qChiusa: 0, mediaIngresso: 0, prezzoCloseMedio: 0, feeClose: 0,
      pnlRealizzato: 0, pnlAperto: 0, pnlTotale: 0
    }));

    movimenti.forEach((m, idx) => {
      if (m.attivo === false) {
        righe[idx].tipo = 'off';
        return;
      }

      const qAp = m.quantita || 0;
      const segno = m.direzione === 'LONG' ? 1 : -1;
      const a = alloc[idx];
      const qCh = Math.min(a.q, qAp);

      // Compatibilità: se esiste ancora il vecchio campo unico "fee", lo tratta come feeOpen
      const feeOpen = (typeof m.feeOpen === 'number') ? m.feeOpen
        : ((typeof m.fee === 'number') ? m.fee : 0);
      feeTotAttive += feeOpen + a.fee;

      if (qAp === 0) return;

      const residuo = qAp - qCh;
      const prezzoCaricoSporco = sporco[idx];
      const pnlRea = qCh > 0 ? a.pnl : 0;
      if (qCh > 0 && !scheda.soloAperte) pnlRealizzatoTot += pnlRea;

      righe[idx].qChiusa = qCh;
      righe[idx].pnlRealizzato = pnlRea;
      righe[idx].mediaIngresso = prezzoCaricoSporco;
      righe[idx].prezzoCloseMedio = qCh > 0 ? a.pxq / a.q : 0;
      righe[idx].feeClose = a.fee;
      righe[idx].stato = qCh > 0 ? 'CHIUSA' : 'APERTA';

      if (residuo > 0) {
        righe[idx].tipo = qCh > 0 ? 'mista' : 'apertura';
        righe[idx].qAperta = residuo;

        // Media ponderata sul prezzo sporco delle quantità ancora aperte
        sommaPulitaPesata += prezzoCaricoSporco * residuo;

        qtaAssolutaCorrente += residuo;
        qtaNetta += segno * residuo;
      } else {
        righe[idx].tipo = 'chiusura';
      }
    });

    const segnoAperto = Math.sign(qtaNetta) || 1;

    // Calcolo media ponderata (sporca di fee)
    const mediaAperta = qtaAssolutaCorrente > 0
      ? sommaPulitaPesata / qtaAssolutaCorrente : 0;

    // P&L aperto sulle quantità non chiuse
    let pnlApertoTot = 0;
    if (qtaAssolutaCorrente > 0 && spot > 0 && isFinite(mediaAperta)) {
      pnlApertoTot = (spot - mediaAperta) * qtaAssolutaCorrente * segnoAperto * molt;
    }

    righe.forEach(r => {
      r.pnlAperto = 0;
      r.pnlTotale = r.pnlRealizzato;
    });

    const mediaPulita = qtaAssolutaCorrente > 0
      ? sommaPulitaPesata / qtaAssolutaCorrente : NaN;

    const pnlTotale = pnlApertoTot + pnlRealizzatoTot;

    return {
      righe, mediaPulita, pnlAperto: pnlApertoTot, pnlRealizzato: pnlRealizzatoTot,
      pnlTotale, qtaNetta, qtaAssolutaCorrente, tipo, feeTotali: feeTotAttive
    };
  }

// Prezzo "sporco" di carico di ogni riga: prezzo + fee di apertura capitalizzata
function prezzoSporcoRighe(movimenti, molt) {
  return movimenti.map(m => {
    const qAp = m.quantita || 0;
    if (!qAp) return 0;
    const segno = m.direzione === 'LONG' ? 1 : -1;
    const feeOpen = (typeof m.feeOpen === 'number') ? m.feeOpen
      : ((typeof m.fee === 'number') ? m.fee : 0);
    return (m.prezzoPulito || 0) + (feeOpen / (qAp * molt)) * segno;
  });
}
