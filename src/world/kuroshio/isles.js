// @ts-check
/**
 * Pure placement and layout data for the Kuroshio Ocean Line's islands (`P37-1` Part D).
 * No three.js, no DOM, and never imports `ground.js`, `roads.js`, `clutter.js` or `junctions.js`.
 * Local island frame uses `yaw = atan2(tx, tz)`: local +X is LEFT of `c2` (`(tz, -tx)`),
 * local +Z is forward along `c2` (`(tx, tz)`), and local +Y is meters above the island datum `y`.
 */

import { makeRng } from '../../core/rng.js';
import { Path } from '../spline.js';
import { madeLand } from './coast.js';
import { LOOP } from './design.mjs';

export const ISLE_LIMITS = /** @type {const} */ ({
  nearTris: 45000,
  farTris: 6000,
  maxLights: 30,
  maxGlows: 40,
  roadClearance: 9,
  farDist: 900,
  dropDist: 2600,
  sleepDist: 1500,
  maxForestFraction: 0.12,
  minSeawallFraction: 1 / 3,
});

/**
 * @typedef {'wind-farm' | 'fish-market' | 'sea-shrine' | 'ferry-port' | 'seaside-park' | 'marina-bay' | 'umihotaru' | 'shirahama-outlets' | 'container-isle' | 'isla-tala' | 'gas-terminal'} IsleId
 * @typedef {{ id: IsleId, name: string, jp: string, at: [number, number], yardNear: [number, number], kind: 'rest' | 'ic', group: 'east' | 'west', waterMode: 'ocean' | 'basin', halfLong: number, halfWide: number, coverRx: number, coverRz: number }} IsleDef
 * @typedef {{ x: number, z: number, r: number, y0?: number, y1?: number }} Circle
 * @typedef {{ x: number, z: number, hx: number, hz: number, yaw: number, y0?: number, y1?: number }} Box
 * @typedef {{ x: number, y: number, z: number, c: number[], range: number, spot?: number }} BakeLight
 * @typedef {{ kind: 'bangka' | 'skiff' | 'trawler' | 'wreck', port: string, x: number, y: number, z: number, yaw: number, scale: number, tint: number, roll: number, pitch: number, radius: number }} IsleBoat
 * @typedef {{ ax: number, az: number, bx: number, bz: number, y0: number, y1: number, tetrapods: [number, number, number, number][] }} SeawallSeg
 * @typedef {{ lx: number, lz: number, w: number, d: number, yaw: number, y: number, kind: 'asphalt' | 'gravel' | 'concrete' | 'wood' | 'lawn' | 'water', lines?: 'none' | 'bays' | 'center' | 'lanes' | 'safety' | 'crosswalk' }} IslePad
 * @typedef {{ lx: number, lz: number, w: number, d: number, h: number, yaw: number, y: number, kind: 'control' | 'shed' | 'office' | 'iceplant' | 'cafe' | 'sanctuary' | 'gatehouse' | 'arcade' | 'warehouse' | 'kiosk' | 'pavilion' | 'purify', wall: number, roof: number, trim: number, lit: number }} IsleBuilding
 * @typedef {{ lx: number, lz: number, y: number, h: number, yaw: number, color: number, lit: boolean, style: 'road' | 'park' | 'lantern' | 'mast' }} IsleLamp
 * @typedef {{ lx: number, lz: number, y: number, yaw: number, title: string, jp: string, style: 'industrial' | 'harbor' | 'shrine' | 'port' | 'park' }} IsleSign
 * @typedef {{ lx: number, lz: number, y: number, kind: 'pine' | 'palm' | 'shrub', s: number, seed: number }} IsleTree
 * @typedef {{ lx: number, ly: number, lz: number, color: number, size: number }} IsleGlow
 * @typedef {{
 *   id: IsleId, name: string, jp: string, group: 'east' | 'west', kind: 'rest' | 'ic', waterMode: 'ocean' | 'basin',
 *   x: number, y: number, z: number, yaw: number, ux: number, uz: number, vx: number, vz: number,
 *   halfLong: number, halfWide: number, landArea: number,
 *   shore: [number, number][], shoreLength: number, seawallLength: number,
 *   seawall: SeawallSeg[], pads: IslePad[], buildings: IsleBuilding[],
 *   lamps: IsleLamp[], sign: IsleSign, trees: IsleTree[], boats: IsleBoat[],
 *   glows: IsleGlow[], lights: BakeLight[], circles: Circle[], boxes: Box[],
 *   props: Record<string, any>,
 * }} IsleEntry
 * @typedef {{ id: IsleId, name: string, jp: string, kind: 'rest' | 'ic', waterMode: 'ocean' | 'basin', x: number, y: number, z: number, yaw: number, ux: number, uz: number, vx: number, vz: number, halfLong: number, halfWide: number, coverRx: number, coverRz: number, shore: [number, number][], yard: { lx: number, lz: number, y: number } | null }} WestIsleMeta
 * @typedef {{
 *   entries: IsleEntry[],
 *   west: WestIsleMeta[],
 *   wonders?: IsleEntry[],
 *   boats: IsleBoat[],
 *   covers: (x: number, z: number) => boolean,
 * }} IslesData
 */

/** @type {IsleDef[]} */
export const ISLE_DEFS = [
  { id: 'wind-farm', name: 'MISAKI WIND FARM', jp: '岬風力発電所', at: [4094, -3621], yardNear: [4111, -3553], kind: 'rest', group: 'east', waterMode: 'ocean', halfLong: 265, halfWide: 128, coverRx: 145, coverRz: 280 },
  { id: 'fish-market', name: 'GYOKO FISH MARKET', jp: '漁港水産市場', at: [3659, -1647], yardNear: [3667, -1719], kind: 'rest', group: 'east', waterMode: 'ocean', halfLong: 265, halfWide: 128, coverRx: 145, coverRz: 280 },
  { id: 'sea-shrine', name: 'WATATSUMI SEA SHRINE', jp: '海神神社', at: [2847, 235], yardNear: [2834, 307], kind: 'rest', group: 'east', waterMode: 'ocean', halfLong: 265, halfWide: 128, coverRx: 145, coverRz: 280 },
  { id: 'ferry-port', name: 'HOSHI FERRY PORT', jp: '星島フェリー港', at: [2286, 2412], yardNear: [2322, 2352], kind: 'rest', group: 'east', waterMode: 'basin', halfLong: 220, halfWide: 125, coverRx: 140, coverRz: 230 },
  { id: 'seaside-park', name: 'HOSHI SEASIDE PARK', jp: '星島シーサイドパーク', at: [2560, 1320], yardNear: [2672, 1299], kind: 'ic', group: 'east', waterMode: 'basin', halfLong: 310, halfWide: 255, coverRx: 255, coverRz: 295 },
  { id: 'marina-bay', name: 'MARINA BAY', jp: 'マリーナベイ', at: [950, 2950], yardNear: [968, 3062], kind: 'ic', group: 'west', waterMode: 'basin', halfLong: 260, halfWide: 230, coverRx: 220, coverRz: 240 },
  { id: 'umihotaru', name: 'UMIHOTARU SERVICE AREA', jp: '海ほたるSA', at: [-65, 2997], yardNear: [-135, 3019], kind: 'rest', group: 'west', waterMode: 'ocean', halfLong: 265, halfWide: 128, coverRx: 145, coverRz: 280 },
  { id: 'shirahama-outlets', name: 'SHIRAHAMA OUTLETS', jp: '白浜アウトレット', at: [-1080, 3000], yardNear: [-1062, 3112], kind: 'ic', group: 'west', waterMode: 'ocean', halfLong: 350, halfWide: 345, coverRx: 370, coverRz: 370 },
  { id: 'isla-tala', name: 'ISLA TALA', jp: 'タラの小島', at: [-2151, 3327], yardNear: [-2151, 3327], kind: 'rest', group: 'west', waterMode: 'ocean', halfLong: 265, halfWide: 128, coverRx: 145, coverRz: 280 },
  { id: 'container-isle', name: 'MINATO CONTAINER ISLE', jp: '湊コンテナ島', at: [-3640, 3850], yardNear: [-3715, 3844], kind: 'rest', group: 'west', waterMode: 'ocean', halfLong: 265, halfWide: 128, coverRx: 145, coverRz: 280 },
  { id: 'gas-terminal', name: 'MINATO GAS TERMINAL', jp: '湊ガスターミナル', at: [-4090, 3000], yardNear: [-4090, 3072], kind: 'rest', group: 'west', waterMode: 'ocean', halfLong: 265, halfWide: 128, coverRx: 145, coverRz: 280 },
];

const loopPath = new Path(LOOP.points, { step: 2 });

/** @param {IsleDef} def */
function isleFrame(def) {
  const s = loopPath.nearest(def.at[0], def.at[1]).s;
  const q = loopPath.sample(s);
  const yaw = Math.atan2(q.tx, q.tz);
  return { x: q.x, z: q.z, yaw, ux: q.tx, uz: q.tz, vx: q.tz, vz: -q.tx };
}

const ISLE_FRAMES = ISLE_DEFS.map((def) => ({ def, ...isleFrame(def) }));

/** Groves on a lattice so wide (m), each so big and so far off its knot. */
const GROVE = { step: 78, r: 17, off: 24 };

/**
 * True on the ocean line's islands: their ground is lawn, and wild trees stand only in groves.
 * @param {number} x @param {number} z
 */
export function onIsleZone(x, z) {
  for (const f of ISLE_FRAMES) {
    const [dx, dz] = [x - f.x, z - f.z];
    if (Math.abs(dx) > 480 || Math.abs(dz) > 480) continue;
    const lx = dx * f.vx + dz * f.vz;
    const lz = dx * f.ux + dz * f.uz;
    // Round and uneven, so that no lawn is a square on the map.
    const edge = 1.12 + 0.07 * Math.sin(lx * 0.045 + lz * 0.02) + 0.06 * Math.sin(lz * 0.05 - lx * 0.017);
    if (Math.hypot(lx / f.def.coverRx, lz / f.def.coverRz) < edge || madeLand(x, z)) return true;
  }
  return false;
}

/** Whether a grove stands here: round, off its knot by the knot's own number. @param {number} x @param {number} z */
function inGrove(x, z) {
  const [i, j] = [Math.round(x / GROVE.step), Math.round(z / GROVE.step)];
  const h = Math.abs(Math.sin(i * 127.1 + j * 311.7) * 43758.5453) % 1;
  const a = h * Math.PI * 2;
  return Math.hypot(x - i * GROVE.step - Math.sin(a) * GROVE.off, z - j * GROVE.step - Math.cos(a) * GROVE.off) < GROVE.r * (0.7 + 0.5 * h);
}

/** @param {{ x: number, z: number, ux: number, uz: number, vx: number, vz: number }} f @param {number} lx @param {number} lz @returns {[number, number]} */
export function isleToWorld(f, lx, lz) {
  return [f.x + lx * f.vx + lz * f.ux, f.z + lx * f.vz + lz * f.uz];
}

/** @param {{ x: number, z: number, ux: number, uz: number, vx: number, vz: number }} f @param {number} wx @param {number} wz @returns {[number, number]} */
export function worldToIsle(f, wx, wz) {
  const dx = wx - f.x;
  const dz = wz - f.z;
  return [dx * f.vx + dz * f.vz, dx * f.ux + dz * f.uz];
}

/**
 * @param {any} ground
 * @param {{ x: number, z: number, y: number, yaw: number, ux: number, uz: number, vx: number, vz: number }} frame
 */
export function makeClearChecker(ground, frame) {
  const nearRoads = ground.roads.roads.filter((/** @type {any} */ r) => {
    const h = r.path.nearest(frame.x, frame.z);
    return Math.hypot(h.x - frame.x, h.z - frame.z) < 620;
  });
  const nearPads = ground.flats.filter((/** @type {any} */ p) => Math.hypot(p.cx - frame.x, p.cz - frame.z) < 560);
  const keepBoxes = nearPads.map((/** @type {any} */ p) => {
    const isYardOrPit = p.lot && (p.lot.kind === 'hide' || p.lot.kind === 'garage');
    const front = isYardOrPit ? 18 : 6;
    return { p, hw: p.hw + 4.5, hdBack: p.hd + 4.5, hdFront: p.hd + front };
  });

  /**
   * @param {number} lx @param {number} lz @param {number} radius @param {number} [roadMargin] @param {number} [yMax]
   */
  const isClear = (lx, lz, radius, roadMargin = ISLE_LIMITS.roadClearance, yMax = frame.y + 40) => {
    const [wx, wz] = isleToWorld(frame, lx, lz);
    for (const r of nearRoads) {
      const h = r.path.nearest(wx, wz);
      const ry = r.heightAt(h.s);
      if (ry > yMax + 2) continue;
      const dist = Math.hypot(h.x - wx, h.z - wz) - r.hwAt(h.s) - (r.walk || 0);
      if (dist < roadMargin + radius) return false;
    }
    for (const kb of keepBoxes) {
      const p = kb.p;
      const dx = wx - p.cx;
      const dz = wz - p.cz;
      const u = dx * p.ux + dz * p.uz;
      const v = dx * p.vx + dz * p.vz;
      if (Math.abs(u) < kb.hw + radius && v > -kb.hdFront - radius && v < kb.hdBack + radius) return false;
    }
    return true;
  };

  /**
   * Checks a rotated rectangle `(lx, lz, hx, hz, localYaw)` by sampling perimeter and interior points.
   * @param {number} lx @param {number} lz @param {number} hx @param {number} hz @param {number} [localYaw] @param {number} [roadMargin]
   */
  const isRectClear = (lx, lz, hx, hz, localYaw = 0, roadMargin = ISLE_LIMITS.roadClearance) => {
    const c = Math.cos(localYaw);
    const s = Math.sin(localYaw);
    const nx = Math.max(1, Math.ceil((hx * 2) / 10));
    const nz = Math.max(1, Math.ceil((hz * 2) / 10));
    for (let ix = 0; ix <= nx; ix++) {
      const px = -hx + (2 * hx * ix) / nx;
      for (let iz = 0; iz <= nz; iz++) {
        const pz = -hz + (2 * hz * iz) / nz;
        if (!isClear(lx + px * c + pz * s, lz - px * s + pz * c, 0.25, roadMargin)) return false;
      }
    }
    return true;
  };

  /**
   * Finds the nearest offset matching a candidate list that clears all roads and lots.
   * @param {[number, number][]} candidates @param {number} hx @param {number} hz @param {number} [localYaw] @param {number} [roadMargin]
   * @returns {[number, number] | null}
   */
  const pickRect = (candidates, hx, hz, localYaw = 0, roadMargin = ISLE_LIMITS.roadClearance) => {
    for (const [lx, lz] of candidates) {
      if (isRectClear(lx, lz, hx, hz, localYaw, roadMargin)) return [lx, lz];
    }
    return null;
  };

  return { isClear, isRectClear, pickRect, nearRoads, nearPads };
}

/** @param {any} ground @param {IsleEntry | WestIsleMeta} frame @param {number} [samples] */
function sampleShore(ground, frame, samples = 56) {
  /** @type {[number, number][]} */
  const pts = [];
  if (frame.waterMode === 'basin') {
    const rx = Math.min(frame.halfWide * 0.85, 110);
    const rz = Math.min(frame.halfLong * 0.85, 180);
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      const sx = Math.sign(Math.cos(a)) * Math.abs(Math.cos(a)) ** 0.7 * rx;
      const sz = Math.sign(Math.sin(a)) * Math.abs(Math.sin(a)) ** 0.7 * rz;
      pts.push([sx, sz]);
    }
    return pts;
  }
  const maxR = Math.hypot(frame.halfLong, frame.halfWide) + 60;
  for (let i = 0; i < samples; i++) {
    const a = (i / samples) * Math.PI * 2;
    const dx = Math.cos(a);
    const dz = Math.sin(a);
    let lo = 10;
    let hi = maxR;
    for (let k = 0; k < 12; k++) {
      const mid = (lo + hi) * 0.5;
      const [wx, wz] = isleToWorld(frame, dx * mid, dz * mid);
      if (ground.hf.at(wx, wz) > 0.25) lo = mid;
      else hi = mid;
    }
    pts.push([dx * lo, dz * lo]);
  }
  return pts;
}

/** @param {[number, number][]} poly */
function polyLength(poly) {
  let len = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    len += Math.hypot(b[0] - a[0], b[1] - a[1]);
  }
  return len;
}

/** @param {[number, number][]} poly */
function polyArea(poly) {
  let area = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    area += a[0] * b[1] - b[0] * a[1];
  }
  return Math.abs(area) * 0.5;
}

/**
 * Builds seawall runs and tetrapods along `fraction` (>= 0.42) of the island's shore polygon,
 * skipping any segment that comes within road clearance of a carriageway or lot.
 * @param {any} ground @param {IsleEntry} entry @param {ReturnType<typeof makeClearChecker>} clear @param {ReturnType<typeof makeRng>} rng
 * @param {number} [startAngle] @param {number} [fraction]
 */
export function buildSeawall(ground, entry, clear, rng, startAngle = -0.3, fraction = 0.42) {
  const poly = entry.shore;
  const total = polyLength(poly);
  entry.shoreLength = total;
  let cx = 0;
  let cz = 0;
  for (const p of poly) { cx += p[0]; cz += p[1]; }
  cx /= poly.length || 1;
  cz /= poly.length || 1;
  let used = 0;
  const target = total * fraction;
  const startIdx = Math.max(0, Math.min(poly.length - 1, Math.round(((startAngle / (Math.PI * 2) + 1) % 1) * poly.length)));
  for (let step = 0; step < poly.length && used < target; step++) {
    const i = (startIdx + step) % poly.length;
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const segLen = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (segLen < 1) continue;
    const mx = (a[0] + b[0]) * 0.5;
    const mz = (a[1] + b[1]) * 0.5;
    if (!clear.isClear(a[0], a[1], 1.5, ISLE_LIMITS.roadClearance + 2) || !clear.isClear(b[0], b[1], 1.5, ISLE_LIMITS.roadClearance + 2) || !clear.isClear(mx, mz, 2.5, ISLE_LIMITS.roadClearance + 2)) continue;
    const nx = (b[1] - a[1]) / segLen;
    const nz = -(b[0] - a[0]) / segLen;
    const outSign = (mx - cx) * nx + (mz - cz) * nz >= 0 ? 1 : -1;
    const onx = nx * outSign;
    const onz = nz * outSign;
    /** @type {[number, number, number, number][]} */
    const tetrapods = [];
    const nTet = Math.max(1, Math.floor(segLen / 5.5));
    for (let k = 0; k < nTet; k++) {
      const t = (k + 0.5) / nTet;
      const off = entry.waterMode === 'ocean' ? 3.2 + (k % 2) * 1.4 : 2.1 + (k % 2) * 1.1;
      const tx = a[0] + (b[0] - a[0]) * t + onx * off;
      const tz = a[1] + (b[1] - a[1]) * t + onz * off;
      const ty = entry.waterMode === 'ocean' ? 0.35 - entry.y + (k % 2) * 0.45 : 0.35;
      if (!clear.isClear(tx, tz, 1.5, ISLE_LIMITS.roadClearance + 1)) continue;
      tetrapods.push([tx, ty, tz, rng.next() * Math.PI * 2]);
    }
    const baseY = entry.waterMode === 'ocean' ? -2.2 - entry.y : -0.4;
    const topY = entry.waterMode === 'ocean' ? Math.max(-5.1, 3.6 - entry.y) : 1.05;
    entry.seawall.push({ ax: a[0], az: a[1], bx: b[0], bz: b[1], y0: baseY, y1: topY, tetrapods });
    used += segLen;
  }
  entry.seawallLength = used;
  void ground;
}

/**
 * Sets a rounded-rectangle basin shoreline centered at `(cx, cz)` for inland themed zones.
 * @param {IsleEntry} entry @param {number} cx @param {number} cz @param {number} hw @param {number} hd
 */
export function setBasinShore(entry, cx, cz, hw, hd) {
  /** @type {[number, number][]} */
  const pts = [];
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    const sx = Math.sign(Math.cos(a)) * Math.abs(Math.cos(a)) ** 0.45 * hw;
    const sz = Math.sign(Math.sin(a)) * Math.abs(Math.sin(a)) ** 0.45 * hd;
    pts.push([cx + sx, cz + sz]);
  }
  entry.shore = pts;
  entry.shoreLength = polyLength(pts);
}

/**
 * Adds a box collider in island-local coordinates to the entry and global scatter list.
 * @param {IsleEntry} entry @param {number} lx @param {number} lz @param {number} hx @param {number} hz
 * @param {number} localYaw @param {number} y0 @param {number} y1
 */
export function addLocalBox(entry, lx, lz, hx, hz, localYaw, y0, y1) {
  const [wx, wz] = isleToWorld(entry, lx, lz);
  entry.boxes.push({ x: wx, z: wz, hx, hz, yaw: entry.yaw + localYaw, y0, y1 });
}

/**
 * Adds a circle collider in island-local coordinates.
 * @param {IsleEntry} entry @param {number} lx @param {number} lz @param {number} r @param {number} y0 @param {number} y1
 */
export function addLocalCircle(entry, lx, lz, r, y0, y1) {
  const [wx, wz] = isleToWorld(entry, lx, lz);
  entry.circles.push({ x: wx, z: wz, r, y0, y1 });
}

/**
 * Adds a baked point light (capped at 30 per island).
 * @param {IsleEntry} entry @param {number} lx @param {number} ly @param {number} lz @param {number[]} c @param {number} range @param {number} [spot]
 */
export function addLocalLight(entry, lx, ly, lz, c, range, spot = 0) {
  if (entry.lights.length >= ISLE_LIMITS.maxLights) return;
  const [wx, wz] = isleToWorld(entry, lx, lz);
  entry.lights.push({ x: wx, y: ly, z: wz, c, range, spot });
}

/**
 * Adds a glow marker (capped at 40 per island).
 * @param {IsleEntry} entry @param {number} lx @param {number} ly @param {number} lz @param {number} color @param {number} [size]
 */
export function addLocalGlow(entry, lx, ly, lz, color, size = 0.8) {
  if (entry.glows.length >= ISLE_LIMITS.maxGlows) return;
  entry.glows.push({ lx, ly, lz, color, size });
}

/**
 * Locates the island's works yard (`hide-*`) lot if present and places the name sign clear of the road and yard gate.
 * @param {any} ground @param {IsleEntry} entry @param {ReturnType<typeof makeClearChecker>} clear
 * @param {IsleSign['style']} style
 */
export function placeYardSign(ground, entry, clear, style) {
  const def = ISLE_DEFS.find((d) => d.id === entry.id);
  const yard = ground.lots.find((/** @type {any} */ l) => l.lot.kind === 'hide' && def && Math.hypot(l.cx - def.yardNear[0], l.cz - def.yardNear[1]) < 95);
  let baseLx = 34;
  let baseLz = 70;
  if (yard) {
    const [ylx, ylz] = worldToIsle(entry, yard.cx, yard.cz);
    baseLx = ylx + (ylx >= 0 ? 16 : -16);
    baseLz = ylz + 14;
  }
  const side = baseLx >= 0 ? 1 : -1;
  const cands = /** @type {[number, number][]} */ ([
    [baseLx, baseLz],
    [baseLx, baseLz + 14],
    [baseLx, baseLz - 34],
    [baseLx + side * 14, baseLz],
    [side * 34, 96],
    [side * 34, -96],
    [side * 46, 0],
    [-side * 34, 96],
    [-side * 46, 40],
  ]);
  const picked = clear.pickRect(cands, 4.5, 1.5, 0, ISLE_LIMITS.roadClearance + 1) ?? [side * 44, 110];
  const signYaw = picked[0] >= 0 ? -Math.PI / 2 : Math.PI / 2;
  entry.sign = { lx: picked[0], lz: picked[1], y: 0, yaw: signYaw, title: entry.name, jp: entry.jp, style };
  addLocalBox(entry, picked[0], picked[1], 4.2, 0.7, signYaw, entry.y - 0.5, entry.y + 5.2);
  addLocalLight(entry, picked[0] + (picked[0] >= 0 ? -2.2 : 2.2), entry.y + 4.4, picked[1], [1.7, 1.5, 1.1], 16);
  addLocalGlow(entry, picked[0], 4.8, picked[1], 0xffe4a8, 0.7);
}

/**
 * Finds the distance into open water (`ground.hf.at < -1.1`) along local X direction `dirX` at `lz`.
 * @param {any} ground @param {IsleEntry} entry @param {number} dirX @param {number} lz @param {number} startDist
 */
function waterEdgeAt(ground, entry, dirX, lz, startDist = 30) {
  for (let d = startDist; d < entry.halfWide + 90; d += 3) {
    const [wx, wz] = isleToWorld(entry, dirX * d, lz);
    if (ground.hf.at(wx, wz) < -1.1) return d;
  }
  return entry.halfWide + 12;
}

/** @param {any} ground @param {IsleDef} def @param {number} [yOffset] @returns {IsleEntry} */
export function baseEntry(ground, def, yOffset = 0.04) {
  const f = isleFrame(def);
  let y = 9.0 + yOffset;
  if (ground?.hf) {
    /** @type {number[]} */
    const samples = [];
    for (const [lx, lz] of [[50, 0], [-50, 0], [50, 80], [-50, -80], [0, 0]]) {
      const [wx, wz] = isleToWorld(f, lx, lz);
      const h = ground.hf.at(wx, wz);
      if (Number.isFinite(h) && h > 1.5 && h < 30) samples.push(h);
    }
    if (samples.length) {
      samples.sort((a, b) => a - b);
      const ref = def.waterMode === 'ocean' ? Math.max(...samples) : samples[Math.floor(samples.length / 2)];
      y = ref + yOffset;
    }
  }
  /** @type {IsleEntry} */
  const entry = {
    id: def.id, name: def.name, jp: def.jp, group: def.group, kind: def.kind, waterMode: def.waterMode,
    x: f.x, y, z: f.z, yaw: f.yaw, ux: f.ux, uz: f.uz, vx: f.vx, vz: f.vz,
    halfLong: def.halfLong, halfWide: def.halfWide, landArea: 0,
    shore: [], shoreLength: 0, seawallLength: 0,
    seawall: [], pads: [], buildings: [], lamps: [],
    sign: { lx: 0, lz: 0, y: 0, yaw: 0, title: def.name, jp: def.jp, style: 'industrial' },
    trees: [], boats: [], glows: [], lights: [], circles: [], boxes: [], props: {},
  };
  entry.shore = sampleShore(ground, entry);
  entry.landArea = polyArea(entry.shore);
  return entry;
}

/** @param {any} ground @param {IsleDef} def */
function buildWindFarmData(ground, def) {
  const rng = makeRng(0x51a701);
  const entry = baseEntry(ground, def);
  const clear = makeClearChecker(ground, entry);
  buildSeawall(ground, entry, clear, rng, 0.25, 0.42);
  placeYardSign(ground, entry, clear, 'industrial');

  entry.pads.push(
    { lx: 64, lz: 0, w: 68, d: 340, yaw: 0, y: 0.05, kind: 'gravel', lines: 'safety' },
    { lx: -64, lz: 0, w: 66, d: 320, yaw: 0, y: 0.05, kind: 'gravel', lines: 'none' },
    { lx: 58, lz: -54, w: 36, d: 52, yaw: 0, y: 0.07, kind: 'concrete', lines: 'bays' },
    { lx: -60, lz: 64, w: 38, d: 44, yaw: 0, y: 0.07, kind: 'asphalt', lines: 'bays' },
    { lx: 64, lz: 120, w: 34, d: 56, yaw: 0, y: 0.04, kind: 'lawn' },
  );

  /** @type {{ lx: number, lz: number, h: number, rotorR: number, speed: number, phase: number, yaw: number }[]} */
  const turbines = [];
  const turbineTargets = /** @type {[number, number][]} */ ([
    [72, -148], [72, -12], [72, 134],
    [-72, -138], [-72, 8], [-72, 146],
  ]);
  turbineTargets.forEach(([tx, tz], i) => {
    const pos = clear.pickRect([[tx, tz], [tx + (tx > 0 ? 12 : -12), tz], [tx, tz + 14], [tx, tz - 14]], 6, 6, 0, ISLE_LIMITS.roadClearance + 2);
    if (!pos) return;
    turbines.push({ lx: pos[0], lz: pos[1], h: 62, rotorR: 22, speed: 0.42 + (i % 3) * 0.07, phase: i * 1.05, yaw: 1.08 + (i % 2) * 0.08 });
    addLocalCircle(entry, pos[0], pos[1], 3.2, entry.y - 1, entry.y + 62);
    addLocalGlow(entry, pos[0], 65.2, pos[1], 0xff2818, 1.3);
    addLocalLight(entry, pos[0], entry.y + 64.5, pos[1], [1.8, 0.25, 0.15], 26);
  });

  const ctrlPos = clear.pickRect([[58, -56], [62, -62], [68, -48]], 10, 7, 0) ?? [58, -56];
  const shedPos = clear.pickRect([[-58, 62], [-66, 62], [-58, 52]], 8, 5, 0) ?? [-58, 62];
  const switchPos = clear.pickRect([[58, 56], [66, 56], [58, 72]], 6, 4.5, 0) ?? [58, 56];
  entry.buildings.push(
    { lx: ctrlPos[0], lz: ctrlPos[1], w: 18, d: 11, h: 6.2, yaw: -Math.PI / 2, y: 0, kind: 'control', wall: 0xd8d6ce, roof: 0x3b4450, trim: 0x2a6696, lit: 0xfff0c4 },
    { lx: shedPos[0], lz: shedPos[1], w: 14, d: 8.5, h: 4.8, yaw: Math.PI / 2, y: 0, kind: 'shed', wall: 0xc2c6ca, roof: 0x454f58, trim: 0xc86420, lit: 0xffe4aa },
    { lx: switchPos[0], lz: switchPos[1], w: 10, d: 7, h: 4.2, yaw: -Math.PI / 2, y: 0, kind: 'warehouse', wall: 0xd0cec4, roof: 0x4e545c, trim: 0x3d4854, lit: 0x9ce2ff },
  );
  for (const b of entry.buildings) {
    addLocalBox(entry, b.lx, b.lz, b.w * 0.5, b.d * 0.5, b.yaw, entry.y - 0.5, entry.y + b.h + 1.5);
    addLocalLight(entry, b.lx + (b.lx > 0 ? -b.d * 0.7 : b.d * 0.7), entry.y + 3.2, b.lz, [1.5, 1.4, 1.1], 18);
  }
  addLocalGlow(entry, ctrlPos[0], 22.8, ctrlPos[1] + 4, 0xff2818, 0.9);

  const xfPos = clear.pickRect([[-58, -68], [-66, -68], [-58, -82]], 13, 11, 0) ?? [-58, -68];
  addLocalBox(entry, xfPos[0], xfPos[1], 12, 10, 0, entry.y - 0.5, entry.y + 4.5);
  addLocalLight(entry, xfPos[0], entry.y + 5.5, xfPos[1], [1.9, 1.5, 0.8], 20);
  addLocalGlow(entry, xfPos[0] + 10, 3.6, xfPos[1] + 8, 0xffa824, 0.7);
  addLocalGlow(entry, xfPos[0] + 10, 3.6, xfPos[1] - 8, 0xffa824, 0.7);

  const drumSpots = /** @type {[number, number, number][]} */ ([
    [46, 30, 0.2], [50.5, 30.8, 0.15], [48.2, 34.4, 0.05],
    [46, 40, 0.3], [50.2, 41.2, -0.1], [-46, 42, 0.1], [-50, 44, 0.0],
  ]).filter(([lx, lz]) => clear.isClear(lx, lz, 2.2));
  for (const [lx, lz] of drumSpots) addLocalCircle(entry, lx, lz, 1.35, entry.y - 0.2, entry.y + 2.2);

  const pierZ = -96;
  const shoreX = waterEdgeAt(ground, entry, 1, pierZ, 80);
  const pierLen = 42;
  const pierX1 = shoreX + pierLen;
  const boatX = pierX1 - 8;
  const boatZ = pierZ + 8;
  const [bwx, bwz] = isleToWorld(entry, boatX, boatZ);
  entry.boats.push({
    kind: 'skiff', port: entry.id, x: bwx, y: 0, z: bwz,
    yaw: entry.yaw + Math.PI / 2, scale: 1.05, tint: 0xe6edf4, roll: 0, pitch: 0, radius: 5.0,
  });
  addLocalLight(entry, pierX1 - 4, 4.5, pierZ, [1.8, 1.5, 1.0], 20);
  addLocalGlow(entry, pierX1 - 1, 3.6 - entry.y, pierZ, 0xff2c1c, 0.85);

  const lampSpots = /** @type {[number, number][]} */ ([
    [34, -120], [34, -60], [34, 0], [34, 60], [34, 120],
    [-34, -110], [-34, -40], [-34, 30], [-34, 96],
  ]);
  for (const [lx, lz] of lampSpots) {
    if (!clear.isClear(lx, lz, 1.2)) continue;
    entry.lamps.push({ lx, lz, y: 0, h: 7.4, yaw: lx > 0 ? Math.PI / 2 : -Math.PI / 2, color: 0xffd28c, lit: true, style: 'road' });
    addLocalCircle(entry, lx, lz, 0.25, entry.y - 0.3, entry.y + 7.5);
    addLocalLight(entry, lx, entry.y + 7.0, lz, [1.5, 1.25, 0.85], 20, 1);
    addLocalGlow(entry, lx, 7.1, lz, 0xffe0a8, 0.65);
  }

  for (let i = 0; i < 6; i++) {
    const lz = 98 + (i % 3) * 14;
    const lx = i < 3 ? 54 : 74;
    if (clear.isClear(lx, lz, 3.5)) entry.trees.push({ lx, lz, y: 0, kind: 'pine', s: 0.85 + (i % 2) * 0.2, seed: 10 + i });
  }
  for (let i = 0; i < 4; i++) {
    const lx = -56 - (i % 2) * 14;
    const lz = -108 - Math.floor(i / 2) * 12;
    if (clear.isClear(lx, lz, 3.0)) entry.trees.push({ lx, lz, y: 0, kind: 'shrub', s: 0.9 + rng.next() * 0.3, seed: 20 + i });
  }

  entry.props = { turbines, transformerYard: { lx: xfPos[0], lz: xfPos[1], w: 24, d: 20 }, drums: drumSpots, pier: { shoreX: Math.max(92, shoreX - 18), endX: pierX1, lz: pierZ, w: 6.5, deckY: 2.2 - entry.y } };
  return entry;
}

/** @param {any} ground @param {IsleDef} def */
function buildFishMarketData(ground, def) {
  const rng = makeRng(0x51a702);
  const entry = baseEntry(ground, def);
  const clear = makeClearChecker(ground, entry);
  buildSeawall(ground, entry, clear, rng, 0.3, 0.44);
  placeYardSign(ground, entry, clear, 'harbor');

  entry.pads.push(
    { lx: 64, lz: 0, w: 72, d: 340, yaw: 0, y: 0.05, kind: 'concrete', lines: 'bays' },
    { lx: -62, lz: 0, w: 62, d: 300, yaw: 0, y: 0.05, kind: 'asphalt', lines: 'bays' },
    { lx: -66, lz: 118, w: 32, d: 52, yaw: 0, y: 0.04, kind: 'lawn' },
  );

  const hallPos = clear.pickRect([[64, 16], [66, 20], [64, 0], [66, -12]], 13, 36, 0) ?? [64, 16];
  addLocalBox(entry, hallPos[0], hallPos[1], 12.2, 35.2, 0, entry.y - 0.5, entry.y + 8.5);
  for (const dz of [-24, 0, 24]) {
    addLocalLight(entry, hallPos[0], entry.y + 6.2, hallPos[1] + dz, [2.1, 2.35, 2.6], 28);
    addLocalGlow(entry, hallPos[0] - 5, 6.4, hallPos[1] + dz, 0xe8f6ff, 1.0);
    addLocalGlow(entry, hallPos[0] + 5, 6.4, hallPos[1] + dz, 0xe8f6ff, 1.0);
  }

  const icePos = clear.pickRect([[60, -80], [66, -86], [-62, -74]], 8, 8, 0) ?? [60, -80];
  addLocalCircle(entry, icePos[0], icePos[1], 4.8, entry.y - 0.5, entry.y + 17);
  addLocalLight(entry, icePos[0], entry.y + 6, icePos[1] + 5, [1.5, 2.1, 2.6], 20);
  addLocalGlow(entry, icePos[0], 17.6, icePos[1], 0xff3020, 0.9);
  addLocalGlow(entry, icePos[0] - 4.4, 3.6, icePos[1], 0xb8f0ff, 0.9);

  const offPos = clear.pickRect([[-60, -24], [-64, -20], [-60, -34]], 9, 5.5, 0) ?? [-60, -24];
  const plantPos = clear.pickRect([[-60, 28], [-64, 32], [-60, 42]], 7, 5, 0) ?? [-60, 28];
  const canteenPos = clear.pickRect([[-60, -90], [-64, -84], [60, -118]], 8, 5, 0) ?? [-60, -90];
  entry.buildings.push(
    { lx: offPos[0], lz: offPos[1], w: 16, d: 9.5, h: 6.0, yaw: Math.PI / 2, y: 0, kind: 'office', wall: 0xdce2e6, roof: 0x3a4c5c, trim: 0x24588c, lit: 0xfff0c0 },
    { lx: plantPos[0], lz: plantPos[1], w: 13, d: 8.5, h: 5.4, yaw: Math.PI / 2, y: 0, kind: 'iceplant', wall: 0xcfd6dc, roof: 0x4b5560, trim: 0x3882a8, lit: 0xbceeff },
    { lx: canteenPos[0], lz: canteenPos[1], w: 14, d: 8.5, h: 4.5, yaw: Math.PI / 2, y: 0, kind: 'cafe', wall: 0xe6dac4, roof: 0x7a3b2a, trim: 0x5c422c, lit: 0xffc878 },
  );
  for (const b of entry.buildings) {
    addLocalBox(entry, b.lx, b.lz, b.w * 0.5, b.d * 0.5, b.yaw, entry.y - 0.5, entry.y + b.h + 1.5);
    addLocalLight(entry, b.lx + (b.lx < 0 ? b.d * 0.7 : -b.d * 0.7), entry.y + 3.2, b.lz, [1.6, 1.45, 1.05], 18);
  }

  /** @type {[number, number, number][]} */
  const crateStacks = [];
  const crateTargets = /** @type {[number, number][]} */ ([
    [40, -18], [40, -8], [40, 14], [40, 28], [40, 42],
    [82, -26], [82, 4], [82, 34], [52, 62], [62, 64], [72, 62],
    [-42, -52], [-42, -40], [-42, 4], [-42, 54], [-52, 58], [48, -56], [58, -56],
  ]);
  crateTargets.forEach(([lx, lz], i) => {
    if (clear.isClear(lx, lz, 2.2)) crateStacks.push([lx, lz, (i % 4) * 0.14 - 0.2]);
  });

  /** @type {[number, number, number][]} */
  const netRacks = [];
  for (const [lx, lz] of [[42, 82], [54, 82], [66, 82], [-44, 86], [-56, 86], [-68, 86]]) {
    if (clear.isClear(lx, lz, 3.0)) {
      netRacks.push([lx, lz, 0]);
      addLocalBox(entry, lx, lz, 3.0, 0.8, 0, entry.y - 0.2, entry.y + 2.8);
    }
  }

  const quayZ0 = -52;
  const quayZ1 = 76;
  const shoreX = Math.max(
    waterEdgeAt(ground, entry, 1, -24, 88),
    waterEdgeAt(ground, entry, 1, 16, 88),
    waterEdgeAt(ground, entry, 1, 56, 88),
  );
  const quayEdgeX = shoreX + 18;
  /** @type {('trawler' | 'skiff' | 'bangka')[]} */
  const kinds = ['trawler', 'trawler', 'skiff', 'skiff', 'bangka'];
  const boatZs = [-42, -8, 22, 46, 68];
  const tints = [0x3b4e5c, 0x5c362e, 0xe8e4d8, 0xd8d6cc, 0x1e86d4];
  kinds.forEach((kind, i) => {
    const out = kind === 'trawler' ? 11 : 8;
    const [bwx, bwz] = isleToWorld(entry, quayEdgeX + out, boatZs[i]);
    entry.boats.push({
      kind, port: entry.id, x: bwx, y: 0, z: bwz,
      yaw: entry.yaw + (i % 2 ? Math.PI : 0), scale: 1.0, tint: tints[i], roll: 0, pitch: 0, radius: kind === 'trawler' ? 8.5 : 5.0,
    });
  });

  const lampSpots = /** @type {[number, number][]} */ ([
    [34, -92], [34, -36], [34, 24], [34, 72], [34, 118],
    [-34, -76], [-34, -10], [-34, 62], [-34, 112],
  ]);
  for (const [lx, lz] of lampSpots) {
    if (!clear.isClear(lx, lz, 1.2)) continue;
    entry.lamps.push({ lx, lz, y: 0, h: 7.2, yaw: lx > 0 ? Math.PI / 2 : -Math.PI / 2, color: 0xeaf4ff, lit: true, style: 'road' });
    addLocalCircle(entry, lx, lz, 0.24, entry.y - 0.3, entry.y + 7.4);
    addLocalLight(entry, lx, entry.y + 6.8, lz, [1.45, 1.6, 1.8], 22, 1);
    addLocalGlow(entry, lx, 6.9, lz, 0xeaf4ff, 0.65);
  }
  for (let i = 0; i < 6; i++) {
    const lx = -58 - (i % 3) * 10;
    const lz = 104 + Math.floor(i / 3) * 14;
    if (clear.isClear(lx, lz, 3.2)) entry.trees.push({ lx, lz, y: 0, kind: 'pine', s: 0.8 + (i % 2) * 0.2, seed: 40 + i });
  }

  entry.props = {
    hall: { lx: hallPos[0], lz: hallPos[1], w: 24, len: 70, eave: 5.8, ridge: 9.8 },
    iceTower: { lx: icePos[0], lz: icePos[1], r: 4.4, h: 16.5 },
    crateStacks,
    netRacks,
    quay: { startX: Math.max(92, shoreX - 14), edgeX: quayEdgeX, z0: quayZ0, z1: quayZ1, deckY: 2.2 - entry.y },
    gullCount: 18,
  };
  return entry;
}

/** @param {any} ground @param {IsleDef} def */
function buildSeaShrineData(ground, def) {
  const rng = makeRng(0x51a703);
  const entry = baseEntry(ground, def);
  const clear = makeClearChecker(ground, entry);
  buildSeawall(ground, entry, clear, rng, 0.15, 0.42);
  placeYardSign(ground, entry, clear, 'shrine');

  entry.pads.push(
    { lx: 64, lz: 0, w: 66, d: 280, yaw: 0, y: 0.04, kind: 'lawn' },
    { lx: 56, lz: 0, w: 10, d: 220, yaw: 0, y: 0.08, kind: 'gravel' },
    { lx: -58, lz: 0, w: 58, d: 240, yaw: 0, y: 0.04, kind: 'lawn' },
    { lx: -54, lz: -28, w: 24, d: 86, yaw: 0, y: 0.08, kind: 'gravel' },
  );

  const hallPos = clear.pickRect([[62, 0], [66, 0], [62, 12], [62, -12]], 15, 22, 0) ?? [62, 0];
  addLocalBox(entry, hallPos[0], hallPos[1], 14, 21, 0, entry.y - 0.5, entry.y + 12);
  for (const dz of [-10, 0, 10]) {
    addLocalLight(entry, hallPos[0] - 11, entry.y + 3.8, hallPos[1] + dz, [1.9, 1.15, 0.48], 20);
    addLocalGlow(entry, hallPos[0] - 10, 3.6, hallPos[1] + dz, 0xffc068, 0.7);
  }
  addLocalLight(entry, hallPos[0] + 12, entry.y + 4.4, hallPos[1], [2.1, 1.2, 0.46], 24);

  const shoreX = waterEdgeAt(ground, entry, 1, hallPos[1], 88);
  const toriiX = shoreX + 26;
  const deckEndX = shoreX + 12;
  const [twx, twz] = isleToWorld(entry, toriiX, hallPos[1]);
  for (const dz of [-5.2, 5.2]) addLocalCircle(entry, toriiX, hallPos[1] + dz, 1.0, -6, 16.5);
  addLocalLight(entry, toriiX - 2, 7.5, hallPos[1], [2.2, 0.75, 0.35], 32);
  addLocalLight(entry, toriiX + 2, 3.5, hallPos[1], [1.9, 0.65, 0.3], 24);
  addLocalGlow(entry, toriiX, 13.8 - entry.y, hallPos[1], 0xffd27a, 1.1);
  void twx; void twz;

  const officePos = clear.pickRect([[-56, -40], [-60, -44], [-56, -30]], 8.5, 5, 0) ?? [-56, -40];
  const purifyPos = clear.pickRect([[42, -52], [44, -62], [48, -46]], 5, 4, 0) ?? [42, -52];
  const emaPos = clear.pickRect([[-56, 26], [-60, 32], [-56, 14]], 7.5, 4.5, 0) ?? [-56, 26];
  entry.buildings.push(
    { lx: officePos[0], lz: officePos[1], w: 15, d: 9, h: 4.8, yaw: Math.PI / 2, y: 0, kind: 'sanctuary', wall: 0xebe3d2, roof: 0x453428, trim: 0x8f241c, lit: 0xffc670 },
    { lx: purifyPos[0], lz: purifyPos[1], w: 8.5, d: 6.2, h: 4.2, yaw: -Math.PI / 2, y: 0, kind: 'purify', wall: 0xdfd8c6, roof: 0x49382a, trim: 0x7c2018, lit: 0xffc872 },
    { lx: emaPos[0], lz: emaPos[1], w: 12, d: 7.5, h: 4.2, yaw: Math.PI / 2, y: 0, kind: 'pavilion', wall: 0xe6decb, roof: 0x4a382b, trim: 0x8e241b, lit: 0xffcb78 },
  );
  for (const b of entry.buildings) {
    addLocalBox(entry, b.lx, b.lz, b.w * 0.5, b.d * 0.5, b.yaw, entry.y - 0.5, entry.y + b.h + 1.5);
    addLocalLight(entry, b.lx + (b.lx < 0 ? 6 : -6), entry.y + 3.0, b.lz, [1.65, 1.0, 0.44], 16);
  }

  /** @type {[number, number][]} */
  const stoneLanterns = [];
  for (let i = 0; i < 7; i++) {
    const lz = -78 + i * 26;
    for (const side of [-1, 1]) {
      const lx = 46 + side * 6.5;
      if (!clear.isClear(lx, lz, 1.1) || Math.abs(lz - hallPos[1]) < 24 && side > 0) continue;
      stoneLanterns.push([lx, lz]);
      entry.lamps.push({ lx, lz, y: 0, h: 2.3, yaw: 0, color: 0xffbe68, lit: true, style: 'lantern' });
      addLocalCircle(entry, lx, lz, 0.42, entry.y - 0.2, entry.y + 2.4);
      addLocalGlow(entry, lx, 1.72, lz, 0xffc26c, 0.55);
      if (i % 2 === 0) addLocalLight(entry, lx, entry.y + 2.1, lz, [1.35, 0.85, 0.36], 14);
    }
  }
  for (const side of [-1, 1]) {
    for (let i = 0; i < 5; i++) {
      addLocalGlow(entry, shoreX - 2 + (i % 2) * 3, 2.8 - entry.y, hallPos[1] + side * (22 + i * 9), 0xffc062, 0.55);
    }
  }

  const pineSpots = /** @type {[number, number, number][]} */ ([
    [42, -96, 1.1], [56, -110, 1.25], [72, -104, 1.05], [84, -84, 1.15],
    [44, 96, 1.15], [60, 108, 1.3], [76, 98, 1.05], [84, 78, 1.2],
    [-46, -86, 1.2], [-64, -92, 1.1], [-76, -74, 1.25],
    [-48, 72, 1.1], [-64, 86, 1.2], [-78, 66, 1.0],
    [-44, -8, 0.95], [-74, -4, 1.15],
  ]);
  pineSpots.forEach(([lx, lz, s], i) => {
    if (!clear.isClear(lx, lz, 3.2)) return;
    entry.trees.push({ lx, lz, y: 0, kind: 'pine', s, seed: 100 + i });
    addLocalCircle(entry, lx, lz, 0.4 * s, entry.y - 0.3, entry.y + 6);
  });

  entry.props = {
    hall: { lx: hallPos[0], lz: hallPos[1], w: 20, len: 36, floorY: 1.4 },
    torii: { lx: toriiX, lz: hallPos[1], h: 16, span: 10.6, waterY: -entry.y },
    corridors: { startX: hallPos[0] + 10, endX: Math.max(hallPos[0] + 22, shoreX + 8), lz: hallPos[1], wingSpan: 56, width: 4.8, deckY: 2.35 - entry.y, waterY: -entry.y },
    stageEnd: deckEndX,
    stoneLanterns,
  };
  return entry;
}

/** @param {any} ground @param {IsleDef} def */
function buildFerryPortData(ground, def) {
  const rng = makeRng(0x51a704);
  const entry = baseEntry(ground, def);
  const clear = makeClearChecker(ground, entry);
  const apronPos = clear.pickRect([[-74, 0], [-82, 0], [-68, 12], [-68, -12]], 38, 100, 0) ?? [-76, 0];
  const apronX = apronPos[0];
  setBasinShore(entry, -128, 0, 21, 69);
  buildSeawall(ground, entry, clear, rng, 0.4, 0.45);
  placeYardSign(ground, entry, clear, 'port');
  entry.pads.push(
    { lx: apronX, lz: 0, w: 68, d: 210, yaw: 0, y: 0.05, kind: 'asphalt', lines: 'lanes' },
    { lx: apronX + 22, lz: 0, w: 24, d: 200, yaw: 0, y: 0.04, kind: 'lawn' },
    { lx: -128, lz: 0, w: 36, d: 132, yaw: 0, y: 0.08, kind: 'water' },
  );

  const termPos = clear.pickRect([[apronX + 18, -6], [apronX + 14, -18], [apronX + 16, 12]], 12, 32, 0) ?? [apronX + 18, -6];
  addLocalBox(entry, termPos[0], termPos[1], 11, 30, 0, entry.y - 0.5, entry.y + 13);
  for (const dz of [-18, 0, 18]) {
    addLocalLight(entry, termPos[0] - 12, entry.y + 5.5, termPos[1] + dz, [2.1, 2.25, 2.45], 26);
    addLocalGlow(entry, termPos[0] - 9.5, 5.2, termPos[1] + dz, 0xe8f6ff, 1.0);
  }

  const ferryX = -128;
  const ferryZ = 0;
  const rampX = ferryX + 14;
  addLocalBox(entry, ferryX, ferryZ, 9, 43, 0, entry.y - 1, entry.y + 18);
  for (const dz of [-30, -10, 10, 30]) addLocalGlow(entry, ferryX + 8.5, 9.2, ferryZ + dz, 0xffe8b4, 0.85);
  addLocalGlow(entry, ferryX, 17.8, ferryZ + 22, 0xffffff, 0.9);
  addLocalGlow(entry, ferryX - 7.5, 16.0, ferryZ + 22, 0xff2818, 0.65);
  addLocalGlow(entry, ferryX + 7.5, 16.0, ferryZ + 22, 0x28ff6a, 0.65);
  addLocalLight(entry, rampX + 4, entry.y + 4.8, ferryZ + 42, [2.0, 1.85, 1.4], 24);

  const towerPos = clear.pickRect([[apronX - 8, -74], [apronX + 8, -78], [apronX - 18, -74]], 6, 6, 0) ?? [apronX - 8, -74];
  addLocalCircle(entry, towerPos[0], towerPos[1], 4.2, entry.y - 0.5, entry.y + 29);
  addLocalGlow(entry, towerPos[0], 30.2, towerPos[1], 0xff2818, 0.95);
  addLocalGlow(entry, towerPos[0], 25.0, towerPos[1] - 4.0, 0x8ef0ff, 0.9);
  addLocalLight(entry, towerPos[0], entry.y + 24.5, towerPos[1], [1.4, 2.0, 2.3], 24);

  const kioskPos = clear.pickRect([[apronX + 6, 72], [apronX + 12, 82], [apronX - 4, 72]], 6, 4, 0) ?? [apronX + 6, 72];
  const cargoPos = clear.pickRect([[apronX - 20, 74], [apronX - 22, 86], [apronX - 18, 60]], 9, 6, 0) ?? [apronX - 20, 74];
  entry.buildings.push(
    { lx: kioskPos[0], lz: kioskPos[1], w: 10, d: 5.5, h: 3.9, yaw: Math.PI / 2, y: 0, kind: 'kiosk', wall: 0xf2f2ee, roof: 0x1e5c8e, trim: 0xe67028, lit: 0xfff2c2 },
    { lx: cargoPos[0], lz: cargoPos[1], w: 16, d: 10, h: 5.8, yaw: Math.PI / 2, y: 0, kind: 'warehouse', wall: 0xd8dce0, roof: 0x3b4856, trim: 0x1e6092, lit: 0xffe4a8 },
  );
  for (const b of entry.buildings) {
    addLocalBox(entry, b.lx, b.lz, b.w * 0.5, b.d * 0.5, b.yaw, entry.y - 0.5, entry.y + b.h + 1);
    addLocalLight(entry, b.lx, entry.y + 3.5, b.lz - 6, [1.55, 1.45, 1.2], 18);
  }

  /** @type {{ lx: number, lz: number, color: number, kind: 'car' | 'van' }[]} */
  const waitingCars = [];
  const palette = [0xd83a34, 0xe8e6de, 0x266ab0, 0x3c4048, 0xe6a828, 0x2b8460, 0x8d95a0];
  for (let lane = 0; lane < 4; lane++) {
    const lx = apronX - 24 + lane * 4.2;
    for (let row = 0; row < 4; row++) {
      const lz = 6 + row * 9.5 + (lane % 2) * 1.4;
      if (!clear.isClear(lx, lz, 2.2)) continue;
      waitingCars.push({ lx, lz, color: palette[(lane * 5 + row) % palette.length], kind: row === 3 && lane % 2 === 0 ? 'van' : 'car' });
    }
  }

  const lampSpots = /** @type {[number, number][]} */ ([
    [apronX - 28, -56], [apronX - 28, 0], [apronX - 28, 56],
    [apronX + 26, -54], [apronX + 26, 28], [apronX + 26, 78],
  ]);
  for (const [lx, lz] of lampSpots) {
    if (!clear.isClear(lx, lz, 1.2)) continue;
    entry.lamps.push({ lx, lz, y: 0, h: 9.2, yaw: lx < apronX ? -Math.PI / 2 : Math.PI / 2, color: 0xeef6ff, lit: true, style: 'mast' });
    addLocalCircle(entry, lx, lz, 0.3, entry.y - 0.3, entry.y + 9.2);
    addLocalLight(entry, lx, entry.y + 8.6, lz, [1.5, 1.6, 1.85], 24, 1);
    addLocalGlow(entry, lx, 8.9, lz, 0xf0f6ff, 0.75);
  }

  for (let i = 0; i < 10; i++) {
    const lx = apronX + 28;
    const lz = -78 + i * 17;
    if (clear.isClear(lx, lz, 2.4)) entry.trees.push({ lx, lz, y: 0, kind: 'palm', s: 0.9 + (i % 3) * 0.14, seed: 200 + i });
  }
  for (let i = 0; i < 4; i++) {
    const lx = ferryX - 24;
    const lz = -42 + i * 28;
    entry.trees.push({ lx, lz, y: 0, kind: 'palm', s: 0.95 + (i % 2) * 0.15, seed: 220 + i });
  }

  entry.props = {
    terminal: { lx: termPos[0], lz: termPos[1], w: 20, len: 60 },
    ferry: { lx: ferryX, lz: ferryZ, len: 85, beam: 16, deckY: 1.3 },
    basin: { lx: ferryX, lz: ferryZ, w: 36, len: 132 },
    tower: { lx: towerPos[0], lz: towerPos[1], h: 28 },
    waitingCars,
  };
  return entry;
}

/** @param {any} ground @param {IsleDef} def */
function buildSeasideParkData(ground, def) {
  const rng = makeRng(0x51a705);
  const entry = baseEntry(ground, def);
  const clear = makeClearChecker(ground, entry);
  const wheelPos = clear.pickRect([[-185, 165], [-170, 185], [-195, 140], [185, 165], [-185, -165]], 18, 18, 0, ISLE_LIMITS.roadClearance + 2) ?? [-185, 165];
  const coasterPos = clear.pickRect([[185, 165], [195, 150], [170, 185], [185, -165], [-185, -165]], 34, 46, 0, ISLE_LIMITS.roadClearance + 2) ?? [185, 165];
  const carouselPos = clear.pickRect([[-185, -155], [-175, -175], [-155, -145], [185, -155]], 10, 10, 0, ISLE_LIMITS.roadClearance + 2) ?? [-185, -155];
  const boardPos = clear.pickRect([[-220, 112], [-212, 126], [-218, -112], [214, 112], [218, -112], [-195, 92]], 9, 46, 0, ISLE_LIMITS.roadClearance + 2) ?? [-224, 124];
  const pondPos = clear.pickRect([
    [wheelPos[0] + 44, wheelPos[1] + 22],
    [wheelPos[0] - 42, wheelPos[1] + 18],
    [wheelPos[0] + 12, wheelPos[1] + 48],
    [carouselPos[0] - 32, carouselPos[1]],
    [coasterPos[0] - 46, coasterPos[1] + 14],
    [coasterPos[0], coasterPos[1] + 68],
  ], 15, 27, 0, ISLE_LIMITS.roadClearance + 1) ?? [wheelPos[0] - 44, wheelPos[1] + 24];
  setBasinShore(entry, pondPos[0], pondPos[1], 16, 28);
  buildSeawall(ground, entry, clear, rng, 0.2, 0.45);
  placeYardSign(ground, entry, clear, 'park');

  entry.pads.push(
    { lx: wheelPos[0], lz: wheelPos[1], w: 62, d: 62, yaw: 0, y: 0.05, kind: 'concrete' },
    { lx: coasterPos[0], lz: coasterPos[1], w: 74, d: 98, yaw: 0, y: 0.04, kind: 'lawn' },
    { lx: carouselPos[0], lz: carouselPos[1], w: 48, d: 48, yaw: 0, y: 0.04, kind: 'lawn' },
    { lx: boardPos[0], lz: boardPos[1], w: 16, d: 90, yaw: 0, y: 0.07, kind: 'wood' },
    { lx: pondPos[0], lz: pondPos[1], w: 28, d: 52, yaw: 0, y: 0.06, kind: 'water' },
  );

  for (const dx of [-8, 8]) for (const dz of [-12, 12]) {
    addLocalCircle(entry, wheelPos[0] + dx, wheelPos[1] + dz, 1.0, entry.y - 0.5, entry.y + 32);
  }
  addLocalLight(entry, wheelPos[0], entry.y + 8, wheelPos[1], [2.4, 0.9, 2.2], 32);
  addLocalLight(entry, wheelPos[0], entry.y + 32, wheelPos[1], [2.1, 1.6, 0.9], 34);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    addLocalGlow(entry, wheelPos[0], 32 + Math.cos(a) * 26, wheelPos[1] + Math.sin(a) * 26, i % 3 === 0 ? 0xff4aa8 : i % 3 === 1 ? 0x42f0ff : 0xffd84a, 1.1);
  }

  addLocalCircle(entry, carouselPos[0], carouselPos[1], 7.4, entry.y - 0.5, entry.y + 8);
  addLocalLight(entry, carouselPos[0], entry.y + 5.8, carouselPos[1], [2.3, 1.75, 0.75], 24);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    addLocalGlow(entry, carouselPos[0] + Math.cos(a) * 6.8, 4.4, carouselPos[1] + Math.sin(a) * 6.8, i % 2 ? 0xffd870 : 0xff5a98, 0.65);
  }

  addLocalBox(entry, coasterPos[0], coasterPos[1], 28, 42, 0, entry.y - 0.5, entry.y + 18);
  addLocalLight(entry, coasterPos[0], entry.y + 10, coasterPos[1], [2.1, 1.5, 0.75], 28);

  const gatePos = clear.pickRect([[wheelPos[0] + 34, wheelPos[1] - 32], [wheelPos[0] + 38, wheelPos[1]], [carouselPos[0] + 28, carouselPos[1]]], 7, 5, 0) ?? [wheelPos[0] + 34, wheelPos[1] - 32];
  const arcadePos = clear.pickRect([[boardPos[0] - 16, boardPos[1] - 28], [carouselPos[0] + 26, carouselPos[1] + 24], [coasterPos[0] - 26, coasterPos[1] - 34]], 9, 6, 0) ?? [carouselPos[0] + 26, carouselPos[1] + 24];
  const cafePos = clear.pickRect([[carouselPos[0] - 24, carouselPos[1] + 18], [wheelPos[0] + 28, wheelPos[1] + 36], [coasterPos[0] + 10, coasterPos[1] - 46]], 8, 5.5, 0) ?? [wheelPos[0] + 28, wheelPos[1] + 36];
  entry.buildings.push(
    { lx: gatePos[0], lz: gatePos[1], w: 12, d: 6.5, h: 5.2, yaw: 0, y: 0, kind: 'gatehouse', wall: 0xf4ead4, roof: 0xc83244, trim: 0xe6b83c, lit: 0xffe49c },
    { lx: arcadePos[0], lz: arcadePos[1], w: 16, d: 9.5, h: 6.2, yaw: Math.PI / 2, y: 0, kind: 'arcade', wall: 0x2f3146, roof: 0x232534, trim: 0xff3cb4, lit: 0x4ef4ff },
    { lx: cafePos[0], lz: cafePos[1], w: 13, d: 8.5, h: 4.8, yaw: 0, y: 0, kind: 'cafe', wall: 0xf2ece0, roof: 0x2c6e88, trim: 0xdca038, lit: 0xffd088 },
  );
  for (const b of entry.buildings) {
    addLocalBox(entry, b.lx, b.lz, b.w * 0.5, b.d * 0.5, b.yaw, entry.y - 0.5, entry.y + b.h + 1.5);
    addLocalLight(entry, b.lx, entry.y + 3.8, b.lz, b.kind === 'arcade' ? [2.1, 0.7, 2.0] : [1.8, 1.45, 0.9], 20);
  }

  /** @type {[number, number, number][]} */
  const stalls = [];
  for (let i = 0; i < 8; i++) {
    const lz = boardPos[1] - 35 + i * 10;
    const lx = boardPos[0] + (i % 2 ? 4.8 : -4.8);
    stalls.push([lx, lz, i % 2 ? -Math.PI / 2 : Math.PI / 2]);
    if (i % 2 === 0) addLocalGlow(entry, lx, 3.0, lz, i % 4 === 0 ? 0xffd878 : 0xff70b4, 0.65);
  }
  for (let i = 0; i < 4; i++) {
    const lz = boardPos[1] - 34 + i * 22;
    const lx = boardPos[0];
    entry.lamps.push({ lx, lz, y: 0, h: 4.6, yaw: 0, color: 0xffe4a4, lit: true, style: 'park' });
    addLocalLight(entry, lx, entry.y + 4.4, lz, [1.5, 1.25, 0.75], 16);
  }

  /** @type {[number, number, number][]} */
  const flags = [];
  for (let i = 0; i < 16; i++) {
    const side = i < 8 ? -1 : 1;
    const lx = (i < 8 ? boardPos[0] : carouselPos[0]) + side * 12;
    const lz = (i < 8 ? boardPos[1] - 36 : carouselPos[1] - 28) + (i % 8) * 10;
    if (clear.isClear(lx, lz, 1.0)) flags.push([lx, lz, i]);
  }
  for (let i = 0; i < 10; i++) {
    const lx = wheelPos[0] + (i % 2 ? 28 : -28);
    const lz = wheelPos[1] - 28 + Math.floor(i / 2) * 14;
    if (clear.isClear(lx, lz, 2.5)) entry.trees.push({ lx, lz, y: 0, kind: 'palm', s: 0.92 + (i % 3) * 0.14, seed: 300 + i });
  }
  for (let i = 0; i < 6; i++) {
    const lx = carouselPos[0] + (i < 3 ? -18 : 18);
    const lz = carouselPos[1] - 14 + (i % 3) * 14;
    if (clear.isClear(lx, lz, 2.5)) entry.trees.push({ lx, lz, y: 0, kind: 'pine', s: 0.85 + (i % 2) * 0.15, seed: 320 + i });
  }

  entry.props = {
    wheel: { lx: wheelPos[0], lz: wheelPos[1], hubY: 32, radius: 26, gondolas: 16, lamps: 32 },
    coaster: { lx: coasterPos[0], lz: coasterPos[1], maxH: 22, rx: 24, rz: 36 },
    carousel: { lx: carouselPos[0], lz: carouselPos[1], radius: 7.0, horses: 10 },
    boardwalk: { lx: boardPos[0], lz: boardPos[1], w: 14, len: 88, stalls },
    pond: { lx: pondPos[0], lz: pondPos[1], w: 28, len: 52 },
    flags,
  };
  return entry;
}

/** @type {Record<string, (ground: any, def: IsleDef) => IsleEntry>} */
const EAST_PLACERS = {
  'wind-farm': buildWindFarmData,
  'fish-market': buildFishMarketData,
  'sea-shrine': buildSeaShrineData,
  'ferry-port': buildFerryPortData,
  'seaside-park': buildSeasideParkData,
};

/** @type {((ground: any, westMeta: WestIsleMeta[], into: any) => IsleEntry[])[]} */
const WEST_PLACERS = [];

/**
 * Optional hook so a west-island data module can plug in without editing `isles.js`.
 * @param {(ground: any, westMeta: WestIsleMeta[], into: any) => IsleEntry[]} fn
 */
export function registerWestPlacer(fn) {
  if (!WEST_PLACERS.includes(fn)) WEST_PLACERS.push(fn);
}

/**
 * Places the ocean line's islands, appends colliders and baked lights to `into`,
 * and returns a `covers(x, z)` mask covering ALL 10 islands (plus `coast.js` made islands).
 * @param {any} ground
 * @param {{ circles: Circle[], boxes: Box[], solidBoxes: Box[], lights: BakeLight[] }} into
 * @returns {IslesData}
 */
export function placeIsles(ground, into) {
  /** @type {IsleEntry[]} */
  const entries = [];
  /** @type {WestIsleMeta[]} */
  const west = [];
  /** @type {IsleBoat[]} */
  const boats = [];

  for (const def of ISLE_DEFS) {
    if (def.group === 'east' && EAST_PLACERS[def.id]) {
      const e = EAST_PLACERS[def.id](ground, def);
      entries.push(e);
      into.circles.push(...e.circles);
      into.boxes.push(...e.boxes);
      into.solidBoxes.push(...e.boxes);
      into.lights.push(...e.lights);
      boats.push(...e.boats);
    } else {
      const f = isleFrame(def);
      const yard = ground.lots.find((/** @type {any} */ l) => l.lot.kind === 'hide' && Math.hypot(l.cx - def.yardNear[0], l.cz - def.yardNear[1]) < 95);
      /** @type {WestIsleMeta} */
      const meta = {
        id: def.id, name: def.name, jp: def.jp, kind: def.kind, waterMode: def.waterMode,
        x: f.x, y: 9.04, z: f.z, yaw: f.yaw, ux: f.ux, uz: f.uz, vx: f.vx, vz: f.vz,
        halfLong: def.halfLong, halfWide: def.halfWide, coverRx: def.coverRx, coverRz: def.coverRz,
        shore: [], yard: null,
      };
      meta.shore = sampleShore(ground, meta);
      if (yard) {
        const [lx, lz] = worldToIsle(meta, yard.cx, yard.cz);
        meta.yard = { lx, lz, y: 0 };
      }
      west.push(meta);
    }
  }

  for (const placer of WEST_PLACERS) {
    for (const e of placer(ground, west, into)) {
      entries.push(e);
      into.circles.push(...e.circles);
      into.boxes.push(...e.boxes);
      into.solidBoxes.push(...e.boxes);
      into.lights.push(...e.lights);
      boats.push(...e.boats);
    }
  }

  /** No tree on paving, in a building or before a door. @param {number} x @param {number} z */
  const built = (x, z) => entries.some((e) => {
    if (Math.abs(x - e.x) > 480 || Math.abs(z - e.z) > 480) return false;
    const [lx, lz] = worldToIsle(e, x, z);
    if (e.props.taken?.some((/** @type {number[]} */ [tx, tz, hx, hz]) => Math.abs(lx - tx) < hx + 4 && Math.abs(lz - tz) < hz + 4)) return true;
    return [...e.pads, ...e.buildings].some((p) => {
      const [c, si] = [Math.cos(p.yaw), Math.sin(p.yaw)];
      const [dx, dz] = [lx - p.lx, lz - p.lz];
      return Math.abs(dx * c - dz * si) < p.w / 2 + 5 && Math.abs(dx * si + dz * c) < p.d / 2 + 5;
    });
  });
  return { entries, west, boats, covers: (x, z) => built(x, z) || (onIsleZone(x, z) && !inGrove(x, z)) };
}
