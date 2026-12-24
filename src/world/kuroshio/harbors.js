/**
 * What Kuroshio Coast has at the water besides its landmark models: the cables of the Hoshi Great
 * Bridge, the container port's concrete apron with its floodlights, and GYOKO's stone quay and
 * breakwater. Pure lists, with their colliders and lights; `src/world/build-harbors.js` draws them.
 */

import { LANDMARKS, LOOP } from './design.mjs';

const landmark = (/** @type {string} */ id) => /** @type {any} */ (LANDMARKS.find((l) => l.id === id));

/** The towers of `kuro_bridge_tower`: the height of their tops over the water and how far out the legs stand. */
const TOWER = { top: 57.2, leg: 11.3 };
/** Hangers every so many meters; the cable's foot over the deck; the sag of the side spans. */
const CABLE = { every: 12, foot: 1.3, edge: 0.4, sag: 8, pair: 0.35 };
const MASTS = [-3045, -2972, -2900, -2830].map((x) => ({ x, z: 3345 }));
const MAST = { h: 18, r: 0.3 };
/**
 * The high bridges of the ocean loop (`LOOP.crests`): two gates each, this far from the middle, their legs outside the deck, their tops over the
 * water; from the head of each leg stays run down to the deck's edge, so many each way, so many meters apart.
 */
const GATE = { apart: 130, leg: 16.6, foot: -15, top: 74, stays: 9, step: 13, head: 1.6 };
/** GYOKO's quay: its face stands just off the moored boats. */
const QUAY = { x0: 2450, x1: 2485, z0: -1178, z1: -1044, top: 1.8, bollard: 11, segment: 6 };
const BREAKWATER = [[2466, -1202], [2510, -1206], [2552, -1192], [2580, -1162]];

/**
 * @typedef {{ x0: number, x1: number, z0: number, z1: number, top: number }} Slab
 * @typedef {{ x: number, z: number, yaw: number, deck: number, foot: number, top: number, leg: number }} Gate
 * @typedef {{ cables: number[], gates: Gate[], apron: Slab, curb: import('../scatter.js').Box[], bays: Slab[], rails: Slab[], masts: { x: number, y: number, z: number, h: number }[],
 *   quay: Slab, wall: import('../scatter.js').Box[], bollards: number[][], breakwater: number[][],
 *   covers: (x: number, z: number) => boolean, floorAt: (x: number, z: number) => number | null }} Harbors
 *   `curb` is the low wall round the pier, `cables` are line segments, six numbers each; `floorAt` the apron's top where a landmark stands on it
 */

/** @param {Slab} s @param {number} x @param {number} z @param {number} m */
const within = (s, x, z, m) => x > s.x0 - m && x < s.x1 + m && z > s.z0 - m && z < s.z1 + m;

/**
 * The main cables and hangers of a suspension bridge along `road`, between two towers.
 * @param {import('../roads.js').Road} road @param {number[][]} towers
 */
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
  /** Height and offset of the cable at s. @param {number} s */
  const cable = (s) => {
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
 * The gates of the loop's high bridges, and their stays added to `cables`.
 * @param {import('../ground.js').Ground} ground @param {import('../scatter.js').Box[]} boxes @param {number[]} cables
 * @returns {Gate[]}
 */
function placeGates(ground, boxes, cables) {
  const road = ground.roads.byId.get(`${LOOP.id}-f`);
  const p = road.path;
  const q = { x: 0, z: 0, tx: 0, tz: 1 };
  // The forward carriageway's own middle lies this far left of the bridge's.
  const aside = LOOP.hw + LOOP.median / 2;
  const edge = aside + LOOP.hw + 0.4;
  const point = (/** @type {number} */ s, /** @type {number} */ d, /** @type {number} */ y) => {
    p.sample(p.wrapS(s), q);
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
  // The pier is driven on from its road; a low wall runs round its three sides over the water.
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
  // A low stone wall where the beach comes down to the quay's level, and the quay's two ends.
  const seawall = [];
  for (let z = QUAY.z0; z < QUAY.z1 - 1; z += QUAY.segment) {
    const half = Math.min(QUAY.segment, QUAY.z1 - z) / 2;
    let x = QUAY.x0;
    while (x < QUAY.x1 - 12 && ground.at(x, z + half).h > QUAY.top + 0.1) x += 0.5;
    seawall.push({ ...wall(x, z + half, 0.3, half + 0.4, QUAY.top + 0.9) });
  }
  boxes.push(...seawall);
  for (const z of [QUAY.z0 + 0.5, QUAY.z1 - 0.5]) boxes.push(wall((QUAY.x0 + QUAY.x1) / 2, z, (QUAY.x1 - QUAY.x0) / 2, 0.5, QUAY.top));
  const bollards = [];
  for (let z = QUAY.z0 + 6; z < QUAY.z1; z += QUAY.bollard) bollards.push([QUAY.x1 - 0.8, QUAY.top, z]);
  const [tipX, tipZ] = BREAKWATER[BREAKWATER.length - 1];
  lights.push({ x: tipX, y: 4, z: tipZ, c: [1.6, 0.15, 0.1], range: 13, spot: 0 });
  lights.push({ x: QUAY.x1 - 14, y: 7, z: -1130, c: [1.3, 1.35, 1.3], range: 22, spot: 0 });

  const cables = bridgeCables(ground.roads.byId.get('ohashi'), [landmark('bridge-tower-w').at, landmark('bridge-tower-e').at]);
  return {
    gates: placeGates(ground, boxes, cables), cables,
    apron, curb, bays, rails, masts, quay, wall: seawall, bollards, breakwater: BREAKWATER,
    covers: (x, z) => within(apron, x, z, 4) || within(quay, x, z, 1),
    floorAt: (x, z) => (within(apron, x, z, 0) ? top : null),
  };
}
