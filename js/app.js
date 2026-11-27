// Teacher's Desk — app shell.
// Static page: no server, no AI calls. Data is read from the user's own
// folder in the browser and never uploaded.

(function () {
  const tabs = document.querySelectorAll('.tabs [data-tab]');
  const panels = document.querySelectorAll('.panel');
  const DEFAULT_TAB = 'logbook';

  function show(id) {
    if (!document.getElementById(id)) id = DEFAULT_TAB;
    tabs.forEach(t => t.setAttribute('aria-selected', String(t.dataset.tab === id)));
    panels.forEach(p => p.classList.toggle('active', p.id === id));
  }

  tabs.forEach(t => t.addEventListener('click', () => {
    location.hash = t.dataset.tab;
  }));

  window.addEventListener('hashchange', () => show(location.hash.slice(1)));
  show(location.hash.slice(1) || DEFAULT_TAB);
})();
