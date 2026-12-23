/**
 * Tree meshes: nine forest species plus street zelkova and ginkgo, built from tapered trunks,
 * limbs and cutout leaf-clump cards whose normals point outward from the crown center and whose
 * vertex colors darken toward the middle and bottom (to 45 %). Each species has three seeded
 * shapes; chunks past 170 m switch to a two-card silhouette cross with 20 m of hysteresis.
 */

import * as THREE from 'three';
import { MeshBuilder } from '../render/builder.js';
import { psxLambert } from '../render/psx.js';
import { FAR_SIZE, FOLIAGE_TILES, farTreeAtlas, farUv, foliageAtlas, foliageUv } from '../render/foliage.js';
import { makeRng } from '../core/rng.js';
import { TREE, TREE_COUNT } from './forest.js';

/** @typedef {import('./forest.js').Tree} Tree */
/** @typedef {import('../render/foliage.js').FoliageTile} FoliageTile */
/** @typedef {[number, number, number]} V3 */
/** @typedef {{ minX: number, maxX: number, minY: number, maxY: number, minZ: number, maxZ: number, halfW: number }} TreeBounds */
/** @typedef {{ wood: THREE.BufferGeometry | null, leaf: THREE.BufferGeometry | null, bounds: TreeBounds, crownCenter: V3 | null, tile: FoliageTile | null }} SpeciesParts */

/** Side of a square tree chunk, meters. */
export const TREE_CHUNK = 250;
/** Far two-card cross switch distance and hysteresis return distance, meters. */
export const FAR_SWITCH = 170;
export const NEAR_SWITCH = 150;
/** Outer chunk visibility range matching world.js (`FOG.far + 180`). */
export const TREE_DRAW = 600;
/** Number of seeded shape variants per species. */
export const TREE_VARIANTS = 3;
/** Far-atlas indices for street trees placed by greenery.js. */
export const STREET_SPECIES = { zelkova: 9, ginkgo: 10 };

const TILE_INDEX = Object.fromEntries(FOLIAGE_TILES.map((t, i) => [t, i]));
const _col = new THREE.Color();
const _eul = new THREE.Euler();
const _q = new THREE.Quaternion();
const _v = new THREE.Vector3();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _t = new THREE.Vector3();
const _u = new THREE.Vector3();
const _w = new THREE.Vector3();

/** The cards of a tree's crown overlap by this much more than laid out. */
const GROW = 1.55;
/** Meters added to a chunk's distance, measured to its nearest edge: full trees to 100 m whichever chunk they stand in. */
const EDGE = 70;

/** Accumulates cutout leaf quads with explicit outward crown normals and depth darkening. */
export class CardBuilder {
  /** @param {number} [grow] how much larger than asked each card is, so that a crown closes */
  constructor(grow = 1) {
    this.grow = grow;
    /** @type {number[]} */
    this.pos = [];
    /** @type {number[]} */
    this.nrm = [];
    /** @type {number[]} */
    this.col = [];
    /** @type {number[]} */
    this.uv = [];
  }

  /**
   * @param {number} cx @param {number} cy @param {number} cz
   * @param {number} w @param {number} h
   * @param {number} yaw @param {number} pitch @param {number} roll
   * @param {FoliageTile} tile @param {number} colorHex
   * @param {V3} crownCenter @param {number} crownRadius @param {number} crownBottom @param {number} crownTop
   * @param {{ outward?: boolean, darken?: boolean, upOnly?: boolean }} [opts]
   */
  card(cx, cy, cz, w, h, yaw, pitch, roll, tile, colorHex, crownCenter, crownRadius, crownBottom, crownTop, opts = {}) {
    const { outward = true, darken = true, upOnly = false } = opts;
    const hw = w * 0.5 * this.grow;
    const hh = h * 0.5 * this.grow;
    const [u0, v0, u1, v1] = foliageUv(TILE_INDEX[tile]);
    _q.setFromEuler(_eul.set(pitch, yaw, roll, 'YXZ'));
    _col.set(colorHex);
    // Greens are lifted so that a wood still shows at dusk.
    if (this.grow > 1 && _col.g > _col.r) _col.multiplyScalar(1.7);
    /** @type {[number, number, number, number, number][]} */
    const local = [
      [-hw, -hh, 0, u0, v0],
      [hw, -hh, 0, u1, v0],
      [hw, hh, 0, u1, v1],
      [-hw, hh, 0, u0, v1],
    ];
    const verts = local.map(([lx, ly, lz, u, v]) => {
      _v.set(lx, ly, lz).applyQuaternion(_q);
      const wx = cx + _v.x;
      const wy = cy + _v.y;
      const wz = cz + _v.z;
      let nx = 0;
      let ny = 1;
      let nz = 0;
      if (upOnly) {
        nx = 0;
        ny = 1;
        nz = 0;
      } else if (outward) {
        nx = wx - crownCenter[0];
        ny = wy - crownCenter[1];
        nz = wz - crownCenter[2];
        const l = Math.hypot(nx, ny, nz);
        if (l > 1e-4) {
          nx /= l;
          ny /= l;
          nz /= l;
        } else {
          nx = 0;
          ny = 1;
          nz = 0;
        }
      }
      let shade = 1;
      if (darken) {
        const dist = Math.hypot(wx - crownCenter[0], wy - crownCenter[1], wz - crownCenter[2]);
        const radial = Math.min(1, dist / Math.max(0.1, crownRadius));
        const height = Math.min(1, Math.max(0, (wy - crownBottom) / Math.max(0.1, crownTop - crownBottom)));
        shade = 0.45 + 0.55 * (0.5 * radial + 0.5 * height);
      }
      return {
        x: wx, y: wy, z: wz,
        nx, ny, nz,
        r: _col.r * shade, g: _col.g * shade, b: _col.b * shade,
        u, v,
      };
    });
    for (const idx of [0, 1, 2, 0, 2, 3]) {
      const vt = verts[idx];
      this.pos.push(vt.x, vt.y, vt.z);
      this.nrm.push(vt.nx, vt.ny, vt.nz);
      this.col.push(vt.r, vt.g, vt.b);
      this.uv.push(vt.u, vt.v);
    }
  }

  isEmpty() {
    return this.pos.length === 0;
  }

  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.pos), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(this.nrm), 3));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(this.col), 3));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(this.uv), 2));
    g.computeBoundingSphere();
    return g;
  }
}

/**
 * Adds a tapered open cylinder running straight from `p0` to `p1`.
 * @param {MeshBuilder} b @param {V3} p0 @param {V3} p1
 * @param {number} r0 @param {number} r1 @param {number} sides
 * @param {number} [c0] @param {number} [c1]
 */
function tube(b, p0, p1, r0, r1, sides, c0, c1) {
  _a.set(p0[0], p0[1], p0[2]);
  _b.set(p1[0], p1[1], p1[2]);
  _t.subVectors(_b, _a);
  if (_t.lengthSq() < 1e-8) return;
  _t.normalize();
  if (Math.abs(_t.y) < 0.9) _u.set(0, 1, 0);
  else _u.set(1, 0, 0);
  _w.crossVectors(_t, _u).normalize();
  _u.crossVectors(_w, _t).normalize();
  const part = b.part('wood');
  const col0 = c0 !== undefined ? new THREE.Color(c0) : b.color.clone();
  const col1 = c1 !== undefined ? new THREE.Color(c1) : col0;
  /** @type {V3[]} */
  const ring0 = [];
  /** @type {V3[]} */
  const ring1 = [];
  for (let i = 0; i < sides; i++) {
    const ang = (i / sides) * Math.PI * 2;
    const cs = Math.cos(ang);
    const sn = Math.sin(ang);
    ring0.push([
      p0[0] + (_u.x * cs + _w.x * sn) * r0,
      p0[1] + (_u.y * cs + _w.y * sn) * r0,
      p0[2] + (_u.z * cs + _w.z * sn) * r0,
    ]);
    ring1.push([
      p1[0] + (_u.x * cs + _w.x * sn) * r1,
      p1[1] + (_u.y * cs + _w.y * sn) * r1,
      p1[2] + (_u.z * cs + _w.z * sn) * r1,
    ]);
  }
  const pushVert = (/** @type {V3} */ p, /** @type {THREE.Color} */ c, /** @type {number} */ u, /** @type {number} */ v) => {
    part.pos.push(p[0], p[1], p[2]);
    part.col.push(c.r, c.g, c.b);
    part.uv.push(u, v);
  };
  for (let i = 0; i < sides; i++) {
    const j = (i + 1) % sides;
    const u0 = i / sides;
    const u1 = (i + 1) / sides;
    pushVert(ring0[i], col0, u0, 0);
    pushVert(ring1[i], col1, u0, 1);
    pushVert(ring1[j], col1, u1, 1);
    pushVert(ring0[i], col0, u0, 0);
    pushVert(ring1[j], col1, u1, 1);
    pushVert(ring0[j], col0, u1, 0);
  }
}

/**
 * Adds a tapering 3-sided tip segment (3 triangles) from `p0` to `p1` for bowing bamboo tops.
 * @param {MeshBuilder} b @param {V3} p0 @param {V3} p1 @param {number} r0 @param {number} c0 @param {number} c1
 */
function taperTip(b, p0, p1, r0, c0, c1) {
  _a.set(p0[0], p0[1], p0[2]);
  _b.set(p1[0], p1[1], p1[2]);
  _t.subVectors(_b, _a).normalize();
  if (Math.abs(_t.y) < 0.9) _u.set(0, 1, 0);
  else _u.set(1, 0, 0);
  _w.crossVectors(_t, _u).normalize();
  _u.crossVectors(_w, _t).normalize();
  const part = b.part('wood');
  const col0 = new THREE.Color(c0);
  const col1 = new THREE.Color(c1);
  /** @type {V3[]} */
  const ring = [];
  for (let i = 0; i < 3; i++) {
    const ang = (i / 3) * Math.PI * 2;
    const cs = Math.cos(ang);
    const sn = Math.sin(ang);
    ring.push([
      p0[0] + (_u.x * cs + _w.x * sn) * r0,
      p0[1] + (_u.y * cs + _w.y * sn) * r0,
      p0[2] + (_u.z * cs + _w.z * sn) * r0,
    ]);
  }
  const pushVert = (/** @type {V3} */ p, /** @type {THREE.Color} */ c) => {
    part.pos.push(p[0], p[1], p[2]);
    part.col.push(c.r, c.g, c.b);
    part.uv.push(0, 0);
  };
  for (let i = 0; i < 3; i++) {
    const j = (i + 1) % 3;
    pushVert(ring[i], col0);
    pushVert(p1, col1);
    pushVert(ring[j], col0);
  }
}

/** @param {THREE.BufferGeometry | null} wood @param {THREE.BufferGeometry | null} leaf @returns {TreeBounds} */
function measureBounds(wood, leaf) {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const g of [wood, leaf]) {
    if (!g) continue;
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      const y = p.getY(i);
      const z = p.getZ(i);
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      if (z < minZ) minZ = z;
      if (z > maxZ) maxZ = z;
    }
  }
  if (!Number.isFinite(minX)) return { minX: -1, maxX: 1, minY: 0, maxY: 1, minZ: -1, maxZ: 1, halfW: 1 };
  const halfW = Math.max(Math.abs(minX), Math.abs(maxX), Math.abs(minZ), Math.abs(maxZ), 0.25);
  return { minX, maxX, minY: Math.min(0, minY), maxY, minZ, maxZ, halfW };
}

/** @param {MeshBuilder} wood @param {CardBuilder} leaf @param {V3 | null} crownCenter @param {FoliageTile | null} tile @returns {SpeciesParts} */
function finish(wood, leaf, crownCenter, tile) {
  const wg = wood.isEmpty() ? null : wood.geometry().geometry;
  const lg = leaf.isEmpty() ? null : leaf.geometry();
  return { wood: wg, leaf: lg, bounds: measureBounds(wg, lg), crownCenter, tile };
}

/**
 * Builds one species shape variant (`0..2`).
 * @param {number} kind 0..8 matching TREE
 * @param {number} variant 0..2
 * @returns {SpeciesParts}
 */
function buildForestSpecies(kind, variant) {
  const rng = makeRng(1100 + kind * 313 + variant * 1009);
  const w = new MeshBuilder();
  const l = new CardBuilder(GROW);

  if (kind === TREE.spruce) {
    const h = rng.range(7.2, 8.2);
    const leanX = rng.range(-0.18, 0.18);
    const leanZ = rng.range(-0.18, 0.18);
    tube(w, [0, 0, 0], [leanX * 0.5, h * 0.48, leanZ * 0.5], 0.21, 0.13, 5, 0x352418, 0x453020);
    tube(w, [leanX * 0.5, h * 0.48, leanZ * 0.5], [leanX, h, leanZ], 0.13, 0.04, 5, 0x453020, 0x4f3826);
    const tiers = 6;
    const crownCenter = /** @type {V3} */ ([leanX * 0.5, h * 0.5, leanZ * 0.5]);
    const greens = [0x1c3621, 0x224228, 0x2a4f30];
    for (let t = 0; t < tiers; t++) {
      const f = t / (tiers - 1);
      const ty = 1.55 + f * (h - 2.05);
      const r = (1 - f * 0.86) * 2.3;
      const cw = (1 - f * 0.68) * 2.5;
      const ch = (1 - f * 0.46) * 2.0;
      const yawOff = t * 0.62 + rng.range(-0.15, 0.15);
      const tx = leanX * (ty / h);
      const tz = leanZ * (ty / h);
      for (let i = 0; i < 5; i++) {
        const a = yawOff + (i / 5) * Math.PI * 2 + rng.range(-0.12, 0.12);
        const cx = tx + Math.sin(a) * r * 0.72;
        const cz = tz + Math.cos(a) * r * 0.72;
        const pitch = 0.68 - f * 0.26 + rng.range(-0.08, 0.08);
        l.card(cx, ty, cz, cw, ch, a, pitch, rng.range(-0.18, 0.18), 'cedar', rng.pick(greens), crownCenter, 2.8, 1.0, h + 0.5);
      }
    }
    return finish(w, l, crownCenter, 'cedar');
  }

  if (kind === TREE.broadleaf) {
    const k1x = rng.range(-0.22, 0.22);
    const k1z = rng.range(-0.22, 0.22);
    const k2x = k1x + rng.range(-0.18, 0.18);
    const k2z = k1z + rng.range(-0.18, 0.18);
    tube(w, [0, 0, 0], [k1x, 1.35, k1z], 0.25, 0.19, 6, 0x3b2a19, 0x4f3a24);
    tube(w, [k1x, 1.35, k1z], [k2x, 2.65, k2z], 0.19, 0.12, 6, 0x4f3a24, 0x59422a);
    const crownCenter = /** @type {V3} */ ([k2x, 3.65, k2z]);
    const greens = [0x335224, 0x3d612a, 0x2a451f, 0x486d32];
    const baseA = rng.range(0, Math.PI * 2);
    /** @type {V3[]} */
    const clumps = [];
    for (let i = 0; i < 3; i++) {
      const a = baseA + (i / 3) * Math.PI * 2 + rng.range(-0.25, 0.25);
      const tip = /** @type {V3} */ ([k2x + Math.sin(a) * 1.18, rng.range(3.35, 3.75), k2z + Math.cos(a) * 1.18]);
      tube(w, [k2x, 2.45, k2z], tip, 0.1, 0.045, 4, 0x4f3a24, 0x5e472d);
      clumps.push([k2x + Math.sin(a) * 1.25, rng.range(3.45, 3.9), k2z + Math.cos(a) * 1.25]);
    }
    clumps.push([k2x, 4.55, k2z]);
    clumps.forEach(([cx, cy, cz], idx) => {
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + idx * 0.7 + rng.range(-0.28, 0.28);
        const rad = i === 0 ? 0.12 : rng.range(0.32, 0.56);
        const px = cx + Math.sin(a) * rad;
        const pz = cz + Math.cos(a) * rad;
        const py = idx < 3 ? cy + rng.range(-0.18, 0.45) : cy + rng.range(-0.2, 0.35);
        const pitch = idx < 3 && i % 2 === 0 ? rng.range(1.05, 1.32) : rng.range(-0.35, 0.55);
        const cw = rng.range(1.75, 2.1);
        const ch = rng.range(1.55, 1.9);
        l.card(px, Math.max(2.95, py), pz, cw, ch, a, pitch, rng.range(-0.35, 0.35), 'broad', rng.pick(greens), crownCenter, 2.6, 2.2, 5.5);
      }
    });
    return finish(w, l, crownCenter, 'broad');
  }

  if (kind === TREE.sugi) {
    const h = rng.range(11.0, 12.2);
    const lx = rng.range(-0.16, 0.16);
    const lz = rng.range(-0.16, 0.16);
    tube(w, [0, 0, 0], [lx * 0.45, h * 0.5, lz * 0.45], 0.28, 0.18, 5, 0x3d281a, 0x523724);
    tube(w, [lx * 0.45, h * 0.5, lz * 0.45], [lx, h, lz], 0.18, 0.05, 5, 0x523724, 0x5d3e29);
    const tiers = 7;
    const crownCenter = /** @type {V3} */ ([lx * 0.5, h * 0.58, lz * 0.5]);
    const greens = [0x17322a, 0x1e3f34, 0x244a3c];
    for (let t = 0; t < tiers; t++) {
      const f = t / (tiers - 1);
      const ty = 2.75 + f * (h - 3.3);
      const r = (1 - f * 0.84) * 2.0;
      const cw = (1 - f * 0.66) * 2.2;
      const ch = (1 - f * 0.44) * 2.05;
      const yawOff = t * 0.55 + rng.range(-0.14, 0.14);
      const tx = lx * (ty / h);
      const tz = lz * (ty / h);
      for (let i = 0; i < 5; i++) {
        const a = yawOff + (i / 5) * Math.PI * 2 + rng.range(-0.12, 0.12);
        const cx = tx + Math.sin(a) * r * 0.7;
        const cz = tz + Math.cos(a) * r * 0.7;
        const pitch = 0.74 - f * 0.26 + rng.range(-0.08, 0.08);
        l.card(cx, ty, cz, cw, ch, a, pitch, rng.range(-0.15, 0.15), 'cedar', rng.pick(greens), crownCenter, 2.4, 2.0, h + 0.4);
      }
    }
    return finish(w, l, crownCenter, 'cedar');
  }

  if (kind === TREE.birch) {
    const h = rng.range(5.8, 6.6);
    const kx = rng.range(-0.16, 0.16);
    const kz = rng.range(-0.16, 0.16);
    const tx = kx + rng.range(-0.18, 0.18);
    const tz = kz + rng.range(-0.18, 0.18);
    tube(w, [0, 0, 0], [kx, h * 0.45, kz], 0.13, 0.1, 5, 0xcac6ba, 0xdcd8cc);
    tube(w, [kx, h * 0.45, kz], [tx, h * 0.88, tz], 0.1, 0.045, 5, 0xdcd8cc, 0xe4e0d5);
    w.setColor(0x282622);
    for (const [fy, ang] of [[0.14, 0.4], [0.29, 2.5], [0.46, 1.2], [0.64, 4.1]]) {
      const mx = kx * Math.min(1, fy / 0.45);
      const mz = kz * Math.min(1, fy / 0.45);
      const r = 0.138 - fy * 0.065;
      const sx = Math.sin(ang);
      const sz = Math.cos(ang);
      const px = sz * 0.07;
      const pz = -sx * 0.07;
      const y = h * fy;
      w.quad('wood', [mx + sx * r + px, y - 0.05, mz + sz * r + pz], [mx + sx * r - px, y - 0.05, mz + sz * r - pz], [mx + sx * r - px, y + 0.06, mz + sz * r - pz], [mx + sx * r + px, y + 0.06, mz + sz * r + pz]);
    }
    const baseA = rng.range(0, Math.PI * 2);
    for (let i = 0; i < 2; i++) {
      const a = baseA + i * 2.8 + rng.range(-0.3, 0.3);
      tube(w, [kx, h * 0.48, kz], [kx + Math.sin(a) * 0.85, h * (0.72 + i * 0.06), kz + Math.cos(a) * 0.85], 0.045, 0.02, 4, 0xd8d4c8, 0xc8c4b8);
    }
    const crownCenter = /** @type {V3} */ ([tx * 0.6, h * 0.72, tz * 0.6]);
    const greens = [0x74a046, 0x84b050, 0x628c3a];
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + rng.range(-0.3, 0.3);
      const f = i / 11;
      const rad = rng.range(0.35, 1.05) * (1 - f * 0.35);
      const cy = h * 0.56 + f * (h * 0.42);
      const cw = rng.range(0.95, 1.32);
      const ch = rng.range(0.92, 1.25);
      l.card(tx * 0.6 + Math.sin(a) * rad, cy, tz * 0.6 + Math.cos(a) * rad, cw, ch, a, rng.range(-0.55, 0.55), rng.range(-0.4, 0.4), 'broad', rng.pick(greens), crownCenter, 1.85, h * 0.48, h + 0.5);
    }
    return finish(w, l, crownCenter, 'broad');
  }

  if (kind === TREE.maple) {
    const mx = rng.range(-0.14, 0.14);
    const mz = rng.range(-0.14, 0.14);
    tube(w, [0, 0, 0], [mx, 1.05, mz], 0.25, 0.2, 6, 0x332417, 0x422f1e);
    tube(w, [mx, 1.05, mz], [mx * 1.4, 2.05, mz * 1.4], 0.2, 0.14, 6, 0x422f1e, 0x4b3623);
    const baseA = rng.range(0, Math.PI * 2);
    for (let i = 0; i < 4; i++) {
      const a = baseA + (i / 4) * Math.PI * 2 + rng.range(-0.28, 0.28);
      tube(w, [mx, 1.35 + (i % 2) * 0.25, mz], [mx + Math.sin(a) * 1.45, 2.45 + (i % 2) * 0.35, mz + Math.cos(a) * 1.45], 0.1, 0.04, 4, 0x422f1e, 0x523b26);
    }
    const crownCenter = /** @type {V3} */ ([mx, 3.3, mz]);
    const autumn = [0xc2341a, 0xd4521c, 0xa82616, 0xe07824];
    const layers = [
      { y: 2.55, n: 7, r: 1.35, cw: 1.78, ch: 1.5 },
      { y: 3.45, n: 6, r: 1.02, cw: 1.65, ch: 1.4 },
      { y: 4.35, n: 5, r: 0.62, cw: 1.42, ch: 1.25 },
    ];
    for (const layer of layers) {
      for (let i = 0; i < layer.n; i++) {
        const a = baseA + (i / layer.n) * Math.PI * 2 + layer.y * 0.6 + rng.range(-0.22, 0.22);
        const rad = layer.r * rng.range(0.68, 1.06);
        l.card(
          mx + Math.sin(a) * rad,
          layer.y + rng.range(-0.14, 0.14),
          mz + Math.cos(a) * rad,
          layer.cw,
          layer.ch,
          a,
          rng.range(0.95, 1.38),
          rng.range(-0.22, 0.22),
          'maple',
          rng.pick(autumn),
          crownCenter,
          2.6,
          2.1,
          4.9,
        );
      }
    }
    return finish(w, l, crownCenter, 'maple');
  }

  if (kind === TREE.pine) {
    const p1 = /** @type {V3} */ ([rng.range(-0.55, -0.25), 1.9, rng.range(-0.2, 0.2)]);
    const p2 = /** @type {V3} */ ([p1[0] + rng.range(0.55, 0.95), 3.7, p1[2] + rng.range(-0.25, 0.25)]);
    const p3 = /** @type {V3} */ ([p2[0] + rng.range(-0.5, -0.2), 5.35, p2[2] + rng.range(-0.2, 0.2)]);
    tube(w, [0, 0, 0], p1, 0.26, 0.2, 5, 0x362619, 0x453121);
    tube(w, p1, p2, 0.2, 0.14, 5, 0x453121, 0x4e3725);
    tube(w, p2, p3, 0.14, 0.08, 5, 0x4e3725, 0x573e29);
    const padBases = [
      { from: p1, tip: /** @type {V3} */ ([p1[0] - 1.25, 3.25, p1[2] + 0.55]) },
      { from: p2, tip: /** @type {V3} */ ([p2[0] + 1.35, 4.25, p2[2] - 0.5]) },
      { from: p2, tip: /** @type {V3} */ ([p2[0] - 0.55, 5.05, p2[2] - 1.15]) },
      { from: p3, tip: /** @type {V3} */ ([p3[0] + 0.35, 5.95, p3[2] + 0.55]) },
    ];
    const crownCenter = /** @type {V3} */ ([0, 4.55, 0]);
    const greens = [0x204026, 0x294e2e, 0x315a34];
    for (const pad of padBases) {
      tube(w, pad.from, pad.tip, 0.095, 0.04, 3, 0x453121, 0x543c27);
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + rng.range(-0.25, 0.25);
        const rad = rng.range(0.32, 0.62);
        l.card(
          pad.tip[0] + Math.sin(a) * rad,
          pad.tip[1] + rng.range(-0.08, 0.12),
          pad.tip[2] + Math.cos(a) * rad,
          rng.range(1.42, 1.72),
          rng.range(1.28, 1.56),
          a,
          rng.range(1.22, 1.48),
          rng.range(-0.15, 0.15),
          'pine',
          rng.pick(greens),
          crownCenter,
          2.6,
          2.8,
          6.4,
        );
      }
    }
    return finish(w, l, crownCenter, 'pine');
  }

  if (kind === TREE.bamboo) {
    const crownCenter = /** @type {V3} */ ([0, 5.8, 0]);
    const leafCols = [0x4c7a2e, 0x5b8a36, 0x3f6825];
    const stalkCols = [0x7c9c44, 0x89a84d, 0x70903c];
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2 + rng.range(-0.32, 0.32);
      const d = i === 0 ? 0.08 : rng.range(0.28, 0.78);
      const bx = Math.cos(a) * d;
      const bz = Math.sin(a) * d;
      const h = rng.range(6.2, 8.6);
      const bow = rng.range(0.65, 1.25);
      const mid = /** @type {V3} */ ([bx + Math.cos(a) * bow * 0.25, h * 0.56, bz + Math.sin(a) * bow * 0.25]);
      const tip = /** @type {V3} */ ([bx + Math.cos(a) * bow, h, bz + Math.sin(a) * bow]);
      const sc = rng.pick(stalkCols);
      tube(w, [bx, 0, bz], mid, 0.062, 0.048, 3, sc, 0x455624);
      taperTip(w, mid, tip, 0.048, 0x94b258, 0x628032);
      for (let c = 0; c < 2; c++) {
        const t = c === 0 ? 0.78 : 0.96;
        const px = mid[0] + (tip[0] - mid[0]) * t;
        const py = mid[1] + (tip[1] - mid[1]) * t;
        const pz = mid[2] + (tip[2] - mid[2]) * t;
        l.card(
          px + rng.range(-0.22, 0.22),
          py - rng.range(0.25, 0.58),
          pz + rng.range(-0.22, 0.22),
          rng.range(1.25, 1.62),
          rng.range(1.5, 1.88),
          a + rng.range(-0.8, 0.8),
          rng.range(0.22, 0.58),
          rng.range(-0.2, 0.2),
          'bamboo',
          rng.pick(leafCols),
          crownCenter,
          2.2,
          3.8,
          8.8,
        );
      }
    }
    return finish(w, l, crownCenter, 'bamboo');
  }

  if (kind === TREE.shrub) {
    const crownCenter = /** @type {V3} */ ([0, 0.5, 0]);
    const greens = [0x2a4822, 0x34582a, 0x223b1c];
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2 + rng.range(-0.3, 0.3);
      const rad = i === 0 ? 0 : rng.range(0.3, 0.72);
      l.card(
        Math.sin(a) * rad,
        i === 0 ? 0.72 : rng.range(0.45, 0.68),
        Math.cos(a) * rad,
        rng.range(1.0, 1.35),
        rng.range(0.85, 1.15),
        a,
        i === 0 ? 0.85 : rng.range(-0.35, 0.65),
        rng.range(-0.3, 0.3),
        'broad',
        rng.pick(greens),
        crownCenter,
        1.25,
        0,
        1.3,
      );
    }
    return finish(w, l, crownCenter, 'broad');
  }

  const m1 = /** @type {V3} */ ([rng.range(-0.14, 0.14), 2.5, rng.range(-0.14, 0.14)]);
  const m2 = /** @type {V3} */ ([m1[0] + rng.range(-0.18, 0.18), 5.2, m1[2] + rng.range(-0.18, 0.18)]);
  tube(w, [0, 0, 0], m1, 0.27, 0.15, 8, 0x3c342b, 0x4c4237);
  tube(w, m1, m2, 0.15, 0.06, 5, 0x4c4237, 0x5c5042);
  const limbs = [
    { h: 0.36, a: 0.6, len: 1.4, up: 0.75 },
    { h: 0.5, a: 2.3, len: 1.65, up: 0.85 },
    { h: 0.64, a: 4.1, len: 1.3, up: 0.9 },
    { h: 0.74, a: 5.5, len: 1.25, up: 0.78 },
    { h: 0.86, a: 1.4, len: 1.0, up: 0.95 },
  ];
  for (const lb of limbs) {
    const f = lb.h;
    const base = /** @type {V3} */ ([m2[0] * f, 5.2 * f, m2[2] * f]);
    const ang = lb.a + rng.range(-0.28, 0.28);
    const tip = /** @type {V3} */ ([base[0] + Math.sin(ang) * lb.len, base[1] + lb.up, base[2] + Math.cos(ang) * lb.len]);
    tube(w, base, tip, 0.065, 0.02, 3, 0x54473a, 0x625344);
  }
  return finish(w, l, null, null);
}

/**
 * Builds street zelkova or street ginkgo shape variant (`0..2`).
 * @param {'zelkova' | 'ginkgo'} kind
 * @param {number} variant 0..2
 * @returns {SpeciesParts}
 */
function buildStreetSpecies(kind, variant) {
  const rng = makeRng((kind === 'zelkova' ? 4200 : 4700) + variant * 1009);
  const w = new MeshBuilder();
  const l = new CardBuilder(GROW);
  w.setColor(0x34322e);
  w.quad('wood', [-0.6, 0.02, 0.6], [0.6, 0.02, 0.6], [0.6, 0.02, -0.6], [-0.6, 0.02, -0.6]);

  if (kind === 'zelkova') {
    tube(w, [0, 0, 0], [0, 2.4, 0], 0.2, 0.16, 6, 0x3b2f24, 0x4f4031);
    const crownCenter = /** @type {V3} */ ([0, 5.15, 0]);
    const greens = [0x3b682c, 0x467635, 0x51823e];
    const baseA = rng.range(0, Math.PI * 2);
    for (let i = 0; i < 5; i++) {
      const a = baseA + (i / 5) * Math.PI * 2 + rng.range(-0.18, 0.18);
      const spread = rng.range(1.25, 1.58);
      const tip = /** @type {V3} */ ([Math.sin(a) * spread, rng.range(4.8, 5.45), Math.cos(a) * spread]);
      tube(w, [0, 2.35, 0], tip, 0.1, 0.045, 5, 0x4f4031, 0x5e4c3a);
    }
    for (let i = 0; i < 18; i++) {
      const f = i / 17;
      const tierY = 4.2 + f * 2.55;
      const vaseR = 0.65 + Math.pow(f, 0.65) * 1.38;
      const a = baseA + i * 2.39996 + rng.range(-0.22, 0.22);
      const rad = i >= 14 ? rng.range(0.15, 0.85) : vaseR * rng.range(0.75, 1.05);
      const pitch = i >= 14 ? rng.range(0.9, 1.3) : rng.range(-0.28, 0.52);
      l.card(
        Math.sin(a) * rad,
        tierY + rng.range(-0.22, 0.22),
        Math.cos(a) * rad,
        rng.range(1.55, 1.98),
        rng.range(1.38, 1.75),
        a,
        pitch,
        rng.range(-0.28, 0.28),
        'zelkova',
        rng.pick(greens),
        crownCenter,
        2.6,
        3.5,
        7.4,
      );
    }
    return finish(w, l, crownCenter, 'zelkova');
  }

  tube(w, [0, 0, 0], [0, 2.6, 0], 0.19, 0.14, 6, 0x443a30, 0x55493c);
  tube(w, [0, 2.6, 0], [0, 6.2, 0], 0.14, 0.05, 6, 0x55493c, 0x625446);
  const baseA = rng.range(0, Math.PI * 2);
  for (let i = 0; i < 4; i++) {
    const a = baseA + (i / 4) * Math.PI * 2 + rng.range(-0.2, 0.2);
    const by = 2.85 + i * 0.62;
    tube(w, [0, by, 0], [Math.sin(a) * 0.72, by + 0.55, Math.cos(a) * 0.72], 0.075, 0.03, 4, 0x55493c, 0x645648);
  }
  const crownCenter = /** @type {V3} */ ([0, 4.9, 0]);
  const golds = [0xd8a81e, 0xcc9a18, 0xc19013, 0xb8860f];
  for (let i = 0; i < 16; i++) {
    const f = i / 15;
    const cy = 2.85 + f * 4.15;
    const coneR = (1 - f * 0.78) * 1.38;
    const a = baseA + i * 2.39996 + rng.range(-0.2, 0.2);
    const rad = coneR * rng.range(0.55, 0.95);
    const cw = (1 - f * 0.42) * 1.65;
    const ch = (1 - f * 0.34) * 1.55;
    l.card(
      Math.sin(a) * rad,
      cy,
      Math.cos(a) * rad,
      cw,
      ch,
      a,
      0.38 - f * 0.15 + rng.range(-0.18, 0.18),
      rng.range(-0.25, 0.25),
      'ginkgo',
      rng.pick(golds),
      crownCenter,
      2.3,
      2.3,
      7.6,
    );
  }
  return finish(w, l, crownCenter, 'ginkgo');
}

/** @type {Map<string, SpeciesParts>} */
const partsCache = new Map();

/**
 * Cached geometry parts for one forest species (`0..8`) and shape variant (`0..2`).
 * @param {number} kind @param {number} [variant]
 * @returns {SpeciesParts}
 */
export function treeVariantParts(kind, variant = 0) {
  const v = ((variant % TREE_VARIANTS) + TREE_VARIANTS) % TREE_VARIANTS;
  const key = `f-${kind}-${v}`;
  let out = partsCache.get(key);
  if (!out) {
    out = buildForestSpecies(kind, v);
    partsCache.set(key, out);
  }
  return out;
}

/**
 * Cached geometry parts for a street species (`zelkova` or `ginkgo`) and shape variant (`0..2`).
 * @param {'zelkova' | 'ginkgo'} kind @param {number} [variant]
 * @returns {SpeciesParts}
 */
export function streetTreeParts(kind, variant = 0) {
  const v = ((variant % TREE_VARIANTS) + TREE_VARIANTS) % TREE_VARIANTS;
  const key = `s-${kind}-${v}`;
  let out = partsCache.get(key);
  if (!out) {
    out = buildStreetSpecies(kind, v);
    partsCache.set(key, out);
  }
  return out;
}

/**
 * Combines wood and leaf BufferGeometries into one multi-group BufferGeometry (keeping leaf normals).
 * @param {THREE.BufferGeometry | null} wood @param {THREE.BufferGeometry | null} leaf
 */
export function mergePartsGeometry(wood, leaf) {
  const list = [wood, leaf].filter(Boolean);
  let count = 0;
  for (const g of list) count += g.attributes.position.count;
  const pos = new Float32Array(count * 3);
  const nrm = new Float32Array(count * 3);
  const col = new Float32Array(count * 3);
  const uv = new Float32Array(count * 2);
  const out = new THREE.BufferGeometry();
  let o = 0;
  list.forEach((g, gi) => {
    const n = g.attributes.position.count;
    pos.set(g.attributes.position.array, o * 3);
    nrm.set(g.attributes.normal.array, o * 3);
    col.set(g.attributes.color.array, o * 3);
    uv.set(g.attributes.uv.array, o * 2);
    out.addGroup(o, n, gi);
    o += n;
  });
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  out.computeBoundingSphere();
  return out;
}

/** The nine species as combined geometries (variant 0), in the order of TREE. */
export function treeGeometries() {
  const out = [];
  for (let k = 0; k < TREE_COUNT; k++) {
    const parts = treeVariantParts(k, 0);
    out.push(mergePartsGeometry(parts.wood, parts.leaf));
  }
  return out;
}

/**
 * Builds the 4-triangle two-card cross for a far tree silhouette whose painted region matches `bounds`.
 * @param {number} index far atlas tile index (0..10)
 * @param {TreeBounds} bounds
 */
export function farCardGeometry(index, bounds) {
  const { tile, pad } = FAR_SIZE;
  const scale = tile / (tile - pad * 2);
  const hw = bounds.halfW * scale;
  const spanH = Math.max(0.1, bounds.maxY - bounds.minY);
  const padY = spanH * (pad / (tile - pad * 2));
  const y0 = bounds.minY - padY;
  const y1 = bounds.maxY + padY;
  const [u0, v0, u1, v1] = farUv(index);
  const pos = new Float32Array([
    -hw, y0, 0, hw, y0, 0, hw, y1, 0,
    -hw, y0, 0, hw, y1, 0, -hw, y1, 0,
    0, y0, -hw, 0, y0, hw, 0, y1, hw,
    0, y0, -hw, 0, y1, hw, 0, y1, -hw,
  ]);
  const nrm = new Float32Array([
    -0.6, 0.55, 0.58, 0.6, 0.55, 0.58, 0.6, 0.72, 0.35,
    -0.6, 0.55, 0.58, 0.6, 0.72, 0.35, -0.6, 0.72, 0.35,
    0.58, 0.55, -0.6, 0.58, 0.55, 0.6, 0.35, 0.72, 0.6,
    0.58, 0.55, -0.6, 0.35, 0.72, 0.6, 0.35, 0.72, -0.6,
  ]);
  const uv = new Float32Array([
    u0, v0, u1, v0, u1, v1,
    u0, v0, u1, v1, u0, v1,
    u0, v0, u1, v0, u1, v1,
    u0, v0, u1, v1, u0, v1,
  ]);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.computeBoundingSphere();
  return geo;
}

/** @type {THREE.BufferGeometry[]} */
const farGeoCache = [];

/**
 * Returns the cached far two-card cross geometry for species index `0..10`.
 * @param {number} index
 */
export function farTreeGeometry(index) {
  let g = farGeoCache[index];
  if (!g) {
    const parts = index === STREET_SPECIES.zelkova
      ? streetTreeParts('zelkova', 0)
      : index === STREET_SPECIES.ginkgo
        ? streetTreeParts('ginkgo', 0)
        : treeVariantParts(index, 0);
    g = farCardGeometry(index, parts.bounds);
    farGeoCache[index] = g;
  }
  return g;
}

/** @type {{ wood: THREE.Material, leaf: THREE.Material, far: THREE.Material } | null} */
let matCache = null;

/** Shared cached materials for tree trunks, cutout leaf cards and far silhouette crosses. */
export function treeMaterials() {
  if (!matCache) {
    /** @type {import('../render/foliage.js').FarTreeSpec[]} */
    const specs = [];
    for (let k = 0; k < TREE_COUNT; k++) {
      const p = treeVariantParts(k, 0);
      specs.push({ index: k, tile: p.tile, wood: p.wood, leaf: p.leaf, bounds: p.bounds });
    }
    const z = streetTreeParts('zelkova', 0);
    specs.push({ index: STREET_SPECIES.zelkova, tile: z.tile, wood: z.wood, leaf: z.leaf, bounds: z.bounds });
    const gk = streetTreeParts('ginkgo', 0);
    specs.push({ index: STREET_SPECIES.ginkgo, tile: gk.tile, wood: gk.wood, leaf: gk.leaf, bounds: gk.bounds });

    matCache = {
      wood: psxLambert({ vertexColors: true }),
      leaf: psxLambert({ map: foliageAtlas(), alphaTest: 0.5, side: THREE.DoubleSide, vertexColors: true, leaf: true }),
      far: psxLambert({ map: farTreeAtlas(specs), alphaTest: 0.5, side: THREE.DoubleSide, leaf: true }),
    };
  }
  return matCache;
}

/**
 * Deterministic shape index `0..2` picked purely from a tree's or plant's own numbers.
 * @param {{ x: number, z: number, hue?: number, yaw?: number }} t
 */
export function treeVariant(t) {
  const s = Math.sin(t.x * 12.9898 + t.z * 78.233 + (t.hue ?? t.yaw ?? 0) * 37.719) * 43758.5453;
  return Math.floor((s - Math.floor(s)) * TREE_VARIANTS);
}

/**
 * Per-instance color: brightness from `tint`, and hue shifts for the species that have them.
 * @param {number} kind @param {number} tint @param {number} hue 0 to 1 @param {THREE.Color} out
 */
export function treeTint(kind, tint, hue, out) {
  if (kind === TREE.maple) {
    if (hue < 0.4) out.setRGB(1, 1, 1);
    else if (hue < 0.75) out.setRGB(1.05, 0.5, 0.45);
    else out.setRGB(1.1, 1.2, 0.5);
  } else if (kind === TREE.birch) out.setRGB(1, hue < 0.25 ? 1.1 : 1, hue < 0.25 ? 0.8 : 1);
  else if (kind === TREE.broadleaf) out.setRGB(hue < 0.2 ? 1.2 : 1, hue < 0.2 ? 1.2 : 1, hue < 0.2 ? 0.7 : 1);
  else out.setRGB(1, 1, 0.95);
  return out.multiplyScalar(tint);
}

/**
 * @typedef {THREE.LOD & {
 *   cx: number,
 *   cz: number,
 *   isFar: boolean,
 *   nearObj: THREE.Object3D,
 *   farObj: THREE.Object3D,
 *   setDistance: (dist: number) => void,
 * }} ChunkLOD
 */

/**
 * Creates a THREE.LOD that switches between full geometry and its two-card far cross at 170 m
 * with 20 m of hysteresis (`< 150 m` switches back near, `>= 600 m` hides both).
 * @param {number} cx @param {number} cz
 * @param {THREE.Object3D} nearObj @param {THREE.Object3D} farObj
 * @returns {ChunkLOD}
 */
export function createChunkLOD(cx, cz, nearObj, farObj) {
  const lod = /** @type {ChunkLOD} */ (new THREE.LOD());
  lod.cx = cx;
  lod.cz = cz;
  lod.isFar = false;
  lod.nearObj = nearObj;
  lod.farObj = farObj;
  lod.frustumCulled = false;
  lod.add(nearObj);
  lod.add(farObj);
  lod.setDistance = (dist) => {
    if (!lod.isFar && dist > FAR_SWITCH) lod.isFar = true;
    else if (lod.isFar && dist < NEAR_SWITCH) lod.isFar = false;
    const inRange = dist < TREE_DRAW;
    lod.nearObj.visible = inRange && !lod.isFar;
    lod.farObj.visible = inRange && lod.isFar;
  };
  lod.update = (camera) => {
    const p = camera.position;
    const half = TREE_CHUNK / 2;
    lod.setDistance(Math.hypot(Math.max(0, Math.abs(lod.cx - p.x) - half), Math.max(0, Math.abs(lod.cz - p.z) - half)) + EDGE);
  };
  lod.setDistance(0);
  return lod;
}

/**
 * Helper shared by buildTrees and buildGreenery: builds one ChunkLOD holding the up-to-three
 * near shape variants (wood + leaf) and one far two-card cross InstancedMesh for all items.
 * @param {string} name
 * @param {number} cx @param {number} cz
 * @param {number} farIndex
 * @param {SpeciesParts[]} variants
 * @param {{ x: number, y: number, z: number, yaw: number, sx: number, sy: number, sz: number, variant: number, color?: THREE.Color }[]} instances
 * @returns {{ lod: ChunkLOD, rep: THREE.InstancedMesh }}
 */
export function buildChunkLOD(name, cx, cz, farIndex, variants, instances) {
  const mats = treeMaterials();
  const nearGroup = new THREE.Group();
  nearGroup.name = `${name}-near`;
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const pos = new THREE.Vector3();
  const scl = new THREE.Vector3();

  /** @type {typeof instances[]} */
  const byVariant = Array.from({ length: TREE_VARIANTS }, () => []);
  for (const it of instances) byVariant[it.variant].push(it);

  byVariant.forEach((vList, vi) => {
    if (!vList.length) return;
    const parts = variants[vi];
    if (parts.wood) {
      const mesh = new THREE.InstancedMesh(parts.wood, mats.wood, vList.length);
      vList.forEach((it, i) => {
        q.setFromAxisAngle(up, it.yaw);
        mesh.setMatrixAt(i, m.compose(pos.set(it.x, it.y, it.z), q, scl.set(it.sx, it.sy, it.sz)));
        if (it.color) mesh.setColorAt(i, it.color);
      });
      mesh.computeBoundingSphere();
      mesh.name = `${name}-wood-${vi}`;
      nearGroup.add(mesh);
    }
    if (parts.leaf) {
      const mesh = new THREE.InstancedMesh(parts.leaf, mats.leaf, vList.length);
      vList.forEach((it, i) => {
        q.setFromAxisAngle(up, it.yaw);
        mesh.setMatrixAt(i, m.compose(pos.set(it.x, it.y, it.z), q, scl.set(it.sx, it.sy, it.sz)));
        if (it.color) mesh.setColorAt(i, it.color);
      });
      mesh.computeBoundingSphere();
      mesh.name = `${name}-leaf-${vi}`;
      nearGroup.add(mesh);
    }
  });

  const farMesh = new THREE.InstancedMesh(farTreeGeometry(farIndex), mats.far, instances.length);
  instances.forEach((it, i) => {
    q.setFromAxisAngle(up, it.yaw);
    farMesh.setMatrixAt(i, m.compose(pos.set(it.x, it.y, it.z), q, scl.set(it.sx, it.sy, it.sz)));
    if (it.color) farMesh.setColorAt(i, it.color);
  });
  farMesh.computeBoundingSphere();
  farMesh.name = `${name}-far`;

  const lod = createChunkLOD(cx, cz, nearGroup, farMesh);
  lod.name = name;
  return { lod, rep: farMesh };
}

/**
 * Places everything under `group` once and for all. Thousands of still objects are otherwise walked every frame,
 * hidden ones too, which cost more than drawing the trees.
 * @param {THREE.Group} group
 */
export function freeze(group) {
  group.updateMatrixWorld(true);
  group.updateMatrixWorld = () => {};
}

/**
 * Trees as instanced chunks with near leaf-card shapes and far two-card crosses.
 * @param {Tree[]} trees
 * @returns {{ group: THREE.Group, chunks: { mesh: THREE.Object3D, x: number, z: number }[] }}
 */
export function buildTrees(trees) {
  /** @type {Map<string, Tree[]>} */
  const buckets = new Map();
  for (const t of trees) {
    const key = `${Math.floor(t.x / TREE_CHUNK)},${Math.floor(t.z / TREE_CHUNK)},${t.kind}`;
    let list = buckets.get(key);
    if (!list) buckets.set(key, (list = []));
    list.push(t);
  }
  const group = new THREE.Group();
  group.name = 'trees';
  /** @type {{ mesh: THREE.Object3D, x: number, z: number }[]} */
  const chunks = [];
  const variantSets = Array.from({ length: TREE_COUNT }, (_, k) =>
    Array.from({ length: TREE_VARIANTS }, (__, v) => treeVariantParts(k, v)),
  );
  const rng = makeRng(9);
  for (const [key, list] of buckets) {
    const [cx, cz, kind] = key.split(',').map(Number);
    const midX = (cx + 0.5) * TREE_CHUNK;
    const midZ = (cz + 0.5) * TREE_CHUNK;
    const instances = list.map((t) => ({
      x: t.x,
      y: t.y,
      z: t.z,
      yaw: rng.range(0, Math.PI * 2),
      sx: t.s,
      sy: t.s * rng.range(0.9, 1.15),
      sz: t.s,
      variant: treeVariant(t),
      color: treeTint(kind, t.tint, t.hue, new THREE.Color()),
    }));
    const { lod } = buildChunkLOD(`trees-${kind}-${cx}-${cz}`, midX, midZ, kind, variantSets[kind], instances);
    group.add(lod);
    chunks.push({ mesh: lod, x: midX, z: midZ });
  }
  freeze(group);
  return { group, chunks };
}

export { TREE_COUNT };
