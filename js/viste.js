// viste.js — telefono: barra in basso con le viste Grafico, Riepilogo, Posizioni, Strategie.
// Al posto della pagina lunga se ne vede una alla volta: cosa mostra ognuna lo decide
// css/telefono.css in base a body[data-vista]. Su PC e tablet quel foglio non si applica,
// qui non si muove niente e la pagina resta intera.
(function () {
  const CHIAVE = 'mastering_vista'; // dura finché l'app è aperta: serve se il telefono la ricarica
  const telefono = window.matchMedia(el('cssTelefono').media);
  const nellaVista = v => telefono.matches && document.body.dataset.vista === v;
  const pulsanti = [...el('barraViste').querySelectorAll('[data-vai]')];
  let scorrimento = {}; // punto in cui si era arrivati in ogni vista

  function mostraVista(vista) {
    const prima = document.body.dataset.vista;
    if (telefono.matches) scorrimento[prima] = vista === prima ? 0 : window.scrollY; // già lì: torna in cima
    document.body.dataset.vista = vista;
    pulsanti.forEach(b => {
      if (b.dataset.vai === vista) b.setAttribute('aria-current', 'page');
      else b.removeAttribute('aria-current');
    });
    try { sessionStorage.setItem(CHIAVE, vista); } catch (e) { /* memoria non disponibile: si riparte dal grafico */ }
    window.aggiornaTestaVista();
    if (!telefono.matches) return;
    if (vista !== prima) calcolaTutto(); // da nascosto il grafico non ha misure: si ridisegna ora che si vede
    if (vista === 'strategie') mostraElenco();
    window.scrollTo(0, scorrimento[vista] || 0);
  }

  // In testa alle viste: quale strategia è aperta, o l'asset se non ha un nome
  // (il conto lo dicono le etichette REALE / DEMO)
  window.aggiornaTestaVista = function () {
    el('nomeVista').textContent = !stato.modalita ? 'Scegli l\'asset in «Strategie»'
      : (el('nomeStrategia').value.trim() || el('modalitaGlobale').selectedOptions[0].textContent);
    const attiva = el('schedeTabs').querySelector('.scheda-tab.active');
    if (attiva && telefono.matches) el('schedeTabs').scrollLeft = attiva.offsetLeft - el('schedeTabs').offsetLeft - 12;
  };

  // Strategia aperta dal cloud, dal target o da file: si va a guardarla
  window.vistaDopoCaricamento = function (dalCloud) {
    if (!telefono.matches) return;
    if (dalCloud) window.segnaSalvata();
    mostraVista('grafico');
    scorrimento = {};
    window.scrollTo(0, 0);
  };

  pulsanti.forEach(b => b.addEventListener('click', () => {
    // «Grafico» toccato dentro Scenario: si torna al grafico
    if (b.dataset.vai === 'grafico' && nellaVista('grafico') && window.scenarioAperto()) window.chiudiScenario();
    else mostraVista(b.dataset.vai);
  }));

  // Scenario sul telefono è una pagina: si apre dall'alto e, chiusa, si torna dove si era
  let rientro = 0;
  window.vistaScenario = function (aperto, y) {
    if (!telefono.matches) return;
    if (aperto) rientro = y;
    window.scrollTo(0, aperto ? 0 : rientro);
  };

  // ============================================================
  // VISTA STRATEGIE: elenco delle strategie salvate, si aprono con un tocco
  // ============================================================
  const FRESCO = 60000; // oltre un minuto si rilegge dal cloud: intanto può essere cambiato qualcosa dal PC
  let elenco = null;    // ultimo elenco letto: { nomi, dati, letto }
  let conto = '';       // conto mostrato: reale | demo | nc
  let letture = 0;      // conta solo l'ultima lettura partita
  let disegnato = false, inApertura = false;

  function disegnaElenco() {
    if (!nellaVista('strategie')) { disegnato = false; return; } // si disegna quando si vede
    const fuori = serveAccesso();
    el('elencoStrategie').classList.toggle('senza-accesso', fuori || !elenco);
    if (fuori || !elenco) {
      el('elencoLista').innerHTML = '<div class="strategia-empty">' + (fuori
        ? 'Accedi per vedere le tue strategie nel cloud<br><button type="button" class="btn primary" data-accedi>Accedi</button>'
        : 'Carico le strategie…') + '</div>';
      return;
    }
    // Si parte dal conto della strategia aperta, come nella finestra «Carica da cloud»
    if (!conto) conto = (stato.conto === 'reale' || stato.conto === 'demo') ? stato.conto : 'reale';
    conto = disegnaListaSalvate(elenco.nomi, elenco.dati, el('elencoCerca').value, conto, el('elencoConti'), el('elencoLista'));
    const aperta = el('nomeStrategia').value.trim();
    el('elencoLista').querySelectorAll('.strategia-row').forEach(r => {
      if (!stato.modalita || r.dataset.nome !== aperta) return;
      r.classList.add('aperta');
      r.setAttribute('aria-current', 'true');
    });
    disegnato = true;
  }

  async function leggiElenco() {
    const mia = ++letture;
    const nomi = await listaSalvate();
    const dati = nomi.length ? await mappaSalvatiDati() : {};
    if (mia === letture) window.aggiornaElencoVista(nomi, dati);
  }

  function mostraElenco() {
    if (!disegnato || !elenco) disegnaElenco();
    if (!serveAccesso() && (!elenco || Date.now() - elenco.letto > FRESCO)) leggiElenco();
  }

  // Elenco appena letto (da qui, oppure da storage.js dopo un salvataggio, un'eliminazione, un'apertura)
  window.aggiornaElencoVista = function (nomi, dati) {
    if (!telefono.matches) return;
    letture++;
    elenco = { nomi, dati, letto: Date.now() };
    disegnaElenco();
  };
  // Accesso o uscita dal cloud: l'elenco è di un altro account
  window.ricaricaElencoVista = function () {
    elenco = null; disegnato = false; letture++;
    if (nellaVista('strategie')) mostraElenco();
  };

  // Aprendo un'altra strategia quella sul foglio si perde: se ha modifiche non salvate si chiede prima.
  // Si confronta con com'era all'ultima apertura o salvataggio. Non contano Prezzo Spot e Vol ATM
  // (si cambiano di continuo per guardare) e ciò che riguarda solo la visualizzazione.
  const CHIAVE_SALVATA = 'mastering_vista_salvata';
  const NON_CONTANO = /^(popUltima|colonneVisibili|toggleBackView|soloAperte|opzioniChiuseCompresse|comprimi(Chiuse|Aperte).*|cambio_.*)$/;
  function impronta() {
    const schede = JSON.parse(JSON.stringify(stato.schede)).map(migraScheda);
    schede.forEach(s => {
      if (s.par) { delete s.par.spot; delete s.par.volAtm; }
      COLONNE_FUT.forEach(c => { if (!(s[c] || []).length) delete s['tipo' + c]; }); // colonna vuota: il ticker non dice niente
    });
    // Numeri come testo e voci in ordine alfabetico: la stessa strategia dà sempre la stessa impronta
    // Copertura VIX solo se c'è: le impronte già salvate restano valide
    const cop = stato.coperturaVix ? { cop: stato.coperturaVix } : {};
    return JSON.stringify({ schede, note: stato.note || '', ...cop }, (k, v) => {
      if (NON_CONTANO.test(k)) return undefined;
      if (typeof v === 'number') return String(v);
      return v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort()) : v;
    });
  }
  window.segnaSalvata = function () {
    if (!telefono.matches) return;
    try { localStorage.setItem(CHIAVE_SALVATA, impronta()); } catch (e) { /* memoria piena: al prossimo cambio si chiede conferma */ }
  };
  function haModifiche() {
    const vuoto = stato.schede.every(s => !(s.opzioni || []).length && !COLONNE_FUT.some(c => (s[c] || []).length));
    if (!stato.modalita || (vuoto && !stato.note)) return false;
    try { return localStorage.getItem(CHIAVE_SALVATA) !== impronta(); } catch (e) { return true; }
  }

  el('elencoLista').addEventListener('click', async e => {
    if (e.target.closest('[data-accedi]')) { richiediAccesso(); return; } // dopo l'accesso l'elenco si carica da solo
    const riga = e.target.closest('.strategia-row');
    if (!riga || inApertura) return;
    const nome = riga.dataset.nome, aperta = el('nomeStrategia').value.trim();
    if (haModifiche() && !confirm((aperta ? '«' + aperta + '»' : 'Il foglio aperto')
      + ' ha modifiche non salvate nel cloud.\n\nAprire «' + nome + '» e perderle?')) return;
    inApertura = true;
    riga.classList.add('in-apertura');
    try { await caricaSalvato(nome); }
    finally { inApertura = false; riga.classList.remove('in-apertura'); }
  });
  el('elencoConti').addEventListener('click', e => {
    const t = e.target.closest('[data-conto]');
    if (!t || t.dataset.conto === conto) return;
    conto = t.dataset.conto;
    disegnaElenco();
  });
  el('elencoCerca').addEventListener('input', disegnaElenco);
  // L'app torna in primo piano sulla vista Strategie
  document.addEventListener('visibilitychange', () => { if (!document.hidden && nellaVista('strategie')) mostraElenco(); });

  // All'avvio, dopo main.js: senza asset si parte da Strategie, dove si sceglie o si carica
  document.addEventListener('DOMContentLoaded', () => {
    let ultima = '';
    try { ultima = sessionStorage.getItem(CHIAVE) || ''; } catch (e) { /* come sopra */ }
    if (!pulsanti.some(b => b.dataset.vai === ultima)) ultima = 'grafico';
    mostraVista(stato.modalita ? ultima : 'strategie');
  });
})();
