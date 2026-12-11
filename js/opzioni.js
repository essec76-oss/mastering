// opzioni.js — P&L opzioni: valore nominale, singola riga, totale
// Parte di Mastering (già app.js): l ordine di caricamento è definito in index.html.

  // ============================================================
  // OPZIONI
  // ============================================================
  // P&L di una singola opzione:
  // - disattivata → 0
  // - CHIUSA → 0 (il realizzato va annotato nel box Cash in alto)
  // - APERTA → mark-to-market: (teorico − premio) × side × qta × molt
  //   Se premio vuoto/0: usa il TEORICO CORRENTE come prezzo di carico
  //   (P&L now = 0 → coerente con "opzione non ancora caricata a prezzo fisso")
  // Spot della singola opzione: Front per FRONT, S back (Front + Basis) per BACK
  function spotOpzione(opz) {
    const spotFront = parseFloat(el('prezzoSpot').value) || 0;
    const basis = parseFloat(el('basisInput').value) || 0;
    return opz.lato === 'BACK' ? spotFront + basis : spotFront;
  }

  // Unica regola sulle scadenze: un'opzione Back non può avere meno DTE di una
  // Front (stessa data ammessa). Confronta la riga idx, con la scadenza indicata,
  // con le righe del lato opposto che entrano nei conteggi.
  // Restituisce il messaggio di errore, oppure null.
  function erroreOrdineScadenze(opzioni, idx, scadenzaIso) {
    if (!scadenzaIso) return null;
    const back = opzioni[idx].lato === 'BACK';
    const altre = opzioni
      .filter((o, i) => i !== idx && o.attivo !== false && o.stato !== 'CHIUSA' &&
        o.scadenza && (o.lato === 'BACK') !== back)
      .map(o => o.scadenza)
      .sort(); // date ISO: l'ordine alfabetico è quello cronologico
    const limite = back ? altre[altre.length - 1] : altre[0];
    if (!limite || (back ? scadenzaIso >= limite : scadenzaIso <= limite)) return null;
    const it = iso => iso.split('-').reverse().join('/');
    return back
      ? `Errore: l'opzione Back (${it(scadenzaIso)}) non può scadere prima dell'opzione Front (${it(limite)}).`
      : `Errore: l'opzione Front (${it(scadenzaIso)}) non può scadere dopo l'opzione Back (${it(limite)}).`;
  }

  function calcolaPnlOpzione(opz) {
    if (opz.attivo === false) return 0;
    if (opz.stato === 'CHIUSA') return 0;
    const basis = parseFloat(schedaAttiva().basis) || 0;
    return pnlOpzioneAt(spotOpzione(opz), opz, 'now', null, basis);
  }

  // P&L di un'opzione su una scheda arbitraria.
  // Riceve lo spot FRONT (unità Front) e applica il basis della scheda
  // per le opzioni Back. Passa firstExp e basis a pnlOpzioneAt:
  // - firstExp serve per il calendar (mode='expiry')
  // - basis serve per premioCarico (opzioni Back con premio vuoto)
  function pnlOpzioneSuScheda(scheda, opz, spotFront, mode, firstExp) {
    if (!opz || opz.attivo === false || opz.stato === 'CHIUSA') return 0;
    const basis = parseFloat(scheda && scheda.basis) || 0;
    const spot = (opz.lato === 'BACK') ? spotFront + basis : spotFront;
    return pnlOpzioneAt(spot, opz, mode || 'now', firstExp, basis);
  }

  // [RIMOSSA: calcolaPnlOpzioniTotale — codice morto, mai chiamata.
  //  La logica equivalente è inline in pnlCombinatoAt (grafico.js) e in
  //  aggiornaPnlOpzioni (render-opzioni.js).]
