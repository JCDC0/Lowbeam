/**
 * Rivers, lakes with their own water level, waterfalls, and depth queries.
 * Pure: no three.js, no DOM, no imports from layout.js or ground.js so it can be
 * shared safely across kuroshio/, ground.js, scatter.js, and tests.
 */

import { lerp, smoothstep } from '../core/mathx.js';
import { makeRng, valueNoise } from '../core/rng.js';

export const PIECE = 7;
export const BANK = 20;
export const FORD_MAX_DEPTH = 0.5;
export const WATER_MIN_DEPTH = 0.9;
const WET_CELL = 4;
const GRID_CELL = 16;
const HASH_STRIDE = 100003;

/**
 * @typedef {{ x: number, y: number, z: number, nx: number, nz: number, half: number[], fall: number }} WaterPoint
 * @typedef {{ id?: string, name?: string, depth?: number, bank?: number, points: WaterPoint[] }} RiverWater
 * @typedef {{ id?: string, name?: string, level: number, x?: number, z?: number, r?: number, polygon?: number[][], beach?: any }} LakeWater
 * @typedef {{ id: string, dLip: number, dFoot: number, yLip: number, yFoot: number, width: number, tongues: number }} FallStepDef
 * @typedef {{ id: string, name?: string, jp?: string, road?: string, s?: number, at: number[], yaw: number, top: number, foot: number, width: number,
 *   strands?: number, poolRadius?: number, poolAt?: number[],
 *   rock?: { width: number, cols: number, dMin: number, dMax: number, rows: number },
 *   steps?: FallStepDef[],
 *   ledge?: { dFront: number, dBack: number, width: number, yWater: number, yRim: number, yBed: number },
 *   pool?: { dMin: number, dMax: number, width: number, length: number, level: number, depth: number },
 *   arches?: { poolD: number, farD: number, width: number, height: number, floor: number },
 *   parapet?: { length: number, height: number, thick: number, offset: number },
 *   sightReach?: number }} FallDef
 * @typedef {{ u: number, d: number, y: number }} FallSample
 * @typedef {{ id: string, stepId: string, width: number, isBranch?: boolean, pts: FallSample[] }} FallTongue
 * @typedef {{ stepId: string, u: number, d: number, y: number, width: number, height: number, flare: number }} FallFan
 * @typedef {{ stepId: string, yTop: number, yBot: number, dTop: number, dBot: number, width: number, rows: FallSample[][] }} FallSheet
 * @typedef {{ cols: number, rows: number, width: number, dMin: number, dMax: number,
 *   uVals: number[], dVals: number[], x: number[], y: number[], z: number[],
 *   groundY: number[], push: number[], border: boolean[] }} FallRockGrid
 * @typedef {{ x: number, y: number, z: number, sx: number, sy: number, sz: number, yaw: number, pitch: number, roll: number, tint: number, wet: number }} RockInstance
 * @typedef {{ kind: 'pampas' | 'tuft', x: number, y: number, z: number, yaw: number, s: number }} ReedInstance
 * @typedef {{ id: string, d: number, x: number, z: number, yFloor: number, width: number, height: number, outX: number, outZ: number }} CulvertArch
 * @typedef {{ x: number, z: number, hx: number, hz: number, yaw: number, y0: number, y1: number, road: string, s0: number, s1: number }} ParapetBox
 * @typedef {{ x: number, y: number, z: number, c: number[], range: number, spot: number, tx: number, ty: number, tz: number }} FloodLight
 * @typedef {{ x: number, z: number, y: number, top: number, foot: number, width: number, yaw: number, fx: number, fz: number, rx: number, rz: number,
 *   poolX: number, poolZ: number, poolRadius: number, strands: number, id: string, name?: string, jp?: string,
 *   twoStep?: boolean, road?: string, s?: number, roadX?: number, roadZ?: number, roadY?: number, roadHw?: number,
 *   tx?: number, tz?: number, lx?: number, lz?: number,
 *   rockDef?: { width: number, cols: number, dMin: number, dMax: number, rows: number },
 *   steps?: FallStepDef[],
 *   ledge?: { dFront: number, dBack: number, width: number, yWater: number, yRim: number, yBed: number },
 *   poolPolygon?: number[][], poolDepth?: number, poolCenterD?: number,
 *   arches?: CulvertArch[], parapets?: ParapetBox[], sightReach?: number, sightWedge?: number[][],
 *   rockGrid?: FallRockGrid, sheets?: FallSheet[], tongues?: FallTongue[], fans?: FallFan[],
 *   boulders?: RockInstance[], looseBlocks?: RockInstance[], floodLights?: FloodLight[],
 *   strikeX?: number, strikeZ?: number }} FallWater
 * @typedef {{ l0x: number, l0z: number, r0x: number, r0z: number, l1x: number, l1z: number, r1x: number, r1z: number, y0: number, y1: number }} QuadSeg
 */

const cellKey = (/** @type {number} */ cx, /** @type {number} */ cz) => cx * HASH_STRIDE + cz;
const wetKey = (/** @type {number} */ x, /** @type {number} */ z) => cellKey(Math.floor(x / WET_CELL), Math.floor(z / WET_CELL));

/** Deterministic hash in [0, 1]. @param {number} a @param {number} b @param {number} seed */
function hash01(a, b, seed) {
  const s = Math.sin(a * 12.9898 + b * 78.233 + seed * 37.719) * 43758.5453;
  return s - Math.floor(s);
}

/**
 * Builds a river ribbon matching the original okuyama.js formula so OKU RIVER
 * and its pond keep the exact same points and bank reach.
 * @param {{ at: (x: number, z: number) => number }} hf
 * @param {{ id?: string, name?: string, depth?: number, bank?: number, points: number[][] }} river
 * @returns {RiverWater}
 */
export function ribbon(hf, river) {
  /** @type {WaterPoint[]} */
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
      while (d < bed + BANK && hf.at(p.x + p.nx * d * side, p.z + p.nz * d * side) < p.y + 0.15) d++;
      return d;
    });
  });
  return { id: river.id, name: river.name, depth: river.depth, bank: river.bank, points };
}

/**
 * Deterministic checksum over a ribbon's points for regression testing.
 * @param {RiverWater} w
 */
export function ribbonChecksum(w) {
  let h = 2166136261 >>> 0;
  const mix = (/** @type {number} */ v) => {
    const q = Math.round(v * 1000);
    h = Math.imul(h ^ (q & 0xffffffff), 16777619) >>> 0;
  };
  for (const p of w.points) {
    mix(p.x);
    mix(p.y);
    mix(p.z);
    mix(p.nx);
    mix(p.nz);
    mix(p.half[0]);
    mix(p.half[1]);
    mix(p.fall);
  }
  return h.toString(16).padStart(8, '0');
}

/**
 * Normalizes a lake definition with an explicit `level`.
 * @param {{ id?: string, name?: string, level: number, x?: number, z?: number, r?: number, polygon?: number[][], beach?: any }} lake
 * @returns {LakeWater}
 */
export function lakeSheet(lake) {
  if (lake.polygon?.length) {
    let sx = 0;
    let sz = 0;
    for (const [x, z] of lake.polygon) {
      sx += x;
      sz += z;
    }
    const cx = sx / lake.polygon.length;
    const cz = sz / lake.polygon.length;
    let r = 0;
    for (const [x, z] of lake.polygon) r = Math.max(r, Math.hypot(x - cx, z - cz));
    return { id: lake.id, name: lake.name, level: lake.level, x: cx, z: cz, r, polygon: lake.polygon, beach: lake.beach };
  }
  return { id: lake.id, name: lake.name, level: lake.level, x: lake.x ?? 0, z: lake.z ?? 0, r: lake.r ?? 0, beach: lake.beach };
}

/** @param {number} roadX @param {number} roadZ @param {number} tx @param {number} tz @param {number} lx @param {number} lz @param {{ dMin: number, dMax: number, width: number, length: number }} pool */
function buildUnevenPoolPolygon(roadX, roadZ, tx, tz, lx, lz, pool) {
  const n = 28;
  const cd = (pool.dMin + pool.dMax) * 0.5;
  const hu = pool.width * 0.5;
  const hd = pool.length * 0.5;
  /** @type {number[][]} */
  const poly = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const bump = 1 + 0.14 * Math.sin(a * 3 + 0.6) + 0.09 * Math.cos(a * 5 - 0.9) + 0.06 * Math.sin(a * 7 + 1.4);
    const u = Math.cos(a) * hu * bump;
    const rawD = cd + Math.sin(a) * hd * bump;
    const d = Math.max(pool.dMin, Math.min(pool.dMax, rawD));
    poly.push([roadX + tx * u + lx * d, roadZ + tz * u + lz * d]);
  }
  return poly;
}

/** @param {FallDef} f @param {any} roads */
function buildSightWedge(f, roads, roadX, roadZ, tx, tz, lx, lz, halfRockW, dMin, dMax) {
  const reach = f.sightReach ?? 180;
  /** @type {number[][]} */
  const poly = [];
  const road = f.road && roads?.byId?.get(f.road);
  if (road && f.s !== undefined) {
    const s0 = Math.max(0, f.s - reach);
    const s1 = Math.min(road.path.length, f.s + reach);
    const steps = 20;
    for (let i = 0; i <= steps; i++) {
      const s = lerp(s0, s1, i / steps);
      const q = road.path.sample(s);
      poly.push([q.x + q.tz * 4.0, q.z - q.tx * 4.0]);
    }
  } else {
    poly.push([roadX - tx * reach + lx * 4.0, roadZ - tz * reach + lz * 4.0]);
    poly.push([roadX + tx * reach + lx * 4.0, roadZ + tz * reach + lz * 4.0]);
  }
  poly.push([roadX + tx * halfRockW + lx * dMax, roadZ + tz * halfRockW + lz * dMax]);
  poly.push([roadX - tx * halfRockW + lx * dMax, roadZ - tz * halfRockW + lz * dMax]);
  return poly;
}

/**
 * Normalizes a waterfall entry with forward/right basis vectors, plunge pool placement,
 * and optional two-step road-anchored geometry.
 * @param {FallDef} f
 * @param {any} [roads]
 * @returns {FallWater}
 */
export function fallSpec(f, roads = null) {
  const twoStep = !!(f.steps && f.steps.length >= 2);
  if (twoStep) {
    const upper = f.steps[0];
    const roadObj = f.road && roads?.byId?.get(f.road);
    let roadX = 0;
    let roadZ = 0;
    let roadY = 190.0;
    let roadHw = 6.4;
    let tx = 0;
    let tz = 1;
    let lx = 1;
    let lz = 0;
    if (roadObj && f.s !== undefined) {
      const q = roadObj.path.sample(f.s);
      roadX = q.x;
      roadZ = q.z;
      roadY = roadObj.heightAt(f.s);
      roadHw = roadObj.hwAt(f.s);
      tx = q.tx;
      tz = q.tz;
      lx = q.tz;
      lz = -q.tx;
    } else {
      const fx0 = Math.sin(f.yaw);
      const fz0 = Math.cos(f.yaw);
      lx = -fx0;
      lz = -fz0;
      tx = fz0;
      tz = -fx0;
      roadX = f.at[0] - lx * upper.dLip;
      roadZ = f.at[1] - lz * upper.dLip;
    }
    const fx = -lx;
    const fz = -lz;
    const rx = tx;
    const rz = tz;
    const yaw = Math.atan2(fx, fz);
    const lipX = roadX + lx * upper.dLip;
    const lipZ = roadZ + lz * upper.dLip;
    const poolDef = f.pool ?? { dMin: 15, dMax: 34, width: 26, length: 16, level: f.foot, depth: 1.6 };
    const poolPolygon = buildUnevenPoolPolygon(roadX, roadZ, tx, tz, lx, lz, poolDef);
    const poolCenterD = (poolDef.dMin + poolDef.dMax) * 0.5;
    const poolX = roadX + lx * poolCenterD;
    const poolZ = roadZ + lz * poolCenterD;
    const poolRadius = Math.max(poolDef.width, poolDef.length) * 0.5;
    const rockDef = f.rock ?? { width: 58, cols: 22, dMin: 30, dMax: 72, rows: 16 };
    const archDef = f.arches ?? { poolD: 14, farD: -14, width: 4, height: 2.6, floor: 187.2 };
    /** @type {CulvertArch[]} */
    const arches = [
      {
        id: `${f.id}-arch-pool`,
        d: archDef.poolD,
        x: roadX + lx * archDef.poolD,
        z: roadZ + lz * archDef.poolD,
        yFloor: archDef.floor,
        width: archDef.width,
        height: archDef.height,
        outX: lx,
        outZ: lz,
      },
      {
        id: `${f.id}-arch-far`,
        d: archDef.farD,
        x: roadX + lx * archDef.farD,
        z: roadZ + lz * archDef.farD,
        yFloor: archDef.floor,
        width: archDef.width,
        height: archDef.height,
        outX: fx,
        outZ: fz,
      },
    ];
    const pDef = f.parapet ?? { length: 12, height: 0.9, thick: 0.65, offset: 0.95 };
    const pYaw = Math.atan2(tx, tz);
    const pDist = roadHw + pDef.offset;
    /** @type {ParapetBox[]} */
    const parapets = [1, -1].map((side) => ({
      x: roadX + lx * pDist * side,
      z: roadZ + lz * pDist * side,
      hx: pDef.thick * 0.5,
      hz: pDef.length * 0.5,
      yaw: pYaw,
      y0: roadY - 0.5,
      y1: roadY + pDef.height,
      road: f.road || '',
      s0: (f.s ?? 0) - pDef.length * 0.5,
      s1: (f.s ?? 0) + pDef.length * 0.5,
    }));
    const sightWedge = buildSightWedge(f, roads, roadX, roadZ, tx, tz, lx, lz, rockDef.width * 0.5, rockDef.dMin, rockDef.dMax);
    const lower = f.steps[1];
    const strikeD = lower.dFoot - 2.0;
    return {
      id: f.id,
      name: f.name,
      jp: f.jp,
      twoStep: true,
      road: f.road,
      s: f.s,
      roadX,
      roadZ,
      roadY,
      roadHw,
      tx,
      tz,
      lx,
      lz,
      x: lipX,
      z: lipZ,
      y: f.foot,
      top: upper.yLip,
      foot: poolDef.level,
      width: upper.width,
      yaw,
      fx,
      fz,
      rx,
      rz,
      poolX,
      poolZ,
      poolRadius,
      poolCenterD,
      poolPolygon,
      poolDepth: poolDef.depth,
      strands: upper.tongues,
      rockDef,
      steps: f.steps,
      ledge: f.ledge,
      arches,
      parapets,
      sightReach: f.sightReach ?? 180,
      sightWedge,
      strikeX: roadX + lx * strikeD,
      strikeZ: roadZ + lz * strikeD,
    };
  }
  const fx = Math.sin(f.yaw);
  const fz = Math.cos(f.yaw);
  const rx = fz;
  const rz = -fx;
  const poolRadius = f.poolRadius ?? Math.max(9, f.width * 1.15);
  const poolX = f.poolAt ? f.poolAt[0] : f.at[0] + fx * (poolRadius * 0.85);
  const poolZ = f.poolAt ? f.poolAt[1] : f.at[1] + fz * (poolRadius * 0.85);
  const strands = Math.max(3, Math.min(7, f.strands ?? 5));
  return {
    id: f.id,
    name: f.name,
    jp: f.jp,
    x: f.at[0],
    z: f.at[1],
    y: f.foot,
    top: f.top,
    foot: f.foot,
    width: f.width,
    yaw: f.yaw,
    fx,
    fz,
    rx,
    rz,
    poolX,
    poolZ,
    poolRadius,
    strands,
  };
}

/**
 * Ballistic arc centerline for one strand leaving the lip of a waterfall.
 * @param {FallWater} fall
 * @param {number} index
 * @param {number} [segments]
 * @returns {{ x: number, y: number, z: number, w: number, t: number }[]}
 */
export function fallArc(fall, index, segments = 12) {
  const n = fall.strands;
  const u = n === 1 ? 0 : index / (n - 1) - 0.5;
  const seed = Math.abs(Math.sin((index + 1) * 12.9898 + fall.x * 0.017) * 43758.5453) % 1;
  const across = u * (fall.width * 0.86) + (seed - 0.5) * 0.65;
  const w0 = (fall.width / n) * (0.48 + seed * 0.34);
  const drop = Math.max(1, fall.top - fall.foot);
  const reach = Math.min(fall.poolRadius * 0.88, 3.2 + Math.sqrt(drop) * (0.9 + seed * 0.45));
  const lipOut = 0.35 + seed * 0.35;
  const out = [];
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const fwd = lipOut + reach * t * (0.55 + 0.45 * (1 - t * 0.2));
    const y = fall.top - drop * (t * t) - 0.1 * t;
    const spread = w0 * (0.85 + 0.72 * t);
    out.push({
      x: fall.x + fall.rx * across + fall.fx * fwd,
      y,
      z: fall.z + fall.rz * across + fall.fz * fwd,
      w: spread,
      t,
    });
  }
  return out;
}

/**
 * Stepped and undercut cliff profile behind a waterfall, in local coordinates.
 * @param {FallWater} fall
 */
export function fallWallProfile(fall) {
  const h = Math.max(2, fall.top - fall.foot);
  const halfW = fall.width * 0.5 + 8;
  return {
    height: h,
    halfW,
    steps: [
      { y: -3.0, z: -2.6 },
      { y: h * 0.16, z: -4.2 },
      { y: h * 0.38, z: -4.9 },
      { y: h * 0.58, z: -3.6 },
      { y: h * 0.76, z: -1.6 },
      { y: h * 0.92, z: -0.35 },
      { y: h + 0.15, z: 0.15 },
      { y: h + 0.85, z: -3.2 },
      { y: h + 1.15, z: -11.5 },
    ],
  };
}

/**
 * Builds the 22x16 rock skin over the real ground heights across the fall.
 * Border vertices keep zero push and sink 0.3 m beneath the terrain.
 * @param {{ at: (x: number, z: number) => number }} hf
 * @param {FallWater} fall
 * @returns {FallRockGrid}
 */
export function buildFallRockGrid(hf, fall) {
  const def = fall.rockDef ?? { width: 58, cols: 22, dMin: 30, dMax: 72, rows: 16 };
  const cols = def.cols;
  const rows = def.rows;
  const uVals = [];
  const dVals = [];
  const x = [];
  const y = [];
  const z = [];
  const groundY = [];
  const push = [];
  const border = [];
  const upper = fall.steps?.[0];
  const lower = fall.steps?.[1];
  const roadX = fall.roadX ?? fall.x;
  const roadZ = fall.roadZ ?? fall.z;
  const tx = fall.tx ?? fall.rx;
  const tz = fall.tz ?? fall.rz;
  const lx = fall.lx ?? -fall.fx;
  const lz = fall.lz ?? -fall.fz;

  for (let r = 0; r <= rows; r++) {
    const fv = r / rows;
    const d = lerp(def.dMin, def.dMax, fv);
    const fadeV = r === 0 || r === rows ? 0 : smoothstep(0, 0.16, Math.min(fv, 1 - fv));
    for (let c = 0; c <= cols; c++) {
      const fu = c / cols;
      const u = (fu - 0.5) * def.width;
      const fadeU = c === 0 || c === cols ? 0 : smoothstep(0, 0.16, Math.min(fu, 1 - fu));
      const isBorder = r === 0 || r === rows || c === 0 || c === cols;
      const fade = isBorder ? 0 : fadeU * fadeV;

      const gx = roadX + tx * u + lx * d;
      const gz = roadZ + tz * u + lz * d;
      const gh = hf.at(gx, gz);

      const breakShift = (valueNoise(u * 0.11, gh * 0.08, 31) - 0.5) * 2.8;
      const bandPeriod = 3.2 + valueNoise(u * 0.07, 1.3, 47) * 1.6;
      const hBand = (gh + breakShift) / bandPeriod;
      const frac = hBand - Math.floor(hBand);
      const breakMask = smoothstep(0.18, 0.72, valueNoise(u * 0.16, Math.floor(hBand) * 0.9, 59));
      let strata = 0.6 + 1.2 * smoothstep(0.12, 0.62, frac) * (0.45 + 0.55 * breakMask);
      strata += (hash01(c, r, 103) - 0.5) * 0.42;

      if (upper) {
        const uw = 1 - smoothstep(upper.width * 0.38, upper.width * 0.68, Math.abs(u));
        const lipBoost = uw * Math.exp(-(((d - upper.dLip) / 3.2) ** 2)) * 1.5;
        const cutBand = uw * smoothstep(upper.yFoot + 2.0, upper.yFoot + 6.5, gh) * (1 - smoothstep(upper.yLip - 5.5, upper.yLip - 1.5, gh));
        strata = strata * (1 - cutBand * 0.85) + lipBoost;
      }
      if (lower) {
        const lw = 1 - smoothstep(lower.width * 0.4, lower.width * 0.68, Math.abs(u));
        const rimBoost = lw * Math.exp(-(((d - lower.dLip) / 2.8) ** 2)) * 1.4;
        const cutBand = lw * smoothstep(lower.yFoot + 1.8, lower.yFoot + 5.0, gh) * (1 - smoothstep(lower.yLip - 4.0, lower.yLip - 1.2, gh));
        strata = strata * (1 - cutBand * 0.85) + rimBoost;
      }
      const p = isBorder ? 0 : Math.max(0.08, strata) * fade;
      const wx = gx + fall.fx * p;
      const wz = gz + fall.fz * p;
      const wy = isBorder ? gh - 0.3 : gh - 0.3 * (1 - fade) + (smoothstep(0.1, 0.5, frac) - 0.5) * 0.28 * fade;

      uVals.push(u);
      dVals.push(d);
      x.push(wx);
      y.push(wy);
      z.push(wz);
      groundY.push(gh);
      push.push(p);
      border.push(isBorder);
    }
  }
  return { cols, rows, width: def.width, dMin: def.dMin, dMax: def.dMax, uVals, dVals, x, y, z, groundY, push, border };
}

/**
 * Returns the furthest-forward (smallest `d`) rock face position at cross-offset `u` and height `queryY`.
 * @param {FallRockGrid} grid @param {number} u @param {number} queryY
 */
export function sampleRockGridD(grid, u, queryY) {
  const { cols, rows, width, uVals, dVals, y, push } = grid;
  const stride = cols + 1;
  const fu = Math.max(0, Math.min(1, u / width + 0.5));
  const c0 = Math.min(cols - 1, Math.floor(fu * cols));
  const c1 = c0 + 1;
  const tu = fu * cols - c0;

  let best = Infinity;
  for (let r = 0; r < rows; r++) {
    const i00 = r * stride + c0;
    const i10 = r * stride + c1;
    const i01 = (r + 1) * stride + c0;
    const i11 = (r + 1) * stride + c1;
    const ya = lerp(y[i00], y[i10], tu);
    const yb = lerp(y[i01], y[i11], tu);
    const lo = Math.min(ya, yb);
    const hi = Math.max(ya, yb);
    if (queryY >= lo && queryY <= hi) {
      const tv = Math.abs(yb - ya) > 1e-4 ? (queryY - ya) / (yb - ya) : 0.5;
      const da = lerp(dVals[i00] - push[i00], dVals[i10] - push[i10], tu);
      const db = lerp(dVals[i01] - push[i01], dVals[i11] - push[i11], tu);
      const d = lerp(da, db, tv);
      if (d < best) best = d;
    }
  }
  if (best < Infinity) return best;
  const col = Math.min(cols, Math.max(0, Math.round(fu * cols)));
  let nearI = col;
  let nearErr = Infinity;
  for (let r = 0; r <= rows; r++) {
    const idx = r * stride + col;
    const err = Math.abs(y[idx] - queryY);
    if (err < nearErr) {
      nearErr = err;
      nearI = idx;
    }
  }
  return uVals[nearI] !== undefined ? dVals[nearI] - push[nearI] : 45;
}

const UPPER_WIDTHS = [0.54, 1.48, 0.82, 2.18, 0.62, 1.88, 1.12, 2.28, 0.74, 1.56, 0.46];
const LOWER_WIDTHS = [0.44, 1.30, 0.60, 1.92, 0.90, 0.42, 1.66, 0.76, 2.14, 0.54, 1.42, 0.78];

/**
 * Generates lip sheets, 9 to 13 varied wandering tongues per step, branch splits/joins,
 * and outcrop strike fans hugging the rock grid without clipping behind it.
 * @param {FallWater} fall @param {FallRockGrid} grid
 * @returns {{ sheets: FallSheet[], tongues: FallTongue[], fans: FallFan[] }}
 */
export function buildFallTongues(fall, grid) {
  /** @type {FallSheet[]} */
  const sheets = [];
  /** @type {FallTongue[]} */
  const tongues = [];
  /** @type {FallFan[]} */
  const fans = [];
  const steps = fall.steps || [];

  for (let si = 0; si < steps.length; si++) {
    const st = steps[si];
    const isLower = si === 1;
    const drop = st.yLip - st.yFoot;
    const halfW = st.width * 0.5;
    const sheetCols = isLower ? 14 : 12;
    const sheetDrop = isLower ? 2.4 : 3.2;
    /** @type {FallSample[][]} */
    const rows = [];
    for (let r = 0; r <= 2; r++) {
      const f = r / 2;
      /** @type {FallSample[]} */
      const row = [];
      for (let c = 0; c <= sheetCols; c++) {
        const u = lerp(-halfW, halfW, c / sheetCols);
        const tear = f === 1 ? (hash01(c, si, 11) - 0.5) * 0.9 : f === 2 ? (hash01(c, si, 23) - 0.5) * 1.4 : 0;
        const yy = f === 0 ? st.yLip + 0.08 : st.yLip - sheetDrop * f + tear;
        const baseD = f === 0 ? st.dLip + 0.9 : st.dLip - 0.65 * f - (isLower ? 0.35 : 0.45) * f;
        const rockD = sampleRockGridD(grid, u, yy);
        const d = Math.min(baseD, rockD - 0.48);
        row.push({ u, d, y: yy });
      }
      rows.push(row);
    }
    sheets.push({
      stepId: st.id,
      yTop: st.yLip + 0.08,
      yBot: st.yLip - sheetDrop,
      dTop: st.dLip + 0.9,
      dBot: st.dLip - 1.0,
      width: st.width,
      rows,
    });

    const widths = isLower ? LOWER_WIDTHS : UPPER_WIDTHS;
    const count = Math.max(9, Math.min(13, st.tongues || widths.length));
    const outcrops = isLower ? [0.34, 0.72] : [0.28, 0.56, 0.80];

    /** @type {FallTongue[]} */
    const mainTongues = [];
    for (let i = 0; i < count; i++) {
      const w = widths[i % widths.length];
      const uNorm = count === 1 ? 0 : i / (count - 1) - 0.5;
      const baseU = uNorm * (st.width - Math.min(w, 1.4)) + (hash01(i, si, 37) - 0.5) * (isLower ? 0.52 : 0.34);
      const tStart = i % 3 === 0 ? 0.0 : lerp(0.03, isLower ? 0.24 : 0.18, hash01(i, si, 41));
      const tEnd = i % 4 === 2 ? lerp(isLower ? 0.82 : 0.86, 0.97, hash01(i, si, 43)) : 1.0;
      const segs = isLower ? 9 : 11;
      const wanderAmp = (0.28 + hash01(i, si, 53) * 0.48);
      const phase = hash01(i, si, 61) * Math.PI * 2;
      const freq = 1.6 + hash01(i, si, 67) * 1.4;
      /** @type {FallSample[]} */
      const pts = [];
      for (let k = 0; k <= segs; k++) {
        const f = k / segs;
        const t = lerp(tStart, tEnd, f);
        const y = st.yLip - drop * t;
        const env = Math.sin(f * Math.PI);
        const wander = Math.max(-0.78, Math.min(0.78, Math.sin(t * Math.PI * freq + phase) * wanderAmp * (0.35 + 0.65 * env)));
        const u = Math.max(-halfW + 0.2, Math.min(halfW - 0.2, baseU + wander));
        let kick = 0;
        for (const oc of outcrops) {
          const dt = Math.abs(t - oc);
          if (dt < 0.11) kick += (1 - dt / 0.11) * (isLower ? 0.72 : 0.88);
        }
        const curveD = lerp(st.dLip - 0.45, st.dFoot - (isLower ? 2.2 : 0.6), Math.pow(t, isLower ? 0.88 : 0.92)) - Math.sin(t * Math.PI) * (isLower ? 1.15 : 1.45) - kick;
        const rockD = sampleRockGridD(grid, u, y);
        const d = Math.min(curveD, rockD - 0.45);
        pts.push({ u, d, y });
      }
      const tongue = { id: `${st.id}-t${i}`, stepId: st.id, width: w, pts };
      mainTongues.push(tongue);
      tongues.push(tongue);
    }

    for (let oi = 0; oi < outcrops.length; oi++) {
      const oc = outcrops[oi];
      const yHit = st.yLip - drop * oc;
      const fanIndices = isLower ? [2, 6, 9] : [1, 5, 8];
      const ti = fanIndices[oi % fanIndices.length] % mainTongues.length;
      const ref = mainTongues[ti];
      const sIdx = Math.min(ref.pts.length - 1, Math.max(0, Math.round(oc * (ref.pts.length - 1))));
      const pt = ref.pts[sIdx];
      fans.push({
        stepId: st.id,
        u: pt.u,
        d: pt.d - 0.22,
        y: yHit,
        width: ref.width * 1.9 + 1.1,
        height: 2.2 + (oi % 2) * 0.7,
        flare: 0.9 + (oi % 2) * 0.35,
      });
    }

    const splitPairs = isLower ? [[1, 2, 0.25, 0.74], [6, 7, 0.36, 0.82]] : [[3, 4, 0.22, 0.68], [7, 6, 0.34, 0.84]];
    for (let bi = 0; bi < splitPairs.length; bi++) {
      const [aIdx, bIdx, t0, t1] = splitPairs[bi];
      const src = mainTongues[aIdx];
      const dst = mainTongues[bIdx];
      /** @type {FallSample[]} */
      const pts = [];
      const bSegs = 5;
      for (let k = 0; k <= bSegs; k++) {
        const f = k / bSegs;
        const t = lerp(t0, t1, f);
        const y = st.yLip - drop * t;
        const ia = Math.min(src.pts.length - 1, Math.round(f * (src.pts.length - 1)));
        const ib = Math.min(dst.pts.length - 1, Math.round(f * (dst.pts.length - 1)));
        const u = lerp(src.pts[ia].u, dst.pts[ib].u, smoothstep(0, 1, f));
        const dLine = lerp(src.pts[ia].d, dst.pts[ib].d, f) - 0.14;
        const rockD = sampleRockGridD(grid, u, y);
        pts.push({ u, d: Math.min(dLine, rockD - 0.48), y });
      }
      tongues.push({
        id: `${st.id}-b${bi}`,
        stepId: st.id,
        width: 0.52 + bi * 0.18,
        isBranch: true,
        pts,
      });
    }
  }
  return { sheets, tongues, fans };
}

/**
 * 14 boulders of 0.6 to 2.4 m diameter round and in the pool, two right where the water strikes.
 * @param {{ at: (x: number, z: number) => number }} hf @param {FallWater} fall
 * @returns {RockInstance[]}
 */
export function buildFallBoulders(hf, fall) {
  const rng = makeRng(809);
  const roadX = fall.roadX ?? fall.x;
  const roadZ = fall.roadZ ?? fall.z;
  const tx = fall.tx ?? fall.rx;
  const tz = fall.tz ?? fall.rz;
  const lx = fall.lx ?? -fall.fx;
  const lz = fall.lz ?? -fall.fz;
  const poolLvl = fall.foot;
  /** @type {[number, number, number, boolean][]} */
  const specs = [
    [-2.6, 31.2, 2.05, true],
    [3.1, 31.8, 1.85, true],
    [-8.6, 29.5, 2.25, true],
    [9.4, 28.6, 2.1, true],
    [-11.8, 24.4, 1.65, false],
    [12.2, 23.8, 1.9, false],
    [-10.4, 18.8, 1.4, false],
    [10.8, 18.2, 1.55, false],
    [-5.8, 16.0, 0.95, false],
    [5.6, 15.8, 1.15, false],
    [-4.2, 23.2, 1.1, true],
    [6.4, 25.4, 0.72, true],
    [-13.0, 27.6, 0.88, false],
    [13.4, 26.2, 0.64, false],
  ];
  return specs.map(([u, d, diam, wet], i) => {
    const x = roadX + tx * u + lx * d;
    const z = roadZ + tz * u + lz * d;
    const gh = hf.at(x, z);
    const sx = diam;
    const sy = diam * rng.range(0.62, 0.86);
    const sz = diam * rng.range(0.78, 1.12);
    const y = i < 2 ? poolLvl - sy * 0.14 : Math.max(gh, poolLvl - sy * 0.55) + sy * 0.22;
    return {
      x, y, z, sx, sy, sz,
      yaw: rng.range(0, Math.PI * 2),
      pitch: rng.range(-0.18, 0.18),
      roll: rng.range(-0.18, 0.18),
      tint: rng.range(0.78, 1.12),
      wet: wet ? 1 : 0.35,
    };
  });
}

/**
 * 40 loose blocks of 0.5 to 2.0 m at the foot of the rock skin and on its ledges.
 * @param {{ at: (x: number, z: number) => number }} hf @param {FallWater} fall @param {FallRockGrid} grid
 * @returns {RockInstance[]}
 */
export function buildFallLooseBlocks(hf, fall, grid) {
  const rng = makeRng(911);
  const roadX = fall.roadX ?? fall.x;
  const roadZ = fall.roadZ ?? fall.z;
  const tx = fall.tx ?? fall.rx;
  const tz = fall.tz ?? fall.rz;
  const lx = fall.lx ?? -fall.fx;
  const lz = fall.lz ?? -fall.fz;
  /** @type {RockInstance[]} */
  const out = [];
  for (let i = 0; i < 40; i++) {
    const onLedge = i >= 22;
    const u = onLedge
      ? (i % 2 === 0 ? -1 : 1) * rng.range(7.2, 23.0)
      : rng.range(-23.0, 23.0);
    const d = onLedge ? rng.range(45.5, 56.5) : rng.range(30.5, 36.2);
    const diam = rng.range(0.5, 2.0);
    const sx = diam;
    const sy = diam * rng.range(0.55, 0.85);
    const sz = diam * rng.range(0.75, 1.1);
    const baseY = hf.at(roadX + tx * u + lx * d, roadZ + tz * u + lz * d);
    const rockD = onLedge ? Math.min(d, sampleRockGridD(grid, u, baseY) + 0.15) : d;
    const x = roadX + tx * u + lx * rockD;
    const z = roadZ + tz * u + lz * rockD;
    const y = hf.at(x, z) + sy * 0.2;
    out.push({
      x, y, z, sx, sy, sz,
      yaw: rng.range(0, Math.PI * 2),
      pitch: rng.range(-0.25, 0.25),
      roll: rng.range(-0.25, 0.25),
      tint: rng.range(0.76, 1.12),
      wet: Math.abs(u) < 9 ? 0.9 : 0.2,
    });
  }
  return out;
}

/**
 * Two ground flood lamps at the pool rim: warm aimed at the lower step, cold white at the upper step.
 * @param {FallWater} fall
 * @returns {FloodLight[]}
 */
export function buildFallFloodLights(fall) {
  if (!fall.twoStep || !fall.steps) return [];
  const roadX = fall.roadX ?? fall.x;
  const roadZ = fall.roadZ ?? fall.z;
  const tx = fall.tx ?? fall.rx;
  const tz = fall.tz ?? fall.rz;
  const lx = fall.lx ?? -fall.fx;
  const lz = fall.lz ?? -fall.fz;
  const rimY = fall.foot + 0.55;
  const lower = fall.steps[1];
  const upper = fall.steps[0];
  const mk = (u, d, color, range, targetD, targetY) => {
    const x = roadX + tx * u + lx * d;
    const z = roadZ + tz * u + lz * d;
    const txW = roadX + lx * targetD;
    const tzW = roadZ + lz * targetD;
    const dx = txW - x;
    const dy = targetY - rimY;
    const dz = tzW - z;
    const len = Math.hypot(dx, dy, dz) || 1;
    return { x, y: rimY, z, c: color, range, spot: 0, tx: dx / len, ty: dy / len, tz: dz / len };
  };
  return [
    mk(-6.8, 16.5, [5.5, 3.6, 1.9], 68, lower.dLip, (lower.yLip + lower.yFoot) * 0.5),
    mk(6.8, 16.5, [4.2, 5.0, 6.2], 96, upper.dLip, (upper.yLip + upper.yFoot) * 0.5),
  ];
}

/**
 * Edge stones every ~4 m on each bank (0.3 to 1.1 m, half submerged) and greenery reeds between them below 250 m.
 * @param {{ at: (x: number, z: number) => number }} hf
 * @param {RiverWater[]} rivers
 * @param {any} [roads]
 * @returns {{ stones: RockInstance[], reeds: ReedInstance[] }}
 */
export function buildRiverBankProps(hf, rivers, roads = null) {
  const rng = makeRng(1729);
  /** @type {RockInstance[]} */
  const stones = [];
  /** @type {ReedInstance[]} */
  const reeds = [];
  const onRoad = (x, z, y, pad) => (roads ? roads.carriageway(x, z, pad, y) : false);
  const edgeAt = (p, side) => {
    const bed = Math.max(2, Math.min(p.half[side < 0 ? 0 : 1], 40));
    let d = Math.max(1.5, bed - 1.5);
    while (d < bed + 2.5 && hf.at(p.x + p.nx * d * side, p.z + p.nz * d * side) < p.y - 0.12) d += 0.5;
    return { x: p.x + p.nx * d * side, z: p.z + p.nz * d * side };
  };
  for (const r of rivers) {
    const pts = r.points;
    if (pts.length < 2) continue;
    let dist = 0;
    let nextStone = 2.0;
    let nextReed = 4.0;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1];
      const b = pts[i];
      const seg = Math.hypot(b.x - a.x, b.z - a.z);
      if (seg < 1e-4) continue;
      while (dist + seg >= nextStone) {
        const t = Math.max(0, Math.min(1, (nextStone - dist) / seg));
        const p = {
          x: lerp(a.x, b.x, t),
          y: lerp(a.y, b.y, t),
          z: lerp(a.z, b.z, t),
          nx: lerp(a.nx, b.nx, t),
          nz: lerp(a.nz, b.nz, t),
          half: [lerp(a.half[0], b.half[0], t), lerp(a.half[1], b.half[1], t)],
        };
        const nl = Math.hypot(p.nx, p.nz) || 1;
        p.nx /= nl;
        p.nz /= nl;
        for (const side of [-1, 1]) {
          const e = edgeAt(p, side);
          if (onRoad(e.x, e.z, p.y, 1.4)) continue;
          const diam = rng.range(0.3, 1.1);
          stones.push({
            x: e.x,
            y: p.y,
            z: e.z,
            sx: diam,
            sy: diam * rng.range(0.55, 0.85),
            sz: diam * rng.range(0.75, 1.1),
            yaw: rng.range(0, Math.PI * 2),
            pitch: rng.range(-0.2, 0.2),
            roll: rng.range(-0.2, 0.2),
            tint: rng.range(0.72, 1.08),
            wet: 0.75,
          });
        }
        nextStone += rng.range(3.6, 4.4);
      }
      while (dist + seg >= nextReed) {
        const t = Math.max(0, Math.min(1, (nextReed - dist) / seg));
        const p = {
          x: lerp(a.x, b.x, t),
          y: lerp(a.y, b.y, t),
          z: lerp(a.z, b.z, t),
          nx: lerp(a.nx, b.nx, t),
          nz: lerp(a.nz, b.nz, t),
          half: [lerp(a.half[0], b.half[0], t), lerp(a.half[1], b.half[1], t)],
        };
        if (p.y < 250) {
          const nl = Math.hypot(p.nx, p.nz) || 1;
          p.nx /= nl;
          p.nz /= nl;
          for (const side of [-1, 1]) {
            const e = edgeAt(p, side);
            const ox = e.x + p.nx * side * rng.range(0.2, 0.9);
            const oz = e.z + p.nz * side * rng.range(0.2, 0.9);
            const gh = hf.at(ox, oz);
            if (gh < p.y - 0.15 || gh > p.y + 0.75 || onRoad(ox, oz, gh, 1.5)) continue;
            reeds.push({
              kind: rng.chance(0.55) ? 'pampas' : 'tuft',
              x: ox,
              y: Math.max(gh, p.y - 0.08),
              z: oz,
              yaw: rng.range(0, Math.PI * 2),
              s: rng.range(0.65, 1.05),
            });
          }
        }
        nextReed += rng.range(3.6, 4.6);
      }
      dist += seg;
    }
  }
  return { stones, reeds };
}

/** @param {number} px @param {number} pz @param {number} ax @param {number} az @param {number} bx @param {number} bz @param {number} cx @param {number} cz */
function triHeight(px, pz, ax, az, bx, bz, cx, cz, ay, by, cy) {
  const v0x = cx - ax;
  const v0z = cz - az;
  const v1x = bx - ax;
  const v1z = bz - az;
  const v2x = px - ax;
  const v2z = pz - az;
  const den = v0x * v1z - v1x * v0z;
  if (Math.abs(den) < 1e-9) return -Infinity;
  const u = (v2x * v1z - v1x * v2z) / den;
  const v = (v0x * v2z - v2x * v0z) / den;
  if (u >= -1e-4 && v >= -1e-4 && u + v <= 1.0001) return ay + u * (cy - ay) + v * (by - ay);
  return -Infinity;
}

/** @param {number[][]} poly @param {number} x @param {number} z */
export function inPoly(poly, x, z) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i];
    const [xj, zj] = poly[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi + 1e-12) + xi) inside = !inside;
  }
  return inside;
}

/**
 * Adds a bounding box of grid cells to a Map of arrays.
 * @template T
 * @param {Map<number, T[]>} map
 * @param {number} x0 @param {number} x1 @param {number} z0 @param {number} z1
 * @param {T} val
 */
function insertBox(map, x0, x1, z0, z1, val) {
  const i0 = Math.floor(x0 / GRID_CELL);
  const i1 = Math.floor(x1 / GRID_CELL);
  const j0 = Math.floor(z0 / GRID_CELL);
  const j1 = Math.floor(z1 / GRID_CELL);
  for (let j = j0; j <= j1; j++) {
    for (let i = i0; i <= i1; i++) {
      const k = cellKey(i, j);
      let list = map.get(k);
      if (!list) map.set(k, (list = []));
      list.push(val);
    }
  }
}

export class Waters {
  /**
   * @param {RiverWater[]} rivers
   * @param {LakeWater[]} lakes
   * @param {FallWater[]} falls
   * @param {Set<number>} wet
   * @param {Map<number, QuadSeg[]>} segCells
   * @param {Map<number, LakeWater[]>} lakeCells
   * @param {Map<number, FallWater[]>} poolCells
   * @param {{ floodLights?: FloodLight[], parapetBoxes?: ParapetBox[], riverStones?: RockInstance[], riverReeds?: ReedInstance[] }} [extras]
   */
  constructor(rivers, lakes, falls, wet, segCells, lakeCells, poolCells, extras = {}) {
    this.rivers = rivers;
    this.lakes = lakes;
    this.falls = falls;
    this.wet = wet;
    this.segCells = segCells;
    this.lakeCells = lakeCells;
    this.poolCells = poolCells;
    this.floodLights = extras.floodLights ?? [];
    this.parapetBoxes = extras.parapetBoxes ?? [];
    this.riverStones = extras.riverStones ?? [];
    this.riverReeds = extras.riverReeds ?? [];
  }

  /** Whether `(x, z)` is under water or within the bank clearance margin (used for trees, lamps, poles). @param {number} x @param {number} z */
  covers(x, z) {
    return this.wet.has(wetKey(x, z));
  }

  /**
   * Whether `(x, z)` lies in any waterfall's road sight wedge or on its rock face.
   * @param {number} x @param {number} z @param {number} [margin]
   */
  inSightWedge(x, z, margin = 0) {
    for (const f of this.falls) {
      if (!f.twoStep || !f.sightWedge) continue;
      if (f.rockDef && f.roadX !== undefined && f.roadZ !== undefined) {
        const dx = x - f.roadX;
        const dz = z - f.roadZ;
        const d = dx * f.lx + dz * f.lz;
        const u = Math.abs(dx * f.tx + dz * f.tz);
        if (d > f.rockDef.dMax + (margin > 0 ? 1.5 : 0)) continue;
        if (d >= f.rockDef.dMin - margin && d <= f.rockDef.dMax && u <= f.rockDef.width * 0.5 + margin) return true;
      }
      if (inPoly(f.sightWedge, x, z)) return true;
      if (margin > 0) {
        for (const [ox, oz] of [[margin, 0], [-margin, 0], [0, margin], [0, -margin]]) {
          if (f.rockDef && f.roadX !== undefined && f.roadZ !== undefined) {
            const d = (x + ox - f.roadX) * f.lx + (z + oz - f.roadZ) * f.lz;
            if (d > f.rockDef.dMax + 0.5) continue;
          }
          if (inPoly(f.sightWedge, x + ox, z + oz)) return true;
        }
      }
    }
    return false;
  }

  /**
   * Whether arc length `s` on road `roadId` falls within any waterfall culvert parapet span.
   * @param {string} roadId @param {number} s
   */
  inParapetSpan(roadId, s) {
    for (const p of this.parapetBoxes) {
      if (p.road === roadId && s >= p.s0 - 0.5 && s <= p.s1 + 0.5) return true;
    }
    return false;
  }

  /**
   * Inland water surface height at `(x, z)`, or `-Infinity` if outside every river, elevated lake, and plunge pool.
   * @param {number} x @param {number} z
   */
  levelAt(x, z) {
    const k = cellKey(Math.floor(x / GRID_CELL), Math.floor(z / GRID_CELL));
    let best = -Infinity;
    const segs = this.segCells.get(k);
    if (segs) {
      for (let i = 0; i < segs.length; i++) {
        const s = segs[i];
        let y = triHeight(x, z, s.l0x, s.l0z, s.r0x, s.r0z, s.r1x, s.r1z, s.y0, s.y0, s.y1);
        if (y === -Infinity) y = triHeight(x, z, s.l0x, s.l0z, s.r1x, s.r1z, s.l1x, s.l1z, s.y0, s.y1, s.y1);
        if (y > best) best = y;
      }
    }
    const lakes = this.lakeCells.get(k);
    if (lakes) {
      for (let i = 0; i < lakes.length; i++) {
        const l = lakes[i];
        if (l.polygon ? inPoly(l.polygon, x, z) : Math.hypot(x - l.x, z - l.z) <= l.r) {
          if (l.level > best) best = l.level;
        }
      }
    }
    const pools = this.poolCells.get(k);
    if (pools) {
      for (let i = 0; i < pools.length; i++) {
        const f = pools[i];
        if (f.poolPolygon ? inPoly(f.poolPolygon, x, z) : Math.hypot(x - f.poolX, z - f.poolZ) <= f.poolRadius) {
          if (f.foot > best) best = f.foot;
        }
      }
    }
    return best;
  }

  /**
   * Inland water depth over bed height `bedH`, or `0` if dry.
   * @param {number} x @param {number} z @param {number} bedH
   */
  depthAt(x, z, bedH) {
    const level = this.levelAt(x, z);
    return level > bedH ? level - bedH : 0;
  }

  /**
   * Returns `'ford'` (`0 < depth <= 0.5`), `'water'` (`depth > 0.5`), or `null` when dry.
   * @param {number} x @param {number} z @param {number} bedH
   * @returns {'ford' | 'water' | null}
   */
  surfaceAt(x, z, bedH) {
    const level = this.levelAt(x, z);
    if (level <= bedH) return null;
    const depth = level - bedH;
    if (depth <= FORD_MAX_DEPTH) return 'ford';
    return 'water';
  }

  /**
   * Nearest waterfall to `(x, y, z)`, with straight-line distance in meters.
   * @param {number} x @param {number} y @param {number} z
   * @returns {{ fall: FallWater, d: number } | null}
   */
  nearestFall(x, y, z) {
    let best = null;
    let bestD = Infinity;
    for (const fall of this.falls) {
      const cy = (fall.top + fall.foot) * 0.5;
      const d = Math.hypot(fall.poolX - x, cy - y, fall.poolZ - z);
      if (d < bestD) {
        bestD = d;
        best = fall;
      }
    }
    return best ? { fall: best, d: bestD } : null;
  }
}

/**
 * Builds the spatial index for all rivers, lakes with explicit `level`, and waterfalls.
 * @param {{ at: (x: number, z: number) => number }} hf
 * @param {{ rivers?: any[], lakes?: any[], falls?: FallDef[] }} defs
 * @param {any} [roads]
 */
export function buildWaters(hf, { rivers = [], lakes = [], falls = [] } = {}, roads = null) {
  const builtRivers = rivers.map((r) => ribbon(hf, r));
  const builtLakes = lakes.filter((l) => l.level !== undefined).map(lakeSheet);
  const builtFalls = falls.map((f) => fallSpec(f, roads));

  /** @type {Set<number>} */
  const wet = new Set();
  /** @type {Map<number, QuadSeg[]>} */
  const segCells = new Map();
  /** @type {Map<number, LakeWater[]>} */
  const lakeCells = new Map();
  /** @type {Map<number, FallWater[]>} */
  const poolCells = new Map();
  /** @type {FloodLight[]} */
  const floodLights = [];
  /** @type {ParapetBox[]} */
  const parapetBoxes = [];

  for (const river of builtRivers) {
    const pts = river.points;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      const r = Math.max(...p.half) + 3;
      for (let a = -r; a <= r; a += 3) {
        for (let b = -r; b <= r; b += 3) {
          if (a * a + b * b <= r * r) wet.add(wetKey(p.x + a, p.z + b));
        }
      }
      if (i > 0) {
        const p0 = pts[i - 1];
        const seg = {
          l0x: p0.x - p0.nx * p0.half[0],
          l0z: p0.z - p0.nz * p0.half[0],
          r0x: p0.x + p0.nx * p0.half[1],
          r0z: p0.z + p0.nz * p0.half[1],
          l1x: p.x - p.nx * p.half[0],
          l1z: p.z - p.nz * p.half[0],
          r1x: p.x + p.nx * p.half[1],
          r1z: p.z + p.nz * p.half[1],
          y0: p0.y,
          y1: p.y,
        };
        insertBox(
          segCells,
          Math.min(seg.l0x, seg.r0x, seg.l1x, seg.r1x),
          Math.max(seg.l0x, seg.r0x, seg.l1x, seg.r1x),
          Math.min(seg.l0z, seg.r0z, seg.l1z, seg.r1z),
          Math.max(seg.l0z, seg.r0z, seg.l1z, seg.r1z),
          seg,
        );
      }
    }
  }

  for (const lake of builtLakes) {
    let x0 = lake.x - lake.r;
    let x1 = lake.x + lake.r;
    let z0 = lake.z - lake.r;
    let z1 = lake.z + lake.r;
    if (lake.polygon?.length) {
      x0 = Math.min(...lake.polygon.map((p) => p[0]));
      x1 = Math.max(...lake.polygon.map((p) => p[0]));
      z0 = Math.min(...lake.polygon.map((p) => p[1]));
      z1 = Math.max(...lake.polygon.map((p) => p[1]));
    }
    insertBox(lakeCells, x0, x1, z0, z1, lake);
    for (let x = x0 - 3; x <= x1 + 3; x += 3) {
      for (let z = z0 - 3; z <= z1 + 3; z += 3) {
        if (lake.polygon ? inPoly(lake.polygon, x, z) : Math.hypot(x - lake.x, z - lake.z) <= lake.r + 3) {
          wet.add(wetKey(x, z));
        }
      }
    }
  }

  for (const fall of builtFalls) {
    if (fall.twoStep) {
      const rockGrid = buildFallRockGrid(hf, fall);
      const { sheets, tongues, fans } = buildFallTongues(fall, rockGrid);
      fall.rockGrid = rockGrid;
      fall.sheets = sheets;
      fall.tongues = tongues;
      fall.fans = fans;
      fall.boulders = buildFallBoulders(hf, fall);
      fall.looseBlocks = buildFallLooseBlocks(hf, fall, rockGrid);
      fall.floodLights = buildFallFloodLights(fall);
      floodLights.push(...fall.floodLights);
      if (fall.parapets) parapetBoxes.push(...fall.parapets);
      const px0 = Math.min(...fall.poolPolygon.map((p) => p[0]));
      const px1 = Math.max(...fall.poolPolygon.map((p) => p[0]));
      const pz0 = Math.min(...fall.poolPolygon.map((p) => p[1]));
      const pz1 = Math.max(...fall.poolPolygon.map((p) => p[1]));
      insertBox(poolCells, px0, px1, pz0, pz1, fall);
      for (let x = px0 - 3; x <= px1 + 3; x += 3) {
        for (let z = pz0 - 3; z <= pz1 + 3; z += 3) {
          if (inPoly(fall.poolPolygon, x, z)) wet.add(wetKey(x, z));
        }
      }
      const rd = fall.rockDef;
      for (let u = -rd.width * 0.5; u <= rd.width * 0.5; u += 3) {
        for (let d = rd.dMin; d <= rd.dMax; d += 3) {
          wet.add(wetKey(fall.roadX + fall.tx * u + fall.lx * d, fall.roadZ + fall.tz * u + fall.lz * d));
        }
      }
      continue;
    }
    const r = fall.poolRadius;
    insertBox(poolCells, fall.poolX - r, fall.poolX + r, fall.poolZ - r, fall.poolZ + r, fall);
    const wr = r + 4;
    for (let a = -wr; a <= wr; a += 3) {
      for (let b = -wr; b <= wr; b += 3) {
        if (a * a + b * b <= wr * wr) wet.add(wetKey(fall.poolX + a, fall.poolZ + b));
      }
    }
    const wallHalf = fall.width * 0.5 + 8;
    for (let across = -wallHalf; across <= wallHalf; across += 3) {
      for (let along = -12; along <= 3; along += 3) {
        wet.add(wetKey(fall.x + fall.rx * across + fall.fx * along, fall.z + fall.rz * across + fall.fz * along));
      }
    }
  }

  const bankProps = buildRiverBankProps(hf, builtRivers, roads);

  return new Waters(builtRivers, builtLakes, builtFalls, wet, segCells, lakeCells, poolCells, {
    floodLights,
    parapetBoxes,
    riverStones: bankProps.stones,
    riverReeds: bankProps.reeds,
  });
}
