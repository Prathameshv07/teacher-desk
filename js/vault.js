// Token vault: keeps the GitHub token encrypted on this device.
//
// - The token is encrypted with AES-GCM (256-bit). The key is derived from
//   the owner's passphrase with PBKDF2-SHA256. Only the encrypted blob, its
//   salt and IV, and the (non-secret) expiry date are stored in localStorage.
// - After unlocking, the plain token exists only in this module's memory.
//   lock() wipes it and tells every module to clear its data.
// - The token is never logged, never put in a URL, never shown again.

import {
  AUTO_LOCK_MINUTES, PBKDF2_ITERATIONS, MIN_PASSPHRASE_LENGTH, VAULT_KEY,
} from './config.js?v=202611280419';

const enc = new TextEncoder();
const dec = new TextDecoder();

let token = null;          // plain token, only while unlocked
let lastActivity = 0;
let idleTimer = null;

// ---------- crypto (pure, testable) ----------

function b64(bytes) {
  let s = '';
  bytes.forEach(b => { s += String.fromCharCode(b); });
  return btoa(s);
}

function unb64(str) {
  const s = atob(str);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

async function deriveKey(passphrase, salt, iterations) {
  const base = await crypto.subtle.importKey(
    'raw', enc.encode(passphrase), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']);
}

export async function encryptToken(plainToken, passphrase, iterations = PBKDF2_ITERATIONS) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(passphrase, salt, iterations);
  const ct = new Uint8Array(await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv }, key, enc.encode(plainToken)));
  return { v: 1, kdf: 'PBKDF2-SHA256', iter: iterations,
           salt: b64(salt), iv: b64(iv), ct: b64(ct) };
}

export async function decryptToken(blob, passphrase) {
  const key = await deriveKey(passphrase, unb64(blob.salt), blob.iter);
  try {
    const pt = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: unb64(blob.iv) }, key, unb64(blob.ct));
    return dec.decode(pt);
  } catch {
    // AES-GCM fails on a wrong passphrase (or a tampered blob).
    throw new Error('Wrong passphrase.');
  }
}

// ---------- checks ----------

export function checkToken(t) {
  if (!t) return 'Paste the token.';
  if (t.startsWith('ghp_')) return 'This is a classic token. Create a fine-grained token (starts with github_pat_).';
  if (!t.startsWith('github_pat_')) return 'That does not look like a fine-grained GitHub token (it should start with github_pat_).';
  return null;
}

export function checkPassphrase(p, confirm) {
  if (!p || p.length < MIN_PASSPHRASE_LENGTH) return `Passphrase must be at least ${MIN_PASSPHRASE_LENGTH} characters.`;
  if (confirm !== undefined && p !== confirm) return 'The two passphrases do not match.';
  return null;
}

// ---------- stored vault (localStorage) ----------

function storage() {
  try { return window.localStorage; } catch { return null; }
}

export function readVault() {
  const s = storage();
  if (!s) return null;
  try { return JSON.parse(s.getItem(VAULT_KEY)); } catch { return null; }
}

export function hasVault() { return !!readVault(); }

export async function saveVault(plainToken, passphrase, expires) {
  const s = storage();
  if (!s) throw new Error('This browser does not allow saving on this device (private mode?).');
  const blob = await encryptToken(plainToken, passphrase);
  blob.expires = expires || null;          // YYYY-MM-DD, not secret
  blob.savedAt = new Date().toISOString().slice(0, 10);
  s.setItem(VAULT_KEY, JSON.stringify(blob));
}

export function forgetDevice() {
  lock();
  const s = storage();
  if (s) s.removeItem(VAULT_KEY);
}

// ---------- session ----------

export function isUnlocked() { return token !== null; }

export function getToken() {
  if (token === null) throw new Error('Locked.');
  touch();
  return token;
}

export async function unlock(passphrase) {
  const blob = readVault();
  if (!blob) throw new Error('No token saved on this device.');
  token = await decryptToken(blob, passphrase);
  startIdleWatch();
  document.dispatchEvent(new CustomEvent('desk:unlock'));
}

// Used right after first setup, so the owner doesn't type the passphrase twice.
export function openSession(plainToken) {
  token = plainToken;
  startIdleWatch();
  document.dispatchEvent(new CustomEvent('desk:unlock'));
}

export function lock() {
  const wasOpen = token !== null;
  token = null;
  stopIdleWatch();
  if (wasOpen) document.dispatchEvent(new CustomEvent('desk:lock'));
}

export function daysToExpiry() {
  const blob = readVault();
  if (!blob || !blob.expires) return null;
  const end = new Date(blob.expires + 'T23:59:59');
  return Math.ceil((end - new Date()) / 86400000);
}

// ---------- auto-lock ----------

const ACTIVITY = ['pointerdown', 'keydown', 'touchstart', 'scroll', 'mousemove'];

function touch() { lastActivity = Date.now(); }

function checkIdle() {
  if (token !== null && Date.now() - lastActivity > AUTO_LOCK_MINUTES * 60000) lock();
}

function onVisibility() { if (!document.hidden) checkIdle(); }

function startIdleWatch() {
  touch();
  ACTIVITY.forEach(e => window.addEventListener(e, touch, { passive: true }));
  document.addEventListener('visibilitychange', onVisibility);
  // Timers are throttled in background tabs, so we compare timestamps
  // instead of trusting a single long timeout.
  idleTimer = setInterval(checkIdle, 20000);
}

function stopIdleWatch() {
  ACTIVITY.forEach(e => window.removeEventListener(e, touch));
  document.removeEventListener('visibilitychange', onVisibility);
  if (idleTimer) clearInterval(idleTimer);
  idleTimer = null;
}
