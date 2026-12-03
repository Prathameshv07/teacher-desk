// "Classes" tab: settings (prof name, college header, threshold) and the
// list of courses in courses.json (roll lists, practical batches, notes link).

import { h, clear, msg, lockedNotice } from './ui.js?v=202612031938';
import { isUnlocked } from './vault.js?v=202612031938';
import { loadCourses, saveCourses } from './store.js?v=202612031938';
import { parseRolls, formatRolls, slug } from './csv.js?v=202612031938';

const panel = () => document.getElementById('classes-body');

function batchesToText(b) {
  return Object.entries(b || {}).map(([k, v]) => `${k}: ${v}`).join('\n');
}

function textToBatches(t) {
  const out = {};
  t.split('\n').map(l => l.trim()).filter(Boolean).forEach(line => {
    const m = line.match(/^([A-Za-z0-9]+)\s*:\s*(.+)$/);
    if (!m) throw new Error(`Batch line "${line}" should look like "A: 1-37".`);
    parseRolls(m[2]);
    out[m[1].toUpperCase()] = m[2].trim();
  });
  return out;
}

function courseForm(data, existing, done) {
  const c = existing || { id: '', class: '', sem: '', div: '', subject: '', rolls: '', practical: false, batches: {}, notes: { repo: '', subject: '' } };
  const f = {
    subject: h('input', { value: c.subject, placeholder: 'Digital Electronics' }),
    cls: h('input', { value: c.class, placeholder: 'FY IT' }),
    sem: h('input', { value: c.sem, placeholder: 'II' }),
    div: h('input', { value: c.div, placeholder: '(blank if none)' }),
    id: h('input', { value: c.id, placeholder: 'auto', disabled: !!existing, spellcheck: 'false' }),
    rolls: h('input', { value: c.rolls, placeholder: '1-73   or   1-40, 42-73', inputmode: 'numeric' }),
    practical: h('input', { type: 'checkbox', checked: c.practical }),
    batches: h('textarea', { rows: 3, placeholder: 'A: 1-37\nB: 38-73   (optional, practicals)' }),
    nrepo: h('select', {},
      h('option', { value: '' }, 'none'),
      h('option', { value: 'class-notes', selected: c.notes?.repo === 'class-notes' }, 'class-notes'),
      h('option', { value: 'ai-ds-notes', selected: c.notes?.repo === 'ai-ds-notes' }, 'ai-ds-notes')),
    nsub: h('input', { value: c.notes?.subject || '', placeholder: 'digital-electronics', spellcheck: 'false' }),
    codeT: h('input', { value: c.codes?.T || '', placeholder: 'UITIV-005', spellcheck: 'false', autocapitalize: 'characters' }),
    codeP: h('input', { value: c.codes?.P || '', placeholder: 'UITIV-006', spellcheck: 'false', autocapitalize: 'characters' }),
    combT: h('input', { value: c.combined?.T || '', placeholder: 'e.g. de-fy', spellcheck: 'false' }),
    combP: h('input', { value: c.combined?.P || '', placeholder: '(blank: practicals separate)', spellcheck: 'false' }),
  };
  f.batches.value = batchesToText(c.batches);
  const status = h('p', { class: 'msg' });
  const autoId = () => { if (!existing) f.id.placeholder = slug(`${f.subject.value} ${f.cls.value} sem ${f.sem.value}`) || 'auto'; };
  [f.subject, f.cls, f.sem].forEach(i => i.addEventListener('input', autoId));
  autoId();

  async function save(ev) {
    ev.preventDefault();
    try {
      if (!f.subject.value.trim() || !f.cls.value.trim()) throw new Error('Subject and class are required.');
      const rollList = parseRolls(f.rolls.value);
      const id = existing ? existing.id : (slug(f.id.value) || slug(`${f.subject.value} ${f.cls.value} sem ${f.sem.value}`));
      if (!existing && data.courses.some(x => x.id === id)) throw new Error(`A class with ID "${id}" already exists.`);
      const course = {
        id, subject: f.subject.value.trim(), class: f.cls.value.trim(), sem: f.sem.value.trim(), div: f.div.value.trim(),
        rolls: formatRolls(rollList), practical: f.practical.checked,
        batches: f.practical.checked ? textToBatches(f.batches.value) : {},
        notes: { repo: f.nrepo.value, subject: slug(f.nsub.value) },
        codes: { T: f.codeT.value.trim().toUpperCase(), P: f.practical.checked ? f.codeP.value.trim().toUpperCase() : '' },
        combined: { T: slug(f.combT.value), P: f.practical.checked ? slug(f.combP.value) : '' },
      };
      const courses = existing ? data.courses.map(x => x.id === id ? course : x) : [...data.courses, course];
      msg(status, 'Saving…', 'warn');
      await saveCourses({ ...data, courses }, `${existing ? 'Update' : 'Add'} class ${id}`);
      done();
    } catch (e) { msg(status, e.message); }
  }

  const row = (label, el, hint) => h('label', { class: 'field' }, h('span', {}, label), el, hint ? h('small', { class: 'hint' }, hint) : null);
  return h('form', { class: 'card stack', onsubmit: save },
    h('h3', {}, existing ? `Edit ${existing.id}` : 'Add a class'),
    row('Subject', f.subject), row('Class', f.cls), row('Semester', f.sem), row('Division', f.div),
    row('Roll numbers', f.rolls, 'Ranges and gaps allowed: 1-40, 42-73. Roll numbers only, never names.'),
    h('label', { class: 'check' }, f.practical, ' Has practicals'),
    row('Practical batches', f.batches, 'One per line. Leave empty if the whole class does practicals together.'),
    row('Theory course code', f.codeT, 'Topics are suggested from notes tagged with this code.'),
    row('Practical course code', f.codeP, 'Only if the class has practicals.'),
    row('Combined theory group', f.combT, 'Classes with the same group name are taught together (one save, separate registers).'),
    row('Combined practical group', f.combP),
    row('Notes repo (fallback)', f.nrepo), row('Notes subject folder (fallback)', f.nsub, 'Used only when no note carries the course code, e.g. digital-electronics'),
    row('Class ID', f.id, existing ? 'Fixed: it is the folder name in teacher-desk-data.' : 'Leave blank to use the suggestion.'),
    h('div', { class: 'row' }, h('button', { type: 'submit', class: 'primary' }, 'Save class'),
      h('button', { type: 'button', class: 'link', onclick: done }, 'Cancel')),
    status);
}

function settingsForm(data, done) {
  const s = data.settings;
  const prof = h('input', { value: s.prof, placeholder: 'Prathamesh Vaidya' });
  const college = h('textarea', { rows: 2 });
  college.value = (s.college || []).join('\n');
  const thr = h('input', { type: 'number', min: 1, max: 100, value: s.threshold });
  const status = h('p', { class: 'msg' });
  async function save(ev) {
    ev.preventDefault();
    try {
      const t = Number(thr.value);
      if (!(t > 0 && t <= 100)) throw new Error('Threshold must be between 1 and 100.');
      msg(status, 'Saving…', 'warn');
      await saveCourses({ ...data, settings: { prof: prof.value.trim(), college: college.value.split('\n').map(x => x.trim()).filter(Boolean), threshold: t } }, 'Update settings');
      done();
    } catch (e) { msg(status, e.message); }
  }
  return h('form', { class: 'card stack', onsubmit: save },
    h('h3', {}, 'Register header and threshold'),
    h('label', { class: 'field' }, h('span', {}, 'Prof. name'), prof),
    h('label', { class: 'field' }, h('span', {}, 'College name (one line per printed line)'), college),
    h('label', { class: 'field' }, h('span', {}, 'Defaulter threshold (%)'), thr),
    h('div', { class: 'row' }, h('button', { type: 'submit', class: 'primary' }, 'Save'), h('button', { type: 'button', class: 'link', onclick: done }, 'Cancel')),
    status);
}

export async function renderClasses(force = false) {
  const p = panel();
  if (!isUnlocked()) return lockedNotice(p, 'classes');
  clear(p).append(h('p', { class: 'placeholder' }, 'Loading…'));
  let data;
  try { data = await loadCourses(force); } catch (e) { clear(p).append(h('p', { class: 'msg error' }, e.message)); return; }
  const back = () => renderClasses();
  clear(p);
  const s = data.settings;
  p.append(h('div', { class: 'card' },
    h('div', { class: 'row between' }, h('strong', {}, 'Register header'),
      h('button', { type: 'button', class: 'link', onclick: () => clear(p).append(settingsForm(data, back)) }, 'Edit')),
    h('p', { class: 'hint' }, `Prof.: ${s.prof || '—'} · Defaulter below ${s.threshold}%`),
    h('p', { class: 'hint' }, s.college?.length ? s.college.join(' / ') : 'College name not set')));

  if (!data.courses.length) p.append(h('p', { class: 'placeholder' }, 'No classes yet. Add your first class.'));
  data.courses.forEach(c => {
    const n = parseRolls(c.rolls).length;
    p.append(h('div', { class: 'card' },
      h('div', { class: 'row between' },
        h('strong', {}, `${c.class}${c.div ? ' ' + c.div : ''} · ${c.subject}`),
        h('button', { type: 'button', class: 'link', onclick: () => clear(p).append(courseForm(data, c, back)) }, 'Edit')),
      h('p', { class: 'hint' }, `Sem ${c.sem || '—'} · ${n} students (${c.rolls})${c.practical ? ' · practicals' + (Object.keys(c.batches || {}).length ? ' in batches ' + Object.keys(c.batches).join(', ') : '') : ''}`),
      h('p', { class: 'hint mono' }, [c.id, c.codes?.T, c.codes?.P, c.combined?.T && `combined: ${c.combined.T}`].filter(Boolean).join(' · '))));
  });
  p.append(h('button', { type: 'button', class: 'primary', onclick: () => clear(p).append(courseForm(data, null, back)) }, '+ Add a class'));
}
