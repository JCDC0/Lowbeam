/**
 * Rivers, lakes with their own water level, waterfalls, and depth queries.
 * Pure: no three.js, no DOM, no imports from layout.js or ground.js so it can be
 * shared safely across kuroshio/, ground.js, scatter.js, and tests.
 */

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
 * @typedef {{ id: string, name?: string, jp?: string, at: number[], yaw: number, top: number, foot: number, width: number, strands?: number, poolRadius?: number, poolAt?: number[] }} FallDef
 * @typedef {{ x: number, z: number, y: number, top: number, foot: number, width: number, yaw: number, fx: number, fz: number, rx: number, rz: number, poolX: number, poolZ: number, poolRadius: number, strands: number, id: string, name?: string, jp?: string }} FallWater
 * @typedef {{ l0x: number, l0z: number, r0x: number, r0z: number, l1x: number, l1z: number, r1x: number, r1z: number, y0: number, y1: number }} QuadSeg
 */

const cellKey = (/** @type {number} */ cx, /** @type {number} */ cz) => cx * HASH_STRIDE + cz;
const wetKey = (/** @type {number} */ x, /** @type {number} */ z) => cellKey(Math.floor(x / WET_CELL), Math.floor(z / WET_CELL));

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

/**
 * Normalizes a waterfall entry with forward/right basis vectors and plunge pool placement.
 * @param {FallDef} f
 * @returns {FallWater}
 */
export function fallSpec(f) {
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
 * Stepped and undercut cliff profile behind a waterfall, in local coordinates
 * (`+Z` faces downstream, `Y = 0` at `foot`, `Y = top - foot` at lip).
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
function inPoly(poly, x, z) {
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
   */
  constructor(rivers, lakes, falls, wet, segCells, lakeCells, poolCells) {
    this.rivers = rivers;
    this.lakes = lakes;
    this.falls = falls;
    this.wet = wet;
    this.segCells = segCells;
    this.lakeCells = lakeCells;
    this.poolCells = poolCells;
  }

  /** Whether `(x, z)` is under water or within the bank clearance margin (used for trees, lamps, poles). @param {number} x @param {number} z */
  covers(x, z) {
    return this.wet.has(wetKey(x, z));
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
        if (Math.hypot(x - f.poolX, z - f.poolZ) <= f.poolRadius && f.foot > best) best = f.foot;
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
 */
export function buildWaters(hf, { rivers = [], lakes = [], falls = [] } = {}) {
  const builtRivers = rivers.map((r) => ribbon(hf, r));
  const builtLakes = lakes.filter((l) => l.level !== undefined).map(lakeSheet);
  const builtFalls = falls.map(fallSpec);

  /** @type {Set<number>} */
  const wet = new Set();
  /** @type {Map<number, QuadSeg[]>} */
  const segCells = new Map();
  /** @type {Map<number, LakeWater[]>} */
  const lakeCells = new Map();
  /** @type {Map<number, FallWater[]>} */
  const poolCells = new Map();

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

  return new Waters(builtRivers, builtLakes, builtFalls, wet, segCells, lakeCells, poolCells);
}
