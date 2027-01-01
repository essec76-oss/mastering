// storage.js — persistenza localStorage + strategie cloud Supabase
// Parte di Mastering (già app.js): l'ordine di caricamento è definito in index.html.

// ============================================================
// UTILITY
// ============================================================
let autosaveTimer = null;
function autosalva() {
  clearTimeout(autosaveTimer);
  autosaveTimer = setTimeout(() => salva(true), 800);
}
window.addEventListener('beforeunload', () => {
  if (autosaveTimer !== null) {
    clearTimeout(autosaveTimer);
    autosaveTimer = null;
    salva(true);
  }
});

function raccogliDati() {
  const dati = {
    prezzoSpot: parseFloat(el('prezzoSpot').value) || 0,
    riskFree: parseFloat(el('riskFree').value) || 0,
    volAtm: parseFloat(el('volAtm').value) || 0,
    divYield: parseFloat(el('divYield') && el('divYield').value) || 0,
    cash: parseFloat(el('cash').value) || 0,
    dataAnalisiIniziale: el('dataAnalisiIniziale') ? (el('dataAnalisiIniziale').value || '') : '',
    dataAnalisi: el('dataAnalisi') ? (el('dataAnalisi').value || '') : '',
    tipofront: el('tipofront').value,
    tipoback: el('tipoback').value,
    attiva: stato.attiva,
    schede: stato.schede,
    // Appunti della strategia (pulsante «Note»)
    note: stato.note || '',
    // Conto della strategia: 'reale' | 'demo' ('' = non ancora scelto)
    conto: stato.conto || '',
    // Target mensile: spunta «Conta nel target mensile» (solo conto Reale)
    target: !!stato.target,
    // Copertura VIX dello Scenario: nome della strategia VIX affiancata ('' = nessuna)
    coperturaVix: stato.coperturaVix || '',
    // v28 — modalità globale: necessaria per riallineare il menu padre al load
    modalitaGlobale: (el('modalitaGlobale') ? el('modalitaGlobale').value : (stato.modalita || MODALITA_DEFAULT))
  };
  return dati;
}

function salva(silent) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(raccogliDati()));
    if (!silent) mostraStatus('✓ Salvato');
  } catch (e) { mostraStatus('Errore salvataggio', true); }
}

function carica() {
  try {
    let raw = localStorage.getItem(STORAGE_KEY);
    for (const k of STORAGE_KEYS_LEGACY) {
      if (raw) break;
      raw = localStorage.getItem(k);
    }
    if (!raw) return false;
    applicaDati(JSON.parse(raw));

    return true;
  } catch (e) { return false; }
}

// Deduce la modalità globale da una scheda (o da un dato legacy) quando il campo
// `modalitaGlobale` non è presente nei salvataggi precedenti alla v28.
function deduciModalita(schedaODati) {
  const s = schedaODati || {};
  const t = tipoColonnaPrincipale(s);
  if (s.strumentoOpzioni === 'SPX') return 'opzioni-spx';
  // Tutti i ticker del catalogo commodities (non solo ZW): COMMODITIES è in eventi.js,
  // già caricato quando si apre un salvataggio
  if (t === 'custom' || (typeof COMMODITIES !== 'undefined' && COMMODITIES[t])) return 'futures-commodities';
  if (t === 'NES' || t === 'MES' || t === 'ES') return 'futures-indici';
  if (t === 'VIX') return 'futures-vix';
  if (t === 'X' || s.strumentoOpzioni === 'AZIONI') return 'azioni';
  return MODALITA_DEFAULT;
}

// Riporta nell'header Back i valori della scheda attiva (basis e vol ATM Back)
function aggiornaHeaderBack(scheda) {
  const s = scheda || {};
  if (el('basisInput')) el('basisInput').value = (s.basis !== undefined && s.basis !== null) ? s.basis : 0;
  if (el('volAtmBack')) el('volAtmBack').value = (s.volAtmBack !== undefined && s.volAtmBack !== null) ? s.volAtmBack : '';
  if (typeof aggiornaSBack === 'function') aggiornaSBack();
}

// Applica un oggetto dati (corrente, salvato o importato) ai controlli della pagina
function applicaDati(dati) {
    // Aprendo una strategia la prova in corso in Scenario si chiude
    if (typeof window.chiudiScenario === 'function') window.chiudiScenario();
    if (typeof dati.prezzoSpot === 'number') el('prezzoSpot').value = dati.prezzoSpot;
    if (typeof dati.riskFree === 'number') el('riskFree').value = dati.riskFree;
    if (typeof dati.volAtm === 'number') el('volAtm').value = dati.volAtm || '';
    if (typeof dati.divYield === 'number' && el('divYield')) el('divYield').value = dati.divYield;
    if (typeof dati.cash === 'number') { el('cash').value = dati.cash; stato.cash = dati.cash; }
    aggiornaStileCash(); // colori di cash, risk-free e dividendo
    if (typeof dati.dataAnalisiIniziale === 'string' && dati.dataAnalisiIniziale && el('dataAnalisiIniziale')) {
      el('dataAnalisiIniziale').value = dati.dataAnalisiIniziale;
    }
    if (typeof dati.dataAnalisi === 'string' && dati.dataAnalisi) el('dataAnalisi').value = dati.dataAnalisi;
    // Note: ogni strategia ha le sue (assenti nei salvataggi vecchi = nessuna nota)
    stato.note = (typeof dati.note === 'string') ? dati.note : '';
    if (typeof aggiornaPulsanteNote === 'function') aggiornaPulsanteNote();
    // Conto Reale/Demo: i salvataggi precedenti non lo hanno (= da classificare)
    stato.conto = (dati.conto === 'reale' || dati.conto === 'demo') ? dati.conto : '';
    // Target mensile: assente nei salvataggi precedenti = non conta
    stato.target = dati.target === true;
    stato.coperturaVix = (typeof dati.coperturaVix === 'string') ? dati.coperturaVix : '';
    if (typeof aggiornaConto === 'function') aggiornaConto();

    // Schede: prima carica lo stato, poi applica la modalità (che sistema i select globali)
    if (Array.isArray(dati.schede) && dati.schede.length) {
      stato.schede = dati.schede.map(migraScheda);
    } else if (Array.isArray(dati.NES) || Array.isArray(dati.MES) || Array.isArray(dati.front) || Array.isArray(dati.back) || Array.isArray(dati.opzioni)) {
      // Salvataggio senza elenco di schede (formato molto vecchio): una sola Matrice
      stato.schede = [migraScheda({
        nome: 'Matrice',
        tipofront: dati.tipofront || dati.tipoNES || 'NES',
        tipoback: dati.tipoback || dati.tipoMES || 'MES',
        front: dati.front || dati.NES, back: dati.back || dati.MES,
        opzioni: dati.opzioni,
        strumentoOpzioni: dati.strumentoOpzioni || 'MES'
      })];
    }
    stato.attiva = Math.max(0, Math.min(stato.schede.length - 1, dati.attiva || 0));
    aggiornaHeaderBack(schedaAttiva());

    // v28 — Determina la modalità da ripristinare.
    // Modalità salvata vuota ('' dopo un Reset) = foglio senza asset: resta su «Scegli asset».
    // Solo i salvataggi precedenti alla v28 (campo assente) deducono la modalità.
    let modSalvata = (dati.modalitaGlobale === '')
      ? ''
      : (dati.modalitaGlobale || deduciModalita(stato.schede[stato.attiva] || dati));
    // Il VIX per qualche ora è stato provato tra le commodities: ora ha la sua modalità
    if (modSalvata === 'futures-commodities' && deduciModalita(stato.schede[stato.attiva]) === 'futures-vix') modSalvata = 'futures-vix';

    const selMod = el('modalitaGlobale');
    if (selMod) selMod.value = modSalvata;

    applicaModalita(modSalvata);

    // Data analisi attuale: all'apertura dell'app e al richiamo di una strategia
    // ogni comparazione resta alla data con cui è stata creata (quella salvata),
    // NON viene portata a oggi. Per far avanzare il tempo si crea una nuova
    // comparazione, che parte dalla data odierna. La Matrice resta sempre ferma
    // alla sua data iniziale (fotografia dell'operazione all'apertura).
    // La data analisi iniziale non cambia: se una scheda non l'aveva ancora fissata,
    // prende la data salvata.
    (stato.schede || []).forEach((sc, i) => {
      if (!sc || !sc.par) return;
      if (!sc.par.dataAnalisiIniziale && sc.par.dataAnalisi) sc.par.dataAnalisiIniziale = sc.par.dataAnalisi;
      if (i === 0 && sc.par.dataAnalisiIniziale) sc.par.dataAnalisi = sc.par.dataAnalisiIniziale;
    });
    const attivaPar = (stato.schede && stato.schede[stato.attiva] && stato.schede[stato.attiva].par) || null;
    if (el('dataAnalisi') && attivaPar && attivaPar.dataAnalisi) el('dataAnalisi').value = attivaPar.dataAnalisi;
}

// ============================================================
// SUPABASE — client + test connessione
// ============================================================
let _sbClient = null;

function supabaseConfigurato() {
  return !!(SUPABASE_URL && SUPABASE_ANON_KEY
    && SUPABASE_URL.indexOf('YOUR_') === -1
    && SUPABASE_ANON_KEY.indexOf('YOUR_') === -1
    && window.supabase && typeof window.supabase.createClient === 'function');
}

function getSupabase() {
  if (!supabaseConfigurato()) return null;
  if (!_sbClient) {
    _sbClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: { storageKey: CHIAVE_ACCESSO }
    });
  }
  return _sbClient;
}

async function testaConnessioneSupabase() {
  if (!supabaseConfigurato() || serveAccesso()) return;
  const sb = getSupabase();
  if (!sb) return;
  try {
    const { error } = await sb.from('strategie').select('nome').limit(1);
    if (error) {
      mostraStatus('Supabase: ' + (error.message || 'errore'), true);
      return false;
    }
    mostraStatus('✓ Supabase collegato');
    return true;
  } catch (e) {
    mostraStatus('Supabase: rete o chiave non valide', true);
    return false;
  }
}

// ============================================================
// STRATEGIE SALVATE — cloud Supabase + cache localStorage
// ============================================================
const STORAGE_SALVATI = 'mastering_salvati_v1';

function leggiSalvatiLocal() {
  try { return JSON.parse(localStorage.getItem(STORAGE_SALVATI)) || {}; }
  catch (e) { return {}; }
}
function scriviSalvatiLocal(map) {
  localStorage.setItem(STORAGE_SALVATI, JSON.stringify(map));
}

async function listaSalvate() {
  if (serveAccesso()) return [];
  const sb = getSupabase();
  if (sb) {
    try {
      const { data, error } = await sb
        .from('strategie')
        .select('nome')
        .order('nome', { ascending: true });
      if (error) throw error;
      return (data || []).map(r => r.nome);
    } catch (e) {
      return Object.keys(leggiSalvatiLocal()).sort((a, b) => a.localeCompare(b));
    }
  }
  return Object.keys(leggiSalvatiLocal()).sort((a, b) => a.localeCompare(b));
}

// Scarica nome+dati di tutte le strategie salvate (cloud, fallback locale)
async function mappaSalvatiDati() {
  const sb = getSupabase();
  const out = {};
  if (serveAccesso()) return out;
  if (sb) {
    try {
      const { data, error } = await sb.from('strategie').select('nome, dati');
      if (!error && Array.isArray(data)) {
        data.forEach(r => { if (r && r.nome && r.dati) out[r.nome] = r.dati; });
        return out;
      }
    } catch (e) { /* fallback locale sotto */ }
  }
  const map = leggiSalvatiLocal();
  Object.keys(map).forEach(n => { if (map[n] && map[n].dati) out[n] = map[n].dati; });
  return out;
}

// Sparkline di anteprima: payoff a scadenza della strategia salvata,
// calcolato in un contesto temporaneo (input e stato vengono applicati,
// usati e ripristinati — la pagina corrente non cambia).
function sparklineSvg(dati) {
  if (!dati || !Array.isArray(dati.schede) || !dati.schede.length) return '';

  const campi = ['prezzoSpot', 'riskFree', 'volAtm', 'divYield', 'dataAnalisi',
                 'strumentoOpzioni', 'tipofront', 'tipoback', 'cash'];
  const bk = {};
  campi.forEach(id => {
    const e = el(id);
    if (e) bk[id] = (e.type === 'checkbox') ? e.checked : e.value;
  });
  const bkStato = {
    schede: stato.schede, attiva: stato.attiva, cash: stato.cash
  };

  let svg = '';
  let ripStrumento = null;
  try {
    // Applica i dati della strategia salvata
    if (typeof dati.prezzoSpot === 'number') el('prezzoSpot').value = dati.prezzoSpot;
    if (typeof dati.riskFree === 'number') el('riskFree').value = dati.riskFree;
    if (typeof dati.volAtm === 'number') el('volAtm').value = dati.volAtm || '';
    if (typeof dati.divYield === 'number' && el('divYield')) el('divYield').value = dati.divYield;
    if (typeof dati.cash === 'number') el('cash').value = dati.cash;
    if (dati.dataAnalisi && el('dataAnalisi')) el('dataAnalisi').value = dati.dataAnalisi;
    stato.cash = dati.cash || 0;
    stato.schede = dati.schede.map(migraScheda);
    // Anteprima dell'ultima versione: l'ultima comparazione se esiste,
    // altrimenti la Matrice (indice 0)
    const idx = stato.schede.length - 1;
    stato.attiva = idx;
    const s0 = stato.schede[idx] || {};
    // Parametri di mercato propri della scheda (spot, vol, tassi, cash, data)
    const par = s0.par || {};
    const parNum = k => { const v = parseFloat(par[k]); return isFinite(v) ? v : null; };
    if (parNum('spot') !== null) el('prezzoSpot').value = parNum('spot');
    if (parNum('riskFree') !== null) el('riskFree').value = parNum('riskFree');
    if (parNum('volAtm') !== null) el('volAtm').value = parNum('volAtm');
    if (parNum('divYield') !== null && el('divYield')) el('divYield').value = parNum('divYield');
    if (parNum('cash') !== null) { el('cash').value = parNum('cash'); stato.cash = parNum('cash'); }
    if (par.dataAnalisi && el('dataAnalisi')) el('dataAnalisi').value = par.dataAnalisi;
    // Strumento della strategia salvata come valore temporaneo: con una strategia di un altro
    // mondo aperta (es. futures) la casella non ha l'opzione «AZIONI» (e viceversa), quindi
    // assegnare .value la lascerebbe vuota e il payoff uscirebbe piatto
    ripStrumento = valoreTemporaneo(el('strumentoOpzioni'),
      s0.strumentoOpzioni || (deduciModalita(s0) === 'azioni' ? 'AZIONI' : 'MES'));
    if (el('tipofront')) el('tipofront').value = s0.tipofront || s0.tipoazioni || s0.tipocommodities_front || 'NES';
    if (el('tipoback')) el('tipoback').value = s0.tipoback || s0.tipocommodities_back || s0.tipoazioni || 'MES';

    // Calcola il payoff a scadenza usando la stessa centratura del grafico
    // principale: si aggancia a breakeven e struttura (strike/medie) della
    // strategia, così l'anteprima è sempre centrata su ciò che conta.
    const scheda = s0;
    const rc = calcolaTutteLeColonne(scheda);
    const spot = (parNum('spot') > 0) ? parNum('spot') : ((dati.prezzoSpot > 0) ? dati.prezzoSpot : 100);
    const scan = scanRangeForBE(spot);
    const bes = findBreakevensRobust(scheda, spot, scan.minS, scan.maxS, rc);
    const rng = centeredChartRange(spot, bes, strikeAperti(scheda));
    const lo = rng.minS, hi = rng.maxS;
    const n = 170;   // un punto per pixel: gli spigoli degli strike restano netti
    const pnl = [];
    for (let i = 0; i <= n; i++) {
      const S = lo + (hi - lo) * i / n;
      pnl.push(pnlCombinatoAt(scheda, S, 'expiry', rc));
    }

    // Costruisce l'anteprima: mini grafico payoff con aree verde/rosso,
    // curva, spot (linea azzurra) e breakeven (tacche gialle)
    const min = Math.min(0, ...pnl), max = Math.max(0, ...pnl);
    const W = 170, H = 54;
    const range = (max - min) || 1;
    const y = v => H * (1 - (v - min) / range);
    const x = i => (i / n) * W;
    const zeroY = y(0).toFixed(1);
    const curva = pnl.map((v, i) => `${i === 0 ? 'M' : 'L'} ${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join(' ');
    const area = `M 0 ${zeroY} ` +
      pnl.map((v, i) => `L ${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join(' ') +
      ` L ${W} ${zeroY} Z`;

    // Breakeven (cambi di segno del payoff, interpolati)
    const bePts = [];
    for (let i = 1; i <= n; i++) {
      const a = pnl[i - 1], b = pnl[i];
      if ((a <= 0 && b > 0) || (a >= 0 && b < 0)) {
        const frac = a === b ? 0 : (0 - a) / (b - a);
        bePts.push(x(i - 1 + frac));
      }
    }
    const beSvg = bePts.map(bx =>
      `<line x1="${bx.toFixed(1)}" y1="${zeroY - 5}" x2="${bx.toFixed(1)}" y2="${+zeroY + 5}" stroke="#f1c40f" stroke-width="1.6"/>`
    ).join('');

    // Spot: posizione reale dello spot dentro il range centrato
    const spotX = (Math.max(0, Math.min(1, (spot - lo) / ((hi - lo) || 1))) * W).toFixed(1);

    const uid = 'ap' + Math.floor(Math.random() * 1e9);
    svg = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" style="pointer-events:none;display:block;">` +
          `<rect x="0" y="0" width="${W}" height="${H}" rx="5" fill="#0c0e12"/>` +
          `<defs>` +
          `<clipPath id="${uid}pos"><rect x="0" y="0" width="${W}" height="${zeroY}"/></clipPath>` +
          `<clipPath id="${uid}neg"><rect x="0" y="${zeroY}" width="${W}" height="${H - zeroY}"/></clipPath>` +
          `</defs>` +
          `<path d="${area}" fill="#2ecc71" fill-opacity="0.30" clip-path="url(#${uid}pos)"/>` +
          `<path d="${area}" fill="#e74c3c" fill-opacity="0.30" clip-path="url(#${uid}neg)"/>` +
          `<line x1="0" y1="${zeroY}" x2="${W}" y2="${zeroY}" stroke="#2a2f3a" stroke-width="1"/>` +
          beSvg +
          `<line x1="${spotX}" y1="0" x2="${spotX}" y2="${H}" stroke="#4f8cff" stroke-width="1" stroke-dasharray="3,3" opacity="0.9"/>` +
          `<path d="${curva}" fill="none" stroke="#e6e8ee" stroke-width="1.4" stroke-linejoin="round"/>` +
          `</svg>`;
  } catch (e) {
    svg = '';
  } finally {
    // Ripristina SEMPRE il contesto della pagina corrente
    if (ripStrumento) ripStrumento();
    campi.forEach(id => {
      const e = el(id);
      if (e) {
        if (e.type === 'checkbox') e.checked = bk[id];
        else e.value = bk[id];
      }
    });
    stato.schede = bkStato.schede;
    stato.attiva = bkStato.attiva;
    stato.cash = bkStato.cash;
  }
  return svg;
}

// Conto mostrato nella finestra Carica/Elimina: 'reale' | 'demo' | 'nc' (da classificare)
let contoLista = 'reale';
const CONTI_LISTA = [
  { id: 'reale', label: 'Reali', vuoto: 'nessuna strategia reale' },
  { id: 'demo',  label: 'Demo',  vuoto: 'nessuna strategia demo' },
  { id: 'nc',    label: 'Da classificare', vuoto: 'nessuna strategia da classificare' }
];
// Conto di una strategia salvata: assente nei salvataggi precedenti = da classificare
function contoDi(dati) {
  const c = dati && dati.conto;
  return (c === 'reale' || c === 'demo') ? c : 'nc';
}

// Contratti dell'ultima scheda di una strategia salvata, mostrati nell'elenco sotto il nome:
// «ZC ×50», oppure «MES ×5 · NES ×0.5» dal più grande se sono più d'uno (righe spente escluse).
// Per le azioni solo «Azioni»: il ticker non è salvato.
function contrattiStrategia(dati) {
  if (!Array.isArray(dati.schede) || !dati.schede.length) return '';
  const s = migraScheda(dati.schede[dati.schede.length - 1]);
  const usati = new Set();
  if ((s.opzioni || []).some(o => o.attivo !== false)) usati.add(s.strumentoOpzioni);
  COLONNE_FUT.forEach(c => {
    if ((s[c] || []).some(m => m.attivo !== false && m.quantita > 0)) usati.add(s['tipo' + c]);
  });
  if (!usati.size) usati.add(s.strumentoOpzioni);
  if (dati.modalitaGlobale === 'azioni' || usati.has('AZIONI') || usati.has('X')) return 'Azioni';
  return [...usati].filter(t => MOLTIPLICATORI[t])
    .sort((a, b) => MOLTIPLICATORI[b] - MOLTIPLICATORI[a])
    .map(t => t + ' ×' + MOLTIPLICATORI[t]).join(' · ');
}

async function renderListaSalvate(filtro) {
  const nomi = await listaSalvate();
  // Dati scaricati una sola volta: servono al conto di ogni strategia e alle anteprime
  const datiPerNome = nomi.length ? await mappaSalvatiDati() : {};
  contoLista = disegnaListaSalvate(nomi, datiPerNome, filtro, contoLista, el('modalContoTabs'), el('modalListaStrategie'));
  if (typeof window.aggiornaElencoVista === 'function') window.aggiornaElencoVista(nomi, datiPerNome); // telefono (viste.js)
}

// Schede Reali / Demo / Da classificare e righe delle strategie: per la finestra «Carica / Elimina»
// e, sul telefono, per la vista Strategie. Restituisce il conto mostrato
function disegnaListaSalvate(nomi, datiPerNome, filtro, conto, tabs, box) {
  const f = (filtro || '').trim().toLowerCase();
  const conteggi = { reale: 0, demo: 0, nc: 0 };
  nomi.forEach(n => { conteggi[contoDi(datiPerNome[n])]++; });
  // La scheda «Da classificare» compare solo se contiene qualcosa
  if (conto === 'nc' && !conteggi.nc) conto = 'reale';
  if (tabs) {
    tabs.innerHTML = '';
    CONTI_LISTA.forEach(c => {
      if (c.id === 'nc' && !conteggi.nc) return;
      const attiva = c.id === conto;
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'conto-tab conto-tab-' + c.id + (attiva ? ' attiva' : '');
      b.dataset.conto = c.id;
      b.setAttribute('role', 'tab');
      b.setAttribute('aria-selected', attiva ? 'true' : 'false');
      b.innerHTML = c.label + ' <span class="conto-tab-n">' + conteggi[c.id] + '</span>';
      tabs.appendChild(b);
    });
  }
  const voce = CONTI_LISTA.find(c => c.id === conto) || CONTI_LISTA[0];
  const visibili = nomi.filter(n => contoDi(datiPerNome[n]) === conto && (!f || n.toLowerCase().includes(f)));

  if (box) {
    box.innerHTML = '';
    if (!visibili.length) {
      const vuoto = document.createElement('div');
      vuoto.className = 'strategia-empty';
      vuoto.textContent = !nomi.length
        ? (getSupabase() ? '— nessuna strategia nel cloud —' : '— nessuna strategia salvata —')
        : (f ? '— nessun risultato —' : '— ' + voce.vuoto + ' —');
      box.appendChild(vuoto);
    } else {
      visibili.forEach(n => {
        const r = document.createElement('button');
        r.type = 'button';
        r.className = 'strategia-row';
        r.dataset.nome = n;
        const nm = document.createElement('span');
        nm.className = 'strategia-nome';
        nm.textContent = n;
        const testi = document.createElement('span');
        testi.className = 'strategia-testi';
        testi.appendChild(nm);
        r.appendChild(testi);
        const dati = datiPerNome[n];
        const contratti = dati ? contrattiStrategia(dati) : '';
        if (contratti) {
          const ct = document.createElement('span');
          ct.className = 'strategia-contratti';
          ct.textContent = contratti;
          ct.title = 'Contratto e moltiplicatore (ultima scheda)';
          testi.appendChild(ct);
        }
        // Strategie reali che concorrono al target mensile
        if (dati && dati.target === true && contoDi(dati) === 'reale') {
          const tg = document.createElement('span');
          tg.className = 'strategia-target';
          tg.textContent = 'TARGET';
          tg.title = 'Conta nel target mensile';
          r.appendChild(tg);
        }
        if (dati) {
          const wrap = document.createElement('span');
          wrap.className = 'strategia-spark';
          const ultima = (Array.isArray(dati.schede) && dati.schede.length)
            ? dati.schede[dati.schede.length - 1] : null;
          const nomeScheda = (ultima && ultima.nome) || 'Matrice';
          wrap.title = 'Anteprima payoff a scadenza (' + nomeScheda + ') · linea azzurra = spot · tacche gialle = breakeven';
          wrap.innerHTML = sparklineSvg(dati);
          r.appendChild(wrap);
        }
        box.appendChild(r);
      });
    }
  }
  return conto;
}

// conto: 'reale' | 'demo' scelto nella finestra di salvataggio; assente = apre la finestra
// inTarget: spunta «Conta nel target mensile» della finestra (assente = invariata);
// vale solo per il conto Reale: con Demo la strategia non conta mai nel target
async function salvaConNome(nome, conto, inTarget) {
  if (!stato.modalita) {
    mostraStatus('Scegli prima un asset (azioni / indici / commodities)', true);
    if (el('modalitaGlobale')) el('modalitaGlobale').focus();
    return;
  }
  nome = (nome || '').trim();
  const input = el('nomeStrategia');
  if (!nome) { mostraStatus('Inserisci un nome (es. AMZN)', true); if (input) input.focus(); return; }
  if (!(await richiediAccesso('Accedi per salvare «' + nome + '» nel cloud.'))) return;
  // Ogni strategia salvata va in un conto: si sceglie nella finestra di salvataggio
  if (conto !== 'reale' && conto !== 'demo') {
    if (typeof apriSceltaConto === 'function') apriSceltaConto(nome);
    return;
  }
  const nomeConto = conto === 'demo' ? 'Demo' : 'Reale';
  const salvatoIl = new Date().toISOString();

  const map = leggiSalvatiLocal();
  const esisteLocale = !!(map[nome] && map[nome].dati);
  let esisteCloud = false;
  const sb = getSupabase();
  if (sb) {
    try {
      const { data } = await sb.from('strategie').select('nome').eq('nome', nome).maybeSingle();
      esisteCloud = !!(data && data.nome);
    } catch (e) { /* ignore */ }
  }
  if ((esisteLocale || esisteCloud) && !confirm('Esiste già una strategia "' + nome + '".\nSovrascriverla con i dati correnti?')) {
    mostraStatus('Salvataggio annullato', true);
    return;
  }
  // Confermato: la strategia aperta passa al conto scelto (etichetta REALE / DEMO)
  stato.conto = conto;
  stato.target = conto === 'reale' && (inTarget !== undefined ? !!inTarget : !!stato.target);
  if (typeof aggiornaConto === 'function') aggiornaConto();
  autosalva();
  const dati = raccogliDati();

  map[nome] = { salvatoIl: salvatoIl, dati: dati };
  try { scriviSalvatiLocal(map); }
  catch (e) { mostraStatus('Errore salvataggio locale', true); return; }

  if (sb) {
    try {
      // Aggiorna la riga se c'è, altrimenti la crea. Si controlla la riga restituita: con i
      // permessi per utente una modifica non ammessa non dà errore, semplicemente non tocca niente.
      const tabella = sb.from('strategie');
      const { data, error } = esisteCloud
        ? await tabella.update({ dati: dati, salvato_il: salvatoIl }).eq('nome', nome).select('nome')
        : await tabella.insert({ nome: nome, dati: dati, salvato_il: salvatoIl }).select('nome');
      if (error) throw error;
      if (!data.length) throw new Error('nessuna riga salvata');
      mostraStatus('✓ "' + nome + '" salvata nel cloud · ' + nomeConto);
      if (typeof window.segnaSalvata === 'function') window.segnaSalvata(); // telefono (viste.js)
    } catch (e) {
      mostraStatus('Salvata in locale; cloud non raggiungibile', true);
    }
  } else {
    mostraStatus('✓ Strategia "' + nome + '" salvata · ' + nomeConto);
  }
  await renderListaSalvate();
  // Target mensile: ricalcola le operazioni in corso
  if (window.targetMensile) window.targetMensile.ricarica();
}

async function caricaSalvato(nome) {
  const sb = getSupabase();
  if (sb) {
    try {
      const { data, error } = await sb
        .from('strategie')
        .select('nome, dati, salvato_il')
        .eq('nome', nome)
        .maybeSingle();
      if (error) throw error;
      if (data && data.dati) {
        applicaDati(data.dati);
        const map = leggiSalvatiLocal();
        map[nome] = { salvatoIl: data.salvato_il || new Date().toISOString(), dati: data.dati };
        scriviSalvatiLocal(map);
        if (el('nomeStrategia')) el('nomeStrategia').value = nome;
        renderTabs(); renderScheda();
        if (typeof window.vistaDopoCaricamento === 'function') window.vistaDopoCaricamento(true);
        await renderListaSalvate();
        mostraStatus('✓ "' + nome + '" caricata dal cloud');
        return;
      }
    } catch (e) {
      // fallback locale
    }
  }

  const entry = leggiSalvatiLocal()[nome];
  if (!entry || !entry.dati) { mostraStatus('Strategia non trovata', true); return; }
  applicaDati(entry.dati);
  if (el('nomeStrategia')) el('nomeStrategia').value = nome;
  renderTabs(); renderScheda();
  if (typeof window.vistaDopoCaricamento === 'function') window.vistaDopoCaricamento(true);
  await renderListaSalvate();
  mostraStatus('✓ "' + nome + '" caricata');
}

// Ritorna true solo se la strategia è stata eliminata (false se l'utente annulla)
async function eliminaSalvato(nome) {
  if (!nome) return false;
  if (!confirm('Eliminare la strategia salvata "' + nome + '"?\n\n(Dopo l\'eliminazione la pagina di lavoro viene azzerata, come con «Reset».)')) return false;

  const map = leggiSalvatiLocal();
  delete map[nome];
  scriviSalvatiLocal(map);

  const sb = getSupabase();
  if (sb) {
    try {
      const { error } = await sb.from('strategie').delete().eq('nome', nome);
      if (error) throw error;
      mostraStatus('✓ "' + nome + '" eliminata dal cloud');
    } catch (e) {
      mostraStatus('Eliminata in locale; cloud non aggiornato', true);
    }
  } else {
    mostraStatus('✓ "' + nome + '" eliminata');
  }
  await renderListaSalvate();
  // Target mensile: ricalcola le operazioni in corso
  if (window.targetMensile) window.targetMensile.ricarica();
  return true;
}

// ============================================================
// EXPORT / IMPORT FILE JSON
// ============================================================
function esportaFile() {
  if (!stato.modalita) {
    mostraStatus('Scegli prima un asset (azioni / indici / commodities)', true);
    if (el('modalitaGlobale')) el('modalitaGlobale').focus();
    return;
  }
  const nome = (el('nomeStrategia') && el('nomeStrategia').value.trim()) || 'strategia';
  const payload = {
    formato: 'mastering-strategia', versione: 1,
    nome, esportatoIl: new Date().toISOString(),
    dati: raccogliDati()
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  const oggi = new Date().toISOString().slice(0, 10);
  a.download = 'mastering-' + nome.replace(/[^a-z0-9_-]+/gi, '_') + '-' + oggi + '.json';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(a.href);
  mostraStatus('✓ File esportato');
}

function importaDaJson(testo) {
  const obj = JSON.parse(testo);
  const dati = (obj && obj.formato === 'mastering-strategia') ? obj.dati : obj;
  if (!dati || !Array.isArray(dati.schede)) throw new Error('formato non riconosciuto');
  applicaDati(dati);
  if (el('nomeStrategia') && obj && obj.nome) el('nomeStrategia').value = obj.nome;
  renderTabs(); renderScheda(); renderListaSalvate();
  if (typeof window.vistaDopoCaricamento === 'function') window.vistaDopoCaricamento();
  mostraStatus('✓ Strategia importata');
}

// [RIMOSSA: importaDaInputFile — duplicato di quella in eventi.js (caricato dopo,
//  quindi vinceva a runtime). La versione in eventi.js è più robusta: ha il guard
//  `if (!file) return`, gestisce `reader.onerror` e usa un messaggio d'errore più chiaro.]

// Migrazione di una scheda (dati vecchi/corrotti non rompono nulla)
// v30 — chiusure FIFO: le chiusure legacy (una per riga) diventano eventi a riga fissa
// e le vecchie quantità sulle righe vengono azzerate, così non si contano due volte.
function migraChiusureColonna(s, col, rows) {
  // Formato intermedio (elenco di chiusure per colonna): si applica alle righe e si elimina l'elenco
  if (Array.isArray(s['chiusure' + col])) {
    const eventi = s['chiusure' + col];
    eventi.filter(ev => ev.lotIdx !== undefined && ev.lotIdx !== null).forEach(ev => {
      chiudiRighe(rows, ev.qta, ev.prezzo, ev.fee, ev.lotIdx);
      if (typeof ev.costo === 'number' && rows[ev.lotIdx]) rows[ev.lotIdx].chCosto = ev.costo;
    });
    eventi.filter(ev => ev.lotIdx === undefined || ev.lotIdx === null).forEach(ev => {
      chiudiRighe(rows, ev.qta, ev.prezzo, ev.fee);
    });
    return;
  }
  // Dati legacy (una chiusura per riga, campi quantitaChiusa/prezzoClose): diventano chiusure di riga
  chiusureLegacy(rows).forEach(ev => {
    chiudiRighe(rows, ev.qta, ev.prezzo, ev.fee, ev.lotIdx);
    if (typeof ev.costo === 'number' && rows[ev.lotIdx]) rows[ev.lotIdx].chCosto = ev.costo;
  });
  rows.forEach(m => {
    m.quantitaChiusa = 0;
    m.prezzoClose = 0;
    delete m.prezzoMedioChiusura;
  });
}

// Salvataggi precedenti: le colonne Front e Back si chiamavano NES e MES (e tipoNES, tipoMES,
// comprimiChiuseNES, chiusureNES, pmcOverride.NES, colonneVisibili.NES…). Restituisce una copia
// della scheda con i nomi nuovi (front, back); i nomi nuovi già presenti non vengono toccati.
function rinominaChiaviLegacy(s) {
  const n = { ...s };
  [['NES', 'front'], ['MES', 'back']].forEach(([vecchia, nuova]) => {
    ['', 'tipo', 'comprimiChiuse', 'comprimiAperte', 'chiusure'].forEach(p => {
      if (n[p + vecchia] !== undefined) {
        if (n[p + nuova] === undefined) n[p + nuova] = n[p + vecchia];
        delete n[p + vecchia];
      }
    });
    ['colonneVisibili', 'pmcOverride'].forEach(mappa => {
      if (n[mappa] && typeof n[mappa] === 'object' && n[mappa][vecchia] !== undefined) {
        n[mappa] = { ...n[mappa] };
        if (n[mappa][nuova] === undefined) n[mappa][nuova] = n[mappa][vecchia];
        delete n[mappa][vecchia];
      }
    });
  });
  return n;
}

// Tipo di una colonna quando manca nel salvataggio: la Front è NES e la Back MES (come prima), le altre non attive
function tipoColonnaPredefinito(col) {
  return col === 'front' ? 'NES' : (col === 'back' ? 'MES' : '-');
}

function migraScheda(s) {
  s = rinominaChiaviLegacy(s);
  // Le colonne presenti sono quelle della modalità del salvataggio (front/back…, azioni,
  // commodities_front/back); senza nessuna colonna (dati molto vecchi) valgono Front e Back.
  // Le colonne si portano sulla modalità attiva in applicaModalita (portaSchedaInModalita).
  let presenti = COLONNE_FUT.filter(c => Array.isArray(s[c]) || s['tipo' + c] !== undefined);
  if (!presenti.length) presenti = ['front', 'back'];
  const out = {};
  presenti.forEach(c => {
    const righe = Array.isArray(s[c]) ? s[c].map(migraMov) : [];
    migraChiusureColonna(s, c, righe);
    out[c] = righe;
    out['tipo' + c] = s['tipo' + c] || tipoColonnaPredefinito(c);
    // stato di compressione delle righe: deve sopravvivere al salvataggio
    out['comprimiChiuse' + c] = !!s['comprimiChiuse' + c];
    out['comprimiAperte' + c] = !!s['comprimiAperte' + c];
  });
  return {
    nome: s.nome || 'Matrice',
    ...out,
    opzioni: Array.isArray(s.opzioni) ? s.opzioni.map(migraOpz) : [],
    strumentoOpzioni: s.strumentoOpzioni || 'MES',
    // v29 — override commodities
    tickerCommodity: s.tickerCommodity || '',
    moltiplicatoreCommodity: (s.moltiplicatoreCommodity !== undefined && s.moltiplicatoreCommodity !== null)
      ? s.moltiplicatoreCommodity : null,
    // PMC letto a piattaforma per colonna (vuoto = PMC calcolato dalle righe)
    pmcOverride: (s.pmcOverride && typeof s.pmcOverride === 'object') ? { ...s.pmcOverride } : {},
    // parametri di mercato della scheda (spot, vol, tassi, cash, date)
    par: (s.par && typeof s.par === 'object') ? { ...s.par } : null,
    // VIX e future VIX a due mesi del giorno della scheda, solo se inseriti (copertura.js)
    ...(s.vixOggi > 0 ? { vixOggi: Number(s.vixOggi) } : {}),
    ...(s.vixFuturo > 0 ? { vixFuturo: Number(s.vixFuturo) } : {}),
    // POP calcolata l'ultima volta che la scheda era attiva: serve al confronto
    // «vs <precedente>» della comparazione anche dopo aver riaperto la strategia
    popUltima: (typeof s.popUltima === 'number' && isFinite(s.popUltima)) ? s.popUltima : null,
    // Front/Back
    basis: (s.basis !== undefined && s.basis !== null) ? s.basis : 0,
    volAtmBack: (s.volAtmBack !== undefined && s.volAtmBack !== null) ? s.volAtmBack : '',
    toggleBackView: s.toggleBackView !== false,
    // filtro "Solo aperte": deve sopravvivere al salvataggio
    soloAperte: !!s.soloAperte,
    // colonne futures da mostrare (solo visualizzazione); assente = valori predefiniti
    colonneVisibili: (s.colonneVisibili && typeof s.colonneVisibili === 'object') ? { ...s.colonneVisibili } : null,
    // «Comprimi chiuse» della tabella opzioni
    ...(s.opzioniChiuseCompresse ? { opzioniChiuseCompresse: true } : {}),
    // compressioni cambiate proprio in questa scheda: le altre seguono la precedente (schede.js)
    ...Object.fromEntries(Object.keys(s).filter(k => k.startsWith(CAMBIO) && s[k]).map(k => [k, true])),
    // storico del Cash (cash.js): assente finché non serve, il numero è in par.cash
    ...(Array.isArray(s.movimentiCash) && s.movimentiCash.length
      ? { movimentiCash: s.movimentiCash.filter(m => m && typeof m === 'object').map(migraMovimentoCash) } : {})
  };
}

function migraMovimentoCash(m) {
  const v = parseFloat(m.v) || 0;
  const base = {
    id: String(m.id || ''), nome: String(m.nome || ''), v,
    data: /^\d{4}-\d{2}-\d{2}$/.test(m.data) ? m.data : ''
  };
  if (m.tipo !== 'opzione') return { ...base, tipo: 'mano' };
  return { ...base, tipo: 'opzione', motivo: MOTIVI_CASH[m.motivo] ? m.motivo : 'scaduta', calc: isFinite(parseFloat(m.calc)) ? parseFloat(m.calc) : v };
}
// v30 — Migrazione movimento:
// - Rimuove i campi obsoleti (dataOpen, dataClose).
// - Converte feeOpen + feeClose in un'unica fee di riga.
// - Rimuove i flag di "manuale" non più necessari.
function migraMov(m) {
  // compatibilità prezzo (vecchia chiave "prezzo")
  if (m.prezzoPulito === undefined) m.prezzoPulito = m.prezzo || 0;
  delete m.prezzo;
  if (m.attivo === undefined) m.attivo = true;

  // fee: se esistono feeOpen/feeClose li somma in fee, poi li elimina
  if (m.fee === undefined) {
    const fo = (typeof m.feeOpen === 'number') ? m.feeOpen : 0;
    const fc = (typeof m.feeClose === 'number') ? m.feeClose : 0;
    m.fee = fo + fc;
  }
  delete m.feeOpen;
  delete m.feeClose;
  delete m.feeOpenManuale;
  delete m.feeCloseManuale;

  // date: eliminate (non più usate)
  delete m.dataOpen;
  delete m.dataClose;

  return m;
}

function migraOpz(o) {
  return {
    attivo: o.attivo !== false,
    strumento: o.strumento || 'MES',
    lato: o.lato === 'BACK' ? 'BACK' : 'FRONT',
    pos: o.pos || 'SELL',
    tipo: o.tipo || 'PUT',
    qta: o.qta || 0,
    assgn: !!o.assgn,
    strike: o.strike || 0,
    premio: o.premio || 0,
    vol: o.vol || 0,
    scadenza: o.scadenza || '',
    rlzd: (o.rlzd === undefined || o.rlzd === null) ? '' : o.rlzd,
    stato: o.stato === 'CHIUSA' ? 'CHIUSA' : 'APERTA',
    ...migraEsito(o)
  };
}

// Scadenza registrata (assegnazione.js) o chiusura prima (chiusura.js): c'è solo sulle opzioni chiuse
function migraEsito(o) {
  const e = o.esito;
  if (!e || typeof e !== 'object' || o.stato !== 'CHIUSA') return {};
  const esito = {
    tipo: e.tipo === 'assegnata' || e.tipo === 'chiusa' ? e.tipo : 'scaduta',
    id: String(e.id || ''), px: parseFloat(e.px) || null, cash: parseFloat(e.cash) || 0
  };
  if (esito.tipo === 'chiusa') {
    esito.px = esito.px || 0; // chiusa a zero: prezzo vero, non mancante
    esito.data = /^\d{4}-\d{2}-\d{2}$/.test(e.data) ? e.data : '';
    if (e.parte) esito.parte = true;
  }
  if (esito.tipo === 'assegnata') { esito.dir = e.dir === 'SHORT' ? 'SHORT' : 'LONG'; esito.q = parseFloat(e.q) || 0; }
  if (parseFloat(e.pmc) > 0) esito.pmc = parseFloat(e.pmc);
  return { esito };
}

function reset(senzaConferma) {
  if (!senzaConferma && !confirm('Vuoi davvero azzerare tutti i dati?\n\nIl foglio tornerà completamente vuoto, pronto per nuovi inserimenti.\nDovrai scegliere di nuovo l\'asset (azioni / indici / commodities).')) return;
  // Annulla un autosalvataggio in sospeso: non deve riscrivere i dati vecchi
  clearTimeout(autosaveTimer);
  autosaveTimer = null;
  localStorage.removeItem(STORAGE_KEY);
  STORAGE_KEYS_LEGACY.forEach(k => localStorage.removeItem(k));
  // Nuovo foglio: nessuna modalità → UI bloccata fino a «Scegli asset»
  stato.modalita = '';
  if (el('modalitaGlobale')) el('modalitaGlobale').value = '';
  stato.schede = [{
    nome: 'Matrice',
    tipofront: '-', tipoback: '-',
    front: [], back: [],
    tipofront_2: '-', tipoback_2: '-', front_2: [], back_2: [],
    opzioni: [],
    strumentoOpzioni: '-',
    colonneVisibili: { front: false, front_2: false, back: false, back_2: false },
    tickerCommodity: '',
    moltiplicatoreCommodity: null,
    basis: 0,
    volAtmBack: '',
    soloAperte: false,
    toggleBackView: true
  }];
  stato.attiva = 0;
  el('prezzoSpot').value = '';
  el('riskFree').value = 0;
  el('volAtm').value = '';
  // Campi che prima restavano valorizzati dopo il reset
  if (el('volStorica')) el('volStorica').value = '';
  if (el('margineInput')) el('margineInput').value = '';
  if (el('basisInput')) el('basisInput').value = 0;
  if (el('volAtmBack')) el('volAtmBack').value = '';
  if (el('soloAperteToggle')) el('soloAperteToggle').checked = false;
  if (el('divYield')) el('divYield').value = 0;
  el('cash').value = 0;
  stato.cash = 0;
  aggiornaStileCash();
  stato.note = '';
  if (typeof aggiornaPulsanteNote === 'function') aggiornaPulsanteNote();
  stato.conto = '';
  stato.target = false;
  stato.coperturaVix = '';
  if (typeof aggiornaConto === 'function') aggiornaConto();
  const oggi = dataOggiIso();
  if (el('dataAnalisiIniziale')) el('dataAnalisiIniziale').value = oggi;
  el('dataAnalisi').value = oggi;
  if (typeof impostaOraAnalisiLive === 'function') impostaOraAnalisiLive(true);
  if (typeof chartView !== 'undefined') {
    chartView.xMin = null; chartView.xMax = null;
    chartView.baseMin = null; chartView.baseMax = null;
    chartView.userMoved = false;
    chartView._sig = null;
  }
  // Nuova operazione da zero: Scenario chiuso e comandi del grafico
  // come all'apertura dell'app (greche, breakeven, strike, Dev. std spenti; curve P&L accese)
  if (typeof window.chiudiScenario === 'function') window.chiudiScenario();
  ['showExpiryCorrente', 'showNowCorrente', 'showExpiryPrecedente', 'showNowPrecedente',
   'showBE', 'showStrike', 'showSigmaUI', 'showGrecaDelta', 'showGrecaGamma', 'showGrecaVega',
   'showGrecaTheta', 'showGrecaVanna', 'showGrecaCharm', 'showGrecaPop', 'showGrecheDollari'].forEach(id => {
    const c = el(id);
    if (c) c.checked = c.defaultChecked;
  });
  if (el('showSigma') && el('showSigmaUI')) el('showSigma').checked = !el('showSigmaUI').checked; // ponte Dev. std (logica inversa)
  if (el('nSD')) el('nSD').value = '2';
  if (typeof window.aggiornaEtichetteVisioni === 'function') window.aggiornaEtichetteVisioni();
  if (el('nomeStrategia')) el('nomeStrategia').value = '';
  // Svuota esplicitamente i select globali: applicaModalita('') blocca l'UI
  // ma non ripulisce i valori precedenti.
  if (el('tipofront')) el('tipofront').value = '';
  if (el('tipoback')) el('tipoback').value = '';
  if (el('strumentoOpzioni')) el('strumentoOpzioni').value = '';
  renderListaSalvate('');
  renderTabs();
  if (typeof applicaModalita === 'function') applicaModalita('');
  renderScheda();
  // Con modalità vuota applicaModalita('') non ridisegna nulla: svuota
  // esplicitamente tabelle futures, opzioni, riepilogo e grafico
  colonneVista().forEach(c => renderMovimenti(c));
  renderOpzioni();
  calcolaTutto();
  // Salva subito il foglio vuoto (senza asset): al riavvio resta su «Scegli asset»
  salva(true);
  mostraStatus('✓ Foglio azzerato — scegli un asset');
}
let statusTimer = null;
function mostraStatus(txt, err) {
  const s = el('saveStatus');
  s.textContent = txt;
  s.style.color = err ? 'var(--red)' : 'var(--green)';
  s.classList.add('show');
  clearTimeout(statusTimer);
  statusTimer = setTimeout(() => s.classList.remove('show'), 1800);
}
