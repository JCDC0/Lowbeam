/**
 * Planting: street trees and planters on the city arterials, hedges before houses, potted plants by
 * shop doors, and grass, pampas and bamboo beside the country roads. Placed after everything else,
 * off every carriageway and clear of junctions, forecourts and what already stands. Only tree
 * trunks and planters are solid. Pure.
 */

import { leanAt } from './buildings.js';
import { makeRng } from '../core/rng.js';
import { hidesBreaker } from './breakers.js';
import { cityStyle, SEED, WATER_LEVEL } from './layout.js';
import { padDistance } from './ground.js';
import { SKIRT } from './roads.js';
import { hamletAt } from './fields.js';
import { ALPINE, snowAt } from './alpine.js';

/**
 * Standing on (x, y, z), turned by `yaw`; `s` scales it, `len` stretches a hedge along its local X.
 * @typedef {{ kind: 'zelkova' | 'ginkgo' | 'planter' | 'hedge' | 'pot' | 'tuft' | 'pampas' | 'bamboo',
 *   x: number, y: number, z: number, yaw: number, s: number, len?: number }} Plant
 */

export const TRUNK = 0.18;
export const PLANTER = { w: 2.0, d: 0.7, h: 0.9 };
/** Most street trees, planters and hedges together, and most grass tufts. */
export const MAX_STREET = 14000;
export const MAX_TUFTS = 60000;
const TREE_EVERY = 16;
const CELL = 20;

/**
 * @param {import('./ground.js').Ground} ground
 * @param {{ circles: import('./scatter.js').Circle[], boxes: import('./scatter.js').Box[],
 *   buildings: import('./scatter.js').Building[], covers?: (x: number, z: number) => boolean,
 *   signals?: import('./signals.js').Signal[] }} placed the trunks and planters are added to `circles` and `boxes`
 * @returns {Plant[]}
 */
export function placeGreenery(ground, { circles, boxes, buildings, covers = () => false, signals = [] }) {
  const rng = makeRng(SEED ^ 0x9ee7);
  /** @type {Plant[]} */
  const out = [];
  const q = { x: 0, z: 0, tx: 0, tz: 1 };
  const hit = { road: null, s: 0, d: 0, h: 0, edge: 0 };
  /** @type {Map<string, (import('./scatter.js').Circle | import('./scatter.js').Box)[]>} */
  const solids = new Map();
  const index = (/** @type {any} */ o) => {
    const r = o.r ?? Math.hypot(o.hx, o.hz);
    for (let i = Math.floor((o.x - r - 3) / CELL); i <= Math.floor((o.x + r + 3) / CELL); i++) {
      for (let j = Math.floor((o.z - r - 3) / CELL); j <= Math.floor((o.z + r + 3) / CELL); j++) {
        const k = `${i},${j}`;
        const list = solids.get(k);
        if (list) list.push(o);
        else solids.set(k, [o]);
      }
    }
  };
  circles.forEach(index);
  boxes.forEach(index);
  /** True when something solid is within `pad` meters. */
  const taken = (/** @type {number} */ x, /** @type {number} */ z, /** @type {number} */ pad) =>
    (solids.get(`${Math.floor(x / CELL)},${Math.floor(z / CELL)}`) || []).some((o) => {
      if ('r' in o) return Math.hypot(o.x - x, o.z - z) < o.r + pad;
      const c = Math.cos(o.yaw);
      const s = Math.sin(o.yaw);
      const u = (x - o.x) * c - (z - o.z) * s;
      const v = (x - o.x) * s + (z - o.z) * c;
      return Math.abs(u) < o.hx + pad && Math.abs(v) < o.hz + pad;
    });
  const nearJunction = (/** @type {number} */ x, /** @type {number} */ z, /** @type {number} */ pad) =>
    ground.junctions.some((j) => Math.abs(j.x - x) < j.r + pad && Math.abs(j.z - z) < j.r + pad && Math.hypot(j.x - x, j.z - z) < j.r + pad);
  const inGore = goreTester(ground);
  const blocksSignal = signalTester(signals);
  const onSnow = (/** @type {number} */ x, /** @type {number} */ z, /** @type {number} */ y) => {
    if (!ALPINE) return false;
    const hf = ground.hf;
    const e = 4;
    const slope = Math.hypot(hf.at(x + e, z) - hf.at(x - e, z), hf.at(x, z + e) - hf.at(x, z - e)) / (2 * e);
    return snowAt(x, z, y, slope) > 0.01;
  };
  // A car crosses the sidewalk well before a garage and after it.
  const nearPad = (/** @type {number} */ x, /** @type {number} */ z) => ground.flats.some((p) => padDistance(p, x, z) < ('lot' in p && p.lot.kind === 'garage' ? 20 : 4));
  let street = 0;
  let tufts = 0;
  let avenues = 0;

  // Street trees and planters, then the country verges.
  for (const road of ground.roads.roads) {
    const p = road.path;
    const cls = road.def.cls || 'street';
    if (cls === 'arterial' && road.walk) {
      const kind = avenues++ % 2 ? 'ginkgo' : 'zelkova';
      const inset = Math.min(1.2, road.walk - 0.4);
      for (const side of [1, -1]) {
        for (let s = 10, k = 0; s < p.length - 10; s += TREE_EVERY, k++) {
          for (const [at, what] of /** @type {const} */ ([[s, kind], [s + TREE_EVERY / 2, 'planter']])) {
            if (street >= MAX_STREET || road.liftAt(at) > 0.3 || (road.bores.length && road.boreAt(at)) || at > p.length - 10) continue;
            p.sample(at, q);
            const style = cityStyle(q.x, q.z);
            if (what === 'planter' ? style !== 'downtown' || k % 3 !== 0 : style !== 'downtown' && style !== 'midtown') continue;
            const lx = q.tz * side;
            const lz = -q.tx * side;
            const off = road.hwAt(at) + inset;
            const x = q.x + lx * off;
            const z = q.z + lz * off;
            const y = road.heightAt(at, side * off) + 0.16 + 0.012 * road.priority;
            const reach = what === 'planter' ? PLANTER.w / 2 : 0.6;
            if (nearJunction(x, z, 7) || nearPad(x, z) || taken(x, z, reach + 0.2) || (what !== 'planter' && hidesBreaker(ground, x, z))) continue;
            if (ground.roads.query(x, z, hit, 0.2) && hit.road !== road) continue;
            if (ground.roads.carriageway(x, z, what === 'planter' ? PLANTER.d / 2 + 0.2 : 0.5, road.heightAt(at))) continue;
            const yaw = Math.atan2(lx, lz);
            out.push({ kind: what, x, y, z, yaw, s: what === 'planter' ? 1 : rng.range(0.9, 1.1) });
            if (what === 'planter') out.push({ kind: 'hedge', x, y: y + 0.12, z, yaw, s: 0.78, len: PLANTER.w - 0.2 });
            street++;
            if (what === 'planter') boxes.push({ x, z, hx: PLANTER.w / 2, hz: PLANTER.d / 2, yaw, y0: y - 0.3, y1: y + PLANTER.h });
            else circles.push({ x, z, r: TRUNK, y0: y - 0.3, y1: y + 3 });
          }
        }
      }
      continue;
    }
    if (road.walk) continue;
    /** A spot `off` meters past the road's edge where something may grow, or null. */
    const verge = (/** @type {number} */ at, /** @type {number} */ side, /** @type {number} */ off, /** @type {number} */ clear) => {
      if (at < 0 || at > p.length || road.liftAt(at) > 0.3 || (road.bores.length && road.boreAt(at))) return null;
      p.sample(at, q);
      const reach = (road.hwAt(at) + off) * side;
      const x = q.x + q.tz * reach;
      const z = q.z - q.tx * reach;
      if (cityStyle(x, z) !== null || covers(x, z)) return null;
      const y = ground.at(x, z).h;
      if (y < WATER_LEVEL + 0.4 || ground.roads.carriageway(x, z, clear, y) || nearPad(x, z) || taken(x, z, clear)) return null;
      return { x, y, z };
    };
    for (const side of [1, -1]) {
      for (let s = rng.range(5, 30); s < p.length - 5; s += rng.range(20, 40)) {
        for (let i = rng.int(3, 8); i > 0 && tufts < MAX_TUFTS; i--) {
          const spot = verge(s + rng.range(-3, 3), side, rng.range(1, 3), 1.0);
          if (!spot || nearJunction(spot.x, spot.z, 2) || inGore(spot.x, spot.z) || onSnow(spot.x, spot.z, spot.y) || blocksSignal(spot.x, spot.z, spot.y)) continue;
          out.push({ kind: 'tuft', ...spot, yaw: rng.range(0, Math.PI * 2), s: rng.range(0.7, 1.3) });
          tufts++;
        }
      }
    }
    let bamboo = false;
    for (let s = rng.range(40, 120); s < p.length - 10; s += rng.range(80, 200)) {
      const side = rng.chance(0.5) ? 1 : -1;
      bamboo = !bamboo;
      for (let i = bamboo ? 1 : rng.int(3, 6); i > 0; i--) {
        const spot = verge(s + rng.range(-2, 2), side, SKIRT + rng.range(2.5, 5), 2);
        if (!spot || nearJunction(spot.x, spot.z, 5)) continue;
        const wantBamboo = bamboo && !(ALPINE && spot.y > 180);
        if (wantBamboo) {
          if (signals.length ? blocksSignal(spot.x, spot.z, spot.y) : ground.junctions.some((j) => Math.abs(j.x - spot.x) < 25 && Math.abs(j.z - spot.z) < 25 && Math.hypot(j.x - spot.x, j.z - spot.z) < 25)) continue;
        }
        out.push({ kind: wantBamboo ? 'bamboo' : 'pampas', ...spot, yaw: rng.range(0, Math.PI * 2), s: rng.range(0.8, 1.15) });
      }
    }
  }

  // The parks: hedges round three sides and beside the way in, trees and grass (0.60.0; they were boxes and cones).
  for (const b of buildings) {
    if (b.kind !== 'garden') continue;
    const [c, s] = [Math.cos(b.yaw), Math.sin(b.yaw)];
    const put = (/** @type {Plant['kind']} */ kind, /** @type {number} */ u, /** @type {number} */ v, /** @type {number} */ turn, /** @type {number} */ size, /** @type {number} */ up, /** @type {number | undefined} */ len = undefined) =>
      out.push({ kind, x: b.x + u * c + v * s, y: leanAt(b, u, v) + up, z: b.z - u * s + v * c, yaw: b.yaw + turn, s: size, ...(len ? { len } : {}) });
    const [hw, hd] = [b.w / 2, b.d / 2];
    /** A row of hedges from u0 to u1 along a side. @param {number} u0 @param {number} u1 @param {number} v @param {boolean} [across] */
    const row = (u0, u1, v, across = false) => {
      const n = Math.max(1, Math.round((u1 - u0) / 1.9));
      const len = (u1 - u0) / n;
      for (let i = 0; i < n; i++) {
        const at = u0 + len * (i + 0.5);
        put('hedge', across ? v : at, across ? at : v, across ? Math.PI / 2 : 0, 1, 0.3, len + 0.05);
      }
    };
    row(-hw + 0.05, hw - 0.05, -hd + 0.4);
    row(-hd + 0.7, hd - 0.4, -hw + 0.4, true);
    row(-hd + 0.7, hd - 0.4, hw - 0.4, true);
    (b.trees ?? []).forEach((t, i) => put((b.seed + i) % 2 ? 'ginkgo' : 'zelkova', t.u, t.v, (b.seed % 63) / 10 + i, 0.5 + t.s * 0.14, 0.34));
    for (let i = 0; i < 9; i++) {
      const [u, v] = [Math.sin(b.seed + i * 2.1) * (hw - 1.2), Math.cos(b.seed * 1.7 + i * 1.3) * (hd - 1.2)];
      put('tuft', u, v, i, 0.55 + (i % 3) * 0.15, 0.36);
    }
  }

  // Hedges before the houses and pots by the shop doors, in the building's own frame.
  for (const b of buildings) {
    if (b.kind !== 'house' && b.kind !== 'shop') continue;
    const c = Math.cos(b.yaw);
    const s = Math.sin(b.yaw);
    const at = (/** @type {number} */ u, /** @type {number} */ v) => ({ x: b.x + u * c + v * s, z: b.z - u * s + v * c });
    /** Off every road at its own height. */
    const open = (/** @type {{ x: number, z: number }} */ w, /** @type {number} */ y, /** @type {number} */ r) =>
      !ground.roads.carriageway(w.x, w.z, r, y) && !nearPad(w.x, w.z);
    if (b.kind === 'house') {
      if (b.seed % 2 || street >= MAX_STREET || (cityStyle(b.x, b.z) !== 'residential' && !hamletAt(b.x, b.z))) continue;
      const len = b.w - 2.5;
      // The gate is at one end.
      const u = (b.seed % 4 ? 1 : -1) * 1.25;
      const v = b.d / 2 + 1.2;
      const mid = at(u, v);
      const y = ground.at(mid.x, mid.z).h;
      const ends = [-len / 2, 0, len / 2].map((e) => at(u + e, v));
      if (!ends.every((w) => open(w, y, 0.4) && !taken(w.x, w.z, 0.3))) continue;
      out.push({ kind: 'hedge', x: mid.x, y, z: mid.z, yaw: b.yaw, s: 1, len });
      street++;
    } else if (b.seed % 3 === 0) {
      const side = b.seed % 2 ? 1 : -1;
      for (let i = 0; i < 2 + (b.seed % 7) % 3; i++) {
        const w = at(side * (b.w / 2 - 0.4 - i * 0.45), b.d / 2 + 0.3);
        const y = ground.at(w.x, w.z).h;
        if (open(w, y, 0.3)) out.push({ kind: 'pot', x: w.x, y, z: w.z, yaw: rng.range(0, Math.PI * 2), s: rng.range(0.7, 1.3) });
      }
    }
  }
  return out;
}

/**
 * Tests whether `(x, z)` lies within 1 m of any slip road's painted gore wedge.
 * @param {import('./ground.js').Ground} ground
 */
function goreTester(ground) {
  /** @type {{ x0: number, z0: number, x1: number, z1: number, quads: [number, number][][] }[]} */
  const gores = [];
  const N = 8;
  for (const road of ground.roads.roads) {
    const g = road.def.slip;
    const carriage = g && ground.roads.byId.get(g.carriageId);
    if (!g || !carriage) continue;
    const dir = g.kind === 'exit' ? 1 : -1;
    const far = carriage.path.sample(carriage.path.wrapS(g.nose + dir * g.gore));
    const reach = carriage.hw + road.hw + 3.5;
    const rFar = road.path.nearest(far.x + far.tz * reach, far.z - far.tx * reach).s;
    /** @type {[number, number][]} */
    const ptsC = [];
    /** @type {[number, number][]} */
    const ptsR = [];
    let x0 = Infinity;
    let x1 = -Infinity;
    let z0 = Infinity;
    let z1 = -Infinity;
    for (let k = 0; k <= N; k++) {
      const t = k / N;
      const sC = carriage.path.wrapS(g.nose + dir * t * g.gore);
      const sR = g.rampNose + (rFar - g.rampNose) * t;
      const pC = carriage.path.sample(sC);
      const pR = road.path.sample(sR);
      const hwC = carriage.hwAt(sC);
      const hwR = road.hwAt(sR);
      const c = /** @type {[number, number]} */ ([pC.x + pC.tz * hwC, pC.z - pC.tx * hwC]);
      const r = /** @type {[number, number]} */ ([pR.x - pR.tz * hwR, pR.z + pR.tx * hwR]);
      ptsC.push(c);
      ptsR.push(r);
      for (const [px, pz] of [c, r]) {
        if (px < x0) x0 = px;
        if (px > x1) x1 = px;
        if (pz < z0) z0 = pz;
        if (pz > z1) z1 = pz;
      }
    }
    /** @type {[number, number][][]} */
    const quads = [];
    for (let k = 0; k < N; k++) quads.push([ptsC[k], ptsR[k], ptsR[k + 1], ptsC[k + 1]]);
    gores.push({ x0: x0 - 1, x1: x1 + 1, z0: z0 - 1, z1: z1 + 1, quads });
  }
  const segDist = (/** @type {number} */ px, /** @type {number} */ pz, /** @type {[number, number]} */ a, /** @type {[number, number]} */ b) => {
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const l2 = dx * dx + dz * dz;
    const t = l2 > 0 ? Math.max(0, Math.min(1, ((px - a[0]) * dx + (pz - a[1]) * dz) / l2)) : 0;
    return Math.hypot(px - a[0] - dx * t, pz - a[1] - dz * t);
  };
  const inPoly = (/** @type {number} */ x, /** @type {number} */ z, /** @type {[number, number][]} */ poly) => {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [xi, zi] = poly[i];
      const [xj, zj] = poly[j];
      if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
    }
    return inside;
  };
  return (/** @type {number} */ x, /** @type {number} */ z) => {
    for (const gr of gores) {
      if (x < gr.x0 || x > gr.x1 || z < gr.z0 || z > gr.z1) continue;
      for (const q of gr.quads) {
        if (inPoly(x, z, q)) return true;
        for (let i = 0; i < 4; i++) if (segDist(x, z, q[i], q[(i + 1) % 4]) < 1.0) return true;
      }
    }
    return false;
  };
}

/**
 * Tests whether `(x, z, y)` is within 2.5 m of a signal pole or between it and the stop line.
 * @param {import('./signals.js').Signal[]} signals
 */
function signalTester(signals) {
  if (!signals.length) return () => false;
  /** @type {Map<string, import('./signals.js').Signal[]>} */
  const grid = new Map();
  const cell = 36;
  for (const s of signals) {
    const k = `${Math.floor(s.px / cell)},${Math.floor(s.pz / cell)}`;
    const list = grid.get(k);
    if (list) list.push(s);
    else grid.set(k, [s]);
  }
  return (/** @type {number} */ x, /** @type {number} */ z, /** @type {number} */ y) => {
    const cx = Math.floor(x / cell);
    const cz = Math.floor(z / cell);
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        for (const s of grid.get(`${cx + dx},${cz + dz}`) || []) {
          if (Math.abs(y - s.py) > 4) continue;
          const rx = x - s.px;
          const rz = z - s.pz;
          if (Math.hypot(rx, rz) < 2.5) return true;
          const fx = Math.sin(s.yaw);
          const fz = Math.cos(s.yaw);
          const lx = fz;
          const lz = -fx;
          const along = rx * fx + rz * fz;
          if (along < -30 || along > 0.5) continue;
          const across = rx * lx + rz * lz;
          const headAcross = (s.x - s.px) * lx + (s.z - s.pz) * lz;
          if (across >= Math.min(0, headAcross) - 0.5 && across <= Math.max(0, headAcross) + 0.5) return true;
        }
      }
    }
    return false;
  };
}
