// "Logbook" tab: read-only list of what was taught, per class.
// Entries are made on the "Today" screen. The college print format comes later (HOD).

import { h, clear, lockedNotice, prettyTopic } from './ui.js?v=202611280435';
import { isUnlocked } from './vault.js?v=202611280435';
import { loadCourses, loadCourse } from './store.js?v=202611280435';
import { splitList } from './csv.js?v=202611280435';

let courseId = null;
const panel = () => document.getElementById('logbook-body');

export async function renderLogbook() {
  const p = panel();
  if (!isUnlocked()) return lockedNotice(p, 'the logbook');
  clear(p).append(h('p', { class: 'placeholder' }, 'Loading…'));
  try {
    const data = await loadCourses();
    if (!data.courses.length) { clear(p).append(h('p', { class: 'placeholder' }, 'Add your classes first in the Classes tab.')); return; }
    if (!data.courses.some(c => c.id === courseId)) courseId = data.courses[0].id;
    const rec = await loadCourse(courseId);
    const rows = [...rec.log].reverse();
    clear(p).append(
      h('label', { class: 'field' }, h('span', {}, 'Class'),
        h('select', { onchange: e => { courseId = e.target.value; renderLogbook(); } },
          data.courses.map(c => h('option', { value: c.id, selected: c.id === courseId }, `${c.class}${c.div ? ' ' + c.div : ''} · ${c.subject}`)))),
      h('p', { class: 'hint' }, `${rows.length} lecture(s) recorded. Printing in the college diary format will be added once the format is confirmed.`),
      rows.length ? h('div', { class: 'table-wrap' }, h('table', { class: 'att log' },
        h('thead', {}, h('tr', {}, h('th', {}, 'Date'), h('th', {}, 'Lecture'), h('th', {}, 'Topics'), h('th', {}, 'Remarks'))),
        h('tbody', {}, rows.map(r => h('tr', {},
          h('td', {}, r.date), h('td', {}, r.lecture),
          h('td', { class: 'left' }, splitList(r.topics).map(prettyTopic).join(', ')),
          h('td', { class: 'left' }, r.remarks)))))) : h('p', { class: 'placeholder' }, 'Nothing recorded yet.'));
  } catch (e) { clear(p).append(h('p', { class: 'msg error' }, e.message)); }
}
