// @ts-check
/**
 * Draws the Kuroshio Ocean Line's islands (`kuroshio/isles.js`): one baked solid mesh and one
 * glowing mesh per island (near <= 900 m, coarse <= 2.6 km, dropped beyond), shared boat instances,
 * works-yard name signs, and a single `step`/`update` loop for moving parts that sleeps past 1.5 km.
 * West islands plug in from `build-isles-west.js` via `registerIsleBuilder` without editing this file.
 */

import * as THREE from 'three';
import { bakeGeometry } from '../render/bake.js';
import { FONT } from '../render/fonts.js';
import { psxBasic, psxLambert } from '../render/psx.js';
import { canvasTexture, makeCanvas, noiseCanvas } from '../render/textures.js';
import { buildBoats } from './boat-models.js';
import { GeoAcc, roundedLoop } from './build-temple.js';
import { ISLE_LIMITS } from './kuroshio/isles.js';

/** @typedef {import('./kuroshio/isles.js').IsleEntry} IsleEntry */
/** @typedef {import('./kuroshio/isles.js').IslesData} IslesData */
/** @typedef {import('./kuroshio/isles.js').IslePad} IslePad */
/** @typedef {import('./kuroshio/isles.js').IsleBuilding} IsleBuilding */
/** @typedef {import('./kuroshio/isles.js').IsleLamp} IsleLamp */
/** @typedef {import('./kuroshio/isles.js').IsleTree} IsleTree */
/** @typedef {import('./kuroshio/isles.js').IsleSign} IsleSign */
/** @typedef {import('../render/bake.js').LightGrid} LightGrid */
/** @typedef {[number, number, number]} V3 */

/**
 * @typedef {{
 *   g: GeoAcc, glow: GeoAcc, farG: GeoAcc, farGlow: GeoAcc,
 *   movers: { obj: THREE.Object3D, update: (t: number) => void }[],
 *   entry: IsleEntry, matrix: THREE.Matrix4,
 *   ownedGeos?: THREE.BufferGeometry[], ownedMats?: THREE.Material[],
 * }} IsleBuildCtx
 * @typedef {(ctx: IsleBuildCtx) => void} IsleBuilder
 */

const _m = new THREE.Matrix4();
const _v = new THREE.Vector3();

/** Local rotated point `[x, y, z]` around `(cx, cz)` by `yaw`. @param {number} cx @param {number} cz @param {number} yaw @param {number} lx @param {number} ly @param {number} lz @returns {V3} */
function rotPt(cx, cz, yaw, lx, ly, lz) {
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  return [cx + lx * c + lz * s, ly, cz - lx * s + lz * c];
}

/** Outward CCW box centered at `(cx, cy, cz)`. @param {GeoAcc} g @param {number} cx @param {number} cy @param {number} cz @param {number} sx @param {number} sy @param {number} sz @param {number} hex @param {number} [k] @param {number} [yaw] */
export function addBox(g, cx, cy, cz, sx, sy, sz, hex, k = 1, yaw = 0) {
  const hx = sx * 0.5;
  const hy = sy * 0.5;
  const hz = sz * 0.5;
  const p = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ z) => rotPt(cx, cz, yaw, x, cy + y, z);
  const [p0, p1, p2, p3] = [p(-hx, -hy, -hz), p(hx, -hy, -hz), p(hx, hy, -hz), p(-hx, hy, -hz)];
  const [p4, p5, p6, p7] = [p(-hx, -hy, hz), p(hx, -hy, hz), p(hx, hy, hz), p(-hx, hy, hz)];
  g.quad(p4, p5, p6, p7, hex, k * 0.94, k * 1.04);
  g.quad(p1, p0, p3, p2, hex, k * 0.86, k * 0.96);
  g.quad(p5, p1, p2, p6, hex, k * 0.9, k * 1.02);
  g.quad(p0, p4, p7, p3, hex, k * 0.82, k * 0.92);
  g.quad(p7, p6, p2, p3, hex, k * 1.08, k * 1.08);
  g.quad(p0, p1, p5, p4, hex, k * 0.72, k * 0.72);
}

/** Vertical tapered cylinder from `y0` to `y0 + h`, capped outward. @param {GeoAcc} g @param {number} x @param {number} y0 @param {number} z @param {number} r0 @param {number} r1 @param {number} h @param {number} sides @param {number} hex @param {boolean} [capTop] @param {boolean} [capBot] */
export function addCyl(g, x, y0, z, r0, r1, h, sides, hex, capTop = true, capBot = true) {
  /** @type {[number, number][]} */
  const prof = [];
  if (capBot) prof.push([0, 0]);
  prof.push([r0, 0], [r1, h]);
  if (capTop) prof.push([0, h]);
  g.lathe(x, y0, z, prof, sides, hex);
}

/** Upward-facing flat quad centered at `(cx, y, cz)`. @param {GeoAcc} g @param {number} cx @param {number} cz @param {number} sx @param {number} sz @param {number} y @param {number} hex @param {number} [k] @param {number} [yaw] */
export function addFlatQuad(g, cx, cz, sx, sz, y, hex, k = 1, yaw = 0) {
  const hx = sx * 0.5;
  const hz = sz * 0.5;
  const p = (/** @type {number} */ x, /** @type {number} */ z) => rotPt(cx, cz, yaw, x, y, z);
  g.quad(p(-hx, hz), p(hx, hz), p(hx, -hz), p(-hx, -hz), hex, k * 0.95, k * 1.04);
}

/** Four-legged concrete tetrapod at `(x, y, z)`. @param {GeoAcc} g @param {number} x @param {number} y @param {number} z @param {number} r @param {number} rotY @param {number} [hex] */
export function addTetrapod(g, x, y, z, r, rotY, hex = 0x84827a) {
  const c = Math.cos(rotY);
  const s = Math.sin(rotY);
  const dirs = [[1, 1, 1], [1, -1, -1], [-1, 1, -1], [-1, -1, 1]];
  for (const [dx, dy, dz] of dirs) {
    const l = Math.hypot(dx, dy, dz);
    const rx = (dx * c + dz * s) / l;
    const ry = dy / l;
    const rz = (-dx * s + dz * c) / l;
    g.loft([[x, y, z], [x + rx * r, y + ry * r, z + rz * r]], [r * 0.4, r * 0.22], 5, hex, true);
  }
}

/** Tapered pitched airfoil turbine blade lofted along `+Y` from `0` to `len`. @param {GeoAcc} g @param {number} len @param {number} hex */
function addTurbineBlade(g, len, hex) {
  /** @type {V3[]} */
  const spine = [];
  /** @type {number[]} */
  const radii = [];
  const steps = 6;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    spine.push([t * t * 0.35, t * len, -t * 0.55]);
    radii.push(i === 0 ? 0.85 : i === 1 ? 1.15 : 1.15 * (1 - t * 0.78));
  }
  g.loft(spine, radii, 6, hex, true);
}

/** Draws ground pad and painted markings in `g`. @param {GeoAcc} g @param {IslePad} p @param {boolean} coarse */
export function addGroundPad(g, p, coarse) {
  const color = p.kind === 'asphalt' ? 0x484a50
    : p.kind === 'gravel' ? 0x9b9382
      : p.kind === 'concrete' ? 0x9d998e
        : p.kind === 'wood' ? 0x7a5738
          : p.kind === 'water' ? 0x164a62
            : 0x526e3a;
  if (coarse) {
    addFlatQuad(g, p.lx, p.lz, p.w, p.d, p.y, color, 1, p.yaw);
    return;
  }
  const nx = Math.max(1, Math.round(p.w / 24));
  const nz = Math.max(1, Math.round(p.d / 24));
  for (let ix = 0; ix < nx; ix++) {
    for (let iz = 0; iz < nz; iz++) {
      const x = -p.w * 0.5 + ((ix + 0.5) * p.w) / nx;
      const z = -p.d * 0.5 + ((iz + 0.5) * p.d) / nz;
      const pt = rotPt(p.lx, p.lz, p.yaw, x, p.y, z);
      const tone = 0.92 + ((ix * 7 + iz * 13) % 5) * 0.035;
      addFlatQuad(g, pt[0], pt[2], p.w / nx, p.d / nz, p.y, color, tone, p.yaw);
    }
  }
  if (!p.lines || p.lines === 'none') return;
  const lineY = p.y + 0.04;
  if (p.lines === 'bays') {
    for (let z = -p.d * 0.42; z <= p.d * 0.42; z += 14) {
      const q = rotPt(p.lx, p.lz, p.yaw, 0, lineY, z);
      addFlatQuad(g, q[0], q[2], p.w * 0.82, 0.24, lineY, 0xd8d0b8, 1, p.yaw);
    }
  } else if (p.lines === 'safety') {
    for (const sx of [-p.w * 0.46, p.w * 0.46]) {
      const q = rotPt(p.lx, p.lz, p.yaw, sx, lineY, 0);
      addFlatQuad(g, q[0], q[2], 0.35, p.d * 0.96, lineY, 0xe0b22c, 1, p.yaw);
    }
  } else if (p.lines === 'lanes') {
    for (let lane = 0; lane < 5; lane++) {
      const lx = -26 + lane * 4.2;
      const q = rotPt(p.lx, p.lz, p.yaw, lx, lineY, 12);
      addFlatQuad(g, q[0], q[2], 0.22, p.d * 0.65, lineY, lane === 0 || lane === 4 ? 0xe6b830 : 0xe4e2d8, 1, p.yaw);
    }
  } else if (p.lines === 'center') {
    addFlatQuad(g, p.lx, p.lz, 0.25, p.d * 0.92, lineY, 0xdcd6c4, 1, p.yaw);
  }
}

/** Draws concrete seawall segments, coping cap and tetrapods. @param {GeoAcc} g @param {IsleEntry} entry @param {boolean} coarse */
export function addSeawallRuns(g, entry, coarse) {
  const wallHex = 0x8e8a80;
  const capHex = 0xb0aba0;
  for (let i = 0; i < entry.seawall.length; i++) {
    const sw = entry.seawall[i];
    const dx = sw.bx - sw.ax;
    const dz = sw.bz - sw.az;
    const len = Math.hypot(dx, dz);
    if (len < 0.5) continue;
    const mx = (sw.ax + sw.bx) * 0.5;
    const mz = (sw.az + sw.bz) * 0.5;
    const yaw = Math.atan2(dx, dz);
    addBox(g, mx, (sw.y0 + sw.y1) * 0.5, mz, 2.2, sw.y1 - sw.y0, len + 0.6, wallHex, 0.95 + (i % 3) * 0.04, yaw);
    addBox(g, mx, sw.y1 + 0.18, mz, 2.7, 0.36, len + 0.7, capHex, 1.04, yaw);
    if (coarse) continue;
    for (const [tx, ty, tz, rot] of sw.tetrapods) {
      addTetrapod(g, tx, ty, tz, 1.85, rot, 0x7b7972);
    }
  }
}

/** Draws a building with plinth, pilasters, recessed lit windows, awning door and roof gear. @param {GeoAcc} g @param {GeoAcc} glow @param {IsleBuilding} b @param {boolean} coarse */
export function addSmallBuilding(g, glow, b, coarse) {
  const hw = b.w * 0.5;
  const hd = b.d * 0.5;
  addBox(g, b.lx, b.y + 0.22, b.lz, b.w + 0.4, 0.44, b.d + 0.4, 0x6c6860, 0.95, b.yaw);
  addBox(g, b.lx, b.y + 0.44 + (b.h - 0.44) * 0.5, b.lz, b.w, b.h - 0.44, b.d, b.wall, 1, b.yaw);
  const pitched = b.kind === 'sanctuary' || b.kind === 'purify' || b.kind === 'pavilion' || b.kind === 'gatehouse';
  if (pitched) {
    const ridgeY = b.y + b.h + 1.9;
    const eaveY = b.y + b.h - 0.1;
    const ow = hw + 0.85;
    const od = hd + 0.75;
    const p = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ z) => rotPt(b.lx, b.lz, b.yaw, x, y, z);
    g.quad(p(-ow, eaveY, od), p(ow, eaveY, od), p(ow, ridgeY, 0), p(-ow, ridgeY, 0), b.roof, 0.94, 1.08);
    g.quad(p(ow, eaveY, -od), p(-ow, eaveY, -od), p(-ow, ridgeY, 0), p(ow, ridgeY, 0), b.roof, 0.86, 1.0);
    g.tri(p(hw, eaveY, hd), p(hw, eaveY, -hd), p(hw, ridgeY - 0.08, 0), b.wall, 0.92);
    g.tri(p(-hw, eaveY, -hd), p(-hw, eaveY, hd), p(-hw, ridgeY - 0.08, 0), b.wall, 0.88);
    g.loft([p(-ow, ridgeY + 0.08, 0), p(ow, ridgeY + 0.08, 0)], [0.16, 0.16], 5, b.trim, true);
  } else {
    addBox(g, b.lx, b.y + b.h + 0.18, b.lz, b.w + 0.5, 0.36, b.d + 0.5, b.roof, 1, b.yaw);
    addBox(g, b.lx, b.y + b.h + 0.55, b.lz, b.w + 0.3, 0.38, b.d + 0.3, b.trim, 0.95, b.yaw);
    if (!coarse) {
      const ac = rotPt(b.lx, b.lz, b.yaw, hw * 0.45, b.y + b.h + 0.95, -hd * 0.3);
      addBox(g, ac[0], ac[1], ac[2], 1.8, 1.0, 1.3, 0x868e96, 1, b.yaw);
    }
  }
  const winCount = Math.max(2, Math.floor(b.w / 3.8));
  for (const side of [-1, 1]) {
    for (let i = 0; i < winCount; i++) {
      const wx = -hw + ((i + 0.5) * b.w) / winCount;
      const wp = rotPt(b.lx, b.lz, b.yaw, wx, b.y + b.h * 0.55, side * (hd + 0.05));
      addBox(g, wp[0], wp[1], wp[2], 1.85, 1.35, 0.12, b.trim, 0.82, b.yaw);
      const gp = rotPt(b.lx, b.lz, b.yaw, wx, b.y + b.h * 0.55, side * (hd + 0.1));
      addBox(glow, gp[0], gp[1], gp[2], 1.48, 1.02, 0.08, b.lit, 1, b.yaw);
    }
  }
  if (coarse) return;
  for (const sx of [-hw, hw]) {
    for (const sz of [-hd, hd]) {
      const cp = rotPt(b.lx, b.lz, b.yaw, sx, b.y + b.h * 0.5, sz);
      addBox(g, cp[0], cp[1], cp[2], 0.32, b.h, 0.32, b.trim, 0.9, b.yaw);
    }
  }
  const door = rotPt(b.lx, b.lz, b.yaw, 0, b.y + 1.35, hd + 0.12);
  addBox(g, door[0], door[1], door[2], 1.6, 2.5, 0.18, 0x3b4046, 1, b.yaw);
  const awning = rotPt(b.lx, b.lz, b.yaw, 0, b.y + 2.85, hd + 0.85);
  addBox(g, awning[0], awning[1], awning[2], 2.8, 0.18, 1.7, b.trim, 1.02, b.yaw);
  const lamp = rotPt(b.lx, b.lz, b.yaw, 0, b.y + 2.68, hd + 0.55);
  addBox(glow, lamp[0], lamp[1], lamp[2], 0.9, 0.1, 0.25, b.lit, 1, b.yaw);
}

/** Draws a lamp post (road arm, park globe, twin mast, or stone lantern). @param {GeoAcc} g @param {GeoAcc} glow @param {IsleLamp} lp */
export function addIsleLamp(g, glow, lp) {
  if (lp.style === 'lantern') {
    g.lathe(lp.lx, lp.y, lp.lz, [[0.38, 0], [0.36, 0.24], [0.16, 0.36], [0.14, 1.15], [0.34, 1.28], [0.34, 1.4], [0.24, 1.42]], 6, 0x9c968a);
    glow.lathe(lp.lx, lp.y + 1.4, lp.lz, [[0.2, 0], [0.23, 0.2], [0.2, 0.44]], 6, lp.color);
    g.lathe(lp.lx, lp.y + 1.82, lp.lz, [[0.52, 0], [0.46, 0.12], [0.2, 0.32], [0.06, 0.46], [0, 0.54]], 6, 0x8a8478);
    return;
  }
  addCyl(g, lp.lx, lp.y, lp.lz, 0.18, 0.1, lp.h, 6, 0x484f58);
  if (lp.style === 'park') {
    glow.ellipsoid(lp.lx, lp.y + lp.h + 0.25, lp.lz, 0.34, 0.36, 0.34, 8, 5, lp.color);
    return;
  }
  const reach = lp.style === 'mast' ? 1.8 : 1.5;
  const arm = rotPt(lp.lx, lp.lz, lp.yaw, 0, lp.y + lp.h, reach * 0.5);
  addBox(g, arm[0], arm[1], arm[2], 0.18, 0.16, reach, 0x565d68, 1, lp.yaw);
  const head = rotPt(lp.lx, lp.lz, lp.yaw, 0, lp.y + lp.h - 0.12, reach);
  addBox(glow, head[0], head[1], head[2], 0.58, 0.14, 0.72, lp.color, 1, lp.yaw);
}

/** Draws a sculpted pine, palm, or coastal shrub cluster. @param {GeoAcc} g @param {IsleTree} t @param {boolean} coarse */
export function addIsleTree(g, t, coarse) {
  const s = t.s;
  const bend = Math.sin(t.seed * 1.7) * 0.65 * s;
  if (t.kind === 'shrub') {
    g.ellipsoid(t.lx, t.y + 0.75 * s, t.lz, 1.45 * s, 0.9 * s, 1.25 * s, coarse ? 5 : 7, 4, 0x3b5c2f);
    if (!coarse) g.ellipsoid(t.lx + 0.8 * s, t.y + 0.6 * s, t.lz - 0.4 * s, 0.95 * s, 0.68 * s, 0.88 * s, 6, 3, 0x486d36);
    return;
  }
  if (t.kind === 'palm') {
    const h = 8.4 * s;
    const spine = /** @type {V3[]} */ ([
      [t.lx, t.y - 0.2, t.lz],
      [t.lx + bend * 0.4, t.y + h * 0.35, t.lz + bend * 0.2],
      [t.lx + bend * 0.9, t.y + h * 0.72, t.lz + bend * 0.4],
      [t.lx + bend, t.y + h, t.lz + bend * 0.3],
    ]);
    g.loft(spine, [0.34 * s, 0.26 * s, 0.2 * s, 0.14 * s], coarse ? 5 : 7, 0x7a5c3c, true);
    const [tx, ty, tz] = spine[3];
    const fronds = coarse ? 5 : 8;
    for (let i = 0; i < fronds; i++) {
      const a = (i / fronds) * Math.PI * 2 + t.seed * 0.5;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const fx = -sa;
      const fz = ca;
      const p0 = /** @type {V3} */ ([tx, ty + 0.1 * s, tz]);
      const p1 = /** @type {V3} */ ([tx + ca * 1.9 * s + fx * 0.45 * s, ty + 0.85 * s, tz + sa * 1.9 * s + fz * 0.45 * s]);
      const p2 = /** @type {V3} */ ([tx + ca * 1.9 * s - fx * 0.45 * s, ty + 0.85 * s, tz + sa * 1.9 * s - fz * 0.45 * s]);
      const p3 = /** @type {V3} */ ([tx + ca * 3.7 * s, ty - 1.1 * s, tz + sa * 3.7 * s]);
      g.tri(p0, p1, p2, 0x3b7638, 1.05);
      g.tri(p1, p3, p2, 0x2c5c2d, 0.9);
    }
    return;
  }
  const h = 6.8 * s;
  g.loft([[t.lx, t.y - 0.2, t.lz], [t.lx + bend * 0.5, t.y + h * 0.45, t.lz], [t.lx + bend, t.y + h * 0.82, t.lz + bend * 0.3]], [0.36 * s, 0.24 * s, 0.16 * s], coarse ? 5 : 6, 0x5c3e2c, true);
  const pads = coarse ? [[0, h * 0.72, 0, 2.2, 0.9], [bend, h * 0.95, 0, 1.8, 0.85]] : [
    [bend * 0.4 - 1.3 * s, h * 0.58, 0.7 * s, 1.95, 0.72],
    [bend * 0.6 + 1.4 * s, h * 0.68, -0.6 * s, 2.1, 0.78],
    [bend * 0.8, h * 0.85, 0.5 * s, 2.25, 0.82],
    [bend, h * 1.02, -0.2 * s, 1.6, 0.72],
  ];
  for (const [ox, oy, oz, r, ry] of pads) {
    g.ellipsoid(t.lx + ox, t.y + oy, t.lz + oz, r * s, ry * s, r * 0.88 * s, coarse ? 5 : 7, 3, 0x294c2c);
  }
}

/** Creates a canvas texture for an island's works-yard name sign (null in Node). @param {IsleSign} sign */
function makeSignTexture(sign) {
  if (typeof document === 'undefined') return null;
  const c = makeCanvas(512, 160);
  const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d'));
  const bg = sign.style === 'shrine' ? '#2c1814' : sign.style === 'park' ? '#162848' : '#182430';
  const accent = sign.style === 'shrine' ? '#c82e24' : sign.style === 'park' ? '#ff5aa8' : sign.style === 'port' ? '#26a8d8' : '#e6a828';
  g.fillStyle = bg;
  g.fillRect(0, 0, 512, 160);
  g.fillStyle = accent;
  g.fillRect(0, 0, 512, 12);
  g.fillRect(0, 148, 512, 12);
  g.fillStyle = '#f6f4ec';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = `bold 36px ${FONT.display}`;
  g.fillText(sign.title, 256, 62, 470);
  g.fillStyle = '#ffd88a';
  g.font = `bold 38px ${FONT.jp}`;
  g.fillText(sign.jp, 256, 114, 440);
  return canvasTexture(c, { smooth: true });
}

/** Draws the works-yard sign frame and header lamp. @param {GeoAcc} g @param {GeoAcc} glow @param {IsleSign} sign */
function addSignFrame(g, glow, sign) {
  const frameHex = sign.style === 'shrine' ? 0x7a241c : 0x3b4450;
  for (const sx of [-3.4, 3.4]) {
    const p = rotPt(sign.lx, sign.lz, sign.yaw, sx, sign.y, 0);
    addCyl(g, p[0], p[1] - 0.3, p[2], 0.18, 0.14, 5.1, 6, frameHex);
  }
  const board = rotPt(sign.lx, sign.lz, sign.yaw, 0, sign.y + 3.65, 0);
  addBox(g, board[0], board[1], board[2], 8.2, 2.55, 0.36, frameHex, 1, sign.yaw);
  const hood = rotPt(sign.lx, sign.lz, sign.yaw, 0, sign.y + 5.05, 0.45);
  addBox(g, hood[0], hood[1], hood[2], 7.4, 0.14, 0.72, 0x2a2e34, 1, sign.yaw);
  const bar = rotPt(sign.lx, sign.lz, sign.yaw, 0, sign.y + 4.92, 0.55);
  addBox(glow, bar[0], bar[1], bar[2], 6.4, 0.08, 0.18, 0xffe4a8, 1, sign.yaw);
}

/** Draws shared island ground pads, seawall, lamps, buildings, trees and works-yard sign frame. @param {IsleBuildCtx} ctx */
function addIsleBase(ctx) {
  const { g, glow, farG, farGlow, entry } = ctx;
  for (const p of entry.pads) { addGroundPad(g, p, false); addGroundPad(farG, p, true); }
  addSeawallRuns(g, entry, false);
  addSeawallRuns(farG, entry, true);
  for (const b of entry.buildings) { addSmallBuilding(g, glow, b, false); addSmallBuilding(farG, farGlow, b, true); }
  for (const lp of entry.lamps) addIsleLamp(g, glow, lp);
  for (const t of entry.trees) { addIsleTree(g, t, false); addIsleTree(farG, t, true); }
  addSignFrame(g, glow, entry.sign);
}

/** What every wall, hull and slab of the islands is made of: worn, spotted, with seams. @returns {THREE.Texture | null} */
function grainTexture() {
  if (typeof document === 'undefined') return null;
  const c = noiseCanvas('isle-grain', 64, '#e6e6e4', [[255, 255, 255], [196, 194, 190], [212, 208, 200], [172, 170, 166]], 0.42, 77);
  const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d'));
  g.fillStyle = 'rgba(60, 58, 54, 0.17)';
  g.fillRect(0, 0, 64, 1);
  g.fillRect(0, 0, 1, 32);
  g.fillRect(32, 32, 1, 32);
  g.fillRect(0, 32, 64, 1);
  g.fillStyle = 'rgba(70, 60, 50, 0.1)';
  for (const [x, w, h] of [[7, 3, 22], [21, 2, 14], [40, 4, 26], [55, 2, 18]]) g.fillRect(x, 1, w, h);
  return canvasTexture(c, { repeat: true });
}

/** Lays that on from the side a face looks to, one tile per 4 m. @param {THREE.BufferGeometry} geo */
function planarUv(geo) {
  const [p, n] = [geo.getAttribute('position'), geo.getAttribute('normal')];
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const [nx, ny, nz] = [Math.abs(n.getX(i)), Math.abs(n.getY(i)), Math.abs(n.getZ(i))];
    uv[i * 2] = (ny > nx && ny > nz ? p.getX(i) : nx > nz ? p.getZ(i) : p.getX(i)) / 4;
    uv[i * 2 + 1] = (ny > nx && ny > nz ? p.getZ(i) : p.getY(i)) / 4;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

/** Turns a local `GeoAcc` into a moving `THREE.Mesh` mounted at `(lx, ly, lz)`. @param {IsleBuildCtx} ctx @param {GeoAcc} acc @param {number} lx @param {number} ly @param {number} lz @param {boolean} [emissive] */
export function makeMoverMesh(ctx, acc, lx, ly, lz, emissive = false) {
  const geo = acc.build(new THREE.Matrix4(), false);
  const mat = emissive
    ? psxBasic({ vertexColors: true, lit: true, side: THREE.DoubleSide })
    : psxLambert({ vertexColors: true, side: THREE.DoubleSide });
  ctx.ownedGeos?.push(geo);
  ctx.ownedMats?.push(mat);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(lx, ly, lz);
  return mesh;
}

/**
 * Island 1: MISAKI WIND FARM. Six 62 m white turbines with slowly turning blades and red top lamps,
 * control house with lattice antennas, fenced transformer yard, cable drums, pier with service boat.
 * @param {IsleBuildCtx} ctx
 */
function buildWindFarm(ctx) {
  const { g, glow, farG, farGlow, entry, movers } = ctx;
  const { turbines, transformerYard: xf, drums, pier } = entry.props;
  const WHITE = 0xebedf0;
  const WHITE_DARK = 0xc6cbd2;
  const STEEL = 0x454e58;
  const STEEL_DARK = 0x2c333b;
  const RED = 0xd82820;
  const CONC = 0x908c82;
  const WOOD = 0x966e42;
  const BLACK = 0x22262c;
  const CERAMIC = 0x5c7280;
  const AMBER = 0xffa824;

  const bladeAcc = new GeoAcc();
  addTurbineBlade(bladeAcc, turbines[0]?.rotorR ?? 22, WHITE);
  const coneAcc = new GeoAcc();
  coneAcc.lathe(0, 0, 0, [[0, -0.4], [1.45, -0.2], [1.48, 0.75], [1.05, 1.55], [0.42, 2.1], [0, 2.35]], 10, WHITE);

  for (const tb of turbines) {
    const { lx, lz, h, rotorR, speed, phase, yaw } = tb;
    g.extrudeLoop(roundedLoop(lx - 5.4, lx + 5.4, lz - 5.4, lz + 5.4, 2.1, 2), -0.6, 0.78, CONC, true, false);
    addCyl(g, lx, 0.78, lz, 3.05, 2.8, 0.35, 10, 0x76736c);
    addCyl(g, lx, 1.13, lz, 2.55, 2.35, 0.55, 10, STEEL);
    for (let bi = 0; bi < 8; bi++) {
      const a = (bi / 8) * Math.PI * 2;
      addCyl(g, lx + Math.cos(a) * 2.7, 1.05, lz + Math.sin(a) * 2.7, 0.11, 0.11, 0.25, 4, STEEL_DARK);
    }
    addCyl(g, lx, 1.68, lz, 2.25, 1.15, h - 1.68, 12, WHITE);
    addCyl(g, lx, 1.68, lz, 2.28, 2.22, 3.4, 12, WHITE_DARK, false, false);
    for (const fy of [16, 32, 48]) {
      const t = (fy - 1.68) / (h - 1.68);
      const r = 2.25 + (1.15 - 2.25) * t;
      addCyl(g, lx, fy, lz, r + 0.08, r + 0.08, 0.28, 12, STEEL, false, false);
    }
    addCyl(g, lx, h - 10.2, lz, 1.38, 1.3, 2.8, 12, RED, false, false);
    addCyl(g, lx, h - 5.6, lz, 1.48, 1.48, 0.22, 10, STEEL);
    const door = rotPt(lx, lz, yaw, 0, 2.45, 2.18);
    addBox(g, door[0], door[1], door[2], 1.18, 2.25, 0.28, STEEL, 1, yaw);
    const stair = rotPt(lx, lz, yaw, 0, 1.35, 2.85);
    addBox(g, stair[0], stair[1], stair[2], 1.5, 0.55, 1.15, CONC, 0.92, yaw);
    const lad0 = rotPt(lx, lz, yaw, 0.72, 1.7, 2.28);
    const lad1 = rotPt(lx, lz, yaw, 0.72, h - 5.4, 1.32);
    g.loft([lad0, lad1], [0.06, 0.06], 4, STEEL_DARK, false);
    addCyl(g, lx, h - 0.5, lz, 1.25, 1.38, 1.65, 10, STEEL, true, true);
    const nac = rotPt(lx, lz, yaw, 0, h + 1.5, -0.8);
    addBox(g, nac[0], nac[1], nac[2], 3.45, 3.15, 7.6, WHITE, 1, yaw);
    for (const sx of [-1.74, 1.74]) {
      const vent = rotPt(lx, lz, yaw, sx, h + 1.65, -2.5);
      addBox(g, vent[0], vent[1], vent[2], 0.12, 1.4, 2.2, STEEL_DARK, 1, yaw);
    }
    const hatch = rotPt(lx, lz, yaw, 0, h + 3.18, -0.4);
    addBox(g, hatch[0], hatch[1], hatch[2], 1.8, 0.3, 2.4, WHITE_DARK, 0.95, yaw);
    const tail = rotPt(lx, lz, yaw, 0, h + 1.75, -5.05);
    addBox(g, tail[0], tail[1], tail[2], 2.95, 2.25, 1.85, WHITE_DARK, 0.94, yaw);
    const anemo = rotPt(lx, lz, yaw, -0.9, h + 3.2, -3.5);
    addCyl(g, anemo[0], anemo[1], anemo[2], 0.07, 0.04, 1.9, 5, STEEL);
    g.loft([rotPt(lx, lz, yaw, -1.4, h + 4.9, -3.5), rotPt(lx, lz, yaw, -0.4, h + 4.9, -3.5)], [0.04, 0.04], 4, STEEL_DARK, true);
    const fin = rotPt(lx, lz, yaw, 0.45, h + 3.2, -3.2);
    addCyl(g, fin[0], fin[1], fin[2], 0.14, 0.08, 1.6, 6, STEEL);
    addBox(glow, fin[0], fin[1] + 1.75, fin[2], 0.55, 0.55, 0.55, RED, 1, yaw);
    const topBeacon = rotPt(lx, lz, yaw, 0, h + 3.7, -2.1);
    glow.ellipsoid(topBeacon[0], topBeacon[1], topBeacon[2], 0.42, 0.42, 0.42, 6, 4, 0xff2818);

    addCyl(farG, lx, 0, lz, 2.35, 1.1, h, 6, WHITE);
    addBox(farG, nac[0], nac[1], nac[2], 3.45, 3.0, 7.2, WHITE, 1, yaw);
    for (let bi = 0; bi < 3; bi++) {
      const a = phase + (bi * Math.PI * 2) / 3;
      const b0 = rotPt(lx, lz, yaw, 0, h + 1.5, 3.2);
      const b1 = rotPt(lx, lz, yaw, Math.cos(a) * rotorR, h + 1.5 + Math.sin(a) * rotorR, 3.2);
      farG.loft([b0, b1], [0.95, 0.35], 4, WHITE, true);
    }
    farGlow.ellipsoid(topBeacon[0], topBeacon[1], topBeacon[2], 0.55, 0.55, 0.55, 4, 3, 0xff2818);

    const hub = new THREE.Group();
    const hubPos = rotPt(lx, lz, yaw, 0, h + 1.5, 3.2);
    hub.position.set(hubPos[0], hubPos[1], hubPos[2]);
    hub.rotation.y = yaw;
    const cone = makeMoverMesh(ctx, coneAcc, 0, 0, 0, false);
    cone.rotation.x = Math.PI / 2;
    hub.add(cone);
    for (let bi = 0; bi < 3; bi++) {
      const bMesh = makeMoverMesh(ctx, bladeAcc, 0, 0, 0, false);
      bMesh.rotation.z = (bi * Math.PI * 2) / 3;
      hub.add(bMesh);
    }
    movers.push({ obj: hub, update: (t) => { hub.rotation.z = phase + t * speed; } });
  }

  const ctrl = entry.buildings.find((b) => b.kind === 'control') || entry.buildings[0];
  if (ctrl) {
    const mx = ctrl.lx + 2.0;
    const mz = ctrl.lz + 4.2;
    const baseY = ctrl.h + 0.5;
    for (const dx of [-0.95, 0.95]) for (const dz of [-0.95, 0.95]) {
      g.loft([[mx + dx, baseY, mz + dz], [mx + dx * 0.25, baseY + 15.0, mz + dz * 0.25]], [0.14, 0.08], 5, STEEL, true);
    }
    for (let lv = 0; lv < 5; lv++) {
      const y0 = baseY + lv * 2.9;
      const y1 = y0 + 2.9;
      const r0 = 0.95 * (1 - (lv / 5) * 0.72);
      const r1 = 0.95 * (1 - ((lv + 1) / 5) * 0.72);
      g.loft([[mx - r0, y0, mz - r0], [mx + r1, y1, mz - r1]], [0.06, 0.06], 4, STEEL, false);
      g.loft([[mx + r0, y0, mz + r0], [mx - r1, y1, mz + r1]], [0.06, 0.06], 4, STEEL, false);
      g.loft([[mx - r0, y0, mz + r0], [mx + r0, y0, mz + r0]], [0.06, 0.06], 4, STEEL, false);
      g.loft([[mx - r0, y0, mz - r0], [mx + r0, y0, mz - r0]], [0.06, 0.06], 4, STEEL, false);
    }
    addBox(g, mx, baseY + 8.8, mz, 1.5, 0.16, 1.5, STEEL_DARK, 1, 0);
    g.lathe(mx + 0.75, baseY + 9.4, mz, [[0.1, 0], [0.85, 0.35], [1.08, 0.42], [0.2, 0.5]], 10, WHITE);
    for (const [ox, oz, ah] of [[-0.85, 0, 5.4], [0.45, -0.7, 4.6], [0.1, 0.85, 4.0], [-0.4, -0.6, 3.4]]) {
      addCyl(g, mx + ox, baseY + 11.4, mz + oz, 0.06, 0.03, ah, 5, WHITE_DARK);
    }
    glow.ellipsoid(mx, baseY + 15.5, mz, 0.32, 0.32, 0.32, 6, 4, 0xff2818);
    addCyl(farG, mx, baseY, mz, 0.85, 0.16, 15.4, 4, STEEL);
  }

  addFlatQuad(g, xf.lx, xf.lz, xf.w, xf.d, 0.09, 0x868176, 1, 0);
  addFlatQuad(farG, xf.lx, xf.lz, xf.w, xf.d, 0.09, 0x7a766c, 1, 0);
  for (const sx of [-6.5, 0, 6.5]) {
    const tx = xf.lx + sx;
    addBox(g, tx, 0.18, xf.lz, 5.4, 0.36, 6.4, CONC, 0.9, 0);
    addBox(g, tx, 2.15, xf.lz, 4.4, 3.6, 5.4, 0x5c6468, 1, 0);
    addCyl(g, tx - 0.8, 4.15, xf.lz - 1.8, 0.52, 0.52, 2.2, 8, STEEL);
    for (let f = -1.6; f <= 1.61; f += 0.8) {
      addBox(g, tx + 2.42, 2.0, xf.lz + f, 0.52, 2.6, 0.18, 0x3b4448, 1, 0);
      addBox(g, tx - 2.42, 2.0, xf.lz + f, 0.52, 2.6, 0.18, 0x3b4448, 1, 0);
    }
    for (const bx of [-1.2, 0, 1.2]) {
      addCyl(g, tx + bx, 3.95, xf.lz - 1.2, 0.24, 0.12, 1.65, 6, CERAMIC);
      addCyl(g, tx + bx, 3.95, xf.lz + 1.2, 0.24, 0.12, 1.65, 6, CERAMIC);
    }
    g.loft([[tx - 1.2, 5.5, xf.lz], [tx + 1.2, 5.5, xf.lz]], [0.06, 0.06], 4, STEEL, false);
    addBox(farG, tx, 2.0, xf.lz, 4.4, 3.5, 5.2, 0x5c6468, 1, 0);
  }
  for (const gx of [xf.lx - 8.5, xf.lx + 8.5]) {
    addCyl(g, gx, 0, xf.lz - 5.5, 0.24, 0.2, 8.2, 6, STEEL);
    addCyl(g, gx, 0, xf.lz + 5.5, 0.24, 0.2, 8.2, 6, STEEL);
  }
  for (const gz of [xf.lz - 5.5, xf.lz + 5.5]) {
    g.loft([[xf.lx - 8.6, 8.0, gz], [xf.lx + 8.6, 8.0, gz]], [0.16, 0.16], 5, STEEL, true);
  }
  const fx0 = xf.lx - xf.w * 0.5;
  const fx1 = xf.lx + xf.w * 0.5;
  const fz0 = xf.lz - xf.d * 0.5;
  const fz1 = xf.lz + xf.d * 0.5;
  for (let x = fx0; x <= fx1 + 0.01; x += 4) {
    for (const z of [fz0, fz1]) {
      if (z === fz1 && Math.abs(x - xf.lx) < 3.5) continue;
      addCyl(g, x, 0, z, 0.08, 0.08, 2.75, 5, STEEL);
    }
  }
  for (let z = fz0 + 4; z < fz1; z += 4) {
    for (const x of [fx0, fx1]) addCyl(g, x, 0, z, 0.08, 0.08, 2.75, 5, STEEL);
  }
  for (const ry of [0.9, 1.8, 2.65]) {
    g.loft([[fx0, ry, fz0], [fx1, ry, fz0]], [0.05, 0.05], 4, WHITE_DARK, false);
    g.loft([[fx0, ry, fz1], [fx0 + 7.5, ry, fz1]], [0.05, 0.05], 4, WHITE_DARK, false);
    g.loft([[fx1 - 7.5, ry, fz1], [fx1, ry, fz1]], [0.05, 0.05], 4, WHITE_DARK, false);
    g.loft([[fx0, ry, fz0], [fx0, ry, fz1]], [0.05, 0.05], 4, WHITE_DARK, false);
    g.loft([[fx1, ry, fz0], [fx1, ry, fz1]], [0.05, 0.05], 4, WHITE_DARK, false);
  }
  addBox(g, xf.lx - 5.2, 1.35, fz1 + 0.3, 3.0, 2.3, 0.14, STEEL_DARK, 1, 0);
  addBox(g, xf.lx + 5.2, 1.35, fz1 + 0.3, 3.0, 2.3, 0.14, STEEL_DARK, 1, 0);
  addBox(g, xf.lx + 9.2, 1.0, fz1 - 1.8, 1.4, 2.0, 0.8, 0xd8a828, 1, 0);
  for (const gz of [fz0, fz1]) glow.ellipsoid(fx1, 3.1, gz, 0.28, 0.28, 0.28, 6, 4, AMBER);

  for (let i = 0; i < drums.length; i++) {
    const [dx, dz, yaw] = drums[i];
    const a = (/** @type {number} */ ox) => rotPt(dx, dz, yaw, ox, 1.18, 0);
    g.loft([a(-0.88), a(-0.62)], [1.14, 1.14], 12, WOOD, true);
    g.loft([a(-0.62), a(0.62)], [0.9, 0.9], 12, BLACK, true);
    g.loft([a(0.62), a(0.88)], [1.14, 1.14], 12, WOOD, true);
    g.loft([a(-1.02), a(1.02)], [0.16, 0.16], 6, STEEL, true);
    addBox(g, dx, 0.16, dz, 1.5, 0.32, 1.75, WOOD, 0.84, yaw);
    for (const sx of [-0.95, 0.95]) {
      const p0 = rotPt(dx, dz, yaw, sx, 0, -0.75);
      const p1 = rotPt(dx, dz, yaw, sx, 0, 0.75);
      const top = rotPt(dx, dz, yaw, sx, 1.25, 0);
      g.loft([p0, top], [0.08, 0.08], 4, STEEL_DARK, true);
      g.loft([p1, top], [0.08, 0.08], 4, STEEL_DARK, true);
    }
    if (i % 2 === 0) addCyl(g, dx, 0, dz + 2.3, 0.95, 0.92, 0.72, 10, BLACK);
    addBox(farG, dx, 1.0, dz, 1.6, 1.8, 1.8, WOOD, 1, yaw);
  }

  const pLen = pier.endX - pier.shoreX;
  const pMidX = (pier.shoreX + pier.endX) * 0.5;
  addBox(g, pMidX, pier.deckY - 0.35, pier.lz, pLen, 0.7, pier.w, CONC, 1, 0);
  addBox(farG, pMidX, pier.deckY - 0.35, pier.lz, pLen, 0.7, pier.w, CONC, 1, 0);
  for (const sz of [-pier.w * 0.48, pier.w * 0.48]) {
    addBox(g, pMidX, pier.deckY + 0.15, pier.lz + sz, pLen, 0.3, 0.28, 0xd8a828, 0.96, 0);
    g.loft([[pier.shoreX, pier.deckY + 1.05, pier.lz + sz], [pier.endX, pier.deckY + 1.05, pier.lz + sz]], [0.06, 0.06], 4, 0xd8a828, false);
  }
  for (let px = pier.shoreX + 4; px <= pier.endX - 1; px += 9) {
    for (const sz of [-pier.w * 0.38, pier.w * 0.38]) {
      addCyl(g, px, pier.deckY - 7.5, pier.lz + sz, 0.42, 0.38, 7.3, 8, 0x6c6860);
      addCyl(g, px, pier.deckY, pier.lz + sz * 1.18, 0.18, 0.16, 0.65, 6, STEEL);
    }
    g.loft([[px, pier.deckY - 4.2, pier.lz - pier.w * 0.38], [px, pier.deckY - 0.7, pier.lz + pier.w * 0.38]], [0.1, 0.1], 4, STEEL_DARK, false);
    g.loft([[px, pier.deckY - 4.2, pier.lz + pier.w * 0.38], [px, pier.deckY - 0.7, pier.lz - pier.w * 0.38]], [0.1, 0.1], 4, STEEL_DARK, false);
    for (const sz of [-pier.w * 0.48, pier.w * 0.48]) {
      addCyl(g, px, pier.deckY + 0.25, pier.lz + sz, 0.05, 0.05, 0.85, 4, 0xd8a828);
    }
  }
  g.quad([pier.shoreX - 8, 0.08, pier.lz + 2.1], [pier.shoreX + 2, pier.deckY + 0.05, pier.lz + 2.1], [pier.shoreX + 2, pier.deckY + 0.05, pier.lz - 2.1], [pier.shoreX - 8, 0.08, pier.lz - 2.1], STEEL_DARK, 0.96);
  addBox(g, pier.shoreX + 5.0, pier.deckY + 0.85, pier.lz - pier.w * 0.32, 1.1, 1.6, 0.9, WHITE_DARK, 1, 0);
  addCyl(g, pier.endX - 0.9, pier.deckY, pier.lz - pier.w * 0.35, 0.12, 0.08, 3.2, 6, STEEL);
  glow.ellipsoid(pier.endX - 0.9, pier.deckY + 3.45, pier.lz - pier.w * 0.35, 0.34, 0.34, 0.34, 6, 4, 0xff2c1c);
}

/**
 * Island 2: GYOKO FISH MARKET. Open 70 x 24 m hall on steel trusses, tubs of fish under white lamps,
 * stacked crates, nets on racks, ice tower, quay for five boats, gulls on the roof.
 * @param {IsleBuildCtx} ctx
 */
function buildFishMarket(ctx) {
  const { g, glow, farG, farGlow, entry } = ctx;
  const { hall, iceTower, crateStacks, netRacks, quay } = entry.props;
  const STEEL = 0x3b444e;
  const STEEL_DARK = 0x262c34;
  const ROOF = 0x48627a;
  const ROOF_HI = 0x6e8496;
  const CONC = 0x9c988e;
  const WHITE = 0xe8edf0;
  const BLUE = 0x266aa6;
  const ORANGE = 0xe06824;
  const YELLOW = 0xdcb428;
  const WOOD = 0x8e6b40;
  const ICE = 0xc8ecff;
  const NET = 0x24483c;
  const SILVER = 0x9ab0c4;

  const hx = hall.lx;
  const hz = hall.lz;
  const hw = hall.w * 0.5;
  const hl = hall.len * 0.5;
  addBox(g, hx, 0.22, hz, hall.w + 1.6, 0.44, hall.len + 1.6, CONC, 0.96, 0);
  addBox(farG, hx, 0.22, hz, hall.w + 1.2, 0.44, hall.len + 1.2, CONC, 1, 0);
  for (const sx of [-1, 1]) {
    addBox(g, hx + sx * (hw + 0.65), 0.32, hz, 0.36, 0.24, hall.len + 1.2, YELLOW, 0.95, 0);
    for (let z = hz - hl; z <= hz + hl; z += 17.5) {
      addCyl(g, hx + sx * (hw + 1.15), 0, z, 0.22, 0.2, 1.05, 6, YELLOW);
    }
  }
  const bays = 8;
  for (let i = 0; i <= bays; i++) {
    const z = hz - hl + (i * hall.len) / bays;
    for (const sx of [-1, 1]) {
      const cx = hx + sx * (hw - 0.6);
      addBox(g, cx, 0.72, z, 1.05, 0.62, 1.05, 0x76746e, 1, 0);
      addBox(g, cx, 0.44 + hall.eave * 0.5, z, 0.48, hall.eave, 0.48, STEEL, 1, 0);
      addBox(g, cx + sx * 0.24, 0.44 + hall.eave * 0.5, z, 0.14, hall.eave, 0.62, STEEL_DARK, 1, 0);
      g.loft([[cx, hall.eave - 1.7, z], [cx - sx * 1.9, hall.eave - 0.15, z]], [0.1, 0.1], 4, STEEL, false);
      addBox(farG, cx, hall.eave * 0.5, z, 0.6, hall.eave, 0.6, STEEL, 1, 0);
    }
    const yB = hall.eave - 0.1;
    const yT = hall.ridge - 0.15;
    g.loft([[hx - hw + 0.6, yB, z], [hx + hw - 0.6, yB, z]], [0.16, 0.16], 5, STEEL, false);
    g.loft([[hx - hw - 0.8, yB - 0.2, z], [hx, yT, z], [hx + hw + 0.8, yB - 0.2, z]], [0.18, 0.2, 0.18], 5, STEEL, false);
    for (let k = -3; k <= 3; k++) {
      const px = hx + (k * (hw - 1.2)) / 3.5;
      const topY = yB + (yT - yB) * (1 - Math.abs(k) / 3.8);
      g.loft([[px, yB, z], [px, topY, z]], [0.09, 0.09], 4, STEEL, false);
      if (k < 3) {
        const nx = hx + ((k + 1) * (hw - 1.2)) / 3.5;
        const nTop = yB + (yT - yB) * (1 - Math.abs(k + 1) / 3.8);
        g.loft([[px, yB, z], [nx, nTop, z]], [0.07, 0.07], 4, STEEL, false);
      }
    }
  }
  for (const sx of [-1, 1]) {
    const xOut = hx + sx * (hw + 1.45);
    const xIn = hx + sx * 1.6;
    const yOut = hall.eave - 0.35;
    const yIn = hall.ridge;
    if (sx > 0) {
      g.quad([xOut, yOut, hz - hl - 1.0], [xIn, yIn, hz - hl - 1.0], [xIn, yIn, hz + hl + 1.0], [xOut, yOut, hz + hl + 1.0], ROOF, 0.92, 1.06);
      g.quad([xIn, yIn - 0.18, hz - hl - 1.0], [xOut, yOut - 0.18, hz - hl - 1.0], [xOut, yOut - 0.18, hz + hl + 1.0], [xIn, yIn - 0.18, hz + hl + 1.0], STEEL, 0.72, 0.8);
      farG.quad([xOut, yOut, hz - hl - 1.0], [xIn, yIn, hz - hl - 1.0], [xIn, yIn, hz + hl + 1.0], [xOut, yOut, hz + hl + 1.0], ROOF, 1);
    } else {
      g.quad([xOut, yOut, hz + hl + 1.0], [xIn, yIn, hz + hl + 1.0], [xIn, yIn, hz - hl - 1.0], [xOut, yOut, hz - hl - 1.0], ROOF_HI, 0.92, 1.06);
      g.quad([xIn, yIn - 0.18, hz + hl + 1.0], [xOut, yOut - 0.18, hz + hl + 1.0], [xOut, yOut - 0.18, hz - hl - 1.0], [xIn, yIn - 0.18, hz - hl - 1.0], STEEL, 0.72, 0.8);
      farG.quad([xOut, yOut, hz + hl + 1.0], [xIn, yIn, hz + hl + 1.0], [xIn, yIn, hz - hl - 1.0], [xOut, yOut, hz - hl - 1.0], ROOF_HI, 1);
    }
    for (const f of [0.28, 0.62]) {
      const px = xOut + (xIn - xOut) * f;
      const py = yOut + (yIn - yOut) * f - 0.14;
      g.loft([[px, py, hz - hl - 0.4], [px, py, hz + hl + 0.4]], [0.09, 0.09], 4, STEEL_DARK, false);
    }
    g.loft([[xOut, yOut - 0.1, hz - hl - 1.0], [xOut, yOut - 0.1, hz + hl + 1.0]], [0.16, 0.16], 5, STEEL, true);
    for (const dz of [-hl + 1.0, hl - 1.0]) {
      addCyl(g, hx + sx * (hw + 0.25), 0.44, hz + dz, 0.11, 0.11, hall.eave - 0.65, 5, STEEL);
    }
  }
  addBox(g, hx, hall.ridge + 0.55, hz, 3.2, 0.95, hall.len + 1.0, ROOF_HI, 1.04, 0);
  addBox(glow, hx, hall.ridge + 0.16, hz, 2.8, 0.25, hall.len - 2.0, 0xd8f0ff, 1, 0);
  addBox(farG, hx, hall.ridge + 0.45, hz, 3.2, 0.85, hall.len + 1.0, ROOF_HI, 1, 0);

  for (let i = 0; i < 6; i++) {
    const z = hz - 26 + i * 10.4;
    for (const sx of [-5.2, 5.2]) {
      g.loft([[hx + sx, hall.eave - 0.2, z], [hx + sx, hall.eave - 1.25, z]], [0.05, 0.05], 4, STEEL, false);
      addBox(g, hx + sx, hall.eave - 1.25, z, 2.4, 0.16, 0.65, WHITE, 1, 0);
      addBox(glow, hx + sx, hall.eave - 1.38, z, 2.2, 0.1, 0.48, 0xf2faff, 1, 0);
    }
    if (i % 2 === 0) addBox(farGlow, hx, hall.eave - 1.3, z, 6.0, 0.25, 0.8, 0xf2faff, 1, 0);
  }

  for (let row = 0; row < 2; row++) {
    const tx = hx + (row === 0 ? -5.0 : 5.0);
    for (let k = 0; k < 7; k++) {
      const tz = hz - 27 + k * 9;
      if (k % 2 === 0) {
        g.lathe(tx, 0.44, tz, [[1.15, 0], [1.28, 0.78], [1.36, 0.88], [1.2, 0.88], [1.08, 0.68], [0, 0.68]], 8, k % 4 === 0 ? BLUE : 0x5c7c92);
        g.ellipsoid(tx, 1.15, tz, 1.02, 0.18, 1.02, 8, 3, ICE);
        for (let f = 0; f < 3; f++) {
          const fa = f * 2.1 + k;
          g.ellipsoid(tx + Math.cos(fa) * 0.42, 1.32, tz + Math.sin(fa) * 0.42, 0.42, 0.11, 0.14, 6, 3, SILVER);
        }
      } else {
        addBox(g, tx, 0.84, tz, 2.3, 0.8, 1.5, k % 3 === 0 ? ORANGE : BLUE, 1, 0);
        addBox(g, tx, 1.25, tz, 2.05, 0.14, 1.25, ICE, 1, 0);
        for (const fx of [-0.55, 0, 0.55]) {
          g.ellipsoid(tx + fx, 1.36, tz, 0.16, 0.11, 0.48, 6, 3, SILVER);
        }
      }
    }
  }
  addBox(g, hx, 0.95, hz - hl + 4.5, 2.4, 1.05, 1.3, WOOD, 0.9, 0);
  addBox(g, hx, 1.78, hz - hl + 4.1, 2.8, 1.55, 0.14, 0x203228, 1, 0);
  for (const jz of [hz - 14, hz + 12]) {
    addBox(g, hx + 0.4, 0.56, jz, 0.72, 0.14, 1.55, YELLOW, 1, 0.18);
    g.loft([[hx + 0.4, 0.62, jz + 0.75], [hx + 0.4, 1.55, jz + 0.95]], [0.06, 0.06], 4, STEEL_DARK, true);
  }

  for (let i = 0; i < crateStacks.length; i++) {
    const [cx, cz, yaw] = crateStacks[i];
    addBox(g, cx, 0.08, cz, 2.5, 0.16, 1.9, WOOD, 0.9, yaw);
    const cols = [BLUE, ORANGE, YELLOW, WOOD];
    for (let lv = 0; lv < 2 + (i % 2); lv++) {
      const y = 0.44 + lv * 0.58;
      for (const ox of [-0.62, 0.62]) {
        const p = rotPt(cx, cz, yaw, ox, y, (lv % 2) * 0.06);
        addBox(g, p[0], p[1], p[2], 1.12, 0.54, 1.56, cols[(i + lv + (ox > 0 ? 1 : 0)) % cols.length], 0.96, yaw);
        addBox(g, p[0], p[1] + 0.28, p[2], 1.14, 0.05, 0.12, WHITE, 0.9, yaw);
      }
    }
    addBox(farG, cx, 0.8, cz, 2.3, 1.5, 1.7, cols[i % cols.length], 1, yaw);
  }

  for (const [nx, nz, yaw] of netRacks) {
    for (const sx of [-2.7, 2.7]) {
      g.loft([[nx + sx, 0, nz - 0.65], [nx + sx, 2.55, nz]], [0.1, 0.09], 5, WOOD, true);
      g.loft([[nx + sx, 0, nz + 0.65], [nx + sx, 2.55, nz]], [0.1, 0.09], 5, WOOD, true);
      g.loft([[nx + sx, 1.0, nz - 0.38], [nx + sx, 1.0, nz + 0.38]], [0.07, 0.07], 4, WOOD, false);
    }
    g.loft([[nx - 2.9, 2.55, nz], [nx + 2.9, 2.55, nz]], [0.1, 0.1], 5, WOOD, true);
    for (let k = -2; k <= 2; k++) {
      const px = nx + k * 1.0;
      addBox(g, px, 1.48 - Math.abs(k) * 0.06, nz, 0.92, 1.95 - (k % 2) * 0.2, 0.24, NET, 0.9 + (k % 2) * 0.1, yaw);
      g.ellipsoid(px, 2.48, nz, 0.14, 0.1, 0.14, 6, 3, ORANGE);
    }
    g.lathe(nx + 3.4, 0, nz, [[0.52, 0], [0.48, 0.28], [0.22, 0.34], [0, 0.34]], 7, 0xd4c8a6);
    addBox(farG, nx, 1.3, nz, 5.2, 2.2, 0.4, NET, 1, yaw);
  }

  const ix = iceTower.lx;
  const iz = iceTower.lz;
  const ir = iceTower.r;
  for (let k = 0; k < 4; k++) {
    const a = k * (Math.PI / 2) + Math.PI / 4;
    const b = ((k + 1) % 4) * (Math.PI / 2) + Math.PI / 4;
    const ax = ix + Math.cos(a) * (ir - 0.6);
    const az = iz + Math.sin(a) * (ir - 0.6);
    const bx = ix + Math.cos(b) * (ir - 0.6);
    const bz = iz + Math.sin(b) * (ir - 0.6);
    addCyl(g, ax, 0, az, 0.38, 0.32, 4.8, 6, STEEL);
    g.loft([[ax, 0.5, az], [bx, 4.2, bz]], [0.09, 0.09], 4, STEEL_DARK, false);
    g.loft([[bx, 0.5, bz], [ax, 4.2, az]], [0.09, 0.09], 4, STEEL_DARK, false);
  }
  addBox(g, ix, 4.5, iz, ir * 1.95, 0.5, ir * 1.95, STEEL, 1, 0);
  addCyl(g, ix, 4.75, iz, ir, ir * 0.96, 9.6, 12, WHITE);
  addCyl(g, ix, 9.2, iz, ir + 0.14, ir + 0.14, 0.88, 12, BLUE, false, false);
  addCyl(g, ix, 14.35, iz, ir * 0.98, ir * 0.65, 1.35, 12, ROOF_HI);
  addBox(g, ix, 16.05, iz, 3.2, 1.2, 2.8, STEEL, 1, 0);
  addBox(glow, ix, 16.95, iz, 0.5, 0.5, 0.5, 0xff3020, 1, 0);
  addCyl(g, ix + ir + 0.55, 0, iz, 0.24, 0.24, 14.2, 6, 0xb8d6ea);
  g.loft([[ix + ir + 0.2, 4.6, iz + 0.9], [ix + ir + 0.2, 15.2, iz + 0.9]], [0.08, 0.08], 4, YELLOW, false);
  for (let ly = 5.5; ly <= 14.5; ly += 2.2) {
    g.loft([[ix + ir + 0.6, ly, iz + 0.6], [ix + ir + 0.6, ly, iz + 1.2]], [0.04, 0.04], 4, YELLOW, false);
  }
  g.loft([[ix - ir * 0.9, 5.4, iz], [ix - ir * 1.95, 2.1, iz]], [0.42, 0.38], 6, 0xc8d2da, true);
  addBox(glow, ix - ir * 0.92, 3.2, iz, 0.25, 1.1, 2.4, 0xb8f0ff, 1, 0);
  addCyl(farG, ix, 0, iz, ir, ir * 0.95, 15.5, 7, WHITE);
  farGlow.ellipsoid(ix, 16.6, iz, 0.55, 0.55, 0.55, 4, 3, 0xff3020);

  const qLen = quay.z1 - quay.z0;
  const qMidX = (quay.startX + quay.edgeX) * 0.5;
  const qW = quay.edgeX - quay.startX;
  addBox(g, qMidX, quay.deckY - 0.5, (quay.z0 + quay.z1) * 0.5, qW, 1.0, qLen, CONC, 1, 0);
  addBox(g, quay.edgeX - 0.6, quay.deckY - 3.6, (quay.z0 + quay.z1) * 0.5, 1.4, 7.2, qLen, 0x6f6c64, 1, 0);
  addBox(g, quay.edgeX - 0.25, quay.deckY + 0.16, (quay.z0 + quay.z1) * 0.5, 0.45, 0.32, qLen, YELLOW, 0.95, 0);
  addBox(farG, qMidX, quay.deckY - 3.5, (quay.z0 + quay.z1) * 0.5, qW, 7.0, qLen, CONC, 1, 0);
  for (let z = quay.z0 + 8; z <= quay.z1 - 8; z += 18) {
    addCyl(g, quay.edgeX - 0.9, quay.deckY, z, 0.22, 0.2, 0.72, 6, STEEL);
    g.ellipsoid(quay.edgeX + 0.25, quay.deckY - 1.1, z, 0.25, 0.55, 0.55, 6, 4, 0x1e2024);
  }
  for (const lz of [quay.z0 + 18, quay.z1 - 18]) {
    addCyl(g, quay.edgeX - 2.6, quay.deckY, lz, 0.08, 0.08, 1.8, 5, WHITE);
    g.ellipsoid(quay.edgeX - 2.45, quay.deckY + 1.35, lz, 0.14, 0.42, 0.42, 6, 4, ORANGE);
  }

  for (let i = 0; i < 18; i++) {
    const onRidge = i < 10;
    const gz = onRidge ? hz - 31 + i * 6.8 : hz - 28 + (i - 10) * 8.0;
    const gx = onRidge ? hx + (i % 2 ? 0.85 : -0.85) : hx + (i % 2 ? hw + 0.8 : -hw - 0.8);
    const gy = onRidge ? hall.ridge + 1.12 : hall.eave - 0.22;
    g.ellipsoid(gx, gy + 0.14, gz, 0.16, 0.14, 0.26, 6, 4, 0xf6f6f2);
    g.ellipsoid(gx, gy + 0.24, gz + 0.22, 0.09, 0.09, 0.11, 5, 3, 0xf6f6f2);
    g.ellipsoid(gx + 0.16, gy + 0.15, gz - 0.02, 0.04, 0.09, 0.18, 4, 3, 0x7b828c);
    g.ellipsoid(gx - 0.16, gy + 0.15, gz - 0.02, 0.04, 0.09, 0.18, 4, 3, 0x7b828c);
    g.loft([[gx, gy + 0.22, gz + 0.3], [gx, gy + 0.19, gz + 0.44]], [0.035, 0.008], 4, YELLOW, true);
  }
}

/**
 * Island 3: WATATSUMI SEA SHRINE (after Itsukushima). 16 m red torii in the shallows,
 * corridors on posts over the water with hanging bronze lanterns, main hall with curved bark roofs,
 * stone lanterns up to it, sculpted pines.
 * @param {IsleBuildCtx} ctx
 */
function buildSeaShrine(ctx) {
  const { g, glow, farG, farGlow, entry } = ctx;
  const { hall, torii, corridors, stageEnd } = entry.props;
  const VERMILION = 0xbc281c;
  const VERMILION_DARK = 0x7d1a14;
  const BARK = 0x453226;
  const BARK_HI = 0x5c4434;
  const PLASTER = 0xede6d6;
  const TIMBER = 0x62422c;
  const STONE = 0x9c968a;
  const BRONZE = 0x586246;
  const PAPER = 0xffc66c;
  const GOLD = 0xd6ad3a;

  const tX = torii.lx;
  const tZ = torii.lz;
  const wY = torii.waterY;
  const tH = torii.h;
  const sp = torii.span * 0.5;
  for (const sz of [-sp, sp]) {
    addCyl(g, tX, wY - 4.5, tZ + sz, 1.08, 0.9, 6.2, 10, 0x2a2420);
    addCyl(g, tX, wY + 1.7, tZ + sz, 0.86, 0.68, tH - 1.9, 12, VERMILION);
    addBox(g, tX, wY + tH - 3.4, tZ + sz, 1.0, 1.25, 1.85, 0x22201e, 1, 0);
    addCyl(farG, tX, wY - 2.0, tZ + sz, 0.92, 0.72, tH + 1.8, 6, VERMILION);
    for (const dx of [-3.4, 3.4]) {
      addCyl(g, tX + dx, wY - 4.0, tZ + sz, 0.64, 0.54, 5.2, 8, 0x2a2420);
      addCyl(g, tX + dx, wY + 1.2, tZ + sz, 0.48, 0.42, 6.8, 8, VERMILION);
      addBox(g, tX + dx, wY + 8.15, tZ + sz, 1.5, 0.36, 1.72, BARK, 1, 0);
      addBox(g, tX + dx, wY + 8.42, tZ + sz, 1.0, 0.24, 1.22, BARK_HI, 1, 0);
      addBox(g, tX + dx * 0.5, wY + 5.6, tZ + sz, 3.5, 0.48, 0.44, VERMILION, 1, 0);
    }
    g.loft([[tX - 3.7, wY + 4.1, tZ + sz], [tX + 3.7, wY + 4.1, tZ + sz]], [0.22, 0.22], 6, VERMILION_DARK, true);
    g.loft([[tX - 3.7, wY + 7.2, tZ + sz], [tX + 3.7, wY + 7.2, tZ + sz]], [0.24, 0.24], 6, VERMILION, true);
  }
  addBox(g, tX, wY + tH - 3.4, tZ, 0.65, 0.85, torii.span + 5.6, VERMILION, 1, 0);
  addBox(farG, tX, wY + tH - 3.2, tZ, 0.7, 0.9, torii.span + 5.4, VERMILION, 1, 0);
  const kasagi = /** @type {V3[]} */ ([]);
  const kasagiR = /** @type {number[]} */ ([]);
  for (let i = 0; i <= 10; i++) {
    const u = (i / 10) * 2 - 1;
    const z = tZ + u * (sp + 4.8);
    const lift = Math.abs(u) ** 2.4 * 2.15;
    kasagi.push([tX, wY + tH - 0.9 + lift, z]);
    kasagiR.push(0.64 - Math.abs(u) * 0.14);
  }
  g.loft(kasagi, kasagiR, 8, VERMILION, true);
  const cap = kasagi.map((p) => /** @type {V3} */ ([p[0], p[1] + 0.5, p[2]]));
  g.loft(cap, kasagiR.map((r) => r * 0.9), 6, BARK, true);
  farG.loft(kasagi, kasagiR.map((r) => r * 1.05), 5, VERMILION, true);
  addBox(g, tX, wY + tH - 2.15, tZ, 0.56, 2.25, 1.55, 0x22201e, 1, 0);
  addBox(g, tX - 0.34, wY + tH - 2.15, tZ, 0.08, 1.9, 1.2, GOLD, 1, 0);
  addBox(glow, tX - 0.38, wY + tH - 2.15, tZ, 0.06, 1.4, 0.72, PAPER, 1, 0);

  const hx = hall.lx;
  const hz = hall.lz;
  const hw = hall.w * 0.5;
  const hl = hall.len * 0.5;
  const flY = hall.floorY;
  addBox(g, hx, flY * 0.5 - 0.2, hz, hall.w + 4.2, flY + 0.4, hall.len + 4.2, STONE, 0.92, 0);
  addBox(g, hx, flY * 0.5 + 0.15, hz, hall.w + 3.2, flY + 0.3, hall.len + 3.2, TIMBER, 1, 0);
  addBox(farG, hx, flY * 0.5, hz, hall.w + 2.8, flY + 0.4, hall.len + 2.8, TIMBER, 1, 0);
  addBox(g, hx, flY + 2.9, hz, hall.w - 2.0, 5.4, hall.len - 2.0, PLASTER, 1, 0);
  addBox(farG, hx, flY + 2.9, hz, hall.w - 2.0, 5.2, hall.len - 2.0, PLASTER, 1, 0);
  for (let i = -3; i <= 3; i++) {
    const cz = hz + i * 4.8;
    for (const sx of [-1, 1]) {
      addCyl(g, hx + sx * (hw + 0.4), flY, cz, 0.34, 0.28, 5.6, 8, VERMILION);
      addBox(g, hx + sx * (hw + 0.4), flY + 5.65, cz, 0.85, 0.36, 0.85, VERMILION_DARK, 1, 0);
      if (Math.abs(i) < 3) addBox(glow, hx + sx * (hw - 0.96), flY + 2.8, cz + 2.4, 0.08, 3.0, 2.2, PAPER, 1, 0);
      if (Math.abs(i) < 3) addBox(g, hx + sx * (hw - 0.92), flY + 2.8, cz + 2.4, 0.12, 0.14, 2.25, TIMBER, 1, 0);
    }
    if (Math.abs(i) < 3) {
      g.loft([[hx - hw - 1.2, flY + 1.05, cz - 2.4], [hx - hw - 1.2, flY + 1.05, cz + 2.4]], [0.08, 0.08], 5, VERMILION, false);
      addCyl(g, hx - hw - 1.2, flY, cz, 0.08, 0.08, 1.15, 5, GOLD);
    }
  }
  for (let st = 0; st < 4; st++) {
    addBox(g, hx - hw - 1.8 - st * 0.52, flY - st * 0.35, hz, 0.6, 0.32, 8.2, TIMBER, 0.94 - st * 0.03, 0);
  }
  for (const sz of [-4.2, 4.2]) {
    g.loft([[hx - hw - 1.4, flY + 1.1, hz + sz], [hx - hw - 3.6, 0.7, hz + sz]], [0.1, 0.1], 5, VERMILION, true);
    g.ellipsoid(hx - hw - 3.6, 0.82, hz + sz, 0.16, 0.16, 0.16, 6, 4, GOLD);
  }
  const barkRoof = (/** @type {GeoAcc} */ acc, /** @type {number} */ rx, /** @type {number} */ rz, /** @type {number} */ y0, /** @type {number} */ y1, /** @type {number} */ segU, /** @type {number} */ segV) => {
    for (const side of [-1, 1]) {
      for (let i = 0; i < segU; i++) {
        for (let j = 0; j < segV; j++) {
          const pt = (/** @type {number} */ u, /** @type {number} */ v) => {
            const tu = u * 2 - 1;
            const z = hz + tu * (rz + 0.9 * v);
            const x = hx + side * (rx * v + 0.8 * v * Math.abs(tu) ** 3);
            const y = y1 - (y1 - y0) * v ** 0.72 + 1.15 * Math.abs(tu) ** 3.2 * v * v;
            return /** @type {V3} */ ([x, y, z]);
          };
          const [a, b, c, d] = [pt(i / segU, j / segV), pt((i + 1) / segU, j / segV), pt((i + 1) / segU, (j + 1) / segV), pt(i / segU, (j + 1) / segV)];
          if (side > 0) acc.quad(a, b, c, d, i % 2 ? BARK : BARK_HI, 0.92, 1.06);
          else acc.quad(d, c, b, a, i % 2 ? BARK : BARK_HI, 0.88, 1.02);
        }
      }
    }
    acc.loft([[hx, y1 + 0.28, hz - rz * 0.95], [hx, y1 + 0.28, hz + rz * 0.95]], [0.38, 0.38], 8, BARK_HI, true);
    for (const oz of [-rz * 0.88, rz * 0.88]) {
      acc.loft([[hx - 1.35, y1 - 0.5, hz + oz], [hx + 1.25, y1 + 1.75, hz + oz]], [0.16, 0.1], 5, GOLD, true);
      acc.loft([[hx + 1.35, y1 - 0.5, hz + oz], [hx - 1.25, y1 + 1.75, hz + oz]], [0.16, 0.1], 5, GOLD, true);
      acc.loft([[hx - rx * 0.95, y0 + 0.3, hz + oz * 1.15], [hx, y1 + 0.1, hz + oz * 1.05]], [0.18, 0.18], 5, TIMBER, true);
      acc.loft([[hx + rx * 0.95, y0 + 0.3, hz + oz * 1.15], [hx, y1 + 0.1, hz + oz * 1.05]], [0.18, 0.18], 5, TIMBER, true);
    }
    for (const kz of [-rz * 0.45, 0, rz * 0.45]) {
      acc.loft([[hx - 1.15, y1 + 0.68, hz + kz], [hx + 1.15, y1 + 0.68, hz + kz]], [0.24, 0.24], 6, TIMBER, true);
    }
  };
  barkRoof(g, hw + 2.8, hl + 2.2, flY + 5.1, flY + 11.4, 12, 5);
  barkRoof(farG, hw + 2.6, hl + 2.0, flY + 5.1, flY + 11.2, 4, 2);
  for (let i = -5; i <= 5; i++) {
    const rz = hz + i * 3.1;
    for (const sx of [-1, 1]) {
      g.loft([[hx + sx * (hw + 0.5), flY + 5.45, rz], [hx + sx * (hw + 2.7), flY + 4.95, rz]], [0.08, 0.08], 4, TIMBER, true);
    }
  }

  const cStart = corridors.startX;
  const cEnd = corridors.endX;
  const cDeck = corridors.deckY;
  const cW = corridors.width;
  const cLen = cEnd - cStart;
  for (const side of [-1, 1]) {
    const cz = hz + side * (corridors.wingSpan * 0.5);
    addBox(g, cStart + cLen * 0.5, cDeck, cz, cLen, 0.42, cW, TIMBER, 1, 0);
    addBox(farG, cStart + cLen * 0.5, cDeck, cz, cLen, 0.45, cW, TIMBER, 1, 0);
    addBox(g, cStart + cLen * 0.5, cDeck + 4.05, cz, cLen + 1.4, 0.45, cW + 1.8, BARK, 1, 0);
    addBox(g, cStart + cLen * 0.5, cDeck + 4.38, cz, cLen + 1.6, 0.28, 0.65, BARK_HI, 1, 0);
    addBox(farG, cStart + cLen * 0.5, cDeck + 4.0, cz, cLen + 1.2, 0.5, cW + 1.6, BARK, 1, 0);
    for (let px = cStart; px <= cEnd; px += 5.5) {
      for (const rz of [-cW * 0.45, cW * 0.45]) {
        addCyl(g, px, wY - 4.0, cz + rz, 0.26, 0.22, cDeck - wY + 7.8, 7, VERMILION);
      }
      g.loft([[px, wY + 0.6, cz - cW * 0.45], [px, cDeck - 0.1, cz + cW * 0.45]], [0.09, 0.09], 4, TIMBER, false);
      g.loft([[px, wY + 0.6, cz + cW * 0.45], [px, cDeck - 0.1, cz - cW * 0.45]], [0.09, 0.09], 4, TIMBER, false);
      if (px + 5.5 <= cEnd) {
        const lx = px + 2.75;
        for (const rz of [-cW * 0.45, cW * 0.45]) {
          addBox(g, lx, cDeck + 0.58, cz + rz, 0.12, 0.72, 0.12, VERMILION_DARK, 1, 0);
        }
        addCyl(g, lx, cDeck + 3.25, cz - side * (cW * 0.48), 0.035, 0.035, 0.8, 5, BRONZE);
        g.lathe(lx, cDeck + 2.72, cz - side * (cW * 0.48), [[0.2, 0], [0.28, 0.14], [0.28, 0.42], [0.34, 0.52], [0, 0.56]], 6, BRONZE);
        glow.ellipsoid(lx, cDeck + 3.0, cz - side * (cW * 0.48), 0.17, 0.2, 0.17, 6, 4, PAPER);
      }
    }
    for (const rz of [-cW * 0.45, cW * 0.45]) {
      g.loft([[cStart, cDeck + 1.05, cz + rz], [cEnd, cDeck + 1.05, cz + rz]], [0.09, 0.09], 5, VERMILION, false);
      g.loft([[cStart, cDeck + 0.26, cz + rz], [cEnd, cDeck + 0.26, cz + rz]], [0.1, 0.1], 4, TIMBER, false);
    }
    addBox(g, cStart + 2.0, cDeck, hz + side * (corridors.wingSpan * 0.25), cW, 0.42, corridors.wingSpan * 0.5, TIMBER, 1, 0);
  }
  const stLen = Math.max(12, stageEnd - (hx + hw + 1));
  const stMid = hx + hw + 1 + stLen * 0.5;
  addBox(g, stMid, cDeck + 0.15, hz, stLen, 0.38, 12.0, 0x8a5f3c, 1, 0);
  addBox(farG, stMid, cDeck + 0.15, hz, stLen, 0.4, 12.0, 0x8a5f3c, 1, 0);
  for (let px = hx + hw + 2; px <= stageEnd; px += 6) {
    for (const sz of [-5.2, 5.2]) addCyl(g, px, wY - 4.0, hz + sz, 0.26, 0.24, cDeck - wY + 4.1, 6, 0x3b2a20);
    g.loft([[px, wY + 0.6, hz - 5.2], [px, cDeck, hz + 5.2]], [0.1, 0.1], 4, 0x3b2a20, false);
  }
  for (const sz of [-5.4, 5.4]) {
    g.lathe(stageEnd - 1.2, cDeck + 0.3, hz + sz, [[0.35, 0], [0.22, 0.4], [0.55, 1.35], [0.46, 1.55]], 8, BRONZE);
    glow.ellipsoid(stageEnd - 1.2, cDeck + 2.0, hz + sz, 0.32, 0.38, 0.32, 6, 4, 0xff9830);
  }
  for (let i = 0; i < 6; i++) {
    addFlatQuad(g, hx - hw - 6.0 - i * 2.4, hz, 1.85, 2.6 + (i % 2) * 0.5, 0.11, STONE, 0.92 + (i % 3) * 0.04, 0);
  }
  for (const [sx, sz] of [[hx - hw - 1.6, hz - 3.6], [hx - hw - 1.6, hz + 3.6]]) {
    addBox(g, sx, flY * 0.4, sz, 4.2, 0.8, 2.6, STONE, 1, 0);
  }
  void farGlow;
}

/**
 * Island 4: HOSHI FERRY PORT. 60 m white wave terminal with glass front, 85 m ferry with bow door
 * open at the ramp, painted lanes with waiting cars, control tower, palms.
 * @param {IsleBuildCtx} ctx
 */
function buildFerryPort(ctx) {
  const { g, glow, farG, farGlow, entry } = ctx;
  const { terminal: tm, ferry: fy, basin: bn, tower: tw, waitingCars } = entry.props;
  const WHITE = 0xf0f2f4;
  const WHITE_DARK = 0xcfd6de;
  const NAVY = 0x1e3652;
  const TEAL = 0x1c7fa0;
  const ORANGE = 0xe86824;
  const STEEL = 0x454e58;
  const CONC = 0x98948a;
  const GLASS = 0x8cd8f2;
  const WARM = 0xffe6b0;

  const bw = bn.w * 0.5;
  const bl = bn.len * 0.5;
  addBox(g, bn.lx - bw - 1.2, 0.55, bn.lz, 2.4, 1.5, bn.len + 4.8, CONC, 0.96, 0);
  addBox(g, bn.lx + bw + 1.2, 0.55, bn.lz, 2.4, 1.5, bn.len + 4.8, CONC, 1.0, 0);
  addBox(g, bn.lx, 0.55, bn.lz - bl - 1.2, bn.w + 4.8, 1.5, 2.4, CONC, 0.92, 0);
  addBox(g, bn.lx, 0.55, bn.lz + bl + 1.2, bn.w + 4.8, 1.5, 2.4, CONC, 0.98, 0);
  addBox(g, bn.lx + bw + 1.2, 1.4, bn.lz, 2.75, 0.25, bn.len + 5.0, 0xb6b2a8, 1, 0);
  addFlatQuad(g, bn.lx, bn.lz, bn.w, bn.len, 0.14, 0x144c66, 1, 0);
  addFlatQuad(farG, bn.lx, bn.lz, bn.w, bn.len, 0.14, 0x144c66, 1, 0);
  for (let z = bn.lz - bl + 12; z <= bn.lz + bl - 12; z += 18) {
    addCyl(g, bn.lx + bw + 0.6, 1.45, z, 0.24, 0.2, 0.72, 6, STEEL);
    g.ellipsoid(bn.lx + bw - 0.15, 0.85, z, 0.22, 0.55, 0.55, 6, 4, 0x1e2024);
  }
  for (const dz of [-bl - 0.5, bl + 0.5]) {
    addCyl(g, bn.lx - bw - 0.5, 0, bn.lz + dz, 0.75, 0.65, 2.8, 7, 0x2c3238);
    addCyl(g, bn.lx + bw + 0.5, 0, bn.lz + dz, 0.75, 0.65, 2.8, 7, 0x2c3238);
  }

  const tx = tm.lx;
  const tz = tm.lz;
  const twHalf = tm.w * 0.5;
  const tlHalf = tm.len * 0.5;
  addBox(g, tx, 0.35, tz, tm.w + 2.6, 0.7, tm.len + 3.2, CONC, 1, 0);
  addBox(g, tx, 5.2, tz, tm.w - 3.6, 9.0, tm.len - 4.0, WHITE_DARK, 1, 0);
  addBox(g, tx, 1.0, tz, tm.w - 2.0, 1.4, tm.len - 2.0, 0x626a74, 1, 0);
  for (let k = -2; k <= 2; k++) {
    addBox(g, tx - twHalf + 3.4, 1.45, tz + k * 9.0, 1.4, 1.2, 5.2, NAVY, 0.94, 0);
  }
  addBox(glow, tx - twHalf + 1.9, 5.4, tz, 0.18, 7.6, tm.len - 6.0, GLASS, 1, 0);
  addBox(glow, tx + twHalf - 1.9, 4.6, tz, 0.18, 5.8, tm.len - 8.0, WARM, 1, 0);
  addBox(glow, tx - twHalf + 1.5, 7.2, tz, 0.14, 1.05, 16.0, 0x203448, 1, 0);
  for (let i = 0; i <= 12; i++) {
    const z = tz - tlHalf + 3 + (i * (tm.len - 6)) / 12;
    addBox(g, tx - twHalf + 1.75, 5.4, z, 0.35, 8.2, 0.35, STEEL, 1, 0);
    addBox(g, tx + twHalf - 1.75, 4.6, z, 0.35, 6.4, 0.35, STEEL, 1, 0);
    g.loft([[tx - twHalf - 1.65, 0.65, z], [tx - twHalf + 0.6, 8.6 + Math.sin(i * 0.65) * 1.4, z]], [0.22, 0.18], 6, WHITE, true);
  }
  const waveN = 20;
  for (let i = 0; i < waveN; i++) {
    const u0 = i / waveN;
    const u1 = (i + 1) / waveN;
    const wy = (/** @type {number} */ u, /** @type {number} */ v) => 9.8 + Math.sin(u * Math.PI * 2.2) * 2.8 + Math.cos(v * Math.PI) * 1.5 + (1 - v) * 1.1;
    const p = (/** @type {number} */ u, /** @type {number} */ v) => /** @type {V3} */ ([tx - twHalf - 2.4 + v * (tm.w + 4.8), wy(u, v), tz - tlHalf - 2.2 + u * (tm.len + 4.4)]);
    for (let j = 0; j < 4; j++) {
      const [v0, v1] = [j / 4, (j + 1) / 4];
      const [a, b, c, d] = [p(u0, v0), p(u1, v0), p(u1, v1), p(u0, v1)];
      g.quad(a, b, c, d, WHITE, 0.94, 1.08);
      g.quad([d[0], d[1] - 0.45, d[2]], [c[0], c[1] - 0.45, c[2]], [b[0], b[1] - 0.45, b[2]], [a[0], a[1] - 0.45, a[2]], TEAL, 0.85, 0.96);
    }
    if (i % 4 === 0) {
      const q0 = p(u0, 0);
      const q1 = p(Math.min(1, u0 + 0.2), 1);
      addBox(farG, tx, 9.6 + Math.sin(u0 * Math.PI * 2.2) * 2.5, (q0[2] + q1[2]) * 0.5, tm.w + 4.2, 1.2, (tm.len + 4) / 5, WHITE, 1, 0);
      g.loft([p(u0, 0), p(u0, 1)], [0.22, 0.22], 5, STEEL, true);
    }
  }
  addBox(farG, tx, 4.8, tz, tm.w - 3.6, 8.6, tm.len - 4.0, WHITE_DARK, 1, 0);
  addBox(farGlow, tx - twHalf + 1.8, 5.2, tz, 0.3, 6.2, tm.len - 6.0, GLASS, 1, 0);
  const bridgeMid = (tx - twHalf + fy.lx + fy.beam * 0.5) * 0.5;
  g.loft([[tx - twHalf + 1.0, 6.8, tz + 14], [fy.lx + fy.beam * 0.5, 8.4, fy.lz + 14]], [1.55, 1.55], 6, WHITE_DARK, true);
  addCyl(g, bridgeMid, 0.5, tz + 14, 0.52, 0.45, 7.0, 6, CONC);

  const fx = fy.lx;
  const fz = fy.lz;
  const fl = fy.len;
  const fb = fy.beam;
  const st = [
    { z: -fl * 0.5, w: fb * 0.42, yTop: 6.8 },
    { z: -fl * 0.36, w: fb * 0.48, yTop: 6.6 },
    { z: 0, w: fb * 0.5, yTop: 6.5 },
    { z: fl * 0.32, w: fb * 0.46, yTop: 6.9 },
    { z: fl * 0.5, w: fb * 0.28, yTop: 7.4 },
  ];
  for (let i = 0; i < st.length - 1; i++) {
    const a = st[i];
    const b = st[i + 1];
    const y0 = 0.2;
    const yM = 2.6;
    g.quad([fx - a.w, y0, fz + a.z], [fx - b.w, y0, fz + b.z], [fx - b.w * 1.04, yM, fz + b.z], [fx - a.w * 1.04, yM, fz + a.z], NAVY, 0.9);
    g.quad([fx + b.w, y0, fz + b.z], [fx + a.w, y0, fz + a.z], [fx + a.w * 1.04, yM, fz + a.z], [fx + b.w * 1.04, yM, fz + b.z], NAVY, 0.95);
    g.quad([fx - a.w * 1.04, yM, fz + a.z], [fx - b.w * 1.04, yM, fz + b.z], [fx - b.w * 1.08, b.yTop, fz + b.z], [fx - a.w * 1.08, a.yTop, fz + a.z], WHITE, 0.92);
    g.quad([fx + b.w * 1.04, yM, fz + b.z], [fx + a.w * 1.04, yM, fz + a.z], [fx + a.w * 1.08, a.yTop, fz + a.z], [fx + b.w * 1.08, b.yTop, fz + b.z], WHITE, 0.98);
    g.quad([fx - a.w * 1.08, a.yTop, fz + a.z], [fx - b.w * 1.08, b.yTop, fz + b.z], [fx + b.w * 1.08, b.yTop, fz + b.z], [fx + a.w * 1.08, a.yTop, fz + a.z], 0x526470, 1);
    for (const s of [-1, 1]) {
      g.quad([fx + s * a.w * 1.09, 3.6, fz + a.z], [fx + s * b.w * 1.09, 3.6, fz + b.z], [fx + s * b.w * 1.09, 4.45, fz + b.z], [fx + s * a.w * 1.09, 4.45, fz + a.z], ORANGE, 1);
    }
  }
  addBox(g, fx, 3.6, fz - fl * 0.5, fb * 0.84, 6.4, 0.8, WHITE, 0.9, 0);
  addBox(g, fx, 9.6, fz - 4.0, fb * 0.9, 5.8, fl * 0.66, WHITE, 1, 0);
  addBox(g, fx, 13.6, fz - 2.0, fb * 0.82, 2.8, fl * 0.52, WHITE_DARK, 1, 0);
  addBox(g, fx, 16.0, fz + 18.0, fb * 0.98, 2.4, 8.8, WHITE, 1.04, 0);
  addBox(glow, fx, 16.1, fz + 22.45, fb * 0.84, 1.2, 0.14, GLASS, 1, 0);
  addCyl(g, fx, 17.2, fz + 16.5, 0.25, 0.14, 5.8, 6, STEEL);
  g.loft([[fx - 2.8, 21.8, fz + 16.5], [fx + 2.8, 21.8, fz + 16.5]], [0.16, 0.16], 4, WHITE, true);
  glow.ellipsoid(fx, 23.2, fz + 16.5, 0.34, 0.34, 0.34, 6, 4, WHITE);
  for (const s of [-1, 1]) {
    addBox(g, fx + s * (fb * 0.6), 15.8, fz + 18.0, 2.2, 1.8, 3.2, WHITE, 1, 0);
    addBox(g, fx + s * 4.5, 4.8, fz + fl * 0.42, 0.9, 1.1, 1.6, 0x161c22, 1, 0);
    addBox(glow, fx + s * (fb * 0.46), 10.6, fz - 4.0, 0.14, 1.15, fl * 0.58, WARM, 1, 0);
    addBox(glow, fx + s * (fb * 0.42), 13.8, fz - 2.0, 0.14, 0.95, fl * 0.44, WARM, 1, 0);
    g.ellipsoid(fx + s * (fb * 0.49), 11.8, fz - 12.0, 0.85, 0.72, 2.8, 7, 5, ORANGE);
    g.ellipsoid(fx + s * (fb * 0.49), 11.8, fz + 4.0, 0.85, 0.72, 2.8, 7, 5, ORANGE);
    g.loft([[fx + s * 3.0, 14.8, fz - 16.0], [fx + s * 3.0, 19.8, fz - 18.2]], [1.55, 1.25], 8, WHITE, true);
    g.loft([[fx + s * 3.0, 18.2, fz - 17.5], [fx + s * 3.0, 19.9, fz - 18.3]], [1.35, 1.28], 8, TEAL, true);
    addCyl(g, fx + s * 3.0, 19.8, fz - 18.2, 0.42, 0.36, 1.2, 6, 0x262c32);
  }
  addBox(g, fx, 4.0, fz + fl * 0.44, fb * 0.48, 4.2, 5.2, 0x161c22, 1, 0);
  addBox(glow, fx, 5.8, fz + fl * 0.42, fb * 0.36, 0.16, 4.0, WARM, 1, 0);
  const bowVisor = /** @type {V3[]} */ ([
    [fx - 4.4, 8.2, fz + fl * 0.46],
    [fx + 4.4, 8.2, fz + fl * 0.46],
    [fx + 3.2, 12.2, fz + fl * 0.46 + 4.8],
    [fx - 3.2, 12.2, fz + fl * 0.46 + 4.8],
  ]);
  g.quad(bowVisor[3], bowVisor[2], bowVisor[1], bowVisor[0], WHITE, 1.04);
  g.quad(bowVisor[0], bowVisor[1], bowVisor[2], bowVisor[3], STEEL, 0.78);
  g.quad([fx - 3.4, 2.2, fz + fl * 0.46], [fx - 3.4, 1.25, fz + fl * 0.5 + 14.0], [fx + 3.4, 1.25, fz + fl * 0.5 + 14.0], [fx + 3.4, 2.2, fz + fl * 0.46], 0x5c6268, 1);
  for (const s of [-3.6, 3.6]) {
    addBox(g, fx + s, 4.2, fz + fl * 0.5 + 12.8, 0.85, 6.2, 0.9, STEEL, 1, 0);
    g.loft([[fx + s, 6.8, fz + fl * 0.5 + 12.8], [fx + s * 0.95, 1.65, fz + fl * 0.5 + 5.0]], [0.1, 0.1], 4, 0x2a2e34, false);
  }
  addBox(g, fx + 12.0, 0.9, fz + fl * 0.5 + 12.0, 24.0, 1.8, 12.0, CONC, 1, 0);
  addBox(farG, fx, 4.0, fz, fb * 0.95, 7.2, fl * 0.96, WHITE, 1, 0);
  addBox(farG, fx, 11.2, fz - 2.0, fb * 0.85, 6.8, fl * 0.62, WHITE, 1, 0);
  addBox(farGlow, fx, 10.6, fz - 2.0, fb * 0.9, 1.5, fl * 0.55, WARM, 1, 0);

  for (const car of waitingCars) {
    const isVan = car.kind === 'van';
    const w = isVan ? 1.85 : 1.75;
    const h = isVan ? 1.9 : 1.35;
    const l = isVan ? 4.6 : 4.2;
    addBox(g, car.lx, 0.52, car.lz, w, h * 0.55, l, car.color, 1, 0);
    addBox(g, car.lx, 0.52 + h * 0.48, car.lz - (isVan ? 0.1 : 0.25), w * 0.86, h * 0.45, l * (isVan ? 0.88 : 0.52), car.color, 1.05, 0);
    addBox(g, car.lx, 0.52 + h * 0.48, car.lz + (isVan ? l * 0.42 : l * 0.2), w * 0.8, h * 0.34, 0.12, 0x263242, 1, 0);
    addBox(glow, car.lx - w * 0.3, 0.55, car.lz + l * 0.5 + 0.03, 0.32, 0.18, 0.06, 0xfff2c8, 1, 0);
    addBox(glow, car.lx + w * 0.3, 0.55, car.lz + l * 0.5 + 0.03, 0.32, 0.18, 0.06, 0xfff2c8, 1, 0);
    addBox(glow, car.lx, 0.55, car.lz - l * 0.5 - 0.03, w * 0.72, 0.14, 0.06, 0xff2820, 1, 0);
    addBox(farG, car.lx, 0.75, car.lz, w, h * 0.8, l, car.color, 1, 0);
  }
  const laneMid = waitingCars.length ? waitingCars[0].lx + 6.3 : tx - 28;
  for (const sx of [-9.5, 9.5]) addCyl(g, laneMid + sx, 0, -2.5, 0.18, 0.16, 6.2, 6, STEEL);
  addBox(g, laneMid, 6.0, -2.5, 19.6, 1.15, 0.45, NAVY, 1, 0);
  addBox(glow, laneMid, 6.0, -2.2, 16.5, 0.55, 0.08, 0xffe49c, 1, 0);
  for (let lane = 0; lane < 4; lane++) {
    const gx = laneMid - 6.3 + lane * 4.2;
    addBox(g, gx, 0.16, 2.2, 2.2, 0.22, 0.35, 0xd8a828, 1, 0);
    addBox(g, gx - 1.6, 0.95, 1.8, 0.32, 1.1, 0.32, ORANGE, 1, 0);
    g.loft([[gx - 1.5, 1.15, 1.8], [gx + 1.4, 1.15, 1.8]], [0.05, 0.05], 4, WHITE, true);
  }

  addCyl(g, tw.lx, 0, tw.lz, 3.6, 2.2, tw.h - 5.5, 8, WHITE_DARK);
  addBox(g, tw.lx + 2.6, (tw.h - 6.0) * 0.5, tw.lz, 1.8, tw.h - 6.0, 2.6, 0xb6bec6, 0.96, 0);
  addCyl(g, tw.lx, tw.h - 5.5, tw.lz, 2.4, 4.4, 2.6, 10, WHITE);
  addCyl(glow, tw.lx, tw.h - 2.9, tw.lz, 4.2, 4.6, 2.4, 10, GLASS, false, false);
  addCyl(g, tw.lx, tw.h - 0.5, tw.lz, 4.9, 4.4, 0.9, 10, TEAL);
  g.ellipsoid(tw.lx, tw.h + 1.0, tw.lz, 1.4, 1.1, 1.4, 8, 5, WHITE);
  g.loft([[tw.lx - 3.0, tw.h + 0.85, tw.lz - 1.2], [tw.lx + 3.0, tw.h + 0.85, tw.lz - 1.2]], [0.16, 0.16], 4, ORANGE, true);
  addCyl(g, tw.lx, tw.h + 0.4, tw.lz, 0.14, 0.06, 4.8, 5, STEEL);
  glow.ellipsoid(tw.lx, tw.h + 5.35, tw.lz, 0.35, 0.35, 0.35, 6, 4, 0xff2818);
  addCyl(farG, tw.lx, 0, tw.lz, 3.5, 2.4, tw.h, 6, WHITE_DARK);
  addCyl(farGlow, tw.lx, tw.h - 2.9, tw.lz, 4.3, 4.3, 2.2, 6, GLASS, false, false);
}

/**
 * Island 5: HOSHI SEASIDE PARK. 58 m Ferris wheel with running lamps and turning upright gondolas,
 * wooden coaster on timber trestles, boardwalk with striped stalls, turning carousel, flags.
 * @param {IsleBuildCtx} ctx
 */
function buildSeasidePark(ctx) {
  const { g, glow, farG, farGlow, entry, movers } = ctx;
  const { wheel: wh, coaster: co, carousel: ca, boardwalk: bw, pond, flags } = entry.props;
  const WHITE = 0xf2f2ec;
  const STEEL = 0x525c68;
  const WOOD = 0x8a5e36;
  const WOOD_DARK = 0x5a3c22;
  const CREAM = 0xf2e8d0;
  const RED = 0xd83044;
  const CYAN = 0x2ec8e8;
  const GOLD = 0xeab82e;
  const MAGENTA = 0xe83aa4;
  const COLORS = [RED, CYAN, GOLD, MAGENTA, WHITE];

  g.extrudeLoop(roundedLoop(wh.lx - 14.5, wh.lx + 14.5, wh.lz - 16.5, wh.lz + 16.5, 4.0, 3), -0.4, 0.75, 0x9c988e, true, false);
  addBox(g, wh.lx, 1.35, wh.lz, 11.0, 1.2, 18.0, WOOD, 0.96, 0);
  addBox(g, wh.lx, 3.25, wh.lz - 9.2, 6.2, 2.6, 3.6, CREAM, 1, 0);
  addBox(g, wh.lx, 4.68, wh.lz - 9.2, 6.8, 0.35, 4.2, RED, 1, 0);
  addBox(glow, wh.lx, 3.2, wh.lz - 11.05, 4.2, 1.1, 0.12, 0xffe6a0, 1, 0);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      g.loft([[wh.lx + sx * 8.2, 0.75, wh.lz + sz * 12.2], [wh.lx + sx * 2.2, wh.hubY, wh.lz]], [0.98, 0.74], 6, WHITE, true);
      farG.loft([[wh.lx + sx * 8.2, 0.75, wh.lz + sz * 12.2], [wh.lx + sx * 2.2, wh.hubY, wh.lz]], [1.0, 0.75], 4, WHITE, true);
    }
    g.loft([[wh.lx + sx * 5.2, wh.hubY * 0.5, wh.lz - 6.1], [wh.lx + sx * 5.2, wh.hubY * 0.5, wh.lz + 6.1]], [0.46, 0.46], 5, STEEL, true);
    g.loft([[wh.lx + sx * 6.8, wh.hubY * 0.25, wh.lz - 9.0], [wh.lx + sx * 6.8, wh.hubY * 0.25, wh.lz + 9.0]], [0.36, 0.36], 4, STEEL, true);
  }
  g.loft([[wh.lx - 3.8, wh.hubY, wh.lz], [wh.lx + 3.8, wh.hubY, wh.lz]], [1.18, 1.18], 10, STEEL, true);
  for (const sx of [-2.9, 2.9]) {
    glow.ellipsoid(wh.lx + sx, wh.hubY, wh.lz, 0.28, 1.6, 1.6, 6, 5, GOLD);
  }

  const wGroup = new THREE.Group();
  wGroup.position.set(wh.lx, wh.hubY, wh.lz);
  const wAcc = new GeoAcc();
  const R = wh.radius;
  const segs = 28;
  for (const sx of [-1.75, 1.75]) {
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI * 2;
      const a1 = ((i + 1) / segs) * Math.PI * 2;
      wAcc.loft([[sx, Math.cos(a0) * R, Math.sin(a0) * R], [sx, Math.cos(a1) * R, Math.sin(a1) * R]], [0.46, 0.46], 5, WHITE, false);
      wAcc.loft([[sx, Math.cos(a0) * R * 0.65, Math.sin(a0) * R * 0.65], [sx, Math.cos(a1) * R * 0.65, Math.sin(a1) * R * 0.65]], [0.28, 0.28], 4, STEEL, false);
      if (i % 2 === 0) {
        wAcc.loft([[sx, 0, 0], [sx, Math.cos(a0) * R, Math.sin(a0) * R]], [0.16, 0.14], 4, WHITE, false);
        if (sx < 0) wAcc.loft([[-1.75, Math.cos(a0) * R, Math.sin(a0) * R], [1.75, Math.cos(a0) * R, Math.sin(a0) * R]], [0.14, 0.14], 4, STEEL, false);
      }
      farG.loft([[wh.lx + sx, wh.hubY + Math.cos(a0) * R, wh.lz + Math.sin(a0) * R], [wh.lx + sx, wh.hubY + Math.cos(a1) * R, wh.lz + Math.sin(a1) * R]], [0.55, 0.55], 4, WHITE, false);
    }
  }
  const wMesh = makeMoverMesh(ctx, wAcc, 0, 0, 0, false);
  wGroup.add(wMesh);
  const nLamps = wh.lamps;
  const lampGeo = new THREE.BoxGeometry(0.9, 0.9, 0.9);
  const lampMat = psxBasic({ color: 0xffffff, lit: true });
  ctx.ownedGeos?.push(lampGeo);
  ctx.ownedMats?.push(lampMat);
  const chase = new THREE.InstancedMesh(lampGeo, lampMat, nLamps);
  const chaseCol = new THREE.Color();
  for (let i = 0; i < nLamps; i++) {
    const a = (i / nLamps) * Math.PI * 2;
    const side = i % 2 ? 2.05 : -2.05;
    chase.setMatrixAt(i, _m.makeTranslation(side, Math.cos(a) * (R + 0.15), Math.sin(a) * (R + 0.15)));
    chase.setColorAt(i, chaseCol.setHSL(i / nLamps, 0.95, 0.6));
  }
  chase.instanceMatrix.needsUpdate = true;
  if (chase.instanceColor) chase.instanceColor.needsUpdate = true;
  wGroup.add(chase);
  const gondGeo = new THREE.BoxGeometry(2.6, 2.5, 2.2);
  const gondMat = psxBasic({ color: 0xffffff, lit: true });
  ctx.ownedGeos?.push(gondGeo);
  ctx.ownedMats?.push(gondMat);
  const gonds = new THREE.InstancedMesh(gondGeo, gondMat, wh.gondolas);
  for (let i = 0; i < wh.gondolas; i++) gonds.setColorAt(i, chaseCol.setHex(COLORS[i % COLORS.length]));
  if (gonds.instanceColor) gonds.instanceColor.needsUpdate = true;
  wGroup.add(gonds);
  movers.push({
    obj: wGroup,
    update: (t) => {
      const turn = t * 0.085;
      wMesh.rotation.x = turn;
      chase.rotation.x = turn;
      for (let i = 0; i < wh.gondolas; i++) {
        const a = turn + (i / wh.gondolas) * Math.PI * 2;
        gonds.setMatrixAt(i, _m.makeTranslation(0, Math.cos(a) * R - 1.5, Math.sin(a) * R));
      }
      gonds.instanceMatrix.needsUpdate = true;
      for (let i = 0; i < nLamps; i++) {
        chase.setColorAt(i, chaseCol.setHSL(((i / nLamps) + t * 0.35) % 1, 0.95, 0.6));
      }
      if (chase.instanceColor) chase.instanceColor.needsUpdate = true;
    },
  });

  const cPts = 44;
  /** @type {V3[]} */
  const track = [];
  for (let i = 0; i < cPts; i++) {
    const a = (i / cPts) * Math.PI * 2;
    const x = co.lx + Math.cos(a) * (co.rx + Math.sin(a * 2) * 3.5);
    const z = co.lz + Math.sin(a) * co.rz;
    const hill = 4.2 + (0.5 + 0.5 * Math.sin(a - 0.8)) * (co.maxH - 7.5) + Math.pow(Math.max(0, Math.sin(a * 3)), 2) * 4.5;
    track.push([x, hill, z]);
  }
  const stPt = track[0];
  addBox(g, stPt[0], 1.9, stPt[2], 7.2, 3.8, 12.6, CREAM, 0.96, 0);
  addBox(g, stPt[0], 4.25, stPt[2], 8.2, 0.55, 13.6, RED, 1, 0);
  addBox(glow, stPt[0] - 3.65, 2.5, stPt[2], 0.14, 1.4, 9.6, 0xffe4a0, 1, 0);
  for (let i = 0; i < cPts; i++) {
    const a = track[i];
    const b = track[(i + 1) % cPts];
    const dx = b[0] - a[0];
    const dz = b[2] - a[2];
    const dl = Math.hypot(dx, dz) || 1;
    const nx = (-dz / dl) * 1.15;
    const nz = (dx / dl) * 1.15;
    g.loft([[a[0] + nx, a[1], a[2] + nz], [b[0] + nx, b[1], b[2] + nz]], [0.18, 0.18], 4, STEEL, false);
    g.loft([[a[0] - nx, a[1], a[2] - nz], [b[0] - nx, b[1], b[2] - nz]], [0.18, 0.18], 4, STEEL, false);
    g.loft([[a[0], a[1] - 0.25, a[2]], [b[0], b[1] - 0.25, b[2]]], [0.22, 0.22], 4, WOOD, false);
    if (i % 2 === 0) {
      g.loft([[a[0] + nx, 0, a[2] + nz], [a[0] + nx, a[1] - 0.2, a[2] + nz]], [0.18, 0.16], 4, WOOD_DARK, true);
      g.loft([[a[0] - nx, 0, a[2] - nz], [a[0] - nx, a[1] - 0.2, a[2] - nz]], [0.18, 0.16], 4, WOOD_DARK, true);
      if (a[1] > 7.0) {
        const my = a[1] * 0.5;
        g.loft([[a[0] + nx, 0, a[2] + nz], [a[0] - nx, my, a[2] - nz]], [0.09, 0.09], 4, WOOD, false);
        g.loft([[a[0] - nx, my, a[2] - nz], [a[0] + nx, a[1] - 0.6, a[2] + nz]], [0.09, 0.09], 4, WOOD, false);
        g.loft([[a[0] - nx, my, a[2] - nz], [a[0] + nx, my, a[2] + nz]], [0.09, 0.09], 4, WOOD_DARK, false);
      }
      farG.loft([[a[0], 0, a[2]], [a[0], a[1], a[2]]], [0.26, 0.2], 4, WOOD_DARK, false);
      farG.loft([a, track[(i + 2) % cPts]], [0.35, 0.35], 4, WHITE, false);
    }
    if (i >= 4 && i <= 14) {
      g.loft([[a[0] + nx * 1.4, a[1] + 0.9, a[2] + nz * 1.4], [b[0] + nx * 1.4, b[1] + 0.9, b[2] + nz * 1.4]], [0.06, 0.06], 4, WHITE, false);
    }
    if (i === 8 || i === 9 || i === 10) {
      const yaw = Math.atan2(dx, dz);
      addBox(g, a[0], a[1] + 0.65, a[2], 1.85, 0.9, 2.8, i === 8 ? RED : GOLD, 1, yaw);
      addBox(glow, a[0], a[1] + 1.15, a[2], 1.1, 0.14, 0.4, 0xfff2c0, 1, yaw);
    }
  }

  addBox(g, bw.lx, 0.35, bw.lz, bw.w, 0.7, bw.len, WOOD, 0.96, 0);
  addBox(farG, bw.lx, 0.35, bw.lz, bw.w, 0.7, bw.len, WOOD, 1, 0);
  for (let z = bw.lz - bw.len * 0.46; z <= bw.lz + bw.len * 0.46; z += 12) {
    for (const sx of [-bw.w * 0.48, bw.w * 0.48]) {
      addCyl(g, bw.lx + sx, 0.7, z, 0.12, 0.1, 1.3, 5, WOOD_DARK);
    }
    glow.ellipsoid(bw.lx, 4.8, z, 0.22, 0.22, 0.22, 5, 3, 0xffe490);
    g.loft([[bw.lx - bw.w * 0.45, 4.2, z], [bw.lx, 4.8, z], [bw.lx + bw.w * 0.45, 4.2, z]], [0.04, 0.04, 0.04], 4, STEEL, false);
  }
  bw.stalls.forEach((/** @type {[number, number, number]} */ [sx, sz, syaw], i) => {
    const col = COLORS[i % COLORS.length];
    addBox(g, sx, 1.85, sz, 4.4, 2.6, 3.2, CREAM, 1, syaw);
    const front = rotPt(sx, sz, syaw, 0, 2.0, 1.65);
    addBox(glow, front[0], front[1], front[2], 3.4, 1.25, 0.14, i % 2 ? 0xffe4a0 : 0xaef4ff, 1, syaw);
    const awn = rotPt(sx, sz, syaw, 0, 3.15, 2.1);
    addBox(g, awn[0], awn[1], awn[2], 4.8, 0.28, 1.6, col, 1.04, syaw);
    const signBoard = rotPt(sx, sz, syaw, 0, 3.85, 1.72);
    addBox(g, signBoard[0], signBoard[1], signBoard[2], 3.9, 0.65, 0.14, WHITE, 1, syaw);
    addBox(g, sx, 3.45, sz, 4.7, 0.45, 3.5, col, 0.94, syaw);
    for (const stx of [-1.2, 0, 1.2]) {
      const stool = rotPt(sx, sz, syaw, stx, 0.95, 2.25);
      addCyl(g, stool[0], 0.7, stool[2], 0.24, 0.24, 0.55, 6, col);
    }
    addBox(farG, sx, 2.0, sz, 4.4, 2.8, 3.2, col, 1, syaw);
  });

  const cx = ca.lx;
  const cz = ca.lz;
  const cr = ca.radius;
  addCyl(g, cx, 0, cz, cr + 0.75, cr + 0.55, 0.55, 16, CREAM);
  addCyl(g, cx, 0.45, cz, cr + 0.82, cr + 0.82, 0.18, 16, GOLD, false, false);
  addCyl(g, cx, 5.2, cz, cr + 0.8, cr + 0.5, 0.85, 16, GOLD);
  for (let i = 0; i < 16; i++) {
    const a0 = (i / 16) * Math.PI * 2;
    const a1 = ((i + 1) / 16) * Math.PI * 2;
    const p0 = /** @type {V3} */ ([cx + Math.cos(a0) * (cr + 0.8), 6.05, cz + Math.sin(a0) * (cr + 0.8)]);
    const p1 = /** @type {V3} */ ([cx + Math.cos(a1) * (cr + 0.8), 6.05, cz + Math.sin(a1) * (cr + 0.8)]);
    g.tri(p1, p0, [cx, 9.8, cz], i % 2 ? RED : CREAM, 1.02);
    farG.tri(p1, p0, [cx, 9.6, cz], i % 2 ? RED : CREAM, 1);
    const midA = (a0 + a1) * 0.5;
    addBox(g, cx + Math.cos(midA) * (cr + 0.65), 4.95, cz + Math.sin(midA) * (cr + 0.65), 0.3, 0.48, 2.1, i % 2 ? RED : WHITE, 1, -midA);
    if (i % 2 === 0) glow.ellipsoid(p0[0], 5.3, p0[2], 0.22, 0.22, 0.22, 5, 3, 0xffe490);
  }
  addCyl(g, cx, 9.6, cz, 0.22, 0.05, 1.8, 6, GOLD);
  const cAcc = new GeoAcc();
  addCyl(cAcc, 0, 0.55, 0, 1.15, 0.92, 4.7, 10, CREAM);
  addCyl(cAcc, 0, 0.55, 0, 1.2, 1.2, 0.35, 10, GOLD, false, false);
  for (let i = 0; i < ca.horses; i++) {
    const a = (i / ca.horses) * Math.PI * 2;
    const hx = Math.cos(a) * (cr - 1.4);
    const hz = Math.sin(a) * (cr - 1.4);
    addCyl(cAcc, hx, 0.55, hz, 0.07, 0.07, 4.65, 5, GOLD);
    cAcc.ellipsoid(hx, 2.0 + (i % 2) * 0.45, hz, 0.35, 0.42, 0.85, 6, 4, COLORS[i % COLORS.length]);
  }
  const cMesh = makeMoverMesh(ctx, cAcc, cx, 0, cz, false);
  movers.push({ obj: cMesh, update: (t) => { cMesh.rotation.y = t * 0.5; } });

  for (const [fx, fz, fi] of flags) {
    addCyl(g, fx, 0, fz, 0.14, 0.08, 10.2, 5, WHITE);
    g.ellipsoid(fx, 10.32, fz, 0.18, 0.18, 0.18, 5, 3, GOLD);
    const col = COLORS[fi % COLORS.length];
    g.tri([fx, 10.0, fz], [fx + 2.8, 9.15, fz + 0.35], [fx, 8.2, fz], col, 1.02);
    g.tri([fx, 8.2, fz], [fx + 2.8, 9.15, fz + 0.35], [fx, 10.0, fz], col, 0.9);
  }
  for (const sx of [-5.2, 5.2]) {
    addCyl(g, bw.lx + sx, 0, bw.lz - bw.len * 0.52, 0.42, 0.36, 7.6, 7, RED);
  }
  addBox(g, bw.lx, 7.4, bw.lz - bw.len * 0.52, 11.4, 1.15, 0.65, CYAN, 1, 0);
  addBox(glow, bw.lx, 7.4, bw.lz - bw.len * 0.52 - 0.36, 9.8, 0.55, 0.12, 0xffe698, 1, 0);

  addFlatQuad(g, pond.lx, pond.lz, pond.w, pond.len, 0.12, 0x165670, 1, 0);
  for (const sx of [-1, 1]) {
    addBox(g, pond.lx + sx * (pond.w * 0.5 + 0.45), 0.25, pond.lz, 0.9, 0.5, pond.len + 1.8, 0x9c968a, 0.95, 0);
    addBox(g, pond.lx, 0.25, pond.lz + sx * (pond.len * 0.5 + 0.45), pond.w + 1.8, 0.5, 0.9, 0x9c968a, 0.98, 0);
  }
  g.lathe(pond.lx, 0.12, pond.lz, [[2.6, 0], [2.4, 0.75], [0.8, 1.2], [0.45, 2.3], [0, 2.4]], 10, CREAM);
  glow.ellipsoid(pond.lx, 3.2, pond.lz, 0.75, 1.25, 0.75, 6, 4, 0x98eeff);
  void farGlow;
}

/** @type {Record<string, IsleBuilder>} */
const BUILDERS = {
  'wind-farm': buildWindFarm,
  'fish-market': buildFishMarket,
  'sea-shrine': buildSeaShrine,
  'ferry-port': buildFerryPort,
  'seaside-park': buildSeasidePark,
};

/**
 * Registers an island builder (used by `build-isles-west.js` without editing `build-isles.js`).
 * @param {string} id @param {IsleBuilder} fn
 */
export function registerIsleBuilder(id, fn) {
  BUILDERS[id] = fn;
}

/** @param {string} id */
export function hasIsleBuilder(id) {
  return !!BUILDERS[id];
}

export function listIsleBuilders() {
  return Object.keys(BUILDERS);
}

/**
 * Builds all registered islands in `data.entries`, with near/far LOD meshes, baked lighting,
 * works-yard name signs, shared boat instances, and one update/step controller sleeping past 1.5 km.
 * @param {IslesData} data
 * @param {LightGrid | null} [grid]
 * @param {{ uTime?: { value: number }, uStorm?: { value: number } } | null} [oceanUniforms]
 */
export function buildIsles(data, grid = null, oceanUniforms = null) {
  const group = new THREE.Group();
  group.name = 'isles';
  /** @type {{ entry: IsleEntry, root: THREE.Group, near: THREE.Group, far: THREE.Group, center: THREE.Vector3, active: boolean, nearTris: number, farTris: number, movers: { obj: THREE.Object3D, update: (t: number) => void }[] }[]} */
  const records = [];
  const grain = grainTexture();
  const solidMat = psxLambert({ vertexColors: true, baked: true, side: THREE.DoubleSide, ...(grain ? { map: grain } : {}) });
  const glowMat = psxBasic({ vertexColors: true, lit: true, side: THREE.DoubleSide });
  /** @type {THREE.Material[]} */
  const ownedMats = [solidMat, glowMat];
  /** @type {THREE.BufferGeometry[]} */
  const ownedGeos = [];
  /** @type {THREE.Texture[]} */
  const ownedTex = [];

  for (const entry of [...data.entries, ...(data.wonders ?? [])]) {
    const fn = BUILDERS[entry.id];
    if (!fn) continue;
    const g = new GeoAcc();
    const glow = new GeoAcc();
    const farG = new GeoAcc();
    const farGlow = new GeoAcc();
    /** @type {{ obj: THREE.Object3D, update: (t: number) => void }[]} */
    const movers = [];
    const matrix = new THREE.Matrix4().makeRotationY(entry.yaw).setPosition(entry.x, entry.y, entry.z);
    /** @type {IsleBuildCtx} */
    const ctx = { g, glow, farG, farGlow, movers, entry, matrix, ownedGeos, ownedMats };
    addIsleBase(ctx);
    fn(ctx);

    const solidGeo = grid ? bakeGeometry(g.build(matrix, false), grid) : g.build(matrix, true);
    const glowGeo = glow.build(matrix, false);
    const farSolidGeo = grid ? bakeGeometry(farG.build(matrix, false), grid) : farG.build(matrix, true);
    const farGlowGeo = farGlow.build(matrix, false);
    planarUv(solidGeo);
    planarUv(farSolidGeo);
    ownedGeos.push(solidGeo, glowGeo, farSolidGeo, farGlowGeo);

    const root = new THREE.Group();
    root.name = `isle-${entry.id}`;
    const near = new THREE.Group();
    near.name = `isle-${entry.id}-near`;
    const far = new THREE.Group();
    far.name = `isle-${entry.id}-far`;
    const solidMesh = new THREE.Mesh(solidGeo, solidMat);
    solidMesh.name = `${entry.id}-solid`;
    const glowMesh = new THREE.Mesh(glowGeo, glowMat);
    glowMesh.name = `${entry.id}-glow`;
    near.add(solidMesh, glowMesh);

    const signTex = makeSignTexture(entry.sign);
    if (signTex) {
      ownedTex.push(signTex);
      const signMat = psxBasic({ map: signTex, lit: true, side: THREE.DoubleSide });
      ownedMats.push(signMat);
      const sg = new THREE.PlaneGeometry(7.6, 2.25);
      ownedGeos.push(sg);
      const signObj = new THREE.Mesh(sg, signMat);
      const localMat = new THREE.Matrix4().makeRotationY(entry.sign.yaw).setPosition(entry.sign.lx, entry.sign.y + 3.65, entry.sign.lz);
      const face = new THREE.Matrix4().makeTranslation(0, 0, 0.21);
      signObj.applyMatrix4(matrix.clone().multiply(localMat).multiply(face));
      signObj.name = `${entry.id}-sign`;
      near.add(signObj);
    }

    const moveWrap = new THREE.Group();
    moveWrap.name = `${entry.id}-moving`;
    moveWrap.applyMatrix4(matrix);
    for (const m of movers) moveWrap.add(m.obj);
    near.add(moveWrap);

    const farSolid = new THREE.Mesh(farSolidGeo, solidMat);
    farSolid.name = `${entry.id}-far-solid`;
    const farGlowMesh = new THREE.Mesh(farGlowGeo, glowMat);
    farGlowMesh.name = `${entry.id}-far-glow`;
    far.add(farSolid, farGlowMesh);
    far.visible = false;

    root.add(near, far);
    group.add(root);

    records.push({
      entry, root, near, far,
      center: new THREE.Vector3(entry.x, entry.y, entry.z),
      active: true,
      nearTris: Math.round((g.pos.length + glow.pos.length) / 9),
      farTris: Math.round((farG.pos.length + farGlow.pos.length) / 9),
      movers,
    });
  }

  let boatsGroup = null;
  if (data.boats?.length) {
    const builtBoats = buildBoats(data.boats, oceanUniforms);
    boatsGroup = builtBoats.group;
    boatsGroup.name = 'isles-boats';
    group.add(boatsGroup);
  }

  let simTime = 0;

  /** @param {number} dt */
  function step(dt) {
    simTime += dt;
    for (const r of records) {
      if (!r.active) continue;
      for (const m of r.movers) m.update(simTime);
    }
  }

  /** @param {THREE.Camera} camera @param {number} [dt] */
  function update(camera, dt) {
    const p = _v.copy(camera.position);
    for (const r of records) {
      const d = Math.hypot(p.x - r.center.x, p.z - r.center.z);
      const vis = d <= ISLE_LIMITS.dropDist;
      r.root.visible = vis;
      if (!vis) { r.active = false; continue; }
      const isFar = d > ISLE_LIMITS.farDist;
      r.near.visible = !isFar;
      r.far.visible = isFar;
      r.active = d <= ISLE_LIMITS.sleepDist;
    }
    if (dt) step(dt);
  }

  function dispose() {
    group.parent?.remove(group);
    for (const g of ownedGeos) g.dispose();
    for (const m of ownedMats) m.dispose();
    for (const t of ownedTex) t.dispose();
  }

  step(0);
  return { group, boats: boatsGroup, islands: records, step, update, dispose };
}

/** Shared helpers exported for `build-isles-west.js`. */
export const ISLE_KIT = {
  rotPt, addBox, addCyl, addFlatQuad, addTetrapod, addGroundPad,
  addSeawallRuns, addSmallBuilding, addIsleLamp, addIsleTree, makeMoverMesh,
};
