/**
 * Street lamps and the town. Lamps are one mesh; the buildings are merged per 320 m cell (a
 * draw call per material each) so the far ones can be hidden. Trees live in build-trees.js.
 */

import * as THREE from 'three';
import { MeshBuilder } from '../render/builder.js';
import { psxBasic, psxLambert } from '../render/psx.js';
import { bakeGeometry } from '../render/bake.js';
import { SHOP_SIGN_ATLAS, awningTexture, latticeTexture, metalTexture, parkingTexture, shopSignAtlas, shopTexture, shutterTexture, signAtlas, windowTextures } from '../render/textures.js';
import { makeRng } from '../core/rng.js';
import { LAMP_HEIGHT, LAMP_REACH, SIGN_COLORS } from './scatter.js';
import { cityStyle } from './layout.js';

/** @typedef {import('./scatter.js').Lamp} Lamp */
/** @typedef {import('./scatter.js').Building} Building */
/** @typedef {[number, number, number]} V3 */

/** Meters per facade texture tile (8 bays of 3 m). */
const FACADE = 24;

/** @param {number} i @param {number} [span] */
function signUv(i, span = 1) {
  const du = 0.5 / 512;
  const dv = 0.5 / 256;
  return [i / 8 + du, dv, (i + span) / 8 - du, 1 - dv];
}

/** @param {number} row */
function shopSignUv(row) {
  const { w, h, pad, tileW, tileH, slot } = SHOP_SIGN_ATLAS;
  const y0 = row * slot + pad;
  return [(pad + 0.5) / w, 1 - (y0 + tileH - 0.5) / h, (pad + tileW - 0.5) / w, 1 - (y0 + 0.5) / h];
}

/**
 * @param {Lamp[]} lamps
 * @param {import('../render/bake.js').LightGrid} grid
 */
export function buildLamps(lamps, grid) {
  const b = new MeshBuilder();
  const H = LAMP_HEIGHT;
  /** One arm and its head, reaching `reach` along +Z at height `h`, scaled by `k`. */
  const arm = (reach, h, k) => {
    b.box('pole', 0, h - 0.05, reach / 2, 0.09, 0.09, reach);
    b.box('pole', 0, h - 0.12 * k, reach, 0.38 * k, 0.14 * k, 0.82 * k);
    const y = h - 0.195 * k;
    const w = 0.15 * k;
    const l = 0.36 * k;
    b.quad('lens', [-w, y, reach - l], [w, y, reach - l], [w, y, reach + l], [-w, y, reach + l]);
  };
  for (const l of lamps) {
    b.push(l.x, l.y, l.z, l.yaw);
    b.cylinder('pole', 0, H / 2, 0, 0.11, H, 6, 'y', { caps: false });
    arm(LAMP_REACH, H, 1);
    b.pop();
    b.push(l.x, l.y, l.z, l.yaw + Math.PI);
    const backH = l.back.hy - l.y;
    arm(l.back.reach, backH, l.back.reach < LAMP_REACH ? 0.7 : 1);
    b.pop();
  }
  const mesh = b.mesh({ pole: psxLambert({ color: 0x6c7076, baked: true }), lens: psxBasic({ color: 0xffb24c, lit: true }) });
  bakeGeometry(mesh.geometry, grid);
  mesh.name = 'lamps';
  return mesh;
}

const WALL_TINTS = [0xd8d2c4, 0xc9cdd2, 0xbfb4a2, 0xd6cbb8, 0xa9b0b6, 0xe2ddd2, 0xb8a990];
const HOUSE_TINTS = [0xe4ddcc, 0xd2cab6, 0xc8ccc8, 0xbcae96, 0xe8e2d6, 0xa8a69c];
const ROOF_TINTS = [0x3a3d44, 0x4a3530, 0x34404a, 0x575a5e, 0x5c3f2c];
const METAL_TINTS = [0xc4cacd, 0xa9b4b8, 0x8fa3a8, 0xb8b0a0, 0x9ca88f, 0x7f97b0];
/** Buildings are merged per cell of this size, so the ones lost in the fog are not drawn. */
const TOWN_CELL = 320;

/**
 * The town, as one group of chunk meshes (one per TOWN_CELL square, a draw call per material
 * each). Each building kind has its own shape: offices and apartment blocks with lit windows and
 * roof clutter, towers with a stepped crown and a mast, houses with a pitched roof, warehouses and
 * sheds in corrugated metal with roller doors, garages with lit shutters, factories with a
 * saw-tooth roof, konbini with their glowing fronts, shophouses with an awning and a lit signboard,
 * walk-up apartments with their open corridors, narrow townhouses, machiya and coin parking lots.
 * @param {Building[]} buildings
 * @param {import('../render/bake.js').LightGrid} grid
 * @returns {THREE.Group}
 */
export function buildTown(buildings, grid) {
  /** @type {Map<string, { b: MeshBuilder, x: number, z: number, n: number }>} */
  const cells = new Map();
  for (const bd of buildings) {
    const key = `${Math.floor(bd.x / TOWN_CELL)},${Math.floor(bd.z / TOWN_CELL)}`;
    let cell = cells.get(key);
    if (!cell) cells.set(key, (cell = { b: new MeshBuilder(), x: 0, z: 0, n: 0 }));
    cell.x += bd.x;
    cell.z += bd.z;
    cell.n++;
    addBuilding(cell.b, bd);
  }
  const front = (/** @type {import('../render/textures.js').Front} */ kind) => {
    const t = windowTextures(kind);
    return psxLambert({ map: t.map, emissiveMap: t.emissive, emissive: 0xffffff, vertexColors: true, baked: true });
  };
  const mats = {
    wall: front('wall'),
    wallBand: front('wallBand'),
    wallTile: front('wallTile'),
    wallFlat: front('wallFlat'),
    roof: psxLambert({ vertexColors: true, baked: true }),
    metal: psxLambert({ map: metalTexture(), vertexColors: true, baked: true }),
    shutter: psxLambert({ map: shutterTexture(), vertexColors: true, baked: true }),
    shop: psxBasic({ color: 0xe8f4ff, lit: true }),
    band: psxBasic({ vertexColors: true }),
    sign: psxBasic({ map: signAtlas(SIGN_COLORS) }),
    shopfront: psxBasic({ map: shopTexture(), vertexColors: true }),
    shopsign: psxBasic({ map: shopSignAtlas() }),
    awning: psxLambert({ map: awningTexture(), vertexColors: true, baked: true, side: THREE.DoubleSide }),
    timber: psxLambert({ map: latticeTexture(), vertexColors: true, baked: true }),
    lot: psxLambert({ map: parkingTexture(), baked: true }),
  };
  const group = new THREE.Group();
  group.name = 'town';
  /** @type {{ mesh: THREE.Mesh, x: number, z: number }[]} */
  const chunks = [];
  group.userData.chunks = chunks;
  for (const [key, cell] of cells) {
    const mesh = cell.b.mesh(mats);
    bakeGeometry(mesh.geometry, grid);
    mesh.name = `town-${key}`;
    group.add(mesh);
    chunks.push({ mesh, x: cell.x / cell.n, z: cell.z / cell.n });
  }
  return group;
}

/**
 * Four walls of a box footprint with one material, the texture running round.
 * @param {MeshBuilder} b @param {string} key @param {number} hw @param {number} hd @param {number} h
 * @param {(len: number, h: number) => number[]} uv
 * @param {number} [front0] height the front wall (+Z) starts at, over a ground floor
 */
function walls(b, key, hw, hd, h, uv, front0 = 0) {
  const f = uv(hw * 2, h);
  f[1] += front0 / FACADE;
  b.quad(key, [-hw, front0, hd], [hw, front0, hd], [hw, h, hd], [-hw, h, hd], f);
  b.quad(key, [hw, 0, -hd], [-hw, 0, -hd], [-hw, h, -hd], [hw, h, -hd], uv(hw * 2, h));
  b.quad(key, [hw, 0, hd], [hw, 0, -hd], [hw, h, -hd], [hw, h, hd], uv(hd * 2, h));
  b.quad(key, [-hw, 0, -hd], [-hw, 0, hd], [-hw, h, hd], [-hw, h, -hd], uv(hd * 2, h));
}

/** @param {MeshBuilder} b @param {Building} bd */
function addBuilding(b, bd) {
  const rng = makeRng(bd.seed);
  const hw = bd.w / 2;
  const hd = bd.d / 2;
  b.push(bd.x, bd.y, bd.z, bd.yaw);
  const kind = bd.kind;
  if (kind === 'warehouse' || kind === 'garage' || kind === 'factory') shed(b, rng, bd, hw, hd);
  else if (kind === 'house') house(b, rng, bd, hw, hd);
  else if (kind === 'konbini') konbiniBox(b, bd, hw, hd);
  else if (kind === 'shop') shophouse(b, rng, bd, hw, hd);
  else if (kind === 'walkup') walkup(b, rng, bd, hw, hd);
  else if (kind === 'townhouse') townhouse(b, rng, bd, hw, hd);
  else if (kind === 'machiya') machiya(b, rng, bd, hw, hd);
  else if (kind === 'parking') parking(b, rng, bd, hw, hd);
  else office(b, rng, bd, hw, hd);
  b.pop();
}

/** Height of a town building's ground floor, meters. */
const GROUND_FLOOR = 4.2;
/** Weights of a shop front, a shutter, a garage door and a lobby. */
const GROUND_DOWNTOWN = [35, 25, 10, 30];
const GROUND_ELSEWHERE = [45, 30, 15, 10];
const TILE_LO = new THREE.Color(0xb5a48e);
const TILE_HI = new THREE.Color(0x8d9a94);
const _tile = new THREE.Color();

/** A tile color for one building. @param {ReturnType<typeof makeRng>} rng */
const tileTint = (rng) => _tile.lerpColors(TILE_LO, TILE_HI, rng.next());

/**
 * The ground floor of a front that faces the road, in adjacent quads on the wall's own plane.
 * @param {MeshBuilder} b @param {ReturnType<typeof makeRng>} rng @param {number} hw @param {number} z @param {boolean} downtown
 */
function groundFloor(b, rng, hw, z, downtown) {
  const weights = downtown ? GROUND_DOWNTOWN : GROUND_ELSEWHERE;
  let r = rng.next() * 100;
  const pick = weights.findIndex((w) => (r -= w) < 0);
  /** @param {string} key @param {number} x0 @param {number} x1 @param {number} y0 @param {number} y1 @param {number[]} [uv] */
  const face = (key, x0, x1, y0, y1, uv) => b.quad(key, [x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z], uv);
  const top = GROUND_FLOOR;
  if (pick === 0) {
    b.setColor(rng.pick(SHOP_TINTS));
    face('shopfront', -hw, hw, 0, 3.4, [0, 0, (hw * 2) / 4, 1]);
    b.setColor(rng.pick(AWNING_TINTS));
    face('roof', -hw, hw, 3.4, top);
  } else if (pick === 1) {
    b.setColor(0xb4b8bc);
    face('shutter', -hw, hw, 0, 3.4, [0, 0, Math.max(1, Math.round(hw / 1.5)), 1]);
    b.setColor(0x6a6c70);
    face('roof', -hw, hw, 3.4, top);
  } else if (pick === 2) {
    const dw = Math.min(2.6, hw - 0.5);
    b.setColor(0x8a8880);
    face('roof', -hw, -dw, 0, top);
    face('roof', dw, hw, 0, top);
    face('roof', -dw, dw, 3.3, top);
    b.setColor(0x80848a);
    face('shutter', -dw, dw, 0, 3.3, [0, 0, 1, 1]);
  } else {
    b.setColor(0x1c2733);
    face('roof', -hw, -1.2, 0, 3.4);
    face('roof', 1.2, hw, 0, 3.4);
    b.setColor(0xffe6b0);
    face('band', -1.2, 1.2, 0, 2.9);
    b.setColor(0x1c2733);
    face('roof', -1.2, 1.2, 2.9, 3.4);
    b.setColor(0x9a978e);
    face('roof', -hw, hw, 3.4, top);
  }
}

/**
 * The top of a flat roof over 9 m: a low parapet and one of a water tank, a lift house, two air
 * units or (one in eight) a billboard toward the road. At most 50 triangles.
 * @param {MeshBuilder} b @param {ReturnType<typeof makeRng>} rng @param {number} hw @param {number} hd @param {number} y
 */
function rooftop(b, rng, hw, hd, y) {
  const p = y + 0.6;
  b.setColor(0x8c8a82);
  b.quad('roof', [-hw, y, hd], [hw, y, hd], [hw, p, hd], [-hw, p, hd]);
  b.quad('roof', [hw, y, -hd], [-hw, y, -hd], [-hw, p, -hd], [hw, p, -hd]);
  b.quad('roof', [hw, y, hd], [hw, y, -hd], [hw, p, -hd], [hw, p, hd]);
  b.quad('roof', [-hw, y, -hd], [-hw, y, hd], [-hw, p, hd], [-hw, p, -hd]);
  const i = 0.2;
  b.quad('roof', [hw - i, y, hd - i], [-hw + i, y, hd - i], [-hw + i, p, hd - i], [hw - i, p, hd - i]);
  b.quad('roof', [-hw + i, y, -hd + i], [hw - i, y, -hd + i], [hw - i, p, -hd + i], [-hw + i, p, -hd + i]);
  b.quad('roof', [hw - i, y, -hd + i], [hw - i, y, hd - i], [hw - i, p, hd - i], [hw - i, p, -hd + i]);
  b.quad('roof', [-hw + i, y, hd - i], [-hw + i, y, -hd + i], [-hw + i, p, -hd + i], [-hw + i, p, hd - i]);
  const x = -hw * 0.45;
  const z = -hd * 0.3;
  if (rng.chance(1 / 8)) {
    const k = Math.min(1, (hw - 0.4) / 2);
    const w = 1.8 * k;
    const bz = hd - 0.8;
    const n = rng.int(0, 4);
    b.setColor(0x55585c);
    for (const sx of [-w * 0.8, w * 0.8]) b.box('roof', sx, y + 0.75, bz - 0.15, 0.18, 1.5, 0.18, { top: false });
    b.setColor(0xffffff);
    const top = y + 1.5 + 3.6 * k;
    b.quad('sign', [-w, y + 1.5, bz], [w, y + 1.5, bz], [w, top, bz], [-w, top, bz], signUv(n, 4));
    b.setColor(0x3a3d42);
    b.quad('roof', [w, y + 1.5, bz - 0.05], [-w, y + 1.5, bz - 0.05], [-w, top, bz - 0.05], [w, top, bz - 0.05]);
    return;
  }
  const kind = rng.int(0, 2);
  if (kind === 0) {
    b.setColor(0x55585c);
    for (const sx of [-0.7, 0.7]) b.box('roof', x + sx, y + 0.6, z, 0.14, 1.2, 1.4, { top: false });
    b.setColor(0x9aa0a4);
    b.cylinder('roof', x, y + 2.1, z, 1.1, 1.8, 6, 'y', { caps: true });
  } else if (kind === 1) {
    b.setColor(0xb4b0a6);
    b.box('roof', x, y + 1.3, z, 2.6, 2.6, 2.4);
    b.setColor(0x4a3a2e);
    b.quad('roof', [x - 0.45, y, z + 1.22], [x + 0.45, y, z + 1.22], [x + 0.45, y + 2.0, z + 1.22], [x - 0.45, y + 2.0, z + 1.22]);
  } else {
    for (const sx of [x, -x]) {
      b.setColor(0xc4c6c2);
      b.box('roof', sx, y + 0.45, z, 1.4, 0.9, 1.1);
      b.setColor(0x2a2c30);
      for (let k = 0; k < 6; k++) {
        const a0 = (k / 6) * Math.PI * 2;
        const a1 = ((k + 1) / 6) * Math.PI * 2;
        b.tri('roof', [sx, y + 0.92, z], [sx + Math.cos(a1) * 0.42, y + 0.92, z + Math.sin(a1) * 0.42], [sx + Math.cos(a0) * 0.42, y + 0.92, z + Math.sin(a0) * 0.42]);
      }
    }
  }
}

/**
 * Offices, apartment blocks and towers.
 * @param {MeshBuilder} b @param {ReturnType<typeof makeRng>} rng @param {Building} bd @param {number} hw @param {number} hd
 */
function office(b, rng, bd, hw, hd) {
  const h = Math.max(2, Math.round(bd.h / 3)) * 3 + 0.4;
  const style = cityStyle(bd.x, bd.z);
  const tower = bd.kind === 'tower';
  const half = bd.seed % 2 === 0;
  const front = tower ? 'wallBand' : bd.kind === 'apartment' ? 'wallFlat'
    : half && style === 'downtown' ? 'wallBand' : half && style === 'midtown' ? 'wallTile' : 'wall';
  const tint = () => (front === 'wallTile' ? tileTint(rng) : rng.pick(WALL_TINTS));
  b.setColor(tint());
  const u0 = rng.int(0, 7) / 8;
  const v0 = rng.int(0, 7) / 8;
  /** @param {number} len @param {number} hh */
  const uv = (len, hh) => [u0, v0, u0 + len / FACADE, v0 + hh / FACADE];
  // A tower steps in for its top fifth and carries a mast with a red aviation lamp.
  const base = tower ? Math.round((h * 0.8) / 3) * 3 + 0.4 : h;
  const floor0 = style ? Math.min(GROUND_FLOOR, base) : 0;
  walls(b, front, hw, hd, base, uv, floor0);
  if (floor0) groundFloor(b, rng, hw, hd, style === 'downtown');
  b.setColor(0x4a4c50);
  b.quad('roof', [hw, base, -hd], [-hw, base, -hd], [-hw, base, hd], [hw, base, hd]);
  if (tower) {
    const k = 0.72;
    const top = h - base;
    b.push(0, base, 0);
    b.setColor(tint());
    walls(b, front, hw * k, hd * k, top, uv);
    b.setColor(0x3e4044);
    b.quad('roof', [hw * k, top, -hd * k], [-hw * k, top, -hd * k], [-hw * k, top, hd * k], [hw * k, top, hd * k]);
    rooftop(b, rng, hw * k, hd * k, top);
    b.setColor(0x3e4044);
    b.box('roof', 0, top + 4, 0, 0.5, 8, 0.5);
    b.setColor(0xff2a1a);
    b.box('band', 0, top + 8.2, 0, 0.6, 0.5, 0.6);
    b.pop();
  } else {
    if (h > 9) rooftop(b, rng, hw, hd, h);
    if (bd.kind === 'apartment') {
      b.setColor(0xcfcac0);
      for (let y = 6; y < h - 1; y += 3) b.box('roof', 0, y - 0.1, hd + 0.55, bd.w - 0.6, 0.18, 1.1);
    }
  }
  if (bd.sign >= 0) sign(b, rng, bd, hw, hd, h);
}

/**
 * A two-storey house with a pitched roof along its width.
 * @param {MeshBuilder} b @param {ReturnType<typeof makeRng>} rng @param {Building} bd @param {number} hw @param {number} hd
 */
function house(b, rng, bd, hw, hd) {
  const h = Math.max(3, bd.h - 2.2);
  b.setColor(rng.pick(HOUSE_TINTS));
  const u0 = rng.int(0, 7) / 8;
  const v0 = rng.int(0, 7) / 8;
  walls(b, 'wall', hw, hd, h, (len, hh) => [u0, v0, u0 + len / FACADE, v0 + hh / FACADE]);
  const ridge = h + Math.min(hd, 4) * 0.6;
  const o = 0.5;
  b.setColor(rng.pick(ROOF_TINTS));
  b.quad('roof', [-hw - o, h - 0.2, hd + o], [hw + o, h - 0.2, hd + o], [hw + o, ridge, 0], [-hw - o, ridge, 0]);
  b.quad('roof', [hw + o, h - 0.2, -hd - o], [-hw - o, h - 0.2, -hd - o], [-hw - o, ridge, 0], [hw + o, ridge, 0]);
  b.setColor(rng.pick(HOUSE_TINTS));
  b.tri('roof', [hw, h, hd], [hw, h, -hd], [hw, ridge, 0]);
  b.tri('roof', [-hw, h, -hd], [-hw, h, hd], [-hw, ridge, 0]);
}

/**
 * Warehouses, sheds, garages and factories: corrugated walls, roller doors, a low roof.
 * @param {MeshBuilder} b @param {ReturnType<typeof makeRng>} rng @param {Building} bd @param {number} hw @param {number} hd
 */
function shed(b, rng, bd, hw, hd) {
  const h = bd.h;
  const tint = rng.pick(METAL_TINTS);
  b.setColor(tint);
  walls(b, 'metal', hw, hd, h, (len, hh) => [0, 0, len / 6, hh / 6]);
  const garage = bd.kind === 'garage';
  const doors = garage ? Math.max(2, Math.floor(bd.w / 6)) : bd.kind === 'warehouse' ? Math.max(1, Math.floor(bd.w / 18)) : 1;
  const dw = garage ? 3.6 : 5;
  const dh = garage ? 3.2 : 4.6;
  const span = bd.w / doors;
  for (let i = 0; i < doors; i++) {
    const cx = -hw + span * (i + 0.5);
    b.setColor(garage ? 0xd8dadc : 0xb4b8bc);
    b.quad('shutter', [cx - dw / 2, 0.05, hd + 0.05], [cx + dw / 2, 0.05, hd + 0.05], [cx + dw / 2, dh, hd + 0.05], [cx - dw / 2, dh, hd + 0.05], [0, 0, 1, 1]);
    if (garage) {
      b.setColor(0xfff2c8);
      b.box('band', cx, dh + 0.35, hd + 0.2, 0.9, 0.12, 0.25);
    }
  }
  b.setColor(0x5b6066);
  if (bd.roof === 'saw') {
    const n = Math.max(2, Math.round(bd.d / 7));
    const step = bd.d / n;
    for (let i = 0; i < n; i++) {
      const z0 = -hd + i * step;
      const z1 = z0 + step;
      b.setColor(0x5b6066);
      b.quad('roof', [-hw, h, z0], [hw, h, z0], [hw, h + 2.2, z1], [-hw, h + 2.2, z1]);
      b.setColor(0x2c3a48);
      b.quad('roof', [hw, h, z1], [-hw, h, z1], [-hw, h + 2.2, z1], [hw, h + 2.2, z1]);
    }
  } else {
    const ridge = h + Math.min(2.4, bd.d * 0.08);
    b.quad('roof', [-hw, h, hd], [hw, h, hd], [hw, ridge, 0], [-hw, ridge, 0]);
    b.quad('roof', [hw, h, -hd], [-hw, h, -hd], [-hw, ridge, 0], [hw, ridge, 0]);
    b.setColor(tint);
    b.tri('metal', [hw, h, hd], [hw, h, -hd], [hw, ridge, 0], [0, 0], [hd / 3, 0], [hd / 6, (ridge - h) / 6]);
    b.tri('metal', [-hw, h, -hd], [-hw, h, hd], [-hw, ridge, 0], [0, 0], [hd / 3, 0], [hd / 6, (ridge - h) / 6]);
  }
  if (bd.kind === 'factory') {
    b.setColor(0x8a8c8e);
    b.cylinder('roof', hw - 3, h + 7, -hd + 3, 0.9, 14, 8, 'y', { caps: false });
  }
}

/** @param {MeshBuilder} b @param {Building} bd @param {number} hw @param {number} hd */
function konbiniBox(b, bd, hw, hd) {
  const h = bd.h;
  b.setColor(0xf2f2ee);
  walls(b, 'wall', hw, hd, h, (len, hh) => [0, 0.5, len / FACADE, 0.5 + hh / FACADE]);
  b.setColor(0x4a4c50);
  b.quad('roof', [hw, h, -hd], [-hw, h, -hd], [-hw, h, hd], [hw, h, hd]);
  const z = hd + 0.02;
  b.setColor(0xffffff);
  b.quad('shopfront', [-hw * 0.86, 0.35, z], [hw * 0.86, 0.35, z], [hw * 0.86, 2.9, z], [-hw * 0.86, 2.9, z], [0, 0, (hw * 1.72) / 4, 1]);
  for (const [c, y0, y1] of [[0x1aa04a, 3.0, 3.3], [0xf4f4f4, 3.3, 3.55], [0x2a6ad8, 3.55, 3.85]]) {
    b.setColor(c);
    b.quad('band', [-hw, y0, z], [hw, y0, z], [hw, y1, z], [-hw, y1, z]);
  }
}

/**
 * A vertical neon sign on the street face.
 * @param {MeshBuilder} b @param {ReturnType<typeof makeRng>} rng @param {Building} bd
 * @param {number} hw @param {number} hd @param {number} h
 */
function sign(b, rng, bd, hw, hd, h) {
  const i = bd.sign % 8;
  const sx = (rng.chance(0.5) ? 1 : -1) * (hw - 1.2);
  const y0 = Math.min(3.2, h - 5);
  const y1 = y0 + 4.4;
  const z0 = hd + 0.15;
  const z1 = hd + 1.25;
  const r = signUv(i);
  b.setColor(0xffffff);
  b.quad('sign', [sx + 0.03, y0, z1], [sx + 0.03, y0, z0], [sx + 0.03, y1, z0], [sx + 0.03, y1, z1], r);
  b.quad('sign', [sx - 0.03, y0, z0], [sx - 0.03, y0, z1], [sx - 0.03, y1, z1], [sx - 0.03, y1, z0], r);
}

const AWNING_TINTS = [0xc0281e, 0x1f7a3e, 0x1d4fa6, 0xd8781e, 0x6a3a22, 0x2a2c30];
const SHOP_TINTS = [0xfff4e0, 0xe6f2ff, 0xffe8d8, 0xf4ffe8];
const CAR_TINTS = [0xe8e8e6, 0x1a1c20, 0x9aa0a6, 0xb01e1e, 0x1d3f8a, 0xd8d0b8, 0x3a5a3a, 0x5a5e66];

/**
 * A narrow shophouse: a lit shop on the ground floor under a striped awning and a lit signboard
 * (ラーメン, 居酒屋 with red lanterns, 薬局 and the rest, `SHOP_SIGNS`), two or three floors of
 * windows over it with air conditioners on the front, a water tank on the roof.
 * @param {MeshBuilder} b @param {ReturnType<typeof makeRng>} rng @param {Building} bd @param {number} hw @param {number} hd
 */
function shophouse(b, rng, bd, hw, hd) {
  const h = Math.max(6, Math.round(bd.h / 3) * 3) + 0.4;
  b.setColor(tileTint(rng));
  const u0 = rng.int(0, 7) / 8;
  const v0 = rng.int(0, 7) / 8;
  walls(b, 'wallTile', hw, hd, h, (len, hh) => [u0, v0, u0 + len / FACADE, v0 + hh / FACADE]);
  b.setColor(0x4a4c50);
  b.quad('roof', [hw, h, -hd], [-hw, h, -hd], [-hw, h, hd], [hw, h, hd]);
  if (bd.seed % 3 === 1 && h > 8) {
    const n = (bd.sign + 3) % 8;
    const sx = bd.seed % 2 ? hw - 0.5 : -hw + 0.5;
    b.setColor(0xffffff);
    b.quad('sign', [sx + 0.03, 4.3, hd + 0.75], [sx + 0.03, 4.3, hd + 0.15], [sx + 0.03, 6.7, hd + 0.15], [sx + 0.03, 6.7, hd + 0.75], signUv(n));
    b.quad('sign', [sx - 0.03, 4.3, hd + 0.15], [sx - 0.03, 4.3, hd + 0.75], [sx - 0.03, 6.7, hd + 0.75], [sx - 0.03, 6.7, hd + 0.15], signUv(n));
  }
  if (bd.seed % 4 === 2) {
    b.setColor(0xd8402a);
    for (const sx of [-0.8, 0.8]) b.box('band', sx, 1.9, hd + 0.25, 0.3, 0.45, 0.3);
  }
  const z = hd + 0.02;
  b.setColor(rng.pick(SHOP_TINTS));
  b.quad('shopfront', [-hw + 0.35, 0.1, z], [hw - 0.35, 0.1, z], [hw - 0.35, 2.75, z], [-hw + 0.35, 2.75, z], [0, 0, (bd.w - 0.7) / 4, 1]);
  b.setColor(rng.pick(AWNING_TINTS));
  b.quad('awning', [-hw + 0.2, 3.0, hd], [hw - 0.2, 3.0, hd], [hw - 0.2, 2.62, hd + 1.3], [-hw + 0.2, 2.62, hd + 1.3], [0, 0, bd.w / 2, 1]);
  b.quad('awning', [-hw + 0.2, 2.62, hd + 1.3], [hw - 0.2, 2.62, hd + 1.3], [hw - 0.2, 2.32, hd + 1.3], [-hw + 0.2, 2.32, hd + 1.3], [0, 0, bd.w / 2, 0.4]);
  const i = Math.max(0, bd.sign) % 8;
  const sw = Math.min(bd.w - 0.6, 6.5) / 2;
  b.setColor(0xffffff);
  b.quad('shopsign', [-sw, 3.15, z + 0.04], [sw, 3.15, z + 0.04], [sw, 3.95, z + 0.04], [-sw, 3.95, z + 0.04], shopSignUv(i));
  if (i === 1) {
    b.setColor(0xff3a1e);
    for (const sx of [-hw + 0.7, hw - 0.7]) b.box('band', sx, 2.0, hd + 0.5, 0.4, 0.55, 0.4);
  }
  b.setColor(0xd8d8d0);
  for (let y = 4.6; y < h - 1.5; y += 3) if (rng.chance(0.6)) b.box('roof', rng.range(-hw + 0.8, hw - 0.8), y, hd + 0.22, 0.8, 0.55, 0.4);
  if (h > 9) rooftop(b, rng, hw, hd, h);
}

/**
 * A walk-up apartment block: an open corridor on every floor along the front with its rail, a
 * row of doors, lamps under each corridor and a stair at one end; the flats sit behind it.
 * @param {MeshBuilder} b @param {ReturnType<typeof makeRng>} rng @param {Building} bd @param {number} hw @param {number} hd
 */
function walkup(b, rng, bd, hw, hd) {
  const floors = Math.max(2, Math.round(bd.h / 3));
  const h = floors * 3 + 0.5;
  const cd = 1.5;
  const tint = rng.pick(HOUSE_TINTS);
  b.setColor(tileTint(rng));
  const u0 = rng.int(0, 7) / 8;
  b.push(0, 0, -cd / 2);
  walls(b, 'wallTile', hw, hd - cd / 2, h, (len, hh) => [u0, 0, u0 + len / FACADE, hh / FACADE]);
  if (h > 9) rooftop(b, rng, hw, hd - cd / 2, h);
  b.setColor(0x4a4c50);
  b.quad('roof', [hw, h, -hd + cd / 2], [-hw, h, -hd + cd / 2], [-hw, h, hd - cd / 2], [hw, h, hd - cd / 2]);
  b.pop();
  const fz = hd - cd;
  const stair = -hw + 1.2;
  b.setColor(tint);
  b.box('roof', stair, h / 2, hd - cd / 2, 2.4, h, cd);
  for (let k = 0; k < floors; k++) {
    const y = k * 3;
    if (k > 0) {
      b.setColor(0xc8c4bc);
      b.box('roof', 1.2, y - 0.1, hd - cd / 2, bd.w - 2.4, 0.2, cd);
      b.setColor(0xe4e2dc);
      b.box('roof', 1.2, y + 0.5, hd - 0.06, bd.w - 2.4, 1.0, 0.12);
    }
    for (let x = stair + 2.2; x < hw - 0.8; x += 3.2) {
      b.setColor(0x3a3530);
      b.quad('roof', [x - 0.45, y + 0.05, fz + 0.01], [x + 0.45, y + 0.05, fz + 0.01], [x + 0.45, y + 2.1, fz + 0.01], [x - 0.45, y + 2.1, fz + 0.01]);
      if (rng.chance(0.7)) {
        b.setColor(0xfff0c0);
        b.box('band', x + 0.9, y + 2.65, fz + 0.3, 0.22, 0.08, 0.22);
      }
    }
  }
  b.setColor(0xe4e2dc);
  b.box('roof', 1.2, h - 0.25, hd - 0.06, bd.w - 2.4, 0.5, 0.12);
}

/**
 * A narrow two-storey townhouse with its gable to the street and a carport under the upper floor.
 * @param {MeshBuilder} b @param {ReturnType<typeof makeRng>} rng @param {Building} bd @param {number} hw @param {number} hd
 */
function townhouse(b, rng, bd, hw, hd) {
  const h = Math.max(5, bd.h - 1.8);
  const tint = rng.pick(HOUSE_TINTS);
  b.setColor(tint);
  const u0 = rng.int(0, 7) / 8;
  const v0 = rng.int(0, 7) / 8;
  walls(b, 'wall', hw, hd, h, (len, hh) => [u0, v0, u0 + len / FACADE, v0 + hh / FACADE]);
  const z = hd + 0.02;
  b.setColor(0x1c1e22);
  const left = rng.chance(0.5) ? 1 : -1;
  b.quad('roof', [left > 0 ? -hw + 0.3 : 0.3, 0.02, z], [left > 0 ? 0.6 : hw - 0.3, 0.02, z], [left > 0 ? 0.6 : hw - 0.3, 2.3, z], [left > 0 ? -hw + 0.3 : 0.3, 2.3, z]);
  b.setColor(0x6a4a30);
  const dx = left > 0 ? hw - 0.9 : -hw + 0.9;
  b.quad('roof', [dx - 0.45, 0.02, z], [dx + 0.45, 0.02, z], [dx + 0.45, 2.1, z], [dx - 0.45, 2.1, z]);
  b.setColor(0xfff0c8);
  b.box('band', dx, 2.35, hd + 0.12, 0.2, 0.2, 0.15);
  const ridge = h + hw * 0.75;
  const o = 0.35;
  b.setColor(rng.pick(ROOF_TINTS));
  b.quad('roof', [-hw - o, h - 0.15, -hd - o], [-hw - o, h - 0.15, hd + o], [0, ridge, hd + o], [0, ridge, -hd - o]);
  b.quad('roof', [hw + o, h - 0.15, hd + o], [hw + o, h - 0.15, -hd - o], [0, ridge, -hd - o], [0, ridge, hd + o]);
  b.setColor(tint);
  b.tri('roof', [-hw, h, hd], [hw, h, hd], [0, ridge, hd]);
  b.tri('roof', [hw, h, -hd], [-hw, h, -hd], [0, ridge, -hd]);
}

/**
 * A machiya: a wooden townhouse with a dark timber front, a lattice over the ground floor, a
 * lean-to roof over it, a slatted upper window, a tiled roof along the street and, at some, a red
 * lantern by a noren curtain at the door.
 * @param {MeshBuilder} b @param {ReturnType<typeof makeRng>} rng @param {Building} bd @param {number} hw @param {number} hd
 */
function machiya(b, rng, bd, hw, hd) {
  const h = Math.max(5.5, bd.h - 1.6);
  b.setColor(0xe2dacb);
  walls(b, 'wall', hw, hd, h, (len, hh) => [0, 0.5, len / FACADE, 0.5 + hh / FACADE]);
  const z = hd + 0.02;
  b.setColor(0x5a3e2a);
  b.quad('timber', [-hw, 0, z], [hw, 0, z], [hw, h, z], [-hw, h, z], [0.015, 0.5, 0.016, 0.501]);
  b.setColor(0x9a7a58);
  b.quad('timber', [-hw + 0.3, 0.15, z + 0.02], [hw - 1.5, 0.15, z + 0.02], [hw - 1.5, 2.7, z + 0.02], [-hw + 0.3, 2.7, z + 0.02], [0, 0, (bd.w - 1.8) / 1.2, 2.55 / 1.2]);
  b.quad('timber', [-hw * 0.7, 3.9, z + 0.02], [hw * 0.7, 3.9, z + 0.02], [hw * 0.7, 5.0, z + 0.02], [-hw * 0.7, 5.0, z + 0.02], [0, 0, (hw * 1.4) / 1.2, 1.1 / 1.2]);
  b.setColor(0x3a3d44);
  b.quad('roof', [-hw - 0.2, 3.45, hd], [hw + 0.2, 3.45, hd], [hw + 0.2, 2.95, hd + 1.05], [-hw - 0.2, 2.95, hd + 1.05]);
  const ridge = h + Math.min(hd, 4) * 0.55;
  const o = 0.6;
  b.quad('roof', [-hw - o, h - 0.2, hd + o], [hw + o, h - 0.2, hd + o], [hw + o, ridge, 0], [-hw - o, ridge, 0]);
  b.quad('roof', [hw + o, h - 0.2, -hd - o], [-hw - o, h - 0.2, -hd - o], [-hw - o, ridge, 0], [hw + o, ridge, 0]);
  b.setColor(0xe2dacb);
  b.tri('roof', [hw, h, hd], [hw, h, -hd], [hw, ridge, 0]);
  b.tri('roof', [-hw, h, -hd], [-hw, h, hd], [-hw, ridge, 0]);
  const door = hw - 0.75;
  b.setColor(0x1d2a4a);
  b.quad('awning', [door - 0.6, 1.5, z + 0.12], [door + 0.6, 1.5, z + 0.12], [door + 0.6, 2.5, z + 0.12], [door - 0.6, 2.5, z + 0.12], [0, 0, 0.3, 1]);
  if (bd.seed % 3 === 0) {
    b.setColor(0xff3a1e);
    b.box('band', door + 0.9, 2.0, hd + 0.4, 0.42, 0.6, 0.42);
  }
}

/**
 * A coin parking lot: marked bays, a low curb round three sides, the cars parked in it
 * (`Building.cars`, placed by buildings.js with their colliders) and the lit P sign by the street.
 * @param {MeshBuilder} b @param {ReturnType<typeof makeRng>} rng @param {Building} bd @param {number} hw @param {number} hd
 */
function parking(b, rng, bd, hw, hd) {
  b.setColor(0xffffff);
  b.quad('lot', [-hw, 0.32, hd], [hw, 0.32, hd], [hw, 0.32, -hd], [-hw, 0.32, -hd], [0, 0, bd.w / 2.5, bd.d / 5]);
  b.setColor(0xb8b4a8);
  b.box('roof', 0, 0.35, -hd + 0.1, bd.w, 0.18, 0.2);
  b.box('roof', -hw + 0.1, 0.35, 0, 0.2, 0.18, bd.d);
  b.box('roof', hw - 0.1, 0.35, 0, 0.2, 0.18, bd.d);
  for (const car of bd.cars || []) {
    b.push(car.u, 0.3, car.v);
    b.setColor(CAR_TINTS[car.color % CAR_TINTS.length]);
    b.box('roof', 0, 0.62, 0, 1.72, 0.72, 4.3);
    b.setColor(0x22272e);
    b.box('roof', 0, 1.26, -0.2, 1.5, 0.56, 2.2);
    b.pop();
  }
  const px = hw - 0.5;
  const pz = hd - 0.5;
  b.setColor(0x8a8e94);
  b.box('roof', px, 2.3, pz, 0.14, 4.6, 0.14);
  b.setColor(0xffffff);
  b.quad('shopsign', [px - 0.62, 3.6, pz + 0.09], [px + 0.62, 3.6, pz + 0.09], [px + 0.62, 4.6, pz + 0.09], [px - 0.62, 4.6, pz + 0.09], shopSignUv(8));
  b.quad('shopsign', [px + 0.62, 3.6, pz - 0.09], [px - 0.62, 3.6, pz - 0.09], [px - 0.62, 4.6, pz - 0.09], [px + 0.62, 4.6, pz - 0.09], shopSignUv(8));
}
