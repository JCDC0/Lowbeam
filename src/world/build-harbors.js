/**
 * Draws a map's harbors (`kuroshio/harbors.js`): the bridge's cables as one-pixel lines, the container
 * port's apron and floodlight masts, the stone quay and the breakwater, merged into one mesh and one
 * line mesh.
 */

import * as THREE from 'three';
import { makeRng } from '../core/rng.js';
import { MeshBuilder } from '../render/builder.js';
import { bakeGeometry } from '../render/bake.js';
import { psxBasic, psxLambert, psxLine } from '../render/psx.js';
import { concreteTexture } from '../render/textures.js';

/** Slabs are cut into tiles this long, and the concrete repeats every `REPEAT` meters. */
const TILE = 30;
const REPEAT = 6;
/** How far under the water a slab's walls reach. */
const FOOT = -6;

/** @typedef {import('./kuroshio/harbors.js').Slab} Slab */

/** A flat top. @param {MeshBuilder} b @param {string} key @param {Slab} s @param {number} [y] */
function top(b, key, s, y = s.top) {
  for (let x = s.x0; x < s.x1 - 0.01; x += TILE) {
    for (let z = s.z0; z < s.z1 - 0.01; z += TILE) {
      const xe = Math.min(s.x1, x + TILE);
      const ze = Math.min(s.z1, z + TILE);
      b.quad(key, [x, y, ze], [xe, y, ze], [xe, y, z], [x, y, z], [0, 0, (xe - x) / REPEAT, (ze - z) / REPEAT]);
    }
  }
}

/** The four walls down into the water. @param {MeshBuilder} b @param {string} key @param {Slab} s */
function walls(b, key, s) {
  const v = (s.top - FOOT) / REPEAT;
  for (const [ax, az, bx, bz] of [[s.x0, s.z1, s.x1, s.z1], [s.x1, s.z1, s.x1, s.z0], [s.x1, s.z0, s.x0, s.z0], [s.x0, s.z0, s.x0, s.z1]]) {
    const n = Math.ceil(Math.hypot(bx - ax, bz - az) / TILE);
    for (let i = 0; i < n; i++) {
      const at = (/** @type {number} */ t, /** @type {number} */ y) => /** @type {[number, number, number]} */ ([ax + (bx - ax) * t, y, az + (bz - az) * t]);
      b.quad(key, at(i / n, FOOT), at((i + 1) / n, FOOT), at((i + 1) / n, s.top), at(i / n, s.top), [0, 0, TILE / REPEAT, v]);
    }
  }
}

/** One block of the breakwater: four blunt legs from a middle, turned any way. */
function tetrapod(b, x, y, z, r, rng) {
  const e = new THREE.Euler(rng.next() * 6.3, rng.next() * 6.3, rng.next() * 6.3);
  const legs = [[1, 1, 1], [1, -1, -1], [-1, 1, -1], [-1, -1, 1]].map((l) => new THREE.Vector3(...l).normalize().applyEuler(e));
  const pt = (/** @type {THREE.Vector3} */ v) => /** @type {[number, number, number]} */ ([x + v.x, y + v.y, z + v.z]);
  legs.forEach((leg, i) => {
    const tip = leg.clone().multiplyScalar(r);
    const others = legs.filter((_, j) => j !== i).map((o) => o.clone().multiplyScalar(-0.42 * r));
    for (let k = 0; k < 3; k++) {
      const p = others[k];
      const q = others[(k + 1) % 3];
      const n = q.clone().sub(p).cross(tip.clone().sub(p));
      if (n.dot(leg.clone().multiplyScalar(0.3 * r).sub(p).negate()) < 0) b.tri('rock', pt(p), pt(tip), pt(q));
      else b.tri('rock', pt(p), pt(q), pt(tip));
    }
  });
}

/**
 * @param {import('./kuroshio/harbors.js').Harbors} h @param {import('../render/bake.js').LightGrid} grid
 */
export function buildHarbors(h, grid) {
  const group = new THREE.Group();
  group.name = 'harbors';
  const b = new MeshBuilder();
  top(b, 'concrete', h.apron);
  walls(b, 'concrete', h.apron);
  for (const s of h.bays) top(b, 'line', s);
  for (const s of h.rails) top(b, 'steel', s);
  for (const m of h.masts) {
    b.box('steel', m.x, m.y + m.h / 2, m.z, 0.5, m.h, 0.5);
    b.box('steel', m.x, m.y + m.h, m.z, 3.4, 0.4, 0.6, { bottom: true });
    for (const dx of [-1.2, 0, 1.2]) for (const dz of [-0.45, 0.45]) b.box('flood', m.x + dx, m.y + m.h - 0.1, m.z + dz, 0.8, 0.5, 0.3, { bottom: true });
  }
  top(b, 'stone', h.quay);
  walls(b, 'stone', h.quay);
  const { quay } = h;
  b.box('concrete', quay.x1 - 0.35, quay.top + 0.1, (quay.z0 + quay.z1) / 2, 0.7, 0.2, quay.z1 - quay.z0, { uvScale: 1 / REPEAT });
  for (const w of h.curb) b.box('concrete', w.x, h.apron.top + 0.45, w.z, w.hx * 2, 0.9, w.hz * 2, { uvScale: 1 / REPEAT });
  for (const w of h.wall) b.box('stone', w.x, (w.y1 + quay.top - 1) / 2, w.z, w.hx * 2, w.y1 - quay.top + 1, w.hz * 2, { uvScale: 1 / REPEAT });
  for (const [x, y, z] of h.bollards) {
    b.cylinder('steel', x, y + 0.35, z, 0.2, 0.7, 6, 'y');
    b.box('steel', x, y + 0.72, z, 0.62, 0.16, 0.34, { bottom: true });
  }
  for (const g of h.gates) {
    b.push(g.x, 0, g.z, g.yaw);
    for (const side of [1, -1]) {
      b.box('concrete', side * g.leg, (g.foot + 4) / 2 - 1, 0, 5, 6 - g.foot, 7, { uvScale: 1 / REPEAT });
      b.box('concrete', side * g.leg, (4 + g.top) / 2, 0, 2.4, g.top - 4, 3.6, { uvScale: 1 / REPEAT });
      b.box('beacon', side * g.leg, g.top + 0.5, 0, 0.9, 1, 0.9, { bottom: true });
      b.box('flood', side * (g.leg - 1.35), g.deck + 6, 0, 0.3, 0.5, 1.6, { bottom: true });
    }
    for (const [y, tall] of [[g.deck - 3.4, 2.6], [g.deck + 19, 2.2], [g.top - 3, 3]]) b.box('concrete', 0, y, 0, g.leg * 2, tall, 2.6, { bottom: true, uvScale: 1 / REPEAT });
    b.pop();
  }
  const rng = makeRng(77);
  const line = h.breakwater;
  for (let i = 0; i + 1 < line.length; i++) {
    const [[ax, az], [bx, bz]] = [line[i], line[i + 1]];
    const len = Math.hypot(bx - ax, bz - az);
    const [nx, nz] = [(bz - az) / len, -(bx - ax) / len];
    for (let s = 0; s < len; s += 3.0) {
      for (const d of [-3.4, -1.2, 1.2, 3.4]) {
        const e = d + (rng.next() - 0.5) * 0.9;
        const y = 0.35 - Math.abs(d) * 0.28 + (rng.next() - 0.5) * 0.3;
        tetrapod(b, ax + ((bx - ax) * s) / len + nx * e, y, az + ((bz - az) * s) / len + nz * e, 2.2, rng);
      }
    }
  }
  const [tx, tz] = line[line.length - 1];
  b.box('concrete', tx, 0.2, tz, 2.6, 2.8, 2.6);
  b.box('steel', tx, 2.6, tz, 0.35, 2.2, 0.35);
  b.box('beacon', tx, 3.9, tz, 0.6, 0.6, 0.6, { bottom: true });

  /** @type {Record<string, THREE.Material>} */
  const mats = {
    concrete: psxLambert({ map: concreteTexture(), color: 0xc9c9c4, baked: true }),
    stone: psxLambert({ map: concreteTexture(), color: 0x9b968a, baked: true }),
    line: psxLambert({ color: 0x9a9468, baked: true }),
    steel: psxLambert({ color: 0x3c4046, baked: true }),
    rock: psxLambert({ color: 0x4a4d50, baked: true }),
    flood: psxBasic({ color: 0xeaf4ff, lit: true }),
    beacon: psxBasic({ color: 0xff2a18, fog: false }),
  };
  const built = b.geometry(Object.keys(mats));
  const mesh = new THREE.Mesh(bakeGeometry(built.geometry, grid, { wrap: 0.6 }), built.keys.map((k) => mats[k]));
  mesh.name = 'harbor-stone';
  group.add(mesh);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(h.cables, 3));
  const cables = new THREE.LineSegments(geo, psxLine({ color: 0x3b424c }));
  cables.name = 'bridge-cables';
  group.add(cables);
  return group;
}
