/**
 * The map kept in the browser. Laying out the ground and placing everything on it takes most of a load and always gives
 * the same answer, so the first load saves it in IndexedDB (`lowbeam.map`, about 160 MB) and the next ones read it back.
 * What is saved belongs to the code it came from: `sourceKey` is a hash of every file under src/world and src/core, and a
 * map with another key is laid out again and replaced. A browser without storage simply loads as before.
 */

import { Ground } from './ground.js';
import { Heightfield } from './heightfield.js';
import { Road, RoadNetwork } from './roads.js';
import { Path } from './spline.js';
import { Waters } from './waters.js';
import { store } from '../core/store.js';

/** @typedef {ReturnType<typeof import('./scatter.js').scatterWorld>} Scatter */
/** @typedef {{ kind: string, x: number, z: number, attributes: Record<string, { array: any, size: number, normalized: boolean }>, index: any }} SavedPiece a mesh's arrays */
/** @typedef {{ ground: any, scatter: any }} PackedMap */

const DB_NAME = 'lowbeam.map';
const STORE = 'parts';
/** The numbers of a tree, in the order they are packed in. */
const TREE = /** @type {const} */ (['x', 'y', 'z', 's', 'kind', 'tint', 'hue']);

/** Whether loads use the saved map (Settings, MAP LOADING). */
export const fastLoading = () => store.get('mapLoading', /** @type {string} */ ('fast')) !== 'classic';

/** @param {boolean} on off also gives the space back */
export function setFastLoading(on) {
  store.set('mapLoading', on ? 'fast' : 'classic');
  if (!on) clearMap();
}

/** A 53 bit hash of a text (cyrb53). @param {string} text @param {number} [seed] */
export function hashOf(text, seed = 0) {
  let a = 0xdeadbeef ^ seed;
  let b = 0x41c6ce57 ^ seed;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return 4294967296 * (2097151 & b) + (a >>> 0);
}

/** An object without its functions: they only serve while the map is laid out, and cannot be saved. @param {any} o */
const plain = (o) => (o ? Object.fromEntries(Object.entries(o).filter(([, v]) => typeof v !== 'function')) : o);

/**
 * The map as data the browser can store. What the two share (roads, lots, lights) stays shared, since it is saved as one.
 * @param {Ground} ground @param {Scatter} scatter @returns {PackedMap}
 */
export function packMap(ground, scatter) {
  const trees = new Float32Array(scatter.trees.length * TREE.length);
  scatter.trees.forEach((t, i) => TREE.forEach((k, j) => (trees[i * TREE.length + j] = t[k])));
  const { fields, harbors, okuyama, resort, fences } = scatter;
  return {
    ground: { ...ground },
    scatter: { ...scatter, trees, fields: plain(fields), harbors: harbors && { ...plain(harbors), isles: plain(harbors.isles) }, okuyama: plain(okuyama), resort: plain(resort), fences: { ...fences, steps: [] } },
  };
}

/** Gives a packed map its classes and its trees back. @param {PackedMap} data @returns {{ ground: Ground, scatter: Scatter }} */
export function unpackMap({ ground, scatter }) {
  Object.setPrototypeOf(ground, Ground.prototype);
  Object.setPrototypeOf(ground.hf, Heightfield.prototype);
  if (ground.waters) Object.setPrototypeOf(ground.waters, Waters.prototype);
  Object.setPrototypeOf(ground.roads, RoadNetwork.prototype);
  for (const r of ground.roads.roads) {
    Object.setPrototypeOf(r, Road.prototype);
    Object.setPrototypeOf(r.path, Path.prototype);
  }
  const t = scatter.trees;
  scatter.trees = Array.from({ length: t.length / TREE.length }, (_, i) => {
    const o = i * TREE.length;
    return { x: t[o], y: t[o + 1], z: t[o + 2], s: t[o + 3], kind: t[o + 4], tint: t[o + 5], hue: t[o + 6] };
  });
  return { ground, scatter };
}

/** The hash of the code the map comes from, or null when the browser does not say what it loaded. @returns {Promise<string | null>} */
async function sources() {
  const urls = [...new Set(performance.getEntriesByType('resource').map((e) => e.name))].filter((u) => /\/src\/(world|core)\/|\/src\/traffic\/net\.js|\/src\/render\/(builder|bake)\.js/.test(u)).sort();
  if (urls.length < 20) return null;
  const texts = await Promise.all(urls.map((u) => fetch(u).then((r) => (r.ok ? r.text() : Promise.reject(new Error(u))))));
  return hashOf(texts.join('\n')).toString(36);
}

/** Asked for as the page starts, so that it is the code this page runs and not an edit made since. */
const sourceKey = typeof document === 'undefined' ? Promise.resolve(null) : sources().catch(() => null);

/** What of the models goes into the map: their size, colliders and lights. @param {Record<string, import('./lots.js').ModelData>} models */
export const modelKey = (models) => hashOf(JSON.stringify(Object.keys(models).sort().map((n) => [n, models[n].size, models[n].colliders, models[n].lights]))).toString(36);

/** @returns {Promise<IDBDatabase>} */
function open() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

/** @template T @param {IDBTransactionMode} mode @param {(parts: IDBObjectStore) => IDBRequest<T>[]} ask @returns {Promise<T[]>} */
async function run(mode, ask) {
  const db = await open();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const reqs = ask(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(reqs.map((r) => r.result));
      tx.onerror = tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

/** Whether this code's map is in the browser, without reading it. */
export async function hasMap() {
  try {
    const key = await sourceKey;
    const [info] = key ? await run('readonly', (p) => [p.get('info')]) : [];
    return !!info && info.source === key;
  } catch {
    return false;
  }
}

/** The saved map for these models, or null. @param {string} models @returns {Promise<{ ground: Ground, scatter: Scatter, fences: SavedPiece[] } | null>} */
export async function readMap(models) {
  try {
    const key = await sourceKey;
    if (!key) return null;
    const [info, map, fences] = await run('readonly', (p) => ['info', 'map', 'fences'].map((k) => p.get(k)));
    if (info?.source !== key || info.models !== models || !map || !fences) return null;
    return { ...unpackMap(map), fences };
  } catch {
    return null;
  }
}

/** Saves a map in place of the last one. @param {string} models @param {PackedMap} map @param {SavedPiece[]} fences */
export async function writeMap(models, map, fences) {
  try {
    const key = await sourceKey;
    if (!key) return;
    await run('readwrite', (p) => [p.put(map, 'map'), p.put(fences, 'fences'), p.put({ source: key, models }, 'info')]);
    // Without being asked a browser may clear a page's data when the disk gets full.
    await navigator.storage?.persist?.();
  } catch (err) {
    console.warn('the map was not saved', err);
  }
}

/** Forgets the saved map. */
export function clearMap() {
  run('readwrite', (p) => [p.clear()]).catch(() => {});
}
