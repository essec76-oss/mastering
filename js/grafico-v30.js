// grafico-v30.js — override 4 colonne (caricare DOPO grafico.js)
// Adatta pnlCombinatoAt, delta, ancore e curve a COLONNE / resByCol

function buildResByCol(scheda) {
  const map = {};
  (typeof COLONNE !== 'undefined' ? COLONNE : ['front_1', 'front_2', 'back_1', 'back_2']).forEach(col => {
    map[col] = calcolaColonna(scheda, col);
  });
  map.NES = map.front_1;
  map.MES = map.back_1;
  return map;
}

function _normalizeResByCol(resByColOrNES, resMES) {
  if (resByColOrNES && typeof resByColOrNES === 'object' && !Array.isArray(resByColOrNES)) {
    if (resByColOrNES.front_1 || resByColOrNES.back_1 || resByColOrNES.NES || resByColOrNES.MES) {
      const m = Object.assign({}, resByColOrNES);
      if (!m.front_1 && m.NES) m.front_1 = m.NES;
      if (!m.back_1 && m.MES) m.back_1 = m.MES;
      if (!m.NES && m.front_1) m.NES = m.front_1;
      if (!m.MES && m.back_1) m.MES = m.back_1;
      return m;
    }
  }
  return {
    front_1: resByColOrNES,
    back_1: resMES,
    front_2: null,
    back_2: null,
    NES: resByColOrNES,
    MES: resMES
  };
}

function pnlCombinatoAt(scheda, S, mode, resByColOrNES, resMES) {
  let tot = cashAttivo();
  const basis = parseFloat(scheda.basis) || 0;
  const resByCol = _normalizeResByCol(resByColOrNES, resMES);
  const cols = (typeof COLONNE !== 'undefined') ? COLONNE : ['front_1', 'front_2', 'back_1', 'back_2'];

  cols.forEach(col => {
    const res = resByCol[col];
    if (!res || !colonnaNelMondo(res)) return;
    const Scol = (typeof isColonnaBack === 'function' && isColonnaBack(col)) ? (S + basis) : S;
    tot += pnlFutureApertoAt(Scol, col, res);
  });

  const mondo = mondoAttivo();
  const firstExp = mode === 'expiry' ? firstExpiryOpzioni(scheda) : null;
  (scheda.opzioni || []).forEach(opz => {
    if (mondoOpzione(opz) !== mondo) return;
    tot += pnlOpzioneSuScheda(scheda, opz, S, mode, firstExp);
  });
  return tot;
}

function deltaNettoTotale(scheda, resByColOrNES, resMES) {
  let d = 0;
  const mondo = mondoAttivo();
  const divLotto = (mondo === 'AZIONI') ? 100 : 1;
  const tipoRif = (mondo === 'FUT') ? tipoRiferimentoFut(scheda) : null;
  const scala = (tipo) => {
    if (mondo !== 'FUT' || !tipoRif || !TAGLIA_FUT[tipo]) return 1;
    return TAGLIA_FUT[tipo] / TAGLIA_FUT[tipoRif];
  };
  const resByCol = _normalizeResByCol(resByColOrNES, resMES);
  const cols = (typeof COLONNE !== 'undefined') ? COLONNE : ['front_1', 'front_2', 'back_1', 'back_2'];

  cols.forEach(col => {
    const res = resByCol[col];
    if (colonnaNelMondo(res) && res && res.qtaNetta !== 0) {
      d += (res.qtaNetta / divLotto) * scala(res.tipo);
    }
  });

  (scheda.opzioni || []).forEach(opz => {
    if (opz.attivo === false || opz.stato === 'CHIUSA') return;
    if (mondoOpzione(opz) !== mondo) return;
    const g = calcolaGrecheOpzione(opz);
    if (!isFinite(g.delta)) return;
    const segno = opz.pos === 'SELL' ? -1 : 1;
    d += segno * (opz.qta || 0) * g.delta * scala(opz.strumento || 'MES');
  });
  return d;
}

function collectStructureAnchors(spot, scheda) {
  const pts = [spot];
  const target = scheda || schedaAttiva();
  if (!target) return pts.filter(p => isFinite(p) && p > 0);
  const basis = parseFloat(target.basis) || 0;
  const cols = (typeof COLONNE !== 'undefined') ? COLONNE : ['front_1', 'front_2', 'back_1', 'back_2'];
  cols.forEach(col => {
    const res = calcolaColonna(target, col);
    if (!colonnaNelMondo(res)) return;
    const shift = (typeof isColonnaBack === 'function' && isColonnaBack(col)) ? basis : 0;
    if (res && !isNaN(res.mediaPulita) && res.qtaNetta !== 0) pts.push(res.mediaPulita - shift);
    (target[col] || []).forEach(m => {
      if (m.attivo === false) return;
      if (target.soloAperte && (m.quantitaChiusa || 0) >= (m.quantita || 0)) return;
      if (m.prezzoPulito > 0) pts.push(m.prezzoPulito - shift);
    });
  });
  const mondo = mondoAttivo();
  (target.opzioni || []).forEach(o => {
    if (o.attivo === false) return;
    if (mondoOpzione(o) !== mondo) return;
    const k = strikeInFront(o, basis);
    if (k > 0) pts.push(k);
  });
  return pts.filter(p => isFinite(p) && p > 0);
}

function fitChartToStructure() {
  if (!(chartView.lastSpot > 0)) return;
  const spot = chartView.lastSpot;
  const scheda = schedaAttiva();
  const resByCol = buildResByCol(scheda);
  const scan = scanRangeForBE(spot);
  const bes = findBreakevensRobust(scheda, spot, scan.minS, scan.maxS, resByCol);
  chartView.breakevens = bes;
  updateBreakevenLabels(bes, spot);
  const popAttiva = calcolaPOP(scheda, spot, bes, resByCol, null, scan.minS, scan.maxS);
  updatePOPLabel(popAttiva);
  scheda.popUltima = (popAttiva && isFinite(popAttiva.total)) ? popAttiva.total : null;
  const centered = centeredChartRange(spot, bes);
  chartView.userMoved = false;
  chartView.xMin = centered.minS;
  chartView.xMax = centered.maxS;
  chartView.baseMin = centered.minS;
  chartView.baseMax = centered.maxS;
  redrawChartFromView();
}

function buildCurveSets(minS, maxS) {
  const sets = [];
  const prec = schedaPrecedente();
  if (prec) {
    const resByCol = buildResByCol(prec);
    sets.push({
      nome: prec.nome,
      ruolo: 'precedente',
      colore: COLORE_PRECEDENTE,
      pts: buildPayoffPoints(prec, minS, maxS, resByCol),
      resByCol,
      resNES: resByCol.front_1 || resByCol.NES,
      resMES: resByCol.back_1 || resByCol.MES
    });
  }
  const att = schedaAttiva();
  const resByCol = buildResByCol(att);
  sets.push({
    nome: att.nome,
    ruolo: 'corrente',
    colore: COLORE_CORRENTE,
    pts: buildPayoffPoints(att, minS, maxS, resByCol),
    resByCol,
    resNES: resByCol.front_1 || resByCol.NES,
    resMES: resByCol.back_1 || resByCol.MES
  });
  return sets;
}

function buildPayoffPoints(scheda, minS, maxS, resByColOrNES, resMES) {
  const resByCol = _normalizeResByCol(resByColOrNES, resMES);
  const n = 220;
  const events = collectPayoffEvents(scheda, minS, maxS, resByCol);
  const xs = [];
  for (let i = 0; i <= n; i++) xs.push(minS + i * (maxS - minS) / n);
  events.forEach(e => {
    if (isFinite(e) && e >= minS && e <= maxS) xs.push(e);
  });
  const sorted = [...new Set(xs.map(x => +x))].filter(x => isFinite(x)).sort((a, b) => a - b);
  return sorted.map(S => ({
    S,
    pnlExpiry: pnlCombinatoAt(scheda, S, 'expiry', resByCol),
    pnlNow:    pnlCombinatoAt(scheda, S, 'now',    resByCol)
  }));
}

function collectPayoffEvents(scheda, minS, maxS, resByColOrNES, resMES) {
  const events = new Set([minS, maxS]);
  const mondo = mondoAttivo();
  const basis = parseFloat(scheda.basis) || 0;
  const resByCol = _normalizeResByCol(resByColOrNES, resMES);
  (scheda.opzioni || []).forEach(o => {
    if (o.attivo === false || o.stato === 'CHIUSA') return;
    if (mondoOpzione(o) !== mondo) return;
    const k = strikeInFront(o, basis);
    if (k > 0) events.add(k);
  });
  const cols = (typeof COLONNE !== 'undefined') ? COLONNE : ['front_1', 'front_2', 'back_1', 'back_2'];
  cols.forEach(col => {
    const res = resByCol[col];
    if (!colonnaNelMondo(res)) return;
    const shift = (typeof isColonnaBack === 'function' && isColonnaBack(col)) ? basis : 0;
    if (res && !isNaN(res.mediaPulita) && res.qtaNetta !== 0) events.add(res.mediaPulita - shift);
    (scheda[col] || []).forEach(m => {
      if (m.attivo === false) return;
      if (scheda.soloAperte && (m.quantitaChiusa || 0) >= (m.quantita || 0)) return;
      if (m.prezzoPulito > 0) events.add(m.prezzoPulito - shift);
    });
  });
  return events;
}

function aggiornaPayoffPreview(scheda, resByColOrNES, resMES) {
  const resByCol = _normalizeResByCol(resByColOrNES, resMES);
  const spot = parseFloat(el('prezzoSpot').value) || 0;
  if (!(spot > 0)) return;

  chartView.lastSpot = spot;
  chartView.lastResNES = resByCol.front_1 || resByCol.NES;
  chartView.lastResMES = resByCol.back_1 || resByCol.MES;

  const delta = deltaNettoTotale(scheda, resByCol);
  const dEl = el('deltaTot');
  if (dEl) {
    dEl.textContent = isFinite(delta) ? formatGreek(delta, 2) : '—';
    dEl.className = 'rg-val ' + (!isFinite(delta) ? 'muted' : (delta >= 0 ? 'green' : 'red'));
  }
  const sEl = el('deltaSens');
  if (sEl) {
    const sens = deltaSensibilitaPerPunto(delta);
    sEl.textContent = sens || '';
  }

  if (!chartView.userMoved || chartView.xMin == null) {
    fitChartToStructure();
  } else {
    redrawChartFromView();
  }
}
