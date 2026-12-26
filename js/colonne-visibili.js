// colonne-visibili.js — pulsante «Colonne n/m ▾»: scelta di quali colonne
// futures mostrare (Front, Front 2, Back, Back 2). Solo visualizzazione:
// i calcoli includono sempre tutte le righe.
// Regole:
// - Futures indici: 4 colonne; VIX e commodities: solo Front e Back; Azioni: la sola colonna
//   «Azioni»; SPX: nessuna, e il pulsante non c'è.
// - Struttura nuova (avvio o Reset): tutte le colonne chiuse (0/n), si aprono da qui.
// - Una colonna con righe (aperte o chiuse) è bloccata 🔒 e non si nasconde:
//   il suo P&L entra nei totali. Per toglierla: P&L in cash e righe cancellate.
// - Il Back è bloccato anche se ci sono opzioni Back o righe nel Back 2,
//   perché nel suo header c'è il basis.
// - Sequenza: Front 2 si apre solo con Front visibile, Back 2 solo con Back;
//   Front e Back non si nascondono mentre Front 2 / Back 2 sono visibili.
// - Avviso se ci sono opzioni aperte e manca la Vol ATM del loro lato (Front o Back).
// - La scelta è salvata nella scheda (scheda.colonneVisibili); le comparazioni
//   la ereditano dalla scheda di partenza.
(function () {
  // Nome mostrato di ogni colonna (le chiavi interne sono in futures.js)
  const NOME = {
    front: 'Front', front_2: 'Front 2', back: 'Back', back_2: 'Back 2',
    azioni: 'Azioni', commodities_front: 'Front', commodities_back: 'Back'
  };
  const SLOT_PAGINA = ['front', 'front_2', 'back', 'back_2'];
  const nomeDi = c => NOME[c] || c;

  // Colonne della modalità attiva (nessun asset scelto: nessuna)
  function disponibili() {
    return stato.modalita ? colonneModalita(stato.modalita).slice() : [];
  }

  function righe(s, col) { return (s && Array.isArray(s[col])) ? s[col].length : 0; }

  const SECONDA = { front: 'front_2', back: 'back_2' };   // colonna «2» di ciascuna
  const PRIMA = { front_2: 'front', back_2: 'back' };     // prerequisito di ciascuna «2»

  // La colonna «2» è visibile (righe oppure accesa e disponibile)?
  function secondaVisibile(s, col2) {
    if (righe(s, col2) > 0) return true;
    return disponibili().includes(col2) && !!mappa(s)[col2];
  }

  // Motivo del blocco (stringa) oppure null se la colonna si può nascondere
  function motivoBlocco(s, col) {
    if (righe(s, col) > 0) return nomeDi(col) + ' ha posizioni: porta il P&L in cash e cancella le righe per nasconderla';
    if ((col === 'back' || col === 'commodities_back') && (s.opzioni || []).some(o => o && o.lato === 'BACK')) {
      return 'Back serve alle opzioni Back (basis)';
    }
    if (SECONDA[col] && secondaVisibile(s, SECONDA[col])) {
      return nomeDi(col) + ' serve a ' + nomeDi(SECONDA[col]) + ': nascondi prima ' + nomeDi(SECONDA[col]);
    }
    return null;
  }

  // Front 2 / Back 2 si accendono solo se Front / Back sono visibili
  function motivoNonApribile(s, col) {
    const base = PRIMA[col];
    if (!base) return null;
    const baseVisibile = !!motivoBlocco(s, base) || mappa(s)[base];
    return baseVisibile ? null : 'Mostra prima ' + nomeDi(base) + ': ' + nomeDi(col) + ' si apre solo dopo';
  }

  // Valore iniziale per strategie senza scelta salvata:
  // Front e Back accesi, Front 2 e Back 2 solo se usati
  function predefinito(s, col) {
    if (col !== 'front_2' && col !== 'back_2') return true;
    return righe(s, col) > 0 || (s['tipo' + col] && s['tipo' + col] !== '-');
  }

  function mappa(s) {
    if (!s.colonneVisibili || typeof s.colonneVisibili !== 'object') s.colonneVisibili = {};
    colonneModalita(stato.modalita).forEach(col => {
      if (typeof s.colonneVisibili[col] !== 'boolean') s.colonneVisibili[col] = predefinito(s, col);
    });
    return s.colonneVisibili;
  }

  function aggiorna() {
    const s = (typeof schedaAttiva === 'function') ? schedaAttiva() : null;
    const bar = el('colonneBar');
    const wrap = document.querySelector('.columns');
    if (!s || !bar || !wrap) return;
    const disp = disponibili();
    bar.hidden = disp.length === 0;
    if (!stato.modalita) {
      // Nessun asset scelto: nessuna colonna futures aperta
      wrap.classList.remove('una-colonna');
      wrap.classList.add('nessuna-colonna');
      chiudiMenu();
      return;
    }
    const vis = mappa(s);
    let visibili = 0;
    // Le colonne della pagina senza una colonna nella modalità attiva restano nascoste
    SLOT_PAGINA.forEach(slot => {
      const col = disp.find(k => colPag(k) === slot);
      let mostra = false;
      if (col) {
        const bloccata = !!motivoBlocco(s, col);
        // Una colonna bloccata resta accesa anche dopo, finché non la spegni tu
        if (bloccata) vis[col] = true;
        mostra = bloccata || !!vis[col];
      }
      const c = el('col' + slot);
      if (c) c.classList.toggle('col-nascosta', !mostra);
      if (mostra) visibili++;
    });
    wrap.classList.toggle('una-colonna', visibili === 1);
    wrap.classList.toggle('nessuna-colonna', visibili === 0);
    const accese = disp.filter(c => vis[c] || motivoBlocco(s, c)).length;
    if (el('colonneConta')) el('colonneConta').textContent = accese + '/' + disp.length;
    if (!el('colonneMenu').hidden) disegnaMenu();
  }

  // Opzioni aperte senza la Vol ATM del loro lato: bordo rosso e messaggio.
  // Front → «Vol ATM %», Back → «Vol ATM back %» (azioni e SPX hanno solo la prima).
  function controllaVolAtm() {
    const s = (typeof schedaAttiva === 'function') ? schedaAttiva() : null;
    if (!s) return;
    const aperte = (s.opzioni || []).filter(o => o && o.stato !== 'CHIUSA');
    const azioni = modalitaSuSpot();
    const coda = ', altrimenti il calcolo usa vol 0 dove la riga non ha una vol propria';
    segnalaVol('volAtm', 'avvisoVolFront', aperte.some(o => azioni || o.lato !== 'BACK'),
      (azioni ? '⚠ Ci sono opzioni ma la Vol ATM è vuota: inseriscila'
        : '⚠ Ci sono opzioni Front ma la Vol ATM front è vuota: inseriscila in «Vol ATM %»') + coda);
    segnalaVol('volAtmBack', 'avvisoVolBack', !azioni && aperte.some(o => o.lato === 'BACK'),
      '⚠ Ci sono opzioni Back ma la Vol ATM back è vuota: inseriscila in «Vol ATM back %»' + coda);
  }

  function segnalaVol(idCampo, idAvviso, serve, testo) {
    const inp = el(idCampo);
    const box = el(idAvviso);
    if (!inp || !box) return;
    const manca = serve && !(parseFloat(inp.value) > 0); // vuota o zero
    inp.classList.toggle('input-warning', manca);
    box.textContent = manca ? testo : '';
  }

  function disegnaMenu() {
    const s = schedaAttiva();
    const menu = el('colonneVoci');
    const vis = mappa(s);
    menu.innerHTML = '';
    disponibili().forEach(col => {
      const motivo = motivoBlocco(s, col);
      const on = !!motivo || vis[col];
      const nonApribile = on ? null : motivoNonApribile(s, col);
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'colonne-voce' + (on ? ' on' : '') + (motivo ? ' bloccata' : '') + (nonApribile ? ' non-apribile' : '')
        + (isBackCol(col) ? ' voce-back' : '');
      b.setAttribute('role', 'menuitemcheckbox');
      b.setAttribute('aria-checked', on ? 'true' : 'false');
      const icona = motivo ? '🔒' : (on ? '✓' : '');
      b.innerHTML = '<span class="cv-icona">' + icona + '</span><span>' + nomeDi(col) + '</span>';
      if (motivo || nonApribile) b.title = motivo || nonApribile;
      b.addEventListener('click', ev => {
        ev.stopPropagation();
        if (motivo || nonApribile) { el('colonneAvviso').textContent = motivo || nonApribile; return; }
        vis[col] = !vis[col];
        el('colonneAvviso').textContent = '';
        aggiorna();
        // Colonna appena aperta e vuota: si crea subito la prima riga (o appena scelto il ticker)
        if (typeof colonnaFuturesAperta === 'function') colonnaFuturesAperta(col, vis[col]);
        autosalva(); // colonne aperte/chiuse restano anche chiudendo la pagina
      });
      menu.appendChild(b);
    });
  }

  function apriMenu() {
    el('colonneMenu').hidden = false;
    el('btnColonne').setAttribute('aria-expanded', 'true');
    el('colonneAvviso').textContent = '';
    disegnaMenu();
  }
  function chiudiMenu() {
    const m = el('colonneMenu');
    if (!m || m.hidden) return;
    m.hidden = true;
    el('btnColonne').setAttribute('aria-expanded', 'false');
  }

  if (el('btnColonne')) {
    el('btnColonne').addEventListener('click', ev => {
      ev.stopPropagation();
      if (el('colonneMenu').hidden) apriMenu(); else chiudiMenu();
    });
    el('colonneMenu').addEventListener('click', ev => ev.stopPropagation());
    document.addEventListener('click', chiudiMenu);
    document.addEventListener('keydown', ev => { if (ev.key === 'Escape') chiudiMenu(); });
  }

  // Si aggiorna dopo ogni ricalcolo (righe, opzioni, scheda, modalità)
  if (typeof window.calcolaTutto === 'function') {
    const _ct = window.calcolaTutto;
    window.calcolaTutto = function () {
      const r = _ct.apply(this, arguments);
      try { aggiorna(); } catch (e) { console.error('colonne-visibili', e); }
      try { controllaVolAtm(); } catch (e) { console.error('avviso vol ATM', e); }
      return r;
    };
  }
  window.aggiornaColonneVisibili = aggiorna;
  aggiorna(); // all'avvio senza asset non parte nessun ricalcolo: chiudi subito le colonne
})();
