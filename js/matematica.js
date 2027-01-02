// matematica.js — modelli Black-76 / Black-Scholes, probabilità e helper data
// Parte di Mastering (già app.js): l ordine di caricamento è definito in index.html.
  // ============================================================
  // MATEMATICA BLACK-76 (per opzioni su futures)
  // ============================================================
  function erf(x) {
    const sign = x < 0 ? -1 : 1;
    x = Math.abs(x);
    const a1 = 0.254829592, a2 = -0.284496736, a3 = 1.421413741;
    const a4 = -1.453152027, a5 = 1.061405429, p = 0.3275911;
    const t = 1 / (1 + p * x);
    const y = 1 - ((((a5 * t + a4) * t + a3) * t + a2) * t + a1) * t * Math.exp(-x * x);
    return sign * y;
  }
  function normCDF(x) { return 0.5 * (1 + erf(x / Math.SQRT2)); }
  function normPDF(x) { return Math.exp(-x * x / 2) / Math.sqrt(2 * Math.PI); }

  // CDF lognormale del sottostante a scadenza T (anni), vol ATM in frazione
  // mu = drift del sottostante (0 per futures / Black-76, r per azioni)
  function lognormalCDF(S, S0, vol, T, mu) {
    mu = Number(mu) || 0;
    if (!(S > 0) || !(S0 > 0)) return S >= S0 ? 1 : 0;
    const sigT = vol * Math.sqrt(T);
    if (!(sigT > 0)) return S >= S0 ? 1 : 0;
    // P(S_T <= S) con drift mu (0 per futures / Black-76, r per azioni)
    const d = (Math.log(S / S0) - (mu - 0.5 * vol * vol) * T) / sigT;
    return normCDF(d);
  }

  // Un'opzione conta come «prima scadenza» finché non è scaduta. Ultimo giorno dello scenario (barra dei
  // giorni in fondo): il tempo è finito ma la scadenza è ancora quella, vista alla sua chiusura.
  function nonScaduta(T) {
    return T !== null && (T > 0 || (T === 0 && !!scenarioWhatIf && scenarioWhatIf.giorni > 0));
  }

  // Giorni / anni alla scadenza opzione più vicina tra quelle attive e aperte
  // (della scheda indicata; default = scheda attiva). È la "prima scadenza"
  // usata come orizzonte da POP e bande sigma: coerente col metodo calendar.
  // MONDI SEPARATI: considera solo le opzioni del mondo attivo.
  function nearestOptionYears(scheda) {
    const mondo = mondoAttivo();
    let minT = null;
    const ops = (scheda && scheda.opzioni) || (schedaAttiva().opzioni || []);
    ops.forEach(o => {
      if (o.attivo === false || o.stato === 'CHIUSA') return;
      if (mondoOpzione(o) !== mondo) return; // solo opzioni del mondo attivo
      if (!o.scadenza) return;
      const T = anniAllaScadenza(o.scadenza); // in ore: corretto anche a 0 DTE
      if (!nonScaduta(T)) return;
      if (minT === null || T < minT) minT = T;
    });
    return minT;
  }

  // POP: probabilità che a scadenza il P&L combinato sia > 0.
  // Ritorna { total, zones } dove zones = [{ lo, hi, prob, profitable }].
  // Nota: tra due BE consecutivi il payoff a scadenza non può cambiare segno
  // (zero-crossing contigui), quindi il test a punto medio è corretto.
  // POP calcolata sulla Vol ATM Front (vedi sigmaBandsAt).
  // pnlFn (opzionale): funzione (S) → P&L a scadenza da usare al posto di
  // pnlCombinatoAt (es. POP delle sole opzioni aperte nella tabella opzioni).
  function calcolaPOP(scheda, spot, breakevens, rc, scanMin, scanMax, pnlFn) {
    // Regola di scelta: solo opzioni Back → vol ATM Back su S back (spot + basis);
    // altrimenti (solo Front, o Front e Back insieme) → vol ATM Front su spot Front.
    // Solo posizioni aperte e visibili (non chiuse, non nascoste) del mondo attivo:
    // le opzioni dell'altro mondo (azioni ↔ futures) e le righe ancora vuote
    // (senza quantità o strike) non decidono la vol Front/Back
    const mondoPop = mondoAttivo();
    const opzs = ((scheda && Array.isArray(scheda.opzioni)) ? scheda.opzioni : [])
      .filter(o => o && o.attivo !== false && o.stato !== 'CHIUSA' && mondoOpzione(o) === mondoPop
        && (parseFloat(o.qta) || 0) !== 0 && parseFloat(o.strike) > 0);
    const haFront = opzs.some(o => o && o.lato !== 'BACK');
    const haBack = opzs.some(o => o && o.lato === 'BACK');
    const soloBack = haBack && !haFront;
    const idVol = soloBack ? 'volAtmBack' : 'volAtm';
    const volBase = parseFloat(el(idVol) && el(idVol).value) || 0;
    // Scenario what-if: + variazione VI ATM in punti assoluti
    const volPct = (scenarioWhatIf && volBase > 0) ? Math.max(0.01, volBase + dvAtmScenario(soloBack)) : volBase;
    const vol = volPct / 100;
    // Distribuzione lognormale sullo spot del lato scelto; le soglie (in unità Front) vanno portate a quel lato
    const shift = soloBack ? (parseFloat(scheda.basis) || 0) : 0;
    const spotDist = spot + shift;
    // POP alla scadenza più corta (coerente con la curva A SCADENZA calendar)
    let T = nearestOptionYears(scheda);
    // Se non ci sono opzioni ma ci sono futures, usa orizzonte 30 giorni come riferimento
    if (T === null) {
      if (pnlFn) return null; // POP solo opzioni: nessuna opzione aperta
      const hasFut = haFuturiNelMondo(rc);
      if (!hasFut) return null;
      T = 30 / 365.25;
    }
    if (!(spot > 0) || !(vol > 0)) return null;
    // Ultimo giorno dello scenario: alla chiusura non c'è più incertezza, o si è in profitto o no
    if (T === 0) {
      const pnl = pnlFn ? pnlFn(spot) : pnlCombinatoAt(scheda, spot, 'expiry', rc);
      return { total: pnl > 0 ? 1 : 0, zones: [], spot, nBe: 0 };
    }
    if (!(T > 0)) return null;
    // Drift: risk-free per le azioni (S è spot), zero per i futures (S è già il forward)
    const rFree = (parseFloat(el('riskFree') && el('riskFree').value) || 0) / 100;
    const mu = suSpot(mondoAttivo()) ? rFree : 0;

    const bes = (breakevens || []).filter(b => isFinite(b) && b > 0).sort((a, b) => a - b);

    let bounds;
    if (bes.length > 0) {
      bounds = [0, ...bes, Infinity];
    } else {
      // Nessun BE trovato: segmenta il range scansionato e valuta ogni tratto
      const lo = (isFinite(scanMin) && scanMin > 0) ? scanMin : Math.max(1, spot * 0.55);
      const hi = (isFinite(scanMax) && scanMax > lo) ? scanMax : spot * 1.45;
      const n = 10;
      const step = (hi - lo) / n;
      bounds = [];
      for (let i = 0; i <= n; i++) bounds.push(lo + i * step);
    }

    let prob = 0;
    const zones = [];
    for (let i = 0; i < bounds.length - 1; i++) {
      const lo = bounds[i];
      const hi = bounds[i + 1];
      const mid = hi === Infinity
        ? (bes.length ? Math.max(...bes) : spot) + Math.max(spot * 0.05, 50)
        : (lo + hi) / 2;
      const midS = mid <= 0 ? 0.01 : mid;
      const pnl = pnlFn ? pnlFn(midS) : pnlCombinatoAt(scheda, midS, 'expiry', rc);
      // Senza BE il primo e l'ultimo tratto arrivano fino a 0 e all'infinito:
      // le code fuori dal range scansionato hanno lo stesso segno del P&L
      const primo = !bes.length && i === 0;
      const ultimo = !bes.length && i === bounds.length - 2;
      const cdfHi = (hi === Infinity || ultimo) ? 1 : lognormalCDF(hi + shift, spotDist, vol, T, mu);
      const cdfLo = primo ? 0 : lognormalCDF((lo <= 0 ? 0.0001 : lo) + shift, spotDist, vol, T, mu);
      const pZone = Math.max(0, cdfHi - cdfLo);
      const profitable = pnl > 0;
      if (profitable) prob += pZone;
      // Zone significative solo quando ci sono BE (altrimenti troppo frammentate)
      if (bes.length > 0) {
        zones.push({ lo, hi, prob: pZone, profitable });
      }
    }
    return {
      total: Math.min(1, Math.max(0, prob)),
      zones,
      spot,
      nBe: bes.length
    };
  }

  // ============================================================
  // POP DI TOCCO: probabilità che il sottostante TOCCHI un breakeven almeno una
  // volta prima della scadenza (non solo che ci finisca sopra o sotto).
  // Stessa distribuzione della POP: vol ATM del lato scelto (+ variazione VI ATM
  // dello scenario), tempo alla prima scadenza (30 giorni con soli futures),
  // drift r per le azioni e 0 per i futures.
  // ============================================================
  // Parametri della distribuzione: stesse regole di calcolaPOP
  function parametriDistribuzionePOP(scheda, spot, rc) {
    const mondoPop = mondoAttivo();
    const opzs = ((scheda && Array.isArray(scheda.opzioni)) ? scheda.opzioni : [])
      .filter(o => o && o.attivo !== false && o.stato !== 'CHIUSA' && mondoOpzione(o) === mondoPop
        && (parseFloat(o.qta) || 0) !== 0 && parseFloat(o.strike) > 0);
    const haFront = opzs.some(o => o && o.lato !== 'BACK');
    const haBack = opzs.some(o => o && o.lato === 'BACK');
    const soloBack = haBack && !haFront;
    const idVol = soloBack ? 'volAtmBack' : 'volAtm';
    const volBase = parseFloat(el(idVol) && el(idVol).value) || 0;
    const volPct = (scenarioWhatIf && volBase > 0) ? Math.max(0.01, volBase + dvAtmScenario(soloBack)) : volBase;
    const vol = volPct / 100;
    const shift = soloBack ? (parseFloat(scheda.basis) || 0) : 0;
    let T = nearestOptionYears(scheda);
    if (T === null) {
      if (!haFuturiNelMondo(rc)) return null;
      T = 30 / 365.25;
    }
    if (!(spot > 0) || !(vol > 0) || !(T > 0)) return null;
    const rFree = (parseFloat(el('riskFree') && el('riskFree').value) || 0) / 100;
    const mu = suSpot(mondoPop) ? rFree : 0;
    return { vol, T, shift, spotDist: spot + shift, mu };
  }

  // Un solo livello H (sopra o sotto lo spot): formula chiusa del primo passaggio
  // per il moto browniano geometrico con drift mu
  function probToccoLivello(S0, H, vol, T, mu) {
    if (!(S0 > 0) || !(H > 0) || !(vol > 0) || !(T > 0)) return null;
    const b = Math.log(H / S0);
    if (Math.abs(b) < 1e-12) return 1;
    const nu = (Number(mu) || 0) - 0.5 * vol * vol; // drift del logaritmo del prezzo
    const sT = vol * Math.sqrt(T);
    const m = Math.abs(b);
    const n = b > 0 ? nu : -nu; // livello sotto lo spot: drift ribaltato
    const c = normCDF((-n * T - m) / sT);
    const t2 = c > 0 ? Math.exp(2 * n * m / (vol * vol) + Math.log(c)) : 0;
    const p = normCDF((n * T - m) / sT) + t2;
    return isFinite(p) ? Math.min(1, Math.max(0, p)) : null;
  }

  // Corridoio L < S0 < U: probabilità di toccare almeno uno dei due livelli.
  // Densità del prezzo che non ha ancora toccato: metodo delle immagini sul moto
  // browniano senza drift, poi cambio di misura per il drift; integrale con Simpson.
  function probToccoCorridoio(S0, L, U, vol, T, mu) {
    if (!(S0 > 0) || !(L > 0) || !(U > L) || !(vol > 0) || !(T > 0)) return null;
    if (S0 <= L || S0 >= U) return 1;
    const a = Math.log(L / S0), b = Math.log(U / S0), w = b - a;
    const s2 = vol * vol;
    const nu = (Number(mu) || 0) - 0.5 * s2;
    const v = s2 * T;               // varianza del logaritmo a scadenza
    const sd = Math.sqrt(v);
    const K = Math.min(200, Math.ceil(2 * sd / w) + 4);            // immagini necessarie
    let N = Math.min(20000, Math.max(400, Math.ceil(8 * w / sd))); // passi di integrazione
    if (N % 2) N++;
    const kNorm = 1 / Math.sqrt(2 * Math.PI * v);
    const phi = y => kNorm * Math.exp(-y * y / (2 * v));
    const q = x => {
      let s = 0;
      for (let k = -K; k <= K; k++) s += phi(x - 2 * k * w) - phi(x - 2 * b - 2 * k * w);
      return Math.exp(nu * x / s2 - nu * nu * T / (2 * s2)) * s;
    };
    const h = w / N;
    let somma = q(a) + q(b);
    for (let i = 1; i < N; i++) somma += (i % 2 ? 4 : 2) * q(a + i * h);
    const nonTocca = somma * h / 3;
    const p = 1 - nonTocca;
    return isFinite(p) ? Math.min(1, Math.max(0, p)) : null;
  }

  // POP di tocco della scheda:
  // - sup / inf: tocco del BE superiore e inferiore del riepilogo (stessa scelta di
  //   updateBreakevenLabels: con un solo BE conta il lato dello spot);
  // - almenoUno: tocco del primo BE che il prezzo incontra salendo o scendendo
  //   (con BE da entrambi i lati: almeno uno dei due).
  function calcolaTocco(scheda, spot, breakevens, rc) {
    const bes = (breakevens || []).filter(b => isFinite(b) && b > 0).sort((a, b) => a - b);
    if (!bes.length) return null;
    const p = parametriDistribuzionePOP(scheda, spot, rc);
    if (!p) return null;
    const tocco = be => probToccoLivello(p.spotDist, be + p.shift, p.vol, p.T, p.mu);
    let inf = null, sup = null;
    if (bes.length === 1) { if (bes[0] < spot) inf = bes[0]; else sup = bes[0]; }
    else { inf = bes[0]; sup = bes[bes.length - 1]; }
    const sopra = bes.filter(b => b >= spot), sotto = bes.filter(b => b < spot);
    const su = sopra.length ? sopra[0] : null;
    const giu = sotto.length ? sotto[sotto.length - 1] : null;
    let almenoUno = null;
    if (su !== null && giu !== null) almenoUno = probToccoCorridoio(p.spotDist, giu + p.shift, su + p.shift, p.vol, p.T, p.mu);
    else if (su !== null) almenoUno = tocco(su);
    else if (giu !== null) almenoUno = tocco(giu);
    return {
      sup: sup !== null ? tocco(sup) : null,
      inf: inf !== null ? tocco(inf) : null,
      almenoUno, su, giu
    };
  }

  // Scrive la POP di tocco accanto a ogni breakeven e, con un BE sopra
  // e uno sotto lo spot, la riga «Tocco di uno dei due»
  function updateToccoLabel(res) {
    const fmt = p => (p == null || !isFinite(p)) ? '—'
      : (p * 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + '%';
    const s = el('beSupTocco'), i = el('beInfTocco');
    if (s) s.textContent = res ? fmt(res.sup) : '—';
    if (i) i.textContent = res ? fmt(res.inf) : '—';
    const due = !!res && res.su !== null && res.giu !== null;
    document.querySelectorAll('.be-tutti').forEach(e => { e.hidden = !due; });
    if (el('beTuttiTocco')) el('beTuttiTocco').textContent = due ? fmt(res.almenoUno) : '—';
  }

  // POP delle righe BE: la zona di profitto che sta oltre il breakeven.
  // Usa la stessa assegnazione inf/sup di updateBreakevenLabels:
  // con un solo BE conta la posizione rispetto allo spot.
  // [RIMOSSA: aggiornaPopBreakeven — codice morto, non chiamato da nessuna parte.
  //  Gli span #bePopSup / #bePopInf in index.html sono nascosti e non aggiornati.]

  function updatePOPLabel(popResult) {
    const lab = el('popLabel');
    if (lab) {
      const nBe = (popResult && typeof popResult === 'object') ? (popResult.nBe || 0) : 0;
      lab.textContent = nBe >= 2 ? "Probabilità di profitto nell'intervallo" : 'Probabilità di profitto';
    }
    const e = el('popValue');
    const wrap = el('popZoneWrap');
    if (!e) return;

    const pop = (popResult && typeof popResult === 'object') ? popResult.total : popResult;
    const zones = (popResult && typeof popResult === 'object') ? (popResult.zones || []) : [];

    if (pop === null || !isFinite(pop)) {
      e.textContent = '—';
      e.style.color = 'var(--muted)';
      if (wrap) wrap.innerHTML = '';
      return;
    }
    e.textContent = (pop * 100).toLocaleString('en-US', { minimumFractionDigits: 4, maximumFractionDigits: 4 }) + '%';
    e.style.color = pop >= 0.5 ? 'var(--green)' : 'var(--red)';

    // Etichette per zona di profitto (come nel calcolatore di riferimento)
    if (!wrap) return;
    if (!zones.length) {
      wrap.innerHTML = '';
      return;
    }
    const fmtPct = p => (p * 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + '%';
    const fmtBound = v => (!isFinite(v) || v === Infinity) ? '+∞' : (v <= 0 ? '0' : v.toFixed(0));
    // Zone in profitto con descrizione chiara del significato
    const profitZones = zones.filter(z => z.profitable);
    if (!profitZones.length) {
      wrap.innerHTML = '<span style="color:var(--red);">nessuna zona in profitto</span>';
      return;
    }
    wrap.innerHTML = profitZones.map(z => {
      const isLower = z.lo <= 0 || z.lo < 1;              // sotto il BE inferiore
      const isUpper = !isFinite(z.hi) || z.hi === Infinity; // sopra il BE superiore
      let label, title;
      if (isLower && isUpper) {
        label = 'profitto ovunque';
        title = 'A scadenza il P&L è positivo su tutto il dominio';
      } else if (isLower) {
        label = `profitto sotto BE inf. (S &lt; ${fmtBound(z.hi)})`;
        title = `Probabilità di realizzare profitto scendendo sotto il BE inferiore (${fmtBound(z.hi)})`;
      } else if (isUpper) {
        label = `profitto sopra BE sup. (S &gt; ${fmtBound(z.lo)})`;
        title = `Probabilità di rimanere sopra il BE superiore (${fmtBound(z.lo)}) e realizzare profitto`;
      } else {
        label = `profitto tra ${fmtBound(z.lo)} e ${fmtBound(z.hi)}`;
        title = `Probabilità che a scadenza il sottostante sia tra ${fmtBound(z.lo)} e ${fmtBound(z.hi)} (zona di profitto)`;
      }
      const col = z.prob >= 0.5 ? 'var(--green)' : (z.prob > 0.05 ? 'var(--yellow)' : 'var(--muted)');
      return `<span title="${title}">${label} <strong style="color:${col};">${fmtPct(z.prob)}</strong></span>`;
    }).join('<span style="opacity:0.35; margin:0 2px;">|</span>');
  }

  // Bande ±1σ/±2σ attorno allo spot Front: Vol ATM Front e orizzonte T del POP
  function sigmaBandsAt(spot, rc) {
    const volBase = parseFloat(el('volAtm') && el('volAtm').value) || 0;
    // Dati con lo scenario: + variazione VI ATM, come la POP (fuori dallo scenario resta la casella)
    const volPct = (scenarioWhatIf && volBase > 0) ? Math.max(0.01, volBase + dvAtmScenario(false)) : volBase;
    const vol = volPct / 100;
    let T = nearestOptionYears();
    if (T === null) {
      const hasFut = haFuturiNelMondo(rc);
      if (!hasFut) return null;
      T = 30 / 365.25;
    }
    if (!(spot > 0) || !(vol > 0) || !(T > 0)) return null;
    const s1 = spot * vol * Math.sqrt(T);
    return { s1, lo1: spot - s1, hi1: spot + s1, lo2: spot - 2 * s1, hi2: spot + 2 * s1 };
  }

  function yearsBetween(d1, d2) {
    const start = typeof d1 === 'string' ? parseDataLocal(d1) : d1;
    const end = typeof d2 === 'string' ? parseDataLocal(d2) : d2;
    if (!(start instanceof Date) || !(end instanceof Date) || isNaN(start) || isNaN(end)) return null;
    // Giorni interi (evita lo sfasamento di un'ora dell'ora legale) / 365 (convenzione Actual/365)
    return Math.round((end - start) / 86400000) / 365;
  }

  // ============================================================
  // TEMPO ALLA SCADENZA IN ORE (0DTE)
  // Le opzioni scadono alle 16:00 di New York (chiusura ES/MES/SPX e azioni USA,
  // 22:00 in Italia; l'ora legale USA è gestita dal fuso America/New_York).
  // T = (istante scadenza − istante analisi) / anno di 365 giorni: è la
  // convenzione di TWS e rende corretti prezzo, delta, gamma e vega anche a 0 DTE.
  // ============================================================
  const ORA_SCADENZA_NY = 16;
  const MS_ANNO = 365 * 86400000;

  // Scostamento (ms) del fuso America/New_York rispetto a UTC nell'istante ms
  // Formatter creato una sola volta: crearlo a ogni chiamata rallentava ogni ricalcolo
  let _fmtNewYork = null;
  function _offsetNewYork(ms) {
    if (!_fmtNewYork) _fmtNewYork = new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/New_York', hourCycle: 'h23',
      year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit'
    });
    const p = {};
    _fmtNewYork.formatToParts(new Date(ms)).forEach(x => { p[x.type] = x.value; });
    const comeUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute, +p.second);
    return comeUtc - Math.floor(ms / 1000) * 1000;
  }

  // Istante (ms) della scadenza 'YYYY-MM-DD' alle 16:00 di New York
  // Cache per data: l'istante di una scadenza non cambia mai
  const _cacheScadenze = new Map();
  function istanteScadenza(iso) {
    if (_cacheScadenze.has(iso)) return _cacheScadenze.get(iso);
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
    let t = null;
    if (m) {
      const guess = Date.UTC(+m[1], +m[2] - 1, +m[3], ORA_SCADENZA_NY, 0, 0);
      t = guess - _offsetNewYork(guess);
      t = guess - _offsetNewYork(t); // secondo passo: corretto anche a cavallo del cambio d'ora
    }
    _cacheScadenze.set(iso, t);
    return t;
  }

  // Istante di analisi: data analisi + ora analisi (campo #oraAnalisi,
  // che segue l'orologio salvo modifica manuale; vuoto = ora attuale)
  function istanteAnalisi() {
    const d = dataAnalisiDate();
    const v = el('oraAnalisi') && el('oraAnalisi').value;
    const m = /^(\d{1,2}):(\d{2})/.exec(v || '');
    if (m) {
      d.setHours(+m[1], +m[2], 0, 0);
    } else {
      const ora = new Date();
      d.setHours(ora.getHours(), ora.getMinutes(), 0, 0);
    }
    return d.getTime();
  }

  // Giorni di calendario tra la data analisi e la scadenza (0 = scade oggi)
  function dteGiorni(iso) {
    const scad = parseDataLocal(iso);
    return scad ? Math.round((scad - dataAnalisiDate()) / 86400000) : null;
  }

  // True se nella scheda c'è almeno un'opzione che scade nella data analisi (0 DTE)
  function ci0DTE(scheda) {
    const opzs = (scheda && Array.isArray(scheda.opzioni)) ? scheda.opzioni : [];
    return opzs.some(o => o && o.scadenza && dteGiorni(o.scadenza) === 0);
  }

  // Anni (frazionari) dall'istante di analisi alla scadenza: negativo se scaduta.
  // Opzioni con 1+ DTE: giorni interi (DTE/365), come le altre piattaforme.
  // Opzioni 0 DTE: tempo residuo in ore fino alle 16:00 di New York (ora analisi).
  function anniAllaScadenza(iso) {
    const s = istanteScadenza(iso);
    if (s === null) return null;
    // Scenario what-if: la data di analisi avanza di N giorni (tempo residuo più corto)
    const avanti = (scenarioWhatIf && scenarioWhatIf.giorni > 0) ? scenarioWhatIf.giorni / 365 : 0;
    const gg = dteGiorni(iso);
    if (gg !== null && gg >= 1) return gg / 365 - avanti;
    return (s - istanteAnalisi()) / MS_ANNO - avanti;
  }

  // Ore e minuti residui (per lo 0 DTE in tabella); null se scaduta o senza data
  function oreResidueOpzione(opz) {
    const T = opz && opz.scadenza ? anniAllaScadenza(opz.scadenza) : null;
    if (T === null || !(T > 0)) return null;
    const min = Math.round(T * MS_ANNO / 60000);
    return { h: Math.floor(min / 60), m: min % 60 };
  }

  // Parse 'YYYY-MM-DD' come mezzanotte locale (coerente col today locale:
  // evita lo sfasamento UTC che alterava T di alcune ore)
  function parseDataLocal(s) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || '');
    if (!m) {
      const d = new Date(s);
      return isNaN(d) ? null : d;
    }
    return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  }

  // Data di analisi: default oggi, modificabile dal calendario.
  // Le opzioni fanno riferimento a questa data per il time decay
  // (consente simulazioni su date passate o future).
  function dataAnalisiDate() {
    const v = el('dataAnalisi') && el('dataAnalisi').value;
    if (v) {
      const d = parseDataLocal(v);
      if (d) return d;
    }
    const t = new Date();
    t.setHours(0, 0, 0, 0);
    return t;
  }

  function dataOggiIso() {
    const t = new Date();
    return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
  }

  // Giorni residui tra la data analisi e la scadenza dell'opzione
  function giorniResiduiOpzione(opz) {
    if (!opz.scadenza) return null;
    const scad = parseDataLocal(opz.scadenza);
    if (!scad) return null;
    // Scenario con scostamento temporale (dati dello scenario): giorni in meno
    const avanti = (scenarioWhatIf && scenarioWhatIf.giorni > 0) ? scenarioWhatIf.giorni : 0;
    return Math.round((scad - dataAnalisiDate()) / 86400000) - avanti;
  }

  // NOTA: La funzione spotOpzione è definita in opzioni.js (che viene caricato dopo).
  // La vecchia versione duplicata qui è stata rimossa per evitare codice morto.

  // Vol ATM del lato dell'opzione: Front → header Vol ATM, Back → Vol ATM Back.
  // Usata come fallback quando la riga non ha una vol propria.
  function volAtmBasePerLato(opz) {
    const id = (opz && opz.lato === 'BACK') ? 'volAtmBack' : 'volAtm';
    const e = el(id);
    return (parseFloat(e && e.value) || 0) / 100;
  }
  // Scenario what-if: + variazione VI ATM in punti assoluti (pesa sul POP)
  function volAtmPerLato(opz) {
    const v = volAtmBasePerLato(opz);
    if (!scenarioWhatIf || !(v > 0)) return v;
    return Math.max(0.0001, v + dvAtmScenario(!!opz && opz.lato === 'BACK') / 100);
  }

  // Vol effettiva di una riga, in frazione.
  // Priorità: vol letta dalla piattaforma sulla riga (opz.vol).
  // Fallback: Vol ATM del lato (vedi volAtmPerLato).
  // Scenario what-if: + variazione VI strike in punti assoluti (pesa su prezzi, P&L e greche),
  // oppure vol automatica: la VI che lo strike avrebbe col sottostante a S e T anni alla scadenza.
  // Senza S e T la stima automatica non entra: resta la VI della riga più la variazione scritta a mano
  function volPerOpzione(opz, S, T) {
    const vRiga = parseFloat(opz && opz.vol) || 0;
    const v = vRiga > 0 ? vRiga / 100 : volAtmBasePerLato(opz);
    if (!scenarioWhatIf || !(v > 0)) return v;
    const auto = viAutomatica(opz, v * 100, S, T);
    if (auto !== null) return auto / 100;
    return Math.max(0.0001, v + (scenarioWhatIf.dvStrike || 0) / 100);
  }

  // ============================================================
  // VOL AUTOMATICA DELLO SCENARIO (solo S&P 500: NES, MES, ES, SPX)
  // Si parte dal movimento di prezzo e dal tempo in cui avviene: ne esce la variazione
  // della vol ATM e da quella, con la curva degli strike, la VI di ogni opzione. Ogni
  // punto della curva P&L Now dello scenario ha quindi la vol di quel prezzo.
  // Sono stime: regola prezzo → vol tarata su S&P 500 e VIX dal 2000 (movimenti da 1 a 10
  // sedute), curva degli strike sulle opzioni SPX e su 72 letture reali di MES ed ES.
  // ============================================================
  function volAutomaticaPossibile() {
    return stato.modalita === 'futures-indici' || stato.modalita === 'opzioni-spx';
  }

  // Movimento (%) che conta per la vol. Fino al 10% è quello vero; oltre rallenta e non supera mai il 20%, così
  // a prezzi lontanissimi ogni strike tiene la VI raggiunta. Dal 2007 l'S&P 500 non si è mai mosso del 20% in 5
  // sedute, e in 10 quasi mai: più in là la regola non è tarata, dava VI di centinaia di punti e la scadenza
  // vicina finiva per valere più di quella lontana (onde nella P&L Now, anche sotto il P&L a scadenza)
  function movimentoPerVol(pct) {
    const a = Math.abs(pct);
    return a <= 10 ? pct : Math.sign(pct) * (20 - 10 * Math.exp(1 - a / 10));
  }

  // Punti di vol ATM a 30 giorni per un movimento di pct % in gg giorni di calendario, partendo
  // da una vol ATM atm (%). Nei cali sale più che in proporzione, di più se il calo è rapido e
  // il mercato era calmo; nei rialzi scende, e sempre meno man mano che il rialzo cresce.
  // rapporto = future VIX a due mesi / VIX, se inseriti (copertura.js): dopo uno spavento (VIX sopra il
  // future) nei rialzi la vol scende molto di più; con il VIX già molto alto scende meno in percentuale.
  function dvAtm30(pct, atm, gg, rapporto, vix) {
    const a = Math.abs(pct);
    if (!(a > 0) || !(atm > 0)) return 0;
    if (pct > 0 && rapporto > 0) {
      const x = Math.log(vix / 20), y = Math.log(Math.max(rapporto, 0.56));
      const calo = 0.086 * Math.pow(Math.max(a, 1), 0.68)
        * Math.exp(-0.7 * x - 0.48 * x * x - 3.55 * y - 3.1 * y * y);
      // Sotto l'1% in proporzione, così la curva non fa un gradino accanto allo spot
      return -Math.min(a, 1) * atm * (1 - Math.exp(-calo));
    }
    if (pct > 0) return -a * (0.501 + 0.038 * atm) / (1 + 0.249 * a);
    const sedute = Math.max(1, gg * 5 / 7);
    const d = a * (0.51 + 8.55 * a / (atm * Math.pow(sedute, 0.56)));
    const spazio = Math.max(1, 80 - atm); // nei crolli rallenta verso 80, il massimo toccato dal VIX
    return spazio * (1 - Math.exp(-d / spazio));
  }

  // Vol ATM (%) di una scadenza a dte giorni dopo quel movimento: le scadenze vicine si
  // muovono più di quelle lontane (a 9 giorni una volta e mezza il movimento a 30, a 90 due terzi)
  function volAtmDopo(atm, pct, gg, dte, rapporto, vix) {
    const d = dvAtm30(pct, atm, gg, rapporto, vix) * Math.pow(33 / (Math.max(dte, 0) + 3), 0.42);
    return Math.max(Math.min(atm, 5), atm + d);
  }

  // Lo stesso movimento in due tempi: un calo di pct % di cui una parte avviene negli ultimi giorni.
  // tratto = { quota, totale, giorni } dal prezzo simulato (giorni di calendario = sedute × 7/5): agli altri prezzi della curva il tratto finale
  // pesa in proporzione; se supera il calo totale (prima il prezzo era salito) la salita resta quella.
  // La seconda parte riparte dalla vol a cui porta la prima. tratto assente o prezzo che sale = un tempo solo.
  function volAtmDopoTratti(atm, pct, gg, dte, rapporto, vix, tratto) {
    if (!tratto || !(pct < 0) || gg <= tratto.giorni) return volAtmDopo(atm, pct, gg, dte, rapporto, vix);
    const q = tratto.quota;
    const finale = q <= 1 || pct > tratto.totale ? pct * q : pct + tratto.totale * (q - 1);
    const prima = pct - finale;
    const meta = Math.abs(prima) < 1e-9 ? atm : volAtmDopo(atm, prima, gg - tratto.giorni, dte, rapporto, vix);
    return volAtmDopo(meta, finale / (1 + prima / 100), tratto.giorni, dte, rapporto, vix);
  }

  // ---- CROLLI GIÀ SUCCESSI (crolli.js) ----
  // Qui la vol non si stima dal movimento: si usa quella vera di allora, dagli indici VIX a 30 giorni e a 3, 6 e
  // 12 mesi. indici = [30, 93, 184, 365 giorni]; tra una scadenza e l'altra si interpola la varianza totale.
  function indiceVixA(indici, dte) {
    const gg = [30, 93, 184, 365];
    if (dte <= gg[0]) return indici[0];
    for (let i = 1; i < gg.length; i++) {
      if (dte > gg[i]) continue;
      const w = (dte - gg[i - 1]) / (gg[i] - gg[i - 1]);
      return Math.sqrt((indici[i - 1] ** 2 * gg[i - 1] * (1 - w) + indici[i] ** 2 * gg[i] * w) / dte);
    }
    return indici[3];
  }
  // Vol ATM / indice VIX alla stessa scadenza: da 0.73 a 0.78 in sette letture reali MES dell'estate 2024, in
  // calma e nel crollo (il VIX conta anche gli strike lontani, che hanno una VI più alta)
  const QUOTA_ATM_VIX = 0.77;
  // Vol ATM (%) nell'evento: quella di oggi più i punti che aveva guadagnato allora. A un prezzo diverso da quello
  // dell'evento (gli altri punti della curva) si aggiunge la differenza stimata dalla regola qui sopra.
  function volAtmEvento(atm, pct, ev, dtePrima, dteDopo) {
    const regola = p => volAtmDopo(atm, movimentoPerVol(p), ev.giorni, dtePrima);
    const punti = QUOTA_ATM_VIX * (indiceVixA(ev.dopo, dteDopo) - indiceVixA(ev.prima, dtePrima));
    return Math.max(Math.min(atm, 5), atm + punti + regola(pct) - regola(ev.pct));
  }
  // Movimento (%) per la curva degli strike: fino a quello dell'evento è quello vero, oltre rallenta
  function movimentoEvento(pct, ev) {
    const limite = pct < 0 ? Math.min(ev.pct, 0) : Math.max(ev.pct, 0);
    return Math.abs(pct) <= Math.abs(limite) ? pct : limite + movimentoPerVol(pct) - movimentoPerVol(limite);
  }

  // Curva degli strike: VI (%) dello strike K con il sottostante a S, vol ATM atm (%) e dte giorni.
  // x = distanza dello strike in deviazioni standard: a sinistra dell'ATM la VI sale, a destra
  // scende e poi risale. Con la vol alta il lato put si appiattisce; a pochi giorni dalla
  // scadenza la distanza conta meno.
  function viDaCurva(S, K, atm, dte) {
    const gg = Math.max(dte, 1);
    const x = Math.log(K / S) / (atm / 100 * Math.sqrt(gg / 365));
    const q = Math.min(x, 3), arco = Math.max(q, 0); // oltre 3 le call proseguono in linea retta
    const put = -0.31 * Math.pow(atm / 13, -0.2) * x;
    const call = Math.pow(atm / 13, 0.3) * (-0.31 * q + 0.12 * arco * arco + 0.41 * (x - q));
    const forma = put + (call - put) / (1 + Math.exp(-x / 0.2)); // passaggio graduale sull'ATM
    return atm * (1 + (1 - Math.exp(-gg / 3)) * forma);
  }

  // Future VIX a due mesi / VIX inseriti nella scheda; 0 = manca uno dei due
  function rapportoVix(scheda) {
    const v = scheda && scheda.vixOggi, f = scheda && scheda.vixFuturo;
    return v >= 5 && f >= 5 ? f / v : 0;
  }

  // Dati di partenza della vol automatica, letti una volta sola prima dello scenario
  // (conScenarioWhatIf): spot reale, vol ATM dei due lati e loro variazione al prezzo simulato.
  // null se manca lo spot o la vol ATM.
  function preparaVolAutomatica(sc) {
    const num = id => parseFloat(el(id) && el(id).value) || 0;
    const spot = spotSenzaScenario > 0 ? spotSenzaScenario : num('prezzoSpot');
    const atm = num('volAtm'), atmBack = num('volAtmBack') || atm;
    if (!(spot > 0) || !(atm > 0 || atmBack > 0)) return null;
    const mondo = mondoAttivo();
    const opzioni = (schedaAttiva().opzioni || []).filter(o => o && o.attivo !== false && o.stato !== 'CHIUSA'
      && o.scadenza && mondoOpzione(o) === mondo);
    const mossa = (window.spotScenarioDati(sc, spot) / spot - 1) * 100, pct = movimentoPerVol(mossa);
    const rapporto = rapportoVix(schedaAttiva()), vix = schedaAttiva().vixOggi;
    // Variazione della Vol ATM scritta in alto: vale per la scadenza più vicina del suo lato
    const variazione = (base, back) => {
      if (!(base > 0)) return 0;
      const dte = opzioni.filter(o => (o.lato === 'BACK') === back)
        .map(o => anniAllaScadenza(o.scadenza) * 365).filter(d => d > 0);
      const vicina = dte.length ? Math.min(...dte) : 30;
      if (sc.evento) return volAtmEvento(base, mossa, sc.evento, vicina, Math.max(vicina - (sc.giorni || 0), 0)) - base;
      return volAtmDopoTratti(base, pct, sc.giorni || 0, vicina, rapporto, vix, sc.tratto) - base;
    };
    return {
      spot, atm, atmBack, rapporto, vix, giorni: sc.giorni || 0, tratto: sc.tratto, evento: sc.evento,
      basis: parseFloat(schedaAttiva().basis) || 0,
      dvAtm: variazione(atm, false), dvAtmBack: variazione(atmBack, true),
      strike: !sc.dvStrike,   // VI scritta a mano nello scenario: vince sull'automatica
      dte: {}                 // giorni alla scadenza prima dello scenario, per data
    };
  }

  // Variazione della vol ATM nello scenario, in punti: scritta a mano o ricavata dal prezzo
  function dvAtmScenario(back) {
    const sc = scenarioWhatIf;
    if (!sc) return 0;
    if (sc.dvAtm || !sc.auto) return sc.dvAtm || 0;
    return back ? sc.auto.dvAtmBack : sc.auto.dvAtm;
  }

  // VI (%) di un'opzione nello scenario: quella della riga più la differenza tra la curva dopo e
  // prima del movimento, così con prezzo e tempo fermi resta la VI inserita. S nell'unità del suo
  // lato (Back = spot + basis), T anni residui. null = vol automatica non applicabile.
  function viAutomatica(opz, vi, S, T) {
    const a = scenarioWhatIf.auto;
    const K = parseFloat(opz && opz.strike) || 0;
    if (!a || !a.strike || !(S > 0) || !(K > 0) || !(T > 0) || !opz.scadenza) return null;
    const back = opz.lato === 'BACK';
    const atm = back ? a.atmBack : a.atm;
    const S0 = a.spot + (back ? a.basis : 0);
    if (!(atm > 0) || !(S0 > 0)) return null;
    if (a.dte[opz.scadenza] === undefined) a.dte[opz.scadenza] = anniAllaScadenza(opz.scadenza) * 365 + a.giorni;
    const dtePrima = a.dte[opz.scadenza], dteDopo = T * 365;
    const mossa = (S / S0 - 1) * 100, pct = a.evento ? movimentoEvento(mossa, a.evento) : movimentoPerVol(mossa);
    const atmDopo = a.evento ? volAtmEvento(atm, mossa, a.evento, dtePrima, dteDopo) : volAtmDopoTratti(atm, pct, dtePrima - dteDopo, dtePrima, a.rapporto, a.vix, a.tratto);
    return Math.max(1, vi + viDaCurva(S0 * (1 + pct / 100), K, atmDopo, dteDopo) - viDaCurva(S0, K, atm, dtePrima));
  }

  // Future del VIX dopo un movimento dell'S&P 500 di pct % in gg giorni, partendo da F con dte
  // giorni alla scadenza (copertura.js). Il future si muove meno dell'indice VIX, e tanto meno
  // quanto più la scadenza è lontana; nei cali sale più che in proporzione. I giorni che passano
  // tolgono circa 0.03 punti l'uno a 30 giorni dalla scadenza (il future scende verso l'indice).
  // Tarata su S&P 500 e future VIX dal 2007, movimenti da 1 a 21 sedute.
  // basso e alto: tra questi prezzi cade una volta su due il future reale.
  function futureVixDopo(F, pct, gg, dte) {
    const a = Math.abs(pct), g = Math.min(gg, dte);
    let d;
    if (pct < 0) {
      const spazio = Math.max(1, 80 - F);
      d = spazio * (1 - Math.exp(-a * (0.66 + a / F) / spazio));
    } else d = -a * (0.24 + 0.025 * F) / (1 + 0.08 * a);
    const scadenza = 90 / (dte + 60);
    d = d * scadenza - 0.05 * g * Math.exp(-dte / 75);
    const fermo = 0.15 * Math.sqrt(Math.max(g, 1)) * scadenza * F / 18;   // oscilla anche a S&P fermo
    const minimo = Math.min(F, 10);
    return {
      F: Math.max(minimo, F + d),
      basso: Math.max(minimo, F + d - Math.hypot(0.4 * d, fermo)),
      alto: Math.max(minimo, F + d + Math.hypot(0.5 * d, fermo))
    };
  }

  // Moneyness: ATM solo se S === K, altrimenti puro ITM/OTM
  function moneynessOpzione(opz) {
    const S = spotOpzione(opz);
    const K = parseFloat(opz.strike) || 0;
    if (!(S > 0) || !(K > 0)) return null;

    const tipo = (opz.tipo || 'PUT').toLowerCase() === 'call' ? 'call' : 'put';
    const diff = K - S;

    let label;
    if (Math.abs(diff) < 1e-8) {          // praticamente uguali
      label = 'ATM';
    } else if (tipo === 'call') {
      label = diff > 0 ? 'OTM' : 'ITM';   // K > S → OTM, K < S → ITM
    } else {
      label = diff < 0 ? 'OTM' : 'ITM';   // Put: inverso
    }

    return { label, diff, S };
  }

  // Distanza strike-spot in deviazioni standard: (K−S) / (S · VolATM del lato · √(DTE/365.25))
  function sigmaDistanceOpzione(opz) {
    const m = moneynessOpzione(opz);
    if (!m) return null;
    const vol = volAtmPerLato(opz);
    if (!(vol > 0)) return null;
    const T = opz.scadenza ? anniAllaScadenza(opz.scadenza) : null;
    if (T === null || T <= 0) return null;
    const sigma = m.S * vol * Math.sqrt(T);
    if (!(sigma > 0)) return null;
    return m.diff / sigma;
  }

  function aggiornaMoneyness(tr, opz) {
    const mCell = tr.querySelector('[data-field="ms"]');
    const sCell = tr.querySelector('[data-field="msSigma"]');
    if (!mCell || !sCell) return;
    // Riga oscurata: esclusa dai calcoli, ma la moneyness resta visibile.
    const m = opz.esito ? null : moneynessOpzione(opz); // scadenza registrata: non serve più
    if (!m) { mCell.textContent = '—'; mCell.style.color = ''; sCell.textContent = ''; return; }
    mCell.textContent = m.label;
    mCell.style.color = m.label === 'ATM' ? 'var(--yellow)' : (m.label === 'ITM' ? 'var(--green)' : 'var(--muted)');
    const sig = sigmaDistanceOpzione(opz);
    if (sig === null) { sCell.textContent = ''; return; }
    const sign = sig >= 0 ? '+' : '−';
    sCell.textContent = sign + Math.abs(sig).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + 'σ';
  }

  function black76(F, K, T, sigma, type, r) {
    F = Number(F); K = Number(K); T = Number(T); sigma = Number(sigma); r = Number(r) || 0;
    if (!isFinite(F) || !isFinite(K) || F <= 0 || K <= 0) {
      return { price: 0, delta: 0, gamma: 0, vega: 0, theta: 0, intrinsic: 0 };
    }
    if (!isFinite(T) || T < 0) T = 0;
    if (!isFinite(sigma) || sigma < 0) sigma = 0;

    const intrinsic = type === 'call' ? Math.max(F - K, 0) : Math.max(K - F, 0);

    if (T <= 0 || sigma <= 0) {
      let delta = 0;
      if (type === 'call') delta = F > K ? 1 : 0;
      else delta = F < K ? -1 : 0;
      return { price: intrinsic, delta, gamma: 0, vega: 0, theta: 0, intrinsic };
    }

    const sqrtT = Math.sqrt(T);
    const d1 = (Math.log(F / K) + 0.5 * sigma * sigma * T) / (sigma * sqrtT);
    const d2 = d1 - sigma * sqrtT;
    const pdf1 = normPDF(d1);
    const disc = Math.exp(-r * T);

    let price, delta;
    if (type === 'call') {
      price = disc * (F * normCDF(d1) - K * normCDF(d2));
      delta = disc * normCDF(d1);
    } else {
      price = disc * (K * normCDF(-d2) - F * normCDF(-d1));
      delta = -disc * normCDF(-d1);
    }
    const gamma = disc * pdf1 / (F * sigma * sqrtT);
    const vega = F * disc * pdf1 * sqrtT / 100; // per 1% IV
    const thetaAnnual = r * price - (F * disc * pdf1 * sigma) / (2 * sqrtT);
    const thetaPerDay = thetaAnnual / 365;

    return { price, delta, gamma, vega, theta: thetaPerDay, intrinsic };
  }

  // Black-Scholes con tasso r e dividendo continuo q (il modello "bs" con
  // r/q del calcolatore di riferimento): usato per le opzioni su AZIONI,
  // dove il sottostante è lo spot azionario e non il future.
  function blackScholes(S, K, T, sigma, type, r, q) {
    S = Number(S); K = Number(K); T = Number(T); sigma = Number(sigma);
    r = Number(r) || 0; q = Number(q) || 0;
    if (!isFinite(S) || !isFinite(K) || S <= 0 || K <= 0) {
      return { price: 0, delta: 0, gamma: 0, vega: 0, theta: 0, intrinsic: 0 };
    }
    if (!isFinite(T) || T < 0) T = 0;
    if (!isFinite(sigma) || sigma < 0) sigma = 0;

    const intrinsic = type === 'call' ? Math.max(S - K, 0) : Math.max(K - S, 0);

    if (T <= 0 || sigma <= 0) {
      let delta = 0;
      if (type === 'call') delta = S > K ? 1 : 0;
      else delta = S < K ? -1 : 0;
      return { price: intrinsic, delta, gamma: 0, vega: 0, theta: 0, intrinsic };
    }

    const sqrtT = Math.sqrt(T);
    const d1 = (Math.log(S / K) + (r - q + 0.5 * sigma * sigma) * T) / (sigma * sqrtT);
    const d2 = d1 - sigma * sqrtT;
    const pdf1 = normPDF(d1);
    const eqT = Math.exp(-q * T);
    const erT = Math.exp(-r * T);

    let price, delta, thetaAnnual;
    if (type === 'call') {
      price = S * eqT * normCDF(d1) - K * erT * normCDF(d2);
      delta = eqT * normCDF(d1);
      thetaAnnual = -S * eqT * pdf1 * sigma / (2 * sqrtT)
                  + q * S * eqT * normCDF(d1)
                  - r * K * erT * normCDF(d2);
    } else {
      price = K * erT * normCDF(-d2) - S * eqT * normCDF(-d1);
      delta = -eqT * normCDF(-d1);
      thetaAnnual = -S * eqT * pdf1 * sigma / (2 * sqrtT)
                  - q * S * eqT * normCDF(-d1)
                  + r * K * erT * normCDF(-d2);
    }
    const gamma = eqT * pdf1 / (S * sigma * sqrtT);
    const vega = S * eqT * pdf1 * sqrtT / 100; // per 1% IV

    return { price, delta, gamma, vega, theta: thetaAnnual / 365, intrinsic };
  }

  // Prezzo teorico di un'opzione a T anni dalla valutazione, col modello
  // corretto per strumento: AZIONI → Black-Scholes (r e q);
  // MES / ES → Black-76 (opzioni su futures, q non si applica).
  // La vol è quella della riga (volPerOpzione), con fallback sulla Vol ATM del lato.
  // Ritorna null se gli input non bastano (chiamante: fallback intrinseco).
  // volData (facoltativa, in frazione) = vol da usare al posto di quella della riga
  function modelPrice(S, opz, T, tipo, volData) {
    const r = (parseFloat(el('riskFree').value) || 0) / 100;
    const vol = volData === undefined ? volPerOpzione(opz, S, T) : volData;
    const K = opz.strike || 0;
    if (!(T > 0) || !(vol > 0) || !(K > 0) || !(S > 0)) return null;
    if (suSpot(opz.strumento)) {
      const q = (parseFloat(el('divYield') && el('divYield').value) || 0) / 100;
      return blackScholes(S, K, T, vol, tipo, r, q).price;
    }
    return black76(S, K, T, vol, tipo, r).price;
  }

  // Greche e prezzo teorico di una singola opzione.
  // S = spotOpzione(opz) (Front o Back), vol = volPerOpzione(opz).
  function calcolaGrecheOpzione(opz) {
    const spot = spotOpzione(opz);
    const r = (parseFloat(el('riskFree').value) || 0) / 100;
    const K = parseFloat(opz.strike) || 0;
    const tipo = (opz.tipo || 'PUT').toLowerCase() === 'call' ? 'call' : 'put';
    const T = opz.scadenza ? anniAllaScadenza(opz.scadenza) : 0;
    const vol = volPerOpzione(opz, spot, T);
    if (!(K > 0) || !(spot > 0) || T == null) {
      // input incompleti: '—' a video (NaN) invece di falsi 0,00
      return { price: NaN, delta: NaN, gamma: NaN, vega: NaN, theta: NaN, intrinsic: NaN, T: T || 0 };
    }
    // T<=0 (scaduta) → intrinseco; vol=0 → intrinseco.
    // Modello per strumento: azioni e SPX → Black-Scholes (r, q); futures → Black-76
    const q = (parseFloat(el('divYield') && el('divYield').value) || 0) / 100;
    const modello = t => suSpot(opz.strumento)
      ? blackScholes(spot, K, Math.max(0, t), vol, tipo, r, q)
      : black76(spot, K, Math.max(0, t), vol, tipo, r);
    const g = modello(T);
    // Theta come TWS: variazione del prezzo in 1 giorno (a 0 DTE il decadimento
    // si ferma alla scadenza, quindi vale tutto il valore temporale residuo)
    if (T > 0) g.theta = modello(T - 1 / 365).price - g.price;
    return { ...g, T };
  }

  function formatEuro(v) {
    if (!isFinite(v)) return '—';
    return v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  function formatPrezzo(v) {
    if (!isFinite(v)) return '—';
    return v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
