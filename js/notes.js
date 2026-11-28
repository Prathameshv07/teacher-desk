// Index of the public notes (ai-ds-notes, class-notes), built from each note's
// front matter: id, title, subject, unit, type, syllabus codes.
// One GraphQL request per repo; REST fallback if GraphQL is refused.
// Held in memory for the session only.

import { graphql, listTree, readPublic } from './github.js?v=202611281207';
import { DATA_REPO } from './config.js?v=202611281207';

export const NOTE_REPOS = {
  'ai-ds-notes': 'content/concepts',   // content/concepts/<subject>/<id>.md
  'class-notes': 'content',            // content/<subject>/<id>.md
};

let index = null;     // Promise<Note[]>
document.addEventListener('desk:lock', () => { index = null; });

/** Parse the YAML-ish front matter we need (no YAML library needed). */
export function parseFrontMatter(text) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text || '');
  if (!m) return null;
  const fm = {};
  for (const line of m[1].split(/\r?\n/)) {
    const kv = /^([a-z-]+):\s*(.*)$/.exec(line);
    if (!kv) continue;
    let v = kv[2].replace(/\s+#.*$/, '').trim();
    if (v.startsWith('[') && v.endsWith(']')) v = v.slice(1, -1).split(',').map(s => s.trim().replace(/^["']|["']$/g, '')).filter(Boolean);
    else v = v.replace(/^["']|["']$/g, '');
    fm[kv[1]] = v;
  }
  return fm;
}

function toNote(repo, path, text) {
  if (!path.endsWith('.md')) return null;
  const fm = parseFrontMatter(text);
  if (!fm || !fm.id) return null;
  return {
    id: fm.id, title: fm.title || fm.id, subject: fm.subject || path.split('/').slice(-2, -1)[0],
    unit: parseInt(fm.unit, 10) || 0, type: fm.type || 'theory',
    syllabus: Array.isArray(fm.syllabus) ? fm.syllabus : (fm.syllabus ? [fm.syllabus] : []),
    repo, status: fm.status || '',
  };
}

const QUERY = `query($owner:String!,$name:String!,$expr:String!){
  repository(owner:$owner,name:$name){ object(expression:$expr){ ... on Tree { entries { name object {
    ... on Tree { entries { name path object { ... on Blob { text } } } } } } } } } }`;

async function viaGraphQL(repo, base) {
  const data = await graphql(QUERY, { owner: DATA_REPO.owner, name: repo, expr: `HEAD:${base}` });
  const out = [];
  const tops = data?.repository?.object?.entries || [];
  for (const sub of tops) {
    for (const f of sub.object?.entries || []) {
      const n = f.object && typeof f.object.text === 'string' ? toNote(repo, f.path, f.object.text) : null;
      if (n) out.push(n);
    }
  }
  return out;
}

async function viaREST(repo, base) {
  const paths = (await listTree(repo, base + '/')).filter(p => p.endsWith('.md') && p.split('/').length === base.split('/').length + 2);
  const out = [];
  for (let i = 0; i < paths.length; i += 8) {
    const texts = await Promise.all(paths.slice(i, i + 8).map(p => readPublic(repo, p)));
    texts.forEach((t, j) => { const n = toNote(repo, paths[i + j], t); if (n) out.push(n); });
  }
  return out;
}

async function loadRepo(repo) {
  const base = NOTE_REPOS[repo];
  try { return await viaGraphQL(repo, base); }
  catch { return viaREST(repo, base); }
}

/** All notes from both repos (cached for the session). */
export function noteIndex() {
  if (!index) {
    index = Promise.allSettled(Object.keys(NOTE_REPOS).map(loadRepo))
      .then(rs => rs.flatMap(r => (r.status === 'fulfilled' ? r.value : [])));
    index.catch(() => { index = null; });
  }
  return index;
}

/** Sort: unit, then title. */
export function sortNotes(list) {
  return [...list].sort((a, b) => (a.unit - b.unit) || (a.title || a.id).localeCompare(b.title || b.id));
}
