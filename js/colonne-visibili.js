// colonne-visibili.js — pulsante «Colonne n/m ▾»: scelta di quali colonne
// futures mostrare (Front, Front 2, Back, Back 2). Solo visualizzazione:
// i calcoli includono sempre tutte le righe.
// Regole:
// - Futures indici: 4 colonne; Commodities: solo Front e Back; Azioni: nessun pulsante.
// - Una colonna con righe (aperte o chiuse) è bloccata 🔒 e non si nasconde:
//   il suo P&L entra nei totali. Per toglierla: P&L in cash e righe cancellate.
// - Il Back è bloccato anche se ci sono opzioni Back o righe nel Back 2,
//   perché nel suo header ci sono basis e vol ATM back.
// - Sequenza: Front 2 si apre solo con Front visibile, Back 2 solo con Back;
//   Front e Back non si nascondono mentre Front 2 / Back 2 sono visibili.
// - Avviso se ci sono opzioni Back aperte e la Vol ATM back è vuota.
// - La scelta è salvata nella scheda (scheda.colonneVisibili); le comparazioni
//   la ereditano dalla scheda di partenza.
(function () {
  const ORDINE = [
    { col: 'NES', nome: 'Front' },
    { col: 'front_2', nome: 'Front 2' },
    { col: 'MES', nome: 'Back' },
    { col: 'back_2', nome: 'Back 2' }
  ];
  const nomeDi = c => (ORDINE.find(o => o.col === c) || {}).nome || c;

  function disponibili() {
    if (stato.modalita === 'futures-indici') return ['NES', 'front_2', 'MES', 'back_2'];
    if (stato.modalita === 'futures-commodities') return ['NES', 'MES'];
    return [];
  }

  function righe(s, col) { return (s && Array.isArray(s[col])) ? s[col].length : 0; }

  const SECONDA = { NES: 'front_2', MES: 'back_2' };   // colonna «2» di ciascuna
  const PRIMA = { front_2: 'NES', back_2: 'MES' };     // prerequisito di ciascuna «2»

  // La colonna «2» è visibile (righe oppure accesa e disponibile)?
  function secondaVisibile(s, col2) {
    if (righe(s, col2) > 0) return true;
    return disponibili().includes(col2) && !!mappa(s)[col2];
  }

  // Motivo del blocco (stringa) oppure null se la colonna si può nascondere
  function motivoBlocco(s, col) {
    if (righe(s, col) > 0) return nomeDi(col) + ' ha posizioni: porta il P&L in cash e cancella le righe per nasconderla';
    if (col === 'MES' && (s.opzioni || []).some(o => o && o.lato === 'BACK')) {
      return 'Back serve alle opzioni Back (basis e vol ATM back)';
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
    if (col === 'NES' || col === 'MES') return true;
    return righe(s, col) > 0 || (s['tipo' + col] && s['tipo' + col] !== '-');
  }

  function mappa(s) {
    if (!s.colonneVisibili || typeof s.colonneVisibili !== 'object') s.colonneVisibili = {};
    ORDINE.forEach(({ col }) => {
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
    const azioni = stato.modalita === 'azioni';
    bar.hidden = disp.length === 0;
    if (azioni || !stato.modalita) {
      // Azioni: ci pensa la regola body.modo-azioni; nessuna modalità: UI bloccata
      ORDINE.forEach(({ col }) => { const c = el('col' + col); if (c) c.classList.remove('col-nascosta'); });
      wrap.classList.remove('una-colonna', 'nessuna-colonna');
      chiudiMenu();
      return;
    }
    const vis = mappa(s);
    let visibili = 0;
    ORDINE.forEach(({ col }) => {
      const bloccata = !!motivoBlocco(s, col);
      // Una colonna bloccata resta accesa anche dopo, finché non la spegni tu
      if (bloccata) vis[col] = true;
      const mostra = bloccata || (disp.includes(col) && vis[col]);
      const c = el('col' + col);
      if (c) c.classList.toggle('col-nascosta', !mostra);
      if (mostra) visibili++;
    });
    wrap.classList.toggle('una-colonna', visibili === 1);
    wrap.classList.toggle('nessuna-colonna', visibili === 0);
    const accese = disp.filter(c => vis[c] || motivoBlocco(s, c)).length;
    if (el('colonneConta')) el('colonneConta').textContent = accese + '/' + disp.length;
    if (!el('colonneMenu').hidden) disegnaMenu();
  }

  // Opzioni Back aperte con Vol ATM back vuota: bordo rosso e messaggio
  function controllaVolBack() {
    const s = (typeof schedaAttiva === 'function') ? schedaAttiva() : null;
    const inp = el('volAtmBack');
    const card = document.querySelector('.options-card');
    if (!s || !inp || !card) return;
    let box = el('avvisoVolBack');
    if (!box) {
      box = document.createElement('div');
      box.id = 'avvisoVolBack';
      box.className = 'avviso-vol-back';
      const head = card.querySelector('.options-header');
      if (head && head.nextSibling) card.insertBefore(box, head.nextSibling); else card.prepend(box);
    }
    const haBack = stato.modalita !== 'azioni' && (s.opzioni || [])
      .some(o => o && o.lato === 'BACK' && o.stato !== 'CHIUSA');
    const manca = haBack && String(inp.value).trim() === '';
    inp.classList.toggle('input-warning', manca);
    box.textContent = manca
      ? '⚠ Ci sono opzioni Back ma la Vol ATM back è vuota: inseriscila nell\'header Back, altrimenti il calcolo usa vol 0 dove la riga non ha una vol propria'
      : '';
  }

  function disegnaMenu() {
    const s = schedaAttiva();
    const menu = el('colonneMenu');
    const vis = mappa(s);
    menu.innerHTML = '';
    disponibili().forEach(col => {
      const motivo = motivoBlocco(s, col);
      const on = !!motivo || vis[col];
      const nonApribile = on ? null : motivoNonApribile(s, col);
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'colonne-voce' + (on ? ' on' : '') + (motivo ? ' bloccata' : '') + (nonApribile ? ' non-apribile' : '')
        + ((col === 'MES' || col === 'back_2') ? ' voce-back' : '');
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
      });
      menu.appendChild(b);
    });
    const avviso = document.createElement('div');
    avviso.id = 'colonneAvviso';
    avviso.className = 'colonne-avviso';
    menu.appendChild(avviso);
  }

  function apriMenu() {
    el('colonneMenu').hidden = false;
    el('btnColonne').setAttribute('aria-expanded', 'true');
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
      try { controllaVolBack(); } catch (e) { console.error('avviso vol back', e); }
      return r;
    };
  }
  window.aggiornaColonneVisibili = aggiorna;
})();
