/**
 * Pure placement descriptors for what moves and hangs in TALA: banderitas, laundry,
 * basketball half court, small church with blue neon cross, fish market, and boatyard.
 * Each function takes `{ x, y, z, yaw, seed, ... }` and returns shapes, colliders and lights.
 * Nothing is placed on the map here.
 */

import { makeRng } from '../core/rng.js';

/** @typedef {import('./scatter.js').Circle} Circle */
/** @typedef {import('./scatter.js').Box} Box */
/** @typedef {import('./scatter.js').BakeLight} BakeLight */
/** @typedef {[number, number, number]} V3 */
/**
 * @typedef {{
 *   x: number, y: number, z: number, yaw?: number, seed?: number,
 *   hw?: number, walk?: number, side?: number, rows?: number, sag?: number, span?: number, alleyHw?: number,
 *   firecrackerId?: number
 * }} LifePlace
 */
/** @typedef {{ x: number, y: number, z: number, size: number, color: number[], far: number, welder?: boolean }} LifeGlow */
/** @typedef {{ x: number, y: number, z: number, lightIndex: number }} WelderSpot */
/**
 * @typedef {{
 *   type: 'box' | 'cyl' | 'sphere' | 'quad' | 'tri' | 'line' | 'flag' | 'sign' | 'weld',
 *   part: 'solid' | 'glow' | 'cross' | 'cloth' | 'sign' | 'weld' | 'line' | 'ground',
 *   color: number,
 *   x?: number, y?: number, z?: number, sx?: number, sy?: number, sz?: number,
 *   r?: number, r2?: number, len?: number, sides?: number, axis?: 'x' | 'y' | 'z',
 *   a?: V3, b?: V3, c?: V3, d?: V3, sway?: number[], phase?: number, text?: string,
 *   bg?: string, border?: string, ink?: string, vertical?: boolean, double?: boolean,
 *   rotX?: number, rotY?: number, rotZ?: number, hung?: boolean
 * }} LifeShape
 */
/**
 * @typedef {{
 *   kind: 'banderitas' | 'laundry' | 'court' | 'church' | 'market' | 'boatyard' | 'gate' | 'lanterns' | 'signs' | 'firecrackers',
 *   x: number, y: number, z: number, yaw: number, seed: number,
 *   shapes: LifeShape[], circles: Circle[], boxes: Box[], lights: BakeLight[],
 *   glows: LifeGlow[], welders: WelderSpot[], crossFar?: number, firecrackerId?: number
 * }} PlacedLife
 */

export const STREET_LIFE_KINDS = /** @type {const} */ (['banderitas', 'laundry', 'court', 'church', 'market', 'boatyard', 'gate', 'lanterns', 'signs', 'firecrackers']);
export const BANDERITAS_COLORS = [0xe63028, 0xf5c418, 0x1e78d6, 0x26a856, 0xe84ca2];
export const CHURCH_CROSS_RANGE = 600;
export const RYUMON_GATE_TEXT = '龍門街';
export const RYUMON_SIDE_SIGNS = ['茶樓', '酒家', '麵館', '藥堂', '當押', '烤鴨', '點心', '中華', '金軒', '順昌', '隆興', '福記', '粥粉', '肉軒', '新園', '廣東'];
export const GATE_HEIGHT = 9.0;
export const GATE_CLEAR = 5.65;
const LAUNDRY_COLORS = [0xf2f0ea, 0xd8e4f0, 0xc96256, 0x4e74a8, 0xede0a8, 0x689e82, 0xe08ea4, 0x4a5260];

/** Transforms a local point into world space using `(place.x, place.y, place.z, place.yaw)`. @param {LifePlace} p @param {number} lx @param {number} ly @param {number} lz @returns {V3} */
function toWorld(p, lx, ly, lz) {
  const yaw = p.yaw ?? 0;
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  return [p.x + lx * c + lz * s, p.y + ly, p.z - lx * s + lz * c];
}

/** @param {LifePlace} p @param {number} lx @param {number} ly @param {number} lz @param {number} r @param {number} y0 @param {number} y1 @returns {Circle} */
function worldCircle(p, lx, ly, lz, r, y0, y1) {
  const [x, y, z] = toWorld(p, lx, ly, lz);
  return { x, z, r, y0: y + y0, y1: y + y1 };
}

/** @param {LifePlace} p @param {number} lx @param {number} lz @param {number} hx @param {number} hz @param {number} y0 @param {number} y1 @param {number} [sight] @returns {Box} */
function worldBox(p, lx, lz, hx, hz, y0, y1, sight) {
  const [x, y, z] = toWorld(p, lx, 0, lz);
  return sight !== undefined
    ? { x, z, hx, hz, yaw: p.yaw ?? 0, y0: y + y0, y1: y + y1, sight: y + sight }
    : { x, z, hx, hz, yaw: p.yaw ?? 0, y0: y + y0, y1: y + y1 };
}

/** @param {LifePlace} p @param {number} lx @param {number} ly @param {number} lz @param {number[]} c @param {number} range @param {number} [spot] @param {boolean} [flicker] @returns {BakeLight} */
function worldLight(p, lx, ly, lz, c, range, spot = 0, flicker = false) {
  const [x, y, z] = toWorld(p, lx, ly, lz);
  return flicker ? { x, y, z, c, range, spot, flicker: true } : { x, y, z, c, range, spot };
}

/** @param {LifePlace} p @param {number} lx @param {number} ly @param {number} lz @param {number} size @param {number[]} color @param {number} far @param {boolean} [welder] @returns {LifeGlow} */
function worldGlow(p, lx, ly, lz, size, color, far, welder = false) {
  const [x, y, z] = toWorld(p, lx, ly, lz);
  return welder ? { x, y, z, size, color, far, welder: true } : { x, y, z, size, color, far };
}

/** @param {LifePlace} p @param {PlacedLife['kind']} kind @returns {PlacedLife} */
function blank(p, kind) {
  return {
    kind, x: p.x, y: p.y, z: p.z, yaw: p.yaw ?? 0, seed: p.seed ?? 1,
    shapes: [], circles: [], boxes: [], lights: [], glows: [], welders: [],
  };
}

/**
 * Sagging fiesta flag strings hung across a street of half-width `hw` (default 6 m).
 * Anchor poles sit strictly outside `±(hw + 0.8)`.
 * @param {LifePlace} place
 * @returns {PlacedLife}
 */
export function banderitas(place) {
  const out = blank(place, 'banderitas');
  const rng = makeRng((place.seed ?? 1) ^ 0xb41d);
  const hw = place.hw ?? 6;
  const rows = Math.max(1, place.rows ?? 1);
  const poleX = hw + 0.8;
  const poleH = 6.9;
  const ropeY = 6.65;
  const sag = place.sag ?? 0.82;

  for (let r = 0; r < rows; r++) {
    const z = rows === 1 ? 0 : (r - (rows - 1) / 2) * 14;
    for (const side of [-1, 1]) {
      const px = side * poleX;
      out.shapes.push(
        { type: 'cyl', part: 'solid', color: 0x5c4632, x: px, y: poleH * 0.5, z, r: 0.1, r2: 0.14, len: poleH, sides: 6, axis: 'y' },
        { type: 'cyl', part: 'solid', color: 0x7b7870, x: px, y: 0.25, z, r: 0.2, r2: 0.22, len: 0.5, sides: 6, axis: 'y' },
        { type: 'box', part: 'solid', color: 0x3a3e44, x: px - side * 0.24, y: ropeY + 0.04, z, sx: 0.55, sy: 0.08, sz: 0.09 },
      );
      out.circles.push(worldCircle(place, px, 0, z, 0.16, 0, poleH));
    }
    const segs = 14;
    const span = poleX * 2;
    for (let i = 0; i < segs; i++) {
      const t0 = i / segs;
      const t1 = (i + 1) / segs;
      const x0 = -poleX + span * t0;
      const x1 = -poleX + span * t1;
      const y0 = ropeY - 4 * sag * t0 * (1 - t0);
      const y1 = ropeY - 4 * sag * t1 * (1 - t1);
      out.shapes.push({
        type: 'line', part: 'line', color: 0x26262a,
        a: [x0, y0, z], b: [x1, y1, z],
        sway: [Math.sin(t0 * Math.PI) * 0.18, Math.sin(t1 * Math.PI) * 0.18],
        phase: r * 1.9 + 0.3,
      });
    }
    const flagCount = Math.max(12, Math.round((span - 1.2) / 0.56));
    const offset = rng.int(0, 4);
    for (let i = 0; i < flagCount; i++) {
      const tm = (i + 0.5) / flagCount;
      const x = -poleX + 0.6 + (span - 1.2) * tm;
      const ta = (x - 0.19 + poleX) / span;
      const tb = (x + 0.19 + poleX) / span;
      const ya = ropeY - 4 * sag * ta * (1 - ta);
      const yb = ropeY - 4 * sag * tb * (1 - tb);
      const drop = 0.46 + (i % 3 === 1 ? 0.06 : 0);
      const color = BANDERITAS_COLORS[(i + offset + r * 2) % BANDERITAS_COLORS.length];
      out.shapes.push({
        type: 'flag', part: 'cloth', color,
        a: [x - 0.19, ya, z],
        b: [x + 0.19, yb, z],
        c: [x + rng.range(-0.02, 0.02), (ya + yb) * 0.5 - drop, z + rng.range(-0.02, 0.02)],
        sway: [0.08, 0.08, 1.0],
        phase: i * 0.65 + r * 2.1 + rng.range(0, 0.6),
      });
    }
  }
  return out;
}

/**
 * Clotheslines strung across an alley of half-width `hw` (default 3.4 m).
 * @param {LifePlace} place
 * @returns {PlacedLife}
 */
export function laundry(place) {
  const out = blank(place, 'laundry');
  const rng = makeRng((place.seed ?? 1) ^ 0x1a0d);
  const hw = place.hw ?? 3.4;
  const poleX = hw + 0.6;
  const poleH = 5.65;
  const sag = place.sag ?? 0.44;
  const span = poleX * 2;

  for (const side of [-1, 1]) {
    const px = side * poleX;
    out.shapes.push(
      { type: 'cyl', part: 'solid', color: 0x5c4632, x: px, y: poleH * 0.5, z: 0, r: 0.09, r2: 0.12, len: poleH, sides: 6, axis: 'y' },
      { type: 'box', part: 'solid', color: 0x454a50, x: px, y: 5.25, z: 0, sx: 0.16, sy: 0.1, sz: 0.96 },
    );
    out.circles.push(worldCircle(place, px, 0, 0, 0.14, 0, poleH));
  }

  for (const [lineIdx, lz, baseY] of [[0, -0.34, 5.28], [1, 0.34, 5.08]]) {
    const segs = 10;
    for (let i = 0; i < segs; i++) {
      const t0 = i / segs;
      const t1 = (i + 1) / segs;
      out.shapes.push({
        type: 'line', part: 'line', color: 0x35353a,
        a: [-poleX + span * t0, baseY - 4 * sag * t0 * (1 - t0), lz],
        b: [-poleX + span * t1, baseY - 4 * sag * t1 * (1 - t1), lz],
        sway: [Math.sin(t0 * Math.PI) * 0.12, Math.sin(t1 * Math.PI) * 0.12],
        phase: lineIdx * 2.4,
      });
    }
    let x = -poleX + 0.55;
    let idx = 0;
    while (x < poleX - 0.85) {
      const w = rng.range(0.36, 0.62);
      const h = rng.range(0.5, 0.92);
      const t0 = (x + poleX) / span;
      const t1 = (x + w + poleX) / span;
      const y0 = baseY - 4 * sag * t0 * (1 - t0);
      const y1 = baseY - 4 * sag * t1 * (1 - t1);
      const color = LAUNDRY_COLORS[rng.int(0, LAUNDRY_COLORS.length - 1)];
      const phase = idx * 0.9 + lineIdx * 1.7 + rng.range(0, 1.2);
      out.shapes.push({
        type: 'quad', part: 'cloth', color,
        a: [x, y0, lz], b: [x + w, y1, lz],
        c: [x + w + rng.range(-0.02, 0.03), y1 - h, lz],
        d: [x + rng.range(-0.03, 0.02), y0 - h, lz],
        sway: [0.05, 0.05, 1.0, 1.0],
        phase,
      });
      if (idx % 3 === 1 && w > 0.4) {
        const sleeve = 0.16;
        out.shapes.push(
          { type: 'tri', part: 'cloth', color, a: [x, y0, lz], b: [x, y0 - 0.28, lz], c: [x - sleeve, y0 - 0.24, lz], sway: [0.05, 0.4, 0.55], phase },
          { type: 'tri', part: 'cloth', color, a: [x + w, y1, lz], b: [x + w + sleeve, y1 - 0.24, lz], c: [x + w, y1 - 0.28, lz], sway: [0.05, 0.55, 0.4], phase },
        );
      }
      x += w + rng.range(0.12, 0.28);
      idx++;
    }
  }
  return out;
}

/**
 * Half a basketball court with painted concrete, hoop, backboard and one flood light.
 * @param {LifePlace} place
 * @returns {PlacedLife}
 */
export function court(place) {
  const out = blank(place, 'court');
  const cw = 14;
  const cd = 11;
  out.shapes.push(
    { type: 'box', part: 'ground', color: 0x3b6a4f, x: 0, y: 0.02, z: 0, sx: cw, sy: 0.06, sz: cd },
    { type: 'box', part: 'ground', color: 0x2c4b75, x: 0, y: 0.055, z: -2.55, sx: 4.9, sy: 0.02, sz: 5.5 },
  );
  const paint = 0xe8e4d6;
  const addLine = (/** @type {number} */ x, /** @type {number} */ z, /** @type {number} */ sx, /** @type {number} */ sz) => {
    out.shapes.push({ type: 'box', part: 'ground', color: paint, x, y: 0.065, z, sx, sy: 0.014, sz });
  };
  addLine(0, -cd / 2 + 0.12, cw - 0.2, 0.14);
  addLine(0, cd / 2 - 0.12, cw - 0.2, 0.14);
  addLine(-cw / 2 + 0.12, 0, 0.14, cd - 0.2);
  addLine(cw / 2 - 0.12, 0, 0.14, cd - 0.2);
  addLine(-2.45, -2.55, 0.12, 5.5);
  addLine(2.45, -2.55, 0.12, 5.5);
  addLine(0, 0.2, 4.9, 0.12);
  for (let i = 0; i < 8; i++) {
    const a0 = (i / 8) * Math.PI;
    const a1 = ((i + 1) / 8) * Math.PI;
    out.shapes.push({
      type: 'quad', part: 'ground', color: paint,
      a: [Math.cos(a0) * 1.8, 0.072, 0.2 + Math.sin(a0) * 1.8],
      b: [Math.cos(a1) * 1.8, 0.072, 0.2 + Math.sin(a1) * 1.8],
      c: [Math.cos(a1) * 1.66, 0.072, 0.2 + Math.sin(a1) * 1.66],
      d: [Math.cos(a0) * 1.66, 0.072, 0.2 + Math.sin(a0) * 1.66],
    });
  }
  for (let i = 0; i < 12; i++) {
    const a0 = (i / 12) * Math.PI;
    const a1 = ((i + 1) / 12) * Math.PI;
    out.shapes.push({
      type: 'quad', part: 'ground', color: paint,
      a: [Math.cos(a0) * 6.25, 0.072, -3.9 + Math.sin(a0) * 6.25],
      b: [Math.cos(a1) * 6.25, 0.072, -3.9 + Math.sin(a1) * 6.25],
      c: [Math.cos(a1) * 6.11, 0.072, -3.9 + Math.sin(a1) * 6.11],
      d: [Math.cos(a0) * 6.11, 0.072, -3.9 + Math.sin(a0) * 6.11],
    });
  }

  out.shapes.push(
    { type: 'cyl', part: 'solid', color: 0x62666c, x: 0, y: 0.16, z: -5.05, r: 0.34, r2: 0.42, len: 0.32, sides: 6, axis: 'y' },
    { type: 'cyl', part: 'solid', color: 0x3b4048, x: 0, y: 1.9, z: -5.05, r: 0.11, r2: 0.14, len: 3.4, sides: 6, axis: 'y' },
    { type: 'box', part: 'solid', color: 0x3b4048, x: 0, y: 3.4, z: -4.55, sx: 0.14, sy: 0.14, sz: 1.1 },
    { type: 'box', part: 'solid', color: 0x30363e, x: 0, y: 3.12, z: -4.52, sx: 0.08, sy: 0.08, sz: 1.12, rotX: -0.45 },
    { type: 'box', part: 'solid', color: 0xe8e4da, x: 0, y: 3.56, z: -4.02, sx: 1.82, sy: 1.08, sz: 0.07 },
    { type: 'box', part: 'solid', color: 0xb82e24, x: 0, y: 3.56, z: -3.98, sx: 1.76, sy: 0.06, sz: 0.03 },
    { type: 'box', part: 'solid', color: 0xb82e24, x: 0, y: 4.06, z: -3.98, sx: 1.76, sy: 0.06, sz: 0.03 },
    { type: 'box', part: 'solid', color: 0xb82e24, x: 0, y: 3.06, z: -3.98, sx: 1.76, sy: 0.06, sz: 0.03 },
    { type: 'box', part: 'solid', color: 0xb82e24, x: 0, y: 3.3, z: -3.975, sx: 0.56, sy: 0.44, sz: 0.02 },
    { type: 'box', part: 'solid', color: 0xeee9dd, x: 0, y: 3.3, z: -3.968, sx: 0.46, sy: 0.34, sz: 0.02 },
    { type: 'box', part: 'solid', color: 0xd94b1e, x: 0, y: 3.05, z: -3.86, sx: 0.16, sy: 0.07, sz: 0.2 },
  );
  const rimR = 0.24;
  const rimZ = -3.62;
  const rimSides = 8;
  for (let i = 0; i < rimSides; i++) {
    const a0 = (i / rimSides) * Math.PI * 2;
    const a1 = ((i + 1) / rimSides) * Math.PI * 2;
    const p0 = /** @type {V3} */ ([Math.cos(a0) * rimR, 3.05, rimZ + Math.sin(a0) * rimR]);
    const p1 = /** @type {V3} */ ([Math.cos(a1) * rimR, 3.05, rimZ + Math.sin(a1) * rimR]);
    const q0 = /** @type {V3} */ ([Math.cos(a0) * (rimR - 0.05), 2.66, rimZ + Math.sin(a0) * (rimR - 0.05)]);
    const q1 = /** @type {V3} */ ([Math.cos(a1) * (rimR - 0.05), 2.66, rimZ + Math.sin(a1) * (rimR - 0.05)]);
    out.shapes.push(
      { type: 'quad', part: 'solid', color: 0xe6531e, a: p0, b: p1, c: [p1[0], 3.09, p1[2]], d: [p0[0], 3.09, p0[2]] },
      { type: 'line', part: 'line', color: 0xdedbd2, a: p0, b: q1 },
      { type: 'line', part: 'line', color: 0xdedbd2, a: p1, b: q0 },
    );
  }
  out.circles.push(worldCircle(place, 0, 0, -5.05, 0.36, 0, 3.8));

  const lx = 6.55;
  const lz = -4.65;
  out.shapes.push(
    { type: 'cyl', part: 'solid', color: 0x5c6066, x: lx, y: 0.25, z: lz, r: 0.24, r2: 0.3, len: 0.5, sides: 6, axis: 'y' },
    { type: 'cyl', part: 'solid', color: 0x454a52, x: lx, y: 3.75, z: lz, r: 0.08, r2: 0.14, len: 7.4, sides: 6, axis: 'y' },
    { type: 'box', part: 'solid', color: 0x353a42, x: lx - 0.38, y: 7.35, z: lz + 0.36, sx: 0.85, sy: 0.28, sz: 0.62, rotY: 0.72, rotX: 0.42 },
    { type: 'box', part: 'glow', color: 0xfff0c4, x: lx - 0.44, y: 7.22, z: lz + 0.42, sx: 0.72, sy: 0.12, sz: 0.44, rotY: 0.72, rotX: 0.42 },
  );
  out.circles.push(worldCircle(place, lx, 0, lz, 0.24, 0, 7.5));
  out.lights.push(worldLight(place, lx - 0.5, 6.8, lz + 0.5, [2.35, 2.05, 1.48], 24, 0));
  out.glows.push(worldGlow(place, lx - 0.46, 7.18, lz + 0.44, 2.4, [1.0, 0.88, 0.64], 420));

  out.shapes.push(
    { type: 'box', part: 'solid', color: 0x7c5a38, x: -6.5, y: 0.42, z: 0.4, sx: 0.42, sy: 0.08, sz: 2.6 },
    { type: 'box', part: 'solid', color: 0x4a3828, x: -6.5, y: 0.2, z: -0.6, sx: 0.34, sy: 0.4, sz: 0.12 },
    { type: 'box', part: 'solid', color: 0x4a3828, x: -6.5, y: 0.2, z: 1.4, sx: 0.34, sy: 0.4, sz: 0.12 },
  );
  out.boxes.push(worldBox(place, -6.5, 0.4, 0.26, 1.35, 0, 0.5));
  return out;
}

/**
 * Small Filipino coastal church: stepped front gable, open bell niche with bronze bell,
 * and a blue neon cross visible from 600 m.
 * @param {LifePlace} place
 * @returns {PlacedLife}
 */
export function church(place) {
  const out = blank(place, 'church');
  out.crossFar = CHURCH_CROSS_RANGE;
  const wall = 0xe8dfc8;
  const trim = 0xc9b48c;
  const plinth = 0x7b7870;
  const roof = 0x2d5c7c;
  const door = 0x5c361e;

  out.shapes.push(
    { type: 'box', part: 'solid', color: plinth, x: 0, y: 0.32, z: -0.2, sx: 7.5, sy: 0.64, sz: 9.8 },
    { type: 'box', part: 'solid', color: wall, x: 0, y: 2.9, z: -0.2, sx: 7.2, sy: 4.7, sz: 9.4 },
    { type: 'box', part: 'solid', color: trim, x: 0, y: 5.25, z: -0.2, sx: 7.5, sy: 0.24, sz: 9.7 },
    { type: 'quad', part: 'solid', color: roof, a: [-4.0, 5.15, 4.7], b: [0, 7.65, 4.7], c: [0, 7.65, -5.2], d: [-4.0, 5.15, -5.2] },
    { type: 'quad', part: 'solid', color: roof, a: [0, 7.65, 4.7], b: [4.0, 5.15, 4.7], c: [4.0, 5.15, -5.2], d: [0, 7.65, -5.2] },
    { type: 'tri', part: 'solid', color: wall, a: [-3.6, 5.25, -4.9], b: [0, 7.55, -4.9], c: [3.6, 5.25, -4.9] },
    { type: 'box', part: 'solid', color: 0x3b4856, x: 0, y: 7.68, z: -0.25, sx: 0.26, sy: 0.18, sz: 9.96 },
  );

  for (const side of [-1, 1]) {
    for (const bz of [-3.4, -0.4, 2.6]) {
      out.shapes.push(
        { type: 'box', part: 'solid', color: trim, x: side * 3.75, y: 2.3, z: bz, sx: 0.45, sy: 4.6, sz: 0.55 },
        { type: 'box', part: 'solid', color: plinth, x: side * 3.85, y: 0.65, z: bz, sx: 0.56, sy: 1.3, sz: 0.66 },
      );
    }
    for (const wz of [-1.9, 1.1]) {
      out.shapes.push(
        { type: 'box', part: 'solid', color: 0x5c4632, x: side * 3.63, y: 2.75, z: wz, sx: 0.08, sy: 1.65, sz: 0.92 },
        { type: 'box', part: 'glow', color: 0xffc66e, x: side * 3.67, y: 2.75, z: wz, sx: 0.04, sy: 1.4, sz: 0.68 },
      );
    }
  }

  out.shapes.push(
    { type: 'box', part: 'solid', color: wall, x: 0, y: 2.8, z: 4.8, sx: 8.2, sy: 5.6, sz: 0.68 },
    { type: 'box', part: 'solid', color: trim, x: 0, y: 5.68, z: 4.82, sx: 8.5, sy: 0.28, sz: 0.82 },
    { type: 'box', part: 'solid', color: wall, x: 0, y: 6.45, z: 4.8, sx: 5.8, sy: 1.5, sz: 0.64 },
    { type: 'box', part: 'solid', color: trim, x: 0, y: 7.26, z: 4.82, sx: 6.1, sy: 0.24, sz: 0.78 },
    { type: 'box', part: 'solid', color: wall, x: -1.48, y: 8.18, z: 4.8, sx: 1.24, sy: 1.85, sz: 0.62 },
    { type: 'box', part: 'solid', color: wall, x: 1.48, y: 8.18, z: 4.8, sx: 1.24, sy: 1.85, sz: 0.62 },
    { type: 'box', part: 'solid', color: wall, x: 0, y: 9.28, z: 4.8, sx: 4.2, sy: 0.56, sz: 0.64 },
    { type: 'box', part: 'solid', color: trim, x: 0, y: 9.62, z: 4.82, sx: 4.5, sy: 0.22, sz: 0.78 },
    { type: 'box', part: 'solid', color: wall, x: 0, y: 10.02, z: 4.8, sx: 2.2, sy: 0.68, sz: 0.56 },
    { type: 'box', part: 'solid', color: trim, x: 0, y: 10.42, z: 4.82, sx: 2.48, sy: 0.2, sz: 0.72 },
  );

  for (const px of [-3.75, -1.65, 1.65, 3.75]) {
    out.shapes.push({ type: 'box', part: 'solid', color: trim, x: px, y: 2.8, z: 5.18, sx: 0.48, sy: 5.5, sz: 0.24 });
  }
  out.shapes.push(
    { type: 'box', part: 'solid', color: plinth, x: 0, y: 0.14, z: 5.65, sx: 3.4, sy: 0.28, sz: 1.25 },
    { type: 'box', part: 'solid', color: plinth, x: 0, y: 0.36, z: 5.38, sx: 3.0, sy: 0.24, sz: 0.75 },
    { type: 'box', part: 'solid', color: door, x: 0, y: 1.86, z: 5.16, sx: 2.04, sy: 2.8, sz: 0.14 },
    { type: 'box', part: 'solid', color: 0x3b2212, x: 0, y: 1.86, z: 5.23, sx: 0.08, sy: 2.8, sz: 0.04 },
    { type: 'cyl', part: 'solid', color: 0x4b2c18, x: 0, y: 3.24, z: 5.17, r: 1.02, r2: 1.02, len: 0.16, sides: 8, axis: 'z' },
    { type: 'cyl', part: 'solid', color: trim, x: 0, y: 4.78, z: 5.18, r: 0.72, r2: 0.72, len: 0.14, sides: 8, axis: 'z' },
    { type: 'cyl', part: 'glow', color: 0xffd07a, x: 0, y: 4.78, z: 5.24, r: 0.52, r2: 0.52, len: 0.08, sides: 8, axis: 'z' },
  );

  out.shapes.push(
    { type: 'box', part: 'solid', color: 0x4a3420, x: 0, y: 8.85, z: 4.8, sx: 1.8, sy: 0.12, sz: 0.18 },
    { type: 'cyl', part: 'solid', color: 0xb8913a, x: 0, y: 8.42, z: 4.8, r: 0.24, r2: 0.16, len: 0.34, sides: 8, axis: 'y' },
    { type: 'cyl', part: 'solid', color: 0xa27b2a, x: 0, y: 8.1, z: 4.8, r: 0.44, r2: 0.24, len: 0.38, sides: 8, axis: 'y' },
    { type: 'cyl', part: 'solid', color: 0x70541e, x: 0, y: 7.9, z: 4.8, r: 0.1, r2: 0.1, len: 0.18, sides: 6, axis: 'y' },
  );

  out.shapes.push(
    { type: 'box', part: 'solid', color: 0x222830, x: 0, y: 12.15, z: 4.72, sx: 0.16, sy: 3.45, sz: 0.12 },
    { type: 'box', part: 'solid', color: 0x222830, x: 0, y: 12.65, z: 4.72, sx: 2.24, sy: 0.16, sz: 0.12 },
    { type: 'box', part: 'cross', color: 0x3aaeff, x: 0, y: 12.18, z: 4.86, sx: 0.24, sy: 3.4, sz: 0.18 },
    { type: 'box', part: 'cross', color: 0x3aaeff, x: 0, y: 12.65, z: 4.86, sx: 2.2, sy: 0.24, sz: 0.18 },
  );

  out.boxes.push(
    worldBox(place, 0, -0.05, 4.15, 5.2, 0, 9.6, 9.6),
    worldBox(place, 0, 5.65, 1.75, 0.7, 0, 0.35),
  );
  out.lights.push(
    worldLight(place, 0, 12.4, 5.6, [0.42, 1.35, 3.0], 26, 0),
    worldLight(place, 0, 3.1, 6.2, [1.5, 0.96, 0.44], 15, 0),
  );
  out.glows.push(
    worldGlow(place, 0, 12.65, 4.92, 5.2, [0.22, 0.72, 1.0], 1400),
    worldGlow(place, 0, 11.4, 4.92, 2.8, [0.16, 0.56, 1.0], 1200),
  );
  return out;
}

/**
 * Coastal fish market: tin roof on posts, 6 fish tables with ice and fish, hanging bulbs,
 * 4 insulated ice boxes and a painted ISDA sign board.
 * @param {LifePlace} place
 * @returns {PlacedLife}
 */
export function market(place) {
  const out = blank(place, 'market');
  const rng = makeRng((place.seed ?? 1) ^ 0xf154);
  const w = 13.6;
  const d = 8.2;
  out.shapes.push(
    { type: 'box', part: 'ground', color: 0x76746c, x: 0, y: 0.06, z: 0, sx: w, sy: 0.14, sz: d },
    { type: 'box', part: 'ground', color: 0x45474a, x: 0, y: 0.132, z: 0, sx: w - 0.6, sy: 0.02, sz: 0.36 },
  );

  const postXs = [-6.2, -2.06, 2.06, 6.2];
  const postZs = [-3.55, 3.55];
  for (const px of postXs) {
    for (const pz of postZs) {
      out.shapes.push(
        { type: 'cyl', part: 'solid', color: 0x827e76, x: px, y: 0.28, z: pz, r: 0.2, r2: 0.24, len: 0.36, sides: 6, axis: 'y' },
        { type: 'cyl', part: 'solid', color: 0x5c4632, x: px, y: 1.98, z: pz, r: 0.11, r2: 0.13, len: 3.4, sides: 6, axis: 'y' },
      );
      out.circles.push(worldCircle(place, px, 0, pz, 0.2, 0, 3.7));
    }
    out.shapes.push({ type: 'box', part: 'solid', color: 0x4f3b28, x: px, y: 3.55, z: 0, sx: 0.12, sy: 0.16, sz: d - 0.3 });
  }

  out.shapes.push(
    { type: 'quad', part: 'solid', color: 0x2e6496, a: [-7.1, 3.35, 4.35], b: [7.1, 3.35, 4.35], c: [7.1, 4.48, 0.25], d: [-7.1, 4.48, 0.25] },
    { type: 'quad', part: 'solid', color: 0x8a452d, a: [7.1, 3.35, -4.35], b: [-7.1, 3.35, -4.35], c: [-7.1, 4.48, -0.25], d: [7.1, 4.48, -0.25] },
    { type: 'quad', part: 'solid', color: 0x3b4046, a: [-7.1, 3.25, 4.35], b: [7.1, 3.25, 4.35], c: [7.1, 3.38, 4.35], d: [-7.1, 3.38, 4.35] },
    { type: 'box', part: 'solid', color: 0x3b6852, x: 0, y: 4.68, z: 0, sx: 14.3, sy: 0.12, sz: 1.15 },
    { type: 'sign', part: 'sign', text: 'ISDA', color: 0xffffff, x: 0, y: 3.55, z: 4.22, sx: 3.1, sy: 0.72, sz: 0.1 },
  );

  let tableCount = 0;
  for (const tz of [-1.65, 1.5]) {
    for (const tx of [-3.6, 0, 3.6]) {
      tableCount++;
      out.shapes.push(
        { type: 'box', part: 'solid', color: 0x624b36, x: tx, y: 0.86, z: tz, sx: 2.35, sy: 0.1, sz: 1.0 },
        { type: 'box', part: 'solid', color: 0xb0b8bc, x: tx, y: 0.92, z: tz, sx: 2.18, sy: 0.06, sz: 0.86 },
        { type: 'box', part: 'solid', color: 0xdfeef6, x: tx, y: 0.955, z: tz, sx: 2.02, sy: 0.04, sz: 0.72 },
      );
      for (const lx of [-1.02, 1.02]) for (const lz of [-0.38, 0.38]) {
        out.shapes.push({ type: 'box', part: 'solid', color: 0x4f3b28, x: tx + lx, y: 0.48, z: tz + lz, sx: 0.09, sy: 0.78, sz: 0.09 });
      }
      for (let f = 0; f < 3; f++) {
        const fx = tx - 0.62 + f * 0.62 + rng.range(-0.08, 0.08);
        const fishCol = [0x9eb8c8, 0x6c8eb0, 0xc4ccd0][f % 3];
        out.shapes.push(
          { type: 'cyl', part: 'solid', color: fishCol, x: fx, y: 1.01, z: tz + rng.range(-0.1, 0.1), r: 0.08, r2: 0.04, len: 0.52, sides: 5, axis: 'z', rotY: rng.range(-0.4, 0.4) },
        );
      }
      out.boxes.push(worldBox(place, tx, tz, 1.18, 0.5, 0, 1.05));
    }
  }
  if (tableCount !== 6) throw new Error('market expects 6 fish tables');

  const bulbPos = [-4.2, 0, 4.2];
  for (const bz of [-1.6, 1.5]) {
    for (const bx of bulbPos) {
      out.shapes.push(
        { type: 'cyl', part: 'solid', color: 0x202226, x: bx, y: 3.35, z: bz, r: 0.015, r2: 0.015, len: 0.9, sides: 4, axis: 'y' },
        { type: 'cyl', part: 'solid', color: 0x70767a, x: bx, y: 2.94, z: bz, r: 0.22, r2: 0.06, len: 0.12, sides: 6, axis: 'y' },
        { type: 'box', part: 'glow', color: 0xffd584, x: bx, y: 2.86, z: bz, sx: 0.12, sy: 0.12, sz: 0.12 },
      );
      out.glows.push(worldGlow(place, bx, 2.86, bz, 0.95, [1.0, 0.72, 0.34], 160));
    }
    for (const lx of [-3.6, 3.6]) {
      out.lights.push(worldLight(place, lx, 2.75, bz, [1.45, 0.96, 0.46], 11, 0));
    }
  }

  const coolers = [
    [-5.85, -1.65, 0x1d68b8],
    [-5.85, 1.5, 0xc83a28],
    [5.85, -1.65, 0x248c7a],
    [5.85, 1.5, 0xd8d6cc],
  ];
  for (const [cx, cz, col] of coolers) {
    out.shapes.push(
      { type: 'box', part: 'solid', color: col, x: cx, y: 0.44, z: cz, sx: 0.88, sy: 0.62, sz: 1.24 },
      { type: 'box', part: 'solid', color: 0xeae8e2, x: cx, y: 0.79, z: cz, sx: 0.92, sy: 0.12, sz: 1.28 },
    );
    out.boxes.push(worldBox(place, cx, cz, 0.46, 0.64, 0, 0.86));
  }
  return out;
}

/**
 * Boatyard: fishing hull on keel blocks, stacked planks, scaffold catwalk, and a flickering welder.
 * @param {LifePlace} place
 * @returns {PlacedLife}
 */
export function boatyard(place) {
  const out = blank(place, 'boatyard');
  out.shapes.push(
    { type: 'box', part: 'ground', color: 0x5c5042, x: 0, y: 0.015, z: 0, sx: 13.0, sy: 0.05, sz: 9.2 },
  );

  for (const bx of [-3.0, -1.0, 1.0, 3.0]) {
    out.shapes.push(
      { type: 'box', part: 'solid', color: 0x62482f, x: bx, y: 0.18, z: -0.6, sx: 0.42, sy: 0.36, sz: 1.55 },
      { type: 'box', part: 'solid', color: 0x7a5c3c, x: bx, y: 0.46, z: -0.6, sx: 0.36, sy: 0.22, sz: 1.1 },
    );
    for (const s of [-1, 1]) {
      out.shapes.push({ type: 'box', part: 'solid', color: 0x523c26, x: bx, y: 0.62, z: -0.6 + s * 1.15, sx: 0.14, sy: 1.05, sz: 0.14, rotX: -s * 0.42 });
    }
  }

  const hullCols = [
    [-4.6, 0.9, 0.08],
    [-3.8, 0.56, 0.85],
    [-1.4, 0.5, 1.28],
    [1.6, 0.5, 1.24],
    [3.8, 0.58, 0.78],
    [4.95, 1.0, 0.08],
  ];
  const hz0 = -0.6;
  for (let i = 0; i < hullCols.length - 1; i++) {
    const [x0, y0, w0] = hullCols[i];
    const [x1, y1, w1] = hullCols[i + 1];
    const rim0 = 2.02 + (Math.abs(x0) > 3 ? 0.28 : 0);
    const rim1 = 2.02 + (Math.abs(x1) > 3 ? 0.28 : 0);
    for (const s of [-1, 1]) {
      out.shapes.push(
        { type: 'quad', part: 'solid', color: 0x8a3228, a: [x0, y0, hz0 + s * w0 * 0.25], b: [x1, y1, hz0 + s * w1 * 0.25], c: [x1, y1 + 0.76, hz0 + s * w1 * 0.88], d: [x0, y0 + 0.76, hz0 + s * w0 * 0.88] },
        { type: 'quad', part: 'solid', color: 0x26629c, a: [x0, y0 + 0.76, hz0 + s * w0 * 0.88], b: [x1, y1 + 0.76, hz0 + s * w1 * 0.88], c: [x1, rim1, hz0 + s * w1], d: [x0, rim0, hz0 + s * w0] },
        { type: 'quad', part: 'solid', color: 0xe8e2d0, a: [x0, rim0 - 0.14, hz0 + s * w0 * 1.01], b: [x1, rim1 - 0.14, hz0 + s * w1 * 1.01], c: [x1, rim1 - 0.02, hz0 + s * w1 * 1.01], d: [x0, rim0 - 0.02, hz0 + s * w0 * 1.01] },
      );
    }
    out.shapes.push({ type: 'quad', part: 'solid', color: 0x6c4c30, a: [x0, 1.55, hz0 - w0 * 0.8], b: [x1, 1.55, hz0 - w1 * 0.8], c: [x1, 1.55, hz0 + w1 * 0.8], d: [x0, 1.55, hz0 + w0 * 0.8] });
  }
  out.shapes.push(
    { type: 'box', part: 'solid', color: 0xdedad0, x: -0.6, y: 2.05, z: hz0, sx: 1.9, sy: 0.96, sz: 1.45 },
    { type: 'box', part: 'solid', color: 0x26323e, x: 0.36, y: 2.22, z: hz0, sx: 0.06, sy: 0.42, sz: 1.1 },
    { type: 'box', part: 'solid', color: 0x3b4856, x: -0.6, y: 2.58, z: hz0, sx: 2.2, sy: 0.1, sz: 1.65 },
  );
  out.boxes.push(worldBox(place, 0.1, hz0, 4.7, 1.38, 0, 2.65, 2.2));

  for (let i = 0; i < 4; i++) {
    out.shapes.push({
      type: 'box', part: 'solid', color: i % 2 ? 0x9c7244 : 0x866038,
      x: -3.2 + i * 0.06, y: 0.12 + i * 0.11, z: 2.65 + (i % 2) * 0.08,
      sx: 3.8, sy: 0.09, sz: 0.36, rotY: 0.04 * (i - 1.5),
    });
  }
  out.shapes.push(
    { type: 'box', part: 'solid', color: 0x5c4632, x: -0.4, y: 0.65, z: 1.32, sx: 0.14, sy: 1.3, sz: 0.72 },
    { type: 'box', part: 'solid', color: 0x5c4632, x: 2.4, y: 0.65, z: 1.32, sx: 0.14, sy: 1.3, sz: 0.72 },
    { type: 'box', part: 'solid', color: 0xa67e4c, x: 1.0, y: 1.32, z: 1.32, sx: 3.6, sy: 0.09, sz: 0.62 },
    { type: 'box', part: 'solid', color: 0x2b6296, x: -4.8, y: 0.42, z: 2.2, sx: 0.56, sy: 0.84, sz: 0.56 },
    { type: 'cyl', part: 'solid', color: 0x3b6c4a, x: 3.9, y: 0.62, z: 2.15, r: 0.14, r2: 0.14, len: 1.24, sides: 6, axis: 'y' },
    { type: 'cyl', part: 'solid', color: 0x9c3228, x: 4.25, y: 0.58, z: 2.2, r: 0.14, r2: 0.14, len: 1.16, sides: 6, axis: 'y' },
    { type: 'box', part: 'solid', color: 0x454a52, x: 3.35, y: 0.34, z: 2.15, sx: 0.62, sy: 0.64, sz: 0.48 },
    { type: 'cyl', part: 'solid', color: 0x454a52, x: 4.9, y: 1.9, z: 1.1, r: 0.05, r2: 0.08, len: 3.8, sides: 6, axis: 'y' },
    { type: 'box', part: 'glow', color: 0xffd27a, x: 4.72, y: 3.7, z: 1.02, sx: 0.22, sy: 0.22, sz: 0.22 },
  );
  out.boxes.push(worldBox(place, -3.2, 2.65, 1.95, 0.36, 0, 0.6));
  out.circles.push(
    worldCircle(place, 4.05, 0, 2.18, 0.42, 0, 1.3),
    worldCircle(place, 4.9, 0, 1.1, 0.14, 0, 3.8),
  );

  const wx = 1.6;
  const wy = 1.56;
  const wz = 0.66;
  out.shapes.push({ type: 'weld', part: 'weld', color: 0xe4f4ff, x: wx, y: wy, z: wz, sx: 0.22, sy: 0.22, sz: 0.22 });
  const weldIdx = out.lights.length;
  out.lights.push(
    worldLight(place, wx, wy + 0.1, wz + 0.25, [1.55, 2.1, 3.0], 16, 0, true),
    worldLight(place, 4.6, 3.55, 0.9, [1.35, 0.88, 0.42], 14, 0),
  );
  const [wpx, wpy, wpz] = toWorld(place, wx, wy, wz);
  out.welders.push({ x: wpx, y: wpy, z: wpz, lightIndex: weldIdx });
  out.glows.push(
    worldGlow(place, wx, wy, wz, 2.2, [0.7, 0.92, 1.0], 260, true),
    worldGlow(place, 4.72, 3.7, 1.02, 1.0, [1.0, 0.72, 0.32], 180),
  );
  return out;
}

/**
 * Appends a curved green-tiled Chinese roof with turned-up corners (5 slope segments) and round ridges.
 * @param {LifeShape[]} shapes @param {number} x0 @param {number} x1 @param {number} zHalf
 * @param {number} yEave @param {number} yRidge @param {number} flare
 */
function addPaifangRoof(shapes, x0, x1, zHalf, yEave, yRidge, flare) {
  const segs = 5;
  const cols = 6;
  const spanX = x1 - x0;
  const tiles = [0x1b6844, 0x257e54, 0x155236];
  const ptAt = (/** @type {number} */ ix, /** @type {number} */ it, /** @type {number} */ sgn) => {
    const fx = ix / cols;
    const t = it / segs;
    const x = x0 + spanX * fx;
    const z = sgn * zHalf * (1 - t);
    const u = Math.abs(fx * 2 - 1);
    const lift = flare * u * u * (1 - t * 0.72);
    const y = yEave + (yRidge - yEave) * (t * 0.42 + 0.58 * t * t) + lift;
    return /** @type {V3} */ ([x, y, z]);
  };
  for (const sgn of [1, -1]) {
    for (let it = 0; it < segs; it++) {
      for (let ix = 0; ix < cols; ix++) {
        const a = ptAt(ix, it, sgn);
        const b = ptAt(ix + 1, it, sgn);
        const c = ptAt(ix + 1, it + 1, sgn);
        const d = ptAt(ix, it + 1, sgn);
        shapes.push({
          type: 'quad', part: 'solid', color: tiles[(ix + (it % 2)) % tiles.length],
          a: sgn > 0 ? a : b, b: sgn > 0 ? b : a, c: sgn > 0 ? c : d, d: sgn > 0 ? d : c,
        });
      }
    }
    for (let ix = 0; ix < cols; ix++) {
      const a = ptAt(ix, 0, sgn);
      const b = ptAt(ix + 1, 0, sgn);
      shapes.push({
        type: 'quad', part: 'solid', color: 0x8e1a18,
        a: [a[0], a[1] - 0.14, a[2]], b: [b[0], b[1] - 0.14, b[2]], c: b, d: a,
      });
    }
  }
  shapes.push({
    type: 'cyl', part: 'solid', color: 0xd4a42c,
    x: (x0 + x1) / 2, y: yRidge + 0.08, z: 0, r: 0.12, r2: 0.12, len: spanX + 0.1, sides: 8, axis: 'x',
  });
  for (const s of [-1, 1]) {
    const px = s < 0 ? x0 : x1;
    shapes.push(
      { type: 'cyl', part: 'solid', color: 0xd4a42c, x: px, y: yRidge + 0.2, z: 0, r: 0.06, r2: 0.14, len: 0.34, sides: 6, axis: 'y' },
    );
    for (const sgn of [-1, 1]) {
      const tip = ptAt(s < 0 ? 0 : cols, 0, sgn);
      const mid = ptAt(s < 0 ? 0 : cols, 2, sgn);
      const top = ptAt(s < 0 ? 0 : cols, segs, sgn);
      const dy = (tip[1] - mid[1]) * sgn;
      const dz = Math.abs(tip[2] - mid[2]);
      const tilt = -Math.atan2(dy, dz);
      shapes.push(
        { type: 'line', part: 'line', color: 0xe2b636, a: top, b: mid },
        { type: 'cyl', part: 'solid', color: 0xe2b636, x: (mid[0] + tip[0]) / 2, y: (mid[1] + tip[1]) / 2 + 0.06, z: (mid[2] + tip[2]) / 2, r: 0.075, r2: 0.06, len: Math.hypot(tip[0] - mid[0], tip[1] - mid[1], tip[2] - mid[2]) + 0.08, sides: 6, axis: 'z', rotX: tilt },
      );
    }
  }
}

/**
 * Chinatown paifang gate: four eight-sided red posts on round stone feet standing on the sidewalks,
 * three curved green-tiled roofs with turned-up corners, and a gold board reading 龍門街.
 * 9 m tall with >= 5.5 m clearance over the carriageway.
 * @param {LifePlace} place
 * @returns {PlacedLife}
 */
export function gate(place) {
  const out = blank(place, 'gate');
  const hw = place.hw ?? 6;
  const innerX = hw + 0.62;
  const outerX = innerX + 1.55;
  const red = 0xa81c1a;
  const gold = 0xe2b636;
  const stone = 0xbcb6aa;
  const posts = [
    { x: -outerX, h: 6.15 },
    { x: -innerX, h: 8.1 },
    { x: innerX, h: 8.1 },
    { x: outerX, h: 6.15 },
  ];

  for (const post of posts) {
    out.shapes.push(
      { type: 'cyl', part: 'solid', color: stone, x: post.x, y: 0.34, z: 0, r: 0.36, r2: 0.44, len: 0.68, sides: 12, axis: 'y' },
      { type: 'cyl', part: 'solid', color: 0xa29c90, x: post.x, y: 0.78, z: 0, r: 0.3, r2: 0.34, len: 0.22, sides: 12, axis: 'y' },
      { type: 'cyl', part: 'solid', color: red, x: post.x, y: 0.88 + (post.h - 0.88) / 2, z: 0, r: 0.25, r2: 0.27, len: post.h - 0.88, sides: 8, axis: 'y' },
      { type: 'cyl', part: 'solid', color: gold, x: post.x, y: post.h - 0.42, z: 0, r: 0.31, r2: 0.31, len: 0.16, sides: 8, axis: 'y' },
    );
    out.circles.push(worldCircle(place, post.x, 0, 0, 0.38, 0, post.h));
  }

  out.shapes.push(
    { type: 'box', part: 'solid', color: red, x: 0, y: GATE_CLEAR + 0.2, z: 0, sx: innerX * 2 + 0.6, sy: 0.4, sz: 0.44 },
    { type: 'box', part: 'solid', color: 0x1e6644, x: 0, y: GATE_CLEAR + 0.48, z: 0, sx: innerX * 2 + 0.4, sy: 0.16, sz: 0.5 },
    { type: 'box', part: 'solid', color: red, x: 0, y: 7.45, z: 0, sx: innerX * 2 + 0.9, sy: 0.42, sz: 0.54 },
    { type: 'box', part: 'solid', color: gold, x: 0, y: 7.72, z: 0, sx: innerX * 2 + 1.0, sy: 0.12, sz: 0.6 },
    { type: 'sign', part: 'sign', text: RYUMON_GATE_TEXT, color: 0xffe27a, bg: '#e4b22c', border: '#7c1410', ink: '#640c08', double: true, x: 0, y: 6.72, z: 0, sx: 4.8, sy: 1.08, sz: 0.18 },
  );
  for (const s of [-1, 1]) {
    const mid = s * (innerX + outerX) / 2;
    out.shapes.push(
      { type: 'box', part: 'solid', color: red, x: mid, y: 5.5, z: 0, sx: outerX - innerX + 0.8, sy: 0.34, sz: 0.36 },
      { type: 'sphere', part: 'glow', color: 0xe8281c, x: s * (hw + 0.45), y: 5.45, z: 0.55, sx: 0.22, sy: 0.26, sz: 0.22 },
      { type: 'cyl', part: 'solid', color: gold, x: s * (hw + 0.45), y: 5.72, z: 0.55, r: 0.09, r2: 0.09, len: 0.08, sides: 8, axis: 'y' },
    );
    out.glows.push(worldGlow(place, s * (hw + 0.45), 5.45, 0.55, 1.3, [1.0, 0.36, 0.16], 240));
    out.lights.push(worldLight(place, s * (hw * 0.55), 5.4, 0, [1.9, 1.05, 0.36], 11, 0));
  }

  addPaifangRoof(out.shapes, -innerX - 0.65, innerX + 0.65, 1.25, 7.72, GATE_HEIGHT - 0.05, 0.65);
  addPaifangRoof(out.shapes, -outerX - 0.95, -innerX + 0.15, 0.95, 5.72, 6.72, 0.48);
  addPaifangRoof(out.shapes, innerX - 0.15, outerX + 0.95, 0.95, 5.72, 6.72, 0.48);
  return out;
}

/**
 * String of round red lanterns with gold caps and tassels hung across a street.
 * Emits a small pool light only on every third lantern.
 * @param {LifePlace} place
 * @returns {PlacedLife}
 */
export function lanterns(place) {
  const out = blank(place, 'lanterns');
  const hw = place.hw ?? 6;
  const poleX = hw + 0.72;
  const poleH = 7.25;
  const ropeY = 7.05;
  const sag = place.sag ?? 0.68;

  for (const side of [-1, 1]) {
    const px = side * poleX;
    out.shapes.push(
      { type: 'cyl', part: 'solid', color: 0x6e1a18, x: px, y: poleH * 0.5, z: 0, r: 0.09, r2: 0.12, len: poleH, sides: 8, axis: 'y' },
      { type: 'cyl', part: 'solid', color: 0x9c968c, x: px, y: 0.25, z: 0, r: 0.18, r2: 0.22, len: 0.5, sides: 8, axis: 'y' },
    );
    out.circles.push(worldCircle(place, px, 0, 0, 0.16, 0, poleH));
  }

  const segs = 12;
  const span = poleX * 2;
  for (let i = 0; i < segs; i++) {
    const t0 = i / segs;
    const t1 = (i + 1) / segs;
    out.shapes.push({
      type: 'line', part: 'line', color: 0x2a1c18,
      a: [-poleX + span * t0, ropeY - 4 * sag * t0 * (1 - t0), 0],
      b: [-poleX + span * t1, ropeY - 4 * sag * t1 * (1 - t1), 0],
    });
  }

  const count = Math.max(6, Math.round((span - 1.6) / 1.4));
  for (let i = 0; i < count; i++) {
    const t = (i + 0.5) / count;
    const x = -poleX + 0.8 + (span - 1.6) * t;
    const tn = (x + poleX) / span;
    const ry = ropeY - 4 * sag * tn * (1 - tn);
    const ly = ry - 0.34;
    out.shapes.push(
      { type: 'line', part: 'line', color: 0x221814, a: [x, ry, 0], b: [x, ly + 0.24, 0] },
      { type: 'cyl', part: 'solid', color: 0xe2b636, x, y: ly + 0.25, z: 0, r: 0.08, r2: 0.08, len: 0.06, sides: 6, axis: 'y' },
      { type: 'sphere', part: 'glow', color: 0xee2a1c, x, y: ly, z: 0, sx: 0.23, sy: 0.27, sz: 0.23 },
      { type: 'cyl', part: 'solid', color: 0xe2b636, x, y: ly - 0.25, z: 0, r: 0.07, r2: 0.07, len: 0.06, sides: 6, axis: 'y' },
      { type: 'cyl', part: 'solid', color: 0xe2b636, x, y: ly - 0.42, z: 0, r: 0.015, r2: 0.04, len: 0.28, sides: 5, axis: 'y' },
    );
    out.glows.push(worldGlow(place, x, ly, 0, 0.9, [1.0, 0.34, 0.14], 210));
    if (i % 3 === 1) {
      out.lights.push(worldLight(place, x, ly - 0.1, 0, [1.62, 0.44, 0.18], 6.0, 0));
    }
  }
  return out;
}

/**
 * Stacked projecting Chinese shop signs extending over the sidewalk away from the carriageway.
 * @param {LifePlace} place
 * @returns {PlacedLife}
 */
export function signs(place) {
  const out = blank(place, 'signs');
  const dir = place.side ?? 1;
  const seed = place.seed ?? 1;
  const palette = [
    { bg: '#9e1c1a', border: '#e8be38', ink: '#ffe47a' },
    { bg: '#d8a62a', border: '#7c1410', ink: '#580c08' },
    { bg: '#165236', border: '#e8be38', ink: '#ffe47a' },
    { bg: '#201816', border: '#e2b636', ink: '#ffd85c' },
  ];
  out.shapes.push(
    { type: 'cyl', part: 'solid', color: 0x3b221a, x: 0, y: 3.45, z: 0, r: 0.07, r2: 0.09, len: 6.9, sides: 6, axis: 'y' },
  );
  out.circles.push(worldCircle(place, 0, 0, 0, 0.14, 0, 6.9));
  const ys = [3.15, 4.55, 5.95];
  for (let i = 0; i < ys.length; i++) {
    const y = ys[i];
    const pal = palette[(seed + i) % palette.length];
    const text = RYUMON_SIDE_SIGNS[(seed + i * 5) % RYUMON_SIDE_SIGNS.length];
    const px = dir * 0.52;
    out.shapes.push(
      { type: 'box', part: 'solid', color: 0x261a14, x: dir * 0.28, y: y + 0.44, z: 0, sx: 0.56, sy: 0.06, sz: 0.06 },
      { type: 'box', part: 'solid', color: 0x261a14, x: dir * 0.28, y: y - 0.44, z: 0, sx: 0.56, sy: 0.06, sz: 0.06 },
      {
        type: 'sign', part: 'sign', text, color: 0xffffff,
        bg: pal.bg, border: pal.border, ink: pal.ink, vertical: true, double: true,
        x: px, y, z: 0, sx: 0.62, sy: 1.15, sz: 0.08,
      },
    );
  }
  return out;
}

/** @param {LifePlace} place @returns {PlacedLife} */
export function firecrackers(place) {
  const out = blank(place, 'firecrackers');
  out.firecrackerId = place.firecrackerId ?? out.seed;
  const hw = place.hw ?? 6;
  const poleX = hw + 0.65;
  const poleH = 5.05;
  const endY = 4.85;
  const midY = 4.4;
  const sag = endY - midY;
  const span = poleX * 2;
  const ropeY = (/** @type {number} */ x) => {
    const t = (x + poleX) / span;
    return endY - 4 * sag * t * (1 - t);
  };

  for (const side of [-1, 1]) {
    const px = side * poleX;
    out.shapes.push(
      { type: 'cyl', part: 'solid', color: 0x6e1a18, x: px, y: poleH * 0.5, z: 0, r: 0.08, r2: 0.11, len: poleH, sides: 8, axis: 'y' },
      { type: 'cyl', part: 'solid', color: 0x9c968c, x: px, y: 0.22, z: 0, r: 0.16, r2: 0.2, len: 0.44, sides: 8, axis: 'y' },
    );
    out.circles.push(worldCircle(place, px, 0, 0, 0.16, 0, poleH));
  }

  const segs = 10;
  for (let i = 0; i < segs; i++) {
    const x0 = -poleX + (span * i) / segs;
    const x1 = -poleX + (span * (i + 1)) / segs;
    out.shapes.push({ type: 'line', part: 'line', color: 0x3b2618, a: [x0, ropeY(x0), 0], b: [x1, ropeY(x1), 0], hung: true });
    if (i > 0 && i < segs) {
      out.shapes.push({ type: 'cyl', part: 'solid', color: 0xc81e18, x: x0, y: ropeY(x0) - 0.16, z: 0, r: 0.08, r2: 0.08, len: 0.28, sides: 6, axis: 'y', hung: true });
    }
  }

  for (const frac of [-0.62, -0.25, 0.25, 0.62]) {
    const x = frac * hw;
    const topY = ropeY(x);
    out.shapes.push({ type: 'line', part: 'line', color: 0x3b2618, a: [x, topY, 0], b: [x, 1.1, 0], hung: true });
    for (let y = 1.24; y < topY - 0.28; y += 0.34) {
      out.shapes.push(
        { type: 'cyl', part: 'solid', color: y < 1.7 ? 0xe0281c : 0xc01a16, x, y, z: 0, r: 0.09, r2: 0.1, len: 0.28, sides: 6, axis: 'y', hung: true },
        { type: 'cyl', part: 'solid', color: 0xe2b636, x, y: y - 0.13, z: 0, r: 0.095, r2: 0.095, len: 0.04, sides: 6, axis: 'y', hung: true },
      );
    }
  }
  return out;
}

/** Convenience dispatcher by name. @param {string} kind @param {LifePlace} place @returns {PlacedLife} */
export function placeStreetLife(kind, place) {
  if (kind === 'banderitas') return banderitas(place);
  if (kind === 'laundry') return laundry(place);
  if (kind === 'court') return court(place);
  if (kind === 'church') return church(place);
  if (kind === 'market') return market(place);
  if (kind === 'boatyard') return boatyard(place);
  if (kind === 'gate') return gate(place);
  if (kind === 'lanterns') return lanterns(place);
  if (kind === 'signs') return signs(place);
  if (kind === 'firecrackers') return firecrackers(place);
  throw new Error(`unknown street-life kind: ${kind}`);
}
