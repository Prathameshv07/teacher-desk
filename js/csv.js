// Small, dependency-free helpers: CSV and roll-number lists.

/** Parse CSV text (RFC 4180 style, quotes allowed) into objects keyed by the header. */
export function parseCSV(text) {
  const rows = [];
  let row = [], field = '', q = false;
  const s = (text || '').replace(/^﻿/, '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) {
      if (c === '"') {
        if (s[i + 1] === '"') { field += '"'; i++; } else q = false;
      } else field += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.some(v => v !== '')) rows.push(row);
      row = [];
    } else field += c;
  }
  row.push(field);
  if (row.some(v => v !== '')) rows.push(row);
  if (!rows.length) return [];
  const head = rows[0].map(h => h.trim());
  return rows.slice(1).map(r => Object.fromEntries(head.map((h, i) => [h, (r[i] ?? '').trim()])));
}

function cell(v) {
  const s = String(v ?? '');
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Serialize objects to CSV with a fixed column order. */
export function toCSV(columns, rows) {
  return [columns.join(','), ...rows.map(r => columns.map(c => cell(r[c])).join(','))].join('\n') + '\n';
}

/**
 * Parse a roll list such as "1-40, 42, 44-73" into a sorted array of numbers.
 * Throws with a readable message on bad input.
 */
export function parseRolls(spec) {
  const out = new Set();
  const parts = String(spec || '').split(/[,\s;]+/).filter(Boolean);
  if (!parts.length) throw new Error('Enter roll numbers, e.g. 1-73 or 1-40, 42-73.');
  for (const p of parts) {
    const m = p.match(/^(\d+)(?:-(\d+))?$/);
    if (!m) throw new Error(`"${p}" is not a roll number or range.`);
    const a = +m[1], b = m[2] ? +m[2] : a;
    if (b < a) throw new Error(`Range "${p}" goes backwards.`);
    if (b - a > 500) throw new Error(`Range "${p}" is too large.`);
    for (let n = a; n <= b; n++) out.add(n);
  }
  return [...out].sort((x, y) => x - y);
}

/** Compress [1,2,3,5,7,8] into "1-3, 5, 7-8". */
export function formatRolls(list) {
  const a = [...list].map(Number).sort((x, y) => x - y);
  const parts = [];
  for (let i = 0; i < a.length; i++) {
    let j = i;
    while (j + 1 < a.length && a[j + 1] === a[j] + 1) j++;
    parts.push(i === j ? `${a[i]}` : `${a[i]}-${a[j]}`);
    i = j;
  }
  return parts.join(', ');
}

/** "3;14;27" -> [3,14,27] */
export function splitList(s) {
  return String(s || '').split(';').map(x => x.trim()).filter(Boolean);
}

export function slug(s) {
  return String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

export function todayISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
