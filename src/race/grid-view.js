/**
 * Where a grid race starts: a banner over the road with three lamps under it, a checkered line and the boxes on the asphalt. Nothing solid.
 */

import * as THREE from 'three';
import { psxBasic, psxLambert } from '../render/psx.js';
import { FONT } from '../render/fonts.js';
import { canvasTexture, makeCanvas } from '../render/textures.js';
import { GRID_STARTS, gridBoxes, gridLanes } from './grid.js';

const HEIGHT = 7;
const SEEN = 900;
const BOX = [2.3, 5.2];

/** The banner with the place's name. @param {import('./grid.js').GridStart} start */
function banner(start) {
  const c = makeCanvas(1024, 128);
  const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d'));
  g.fillStyle = '#14161c';
  g.fillRect(0, 0, 1024, 128);
  for (let i = 0; i < 8; i++) {
    for (let j = 0; j < 4; j++) {
      g.fillStyle = (i + j) % 2 ? '#14161c' : '#f4f1e6';
      g.fillRect(i * 32, j * 32, 32, 32);
      g.fillRect(768 + i * 32, j * 32, 32, 32);
    }
  }
  g.fillStyle = '#ffb21e';
  g.fillRect(256, 0, 512, 8);
  g.fillRect(256, 120, 512, 8);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#ffb21e';
  g.font = `bold 50px ${FONT.display}`;
  g.fillText('GRID', 512, 44, 480);
  g.fillStyle = '#ffffff';
  g.font = `bold 34px ${FONT.display}`;
  g.fillText(start.name, 512, 92, 480);
  return canvasTexture(c, { smooth: true });
}

/** The line's checks on the left, the worn white of a box's corners on the right. */
function paint() {
  const c = makeCanvas(256, 128);
  const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d'));
  for (let i = 0; i < 128 * 64; i++) {
    const [x, y] = [i % 128, Math.floor(i / 128) * 2];
    const worn = ((x * 73 + y * 151) % 17) / 17;
    const white = (Math.floor(x / 16) + Math.floor(y / 32)) % 2;
    const v = Math.round((white ? 226 : 24) - worn * (white ? 46 : -14));
    g.fillStyle = `rgb(${v},${v},${v - 6})`;
    g.fillRect(x, y, 1, 2);
    const w = Math.round(232 - worn * 60);
    g.fillStyle = `rgb(${w},${w},${w - 8})`;
    g.fillRect(128 + x, y, 1, 2);
  }
  return canvasTexture(c, { smooth: true });
}

export class GridView {
  /** @param {import('../traffic/net.js').TrafficNet} net */
  constructor(net) {
    this.group = new THREE.Group();
    const steel = psxLambert({ color: 0x8e979e, local: true });
    const dark = psxLambert({ color: 0x1b1e24, local: true });
    const road = psxLambert({ map: paint(), local: true, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
    this.lamps = { off: psxBasic({ color: 0x3a1010 }), red: psxBasic({ color: 0xff2a1c }), green: psxBasic({ color: 0x35ff6a }) };
    const post = new THREE.CylinderGeometry(0.13, 0.17, 1, 10);
    const disc = new THREE.CylinderGeometry(0.42, 0.42, 0.14, 18);
    disc.rotateX(Math.PI / 2);
    /** @type {{ start: import('./grid.js').GridStart, group: THREE.Group, lamps: THREE.Mesh[], x: number, z: number }[]} */
    this.starts = [];
    for (const start of GRID_STARTS) {
      const lanes = gridLanes(net, start);
      if (!lanes.length) continue;
      const q = net.sample(lanes[0], start.s, { x: 0, z: 0, tx: 0, tz: 1, y: 0 });
      const { path } = lanes[0].road;
      const at = path.nearest(q.x, q.z);
      const mid = path.sample(at.s);
      const w = lanes[0].road.hwAt(at.s) * 2 + 1.6;
      const group = new THREE.Group();
      group.position.set(mid.x, q.y, mid.z);
      // The name reads right for those on the grid.
      group.rotation.y = Math.atan2(q.tx, q.tz) + Math.PI;
      for (const side of [-1, 1]) {
        const p = new THREE.Mesh(post, steel);
        p.scale.y = HEIGHT + 1.2;
        p.position.set((side * w) / 2, p.scale.y / 2, 0);
        group.add(p);
      }
      const face = new THREE.Mesh(new THREE.BoxGeometry(w, 1.5, 0.16), psxBasic({ map: banner(start) }));
      face.position.y = HEIGHT + 0.6;
      const [from, to] = [lanes[0], lanes[lanes.length - 1]].map((l) => {
        const c = net.sample(l, start.s, { x: 0, z: 0, tx: 0, tz: 1, y: 0 });
        return group.worldToLocal(new THREE.Vector3(c.x, c.y, c.z)).x;
      });
      const middle = (from + to) / 2;
      const housing = new THREE.Mesh(new THREE.BoxGeometry(4.2, 1.15, 0.3), dark);
      housing.position.set(middle, HEIGHT - 0.75, 0);
      const lamps = [-1.35, 0, 1.35].map((x) => {
        const lamp = new THREE.Mesh(disc, this.lamps.off);
        lamp.position.set(middle + x, HEIGHT - 0.75, 0.2);
        return lamp;
      });
      group.add(face, housing, ...lamps, new THREE.Mesh(this.ground(net, start, group, [from, to]), road));
      group.visible = false;
      this.group.add(group);
      this.starts.push({ start, group, lamps, x: q.x, z: q.z });
    }
  }

  /** The line and the corners of the boxes, on the road as it lies. @param {any} net @param {import('./grid.js').GridStart} start @param {THREE.Group} group @param {number[]} across */
  ground(net, start, group, across) {
    const pos = /** @type {number[]} */ ([]);
    const uv = /** @type {number[]} */ ([]);
    const v = new THREE.Vector3();
    group.updateMatrixWorld(true);
    /** @param {number[][]} pts @param {number[]} box */
    const quad = (pts, [u0, v0, u1, v1]) => {
      const uvs = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
      const flip = (pts[1][0] - pts[0][0]) * (pts[2][2] - pts[0][2]) - (pts[1][2] - pts[0][2]) * (pts[2][0] - pts[0][0]) > 0;
      for (const i of flip ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3]) {
        v.fromArray(pts[i]);
        group.worldToLocal(v);
        pos.push(v.x, v.y + 0.03, v.z);
        uv.push(...uvs[i]);
      }
    };
    const lane = gridLanes(net, start)[0];
    const l = net.sample(lane, start.s, { x: 0, z: 0, tx: 0, tz: 1, y: 0 });
    const reach = Math.abs(across[1] - across[0]) + 3.4;
    const side = Math.sign(across[1] - across[0]) || 1;
    // Local +x of the group, which faces the drivers, is their right.
    const at = (/** @type {number} */ a, /** @type {number} */ f) => [l.x - l.tz * a * side + l.tx * f, l.y, l.z + l.tx * a * side + l.tz * f];
    quad([at(-1.7, 0), at(reach - 1.7, 0), at(reach - 1.7, 2.6), at(-1.7, 2.6)], [0.004, 0, 0.496, 1]);
    for (const b of gridBoxes(net, start, 16)) {
      const p = (/** @type {number} */ a, /** @type {number} */ f) => [b.x + b.tz * a + b.tx * f, b.y, b.z - b.tx * a + b.tz * f];
      const [w, d] = [BOX[0] / 2, BOX[1] / 2];
      quad([p(-w, d - 0.16), p(w, d - 0.16), p(w, d), p(-w, d)], [0.52, 0.02, 0.98, 0.12]);
      for (const s of [-1, 1]) quad([p(s * w - 0.08, d - 1.5), p(s * w + 0.08, d - 1.5), p(s * w + 0.08, d), p(s * w - 0.08, d)], [0.52, 0.2, 0.6, 0.9]);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.computeVertexNormals();
    return geo;
  }

  /** @param {{ x: number, z: number }} eye @param {import('./street-race.js').ActiveRace['grid'] | null} grid the race that has its start here */
  update(eye, grid) {
    for (const s of this.starts) {
      s.group.visible = Math.hypot(s.x - eye.x, s.z - eye.z) < SEEN;
      if (!s.group.visible) continue;
      const on = grid?.start === s.start ? grid : null;
      s.lamps.forEach((lamp, i) => {
        lamp.material = !on ? this.lamps.off : on.hold <= 0 ? this.lamps.green : i < on.lamps ? this.lamps.red : this.lamps.off;
      });
    }
  }
}

