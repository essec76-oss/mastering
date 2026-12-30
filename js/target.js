// target.js — Target mensile (casella nella barra in alto, accanto a Reset).
// Mostra il target in % e l'obiettivo corrispondente in $:
//   obiettivo mensile = capitale × target % (es. 3,000 × 2% = $60).
// Capitale e % restano su questo dispositivo (localStorage), indipendenti
// dalla strategia aperta e dall'asset scelto.
// IN CORSO (sempre visibile, qualunque strategia sia aperta, anche demo): somma
//   delle strategie salvate REALI con «Conta nel target mensile» ancora aperte oggi.
//   Per ognuna, sull'ultima scheda salvata (ultima comparazione, altrimenti la
//   Matrice) e con i suoi parametri: PmG = PL a scadenza (allo spot della scheda)
//   ÷ giorni dalla data iniziale della Matrice alla prima scadenza (come il PmG
//   del riepilogo); al mese = PmG × 30; % mese = al mese ÷ capitale, confrontata
//   col target % (verde se lo raggiunge, giallo sotto, rosso se negativa).
// Clic sulla casella: riquadro con le operazioni, il totale, quanto manca al
// target, capitale e percentuale.
// Finestra mobile: sempre i prossimi 30 giorni da oggi (non il mese solare). Ogni
//   operazione aperta vale PmG × 30 pieni; il PmG totale (somma di tutte) vale fino
//   alla prima scadenza, poi l'operazione scaduta esce e si passa alla successiva.
// Strategia reale con «Conta nel target mensile»: nel riepilogo, sotto il PmG,
//   al mese = PmG × 30 e rendimento mese = al mese ÷ capitale.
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

  // Rendimento mensile % sul capitale: stessa unità del target % (es. 3.80% contro 2%),
  // al posto della «quota del target» (es. 189.89%), che non era confrontabile col 2%.
  function capitaleNum() {
    const c = Number(imp.capitale);
    return (imp.capitale !== '' && isFinite(c) && c > 0) ? c : null;
  }
  function pctNum() {
    const p = Number(imp.pct);
    return (imp.pct !== '' && isFinite(p) && p > 0) ? p : null;
  }
  function rendimentoPct(mese) {
    const c = capitaleNum();
    return (c !== null && isFinite(mese)) ? mese / c * 100 : NaN;
  }
  // Confronto col target: 'pos' raggiunto, 'sotto' non ancora, 'neg' rendimento negativo
  function esitoTarget(r) {
    if (!isFinite(r)) return '';
    if (Math.round(r * 100) < 0) return 'neg';
    const p = pctNum();
    return (p !== null && Math.round(r * 100) >= Math.round(p * 100)) ? 'pos' : 'sotto';
  }

  // Riepilogo: righe «Al mese (PmG × 30)» e «Rendimento mese», visibili solo
  // se la strategia aperta è reale e ha la spunta. pmg: PmG giornaliero appena
  // calcolato da aggiornaPmG (calcola-tutto.js); assente = riusa l'ultimo.
  let ultimoPmG = NaN;
  function aggiornaQuota(pmg) {
    if (pmg !== undefined) ultimoPmG = pmg;
    const conta = stato.conto === 'reale' && !!stato.target;
    document.querySelectorAll('.tg-riga').forEach(n => { n.hidden = !conta; });
    if (!conta) return;
    const mese = isFinite(ultimoPmG) ? ultimoPmG * GIORNI_MESE : NaN;
    const r = rendimentoPct(mese);
    el('tgMeseValue').textContent = isFinite(mese) ? formatEuro(mese) + ' /mese' : '—';
    el('tgMeseValue').className = 'rg-val tg-riga ' + classeSegno(mese);
    el('tgQuotaValue').textContent = isFinite(r)
      ? r.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + '%' : '—';
    el('tgQuotaValue').className = 'rg-val tg-riga ' + classeSegno(r);
    const c = capitaleNum(), p = pctNum(), ob = obiettivoMensile();
    el('tgQuotaNota').textContent = (c === null || p === null)
      ? 'imposta capitale e % nella casella Target'
      : 'sul capitale di $' + num(c) + ' · target ' + numPct(p) + '% ($' + num(ob) + ')';
  }

  // ============================================================
  // OPERAZIONI IN CORSO — strategie salvate reali con la spunta
  // ============================================================
  let ops = [];          // in corso (contano nel target)
  let realizzate = [];   // chiuse (nessuna posizione aperta) o scadute: profitto realizzato
  let inizioPrima = '';  // data di partenza della prima operazione con la spunta
  let fuori = [];        // con la spunta ma fuori dal conteggio (non calcolabili, aperte senza scadenza)
  let caricato = false;  // primo calcolo concluso
  let seqCalcolo = 0;    // scarta i risultati di un calcolo superato da uno più recente

  const pct2 = v => v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + '%';
  const soldi = v => (v < 0 ? '−$' : '$') + formatEuro(Math.abs(v));
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g,
    c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const primo = (...xs) => { for (const x of xs) if (x !== undefined && x !== null && x !== '') return x; return ''; };
  function giorniTra(daIso, aIso) {
    const a = Date.parse(daIso + 'T00:00:00'), b = Date.parse(aIso + 'T00:00:00');
    return (isFinite(a) && isFinite(b)) ? Math.round((b - a) / 86400000) : null;
  }

  // Una strategia salvata → { nome, tipo, inizio, esito, scadenza, giorni, pl, pmg, mese, motivo }.
  // tipo 'corso': opzioni con scadenza da oggi in poi → PmG × 30 nell'in corso.
  // tipo 'realizzata': chiusa (nessuna posizione aperta, es. azioni vendute) o
  //   scaduta → pl = profitto realizzato (P&L a scadenza dell'ultima scheda, cash incluso).
  // motivo non vuoto = fuori dal conteggio. Il PL si calcola in un contesto
  // temporaneo (come le anteprime dell'elenco): la pagina non cambia.
  function calcolaOperazione(nome, dati) {
    const op = { nome, tipo: '', inizio: '', esito: '', scadenza: '', giorni: null, pl: NaN, pmg: NaN, mese: NaN, motivo: '' };
    if (!dati || !Array.isArray(dati.schede) || !dati.schede.length) { op.motivo = 'dati mancanti'; return op; }
    const schede = dati.schede.map(migraScheda);
    const idx = schede.length - 1;
    const s = schede[idx];                 // ultima comparazione (o la Matrice)
    const par = s.par || {};
    const par0 = schede[0].par || {};      // Matrice: data di partenza dell'operazione
    op.inizio = primo(par0.dataAnalisiIniziale, par.dataAnalisiIniziale, dati.dataAnalisiIniziale, par0.dataAnalisi, dati.dataAnalisi);
    // Stesse opzioni del PmG del riepilogo: attive, non chiuse, con scadenza
    const opz = (s.opzioni || []).filter(o => o && o.attivo !== false && o.stato !== 'CHIUSA' && o.scadenza);
    const chiusa = !opz.length && strategiaSenzaPosizioni(s);
    if (!opz.length && !chiusa) { op.motivo = 'posizione aperta senza scadenza: conterà quando la chiudi'; return op; }
    if (opz.length) op.scadenza = opz.map(o => o.scadenza).sort()[0];
    const scaduta = !!opz.length && op.scadenza < dataOggiIso();
    op.tipo = (chiusa || scaduta) ? 'realizzata' : 'corso';
    op.esito = chiusa ? 'chiusa' : (scaduta ? 'scaduta il ' + op.scadenza : '');
    if (op.tipo === 'corso') {
      op.giorni = giorniTra(op.inizio, op.scadenza);
      if (!(op.giorni > 0)) { op.motivo = 'durata non calcolabile'; return op; }
    }
    // Chiusa: nessuna posizione aperta, il P&L non dipende dal prezzo (spot di ripiego)
    let spot = parseFloat(primo(par.spot, dati.prezzoSpot));
    if (!(spot > 0) && chiusa) spot = 1;
    if (!(spot > 0)) { op.motivo = 'prezzo spot mancante'; return op; }
    const strumento = s.strumentoOpzioni || (opz[0] && opz[0].strumento) ||
      (dati.modalitaGlobale === 'azioni' ? 'AZIONI' : 'MES');

    const bk = { schede: stato.schede, attiva: stato.attiva, cash: stato.cash, spotSS: spotSenzaScenario };
    const ripristini = [];
    try {
      stato.schede = schede;
      stato.attiva = idx;
      stato.cash = parseFloat(primo(par.cash, dati.cash, 0)) || 0;
      spotSenzaScenario = null;
      const valori = [
        ['prezzoSpot', spot],
        ['riskFree', primo(par.riskFree, dati.riskFree, 0)],
        ['volAtm', primo(par.volAtm, dati.volAtm)],
        ['volAtmBack', primo(s.volAtmBack)],
        ['divYield', primo(par.divYield, dati.divYield, 0)],
        ['dataAnalisi', primo(par.dataAnalisi, dati.dataAnalisi, dataOggiIso())],
        ['cash', stato.cash],
        ['strumentoOpzioni', strumento]
      ];
      const ora = (typeof window.oraCongelataScheda === 'function') ? window.oraCongelataScheda(s) : null;
      if (ora) valori.push(['oraAnalisi', ora]);
      // Valori temporanei: le caselle a video non cambiano
      valori.forEach(([id, v]) => { const e = el(id); if (e) ripristini.push(valoreTemporaneo(e, v)); });
      const calcola = () => pnlCombinatoAt(s, spot, 'expiry', calcolaTutteLeColonne(s));
      op.pl = window.conScenarioWhatIf ? window.conScenarioWhatIf(null, calcola) : calcola();
    } catch (e) {
      op.pl = NaN;
    } finally {
      ripristini.reverse().forEach(r => r());
      stato.schede = bk.schede;
      stato.attiva = bk.attiva;
      stato.cash = bk.cash;
      spotSenzaScenario = bk.spotSS;
    }
    if (!isFinite(op.pl)) { op.motivo = 'PL a scadenza non calcolabile'; return op; }
    if (op.tipo === 'corso') {
      op.pmg = op.pl / op.giorni;
      op.mese = op.pmg * GIORNI_MESE;
    }
    return op;
  }

  // Realizzato dall'inizio della prima operazione con la spunta fino a oggi:
  // totale ÷ giorni trascorsi = PmG realizzato; × 30 = al mese; ÷ capitale = % mese
  function statoRealizzato() {
    const tot = realizzate.reduce((t, o) => t + o.pl, 0);
    const gg = inizioPrima ? giorniTra(inizioPrima, dataOggiIso()) : null;
    const giorni = gg === null ? null : Math.max(1, gg);
    const pmg = giorni ? tot / giorni : NaN;
    const mese = pmg * GIORNI_MESE;
    return { tot, giorni, pmg, mese, r: rendimentoPct(mese) };
  }

  // Scarica le strategie salvate (cloud, altrimenti locale) e ricalcola il conteggio
  async function ricarica() {
    const mio = ++seqCalcolo;
    let tutte = {};
    try { tutte = await mappaSalvatiDati(); } catch (e) { tutte = {}; }
    if (mio !== seqCalcolo) return;
    if (window.copertura) window.copertura.strategie(tutte);   // strategie VIX per la copertura dello Scenario
    const dentro = [], chiuse = [], escluse = [];
    Object.keys(tutte).sort((a, b) => a.localeCompare(b)).forEach(nome => {
      const d = tutte[nome];
      if (!d || d.target !== true || contoDi(d) !== 'reale') return;
      const op = calcolaOperazione(nome, d);
      (op.motivo ? escluse : (op.tipo === 'realizzata' ? chiuse : dentro)).push(op);
    });
    // Ordine di scadenza: in alto la prossima a scadere (quella che fa cambiare il PmG)
    dentro.sort((a, b) => a.scadenza.localeCompare(b.scadenza) || b.mese - a.mese);
    ops = dentro;
    realizzate = chiuse;
    fuori = escluse;
    // Partenza della prima operazione (in corso o realizzata) con la spunta
    inizioPrima = dentro.concat(chiuse).map(o => o.inizio).filter(Boolean).sort()[0] || '';
    caricato = true;
    aggiornaCasella();
    renderPannello();
  }

  const totaleMese = () => ops.reduce((t, o) => t + o.mese, 0);

  // Andamento del PmG totale: somma di tutte le operazioni fino alla prima scadenza,
  // poi di quelle rimaste fino alla scadenza successiva, e così via.
  // → [{ fino: 'AAAA-MM-GG', pmg, scadono: [nomi] }]
  function scalaPmG() {
    const passi = [];
    let resto = ops.slice().sort((a, b) => a.scadenza.localeCompare(b.scadenza));
    while (resto.length) {
      const fino = resto[0].scadenza;
      passi.push({
        fino,
        pmg: resto.reduce((t, o) => t + o.pmg, 0),
        scadono: resto.filter(o => o.scadenza === fino).map(o => o.nome)
      });
      resto = resto.filter(o => o.scadenza !== fino);
    }
    return passi;
  }

  function renderPannello() {
    const corpo = el('tpCorpo');
    if (!corpo) return;
    // Finestra mobile: da oggi ai prossimi 30 giorni
    const breve = d => d.toLocaleDateString('it-IT', { day: 'numeric', month: 'short' });
    const fine = new Date();
    fine.setDate(fine.getDate() + GIORNI_MESE);
    el('tpTitolo').textContent = 'Prossimi 30 giorni';
    el('tpSub').textContent = 'dal ' + breve(new Date()) + ' al ' + breve(fine) + ' · operazioni reali con la spunta, aperte oggi';
    if (serveAccesso()) {
      corpo.innerHTML = '<p class="tp-vuoto">Accedi per vedere le operazioni in corso.</p>' +
        '<button type="button" class="btn btn-sm" data-accedi>Accedi</button>';
      return;
    }
    if (!caricato) { corpo.innerHTML = '<p class="tp-vuoto">Calcolo in corso…</p>'; return; }
    const ob = obiettivoMensile();
    const p = pctNum();
    // % mese = al mese ÷ capitale (stessa unità del target %)
    const fmtR = v => { const r = rendimentoPct(v); return isFinite(r) ? pct2(r) : '—'; };
    const cls = v => (v < 0 ? 'neg' : 'pos');
    let html = '';
    if (!ops.length) {
      html += '<p class="tp-vuoto">Nessuna operazione reale con la spunta in corso. Per farla contare: «Salva in cloud», spunta «Conta nel target mensile» e scegli Reale.</p>';
    } else {
      const tot = totaleMese();
      const totPmg = ops.reduce((t, o) => t + o.pmg, 0);
      html += '<div class="tp-scroll"><table><thead><tr><th>Operazione</th><th>Scadenza</th><th>Giorni</th><th>PL a scad.</th>' +
        '<th>PmG</th><th>Al mese</th><th title="Al mese ÷ capitale: stessa unità del target %">% mese</th></tr></thead><tbody>' +
        ops.map(o => `<tr data-nome="${esc(o.nome)}" title="Apri ${esc(o.nome)}"><td>${esc(o.nome)}</td><td>${esc(o.scadenza)}</td>` +
          `<td>${o.giorni}</td><td>${formatEuro(o.pl)}</td><td>${formatEuro(o.pmg)}</td><td>${formatEuro(o.mese)}</td>` +
          `<td class="${cls(o.mese)}">${fmtR(o.mese)}</td></tr>`).join('') +
        '</tbody><tfoot><tr><td>Totale in corso</td><td></td><td></td><td></td>' +
        `<td>${formatEuro(totPmg)}</td><td>${formatEuro(tot)}</td>` +
        `<td class="${esitoTarget(rendimentoPct(tot))}">${fmtR(tot)}</td></tr></tfoot></table></div>`;
    }
    if (ob !== null) {
      const tot = totaleMese();
      const r = rendimentoPct(tot);
      const diff = r - p;   // punti percentuali rispetto al target
      const pieno = Math.max(0, Math.min(100, tot / ob * 100));
      html += `<div class="tp-barra"><i style="width:${pieno}%"></i></div>` +
        `<div class="tp-manca"><span>In corso <b class="${esitoTarget(r)}">${pct2(r)}</b> al mese sul capitale (${soldi(tot)})</span>` +
        (Math.round(diff * 100) < 0
          ? `<span>Al target del ${numPct(p)}% mancano <b>${pct2(-diff)}</b> (${soldi(ob - tot)})</span>`
          : `<span><b class="ok">Target del ${numPct(p)}% raggiunto</b>` +
            (Math.round(diff * 100) > 0 ? ' (+' + pct2(diff) + ', +' + soldi(tot - ob) + ')' : '') + '</span>') +
        '</div>';
    } else {
      html += '<p class="tp-vuoto">Imposta capitale e target mensile qui sotto.</p>';
    }
    if (ops.length) {
      html += '<div class="tp-scala">PmG giornaliero: ' +
        scalaPmG().map(p => `<span title="Il ${esc(p.fino)} scade: ${esc(p.scadono.join(', '))}"><b>${soldi(p.pmg)}/gg</b> fino al ${esc(p.fino)}</span>`)
          .join('<span class="tp-freccia">→</span>') +
        '</div>';
    }
    // Realizzato: operazioni chiuse o scadute, dall'inizio della prima operazione
    if (realizzate.length) {
      const st = statoRealizzato();
      html += '<div class="tp-rea"><div class="tp-rea-head"><strong>Realizzato</strong>' +
        `<span class="tp-sub">dal ${esc(inizioPrima)}, inizio della prima operazione · ${st.giorni} giorn${st.giorni === 1 ? 'o' : 'i'}</span></div>` +
        '<div class="tp-scroll"><table><thead><tr><th>Operazione</th><th>Esito</th><th>Profitto realizzato</th></tr></thead><tbody>' +
        realizzate.map(o => `<tr data-nome="${esc(o.nome)}" title="Apri ${esc(o.nome)}"><td>${esc(o.nome)}</td><td>${esc(o.esito)}</td>` +
          `<td class="${cls(o.pl)}">${soldi(o.pl)}</td></tr>`).join('') +
        `</tbody><tfoot><tr><td>Totale realizzato</td><td></td><td class="${cls(st.tot)}">${soldi(st.tot)}</td></tr></tfoot></table></div>` +
        `<div class="tp-manca"><span>Media: <b>${soldi(st.pmg)}/gg</b> · ${soldi(st.mese)} al mese</span>` +
        (isFinite(st.r)
          ? `<span>= <b class="${esitoTarget(st.r)}">${pct2(st.r)}</b> al mese sul capitale${p !== null ? ' (target ' + numPct(p) + '%)' : ''}</span>`
          : '<span>imposta il capitale per la % al mese</span>') +
        '</div></div>';
    }
    if (fuori.length) {
      html += '<div class="tp-fuori">Fuori dal conteggio: ' +
        fuori.map(o => `<button type="button" data-nome="${esc(o.nome)}" title="Apri ${esc(o.nome)}">${esc(o.nome)}</button> <em>(${esc(o.motivo)})</em>`).join(' · ') +
        '</div>';
    }
    corpo.innerHTML = html;
  }

  window.targetMensile = {
    capitale: () => (imp.capitale === '' ? null : Number(imp.capitale)),
    pct: () => (imp.pct === '' ? null : Number(imp.pct)),
    obiettivo: obiettivoMensile,
    aggiornaQuota,
    ricarica
  };

  function aggiornaCasella() {
    const p = Number(imp.pct);
    const ob = obiettivoMensile();
    el('tgPct').textContent = (imp.pct !== '' && isFinite(p) && p > 0) ? numPct(p) + '%' : '—%';
    el('tgUsd').textContent = ob === null ? '$—' : '$' + num(ob);
    // PmG richiesto dal target: obiettivo ÷ 30 (es. $60 → $2.00 al giorno)
    const pmgTarget = ob !== null ? ob / GIORNI_MESE : NaN;
    el('tgPmgTarget').innerHTML = isFinite(pmgTarget) ? '<b>' + soldi(pmgTarget) + '</b>/gg' : '';
    // In corso: rendimento mensile % sul capitale delle operazioni reali con la spunta
    let titoloCorso = '';
    if (serveAccesso() || !caricato) {
      el('tgCop').textContent = serveAccesso() ? 'accedi' : '…';
      el('tgCop').className = 'tg-cop' + (serveAccesso() ? ' accesso' : '');
      if (serveAccesso()) titoloCorso = '\nIn corso: accedi per vedere le operazioni';
      el('tgCopUsd').textContent = '';
      el('tgPmgCorso').innerHTML = '';
      el('tgN').textContent = '';
      el('tgBar').style.width = '0';
    } else {
      const tot = totaleMese();
      const totPmg = ops.reduce((t, o) => t + o.pmg, 0);
      const q = ob !== null ? tot / ob * 100 : NaN;   // riempimento della barra
      const r = rendimentoPct(tot);                     // % mese sul capitale
      el('tgCop').textContent = isFinite(r) ? pct2(r) : '—%';
      el('tgCop').className = 'tg-cop ' + esitoTarget(r);
      el('tgCopUsd').textContent = soldi(tot);
      // PmG attuale: somma dei PmG delle operazioni in corso
      el('tgPmgCorso').innerHTML = '<b>' + soldi(totPmg) + '</b>/gg';
      el('tgN').textContent = ops.length + ' op.';
      el('tgBar').style.width = (isFinite(q) ? Math.max(0, Math.min(100, q)) : 0) + '%';
      const passi = scalaPmG();
      titoloCorso = '\nIn corso: ' + soldi(totPmg) + ' al giorno' + (passi.length ? ' fino al ' + passi[0].fino : '') +
        ', ' + soldi(tot) + ' al mese' +
        (isFinite(r) ? ' = ' + pct2(r) + ' del capitale (target ' + numPct(p) + '%)' : '') +
        ' (' + ops.length + ' operazion' + (ops.length === 1 ? 'e' : 'i') + ' reali con la spunta)';
    }
    // Realizzato: visibile solo con almeno un'operazione chiusa o scaduta con la spunta
    const conRea = caricato && realizzate.length > 0;
    el('tgReaWrap').hidden = !conRea;
    if (conRea) {
      const st = statoRealizzato();
      el('tgReaUsd').textContent = soldi(st.tot);
      el('tgRea').textContent = isFinite(st.r) ? pct2(st.r) + '/mese' : '—';
      el('tgRea').className = 'tg-rea ' + esitoTarget(st.r);
      titoloCorso += '\nRealizzato dal ' + inizioPrima + ' (' + st.giorni + ' gg): ' + soldi(st.tot) +
        ' = ' + soldi(st.pmg) + ' al giorno' + (isFinite(st.r) ? ', ' + pct2(st.r) + ' al mese sul capitale' : '');
    }
    el('btnTarget').title = (ob === null
      ? 'Target mensile: clic per impostare capitale e percentuale'
      : 'Target mensile: ' + numPct(p) + '% di $' + num(Number(imp.capitale)) + ' = $' + num(ob) + ' al mese, ' +
        soldi(pmgTarget) + ' al giorno (÷ 30)') +
      titoloCorso + '\nClic per il dettaglio';
  }

  function apri() {
    el('tgCapitale').value = imp.capitale === '' ? '' : imp.capitale;
    el('tgPctInput').value = imp.pct === '' ? '' : imp.pct;
    el('targetPop').hidden = false;
    el('btnTarget').setAttribute('aria-expanded', 'true');
    renderPannello();
    ricarica(); // dati sempre aggiornati all'apertura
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
    renderPannello();
  }

  el('btnTarget').addEventListener('click', ev => {
    ev.stopPropagation();
    if (el('targetPop').hidden) apri(); else chiudi();
  });
  el('targetPop').addEventListener('click', ev => {
    ev.stopPropagation();
    if (ev.target.closest('[data-accedi]')) { chiudi(); richiediAccesso(); return; }
    // Clic su un'operazione (riga o «fuori dal conteggio»): la apre in Mastering
    const r = ev.target.closest('[data-nome]');
    if (!r) return;
    chiudi();
    caricaSalvato(r.dataset.nome);
  });
  ['tgCapitale', 'tgPctInput'].forEach(id => el(id).addEventListener('input', daCaselle));
  el('targetPop').addEventListener('keydown', ev => {
    // Invio nelle caselle capitale / %: chiude. preventDefault: senza, l'Invio passa
    // alla casella appena rimessa a fuoco e la riapre
    if (ev.key === 'Enter' && ev.target.tagName === 'INPUT') { ev.preventDefault(); chiudi(); el('btnTarget').focus(); }
  });
  document.addEventListener('click', () => { if (!el('targetPop').hidden) chiudi(); });
  document.addEventListener('keydown', ev => {
    if (ev.key === 'Escape' && !el('targetPop').hidden) { chiudi(); el('btnTarget').focus(); }
  });

  aggiornaCasella();
  aggiornaQuota();
  // Primo conteggio a pagina caricata (dopo l'avvio dell'app e la libreria cloud)
  if (document.readyState === 'complete') ricarica();
  else window.addEventListener('load', () => ricarica());
})();
