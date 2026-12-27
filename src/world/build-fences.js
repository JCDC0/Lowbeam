/**
 * Meshes for perimeter fences (`fences.js`), batched into one mesh per 320 m cell and material
 * so `World.update` hides them by distance in `groundChunks`. All materials go through `psx.js`
 * with `baked: true` so street lamps and headlights light them.
 */

import * as THREE from 'three';
import { MeshBuilder } from '../render/builder.js';
import { psxLambert } from '../render/psx.js';
import { bakeGeometry } from '../render/bake.js';
import { cachedTexture, canvasTexture, makeCanvas } from '../render/textures.js';
import { makeRng } from '../core/rng.js';
import { FENCE_CHUNK, FENCE_HEIGHT } from './fences.js';
import { taperedPost } from './fittings.js';

/** @typedef {import('./fences.js').FenceStep} FenceStep */

const COLORS = {
  netPost: 0x6d737a,
  netRail: 0x828890,
  netMesh: 0xb8c0c8,
  railPost: 0xd0d4d8,
  railBeamOut: 0xe2e5e8,
  railBeamIn: 0xc2c7cc,
  reflector: 0xffb020,
  timberPost: 0x382a1d,
  timberLog: 0x453323,
  farmPost: 0xa39478,
  farmWire: 0x5c6066,
  wallCap: 0x706c64,
  wallPost: 0x7e7a72,
  wallBody: 0xffffff,
  gateGrille: 0x26292e,
  gateWood: 0x6b4f34,
  gateMetal: 0xb6bcc2,
};

/** 64 px repeating alpha-tested chain-link diamond net texture. */
function wireNetTexture() {
  return cachedTexture('fence-wire-net', () => {
    const S = 64;
    const c = makeCanvas(S, S);
    const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d'));
    g.clearRect(0, 0, S, S);
    g.strokeStyle = '#adb6be';
    g.lineWidth = 2.6;
    g.lineCap = 'square';
    const step = 16;
    for (let k = -S; k <= S * 2; k += step) {
      g.beginPath();
      g.moveTo(k, 0);
      g.lineTo(k + S, S);
      g.stroke();
      g.beginPath();
      g.moveTo(k, S);
      g.lineTo(k + S, 0);
      g.stroke();
    }
    return canvasTexture(c, { repeat: true });
  });
}

/** 128 px concrete block wall texture with staggered mortar courses and stains under the cap. */
function blockWallTexture() {
  return cachedTexture('fence-block-wall', () => {
    const S = 128;
    const c = makeCanvas(S, S);
    const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d'));
    const rng = makeRng(702);
    g.fillStyle = '#504d47';
    g.fillRect(0, 0, S, S);
    const rows = 4;
    const cols = 2;
    const rh = S / rows;
    const cw = S / cols;
    for (let r = 0; r < rows; r++) {
      const off = (r & 1) ? cw * 0.5 : 0;
      for (let col = -1; col <= cols; col++) {
        const bx = col * cw + off + 2;
        const by = r * rh + 2;
        const shade = Math.round(132 + rng.range(-12, 12));
        g.fillStyle = `rgb(${shade},${shade - 3},${shade - 8})`;
        g.fillRect(bx, by, cw - 3, rh - 3);
      }
    }
    for (let i = 0; i < 650; i++) {
      const x = rng.int(0, S - 1);
      const y = rng.int(0, S - 1);
      const v = rng.chance(0.5) ? 'rgba(255,250,240,0.08)' : 'rgba(28,25,20,0.1)';
      g.fillStyle = v;
      g.fillRect(x, y, 2, 2);
    }
    const topWash = g.createLinearGradient(0, 0, 0, 26);
    topWash.addColorStop(0, 'rgba(30,27,22,0.48)');
    topWash.addColorStop(1, 'rgba(30,27,22,0)');
    g.fillStyle = topWash;
    g.fillRect(0, 0, S, 26);
    for (let i = 0; i < 20; i++) {
      const sx = rng.range(0, S - 4);
      const sw = rng.range(2, 6);
      const len = rng.range(18, 76);
      const alpha = rng.range(0.2, 0.42);
      const drip = g.createLinearGradient(0, 0, 0, len);
      drip.addColorStop(0, `rgba(28,25,20,${alpha.toFixed(3)})`);
      drip.addColorStop(1, 'rgba(28,25,20,0)');
      g.fillStyle = drip;
      g.fillRect(sx, 0, sw, len);
    }
    const t = canvasTexture(c, { repeat: true, smooth: true });
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.ClampToEdgeWrapping;
    return t;
  });
}

/**
 * Adds a vertical or tilted prism post from `(x, y0, z)` to `(x + topDx, y1, z + topDz)`.
 * @param {MeshBuilder} mb @param {string} key
 * @param {number} x @param {number} y0 @param {number} y1 @param {number} z
 * @param {number} r @param {number} sides @param {number} yaw
 * @param {number} topDx @param {number} topDz
 */
function addPost(mb, key, x, y0, y1, z, r, sides, yaw, topDx = 0, topDz = 0) {
  /** @type {[number, number, number][]} */
  const bot = [];
  /** @type {[number, number, number][]} */
  const top = [];
  for (let i = 0; i < sides; i++) {
    const a = yaw + (i / sides) * Math.PI * 2 + (sides === 4 ? Math.PI * 0.25 : 0);
    const ox = Math.cos(a) * r;
    const oz = Math.sin(a) * r;
    bot.push([x + ox, y0, z + oz]);
    top.push([x + topDx + ox, y1, z + topDz + oz]);
  }
  for (let i = 0; i < sides; i++) {
    const j = (i + 1) % sides;
    mb.quad(key, bot[i], bot[j], top[j], top[i]);
  }
}

/**
 * Adds a horizontal rail bar following ground heights `ay -> by` at height offset `h0..h1`.
 * @param {MeshBuilder} mb @param {string} key @param {FenceStep} st
 * @param {number} h0 @param {number} h1 @param {number} off0 @param {number} off1 @param {number} halfThick
 */
function addBar(mb, key, st, h0, h1, off0, off1, halfThick) {
  const { ax, ay, az, bx, by, bz, nxA, nzA, nxB, nzB } = st;
  const o0a = off0 - halfThick;
  const o0b = off0 + halfThick;
  const o1a = off1 - halfThick;
  const o1b = off1 + halfThick;
  mb.quad(key,
    [ax + nxA * o0b, ay + h0, az + nzA * o0b],
    [bx + nxB * o0b, by + h0, bz + nzB * o0b],
    [bx + nxB * o1b, by + h1, bz + nzB * o1b],
    [ax + nxA * o1b, ay + h1, az + nzA * o1b]);
  mb.quad(key,
    [bx + nxB * o0a, by + h0, bz + nzB * o0a],
    [ax + nxA * o0a, ay + h0, az + nzA * o0a],
    [ax + nxA * o1a, ay + h1, az + nzA * o1a],
    [bx + nxB * o1a, by + h1, bz + nzB * o1a]);
  mb.quad(key,
    [ax + nxA * o1b, ay + h1, az + nzA * o1b],
    [bx + nxB * o1b, by + h1, bz + nzB * o1b],
    [bx + nxB * o1a, by + h1, bz + nzB * o1a],
    [ax + nxA * o1a, ay + h1, az + nzA * o1a]);
}

/**
 * Adds a round log cylinder (no caps) along `a -> b` centered at height `h`.
 * @param {MeshBuilder} mb @param {string} key @param {FenceStep} st
 * @param {number} h @param {number} r @param {number} sides
 */
function addLog(mb, key, st, h, r, sides) {
  const { ax, ay, az, bx, by, bz, inx, inz } = st;
  /** @type {[number, number, number][]} */
  const ra = [];
  /** @type {[number, number, number][]} */
  const rb = [];
  for (let i = 0; i < sides; i++) {
    const a = (i / sides) * Math.PI * 2;
    const cn = Math.cos(a) * r;
    const sn = Math.sin(a) * r;
    ra.push([ax + inx * cn, ay + h + sn, az + inz * cn]);
    rb.push([bx + inx * cn, by + h + sn, bz + inz * cn]);
  }
  for (let i = 0; i < sides; i++) {
    const j = (i + 1) % sides;
    mb.quad(key, ra[i], rb[i], rb[j], ra[j]);
  }
}

/**
 * Adds an amber round reflector disc facing inward toward the road.
 * @param {MeshBuilder} mb @param {string} key
 * @param {number} x @param {number} y @param {number} z @param {number} nx @param {number} nz
 * @param {number} [r]
 */
function addReflector(mb, key, x, y, z, nx, nz, r = 0.075) {
  const tx = -nz;
  const tz = nx;
  const ox = x + nx * 0.085;
  const oz = z + nz * 0.085;
  const pts = [];
  const sides = 6;
  for (let i = 0; i < sides; i++) {
    const a = (i / sides) * Math.PI * 2;
    pts.push([ox + tx * Math.cos(a) * r, y + Math.sin(a) * r, oz + tz * Math.cos(a) * r]);
  }
  const c = [ox, y, oz];
  for (let i = 0; i < sides; i++) mb.tri(key, c, pts[i], pts[(i + 1) % sides]);
}

/**
 * Draws one post at `(x, y, z)` for `kind`.
 * @param {MeshBuilder} solid @param {FenceStep} st
 * @param {number} x @param {number} y @param {number} z
 * @param {number} nx @param {number} nz
 * @param {boolean} thick @param {number} lean @param {boolean} reflector @param {number} [foot]
 */
function drawPost(solid, st, x, y, z, nx, nz, thick, lean, reflector, foot = y) {
  const yaw = Math.atan2(st.bx - st.ax, st.bz - st.az);
  const k = st.kind;
  const mul = thick ? 1.8 : 1.0;
  if (k === 'gate') {
    const look = st.gateOf || 'wall';
    if (look === 'wall') {
      solid.setColor(COLORS.wallPost);
      addPost(solid, 'solid', x, y - 0.3, y + FENCE_HEIGHT.gate + 0.12, z, 0.16, 4, yaw);
    } else if (look === 'timber' || look === 'farm') {
      solid.setColor(look === 'timber' ? COLORS.timberPost : COLORS.gateWood);
      addPost(solid, 'solid', x, y - 0.3, y + FENCE_HEIGHT.gate + 0.05, z, 0.085, 4, yaw);
    } else {
      solid.setColor(COLORS.gateMetal);
      addPost(solid, 'solid', x, y - 0.3, y + FENCE_HEIGHT.gate + 0.05, z, 0.065, 4, yaw);
    }
    return;
  }
  if (k === 'wall') {
    if (!thick && !st.postB) return;
    solid.setColor(COLORS.wallPost);
    addPost(solid, 'solid', x, y - 0.3, y + FENCE_HEIGHT.wall + 0.12, z, 0.18, 4, yaw);
    return;
  }
  if (k === 'net') {
    solid.setColor(COLORS.netPost);
    addPost(solid, 'solid', x, Math.min(foot, y) - 0.3, y + FENCE_HEIGHT.net + (thick ? 0.08 : 0), z, 0.065 * mul, 4, yaw, nx * 0.26, nz * 0.26);
    return;
  }
  if (k === 'rail') {
    solid.setColor(COLORS.railPost);
    taperedPost(solid, 'solid', x, y - 0.3, z, y + (thick ? 1.02 : 0.91), 0.072 * mul, 0.068 * mul, 6, { capTop: true, topTilt: 0.03, yaw });
    if (reflector) {
      solid.setColor(COLORS.reflector);
      addReflector(solid, 'solid', x, y + 0.96, z, nx, nz);
    }
    return;
  }
  if (k === 'timber') {
    solid.setColor(COLORS.timberPost);
    addPost(solid, 'solid', x, y - 0.3, y + 1.12 + (thick ? 0.08 : 0), z, 0.085 * mul, 5, yaw);
    return;
  }
  solid.setColor(COLORS.farmPost);
  const h = FENCE_HEIGHT.farm + (thick ? 0.08 : 0);
  const dx = Math.sin(lean) * h * nx;
  const dz = Math.sin(lean) * h * nz;
  addPost(solid, 'solid', x, y - 0.3, y + h, z, 0.085 * mul, 4, yaw, dx, dz);
}

/**
 * Packs a fence geometry: a million triangles in full floats, kept by the page and by the graphics card, were 190 MB. Normals and
 * colors take a third, and the page's copy goes once the card has it.
 * @param {THREE.BufferGeometry} geo @param {boolean} mapped whether its material has a texture
 */
function pack(geo, mapped) {
  const { normal, color } = geo.attributes;
  geo.setAttribute('normal', new THREE.BufferAttribute(Int8Array.from(normal.array, (v) => Math.round(v * 127)), 3, true));
  geo.setAttribute('color', new THREE.BufferAttribute(Uint8Array.from(color.array, (v) => Math.min(255, Math.round(v * 255))), 3, true));
  if (!mapped) geo.deleteAttribute('uv');
  return geo;
}

/** Drops a fence's arrays once the graphics card has them. @param {THREE.BufferGeometry} geo */
function finish(geo) {
  geo.computeBoundingSphere();
  for (const a of /** @type {THREE.BufferAttribute[]} */ (Object.values(geo.attributes))) {
    a.onUpload(() => {
      a.array = new /** @type {any} */ (a.array.constructor)(0);
    });
  }
  return geo;
}

/**
 * Builds the fence meshes grouped by 320 m cell and material (`solid`, `net`, `wall`).
 * @param {import('./fences.js').FenceResult | null | undefined} fences
 * @param {import('../render/bake.js').LightGrid} grid
 * @param {import('./world-cache.js').SavedPiece[] | null} [saved] the meshes of an earlier load (`fencePieces`), drawn instead of building them
 */
export function buildFences(fences, grid, saved = null) {
  const group = new THREE.Group();
  group.name = 'fences';
  /** @type {{ mesh: THREE.Mesh, x: number, z: number }[]} */
  const chunks = [];
  group.userData.chunks = chunks;
  if (!saved && !fences?.steps.length) return group;

  /** @type {Record<'solid' | 'net' | 'wall', THREE.Material>} */
  const mats = {
    solid: psxLambert({ vertexColors: true, baked: true, side: THREE.DoubleSide }),
    net: psxLambert({ map: wireNetTexture(), vertexColors: true, alphaTest: 0.3, transparent: true, depthWrite: false, baked: true, side: THREE.DoubleSide, forceSinglePass: true }),
    wall: psxLambert({ map: blockWallTexture(), vertexColors: true, baked: true, side: THREE.DoubleSide }),
  };

  const add = (/** @type {THREE.BufferGeometry} */ geometry, /** @type {'solid' | 'net' | 'wall'} */ key, /** @type {number} */ x, /** @type {number} */ z) => {
    const mesh = new THREE.Mesh(finish(geometry), mats[key]);
    mesh.name = `fence-${key}`;
    mesh.matrixAutoUpdate = false;
    group.add(mesh);
    chunks.push({ mesh, x, z });
  };
  if (saved) {
    for (const { kind, x, z, attributes, index } of saved) {
      const geometry = new THREE.BufferGeometry();
      for (const [name, a] of Object.entries(attributes)) geometry.setAttribute(name, new THREE.BufferAttribute(a.array, a.size, a.normalized));
      if (index) geometry.setIndex(new THREE.BufferAttribute(index, 1));
      add(geometry, /** @type {'solid' | 'net' | 'wall'} */ (kind), x, z);
    }
    return group;
  }

  /** @type {Map<string, { solid: MeshBuilder, net: MeshBuilder, wall: MeshBuilder, x: number, z: number, n: number }>} */
  const cells = new Map();
  const cellOf = (x, z) => {
    const key = `${Math.floor(x / FENCE_CHUNK)},${Math.floor(z / FENCE_CHUNK)}`;
    let e = cells.get(key);
    if (!e) cells.set(key, (e = { solid: new MeshBuilder(), net: new MeshBuilder(), wall: new MeshBuilder(), x: 0, z: 0, n: 0 }));
    e.x += x;
    e.z += z;
    e.n++;
    return e;
  };

  const steps = fences.steps;
  for (let i = 0; i < steps.length; i++) {
    const st = steps[i];
    if (st.bare) continue;
    const mx = (st.ax + st.bx) * 0.5;
    const mz = (st.az + st.bz) * 0.5;
    const cell = cellOf(mx, mz);
    const { solid, net, wall } = cell;
    const { ax, ay, az, bx, by, bz, nxA, nzA, nxB, nzB, len, kind } = st;

    if (kind === 'gate') {
      const prev = i > 0 && steps[i - 1].chainId === st.chainId ? steps[i - 1] : null;
      const next = i + 1 < steps.length && steps[i + 1].chainId === st.chainId ? steps[i + 1] : null;
      const look = st.gateOf || 'wall';
      const drawA = !prev || prev.kind !== 'gate';
      const drawB = !next || next.kind !== 'gate';
      if (drawA) drawPost(solid, st, ax, ay, az, nxA, nzA, false, 0, false);
      if (drawB) drawPost(solid, st, bx, by, bz, nxB, nzB, false, 0, false);
      if (look === 'wall') {
        solid.setColor(COLORS.gateGrille);
        addBar(solid, 'solid', st, 0.14, 0.2, 0, 0, 0.025);
        addBar(solid, 'solid', st, 0.58, 0.63, 0, 0, 0.02);
        addBar(solid, 'solid', st, 1.04, FENCE_HEIGHT.gate, 0, 0, 0.028);
        const pickets = Math.max(2, Math.floor(len / 0.34));
        const yaw = Math.atan2(bx - ax, bz - az);
        for (let k = 1; k < pickets; k++) {
          const t = k / pickets;
          addPost(solid, 'solid', ax + (bx - ax) * t, ay + (by - ay) * t + 0.14, ay + (by - ay) * t + FENCE_HEIGHT.gate, az + (bz - az) * t, 0.018, 4, yaw);
        }
      } else if (look === 'timber' || look === 'farm') {
        solid.setColor(look === 'timber' ? COLORS.timberLog : COLORS.gateWood);
        addBar(solid, 'solid', st, 0.22, 0.3, 0, 0, 0.032);
        addBar(solid, 'solid', st, 0.62, 0.7, 0, 0, 0.03);
        addBar(solid, 'solid', st, 1.02, FENCE_HEIGHT.gate, 0, 0, 0.032);
        const dx = bx - ax;
        const dz = bz - az;
        const ox = st.inx * 0.025;
        const oz = st.inz * 0.025;
        solid.quad('solid',
          [ax + ox, ay + 0.26, az + oz],
          [ax + dx + ox, by + 1.0, az + dz + oz],
          [ax + dx + ox, by + 1.07, az + dz + oz],
          [ax + ox, ay + 0.33, az + oz]);
      } else {
        solid.setColor(COLORS.gateMetal);
        addBar(solid, 'solid', st, 0.2, 0.26, 0, 0, 0.024);
        addBar(solid, 'solid', st, 0.62, 0.67, 0, 0, 0.02);
        addBar(solid, 'solid', st, 1.04, FENCE_HEIGHT.gate, 0, 0, 0.026);
        const pickets = Math.max(2, Math.floor(len / 0.45));
        const yaw = Math.atan2(bx - ax, bz - az);
        for (let k = 1; k < pickets; k++) {
          const t = k / pickets;
          addPost(solid, 'solid', ax + (bx - ax) * t, ay + (by - ay) * t + 0.2, ay + (by - ay) * t + FENCE_HEIGHT.gate, az + (bz - az) * t, 0.016, 4, yaw);
        }
      }
      continue;
    }

    if (st.postA) drawPost(solid, st, ax, ay, az, nxA, nzA, st.thickA, st.leanA, st.reflectorA, st.footA);
    if (st.postB) drawPost(solid, st, bx, by, bz, nxB, nzB, st.thickB, st.leanB, st.reflectorB, st.footB);

    if (kind === 'net') {
      solid.setColor(COLORS.netRail);
      addBar(solid, 'solid', st, 0.2, 0.26, 0.03, 0.03, 0.028);
      addBar(solid, 'solid', st, FENCE_HEIGHT.net - 0.06, FENCE_HEIGHT.net, 0.26, 0.26, 0.028);
      net.setColor(COLORS.netMesh);
      net.quad('net',
        [ax + nxA * 0.03, ay + 0.24, az + nzA * 0.03],
        [bx + nxB * 0.03, by + 0.24, bz + nzB * 0.03],
        [bx + nxB * 0.26, by + FENCE_HEIGHT.net - 0.04, bz + nzB * 0.26],
        [ax + nxA * 0.26, ay + FENCE_HEIGHT.net - 0.04, az + nzA * 0.26],
        [0, 0, len / 0.8, 2.12 / 0.8]);
    } else if (kind === 'rail') {
      const prev = i > 0 && steps[i - 1].chainId === st.chainId ? steps[i - 1] : null;
      const next = i + 1 < steps.length && steps[i + 1].chainId === st.chainId ? steps[i + 1] : null;
      const endA = !prev || prev.kind !== 'rail';
      const endB = !next || next.kind !== 'rail';
      const sA = endA ? 0.06 : 1;
      const sB = endB ? 0.06 : 1;
      const wProf = [
        [0.075, 0.55, COLORS.railBeamIn],
        [0.135, 0.61, COLORS.railBeamOut],
        [0.07, 0.705, COLORS.railBeamIn],
        [0.135, 0.8, COLORS.railBeamOut],
        [0.075, 0.85, COLORS.railBeamIn],
        [0.058, 0.86, COLORS.railBeamOut],
      ];
      for (let w = 0; w < wProf.length - 1; w++) {
        const [o0, y0, col] = wProf[w];
        const [o1, y1] = wProf[w + 1];
        solid.setColor(col);
        solid.quad('solid',
          [bx + nxB * o0, by + y0 * sB, bz + nzB * o0],
          [ax + nxA * o0, ay + y0 * sA, az + nzA * o0],
          [ax + nxA * o1, ay + y1 * sA, az + nzA * o1],
          [bx + nxB * o1, by + y1 * sB, bz + nzB * o1]);
      }
      if (endA || endB) {
        const px = endA ? ax + nxA * 0.1 : bx + nxB * 0.1;
        const py = endA ? ay : by;
        const pz = endA ? az + nzA * 0.1 : bz + nzB * 0.1;
        solid.setColor(0xf2c51c);
        taperedPost(solid, 'solid', px, py, pz, py + 0.12, 0.065, 0.055, 4, { capTop: true });
        solid.setColor(0x1c1e22);
        taperedPost(solid, 'solid', px, py + 0.12, pz, py + 0.2, 0.058, 0.048, 4, { capTop: true });
      }
    } else if (kind === 'timber') {
      solid.setColor(COLORS.timberLog);
      addLog(solid, 'solid', st, 0.5, 0.075, 5);
      addLog(solid, 'solid', st, 0.95, 0.075, 5);
    } else if (kind === 'farm') {
      solid.setColor(COLORS.farmWire);
      for (const wh of [0.36, 0.68]) {
        solid.quad('solid',
          [ax, ay + wh - 0.018, az],
          [bx, by + wh - 0.018, bz],
          [bx, by + wh + 0.018, bz],
          [ax, ay + wh + 0.018, az]);
      }
      // The top rail is a pale pole: wire alone cannot be seen at night at speed.
      solid.setColor(COLORS.farmPost);
      addLog(solid, 'solid', st, 1.0, 0.05, 4);
    } else {
      wall.setColor(COLORS.wallBody);
      const u = len / 1.6;
      const topY = FENCE_HEIGHT.wall - 0.1;
      wall.quad('wall',
        [ax + nxA * 0.09, ay - 0.3, az + nzA * 0.09],
        [bx + nxB * 0.09, by - 0.3, bz + nzB * 0.09],
        [bx + nxB * 0.09, by + topY, bz + nzB * 0.09],
        [ax + nxA * 0.09, ay + topY, az + nzA * 0.09],
        [0, 0, u, 1]);
      wall.quad('wall',
        [bx - nxB * 0.09, by - 0.3, bz - nzB * 0.09],
        [ax - nxA * 0.09, ay - 0.3, az - nzA * 0.09],
        [ax - nxA * 0.09, ay + topY, az - nzA * 0.09],
        [bx - nxB * 0.09, by + topY, bz - nzB * 0.09],
        [0, 0, u, 1]);
      solid.setColor(COLORS.wallCap);
      addBar(solid, 'solid', st, topY, FENCE_HEIGHT.wall + 0.02, 0, 0, 0.13);
    }
  }

  for (const e of cells.values()) {
    const cx = e.x / e.n;
    const cz = e.z / e.n;
    for (const key of /** @type {const} */ (['solid', 'net', 'wall'])) {
      const mb = e[key];
      if (mb.isEmpty()) continue;
      const { geometry } = mb.geometry([key]);
      bakeGeometry(geometry, grid, { wrap: 0.6 });
      add(pack(geometry, key !== 'solid'), key, cx, cz);
    }
  }
  return group;
}

/** The arrays of the fences' meshes, for `world-cache.js`; to be taken before they are drawn, which drops them. @param {THREE.Group} group @returns {import('./world-cache.js').SavedPiece[]} */
export function fencePieces(group) {
  return group.userData.chunks.map((/** @type {{ mesh: THREE.Mesh, x: number, z: number }} */ { mesh, x, z }) => ({
    kind: mesh.name.slice('fence-'.length), x, z,
    attributes: Object.fromEntries(Object.entries(mesh.geometry.attributes).map(([name, a]) => [name, { array: a.array, size: a.itemSize, normalized: a.normalized }])),
    index: mesh.geometry.index?.array ?? null,
  }));
}
