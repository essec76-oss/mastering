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
    tipoNES: el('tipoNES').value,
    tipoMES: el('tipoMES').value,
    attiva: stato.attiva,
    schede: stato.schede,
    // Appunti della strategia (pulsante «Note»)
    note: stato.note || '',
    // Conto della strategia: 'reale' | 'demo' ('' = non ancora scelto)
    conto: stato.conto || '',
    // Calendario: visibilità (casella «Mostra nel calendario»)
    calendario: !!stato.calendario,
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
  const t = s.tipoNES || s.tipoMES || '';
  // Tutti i ticker del catalogo commodities (non solo ZW): COMMODITIES è in eventi.js,
  // già caricato quando si apre un salvataggio
  if (t === 'custom' || (typeof COMMODITIES !== 'undefined' && COMMODITIES[t])) return 'futures-commodities';
  if (t === 'NES' || t === 'MES' || t === 'ES') return 'futures-indici';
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
    // Una strategia aperta parte sempre senza scenario attivo
    if (typeof window.azzeraScenari === 'function') window.azzeraScenari();
    if (typeof dati.prezzoSpot === 'number') el('prezzoSpot').value = dati.prezzoSpot;
    if (typeof dati.riskFree === 'number') el('riskFree').value = dati.riskFree;
    if (typeof dati.volAtm === 'number') el('volAtm').value = dati.volAtm || '';
    if (typeof dati.divYield === 'number' && el('divYield')) el('divYield').value = dati.divYield;
    if (typeof dati.cash === 'number') { el('cash').value = dati.cash; stato.cash = dati.cash; aggiornaStileCash(); }
    if (typeof dati.dataAnalisiIniziale === 'string' && dati.dataAnalisiIniziale && el('dataAnalisiIniziale')) {
      el('dataAnalisiIniziale').value = dati.dataAnalisiIniziale;
    }
    if (typeof dati.dataAnalisi === 'string' && dati.dataAnalisi) el('dataAnalisi').value = dati.dataAnalisi;
    // Note: ogni strategia ha le sue (assenti nei salvataggi vecchi = nessuna nota)
    stato.note = (typeof dati.note === 'string') ? dati.note : '';
    if (typeof aggiornaPulsanteNote === 'function') aggiornaPulsanteNote();
    // Conto Reale/Demo: i salvataggi precedenti non lo hanno (= da classificare)
    stato.conto = (dati.conto === 'reale' || dati.conto === 'demo') ? dati.conto : '';
    if (typeof aggiornaConto === 'function') aggiornaConto();
    // Calendario: assente nei salvataggi precedenti = non visibile
    stato.calendario = dati.calendario === true;

    // Schede: prima carica lo stato, poi applica la modalità (che sistema i select globali)
    if (Array.isArray(dati.schede) && dati.schede.length) {
      stato.schede = dati.schede.map(migraScheda);
    } else if (Array.isArray(dati.NES) || Array.isArray(dati.MES) || Array.isArray(dati.opzioni)) {
      stato.schede = [migraScheda({
        nome: 'Matrice',
        tipoNES: dati.tipoNES || 'NES',
        tipoMES: dati.tipoMES || 'MES',
        NES: dati.NES, MES: dati.MES,
        opzioni: dati.opzioni,
        strumentoOpzioni: dati.strumentoOpzioni || 'MES'
      })];
    }
    stato.attiva = Math.max(0, Math.min(stato.schede.length - 1, dati.attiva || 0));
    aggiornaHeaderBack(schedaAttiva());

    // v28 — Determina la modalità da ripristinare.
    // Modalità salvata vuota ('' dopo un Reset) = foglio senza asset: resta su «Scegli asset».
    // Solo i salvataggi precedenti alla v28 (campo assente) deducono la modalità.
    const modSalvata = (dati.modalitaGlobale === '')
      ? ''
      : (dati.modalitaGlobale || deduciModalita(stato.schede[stato.attiva] || dati));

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
    _sbClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  }
  return _sbClient;
}

async function testaConnessioneSupabase() {
  if (!supabaseConfigurato()) return;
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
                 'strumentoOpzioni', 'tipoNES', 'tipoMES', 'cash'];
  const bk = {};
  campi.forEach(id => {
    const e = el(id);
    if (e) bk[id] = (e.type === 'checkbox') ? e.checked : e.value;
  });
  const bkStato = {
    schede: stato.schede, attiva: stato.attiva, cash: stato.cash
  };

  let svg = '';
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
    if (el('strumentoOpzioni')) el('strumentoOpzioni').value = s0.strumentoOpzioni || 'MES';
    if (el('tipoNES')) el('tipoNES').value = s0.tipoNES || 'NES';
    if (el('tipoMES')) el('tipoMES').value = s0.tipoMES || 'MES';

    // Calcola il payoff a scadenza usando la stessa centratura del grafico
    // principale: si aggancia a breakeven e struttura (strike/medie) della
    // strategia, così l'anteprima è sempre centrata su ciò che conta.
    const scheda = s0;
    const rc = calcolaTutteLeColonne(scheda);
    const spot = (parNum('spot') > 0) ? parNum('spot') : ((dati.prezzoSpot > 0) ? dati.prezzoSpot : 100);
    const scan = scanRangeForBE(spot);
    const bes = findBreakevensRobust(scheda, spot, scan.minS, scan.maxS, rc);
    const rng = centeredChartRange(spot, bes);
    const lo = rng.minS, hi = rng.maxS;
    const n = 60;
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

async function renderListaSalvate(filtro) {
  const nomi = await listaSalvate();
  const f = (filtro || '').trim().toLowerCase();
  // Dati scaricati una sola volta: servono al conto di ogni strategia e alle anteprime
  const datiPerNome = nomi.length ? await mappaSalvatiDati() : {};
  const conteggi = { reale: 0, demo: 0, nc: 0 };
  nomi.forEach(n => { conteggi[contoDi(datiPerNome[n])]++; });
  // La scheda «Da classificare» compare solo se contiene qualcosa
  if (contoLista === 'nc' && !conteggi.nc) contoLista = 'reale';
  const tabs = el('modalContoTabs');
  if (tabs) {
    tabs.innerHTML = '';
    CONTI_LISTA.forEach(c => {
      if (c.id === 'nc' && !conteggi.nc) return;
      const attiva = c.id === contoLista;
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
  const voce = CONTI_LISTA.find(c => c.id === contoLista) || CONTI_LISTA[0];
  const visibili = nomi.filter(n => contoDi(datiPerNome[n]) === contoLista && (!f || n.toLowerCase().includes(f)));

  const box = el('modalListaStrategie');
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
        r.appendChild(nm);
        const dati = datiPerNome[n];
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
}

// ============================================================
// CALENDARIO — fotografia della scheda aperta alla data di analisi impostata:
// dati di ingresso (data, S, Vol ATM, margine, opzioni) e risultati calcolati
// (max profitto e max perdita a scadenza, P&L a scadenza allo spot, POP, BE,
// distanza in σ, delta, theta).
// Usata da fotografiaSchedaDaDati per le righe del calendario.
// ============================================================
function fotografiaCalendario(nome) {
  const scheda = schedaAttiva();
  const rc = calcolaTutteLeColonne(scheda);
  const num = id => { const v = parseFloat(el(id) && el(id).value); return isFinite(v) ? v : null; };
  const fin = v => (typeof v === 'number' && isFinite(v)) ? v : null;
  const spot = num('prezzoSpot');
  const data = (el('dataAnalisi') && el('dataAnalisi').value) || dataOggiIso();
  const opz = (scheda.opzioni || []).filter(o => o.attivo !== false && (parseFloat(o.qta) || 0) > 0);
  // Scadenza: la più lontana tra le opzioni aperte (sulle commodities ce n'è una sola)
  const scadenze = opz.filter(o => o.stato !== 'CHIUSA').map(o => o.scadenza).filter(Boolean).sort();
  const scadenza = scadenze.length ? scadenze[scadenze.length - 1] : '';
  const dte = scadenza ? Math.round((Date.parse(scadenza) - Date.parse(data)) / 86400000) : null;
  const f = {
    nome: nome || '',   // strategia a cui appartiene la fotografia
    data, dataInizio: (el('dataAnalisiIniziale') && el('dataAnalisiIniziale').value) || '',
    spot, volAtm: num('volAtm'), margine: num('margineInput'), scadenza, dte,
    pnlScadenza: null, maxProfitto: null, maxPerdita: null,
    pop: null, be: [], sigma: null, beSigma: null, delta: null, theta: null,
    scheda: scheda.nome || '',
    opzioni: opz.map(o => ({
      strumento: o.strumento, pos: o.pos, tipo: o.tipo, qta: o.qta, strike: o.strike,
      premio: o.premio, vol: o.vol, scadenza: o.scadenza, stato: o.stato, rlzd: o.rlzd
    }))
  };
  if (!(spot > 0)) return f;
  try {
    const scan = scanRangeForBE(spot);
    f.be = (findBreakevensRobust(scheda, spot, scan.minS, scan.maxS, rc) || []).filter(b => isFinite(b));
    const p = calcolaPOP(scheda, spot, f.be, rc, scan.minS, scan.maxS);
    f.pop = p ? fin(p.total) : null;
    f.pnlScadenza = fin(pnlCombinatoAt(scheda, spot, 'expiry', rc));
    // Estremi del payoff a scadenza (Infinity / -Infinity = illimitati)
    const an = analisiPayoffScadenza(scheda, spot, rc);
    if (an) { f.maxProfitto = an.maxProfitto; f.maxPerdita = an.maxPerdita; }
    const sb = sigmaBandsAt(spot, rc);
    if (sb && sb.s1 > 0) {
      f.sigma = sb.s1;
      // Distanza in σ del breakeven più vicino allo spot (con segno)
      if (f.be.length) {
        const vicino = f.be.reduce((a, b) => Math.abs(b - spot) < Math.abs(a - spot) ? b : a);
        f.beSigma = (vicino - spot) / sb.s1;
      }
    }
    const g = grecheTotaliAt(scheda, spot, rc);
    if (g) { f.delta = fin(g.delta); f.theta = fin(g.theta); }
  } catch (e) { /* fotografia parziale: restano i dati di ingresso */ }
  return f;
}

// CALENDARIO — fotografia di una scheda di una strategia salvata, con i prezzi
// salvati in quella scheda (S, Vol ATM, tassi, margine):
//   quando = 'iniziale' → data di analisi = data iniziale della strategia (Matrice)
//   quando = 'oggi'     → data di analisi = oggi (POP, DTE, σ seguono i giorni)
// Calcolata in un contesto temporaneo (come le anteprime): la pagina non cambia.
function fotografiaSchedaDaDati(dati, nome, idxScheda, quando) {
  if (!dati || !Array.isArray(dati.schede) || !dati.schede.length) return null;
  const campi = ['prezzoSpot', 'riskFree', 'volAtm', 'divYield', 'dataAnalisi', 'dataAnalisiIniziale',
                 'margineInput', 'strumentoOpzioni', 'tipoNES', 'tipoMES', 'cash'];
  const bk = {};
  campi.forEach(id => { const e = el(id); if (e) bk[id] = e.value; });
  const bkStato = { schede: stato.schede, attiva: stato.attiva, cash: stato.cash };
  // Primo valore presente tra quelli indicati (scheda, poi strategia), altrimenti vuoto
  const primo = (...xs) => { for (const x of xs) if (x !== undefined && x !== null && x !== '') return x; return ''; };
  const metti = (id, v) => { if (el(id)) el(id).value = v; };
  let f = null;
  try {
    stato.schede = dati.schede.map(migraScheda);
    const idx = Math.max(0, Math.min(stato.schede.length - 1, idxScheda || 0));
    stato.attiva = idx;
    const s0 = stato.schede[idx];
    const par = s0.par || {};
    const par0 = stato.schede[0].par || {};   // Matrice
    // Data iniziale della strategia: quella della Matrice
    const inizio = primo(par0.dataAnalisiIniziale, dati.dataAnalisiIniziale, par0.dataAnalisi, dati.dataAnalisi);
    metti('prezzoSpot', primo(par.spot, dati.prezzoSpot));
    metti('riskFree', primo(par.riskFree, dati.riskFree, 0));
    metti('volAtm', primo(par.volAtm, dati.volAtm));
    metti('divYield', primo(par.divYield, dati.divYield, 0));
    metti('dataAnalisiIniziale', inizio);
    // Margine della scheda; se la comparazione non lo ha, quello della Matrice
    metti('margineInput', primo(par.margine, par0.margine));
    metti('cash', primo(par.cash, dati.cash, 0));
    stato.cash = parseFloat(primo(par.cash, dati.cash, 0)) || 0;
    metti('strumentoOpzioni', s0.strumentoOpzioni || 'MES');
    metti('tipoNES', s0.tipoNES || 'NES');
    metti('tipoMES', s0.tipoMES || 'MES');
    metti('dataAnalisi', quando === 'iniziale' ? (inizio || dataOggiIso()) : dataOggiIso());
    f = fotografiaCalendario(nome);
    // Giorno in cui sono stati salvati i prezzi della scheda
    if (f) f.prezziDel = primo(par.dataAnalisi, dati.dataAnalisi);
  } catch (e) {
    f = null;
  } finally {
    campi.forEach(id => { if (el(id) && bk[id] !== undefined) el(id).value = bk[id]; });
    stato.schede = bkStato.schede;
    stato.attiva = bkStato.attiva;
    stato.cash = bkStato.cash;
  }
  return f;
}

// conto: 'reale' | 'demo' scelto nella finestra di salvataggio; assente = apre la finestra
// inCalendario: casella «Mostra nel calendario» della finestra (assente = invariato)
async function salvaConNome(nome, conto, inCalendario) {
  if (!stato.modalita) {
    mostraStatus('Scegli prima un asset (azioni / indici / commodities)', true);
    if (el('modalitaGlobale')) el('modalitaGlobale').focus();
    return;
  }
  nome = (nome || '').trim();
  const input = el('nomeStrategia');
  if (!nome) { mostraStatus('Inserisci un nome (es. AMZN)', true); if (input) input.focus(); return; }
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
  // Calendario: visibilità scelta nella finestra (le righe del calendario si
  // calcolano dalle schede della strategia: Matrice e ultima comparazione)
  if (inCalendario !== undefined) stato.calendario = !!inCalendario;
  if (typeof aggiornaConto === 'function') aggiornaConto();
  autosalva();
  const dati = raccogliDati();

  map[nome] = { salvatoIl: salvatoIl, dati: dati };
  try { scriviSalvatiLocal(map); }
  catch (e) { mostraStatus('Errore salvataggio locale', true); return; }

  if (sb) {
    try {
      const { error } = await sb
        .from('strategie')
        .upsert({ nome: nome, dati: dati, salvato_il: salvatoIl }, { onConflict: 'nome' });
      if (error) throw error;
      mostraStatus('✓ "' + nome + '" salvata nel cloud · ' + nomeConto);
    } catch (e) {
      mostraStatus('Salvata in locale; cloud non raggiungibile', true);
    }
  } else {
    mostraStatus('✓ Strategia "' + nome + '" salvata · ' + nomeConto);
  }
  await renderListaSalvate();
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

function migraScheda(s) {
  const NES = Array.isArray(s.NES) ? s.NES.map(migraMov) : [];
  const MES = Array.isArray(s.MES) ? s.MES.map(migraMov) : [];
  const front_2 = Array.isArray(s.front_2) ? s.front_2.map(migraMov) : [];
  const back_2 = Array.isArray(s.back_2) ? s.back_2.map(migraMov) : [];
  migraChiusureColonna(s, 'NES', NES);
  migraChiusureColonna(s, 'MES', MES);
  migraChiusureColonna(s, 'front_2', front_2);
  migraChiusureColonna(s, 'back_2', back_2);
  return {
    nome: s.nome || 'Matrice',
    tipoNES: s.tipoNES || 'NES',
    tipoMES: s.tipoMES || 'MES',
    NES: NES,
    MES: MES,
    // v30 — seconda Front e seconda Back (assenti nei salvataggi precedenti: tipo '-' = non attive)
    tipofront_2: s.tipofront_2 || '-',
    tipoback_2: s.tipoback_2 || '-',
    front_2: front_2,
    back_2: back_2,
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
    // Front/Back
    basis: (s.basis !== undefined && s.basis !== null) ? s.basis : 0,
    volAtmBack: (s.volAtmBack !== undefined && s.volAtmBack !== null) ? s.volAtmBack : '',
    toggleBackView: s.toggleBackView !== false,
    // stato di compressione delle righe e filtro "Solo aperte": devono sopravvivere al salvataggio
    soloAperte: !!s.soloAperte,
    comprimiChiuseNES: !!s.comprimiChiuseNES,
    comprimiAperteNES: !!s.comprimiAperteNES,
    comprimiChiuseMES: !!s.comprimiChiuseMES,
    comprimiAperteMES: !!s.comprimiAperteMES,
    comprimiChiusefront_2: !!s.comprimiChiusefront_2,
    comprimiApertefront_2: !!s.comprimiApertefront_2,
    comprimiChiuseback_2: !!s.comprimiChiuseback_2,
    comprimiAperteback_2: !!s.comprimiAperteback_2,
    // colonne futures da mostrare (solo visualizzazione); assente = valori predefiniti
    colonneVisibili: (s.colonneVisibili && typeof s.colonneVisibili === 'object') ? { ...s.colonneVisibili } : null
  };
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
    stato: o.stato === 'CHIUSA' ? 'CHIUSA' : 'APERTA'
  };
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
    tipoNES: '-', tipoMES: '-',
    NES: [], MES: [],
    tipofront_2: '-', tipoback_2: '-', front_2: [], back_2: [],
    chiusureNES: [], chiusureMES: [], chiusurefront_2: [], chiusureback_2: [],
    opzioni: [],
    strumentoOpzioni: '-',
    colonneVisibili: { NES: false, front_2: false, MES: false, back_2: false },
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
  if (typeof aggiornaConto === 'function') aggiornaConto();
  stato.calendario = false;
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
  // Nuova operazione da zero: nessuno scenario acceso e comandi del grafico
  // come all'apertura dell'app (greche, breakeven, Dev. std spenti; curve P&L accese)
  if (typeof window.azzeraScenari === 'function') window.azzeraScenari();
  ['showExpiryCorrente', 'showNowCorrente', 'showExpiryPrecedente', 'showNowPrecedente',
   'showBE', 'showSigmaUI', 'showGrecaDelta', 'showGrecaGamma', 'showGrecaVega',
   'showGrecaTheta', 'showGrecaVanna', 'showGrecaCharm', 'showGrecaPop'].forEach(id => {
    const c = el(id);
    if (c) c.checked = c.defaultChecked;
  });
  if (el('showSigma') && el('showSigmaUI')) el('showSigma').checked = !el('showSigmaUI').checked; // ponte Dev. std (logica inversa)
  if (el('nSD')) el('nSD').value = '2';
  if (typeof window.aggiornaEtichetteVisioni === 'function') window.aggiornaEtichetteVisioni();
  if (el('nomeStrategia')) el('nomeStrategia').value = '';
  // Svuota esplicitamente i select globali: applicaModalita('') blocca l'UI
  // ma non ripulisce i valori precedenti.
  if (el('tipoNES')) el('tipoNES').value = '';
  if (el('tipoMES')) el('tipoMES').value = '';
  if (el('strumentoOpzioni')) el('strumentoOpzioni').value = '';
  renderListaSalvate('');
  renderTabs();
  if (typeof applicaModalita === 'function') applicaModalita('');
  renderScheda();
  // Con modalità vuota applicaModalita('') non ridisegna nulla: svuota
  // esplicitamente tabelle futures, opzioni, riepilogo e grafico
  COLONNE_FUT.forEach(c => renderMovimenti(c));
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
