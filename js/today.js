// "Today's lecture": attendance (everyone present, tap absentees) + topics +
// remarks, saved as ONE commit. A failed save stays on screen with Retry;
// nothing is written to the device.

import { h, clear, lockedNotice, prettyTopic } from './ui.js?v=202611281201';
import { isUnlocked } from './vault.js?v=202611281201';
import {
  loadCourses, loadCourse, saveLecture, rollsFor, nextLectureNo, lectureLabel,
  noteTopics, usedTopics, sameSlot,
} from './store.js?v=202611281201';
import { todayISO, splitList } from './csv.js?v=202611281201';

const panel = () => document.getElementById('today-body');

let st = null;           // current form state
let unsaved = false;     // true while there is something not yet saved

window.addEventListener('beforeunload', e => {
  if (unsaved) { e.preventDefault(); e.returnValue = ''; }
});
document.addEventListener('desk:lock', () => { st = null; unsaved = false; });

function freshState(course) {
  return { courseId: course?.id || '', date: todayISO(), type: 'T', batch: '', n: 1,
           absent: new Set(), topics: new Set(), remarks: '', replace: null, extra: '' };
}

export async function renderToday() {
  const p = panel();
  if (!isUnlocked()) return lockedNotice(p, "Today's lecture");
  clear(p).append(h('p', { class: 'placeholder' }, 'Loading…'));
  let data;
  try { data = await loadCourses(); } catch (e) { clear(p).append(h('p', { class: 'msg error' }, e.message)); return; }
  if (!data.courses.length) {
    clear(p).append(h('p', { class: 'placeholder' }, 'Add your classes first in the Classes tab.'));
    return;
  }
  if (!st || !data.courses.some(c => c.id === st.courseId)) st = freshState(data.courses[0]);
  await draw(data);
}

async function draw(data) {
  const p = panel();
  const course = data.courses.find(c => c.id === st.courseId);
  let rec;
  try { rec = await loadCourse(course.id); } catch (e) { clear(p).append(h('p', { class: 'msg error' }, e.message)); return; }
  if (!st.replace && !st.nTouched) st.n = nextLectureNo(rec, st.type, st.batch);

  let rolls;
  try { rolls = rollsFor(course, st.type, st.batch); }
  catch (e) { clear(p).append(h('p', { class: 'msg error' }, `Roll list problem in Classes: ${e.message}`)); return; }

  const redraw = () => draw(data);
  const markDirty = () => { unsaved = true; };

  // --- header controls ---
  const courseSel = h('select', { onchange: e => { st = freshState(data.courses.find(c => c.id === e.target.value)); redraw(); } },
    data.courses.map(c => h('option', { value: c.id, selected: c.id === course.id }, `${c.class}${c.div ? ' ' + c.div : ''} · ${c.subject}`)));
  const dateIn = h('input', { type: 'date', value: st.date, onchange: e => { st.date = e.target.value; markDirty(); } });
  const nIn = h('input', { type: 'number', min: 1, value: st.n, class: 'short',
    onchange: e => { st.n = Math.max(1, parseInt(e.target.value, 10) || 1); st.nTouched = true; markDirty(); } });

  const typeRow = course.practical ? h('div', { class: 'seg' },
    ['T', 'P'].map(t => h('button', { type: 'button', class: st.type === t ? 'on' : '',
      onclick: () => { st.type = t; st.batch = ''; st.absent.clear(); st.nTouched = false; redraw(); } },
      t === 'T' ? 'Theory' : 'Practical'))) : null;

  const batchNames = Object.keys(course.batches || {});
  const batchRow = st.type === 'P' && batchNames.length ? h('div', { class: 'seg' },
    h('button', { type: 'button', class: st.batch === '' ? 'on' : '', onclick: () => { st.batch = ''; st.absent.clear(); st.nTouched = false; redraw(); } }, 'Whole class'),
    batchNames.map(b => h('button', { type: 'button', class: st.batch === b ? 'on' : '',
      onclick: () => { st.batch = b; st.absent.clear(); st.nTouched = false; redraw(); } }, `Batch ${b}`))) : null;

  // --- roll grid ---
  const counter = h('p', { class: 'counter' });
  const updateCounter = () => {
    const abs = [...st.absent].sort((a, b) => a - b);
    counter.textContent = `Present ${rolls.length - abs.length} / ${rolls.length}` + (abs.length ? ` · Absent: ${abs.join(', ')}` : ' · everyone present');
  };
  const grid = h('div', { class: 'rolls' }, rolls.map(n => h('button', {
    type: 'button', class: st.absent.has(n) ? 'roll absent' : 'roll', 'aria-pressed': String(st.absent.has(n)),
    onclick: e => {
      if (st.absent.has(n)) st.absent.delete(n); else st.absent.add(n);
      e.currentTarget.classList.toggle('absent');
      e.currentTarget.setAttribute('aria-pressed', String(st.absent.has(n)));
      markDirty(); updateCounter();
    } }, String(n))));
  updateCounter();

  // --- topics (loaded in the background, so the roll grid shows at once) ---
  const used = usedTopics(rec);
  const titles = new Map();
  const topicNote = h('p', { class: 'hint' }, 'Loading topics from your notes…');
  const label = t => titles.get(t) || prettyTopic(t);
  let all = [...new Set([...used, ...st.topics])];
  const chips = h('div', { class: 'chips' });
  const filter = h('input', { type: 'search', placeholder: 'Filter topics…', class: 'hidden-el' });
  const drawChips = () => {
    filter.className = all.length > 12 ? '' : 'hidden-el';
    const q = filter.value.toLowerCase();
    clear(chips).append(...all.filter(t => !q || t.includes(q) || label(t).toLowerCase().includes(q) || st.topics.has(t)).map(t => h('button', {
      type: 'button', class: st.topics.has(t) ? 'chip on' : 'chip', title: t,
      onclick: () => { if (st.topics.has(t)) st.topics.delete(t); else st.topics.add(t); markDirty(); drawChips(); } },
      label(t))));
  };
  filter.addEventListener('input', drawChips);
  drawChips();
  const myState = st;
  noteTopics(course, st.type).then(r => {
    if (st !== myState) return;                       // screen changed meanwhile
    r.notes.forEach(n => { if (n.title) titles.set(n.id, n.unit ? `U${n.unit} · ${n.title}` : n.title); });
    all = [...new Set([...r.notes.map(n => n.id), ...used, ...st.topics])];
    topicNote.textContent =
      r.source === 'code' ? `${r.notes.length} notes for ${r.code}.` :
      r.source === 'folder' ? `${r.notes.length} notes from the ${course.notes.subject} folder${r.code ? ` (none tagged ${r.code} yet)` : ''}.` :
      'No notes found for this class yet. Type topics below.';
    drawChips();
  }).catch(() => { topicNote.textContent = 'Could not load topics from the notes. Type topics below.'; });
  const extra = h('input', { value: st.extra, placeholder: 'Other topics, comma-separated', oninput: e => { st.extra = e.target.value; markDirty(); } });
  const remarks = h('textarea', { rows: 2, placeholder: 'Remarks (optional)', oninput: e => { st.remarks = e.target.value; markDirty(); } });
  remarks.value = st.remarks;

  // --- save ---
  const status = h('div', { class: 'save-status' });
  const saveBtn = h('button', { type: 'button', class: 'primary big' }, st.replace ? 'Save changes' : 'Save lecture');

  async function doSave() {
    const topics = [...st.topics, ...st.extra.split(',').map(s => s.trim()).filter(Boolean)];
    if (!st.date) { clear(status).append(h('p', { class: 'msg error' }, 'Choose a date.')); return; }
    if (!topics.length && !confirm('No topics ticked. Save attendance without topics?')) return;
    const entry = { date: st.date, n: st.n, type: st.type, batch: st.batch, absent: [...st.absent], topics, remarks: st.remarks.trim() };
    const label = lectureLabel(st.type, st.batch, st.n);
    const clash = !st.replace && rec.att.some(r => r.date === st.date && r.lecture === label);
    if (clash && !confirm(`Lecture ${label} on ${st.date} is already saved. Replace it?`)) return;
    saveBtn.disabled = true;
    clear(status).append(h('p', { class: 'msg warn' }, 'Saving to teacher-desk-data…'));
    try {
      await saveLecture(course, entry, st.replace);
      unsaved = false;
      const savedText = `Saved ✓ ${course.class} · ${st.date} · lecture ${label} · ${entry.absent.length} absent`;
      st = freshState(course);
      await draw(data);
      clear(panel().querySelector('.save-status')).append(h('p', { class: 'msg ok' }, savedText));
    } catch (e) {
      saveBtn.disabled = false;
      clear(status).append(
        h('p', { class: 'msg error' }, `Not saved: ${e.message}`),
        h('p', { class: 'msg warn' }, 'Your entry is still here. Do not close or reload this page.'),
        h('button', { type: 'button', class: 'primary', onclick: doSave }, 'Retry'));
    }
  }
  saveBtn.addEventListener('click', doSave);

  // --- recent entries (edit) ---
  const recent = rec.att.filter(r => sameSlot(r, st.type, st.batch)).slice(-8).reverse();
  const logBy = new Map(rec.log.map(r => [`${r.date}|${r.lecture}`, r]));
  const recentList = h('div', { class: 'recent' },
    recent.length ? recent.map(r => {
      const l = logBy.get(`${r.date}|${r.lecture}`) || {};
      return h('div', { class: 'recent-row' },
        h('span', {}, `${r.date} · L${r.lecture} · ${splitList(r.absent).length} absent · ${splitList(l.topics).map(prettyTopic).join(', ') || 'no topics'}`),
        h('button', { type: 'button', class: 'link', onclick: () => {
          const known = new Set(all);
          const tps = splitList(l.topics);
          st = { courseId: course.id, date: r.date, type: r.type || 'T', batch: r.batch || '',
                 n: parseInt(String(r.lecture).replace(/\D+/g, ''), 10) || 1, nTouched: true,
                 absent: new Set(splitList(r.absent).map(Number)),
                 topics: new Set(tps.filter(t => known.has(t))), extra: tps.filter(t => !known.has(t)).join(', '),
                 remarks: l.remarks || '', replace: { date: r.date, lecture: r.lecture } };
          redraw(); window.scrollTo(0, 0);
        } }, 'Edit'));
    }) : h('p', { class: 'hint' }, 'No lectures saved yet.'));

  clear(panel()).append(...[
    st.replace ? h('p', { class: 'msg warn' }, `Editing lecture ${st.replace.lecture} of ${st.replace.date}. `,
      h('button', { type: 'button', class: 'link', onclick: () => { st = freshState(course); unsaved = false; redraw(); } }, 'Cancel edit')) : null,
    h('div', { class: 'stack' },
      h('label', { class: 'field' }, h('span', {}, 'Class'), courseSel),
      h('div', { class: 'row' },
        h('label', { class: 'field grow' }, h('span', {}, 'Date'), dateIn),
        h('label', { class: 'field' }, h('span', {}, 'Lecture no.'), nIn)),
      typeRow, batchRow),
    h('h3', {}, 'Tap the absent roll numbers'),
    grid, counter,
    h('button', { type: 'button', class: 'link', onclick: () => { st.absent.clear(); markDirty(); redraw(); } }, 'Reset: everyone present'),
    h('h3', {}, 'Topics taught'),
    topicNote, filter, chips, extra,
    h('h3', {}, 'Remarks'), remarks,
    saveBtn, status,
    h('h3', {}, 'Recent lectures'), recentList].filter(Boolean));
}
