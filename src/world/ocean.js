/**
 * Pure ocean constants, swell math, depth bands, sea fog, foam timing and the three-ring ocean
 * mesh shared by `build-ocean.js` and `tests/ocean.test.mjs`. No three.js, no DOM.
 *
 * Wave headings use `(sin yaw, -cos yaw)` so the primary swell at yaw `-0.80` travels north-west
 * into the shore. `innerHalf` is 336 m (7 * 48 m) instead of 480 m so the 12 m inner grid, the
 * 48 m ring to 1,392 m and the outer ring to 4,000 m stay under 14,000 triangles (13,248) with
 * zero T-junctions between rings.
 */

import { clamp, lerp, smoothstep } from '../core/mathx.js';

export const SWELL = /** @type {const} */ ([
  { amp: 0.45, length: 90, speed: 9, yaw: -0.8 },
  { amp: 0.18, length: 37, speed: 6, yaw: -0.25 },
  { amp: 0.07, length: 14, speed: 4, yaw: -1.4 },
]);

export const SWELL_SHALLOW = 0.25;
export const SWELL_DEPTH_MIN = 2;
export const SWELL_DEPTH_MAX = 6;
export const SWELL_STORM_ADD = 0.8;

export const DEPTH_BANDS = /** @type {const} */ ([1.5, 4, 9]);
export const BAND_DITHER_WIDTH = 1;

export const BAND_COLORS = /** @type {const} */ ({
  day: /** @type {const} */ ([0x5fa8a0, 0x2f7f8c, 0x1b5a78, 0x123f62]),
  night: /** @type {const} */ ([0x17323a, 0x0f2633, 0x0a1b2a, 0x07121e]),
});

export const FACET_RANGE = 0.12;
export const FACET_STEPS = 4;
export const FACET_SLOPE = 0.08;

export const FOAM_COLOR = /** @type {const} */ ({ day: 0xdfeaea, night: 0x6f8790 });
export const FOAM_BASE = 0.35;
export const FOAM_AMP = 0.25;
export const FOAM_PERIOD = 7;
export const FOAM_MIN_DEPTH = -0.15;
export const FOAM_NOISE_SIZE = 64;
export const FOAM_NOISE_TILE = 11;
export const FOAM_NOISE_CUT = 0.45;
export const FOAM_LINE2_OFFSET = 0.5;
export const FOAM_LINE2_WIDTH = 0.12;
export const FOAM_LINE2_ALPHA = 0.4;

export const LAKE_INLAND = 60;

export const GLINT_COLOR = /** @type {const} */ ({ moon: 0xcfe0ff, sun: 0xfff2c8 });
export const GLINT_DEG = 14;
export const GLINT_MIN = 40;
export const GLINT_MAX = 900;
export const GLINT_CELL = 3;
export const GLINT_HZ = 6;
export const GLINT_CUT = 0.965;

export const SMEAR_RANGE = 60;
export const SMEAR_WIDTH = 1.5;
export const SMEAR_LENGTH = 18;
export const SMEAR_ALPHA = 0.35;

export const RAIN_BAND_DIM = 0.85;
export const RAIN_RIPPLE_CELL = 3;
export const RAIN_RIPPLE_HZ = 4;
export const RAIN_RIPPLE_MAX = 60;

export const SEA_FOG_DRY = /** @type {const} */ ({ near: 300, far: 1600 });
export const SEA_FOG_STORM = /** @type {const} */ ({ near: 90, far: 420 });

export const OUTLINE_STEP = 40;
export const OUTLINE_INLAND = 60;
export const OUTLINE_MIN_HEIGHT = 6;
export const OUTLINE_FADE_IN_START = 380;
export const OUTLINE_FADE_IN_END = 440;
export const OUTLINE_HALF_MIX = 900;
export const OUTLINE_GONE = 1600;

export const DEPTH_TEX_SIZE = 512;
export const DEPTH_OUTSIDE = 20;

export const OCEAN_GRID = /** @type {const} */ ({
  innerCell: 12,
  innerHalf: 336,
  midCell: 48,
  midHalf: 1392,
  outerHalf: 4000,
});

export const SWELL_FLAT_START = OCEAN_GRID.midHalf - OCEAN_GRID.midCell * 2;
export const TIME_WRAP = 420;

/**
 * Travel direction `[dx, dz]` for a swell heading in radians.
 * @param {number} yaw
 * @returns {[number, number]}
 */
export function swellDir(yaw) {
  return [Math.sin(yaw), -Math.cos(yaw)];
}

/**
 * Vertical swell displacement in meters at world `(x, z)` and time `t`.
 * @param {number} x
 * @param {number} z
 * @param {number} t
 * @param {number} depth meters below sea level (positive in water)
 * @param {number} [storm] 0 clear to 1 storm
 */
export function swellAt(x, z, t, depth, storm = 0) {
  let sum = 0;
  for (let i = 0; i < SWELL.length; i++) {
    const w = SWELL[i];
    const [dx, dz] = swellDir(w.yaw);
    const k = (2 * Math.PI) / w.length;
    sum += w.amp * Math.sin(k * (x * dx + z * dz) - k * w.speed * t);
  }
  const depthScale = lerp(SWELL_SHALLOW, 1, smoothstep(SWELL_DEPTH_MIN, SWELL_DEPTH_MAX, depth));
  const stormScale = 1 + SWELL_STORM_ADD * clamp(storm, 0, 1);
  return sum * depthScale * stormScale;
}

/**
 * Hard depth band index: 0 (< 1.5 m), 1 (< 4 m), 2 (< 9 m), 3 (>= 9 m).
 * @param {number} depth
 * @returns {0 | 1 | 2 | 3}
 */
export function depthBand(depth) {
  if (depth < DEPTH_BANDS[0]) return 0;
  if (depth < DEPTH_BANDS[1]) return 1;
  if (depth < DEPTH_BANDS[2]) return 2;
  return 3;
}

/**
 * Sea fog start and full distances in meters for a storm level in `[0, 1]`.
 * @param {number} [storm]
 * @returns {{ near: number, far: number }}
 */
export function seaFog(storm = 0) {
  const t = clamp(storm, 0, 1);
  return {
    near: lerp(SEA_FOG_DRY.near, SEA_FOG_STORM.near, t),
    far: lerp(SEA_FOG_DRY.far, SEA_FOG_STORM.far, t),
  };
}

/**
 * Inner foam line outer depth threshold in meters at time `t`.
 * @param {number} t
 */
export function foamDepth(t) {
  return FOAM_BASE + FOAM_AMP * Math.sin((2 * Math.PI * t) / FOAM_PERIOD);
}

/**
 * Generates the three-ring ocean mesh centered at the origin with shared boundary vertices so no
 * crack or T-junction forms between rings, and all triangles wound `+Y` upward.
 * @returns {{ positions: Float32Array, indices: Uint16Array, vertices: number, triangles: number }}
 */
export function oceanGrid() {
  const c0 = OCEAN_GRID.innerCell;
  const h0 = OCEAN_GRID.innerHalf;
  const c1 = OCEAN_GRID.midCell;
  const h1 = OCEAN_GRID.midHalf;
  const h2 = OCEAN_GRID.outerHalf;
  const sub = c1 / c0;
  const n0 = (h0 * 2) / c0;
  const m0 = (h0 * 2) / c1;
  const n1 = (h1 * 2) / c1;
  const off = (n1 - m0) / 2;

  /** @type {number[]} */
  const pos = [];
  /** @type {number[]} */
  const idx = [];
  /** @type {Map<number, number>} */
  const map = new Map();

  /** @param {number} x @param {number} z */
  const vert = (x, z) => {
    const key = (x + 8192) * 16384 + (z + 8192);
    let id = map.get(key);
    if (id === undefined) {
      id = pos.length / 3;
      pos.push(x, 0, z);
      map.set(key, id);
    }
    return id;
  };

  /** @param {number} a @param {number} b @param {number} c */
  const tri = (a, b, c) => {
    const ax = pos[a * 3];
    const az = pos[a * 3 + 2];
    const bx = pos[b * 3];
    const bz = pos[b * 3 + 2];
    const cx = pos[c * 3];
    const cz = pos[c * 3 + 2];
    const crossY = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
    if (crossY > 0) idx.push(a, b, c);
    else if (crossY < 0) idx.push(a, c, b);
  };

  /** @param {number} nw @param {number} sw @param {number} se @param {number} ne */
  const quad = (nw, sw, se, ne) => {
    tri(nw, sw, se);
    tri(nw, se, ne);
  };

  for (let j = 0; j < n0; j++) {
    for (let i = 0; i < n0; i++) {
      const x0 = -h0 + i * c0;
      const z0 = -h0 + j * c0;
      quad(vert(x0, z0), vert(x0, z0 + c0), vert(x0 + c0, z0 + c0), vert(x0 + c0, z0));
    }
  }

  for (let j = 0; j < n1; j++) {
    for (let i = 0; i < n1; i++) {
      if (i >= off && i < off + m0 && j >= off && j < off + m0) continue;
      const x0 = -h1 + i * c1;
      const z0 = -h1 + j * c1;
      const x1 = x0 + c1;
      const z1 = z0 + c1;
      if (j === off - 1 && i >= off && i < off + m0) {
        const s = [];
        for (let k = 0; k <= sub; k++) s.push(vert(x0 + k * c0, z1));
        const nw = vert(x0, z0);
        const ne = vert(x1, z0);
        tri(s[0], nw, s[1]);
        tri(s[1], nw, s[2]);
        tri(s[2], nw, ne);
        tri(s[2], ne, s[3]);
        tri(s[3], ne, s[4]);
      } else if (j === off + m0 && i >= off && i < off + m0) {
        const n = [];
        for (let k = 0; k <= sub; k++) n.push(vert(x0 + k * c0, z0));
        const sw = vert(x0, z1);
        const se = vert(x1, z1);
        tri(n[0], sw, n[1]);
        tri(n[1], sw, n[2]);
        tri(n[2], sw, se);
        tri(n[2], se, n[3]);
        tri(n[3], se, n[4]);
      } else if (i === off - 1 && j >= off && j < off + m0) {
        const e = [];
        for (let k = 0; k <= sub; k++) e.push(vert(x1, z0 + k * c0));
        const nw = vert(x0, z0);
        const sw = vert(x0, z1);
        tri(e[0], nw, e[1]);
        tri(e[1], nw, e[2]);
        tri(e[2], nw, sw);
        tri(e[2], sw, e[3]);
        tri(e[3], sw, e[4]);
      } else if (i === off + m0 && j >= off && j < off + m0) {
        const w = [];
        for (let k = 0; k <= sub; k++) w.push(vert(x0, z0 + k * c0));
        const ne = vert(x1, z0);
        const se = vert(x1, z1);
        tri(w[0], ne, w[1]);
        tri(w[1], ne, w[2]);
        tri(w[2], ne, se);
        tri(w[2], se, w[3]);
        tri(w[3], se, w[4]);
      } else {
        quad(vert(x0, z0), vert(x0, z1), vert(x1, z1), vert(x1, z0));
      }
    }
  }

  for (let i = 0; i < n1; i++) {
    const x0 = -h1 + i * c1;
    const x1 = x0 + c1;
    quad(vert(x0, -h2), vert(x0, -h1), vert(x1, -h1), vert(x1, -h2));
    quad(vert(x0, h1), vert(x0, h2), vert(x1, h2), vert(x1, h1));
  }
  for (let j = 0; j < n1; j++) {
    const z0 = -h1 + j * c1;
    const z1 = z0 + c1;
    quad(vert(-h2, z0), vert(-h2, z1), vert(-h1, z1), vert(-h1, z0));
    quad(vert(h1, z0), vert(h1, z1), vert(h2, z1), vert(h2, z0));
  }
  quad(vert(-h2, -h2), vert(-h2, -h1), vert(-h1, -h1), vert(-h1, -h2));
  quad(vert(h1, -h2), vert(h1, -h1), vert(h2, -h1), vert(h2, -h2));
  quad(vert(-h2, h1), vert(-h2, h2), vert(-h1, h2), vert(-h1, h1));
  quad(vert(h1, h1), vert(h1, h2), vert(h2, h2), vert(h2, h1));

  return {
    positions: new Float32Array(pos),
    indices: new Uint16Array(idx),
    vertices: pos.length / 3,
    triangles: idx.length / 3,
  };
}
