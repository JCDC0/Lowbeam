/**
 * What stands between a house and its street in a Japanese town: a paved strip with a drain, a block wall, a fence or a hedge with a gate, a carport and
 * its small car, bicycles, pots, washing. Placed after everything else that is solid and clear of it, of every road and sidewalk, and of the next
 * plot. Pure: `build-homes.js` draws it.
 */

import { makeRng } from '../core/rng.js';
import { padDistance } from './ground.js';
import { inRunIn } from './lots.js';
import { homeShape, isHanamachiHome, isHanbitHome, isHome, isTalaHome, isTangHome } from './homes.js';
import { ALPINE } from './alpine.js';

/** @typedef {import('./scatter.js').Building} Building */
/** @typedef {{ kind: 'gravel' | 'concrete' | 'lawn' | 'soil', x0: number, x1: number, z0: number, z1: number, nx: number, nz: number, y: number[], over?: boolean }} Paving the ground's height over the house's floor at a grid of points, row by row from z0 */
/**
 * In the house's own frame. `y` is the ground there over the house's floor, `turn` its turn from the house's yaw.
 * @typedef {{ t: 'wall', style: string, u0: number, v0: number, u1: number, v1: number, y0: number, y1: number, h: number, gate?: boolean }} PlotWall
 * @typedef {{ t: 'bike' | 'pot' | 'post' | 'port' | 'wash' | 'shelter' | 'bins' | 'bench' | 'step' | 'rows', u: number, v: number, y: number, turn?: number, w?: number, d?: number, n?: number }} PlotThing
 * @typedef {{ x: number, y: number, z: number, yaw: number, pitch: number, roll: number }} PlotCar
 * @typedef {{ depth: number, paving: Paving[], walls: PlotWall[], things: PlotThing[], cars: PlotCar[] }} Plot
 */

/** How deep a plot is at the most: the strip before every house, the garden of one that stands back from its street, behind it and beside it; and how near to a sidewalk's outer edge it comes, meters. */
export const PLOT = { front: 3.5, garden: 22, back: 8, side: 9, walk: 0.55 };
/** Between houses that stand close the ground belongs to both; a yard at the side begins where there is more, and leaves the next house this much. */
const CLOSE = 0.6;
const APART = 0.9;
const CELL = 10;
const STEP = 0.3;
/** The same for the yards. */
const STRIDE = 0.6;
/** The room a small car needs from the back wall of its place to the street line. */
const CAR_LENGTH = 4.0;

/** Walls and fences: height and thickness. @type {Record<string, [number, number]>} */
export const WALLS = { block: [1.35, 0.16], plaster: [1.55, 0.24], alu: [1.2, 0.14], low: [0.65, 0.2], hedge: [1.1, 0.5] };

/**
 * @param {import('./ground.js').Ground} ground @param {Building[]} buildings each house among them gets its `plot`
 * @param {{ circles: import('./scatter.js').Circle[], boxes: import('./scatter.js').Box[], covers?: (x: number, z: number) => boolean }} solid what stands already; walls, posts and bicycles are added
 * @returns {import('./greenery.js').Plant[]} the garden trees and the grass
 */
export function placePlots(ground, buildings, { circles, boxes, covers = () => false }) {
  /** @type {import('./greenery.js').Plant[]} */
  const plants = [];
  /** @type {Map<number, any[]>} */
  const cells = new Map();
  const key = (/** @type {number} */ i, /** @type {number} */ j) => i * 50021 + j;
  const index = (/** @type {any} */ o) => {
    const r = (o.r ?? Math.hypot(o.hx, o.hz)) + 1;
    for (let i = Math.floor((o.x - r) / CELL); i <= Math.floor((o.x + r) / CELL); i++) {
      for (let j = Math.floor((o.z - r) / CELL); j <= Math.floor((o.z + r) / CELL); j++) {
        const list = cells.get(key(i, j));
        if (list) list.push(o);
        else cells.set(key(i, j), [o]);
      }
    }
  };
  circles.forEach(index);
  boxes.forEach(index);
  // The strip before each front is that house's: no yard of another may take it.
  for (const b of buildings) if (isHome(b)) index({ x: b.x + Math.sin(b.yaw) * (b.d / 2 + PLOT.front / 2), z: b.z + Math.cos(b.yaw) * (b.d / 2 + PLOT.front / 2), hx: b.w / 2, hz: PLOT.front / 2, yaw: b.yaw, owner: b });
  /** What stands within `pad` of a point at height `y`; with `mine` the strips before the other houses count too. @param {number} x @param {number} z @param {number} y @param {number} pad @param {Building} [mine] */
  const at = (x, z, y, pad, mine) => (cells.get(key(Math.floor(x / CELL), Math.floor(z / CELL))) ?? []).find((o) => {
    if (o.owner && (!mine || o.owner === mine)) return false;
    if (o.y0 > y + 2.4 || o.y1 < y) return false;
    const dx = x - o.x;
    const dz = z - o.z;
    if (o.r !== undefined) return dx * dx + dz * dz < (o.r + pad) ** 2;
    const c = Math.cos(o.yaw);
    const s = Math.sin(o.yaw);
    return Math.abs(dx * c - dz * s) < o.hx + pad && Math.abs(dx * s + dz * c) < o.hz + pad;
  });
  const hit = /** @type {any} */ ({ road: null, s: 0, d: 0, h: 0, edge: 0 });

  const ramps = ground.roads.roads.filter((r) => r.def.cls === 'ramp' || r.def.cls === 'arterial').flatMap((r) => [0, r.path.length].map((s) => ({ ...r.path.sample(s) })));
  for (const b of buildings) {
    if (!isHome(b) || isTalaHome(b) || isTangHome(b) || isHanamachiHome(b)) continue;
    const rng = makeRng(b.seed ^ 0x9107);
    const shape = homeShape(b);
    const [c, s] = [Math.cos(b.yaw), Math.sin(b.yaw)];
    const [hw, hd] = [b.w / 2, b.d / 2];
    const world = (/** @type {number} */ u, /** @type {number} */ v) => /** @type {[number, number]} */ ([b.x + u * c + v * s, b.z - u * s + v * c]);
    const land = (/** @type {number} */ u, /** @type {number} */ v) => {
      const [x, z] = world(u, v);
      return Math.max(ground.hf.at(x, z), ground.at(x, z).h) - b.y;
    };
    if (isHanbitHome(b)) {
      if (shape.bay) {
        const m = shape.m;
        const u0 = Math.min(m * shape.bay.x0, m * shape.bay.x1);
        const u1 = Math.max(m * shape.bay.x0, m * shape.bay.x1);
        const mid = (u0 + u1) / 2;
        const room = hd - shape.bay.z;
        const [y0, y1] = [land(mid, shape.bay.z + 0.4), land(mid, hd - 0.4)];
        if (u1 - u0 >= 2.2 && room > CAR_LENGTH && Math.max(y0, y1) < 0.95 && rng.chance(0.55)) {
          const v = shape.bay.z + 0.35 + 1.85;
          const [x, z] = world(mid, v);
          const e = 1.2;
          b.plot = {
            depth: 0,
            paving: [],
            walls: [],
            things: [],
            cars: [{ x, y: b.y + land(mid, v) + 0.03, z, yaw: b.yaw, pitch: Math.atan((land(mid, v + e) - land(mid, v - e)) / (2 * e)), roll: Math.atan((land(mid + 0.7, v) - land(mid - 0.7, v)) / 1.4) }],
          };
        }
      }
      continue;
    }
    const level = land(0, hd + 0.4);
    const pads = ground.flats.filter((p) => Math.hypot(p.cx - b.x, p.cz - b.z) < p.hw + p.hd + b.w + b.d + PLOT.garden);
    const lots = ground.lots.filter((p) => Math.hypot(p.cx - b.x, p.cz - b.z) < p.hw + p.hd + b.w + b.d + PLOT.garden + 30);
    // Into a ramp or the end of a main road and out of it a car swings wider than the asphalt's edge.
    const swing = ramps.filter((q) => Math.hypot(q.x - b.x, q.z - b.z) < 90);
    /** Whether the plot may lie there: 2 yes, 1 yes but a post stands there, 0 no. @param {number} u @param {number} v @param {boolean} [yard] */
    const free = (u, v, yard = false) => {
      const [x, z] = world(u, v);
      const y = ground.hf.at(x, z) - b.y;
      if (Math.abs(y - level) > (yard ? 2.4 : 1)) return 0;
      const o = at(x, z, b.y + y, 0.12, yard ? b : undefined);
      if ((o && !(o.r < 0.3)) || covers(x, z)) return 0;
      // The second question also sees the decks and ramps that have left the ground.
      if (ground.roads.influence(x, z, 2, hit) && hit.edge < PLOT.walk) return 0;
      if (ground.roads.carriageway(x, z, swing.some((q) => Math.hypot(q.x - x, q.z - z) < 45) ? 3 : 0.9, b.y + y)) return 0;
      if (pads.some((p) => padDistance(p, x, z) < 1) || lots.some((p) => inRunIn(p, x, z))) return 0;
      return o ? 1 : 2;
    };

    const n = Math.ceil(b.w / 1.2);
    const cols = Array.from({ length: n + 1 }, (_, i) => {
      const u = -hw + 0.05 + ((b.w - 0.1) * i) / n;
      let v = 0;
      while (v + STEP <= PLOT.front && free(u, hd + v + STEP)) v += STEP;
      if (v + STEP > PLOT.front) while (v + STRIDE <= PLOT.garden && free(u, hd + v + STRIDE, true)) v += STRIDE;
      return v;
    });
    const depth = [...cols].sort((p, q) => p - q)[Math.floor(cols.length * 0.2)];
    // The run of the front that is open to the whole depth, the longest one.
    let [i0, i1] = [0, -1];
    for (let i = 0, from = 0; i <= n + 1; i++) {
      if (i <= n && cols[i] >= depth - 1e-6) continue;
      if (i - 1 - from > i1 - i0) [i0, i1] = [from, i - 1];
      from = i + 1;
    }
    if (depth < 0.6 || i1 - i0 < 1) continue;
    const [u0, u1] = [-hw + (b.w * i0) / n, -hw + (b.w * i1) / n];
    const flank = [-1, 1].map((side) => {
      let r = 0;
      const open = (/** @type {number} */ d) => [-hd + 0.2, -hd * 0.4, hd * 0.3, hd, hd + depth - 0.2].every((v) => free(side * (hw + d), v, true));
      while (r + STEP <= CLOSE + 1e-6 && open(r + STEP)) r += STEP;
      if (r < CLOSE - 0.05 || i0 !== 0 || i1 !== n) return r;
      // Asked `APART` ahead: what lies nearer was asked before.
      if (!open(r + STRIDE) || !open(r + APART)) return r;
      let far = r;
      while (far + STRIDE <= PLOT.side && open(far + STRIDE + APART)) far += STRIDE;
      return far > 1.4 ? far : r;
    });
    let back = 0;
    const behind = (/** @type {number} */ d) => [-hw + 0.1, 0, hw - 0.1].every((u) => free(u, -hd - d, true) === 2);
    while (back + STEP <= CLOSE + 1e-6 && behind(back + STEP)) back += STEP;
    if (back >= CLOSE - 0.05 && behind(back + STRIDE) && behind(back + APART)) while (back + STRIDE <= PLOT.back && behind(back + STRIDE + APART)) back += STRIDE;
    // What was felt out along a few lines may still have a street, a post or the next house across a corner: it draws back until its whole rim is free.
    const rim = (/** @type {number} */ side) => {
      const u = side * (hw + flank[side < 0 ? 0 : 1]);
      for (let v = -hd - back; v <= hd; v += 0.9) if (!free(u, v, true)) return false;
      return free(u, -hd - back, true) > 0;
    };
    for (const [i, side] of [[0, -1], [1, 1]]) {
      while (flank[i] > CLOSE && !rim(side)) {
        if (back > CLOSE) back = Math.max(0, back - 2 * STEP);
        else flank[i] = flank[i] - 2 * STEP < 1.4 ? CLOSE : flank[i] - 2 * STEP;
      }
    }
    for (let u = -hw - flank[0]; back > 0 && u <= hw + flank[1]; u += 0.9) {
      while (back > 0 && !free(u, -hd - back, true)) back = Math.max(0, back - STEP);
    }

    /** @type {Plot} */
    const plot = { depth, paving: [], walls: [], things: [], cars: [] };
    b.plot = plot;
    const flats = b.kind === 'walkup' || shape.kind === 'apartment';
    const front = rng.chance(b.kind === 'house' ? 0.55 : 0.25) ? 'gravel' : 'concrete';
    // Nothing green up where the snow lies.
    const yard = ALPINE && b.y > 180 ? 'gravel' : flats ? rng.pick(['concrete', 'gravel', 'lawn']) : rng.pick(['lawn', 'lawn', 'gravel', 'soil']);
    const pave = (/** @type {any} */ kind, /** @type {number} */ x0, /** @type {number} */ x1, /** @type {number} */ z0, /** @type {number} */ z1) => {
      if (x1 - x0 < 0.25 || z1 - z0 < 0.25) return;
      const [nx, nz] = [Math.max(1, Math.ceil((x1 - x0) / 3)), Math.max(1, Math.ceil((z1 - z0) / 3))];
      const y = [];
      for (let k = 0; k <= nz; k++) for (let i = 0; i <= nx; i++) y.push(land(x0 + ((x1 - x0) * i) / nx, z0 + ((z1 - z0) * k) / nz));
      plot.paving.push({ kind, x0, x1, z0, z1, nx, nz, y });
    };
    const inner = Math.min(...Object.values(shape.vols).filter((v) => v.y0 < 1).map((v) => v.z1));
    const [left, right] = [i0 === 0 ? -hw - flank[0] : u0, i1 === n ? hw + flank[1] : u1];
    const foot = Math.min(inner, shape.bay?.z ?? hd) - 0.1;
    const deep = depth > PLOT.front + 0.5;
    pave(deep ? yard : front, left, right, deep ? hd + 1.2 : foot, hd + depth);
    if (deep) pave(front, left, right, foot, hd + 1.2);
    pave(flank[0] > CLOSE ? yard : 'gravel', -hw - flank[0], -hw, -hd, hd - 0.1);
    pave(flank[1] > CLOSE ? yard : 'gravel', hw, hw + flank[1], -hd, hd - 0.1);
    pave(back > 1.2 ? yard : 'gravel', -hw - flank[0], hw + flank[1], -hd - back, -hd);

    const box = (/** @type {number} */ u, /** @type {number} */ v, /** @type {number} */ hx, /** @type {number} */ hz, /** @type {number} */ y0, /** @type {number} */ y1) => {
      const [x, z] = world(u, v);
      const o = { x, z, hx, hz, yaw: b.yaw, y0: b.y + y0, y1: b.y + y1 };
      boxes.push(o);
      index(o);
    };
    const clear = (/** @type {number} */ u, /** @type {number} */ v, /** @type {number} */ pad) => {
      const [x, z] = world(u, v);
      return !at(x, z, b.y + land(u, v), pad);
    };
    const thing = (/** @type {PlotThing['t']} */ t, /** @type {number} */ u, /** @type {number} */ v, more = {}) => plot.things.push({ t, u, v, y: land(u, v), ...more });
    /**
     * A straight run of wall, cut into pieces that step with the ground, and one box for all of it.
     * @param {string} style @param {number} ua @param {number} va @param {number} ub @param {number} vb
     */
    const wall = (style, ua, va, ub, vb) => {
      const len = Math.hypot(ub - ua, vb - va);
      if (len < 0.45) return;
      const [h, thick] = WALLS[style];
      const steps = Math.max(1, Math.round(len / 2.4));
      const fall = Array.from({ length: steps + 1 }, (_, i) => land(ua + ((ub - ua) * i) / steps, va + ((vb - va) * i) / steps));
      const pieces = Math.max(...fall) - Math.min(...fall) > 0.12 ? steps : 1;
      let [lo, hi] = [Infinity, -Infinity];
      for (let i = 0; i < pieces; i++) {
        const [p, q] = [i / pieces, (i + 1) / pieces];
        const w = /** @type {PlotWall} */ ({ t: 'wall', style, u0: ua + (ub - ua) * p, v0: va + (vb - va) * p, u1: ua + (ub - ua) * q, v1: va + (vb - va) * q, y0: 0, y1: 0, h });
        [w.y0, w.y1] = [land(w.u0, w.v0), land(w.u1, w.v1)];
        lo = Math.min(lo, w.y0, w.y1);
        hi = Math.max(hi, w.y0, w.y1);
        plot.walls.push(w);
      }
      const along = va === vb;
      box((ua + ub) / 2, (va + vb) / 2, along ? len / 2 : thick / 2, along ? thick / 2 : len / 2, lo - 0.3, hi + h);
    };

    const m = shape.m;
    const door = m * shape.door.x;
    const bay = shape.bay && { u0: Math.min(m * shape.bay.x0, m * shape.bay.x1), u1: Math.max(m * shape.bay.x0, m * shape.bay.x1), z: shape.bay.z };
    const line = hd + depth - 0.12;
    const style = b.kind === 'machiya' ? 'none'
      : flats ? rng.pick(['low', 'hedge', 'block', 'hedge'])
      : shape.design === 'irimoya' || shape.design === 'salt' ? rng.pick(['plaster', 'hedge', 'block'])
      : b.kind === 'townhouse' ? rng.pick(['none', 'alu', 'low'])
      : rng.pick(['block', 'block', 'hedge', 'alu', 'low', 'none']);

    if (deep) {
      // Through a garden lead a path to the door and a lane to the car's place.
      for (const [p, q] of [[door - 0.6, door + 0.6], ...(bay ? [[bay.u0 + 0.1, bay.u1 - 0.1]] : [])]) {
        pave('concrete', Math.max(p, left), Math.min(q, right), hd + 1.2, hd + depth);
        plot.paving[plot.paving.length - 1].over = true;
      }
    }

    // Open to the street: the gate before the door, the car's way in, and wherever a post of the street stands.
    /** @type {[number, number][]} */
    const gaps = [[door - (flats ? 1.3 : 0.7), door + (flats ? 1.3 : 0.7)]];
    if (bay) gaps.push([bay.u0 - 0.1, bay.u1 + 0.1]);
    // The bicycles stand on the side the door is not on.
    const rack = -Math.sign(door || m) * (hw - 3.4);
    const racked = flats && b.w > 11 && Math.abs(rack - door) > 3.1;
    if (racked) gaps.push([rack - 1.6, rack + 1.6]);
    for (let u = u0; u <= u1; u += 0.3) if (!clear(u, line, 0.3)) gaps.push([u - 0.3, u + 0.3]);
    gaps.sort((p, q) => p[0] - q[0]);
    if (style !== 'none' && depth >= 1.2) {
      const [a, z] = [i0 === 0 ? -hw - Math.max(0, flank[0] - 0.15) : u0, i1 === n ? hw + Math.max(0, flank[1] - 0.15) : u1];
      let from = a;
      for (const [p, q] of [...gaps, /** @type {[number, number]} */ ([z, z])]) {
        if (Math.min(p, z) - from > 0.5) wall(style, from, line, Math.min(p, z), line);
        from = Math.max(from, q);
      }
      // Back to the house along both flanks, unless the neighbor's wall stands there.
      for (const u of [a, z]) {
        const v0 = Math.abs(u) > hw + CLOSE ? -hd - back + 0.2 : hd - 0.6;
        if (depth > 1.5 && [0.3, 0.6, 0.9].every((k) => clear(u, v0 + (line - v0) * k - 0.2, 0.12)) && Math.abs(u) >= hw) wall(style === 'hedge' && v0 < 0 ? 'block' : style, u, v0, u, line - 0.1);
      }
    }
    if (!flats && back >= 1.2) wall('block', -hw - flank[0] + 0.1, -hd - back + 0.15, hw + flank[1] - 0.1, -hd - back + 0.15);

    const beside = Math.abs(door) < hw - 1.6 || !bay ? Math.sign(door || 1) : -Math.sign(bay.u0);
    if (!flats && b.kind !== 'machiya' && depth >= 1.2) {
      const u = door + (door > 0 ? -1 : 1) * 0.95;
      if (clear(u, line, 0.05) || style !== 'none') thing('post', u, line, { n: style === 'none' ? 1 : 0 });
      const steps = Math.floor((line - shape.door.z - 0.4) / 0.7);
      for (let i = 0; i < Math.min(5, steps); i++) thing('step', door + Math.sin(i * 2.4) * 0.08, shape.door.z + 0.55 + i * 0.7);
    }

    if (bay) {
      const room = hd + Math.min(depth, PLOT.front) - bay.z;
      const mid = (bay.u0 + bay.u1) / 2;
      const sheltered = shape.design === 'overhang' || b.kind === 'townhouse';
      const [y0, y1] = [land(mid, bay.z + 0.4), land(mid, bay.z + room - 0.4)];
      if (!sheltered && depth > 1.6) {
        const d = Math.min(4.9, room - 0.5);
        thing('port', mid, bay.z + d / 2, { w: bay.u1 - bay.u0 - 0.1, d, y: Math.max(y0, y1, land(mid, bay.z + d / 2)) });
        for (const u of [bay.u0 + 0.12, bay.u1 - 0.12]) if (clear(u, bay.z + d - 0.35, 0.05)) box(u, bay.z + d - 0.35, 0.06, 0.06, land(u, bay.z + d - 0.35) - 0.2, 2.6);
      }
      if (room > CAR_LENGTH && Math.max(y0, y1) < 0.95 && rng.chance(0.3)) {
        const v = bay.z + 0.35 + 1.75;
        const [x, z] = world(mid, v);
        const e = 1.2;
        plot.cars.push({ x, y: b.y + land(mid, v) + 0.03, z, yaw: b.yaw, pitch: Math.atan((land(mid, v + e) - land(mid, v - e)) / (2 * e)), roll: Math.atan((land(mid + 0.7, v) - land(mid - 0.7, v)) / 1.4) });
      }
    }

    if (b.kind === 'machiya') {
      const v = hd + 0.36;
      if (depth > 0.8 && clear(-door * 0.4, v + 0.2, 0.1)) thing('bench', -door * 0.4, v);
      for (let i = 0; i < 3; i++) thing('pot', door - Math.sign(door) * (0.95 + i * 0.45), hd + 0.3, { n: rng.int(0, 9) });
    } else if (flats) {
      const u = rack;
      if (depth >= 2 && racked) {
        const bikes = rng.int(2, 4);
        thing('shelter', u, hd + 0.75, { w: 3.4, d: 1.5, y: Math.max(land(u - 1.7, hd + 0.7), land(u + 1.7, hd + 0.7)) });
        for (let i = 0; i < bikes; i++) thing('bike', u - 1.3 + i * 0.5, hd + 0.8, { turn: Math.PI / 2 + rng.range(-0.12, 0.12), n: rng.int(0, 9) });
        box(u, hd + 0.75, 1.65, 0.75, land(u, hd + 0.7) - 0.2, 2.2);
      }
      const bin = -Math.sign(rack || 1) * (hw - 1.1);
      if (depth >= 1.8 && Math.abs(bin - door) > 1.6 && clear(bin, line - 0.8, 0.8)) {
        thing('bins', bin, line - 0.75);
        box(bin, line - 0.75, 0.8, 0.4, land(bin, line - 0.75) - 0.2, land(bin, line - 0.75) + 1.05);
      }
    } else {
      const pots = rng.int(2, 5);
      for (let i = 0; i < pots; i++) {
        const u = door - Math.sign(door || 1) * (1.0 + i * 0.42);
        if (bay && u > bay.u0 - 0.2 && u < bay.u1 + 0.2) break;
        if (Math.abs(u) < hw) thing('pot', u, hd + 0.3, { n: rng.int(0, 9) });
      }
      const garden = [-hw * 0.6, 0, hw * 0.6].filter((u) => Math.abs(u - door) > 1.7 && !(bay && u > bay.u0 - 0.9 && u < bay.u1 + 0.9) && u > u0 && u < u1);
      if (deep) {
        for (const u of garden) {
          const v = hd + 1.4 + (depth - 2.4) / 2;
          if (yard === 'soil') thing('rows', u, v, { w: 2.4, d: depth - 3 });
          else if (yard === 'lawn') for (let i = 0; i < Math.min(8, depth * 0.8); i++) {
            const [x, z] = world(u + rng.range(-1.2, 1.2), hd + rng.range(1.6, depth - 0.8));
            plants.push({ kind: 'tuft', x, y: ground.at(x, z).h, z, yaw: rng.range(0, 6), s: rng.range(0.6, 1) });
          }
        }
      }
      if (garden.length && depth >= 2.2) {
        const u = rng.pick(garden);
        if (shape.floors === 1 || rng.chance(0.3)) thing('wash', u, hd + depth * 0.5, { w: 2, n: rng.int(0, 9) });
        else if (style !== 'none' && rng.chance(0.75)) {
          const v = hd + depth * 0.58;
          const [x, z] = world(u, v);
          const size = rng.range(0.3, 0.42);
          plants.push({ kind: rng.chance(0.3) ? 'ginkgo' : 'zelkova', x, y: b.y + land(u, v) - 0.05, z, yaw: rng.range(0, 6), s: size });
          const trunk = { x, z, r: 0.12, y0: b.y, y1: b.y + 3 };
          circles.push(trunk);
          index(trunk);
        }
        const spot = garden.find((g) => g !== u) ?? u + 1.3 * beside;
        if (rng.chance(0.55) && Math.abs(spot) < hw - 1 && Math.abs(spot - door) > 1.6) thing('bike', spot, hd + 0.42, { turn: rng.range(-0.05, 0.05), n: rng.int(0, 9) });
      }
      if (back >= 1.8) thing('wash', m * hw * 0.3, -hd - back * 0.5, { w: 2.2, n: rng.int(0, 9) });
    }

    // The yards beside and behind it.
    for (const side of [-1, 1]) {
      const r = flank[side < 0 ? 0 : 1];
      if (r < 1.8) continue;
      const u = side * (hw + r / 2);
      if (r > 2.2 && !flats && rng.chance(0.4)) {
        thing('rows', u, -hd * 0.25, { w: r - 1, d: Math.min(4.5, b.d * 0.5) });
      } else if (clear(u, 0, 0.4)) {
        const [x, z] = world(u, rng.range(-hd * 0.4, hd * 0.5));
        const trunk = { x, z, r: 0.14, y0: b.y, y1: b.y + 3 };
        plants.push({ kind: rng.chance(0.3) ? 'ginkgo' : 'zelkova', x, y: ground.at(x, z).h - 0.05, z, yaw: rng.range(0, 6), s: rng.range(0.32, 0.5) });
        circles.push(trunk);
        index(trunk);
      }
      if (yard === 'lawn') for (let i = 0; i < 4; i++) {
        const [x, z] = world(side * (hw + rng.range(0.4, r - 0.4)), rng.range(-hd, hd));
        plants.push({ kind: 'tuft', x, y: ground.at(x, z).h, z, yaw: rng.range(0, 6), s: rng.range(0.6, 1) });
      }
      if (r > 2 && !flats && rng.chance(0.3)) thing('wash', u, hd * 0.75, { w: Math.min(2.4, r - 0.6), n: rng.int(0, 9) });
    }
    index({ x: b.x + ((flank[1] - flank[0]) / 2) * c + ((depth - back) / 2) * s, z: b.z - ((flank[1] - flank[0]) / 2) * s + ((depth - back) / 2) * c, hx: hw + (flank[0] + flank[1]) / 2, hz: hd + (depth + back) / 2, yaw: b.yaw });
  }
  for (const p of plants) p.yard = true;
  return plants;
}
