// viste.js — telefono: barra in basso con le viste Grafico, Riepilogo, Posizioni, Strategie.
// Al posto della pagina lunga se ne vede una alla volta: cosa mostra ognuna lo decide
// css/telefono.css in base a body[data-vista]. Su PC e tablet quel foglio non si applica,
// qui non si muove niente e la pagina resta intera.
(function () {
  const CHIAVE = 'mastering_vista'; // dura finché l'app è aperta: serve se il telefono la ricarica
  const telefono = window.matchMedia(el('cssTelefono').media);
  const pulsanti = [...el('barraViste').querySelectorAll('[data-vai]')];
  let scorrimento = {}; // punto in cui si era arrivati in ogni vista

  function mostraVista(vista) {
    const prima = document.body.dataset.vista;
    if (telefono.matches) scorrimento[prima] = vista === prima ? 0 : window.scrollY; // già lì: torna in cima
    document.body.dataset.vista = vista;
    pulsanti.forEach(b => {
      if (b.dataset.vai === vista) b.setAttribute('aria-current', 'page');
      else b.removeAttribute('aria-current');
    });
    try { sessionStorage.setItem(CHIAVE, vista); } catch (e) { /* memoria non disponibile: si riparte dal grafico */ }
    window.aggiornaTestaVista();
    if (!telefono.matches) return;
    if (vista !== prima) calcolaTutto(); // da nascosto il grafico non ha misure: si ridisegna ora che si vede
    window.scrollTo(0, scorrimento[vista] || 0);
  }

  // In testa alle viste: quale strategia è aperta, o l'asset se non ha un nome
  // (il conto lo dicono le etichette REALE / DEMO)
  window.aggiornaTestaVista = function () {
    el('nomeVista').textContent = !stato.modalita ? 'Scegli l\'asset in «Strategie»'
      : (el('nomeStrategia').value.trim() || el('modalitaGlobale').selectedOptions[0].textContent);
    const attiva = el('schedeTabs').querySelector('.scheda-tab.active');
    if (attiva && telefono.matches) el('schedeTabs').scrollLeft = attiva.offsetLeft - el('schedeTabs').offsetLeft - 12;
  };

  // Strategia aperta dal cloud, dal target o da file: si va a guardarla
  window.vistaDopoCaricamento = function () {
    if (!telefono.matches) return;
    mostraVista('grafico');
    scorrimento = {};
    window.scrollTo(0, 0);
  };

  pulsanti.forEach(b => b.addEventListener('click', () => mostraVista(b.dataset.vai)));

  // Scenario: il menu si apre sotto il grafico, la pagina scorre quel tanto che serve per vederli insieme
  el('btnWhatIf').addEventListener('click', () => {
    if (telefono.matches && !el('whatIfMenu').hidden) el('whatIfMenu').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  });

  // All'avvio, dopo main.js: senza asset si parte da Strategie, dove si sceglie o si carica
  document.addEventListener('DOMContentLoaded', () => {
    let ultima = '';
    try { ultima = sessionStorage.getItem(CHIAVE) || ''; } catch (e) { /* come sopra */ }
    if (!pulsanti.some(b => b.dataset.vai === ultima)) ultima = 'grafico';
    mostraVista(stato.modalita ? ultima : 'strategie');
  });
})();
