// "Attendance" tab: month view, register print (A4 landscape, college layout,
// 25 roll rows per page) and summary print (% per roll, defaulters).

import { h, clear, lockedNotice } from './ui.js?v=202611280435';
import { isUnlocked } from './vault.js?v=202611280435';
import { loadCourses, loadCourse, rollsFor, attRows, stats } from './store.js?v=202611280435';
import { splitList } from './csv.js?v=202611280435';

const ROWS_PER_PAGE = 25;
const DATES_PER_PAGE = 20;
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

let sel = null;
document.addEventListener('desk:lock', () => { sel = null; clear(document.getElementById('print-area')); });

const panel = () => document.getElementById('attendance-body');

function monthNow() { return new Date().toISOString().slice(0, 7); }
function monthLabel(ym) { const [y, m] = ym.split('-'); return `${MONTHS[+m - 1]} ${y}`; }
function ddmm(d) { const [, m, day] = d.split('-'); return `${day}/${m}`; }
function chunk(a, n) { const out = []; for (let i = 0; i < a.length; i += n) out.push(a.slice(i, i + n)); return out.length ? out : [[]]; }

export async function renderAttendance() {
  const p = panel();
  if (!isUnlocked()) return lockedNotice(p, 'attendance');
  clear(p).append(h('p', { class: 'placeholder' }, 'Loading…'));
  let data;
  try { data = await loadCourses(); } catch (e) { clear(p).append(h('p', { class: 'msg error' }, e.message)); return; }
  if (!data.courses.length) { clear(p).append(h('p', { class: 'placeholder' }, 'Add your classes first in the Classes tab.')); return; }
  if (!sel || !data.courses.some(c => c.id === sel.courseId)) sel = { courseId: data.courses[0].id, type: 'T', batch: '', month: monthNow() };
  await draw(data);
}

async function draw(data) {
  const p = panel();
  const course = data.courses.find(c => c.id === sel.courseId);
  let rec, rolls;
  try { rec = await loadCourse(course.id); rolls = rollsFor(course, sel.type, sel.batch); }
  catch (e) { clear(p).append(h('p', { class: 'msg error' }, e.message)); return; }
  const redraw = () => draw(data);
  const thr = Number(data.settings.threshold) || 75;

  const monthRows = attRows(rec, sel.type, sel.batch, sel.month);
  const semRows = attRows(rec, sel.type, sel.batch, '');
  const mStats = stats(rolls, monthRows);
  const sStats = stats(rolls, semRows);
  const defaulters = rolls.filter(n => sStats[n].held && sStats[n].pct < thr);

  const controls = h('div', { class: 'stack' },
    h('label', { class: 'field' }, h('span', {}, 'Class'),
      h('select', { onchange: e => { sel.courseId = e.target.value; sel.type = 'T'; sel.batch = ''; redraw(); } },
        data.courses.map(c => h('option', { value: c.id, selected: c.id === course.id }, `${c.class}${c.div ? ' ' + c.div : ''} · ${c.subject}`)))),
    course.practical ? h('div', { class: 'seg' }, ['T', 'P'].map(t => h('button', { type: 'button', class: sel.type === t ? 'on' : '',
      onclick: () => { sel.type = t; sel.batch = ''; redraw(); } }, t === 'T' ? 'Theory' : 'Practical'))) : null,
    sel.type === 'P' && Object.keys(course.batches || {}).length ? h('div', { class: 'seg' },
      h('button', { type: 'button', class: sel.batch === '' ? 'on' : '', onclick: () => { sel.batch = ''; redraw(); } }, 'Whole class'),
      Object.keys(course.batches).map(b => h('button', { type: 'button', class: sel.batch === b ? 'on' : '', onclick: () => { sel.batch = b; redraw(); } }, `Batch ${b}`))) : null,
    h('label', { class: 'field' }, h('span', {}, 'Month'),
      h('input', { type: 'month', value: sel.month, onchange: e => { sel.month = e.target.value || monthNow(); redraw(); } })));

  const dates = monthRows.map(r => r);
  const table = h('div', { class: 'table-wrap' }, h('table', { class: 'att' },
    h('thead', {}, h('tr', {}, h('th', {}, 'Roll'), dates.map(r => h('th', {}, ddmm(r.date))), h('th', {}, 'Total'), h('th', {}, '%'))),
    h('tbody', {}, rolls.map(n => {
      const s = mStats[n];
      return h('tr', { class: sStats[n].held && sStats[n].pct < thr ? 'def' : '' },
        h('th', {}, String(n)),
        dates.map(r => { const a = new Set(splitList(r.absent).map(Number)).has(n); return h('td', { class: a ? 'a' : '' }, a ? 'A' : 'P'); }),
        h('td', {}, `${s.attended}/${s.held}`), h('td', {}, s.held ? `${s.pct}` : '—'));
    }))));

  clear(p).append(controls,
    h('p', { class: 'hint' }, `${monthLabel(sel.month)}: ${monthRows.length} lecture(s). Semester so far: ${semRows.length}.`),
    h('p', { class: defaulters.length ? 'msg error' : 'hint' },
      defaulters.length ? `Below ${thr}% (semester so far): ${defaulters.join(', ')}` : `No one below ${thr}% so far.`),
    monthRows.length ? table : h('p', { class: 'placeholder' }, 'No lectures saved for this month.'),
    h('div', { class: 'row' },
      h('button', { type: 'button', class: 'primary', disabled: !monthRows.length, onclick: () => printSheets(buildRegister(data, course, rolls, monthRows, mStats)) }, 'Print register'),
      h('button', { type: 'button', class: 'primary', disabled: !semRows.length, onclick: () => printSheets(buildSummary(data, course, rolls, mStats, sStats, thr, monthRows.length, semRows.length)) }, 'Print summary')),
    h('p', { class: 'hint' }, 'Prints on A4 landscape. In the print dialog choose "Save as PDF" or your printer. The paper register stays the official record.'));
}

function slotText(course) {
  return sel.type === 'P' ? `Practical${sel.batch ? ' · Batch ' + sel.batch : ''}` : 'Theory';
}

function header(data, course, extra) {
  const s = data.settings;
  return h('div', { class: 'reg-head' },
    (s.college || []).map((l, i) => h('div', { class: i === 0 ? 'reg-college small' : 'reg-college' }, l)),
    h('table', { class: 'reg-meta' }, h('tr', {},
      h('td', {}, h('b', {}, 'Prof. Name: '), s.prof || ''),
      h('td', {}, h('b', {}, 'Class: '), course.class),
      h('td', {}, h('b', {}, 'Sem: '), course.sem || ''),
      h('td', {}, h('b', {}, 'Div: '), course.div || ''),
      h('td', {}, h('b', {}, 'Subject: '), `${course.subject}${course.practical ? ' (' + slotText(course) + ')' : ''}`),
      h('td', {}, h('b', {}, extra.label), extra.value))));
}

function buildRegister(data, course, rolls, monthRows, mStats) {
  const pages = [];
  for (const dateSet of chunk(monthRows, DATES_PER_PAGE)) {
    for (const rollSet of chunk(rolls, ROWS_PER_PAGE)) {
      const pad = DATES_PER_PAGE - dateSet.length;
      pages.push(h('section', { class: 'sheet' },
        header(data, course, { label: 'Month/Year: ', value: monthLabel(sel.month) }),
        h('table', { class: 'reg' },
          h('thead', {},
            h('tr', {}, h('th', { class: 'lab' }, 'Date'), dateSet.map(r => h('th', {}, ddmm(r.date))), Array.from({ length: pad }, () => h('th', {})), h('th', { rowspan: 2, class: 'tot' }, 'Total Lecture')),
            h('tr', {}, h('th', { class: 'lab' }, 'Roll No'), dateSet.map(r => h('th', { class: 'lno' }, `L${r.lecture}`)), Array.from({ length: pad }, () => h('th', {})))),
          h('tbody', {}, rollSet.map(n => h('tr', {},
            h('th', {}, String(n)),
            dateSet.map(r => { const a = new Set(splitList(r.absent).map(Number)).has(n); return h('td', { class: a ? 'a' : '' }, a ? 'A' : 'P'); }),
            Array.from({ length: pad }, () => h('td', {})),
            h('td', { class: 'tot' }, `${mStats[n].attended}/${mStats[n].held}`)))))));
    }
  }
  return pages;
}

function buildSummary(data, course, rolls, mStats, sStats, thr, mHeld, sHeld) {
  const defaulters = rolls.filter(n => sStats[n].held && sStats[n].pct < thr);
  return chunk(rolls, ROWS_PER_PAGE).map((set, i) => h('section', { class: 'sheet' },
    header(data, course, { label: 'Month/Year: ', value: monthLabel(sel.month) }),
    h('h2', { class: 'sum-title' }, `Attendance summary · ${monthLabel(sel.month)} (${mHeld} lectures) · semester so far (${sHeld} lectures)`),
    i === 0 ? h('p', { class: 'sum-def' }, defaulters.length ? `Below ${thr}% (semester so far): ${defaulters.join(', ')}` : `No student below ${thr}%.`) : null,
    h('table', { class: 'reg sum' },
      h('thead', {}, h('tr', {}, h('th', {}, 'Roll No'), h('th', {}, 'Month attended'), h('th', {}, 'Month %'), h('th', {}, 'Semester attended'), h('th', {}, 'Semester %'), h('th', {}, 'Status'))),
      h('tbody', {}, set.map(n => {
        const m = mStats[n], s = sStats[n], d = s.held && s.pct < thr;
        return h('tr', { class: d ? 'def' : '' }, h('th', {}, String(n)),
          h('td', {}, `${m.attended}/${m.held}`), h('td', {}, m.held ? `${m.pct}%` : '—'),
          h('td', {}, `${s.attended}/${s.held}`), h('td', {}, s.held ? `${s.pct}%` : '—'),
          h('td', {}, d ? 'Defaulter' : ''));
      })))));
}

function printSheets(sheets) {
  const area = document.getElementById('print-area');
  clear(area).append(...sheets);
  const done = () => { clear(area); window.removeEventListener('afterprint', done); };
  window.addEventListener('afterprint', done);
  window.print();
}
