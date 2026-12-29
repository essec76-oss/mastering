// accesso.js — login (email e password) per le strategie nel cloud.
// Calcoli, grafico, «Esporta file» e «Importa file» funzionano anche senza accesso: l'account serve
// per leggere, salvare ed eliminare le strategie nel cloud e per il conteggio del target mensile.
// Il blocco vero è nel database (supabase/schema.sql): senza login la tabella non risponde.
// L'accesso resta attivo su questo dispositivo finché non si preme «Esci».

// Chi è collegato si legge dall'accesso salvato sul dispositivo: subito, senza aspettare la rete,
// e resta valido se la connessione manca per un momento. null = nessuno collegato.
function utenteSalvato() {
  try { return JSON.parse(localStorage.getItem(CHIAVE_ACCESSO)).user || null; }
  catch (e) { return null; }
}
let utenteCloud = utenteSalvato();

// True se il cloud c'è ma nessuno è collegato. Senza la libreria Supabase (rete assente
// all'apertura) si lavora sulle copie salvate in locale, come sempre.
function serveAccesso() { return !!getSupabase() && !utenteCloud; }

function aggiornaPulsanteAccesso() {
  const b = el('btnAccesso');
  b.hidden = !getSupabase();
  b.classList.toggle('collegato', !!utenteCloud);
  b.setAttribute('aria-label', utenteCloud ? 'Account' : 'Accedi');
  b.title = utenteCloud ? 'Collegato come ' + utenteCloud.email : 'Accedi per usare le strategie nel cloud';
}

// Rilegge chi è collegato; se è cambiato aggiorna il conteggio del target
function aggiornaUtente() {
  const prima = utenteCloud ? utenteCloud.id : '';
  utenteCloud = utenteSalvato();
  aggiornaPulsanteAccesso();
  if ((utenteCloud ? utenteCloud.id : '') === prima) return;
  if (window.targetMensile) window.targetMensile.ricarica();
  if (typeof window.ricaricaElencoVista === 'function') window.ricaricaElencoVista(); // telefono (viste.js)
}

function testoErroreAccesso(e) {
  const testi = {
    invalid_credentials: 'Email o password non corretti',
    email_not_confirmed: 'Account non ancora confermato',
    same_password: 'La nuova password è uguale a quella attuale',
    weak_password: 'Password troppo debole: usane una più lunga',
    over_request_rate_limit: 'Troppi tentativi: riprova tra qualche minuto'
  };
  if (testi[e.code]) return testi[e.code];
  if (e.status === 429) return testi.over_request_rate_limit;
  if (!e.status || e.status >= 500) return 'Il cloud non risponde: controlla la connessione e riprova';
  return e.message || 'Accesso non riuscito';
}

// ============================================================
// FINESTRE «Accedi» E «Account»
// ============================================================
function _finestraAccesso(id, aperta) {
  const ov = el(id);
  ov.style.display = aperta ? 'flex' : 'none';
  ov.setAttribute('aria-hidden', aperta ? 'false' : 'true');
}
function _finestraAccessoAperta(id) { return el(id).style.display !== 'none'; }
function _erroreAccesso(id, testo) {
  el(id).textContent = testo || '';
  el(id).hidden = !testo;
}

// Chi ha chiesto l'accesso (Salva, Carica, Elimina) aspetta l'esito: true = collegato, false = annullato
let _attesaAccesso = null;
function richiediAccesso(motivo) {
  if (!serveAccesso()) return Promise.resolve(true);
  chiudiAccesso(false); // una richiesta rimasta aperta si considera annullata
  el('modalAccessoSub').textContent = motivo || 'Con il tuo account apri e salvi le strategie nel cloud.';
  _erroreAccesso('accessoErrore', '');
  _finestraAccesso('modalAccessoOverlay', true);
  (el('accessoEmail').value ? el('accessoPassword') : el('accessoEmail')).focus();
  return new Promise(esito => { _attesaAccesso = esito; });
}
function chiudiAccesso(esito) {
  _finestraAccesso('modalAccessoOverlay', false);
  el('accessoPassword').value = '';
  const attesa = _attesaAccesso;
  _attesaAccesso = null;
  if (attesa) attesa(esito);
}

function apriAccount() {
  if (!utenteCloud) { richiediAccesso(); return; }
  el('accountEmail').textContent = utenteCloud.email;
  el('accountUtente').value = utenteCloud.email;
  _erroreAccesso('accountErrore', '');
  _finestraAccesso('modalAccountOverlay', true);
}
function chiudiAccount() {
  _finestraAccesso('modalAccountOverlay', false);
  el('accountPassword').value = '';
  el('accountPassword2').value = '';
}

// Esegue una richiesta al servizio di login tenendo spento il pulsante; restituisce l'errore o null
async function _chiamaAccesso(pulsante, richiesta) {
  pulsante.disabled = true;
  try {
    const { error } = await richiesta();
    return error || null;
  } catch (e) { return e; }
  finally { pulsante.disabled = false; }
}

el('formAccesso').addEventListener('submit', async e => {
  e.preventDefault();
  const email = el('accessoEmail').value.trim(), password = el('accessoPassword').value;
  if (!email || !password) { _erroreAccesso('accessoErrore', 'Scrivi email e password'); return; }
  const errore = await _chiamaAccesso(el('accessoInvia'), () => getSupabase().auth.signInWithPassword({ email, password }));
  if (errore) {
    _erroreAccesso('accessoErrore', testoErroreAccesso(errore));
    el('accessoPassword').select();
    return;
  }
  aggiornaUtente();
  mostraStatus('✓ Accesso effettuato');
  chiudiAccesso(true);
});

el('formAccount').addEventListener('submit', async e => {
  e.preventDefault();
  const nuova = el('accountPassword').value;
  if (nuova.length < 8) { _erroreAccesso('accountErrore', 'Usa almeno 8 caratteri'); return; }
  if (nuova !== el('accountPassword2').value) { _erroreAccesso('accountErrore', 'Le due password non coincidono'); return; }
  const errore = await _chiamaAccesso(el('accountCambia'), () => getSupabase().auth.updateUser({ password: nuova }));
  if (errore) { _erroreAccesso('accountErrore', testoErroreAccesso(errore)); return; }
  chiudiAccount();
  mostraStatus('✓ Password cambiata');
});

// Esce solo da questo dispositivo; il lavoro aperto sulla pagina resta com'è
el('accountEsci').addEventListener('click', async () => {
  await _chiamaAccesso(el('accountEsci'), () => getSupabase().auth.signOut({ scope: 'local' }));
  aggiornaUtente();
  chiudiAccount();
  mostraStatus('✓ Sei uscito dal cloud');
});

el('btnAccesso').addEventListener('click', apriAccount);
el('accessoAnnulla').addEventListener('click', () => chiudiAccesso(false));
el('accountChiudi').addEventListener('click', chiudiAccount);
el('modalAccessoOverlay').addEventListener('click', e => { if (e.target === e.currentTarget) chiudiAccesso(false); });
el('modalAccountOverlay').addEventListener('click', e => { if (e.target === e.currentTarget) chiudiAccount(); });
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  if (_finestraAccessoAperta('modalAccessoOverlay')) chiudiAccesso(false);
  if (_finestraAccessoAperta('modalAccountOverlay')) chiudiAccount();
});

// Accesso, uscita e rinnovo (anche da un'altra scheda del browser) arrivano come eventi.
// setTimeout: dentro l'evento non si possono chiamare altre funzioni di Supabase.
if (getSupabase()) getSupabase().auth.onAuthStateChange(evento => setTimeout(() => {
  aggiornaUtente();
  if (evento === 'PASSWORD_RECOVERY') apriAccount(); // link «reimposta password» ricevuto per email
}, 0));
aggiornaPulsanteAccesso();
