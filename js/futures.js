// futures.js — calcolo colonna futures: prezzo medio e P&L
// Parte di Mastering: l'ordine di caricamento è definito in index.html.

  // Colonne futures: ogni modalità ha le sue chiavi interne (scheda[chiave]).
  //   Futures indici : front, front_2, back, back_2
  //   VIX            : front, back
  //   SPX            : nessuna, ci sono solo le opzioni
  //   Azioni         : azioni
  //   Commodities    : commodities_front, commodities_back
  // Ogni chiave porta le sue proprietà nella scheda: tipo<chiave>, comprimiChiuse<chiave>,
  // comprimiAperte<chiave>, colonneVisibili[chiave], pmcOverride[chiave].
  // (NES, MES, ES, X e i ticker delle commodities sono invece nomi di STRUMENTO, non di colonna.)
  const COLONNE_MODALITA = {
    'futures-indici': ['front', 'front_2', 'back', 'back_2'],
    'futures-vix': ['front', 'back'],
    'opzioni-spx': [],
    'azioni': ['azioni'],
    'futures-commodities': ['commodities_front', 'commodities_back']
  };
  // Tutte le chiavi: i calcoli le scorrono tutte (una colonna senza righe vale zero), così una
  // scheda di qualunque modalità si calcola anche quando la pagina è su un'altra (anteprime, target).
  const COLONNE_FUT = ['front', 'front_2', 'back', 'back_2', 'azioni', 'commodities_front', 'commodities_back'];
  // Colonna della pagina (suffisso degli id degli elementi) in cui si vede ogni chiave
  const COLONNA_PAGINA = {
    front: 'front', front_2: 'front_2', back: 'back', back_2: 'back_2',
    azioni: 'front', commodities_front: 'front', commodities_back: 'back'
  };
  // Ruolo di ogni chiave: F = Front, F2 = seconda Front, B = Back, B2 = seconda Back
  const RUOLO_COLONNA = {
    front: 'F', azioni: 'F', commodities_front: 'F', front_2: 'F2',
    back: 'B', commodities_back: 'B', back_2: 'B2'
  };
  function colPag(col) { return COLONNA_PAGINA[col] || col; }
  function colonneModalita(mod) { return COLONNE_MODALITA[mod] || COLONNE_MODALITA['futures-indici']; }
  // Chiavi delle colonne mostrate nella pagina (modalità attiva; senza asset scelto: quelle dei futures su indici)
  function colonneVista() { return colonneModalita(stato.modalita); }
  // Chiave interna della colonna della pagina `slot` ('front', 'front_2', 'back', 'back_2') nella modalità attiva
  function chiaveDaPagina(slot, mod) {
    const m = (mod === undefined) ? stato.modalita : mod;
    return colonneModalita(m).find(c => colPag(c) === slot) || slot;
  }
  // La Back (back, back_2, commodities_back) è valutata a spot + basis; la Front a spot puro.
  function isBackCol(col) { return col === 'back' || col === 'back_2' || col === 'commodities_back'; }

  // Dove vanno le righe di ogni colonna quando una scheda passa a una modalità.
  // Stesso ruolo → la colonna cambia solo nome (Front→Front, Back→Back); le colonne 2
  // non hanno una colonna omonima fuori dai futures su indici: le loro righe si uniscono alla Front/Back.
  const DESTINAZIONE_COLONNE = {
    'futures-indici': { front: 'front', front_2: 'front_2', back: 'back', back_2: 'back_2',
      azioni: 'front', commodities_front: 'front', commodities_back: 'back' },
    'futures-vix': { front: 'front', front_2: 'front', back: 'back', back_2: 'back',
      azioni: 'front', commodities_front: 'front', commodities_back: 'back' },
    'azioni': { front: 'azioni', front_2: 'azioni', back: 'azioni', back_2: 'azioni',
      azioni: 'azioni', commodities_front: 'azioni', commodities_back: 'azioni' },
    'futures-commodities': { front: 'commodities_front', front_2: 'commodities_front',
      back: 'commodities_back', back_2: 'commodities_back',
      azioni: 'commodities_front', commodities_front: 'commodities_front', commodities_back: 'commodities_back' }
  };
  // CAMBIO + chiave della compressione: la scelta è stata fatta proprio in quella scheda (impostaCompressione, schede.js)
  const CAMBIO = 'cambio_';
  const PREFISSI_COLONNA = ['tipo', 'comprimiChiuse', 'comprimiAperte', CAMBIO + 'comprimiChiuse', CAMBIO + 'comprimiAperte'];
  // Porta le colonne di una scheda sulle chiavi della modalità `mod` (righe, tipo, compressioni,
  // visibilità, PMC) e crea quelle mancanti. Con più righe unite il PMC da piattaforma si azzera.
  function portaSchedaInModalita(s, mod) {
    const dest = DESTINAZIONE_COLONNE[mod];
    if (!s || !dest) return;
    ['front', 'azioni', 'commodities_front', 'front_2', 'back', 'commodities_back', 'back_2'].forEach(src => {
      const d = dest[src];
      if (!d || d === src) return;
      const righe = Array.isArray(s[src]) ? s[src] : [];
      if (!Array.isArray(s[d])) s[d] = [];
      if (RUOLO_COLONNA[src] === RUOLO_COLONNA[d]) {
        // Stesso ruolo: la colonna cambia solo nome e porta con sé le sue proprietà
        s[d] = s[d].concat(righe);
        PREFISSI_COLONNA.forEach(p => { if (s[p + src] !== undefined) s[p + d] = s[p + src]; });
        if (s.colonneVisibili && typeof s.colonneVisibili[src] === 'boolean') s.colonneVisibili[d] = s.colonneVisibili[src];
        if (s.pmcOverride && s.pmcOverride[src] !== undefined) s.pmcOverride[d] = s.pmcOverride[src];
      } else if (righe.length) {
        s[d] = s[d].concat(righe);
        if (s.pmcOverride) delete s.pmcOverride[d];
      }
      delete s[src];
      PREFISSI_COLONNA.forEach(p => { delete s[p + src]; });
      if (s.colonneVisibili) delete s.colonneVisibili[src];
      if (s.pmcOverride) delete s.pmcOverride[src];
    });
    colonneModalita(mod).forEach(c => {
      if (!Array.isArray(s[c])) s[c] = [];
      if (s['tipo' + c] === undefined) s['tipo' + c] = '-';
    });
  }
  // Tipo (strumento) della prima colonna della scheda, qualunque sia la modalità o il formato
  // di salvataggio (le chiavi NES/MES sono quelle dei salvataggi precedenti)
  function tipoColonnaPrincipale(s) {
    s = s || {};
    return s.tipofront || s.tipoazioni || s.tipocommodities_front || s.tipoNES
      || s.tipoback || s.tipocommodities_back || s.tipoMES || '';
  }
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

  // ============================================================
  // CHIUSURE FIFO (come Interactive Brokers)
  // ============================================================
  // Le chiusure sono memorizzate SULLE RIGHE (non in un elenco separato):
  //  m.chQta   = quantità chiusa della riga
  //  m.chPxQ   = somma di prezzo × quantità delle chiusure (per il prezzo medio di chiusura)
  //  m.chFee   = fee di chiusura totali della riga
  //  m.chCosto = (solo dati legacy) prezzo di carico usato per il P&L al posto di quello sporco
  // Il blocco «Chiusure FIFO» inserisce una chiusura: la quantità va alle righe aperte più vecchie.
  //
  // Dettaglio delle chiusure (restyling essenziale): m.chiusure = [{ q, px, fee, off }],
  // una voce per chiusura, mostrata come riga contraria sotto l'apertura.
  // off = chiusura nascosta con l'occhio: conta come non fatta (la quantità torna
  // aperta e il suo P&L esce dai totali), ma resta nell'elenco per riattivarla.
  // I totali chQta/chPxQ/chFee restano la base di tutti i calcoli: l'elenco li
  // dettaglia. Se manca o non torna con i totali (salvataggi precedenti, modifiche
  // fatte con versioni vecchie) vale una sola chiusura al prezzo medio.
  function elencoChiusure(m) {
    const q = parseFloat(m && m.chQta) || 0;
    const pxq = parseFloat(m && m.chPxQ) || 0;
    const fee = parseFloat(m && m.chFee) || 0;
    const lista = (m && Array.isArray(m.chiusure)) ? m.chiusure : [];
    let sq = 0, spxq = 0, sfee = 0;
    lista.forEach(c => {
      if (c.off) return;
      const cq = parseFloat(c.q) || 0;
      sq += cq;
      spxq += (parseFloat(c.px) || 0) * cq;
      sfee += parseFloat(c.fee) || 0;
    });
    const uguale = (a, b) => Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(b));
    if (lista.length && uguale(sq, q) && uguale(spxq, pxq) && uguale(sfee, fee)) return lista;
    return q > 0 ? [{ q: q, px: pxq / q, fee: fee }] : [];
  }
  // Come elencoChiusure, ma fissa l'elenco sulla riga (per modificarlo)
  function chiusureRiga(m) {
    m.chiusure = elencoChiusure(m);
    return m.chiusure;
  }
  // Riporta nei totali della riga (chQta/chPxQ/chFee) le chiusure dell'elenco
  function sincronizzaChiusure(m) {
    let q = 0, pxq = 0, fee = 0;
    (Array.isArray(m.chiusure) ? m.chiusure : []).forEach(c => {
      if (c.off) return;   // chiusura nascosta: non conta
      const cq = parseFloat(c.q) || 0;
      q += cq;
      pxq += (parseFloat(c.px) || 0) * cq;
      fee += parseFloat(c.fee) || 0;
    });
    m.chQta = q;
    m.chPxQ = pxq;
    m.chFee = fee;
  }

  function chiudiRighe(movimenti, qta, prezzo, fee, lotIdx) {
    const qEv = parseFloat(qta) || 0;
    if (!(qEv > 0)) return 0;
    const px = parseFloat(prezzo) || 0;
    const fe = parseFloat(fee) || 0;
    let need = qEv;
    const ordine = (lotIdx !== undefined && lotIdx !== null)
      ? [lotIdx] : movimenti.map((_, i) => i);
    ordine.forEach(idx => {
      if (need <= 0) return;
      const m = movimenti[idx];
      if (!m || m.attivo === false) return;
      const qAp = m.quantita || 0;
      const aperta = qAp - Math.min(parseFloat(m.chQta) || 0, qAp);
      if (aperta <= 0) return;
      const take = Math.min(aperta, need);
      // Nuovo elenco (non si modifica quello esistente: l'anteprima lavora su copie)
      m.chiusure = elencoChiusure(m).concat([{ q: take, px: px, fee: fe * take / qEv }]);
      sincronizzaChiusure(m);
      need -= take;
    });
    return qEv - need;
  }

  // [RIMOSSA: azzeraChiusuraRiga — usata solo dal vecchio «Riapri» ↺; ora ogni
  //  chiusura si elimina dalla sua riga (render-futures.js).]

  // Ripartisce le chiusure delle righe: per ogni riga ritorna { q, pnl, pxq, fee }
  // - q: quantità chiusa; pnl: P&L realizzato; pxq: prezzo × quantità; fee: fee di chiusura
  function allocaChiusure(scheda, col, movimenti, molt, sporco) {
    return movimenti.map((m, idx) => {
      const out = { q: 0, pnl: 0, pxq: 0, fee: 0 };
      if (m.attivo === false) return out;
      const qAp = m.quantita || 0;
      const chQta = parseFloat(m.chQta) || 0;
      const q = Math.min(chQta, qAp);
      if (q <= 0) return out;
      const segno = m.direzione === 'LONG' ? 1 : -1;
      const costo = (typeof m.chCosto === 'number') ? m.chCosto : sporco[idx];
      // Quantità della riga ridotta sotto la quantità chiusa (riga modificata a mano):
      // prezzo × quantità e fee di chiusura si riproporzionano sulla quantità rimasta,
      // così il prezzo medio di chiusura resta quello registrato
      const quota = chQta > q ? q / chQta : 1;
      const pxq = (parseFloat(m.chPxQ) || 0) * quota;
      const fee = (parseFloat(m.chFee) || 0) * quota;
      out.q = q;
      out.pxq = pxq;
      out.fee = fee;
      out.pnl = (pxq - costo * q) * segno * molt - fee;
      // P&L di ogni singola chiusura (stessa formula, stessa riproporzione): la somma
      // delle voci è il P&L realizzato della riga
      out.dettaglio = elencoChiusure(m).map(c => {
        if (c.off) return { q: parseFloat(c.q) || 0, px: parseFloat(c.px) || 0, fee: parseFloat(c.fee) || 0, pnl: NaN, off: true };
        const cq = (parseFloat(c.q) || 0) * quota;
        const cpx = parseFloat(c.px) || 0;
        const cfee = (parseFloat(c.fee) || 0) * quota;
        return { q: cq, px: cpx, fee: cfee, pnl: (cpx - costo) * cq * segno * molt - cfee };
      });
      return out;
    });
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
    // Back (back, back_2, commodities_back): contango/backwardation → valuta al livello Front + basis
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
    // Quantità ancora aperte, riga per riga, col verso e il prezzo di carico di ciascuna
    // (servono al P&L aperto quando nella stessa colonna ci sono righe LONG e SHORT)
    const aperte = [];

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
      righe[idx].feeOpen = feeOpen;
      righe[idx].chiusure = a.dettaglio || [];
      righe[idx].stato = qCh > 0 ? 'CHIUSA' : 'APERTA';

      if (residuo > 0) {
        righe[idx].tipo = qCh > 0 ? 'mista' : 'apertura';
        righe[idx].qAperta = residuo;

        // Media ponderata sul prezzo sporco delle quantità ancora aperte
        sommaPulitaPesata += prezzoCaricoSporco * residuo;
        aperte.push({ segno: segno, q: residuo, px: prezzoCaricoSporco });

        qtaAssolutaCorrente += residuo;
        qtaNetta += segno * residuo;
      } else {
        righe[idx].tipo = 'chiusura';
      }
    });

    const segnoAperto = Math.sign(qtaNetta) || 1;

    // Calcolo media ponderata (sporca di fee)
    // PMC da piattaforma (campo nel blocco Chiusure FIFO): se compilato sostituisce il prezzo medio della colonna
    const pmcOvr = parseFloat(scheda.pmcOverride && scheda.pmcOverride[col]) || 0;
    const usaPmc = pmcOvr > 0 && qtaAssolutaCorrente > 0;

    const mediaAperta = usaPmc ? pmcOvr : (qtaAssolutaCorrente > 0
      ? sommaPulitaPesata / qtaAssolutaCorrente : 0);

    // P&L aperto sulle quantità non chiuse
    // Ogni riga aperta con il suo verso: con LONG e SHORT insieme nella colonna il P&L è
    // la somma dei due, non «posizione netta × prezzo medio». Se è compilato il PMC da
    // piattaforma vale invece quello (la piattaforma lo dà sulla posizione netta).
    let pnlApertoTot = 0;
    if (qtaAssolutaCorrente > 0 && spot > 0) {
      if (usaPmc) {
        if (isFinite(mediaAperta)) pnlApertoTot = (spot - mediaAperta) * qtaAssolutaCorrente * segnoAperto * molt;
      } else {
        aperte.forEach(r => { pnlApertoTot += (spot - r.px) * r.q * r.segno * molt; });
      }
    }

    righe.forEach(r => {
      r.pnlAperto = 0;
      r.pnlTotale = r.pnlRealizzato;
    });

    const mediaPulita = usaPmc ? pmcOvr : (qtaAssolutaCorrente > 0
      ? sommaPulitaPesata / qtaAssolutaCorrente : NaN);

    const pnlTotale = pnlApertoTot + pnlRealizzatoTot;

    return {
      righe, mediaPulita, pnlAperto: pnlApertoTot, pnlRealizzato: pnlRealizzatoTot,
      pnlTotale, qtaNetta, qtaAssolutaCorrente, tipo, feeTotali: feeTotAttive,
      aperte: usaPmc ? null : aperte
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
