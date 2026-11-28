// Minimal GitHub client for the private data repo.
// Talks only to api.github.com. The token goes in the Authorization header,
// never in a URL, and error messages never include it.

import { DATA_REPO } from './config.js?v=202611281207';
import { getToken, lock } from './vault.js?v=202611281207';

const API = 'https://api.github.com';

export class DeskError extends Error {
  constructor(message, status) { super(message); this.status = status; }
}

function friendly(status, path) {
  switch (status) {
    case 401: return 'GitHub rejected the token. It may be expired or deleted. Create a new token and set it up again.';
    case 403: return 'The token is not allowed to do this. Check it has Contents: Read and write on teacher-desk-data, or wait if GitHub rate-limited you.';
    case 404: return `Not found: ${path || 'repository'}. Check the token gives access to teacher-desk-data.`;
    case 409: return 'GitHub reported a conflict. Reload and try again.';
    case 422: return 'This file changed elsewhere since it was opened. Reload it and save again.';
    default:  return `GitHub error (${status}). Try again in a moment.`;
  }
}

async function call(method, path, body, tokenOverride) {
  const auth = tokenOverride ?? getToken();
  let res;
  try {
    res = await fetch(API + path, {
      method,
      headers: {
        'Accept': 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        'Authorization': `Bearer ${auth}`,
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
    });
  } catch {
    throw new DeskError('Could not reach GitHub. Check the internet connection.', 0);
  }
  if (res.status === 401 && tokenOverride === undefined) lock();
  return res;
}

const repoPath = `/repos/${DATA_REPO.owner}/${DATA_REPO.repo}`;

function contentsPath(path) {
  return `${repoPath}/contents/${path.split('/').map(encodeURIComponent).join('/')}`;
}

// UTF-8 safe base64
function toB64(text) {
  const bytes = new TextEncoder().encode(text);
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(s);
}

function fromB64(b64) {
  const s = atob(b64.replace(/\n/g, ''));
  const bytes = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) bytes[i] = s.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

/** Check a token before saving it. Returns repo info or throws DeskError. */
export async function verifyToken(candidate) {
  const res = await call('GET', repoPath, null, candidate);
  if (!res.ok) throw new DeskError(friendly(res.status), res.status);
  const repo = await res.json();
  if (!repo.private) {
    throw new DeskError('teacher-desk-data is PUBLIC. Make it private on GitHub before storing any data.', 0);
  }
  if (repo.permissions && repo.permissions.push === false) {
    throw new DeskError('The token can read but not write. Give it Contents: Read and write.', 403);
  }
  return { name: repo.full_name, private: repo.private };
}

/** Read a text file. Returns { text, sha } or null if it doesn't exist. */
export async function readFile(path) {
  const res = await call('GET', contentsPath(path));
  if (res.status === 404) return null;
  if (!res.ok) throw new DeskError(friendly(res.status, path), res.status);
  const data = await res.json();
  if (Array.isArray(data)) throw new DeskError(`${path} is a folder, not a file.`, 0);
  return { text: fromB64(data.content), sha: data.sha };
}

/** Create or update a text file. Pass sha when updating. Returns the new sha. */
export async function writeFile(path, text, message, sha) {
  const res = await call('PUT', contentsPath(path), {
    message: message || `Update ${path}`,
    content: toB64(text),
    ...(sha ? { sha } : {}),
  });
  if (!res.ok) throw new DeskError(friendly(res.status, path), res.status);
  const data = await res.json();
  return data.content.sha;
}

/** List a folder. Returns [{ name, path, type }] or [] if it doesn't exist. */
export async function listDir(path = '') {
  const res = await call('GET', path ? contentsPath(path) : `${repoPath}/contents`);
  if (res.status === 404) return [];
  if (!res.ok) throw new DeskError(friendly(res.status, path), res.status);
  const data = await res.json();
  return Array.isArray(data) ? data.map(({ name, path, type }) => ({ name, path, type })) : [];
}

async function json(method, path, body) {
  const res = await call(method, path, body);
  if (!res.ok) throw new DeskError(friendly(res.status), res.status);
  return res.json();
}

/**
 * Write several files in ONE commit (Git Data API).
 * files: [{ path, text }]. Retries once if the branch moved meanwhile.
 * The repo must already have at least one commit.
 */
export async function commitFiles(files, message) {
  const repo = await json('GET', repoPath);
  const branch = repo.default_branch;
  for (let attempt = 0; attempt < 2; attempt++) {
    const ref = await json('GET', `${repoPath}/git/ref/heads/${encodeURIComponent(branch)}`);
    const parent = await json('GET', `${repoPath}/git/commits/${ref.object.sha}`);
    const tree = await json('POST', `${repoPath}/git/trees`, {
      base_tree: parent.tree.sha,
      tree: files.map(f => ({ path: f.path, mode: '100644', type: 'blob', content: f.text })),
    });
    const commit = await json('POST', `${repoPath}/git/commits`, {
      message, tree: tree.sha, parents: [ref.object.sha],
    });
    const res = await call('PATCH', `${repoPath}/git/refs/heads/${encodeURIComponent(branch)}`, { sha: commit.sha });
    if (res.ok) return commit.sha;
    if (res.status !== 422 || attempt === 1) throw new DeskError(friendly(res.status), res.status);
    // 422 = not a fast-forward: someone saved in between. Rebuild on the new head.
  }
}

/**
 * List the Markdown notes in a PUBLIC notes repo folder (ai-ds-notes / class-notes).
 * Returns note IDs (file names without .md). [] if the folder doesn't exist.
 */
export async function listNoteIds(repo, folder) {
  const path = `/repos/${DATA_REPO.owner}/${encodeURIComponent(repo)}/contents/${folder.split('/').map(encodeURIComponent).join('/')}`;
  const res = await call('GET', path);
  if (res.status === 404) return [];
  if (!res.ok) throw new DeskError(friendly(res.status, folder), res.status);
  const data = await res.json();
  if (!Array.isArray(data)) return [];
  return data
    .filter(f => f.type === 'file' && f.name.endsWith('.md') && !f.name.startsWith('_') && !/^(index|readme)\.md$/i.test(f.name))
    .map(f => f.name.slice(0, -3))
    .sort();
}

/** GraphQL query (used to read many public notes in one request). */
export async function graphql(query, variables) {
  const res = await call('POST', '/graphql', { query, variables });
  if (!res.ok) throw new DeskError(friendly(res.status), res.status);
  const data = await res.json();
  if (data.errors && !data.data) throw new DeskError('GitHub could not read the notes.', 0);
  return data.data;
}

/** REST fallback: all file paths under a folder of a public repo. */
export async function listTree(repo, prefix) {
  const res = await call('GET', `/repos/${DATA_REPO.owner}/${encodeURIComponent(repo)}/git/trees/HEAD?recursive=1`);
  if (!res.ok) throw new DeskError(friendly(res.status), res.status);
  const data = await res.json();
  return (data.tree || []).filter(e => e.type === 'blob' && e.path.startsWith(prefix)).map(e => e.path);
}

/** REST fallback: read one file of a public repo. */
export async function readPublic(repo, path) {
  const res = await call('GET', `/repos/${DATA_REPO.owner}/${encodeURIComponent(repo)}/contents/${path.split('/').map(encodeURIComponent).join('/')}`);
  if (!res.ok) return null;
  const data = await res.json();
  return data.content ? fromB64(data.content) : null;
}

// Exported for tests only.
export const _b64 = { toB64, fromB64 };
