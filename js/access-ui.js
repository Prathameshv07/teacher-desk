// Access panel: first-time setup, unlock, and the connected status bar.

import { EXPIRY_WARN_DAYS, AUTO_LOCK_MINUTES } from './config.js?v=202611281207';
import {
  hasVault, saveVault, unlock, lock, forgetDevice, openSession,
  isUnlocked, daysToExpiry, checkToken, checkPassphrase,
} from './vault.js?v=202611281207';
import { verifyToken } from './github.js?v=202611281207';

const $ = id => document.getElementById(id);

function show(state) {
  ['access-setup', 'access-locked', 'access-open'].forEach(id => {
    $(id).hidden = id !== `access-${state}`;
  });
}

function setMsg(id, text, kind = 'error') {
  const el = $(id);
  el.textContent = text || '';
  el.className = `msg ${text ? kind : ''}`;
}

function busy(btn, on, label) {
  btn.disabled = on;
  if (on) { btn.dataset.label = btn.textContent; btn.textContent = label; }
  else if (btn.dataset.label) btn.textContent = btn.dataset.label;
}

function expiryText() {
  const d = daysToExpiry();
  if (d === null) return { text: 'expiry date not set', warn: false };
  if (d < 0) return { text: 'token EXPIRED — create a new one', warn: true };
  if (d === 0) return { text: 'token expires TODAY', warn: true };
  return { text: `token expires in ${d} day${d === 1 ? '' : 's'}`, warn: d <= EXPIRY_WARN_DAYS };
}

function render() {
  if (isUnlocked()) {
    const e = expiryText();
    const el = $('access-expiry');
    el.textContent = e.text;
    el.classList.toggle('warn', e.warn);
    show('open');
  } else if (hasVault()) {
    const e = expiryText();
    setMsg('locked-msg', e.warn ? `Note: ${e.text}.` : '', 'warn');
    show('locked');
    $('unlock-pass').focus();
  } else {
    show('setup');
  }
}

async function onSetup(ev) {
  ev.preventDefault();
  const tokenEl = $('setup-token');
  const t = tokenEl.value.trim();
  const p = $('setup-pass').value;
  const c = $('setup-pass2').value;
  const expires = $('setup-expiry').value;
  const err = checkToken(t) || checkPassphrase(p, c) || (!expires ? 'Enter the expiry date you chose on GitHub.' : null);
  if (err) return setMsg('setup-msg', err);

  const btn = $('setup-btn');
  busy(btn, true, 'Checking with GitHub…');
  setMsg('setup-msg', '');
  try {
    await verifyToken(t);
    await saveVault(t, p, expires);
    openSession(t);
    ev.target.reset();          // clear the token and passphrase from the form
    render();
  } catch (e) {
    setMsg('setup-msg', e.message);
  } finally {
    tokenEl.value = '';
    busy(btn, false);
  }
}

async function onUnlock(ev) {
  ev.preventDefault();
  const passEl = $('unlock-pass');
  const btn = $('unlock-btn');
  busy(btn, true, 'Unlocking…');
  try {
    await unlock(passEl.value);
    setMsg('locked-msg', '');
    render();
  } catch (e) {
    setMsg('locked-msg', e.message);
  } finally {
    passEl.value = '';
    busy(btn, false);
  }
}

function onForget() {
  if (!confirm('Remove the saved token from THIS device? You will need to paste a token again. (Data on GitHub is not touched.)')) return;
  forgetDevice();
  render();
}

export function initAccess() {
  $('access-setup').addEventListener('submit', onSetup);
  $('access-locked').addEventListener('submit', onUnlock);
  $('lock-btn').addEventListener('click', () => { lock(); render(); });
  $('forget-btn').addEventListener('click', onForget);
  $('forget-btn-locked').addEventListener('click', onForget);
  $('autolock-min').textContent = String(AUTO_LOCK_MINUTES);
  document.addEventListener('desk:lock', render);
  render();
}
