// target.js — Target mensile (casella nella barra in alto, accanto a Reset).
// Mostra il target in % e l'obiettivo corrispondente in $:
//   obiettivo mensile = capitale × target % (es. 3,000 × 2% = $60).
// Clic sulla casella: finestrella per impostare capitale e percentuale.
// Capitale e % restano su questo dispositivo (localStorage), indipendenti
// dalla strategia aperta e dall'asset scelto.
// Strategia reale con «Conta nel target mensile»: nel riepilogo, sotto il PmG,
//   al mese = PmG × 30 (mese fisso di 30 giorni: il mese solare è solo il periodo
//   di riferimento) e quota del target = al mese ÷ obiettivo mensile.
(function () {
  const CHIAVE = 'mastering_target_v1';
  const PREDEFINITI = { capitale: 3000, pct: 2 };
  const GIORNI_MESE = 30;

  function leggi() {
    try {
      const o = JSON.parse(localStorage.getItem(CHIAVE) || 'null');
      if (o && typeof o === 'object') {
        return {
          capitale: o.capitale === '' || o.capitale == null ? '' : Number(o.capitale),
          pct: o.pct === '' || o.pct == null ? '' : Number(o.pct)
        };
      }
    } catch (e) { /* salvataggio illeggibile: si riparte dai predefiniti */ }
    return Object.assign({}, PREDEFINITI);
  }
  function salva(v) {
    try { localStorage.setItem(CHIAVE, JSON.stringify(v)); }
    catch (e) { /* storage pieno o bloccato: resta solo a video */ }
  }

  let imp = leggi();

  // Obiettivo mensile in $ (null se capitale o % mancanti)
  function obiettivoMensile() {
    const c = Number(imp.capitale), p = Number(imp.pct);
    if (imp.capitale === '' || imp.pct === '' || !isFinite(c) || !isFinite(p) || c <= 0 || p <= 0) return null;
    return c * p / 100;
  }
  // Notazione anglosassone: decimali solo se servono (max 2)
  const num = v => v.toLocaleString('en-US', { minimumFractionDigits: Number.isInteger(v) ? 0 : 2, maximumFractionDigits: 2 });
  const numPct = v => v.toLocaleString('en-US', { maximumFractionDigits: 2 });

  // Riepilogo: righe «Al mese (PmG × 30)» e «Quota del target», visibili solo
  // se la strategia aperta è reale e ha la spunta. pmg: PmG giornaliero appena
  // calcolato da aggiornaPmG (calcola-tutto.js); assente = riusa l'ultimo.
  let ultimoPmG = NaN;
  function aggiornaQuota(pmg) {
    if (pmg !== undefined) ultimoPmG = pmg;
    const conta = stato.conto === 'reale' && !!stato.target;
    document.querySelectorAll('.tg-riga').forEach(n => { n.hidden = !conta; });
    if (!conta) return;
    const mese = isFinite(ultimoPmG) ? ultimoPmG * GIORNI_MESE : NaN;
    const ob = obiettivoMensile();
    const quota = (isFinite(mese) && ob !== null) ? mese / ob * 100 : NaN;
    el('tgMeseValue').textContent = isFinite(mese) ? formatEuro(mese) + ' /mese' : '—';
    el('tgMeseValue').className = 'rg-val tg-riga ' + classeSegno(mese);
    el('tgQuotaValue').textContent = isFinite(quota)
      ? quota.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + '%' : '—';
    el('tgQuotaValue').className = 'rg-val tg-riga ' + classeSegno(quota);
    el('tgQuotaNota').textContent = ob === null
      ? 'imposta capitale e % nella casella Target'
      : 'del target di $' + num(ob) + ' al mese';
  }

  // Per i passi successivi (contributo delle operazioni al target)
  window.targetMensile = {
    capitale: () => (imp.capitale === '' ? null : Number(imp.capitale)),
    pct: () => (imp.pct === '' ? null : Number(imp.pct)),
    obiettivo: obiettivoMensile,
    aggiornaQuota
  };

  function aggiornaCasella() {
    const p = Number(imp.pct);
    const ob = obiettivoMensile();
    el('tgPct').textContent = (imp.pct !== '' && isFinite(p) && p > 0) ? numPct(p) + '%' : '—%';
    el('tgUsd').textContent = ob === null ? '$—' : '$' + num(ob);
    el('btnTarget').title = ob === null
      ? 'Target mensile: clic per impostare capitale e percentuale'
      : 'Target mensile: ' + numPct(p) + '% di $' + num(Number(imp.capitale)) + ' = $' + num(ob) + ' al mese. Clic per modificare';
  }

  function apri() {
    el('tgCapitale').value = imp.capitale === '' ? '' : imp.capitale;
    el('tgPctInput').value = imp.pct === '' ? '' : imp.pct;
    el('targetPop').hidden = false;
    el('btnTarget').setAttribute('aria-expanded', 'true');
    el('tgCapitale').focus();
  }
  function chiudi() {
    el('targetPop').hidden = true;
    el('btnTarget').setAttribute('aria-expanded', 'false');
  }

  // Casella numerica → valore ('' se vuota o non valida); accetta anche la virgola
  function valore(id) {
    const s = String(el(id).value).trim().replace(',', '.');
    if (s === '') return '';
    const v = parseFloat(s);
    return isFinite(v) && v >= 0 ? v : '';
  }
  function daCaselle() {
    imp = { capitale: valore('tgCapitale'), pct: valore('tgPctInput') };
    salva(imp);
    aggiornaCasella();
    aggiornaQuota();
  }

  el('btnTarget').addEventListener('click', ev => {
    ev.stopPropagation();
    if (el('targetPop').hidden) apri(); else chiudi();
  });
  el('targetPop').addEventListener('click', ev => ev.stopPropagation());
  ['tgCapitale', 'tgPctInput'].forEach(id => el(id).addEventListener('input', daCaselle));
  el('targetPop').addEventListener('keydown', ev => {
    // preventDefault: senza, l'Invio passa alla casella appena rimessa a fuoco e la riapre
    if (ev.key === 'Enter') { ev.preventDefault(); chiudi(); el('btnTarget').focus(); }
  });
  document.addEventListener('click', () => { if (!el('targetPop').hidden) chiudi(); });
  document.addEventListener('keydown', ev => {
    if (ev.key === 'Escape' && !el('targetPop').hidden) { chiudi(); el('btnTarget').focus(); }
  });

  aggiornaCasella();
  aggiornaQuota();
})();
