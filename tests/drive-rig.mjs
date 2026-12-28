/**
 * The real `Drive` without a browser, on Kuroshio: the page, the canvas and the screen's parts are stand-ins that take every call and draw
 * nothing, the ground, the traffic, the police and the car are the game's. There are no models, so no helicopters.
 */
import '../tools/kuroshio-hook.mjs';
import * as THREE from 'three';

const any = () => new Proxy(function () {}, {
  get: (t, k) => (k === Symbol.toPrimitive ? () => 0 : k === 'then' ? undefined : k === Symbol.iterator ? function* () {} : k in t ? t[k] : (t[k] = any())),
  set: (t, k, v) => ((t[k] = v), true),
  apply: () => any(),
  construct: () => any(),
});
const pen = () => new Proxy({}, {
  get: (t, k) => {
    if (k in t) return t[k];
    if (k === 'measureText') return () => ({ width: 10 });
    if (k === 'getImageData' || k === 'createImageData') return (a, b, w, h) => ({ data: new Uint8ClampedArray((w ?? a) * (h ?? b) * 4), width: w ?? a, height: h ?? b });
    return () => any();
  },
  set: (t, k, v) => ((t[k] = v), true),
});
class Element {
  constructor() {
    this.style = new Proxy({ setProperty() {} }, { get: (t, k) => t[k] ?? '', set: (t, k, v) => ((t[k] = v), true) });
    this.classList = { add() {}, remove() {}, toggle() {}, contains: () => false };
    Object.assign(this, { dataset: {}, children: [], width: 300, height: 150, offsetWidth: 1 });
    for (const f of ['append', 'prepend', 'remove', 'setAttribute', 'addEventListener', 'removeEventListener', 'insertAdjacentHTML']) this[f] = () => {};
  }

  appendChild(c) { return c; }

  getAttribute() { return null; }

  querySelector() { return new Element(); }

  querySelectorAll() { return []; }

  getContext() { return (this.pen ??= pen()); }

  getBoundingClientRect() { return { left: 0, top: 0, width: 100, height: 100 }; }
}
const el = () => new Element();
const kept = {};
Object.assign(globalThis, {
  window: globalThis, innerWidth: 1280, innerHeight: 720, devicePixelRatio: 1, addEventListener() {}, removeEventListener() {}, Image: class {},
  document: { createElement: el, createElementNS: el, getElementById: el, querySelector: el, addEventListener() {}, body: el(), documentElement: el(), fonts: { load: async () => [] } },
  localStorage: { getItem: (k) => kept[k] ?? null, setItem: (k, v) => (kept[k] = String(v)) },
});

const { Ground } = await import('../src/world/ground.js');
const { scatterWorld } = await import('../src/world/scatter.js');
const { Drive } = await import('../src/drive.js');
const { Input, KEYS } = await import('../src/core/input.js');
const { setFx } = await import('../src/ui/screen-fx.js');
// Who tests something else keeps the wheel in a crash; the tests of these two switch them on.
setFx('crash', false);
setFx('air', false);
export { setFx };

export const ground = new Ground();
const root = new THREE.Group();
const hud = new Proxy({ mapSlot: el(), clusterSlot: el() }, { get: (t, k) => (k in t ? t[k] : () => {}) });
const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 2000);
export const input = new Input();
/** What the driver does, and the actions held down. */
export const driver = { pedals: {}, held: new Set() };
input.drive = () => ({ throttle: 0, brake: 0, steer: 0, handbrake: 0, shiftUp: false, shiftDown: false, manual: false, ...driver.pedals });
input.held = (action) => driver.held.has(action);
export const toasts = [];
export const drive = new Drive(/** @type {any} */ ({
  world: { ground, scatter: scatterWorld(ground), root, models: {}, add: (o) => root.add(o), shadows: { movers: new Set(), setBeams() {}, on: true }, weather: 0, wet: 0, rain: null, breakers: null, look: { grade: { exposure: 1 } }, update() {}, scene: new THREE.Scene() },
  stage: { camera, setGrade() {}, setSpeedFx() {}, render() {} }, input, hud, toast: (t) => toasts.push(t), banner() {}, flash() {},
}));

/** Runs the drive for some seconds, with `press` pressed in the first frame. @param {number} seconds @param {string[]} [press] @param {number} [dt] */
export function run(seconds, press = [], dt = 1 / 60) {
  for (let i = 0; i < Math.max(1, Math.round(seconds / dt)); i++) {
    input.hit.clear();
    if (!i) for (const p of press) input.hit.add(KEYS[p][0]);
    drive.update(dt);
  }
  input.hit.clear();
}

/** Puts the car on a road. @param {string} id @param {number} s @param {number} [speed] */
export function putOn(id, s, speed = 0) {
  const road = ground.roads.byId.get(id);
  const q = { ...road.path.sample(s) };
  drive.car.place(q.x, q.z, Math.atan2(q.tx, q.tz), drive.ground, road.heightAt(s) + 0.3);
  Object.assign(drive.car.state, { vx: q.tx * speed, vz: q.tz * speed, speed });
  return drive.car.state;
}
