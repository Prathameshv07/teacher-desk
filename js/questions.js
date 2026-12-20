// Paper generator, stage 1: the question source (Sections 4–9; decisions 18, 31).
//
// - Reads data/manifest.json of both public notes sites.
// - Uses only notes with exam = true AND status = reviewed whose `syllabus`
//   contains the course's THEORY code.
// - A question is a `### Qn.` heading in Explained (⭐ = starred) or in
//   Quick quiz (never ⭐). ID: <note-id>:Q<n>. Every question is 5 marks;
//   a legacy 2-mark tag is ignored and only flagged for the coverage report.
// - The answer is the text under the question; its skeleton is the
//   ==highlighted== phrases. Answers are read from the note's Markdown on demand.

import { readPublic } from './github.js?v=202612201830';
import { DATA_REPO } from './config.js?v=202612201830';

export const NOTE_SITES = ['ai-ds-notes', 'class-notes'];
const siteURL = repo => `https://${DATA_REPO.owner.toLowerCase()}.github.io/${repo}/data/manifest.json`;
const Q_RE = /^Q(\d+[a-z]?)\.\s*(.*)$/;
const QUESTION_SECTIONS = new Set(['Explained', 'Quick quiz']);

let manifests = null;          // Promise<{repo: manifest}>
const noteText = new Map();    // "repo/path" -> Promise<string>
document.addEventListener('desk:lock', () => { manifests = null; noteText.clear(); });

/** Both manifests, fetched once per session. Throws if neither can be read. */
export function loadManifests() {
  if (!manifests) {
    manifests = Promise.allSettled(NOTE_SITES.map(async repo => {
      const res = await fetch(siteURL(repo), { cache: 'no-store', referrerPolicy: 'no-referrer' });
      if (!res.ok) throw new Error(`${repo}: HTTP ${res.status}`);
      return [repo, await res.json()];
    })).then(rs => {
      const ok = rs.filter(r => r.status === 'fulfilled').map(r => r.value);
      if (!ok.length) throw new Error('Could not read the notes sites. Check the internet connection.');
      const out = Object.fromEntries(ok);
      out._missing = NOTE_SITES.filter(r => !out[r]);
      return out;
    });
    manifests.catch(() => { manifests = null; });
  }
  return manifests;
}

/** Pure: questions of one manifest note entry. */
export function questionsOfNote(repo, id, note) {
  const out = [];
  let section = null;
  for (const hd of note.headings || []) {
    if (hd.level <= 2) { section = hd.level === 2 ? hd.text.trim() : null; continue; }
    if (hd.level !== 3 || !QUESTION_SECTIONS.has(section)) continue;
    const m = Q_RE.exec(hd.text.trim());
    if (!m) continue;
    out.push({
      id: `${id}:Q${m[1]}`, noteId: id, n: m[1], repo, path: note.path,
      text: m[2].replace(/\s*\[(?:\d+M|Remember|Understand|Apply|Analy[sz]e|Evaluate|Create)\]\s*$/i, '').trim(),
      rawText: m[2].trim(),
      star: section === 'Explained' && !!hd.starred,
      section, line: hd.line,
      unit: Number(note.unit) || 0, noteTitle: note.title || id,
      marks: 5, legacy2M: hd.marks === 2 || /\[2M\]/i.test(hd.text),
    });
  }
  return out;
}

/**
 * Pure: the question pool for a theory course code.
 * Returns { questions, drafts:[{id,title,unit,repo}], notes:[...used note ids], flags:{legacy2M:[ids]} }.
 */
export function buildPool(mans, code) {
  const questions = [], drafts = [], notes = [];
  for (const repo of NOTE_SITES) {
    const man = mans[repo];
    if (!man || !man.notes) continue;
    for (const [id, note] of Object.entries(man.notes)) {
      if (!code || !(note.syllabus || []).includes(code)) continue;
      if (note.exam !== true) continue;                       // decision 31: theory exam notes only
      if (note.status !== 'reviewed') {                        // Section 4: drafts never reach a paper
        drafts.push({ id, title: note.title || id, unit: Number(note.unit) || 0, repo });
        continue;
      }
      const qs = questionsOfNote(repo, id, note);
      if (qs.length) notes.push(id);
      questions.push(...qs);
    }
  }
  const order = (a, b) => (a.unit - b.unit) || a.noteTitle.localeCompare(b.noteTitle) || (parseInt(a.n, 10) - parseInt(b.n, 10));
  questions.sort(order);
  drafts.sort((a, b) => (a.unit - b.unit) || a.title.localeCompare(b.title));
  return { questions, drafts, notes, flags: { legacy2M: questions.filter(q => q.legacy2M).map(q => q.id) } };
}

/** Pool for a class (uses its theory code). */
export async function poolFor(course) {
  const code = course.codes && course.codes.T;
  const mans = await loadManifests();
  return { code, missingSites: mans._missing, ...buildPool(mans, code) };
}

/** Per-unit counts: { unit: { star, other, notes:Set, drafts:[] } } */
export function unitSummary(pool) {
  const u = {};
  const get = n => (u[n] ||= { star: 0, other: 0, notes: new Set(), drafts: [] });
  pool.questions.forEach(q => { const s = get(q.unit); if (q.star) s.star++; else s.other++; s.notes.add(q.noteId); });
  pool.drafts.forEach(d => get(d.unit).drafts.push(d));
  return u;
}

// ---------- answers ----------

/** Pure: the Markdown under a question heading (1-based line), up to the next heading of level 1–3. */
export function sliceAnswer(markdown, line) {
  const lines = String(markdown).split('\n');
  const out = [];
  let fence = false;
  for (let i = line; i < lines.length; i++) {
    const l = lines[i];
    if (/^\s*(```|~~~)/.test(l)) fence = !fence;
    if (!fence && /^#{1,3}\s/.test(l)) break;
    out.push(l);
  }
  while (out.length && !out[0].trim()) out.shift();
  while (out.length && !out[out.length - 1].trim()) out.pop();
  return out.join('\n');
}

/** Plain text of a Markdown fragment (for Word and previews). */
export function plain(md) {
  return String(md)
    .replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2')
    .replace(/\[\[([^\]]+)\]\]/g, (_, id) => id.replace(/-/g, ' '))
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/==([^=]+)==/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/(^|\W)\*([^*\n]+)\*(?=\W|$)/g, '$1$2')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\$([^$]+)\$/g, '$1')
    .trim();
}

/** Pure: skeleton points = the ==highlighted== phrases, in order. */
export function skeletonOf(answerMd) {
  const pts = [];
  const re = /==([^=]+?)==/g;
  let m;
  while ((m = re.exec(answerMd))) {
    const p = plain(m[1]).replace(/\s+/g, ' ').replace(/[:,;]\s*$/, '').trim();
    if (p) pts.push(p);
  }
  return pts;
}

/** Fetch a note's Markdown (public repo, through the GitHub API), cached per session. */
function noteMarkdown(q) {
  const key = `${q.repo}/${q.path}`;
  if (!noteText.has(key)) {
    const p = readPublic(q.repo, q.path).then(t => { if (t === null) throw new Error(`Could not read ${q.noteId}.`); return t; });
    p.catch(() => noteText.delete(key));
    noteText.set(key, p);
  }
  return noteText.get(key);
}

/** { markdown, skeleton:[...] } for a question. */
export async function answerOf(q) {
  const md = sliceAnswer(await noteMarkdown(q), q.line);
  return { markdown: md, skeleton: skeletonOf(md) };
}
