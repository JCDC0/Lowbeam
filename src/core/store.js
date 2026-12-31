/**
 * Small persistent state in localStorage: chosen car and paints, money, settings.
 * Every read falls back to a default, so a cleared or blocked storage still boots.
 */

const KEY = 'lowbeam.v1';

/** @returns {Record<string, any> | null} */
function read() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || '{}');
    return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  } catch {
    return null;
  }
}

/** @type {Record<string, any>} */
let data = read() || {};
/** Whether the last write failed: then what is stored is older than `data`. */
let unsaved = false;

function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
    unsaved = false;
  } catch {
    unsaved = true;
    // Storage can be full or disabled. The game keeps running on the in-memory copy.
  }
}

if (typeof globalThis.addEventListener === 'function') {
  globalThis.addEventListener('storage', (e) => {
    const ev = /** @type {StorageEvent} */ (e);
    if (unsaved || (ev.key !== KEY && ev.key !== null)) return;
    const fresh = read();
    if (fresh) data = fresh;
  });
}

export const store = {
  /** @template T @param {string} key @param {T} fallback @returns {T} */
  get(key, fallback) {
    return key in data ? data[key] : fallback;
  },
  /** @param {string} key @param {any} value */
  set(key, value) {
    const fresh = unsaved ? null : read();
    if (fresh) data = fresh;
    data[key] = value;
    save();
  },
};
