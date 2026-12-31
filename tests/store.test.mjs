import { test } from 'node:test';
import assert from 'node:assert/strict';

const KEY = 'lowbeam.v1';
const backing = new Map();
const listeners = new Map();
let throwOnGet = false;
let throwOnSet = false;

globalThis.localStorage = {
  getItem(k) {
    if (throwOnGet) throw new Error('blocked');
    return backing.has(k) ? backing.get(k) : null;
  },
  setItem(k, v) {
    if (throwOnSet) throw new Error('full');
    backing.set(k, String(v));
  },
  removeItem(k) {
    backing.delete(k);
  },
  clear() {
    backing.clear();
  },
  key(i) {
    return [...backing.keys()][i] ?? null;
  },
  get length() {
    return backing.size;
  },
};

globalThis.addEventListener = (type, fn) => {
  if (!listeners.has(type)) listeners.set(type, []);
  listeners.get(type).push(fn);
};

const emit = (type, ev) => {
  for (const fn of listeners.get(type) || []) fn(ev);
};

backing.set(KEY, JSON.stringify({ car: 'hayate', money: 1000 }));
const { store } = await import('../src/core/store.js');

test('store.set merges into the current stored object instead of overwriting another tab', () => {
  assert.equal(store.get('car', ''), 'hayate');
  // Another tab changes the garage car and adds a field.
  backing.set(KEY, JSON.stringify({ car: 'vespera', money: 1000, paints: { vespera: 2 } }));
  store.set('money', 2500);
  const saved = JSON.parse(backing.get(KEY));
  assert.deepEqual(saved, { car: 'vespera', money: 2500, paints: { vespera: 2 } });
  assert.equal(store.get('car', ''), 'vespera');
  assert.equal(store.get('money', 0), 2500);
});

test('a storage event refreshes the in-memory copy and ignores unrelated keys', () => {
  backing.set(KEY, JSON.stringify({ car: 'rampart', money: 999 }));
  emit('storage', { key: 'other.key' });
  assert.equal(store.get('car', ''), 'vespera', 'unrelated storage event ignored');
  emit('storage', { key: KEY });
  assert.equal(store.get('car', ''), 'rampart', 'matching storage event refreshed memory');
  assert.equal(store.get('money', 0), 999);
});

test('when localStorage throws on read, store.set keeps the in-memory copy intact', () => {
  throwOnGet = true;
  try {
    store.set('extra', 42);
    assert.equal(store.get('car', ''), 'rampart');
    assert.equal(store.get('extra', 0), 42);
  } finally {
    throwOnGet = false;
  }
});

test('with the storage full nothing set before is lost, and all of it is written once there is room', () => {
  throwOnSet = true;
  store.set('transmission', 'manual');
  store.set('odo', { hayate: 3 });
  emit('storage', { key: KEY });
  assert.equal(store.get('transmission', ''), 'manual');
  throwOnSet = false;
  store.set('sky', 'rain');
  const saved = JSON.parse(backing.get(KEY));
  assert.deepEqual([saved.transmission, saved.odo, saved.sky], ['manual', { hayate: 3 }, 'rain']);
});
