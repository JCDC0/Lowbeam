/**
 * Bodies for the traffic, one geometry per kind: the drawn ones (`vehicles/bodies/fleet.js`, `heavy.js`), and the
 * player cars' for those that race or wear police trim. The paint is white and marked for the instance tint
 * (`aPaint`), a `lamp` attribute lights the head and tail lamps.
 * Local axes: +Z forward, +X to the left, the origin on the ground at the center.
 */

import * as THREE from 'three';
import { BODIES, GLOSS, HERO_BODIES, HERO_MODELS, vehicleGeometry } from '../vehicles/models.js';
import { Faces, fleetBody, lightBar, spokedWheel, toModel } from '../vehicles/bodies/fleet.js';
import { smoothNormals } from '../render/builder.js';
import { RACER_MODEL_BY_ID } from '../vehicles/bodies/racers.js';
import { carById } from '../vehicles/specs.js';
import { wheelHubs } from './wheels.js';

const PAINT = [1, 1, 1];
const HEAD = [1, 0.9, 0.62];
const TAIL = [0.5, 0.02, 0.02];

/**
 * A body made in Blender (`assets/models/<name>.json`, see `tools/blender/kit.py`) in the traffic
 * format: the `paint` material is white and marked for the instance tint, `lamp` faces at the front
 * are head lamps and `tail` faces tail lamps (the `lamp` attribute), everything else keeps its color.
 * A light bar's `lens-l` and `lens-r` stay dark (the flares light them); the middle of the red lens
 * goes in `userData.bar` so the flares sit on it.
 * @param {import('../world/build-lots.js').ModelData} data @param {number[]} [accent]
 */
export function modelGeometry(data, accent) {
  const n = data.position.length / 3;
  const color = new Float32Array(n * 3);
  const lamp = new Float32Array(n * 3);
  const lampMask = new Uint8Array(n);
  const paint = new Float32Array(n);
  const gloss = new Float32Array(n);
  const wheel = new Uint8Array(n);
  /** @type {{ x: number, y: number, z: number, n: number }[]} */
  const barClusters = [];
  for (const grp of data.groups) {
    const mat = data.materials[grp.material];
    const name = mat.name;
    const c = name === 'paint' ? PAINT : name === 'accent' && accent ? accent : new THREE.Color(mat.color).toArray();
    const lens = name === 'lens-l' || name === 'lens-r';
    for (let i = grp.start; i < grp.start + grp.count; i++) {
      const k = lens ? 0.45 : 1;
      color[i * 3] = c[0] * k;
      color[i * 3 + 1] = c[1] * k;
      color[i * 3 + 2] = c[2] * k;
      paint[i] = name === 'paint' ? 1 : 0;
      wheel[i] = name === 'tire' || name === 'rim' ? 1 : 0;
      gloss[i] = GLOSS[name] ?? (name.startsWith('c-') ? 0.6 : 0);
      const z = data.position[i * 3 + 2];
      const head = name === 'lamp' && z > 0;
      const tail = name === 'tail' && z < 0;
      const l = head ? HEAD : tail ? TAIL : name === 'sign' ? c : null;
      if (l) lamp.set(l, i * 3);
      lampMask[i] = head ? 1 : tail ? 2 : 0;
      if (name === 'lens-l') {
        const px = data.position[i * 3];
        const py = data.position[i * 3 + 1];
        let cl = barClusters.find((b) => Math.abs(z - b.z / b.n) <= 0.22);
        if (!cl) barClusters.push((cl = { x: 0, y: 0, z: 0, n: 0 }));
        cl.x += px;
        cl.y += py;
        cl.z += z;
        cl.n++;
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(data.position, 3));
  g.setAttribute('aHub', new THREE.BufferAttribute(wheelHubs(data.position, (i) => wheel[i] === 1), 4));
  g.setAttribute('color', new THREE.BufferAttribute(color, 3));
  g.setAttribute('lamp', new THREE.BufferAttribute(lamp, 3));
  g.setAttribute('aPaint', new THREE.BufferAttribute(paint, 1));
  g.setAttribute('aGloss', new THREE.BufferAttribute(gloss, 1));
  smoothNormals(g, 38);
  g.computeBoundingSphere();
  g.userData.lampMask = lampMask;
  if (barClusters.length) {
    barClusters.sort((a, b) => b.z / b.n - a.z / a.n);
    g.userData.bars = barClusters.map((b) => [b.x / b.n, b.y / b.n, b.z / b.n]);
    g.userData.bar = g.userData.bars[0];
  }
  return g;
}

/** The police cars made of a player car's body: which one, and the height its lower half turns dark at. */
const HERO_UNITS = { 'police-int': { car: 'tsurugi', dark: 0.67 }, 'police-fast': { car: 'hayate', dark: 0 }, 'police-muscle': { car: 'rampart', dark: 0.62 } };

/** The part of a triangle above (or below) a height, as triangles. @param {number[]} t nine numbers @param {number} y @param {boolean} above */
function cut(t, y, above) {
  const pts = [[t[0], t[1], t[2]], [t[3], t[4], t[5]], [t[6], t[7], t[8]]];
  const inside = (p) => (above ? p[1] >= y : p[1] <= y);
  const poly = [];
  pts.forEach((p, i) => {
    const q = pts[(i + 1) % 3];
    if (inside(p)) poly.push(p);
    if (inside(p) !== inside(q)) {
      const k = (y - p[1]) / (q[1] - p[1]);
      poly.push([p[0] + (q[0] - p[0]) * k, y, p[2] + (q[2] - p[2]) * k]);
    }
  });
  const out = [];
  for (let i = 2; i < poly.length; i++) out.push(...poly[0], ...poly[i - 1], ...poly[i]);
  return out;
}

/**
 * A player car's body as a traffic model: moved to the middle of its length, on spoked wheels, and as a
 * police car two-tone with a light bar, or plain with lenses in its grille.
 * @param {string} carId @param {{ id: string, dark: number }} [unit]
 */
function heroKind(carId, unit) {
  const data = HERO_MODELS[HERO_BODIES[carId]];
  if (!data) return null;
  const spec = carById(carId);
  let [lo, hi] = [Infinity, -Infinity];
  for (let i = 2; i < data.position.length; i += 3) {
    lo = Math.min(lo, data.position[i]);
    hi = Math.max(hi, data.position[i]);
  }
  const mid = (lo + hi) / 2;
  const f = new Faces((hi - lo) / 2, 1.3);
  /** @type {Record<string, number>} */
  const colors = {};
  for (const g of data.groups) {
    const { name, color } = data.materials[g.material];
    colors[name] = color;
    const part = (f.parts[name] ??= []);
    for (let i = g.start * 3; i < (g.start + g.count) * 3; i += 3) part.push(data.position[i], data.position[i + 1], data.position[i + 2] - mid);
  }
  for (const z of [spec.cgToFront, spec.cgToFront - spec.wheelbase]) spokedWheel(f, spec.track / 2, z - mid, spec.wheelRadius, BODIES[carId].tireWidth, 5);
  if (unit?.dark) {
    const paint = f.parts.paint;
    f.parts.paint = [];
    f.parts.accent = [];
    for (let i = 0; i < paint.length; i += 9) {
      const t = paint.slice(i, i + 9);
      f.parts.paint.push(...cut(t, unit.dark, true));
      f.parts.accent.push(...cut(t, unit.dark, false));
    }
    lightBar(f, 1.325, -0.35 - mid, 0.52);
  } else if (unit) {
    const nose = hi - mid;
    for (const [side, key] of [[1, 'lens-l'], [-1, 'lens-r']]) {
      const lens = new Faces(1, 0);
      lens.box('l', [0.1, 0.5, nose - 0.05], [0.24, 0.56, nose + 0.015], 0.008);
      f.parts[key] = [];
      for (let i = 0; i < lens.parts.l.length; i += 9) if (Math.sign(lens.parts.l[i] + lens.parts.l[i + 3] + lens.parts.l[i + 6]) === side) f.parts[key].push(...lens.parts.l.slice(i, i + 9));
    }
  }
  return toModel(unit?.id ?? carId, f.parts, colors);
}

/**
 * The model of a kind: a player car's body for the player cars among the racers and for three police
 * units, a drawn one (`vehicles/bodies/fleet.js`) for the rest; null for a player car whose file did not come.
 * @param {import('./kinds.js').Kind} k
 * @returns {import('../world/build-lots.js').ModelData | null}
 */
export function kindModel(k) {
  const unit = HERO_UNITS[k.id];
  if (unit) return heroKind(unit.car, { id: k.id, dark: unit.dark });
  if (k.model && k.model in HERO_BODIES) return heroKind(k.model);
  return fleetBody(k.id);
}

/**
 * The geometry for a traffic kind: its model (`kindModel`), else its lofted body.
 * @param {import('./kinds.js').Kind} k
 */
export function buildKindGeometry(k) {
  const model = kindModel(k);
  if (model) return modelGeometry(model, k.accent != null ? new THREE.Color(k.accent).toArray() : undefined);
  const accent = k.accent != null ? new THREE.Color(k.accent).toArray() : undefined;
  const racer = RACER_MODEL_BY_ID.get(k.model ?? '');
  if (racer) return vehicleGeometry(racer, racer.body, { wheelSides: 10, accent });
  const spec = carById(k.model ?? '');
  return vehicleGeometry(spec, BODIES[spec.id], { wheelSides: 10, accent });
}
