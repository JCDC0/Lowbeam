/**
 * Draws the island's rivers, elevated lakes, and waterfalls (rock wall, arched strands,
 * foaming foot, plunge pool, and mist puffs from `src/render/puffs.js`).
 */

import * as THREE from 'three';
import { bakeGeometry } from '../render/bake.js';
import { psxLambert } from '../render/psx.js';
import { Puffs } from '../render/puffs.js';
import { canvasTexture, makeCanvas } from '../render/textures.js';
import { makeRng } from '../core/rng.js';
import { fallArc, fallWallProfile } from './waters.js';

/** @typedef {import('./waters.js').Waters} Waters */
/** @typedef {import('./waters.js').FallWater} FallWater */

const NEAR = 620;
const DEEP = new THREE.Color(0x35565a);
const LAKE_DEEP = new THREE.Color(0x28474c);
const LAKE_EDGE = new THREE.Color(0x4f7276);
const WHITE_WATER = new THREE.Color(0xe2eef0);
const FALL_TOP = new THREE.Color(0x9fd0da);
const FALL_FOOT = new THREE.Color(0xf2f9fb);
const ROCK_WET = new THREE.Color(0x1b2226);
const ROCK_MOSS = new THREE.Color(0x3f4742);
const ROCK_DRY = new THREE.Color(0x525149);

/** Streaks of foam on dark water, running along v. */
function waterTexture() {
  const [w, h] = [64, 256];
  const c = makeCanvas(w, h);
  const g = c.getContext('2d');
  g.fillStyle = '#8f9a9a';
  g.fillRect(0, 0, w, h);
  const rng = makeRng(41);
  for (let i = 0; i < 260; i++) {
    const x = rng.range(0, w);
    const y = rng.range(0, h);
    const l = rng.range(8, 60);
    g.fillStyle = rng.chance(0.5) ? `rgba(240,248,250,${rng.range(0.1, 0.5)})` : `rgba(40,58,64,${rng.range(0.1, 0.4)})`;
    for (const oy of [-h, 0, h]) g.fillRect(x, y + oy, rng.range(1, 3), l);
  }
  return canvasTexture(c, { repeat: true, smooth: true });
}

/** High-contrast vertical streaks for fast-falling waterfall strands. */
function fallTexture() {
  const [w, h] = [64, 256];
  const c = makeCanvas(w, h);
  const g = c.getContext('2d');
  g.fillStyle = '#9ec0c8';
  g.fillRect(0, 0, w, h);
  const rng = makeRng(73);
  for (let i = 0; i < 190; i++) {
    const x = rng.range(0, w);
    const y = rng.range(0, h);
    const l = rng.range(18, 76);
    g.fillStyle = rng.chance(0.62) ? `rgba(248,253,255,${rng.range(0.28, 0.8)})` : `rgba(54,82,92,${rng.range(0.15, 0.42)})`;
    for (const oy of [-h, 0, h]) g.fillRect(x, y + oy, rng.range(1, 4), l);
  }
  return canvasTexture(c, { repeat: true, smooth: true });
}

/** Deterministic coordinate hash in [-0.5, 0.5]. @param {number} a @param {number} b @param {number} seed */
function jitter(a, b, seed) {
  const s = Math.sin(a * 12.9898 + b * 78.233 + seed * 37.719) * 43758.5453;
  return (s - Math.floor(s)) - 0.5;
}

/** Triangle count for a mesh geometry. @param {THREE.BufferGeometry} geo */
const triCount = (geo) => (geo.index ? geo.index.count : geo.getAttribute('position').count) / 3;

export class WatersView {
  /**
   * @param {Waters} waters
   * @param {import('../render/bake.js').LightGrid} grid
   */
  constructor(waters, grid) {
    this.waters = waters;
    this.group = new THREE.Group();
    this.group.name = 'waters';
    /** @type {{ mesh: THREE.Object3D, x: number, z: number, reach: number }[]} */
    this.parts = [];
    this.stats = { rivers: 0, lakes: 0, falls: 0, triangles: 0 };
    this.waterMap = waterTexture();
    this.fallMap = fallTexture();
    this.mist = waters.falls.length ? new Puffs(this.group, { smoke: 90, fire: 0, embers: 0 }) : null;
    this._mistDebt = 0;
    this._dtPending = 0;
    this._time = 0;
    /** @type {THREE.Mesh[]} */
    this._crowns = [];
    this.addRivers(grid);
    this.addLakes(grid);
    this.addFalls(grid);
  }

  /** @param {THREE.Object3D} mesh @param {number[][]} spots */
  put(mesh, spots) {
    const xs = spots.map((p) => p[0]);
    const zs = spots.map((p) => p[1]);
    const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
    this.parts.push({ mesh, x: (x0 + x1) / 2, z: (z0 + z1) / 2, reach: Math.hypot(x1 - x0, z1 - z0) / 2 });
    this.group.add(mesh);
  }

  /** @param {import('../render/bake.js').LightGrid} grid */
  addRivers(grid) {
    const mat = psxLambert({ map: this.waterMap, vertexColors: true, baked: true, wet: true, mirror: true, side: THREE.DoubleSide });
    for (const w of this.waters.rivers) {
      const pos = [];
      const clr = [];
      const uv = [];
      const idx = [];
      let v = 0;
      const col = new THREE.Color();
      w.points.forEach((p, i) => {
        if (i) v += Math.hypot(p.x - w.points[i - 1].x, p.y - w.points[i - 1].y, p.z - w.points[i - 1].z) / 22;
        col.copy(DEEP).lerp(WHITE_WATER, Math.min(1, Math.max(0, (p.fall - 0.05) * 3.2)));
        for (const out of [-p.half[0], 0, p.half[1]]) {
          pos.push(p.x + p.nx * out, p.y, p.z + p.nz * out);
          clr.push(col.r, col.g, col.b);
          uv.push(out / 9, v);
        }
        if (i) for (const k of [0, 1]) idx.push(i * 3 + k - 3, i * 3 + k, i * 3 + k + 1, i * 3 + k - 3, i * 3 + k + 1, i * 3 + k - 2);
      });
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(clr, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      geo.setIndex(idx);
      geo.computeVertexNormals();
      const n = geo.getAttribute('normal');
      for (let i = 0; i < n.count; i++) if (n.getY(i) < 0) n.setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i));
      const mesh = new THREE.Mesh(bakeGeometry(geo, grid), mat);
      mesh.name = `river-${w.id || 'stream'}`;
      this.stats.rivers++;
      this.stats.triangles += triCount(geo);
      this.put(mesh, w.points.map((p) => [p.x, p.z]));
    }
  }

  /** @param {import('../render/bake.js').LightGrid} grid */
  addLakes(grid) {
    const mat = psxLambert({ map: this.waterMap, vertexColors: true, baked: true, wet: true, mirror: true, side: THREE.DoubleSide });
    for (const lake of this.waters.lakes) {
      const pos = [lake.x, lake.level, lake.z];
      const clr = [LAKE_DEEP.r, LAKE_DEEP.g, LAKE_DEEP.b];
      const uv = [0, 0];
      const idx = [];
      const ring = lake.polygon?.length
        ? lake.polygon
        : Array.from({ length: 28 }, (_, i) => {
            const a = (i / 28) * Math.PI * 2;
            return [lake.x + Math.cos(a) * lake.r, lake.z + Math.sin(a) * lake.r];
          });
      ring.forEach(([x, z], i) => {
        pos.push(x, lake.level, z);
        clr.push(LAKE_EDGE.r, LAKE_EDGE.g, LAKE_EDGE.b);
        uv.push((x - lake.x) / 24, (z - lake.z) / 24);
        idx.push(0, i + 1, ((i + 1) % ring.length) + 1);
      });
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(clr, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      geo.setIndex(idx);
      geo.computeVertexNormals();
      const n = geo.getAttribute('normal');
      for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0);
      const mesh = new THREE.Mesh(bakeGeometry(geo, grid), mat);
      mesh.name = `lake-${lake.id || 'basin'}`;
      this.stats.lakes++;
      this.stats.triangles += triCount(geo);
      this.put(mesh, ring);
    }
  }

  /** @param {import('../render/bake.js').LightGrid} grid */
  addFalls(grid) {
    const rockMat = psxLambert({ vertexColors: true, baked: true, side: THREE.DoubleSide });
    const strandMat = psxLambert({
      map: this.fallMap,
      vertexColors: true,
      emissive: 0x1c2b30,
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
    });
    const poolMat = psxLambert({ map: this.waterMap, vertexColors: true, baked: true, wet: true, mirror: true, side: THREE.DoubleSide });
    const foamMat = psxLambert({ vertexColors: true, emissive: 0x243034, side: THREE.DoubleSide });
    for (const fall of this.waters.falls) {
      this.addFallWall(fall, rockMat, grid);
      this.addFallStrands(fall, strandMat);
      this.addFallPool(fall, poolMat, foamMat, grid);
      this.stats.falls++;
    }
  }

  /**
   * Stepped and undercut faceted rock wall behind a waterfall.
   * @param {FallWater} fall @param {THREE.Material} mat @param {import('../render/bake.js').LightGrid} grid
   */
  addFallWall(fall, mat, grid) {
    const profile = fallWallProfile(fall);
    const cols = 12;
    const rows = profile.steps.length;
    const pos = [];
    const clr = [];
    const idx = [];
    const col = new THREE.Color();
    const toWorld = (/** @type {number} */ lx, /** @type {number} */ ly, /** @type {number} */ lz) => [
      fall.x + fall.rx * lx + fall.fx * lz,
      fall.foot + ly,
      fall.z + fall.rz * lx + fall.fz * lz,
    ];
    for (let r = 0; r < rows; r++) {
      const step = profile.steps[r];
      const vNorm = r / (rows - 1);
      for (let c = 0; c <= cols; c++) {
        const uNorm = c / cols - 0.5;
        const lx = uNorm * profile.halfW * 2;
        const edge = Math.abs(uNorm) * 2;
        // Horseshoe bowl curves the flanking walls forward around the plunge pool.
        const wing = edge * edge * 4.4;
        const jz = jitter(c, r, fall.x) * (r === rows - 1 ? 0.6 : 1.7);
        const jy = r === 0 || r === rows - 1 ? 0 : jitter(c, r, fall.z + 7) * 0.85;
        // Deepest undercut stays under the central water sheet.
        const centerCut = Math.max(0, 1 - edge * 1.45) * (1 - Math.abs(vNorm - 0.35) * 1.6);
        const lz = step.z + wing - Math.max(0, centerCut) * 1.8 + jz;
        const ly = step.y + jy;
        const [wx, wy, wz] = toWorld(lx, ly, lz);
        pos.push(wx, wy, wz);
        const wet = Math.max(0, Math.min(1, 1 - edge * 0.75)) * (1 - Math.max(0, vNorm - 0.65) * 1.4);
        col.copy(ROCK_DRY).lerp(ROCK_MOSS, Math.max(0, Math.min(1, 0.35 + edge * 0.45))).lerp(ROCK_WET, wet);
        const shade = 0.84 + (jitter(c, r, 19) + 0.5) * 0.28;
        clr.push(col.r * shade, col.g * shade, col.b * shade);
      }
    }
    const stride = cols + 1;
    for (let r = 0; r < rows - 1; r++) {
      for (let c = 0; c < cols; c++) {
        const a = r * stride + c;
        const b = a + 1;
        const d = a + stride;
        const e = d + 1;
        idx.push(a, b, e, a, e, d);
      }
    }
    // Side wing aprons close the flank walls back into the hillside.
    for (const side of [-1, 1]) {
      const c = side < 0 ? 0 : cols;
      const lx = side * profile.halfW;
      const base = pos.length / 3;
      for (let r = 0; r < rows; r++) {
        const step = profile.steps[r];
        const [wx, wy, wz] = toWorld(lx + side * 2.5, step.y, -11.8);
        pos.push(wx, wy, wz);
        clr.push(ROCK_MOSS.r * 0.85, ROCK_MOSS.g * 0.85, ROCK_MOSS.b * 0.85);
      }
      for (let r = 0; r < rows - 1; r++) {
        const f0 = r * stride + c;
        const f1 = (r + 1) * stride + c;
        const b0 = base + r;
        const b1 = base + r + 1;
        idx.push(f0, b0, b1, f0, b1, f1);
      }
    }
    let geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(clr, 3));
    geo.setIndex(idx);
    geo = geo.toNonIndexed();
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(bakeGeometry(geo, grid), mat);
    mesh.name = `fall-wall-${fall.id}`;
    this.stats.triangles += triCount(geo);
    this.put(mesh, [[fall.x - profile.halfW, fall.z - 12], [fall.x + profile.halfW, fall.z + 6]]);
  }

  /**
   * 3 to 7 arched water strands leaving the rock lip with vertical streak scrolling.
   * @param {FallWater} fall @param {THREE.Material} mat
   */
  addFallStrands(fall, mat) {
    const pos = [];
    const clr = [];
    const uv = [];
    const idx = [];
    const col = new THREE.Color();
    let base = 0;
    for (let s = 0; s < fall.strands; s++) {
      const arc = fallArc(fall, s, 14);
      for (let i = 0; i < arc.length; i++) {
        const pt = arc[i];
        col.copy(FALL_TOP).lerp(FALL_FOOT, Math.min(1, pt.t * 1.15));
        const arch = 0.22 + pt.t * 0.14;
        for (let k = -1; k <= 1; k++) {
          const out = k * pt.w * 0.5;
          const bulge = k === 0 ? arch : 0;
          pos.push(
            pt.x + fall.rx * out + fall.fx * bulge,
            pt.y,
            pt.z + fall.rz * out + fall.fz * bulge,
          );
          clr.push(col.r, col.g, col.b);
          uv.push(s * 0.37 + (k + 1) * 0.45, pt.t * 2.8);
        }
        if (i > 0) {
          const r0 = base + (i - 1) * 3;
          const r1 = base + i * 3;
          for (const k of [0, 1]) idx.push(r0 + k, r1 + k, r1 + k + 1, r0 + k, r1 + k + 1, r0 + k + 1);
        }
      }
      base += arc.length * 3;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(clr, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = `fall-strands-${fall.id}`;
    this.stats.triangles += triCount(geo);
    this.put(mesh, [[fall.x, fall.z], [fall.poolX, fall.poolZ]]);
  }

  /**
   * Plunge pool disc and foaming white base crown where the strands hit.
   * @param {FallWater} fall @param {THREE.Material} poolMat @param {THREE.Material} foamMat @param {import('../render/bake.js').LightGrid} grid
   */
  addFallPool(fall, poolMat, foamMat, grid) {
    const segs = 24;
    const pos = [fall.poolX, fall.foot + 0.04, fall.poolZ];
    const clr = [WHITE_WATER.r, WHITE_WATER.g, WHITE_WATER.b];
    const uv = [0, 0];
    const idx = [];
    const col = new THREE.Color();
    for (let ring = 1; ring <= 2; ring++) {
      const r = fall.poolRadius * (ring === 1 ? 0.48 : 1);
      col.copy(ring === 1 ? WHITE_WATER : DEEP);
      for (let i = 0; i < segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        const x = fall.poolX + Math.cos(a) * r;
        const z = fall.poolZ + Math.sin(a) * r;
        pos.push(x, fall.foot + 0.04, z);
        clr.push(col.r, col.g, col.b);
        uv.push((x - fall.poolX) / 14, (z - fall.poolZ) / 14);
      }
    }
    for (let i = 0; i < segs; i++) {
      const next = (i + 1) % segs;
      idx.push(0, 1 + i, 1 + next);
      const a = 1 + i;
      const b = 1 + next;
      const c = 1 + segs + i;
      const d = 1 + segs + next;
      idx.push(a, c, d, a, d, b);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(clr, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const n = geo.getAttribute('normal');
    for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0);
    const pool = new THREE.Mesh(bakeGeometry(geo, grid), poolMat);
    pool.name = `fall-pool-${fall.id}`;
    this.stats.triangles += triCount(geo);
    this.put(pool, [[fall.poolX - fall.poolRadius, fall.poolZ - fall.poolRadius], [fall.poolX + fall.poolRadius, fall.poolZ + fall.poolRadius]]);

    const impactX = fall.x + fall.fx * Math.min(fall.poolRadius * 0.65, 6.2);
    const impactZ = fall.z + fall.fz * Math.min(fall.poolRadius * 0.65, 6.2);
    const cSegs = 16;
    const cPos = [];
    const cClr = [];
    const cIdx = [];
    for (let i = 0; i < cSegs; i++) {
      const a = (i / cSegs) * Math.PI * 2;
      const innerR = fall.width * 0.34;
      const outerR = fall.width * 0.72 + (jitter(i, 1, fall.x) + 0.5) * 1.4;
      const h = 0.45 + (jitter(i, 2, fall.z) + 0.5) * 0.65;
      cPos.push(Math.cos(a) * innerR, h, Math.sin(a) * innerR);
      cPos.push(Math.cos(a) * outerR, 0.06, Math.sin(a) * outerR);
      cClr.push(FALL_FOOT.r, FALL_FOOT.g, FALL_FOOT.b, WHITE_WATER.r, WHITE_WATER.g, WHITE_WATER.b);
      const b0 = i * 2;
      const b1 = ((i + 1) % cSegs) * 2;
      cIdx.push(b0, b0 + 1, b1 + 1, b0, b1 + 1, b1);
    }
    let cGeo = new THREE.BufferGeometry();
    cGeo.setAttribute('position', new THREE.Float32BufferAttribute(cPos, 3));
    cGeo.setAttribute('color', new THREE.Float32BufferAttribute(cClr, 3));
    cGeo.setIndex(cIdx);
    cGeo = cGeo.toNonIndexed();
    cGeo.computeVertexNormals();
    const crown = new THREE.Mesh(cGeo, foamMat);
    crown.position.set(impactX, fall.foot, impactZ);
    crown.name = `fall-foam-${fall.id}`;
    this._crowns.push(crown);
    this.stats.triangles += triCount(cGeo);
    this.put(crown, [[impactX, impactZ]]);
  }

  /** @param {number} dt */
  step(dt) {
    this._time += dt;
    this.waterMap.offset.y = (this.waterMap.offset.y - dt * 0.16) % 1;
    this.fallMap.offset.y = (this.fallMap.offset.y - dt * 1.85) % 1;
    this._dtPending = Math.min(0.1, this._dtPending + dt);
  }

  /** Per frame. @param {THREE.Camera} camera @param {ReturnType<typeof import('../render/daylight.js').skyLook>} look */
  update(camera, look) {
    const eye = camera.position;
    for (const p of this.parts) p.mesh.visible = Math.hypot(p.x - eye.x, p.z - eye.z) < NEAR + p.reach;
    for (let i = 0; i < this._crowns.length; i++) {
      const c = this._crowns[i];
      if (!c.visible) continue;
      const pulse = 1 + Math.sin(this._time * 5.2 + i) * 0.08;
      c.scale.set(pulse, 1 + Math.sin(this._time * 7.1 + i * 2) * 0.16, pulse);
    }
    if (!this.mist) return;
    const dt = this._dtPending;
    this._dtPending = 0;
    if (dt <= 0) return;
    let active = false;
    this.mist.setKey(look.lightDir, look.keyColor);
    for (const fall of this.waters.falls) {
      if (Math.hypot(fall.poolX - eye.x, fall.poolZ - eye.z) >= NEAR) continue;
      active = true;
      this._mistDebt += dt * 13;
      const impactX = fall.x + fall.fx * Math.min(fall.poolRadius * 0.65, 6.2);
      const impactZ = fall.z + fall.fz * Math.min(fall.poolRadius * 0.65, 6.2);
      while (this._mistDebt >= 1) {
        this._mistDebt -= 1;
        this.mist.smoke({
          x: impactX + (Math.random() - 0.5) * fall.width * 0.85,
          y: fall.foot + 0.5 + Math.random() * 0.8,
          z: impactZ + (Math.random() - 0.5) * fall.width * 0.5,
          vx: fall.fx * (1.2 + Math.random() * 1.4),
          vy: 1.5 + Math.random() * 1.4,
          vz: fall.fz * (1.2 + Math.random() * 1.4),
          life: 2.3,
          s0: 1.8,
          s1: 5.8,
          alpha: 0.34,
          c0: [0.85, 0.91, 0.95],
          c1: [0.92, 0.95, 0.98],
          groundY: fall.foot,
          drag: 1.25,
        });
      }
    }
    if (active || this.mist.counts.smoke > 0) this.mist.step(dt);
  }
}
