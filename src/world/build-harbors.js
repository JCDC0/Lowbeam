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
import { buildBoats } from './boat-models.js';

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

/** @typedef {import('./kuroshio/harbors.js').RectStruct} RectStruct */

/** The four of a house's posts and the like that stand mirrored. @param {(sx: number, sz: number) => void} f */
const corners = (f) => { for (const sx of [-1, 1]) for (const sz of [-1, 1]) f(sx, sz); };

/**
 * A working house on a quay: stone foot, battened walls, a gabled tin roof with eaves, lit windows to the road, to the sea a roller door
 * under an awning.
 * @param {MeshBuilder} b @param {RectStruct} s @param {{ wall: string, frame: string, roof: string, glow: string }} look materials
 */
function hall(b, s, { wall, frame, roof, glow }) {
  const [hw, hd] = [s.w / 2, s.d / 2];
  const eave = s.h * 0.74;
  const ridge = s.h * 1.14;
  const [ox, oz] = [hw + 0.4, hd + 0.35];
  const low = eave - ((ridge - eave) * 0.35) / hd;
  b.push(s.x, s.y, s.z, s.yaw);
  b.box('stone', 0, 0.28, 0, s.w + 0.16, 0.56, s.d + 0.16, { uvScale: 1 / REPEAT });
  b.box(wall, 0, (0.56 + eave) / 2, 0, s.w, eave - 0.56, s.d);
  for (const sx of [-1, 1]) b.tri(wall, [sx * hw, eave, sx * hd], [sx * hw, eave, -sx * hd], [sx * hw, ridge - 0.06, 0]);
  corners((sx, sz) => b.box(frame, sx * hw, eave / 2, sz * hd, 0.2, eave, 0.2));
  const n = Math.round(s.w / 1.3);
  for (let i = 1; i < n; i++) b.box(frame, -hw + (s.w * i) / n, (0.56 + eave) / 2, -hd - 0.03, 0.09, eave - 0.56, 0.08);
  for (const sz of [-1, 1]) {
    b.quad(roof, [-sz * ox, low, sz * oz], [sz * ox, low, sz * oz], [sz * ox, ridge, 0], [-sz * ox, ridge, 0], [0, 0, s.w / 2, 1]);
    b.quad(frame, [sz * ox, low - 0.05, sz * oz], [-sz * ox, low - 0.05, sz * oz], [-sz * ox, ridge - 0.05, 0], [sz * ox, ridge - 0.05, 0], [0, 0, 1, 1]);
    b.box(frame, 0, low - 0.06, sz * oz, ox * 2, 0.16, 0.08, { bottom: true });
    for (let i = 0; i <= n; i++) {
      const x = -ox + 0.08 + ((ox * 2 - 0.16) * i) / n;
      b.quad('steel', [x - sz * 0.05, low + 0.05, sz * oz], [x + sz * 0.05, low + 0.05, sz * oz], [x + sz * 0.05, ridge + 0.05, 0], [x - sz * 0.05, ridge + 0.05, 0], [0, 0, 1, 1]);
    }
  }
  b.box('steel', 0, ridge + 0.02, 0, ox * 2, 0.12, 0.3, { bottom: true });
  for (let i = 0; i < 3; i++) {
    const x = (i - 1) * s.w * 0.29;
    b.box(frame, x, eave - 0.85, -hd - 0.05, 1.3, 0.86, 0.1, { bottom: true });
    b.box(i === 1 ? frame : glow, x, eave - 0.85, -hd - 0.09, 1.08, 0.64, 0.08, { bottom: true });
    b.box(frame, x, eave - 0.85, -hd - 0.13, 0.06, 0.64, 0.05, { bottom: true });
  }
  const door = -s.w * 0.16;
  b.box(frame, door, 1.4, hd + 0.05, s.w * 0.42 + 0.3, 2.8, 0.12);
  for (let i = 0; i < 7; i++) b.box('steel', door, 0.32 + i * 0.36, hd + 0.1 + (i % 2) * 0.03, s.w * 0.42, 0.33, 0.08, { bottom: true });
  b.box(glow, s.w * 0.27, 1.7, hd + 0.06, s.w * 0.2, 1.1, 0.1, { bottom: true });
  for (const sx of [-1, 1]) b.box('steel', door + sx * s.w * 0.24, 1.36, hd + 1.35, 0.1, 2.72, 0.1);
  b.quad(roof, [door - s.w * 0.28, 2.66, hd + 1.55], [door + s.w * 0.28, 2.66, hd + 1.55], [door + s.w * 0.28, 3.0, hd], [door - s.w * 0.28, 3.0, hd], [0, 0, 1, 1]);
  b.quad(frame, [door + s.w * 0.28, 2.63, hd + 1.55], [door - s.w * 0.28, 2.63, hd + 1.55], [door - s.w * 0.28, 2.97, hd], [door + s.w * 0.28, 2.97, hd], [0, 0, 1, 1]);
  b.cylinder('steel', hw * 0.55, ridge + 0.3, -hd * 0.4, 0.2, 1.1, 8, 'y');
  b.cylinder('steel', hw * 0.55, ridge + 0.92, -hd * 0.4, 0.34, 0.16, 8, 'y');
  b.cylinder('steel', hw + 0.12, eave / 2, -hd * 0.55, 0.07, eave, 6, 'y');
  b.pop();
}

/** The chute the ice slides down to the boats, and the cooler on the roof. @param {MeshBuilder} b @param {RectStruct} s */
function iceChute(b, s) {
  b.push(s.x, s.y, s.z, s.yaw);
  const [x, z0, z1] = [s.w * 0.36, s.d / 2 - 0.1, s.d / 2 + 3.1];
  const [y0, y1] = [s.h * 0.7, 1.5];
  for (const [dx, up, key] of /** @type {[number, number, string][]} */ ([[-0.32, 0.3, 'steel'], [0.32, 0.3, 'steel']])) {
    b.quad(key, [x + dx, y1, z1], [x + dx, y0, z0], [x + dx, y0 + up, z0], [x + dx, y1 + up, z1], [0, 0, 1, 1]);
    b.quad(key, [x + dx, y0, z0], [x + dx, y1, z1], [x + dx, y1 + up, z1], [x + dx, y0 + up, z0], [0, 0, 1, 1]);
  }
  b.quad('iceglow', [x - 0.32, y1 + 0.06, z1], [x + 0.32, y1 + 0.06, z1], [x + 0.32, y0 + 0.06, z0], [x - 0.32, y0 + 0.06, z0], [0, 0, 1, 1]);
  b.quad('steel', [x + 0.32, y1, z1], [x - 0.32, y1, z1], [x - 0.32, y0, z0], [x + 0.32, y0, z0], [0, 0, 1, 1]);
  for (const dx of [-0.3, 0.3]) b.box('steel', x + dx, 0.8, z1 - 0.3, 0.08, 1.6, 0.08);
  b.box('steel', -s.w * 0.24, s.h * 1.14 + 0.35, 0, 1.7, 0.8, 1.1);
  for (const dx of [-0.42, 0.42]) b.cylinder('trim', -s.w * 0.24 + dx, s.h * 1.14 + 0.8, 0, 0.34, 0.12, 10, 'y');
  b.pop();
}

/** The net loft's upper gallery, its beam and the net that hangs from it to dry. @param {MeshBuilder} b @param {RectStruct} s */
function hoist(b, s) {
  b.push(s.x, s.y, s.z, s.yaw);
  const [hd, y] = [s.d / 2, 3.3];
  b.box('timber', 0, y, hd + 0.75, s.w, 0.14, 1.5, { bottom: true });
  b.box('timber', 0, y + 1.0, hd + 1.44, s.w, 0.1, 0.08, { bottom: true });
  for (let i = 0; i <= 8; i++) b.box('timber', -s.w / 2 + 0.05 + ((s.w - 0.1) * i) / 8, y + 0.5, hd + 1.44, 0.08, 1, 0.08);
  for (const sx of [-1, 1]) b.box('trim', sx * (s.w / 2 - 0.1), y / 2, hd + 1.4, 0.18, y, 0.18);
  b.box('steel', s.w * 0.3, s.h * 0.72, hd + 0.9, 0.2, 0.24, 2.6, { bottom: true });
  for (let i = 0; i < 5; i++) b.box('netting', -s.w * 0.36 + i * s.w * 0.12, y + 0.55 - (i % 2) * 0.12, hd + 1.52, s.w * 0.1, 0.95 + (i % 3) * 0.2, 0.07, { bottom: true });
  b.pop();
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

/** @param {MeshBuilder} b @param {import('./kuroshio/harbors.js').PortData} p */
function buildPortGeometry(b, p, rng) {
  const [a0, b0, b1, a1] = p.quay;
  const topY = p.top;
  const flip = p.vz * p.ux - p.vx * p.uz < 0;
  const nU = Math.max(1, Math.ceil(p.len / TILE));
  for (let i = 0; i < nU; i++) {
    const t0 = i / nU;
    const t1 = (i + 1) / nU;
    const p00 = /** @type {[number, number, number]} */ ([a0[0] + (b0[0] - a0[0]) * t0, topY, a0[1] + (b0[1] - a0[1]) * t0]);
    const p10 = /** @type {[number, number, number]} */ ([a0[0] + (b0[0] - a0[0]) * t1, topY, a0[1] + (b0[1] - a0[1]) * t1]);
    const p11 = /** @type {[number, number, number]} */ ([a1[0] + (b1[0] - a1[0]) * t1, topY, a1[1] + (b1[1] - a1[1]) * t1]);
    const p01 = /** @type {[number, number, number]} */ ([a1[0] + (b1[0] - a1[0]) * t0, topY, a1[1] + (b1[1] - a1[1]) * t0]);
    const uvTop = /** @type {[number, number, number, number]} */ ([0, 0, (p.len / nU) / REPEAT, p.depth / REPEAT]);
    const uvWall = /** @type {[number, number, number, number]} */ ([0, 0, (p.len / nU) / REPEAT, (topY - FOOT) / REPEAT]);
    if (flip) {
      b.quad('stone', p00, p10, p11, p01, uvTop);
      b.quad('stone', [p11[0], FOOT, p11[2]], [p01[0], FOOT, p01[2]], p01, p11, uvWall);
      b.quad('stone', [p00[0], FOOT, p00[2]], [p10[0], FOOT, p10[2]], p10, p00, uvWall);
    } else {
      b.quad('stone', p00, p01, p11, p10, uvTop);
      b.quad('stone', [p01[0], FOOT, p01[2]], [p11[0], FOOT, p11[2]], p11, p01, uvWall);
      b.quad('stone', [p10[0], FOOT, p10[2]], [p00[0], FOOT, p00[2]], p00, p10, uvWall);
    }
  }
  const uvEnd = /** @type {[number, number, number, number]} */ ([0, 0, p.depth / REPEAT, (topY - FOOT) / REPEAT]);
  if (flip) {
    b.quad('stone', [a1[0], FOOT, a1[2]], [a0[0], FOOT, a0[2]], [a0[0], topY, a0[2]], [a1[0], topY, a1[2]], uvEnd);
    b.quad('stone', [b0[0], FOOT, b0[2]], [b1[0], FOOT, b1[2]], [b1[0], topY, b1[2]], [b0[0], topY, b0[2]], uvEnd);
  } else {
    b.quad('stone', [a0[0], FOOT, a0[2]], [a1[0], FOOT, a1[2]], [a1[0], topY, a1[2]], [a0[0], topY, a0[2]], uvEnd);
    b.quad('stone', [b1[0], FOOT, b1[2]], [b0[0], FOOT, b0[2]], [b0[0], topY, b0[2]], [b1[0], topY, b1[2]], uvEnd);
  }

  if (p.curb) {
    const cx = (p.curb.x0 + p.curb.x1) * 0.5;
    const cz = (p.curb.z0 + p.curb.z1) * 0.5;
    b.push(cx - p.vx * 0.35, 0, cz - p.vz * 0.35, Math.atan2(p.vx, p.vz));
    b.box('concrete', 0, topY + 0.125, 0, p.len, 0.25, 0.65, { bottom: true, uvScale: 1 / REPEAT });
    b.pop();
  }
  for (const w of p.endWalls) {
    b.push(w.x, 0, w.z, w.yaw);
    b.box('stone', 0, (w.y1 + topY - 1) / 2, 0, w.hx * 2, w.y1 - topY + 1, w.hz * 2, { uvScale: 1 / REPEAT });
    b.pop();
  }
  for (const [x, y, z] of p.bollardPositions) {
    b.cylinder('steel', x, y + 0.35, z, 0.2, 0.7, 6, 'y');
    b.box('steel', x, y + 0.72, z, 0.62, 0.16, 0.34, { bottom: true });
  }
  for (const lp of p.lamps) {
    b.push(lp.x, lp.y, lp.z, lp.yaw);
    b.cylinder('steel', 0, lp.h * 0.5, 0, 0.1, lp.h, 6, 'y');
    b.box('steel', 0, lp.h, 0.65, 0.18, 0.14, 1.4, { bottom: true });
    b.box(lp.lit ? 'warm' : 'darklamp', 0, lp.h - 0.1, 1.25, 0.48, 0.16, 0.62, { bottom: true });
    b.pop();
  }
  if (p.slip) {
    const sl = p.slip;
    b.push(sl.x, 0, sl.z, sl.yaw);
    const hw = sl.w * 0.5;
    b.quad('concrete', [-hw, sl.top, 0], [-hw, sl.bottom, sl.len], [hw, sl.bottom, sl.len], [hw, sl.top, 0], [0, 0, sl.w / REPEAT, sl.len / REPEAT]);
    for (const s of [-1, 1]) {
      b.quad('stone', [s * hw, sl.top + 0.25, 0], [s * hw, sl.bottom + 0.25, sl.len], [s * hw, sl.bottom - 1.5, sl.len], [s * hw, sl.top - 1.5, 0], [0, 0, sl.len / REPEAT, 1]);
    }
    b.pop();
  }
  if (p.iceHouse) {
    hall(b, p.iceHouse, { wall: 'plaster', frame: 'trim', roof: 'tin', glow: 'iceglow' });
    iceChute(b, p.iceHouse);
  }
  if (p.shed) hall(b, p.shed, { wall: 'timber', frame: 'wood', roof: 'rust', glow: 'warm' });
  if (p.netLoft) {
    hall(b, p.netLoft, { wall: 'timber', frame: 'wood', roof: 'tin', glow: 'warm' });
    hoist(b, p.netLoft);
  }
  for (const nr of p.netRacks) {
    b.push(nr.x, nr.y, nr.z, nr.yaw);
    for (const sx of [-nr.w * 0.44, nr.w * 0.44]) b.box('timber', sx, nr.h * 0.5, 0, 0.18, nr.h, 0.18, { bottom: true });
    b.box('timber', 0, nr.h - 0.08, 0, nr.w, 0.14, 0.16, { bottom: true });
    b.box('netting', 0, nr.h * 0.52, 0, nr.w * 0.84, nr.h * 0.72, 0.24, { bottom: true });
    b.pop();
  }
  for (const sr of p.seaweedRacks) {
    b.push(sr.x, sr.y, sr.z, sr.yaw);
    for (const sx of [-sr.w * 0.44, sr.w * 0.44]) b.box('timber', sx, sr.h * 0.5, 0, 0.14, sr.h, 0.14, { bottom: true });
    b.box('timber', 0, sr.h - 0.1, 0, sr.w, 0.1, 0.12, { bottom: true });
    for (let k = -1.6; k <= 1.65; k += 0.65) b.box('kelp', k, sr.h * 0.48, 0, 0.44, sr.h * 0.68, 0.08, { bottom: true });
    b.pop();
  }
  for (const cs of p.crateStacks) {
    b.push(cs.x, cs.y, cs.z, cs.yaw);
    b.box('wood', -0.55, 0.35, 0, 1.0, 0.7, 0.9, { bottom: true });
    b.box('wood', 0.55, 0.35, 0, 1.0, 0.7, 0.9, { bottom: true });
    b.box('wood', 0, 0.95, 0.05, 1.05, 0.55, 0.85, { bottom: true });
    b.pop();
  }
  for (const bw of p.breakwaters) {
    const line = bw.points;
    for (let i = 0; i + 1 < line.length; i++) {
      const [[ax, az], [bx, bz]] = [line[i], line[i + 1]];
      const seg = Math.hypot(bx - ax, bz - az);
      const [nx, nz] = [(bz - az) / seg, -(bx - ax) / seg];
      for (let s = 0; s < seg; s += 3.2) {
        for (const d of [-2.8, -0.9, 1.0, 2.8]) {
          const e = d + (rng.next() - 0.5) * 0.8;
          const y = 0.35 - Math.abs(d) * 0.28 + (rng.next() - 0.5) * 0.25;
          tetrapod(b, ax + ((bx - ax) * s) / seg + nx * e, y, az + ((bz - az) * s) / seg + nz * e, 2.0, rng);
        }
      }
    }
    const lt = bw.light;
    b.box('concrete', lt.x, 0.2, lt.z, 2.4, 2.8, 2.4);
    b.box('steel', lt.x, 2.6, lt.z, 0.32, 2.2, 0.32);
    b.box(lt.color === 'green' ? 'greenbeacon' : 'beacon', lt.x, 3.9, lt.z, 0.58, 0.58, 0.58, { bottom: true });
  }
}

/**
 * @param {import('./kuroshio/harbors.js').Harbors} h @param {import('../render/bake.js').LightGrid} grid
 * @param {{ uTime?: { value: number }, uStorm?: { value: number } } | null} [oceanUniforms]
 */
export function buildHarbors(h, grid, oceanUniforms = null) {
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

  for (const p of h.ports || []) {
    if (!p.legacy) buildPortGeometry(b, p, rng);
  }

  /** @type {Record<string, THREE.Material>} */
  const mats = {
    concrete: psxLambert({ map: concreteTexture(), color: 0xc9c9c4, baked: true }),
    stone: psxLambert({ map: concreteTexture(), color: 0x9b968a, baked: true }),
    line: psxLambert({ color: 0x9a9468, baked: true }),
    steel: psxLambert({ color: 0x3c4046, baked: true }),
    rock: psxLambert({ color: 0x4a4d50, baked: true }),
    timber: psxLambert({ color: 0x5c4632, baked: true }),
    wood: psxLambert({ color: 0x8a6842, baked: true }),
    tin: psxLambert({ color: 0x5a6268, baked: true }),
    rust: psxLambert({ color: 0x8c4a34, baked: true }),
    plaster: psxLambert({ map: concreteTexture(), color: 0xe2dccb, baked: true }),
    trim: psxLambert({ color: 0x2c6096, baked: true }),
    netting: psxLambert({ color: 0x284038, baked: true }),
    kelp: psxLambert({ color: 0x22381c, baked: true }),
    darklamp: psxLambert({ color: 0x2e3238, baked: true }),
    warm: psxBasic({ color: 0xffd284, lit: true }),
    iceglow: psxBasic({ color: 0xbce6ff, lit: true }),
    flood: psxBasic({ color: 0xeaf4ff, lit: true }),
    beacon: psxBasic({ color: 0xff2a18, fog: false }),
    greenbeacon: psxBasic({ color: 0x22ff6a, fog: false }),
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

  if (h.boats?.length) {
    const builtBoats = buildBoats(h.boats, oceanUniforms);
    group.userData.boats = builtBoats.group;
    group.userData.boatTriangles = builtBoats.triangles;
    group.userData.boatDraws = builtBoats.draws;
  }
  return group;
}
