/**
 * Draws Hoshi Island's circuit and Ferris wheel (`kuroshio/resort.js`). The wheel turns, its cabins hang upright and its light runs
 * through the colors.
 */

import * as THREE from 'three';
import { bakeGeometry } from '../render/bake.js';
import { MeshBuilder } from '../render/builder.js';
import { FONT } from '../render/fonts.js';
import { psxBasic, psxLambert } from '../render/psx.js';
import { canvasTexture, concreteTexture, makeCanvas } from '../render/textures.js';
import { WHEEL } from './kuroshio/resort.js';

/** @typedef {import('./kuroshio/resort.js').Resort} Resort */

/** Seconds the wheel takes for one turn, and its lights for all the colors. */
const TURN = 150;
const COLORS = 24;
/** Pieces its rim is made of, and the meters from the camera it is seen at. */
const RIM = 36;
const FAR = 3000;
const STEPS = 8;

function boardTexture() {
  const c = makeCanvas(1024, 128);
  const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d'));
  g.fillStyle = '#10131c';
  g.fillRect(0, 0, 1024, 128);
  g.fillStyle = '#e8203a';
  g.fillRect(0, 0, 1024, 10);
  g.fillRect(0, 118, 1024, 10);
  g.fillStyle = '#ffffff';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = `bold 62px ${FONT.display}`;
  g.fillText('HOSHI CIRCUIT', 400, 68, 640);
  g.font = `bold 48px ${FONT.jp}`;
  g.fillText('星島', 880, 66, 180);
  return canvasTexture(c, { smooth: true });
}

/** The start line's checks, the grid and the kerbs, all lying on the road. @param {MeshBuilder} b @param {Resort} r */
function paint(b, r) {
  for (const [ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz, red] of r.kerbs) b.quad(red ? 'red' : 'white', [ax, ay, az], [bx, by, bz], [cx, cy, cz], [dx, dy, dz]);
  const { start } = r;
  const flat = (/** @type {number} */ x0, /** @type {number} */ x1, /** @type {number} */ z0, /** @type {number} */ z1) => b.quad('white', [x0, 0.04, z1], [x1, 0.04, z1], [x1, 0.04, z0], [x0, 0.04, z0]);
  b.push(start.x, start.y, start.z, start.yaw);
  const cell = 0.7;
  const n = Math.floor((start.hw * 2) / cell);
  for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) if ((i + j) % 2) flat((i - n / 2) * cell, (i + 1 - n / 2) * cell, j * cell, (j + 1) * cell);
  for (let i = 0; i < 12; i++) {
    const [x, z] = [[-4.3, 0, 4.3][i % 3], -5 - i * 4.5];
    flat(x - 1.3, x + 1.3, z - 0.18, z);
    for (const side of [-1.3, 1.15]) flat(x + side, x + side + 0.15, z - 1.4, z - 0.18);
  }
  b.pop();
}

/** @param {MeshBuilder} b @param {Resort} r */
function gantry(b, r) {
  const { start, size: { gantry: G } } = r;
  const w = start.hw + G.off;
  b.push(start.x, start.y, start.z, start.yaw);
  for (const side of [1, -1]) b.box('steel', side * w, (G.under + G.tall) / 2, 0, G.post * 1.4, G.under + G.tall, G.post * 1.4);
  b.box('steel', 0, G.under + G.tall / 2, 0, w * 2, G.tall, 0.7, { bottom: true });
  // Seen by those who arrive, and from the other side.
  b.quad('board', [w - 0.4, G.under + 0.15, -0.4], [0.4 - w, G.under + 0.15, -0.4], [0.4 - w, G.under + G.tall - 0.15, -0.4], [w - 0.4, G.under + G.tall - 0.15, -0.4], [0, 0, 1, 1]);
  b.quad('board', [0.4 - w, G.under + 0.15, 0.4], [w - 0.4, G.under + 0.15, 0.4], [w - 0.4, G.under + G.tall - 0.15, 0.4], [0.4 - w, G.under + G.tall - 0.15, 0.4], [0, 0, 1, 1]);
  for (let i = -2; i <= 2; i++) b.box('lampRed', i * 0.9, G.under - 0.35, -0.3, 0.5, 0.5, 0.3, { bottom: true });
  b.pop();
}

/** A stand faces the road on its left: rows of seats going up from there, under a roof. @param {MeshBuilder} b @param {Resort} r */
function stands(b, r) {
  const S = r.size.stand;
  r.stands.forEach((at, i) => {
    b.push(at.x, at.y, at.z, at.yaw);
    const [step, rise] = [(S.deep - 2) / STEPS, 0.62];
    for (let k = 0; k < STEPS; k++) {
      const top = 1.4 + k * rise;
      const x = S.deep / 2 - step * (k + 0.5);
      b.box('concrete', x, top / 2 - 0.8, 0, step, top + 1.6, S.long, { uvScale: 1 / 6 });
      b.box((i + k) % 3 ? 'seatA' : 'seatB', x - 0.25, top + 0.2, 0, 0.5, 0.4, S.long - 2);
    }
    b.box('concrete', -S.deep / 2 + 0.6, S.tall / 2 - 0.8, 0, 1.2, S.tall + 1.6, S.long, { uvScale: 1 / 6 });
    b.box('roof', -0.6, S.tall, 0, S.deep - 1, 0.35, S.long + 1, { bottom: true });
    b.box('strip', S.deep / 2 - 1.2, S.tall, 0, 0.12, 0.3, S.long + 1, { bottom: true });
    for (const z of [-0.33, 0, 0.33]) b.box('flood', 1.5, S.tall - 0.3, z * S.long, 0.5, 0.16, 5, { bottom: true });
    b.pop();
  });
}

/** Garages in a row toward the road, on the building's right, and a glazed floor over them. @param {MeshBuilder} b @param {Resort} r */
function pits(b, r) {
  const P = r.size.pits;
  const { pits: at } = r;
  b.push(at.x, at.y, at.z, at.yaw);
  b.box('concrete', 0, P.tall / 2 - 0.8, 0, P.deep, P.tall + 1.6, P.long, { uvScale: 1 / 6 });
  const face = -P.deep / 2 - 0.06;
  const bays = 9;
  const each = P.long / bays;
  for (let i = 0; i < bays; i++) {
    const z = -P.long / 2 + each * (i + 0.5);
    b.box(i % 3 === 1 ? 'open' : 'door', face, 1.9, z, 0.14, 3.6, each - 1.2);
    b.box('glass', face, 5.9, z, 0.14, 1.9, each - 0.5);
  }
  b.box('strip', face - 0.1, 4.3, 0, 0.16, 0.35, P.long, { bottom: true });
  b.box('roof', -1.2, P.tall + 0.15, 0, P.deep + 3, 0.3, P.long + 1, { bottom: true });
  b.pop();
}

/** The wheel's feet, in the scene; and what turns, round its own hub. @param {MeshBuilder} b @param {MeshBuilder} rotor @param {Resort} r */
function wheel(b, rotor, r) {
  const { r: R, hub, leg, deep } = WHEEL;
  b.push(r.wheel.x, r.wheel.y, r.wheel.z, r.wheel.yaw);
  for (const x of [-1, 1]) {
    for (const z of [-1, 1]) {
      const n = 10;
      for (let i = 0; i < n; i++) {
        const t = (i + 0.5) / n;
        b.box('steel', x * (deep + (2.4 - deep) * t), hub * t, z * leg * (1 - t), 1, hub / n + 0.4, 1.4, { bottom: true });
      }
    }
  }
  b.cylinder('steel', 0, hub, 0, 1.2, 6.4, 10, 'x');
  b.box('concrete', 0, 0.2, 0, deep * 2 + 6, 1.6, leg * 2 + 6, { uvScale: 1 / 6 });
  b.pop();
  const at = (/** @type {number} */ a, /** @type {number} */ d, /** @type {number} */ x) => /** @type {[number, number, number]} */ ([x, Math.cos(a) * d, Math.sin(a) * d]);
  for (const x of [-1.5, 1.5]) {
    for (let i = 0; i < RIM; i++) {
      const [a, c] = [(i / RIM) * Math.PI * 2, ((i + 1) / RIM) * Math.PI * 2];
      for (const [key, d, w] of /** @type {[string, number, number][]} */ ([['neon', R, 0.5], ['neon', R * 0.62, 0.28]])) {
        rotor.quad(key, at(a, d - w, x), at(a, d + w, x), at(c, d + w, x), at(c, d - w, x));
        rotor.quad(key, at(c, d - w, x), at(c, d + w, x), at(a, d + w, x), at(a, d - w, x));
      }
      if (i % 2) continue;
      const side = 0.16 / R;
      rotor.quad('spoke', at(a - side * 6, 1, x), at(a - side, R, x), at(a + side, R, x), at(a + side * 6, 1, x));
      rotor.quad('spoke', at(a + side * 6, 1, x), at(a + side, R, x), at(a - side, R, x), at(a - side * 6, 1, x));
    }
  }
}

export class ResortView {
  /** @param {Resort} r @param {import('../render/bake.js').LightGrid} grid */
  constructor(r, grid) {
    this.group = new THREE.Group();
    this.group.name = 'resort';
    const b = new MeshBuilder();
    const rotor = new MeshBuilder();
    const lying = new MeshBuilder();
    paint(lying, r);
    gantry(b, r);
    stands(b, r);
    pits(b, r);
    wheel(b, rotor, r);
    /** @type {Record<string, THREE.Material>} */
    const mats = {
      concrete: psxLambert({ map: concreteTexture(), color: 0xc4c6c8, baked: true }),
      steel: psxLambert({ color: 0xaab0b8, baked: true }),
      roof: psxLambert({ color: 0x2b3140, baked: true }),
      seatA: psxLambert({ color: 0x2d5fae, baked: true }),
      seatB: psxLambert({ color: 0xd8dce2, baked: true }),
      door: psxLambert({ color: 0x8f959c, baked: true }),
      open: psxBasic({ color: 0xffe2b0, lit: true }),
      glass: psxBasic({ color: 0x9fc4d8, lit: true }),
      flood: psxBasic({ color: 0xf4f8ff, lit: true }),
      strip: psxBasic({ color: 0xff2f55, lit: true }),
      lampRed: psxBasic({ color: 0xff2418 }),
      board: psxBasic({ map: boardTexture(), lit: true }),
    };
    const flat = { baked: true, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 };
    /** @type {Record<string, THREE.Material>} */
    const ground = { red: psxLambert({ color: 0xc4242c, ...flat }), white: psxLambert({ color: 0xe4e4de, ...flat }) };
    for (const [builder, set, name] of /** @type {[MeshBuilder, Record<string, THREE.Material>, string][]} */ ([[b, mats, 'resort-stone'], [lying, ground, 'resort-paint']])) {
      const built = builder.geometry(Object.keys(set));
      const mesh = new THREE.Mesh(bakeGeometry(built.geometry, grid, { wrap: 0.6 }), built.keys.map((k) => set[k]));
      mesh.name = name;
      this.group.add(mesh);
    }
    this.neon = psxBasic({ color: 0xffffff, fog: false });
    const parts = { neon: this.neon, spoke: psxBasic({ color: 0x59606c, fog: false }) };
    const built = rotor.geometry(Object.keys(parts));
    const stand = new THREE.Group();
    stand.position.set(r.wheel.x, r.wheel.y + WHEEL.hub, r.wheel.z);
    stand.rotation.y = r.wheel.yaw;
    this.rotor = new THREE.Mesh(built.geometry, built.keys.map((k) => parts[/** @type {'neon' | 'spoke'} */ (k)]));
    this.cabins = new THREE.InstancedMesh(new THREE.BoxGeometry(2.2, 2.3, 2), psxBasic({ color: 0xfff0c8, lit: true }), WHEEL.cabins);
    this.cabins.frustumCulled = false;
    stand.add(this.rotor, this.cabins);
    this.group.add(stand);
    this.stand = stand;
    this.time = 0;
    this.step(0);
  }

  /** @param {number} dt */
  step(dt) {
    this.time += dt;
    const turn = (this.time / TURN) * Math.PI * 2;
    this.rotor.rotation.x = turn;
    for (let i = 0; i < WHEEL.cabins; i++) {
      const a = turn + (i / WHEEL.cabins) * Math.PI * 2;
      this.cabins.setMatrixAt(i, _m.makeTranslation(0, Math.cos(a) * WHEEL.r - 1.6, Math.sin(a) * WHEEL.r));
    }
    this.cabins.instanceMatrix.needsUpdate = true;
    this.neon.color.setHSL((this.time / COLORS) % 1, 0.95, 0.6);
  }

  /** @param {THREE.Camera} camera */
  update(camera) {
    this.stand.visible = camera.position.distanceToSquared(this.stand.position) < FAR * FAR;
  }
}

const _m = new THREE.Matrix4();
