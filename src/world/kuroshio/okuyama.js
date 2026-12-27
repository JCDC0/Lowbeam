/**
 * What OKUYAMA has besides its landmark models: the river and its pond, the ropeway's and the ski lift's lines, the steam over the hot
 * springs, the boards and snow poles along the mountain roads, and the paved yards of its places and the farmland's. Pure lists, with their
 * colliders and lights; `src/world/build-okuyama.js` draws them.
 */

import { APRONS, LANDMARKS, RIVERS } from './design.mjs';
import { toWorld } from '../lots.js';

const landmark = (/** @type {string} */ id) => /** @type {any} */ (LANDMARKS.find((l) => l.id === id));

/** Water reaches out from the bed until the bank stands over it, this far at most, and is laid in pieces this long. */
const BANK = 20;
const PIECE = 7;
/** The ropeway: where the cable leaves a station (`oku_station`), how far apart its two ropes run, the pylons' saddles, their places along the line and its sag. */
export const ROPE = { model: 'oku_station', mouth: [6.4, 1.6], half: 1.9, saddle: 19.8, at: [0.2, 0.52, 0.8], sag: 0.028, turn: 95 };
/** The ski lift: chairs every so many meters on ropes `half` off the middle, over poles. */
export const LIFT = { half: 2.4, saddle: 9.6, poles: 42, chairs: 13, sag: 0.02 };
/** Boards on the outside of a bend tighter than `radius`; poles that show the road's edge under snow on the straighter parts above `from` meters. */
const BOARD = { radius: 74, every: 8.5, off: 3.75 };
const POLE = { every: 34, off: 3.6, from: 190 };

/**
 * @typedef {{ x: number, y: number, z: number, yaw: number }} Post
 * @typedef {{ a: number[], b: number[] }} Span one free length of rope, from saddle to saddle
 * @typedef {{ points: { x: number, y: number, z: number, nx: number, nz: number, half: number[], fall: number }[] }} Water a ribbon: middle, the way across, how far it reaches against it and along it, how steep it falls
 * @typedef {{ waters: Water[], rope: { spans: Span[], pylons: Post[], sag: number, half: number, yaw: number }, lift: { spans: Span[], poles: Post[], sag: number, half: number, yaw: number },
 *   steam: number[][], boards: (Post & { left: boolean })[], poles: Post[], yards: import('../ground.js').Pad[], covers: (x: number, z: number) => boolean }} Okuyama
 */

/** A river's chain as a ribbon of water. @param {import('../ground.js').Ground} ground @param {typeof RIVERS[number]} river @returns {Water} */
function ribbon(ground, river) {
  /** @type {Water['points']} */
  const points = [];
  const pts = river.points;
  for (let i = 0; i + 1 < pts.length; i++) {
    const [ax, az, ah, aw] = pts[i];
    const [bx, bz, bh, bw] = pts[i + 1];
    const n = Math.ceil(Math.hypot(bx - ax, bz - az) / PIECE);
    const fall = (ah - bh) / Math.hypot(bx - ax, bz - az);
    for (let k = i ? 1 : 0; k <= n; k++) {
      const t = k / n;
      points.push({ x: ax + (bx - ax) * t, z: az + (bz - az) * t, y: ah + (bh - ah) * t, nx: 0, nz: 0, half: [aw + (bw - aw) * t, 0], fall });
    }
  }
  points.forEach((p, i) => {
    const a = points[Math.max(0, i - 2)];
    const b = points[Math.min(points.length - 1, i + 2)];
    const l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    p.nx = (b.z - a.z) / l;
    p.nz = -(b.x - a.x) / l;
    const bed = p.half[0];
    p.half = [-1, 1].map((side) => {
      let d = bed;
      while (d < bed + BANK && ground.hf.at(p.x + p.nx * d * side, p.z + p.nz * d * side) < p.y + 0.15) d++;
      return d;
    });
  });
  return { points };
}

/**
 * A rope line from one station to another over supports standing on the ground.
 * @param {import('../ground.js').Ground} ground @param {number[]} from [x, y, z] @param {number[]} to
 * @param {number[]} at where the supports stand, 0 to 1 @param {number} saddle the rope's height over a support's foot
 */
function line(ground, from, to, at, saddle) {
  const yaw = Math.atan2(to[0] - from[0], to[2] - from[2]);
  const posts = at.map((t) => {
    const x = from[0] + (to[0] - from[0]) * t;
    const z = from[2] + (to[2] - from[2]) * t;
    return { x, y: ground.hf.at(x, z), z, yaw };
  });
  const stops = [from, ...posts.map((p) => [p.x, p.y + saddle, p.z]), to];
  return { yaw, posts, spans: stops.slice(1).map((b, i) => ({ a: stops[i], b })) };
}

/** Boards round the outside of every tight bend and edge poles between them, on the roads of the high country. @param {import('../ground.js').Ground} ground */
function edges(ground) {
  /** @type {Okuyama['boards']} */
  const boards = [];
  /** @type {Post[]} */
  const poles = [];
  const hit = { road: /** @type {any} */ (null), s: 0, d: 0, h: 0, edge: 0 };
  for (const road of ground.roads.roads) {
    if (road.def.fence !== 'rail') continue;
    const p = road.path;
    /** A spot past the edge, or null on a deck, in a junction or on a lot. */
    const spot = (/** @type {number} */ s, /** @type {number} */ side, /** @type {number} */ off) => {
      const q = p.sample(s);
      const reach = (road.hw + off) * side;
      const x = q.x + q.tz * reach;
      const z = q.z - q.tx * reach;
      const y = ground.hf.at(x, z);
      if (road.liftAt(s) > 0.3 || (ground.roads.query(x, z, hit, 2.5) && hit.edge < off - 0.4) || ground.roads.carriageway(x, z, 1.5, y)) return null;
      if (ground.flats.some((pad) => Math.hypot(pad.cx - x, pad.cz - z) < pad.hw + pad.hd && Math.abs((x - pad.cx) * pad.ux + (z - pad.cz) * pad.uz) < pad.hw + 3 && Math.abs((x - pad.cx) * pad.vx + (z - pad.cz) * pad.vz) < pad.hd + 3)) return null;
      return { x, y, z, yaw: Math.atan2(q.tx, q.tz) };
    };
    let last = -99;
    for (let s = 12; s < p.length - 12; s += 2) {
      const a = { ...p.sample(s - 9) };
      const b = p.sample(s + 9);
      const turn = Math.atan2(a.tz * b.tx - a.tx * b.tz, a.tx * b.tx + a.tz * b.tz);
      if (Math.abs(turn) < 18 / BOARD.radius) {
        if (s - last < POLE.every || road.heightAt(s) < POLE.from) continue;
        last = s;
        for (const side of [1, -1]) {
          const at = spot(s, side, POLE.off);
          if (at) poles.push(at);
        }
        continue;
      }
      if (s - last < BOARD.every) continue;
      last = s;
      // A turn to the left has its outside on the right.
      const side = turn > 0 ? -1 : 1;
      const at = spot(s, side, BOARD.off);
      if (at) boards.push({ ...at, yaw: at.yaw + (side * Math.PI) / 2 + Math.PI, left: turn > 0 });
    }
  }
  return { boards, poles };
}

/**
 * @param {import('../ground.js').Ground} ground
 * @param {import('../scatter.js').Circle[]} circles @param {import('../scatter.js').Box[]} boxes
 * @param {import('../scatter.js').BakeLight[]} lights
 * @param {import('../landmarks.js').Landmark[]} landmarks where the models stand
 * @returns {Okuyama}
 */
export function placeOkuyama(ground, circles, boxes, lights, landmarks) {
  const [low, high] = landmarks.filter((l) => l.model === ROPE.model);
  const mouth = (/** @type {import('../landmarks.js').Landmark} */ l) => {
    const [x, z] = toWorld(l, 0, ROPE.mouth[1]);
    return [x, l.y + ROPE.mouth[0], z];
  };
  const rope = line(ground, mouth(low), mouth(high), ROPE.at, ROPE.saddle);
  for (const p of rope.posts) lights.push({ x: p.x, y: p.y + 20, z: p.z, c: [1.4, 0.15, 0.1], range: 12, spot: 0 });

  const run = landmark('ski-lift');
  const foot = (/** @type {number[]} */ [x, z]) => [x, ground.hf.at(x, z) + 4.2, z];
  const n = Math.round(Math.hypot(run.to[0] - run.at[0], run.to[1] - run.at[1]) / LIFT.poles);
  const lift = line(ground, foot(run.at), foot(run.to), Array.from({ length: n - 1 }, (_, i) => (i + 1) / n), LIFT.saddle);
  lift.posts.forEach((p, i) => {
    if (i % 2 === 0) lights.push({ x: p.x + Math.cos(p.yaw) * 5, y: p.y + 9, z: p.z - Math.sin(p.yaw) * 5, c: [1.7, 1.8, 2.0], range: 34, spot: 0 });
  });

  const inn = /** @type {import('../landmarks.js').Landmark} */ (landmarks.find((l) => l.model === 'oku_ryokan'));
  const steam = [[21, 0.6, 0, 2.4], [21.8, 0.6, 1.4, 1.8], [-20.5, 6.8, -0.5, 2.0], [-19, 6.8, -0.5, 1.6]].map(([x, y, z, size]) => {
    const [wx, wz] = toWorld(inn, x, z);
    return [wx, inn.y + y, wz, size];
  });
  // Vents by the road through the village, where the hot water runs under gratings.
  const road = ground.roads.byId.get('oku');
  for (const [s, side] of [[1435, 1], [1500, -1], [1628, 1], [1668, -1], [1715, 1]]) {
    const q = road.path.sample(s);
    const off = (road.hw + 4.4) * side;
    const x = q.x + q.tz * off;
    const z = q.z - q.tx * off;
    steam.push([x, ground.hf.at(x, z) + 0.2, z, 1.5]);
  }

  const waters = RIVERS.map((r) => ribbon(ground, r));
  /** The cells under water and just beside it. */
  const wet = new Set();
  const cell = (/** @type {number} */ x, /** @type {number} */ z) => Math.floor(x / 4) * 100003 + Math.floor(z / 4);
  for (const { points } of waters) {
    for (const p of points) {
      const r = Math.max(...p.half) + 3;
      for (let a = -r; a <= r; a += 3) for (let b = -r; b <= r; b += 3) if (a * a + b * b <= r * r) wet.add(cell(p.x + a, p.z + b));
    }
  }
  return {
    waters,
    rope: { spans: rope.spans, pylons: rope.posts, sag: ROPE.sag, half: ROPE.half, yaw: rope.yaw },
    lift: { spans: lift.spans, poles: lift.posts, sag: LIFT.sag, half: LIFT.half, yaw: lift.yaw },
    steam,
    ...edges(ground),
    yards: ground.aprons.filter((a) => a.id.startsWith('ap-') && APRONS.some((d) => d.id === a.id)),
    covers: (x, z) => wet.has(cell(x, z)),
  };
}
