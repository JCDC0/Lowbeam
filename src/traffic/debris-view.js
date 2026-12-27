/**
 * Instanced renderer for detached car parts (`traffic/debris.js`): one draw call
 * per kind. Wheels reuse `spokedWheel` from `vehicles/bodies/fleet.js`; body panels
 * are bent vertex-colored sheets of 30 to 80 triangles tinted by each part's paint.
 * Parts dissolve cleanly via a 4x4 Bayer dither during their final 1 s fade.
 */

import * as THREE from 'three';
import { psxPhong } from '../render/psx.js';
import { smoothNormals } from '../render/builder.js';
import { Faces, spokedWheel, toModel } from '../vehicles/bodies/fleet.js';
import { DEBRIS } from './debris.js';

const KINDS = /** @type {const} */ (['wheel', 'bumper', 'hood', 'door', 'mirror', 'scrap']);
const _m = new THREE.Matrix4();
const _p = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _c = new THREE.Color();

/** Adds a 4x4 Bayer-dithered `aFade` dissolve on top of an already-patched PSX material. @param {THREE.Material} mat */
export function addFadeDither(mat) {
  const prev = mat.onBeforeCompile;
  const prevKey = mat.customProgramCacheKey ? mat.customProgramCacheKey() : '';
  mat.onBeforeCompile = (shader, renderer) => {
    prev.call(mat, shader, renderer);
    shader.vertexShader = 'attribute float aFade;\nvarying float vFade;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\nvFade = aFade;',
    );
    shader.fragmentShader = 'varying float vFade;\n' + shader.fragmentShader.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
if (vFade < 0.999) {
  ivec2 bxy = ivec2(mod(gl_FragCoord.xy, 4.0));
  int bidx = bxy.x + bxy.y * 4;
  float th = 0.0;
  if (bidx == 0) th = 0.0 / 16.0;
  else if (bidx == 1) th = 8.0 / 16.0;
  else if (bidx == 2) th = 2.0 / 16.0;
  else if (bidx == 3) th = 10.0 / 16.0;
  else if (bidx == 4) th = 12.0 / 16.0;
  else if (bidx == 5) th = 4.0 / 16.0;
  else if (bidx == 6) th = 14.0 / 16.0;
  else if (bidx == 7) th = 6.0 / 16.0;
  else if (bidx == 8) th = 3.0 / 16.0;
  else if (bidx == 9) th = 11.0 / 16.0;
  else if (bidx == 10) th = 1.0 / 16.0;
  else if (bidx == 11) th = 9.0 / 16.0;
  else if (bidx == 12) th = 15.0 / 16.0;
  else if (bidx == 13) th = 7.0 / 16.0;
  else if (bidx == 14) th = 13.0 / 16.0;
  else th = 5.0 / 16.0;
  if (vFade <= th + 0.01) discard;
}`,
    );
  };
  mat.customProgramCacheKey = () => `${prevKey}-debris-fade`;
  return mat;
}

/** Unit-radius (r = 1), unit-width (w = 1) spoked wheel centered at (0, 0, 0), axle on +X. */
function wheelGeometry() {
  const f = new Faces(0.5, 1.0);
  spokedWheel(f, 0, 0, 1.0, 1.0, 5);
  const model = toModel('debris-wheel', f.parts, { rim: 0xa2a6ae, tire: 0x161618, under: 0x0c0c0e, chrome: 0xbcc0c6 });
  const n = model.position.length / 3;
  const pos = new Float32Array(model.position.length);
  const col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    pos[i * 3] = model.position[i * 3];
    pos[i * 3 + 1] = model.position[i * 3 + 1] - 1.0;
    pos[i * 3 + 2] = model.position[i * 3 + 2];
  }
  const tmp = new THREE.Color();
  for (const grp of model.groups) {
    tmp.setHex(model.materials[grp.material].color);
    for (let i = grp.start; i < grp.start + grp.count; i++) {
      col[i * 3] = tmp.r;
      col[i * 3 + 1] = tmp.g;
      col[i * 3 + 2] = tmp.b;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  smoothNormals(g, 38);
  g.computeBoundingSphere();
  return g;
}

/**
 * Builds a double-sided bent sheet of `(nx * ny * 4)` triangles with vertex color
 * modulation (`outer` multiplied by `instanceColor`, `inner` darkened for underside).
 * @param {number} nx @param {number} ny @param {number} thick
 * @param {(u: number, v: number) => [number, number, number]} sample
 * @param {(u: number, v: number) => number} [outerShade]
 */
function bentSheet(nx, ny, thick, sample, outerShade = () => 1) {
  const pos = [];
  const col = [];
  const pushTri = (a, b, c, shade) => {
    pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    for (let k = 0; k < 3; k++) col.push(shade, shade, shade);
  };
  const grid = [];
  for (let i = 0; i <= nx; i++) {
    const row = [];
    for (let j = 0; j <= ny; j++) row.push(sample(i / nx, j / ny));
    grid.push(row);
  }
  const offset = (i, j) => {
    const a = grid[Math.min(nx, i + 1)][j];
    const b = grid[Math.max(0, i - 1)][j];
    const c = grid[i][Math.min(ny, j + 1)];
    const d = grid[i][Math.max(0, j - 1)];
    const tx = a[0] - b[0], ty = a[1] - b[1], tz = a[2] - b[2];
    const sx = c[0] - d[0], sy = c[1] - d[1], sz = c[2] - d[2];
    let ox = ty * sz - tz * sy, oy = tz * sx - tx * sz, oz = tx * sy - ty * sx;
    const len = Math.hypot(ox, oy, oz) || 1;
    ox /= len; oy /= len; oz /= len;
    const p = grid[i][j];
    return [p[0] - ox * thick, p[1] - oy * thick, p[2] - oz * thick];
  };
  const back = [];
  for (let i = 0; i <= nx; i++) {
    const row = [];
    for (let j = 0; j <= ny; j++) row.push(offset(i, j));
    back.push(row);
  }
  for (let i = 0; i < nx; i++) {
    for (let j = 0; j < ny; j++) {
      const a = grid[i][j], b = grid[i + 1][j], c = grid[i + 1][j + 1], d = grid[i][j + 1];
      const sh = outerShade((i + 0.5) / nx, (j + 0.5) / ny);
      pushTri(a, b, c, sh);
      pushTri(a, c, d, sh);
      const ba = back[i][j], bb = back[i + 1][j], bc = back[i + 1][j + 1], bd = back[i][j + 1];
      pushTri(ba, bc, bb, 0.18);
      pushTri(ba, bd, bc, 0.18);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  smoothNormals(g, 42);
  g.computeBoundingSphere();
  return g;
}

/** 56 triangles: curved crash-bent bumper bar. */
function bumperGeometry() {
  return bentSheet(7, 2, 0.032, (u, v) => {
    const s = u * 2 - 1;
    const x = s * 0.85;
    const z = (1 - s * s) * 0.14 - Math.exp(-((s + 0.25) ** 2) * 14) * 0.08 + Math.sin(u * 9.0) * 0.015;
    const y = (v * 2 - 1) * 0.13 + (v === 1 ? -0.02 : 0) + s * 0.025;
    return [x, y, z];
  }, (_u, v) => (v < 0.35 ? 0.32 : 1.0));
}

/** 64 triangles: buckled hood sheet with a crash crease. */
function hoodGeometry() {
  return bentSheet(4, 4, 0.022, (u, v) => {
    const sx = u * 2 - 1;
    const sz = v * 2 - 1;
    const crease = Math.exp(-((sz + 0.08) ** 2) * 12) * 0.14 * (1 - sx * sx * 0.35);
    const twist = sx * sz * 0.05;
    return [sx * 0.72, crease + twist - 0.035 + (1 - sx * sx) * 0.025, sz * 0.58];
  });
}

/** 64 triangles: dented door panel oriented thin along X (matches `debris.js`). */
function doorGeometry() {
  return bentSheet(4, 4, 0.024, (u, v) => {
    const sz = u * 2 - 1;
    const sy = v * 2 - 1;
    const dent = -Math.exp(-((sz - 0.15) ** 2 * 5 + (sy + 0.15) ** 2 * 4)) * 0.08;
    const curve = (1 - sy * sy) * 0.035;
    return [dent + curve, sy * 0.44, sz * 0.56];
  }, (_u, v) => (v > 0.72 ? 0.22 : 1.0));
}

/** 48 triangles: crumpled mirror housing shell with darkened glass side. */
function mirrorGeometry() {
  return bentSheet(4, 3, 0.022, (u, v) => {
    const sx = u * 2 - 1;
    const sy = v * 2 - 1;
    const curve = (1 - sx * sx * 0.5) * (1 - sy * sy * 0.35) * 0.07;
    return [sx * 0.12, sy * 0.078, curve - 0.02];
  }, (_u, _v) => 1.0);
}

/** 48 triangles: twisted jagged scrap sheet. */
function scrapGeometry() {
  return bentSheet(4, 3, 0.016, (u, v) => {
    const sx = u * 2 - 1;
    const sz = v * 2 - 1;
    const jagged = 0.78 + 0.24 * Math.sin(u * 13.0 + v * 7.0);
    const curl = Math.sin(sx * 2.2) * 0.06 + sx * sz * 0.07;
    return [sx * 0.28 * jagged, curl, sz * 0.22];
  });
}

function makeGeometry(kind) {
  switch (kind) {
    case 'wheel': return wheelGeometry();
    case 'bumper': return bumperGeometry();
    case 'hood': return hoodGeometry();
    case 'door': return doorGeometry();
    case 'mirror': return mirrorGeometry();
    default: return scrapGeometry();
  }
}

export class DebrisView {
  /** @param {THREE.Object3D} parent */
  constructor(parent) {
    this.group = new THREE.Group();
    this.group.name = 'debris';
    parent.add(this.group);

    this.wheelMat = addFadeDither(psxPhong({
      vertexColors: true,
      local: true,
      gloss: 0.45,
      specular: 0x303030,
      shininess: 30,
      side: THREE.DoubleSide,
    }));
    this.panelMat = addFadeDither(psxPhong({
      vertexColors: true,
      local: true,
      gloss: 0.75,
      specular: 0x383838,
      shininess: 40,
      side: THREE.DoubleSide,
    }));

    /** @type {Record<string, { mesh: THREE.InstancedMesh, fade: THREE.InstancedBufferAttribute, count: number }>} */
    this.buckets = {};
    for (const kind of KINDS) {
      const geo = makeGeometry(kind);
      const fade = new THREE.InstancedBufferAttribute(new Float32Array(DEBRIS.max), 1).setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute('aFade', fade);
      const mat = kind === 'wheel' ? this.wheelMat : this.panelMat;
      const mesh = new THREE.InstancedMesh(geo, mat, DEBRIS.max);
      if (kind !== 'wheel') {
        mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(DEBRIS.max * 3).fill(1), 3);
      }
      mesh.frustumCulled = false;
      mesh.count = 0;
      mesh.visible = false;
      mesh.name = `debris-${kind}`;
      this.group.add(mesh);
      this.buckets[kind] = { mesh, fade, count: 0 };
    }
  }

  /** @param {import('./debris.js').Debris} debris */
  update(debris) {
    for (const kind of KINDS) this.buckets[kind].count = 0;
    for (const it of debris.list) {
      const b = this.buckets[it.kind] || this.buckets.scrap;
      const idx = b.count;
      if (idx >= DEBRIS.max) continue;
      b.count = idx + 1;
      _p.set(it.x, it.y, it.z);
      _q.set(it.qx, it.qy, it.qz, it.qw);
      if (it.kind === 'wheel') _s.set(it.w, it.r, it.r);
      else _s.set(1, 1, 1);
      _m.compose(_p, _q, _s);
      b.mesh.setMatrixAt(idx, _m);
      b.fade.setX(idx, it.fade);
      if (it.kind !== 'wheel') {
        _c.setHex(it.color ?? 0xc8ccd2);
        b.mesh.setColorAt(idx, _c);
      }
    }
    for (const kind of KINDS) {
      const b = this.buckets[kind];
      b.mesh.count = b.count;
      b.mesh.visible = b.count > 0;
      if (b.count > 0) {
        b.mesh.instanceMatrix.needsUpdate = true;
        b.fade.needsUpdate = true;
        if (b.mesh.instanceColor) b.mesh.instanceColor.needsUpdate = true;
      }
    }
  }

  dispose() {
    this.group.parent?.remove(this.group);
    for (const kind of KINDS) this.buckets[kind].mesh.geometry.dispose();
    this.wheelMat.dispose();
    this.panelMat.dispose();
  }
}
