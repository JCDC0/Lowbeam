/**
 * Pure placement descriptors for what moves and hangs in TALA: banderitas, laundry,
 * basketball half court, small church with blue neon cross, fish market, and boatyard.
 * Each function takes `{ x, y, z, yaw, seed, ... }` and returns shapes, colliders and lights.
 * Nothing is placed on the map here.
 */

import { makeRng } from '../core/rng.js';
import { bentTube, capsulePlate, chamferBox, taperedPost } from './fittings.js';
import { HANBIT_NAME, HANBIT_SIDE_SIGNS, HANBIT_TENT_SIGNS } from './kuroshio/hanbit-signs.js';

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
 *   type: 'box' | 'cyl' | 'sphere' | 'quad' | 'tri' | 'line' | 'flag' | 'sign' | 'weld' | 'tube' | 'capsule' | 'chamfer' | 'mesh',
 *   part: 'solid' | 'glow' | 'cross' | 'cloth' | 'sign' | 'weld' | 'line' | 'ground' | 'paving' | 'water' | 'willow',
 *   color: number,
 *   x?: number, y?: number, z?: number, sx?: number, sy?: number, sz?: number,
 *   r?: number, r2?: number, len?: number, sides?: number, axis?: 'x' | 'y' | 'z',
 *   a?: V3, b?: V3, c?: V3, d?: V3, sway?: number[], phase?: number, text?: string,
 *   bg?: string, border?: string, ink?: string, vertical?: boolean, double?: boolean,
 *   rotX?: number, rotY?: number, rotZ?: number, hung?: boolean,
 *   pts?: V3[], radii?: number | number[], caps?: boolean,
 *   ch?: number, topBevel?: number, bottomBevel?: number, top?: boolean, bottom?: boolean, steps?: number,
 *   tris?: number[], uvs?: number[], swayVerts?: number[], rounded?: number, frameColor?: number, litFrame?: boolean, framePart?: 'solid' | 'glow',
 *   front?: boolean, back?: boolean, showSides?: boolean
 * }} LifeShape
 */
/**
 * @typedef {{
 *   kind: 'banderitas' | 'laundry' | 'court' | 'church' | 'market' | 'boatyard' | 'gate' | 'lanterns' | 'signs' | 'firecrackers' | 'hansigns' | 'tent' | 'wires' | 'claws' | 'arch' | 'andon' | 'chochin' | 'ishidoro' | 'willow' | 'ditch' | 'kabukimon' | 'paving',
 *   x: number, y: number, z: number, yaw: number, seed: number,
 *   shapes: LifeShape[], circles: Circle[], boxes: Box[], lights: BakeLight[],
 *   glows: LifeGlow[], welders: WelderSpot[], crossFar?: number, firecrackerId?: number,
 *   smoke?: V3[]
 * }} PlacedLife
 */

export const STREET_LIFE_KINDS = /** @type {const} */ (['banderitas', 'laundry', 'court', 'church', 'market', 'boatyard', 'gate', 'lanterns', 'signs', 'firecrackers', 'hansigns', 'tent', 'wires', 'claws', 'arch', 'andon', 'chochin', 'ishidoro', 'willow', 'ditch', 'kabukimon', 'paving']);
export const HANAMACHI_GATE_TEXT = '花町';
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

/**
 * Returns a CCW rounded rectangle outline in the XY plane (seen from +Z).
 * @param {number} w @param {number} h @param {number} radius @param {number} [steps]
 * @returns {[number, number][]}
 */
export function roundedRectOutline(w, h, radius, steps = 4) {
  const hw = w * 0.5;
  const hh = h * 0.5;
  const r = Math.max(0.005, Math.min(radius, hw * 0.48, hh * 0.48));
  /** @type {[number, number, number][]} */
  const corners = [
    [hw - r, -hh + r, -Math.PI * 0.5],
    [hw - r, hh - r, 0],
    [-hw + r, hh - r, Math.PI * 0.5],
    [-hw + r, -hh + r, Math.PI],
  ];
  /** @type {[number, number][]} */
  const pts = [];
  for (const [cx, cy, a0] of corners) {
    for (let i = 0; i <= steps; i++) {
      const a = a0 + (i / steps) * (Math.PI * 0.5);
      pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
    }
  }
  return pts;
}

/**
 * Emits a closed rounded-rectangle prism centered at `(cx, cy, cz)` with outward winding.
 * @param {import('./fittings.js').Builder} b @param {string} key
 * @param {number} cx @param {number} cy @param {number} cz
 * @param {number} w @param {number} h @param {number} d @param {number} radius @param {number} [steps]
 */
function roundedRectPrism(b, key, cx, cy, cz, w, h, d, radius, steps = 4) {
  const outline = roundedRectOutline(w, h, radius, steps);
  const z0 = cz - d * 0.5;
  const z1 = cz + d * 0.5;
  const n = outline.length;
  for (let i = 0; i < n; i++) {
    const p0 = outline[i];
    const p1 = outline[(i + 1) % n];
    b.quad(key, [cx + p0[0], cy + p0[1], z0], [cx + p1[0], cy + p1[1], z0], [cx + p1[0], cy + p1[1], z1], [cx + p0[0], cy + p0[1], z1]);
    b.tri(key, [cx, cy, z1], [cx + p0[0], cy + p0[1], z1], [cx + p1[0], cy + p1[1], z1]);
    b.tri(key, [cx, cy, z0], [cx + p1[0], cy + p1[1], z0], [cx + p0[0], cy + p0[1], z0]);
  }
}

/** @returns {import('./fittings.js').Builder & { tris: number[] }} */
function triCollector() {
  /** @type {number[]} */
  const tris = [];
  return {
    tris,
    color: 0xffffff,
    setColor() {
      return this;
    },
    tri(_k, a, b, c) {
      tris.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
      return this;
    },
    quad(_k, a, b, c, d) {
      tris.push(
        a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2],
        a[0], a[1], a[2], c[0], c[1], c[2], d[0], d[1], d[2],
      );
      return this;
    },
  };
}

/**
 * Tessellates a pure fitting `LifeShape` (`tube`, `capsule`, `chamfer`, `mesh`, or rounded `sign` frame)
 * into flat outward-wound triangles `[ax,ay,az, bx,by,bz, cx,cy,cz, ...]` in shape-local space.
 * @param {LifeShape} s
 * @returns {number[]}
 */
export function shapeTris(s) {
  if (s.type === 'mesh') return s.tris ?? [];
  const col = triCollector();
  if (s.type === 'tube' && s.pts && s.pts.length >= 2) {
    bentTube(col, 'k', s.pts, s.radii ?? s.r ?? 0.05, s.sides ?? 10, {
      capStart: s.caps !== false,
      capEnd: s.caps !== false,
    });
    return col.tris;
  }
  if (s.type === 'capsule') {
    capsulePlate(col, 'k', 0, 0, 0, s.sx ?? 1, s.sy ?? 0.4, s.sz ?? 0.16, s.steps ?? 6, {
      front: s.front !== false,
      back: s.back !== false,
      sides: s.showSides !== false,
    });
    return col.tris;
  }
  if (s.type === 'chamfer') {
    chamferBox(col, 'k', 0, 0, 0, s.sx ?? 1, s.sy ?? 1, s.sz ?? 1, s.ch ?? 0.04, {
      top: s.top !== false,
      bottom: s.bottom !== false,
      topBevel: s.topBevel ?? 0,
      bottomBevel: s.bottomBevel ?? 0,
    });
    return col.tris;
  }
  if (s.type === 'sign' && s.rounded) {
    roundedRectPrism(col, 'k', 0, 0, 0, s.sx ?? 0.8, s.sy ?? 1.5, s.sz ?? 0.22, s.rounded, s.steps ?? 4);
    return col.tris;
  }
  return col.tris;
}

/** @param {LifeShape[]} shapes @param {'solid' | 'glow'} part @param {number} color @param {V3[]} pts @param {number} r @param {number} [sides] @param {boolean} [caps] */
function addTube(shapes, part, color, pts, r, sides = 10, caps = true) {
  shapes.push({ type: 'tube', part, color, pts, r, sides, caps });
}

/** @param {LifeShape[]} shapes @param {'solid' | 'glow'} part @param {number} color @param {number} x @param {number} y @param {number} z @param {number} y1 @param {number} r0 @param {number} r1 @param {number} [sides] @param {boolean} [capTop] */
function addTaperedPost(shapes, part, color, x, y, z, y1, r0, r1, sides = 10, capTop = false) {
  const col = triCollector();
  taperedPost(col, 'k', x, y, z, y1, r0, r1, sides, { capBottom: false, capTop });
  shapes.push({ type: 'mesh', part, color, tris: col.tris });
}

/** Adds a low-poly rounded plush blob (10 sides around, 2 height bands) for claw machines. @param {LifeShape[]} shapes @param {number} color @param {number} cx @param {number} cy @param {number} cz @param {number} r */
function addPlush(shapes, color, cx, cy, cz, r) {
  const tris = /** @type {number[]} */ ([]);
  const sides = 10;
  /** @type {V3} */
  const top = [cx, cy + r * 1.15, cz];
  /** @type {V3} */
  const bot = [cx, cy - r * 0.72, cz];
  /** @type {V3[]} */
  const ring = [];
  for (let i = 0; i < sides; i++) {
    const a = (i / sides) * Math.PI * 2;
    ring.push([cx + Math.cos(a) * r, cy, cz + Math.sin(a) * r]);
  }
  for (let i = 0; i < sides; i++) {
    const j = (i + 1) % sides;
    tris.push(...ring[j], ...ring[i], ...top, ...ring[i], ...ring[j], ...bot);
  }
  shapes.push({ type: 'mesh', part: 'glow', color, tris });
}

/** @param {number[]} tris @param {V3} a @param {V3} b @param {V3} c @param {V3} d */
function pushQuadArr(tris, a, b, c, d) {
  tris.push(
    a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2],
    a[0], a[1], a[2], c[0], c[1], c[2], d[0], d[1], d[2],
  );
}

const HANBIT_SIGN_PALETTES = [
  { bg: '#ff2a8a', border: '#ffd4eb', ink: '#180610', glow: 0xff469c },
  { bg: '#160b18', border: '#ff2e90', ink: '#ff70ba', glow: 0xff3b94 },
  { bg: '#14e0f4', border: '#c6fbff', ink: '#061c24', glow: 0x3ef0ff },
  { bg: '#081e28', border: '#1ee6ff', ink: '#74f4ff', glow: 0x24e8ff },
  { bg: '#ffe028', border: '#fff6b8', ink: '#1e1404', glow: 0xffe44a },
  { bg: '#221506', border: '#ffda24', ink: '#ffe660', glow: 0xffd838 },
  { bg: '#f6f8fc', border: '#263448', ink: '#d61c24', glow: 0xe8f2ff },
  { bg: '#e6242c', border: '#ffd8da', ink: '#fffaf4', glow: 0xff4a52 },
  { bg: '#f6f4ee', border: '#ff2b8a', ink: '#10141c', glow: 0xfff8f0 },
  { bg: '#d81c28', border: '#ffde40', ink: '#1a0608', glow: 0xff3840 },
];

/**
 * Stacked illuminated HANBIT sidewalk sign tower: 3 to 5 rounded lightboxes (0.8 x 1.5 m)
 * starting at 3.2 m clear height up to at most 12 m on a tapered steel post with brackets.
 * @param {LifePlace & { lit?: boolean }} place
 * @returns {PlacedLife}
 */
export function hansigns(place) {
  const out = blank(place, 'hansigns');
  const rng = makeRng((place.seed ?? 1) ^ 0x4a11b7);
  const dir = place.side ?? 1;
  const count = rng.int(3, 5);
  const sy = 1.5;
  const sx = 0.8;
  const sz = 0.22;
  const minBottom = 3.2;
  const maxTop = 12.0;
  const step = count === 5 ? 1.825 : count === 4 ? 1.98 : 2.1;
  const postTop = Math.min(maxTop, minBottom + (count - 1) * step + sy) + 0.35;

  addTaperedPost(out.shapes, 'solid', 0x3b424c, 0, 0, 0, postTop, 0.115, 0.068, 10);
  out.shapes.push(
    { type: 'cyl', part: 'solid', color: 0x5c646e, x: 0, y: 0.16, z: 0, r: 0.21, r2: 0.15, len: 0.32, sides: 12, axis: 'y' },
    { type: 'cyl', part: 'solid', color: 0x525a66, x: 0, y: postTop + 0.04, z: 0, r: 0.085, r2: 0.04, len: 0.1, sides: 10, axis: 'y', caps: false },
  );
  out.circles.push(worldCircle(place, 0, 0, 0, 0.17, 0, postTop));

  const palStart = rng.int(0, HANBIT_SIGN_PALETTES.length - 1);
  const textStart = rng.int(0, HANBIT_SIDE_SIGNS.length - 1);
  let litColor = [1.0, 0.4, 0.72];

  for (let i = 0; i < count; i++) {
    const cy = Math.min(maxTop - sy * 0.5, minBottom + sy * 0.5 + i * step);
    const pal = HANBIT_SIGN_PALETTES[(palStart + i * 3) % HANBIT_SIGN_PALETTES.length];
    const text = HANBIT_SIDE_SIGNS[(textStart + i * 5) % HANBIT_SIDE_SIGNS.length];
    const px = dir * 0.64;

    if (i === 1) {
      const hex = pal.glow;
      litColor = [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255];
    }

    for (const dy of [-0.46, 0.46]) {
      const by = cy + dy;
      addTube(out.shapes, 'solid', 0x454d58, [
        [0, by, 0],
        [dir * 0.28, by, 0],
      ], 0.032, 10, false);
    }

    out.shapes.push({
      type: 'sign',
      part: 'sign',
      text,
      color: 0xffffff,
      bg: pal.bg,
      border: pal.border,
      ink: pal.ink,
      frameColor: pal.glow,
      framePart: 'glow',
      rounded: 0.12,
      steps: 2,
      vertical: true,
      double: true,
      x: px,
      y: cy,
      z: 0,
      sx,
      sy,
      sz,
    });
  }

  if (place.lit !== false) {
    out.lights.push(worldLight(
      place,
      dir * 0.85,
      Math.min(7.5, minBottom + sy + 1.1),
      0,
      [litColor[0] * 1.9, litColor[1] * 1.9, litColor[2] * 1.9],
      11,
      0,
    ));
  }
  return out;
}

/**
 * Korean street food tent (pojangmacha): 5 x 3 m footprint, orange or red sagging tarp roof on
 * bent 10-sided steel poles, rolled-up front curtain, glowing translucent vinyl side panels,
 * counter with two 16-sided steaming pots, six round stools, sagging bulb wire, and a sign from
 * `HANBIT_TENT_SIGNS`. Local `+Z` faces the road; solid as a whole.
 * @param {LifePlace & { lit?: boolean }} place
 * @returns {PlacedLife}
 */
export function tent(place) {
  const out = blank(place, 'tent');
  const rng = makeRng((place.seed ?? 1) ^ 0x7e47a1);
  const hw = 2.5;
  const hd = 1.5;
  const eaveBack = 2.28;
  const eaveFront = 2.4;
  const ridgeY = 2.88;
  const isOrange = rng.chance(0.68);
  const tarpMain = isOrange ? 0xe85c18 : 0xc82820;
  const tarpAlt = isOrange ? 0xd44a12 : 0xb21e18;
  const tarpUnder = isOrange ? 0xff9e52 : 0xe86452;
  const signText = HANBIT_TENT_SIGNS[rng.int(0, HANBIT_TENT_SIGNS.length - 1)];

  const ribXs = [-2.4, -0.8, 0.8, 2.4];
  const steel = 0x5d6670;
  const darkSteel = 0x353b42;

  const roofAt = (/** @type {number} */ x, /** @type {number} */ v) => {
    const z = -hd + v * (hd * 2);
    const eave = eaveBack + (eaveFront - eaveBack) * v;
    const arch = Math.sin(v * Math.PI) * (ridgeY - eave);
    const bayPos = ((x + 2.4) / 1.6) % 1;
    const bp = bayPos < 0 ? bayPos + 1 : bayPos;
    const sag = -0.1 * Math.sin(bp * Math.PI) * Math.sin(v * Math.PI);
    return /** @type {V3} */ ([x, eave + arch + sag, z]);
  };

  for (const rx of ribXs) {
    /** @type {V3[]} */
    const ribPts = [];
    ribPts.push([rx, 0, -hd + 0.08]);
    ribPts.push([rx, eaveBack - 0.1, -hd + 0.08]);
    const isOuter = rx === -2.4 || rx === 2.4;
    const archSteps = isOuter ? 4 : 2;
    for (let j = 0; j <= archSteps; j++) {
      const p = roofAt(rx, j / archSteps);
      ribPts.push([p[0], p[1] - 0.035, p[2]]);
    }
    ribPts.push([rx, eaveFront - 0.1, hd - 0.08]);
    if (isOuter) ribPts.push([rx, 0, hd - 0.08]);
    addTube(out.shapes, 'solid', steel, ribPts, 0.034, 10, false);
  }
  addTube(out.shapes, 'solid', darkSteel, [[-2.46, ridgeY - 0.04, 0], [2.46, ridgeY - 0.04, 0]], 0.028, 10, false);
  addTube(out.shapes, 'solid', darkSteel, [[-2.46, eaveFront - 0.06, hd - 0.08], [2.46, eaveFront - 0.06, hd - 0.08]], 0.026, 10, false);
  addTube(out.shapes, 'solid', darkSteel, [[-2.46, eaveBack - 0.06, -hd + 0.08], [2.46, eaveBack - 0.06, -hd + 0.08]], 0.026, 10, false);

  /** @type {number[]} */
  const roofOutA = [];
  /** @type {number[]} */
  const roofOutB = [];
  /** @type {number[]} */
  const roofIn = [];
  const nx = 6;
  const nz = 3;
  for (let i = 0; i < nx; i++) {
    const x0 = -hw + (i / nx) * (hw * 2);
    const x1 = -hw + ((i + 1) / nx) * (hw * 2);
    const dst = Math.floor(i / 2) % 2 === 0 ? roofOutA : roofOutB;
    for (let j = 0; j < nz; j++) {
      const v0 = j / nz;
      const v1 = (j + 1) / nz;
      const a = roofAt(x0, v0);
      const b = roofAt(x1, v0);
      const c = roofAt(x1, v1);
      const d = roofAt(x0, v1);
      pushQuadArr(dst, d, c, b, a);
      pushQuadArr(roofIn, [a[0], a[1] - 0.02, a[2]], [b[0], b[1] - 0.02, b[2]], [c[0], c[1] - 0.02, c[2]], [d[0], d[1] - 0.02, d[2]]);
    }
  }
  out.shapes.push(
    { type: 'mesh', part: 'solid', color: tarpMain, tris: roofOutA },
    { type: 'mesh', part: 'solid', color: tarpAlt, tris: roofOutB },
    { type: 'mesh', part: 'glow', color: tarpUnder, tris: roofIn },
  );

  /** @type {number[]} */
  const backTarp = [];
  for (let i = 0; i < nx; i++) {
    const x0 = -hw + (i / nx) * (hw * 2);
    const x1 = -hw + ((i + 1) / nx) * (hw * 2);
    const top0 = roofAt(x0, 0);
    const top1 = roofAt(x1, 0);
    const fold0 = Math.sin(i * 1.4) * 0.04;
    const fold1 = Math.sin((i + 1) * 1.4) * 0.04;
    pushQuadArr(backTarp, [x1, 0.06, -hd + fold1], [x0, 0.06, -hd + fold0], top0, top1);
    pushQuadArr(backTarp, [x0, 0.06, -hd + fold0 + 0.015], [x1, 0.06, -hd + fold1 + 0.015], [top1[0], top1[1], top1[2] + 0.015], [top0[0], top0[1], top0[2] + 0.015]);
  }
  out.shapes.push({ type: 'mesh', part: 'solid', color: tarpAlt, tris: backTarp });

  // The sides: a skirt of the tarp, over it clear vinyl in panels, bright under the bulbs and dim at the counter, with the shadows of who eats inside.
  const vinyl = isOrange ? [0x9c5420, 0xc47a34, 0xeaa854] : [0x9c4a2a, 0xc46c40, 0xe89a60];
  const bands = [0.27, 0.5, 0.75, 1];
  /** @type {number[][]} */
  const glass = [[], [], []];
  /** @type {number[]} */
  const seams = [];
  /** @type {number[]} */
  const shades = [];
  for (const side of [-1, 1]) {
    const at = (/** @type {number} */ v, /** @type {number} */ t, /** @type {number} */ out_ = 0) => {
      const top = roofAt(side * hw, v);
      return /** @type {V3} */ ([side * (hw - 0.04 + out_ + Math.sin(v * Math.PI) * Math.sin(t * Math.PI) * 0.09), 0.08 + (top[1] - 0.08) * t, top[2]]);
    };
    const panel = (/** @type {number[]} */ dst, /** @type {number} */ v0, /** @type {number} */ v1, /** @type {number} */ t0, /** @type {number} */ t1, /** @type {number} */ out_, /** @type {boolean} */ both) => {
      const [a, b, c, d] = [at(v0, t0, out_), at(v1, t0, out_), at(v1, t1, out_), at(v0, t1, out_)];
      if (side > 0) pushQuadArr(dst, b, a, d, c);
      else pushQuadArr(dst, a, b, c, d);
      if (!both) return;
      for (const p of [a, b, c, d]) p[0] -= side * 0.02;
      if (side > 0) pushQuadArr(dst, a, b, c, d);
      else pushQuadArr(dst, b, a, d, c);
    };
    for (let j = 0; j < 4; j++) {
      const [v0, v1] = [j / 4, (j + 1) / 4];
      panel(seams, v0, v1, 0, bands[0], 0.004, true);
      for (let q = 0; q < 3; q++) panel(glass[q], v0, v1, bands[q], bands[q + 1], 0, true);
      panel(seams, v0, v1, bands[2] - 0.012, bands[2] + 0.012, 0.012, false);
      if (j) panel(seams, v0 - 0.012, v0 + 0.012, bands[0], 1, 0.012, false);
    }
    for (const [v, y] of [[0.36 + rng.range(-0.05, 0.05), 1.3], [0.66 + rng.range(-0.05, 0.05), 1.22]]) {
      const z = -hd + v * hd * 2;
      const x = side * (hw + 0.045);
      /** A flat shape on the vinyl, its middle first. @param {[number, number][]} pts */
      const cut = (pts) => {
        for (let q = 0; q < pts.length; q++) {
          const [a, b] = [pts[q], pts[(q + 1) % pts.length]];
          const [m, p, r] = [[x, pts.reduce((e, w) => e + w[1], 0) / pts.length, pts.reduce((e, w) => e + w[0], 0) / pts.length], [x, a[1], a[0]], [x, b[1], b[0]]];
          if (side > 0) shades.push(...m, ...r, ...p);
          else shades.push(...m, ...p, ...r);
        }
      };
      cut(Array.from({ length: 9 }, (_, q) => [z + Math.cos((q / 9) * Math.PI * 2) * 0.12, y + 0.18 + Math.sin((q / 9) * Math.PI * 2) * 0.15]));
      cut([[z + 0.27, y - 0.62], [z + 0.26, y - 0.12], [z + 0.15, y + 0.02], [z - 0.15, y + 0.02], [z - 0.26, y - 0.12], [z - 0.27, y - 0.62]]);
    }
    const apron = [];
    for (let j = 0; j < nz; j++) {
      const v0 = j / nz;
      const v1 = (j + 1) / nz;
      const p0 = roofAt(side * hw, v0);
      const p1 = roofAt(side * hw, v1);
      if (side > 0) pushQuadArr(apron, [p1[0], p1[1] - 0.24, p1[2]], [p0[0], p0[1] - 0.24, p0[2]], p0, p1);
      else pushQuadArr(apron, [p0[0], p0[1] - 0.24, p0[2]], [p1[0], p1[1] - 0.24, p1[2]], p1, p0);
    }
    out.shapes.push({ type: 'mesh', part: 'solid', color: tarpMain, tris: apron });
  }
  glass.forEach((tris, q) => out.shapes.push({ type: 'mesh', part: 'glow', color: vinyl[q], tris }));
  out.shapes.push({ type: 'mesh', part: 'solid', color: tarpAlt, tris: seams }, { type: 'mesh', part: 'glow', color: 0x4a2410, tris: shades });

  addTube(out.shapes, 'solid', tarpAlt, [[-hw + 0.06, eaveFront - 0.14, hd + 0.03], [hw - 0.06, eaveFront - 0.14, hd + 0.03]], 0.13, 12, true);
  for (const bx of [-1.85, 0, 1.85]) {
    out.shapes.push({ type: 'cyl', part: 'solid', color: 0x3b2820, x: bx, y: eaveFront - 0.14, z: hd + 0.03, r: 0.142, r2: 0.142, len: 0.06, sides: 12, axis: 'x', caps: false });
  }

  out.shapes.push({
    type: 'sign',
    part: 'sign',
    text: signText,
    color: 0xffffff,
    bg: isOrange ? '#ff8818' : '#d82020',
    border: '#fff0b8',
    ink: '#240b04',
    frameColor: isOrange ? 0xffa640 : 0xff5a4a,
    framePart: 'glow',
    rounded: 0.09,
    steps: 2,
    double: false,
    x: 0,
    y: eaveFront + 0.18,
    z: hd + 0.11,
    sx: 2.8,
    sy: 0.54,
    sz: 0.08,
  });

  const counterZ = -0.35;
  out.shapes.push(
    { type: 'chamfer', part: 'solid', color: 0x9c6e42, x: 0, y: 0.87, z: counterZ, sx: 4.1, sy: 0.08, sz: 0.72, ch: 0.04 },
    { type: 'chamfer', part: 'solid', color: 0x734e2c, x: 0, y: 0.44, z: counterZ + 0.25, sx: 3.85, sy: 0.76, sz: 0.06, ch: 0.02 },
  );
  for (const lx of [-1.88, 1.88]) {
    addTaperedPost(out.shapes, 'solid', 0x4c3420, lx, 0, counterZ + 0.22, 0.84, 0.045, 0.036, 10);
    addTaperedPost(out.shapes, 'solid', 0x4c3420, lx, 0, counterZ - 0.24, 0.84, 0.045, 0.036, 10);
  }

  /** @type {V3[]} */
  const smoke = [];
  for (const [potX, potColor] of /** @type {[number, number][]} */ ([[-0.92, 0xbec8d0], [0.56, 0xcbd2d6]])) {
    out.shapes.push(
      { type: 'cyl', part: 'solid', color: potColor, x: potX, y: 1.09, z: counterZ - 0.06, r: 0.22, r2: 0.25, len: 0.3, sides: 16, axis: 'y', caps: false },
      { type: 'cyl', part: 'glow', color: 0xffd27a, x: potX, y: 1.245, z: counterZ - 0.06, r: 0.22, r2: 0.22, len: 0.02, sides: 16, axis: 'y' },
      { type: 'cyl', part: 'solid', color: 0x9aa4ac, x: potX + 0.06, y: 1.29, z: counterZ - 0.12, r: 0.24, r2: 0.22, len: 0.04, sides: 16, axis: 'y', rotZ: -0.28 },
    );
    smoke.push(toWorld(place, potX, 1.32, counterZ - 0.06));
  }
  out.smoke = smoke;

  for (let i = 0; i < 6; i++) {
    const sx = -1.75 + i * 0.7;
    const sz = 0.56 + (i % 2) * 0.14;
    const col = i % 2 === 0 ? 0xd82824 : 0x2464c0;
    const dark = i % 2 === 0 ? 0x9c1816 : 0x1a468c;
    out.shapes.push(
      { type: 'cyl', part: 'solid', color: col, x: sx, y: 0.45, z: sz, r: 0.15, r2: 0.17, len: 0.055, sides: 12, axis: 'y' },
    );
    for (let li = 0; li < 4; li++) {
      const a = (li / 4) * Math.PI * 2 + Math.PI * 0.25;
      addTube(out.shapes, 'solid', dark, [
        [sx + Math.cos(a) * 0.12, 0.43, sz + Math.sin(a) * 0.12],
        [sx + Math.cos(a) * 0.19, 0.0, sz + Math.sin(a) * 0.19],
      ], 0.02, 10, false);
    }
  }

  const wireZ = 0.45;
  const wireY0 = 2.34;
  const wireSag = 0.16;
  for (let i = 0; i < 8; i++) {
    const t0 = i / 8;
    const t1 = (i + 1) / 8;
    const x0 = -2.35 + 4.7 * t0;
    const x1 = -2.35 + 4.7 * t1;
    out.shapes.push({
      type: 'line',
      part: 'line',
      color: 0x222024,
      a: [x0, wireY0 - 4 * wireSag * t0 * (1 - t0), wireZ],
      b: [x1, wireY0 - 4 * wireSag * t1 * (1 - t1), wireZ],
    });
  }
  for (let i = 0; i < 5; i++) {
    const t = (i + 0.5) / 5;
    const bx = -2.1 + 4.2 * t;
    const tn = (bx + 2.35) / 4.7;
    const wy = wireY0 - 4 * wireSag * tn * (1 - tn);
    out.shapes.push(
      { type: 'line', part: 'line', color: 0x201c1c, a: [bx, wy, wireZ], b: [bx, wy - 0.14, wireZ] },
      { type: 'cyl', part: 'glow', color: 0xffe49e, x: bx, y: wy - 0.21, z: wireZ, r: 0.06, r2: 0.04, len: 0.13, sides: 10, axis: 'y' },
    );
    out.glows.push(worldGlow(place, bx, wy - 0.21, wireZ, 0.85, [1.0, 0.72, 0.36], 180));
  }

  out.boxes.push(worldBox(place, 0, 0, hw, hd, 0, ridgeY));
  if (place.lit !== false) {
    out.lights.push(worldLight(place, 0, 2.05, 0.25, [3.0, 1.62, 0.68], 10.5, 0));
  }
  return out;
}

/**
 * Overhead utility wire bundle spanning a side street: 5 to 7 lines sagging differently from
 * >= 5.6 m clear, two tapered 10-sided poles on the sidewalks, a junction box and a hanging coil.
 * @param {LifePlace} place
 * @returns {PlacedLife}
 */
export function wires(place) {
  const out = blank(place, 'wires');
  const rng = makeRng((place.seed ?? 1) ^ 0x51a3e2);
  const hw = place.hw ?? 6;
  const poleX = hw + 0.72;
  const poleH = 7.7;
  const boxSide = rng.chance(0.5) ? -1 : 1;
  const coilSide = -boxSide;

  for (const side of [-1, 1]) {
    const px = side * poleX;
    addTaperedPost(out.shapes, 'solid', 0x484d54, px, 0, 0, poleH, 0.135, 0.088, 10);
    addTube(out.shapes, 'solid', 0x3b4048, [
      [px, 7.05, -0.34],
      [px, 7.05, 0.34],
    ], 0.032, 10, false);
    out.circles.push(worldCircle(place, px, 0, 0, 0.17, 0, poleH));
  }

  const bx = boxSide * (poleX - 0.18);
  out.shapes.push(
    { type: 'chamfer', part: 'solid', color: 0x7c848c, x: bx, y: 4.35, z: 0, sx: 0.28, sy: 0.56, sz: 0.38, ch: 0.035 },
  );
  addTube(out.shapes, 'solid', 0x282c32, [
    [bx, 4.63, 0.06],
    [boxSide * (poleX - 0.08), 6.9, 0.08],
  ], 0.024, 10, false);

  const cx = coilSide * (poleX - 0.24);
  const coilPts = /** @type {V3[]} */ ([]);
  const loops = 6;
  for (let i = 0; i <= loops; i++) {
    const a = (i / loops) * Math.PI * 2;
    coilPts.push([cx, 6.26 + Math.sin(a) * 0.24, Math.cos(a) * 0.2]);
  }
  addTube(out.shapes, 'solid', 0x1e2026, coilPts, 0.026, 10, false);

  const lineCount = rng.int(5, 7);
  const segs = 10;
  for (let li = 0; li < lineCount; li++) {
    const zOff = (li - (lineCount - 1) * 0.5) * 0.095 + rng.range(-0.02, 0.02);
    const yL = 6.72 + (li % 3) * 0.24 + rng.range(-0.04, 0.08);
    const yR = 6.72 + ((li + 1) % 3) * 0.24 + rng.range(-0.04, 0.08);
    const sag = 0.36 + rng.next() * 0.68;
    const tone = li % 2 === 0 ? 0x1a1c22 : 0x282b34;
    for (let i = 0; i < segs; i++) {
      const t0 = i / segs;
      const t1 = (i + 1) / segs;
      const x0 = -poleX + poleX * 2 * t0;
      const x1 = -poleX + poleX * 2 * t1;
      const y0 = yL + (yR - yL) * t0 - 4 * sag * t0 * (1 - t0);
      const y1 = yL + (yR - yL) * t1 - 4 * sag * t1 * (1 - t1);
      out.shapes.push({ type: 'line', part: 'line', color: tone, a: [x0, y0, zOff], b: [x1, y1, zOff] });
    }
  }
  return out;
}

/**
 * Row of 2 or 3 street-side claw machines with round domed canopies, lit showcase interiors,
 * colored plush lumps inside, coin doors and joysticks. Local `+Z` faces the road.
 * @param {LifePlace & { lit?: boolean }} place
 * @returns {PlacedLife}
 */
export function claws(place) {
  const out = blank(place, 'claws');
  const rng = makeRng((place.seed ?? 1) ^ 0xc1a45);
  const count = rng.chance(0.55) ? 3 : 2;
  const mw = 0.82;
  const md = 0.76;
  const step = 0.88;
  const cabPalette = [
    { body: 0xff469c, dark: 0xb81c68, glow: 0xffb2da, light: [1.55, 0.56, 1.1] },
    { body: 0x1cc8ee, dark: 0x0c789c, glow: 0xb4f4ff, light: [0.46, 1.35, 1.65] },
    { body: 0xf4c824, dark: 0xb8860c, glow: 0xfff0a8, light: [1.65, 1.32, 0.45] },
  ];
  const plushCols = [0xff88b8, 0xffe066, 0x80e8c4, 0xf6f0e4, 0xc89cff, 0xff9a54];
  const startPal = rng.int(0, cabPalette.length - 1);

  for (let i = 0; i < count; i++) {
    const cx = (i - (count - 1) * 0.5) * step;
    const pal = cabPalette[(startPal + i) % cabPalette.length];

    out.shapes.push(
      { type: 'chamfer', part: 'solid', color: pal.body, x: cx, y: 0.42, z: 0, sx: mw, sy: 0.84, sz: md, ch: 0.05 },
      { type: 'chamfer', part: 'solid', color: 0x262a32, x: cx, y: 0.34, z: md * 0.5 + 0.01, sx: 0.34, sy: 0.32, sz: 0.04, ch: 0.02 },
      { type: 'chamfer', part: 'solid', color: pal.dark, x: cx, y: 0.88, z: 0.08, sx: mw + 0.03, sy: 0.1, sz: md + 0.18, ch: 0.04 },
      { type: 'cyl', part: 'glow', color: 0xff2848, x: cx - 0.14, y: 0.99, z: md * 0.5 + 0.07, r: 0.022, r2: 0.038, len: 0.11, sides: 10, axis: 'y', caps: false },
      { type: 'cyl', part: 'glow', color: 0xffe84a, x: cx + 0.1, y: 0.94, z: md * 0.5 + 0.07, r: 0.042, r2: 0.042, len: 0.04, sides: 10, axis: 'y', caps: false },
      { type: 'chamfer', part: 'solid', color: pal.body, x: cx, y: 1.38, z: -md * 0.44, sx: mw, sy: 0.94, sz: 0.1, ch: 0.03 },
      { type: 'quad', part: 'glow', color: pal.glow, a: [cx - mw * 0.44, 0.95, -md * 0.36], b: [cx + mw * 0.44, 0.95, -md * 0.36], c: [cx + mw * 0.44, 1.82, -md * 0.36], d: [cx - mw * 0.44, 1.82, -md * 0.36] },
    );

    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        out.shapes.push({
          type: 'cyl', part: 'solid', color: 0xf4f6fa,
          x: cx + sx * (mw * 0.46), y: 1.38, z: sz * (md * 0.42),
          r: 0.034, r2: 0.034, len: 0.96, sides: 10, axis: 'y', caps: false,
        });
      }
    }

    for (let p = 0; p < 4; p++) {
      const px = cx + ((p % 2) * 2 - 1) * 0.18 + rng.range(-0.04, 0.04);
      const pz = (p < 2 ? 0.1 : -0.14) + rng.range(-0.04, 0.04);
      const col = plushCols[(startPal * 2 + i + p) % plushCols.length];
      addPlush(out.shapes, col, px, 1.04, pz, 0.11);
    }

    out.shapes.push(
      { type: 'line', part: 'line', color: 0xc8d0da, a: [cx, 1.82, 0.02], b: [cx, 1.56, 0.02] },
      { type: 'cyl', part: 'solid', color: 0xd0d6dc, x: cx, y: 1.54, z: 0.02, r: 0.055, r2: 0.03, len: 0.05, sides: 10, axis: 'y', caps: false },
    );

    const archPts = /** @type {V3[]} */ ([]);
    const domeTris = /** @type {number[]} */ ([]);
    const segs = 6;
    const rx = mw * 0.5;
    const ry = 0.26;
    const baseY = 1.85;
    for (let s = 0; s <= segs; s++) {
      const a = (s / segs) * Math.PI;
      archPts.push([cx + Math.cos(a) * rx, baseY + Math.sin(a) * ry, md * 0.45]);
    }
    for (let s = 0; s < segs; s++) {
      const a0 = (s / segs) * Math.PI;
      const a1 = ((s + 1) / segs) * Math.PI;
      const x0 = cx + Math.cos(a0) * rx;
      const y0 = baseY + Math.sin(a0) * ry;
      const x1 = cx + Math.cos(a1) * rx;
      const y1 = baseY + Math.sin(a1) * ry;
      pushQuadArr(domeTris, [x0, y0, md * 0.45], [x0, y0, -md * 0.45], [x1, y1, -md * 0.45], [x1, y1, md * 0.45]);
      domeTris.push(cx, baseY, md * 0.45, x0, y0, md * 0.45, x1, y1, md * 0.45);
      domeTris.push(cx, baseY, -md * 0.45, x1, y1, -md * 0.45, x0, y0, -md * 0.45);
    }
    out.shapes.push({ type: 'mesh', part: 'glow', color: pal.body, tris: domeTris });
    addTube(out.shapes, 'glow', pal.glow, archPts, 0.032, 10, false);
  }

  out.boxes.push(worldBox(place, 0, 0, count * step * 0.5, md * 0.54, 0, 2.12));
  if (place.lit !== false) {
    const p = cabPalette[startPal % cabPalette.length];
    out.lights.push(worldLight(place, 0, 1.45, md * 0.5 + 0.5, p.light, 6.5, 0));
  }
  return out;
}

/**
 * Light arch spanning a HANBIT side street from sidewalk to sidewalk: 7 m clear,
 * twin sweeping bent neon tubes in pink and cyan, steel cross-rings, and a double-sided
 * central rounded signboard showing `HANBIT_NAME`.
 * @param {LifePlace & { lit?: boolean }} place
 * @returns {PlacedLife}
 */
export function arch(place) {
  const out = blank(place, 'arch');
  const hw = place.hw ?? 6;
  const postX = hw + 0.72;
  const pylonTop = 7.45;
  const steel = 0x2d333c;
  const steelHi = 0x4b5462;
  const pink = 0xff2e94;
  const cyan = 0x1ce6ff;

  for (const side of [-1, 1]) {
    const px = side * postX;
    out.shapes.push(
      { type: 'cyl', part: 'solid', color: 0x6c7076, x: px, y: 0.35, z: 0, r: 0.42, r2: 0.34, len: 0.7, sides: 16, axis: 'y' },
      { type: 'cyl', part: 'solid', color: steelHi, x: px, y: 0.78, z: 0, r: 0.36, r2: 0.3, len: 0.18, sides: 12, axis: 'y' },
    );
    addTaperedPost(out.shapes, 'solid', steel, px, 0.85, 0, pylonTop, 0.28, 0.19, 12);
    out.shapes.push(
      { type: 'cyl', part: 'solid', color: steelHi, x: px, y: pylonTop + 0.1, z: 0, r: 0.24, r2: 0.16, len: 0.24, sides: 12, axis: 'y' },
    );
    addTube(out.shapes, 'glow', side < 0 ? pink : cyan, [
      [px - side * 0.26, 2.2, 0.22],
      [px - side * 0.26, 4.8, 0.22],
      [px - side * 0.18, 6.95, 0.22],
    ], 0.048, 10, true);
    addTube(out.shapes, 'glow', side < 0 ? cyan : pink, [
      [px - side * 0.26, 2.2, -0.22],
      [px - side * 0.26, 4.8, -0.22],
      [px - side * 0.18, 6.95, -0.22],
    ], 0.048, 10, true);
    out.circles.push(worldCircle(place, px, 0, 0, 0.36, 0, pylonTop));
  }

  const segs = 12;
  /** @type {V3[]} */
  const pinkPts = [];
  /** @type {V3[]} */
  const cyanPts = [];
  /** @type {V3[]} */
  const spinePts = [];
  for (let i = 0; i <= segs; i++) {
    const u = i / segs;
    const x = -postX + postX * 2 * u;
    const bump = Math.sin(u * Math.PI);
    pinkPts.push([x, 7.12 + bump * 2.38, 0.36]);
    cyanPts.push([x, 7.12 + bump * 2.98, -0.36]);
    spinePts.push([x, 7.06 + bump * 1.98, 0]);
  }
  addTube(out.shapes, 'glow', pink, pinkPts, 0.11, 12, true);
  addTube(out.shapes, 'glow', cyan, cyanPts, 0.11, 12, true);
  addTube(out.shapes, 'solid', steel, spinePts, 0.095, 10, true);

  for (let i = 2; i <= segs - 2; i += 2) {
    addTube(out.shapes, 'solid', steelHi, [pinkPts[i], spinePts[i], cyanPts[i]], 0.045, 10, false);
  }

  out.shapes.push({
    type: 'sign',
    part: 'sign',
    text: HANBIT_NAME,
    color: 0xffffff,
    bg: '#120820',
    border: '#ff2e94',
    ink: '#76f6ff',
    frameColor: pink,
    framePart: 'glow',
    rounded: 0.16,
    steps: 2,
    double: true,
    x: 0,
    y: 7.72,
    z: 0,
    sx: 4.6,
    sy: 1.12,
    sz: 0.28,
  });

  for (const frac of [0.22, 0.5, 0.78]) {
    const idx = Math.round(frac * segs);
    out.glows.push(
      worldGlow(place, pinkPts[idx][0], pinkPts[idx][1], pinkPts[idx][2], 2.2, [1.0, 0.25, 0.65], 340),
      worldGlow(place, cyanPts[idx][0], cyanPts[idx][1], cyanPts[idx][2], 2.2, [0.15, 0.9, 1.0], 340),
    );
  }

  if (place.lit !== false) {
    out.lights.push(
      worldLight(place, -hw * 0.35, 7.6, 0, [2.2, 0.48, 1.35], 12.5, 0),
      worldLight(place, hw * 0.35, 7.6, 0, [0.42, 1.85, 2.2], 12.5, 0),
    );
  }
  return out;
}

/**
 * Generates an outward-wound turned body from `[r, y]` profile points ordered bottom to top.
 * @param {[number, number][]} prof @param {number} segs
 * @param {number} [cx] @param {number} [cy] @param {number} [cz] @param {number} [angleOffset]
 * @returns {number[]}
 */
function latheTris(prof, segs, cx = 0, cy = 0, cz = 0, angleOffset = 0) {
  /** @type {number[]} */
  const tris = [];
  for (let j = 0; j < prof.length - 1; j++) {
    const [r0, y0] = prof[j];
    const [r1, y1] = prof[j + 1];
    if (r0 <= 1e-6 && r1 <= 1e-6) continue;
    for (let i = 0; i < segs; i++) {
      const a0 = angleOffset + (i / segs) * Math.PI * 2;
      const a1 = angleOffset + ((i + 1) / segs) * Math.PI * 2;
      const c0 = Math.cos(a0);
      const s0 = Math.sin(a0);
      const c1 = Math.cos(a1);
      const s1 = Math.sin(a1);
      const p0 = /** @type {V3} */ ([cx + c0 * r0, cy + y0, cz + s0 * r0]);
      const p1 = /** @type {V3} */ ([cx + c1 * r0, cy + y0, cz + s1 * r0]);
      const p2 = /** @type {V3} */ ([cx + c1 * r1, cy + y1, cz + s1 * r1]);
      const p3 = /** @type {V3} */ ([cx + c0 * r1, cy + y1, cz + s0 * r1]);
      if (r0 <= 1e-6) {
        tris.push(...p0, ...p3, ...p2);
      } else if (r1 <= 1e-6) {
        tris.push(...p0, ...p2, ...p1);
      } else {
        pushQuadArr(tris, p0, p3, p2, p1);
      }
    }
  }
  return tris;
}

/**
 * Standing wooden andon paper lantern, 1.11 m tall, glowing warm paper yellow (`#ffcf8a`).
 * @param {LifePlace & { lit?: boolean }} place
 * @returns {PlacedLife}
 */
export function andon(place) {
  const out = blank(place, 'andon');
  const cedar = 0x2e2117;
  const trim = 0x463222;
  const bronze = 0xa88440;
  const paper = 0xffcf8a;

  out.shapes.push(
    { type: 'chamfer', part: 'solid', color: cedar, x: 0, y: 0.045, z: 0, sx: 0.4, sy: 0.09, sz: 0.4, ch: 0.045, topBevel: 0.025, bottom: true },
  );
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      addTaperedPost(out.shapes, 'solid', trim, sx * 0.145, 0.08, sz * 0.145, 1.0, 0.024, 0.018, 10, false);
    }
  }
  const coreTris = latheTris([
    [0, 0.34], [0.125, 0.34], [0.142, 0.5], [0.142, 0.76], [0.125, 0.92], [0, 0.92],
  ], 12);
  out.shapes.push(
    { type: 'mesh', part: 'glow', color: paper, tris: coreTris },
    { type: 'cyl', part: 'solid', color: cedar, x: 0, y: 0.35, z: 0, r: 0.138, r2: 0.142, len: 0.036, sides: 12, axis: 'y', caps: true },
    { type: 'cyl', part: 'solid', color: cedar, x: 0, y: 0.91, z: 0, r: 0.142, r2: 0.138, len: 0.036, sides: 12, axis: 'y', caps: true },
    { type: 'chamfer', part: 'solid', color: cedar, x: 0, y: 1.035, z: 0, sx: 0.42, sy: 0.075, sz: 0.42, ch: 0.05, topBevel: 0.045, bottom: true },
  );
  const finialTris = latheTris([
    [0, 1.07], [0.048, 1.07], [0.03, 1.09], [0.042, 1.11], [0, 1.12],
  ], 10);
  out.shapes.push({ type: 'mesh', part: 'solid', color: bronze, tris: finialTris });
  out.circles.push(worldCircle(place, 0, 0, 0, 0.22, 0, 1.12));
  out.glows.push(worldGlow(place, 0, 0.63, 0, 0.7, [1.0, 0.74, 0.38], 170));
  if (place.lit !== false) {
    out.lights.push(worldLight(place, 0, 0.68, 0.12, [1.65, 1.06, 0.48], 6.0, 0));
  }
  return out;
}

/**
 * Row of five round pleated red and warm white chochin lanterns under a curved tiled timber eave.
 * Local `+Z` faces the street; back mounts at `z = -0.36`.
 * @param {LifePlace & { lit?: boolean }} place
 * @returns {PlacedLife}
 */
export function chochin(place) {
  const out = blank(place, 'chochin');
  const cedar = 0x2c2017;
  const tileDark = 0x262930;
  const tileLight = 0x3a3e48;
  const redPaper = 0xd63424;
  const whitePaper = 0xffcf8a;
  const lacquer = 0x1e1612;
  const eaveHalf = 1.72;
  const eaveY = 2.86;

  out.shapes.push(
    { type: 'chamfer', part: 'solid', color: cedar, x: 0, y: eaveY - 0.08, z: -0.31, sx: eaveHalf * 2 - 0.06, sy: 0.14, sz: 0.1, ch: 0.025, top: true, bottom: true },
  );
  for (const side of [-1, 1]) {
    addTube(out.shapes, 'solid', cedar, [
      [side * 1.24, eaveY - 0.36, -0.36],
      [side * 1.24, eaveY - 0.12, -0.14],
      [side * 1.24, eaveY - 0.02, 0.24],
    ], 0.036, 10, true);
  }
  const roofProf = /** @type {[number, number][]} */ ([
    [-0.38, eaveY + 0.34],
    [-0.08, eaveY + 0.16],
    [0.18, eaveY + 0.03],
    [0.36, eaveY + 0.0],
  ]);
  const cols = 6;
  for (let i = 0; i < cols; i++) {
    const x0 = -eaveHalf + (i / cols) * (eaveHalf * 2);
    const x1 = -eaveHalf + ((i + 1) / cols) * (eaveHalf * 2);
    const col = i % 2 === 0 ? tileDark : tileLight;
    for (let j = 0; j < roofProf.length - 1; j++) {
      const [z0, y0] = roofProf[j];
      const [z1, y1] = roofProf[j + 1];
      out.shapes.push(
        { type: 'quad', part: 'solid', color: col, a: [x0, y1, z1], b: [x1, y1, z1], c: [x1, y0, z0], d: [x0, y0, z0] },
        { type: 'quad', part: 'solid', color: cedar, a: [x1, y1 - 0.05, z1], b: [x0, y1 - 0.05, z1], c: [x0, y0 - 0.05, z0], d: [x1, y0 - 0.05, z0] },
      );
    }
    out.shapes.push(
      { type: 'quad', part: 'solid', color: tileDark, a: [x0, eaveY - 0.05, 0.36], b: [x1, eaveY - 0.05, 0.36], c: [x1, eaveY, 0.36], d: [x0, eaveY, 0.36] },
    );
  }
  for (const sx of [-1, 1]) {
    const xg = sx * eaveHalf;
    for (let j = 0; j < roofProf.length - 1; j++) {
      const [z0, y0] = roofProf[j];
      const [z1, y1] = roofProf[j + 1];
      const a = /** @type {V3} */ ([xg, y0, z0]);
      const b = /** @type {V3} */ ([xg, y0 - 0.05, z0]);
      const c = /** @type {V3} */ ([xg, y1 - 0.05, z1]);
      const d = /** @type {V3} */ ([xg, y1, z1]);
      out.shapes.push({ type: 'quad', part: 'solid', color: tileDark, a: sx > 0 ? b : a, b: sx > 0 ? a : b, c: sx > 0 ? d : c, d: sx > 0 ? c : d });
    }
  }
  for (let i = 0; i < 6; i++) {
    const tx = -eaveHalf + 0.28 + i * ((eaveHalf * 2 - 0.56) / 5);
    out.shapes.push({
      type: 'cyl', part: 'solid', color: tileLight,
      x: tx, y: eaveY - 0.015, z: 0.37, r: 0.042, r2: 0.042, len: 0.05, sides: 10, axis: 'z', caps: true,
    });
  }
  const hangZ = 0.08;
  out.shapes.push({
    type: 'line', part: 'line', color: 0x1c1410,
    a: [-1.42, eaveY - 0.16, hangZ], b: [1.42, eaveY - 0.16, hangZ],
  });
  for (let i = 0; i < 5; i++) {
    const lx = (i - 2) * 0.62;
    const isRed = i % 2 === 0;
    const bodyCol = isRed ? redPaper : whitePaper;
    const bodyY = eaveY - 0.44;
    const lanternTris = latheTris([
      [0, -0.22], [0.095, -0.21], [0.195, -0.08], [0.195, 0.08], [0.095, 0.21], [0, 0.22],
    ], 10, lx, bodyY, hangZ);
    out.shapes.push(
      { type: 'line', part: 'line', color: 0x1e1612, a: [lx, eaveY - 0.02, hangZ], b: [lx, bodyY + 0.22, hangZ] },
      { type: 'cyl', part: 'solid', color: lacquer, x: lx, y: bodyY + 0.225, z: hangZ, r: 0.085, r2: 0.088, len: 0.045, sides: 10, axis: 'y', caps: false },
      { type: 'mesh', part: 'glow', color: bodyCol, tris: lanternTris },
      { type: 'cyl', part: 'solid', color: lacquer, x: lx, y: bodyY - 0.225, z: hangZ, r: 0.088, r2: 0.082, len: 0.045, sides: 10, axis: 'y', caps: false },
    );
    out.glows.push(worldGlow(place, lx, bodyY, hangZ, 0.68, isRed ? [1.0, 0.36, 0.2] : [1.0, 0.78, 0.44], 190));
  }
  if (place.lit !== false) {
    out.lights.push(worldLight(place, 0, eaveY - 0.42, 0.45, [1.85, 0.88, 0.4], 9.5, 0));
  }
  return out;
}

/**
 * Six-sided weathered granite ishidoro stone lantern, 1.90 m tall, solid and warm-lit.
 * @param {LifePlace & { lit?: boolean }} place
 * @returns {PlacedLife}
 */
export function ishidoro(place) {
  const out = blank(place, 'ishidoro');
  const stone = 0x7e7b74;
  const stoneDark = 0x626059;
  const paper = 0xffcf8a;

  const baseTris = latheTris([
    [0, 0], [0.36, 0], [0.34, 0.12], [0.27, 0.2], [0.22, 0.28], [0.14, 0.3],
    [0.115, 0.6], [0.145, 0.63], [0.115, 0.66], [0.13, 0.94],
    [0.25, 1.03], [0.3, 1.12], [0.29, 1.18], [0, 1.18],
  ], 6);
  const coreTris = latheTris([
    [0, 1.18], [0.135, 1.18], [0.135, 1.48], [0, 1.48],
  ], 6);
  const roofTris = latheTris([
    [0, 1.48], [0.23, 1.48], [0.43, 1.5], [0.45, 1.54], [0.31, 1.6], [0.18, 1.68], [0.1, 1.76], [0, 1.76],
  ], 6);
  const hojuTris = latheTris([
    [0, 1.76], [0.085, 1.76], [0.09, 1.8], [0.055, 1.85], [0, 1.9],
  ], 10);

  out.shapes.push(
    { type: 'mesh', part: 'solid', color: stone, tris: baseTris },
    { type: 'mesh', part: 'glow', color: paper, tris: coreTris },
    { type: 'mesh', part: 'solid', color: stoneDark, tris: roofTris },
    { type: 'mesh', part: 'solid', color: stone, tris: hojuTris },
  );
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    addTaperedPost(out.shapes, 'solid', stoneDark, Math.cos(a) * 0.2, 1.16, Math.sin(a) * 0.2, 1.5, 0.036, 0.03, 6, false);
  }
  out.circles.push(worldCircle(place, 0, 0, 0, 0.36, 0, 1.9));
  out.glows.push(worldGlow(place, 0, 1.33, 0, 0.8, [1.0, 0.72, 0.36], 200));
  if (place.lit !== false) {
    out.lights.push(worldLight(place, 0, 1.36, 0, [1.75, 1.06, 0.44], 8.5, 0));
  }
  return out;
}

/**
 * Emits a closed outward-wound rectangular strip along sampled `(x, y, z, nx, nz)` frames
 * spanning cross-offsets `[d0, d1]` and vertical heights `[y + y0, y + y1]`.
 * @param {number[]} tris
 * @param {{ x: number, y: number, z: number, nx: number, nz: number }[]} pts
 * @param {number} d0 @param {number} d1 @param {number} y0 @param {number} y1
 */
function pushExtrudedStrip(tris, pts, d0, d1, y0, y1) {
  if (pts.length < 2) return;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const fx = b.x - a.x;
    const fz = b.z - a.z;
    const crossY = fx * a.nz - fz * a.nx;
    const dL = crossY <= 0 ? d0 : d1;
    const dR = crossY <= 0 ? d1 : d0;
    const l0b = /** @type {V3} */ ([a.x + a.nx * dL, a.y + y0, a.z + a.nz * dL]);
    const l0t = /** @type {V3} */ ([a.x + a.nx * dL, a.y + y1, a.z + a.nz * dL]);
    const r0b = /** @type {V3} */ ([a.x + a.nx * dR, a.y + y0, a.z + a.nz * dR]);
    const r0t = /** @type {V3} */ ([a.x + a.nx * dR, a.y + y1, a.z + a.nz * dR]);
    const l1b = /** @type {V3} */ ([b.x + b.nx * dL, b.y + y0, b.z + b.nz * dL]);
    const l1t = /** @type {V3} */ ([b.x + b.nx * dL, b.y + y1, b.z + b.nz * dL]);
    const r1b = /** @type {V3} */ ([b.x + b.nx * dR, b.y + y0, b.z + b.nz * dR]);
    const r1t = /** @type {V3} */ ([b.x + b.nx * dR, b.y + y1, b.z + b.nz * dR]);
    pushQuadArr(tris, l0t, l1t, r1t, r0t);
    pushQuadArr(tris, r0b, r1b, l1b, l0b);
    pushQuadArr(tris, r0b, r0t, r1t, r1b);
    pushQuadArr(tris, l0b, l1b, l1t, l0t);
    if (i === 0) pushQuadArr(tris, r0b, l0b, l0t, r0t);
    if (i === pts.length - 2) pushQuadArr(tris, l1b, r1b, r1t, l1t);
  }
}

/**
 * Weeping willow, 7 m tall: 16-sided root flare, bending 12-sided tapered trunk, four 10-sided
 * arching boughs and 20 curved hanging leaf cards that sway gently in the breeze. Trunk is solid.
 * @param {LifePlace} place
 * @returns {PlacedLife}
 */
export function willow(place) {
  const out = blank(place, 'willow');
  const rng = makeRng((place.seed ?? 1) ^ 0x911109);
  const barkDark = 0x3b3328;
  const barkMid = 0x524638;
  const leafCol = 0x86a674;

  const leanX = rng.range(-0.24, 0.24);
  const leanZ = 0.58 + rng.range(0, 0.22);

  const flareTris = latheTris([
    [0, 0], [0.36, 0], [0.31, 0.16], [0.24, 0.4], [0.2, 0.68], [0, 0.68],
  ], 16);
  out.shapes.push({ type: 'mesh', part: 'solid', color: barkDark, tris: flareTris });

  /** @type {V3[]} */
  const trunkPts = [
    [0, 0.25, 0],
    [leanX * 0.15, 1.35, leanZ * 0.15],
    [leanX * 0.45, 2.45, leanZ * 0.45],
    [leanX * 0.78, 3.35, leanZ * 0.78],
    [leanX, 3.92, leanZ],
  ];
  out.shapes.push({
    type: 'tube', part: 'solid', color: barkMid,
    pts: trunkPts, radii: [0.23, 0.195, 0.165, 0.135, 0.105], sides: 12, caps: true,
  });

  /** @type {number[]} */
  const cardTris = [];
  /** @type {number[]} */
  const cardUvs = [];
  /** @type {number[]} */
  const cardSway = [];

  const pushCard = (/** @type {V3} */ top, /** @type {number} */ outX, /** @type {number} */ outZ, /** @type {number} */ len, /** @type {number} */ width) => {
    const radLen = Math.hypot(outX, outZ) || 1;
    const rx = outX / radLen;
    const rz = outZ / radLen;
    const tx = -rz * width * 0.5;
    const tz = rx * width * 0.5;
    const yMid = top[1] - len * 0.48;
    const yBot = Math.max(1.85, top[1] - len);
    const p0l = /** @type {V3} */ ([top[0] - tx, top[1], top[2] - tz]);
    const p0r = /** @type {V3} */ ([top[0] + tx, top[1], top[2] + tz]);
    const p1l = /** @type {V3} */ ([top[0] + rx * 0.1 - tx, yMid, top[2] + rz * 0.1 - tz]);
    const p1r = /** @type {V3} */ ([top[0] + rx * 0.1 + tx, yMid, top[2] + rz * 0.1 + tz]);
    const p2l = /** @type {V3} */ ([top[0] + rx * 0.15 - tx * 0.85, yBot, top[2] + rz * 0.15 - tz * 0.85]);
    const p2r = /** @type {V3} */ ([top[0] + rx * 0.15 + tx * 0.85, yBot, top[2] + rz * 0.15 + tz * 0.85]);
    cardTris.push(...p0l, ...p1l, ...p1r, ...p0l, ...p1r, ...p0r);
    cardUvs.push(0, 1, 0, 0.5, 1, 0.5, 0, 1, 1, 0.5, 1, 1);
    cardSway.push(0, 0.42, 0.42, 0, 0.42, 0);
    cardTris.push(...p1l, ...p2l, ...p2r, ...p1l, ...p2r, ...p1r);
    cardUvs.push(0, 0.5, 0, 0, 1, 0, 0, 0.5, 1, 0, 1, 0.5);
    cardSway.push(0.42, 1, 1, 0.42, 1, 0.42);
  };

  const boughBase = trunkPts[4];
  const angles = [0.05, 1.58, 3.16, 4.72];
  for (let i = 0; i < 4; i++) {
    const a = angles[i] + rng.range(-0.22, 0.22);
    const dx = Math.sin(a);
    const dz = Math.cos(a);
    const reach = rng.range(2.1, 2.85) + (dz > 0.3 ? 0.35 : 0);
    const peakH = 5.95 + rng.range(0, 0.95);
    /** @type {V3[]} */
    const pts = [
      [boughBase[0], boughBase[1] - 0.15, boughBase[2]],
      [boughBase[0] + dx * reach * 0.36, boughBase[1] + (peakH - boughBase[1]) * 0.78, boughBase[2] + dz * reach * 0.36],
      [boughBase[0] + dx * reach * 0.72, peakH, boughBase[2] + dz * reach * 0.72],
      [boughBase[0] + dx * reach, peakH - rng.range(0.55, 1.05), boughBase[2] + dz * reach],
    ];
    out.shapes.push({
      type: 'tube', part: 'solid', color: barkMid,
      pts, radii: [0.098, 0.072, 0.048, 0.025], sides: 10, caps: true,
    });
    for (let k = 0; k < 5; k++) {
      const f = k / 4;
      const bi = Math.min(2, Math.floor(f * 2.99));
      const bt = f * 2.99 - bi;
      const pA = pts[bi + (k === 0 ? 1 : 0)];
      const pB = pts[Math.min(3, bi + 1 + (k === 0 ? 1 : 0))];
      const tx = pA[0] + (pB[0] - pA[0]) * bt + rng.range(-0.16, 0.16);
      const ty = pA[1] + (pB[1] - pA[1]) * bt;
      const tz = pA[2] + (pB[2] - pA[2]) * bt + rng.range(-0.16, 0.16);
      pushCard([tx, ty, tz], dx + rng.range(-0.35, 0.35), dz + rng.range(-0.35, 0.35), rng.range(2.3, 3.4), rng.range(0.62, 0.85));
    }
  }
  out.shapes.push({
    type: 'mesh', part: 'willow', color: leafCol,
    tris: cardTris, uvs: cardUvs, swayVerts: cardSway, phase: (place.seed ?? 1) * 0.7,
  });
  out.circles.push(worldCircle(place, 0, 0, 0, 0.34, 0, 4.5));
  return out;
}

/**
 * Plain dark-timber kabukimon gate at HANAMACHI ways in: tapered 12-sided posts on 16-sided stone
 * footings behind both sidewalks, >= 6.0 m clear height under the main beam and board, curved tiled
 * mini-roof, double-sided signboard reading 花町, and two warm hanging paper lanterns.
 * @param {LifePlace & { lit?: boolean }} place
 * @returns {PlacedLife}
 */
export function kabukimon(place) {
  const out = blank(place, 'kabukimon');
  const hw = place.hw ?? 7;
  const walk = place.walk ?? 1.2;
  const postX = hw + Math.max(walk, 1.2) + 0.54;
  const beamY = 6.26;
  const topY = 7.58;
  const cedar = 0x2c2017;
  const cedarDark = 0x1f1610;
  const iron = 0x26292e;
  const stone = 0x76726a;
  const tileDark = 0x262930;
  const tileLight = 0x3b4048;

  for (const side of [-1, 1]) {
    const px = side * postX;
    const baseTris = latheTris([
      [0, 0], [0.48, 0], [0.46, 0.22], [0.39, 0.42], [0.34, 0.56], [0, 0.56],
    ], 16, px, 0, 0);
    out.shapes.push({ type: 'mesh', part: 'solid', color: stone, tris: baseTris });
    addTaperedPost(out.shapes, 'solid', cedar, px, 0.52, 0, 7.62, 0.3, 0.25, 12, true);
    out.shapes.push(
      { type: 'cyl', part: 'solid', color: iron, x: px, y: 0.9, z: 0, r: 0.305, r2: 0.305, len: 0.14, sides: 12, axis: 'y', caps: true },
      { type: 'cyl', part: 'solid', color: iron, x: px, y: beamY, z: 0, r: 0.285, r2: 0.285, len: 0.16, sides: 12, axis: 'y', caps: true },
    );
    out.circles.push(worldCircle(place, px, 0, 0, 0.44, 0, 7.6));

    for (const sz of [-1.05, 1.05]) {
      const buttBase = latheTris([[0, 0], [0.24, 0], [0.2, 0.24], [0, 0.24]], 12, px, 0, sz);
      out.shapes.push({ type: 'mesh', part: 'solid', color: stone, tris: buttBase });
      out.shapes.push({
        type: 'tube', part: 'solid', color: cedarDark,
        pts: [
          [px, 0.2, sz],
          [px, 2.3, sz * 0.8],
          [px, 4.9, sz * 0.14],
        ],
        radii: [0.13, 0.115, 0.095], sides: 10, caps: true,
      });
      out.circles.push(worldCircle(place, px, 0, sz, 0.22, 0, 3.2));
    }

    const lx = px - side * 0.56;
    addTube(out.shapes, 'solid', iron, [
      [px - side * 0.18, 5.95, 0],
      [lx, 5.95, 0],
      [lx, 5.72, 0],
    ], 0.032, 10, true);
    const lanternTris = latheTris([
      [0, -0.26], [0.095, -0.26], [0.18, -0.15], [0.2, 0], [0.18, 0.15], [0.095, 0.26], [0, 0.26],
    ], 12, lx, 5.42, 0);
    out.shapes.push(
      { type: 'cyl', part: 'solid', color: cedarDark, x: lx, y: 5.7, z: 0, r: 0.1, r2: 0.1, len: 0.05, sides: 12, axis: 'y', caps: true },
      { type: 'mesh', part: 'glow', color: 0xffcf8a, tris: lanternTris },
      { type: 'cyl', part: 'solid', color: cedarDark, x: lx, y: 5.14, z: 0, r: 0.1, r2: 0.1, len: 0.05, sides: 12, axis: 'y', caps: true },
    );
    out.glows.push(worldGlow(place, lx, 5.42, 0, 1.05, [1.0, 0.74, 0.36], 240));
    if (place.lit !== false) {
      out.lights.push(worldLight(place, lx - side * 0.2, 5.3, 0, [1.72, 1.08, 0.48], 10.0, 0));
    }
  }

  const beamW = postX * 2 + 2.4;
  out.shapes.push(
    { type: 'chamfer', part: 'solid', color: cedar, x: 0, y: beamY, z: 0, sx: beamW, sy: 0.44, sz: 0.5, ch: 0.05, top: true, bottom: true },
    { type: 'chamfer', part: 'solid', color: iron, x: -beamW * 0.5 - 0.02, y: beamY, z: 0, sx: 0.14, sy: 0.47, sz: 0.54, ch: 0.04, top: true, bottom: true },
    { type: 'chamfer', part: 'solid', color: iron, x: beamW * 0.5 + 0.02, y: beamY, z: 0, sx: 0.14, sy: 0.47, sz: 0.54, ch: 0.04, top: true, bottom: true },
    { type: 'chamfer', part: 'solid', color: cedarDark, x: 0, y: topY, z: 0, sx: beamW - 0.8, sy: 0.28, sz: 0.4, ch: 0.04, top: true, bottom: true },
    {
      type: 'sign', part: 'sign', text: HANAMACHI_GATE_TEXT, color: 0xffcf8a,
      bg: '#1c1510', border: '#9e7a3e', ink: '#ffcf8a',
      frameColor: cedarDark, framePart: 'solid', rounded: 0.08, steps: 2, double: true,
      x: 0, y: 6.96, z: 0, sx: 3.4, sy: 1.04, sz: 0.24,
    },
  );
  for (const sx of [-1.95, 1.95]) {
    addTaperedPost(out.shapes, 'solid', cedar, sx, beamY + 0.18, 0, topY - 0.1, 0.12, 0.11, 10, false);
  }

  const roofHalf = postX + 1.35;
  const cols = 10;
  const segs = 3;
  const roofProf = /** @type {[number, number][]} */ ([
    [0.0, topY + 0.92],
    [0.36, topY + 0.52],
    [0.72, topY + 0.22],
    [1.06, topY + 0.08],
  ]);
  for (const sgn of [1, -1]) {
    for (let i = 0; i < cols; i++) {
      const x0 = -roofHalf + (i / cols) * (roofHalf * 2);
      const x1 = -roofHalf + ((i + 1) / cols) * (roofHalf * 2);
      const col = i % 2 === 0 ? tileDark : tileLight;
      for (let j = 0; j < segs; j++) {
        const z0 = sgn * roofProf[j][0];
        const y0 = roofProf[j][1];
        const z1 = sgn * roofProf[j + 1][0];
        const y1 = roofProf[j + 1][1];
        const a = /** @type {V3} */ ([x0, y1, z1]);
        const b = /** @type {V3} */ ([x1, y1, z1]);
        const c = /** @type {V3} */ ([x1, y0, z0]);
        const d = /** @type {V3} */ ([x0, y0, z0]);
        out.shapes.push(
          { type: 'quad', part: 'solid', color: col, a: sgn > 0 ? a : b, b: sgn > 0 ? b : a, c: sgn > 0 ? c : d, d: sgn > 0 ? d : c },
          { type: 'quad', part: 'solid', color: cedarDark, a: sgn > 0 ? [b[0], b[1] - 0.08, b[2]] : [a[0], a[1] - 0.08, a[2]], b: sgn > 0 ? [a[0], a[1] - 0.08, a[2]] : [b[0], b[1] - 0.08, b[2]], c: sgn > 0 ? [d[0], d[1] - 0.08, d[2]] : [c[0], c[1] - 0.08, c[2]], d: sgn > 0 ? [c[0], c[1] - 0.08, c[2]] : [d[0], d[1] - 0.08, d[2]] },
        );
      }
      const ex0 = -roofHalf + (i / cols) * (roofHalf * 2);
      const ex1 = -roofHalf + ((i + 1) / cols) * (roofHalf * 2);
      const ez = sgn * roofProf[segs][0];
      const ey = roofProf[segs][1];
      out.shapes.push({
        type: 'quad', part: 'solid', color: tileDark,
        a: sgn > 0 ? [ex0, ey - 0.08, ez] : [ex1, ey - 0.08, ez],
        b: sgn > 0 ? [ex1, ey - 0.08, ez] : [ex0, ey - 0.08, ez],
        c: sgn > 0 ? [ex1, ey, ez] : [ex0, ey, ez],
        d: sgn > 0 ? [ex0, ey, ez] : [ex1, ey, ez],
      });
    }
    for (let i = 0; i < 12; i++) {
      const tx = -roofHalf + 0.55 + (i / 11) * (roofHalf * 2 - 1.1);
      out.shapes.push({
        type: 'cyl', part: 'solid', color: tileLight,
        x: tx, y: roofProf[segs][1] - 0.03, z: sgn * (roofProf[segs][0] + 0.03),
        r: 0.055, r2: 0.055, len: 0.07, sides: 10, axis: 'z', caps: true,
      });
    }
  }
  for (const sx of [-1, 1]) {
    const xg = sx * roofHalf;
    for (const sgn of [1, -1]) {
      for (let j = 0; j < segs; j++) {
        const z0 = sgn * roofProf[j][0];
        const y0 = roofProf[j][1];
        const z1 = sgn * roofProf[j + 1][0];
        const y1 = roofProf[j + 1][1];
        const p0 = /** @type {V3} */ ([xg, y0, z0]);
        const p1 = /** @type {V3} */ ([xg, y0 - 0.08, z0]);
        const p2 = /** @type {V3} */ ([xg, y1 - 0.08, z1]);
        const p3 = /** @type {V3} */ ([xg, y1, z1]);
        const flip = (sx > 0) !== (sgn > 0);
        out.shapes.push({
          type: 'quad', part: 'solid', color: tileDark,
          a: flip ? p0 : p1, b: flip ? p1 : p0, c: flip ? p2 : p3, d: flip ? p3 : p2,
        });
      }
    }
  }
  out.shapes.push({
    type: 'cyl', part: 'solid', color: tileDark,
    x: 0, y: topY + 0.96, z: 0, r: 0.14, r2: 0.14, len: roofHalf * 2 + 0.16, sides: 12, axis: 'x', caps: true,
  });
  for (const sx of [-1, 1]) {
    out.shapes.push({
      type: 'cyl', part: 'solid', color: tileLight,
      x: sx * (roofHalf + 0.04), y: topY + 1.06, z: 0, r: 0.08, r2: 0.15, len: 0.24, sides: 10, axis: 'y', caps: true,
    });
  }
  return out;
}

/**
 * Stone-lined roadside ditch (1.2 m wide) with dark water, red railing with bronze caps,
 * and chamfered stone bridge slabs to doors along a contiguous street run.
 * @param {LifePlace & {
 *   samples: { x: number, y: number, z: number, nx: number, nz: number, s: number }[],
 *   slabs?: { x: number, y: number, z: number, yaw: number, nx: number, nz: number, s: number }[],
 *   width?: number
 * }} place
 * @returns {PlacedLife}
 */
export function ditch(place) {
  const out = blank(place, 'ditch');
  const width = place.width ?? 1.2;
  const pts = place.samples.map((p) => ({
    x: p.x - place.x,
    y: p.y - place.y,
    z: p.z - place.z,
    nx: p.nx,
    nz: p.nz,
    s: p.s,
  }));
  if (pts.length < 2) return out;

  const stoneDark = 0x5c5a54;
  const stoneLight = 0x807d76;
  const red = 0x9e201a;
  const bronze = 0xc09242;

  /** @type {number[]} */
  const innerWall = [];
  /** @type {number[]} */
  const outerWall = [];
  /** @type {number[]} */
  const waterTris = [];
  /** @type {number[]} */
  const waterUvs = [];

  pushExtrudedStrip(innerWall, pts, 0.0, 0.14, -0.32, 0.08);
  pushExtrudedStrip(outerWall, pts, width - 0.14, width, -0.34, 0.1);
  out.shapes.push(
    { type: 'mesh', part: 'solid', color: stoneDark, tris: innerWall },
    { type: 'mesh', part: 'solid', color: stoneLight, tris: outerWall },
  );

  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const fx = b.x - a.x;
    const fz = b.z - a.z;
    const crossY = fx * a.nz - fz * a.nx;
    const dL = crossY <= 0 ? 0.13 : width - 0.13;
    const dR = crossY <= 0 ? width - 0.13 : 0.13;
    const l0 = /** @type {V3} */ ([a.x + a.nx * dL, a.y + 0.01, a.z + a.nz * dL]);
    const l1 = /** @type {V3} */ ([b.x + b.nx * dL, b.y + 0.01, b.z + b.nz * dL]);
    const r1 = /** @type {V3} */ ([b.x + b.nx * dR, b.y + 0.01, b.z + b.nz * dR]);
    const r0 = /** @type {V3} */ ([a.x + a.nx * dR, a.y + 0.01, a.z + a.nz * dR]);
    pushQuadArr(waterTris, l0, l1, r1, r0);
    const v0 = a.s / 4;
    const v1 = b.s / 4;
    waterUvs.push(0, v0, 0, v1, 1, v1, 0, v0, 1, v1, 1, v0);
  }
  out.shapes.push({ type: 'mesh', part: 'water', color: 0xffffff, tris: waterTris, uvs: waterUvs });

  const slabs = place.slabs ?? [];
  const gaps = slabs.map((sl) => [sl.s - 0.72, sl.s + 0.72]).sort((u, v) => u[0] - v[0]);

  for (const sl of slabs) {
    const lx = sl.x - place.x;
    const ly = sl.y - place.y;
    const lz = sl.z - place.z;
    const dMid = width * 0.5 + 0.14;
    out.shapes.push({
      type: 'chamfer', part: 'solid', color: stoneLight,
      x: lx + sl.nx * dMid, y: ly + 0.1, z: lz + sl.nz * dMid,
      sx: width + 0.44, sy: 0.14, sz: 1.96, ch: 0.05, rotY: sl.yaw, top: true, bottom: true,
    });
  }

  const sMin = pts[0].s;
  const sMax = pts[pts.length - 1].s;
  /** @type {[number, number][]} */
  const railSpans = [];
  let cur = sMin;
  for (const [g0, g1] of gaps) {
    if (g0 > cur + 0.4) railSpans.push([cur, Math.min(g0, sMax)]);
    cur = Math.max(cur, g1);
  }
  if (cur < sMax - 0.4) railSpans.push([cur, sMax]);

  const sampleAtS = (/** @type {number} */ s) => {
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      if (s <= b.s || i === pts.length - 2) {
        const span = Math.max(1e-4, b.s - a.s);
        const t = Math.max(0, Math.min(1, (s - a.s) / span));
        return {
          x: a.x + (b.x - a.x) * t,
          y: a.y + (b.y - a.y) * t,
          z: a.z + (b.z - a.z) * t,
          nx: a.nx + (b.nx - a.nx) * t,
          nz: a.nz + (b.nz - a.nz) * t,
        };
      }
    }
    return pts[0];
  };

  const dRail = 0.07;
  for (const [r0, r1] of railSpans) {
    const segLen = r1 - r0;
    const count = Math.max(1, Math.ceil(segLen / 4.5));
    /** @type {V3[]} */
    const hiPts = [];
    /** @type {V3[]} */
    const loPts = [];
    for (let k = 0; k <= count; k++) {
      const s = r0 + (k / count) * segLen;
      const p = sampleAtS(s);
      const px = p.x + p.nx * dRail;
      const pz = p.z + p.nz * dRail;
      const isEnd = k === 0 || k === count;
      const rad0 = isEnd ? 0.068 : 0.048;
      const rad1 = isEnd ? 0.058 : 0.04;
      addTaperedPost(out.shapes, 'solid', red, px, p.y + 0.08, pz, p.y + 0.68, rad0, rad1, 10, false);
      const capTris = latheTris([
        [0, p.y + 0.68], [rad1 * 1.15, p.y + 0.715], [rad1 * 0.65, p.y + 0.76], [0, p.y + 0.78],
      ], 10, px, 0, pz);
      out.shapes.push({ type: 'mesh', part: 'solid', color: bronze, tris: capTris });
      hiPts.push([px, p.y + 0.59, pz]);
      loPts.push([px, p.y + 0.34, pz]);
      if (isEnd) {
        out.circles.push({ x: place.x + px, z: place.z + pz, r: 0.14, y0: place.y + p.y - 0.1, y1: place.y + p.y + 0.8 });
      }
    }
    addTube(out.shapes, 'solid', red, hiPts, 0.026, 10, true);
    addTube(out.shapes, 'solid', red, loPts, 0.024, 10, true);
    for (let k = 0; k < hiPts.length - 1; k++) {
      const a = hiPts[k];
      const b = hiPts[k + 1];
      const dx = b[0] - a[0];
      const dz = b[2] - a[2];
      const l = Math.hypot(dx, dz);
      if (l < 0.05) continue;
      out.boxes.push({
        x: place.x + (a[0] + b[0]) * 0.5,
        z: place.z + (a[2] + b[2]) * 0.5,
        hx: 0.09,
        hz: l * 0.5,
        yaw: Math.atan2(dx, dz),
        y0: place.y + Math.min(a[1], b[1]) - 0.7,
        y1: place.y + Math.max(a[1], b[1]) + 0.15,
      });
    }
  }
  return out;
}

/**
 * Cut-stone street edge rows and crossing perimeter bands laid flush over asphalt.
 * @param {LifePlace & { strips: { tris: number[], uvs: number[] }[] }} place
 * @returns {PlacedLife}
 */
export function paving(place) {
  const out = blank(place, 'paving');
  for (const st of place.strips) {
    if (!st.tris.length) continue;
    out.shapes.push({
      type: 'mesh', part: 'paving', color: 0xffffff,
      tris: st.tris.map((v, i) => v - (i % 3 === 0 ? place.x : i % 3 === 1 ? place.y : place.z)),
      uvs: st.uvs,
    });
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
  if (kind === 'hansigns') return hansigns(place);
  if (kind === 'tent') return tent(place);
  if (kind === 'wires') return wires(place);
  if (kind === 'claws') return claws(place);
  if (kind === 'arch') return arch(place);
  if (kind === 'andon') return andon(place);
  if (kind === 'chochin') return chochin(place);
  if (kind === 'ishidoro') return ishidoro(place);
  if (kind === 'willow') return willow(place);
  if (kind === 'ditch') return ditch(/** @type {any} */ (place));
  if (kind === 'kabukimon') return kabukimon(place);
  if (kind === 'paving') return paving(/** @type {any} */ (place));
  throw new Error(`unknown street-life kind: ${kind}`);
}
