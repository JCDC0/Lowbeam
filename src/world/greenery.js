/**
 * Planting: street trees and planters on the city arterials, hedges before houses, potted plants by
 * shop doors, and grass, pampas and bamboo beside the country roads. Placed after everything else,
 * off every carriageway and clear of junctions, forecourts and what already stands. Only tree
 * trunks and planters are solid. Pure.
 */

import { makeRng } from '../core/rng.js';
import { hidesBreaker } from './breakers.js';
import { cityStyle, SEED, WATER_LEVEL } from './layout.js';
import { padDistance } from './ground.js';
import { SKIRT } from './roads.js';
import { hamletAt } from './fields.js';
import { ALPINE } from './alpine.js';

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
 *   buildings: import('./scatter.js').Building[], covers?: (x: number, z: number) => boolean }} placed the trunks and planters are added to `circles` and `boxes`
 * @returns {Plant[]}
 */
export function placeGreenery(ground, { circles, boxes, buildings, covers = () => false }) {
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
            if (street >= MAX_STREET || road.liftAt(at) > 0.3 || at > p.length - 10) continue;
            p.sample(at, q);
            const style = cityStyle(q.x, q.z);
            if (what === 'planter' ? style !== 'downtown' || k % 3 !== 0 : style !== 'downtown' && style !== 'midtown') continue;
            const lx = q.tz * side;
            const lz = -q.tx * side;
            const off = road.hwAt(at) + inset;
            const x = q.x + lx * off;
            const z = q.z + lz * off;
            const y = road.heightAt(at) + 0.16 + 0.012 * road.priority;
            const reach = what === 'planter' ? PLANTER.w / 2 : 0.6;
            if (nearJunction(x, z, 7) || nearPad(x, z) || taken(x, z, reach + 0.2) || (what !== 'planter' && hidesBreaker(ground, x, z))) continue;
            if (ground.roads.query(x, z, hit, 0.2) && hit.road !== road) continue;
            if (ground.roads.carriageway(x, z, what === 'planter' ? PLANTER.d / 2 + 0.2 : 0.5, road.heightAt(at))) continue;
            const yaw = Math.atan2(lx, lz);
            out.push({ kind: what, x, y, z, yaw, s: what === 'planter' ? 1 : rng.range(0.9, 1.1) });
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
      if (at < 0 || at > p.length || road.liftAt(at) > 0.3) return null;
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
          const spot = verge(s + rng.range(-3, 3), side, rng.range(1, 3), 0.6);
          if (!spot || nearJunction(spot.x, spot.z, 2)) continue;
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
        if (spot && !nearJunction(spot.x, spot.z, 5)) out.push({ kind: bamboo && !(ALPINE && spot.y > 180) ? 'bamboo' : 'pampas', ...spot, yaw: rng.range(0, Math.PI * 2), s: rng.range(0.8, 1.15) });
      }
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
