// storage.js — persistenza localStorage + strategie cloud Supabase
// Parte di Mastering (già app.js): l'ordine di caricamento è definito in index.html.
// v30 — 4 colonne: front_1, front_2, back_1, back_2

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
    attiva: stato.attiva,
    schede: stato.schede,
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

function deduciModalita(schedaODati) {
  const s = schedaODati || {};
  const t = s.tipofront_1 || s.tipoNES || s.tipoback_1 || s.tipoMES || '';
  if (typeof COMMODITIES !== 'undefined' && COMMODITIES[t]) return 'futures-commodities';
  if (t === 'NES' || t === 'MES' || t === 'ES') return 'futures-indici';
  if (t === 'X' || s.strumentoOpzioni === 'AZIONI') return 'azioni';
  return MODALITA_DEFAULT;
}

function aggiornaHeaderBack(scheda) {
  const s = scheda || {};
  if (el('basisInput')) el('basisInput').value = (s.basis !== undefined && s.basis !== null) ? s.basis : 0;
  if (el('volAtmBack')) el('volAtmBack').value = (s.volAtmBack !== undefined && s.volAtmBack !== null) ? s.volAtmBack : '';
  if (typeof aggiornaSBack === 'function') aggiornaSBack();
}

function applicaDati(dati) {
    if (typeof dati.prezzoSpot === 'number') el('prezzoSpot').value = dati.prezzoSpot;
    if (typeof dati.riskFree === 'number') el('riskFree').value = dati.riskFree;
    if (typeof dati.volAtm === 'number') el('volAtm').value = dati.volAtm || '';
    if (typeof dati.divYield === 'number' && el('divYield')) el('divYield').value = dati.divYield;
    if (typeof dati.cash === 'number') { el('cash').value = dati.cash; stato.cash = dati.cash; aggiornaStileCash(); }
    if (typeof dati.dataAnalisiIniziale === 'string' && dati.dataAnalisiIniziale && el('dataAnalisiIniziale')) {
      el('dataAnalisiIniziale').value = dati.dataAnalisiIniziale;
    }
    if (typeof dati.dataAnalisi === 'string' && dati.dataAnalisi) el('dataAnalisi').value = dati.dataAnalisi;

    if (Array.isArray(dati.schede) && dati.schede.length) {
      stato.schede = dati.schede.map(migraScheda);
    } else if (Array.isArray(dati.NES) || Array.isArray(dati.MES) || Array.isArray(dati.front_1) || Array.isArray(dati.opzioni)) {
      stato.schede = [migraScheda({
        nome: 'Matrice',
        tipoNES: dati.tipoNES || dati.tipofront_1 || 'NES',
        tipoMES: dati.tipoMES || dati.tipoback_1 || 'MES',
        NES: dati.NES || dati.front_1,
        MES: dati.MES || dati.back_1,
        front_1: dati.front_1, front_2: dati.front_2,
        back_1: dati.back_1, back_2: dati.back_2,
        opzioni: dati.opzioni,
        strumentoOpzioni: dati.strumentoOpzioni || 'MES'
      })];
    }
    stato.attiva = Math.max(0, Math.min(stato.schede.length - 1, dati.attiva || 0));
    aggiornaHeaderBack(schedaAttiva());

    const modSalvata = dati.modalitaGlobale
      || deduciModalita(stato.schede[stato.attiva] || dati);

    const selMod = el('modalitaGlobale');
    if (selMod) selMod.value = modSalvata;

    applicaModalita(modSalvata);
}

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
    } catch (e) { /* fallback locale */ }
  }
  const map = leggiSalvatiLocal();
  Object.keys(map).forEach(n => { if (map[n] && map[n].dati) out[n] = map[n].dati; });
  return out;
}

function sparklineSvg(dati) {
  if (!dati || !Array.isArray(dati.schede) || !dati.schede.length) return '';

  const campi = ['prezzoSpot', 'riskFree', 'volAtm', 'divYield', 'dataAnalisi',
                 'strumentoOpzioni', 'cash'].concat(
    (typeof COLONNE !== 'undefined' ? COLONNE : []).map(c => 'tipo' + c)
  );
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
    if (typeof dati.prezzoSpot === 'number') el('prezzoSpot').value = dati.prezzoSpot;
    if (typeof dati.riskFree === 'number') el('riskFree').value = dati.riskFree;
    if (typeof dati.volAtm === 'number') el('volAtm').value = dati.volAtm || '';
    if (typeof dati.divYield === 'number' && el('divYield')) el('divYield').value = dati.divYield;
    if (typeof dati.cash === 'number') el('cash').value = dati.cash;
    if (dati.dataAnalisi && el('dataAnalisi')) el('dataAnalisi').value = dati.dataAnalisi;
    stato.cash = dati.cash || 0;
    stato.schede = dati.schede.map(migraScheda);
    stato.attiva = 0;
    const s0 = stato.schede[0] || {};
    if (el('strumentoOpzioni')) el('strumentoOpzioni').value = s0.strumentoOpzioni || 'MES';
    if (typeof COLONNE !== 'undefined') {
      COLONNE.forEach(col => {
        const sel = el('tipo' + col);
        if (sel) sel.value = s0['tipo' + col] || (isColonnaBack(col) ? 'MES' : 'NES');
      });
    }

    const scheda = s0;
    const resByCol = {};
    (typeof COLONNE !== 'undefined' ? COLONNE : ['front_1', 'back_1']).forEach(col => {
      resByCol[col] = calcolaColonna(scheda, col);
    });
    const spot = (dati.prezzoSpot > 0) ? dati.prezzoSpot : 100;
    const scan = scanRangeForBE(spot);
    const bes = findBreakevensRobust(scheda, spot, scan.minS, scan.maxS, resByCol);
    const rng = centeredChartRange(spot, bes);
    const lo = rng.minS, hi = rng.maxS;
    const n = 60;
    const pnl = [];
    for (let i = 0; i <= n; i++) {
      const S = lo + (hi - lo) * i / n;
      pnl.push(pnlCombinatoAt(scheda, S, 'expiry', resByCol));
    }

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

async function renderListaSalvate(filtro) {
  const nomi = await listaSalvate();
  const f = ( remtro || '').trim().toLowerCase();
