// colonne-visibili.js — pulsante «Colonne n/m ▾»: scelta di quali colonne
// futures mostrare (Front, Front 2, Back, Back 2). Solo visualizzazione:
// i calcoli includono sempre tutte le righe.
// Regole:
// - Futures indici: 4 colonne; Commodities: solo Front e Back; Azioni: nessun pulsante.
// - Una colonna con righe (aperte o chiuse) è bloccata 🔒 e non si nasconde:
//   il suo P&L entra nei totali. Per toglierla: P&L in cash e righe cancellate.
// - Il Back è bloccato anche se ci sono opzioni Back o righe nel Back 2,
//   perché nel suo header ci sono basis e vol ATM back.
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

  // Motivo del blocco (stringa) oppure null se la colonna si può nascondere
  function motivoBlocco(s, col) {
    if (righe(s, col) > 0) return nomeDi(col) + ' ha posizioni: porta il P&L in cash e cancella le righe per nasconderla';
    if (col === 'MES') {
      if ((s.opzioni || []).some(o => o && o.lato === 'BACK')) return 'Back serve alle opzioni Back (basis e vol ATM back)';
      if (righe(s, 'back_2') > 0) return 'Back serve al Back 2 (basis e vol ATM back)';
    }
    return null;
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

  function disegnaMenu() {
    const s = schedaAttiva();
    const menu = el('colonneMenu');
    const vis = mappa(s);
    menu.innerHTML = '';
    disponibili().forEach(col => {
      const motivo = motivoBlocco(s, col);
      const on = !!motivo || vis[col];
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'colonne-voce' + (on ? ' on' : '') + (motivo ? ' bloccata' : '')
        + ((col === 'MES' || col === 'back_2') ? ' voce-back' : '');
      b.setAttribute('role', 'menuitemcheckbox');
      b.setAttribute('aria-checked', on ? 'true' : 'false');
      const icona = motivo ? '🔒' : (on ? '✓' : '');
      b.innerHTML = '<span class="cv-icona">' + icona + '</span><span>' + nomeDi(col) + '</span>';
      if (motivo) b.title = motivo;
      b.addEventListener('click', ev => {
        ev.stopPropagation();
        if (motivo) { el('colonneAvviso').textContent = motivo; return; }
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
      return r;
    };
  }
  window.aggiornaColonneVisibili = aggiorna;
})();
