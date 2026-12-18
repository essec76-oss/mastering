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

  // Campi immutabili: una volta fissati non vengono più sovrascritti dai campi della pagina.
  // oraAnalisiIniziale (Matrice con 0DTE) non si legge dai campi: si conserva così.
  const IMMUTABILI = ['dataAnalisiIniziale', 'oraAnalisiIniziale'];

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
  // La data analisi iniziale si corregge solo nella Matrice e solo finché è
  // l'unica scheda (es. per inserire oggi un'operazione aperta tempo fa).
  // Dalla prima comparazione torna fissa.
  function inizialeModificabile(s) {
    return eMatrice(s) && stato.schede.length === 1;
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
      const modificabile = inizialeModificabile(s);
      iniz.disabled = !modificabile;
      iniz.title = modificabile
        ? 'Data di partenza dell\'operazione: modificabile finché la Matrice è l\'unica scheda (es. per inserire oggi un\'operazione aperta tempo fa). Con la prima comparazione diventa fissa. Nella Matrice l\'analisi è congelata a questa data.'
        : bloccata
          ? 'Data di partenza dell\'operazione: fissa dalla prima comparazione. Nella Matrice l\'analisi è congelata a questa data; per far scorrere il tempo crea una comparazione.'
          : 'Data di partenza dell\'operazione: fissata alla creazione e non modificabile. Usata per i giorni totali (PmG).';
    }
  }

  // Matrice con 0DTE: oltre alla data è congelata anche l'ora di apertura
  // (par.oraAnalisiIniziale). Si fissa la prima volta che nella Matrice compare
  // un'opzione 0DTE (ora dell'orologio in quel momento) e si può correggere a mano,
  // ma non segue più l'orologio. Nelle comparazioni l'ora segue l'orologio come prima.
  const campoOraIniziale = document.getElementById('oraAnalisi');
  const TITOLO_ORA = campoOraIniziale ? campoOraIniziale.title : '';
  const TITOLO_ORA_MATRICE = 'Matrice: ora di apertura dell\'operazione, congelata (non segue l\'orologio). ' +
    'Fissata quando è comparsa la prima opzione 0DTE; puoi correggerla a mano. ' +
    'Per far scorrere il tempo crea una comparazione.';
  let _oraMatriceInVista = false;

  window.oraCongelataScheda = function (s) {
    return (eMatrice(s) && s.par && s.par.oraAnalisiIniziale) ? s.par.oraAnalisiIniziale : null;
  };
  function oraLive(attiva) {
    if (typeof impostaOraAnalisiLive === 'function') impostaOraAnalisiLive(attiva);
  }
  function oraAdesso() {
    const d = new Date();
    return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  }
  function aggiornaOraMatrice(s) {
    const campo = document.getElementById('oraAnalisi');
    const btn = document.getElementById('btnOraAdesso');
    const label = document.getElementById('labelOraAnalisi');
    const ora = window.oraCongelataScheda(s);
    if (ora) {
      oraLive(false);
      if (campo) { campo.value = ora; campo.title = TITOLO_ORA_MATRICE; }
      _oraMatriceInVista = true;
    } else if (_oraMatriceInVista) {
      // Uscita dalla Matrice congelata: l'ora torna all'orologio
      oraLive(true);
      if (campo) campo.title = TITOLO_ORA;
      _oraMatriceInVista = false;
    }
    if (btn) btn.style.display = ora ? 'none' : '';
    if (label) label.textContent = ora ? 'Ora apertura' : 'Ora analisi';
  }
  // Prima opzione 0DTE nella Matrice: fissa l'ora di apertura
  function catturaOraMatrice() {
    const s = schedaAttiva();
    if (!eMatrice(s) || s !== _caricata || !s.par || s.par.oraAnalisiIniziale) return;
    if (typeof ci0DTE !== 'function' || !ci0DTE(s)) return;
    const campo = document.getElementById('oraAnalisi');
    s.par.oraAnalisiIniziale = (campo && campo.value) || oraAdesso();
    aggiornaOraMatrice(s);
  }
  // Correzione a mano dell'ora di apertura nella Matrice (svuotata: resta quella di prima)
  if (campoOraIniziale) {
    campoOraIniziale.addEventListener('change', () => {
      const s = schedaAttiva();
      if (!window.oraCongelataScheda(s)) return;
      if (!campoOraIniziale.value) campoOraIniziale.value = s.par.oraAnalisiIniziale;
      s.par.oraAnalisiIniziale = campoOraIniziale.value;
    });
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
    aggiornaOraMatrice(s);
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
      // Matrice unica: la data iniziale scritta nel campo vale (se non è vuota)
      if (k === 'dataAnalisiIniziale' && nuovo[k] && inizialeModificabile(s)) return;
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

  // Nuova data iniziale nella Matrice unica: l'analisi della Matrice si sposta
  // alla stessa data (time decay, POP, PmG) e si ricalcola tutto.
  const campoIniziale = document.getElementById('dataAnalisiIniziale');
  if (campoIniziale) {
    campoIniziale.addEventListener('change', () => {
      const s = schedaAttiva();
      if (!inizialeModificabile(s) || s !== _caricata || !s.par) return;
      if (!campoIniziale.value) campoIniziale.value = s.par.dataAnalisiIniziale || '';
      const attuale = document.getElementById('dataAnalisi');
      if (attuale && s.par.dataAnalisi) attuale.value = s.par.dataAnalisi;
      if (typeof window.calcolaTutto === 'function') window.calcolaTutto();
    });
  }

  // Hook su calcolaTutto: viene chiamata ad ogni cambio (scheda, modifiche, comparazione)
  if (typeof window.calcolaTutto === 'function') {
    const _ct = window.calcolaTutto;
    window.calcolaTutto = function () {
      applica();
      // La data iniziale torna fissa appena esiste una comparazione
      // (e torna modificabile se la Matrice resta di nuovo l'unica scheda)
      aggiornaBloccoDataAnalisi(schedaAttiva());
      catturaOraMatrice();
      return _ct.apply(this, arguments);
    };
  }

  // Hook su renderScheda, se è una funzione globale
  if (typeof window.renderScheda === 'function') {
    const _rs = window.renderScheda;
    window.renderScheda = function () {
      applica();
      aggiornaBloccoDataAnalisi(schedaAttiva());
      return _rs.apply(this, arguments);
    };
  }

  // Comparazione: la nuova scheda riceve una COPIA dei parametri della scheda di partenza
  // (inclusa la data analisi iniziale, che resta quella della Matrice), cash compreso:
  // il cash fa parte della strategia e passa alla comparazione; poi ogni scheda
  // ha il proprio, modificabile in modo indipendente (vedi creaComparazione in schede.js).
  // La data analisi attuale della nuova comparazione parte da oggi.
  // Qui basta salvare i campi nella scheda di partenza prima della copia:
  // i parametri della nuova scheda li prepara creaComparazione, e i campi
  // si caricano dalla nuova scheda quando diventa attiva (renderScheda → applica).
  if (typeof window.creaComparazione === 'function') {
    const _cc = window.creaComparazione;
    window.creaComparazione = function () {
      salva();
      return _cc.apply(this, arguments);
    };
  }
})();
