/**
 * Draws a map's high country (`kuroshio/okuyama.js`): the river with its white water, ropes with their cabins and chairs, steam, the
 * boards and snow poles along the roads, and the paved yards. Cabins, steam and the water's streaks move.
 */

import * as THREE from 'three';
import { plainMeshOf } from './build-landmarks.js';
import { bakeGeometry } from '../render/bake.js';
import { MeshBuilder } from '../render/builder.js';
import { psxBasic, psxLambert, psxLine } from '../render/psx.js';
import { canvasTexture, makeCanvas, plainAsphaltTexture } from '../render/textures.js';
import { makeRng } from '../core/rng.js';
import { padHeight } from './ground.js';
import { LIFT, ROPE } from './kuroshio/okuyama.js';

/** @typedef {import('./kuroshio/okuyama.js').Okuyama} Okuyama */
/** @typedef {import('./kuroshio/okuyama.js').Span} Span */

/** Meters from the camera at which ropes, boards, chairs and steam are drawn. */
const NEAR = 620;
/** Pieces a free length of rope is drawn in. */
const BENDS = 12;
const PUFFS = 7;
/** Side of a square of boards and poles, meters. */
const CHUNK = 250;

/** The point `t` of the way along a hanging rope. @param {Span} s @param {number} t @param {number} sag @param {THREE.Vector3} out */
function hang(s, t, sag, out) {
  const len = Math.hypot(s.b[0] - s.a[0], s.b[2] - s.a[2]);
  return out.set(s.a[0] + (s.b[0] - s.a[0]) * t, s.a[1] + (s.b[1] - s.a[1]) * t - 4 * sag * len * t * (1 - t), s.a[2] + (s.b[2] - s.a[2]) * t);
}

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

/** A soft puff. */
function puffTexture() {
  const c = makeCanvas(64, 64);
  const g = c.getContext('2d');
  const glow = g.createRadialGradient(32, 32, 2, 32, 32, 31);
  glow.addColorStop(0, 'rgba(255,255,255,0.75)');
  glow.addColorStop(0.5, 'rgba(255,255,255,0.3)');
  glow.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = glow;
  g.fillRect(0, 0, 64, 64);
  return canvasTexture(c, { smooth: true });
}

/** A yellow board with a black arrowhead, to the left; mirrored for the right. */
function boardTexture() {
  const c = makeCanvas(64, 64);
  const g = c.getContext('2d');
  g.fillStyle = '#e9b81e';
  g.fillRect(0, 0, 64, 64);
  g.fillStyle = '#17181a';
  g.beginPath();
  for (const [i, [x, y]] of [[40, 4], [58, 4], [30, 32], [58, 60], [40, 60], [10, 32]].entries()) g[i ? 'lineTo' : 'moveTo'](x, y);
  g.fill();
  return canvasTexture(c, { smooth: true });
}

const DEEP = new THREE.Color(0x35565a);
const WHITE_WATER = new THREE.Color(0xe2eef0);

export class OkuyamaView {
  /**
   * @param {Okuyama} o @param {Record<string, import('./lots.js').ModelData>} models @param {import('../render/bake.js').LightGrid} grid
   */
  constructor(o, models, grid) {
    this.o = o;
    this.group = new THREE.Group();
    this.group.name = 'okuyama';
    this.time = 0;
    /** What is hidden by distance. @type {{ mesh: THREE.Object3D, x: number, z: number, reach: number }[]} */
    this.parts = [];
    this.addWater(grid);
    this.addYards(grid);
    this.addRopes();
    this.addPosts(o.rope.pylons, models.oku_pylon);
    this.addPosts(o.lift.poles, models.oku_liftpole);
    this.addEdges(grid);
    this.addCabins(models);
    this.addChairs();
    this.addSteam();
  }

  /** @param {THREE.Object3D} mesh @param {number[][]} spots the places it is made of, [x, z] */
  put(mesh, spots) {
    const xs = spots.map((p) => p[0]);
    const zs = spots.map((p) => p[1]);
    const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
    this.parts.push({ mesh, x: (x0 + x1) / 2, z: (z0 + z1) / 2, reach: Math.hypot(x1 - x0, z1 - z0) / 2 });
    this.group.add(mesh);
  }

  /** @param {import('../render/bake.js').LightGrid} grid */
  addWater(grid) {
    this.waterMap = waterTexture();
    const mat = psxLambert({ map: this.waterMap, vertexColors: true, baked: true, wet: true, mirror: true, side: THREE.DoubleSide });
    for (const w of this.o.waters) {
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
      // The ribbon's winding follows the river: its light always comes from above.
      const n = geo.getAttribute('normal');
      for (let i = 0; i < n.count; i++) if (n.getY(i) < 0) n.setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i));
      const mesh = new THREE.Mesh(bakeGeometry(geo, grid), mat);
      mesh.name = 'river';
      this.put(mesh, w.points.map((p) => [p.x, p.z]));
    }
  }

  /** The yards: asphalt from the road's edge to the back, white bays along it. @param {import('../render/bake.js').LightGrid} grid */
  addYards(grid) {
    const b = new MeshBuilder();
    /** @returns {[number, number, number]} */
    const lifted = (/** @type {import('./ground.js').Pad} */ p, /** @type {number} */ x, /** @type {number} */ z, /** @type {number} */ y) => [x, padHeight(p, x, z) + y, z];
    const flat = (/** @type {string} */ key, /** @type {import('./ground.js').Pad} */ p, /** @type {number[]} */ [u0, v0, u1, v1], /** @type {number} */ y) => {
      const at = (/** @type {number} */ u, /** @type {number} */ v) => lifted(p, p.cx + p.ux * u + p.vx * v, p.cz + p.uz * u + p.vz * v, y);
      const c = [at(u0, v0), at(u1, v0), at(u1, v1), at(u0, v1)];
      if (p.ux * p.vz - p.uz * p.vx > 0) c.reverse();
      b.quad(key, c[0], c[1], c[2], c[3], [0, 0, (u1 - u0) / 6, (v1 - v0) / 6]);
    };
    for (const p of this.o.yards) {
      // Small pieces: a yard that levels out toward its building is not flat.
      const step = 4;
      for (let u = -p.hw - 1.5; u < p.hw + 1.4; u += step) {
        for (let v = -p.hd - 0.7; v < p.hd + 1.4; v += step) flat('ground', p, [u, v, Math.min(u + step, p.hw + 1.5), Math.min(v + step, p.hd + 1.5)], 0.02);
      }
      // Bays at right angles to the road on both halves, the middle left free to drive in.
      for (const s of [1, -1]) for (let u = 8; u <= p.hw - 1; u += 2.8) flat('line', p, [s * u - 0.06, -p.hd + 6.4, s * u + 0.06, -p.hd + 11.2], 0.045);
    }
    const mats = {
      ground: psxLambert({ map: plainAsphaltTexture(), baked: true, wet: true }),
      line: psxLambert({ color: 0xc9c7bd, baked: true, side: THREE.DoubleSide }),
    };
    const { geometry, keys } = b.geometry(['ground', 'line']);
    const mesh = new THREE.Mesh(bakeGeometry(geometry, grid), keys.map((k) => mats[/** @type {'ground'} */ (k)]));
    mesh.name = 'yards';
    this.group.add(mesh);
  }

  addRopes() {
    const v = new THREE.Vector3();
    for (const r of [this.o.rope, this.o.lift]) {
      const pos = [];
      const [cx, cz] = [Math.cos(r.yaw) * r.half, -Math.sin(r.yaw) * r.half];
      for (const s of r.spans) {
        for (const side of [1, -1]) {
          for (let i = 0; i < BENDS; i++) {
            for (const t of [i / BENDS, (i + 1) / BENDS]) {
              hang(s, t, r.sag, v);
              pos.push(v.x + cx * side, v.y, v.z + cz * side);
            }
          }
        }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      const mesh = new THREE.LineSegments(geo, psxLine({ color: 0x1f2328 }));
      mesh.name = 'ropes';
      this.put(mesh, r.spans.flatMap((s) => [[s.a[0], s.a[2]], [s.b[0], s.b[2]]]));
    }
  }

  /** What carries a rope. @param {import('./kuroshio/okuyama.js').Post[]} posts @param {import('./lots.js').ModelData | undefined} model */
  addPosts(posts, model) {
    if (!model) return;
    const { geometry, material } = plainMeshOf(model);
    const mesh = new THREE.InstancedMesh(geometry, material, posts.length);
    posts.forEach((p, i) => mesh.setMatrixAt(i, _m.makeRotationY(p.yaw).setPosition(p.x, p.y, p.z)));
    mesh.computeBoundingSphere();
    mesh.name = 'rope-posts';
    this.put(mesh, posts.map((p) => [p.x, p.z]));
  }

  /** Boards and snow poles, in squares. @param {import('../render/bake.js').LightGrid} grid */
  addEdges(grid) {
    const board = boardTexture();
    const mats = {
      board: psxLambert({ map: board, baked: true, side: THREE.DoubleSide }),
      post: psxLambert({ vertexColors: true, baked: true }),
    };
    /** @type {Map<string, { b: MeshBuilder, at: number[][] }>} */
    const squares = new Map();
    const square = (/** @type {{ x: number, z: number }} */ p) => {
      const key = `${Math.floor(p.x / CHUNK)},${Math.floor(p.z / CHUNK)}`;
      let s = squares.get(key);
      if (!s) squares.set(key, (s = { b: new MeshBuilder(), at: [] }));
      s.at.push([p.x, p.z]);
      return s.b;
    };
    for (const p of this.o.boards) {
      const b = square(p);
      b.push(p.x, p.y, p.z, p.yaw);
      b.setColor(0x5d6368).box('post', 0, 1.0, -0.06, 0.09, 2.4, 0.07);
      b.setColor(0xffffff).quad('board', [-0.55, 1.15, 0], [0.55, 1.15, 0], [0.55, 2.25, 0], [-0.55, 2.25, 0], p.left ? [0, 0, 1, 1] : [1, 0, 0, 1]);
      b.pop();
    }
    for (const p of this.o.poles) {
      const b = square(p);
      b.push(p.x, p.y, p.z, p.yaw);
      for (let k = 0; k < 6; k++) b.setColor(k % 2 ? 0xe8e6df : 0xc2281c).box('post', 0, 0.25 + k * 0.5, 0, 0.1, 0.5, 0.1, { top: k === 5 });
      b.pop();
    }
    for (const s of squares.values()) {
      const { geometry, keys } = s.b.geometry(['board', 'post']);
      const mesh = new THREE.Mesh(bakeGeometry(geometry, grid), keys.map((k) => mats[/** @type {'board'} */ (k)]));
      mesh.name = 'road-edges';
      this.put(mesh, s.at);
    }
  }

  /** @param {Record<string, import('./lots.js').ModelData>} models */
  addCabins(models) {
    this.cabins = [];
    const { rope } = this.o;
    /** Lengths of the spans, so that a cabin keeps its speed over a pylon. */
    this.lengths = rope.spans.map((s) => Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1], s.b[2] - s.a[2]));
    if (!models.oku_cabin) return;
    for (const side of [1, -1]) {
      const mesh = plainMeshOf(models.oku_cabin);
      mesh.name = 'ropeway-cabin';
      mesh.rotation.y = rope.yaw;
      this.cabins.push({ mesh, side });
      this.group.add(mesh);
    }
  }

  addChairs() {
    const b = new MeshBuilder();
    b.setColor(0x4a5056).box('t', 0, -1.3, 0, 0.08, 2.6, 0.08).box('t', 0, -2.5, 0.1, 1.9, 0.07, 0.07);
    b.setColor(0x9a3020).box('t', 0, -2.75, 0.3, 1.8, 0.1, 0.55, { bottom: true }).box('t', 0, -2.4, 0.0, 1.8, 0.6, 0.08);
    const { lift } = this.o;
    /** @type {THREE.Matrix4[]} */
    const at = [];
    const v = new THREE.Vector3();
    const [cx, cz] = [Math.cos(lift.yaw) * lift.half, -Math.sin(lift.yaw) * lift.half];
    for (const s of lift.spans) {
      const n = Math.round(Math.hypot(s.b[0] - s.a[0], s.b[2] - s.a[2]) / LIFT.chairs);
      for (let i = 0; i < n; i++) {
        for (const side of [1, -1]) {
          hang(s, (i + 0.5) / n, lift.sag, v);
          at.push(new THREE.Matrix4().makeRotationY(lift.yaw + (side > 0 ? Math.PI : 0)).setPosition(v.x + cx * side, v.y, v.z + cz * side));
        }
      }
    }
    const mesh = new THREE.InstancedMesh(b.geometry().geometry, psxLambert({ vertexColors: true }), at.length);
    at.forEach((m, i) => mesh.setMatrixAt(i, m));
    mesh.computeBoundingSphere();
    mesh.name = 'ski-chairs';
    this.put(mesh, lift.spans.map((s) => [s.a[0], s.a[2]]));
  }

  addSteam() {
    const { steam } = this.o;
    const n = steam.length * PUFFS;
    const geo = new THREE.PlaneGeometry(1, 1);
    this.fade = new THREE.InstancedBufferAttribute(new Float32Array(n), 1);
    geo.setAttribute('aFade', this.fade);
    const mat = psxBasic({ map: puffTexture(), transparent: true, opacity: 0.5, depthWrite: false });
    const patch = mat.onBeforeCompile;
    mat.onBeforeCompile = (shader, renderer) => {
      patch.call(mat, shader, renderer);
      shader.vertexShader = `attribute float aFade;\nvarying float vFade;\n${shader.vertexShader}`.replace('#include <begin_vertex>', '#include <begin_vertex>\nvFade = aFade;');
      shader.fragmentShader = `varying float vFade;\n${shader.fragmentShader}`.replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.a *= vFade;');
    };
    mat.customProgramCacheKey = () => 'psx-steam';
    this.puffs = new THREE.InstancedMesh(geo, mat, n);
    this.puffs.frustumCulled = false;
    this.puffs.renderOrder = 3;
    this.puffs.name = 'steam';
    this.put(this.puffs, steam.map((s) => [s[0], s[2]]));
  }

  /** @param {number} dt */
  step(dt) {
    this.time += dt;
    this.waterMap.offset.y = (this.waterMap.offset.y - dt * 0.16) % 1;
  }

  /** Per frame. @param {THREE.Camera} camera @param {ReturnType<typeof import('../render/daylight.js').skyLook>} look */
  update(camera, look) {
    const eye = camera.position;
    for (const p of this.parts) p.mesh.visible = Math.hypot(p.x - eye.x, p.z - eye.z) < NEAR + p.reach;

    const { rope, steam } = this.o;
    const total = this.lengths.reduce((a, b) => a + b, 0);
    // Up and down again, one cabin at each end, a rest in the stations.
    const phase = (this.time / ROPE.turn) % 2;
    const go = Math.min(1, Math.max(0, (phase % 1) * 1.16 - 0.08));
    const eased = go * go * (3 - 2 * go);
    for (const { mesh, side } of this.cabins) {
      let s = (side > 0 === phase < 1 ? eased : 1 - eased) * total;
      let i = 0;
      while (i + 1 < this.lengths.length && s > this.lengths[i]) s -= this.lengths[i++];
      hang(rope.spans[i], Math.min(1, s / this.lengths[i]), rope.sag, mesh.position);
      mesh.position.x += Math.cos(rope.yaw) * rope.half * side;
      mesh.position.z -= Math.sin(rope.yaw) * rope.half * side;
      mesh.visible = Math.hypot(mesh.position.x - eye.x, mesh.position.z - eye.z) < NEAR * 1.5;
    }

    if (!this.puffs.visible) return;
    /** @type {THREE.MeshBasicMaterial} */ (this.puffs.material).color.setRGB(look.mid[0] * 0.5 + 0.34, look.mid[1] * 0.5 + 0.34, look.mid[2] * 0.5 + 0.36, THREE.SRGBColorSpace);
    steam.forEach(([x, y, z, size], k) => {
      for (let i = 0; i < PUFFS; i++) {
        const life = (this.time * 0.16 + i / PUFFS + k * 0.37) % 1;
        const wide = size * (0.8 + life * 2.6);
        const drift = life * life;
        _m.compose(_p.set(x + drift * 5 + Math.sin(k * 2 + i) * 0.5, y + life * size * 4.2, z + drift * 2 + Math.cos(k + i * 2) * 0.5), camera.quaternion, _s.set(wide, wide, 1));
        this.puffs.setMatrixAt(k * PUFFS + i, _m);
        this.fade.setX(k * PUFFS + i, Math.min(1, life * 6) * (1 - life));
      }
    });
    this.puffs.instanceMatrix.needsUpdate = true;
    this.fade.needsUpdate = true;
  }
}
const _m = new THREE.Matrix4();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
