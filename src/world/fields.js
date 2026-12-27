/**
 * The valley's fields: the map's `rice-plain`, `rice-terraces` and `tea-terraces` landmarks and its `FIELDS`
 * (a map without them has none), and the hamlet circles. Rice in five states with canals between, tea on the
 * slopes, vegetables, greenhouses, orchards, and what stands about in them. Pure.
 */

import { makeRng, valueNoise } from '../core/rng.js';
import * as layout from './layout.js';

/** Only Kuroshio names these; the old island's layout has neither. */
const MAP = /** @type {any} */ (layout);
/** @type {{ id: string, at: number[], r: number, houses: number }[]} */
export const HAMLETS = MAP.HAMLETS || [];

/** The hamlet whose circle holds (x, z), if any. @param {number} x @param {number} z */
export function hamletAt(x, z) {
  return HAMLETS.find((h) => Math.hypot(x - h.at[0], z - h.at[1]) < h.r);
}

/** What the three oldest fields grow; the map's other ones say it themselves. @type {Record<string, string>} */
const CROPS = { 'rice-plain': 'rice', 'rice-terraces': 'terrace', 'tea-terraces': 'tea' };
/** Plot size by crop, meters across and along the road beside the field. @type {Record<string, [number, number]>} */
const PLOTS = { rice: [40, 90], terrace: [14, 60], vegetables: [22, 48] };
export const DIKE = { w: 0.8, h: 0.35 };
export const TEA = { gap: 2.6, piece: 6, fanEvery: 60, mast: 6 };
/** Plot states by index: rice flooded, young, ripe and cut, then cabbages, leeks and bare soil. */
export const STATE = { flooded: 0, young: 1, ripe: 2, cut: 3, cabbage: 4, leek: 5, soil: 6 };
/** Weights of the states out of 100, by crop. @type {Record<string, number[]>} */
const WEIGHTS = { rice: [27, 26, 29, 18], terrace: [30, 40, 30], vegetables: [0, 0, 0, 0, 44, 36, 20] };
/** Every so many plots across, a canal of this width runs beside the dike. */
export const CANAL = { every: 3, w: 2.6 };
/** Greenhouses: tunnels of this width and length, this far apart. */
export const HOUSE = { w: 7.2, d: 34, h: 3.3, gap: 4.2 };
const ORCHARD = { row: 7.5, every: 5.5 };
const MARK = 5;

/**
 * A square-ish piece of a plot, `w` by `d`, turned by `yaw`. `edges` marks the sides on the plot's
 * border, which carry a dike: 1 -u, 2 +u, 4 -v, 8 +v.
 * @typedef {{ x: number, z: number, yaw: number, w: number, d: number, state: number, edges: number }} Cell
 * @typedef {{ x: number, y: number, z: number, yaw: number }} Prop
 * @typedef {{ x: number, y: number, z: number, yaw: number, pitch: number, len: number }} Hedge
 */

/**
 * @param {import('./ground.js').Ground} ground
 * @param {{ x: number, z: number, w: number, d: number, yaw: number }[]} buildings
 * @param {import('./scatter.js').Circle[]} circles the fan poles are added
 * @param {(x: number, z: number, margin: number) => boolean} clear off every road and forecourt by `margin`
 */
export function placeFields(ground, buildings, circles, clear) {
  const rng = makeRng(layout.SEED ^ 0xf1e1);
  const hf = ground.hf;
  /** @type {Cell[]} */
  const cells = [];
  /** Canals, each piece `w` by `d` like a cell. @type {{ x: number, z: number, yaw: number, w: number, d: number }[]} */
  const canals = [];
  /** @type {Prop[]} */
  const houses = [];
  /** @type {import('./forest.js').Tree[]} */
  const orchard = [];
  /** Racks of drying rice on cut plots, scarecrows in the ripe ones, tin sheds at the corners. @type {Record<'racks' | 'scarecrows' | 'sheds', Prop[]>} */
  const props = { racks: [], scarecrows: [], sheds: [] };
  /** @type {Hedge[]} */
  const tea = [];
  /** @type {{ x: number, y: number, z: number, yaw: number }[]} */
  const fans = [];
  const marks = new Set();
  const key = (/** @type {number} */ x, /** @type {number} */ z) => Math.floor(x / MARK) * 100003 + Math.floor(z / MARK);
  /** True on a plot or a tea row: nothing else is planted there. */
  const covers = (/** @type {number} */ x, /** @type {number} */ z) => marks.has(key(x, z));
  /** Ground under the orchards, where only their own trees grow. */
  const rows = new Set();
  const planted = (/** @type {number} */ x, /** @type {number} */ z) => rows.has(key(x, z));

  const BCELL = 64;
  const near = new Map();
  for (const b of buildings) {
    const k = `${Math.floor(b.x / BCELL)},${Math.floor(b.z / BCELL)}`;
    if (!near.has(k)) near.set(k, []);
    near.get(k).push(b);
  }
  const built = (/** @type {number} */ x, /** @type {number} */ z) => {
    for (let i = -1; i <= 1; i++) {
      for (let j = -1; j <= 1; j++) {
        for (const b of near.get(`${Math.floor(x / BCELL) + i},${Math.floor(z / BCELL) + j}`) || []) {
          const c = Math.cos(b.yaw);
          const s = Math.sin(b.yaw);
          const u = (x - b.x) * c - (z - b.z) * s;
          const v = (x - b.x) * s + (z - b.z) * c;
          if (Math.abs(u) < b.w / 2 + 4 && Math.abs(v) < b.d / 2 + 4) return true;
        }
      }
    }
    return false;
  };
  const waters = ground.waters;
  const dry = (/** @type {number} */ x, /** @type {number} */ z) =>
    !waters || (!waters.covers(x, z) && !waters.covers(x + 2, z) && !waters.covers(x - 2, z) && !waters.covers(x, z + 2) && !waters.covers(x, z - 2));
  const free = (/** @type {number} */ x, /** @type {number} */ z, /** @type {number} */ slope) =>
    hf.at(x, z) > layout.WATER_LEVEL + 0.6 &&
    dry(x, z) &&
    Math.hypot(hf.at(x + 3, z) - hf.at(x - 3, z), hf.at(x, z + 3) - hf.at(x, z - 3)) / 6 <= slope &&
    !built(x, z) && clear(x, z, 5);

  for (const mark of /** @type {{ id: string, at: number[], size: number[], crop?: string, road?: string }[]} */ ([...(MAP.LANDMARKS || []), ...(MAP.FIELDS || [])])) {
    const crop = mark.crop || CROPS[mark.id];
    if (!crop) continue;
    const plot = PLOTS[crop];
    let best = Infinity;
    let yaw = 0;
    for (const road of ground.roads.roads) {
      if (mark.road && road.id !== mark.road) continue;
      const q = road.path.sample(road.path.nearest(mark.at[0], mark.at[1]).s);
      const dist = Math.hypot(q.x - mark.at[0], q.z - mark.at[1]);
      if (dist < best) {
        best = dist;
        yaw = Math.atan2(q.tx, q.tz);
      }
    }
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    const [W, D] = mark.size;
    const world = (/** @type {number} */ u, /** @type {number} */ v) => /** @type {[number, number]} */ ([mark.at[0] + u * c + v * s, mark.at[1] - u * s + v * c]);

    /** The field's outline, round at the corners and ragged, so that no field ends in the box it was drawn with. */
    const outline = (/** @type {number} */ u, /** @type {number} */ v) => {
      const [x, z] = world(u, v);
      return (u / (W / 2)) ** 4 + (v / (D / 2)) ** 4 < 1.25 - 0.85 * valueNoise(x * 0.011, z * 0.011, 57);
    };

    if (plot) {
      const [pw, pd] = plot;
      const nu = Math.ceil(pw / 10);
      const nv = Math.ceil(pd / 10);
      const cw = pw / nu;
      const cd = pd / nv;
      let column = 0;
      for (let u0 = -W / 2; u0 + pw <= W / 2; u0 += pw + DIKE.w) {
        const canal = crop === 'rice' && mark.crop && ++column % CANAL.every === 0;
        if (canal) u0 += CANAL.w + DIKE.w * 2;
        for (let v0 = -D / 2; v0 + pd <= D / 2; v0 += pd + DIKE.w) {
          let r = rng.next() * 100;
          const state = WEIGHTS[crop].findIndex((w) => (r -= w) < 0);
          // Where two fields overlap, the first one keeps its plots.
          if (!outline(u0 + pw / 2, v0 + pd / 2) || (mark.crop && covers(...world(u0 + pw / 2, v0 + pd / 2)))) continue;
          const open = Array.from({ length: nu * nv }, (_, k) => [-0.5, 0, 0.5].every((a) => [-0.5, 0, 0.5].every((b) => {
            const [x, z] = world(u0 + ((k % nu) + 0.5 + a) * cw, v0 + (Math.floor(k / nu) + 0.5 + b) * cd);
            return free(x, z, 0.25);
          })));
          const at = (/** @type {number} */ i, /** @type {number} */ j) => i >= 0 && j >= 0 && i < nu && j < nv && open[j * nu + i];
          for (let i = 0; i < nu; i++) {
            for (let j = 0; j < nv; j++) {
              if (!at(i, j)) continue;
              const uc = u0 + (i + 0.5) * cw;
              const vc = v0 + (j + 0.5) * cd;
              const [x, z] = world(uc, vc);
              cells.push({ x, z, yaw, w: cw, d: cd, state, edges: (at(i - 1, j) ? 0 : 1) | (at(i + 1, j) ? 0 : 2) | (at(i, j - 1) ? 0 : 4) | (at(i, j + 1) ? 0 : 8) });
              for (let a = 0; a < cw + MARK / 2; a += MARK / 2) {
                for (let b = 0; b < cd + MARK / 2; b += MARK / 2) marks.add(key(...world(uc - cw / 2 + Math.min(a, cw), vc - cd / 2 + Math.min(b, cd))));
              }
            }
          }
          if (canal) {
            for (let j = 0; j < nv; j++) {
              if (!at(0, j)) continue;
              const [x, z] = world(u0 - CANAL.w / 2 - DIKE.w, v0 + (j + 0.5) * cd);
              if (free(x, z, 0.25)) canals.push({ x, z, yaw, w: CANAL.w, d: cd + (j === nv - 1 ? DIKE.w : 0) });
            }
          }
          if (!mark.crop || !open.every(Boolean)) continue;
          /** @param {Prop[]} list @param {number} u @param {number} v @param {number} turn */
          const put = (list, u, v, turn) => {
            const [x, z] = world(u0 + u, v0 + v);
            list.push({ x, y: hf.at(x, z), z, yaw: yaw + turn });
          };
          if (state === STATE.cut) for (let v = 14; v < pd - 8; v += 24) put(props.racks, pw * rng.range(0.35, 0.65), v, rng.range(-0.1, 0.1));
          if (state === STATE.ripe && rng.chance(0.5)) put(props.scarecrows, pw * rng.range(0.3, 0.7), pd * rng.range(0.2, 0.8), rng.range(-0.8, 0.8));
          if (rng.chance(crop === 'vegetables' ? 0.3 : 0.12)) put(props.sheds, 3, 3.4, rng.pick([0, Math.PI / 2, Math.PI]));
        }
      }
      continue;
    }

    if (crop === 'greenhouses') {
      for (let u = -W / 2 + HOUSE.w / 2; u < W / 2; u += HOUSE.w + HOUSE.gap) {
        for (let v = -D / 2 + HOUSE.d / 2; v + HOUSE.d / 2 <= D / 2; v += HOUSE.d + 9) {
          if (covers(...world(u, v))) continue;
          const corners = [-0.6, 0, 0.6].flatMap((a) => [-0.55, 0, 0.55].map((b) => world(u + a * HOUSE.w, v + b * HOUSE.d)));
          const hs = corners.map((p) => hf.at(p[0], p[1]));
          if (!corners.every((p) => free(p[0], p[1], 0.16)) || Math.max(...hs) - Math.min(...hs) > 2.4) continue;
          const [x, z] = world(u, v);
          houses.push({ x, y: hs.reduce((a, b) => a + b, 0) / hs.length, z, yaw });
          for (let a = -HOUSE.w / 2 - 2; a <= HOUSE.w / 2 + 2; a += MARK / 2) for (let b = -HOUSE.d / 2 - 2; b <= HOUSE.d / 2 + 2; b += MARK / 2) marks.add(key(...world(u + a, v + b)));
        }
      }
      continue;
    }

    if (crop === 'orchard') {
      for (let u = -W / 2; u < W / 2; u += ORCHARD.row) {
        for (let v = -D / 2; v < D / 2; v += ORCHARD.every) {
          const [x, z] = world(u + rng.range(-0.4, 0.4), v + rng.range(-0.4, 0.4));
          if (!outline(u, v) || !free(x, z, 0.4) || covers(x, z)) continue;
          // Persimmons: small round trees, orange with fruit.
          orchard.push({ x, y: hf.at(x, z) - 0.15, z, s: rng.range(0.4, 0.52), kind: 1, tint: rng.range(0.95, 1.2), hue: rng.range(0.89, 1) });
          for (let a = -5; a <= 5; a += MARK / 2) for (let b = -5; b <= 5; b += MARK / 2) rows.add(key(x + a, z + b));
        }
      }
      continue;
    }

    // Tea: each row is traced along the contour from a seed, 6 m at a time, keeping 2.6 m from the others.
    const taken = new Map();
    const crowded = (/** @type {number} */ x, /** @type {number} */ z) => {
      for (let i = -1; i <= 1; i++) {
        for (let j = -1; j <= 1; j++) {
          for (const p of taken.get(`${Math.floor(x / 4) + i},${Math.floor(z / 4) + j}`) || []) if (Math.hypot(p[0] - x, p[1] - z) < TEA.gap * 0.9) return true;
        }
      }
      return false;
    };
    const inside = (/** @type {number} */ x, /** @type {number} */ z) => {
      const dx = x - mark.at[0];
      const dz = z - mark.at[1];
      return outline(dx * c - dz * s, dx * s + dz * c);
    };
    const along = (/** @type {number} */ x, /** @type {number} */ z) => {
      const gx = hf.at(x + 8, z) - hf.at(x - 8, z);
      const gz = hf.at(x, z + 8) - hf.at(x, z - 8);
      const l = Math.hypot(gx, gz);
      return l < 0.05 ? [s, c] : [-gz / l, gx / l];
    };
    for (let u = -W / 2; u < W / 2; u += TEA.gap) {
      for (let v = -D / 2; v < D / 2; v += TEA.piece) {
        for (const dir of [1, -1]) {
          let [x, z] = world(u, v);
          const made = [];
          for (let k = 0; k < 60; k++) {
            const [tx, tz] = along(x, z);
            const nx = x + tx * TEA.piece * dir;
            const nz = z + tz * TEA.piece * dir;
            const mx = (x + nx) / 2;
            const mz = (z + nz) / 2;
            if (![[x, z], [mx, mz], [nx, nz]].every((p) => inside(p[0], p[1]) && !crowded(p[0], p[1]) && free(p[0], p[1], 0.35))) break;
            const rise = hf.at(nx, nz) - hf.at(x, z);
            tea.push({ x: mx, y: (hf.at(x, z) + hf.at(nx, nz)) / 2, z: mz, yaw: Math.atan2(nx - x, nz - z), pitch: -Math.atan2(rise, TEA.piece), len: Math.hypot(TEA.piece, rise) });
            made.push([x, z], [mx, mz]);
            x = nx;
            z = nz;
          }
          // Added after the row so it does not crowd itself.
          for (const p of made) {
            const k = `${Math.floor(p[0] / 4)},${Math.floor(p[1] / 4)}`;
            if (!taken.has(k)) taken.set(k, []);
            taken.get(k).push(p);
            for (let a = -2; a <= 2; a += 2) for (let b = -2; b <= 2; b += 2) marks.add(key(p[0] + a, p[1] + b));
          }
        }
      }
    }
    for (let u = -W / 2 + 30; u < W / 2; u += TEA.fanEvery) {
      for (let v = -D / 2 + 30; v < D / 2; v += TEA.fanEvery) {
        const [x, z] = world(u, v);
        if (!free(x, z, 0.35)) continue;
        const y = hf.at(x, z);
        fans.push({ x, y, z, yaw: rng.range(0, Math.PI * 2) });
        circles.push({ x, z, r: 0.15, y0: y - 0.3, y1: y + TEA.mast });
      }
    }
  }
  return { cells, canals, houses, orchard, props, tea, fans, covers, planted };
}
