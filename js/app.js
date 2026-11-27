// Teacher's Desk — app entry.
// Static page: no server, no AI calls. Private data is read from the owner's
// teacher-desk-data repo (token login) and never stored by this site.

import { initAccess } from './access-ui.js';

function initTabs() {
  const tabs = document.querySelectorAll('.tabs [data-tab]');
  const panels = document.querySelectorAll('.panel');
  const DEFAULT_TAB = 'papers';

  function show(id) {
    if (!document.getElementById(id) || !document.getElementById(id).classList.contains('panel')) id = DEFAULT_TAB;
    tabs.forEach(t => t.setAttribute('aria-selected', String(t.dataset.tab === id)));
    panels.forEach(p => p.classList.toggle('active', p.id === id));
  }

  tabs.forEach(t => t.addEventListener('click', () => { location.hash = t.dataset.tab; }));
  window.addEventListener('hashchange', () => show(location.hash.slice(1)));
  show(location.hash.slice(1) || DEFAULT_TAB);
}

initTabs();
initAccess();
