// "Today's lecture": attendance (everyone present, tap absentees) + topics +
// remarks, saved as ONE commit. A failed save stays on screen with Retry;
// nothing is written to the device.

import { h, clear, lockedNotice, prettyTopic } from './ui.js?v=202612031938';
import { isUnlocked } from './vault.js?v=202612031938';
import {
  loadCourses, loadCourse, saveLectures, rollsFor, nextLectureNo, lectureLabel,
  noteTopics, usedTopics, sameSlot, partnersOf,
} from './store.js?v=202612031938';
import { todayISO, splitList } from './csv.js?v=202612031938';

const panel = () => document.getElementById('today-body');

let st = null;           // current form state
let unsaved = false;     // true while there is something not yet saved

window.addEventListener('beforeunload', e => {
  if (unsaved) { e.preventDefault(); e.returnValue = ''; }
});
const modeBy = new Map();   // class id -> 'absent' | 'present' (this session only, decision 26)
document.addEventListener('desk:lock', () => { st = null; unsaved = false; modeBy.clear(); });

function freshState(course) {
  return { courseId: course?.id || '', date: todayISO(), type: 'T', batch: '', n: 1,
           absent: new Set(), others: {}, combine: true, topics: new Set(), remarks: '', replace: null, extra: '',
           touched: false, applied: '', hist: [] };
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
  // Combined lecture (decision 25): partner classes taught together with this one.
  const partners = st.replace ? [] : partnersOf(data, course, st.type);
  const together = partners.length > 0 && st.combine;
  let partnerRecs = [];
  try { if (together) partnerRecs = await Promise.all(partners.map(c => loadCourse(c.id))); }
  catch (e) { clear(p).append(h('p', { class: 'msg error' }, e.message)); return; }
  if (!st.replace && !st.nTouched) {
    st.n = Math.max(nextLectureNo(rec, st.type, st.batch), ...partnerRecs.map(r => nextLectureNo(r, st.type, st.batch)));
  }

  let rolls, partnerRolls = [];
  try {
    rolls = rollsFor(course, st.type, st.batch);
    if (together) partnerRolls = partners.map(c => rollsFor(c, st.type, st.batch));
  } catch (e) { clear(p).append(h('p', { class: 'msg error' }, `Roll list problem in Classes: ${e.message}`)); return; }
  partners.forEach(c => { if (!st.others[c.id]) st.others[c.id] = new Set(); });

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
      onclick: () => { st.type = t; st.batch = ''; st.absent.clear(); st.others = {}; st.combine = true; st.nTouched = false; redraw(); } },
      t === 'T' ? 'Theory' : 'Practical'))) : null;

  const batchNames = Object.keys(course.batches || {});
  const batchRow = st.type === 'P' && batchNames.length ? h('div', { class: 'seg' },
    h('button', { type: 'button', class: st.batch === '' ? 'on' : '', onclick: () => { st.batch = ''; st.absent.clear(); st.nTouched = false; redraw(); } }, 'Whole class'),
    batchNames.map(b => h('button', { type: 'button', class: st.batch === b ? 'on' : '',
      onclick: () => { st.batch = b; st.absent.clear(); st.nTouched = false; redraw(); } }, `Batch ${b}`))) : null;

  // --- attendance (decision 26): modes, counter, select/clear all, undo, search ---
  const name = c => `${c.class}${c.div ? ' ' + c.div : ''}`;
  const classes = [{ c: course, list: rolls, set: st.absent },
                   ...(together ? partners.map((c, i) => ({ c, list: partnerRolls[i], set: st.others[c.id] })) : [])];
  const mode = modeBy.get(course.id) || 'absent';
  // Apply the mode's starting state until the first tap: Mark absent = all present, Mark present = all absent.
  const applyKey = `${mode}|${st.type}|${st.batch}|${together}`;
  if (!st.touched && !st.replace && st.applied !== applyKey) {
    classes.forEach(x => { x.set.clear(); if (mode === 'present') x.list.forEach(n => x.set.add(n)); });
    st.applied = applyKey; st.hist = [];
  }
  const snapshot = () => classes.map(x => new Set(x.set));
  const remember = () => { st.hist.push(snapshot()); if (st.hist.length > 50) st.hist.shift(); st.touched = true; markDirty(); };
  const attBox = h('div', { class: 'att-box' });

  function counts(x) {
    const absent = [...x.set].filter(n => x.list.includes(n)).sort((a, b) => a - b);
    return { total: x.list.length, absent, present: x.list.length - absent.length };
  }

  function renderAtt() {
    const blocks = classes.map(x => {
      const counter = h('p', { class: 'counter' });
      const update = () => {
        const k = counts(x);
        counter.textContent = `${together ? name(x.c) + ' · ' : ''}Present ${k.present} · Absent ${k.absent.length} · Total ${k.total}`;
      };
      const grid = h('div', { class: 'rolls' }, x.list.map(n => {
        const btn = h('button', { type: 'button', 'data-roll': String(n),
          class: x.set.has(n) ? 'roll absent' : (mode === 'present' ? 'roll present' : 'roll'),
          'aria-pressed': String(mode === 'absent' ? x.set.has(n) : !x.set.has(n)),
          'aria-label': `Roll ${n}, ${x.set.has(n) ? 'absent' : 'present'}` }, String(n));
        btn.addEventListener('click', () => {
          remember();
          if (x.set.has(n)) x.set.delete(n); else x.set.add(n);
          btn.className = x.set.has(n) ? 'roll absent' : (mode === 'present' ? 'roll present' : 'roll');
          btn.setAttribute('aria-pressed', String(mode === 'absent' ? x.set.has(n) : !x.set.has(n)));
          btn.setAttribute('aria-label', `Roll ${n}, ${x.set.has(n) ? 'absent' : 'present'}`);
          update(); undoBtn.disabled = false;
        });
        return btn;
      }));
      update();
      return [together ? h('h4', { class: 'class-head' }, `${name(x.c)} · ${x.list.length} students`) : null, grid, counter];
    }).flat();
    clear(attBox).append(...blocks.filter(Boolean));
    undoBtn.disabled = !st.hist.length;
  }

  const modeSeg = h('div', { class: 'seg' }, [['absent', 'Mark absent'], ['present', 'Mark present']].map(([m, txt]) =>
    h('button', { type: 'button', class: mode === m ? 'on' : '', 'aria-pressed': String(mode === m), onclick: () => {
      if (m === mode) return;
      if (st.touched && !confirm('Switching mode starts this attendance again. Continue?')) return;
      [course, ...(together ? partners : [])].forEach(c => modeBy.set(c.id, m));
      st.touched = false; st.applied = ''; redraw();
    } }, txt)));
  const modeHint = h('p', { class: 'hint' }, mode === 'absent'
    ? 'Everyone starts present. Tap the students who are absent.'
    : 'Everyone starts absent. Tap the students who are present.');
  const undoBtn = h('button', { type: 'button', class: 'tool', onclick: () => {
    const prev = st.hist.pop(); if (!prev) return;
    classes.forEach((x, i) => { x.set.clear(); prev[i].forEach(n => x.set.add(n)); });
    markDirty(); renderAtt();
  } }, '↶ Undo');
  const markAll = absent => { remember(); classes.forEach(x => { x.set.clear(); if (absent) x.list.forEach(n => x.set.add(n)); }); renderAtt(); };
  const selectAll = h('button', { type: 'button', class: 'tool', onclick: () => markAll(mode === 'absent') },
    mode === 'absent' ? 'Select all (all absent)' : 'Select all (all present)');
  const clearAll = h('button', { type: 'button', class: 'tool', onclick: () => markAll(mode !== 'absent') },
    mode === 'absent' ? 'Clear all (all present)' : 'Clear all (all absent)');

  const searchMsg = h('p', { class: 'hint search-msg' });
  const search = h('input', { type: 'search', inputmode: 'numeric', placeholder: 'Find roll no. (Enter to tap)', class: 'roll-search', 'aria-label': 'Find roll number' });
  const findHits = () => [...attBox.querySelectorAll(`.roll[data-roll="${CSS.escape(search.value.trim())}"]`)];
  search.addEventListener('input', () => {
    attBox.querySelectorAll('.roll.hit').forEach(b => b.classList.remove('hit'));
    const hits = search.value.trim() ? findHits() : [];
    hits.forEach(b => b.classList.add('hit'));
    if (hits[0]) hits[0].scrollIntoView({ block: 'center', behavior: 'smooth' });
    searchMsg.textContent = !search.value.trim() ? '' : !hits.length ? `No roll ${search.value.trim()} in this list.`
      : hits.length > 1 ? `Roll ${search.value.trim()} is in ${hits.length} classes: tap the one you mean.` : '';
  });
  search.addEventListener('keydown', e => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const hits = findHits();
    if (hits.length === 1) { hits[0].click(); search.value = ''; searchMsg.textContent = ''; hits[0].classList.remove('hit'); }
  });

  const combineRow = partners.length ? h('label', { class: 'check' },
    h('input', { type: 'checkbox', checked: st.combine, onchange: e => { st.combine = e.target.checked; st.nTouched = false; st.touched = false; st.applied = ''; redraw(); } }),
    ` Combined lecture with ${partners.map(name).join(', ')}`) : null;
  const attTools = h('div', { class: 'att-tools' }, undoBtn, selectAll, clearAll);
  renderAtt();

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
  Promise.all([course, ...(together ? partners : [])].map(c => noteTopics(c, st.type))).then(rs => {
    if (st !== myState) return;                       // screen changed meanwhile
    const seen = new Set();
    const r = { notes: rs.flatMap(x => x.notes).filter(n => !seen.has(n.id) && seen.add(n.id)),
                source: rs.some(x => x.source === 'code') ? 'code' : rs[0].source,
                code: [...new Set(rs.filter(x => x.source === 'code').map(x => x.code))].join(' + ') || rs[0].code };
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

  const topicsNow = () => [...st.topics, ...st.extra.split(',').map(s => s.trim()).filter(Boolean)];

  // Review before save (decision 26): absentees and counts, then Confirm.
  function review() {
    if (!st.date) { clear(status).append(h('p', { class: 'msg error' }, 'Choose a date.')); return; }
    const lec = lectureLabel(st.type, st.batch, st.n);
    const tps = topicsNow();
    clear(status).append(h('div', { class: 'review' },
      h('h3', {}, 'Check before saving'),
      h('p', {}, `${st.date} · ${st.type === 'P' ? 'Practical' : 'Theory'} · lecture ${lec}`),
      classes.map(x => {
        const k = counts(x);
        return h('div', { class: 'review-class' },
          h('p', { class: 'counter' }, `${name(x.c)}: Present ${k.present} · Absent ${k.absent.length} · Total ${k.total}`),
          h('p', { class: k.absent.length ? 'review-abs' : 'hint' }, k.absent.length ? `Absent: ${k.absent.join(', ')}` : 'Everyone present'));
      }),
      h('p', { class: tps.length ? 'hint' : 'msg warn' }, tps.length ? `Topics: ${tps.map(label).join(', ')}` : 'No topics ticked.'),
      st.remarks.trim() ? h('p', { class: 'hint' }, `Remarks: ${st.remarks.trim()}`) : null,
      h('div', { class: 'row' },
        h('button', { type: 'button', class: 'primary', onclick: doSave }, 'Confirm and save'),
        h('button', { type: 'button', class: 'link', onclick: () => { clear(status); saveBtn.hidden = false; } }, 'Back to edit'))));
    saveBtn.hidden = true;
    status.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }

  async function doSave() {
    const topics = topicsNow();
    const entry = { date: st.date, n: st.n, type: st.type, batch: st.batch, absent: [...st.absent], topics, remarks: st.remarks.trim() };
    const label = lectureLabel(st.type, st.batch, st.n);
    const clash = !st.replace && [rec, ...partnerRecs].some(x => x.att.some(r => r.date === st.date && r.lecture === label));
    if (clash && !confirm(`Lecture ${label} on ${st.date} is already saved. Replace it?`)) return;
    saveBtn.disabled = true;
    clear(status).append(h('p', { class: 'msg warn' }, 'Saving to teacher-desk-data…'));
    try {
      const items = classes.map(x => ({ course: x.c, absent: counts(x).absent }));
      await saveLectures(items, entry, st.replace);
      unsaved = false;
      const savedText = `Saved ✓ ${st.date} · lecture ${label} · ` + items.map(i => `${name(i.course)}: ${i.absent.length} absent`).join(' · ');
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
  saveBtn.addEventListener('click', review);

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
                 remarks: l.remarks || '', replace: { date: r.date, lecture: r.lecture }, others: {}, combine: false, touched: true, applied: '', hist: [] };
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
    combineRow,
    h('h3', {}, 'Attendance'),
    modeSeg, modeHint, attTools, search, searchMsg, attBox,
    h('h3', {}, 'Topics taught'),
    topicNote, filter, chips, extra,
    h('h3', {}, 'Remarks'), remarks,
    saveBtn, status,
    h('h3', {}, 'Recent lectures'), recentList].filter(Boolean));
}
