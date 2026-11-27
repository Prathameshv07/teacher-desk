// Tiny DOM helpers. Text always goes in via textContent (never innerHTML).

export function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'value') el.value = v;
    else if (k === 'checked' || k === 'selected' || k === 'disabled' || k === 'hidden') el[k] = !!v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  kids.flat().forEach(k => {
    if (k === null || k === undefined || k === false) return;
    el.append(k instanceof Node ? k : document.createTextNode(String(k)));
  });
  return el;
}

export function clear(el) { while (el.firstChild) el.firstChild.remove(); return el; }

export function msg(el, text, kind = 'error') {
  el.textContent = text || '';
  el.className = `msg ${text ? kind : ''}`;
}

export function lockedNotice(panel, what) {
  clear(panel).append(h('p', { class: 'placeholder' }, `Unlock above to use ${what}.`));
}

export function prettyTopic(id) {
  const s = id.replace(/-/g, ' ');
  return s.charAt(0).toUpperCase() + s.slice(1);
}
