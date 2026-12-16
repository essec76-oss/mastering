// parametri-scheda.js — parametri di mercato per scheda (spot, vol, tassi, cash, date)
// Caricato dopo schede.js e storage.js, prima di eventi.js e main.js.
(function () {
  const CAMPI = [
    { id: 'prezzoSpot',          key: 'spot' },
    { id: 'volStorica',          key: 'volStorica' },
    { id: 'volAtm',              key: 'volAtm' },
    { id: 'riskFree',            key: 'riskFree' },
    { id: 'divYield',            key: 'divYield' },
    { id: 'cash',                key: 'cash' },
    { id: 'dataAnalisiIniziale', key: 'dataAnalisiIniziale' },
    { id: 'dataAnalisi',         key: 'dataAnalisi' },
    { id: 'margineInput',        key: 'margine' }
  ];

  // Campi immutabili: una volta fissati non vengono più sovrascritti dai campi della pagina
  const IMMUTABILI = ['dataAnalisiIniziale'];

  // Scheda i cui parametri sono attualmente nei campi della pagina
  let _caricata = null;

  function leggi() {
    const p = {};
    CAMPI.forEach(c => {
      const e = document.getElementById(c.id);
      p[c.key] = e ? e.value : '';
    });
    return p;
  }

  function scrivi(p) {
    CAMPI.forEach(c => {
      const e = document.getElementById(c.id);
      if (!e) return;
      const v = p[c.key];
      e.value = (v === undefined || v === null) ? e.value : v;
    });
    stato.cash = parseFloat(p.cash) || 0;
    if (typeof aggiornaStileCash === 'function') aggiornaStileCash();
  }

  // Imposta la data analisi iniziale se manca.
  // Comparazioni: la prendono dalla Matrice. Matrice: data attuale o di oggi.
  function completaIniziale(s) {
    if (!s || !s.par || s.par.dataAnalisiIniziale) return;
    const m = stato.schede[0];
    const daMatrice = (m && m !== s && m.par && m.par.dataAnalisiIniziale)
      ? m.par.dataAnalisiIniziale
      : null;
    s.par.dataAnalisiIniziale = daMatrice || s.par.dataAnalisi || dataOggiIso();
  }

  // Matrice: fotografia dell'operazione all'apertura. La sua data analisi attuale
  // resta sempre uguale alla data analisi iniziale e non si modifica;
  // per far scorrere il tempo si crea una comparazione.
  function eMatrice(s) {
    return !!s && stato.schede[0] === s;
  }
  function fissaDataMatrice(s) {
    if (eMatrice(s) && s.par && s.par.dataAnalisiIniziale) s.par.dataAnalisi = s.par.dataAnalisiIniziale;
  }
  function aggiornaBloccoDataAnalisi(s) {
    const e = document.getElementById('dataAnalisi');
    if (!e) return;
    const bloccata = eMatrice(s);
    e.disabled = bloccata;
    // Nella Matrice la data analisi attuale è congelata alla data iniziale: il campo sparisce
    const gruppo = document.getElementById('gruppoDataAnalisi');
    if (gruppo) gruppo.style.display = bloccata ? 'none' : '';
    const iniz = document.getElementById('dataAnalisiIniziale');
    if (iniz) {
      iniz.title = bloccata
        ? 'Data di partenza dell\'operazione: fissata alla creazione e non modificabile. Nella Matrice l\'analisi è congelata a questa data; per far scorrere il tempo crea una comparazione.'
        : 'Data di partenza dell\'operazione: fissata alla creazione e non modificabile. Usata per i giorni totali (PmG).';
    }
  }

  // Porta i campi sulla scheda attiva, se è cambiata
  function applica() {
    const s = schedaAttiva();
    if (!s || s === _caricata) return;
    if (!s.par) {
      // Scheda senza parametri (es. appena azzerata o da file vecchio):
      // non riusare l'iniziale presente nei campi, verrà ricavata sotto
      s.par = leggi();
      delete s.par.dataAnalisiIniziale;
    }
    completaIniziale(s);
    fissaDataMatrice(s);
    scrivi(s.par);
    aggiornaBloccoDataAnalisi(s);
    _caricata = s;
  }

  // Salva i campi nella scheda caricata. Non tocca mai una scheda diversa.
  // La data analisi iniziale resta quella già fissata.
  function salva() {
    const s = schedaAttiva();
    if (!s || s !== _caricata) return;
    const precedente = s.par || {};
    const nuovo = leggi();
    IMMUTABILI.forEach(k => {
      if (precedente[k]) nuovo[k] = precedente[k];
    });
    s.par = nuovo;
    fissaDataMatrice(s);
  }

  CAMPI.forEach(c => {
    const e = document.getElementById(c.id);
    if (!e) return;
    e.addEventListener('input', salva);
    e.addEventListener('change', salva);
  });

  // Hook su calcolaTutto: viene chiamata ad ogni cambio (scheda, modifiche, comparazione)
  if (typeof window.calcolaTutto === 'function') {
    const _ct = window.calcolaTutto;
    window.calcolaTutto = function () {
      applica();
      return _ct.apply(this, arguments);
    };
  }

  // Hook su renderScheda, se è una funzione globale
  if (typeof window.renderScheda === 'function') {
    const _rs = window.renderScheda;
    window.renderScheda = function () {
      applica();
      return _rs.apply(this, arguments);
    };
  }

  // Comparazione: la nuova scheda riceve una COPIA dei parametri della scheda di partenza
  // (inclusa la data analisi iniziale, che resta quella della Matrice), cash compreso:
  // il cash fa parte della strategia e passa alla comparazione; poi ogni scheda
  // ha il proprio, modificabile in modo indipendente (vedi creaComparazione in schede.js).
  // La data analisi attuale della nuova comparazione parte da oggi.
  if (typeof window.creaComparazione === 'function') {
    const _cc = window.creaComparazione;
    window.creaComparazione = function () {
      salva();
      const prev = schedaAttiva();
      const risultato = _cc.apply(this, arguments);
      const nuova = schedaAttiva();
      if (nuova && prev && nuova !== prev) {
        nuova.par = { ...(prev.par || leggi()), dataAnalisi: dataOggiIso() };
      }
      _caricata = null; // forza il ricaricamento dei campi dalla nuova scheda
      applica();
      return risultato;
    };
  }
})();
