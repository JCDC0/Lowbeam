/**
 * Meshes for roadside lay-bys (`ground.aprons` with `layby: true`): one merged ground mesh
 * (old asphalt trapezoid at 2 cm over the pad's floor tapering over 8 m at both ends, plus a broken white
 * line along the road side) and one merged furniture mesh (blue P sign on a 2.2 m post at each
 * far end, plus a trash can or vending-size box on every third lay-by). At most 1 draw call each.
 */

import * as THREE from 'three';
import { MeshBuilder } from '../render/builder.js';
import { psxLambert } from '../render/psx.js';
import { bakeGeometry } from '../render/bake.js';
import { cachedTexture, canvasTexture, drawAsphaltBase, makeCanvas } from '../render/textures.js';
import { FONT } from '../render/fonts.js';
import { makeRng } from '../core/rng.js';
import { padHeight } from './ground.js';
import { laybyPostPos, padPoint } from './scatter.js';

const GROUND_LIFT = 0.02;
const LINE_LIFT = 0.026;
const SKIRT_DROP = 0.25;
const ROAD_GAP = 0.4;
const TAPER = 8;
const TILE_LEN = 12;
const DASH_LEN = 1.2;
const DASH_PERIOD = 2;
const LINE_OFF = 0.14;
const LINE_WIDTH = 0.16;
const POST_H = 2.2;
const POST_R = 0.06;
const SIGN_SIZE = 0.62;
const SIGN_DEPTH = 0.05;

const ASPHALT_U0 = 0.02;
const ASPHALT_U1 = 0.84;
const WHITE_UV = [0.92, 0.06, 0.99, 0.94];

const ATLAS_S = 256;
/** @param {number} x @param {number} y @param {number} w @param {number} h @returns {[number, number, number, number]} */
function atlasUv(x, y, w, h) {
  const p = 2;
  return [(x + p) / ATLAS_S, 1 - (y + h - p) / ATLAS_S, (x + w - p) / ATLAS_S, 1 - (y + p) / ATLAS_S];
}

const UV_SIGN = atlasUv(0, 0, 128, 128);
const UV_METAL = atlasUv(128, 0, 128, 128);
const UV_BIN = atlasUv(0, 128, 128, 128);
const UV_BOX = atlasUv(128, 128, 128, 128);

/** Old asphalt (left) plus worn off-white line paint (right) on one sheet for a 1-draw-call ground. */
function laybyGroundTexture() {
  return cachedTexture('layby-ground', () => {
    const W = 512;
    const H = 512;
    const c = makeCanvas(W, H);
    const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d'));
    drawAsphaltBase(g, 448, H, 61, { patches: true, cracks: true, wrapX: false, wrapY: true });
    g.fillStyle = 'rgba(148,142,128,0.14)';
    g.fillRect(0, 0, 448, H);
    g.fillStyle = '#d8d4c6';
    g.fillRect(448, 0, 64, H);
    const rng = makeRng(62);
    for (let i = 0; i < 420; i++) {
      const shade = rng.chance(0.5) ? 'rgba(90,88,84,0.18)' : 'rgba(244,240,228,0.18)';
      g.fillStyle = shade;
      g.fillRect(448 + rng.range(0, 62), rng.range(0, H - 2), rng.range(1, 3), rng.range(1, 3));
    }
    const t = canvasTexture(c, { repeat: true, smooth: true });
    t.wrapS = THREE.ClampToEdgeWrapping;
    t.wrapT = THREE.RepeatWrapping;
    return t;
  });
}

/** 256 px atlas: P sign face, weathered neutral metal, trash can front, utility/vending box front. */
function laybyFurnTexture() {
  return cachedTexture('layby-furn', () => {
    const c = makeCanvas(ATLAS_S, ATLAS_S);
    const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d'));
    const rng = makeRng(63);

    g.fillStyle = '#0e4f9e';
    g.fillRect(0, 0, 128, 128);
    g.strokeStyle = '#f2f4f6';
    g.lineWidth = 6;
    g.strokeRect(10, 10, 108, 108);
    g.fillStyle = '#f2f4f6';
    g.font = `bold 84px ${FONT.display}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('P', 64, 68);

    g.fillStyle = '#e8e8e4';
    g.fillRect(128, 0, 128, 128);
    for (let i = 0; i < 450; i++) {
      g.fillStyle = rng.chance(0.5) ? 'rgba(40,38,34,0.08)' : 'rgba(255,255,250,0.08)';
      g.fillRect(128 + rng.range(0, 126), rng.range(0, 126), 2, 2);
    }

    g.fillStyle = '#3e624e';
    g.fillRect(0, 128, 128, 128);
    g.fillStyle = '#25382e';
    g.fillRect(0, 128, 128, 18);
    g.fillStyle = '#141a17';
    g.fillRect(18, 158, 92, 34);
    g.fillStyle = '#d8dcd8';
    g.fillRect(20, 206, 88, 12);
    g.fillStyle = '#25382e';
    g.fillRect(0, 240, 128, 16);

    g.fillStyle = '#d6d4ce';
    g.fillRect(128, 128, 128, 128);
    g.strokeStyle = '#8b8a84';
    g.lineWidth = 4;
    g.strokeRect(134, 134, 116, 116);
    g.fillStyle = '#2a3038';
    g.fillRect(142, 144, 100, 56);
    g.fillStyle = '#56606c';
    g.fillRect(148, 150, 88, 12);
    g.fillRect(148, 168, 88, 12);
    g.fillRect(148, 186, 88, 10);
    g.fillStyle = '#1b1d22';
    g.fillRect(148, 224, 90, 20);
    g.fillRect(216, 206, 18, 12);

    return canvasTexture(c, { smooth: true });
  });
}

/**
 * Axis-aligned box whose faces all sample inside `uv` instead of `[0, 1]`.
 * @param {MeshBuilder} mb @param {string} key
 * @param {number} x @param {number} y @param {number} z
 * @param {number} sx @param {number} sy @param {number} sz
 * @param {[number, number, number, number]} uv
 */
function uvBox(mb, key, x, y, z, sx, sy, sz, uv) {
  const hx = sx / 2;
  const hy = sy / 2;
  const hz = sz / 2;
  const x0 = x - hx, x1 = x + hx, y0 = y - hy, y1 = y + hy, z0 = z - hz, z1 = z + hz;
  mb.quad(key, [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], uv);
  mb.quad(key, [x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], uv);
  mb.quad(key, [x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], uv);
  mb.quad(key, [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], uv);
  mb.quad(key, [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], uv);
}

/**
 * Builds a vertical 6-sided post mapped strictly inside `uv`.
 * @param {MeshBuilder} mb @param {string} key
 * @param {number} r @param {number} h @param {number} sides
 * @param {[number, number, number, number]} uv
 */
function addPost(mb, key, r, h, sides, uv) {
  for (let i = 0; i < sides; i++) {
    const a0 = (i / sides) * Math.PI * 2;
    const a1 = ((i + 1) / sides) * Math.PI * 2;
    const x0 = Math.cos(a0) * r;
    const z0 = Math.sin(a0) * r;
    const x1 = Math.cos(a1) * r;
    const z1 = Math.sin(a1) * r;
    mb.quad(key, [x1, 0, z1], [x0, 0, z0], [x0, h, z0], [x1, h, z1], uv);
  }
}

/**
 * Builds all roadside lay-bys on `ground` as at most two draw calls (ground and furniture).
 * @param {import('./ground.js').Ground} ground
 * @param {import('../render/bake.js').LightGrid} grid
 */
export function buildLaybys(ground, grid) {
  const group = new THREE.Group();
  group.name = 'laybys';
  const pads = (ground?.aprons || []).filter((p) => p.layby);
  if (!pads.length) return group;

  const groundMb = new MeshBuilder();
  const furnMb = new MeshBuilder();

  pads.forEach((pad, idx) => {
    const hw = pad.hw;
    const v0 = -pad.hd - ROAD_GAP;
    const v1 = pad.hd;
    const flip = pad.ux * pad.vz - pad.uz * pad.vx > 0;

    /** A point of the lay-by, `lift` over its floor. @param {number} u @param {number} v @param {number} [lift] @returns {[number, number, number]} */
    const pt = (u, v, lift = GROUND_LIFT) => {
      const x = pad.cx + pad.ux * u + pad.vx * v;
      const z = pad.cz + pad.uz * u + pad.vz * v;
      return [x, padHeight(pad, x, z) + lift, z];
    };
    /** @param {[number, number, number]} a @param {[number, number, number]} b @param {[number, number, number]} c @param {[number, number]} ua @param {[number, number]} ub @param {[number, number]} uc */
    const upTri = (a, b, c, ua, ub, uc) => {
      if (flip) groundMb.tri('ground', a, c, b, ua, uc, ub);
      else groundMb.tri('ground', a, b, c, ua, ub, uc);
    };
    /** @param {[number, number, number]} a @param {[number, number, number]} b @param {[number, number, number]} c @param {[number, number, number]} d @param {[number, number]} ua @param {[number, number]} ub @param {[number, number]} uc @param {[number, number]} ud */
    const upQuad = (a, b, c, d, ua, ub, uc, ud) => {
      upTri(a, b, c, ua, ub, uc);
      upTri(a, c, d, ua, uc, ud);
    };
    /** @param {number} ua @param {number} va @param {number} ub @param {number} vb */
    const skirt = (ua, va, ub, vb) => {
      const a = pt(ua, va);
      const b = pt(ub, vb);
      const c = pt(ub, vb, -SKIRT_DROP);
      const d = pt(ua, va, -SKIRT_DROP);
      const u0 = ASPHALT_U0;
      const u1 = ASPHALT_U0 + 0.08;
      if (flip) groundMb.quad('ground', b, a, d, c, [u0, 0, u1, 0.1]);
      else groundMb.quad('ground', a, b, c, d, [u0, 0, u1, 0.1]);
    };

    groundMb.setColor(0xffffff);
    const vLen0 = (-hw - TAPER) / TILE_LEN;
    const vLen1 = -hw / TILE_LEN;
    const vLen2 = hw / TILE_LEN;
    const vLen3 = (hw + TAPER) / TILE_LEN;

    upQuad(
      pt(-hw, v0), pt(hw, v0), pt(hw, v1), pt(-hw, v1),
      [ASPHALT_U0, vLen1], [ASPHALT_U0, vLen2], [ASPHALT_U1, vLen2], [ASPHALT_U1, vLen1],
    );
    upTri(
      pt(-hw - TAPER, v0), pt(-hw, v0), pt(-hw, v1),
      [ASPHALT_U0, vLen0], [ASPHALT_U0, vLen1], [ASPHALT_U1, vLen1],
    );
    upTri(
      pt(hw, v0), pt(hw + TAPER, v0), pt(hw, v1),
      [ASPHALT_U0, vLen2], [ASPHALT_U0, vLen3], [ASPHALT_U1, vLen2],
    );
    skirt(-hw - TAPER, v0, -hw, v1);
    skirt(-hw, v1, hw, v1);
    skirt(hw, v1, hw + TAPER, v0);

    const ly = LINE_LIFT;
    const lv0 = v0 + LINE_OFF;
    const lv1 = lv0 + LINE_WIDTH;
    for (let u = -hw + 0.4; u < hw - 0.4; u += DASH_PERIOD) {
      const u1 = Math.min(hw - 0.4, u + DASH_LEN);
      upQuad(
        pt(u, lv0, ly), pt(u1, lv0, ly), pt(u1, lv1, ly), pt(u, lv1, ly),
        [WHITE_UV[0], WHITE_UV[1]], [WHITE_UV[0], WHITE_UV[3]], [WHITE_UV[2], WHITE_UV[3]], [WHITE_UV[2], WHITE_UV[1]],
      );
    }

    const post = laybyPostPos(pad);
    const roadYaw = Math.atan2(pad.ux, pad.uz);
    furnMb.push(post.x, post.y, post.z, roadYaw);
    furnMb.setColor(0x9aa0a6);
    addPost(furnMb, 'furn', POST_R, POST_H, 6, UV_METAL);
    furnMb.setColor(0x4e545c);
    uvBox(furnMb, 'furn', 0, POST_H, 0, SIGN_SIZE, SIGN_SIZE, SIGN_DEPTH, UV_METAL);
    furnMb.setColor(0xffffff);
    const sh = SIGN_SIZE / 2;
    const sz = SIGN_DEPTH / 2 + 0.004;
    furnMb.quad('furn', [-sh, POST_H - sh, sz], [sh, POST_H - sh, sz], [sh, POST_H + sh, sz], [-sh, POST_H + sh, sz], UV_SIGN);
    furnMb.quad('furn', [sh, POST_H - sh, -sz], [-sh, POST_H - sh, -sz], [-sh, POST_H + sh, -sz], [sh, POST_H + sh, -sz], UV_SIGN);
    furnMb.pop();

    if (idx % 3 === 0) {
      const at = padPoint(pad, -post.dir * (pad.hw - 2.0), pad.hd - 0.8);
      const faceYaw = Math.atan2(-pad.vx, -pad.vz);
      furnMb.push(at.x, padHeight(pad, at.x, at.z), at.z, faceYaw);
      if (idx % 6 === 0) {
        const w = 0.56;
        const h = 0.96;
        const d = 0.44;
        furnMb.setColor(0x3e624e);
        uvBox(furnMb, 'furn', 0, h / 2, 0, w, h, d, UV_METAL);
        furnMb.setColor(0xffffff);
        furnMb.quad('furn', [-w / 2, 0, d / 2 + 0.004], [w / 2, 0, d / 2 + 0.004], [w / 2, h, d / 2 + 0.004], [-w / 2, h, d / 2 + 0.004], UV_BIN);
      } else {
        const w = 0.95;
        const h = 1.85;
        const d = 0.72;
        furnMb.setColor(0xd6d4ce);
        uvBox(furnMb, 'furn', 0, h / 2, 0, w, h, d, UV_METAL);
        furnMb.setColor(0xffffff);
        furnMb.quad('furn', [-w / 2, 0, d / 2 + 0.004], [w / 2, 0, d / 2 + 0.004], [w / 2, h, d / 2 + 0.004], [-w / 2, h, d / 2 + 0.004], UV_BOX);
      }
      furnMb.pop();
    }
  });

  if (!groundMb.isEmpty()) {
    const { geometry } = groundMb.geometry(['ground']);
    bakeGeometry(geometry, grid, { wrap: 0.6 });
    const mesh = new THREE.Mesh(geometry, psxLambert({ map: laybyGroundTexture(), baked: true, wet: true }));
    mesh.name = 'layby-ground';
    group.add(mesh);
  }
  if (!furnMb.isEmpty()) {
    const { geometry } = furnMb.geometry(['furn']);
    bakeGeometry(geometry, grid, { wrap: 0.6 });
    const mesh = new THREE.Mesh(geometry, psxLambert({ map: laybyFurnTexture(), vertexColors: true, baked: true, wet: true }));
    mesh.name = 'layby-furniture';
    group.add(mesh);
  }
  return group;
}
