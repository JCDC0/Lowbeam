/**
 * Meshes for the street vending machines (`vending.js`): a box each with its lit front drawn on one
 * canvas in four designs (a red cola, a blue sports drink, a white coffee, a green tea machine),
 * all in one mesh: a thousand machines are 14k triangles, and two draw calls for the island beat two
 * per chunk. The front is unlit, so it glows at night as a real one does; the cabinet takes the light
 * pools.
 */

import * as THREE from 'three';
import { MeshBuilder } from '../render/builder.js';
import { psxLambert } from '../render/psx.js';
import { bakeGeometry } from '../render/bake.js';
import { canvasTexture, makeCanvas } from '../render/textures.js';
import { VENDING } from './vending.js';
import { bentTube, chamferBox } from './fittings.js';

const TILE_W = 64;
const TILE_H = 128;
/**
 * Each design: the cabinet's color, its trim, and the colors of the drinks on show.
 * @type {[string, string, string[]][]}
 */
const DESIGNS = [
  ['#c8161c', '#f4f4f4', ['#d01818', '#f2f2f2', '#e8c020']],
  ['#1c56c0', '#f4f4f4', ['#2a7ae0', '#f2f2f2', '#9ad0f0']],
  ['#ecebe6', '#2a2c30', ['#6a3a1c', '#2a2a2a', '#c89040']],
  ['#2c8a3c', '#f4f4f4', ['#3a9a3a', '#c8d878', '#f2f2f2']],
];

/**
 * @param {import('./vending.js').Machine[]} machines
 * @param {import('../render/bake.js').LightGrid} grid
 */
export function buildVending(machines, grid) {
  const group = new THREE.Group();
  group.name = 'vending';
  if (!machines.length) return group;
  const atlas = frontAtlas();
  const mats = {
    body: psxLambert({ color: 0xffffff, vertexColors: true, baked: true, skin: 'metal' }),
    front: psxLambert({ map: atlas, emissiveMap: atlas, color: 0xb4b8bc, emissive: 0xc8c8c8, baked: true, side: THREE.DoubleSide }),
  };
  const b = new MeshBuilder();
  const { w, d, h } = VENDING;
  const zDoor = d / 2 - 0.04;
  const zGlass = zDoor - 0.04;
  const glassY0 = 0.88;
  const glassY1 = h - 0.1;
  const glassX = w / 2 - 0.065;
  const vSplit = 1 - 68 / TILE_H;
  const CAB_COLORS = [0xb6262a, 0x2456ac, 0xe4e3de, 0x307e40];
  /** @param {import('./vending.js').Machine} m @param {number} side */
  const hasNeighbor = (m, side) => {
    const lx = Math.cos(m.yaw) * side;
    const lz = -Math.sin(m.yaw) * side;
    for (const o of machines) {
      if (o === m) continue;
      const dx = o.x - m.x;
      const dz = o.z - m.z;
      if (Math.abs(o.y - m.y) > 1.5) continue;
      if (Math.hypot(dx, dz) < w + 0.65 && dx * lx + dz * lz > 0.2) return true;
    }
    return false;
  };
  machines.forEach((m, i) => {
    b.push(m.x, m.y, m.z, m.yaw);
    b.setColor(0x282b30);
    for (const sx of [-0.34, 0.34]) b.box('body', sx, 0.035, -0.02, 0.09, 0.07, d - 0.2, { top: false, bottom: false });

    const cab = CAB_COLORS[m.design % CAB_COLORS.length];
    b.setColor(cab);
    chamferBox(b, 'body', 0, 0.07 + (glassY0 - 0.07) / 2, -0.02, w, glassY0 - 0.07, d - 0.04, 0.03, { top: true, bottom: true });
    chamferBox(b, 'body', 0, glassY0 + (glassY1 - glassY0) / 2, -0.04, w, glassY1 - glassY0, d - 0.08, 0.03, { top: false, bottom: false });
    const jambW = w / 2 - glassX;
    for (const sx of [-1, 1]) {
      b.box('body', sx * (glassX + jambW / 2), glassY0 + (glassY1 - glassY0) / 2, (zGlass + zDoor) / 2, jambW, glassY1 - glassY0, zDoor - zGlass, { top: false, bottom: false });
    }
    b.setColor(0x3a3e44);
    chamferBox(b, 'body', 0, (glassY1 + h) / 2, -0.015, w, h - glassY1, d - 0.02, 0.03, { top: true, bottom: true });

    const u0 = (m.design * TILE_W) / (TILE_W * DESIGNS.length);
    const u1 = ((m.design + 1) * TILE_W) / (TILE_W * DESIGNS.length);
    const x = w / 2 - 0.03;
    b.setColor(0xffffff);
    b.quad('front', [-x, 0.09, zDoor + 0.004], [x, 0.09, zDoor + 0.004], [x, glassY0, zDoor + 0.004], [-x, glassY0, zDoor + 0.004], [u1, 0, u0, vSplit]);
    b.quad('front', [-glassX, glassY0, zGlass + 0.003], [glassX, glassY0, zGlass + 0.003], [glassX, glassY1, zGlass + 0.003], [-glassX, glassY1, zGlass + 0.003], [u1, vSplit, u0, 1]);

    b.setColor(0x2c3036);
    b.quad('body', [-glassX, glassY1, zGlass], [glassX, glassY1, zGlass], [glassX, glassY1, zDoor], [-glassX, glassY1, zDoor]);
    b.quad('body', [glassX, glassY0, zGlass], [-glassX, glassY0, zGlass], [-glassX, glassY0, zDoor], [glassX, glassY0, zDoor]);
    b.quad('body', [-glassX, glassY0, zGlass], [-glassX, glassY1, zGlass], [-glassX, glassY1, zDoor], [-glassX, glassY0, zDoor]);
    b.quad('body', [glassX, glassY1, zGlass], [glassX, glassY0, zGlass], [glassX, glassY0, zDoor], [glassX, glassY1, zDoor]);

    b.setColor(0x22262c);
    b.quad('body', [-0.22, 0.25, zDoor + 0.025], [0.34, 0.25, zDoor + 0.025], [0.34, 0.39, zDoor + 0.004], [-0.22, 0.39, zDoor + 0.004]);
    b.quad('body', [-0.22, 0.23, zDoor + 0.004], [0.34, 0.23, zDoor + 0.004], [0.34, 0.25, zDoor + 0.025], [-0.22, 0.25, zDoor + 0.025]);
    b.setColor(0x464b52);
    b.quad('body', [-0.22, 0.24, zDoor + 0.026], [0.34, 0.24, zDoor + 0.026], [0.34, 0.26, zDoor + 0.026], [-0.22, 0.26, zDoor + 0.026]);
    b.setColor(0x25282e);
    b.box('body', -0.25, 0.61, zDoor + 0.012, 0.22, 0.21, 0.024, { top: true, bottom: true });

    b.setColor(0x202428);
    for (const side of [-1, 1]) {
      const vx = side * (w / 2 + 0.004);
      if (side > 0) {
        b.quad('body', [vx, 0.24, -0.05], [vx, 0.24, -0.28], [vx, 0.48, -0.28], [vx, 0.48, -0.05]);
      } else {
        b.quad('body', [vx, 0.24, -0.28], [vx, 0.24, -0.05], [vx, 0.48, -0.05], [vx, 0.48, -0.28]);
      }
    }

    if (i % 3 === 2) {
      const side = !hasNeighbor(m, -1) ? -1 : !hasNeighbor(m, 1) ? 1 : 0;
      if (side !== 0) {
        const bx = side * (w / 2 + 0.2);
        b.setColor(0xd2d6d8);
        chamferBox(b, 'body', bx, 0.37, -0.09, 0.32, 0.74, 0.44, 0.025, { top: true, bottom: true });
        b.setColor(0x2f5f9e);
        b.box('body', bx, 0.78, -0.09, 0.33, 0.08, 0.45, { top: true, bottom: false });
        for (const hx of [-0.075, 0.075]) {
          b.setColor(0x2a2e34);
          bentTube(b, 'body', [[bx + hx, 0.56, 0.128], [bx + hx, 0.56, 0.145]], 0.054, 6, { capEnd: true });
        }
      }
    }
    b.setColor(0xffffff);
    b.pop();
  });
  const geo = b.geometry(['body', 'front']);
  const mesh = new THREE.Mesh(bakeGeometry(geo.geometry, grid, { wrap: 0.6 }), geo.keys.map((k) => mats[k]));
  mesh.name = 'vending-machines';
  group.add(mesh);
  return group;
}

/** The four machine fronts side by side, each 64 by 128. */
function frontAtlas() {
  const c = makeCanvas(TILE_W * DESIGNS.length, TILE_H);
  const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d'));
  DESIGNS.forEach(([body, trim, drinks], i) => {
    const x = i * TILE_W;
    g.fillStyle = body;
    g.fillRect(x, 0, TILE_W, TILE_H);
    g.fillStyle = '#f6fbff';
    g.fillRect(x + 4, 6, TILE_W - 8, 62);
    for (let r = 0; r < 3; r++) {
      for (let k = 0; k < 6; k++) {
        g.fillStyle = drinks[(r * 2 + k) % drinks.length];
        g.fillRect(x + 7 + k * 8.6, 10 + r * 19, 6, 12);
        g.fillStyle = '#20242a';
        g.fillRect(x + 7 + k * 8.6, 24 + r * 19, 6, 2);
        g.fillStyle = (r + k) % 4 === 0 ? '#e83030' : '#3ad04a';
        g.fillRect(x + 8 + k * 8.6, 27 + r * 19, 4, 1.5);
      }
    }
    g.fillStyle = trim;
    g.fillRect(x + 4, 72, TILE_W - 8, 4);
    g.fillStyle = '#121418';
    g.fillRect(x + 40, 82, 16, 14);
    g.fillStyle = '#ff9a3a';
    g.fillRect(x + 43, 85, 10, 3);
    g.fillStyle = '#121418';
    g.fillRect(x + 8, 104, TILE_W - 16, 16);
    g.fillStyle = trim;
    g.fillRect(x + 8, 102, TILE_W - 16, 2);
  });
  return canvasTexture(c);
}
