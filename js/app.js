// Teacher's Desk — app entry.
// Static page: no server, no AI calls. Private data is read from the owner's
// teacher-desk-data repo (token login) and never stored by this site.

import { initAccess } from './access-ui.js?v=202612201830';
import { renderToday } from './today.js?v=202612201830';
import { renderAttendance } from './attendance.js?v=202612201830';
import { renderClasses } from './classes.js?v=202612201830';
import { VERSION } from './config.js?v=202612201830';
import { renderPapers } from './papers.js?v=202612201830';
import { renderLogbook } from './logbook.js?v=202612201830';

const RENDER = {
  today: renderToday,
  attendance: renderAttendance,
  classes: renderClasses,
  logbook: renderLogbook,
  papers: renderPapers,
};
const DEFAULT_TAB = 'today';
let current = DEFAULT_TAB;

function show(id) {
  const el = document.getElementById(id);
  if (!el || !el.classList.contains('panel')) id = DEFAULT_TAB;
  current = id;
  document.querySelectorAll('.tabs [data-tab]').forEach(t => t.setAttribute('aria-selected', String(t.dataset.tab === id)));
  document.querySelectorAll('.panel').forEach(p => p.classList.toggle('active', p.id === id));
  if (RENDER[id]) RENDER[id]();
}

document.querySelectorAll('.tabs [data-tab]').forEach(t => t.addEventListener('click', () => { location.hash = t.dataset.tab; }));
window.addEventListener('hashchange', () => show(location.hash.slice(1)));
document.addEventListener('desk:unlock', () => show(current));
// On lock, wipe EVERY panel (not just the visible one), so no student data stays in the page.
document.addEventListener('desk:lock', () => { Object.values(RENDER).forEach(fn => fn()); show(current); });

document.querySelector('.foot').append(Object.assign(document.createElement('p'), { className: 'hint', textContent: `Version ${VERSION}` }));
initAccess();
show(location.hash.slice(1) || DEFAULT_TAB);
window.__deskStarted = true;
