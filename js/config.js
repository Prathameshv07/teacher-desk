// Teacher's Desk — fixed settings. No secrets here: this file is public.

export const DATA_REPO = Object.freeze({
  owner: 'Prathameshv07',
  repo: 'teacher-desk-data',
});

export const AUTO_LOCK_MINUTES = 15;   // lock after this much idle time
export const EXPIRY_WARN_DAYS = 14;    // show a warning this close to token expiry
export const PBKDF2_ITERATIONS = 600000;
export const MIN_PASSPHRASE_LENGTH = 8;
export const VAULT_KEY = 'teacher-desk.vault.v1';
export const VERSION = '202611281201';   // set by tools/bump-version.sh
