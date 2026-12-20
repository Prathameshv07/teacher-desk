// "Papers" tab. Stage 1: the question pool for a class, per unit, with the
// skipped drafts, and a preview of each question's answer and skeleton.
// Paper generation (sets, Word output) comes in later stages.

import { h, clear, lockedNotice } from './ui.js?v=202612201830';
import { isUnlocked } from './vault.js?v=202612201830';
import { loadCourses } from './store.js?v=202612201830';
import { poolFor, unitSummary, answerOf, plain } from './questions.js?v=202612201830';

let courseId = null;
const open = new Set();          // expanded units
const panel = () => document.getElementById('papers-body');
document.addEventListener('desk:lock', () => { courseId = null; open.clear(); });

const name = c => `${c.class}${c.div ? ' ' + c.div : ''} · ${c.subject}`;

export async function renderPapers() {
  const p = panel();
  if (!isUnlocked()) return lockedNotice(p, 'question papers');
  clear(p).append(h('p', { class: 'placeholder' }, 'Loading…'));
  let data;
  try { data = await loadCourses(); } catch (e) { clear(p).append(h('p', { class: 'msg error' }, e.message)); return; }
  const courses = data.courses.filter(c => c.codes && c.codes.T);
  if (!courses.length) { clear(p).append(h('p', { class: 'placeholder' }, 'No class has a theory course code yet (Classes tab).')); return; }
  if (!courses.some(c => c.id === courseId)) courseId = courses[0].id;
  const course = courses.find(c => c.id === courseId);

  const sel = h('select', { onchange: e => { courseId = e.target.value; open.clear(); renderPapers(); } },
    courses.map(c => h('option', { value: c.id, selected: c.id === courseId }, name(c))));
  const body = h('div', {}, h('p', { class: 'placeholder' }, 'Reading questions from your notes sites…'));
  clear(p).append(h('label', { class: 'field' }, h('span', {}, 'Class'), sel), body);

  let pool;
  try { pool = await poolFor(course); }
  catch (e) { clear(body).append(h('p', { class: 'msg error' }, e.message)); return; }
  if (courseId !== course.id) return;               // changed meanwhile

  const units = unitSummary(pool);
  const unitNos = Object.keys(units).map(Number).sort((a, b) => a - b);
  const star = pool.questions.filter(q => q.star).length;

  clear(body).append(
    pool.missingSites.length ? h('p', { class: 'msg warn' }, `Could not read: ${pool.missingSites.join(', ')}. Its questions are missing below.`) : null,
    h('p', { class: 'hint' }, `Course code ${pool.code} · reviewed exam notes only · every question 5 marks.`),
    h('p', { class: 'counter' }, `${pool.questions.length} questions: ${star} ⭐ + ${pool.questions.length - star} other · from ${pool.notes.length} notes`),
    pool.drafts.length ? h('p', { class: 'msg warn' }, `${pool.drafts.length} draft note(s) skipped. Review them to add their questions.`) : null,
    pool.flags.legacy2M.length ? h('p', { class: 'hint' }, `${pool.flags.legacy2M.length} question(s) still carry the old 2-mark tag; counted as 5 marks.`) : null,
    unitNos.length ? h('div', { class: 'table-wrap' }, h('table', { class: 'att pool' },
      h('thead', {}, h('tr', {}, h('th', {}, 'Unit'), h('th', {}, '⭐'), h('th', {}, 'Other'), h('th', {}, 'Notes'), h('th', {}, 'Drafts skipped'))),
      h('tbody', {}, unitNos.map(u => h('tr', {},
        h('th', {}, u ? `Unit ${u}` : '—'), h('td', {}, String(units[u].star)), h('td', {}, String(units[u].other)),
        h('td', {}, String(units[u].notes.size)), h('td', { class: units[u].drafts.length ? 'warn-cell' : '' }, String(units[u].drafts.length))))))) :
      h('p', { class: 'placeholder' }, 'No reviewed exam questions for this course yet.'),
    ...unitNos.map(u => unitBlock(u, units[u], pool)));
}

function unitBlock(u, s, pool) {
  const qs = pool.questions.filter(q => q.unit === u);
  const isOpen = open.has(u);
  const head = h('button', { type: 'button', class: 'unit-head', 'aria-expanded': String(isOpen), onclick: () => {
    if (open.has(u)) open.delete(u); else open.add(u);
    renderPapers();
  } }, `${isOpen ? '▾' : '▸'} Unit ${u || '—'}: ${s.star} ⭐ + ${s.other} other${s.drafts.length ? ` · ${s.drafts.length} draft` : ''}`);
  if (!isOpen) return h('div', { class: 'unit' }, head);

  let lastNote = null;
  const rows = [];
  qs.forEach(q => {
    if (q.noteId !== lastNote) { rows.push(h('p', { class: 'note-head' }, q.noteTitle)); lastNote = q.noteId; }
    const ans = h('div', { class: 'answer', hidden: true });
    rows.push(h('div', { class: 'q-row' },
      h('button', { type: 'button', class: 'q-btn', 'aria-expanded': 'false', onclick: async e => {
        const btn = e.currentTarget;
        if (!ans.hidden) { ans.hidden = true; btn.setAttribute('aria-expanded', 'false'); return; }
        ans.hidden = false; btn.setAttribute('aria-expanded', 'true');
        if (ans.dataset.loaded) return;
        clear(ans).append(h('p', { class: 'hint' }, 'Loading answer…'));
        try {
          const a = await answerOf(q);
          ans.dataset.loaded = '1';
          clear(ans).append(
            h('p', { class: 'hint' }, `${q.id} · ${q.section}${q.legacy2M ? ' · old 2-mark tag ignored' : ''}`),
            a.skeleton.length ? h('div', {}, h('strong', {}, `Skeleton (${a.skeleton.length} point${a.skeleton.length === 1 ? '' : 's'})`),
              h('ol', { class: 'skeleton' }, a.skeleton.map(s => h('li', {}, s))))
              : h('p', { class: 'msg warn' }, 'No highlighted skeleton in this answer.'),
            h('details', {}, h('summary', {}, 'Full answer'), h('pre', { class: 'answer-text' }, plain(a.markdown))));
        } catch (err) { clear(ans).append(h('p', { class: 'msg error' }, err.message)); }
      } },
        h('span', { class: q.star ? 'star on' : 'star' }, q.star ? '⭐' : '·'),
        h('span', {}, `Q${q.n}. ${q.text}`)),
      ans));
  });
  return h('div', { class: 'unit' }, head, ...rows,
    s.drafts.length ? h('p', { class: 'hint drafts' }, `Drafts skipped: ${s.drafts.map(d => d.title).join(', ')}`) : null);
}
