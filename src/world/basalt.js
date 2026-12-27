/**
 * A waterfall's cliff of basalt columns and the curtains of water that come over it (pure). Two horseshoes bitten into the mountain, one
 * above the other: the terrain is cut to their floors (`inBowl`, asked by the map's terrain shape), and the columns stand in the cut and cover
 * its edge, which the 8 m cells of the ground could only make a slope.
 */

import { clamp, lerp } from '../core/mathx.js';
import { makeRng } from '../core/rng.js';

/** @typedef {{ d0: number, rd: number, ru: number, floor: number, top: number, gap: number }} Bowl `d0` its middle over the road, `rd` and `ru` its reach away from the road and along it, `floor` its ground, `top` the lip, `gap` half the width of the water's notch */
/** @typedef {{ x: number, z: number, y0: number, y1: number, r: number, yaw: number, tint: number, wet: number }} Column */
/** @typedef {{ x: number, y: number, z: number, u: number, t: number }} CurtainPoint */
/** @typedef {{ id: string, cols: number, rows: number, points: CurtainPoint[], drop: number }} Curtain */

/** How far behind a cliff's face the ground is cut, meters: the columns fill it. */
const BEHIND = 8;
/** Rows of columns one behind the other, and the distance between two. */
const ROWS = 4;
const ROW = 1.75;
const STEP = 1.95;
/** How far round the horseshoe goes, radians from its middle. */
const ROUND = 1.75;

/** Whether the ground at `d` meters from the road and `u` along it is cut to this bowl's floor. @param {Bowl} b @param {number} d @param {number} u */
export const inBowl = (b, d, u) => d > 14 && Math.hypot(u / (b.ru + BEHIND), (d - b.d0) / (b.rd + BEHIND)) < 1;

/**
 * The columns: four rows along each horseshoe, up to the mountain behind them, and broken ones before their feet.
 * @param {import('./waters.js').FallWater} fall @param {(x: number, z: number) => number} natural the mountain before anything was cut
 * @param {(x: number, z: number) => number} ground the ground as it is
 * @returns {Column[]}
 */
export function basaltColumns(fall, natural, ground) {
  const rng = makeRng(4021);
  const place = (/** @type {number} */ u, /** @type {number} */ d) => ({ x: fall.roadX + fall.tx * u + fall.lx * d, z: fall.roadZ + fall.tz * u + fall.lz * d });
  /** @type {Column[]} */
  const out = [];
  const [low, high] = fall.bowls;
  for (const b of fall.bowls) {
    for (let row = -2; row < ROWS; row++) {
      const [ru, rd] = [b.ru + row * ROW, b.rd + row * ROW];
      for (let a = -ROUND + (row & 1 ? 0.5 : 0) * (STEP / ru); a < ROUND; a += STEP / Math.hypot(ru * Math.cos(a), rd * Math.sin(a))) {
        const [u, d] = [ru * Math.sin(a) + rng.range(-0.25, 0.25), b.d0 + rd * Math.cos(a) + rng.range(-0.25, 0.25)];
        const [nu, nd] = [Math.sin(a) / ru, Math.cos(a) / rd];
        const n = Math.hypot(nu, nd);
        const behind = place(u + (nu / n) * (BEHIND + 1 - row * ROW), d + (nd / n) * (BEHIND + 1 - row * ROW));
        const land = natural(behind.x, behind.z);
        const wide = b === low && inBowl(high, d + 3, u) ? Math.min(land, high.floor) : land;
        const notch = Math.abs(u) < b.gap && d > b.d0;
        let y1 = Math.min(wide, b.top + 5) + rng.range(-0.9, 0.7);
        if (notch) y1 = b.top - 0.35 - (row < 0 ? 0 : row * 0.02);
        if (row < 0) {
          if (Math.abs(u) < b.gap + 2.5 || !rng.chance(0.5)) continue;
          y1 = b.floor + (y1 - b.floor) * rng.range(0.05, row === -1 ? 0.42 : 0.18) + 0.5;
        }
        if (y1 < b.floor + 0.8 || d < 15) continue;
        const near = clamp(1 - (Math.abs(u) - b.gap) / 7, 0, 1) * (d > b.d0 ? 1 : 0);
        const at = place(u, d);
        out.push({ ...at, y0: Math.min(b.floor, ground(at.x, at.z)) - 1.5, y1, r: rng.range(1.02, 1.3), yaw: fall.yaw + rng.range(-0.2, 0.2), tint: rng.range(0.78, 1.2), wet: near });
      }
    }
  }
  return out;
}

/**
 * One sheet of water over each lip: it leaves the rock as water does, by its speed and its fall, and is folded, so that light lies on it unevenly.
 * And thin ones down the rock beside it. @param {import('./waters.js').FallWater} fall @param {number} before meters before the sheet, for a second one
 * @returns {Curtain[]}
 */
export function curtains(fall, before = 0) {
  const rng = makeRng(before ? 77 : 33);
  /** @type {Curtain[]} */
  const out = [];
  const add = (/** @type {string} */ id, /** @type {{ u: number, d: number, top: number, foot: number, width: number, speed: number, cols: number, spread: number }} */ s) => {
    const rows = 14;
    const drop = s.top - s.foot;
    const time = Math.sqrt((2 * drop) / 9.81);
    const folds = Array.from({ length: s.cols + 1 }, () => [rng.range(-1, 1), rng.range(-1, 1), rng.range(-1, 1)]);
    /** @type {CurtainPoint[]} */
    const points = [];
    for (let r = 0; r <= rows; r++) {
      const t = r / rows;
      const fell = Math.sqrt(t);
      for (let c = 0; c <= s.cols; c++) {
        const k = (c / s.cols) * 2 - 1;
        const [f0, f1, f2] = folds[c];
        const u = s.u + k * (s.width / 2) * lerp(1, s.spread, t) + f1 * 0.45 * t;
        const d = s.d - s.speed * time * fell - before - (f0 * 0.75 + f2 * 0.35 * Math.sin(t * 7 + c)) * t - (1 - k * k) * 0.6 * fell;
        points.push({ x: fall.roadX + fall.tx * u + fall.lx * d, z: fall.roadZ + fall.tz * u + fall.lz * d, y: s.top - drop * t, u: c / s.cols, t });
      }
    }
    out.push({ id, cols: s.cols, rows, points, drop });
  };
  for (const b of fall.bowls) {
    const face = b.d0 + b.rd - 0.9;
    const main = b === fall.bowls[0] ? 1 : 0;
    add(main ? 'lower' : 'upper', { u: 0, d: face, top: b.top + 0.1, foot: main ? fall.foot : b.floor, width: b.gap * 2 - 0.6, speed: main ? 2.4 : 2.1, cols: 14, spread: main ? 1.22 : 1.35 });
    if (before) continue;
    for (const [side, from] of [[1, 3.4], [-1, 4.6], [1, 8.2], [-1, 9.6]]) {
      const u = side * (b.gap + from);
      const d = b.d0 + b.rd * Math.sqrt(Math.max(0, 1 - (u / b.ru) ** 2)) - 1.35;
      const at = { x: fall.roadX + fall.tx * u + fall.lx * (d + 1.6), z: fall.roadZ + fall.tz * u + fall.lz * (d + 1.6) };
      const rock = (fall.columns ?? []).filter((k) => k.y1 > b.floor + 1.5 && k.y0 < b.floor && Math.hypot(k.x - at.x, k.z - at.z) < 1.9);
      if (!rock.length) continue;
      add(`side${side * from}`, { u, d, top: Math.min(...rock.map((k) => k.y1)) - 0.2, foot: b.floor, width: rng.range(0.8, 1.9), speed: 0.25, cols: 3, spread: 1.5 });
    }
  }
  return out;
}
