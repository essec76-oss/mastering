// schede.js — schede multi-scenario: Matrice e comparazioni
// Parte di Mastering (già app.js): l ordine di caricamento è definito in index.html.

// ============================================================
// SCHEDE: MATRICE + COMPARAZIONI
// ============================================================
function renderTabs() {
  const wrap = el('schedeTabs');
  if (!wrap) return;
  // «Crea comparazione» vive nella riga delle schede: si conserva lo stesso
  // pulsante (con il suo evento) e si rimette in fondo, a destra dell'ultima scheda
  const btnComp = el('btnCreaComp');
  wrap.innerHTML = '';
  stato.schede.forEach((s, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'scheda-tab' + (i === stato.attiva ? ' active' : '');
    b.title = i === 0
      ? 'Scheda principale Matrice — non rimovibile'
      : 'Scheda comparazione: modifica la strategia e confrontala sul grafico con la scheda precedente';
    const nome = document.createElement('span');
    nome.textContent = s.nome;
    b.appendChild(nome);
    if (i > 0) {
      const x = document.createElement('span');
      x.className = 'tab-close';
      x.textContent = '×';
      x.title = 'Rimuovi "' + s.nome + '"';
      x.addEventListener('click', ev => {
        ev.stopPropagation();
        if (!confirm(`Rimuovere la scheda "${s.nome}"?\n\nTutte le sue righe (futures e opzioni) verranno eliminate.`)) return;
        rimuoviScheda(i);
      });
      b.appendChild(x);
    }
    b.addEventListener('click', () => selezionaScheda(i));
    wrap.appendChild(b);
  });
  if (btnComp) wrap.appendChild(btnComp);
  aggiornaPulsanteComparazione();
  if (typeof window.aggiornaTestaVista === 'function') window.aggiornaTestaVista(); // telefono (viste.js)
}

// La comparazione si crea solo dall'ultima scheda (Matrice se è l'unica).
// Su una scheda non ultima il pulsante «Crea comparazione» è spento.
// Si usa aria-disabled (non l'attributo disabled) così il tooltip si vede sempre.
function eUltimaScheda() {
  return !!stato && Array.isArray(stato.schede) && stato.attiva === stato.schede.length - 1;
}
function aggiornaPulsanteComparazione() {
  const btn = el('btnCreaComp');
  if (!btn) return;
  const ok = eUltimaScheda();
  btn.classList.toggle('comp-bloccata', !ok);
  btn.setAttribute('aria-disabled', ok ? 'false' : 'true');
  const ultima = stato.schede[stato.schede.length - 1];
  btn.title = ok
    ? 'Clona l\'ultima scheda in una nuova comparazione: modificala e confrontala sul grafico con la scheda precedente'
    : 'Le comparazioni si creano solo dall\'ultima scheda: vai su «' + (ultima ? ultima.nome : 'ultima scheda') + '» per crearne una nuova';
}

function selezionaScheda(i) {
  if (i < 0 || i >= stato.schede.length || i === stato.attiva) return;

  document.body.classList.add('scheda-switching');

  setTimeout(() => {
    stato.attiva = i;
    renderTabs();
    renderScheda();

    requestAnimationFrame(() => {
      document.body.classList.remove('scheda-switching');
    });
  }, 130);
}

// Riporta la pagina sui dati della scheda attiva (valori solo della scheda)
function renderScheda() {
  const scheda = schedaAttiva();
  document.body.classList.toggle('scheda-comp', stato.attiva > 0);

  // Apertura di una comparazione (cambio scheda, nuova comparazione, strategia
  // richiamata): le curve della scheda precedente partono spente; si riaccendono
  // a mano (P&L a scadenza / Now o clic su «Precedente»). Prima del ricalcolo,
  // così il grafico si disegna già senza.
  if (stato.attiva > 0) {
    ['showExpiryPrecedente', 'showNowPrecedente'].forEach(id => { if (el(id)) el(id).checked = false; });
    if (typeof window.aggiornaEtichetteVisioni === 'function') window.aggiornaEtichetteVisioni();
  }

  // Basis e Vol ATM back della scheda PRIMA del ricalcolo: altrimenti calcolaTutto
  // usa i valori della scheda di prima finché non si tocca qualcosa
  aggiornaHeaderBack(scheda);

  if (typeof applicaModalita === 'function') {
    applicaModalita(stato.modalita || '');
  } else {
    el('tipofront').value = scheda['tipo' + chiaveDaPagina('front')] || 'NES';
    el('tipoback').value = scheda['tipo' + chiaveDaPagina('back')] || 'MES';
    if (el('strumentoOpzioni')) el('strumentoOpzioni').value = scheda.strumentoOpzioni || 'MES';
    colonneVista().forEach(c => renderMovimenti(c));
    renderOpzioni();
    calcolaTutto();
  }

  // Aggiorna l'header (basis, volAtmBack) appena prima dei render finali
  aggiornaHeaderBack(scheda);
  
  // Riallinea il toggle Front/Back della scheda attiva
  if (typeof syncFrontBackUI === 'function') syncFrontBackUI();
  // Scenario: ogni scheda ha il suo (pulsante e menu seguono la scheda attiva)
  if (typeof window.aggiornaScenarioScheda === 'function') window.aggiornaScenarioScheda();
}

// Clona la scheda attuale in una nuova "Comparazione N".
// La nuova scheda diventa attiva; il grafico la confronterà con quella precedente.
// Data analisi iniziale: presa dalla Matrice (immutabile).
// Data analisi attuale: parte da oggi (la Matrice resta ferma alla data iniziale),
// poi indipendente e modificabile.
// Premio vuoto o zero nella comparazione: prende il prezzo teorico attuale
// della scheda di partenza (stessa funzione della colonna PREZZO ATT.).
// Azioni con opzioni scadute nel frattempo: prima di creare la scheda si chiede se
// sono state assegnate o sono scadute senza valore (assegnazione.js).
function creaComparazione() {
  // Blocco di sicurezza: si copia solo dall'ultima scheda
  // (evita anche il doppio clic durante il cambio scheda)
  if (!eUltimaScheda()) {
    aggiornaPulsanteComparazione();
    return;
  }
  const origine = schedaAttiva();

  const prezziTeorici = (origine.opzioni || []).map(o => {
    const g = calcolaGrecheOpzione(o);
    return (g && isFinite(g.price)) ? g.price : null;
  });

  const clone = JSON.parse(JSON.stringify(origine));
  delete clone.popUltima;
  delete clone.vixOggi;     // VIX e future valgono per il giorno della scheda di partenza
  delete clone.vixFuturo;
  Object.keys(clone).forEach(k => { if (k.startsWith(CAMBIO)) delete clone[k]; }); // segue la precedente
  clone.nome = 'Comparazione ' + stato.schede.length;

  // Usa la funzione unificata da calcola-tutto.js (senza argomento)
  const iniziale = dataAnalisiInizialeMatrice();
  if (iniziale) {
    clone.par = { ...(clone.par || {}), dataAnalisiIniziale: iniziale };
  }
  // Cash: fa parte integrante della strategia, quindi la comparazione eredita
  // il cash della scheda di partenza (quello attualmente nel campo Cash).
  // Da qui in poi ogni scheda ha il proprio cash, modificabile in modo indipendente.
  const cashOrigine = (typeof stato.cash === 'number')
    ? stato.cash
    : (parseFloat(clone.par && clone.par.cash) || 0);
  clone.par = { ...(clone.par || {}), cash: String(cashOrigine) };
  // La comparazione è la vista che scorre nel tempo: data analisi attuale = oggi
  clone.par.dataAnalisi = dataOggiIso();
  delete clone.par.oraAnalisiIniziale; // l'ora congelata (0DTE) è solo della Matrice

  const stimati = []; // opzioni senza premio inserito
  (clone.opzioni || []).forEach((o, i) => {
    if (o.esito) return; // scadenza già registrata: il premio è nel Cash
    const vuoto = o.premio === '' || o.premio === null || o.premio === undefined || Number(o.premio) === 0;
    const prezzo = prezziTeorici[i];
    if (vuoto && prezzo !== null) { o.premio = Number(prezzo.toFixed(2)); stimati.push(o); }
  });

  const aggiungi = () => {
    stato.schede.push(clone);

    document.body.classList.add('scheda-switching');

    setTimeout(() => {
      stato.attiva = stato.schede.length - 1;
      renderTabs();
      renderScheda();
      mostraStatus('✓ ' + clone.nome + ' creata');

      requestAnimationFrame(() => {
        document.body.classList.remove('scheda-switching');
      });
    }, 130);
  };

  // Opzioni su azioni scadute nel frattempo: prima si chiede com'è finita (assegnazione.js)
  if (scadenzeDaRegistrare(clone).length) {
    chiediScadenze(clone, { spotDel: (origine.par && origine.par.dataAnalisi) || '', stimati }).then(aggiungi);
  } else {
    aggiungi();
  }
}

// Compressione delle righe (opzioni chiuse, futures/azioni chiuse e aperte): ogni scheda segue la
// precedente. La scelta fatta nella scheda attiva passa a quelle dopo e si ferma alla prima che
// ha un cambio suo; da lì in avanti vale quello. In ogni scheda c'è sempre il valore da mostrare.
function impostaCompressione(chiave, valore) {
  const schede = stato.schede, i = stato.attiva, segno = CAMBIO + chiave;
  const vale = j => !!schede[j][chiave];
  let fine = i + 1;
  while (fine < schede.length && !schede[fine][segno] && vale(fine) === vale(fine - 1)) fine++;
  // Già diversa dalla precedente (salvataggi di prima, o comparazione in mezzo rimossa): è un cambio
  if (fine < schede.length) schede[fine][segno] = true;
  for (let j = i; j < fine; j++) schede[j][chiave] = valore;
  // Tornata uguale alla precedente non è più un cambio: riprende a seguirla
  if (i > 0 && valore !== vale(i - 1)) schede[i][segno] = true;
  else delete schede[i][segno];
}

// Le comparazioni si rimuovono, la Matrice mai.
// Dopo la rimozione, rinumera le comparazioni rimaste in base alla
// nuova posizione (indicizzazione posizionale: Comparazione 1, 2, 3…).
function rimuoviScheda(i) {
  if (i <= 0) return;
  stato.schede.splice(i, 1);
  if (stato.attiva >= i) stato.attiva = Math.max(0, stato.attiva - 1);
  _rinominaComparazioni();
  renderTabs();
  renderScheda();
}

// Rinomina tutte le schede > 0 in "Comparazione N" dove N è l'indice.
function _rinominaComparazioni() {
  for (let i = 1; i < stato.schede.length; i++) {
    stato.schede[i].nome = 'Comparazione ' + i;
  }
}

// Scheda di riferimento per la comparazione: la precedente nella lista.
// null quando la scheda attiva è la Matrice (indice 0).
function schedaPrecedente() {
  if (!stato || !Array.isArray(stato.schede)) return null;
  if (stato.attiva <= 0) return null;
  return stato.schede[stato.attiva - 1] || null;
}

// Legenda del grafico: solo 2 voci (corrente azzurro / precedente ambra).
// Sulla Matrice: solo la corrente.
function aggiornaLegendaGrafico() {
  const wrap = el('legendSchede');
  if (!wrap) return;
  const corrente = schedaAttiva();
  const precedente = schedaPrecedente();
  const voci = [];
  voci.push(`<span><i style="background:${COLORE_CORRENTE};"></i> ${corrente ? corrente.nome : 'Corrente'} (corrente — linea continua)</span>`);
  if (precedente) {
    voci.push(`<span><i style="background:${COLORE_PRECEDENTE};height:0;border-top:2px dashed ${COLORE_PRECEDENTE};width:18px;"></i> ${precedente.nome} (precedente — tratteggiata)</span>`);
  }
  wrap.innerHTML = voci.join('');
}
