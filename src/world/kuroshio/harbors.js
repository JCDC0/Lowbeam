/**
 * What Kuroshio Coast has at the water besides its landmark models: the cables of the Hoshi Great
 * Bridge, the container port's concrete apron with its floodlights, GYOKO's unchanged stone quay and
 * breakwater, and the three new fishing ports (`PORTS` in `design.mjs`). Pure lists, with their
 * colliders and lights; `src/world/build-harbors.js` draws them.
 */

import { LANDMARKS, LOOP, PORTS } from './design.mjs';
import { makeRng } from '../../core/rng.js';
import { boatyard, market } from '../street-life.js';

const landmark = (/** @type {string} */ id) => /** @type {any} */ (LANDMARKS.find((l) => l.id === id));

const TOWER = { top: 57.2, leg: 11.3 };
const CABLE = { every: 12, foot: 1.3, edge: 0.4, sag: 8, pair: 0.35 };
const MASTS = [-3045, -2972, -2900, -2830].map((x) => ({ x, z: 3345 }));
const MAST = { h: 18, r: 0.3 };
const GATE = { apart: 130, leg: 16.6, foot: -15, top: 74, stays: 9, step: 13, head: 1.6 };
const QUAY = { x0: 2450, x1: 2485, z0: -1178, z1: -1044, top: 1.8, bollard: 11, segment: 6 };
const BREAKWATER = [[2466, -1202], [2510, -1206], [2552, -1192], [2580, -1162]];

const BANGKA_COLORS = [0xe03e2f, 0x1e86d4, 0xf2c226, 0x24a65f, 0xeb6e24, 0x25b2b8, 0xd94e94, 0xebe8df];

/**
 * @typedef {{ x0: number, x1: number, z0: number, z1: number, top: number }} Slab
 * @typedef {{ x: number, z: number, yaw: number, deck: number, foot: number, top: number, leg: number }} Gate
 * @typedef {{ kind: 'bangka' | 'skiff' | 'trawler' | 'wreck', port: string, x: number, y: number, z: number, yaw: number, scale: number, tint: number, roll: number, pitch: number, radius: number }} Boat
 * @typedef {{ x: number, z: number, yaw: number, w: number, d: number, h: number, y: number }} RectStruct
 * @typedef {{ x: number, z: number, yaw: number, w: number, len: number, top: number, bottom: number }} SlipData
 * @typedef {{ points: number[][], light: { x: number, y: number, z: number, color: 'red' | 'green' } }} PortWall
 * @typedef {{ x: number, y: number, z: number, yaw: number, h: number, lit: boolean }} PortLamp
 * @typedef {{
 *   id: string, name: string, jp: string, legacy: boolean, style: string, road?: string, exit?: string,
 *   top: number, x0: number, z0: number, ux: number, uz: number, vx: number, vz: number, len: number, depth: number,
 *   quay: number[][], bollardPositions: number[][], curb: { x0: number, z0: number, x1: number, z1: number, top: number } | null,
 *   endWalls: import('../scatter.js').Box[], lamps: PortLamp[], slip: SlipData | null,
 *   iceHouse: RectStruct | null, shed: RectStruct | null, netLoft: RectStruct | null,
 *   netRacks: RectStruct[], seaweedRacks: RectStruct[], crateStacks: RectStruct[],
 *   breakwaters: PortWall[], boats: Boat[], clutterCount: number,
 * }} PortData
 * @typedef {{
 *   cables: number[], gates: Gate[], apron: Slab, curb: import('../scatter.js').Box[], bays: Slab[], rails: Slab[],
 *   masts: { x: number, y: number, z: number, h: number }[], quay: Slab, wall: import('../scatter.js').Box[],
 *   bollards: number[][], breakwater: number[][], ports: PortData[], boats: Boat[],
 *   streetLife: import('../street-life.js').PlacedLife[], clutter: import('../clutter.js').ClutterPlace[],
 *   solidBoxes: import('../scatter.js').Box[],
 *   temple?: import('./temple.js').TempleData | null,
 *   firecrackers?: { id: number, x: number, y: number, z: number, yaw: number, hw: number }[],
 *   covers: (x: number, z: number) => boolean, floorAt: (x: number, z: number) => number | null
 * }} Harbors
 */

/** @param {Slab} s @param {number} x @param {number} z @param {number} m */
const within = (s, x, z, m) => x > s.x0 - m && x < s.x1 + m && z > s.z0 - m && z < s.z1 + m;

/** @param {number} x @param {number} z @param {number[][]} poly */
function distToLine(x, z, poly) {
  let best = Infinity;
  for (let i = 0; i + 1 < poly.length; i++) {
    const [ax, az] = poly[i];
    const [bx, bz] = poly[i + 1];
    const dx = bx - ax;
    const dz = bz - az;
    const l2 = dx * dx + dz * dz;
    const t = l2 > 1e-9 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)) : 0;
    const d = Math.hypot(x - ax - dx * t, z - az - dz * t);
    if (d < best) best = d;
  }
  return best;
}

/** @param {import('../roads.js').Road} road @param {number[][]} towers */
function bridgeCables(road, towers) {
  const p = road.path;
  const [t0, t1] = towers.map(([x, z]) => p.nearest(x, z).s);
  const deck = (/** @type {number} */ s) => road.heightAt(s) + CABLE.foot;
  let s0 = t0;
  let s1 = t1;
  while (s0 > 0 && road.liftAt(s0) > 1.2) s0 -= p.step;
  while (s1 < p.length && road.liftAt(s1) > 1.2) s1 += p.step;
  const mid = (t0 + t1) / 2;
  const edge = road.hw + CABLE.edge;
  const cable = (/** @type {number} */ s) => {
    if (s > t0 && s < t1) {
      const u = ((s - mid) / (t1 - mid)) ** 2;
      return { y: deck(mid) + (TOWER.top - deck(mid)) * u, d: edge + (TOWER.leg - edge) * u };
    }
    const [end, t] = s <= t0 ? [s0, (s - s0) / (t0 - s0)] : [s1, (s1 - s) / (s1 - t1)];
    return { y: deck(end) + (TOWER.top - deck(end)) * t - 4 * CABLE.sag * t * (1 - t), d: edge + (TOWER.leg - edge) * t };
  };
  /** @type {number[]} */
  const out = [];
  const q = { x: 0, z: 0, tx: 0, tz: 1 };
  const point = (/** @type {number} */ s, /** @type {number} */ d, /** @type {number} */ y) => {
    p.sample(s, q);
    return [q.x + q.tz * d, y, q.z - q.tx * d];
  };
  for (const side of [1, -1]) {
    for (const [a, b] of [[s0, t0], [t0, t1], [t1, s1]]) {
      const n = Math.round((b - a) / CABLE.every);
      for (let i = 0; i < n; i++) {
        const sa = a + ((b - a) * i) / n;
        const sb = a + ((b - a) * (i + 1)) / n;
        const [ca, cb] = [cable(sa), cable(sb)];
        for (const k of [0, CABLE.pair]) out.push(...point(sa, side * ca.d, ca.y + k), ...point(sb, side * cb.d, cb.y + k));
        if (i > 0 && ca.y > deck(sa) + 0.5) out.push(...point(sa, side * ca.d, ca.y), ...point(sa, side * edge, deck(sa) - 0.4));
      }
    }
  }
  return out;
}

/**
 * @param {import('../ground.js').Ground} ground @param {import('../scatter.js').Box[]} boxes @param {number[]} cables
 * @returns {Gate[]}
 */
function placeGates(ground, boxes, cables) {
  const road = ground.roads.byId.get(`${LOOP.id}-f`);
  const p = road.path;
  const q = { x: 0, z: 0, tx: 0, tz: 1 };
  const aside = LOOP.hw + LOOP.median / 2;
  const edge = aside + LOOP.hw + 0.4;
  const point = (/** @type {number} */ s, /** @type {number} */ d, /** @type {number} */ y) => {
    p.sample(s, q);
    return [q.x + q.tz * (d - aside), y, q.z - q.tx * (d - aside)];
  };
  return LOOP.crests.flatMap(([cx, cz]) => [-1, 1].map((way) => {
    const s = p.nearest(cx, cz).s + way * GATE.apart;
    const [x, , z] = point(s, 0, 0);
    const yaw = Math.atan2(q.tx, q.tz);
    for (const side of [1, -1]) {
      const [lx, , lz] = point(s, side * GATE.leg, 0);
      boxes.push({ x: lx, z: lz, hx: 1.3, hz: 2, yaw, y0: GATE.foot, y1: GATE.top });
      for (const to of [-1, 1]) {
        for (let k = 1; k <= GATE.stays; k++) {
          const at = s + to * (8 + k * GATE.step);
          cables.push(...point(s, side * GATE.leg, GATE.top - 2 - (GATE.stays - k) * GATE.head), ...point(at, side * edge, road.heightAt(at) + 0.9));
        }
      }
    }
    return { x, z, yaw, deck: road.heightAt(s), foot: GATE.foot, top: GATE.top, leg: GATE.leg };
  }));
}

/** @param {any} q @param {number} u @param {number} v */
const qpt = (q, u, v) => [q.x0 + q.ux * u + q.vx * v, q.z0 + q.uz * u + q.vz * v];

/** @param {any} q @param {number} x @param {number} z @param {number} m */
function insidePort(q, x, z, m) {
  const dx = x - q.x0;
  const dz = z - q.z0;
  const u = dx * q.ux + dz * q.uz;
  const v = dx * q.vx + dz * q.vz;
  return u >= -m && u <= q.len + m && v >= -m && v <= q.depth + m;
}

/**
 * Places moored boats strictly in water at least 1 m deep, clear of quays, breakwaters and other boats.
 * @param {import('../ground.js').Ground} ground @param {PortData} port @param {any} def
 * @param {Boat[]} allBoats @param {ReturnType<typeof makeRng>} rng
 */
function placeBoats(ground, port, def, allBoats, rng) {
  const wallLines = port.breakwaters.map((w) => w.points);
  const yawSea = Math.atan2(port.vx, port.vz);
  const yawAlong = Math.atan2(port.ux, port.uz);
  const okSpot = (/** @type {number} */ x, /** @type {number} */ z, /** @type {number} */ r) => {
    if (ground.hf.at(x, z) > -1.0) return false;
    if (ground.hf.at(x + r * 0.6, z) > -0.9 || ground.hf.at(x - r * 0.6, z) > -0.9) return false;
    if (ground.hf.at(x, z + r * 0.6) > -0.9 || ground.hf.at(x, z - r * 0.6) > -0.9) return false;
    if (insidePort(port, x, z, r + 3.0)) return false;
    for (const wl of wallLines) if (distToLine(x, z, wl) < r + 6.5) return false;
    for (const b of allBoats) if (Math.hypot(b.x - x, b.z - z) < r + b.radius + 2.0) return false;
    return true;
  };
  const tryPut = (/** @type {Boat} */ boat, /** @type {number} */ u, /** @type {number} */ v) => {
    const [bx, bz] = qpt(port, u, v);
    if (!okSpot(bx, bz, boat.radius)) return false;
    boat.x = bx;
    boat.z = bz;
    port.boats.push(boat);
    allBoats.push(boat);
    return true;
  };

  if (def.style === 'tala') {
    let placed = 0;
    const rows = [28, 44, 62, 82];
    for (let r = 0; r < rows.length && placed < def.boats; r++) {
      for (let u = 18 + (r % 2) * 14; u <= port.len - 18 && placed < def.boats; u += 26) {
        const tint = BANGKA_COLORS[placed % BANGKA_COLORS.length];
        const ok = tryPut({
          kind: 'bangka', port: port.id, x: 0, y: 0, z: 0,
          yaw: yawSea + (rng.next() - 0.5) * 0.5 + (r % 2 ? 0.15 : -0.15),
          scale: 0.92 + rng.next() * 0.22, tint, roll: 0, pitch: 0, radius: 5.2,
        }, u + (rng.next() - 0.5) * 5, rows[r] + (rng.next() - 0.5) * 4);
        if (ok) placed++;
      }
    }
    for (let tries = 0; tries < 240 && placed < def.boats; tries++) {
      const u = 14 + rng.next() * (port.len - 28);
      const v = 24 + rng.next() * 145;
      const tint = BANGKA_COLORS[placed % BANGKA_COLORS.length];
      const ok = tryPut({
        kind: 'bangka', port: port.id, x: 0, y: 0, z: 0,
        yaw: yawSea + (rng.next() - 0.5) * 0.8,
        scale: 0.92 + rng.next() * 0.22, tint, roll: 0, pitch: 0, radius: 5.2,
      }, u, v);
      if (ok) placed++;
    }
  } else if (def.style === 'shiomi') {
    const spots = [[20, 26], [40, 32], [60, 27], [80, 33]];
    let placed = 0;
    for (const [u, v] of spots) {
      if (placed >= def.boats) break;
      const ok = tryPut({
        kind: 'skiff', port: port.id, x: 0, y: 0, z: 0,
        yaw: yawSea + (rng.next() - 0.5) * 0.35,
        scale: 0.96 + rng.next() * 0.12, tint: 0xd8d6ce, roll: 0, pitch: 0, radius: 4.8,
      }, u, v);
      if (ok) placed++;
    }
    for (let tries = 0; tries < 100 && placed < def.boats; tries++) {
      const ok = tryPut({
        kind: 'skiff', port: port.id, x: 0, y: 0, z: 0,
        yaw: yawSea + (rng.next() - 0.5) * 0.6,
        scale: 1.0, tint: 0xd8d6ce, roll: 0, pitch: 0, radius: 4.8,
      }, 14 + rng.next() * (port.len - 28), 24 + rng.next() * 80);
      if (ok) placed++;
    }
  } else if (def.style === 'nishiura') {
    const trawlers = [[34, 34, 0], [72, 38, 0.08], [112, 35, -0.08], [58, 76, 0.16]];
    let placed = 0;
    for (const [u, v, dy] of trawlers) {
      if (placed >= def.boats) break;
      const ok = tryPut({
        kind: 'trawler', port: port.id, x: 0, y: 0, z: 0,
        yaw: yawAlong + (dy > 0 ? Math.PI : 0) + dy,
        scale: 0.94 + rng.next() * 0.16, tint: placed % 2 ? 0x3b4e5c : 0x563932, roll: 0, pitch: 0, radius: 8.6,
      }, u, v);
      if (ok) placed++;
    }
    for (let tries = 0; tries < 100 && placed < def.boats; tries++) {
      const ok = tryPut({
        kind: 'trawler', port: port.id, x: 0, y: 0, z: 0,
        yaw: yawAlong + (rng.next() - 0.5) * 0.5,
        scale: 0.95, tint: 0x3b4e5c, roll: 0, pitch: 0, radius: 8.6,
      }, 20 + rng.next() * (port.len - 40), 30 + rng.next() * 100);
      if (ok) placed++;
    }
    const wreckSpots = [[116, 78], [134, 96], [28, 86], [96, 112], [64, 118]];
    for (const [u, v] of wreckSpots) {
      if (tryPut({
        kind: 'wreck', port: port.id, x: 0, y: -1.15, z: 0,
        yaw: yawAlong + 0.62, scale: 1.02, tint: 0x5a3b2a, roll: 0.38, pitch: 0.16, radius: 9.2,
      }, u, v)) break;
    }
  }
}

/**
 * Builds one non-legacy fishing port (`tala`, `shiomi`, `nishiura`).
 * @param {any} def @param {import('../ground.js').Ground} ground
 * @param {import('../scatter.js').Circle[]} circles @param {import('../scatter.js').Box[]} boxes
 * @param {import('../scatter.js').Box[]} solidBoxes @param {import('../scatter.js').BakeLight[]} lights
 * @param {Boat[]} allBoats @param {import('../street-life.js').PlacedLife[]} streetLife
 * @param {import('../clutter.js').ClutterPlace[]} clutter
 * @returns {PortData}
 */
function buildPort(def, ground, circles, boxes, solidBoxes, lights, allBoats, streetLife, clutter) {
  const [a0, b0, b1, a1] = def.quay;
  const dx = b0[0] - a0[0];
  const dz = b0[1] - a0[1];
  const len = Math.hypot(dx, dz);
  const ux = dx / len;
  const uz = dz / len;
  const dvx = a1[0] - a0[0];
  const dvz = a1[1] - a0[1];
  const depth = Math.hypot(dvx, dvz);
  const vx = dvx / depth;
  const vz = dvz / depth;
  const yawSea = Math.atan2(vx, vz);
  const yawAlong = Math.atan2(ux, uz);
  const top = def.top;
  const rng = makeRng(0x7027 ^ def.id.charCodeAt(0) * 131 ^ def.id.charCodeAt(1) * 977);

  /** @type {PortData} */
  const port = {
    id: def.id, name: def.name, jp: def.jp, legacy: false, style: def.style,
    road: def.road, exit: def.exit, top,
    x0: a0[0], z0: a0[1], ux, uz, vx, vz, len, depth,
    quay: def.quay,
    bollardPositions: [],
    curb: { x0: a1[0], z0: a1[1], x1: b1[0], z1: b1[1], top },
    endWalls: [],
    lamps: [],
    slip: null,
    iceHouse: null,
    shed: null,
    netLoft: null,
    netRacks: [],
    seaweedRacks: [],
    crateStacks: [],
    breakwaters: [],
    boats: [],
    clutterCount: 0,
  };

  // A block 2.7 m wide on the outside of each end, up to the fence, or a car is pushed into the gap between the two. From 2.4 m off the
  // road, whose lane still swings in there, to just past the curb.
  for (const u of [-0.7, len + 0.7]) {
    const [wx, wz] = qpt(port, u, (depth + 2.9) / 2);
    const eb = { x: wx, z: wz, hx: 1.35, hz: (depth - 1.9) / 2, yaw: yawSea, y0: -6, y1: top + 0.9 };
    port.endWalls.push(eb);
    boxes.push(eb);
    solidBoxes.push(eb);
  }

  for (let u = 8; u <= len - 8; u += def.bollard) {
    const [bx, bz] = qpt(port, u, depth - 0.85);
    port.bollardPositions.push([bx, top, bz]);
  }

  const lampCount = def.style === 'tala' ? 10 : 5;
  for (let i = 0; i < lampCount; i++) {
    const u = ((i + 0.5) / lampCount) * (len - 16) + 8;
    const [lx, lz] = qpt(port, u, depth - 1.1);
    const lit = i % 5 === 1 || i % 5 === 3;
    port.lamps.push({ x: lx, y: top, z: lz, yaw: yawSea + Math.PI, h: 6, lit });
    circles.push({ x: lx, z: lz, r: 0.14, y0: top - 0.5, y1: top + 6.2 });
    if (lit) lights.push({ x: lx, y: top + 5.6, z: lz, c: [1.55, 1.38, 1.05], range: 20, spot: 0 });
  }

  const addStruct = (/** @type {number} */ u, /** @type {number} */ v, /** @type {number} */ w, /** @type {number} */ d, /** @type {number} */ h, /** @type {boolean} */ collide = true) => {
    const [sx, sz] = qpt(port, u, v);
    const st = { x: sx, z: sz, yaw: yawSea, w, d, h, y: top };
    if (collide) {
      const box = { x: sx, z: sz, hx: w / 2, hz: d / 2, yaw: yawSea, y0: top - 0.5, y1: top + h };
      boxes.push(box);
      solidBoxes.push(box);
    }
    return st;
  };

  if (def.style === 'tala') {
    port.iceHouse = addStruct(42, 3.7, 9.2, 5.2, 4.4);
    lights.push({ x: port.iceHouse.x + vx * 3.8, y: top + 2.8, z: port.iceHouse.z + vz * 3.8, c: [1.4, 2.0, 2.5], range: 18, spot: 0 });
    port.shed = addStruct(92, 3.6, 10.4, 4.8, 3.8);
    for (const u of [192, 206, 308, 322]) port.netRacks.push(addStruct(u, 2.3, 6.2, 1.2, 2.5));
    for (const u of [58, 108, 174, 232, 290, 344]) port.crateStacks.push(addStruct(u, 2.2, 2.4, 1.6, 1.25));
    const [slx, slz] = qpt(port, 372, depth);
    port.slip = { x: slx, z: slz, yaw: yawSea, w: 12, len: 13, top, bottom: -0.9 };
    const [mx, mz] = qpt(port, 148, 4.35);
    const [byx, byz] = qpt(port, 256, 4.6);
    const mkt = market({ x: mx, y: top, z: mz, yaw: yawSea, seed: 4101 });
    const yard = boatyard({ x: byx, y: top, z: byz, yaw: yawSea, seed: 4102 });
    streetLife.push(mkt, yard);
    for (const life of [mkt, yard]) {
      boxes.push(...life.boxes);
      solidBoxes.push(...life.boxes);
      circles.push(...life.circles);
      lights.push(...life.lights);
    }
  } else if (def.style === 'shiomi') {
    port.iceHouse = addStruct(20, 2.9, 7.0, 4.0, 3.8);
    lights.push({ x: port.iceHouse.x + vx * 3.0, y: top + 2.4, z: port.iceHouse.z + vz * 3.0, c: [1.3, 1.85, 2.2], range: 16, spot: 0 });
    port.shed = addStruct(44, 2.8, 7.6, 3.8, 3.3);
    port.netRacks.push(addStruct(62, 1.9, 5.2, 1.1, 2.3));
    for (const u of [74, 82, 90]) port.seaweedRacks.push(addStruct(u, 2.0, 4.4, 1.0, 2.1));
    for (const u of [32, 54]) port.crateStacks.push(addStruct(u, 1.9, 2.0, 1.3, 1.1));
    const [slx, slz] = qpt(port, 90, depth);
    port.slip = { x: slx, z: slz, yaw: yawSea, w: 9, len: 11, top, bottom: -0.9 };
  } else if (def.style === 'nishiura') {
    port.netLoft = addStruct(28, 3.7, 12.0, 5.6, 6.4);
    lights.push({ x: port.netLoft.x + vx * 4.0, y: top + 3.8, z: port.netLoft.z + vz * 4.0, c: [1.7, 1.3, 0.78], range: 19, spot: 0 });
    port.iceHouse = addStruct(64, 3.2, 8.6, 4.6, 4.2);
    lights.push({ x: port.iceHouse.x + vx * 3.4, y: top + 2.6, z: port.iceHouse.z + vz * 3.4, c: [1.4, 1.95, 2.4], range: 18, spot: 0 });
    port.shed = addStruct(94, 3.1, 9.2, 4.4, 3.8);
    for (const u of [114, 128]) port.netRacks.push(addStruct(u, 2.1, 5.8, 1.1, 2.5));
    for (const u of [46, 80, 138]) port.crateStacks.push(addStruct(u, 2.0, 2.2, 1.4, 1.2));
    const [slx, slz] = qpt(port, 148, depth);
    port.slip = { x: slx, z: slz, yaw: yawSea, w: 10, len: 12, top, bottom: -0.9 };
  }

  const [rtx, rtz] = def.breakwater[def.breakwater.length - 1];
  port.breakwaters.push({ points: def.breakwater, light: { x: rtx, y: 4, z: rtz, color: 'red' } });
  lights.push({ x: rtx, y: 4, z: rtz, c: [1.6, 0.15, 0.1], range: 13, spot: 0 });
  if (def.breakwaterEast) {
    const [gtx, gtz] = def.breakwaterEast[def.breakwaterEast.length - 1];
    port.breakwaters.push({ points: def.breakwaterEast, light: { x: gtx, y: 4, z: gtz, color: 'green' } });
    lights.push({ x: gtx, y: 4, z: gtz, c: [0.15, 1.6, 0.45], range: 13, spot: 0 });
  }

  placeBoats(ground, port, def, allBoats, rng);

  /** @type {[string, number, number][]} */
  const clutterSpots = def.style === 'tala'
    ? [
        ['stall', 24, 9.2], ['stall', 68, 9.4], ['stall', 118, 9.6], ['stall', 180, 9.2], ['stall', 222, 9.4], ['stall', 284, 9.2],
        ['crate', 16, 10.6], ['crate', 34, 10.2], ['crate', 54, 10.4], ['crate', 80, 10.2], ['crate', 102, 10.6],
        ['crate', 136, 10.4], ['crate', 164, 10.6], ['crate', 202, 10.2], ['crate', 244, 10.6], ['crate', 300, 10.2],
        ['barrel', 46, 10.8], ['barrel', 88, 10.8], ['barrel', 128, 10.8], ['barrel', 196, 10.8],
        ['barrel', 268, 10.8], ['barrel', 318, 10.6], ['barrel', 348, 10.2], ['barrel', 392, 9.8],
      ]
    : def.style === 'shiomi'
      ? [
          ['crate', 14, 7.2], ['crate', 26, 7.4], ['crate', 38, 7.0], ['crate', 50, 7.4],
          ['crate', 60, 7.2], ['crate', 70, 7.0], ['crate', 80, 7.2], ['crate', 92, 7.0],
          ['barrel', 18, 7.8], ['barrel', 34, 7.8], ['barrel', 46, 7.6], ['barrel', 58, 7.8], ['barrel', 76, 7.6], ['barrel', 86, 7.8],
        ]
      : [
          ['crate', 14, 8.6], ['crate', 26, 8.8], ['crate', 40, 8.6], ['crate', 54, 8.8], ['crate', 68, 8.6],
          ['crate', 82, 8.8], ['crate', 96, 8.6], ['crate', 110, 8.8], ['crate', 124, 8.6], ['crate', 140, 8.8],
          ['barrel', 20, 9.4], ['barrel', 34, 9.4], ['barrel', 48, 9.4], ['barrel', 62, 9.4],
          ['barrel', 76, 9.4], ['barrel', 90, 9.4], ['barrel', 118, 9.4], ['barrel', 134, 9.4],
        ];
  for (const [kind, u, v] of clutterSpots) {
    const [cx, cz] = qpt(port, u, v);
    clutter.push({ kind, x: cx, y: top, z: cz, yaw: yawAlong + (rng.next() - 0.5) * 0.45 });
  }
  port.clutterCount = clutterSpots.length;

  return port;
}

/**
 * @param {import('../ground.js').Ground} ground
 * @param {import('../scatter.js').Circle[]} circles @param {import('../scatter.js').Box[]} boxes
 * @param {import('../scatter.js').BakeLight[]} lights
 * @returns {Harbors}
 */
export function placeHarbors(ground, circles, boxes, lights) {
  const pad = /** @type {import('../ground.js').Pad} */ (ground.aprons.find((a) => a.id === 'pier'));
  const top = pad.h + 0.03;
  const apron = { x0: pad.cx - pad.hw, x1: pad.cx + pad.hw, z0: pad.cz - pad.hd, z1: pad.cz + pad.hd, top };
  const wall = (/** @type {number} */ x, /** @type {number} */ z, /** @type {number} */ hx, /** @type {number} */ hz, /** @type {number} */ y1) => ({ x, z, hx, hz, yaw: 0, y0: -6, y1 });
  const curb = [
    wall(apron.x0 + 0.4, pad.cz, 0.4, pad.hd, top + 0.9), wall(apron.x1 - 0.4, pad.cz, 0.4, pad.hd, top + 0.9),
    wall(pad.cx, apron.z1 - 0.4, pad.hw, 0.4, top + 0.9),
  ];
  boxes.push(...curb);
  const strip = (/** @type {number} */ x0, /** @type {number} */ x1, /** @type {number} */ z0, /** @type {number} */ z1) => ({ x0, x1, z0, z1, top: top + 0.04 });
  const bays = [];
  for (let x = -3080; x <= -2828; x += 14) bays.push(strip(x, x + 0.2, 3362, 3408));
  for (const z of [3362, 3385, 3408]) bays.push(strip(-3080, -2827.8, z, z + 0.2));
  const rails = [3424, 3442].map((z) => strip(apron.x0 + 12, apron.x1 - 12, z - 0.25, z + 0.25));
  const masts = MASTS.map((m) => ({ ...m, y: top, h: MAST.h }));
  for (const m of masts) {
    circles.push({ x: m.x, z: m.z, r: MAST.r, y0: top - 1, y1: top + m.h });
    lights.push({ x: m.x, y: top + 11, z: m.z, c: [2.3, 2.6, 3.0], range: 32, spot: 0 });
  }

  const quay = { x0: QUAY.x0, x1: QUAY.x1, z0: QUAY.z0, z1: QUAY.z1, top: QUAY.top };
  const seawall = [];
  for (let z = QUAY.z0; z < QUAY.z1 - 1; z += QUAY.segment) {
    const half = Math.min(QUAY.segment, QUAY.z1 - z) / 2;
    let x = QUAY.x0;
    while (x < QUAY.x1 - 12 && ground.hf.at(x, z + half) > QUAY.top + 0.1) x += 0.5;
    seawall.push({ ...wall(x, z + half, 0.3, half + 0.4, QUAY.top + 0.9) });
  }
  boxes.push(...seawall);
  for (const z of [QUAY.z0 + 0.5, QUAY.z1 - 0.5]) boxes.push(wall((QUAY.x0 + QUAY.x1) / 2, z, (QUAY.x1 - QUAY.x0) / 2, 0.5, QUAY.top));
  const bollards = [];
  for (let z = QUAY.z0 + 6; z < QUAY.z1; z += QUAY.bollard) bollards.push([QUAY.x1 - 0.8, QUAY.top, z]);
  const [tipX, tipZ] = BREAKWATER[BREAKWATER.length - 1];
  lights.push({ x: tipX, y: 4, z: tipZ, c: [1.6, 0.15, 0.1], range: 13, spot: 0 });
  lights.push({ x: QUAY.x1 - 14, y: 7, z: -1130, c: [1.3, 1.35, 1.3], range: 22, spot: 0 });

  /** @type {Boat[]} */
  const boats = [];
  /** @type {import('../street-life.js').PlacedLife[]} */
  const streetLife = [];
  /** @type {import('../clutter.js').ClutterPlace[]} */
  const clutter = [];
  /** @type {import('../scatter.js').Box[]} */
  const solidBoxes = [];
  /** @type {PortData[]} */
  const ports = [];

  for (const def of PORTS) {
    if (def.legacy) {
      /** @type {[string, number, number][]} */
      const gyokoClutter = [
        ['crate', 2478.2, -1170], ['crate', 2478.8, -1158], ['barrel', 2479.5, -1148], ['crate', 2478.4, -1138],
        ['barrel', 2480.2, -1126], ['crate', 2479.0, -1116], ['crate', 2478.5, -1104], ['barrel', 2479.8, -1094],
        ['crate', 2478.6, -1084], ['barrel', 2480.0, -1074], ['crate', 2478.4, -1066], ['barrel', 2479.6, -1058],
        ['crate', 2481.2, -1164], ['barrel', 2481.6, -1110], ['crate', 2481.4, -1088], ['barrel', 2481.2, -1052],
      ];
      for (const [kind, cx, cz] of gyokoClutter) {
        clutter.push({ kind, x: cx, y: QUAY.top, z: cz, yaw: 0.2 });
      }
      ports.push({
        id: def.id, name: def.name, jp: def.jp, legacy: true, style: def.style, top: QUAY.top,
        x0: QUAY.x0, z0: QUAY.z0, ux: 1, uz: 0, vx: 0, vz: 1, len: QUAY.x1 - QUAY.x0, depth: QUAY.z1 - QUAY.z0,
        quay: def.quay, bollardPositions: bollards, curb: null, endWalls: [], lamps: [], slip: null,
        iceHouse: null, shed: null, netLoft: null, netRacks: [], seaweedRacks: [], crateStacks: [],
        breakwaters: [{ points: BREAKWATER, light: { x: tipX, y: 4, z: tipZ, color: 'red' } }],
        boats: [], clutterCount: gyokoClutter.length,
      });
    } else {
      ports.push(buildPort(def, ground, circles, boxes, solidBoxes, lights, boats, streetLife, clutter));
    }
  }

  const cables = bridgeCables(ground.roads.byId.get('ohashi'), [landmark('bridge-tower-w').at, landmark('bridge-tower-e').at]);
  return {
    gates: placeGates(ground, boxes, cables), cables,
    apron, curb, bays, rails, masts, quay, wall: seawall, bollards, breakwater: BREAKWATER,
    ports, boats, streetLife, clutter, solidBoxes,
    covers: (x, z) => within(apron, x, z, 4) || within(quay, x, z, 1) || ports.some((p) => !p.legacy && insidePort(p, x, z, 1.5)),
    floorAt: (x, z) => (within(apron, x, z, 0) ? top : null),
  };
}
