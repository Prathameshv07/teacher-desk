// Data layer for teacher-desk-data. Everything is held in memory only and
// wiped when the page locks. Nothing is written to the device.

import { readFile, writeFile, commitFiles, listNoteIds } from './github.js?v=202612031938';
import { noteIndex, sortNotes } from './notes.js?v=202612031938';
import { parseCSV, toCSV, parseRolls, splitList } from './csv.js?v=202612031938';

export const ATT_COLS = ['date', 'lecture', 'type', 'batch', 'absent'];
export const LOG_COLS = ['date', 'lecture', 'topics', 'remarks'];

const NOTES_FOLDERS = {
  'ai-ds-notes': s => `content/concepts/${s}`,
  'class-notes': s => `content/${s}`,
};

let cache = { courses: null, course: new Map(), notes: new Map() };

document.addEventListener('desk:lock', () => {
  cache = { courses: null, course: new Map(), notes: new Map() };
});

// ---------- courses.json ----------

const EMPTY = () => ({ settings: { prof: '', college: [], threshold: 75 }, courses: [] });

export async function loadCourses(force = false) {
  if (cache.courses && !force) return cache.courses;
  const f = await readFile('courses.json');
  let data = EMPTY(), sha = null;
  if (f) {
    try { data = { ...EMPTY(), ...JSON.parse(f.text) }; }
    catch { throw new Error('courses.json in teacher-desk-data is not valid JSON. Fix it on GitHub.'); }
    sha = f.sha;
  }
  data.settings = { ...EMPTY().settings, ...(data.settings || {}) };
  cache.courses = { ...data, sha };
  return cache.courses;
}

export async function saveCourses(data, message) {
  const { sha, ...plain } = data;
  const newSha = await writeFile('courses.json', JSON.stringify(plain, null, 2) + '\n', message, sha || undefined);
  cache.courses = { ...plain, sha: newSha };
  return cache.courses;
}

export function rollsFor(course, type, batch) {
  if (type === 'P' && batch && course.batches && course.batches[batch]) return parseRolls(course.batches[batch]);
  return parseRolls(course.rolls);
}

// ---------- per-course records ----------

export async function loadCourse(id, force = false) {
  if (cache.course.has(id) && !force) return cache.course.get(id);
  const [a, l] = await Promise.all([readFile(`${id}/attendance.csv`), readFile(`${id}/logbook.csv`)]);
  const rec = { att: a ? parseCSV(a.text) : [], log: l ? parseCSV(l.text) : [] };
  cache.course.set(id, rec);
  return rec;
}

/** Lecture label shared by both files: "12" (theory), "P5" or "P5-A" (practical, batch A). */
export function lectureLabel(type, batch, n) {
  return type === 'P' ? `P${n}${batch ? '-' + batch : ''}` : String(n);
}

export function sameSlot(row, type, batch) {
  return (row.type || 'T') === type && (row.batch || '') === (batch || '');
}

export function nextLectureNo(rec, type, batch) {
  const nums = rec.att.filter(r => sameSlot(r, type, batch)).map(r => parseInt(String(r.lecture).replace(/\D+/g, ''), 10) || 0);
  return (nums.length ? Math.max(...nums) : 0) + 1;
}

// Order: date, then theory before practical, then batch, then lecture number.
function sortKey(r) {
  const prac = String(r.lecture).startsWith('P');
  const num = parseInt(String(r.lecture).replace(/\D+/g, ''), 10) || 0;
  const batch = (String(r.lecture).split('-')[1] || '');
  return [r.date, prac ? 1 : 0, batch, String(num).padStart(4, '0')].join('|');
}

function sortRows(rows) {
  return rows.sort((x, y) => sortKey(x).localeCompare(sortKey(y)));
}

/**
 * Save one lecture: attendance row + logbook row, in ONE commit.
 * entry: { date, n, type, batch, absent:[numbers], topics:[ids], remarks }
 * replace: { date, lecture } of the row being edited, or null for a new entry.
 */
export async function saveLecture(course, entry, replace) {
  return (await saveLectures([{ course, absent: entry.absent }], entry, replace))[course.id];
}

/**
 * Combined lecture (decision 25): the same lecture saved into several classes,
 * each with its own absent list, in ONE commit. items: [{ course, absent }].
 * Returns { [courseId]: rec }.
 */
export async function saveLectures(items, entry, replace) {
  const label = lectureLabel(entry.type, entry.batch, entry.n);
  const keyOf = r => `${r.date}|${r.lecture}`;
  const drop = new Set([`${entry.date}|${label}`]);
  if (replace) drop.add(`${replace.date}|${replace.lecture}`);

  const files = [], out = {};
  for (const { course, absent } of items) {
    // Always start from the latest files, so two devices can't overwrite each other.
    const fresh = await loadCourse(course.id, true);
    const att = fresh.att.filter(r => !drop.has(keyOf(r)));
    const log = fresh.log.filter(r => !drop.has(keyOf(r)));
    att.push({ date: entry.date, lecture: label, type: entry.type, batch: entry.batch || '',
               absent: [...absent].sort((a, b) => a - b).join(';') });
    log.push({ date: entry.date, lecture: label, topics: entry.topics.join(';'), remarks: entry.remarks || '' });
    out[course.id] = { att: sortRows(att), log: sortRows(log) };
    files.push({ path: `${course.id}/attendance.csv`, text: toCSV(ATT_COLS, out[course.id].att) },
               { path: `${course.id}/logbook.csv`, text: toCSV(LOG_COLS, out[course.id].log) });
  }
  const who = items.map(i => `${i.course.id} (${i.absent.length} absent)`).join(' + ');
  await commitFiles(files, `${replace ? 'Edit' : 'Lecture'}: ${entry.date} ${label} ${who}`);
  Object.entries(out).forEach(([id, rec]) => cache.course.set(id, rec));
  return out;
}

/** Classes taught together with `course` for this lecture type (decision 25). */
export function partnersOf(data, course, type) {
  const g = course.combined && course.combined[type];
  if (!g) return [];
  return data.courses.filter(c => c.id !== course.id && c.combined && c.combined[type] === g);
}

// ---------- topics from the public notes ----------

/**
 * Notes to suggest for a class and lecture type ('T' or 'P').
 * 1) by course code: notes whose `syllabus` contains course.codes[type];
 * 2) fallback: every note in the class's notes folder.
 * Returns { notes: [{id, title, unit}], source: 'code' | 'folder' | 'none', code }.
 */
export async function noteTopics(course, type = 'T') {
  const code = (course.codes && course.codes[type]) || '';
  const all = await noteIndex();
  if (code) {
    const hits = all.filter(n => n.syllabus.includes(code));
    if (hits.length) return { notes: sortNotes(hits), source: 'code', code };
  }
  const n = course.notes;
  if (n && n.repo && n.subject && NOTES_FOLDERS[n.repo]) {
    const key = `${n.repo}/${n.subject}`;
    if (!cache.notes.has(key)) cache.notes.set(key, await listNoteIds(n.repo, NOTES_FOLDERS[n.repo](n.subject)));
    const byId = new Map(all.map(x => [x.id, x]));
    const notes = cache.notes.get(key).map(id => byId.get(id) || { id, title: '', unit: 0 });
    if (notes.length) return { notes: sortNotes(notes), source: 'folder', code };
  }
  return { notes: [], source: 'none', code };
}

export function usedTopics(rec) {
  const seen = new Set();
  rec.log.forEach(r => splitList(r.topics).forEach(t => seen.add(t)));
  return [...seen];
}

// ---------- attendance maths (pure) ----------

/** Rows for a course/type/batch whose date starts with `prefix` ('' = all, '2026-11' = a month). */
export function attRows(rec, type, batch, prefix = '') {
  return rec.att.filter(r => sameSlot(r, type, batch) && r.date.startsWith(prefix));
}

/** Per-roll stats: { roll: { held, attended, pct } } */
export function stats(rolls, rows) {
  const out = {};
  rolls.forEach(n => { out[n] = { held: 0, attended: 0, pct: 0 }; });
  rows.forEach(r => {
    const abs = new Set(splitList(r.absent).map(Number));
    rolls.forEach(n => {
      out[n].held++;
      if (!abs.has(n)) out[n].attended++;
    });
  });
  rolls.forEach(n => { const s = out[n]; s.pct = s.held ? Math.round((s.attended / s.held) * 1000) / 10 : 0; });
  return out;
}
