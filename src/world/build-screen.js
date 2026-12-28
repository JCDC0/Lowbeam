/** Draws the house with the screen on HANBIT's corner and the square beside it (`kuroshio/screen.js`), and runs its pictures. */

import * as THREE from 'three';
import { makeRng } from '../core/rng.js';
import { bakeGeometry } from '../render/bake.js';
import { SCREEN_H, SCREEN_W, paintChase, paintIdle } from '../render/big-screen.js';
import { signFont } from '../render/fonts.js';
import { psxBasic, psxLambert } from '../render/psx.js';
import { canvasTexture } from '../render/textures.js';
import { GeoAcc } from './build-temple.js';
import { HANBIT_NAME } from './kuroshio/hanbit-signs.js';
import { BAY, TOWER } from './kuroshio/screen.js';

/** @typedef {[number, number, number]} V3 */

/** From how far the pictures run (m) and how many a second; farther off the last one stays. */
const RUN = { near: 420, fps: 12 };
const STEEL = 0x59626e;
const DARK = 0x23262d;
const PALE = 0xb9bcc0;
const PINK = 0xff3fa8;
const CYAN = 0x38e4ff;
const WHITE = 0xfff4e0;

/** A point on the drum: `a` from its front, to the right of who looks at it. @param {number} r @param {number} y @param {number} a @returns {V3} */
const on = (r, y, a) => [Math.sin(a) * r, y, Math.cos(a) * r];

/** The curtain wall: panes in frames, each floor with its slab, some lit. @returns {{ map: THREE.Texture, emissive: THREE.Texture }} */
function glassTextures() {
  const make = () => Object.assign(document.createElement('canvas'), { width: 256, height: 256 });
  const [c, e] = [make(), make()];
  const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d'));
  const ge = /** @type {CanvasRenderingContext2D} */ (e.getContext('2d'));
  const rng = makeRng(8104);
  g.fillStyle = '#2b3138';
  g.fillRect(0, 0, 256, 256);
  ge.fillStyle = '#000';
  ge.fillRect(0, 0, 256, 256);
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 4; col++) {
      const [x, y] = [col * 64 + 4, row * 64 + 12];
      const sky = g.createLinearGradient(x, y, x + 40, y + 50);
      const shade = rng.range(0.8, 1.15);
      sky.addColorStop(0, `rgb(${112 * shade},${138 * shade},${156 * shade})`);
      sky.addColorStop(0.5, `rgb(${58 * shade},${80 * shade},${100 * shade})`);
      sky.addColorStop(1, `rgb(${36 * shade},${50 * shade},${68 * shade})`);
      g.fillStyle = sky;
      g.fillRect(x, y, 56, 48);
      g.fillStyle = 'rgba(220,235,245,0.16)';
      g.beginPath();
      g.moveTo(x + 8, y + 48);
      g.lineTo(x + 30, y);
      g.lineTo(x + 42, y);
      g.lineTo(x + 20, y + 48);
      g.fill();
      g.fillStyle = '#20252b';
      g.fillRect(x + 27, y, 2, 48);
      g.fillRect(x, y + 32, 56, 2);
      if (rng.chance(0.8)) {
        const tone = rng.pick([[255, 214, 150], [255, 236, 206], [190, 224, 255], [255, 150, 206]]);
        const glow = ge.createLinearGradient(0, y, 0, y + 48);
        glow.addColorStop(0, `rgb(${tone.join()})`);
        glow.addColorStop(1, `rgb(${tone.map((v) => v * 0.34).join()})`);
        ge.fillStyle = glow;
        ge.fillRect(x, y, 56, 48);
        ge.fillStyle = 'rgba(0,0,0,0.72)';
        // Who works late: a desk, a plant, a back at the window.
        for (let k = 0; k < 3; k++) {
          const [w, h] = [rng.range(5, 13), rng.range(8, 24)];
          ge.fillRect(x + rng.range(0, 42), y + 48 - h, w, h);
        }
        ge.fillRect(x + 27, y, 2, 48);
        ge.fillRect(x, y + 32, 56, 2);
      }
    }
    g.fillStyle = '#6c747c';
    g.fillRect(0, row * 64, 256, 8);
    g.fillStyle = '#171a1f';
    g.fillRect(0, row * 64 + 8, 256, 3);
  }
  for (let k = 0; k < 900; k++) {
    g.fillStyle = `rgba(10,12,16,${rng.range(0.03, 0.14)})`;
    g.fillRect(rng.range(0, 256), rng.range(0, 256), rng.range(1, 3), rng.range(2, 12));
  }
  return { map: canvasTexture(c, { repeat: true, smooth: true }), emissive: canvasTexture(e, { repeat: true, smooth: true }) };
}

/** The two standing signs. @returns {THREE.Texture} */
function signTexture() {
  const c = Object.assign(document.createElement('canvas'), { width: 64, height: 256 });
  const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d'));
  const fill = g.createLinearGradient(0, 0, 0, 256);
  fill.addColorStop(0, '#ff3f9c');
  fill.addColorStop(1, '#6a24d8');
  g.fillStyle = fill;
  g.fillRect(0, 0, 64, 256);
  g.strokeStyle = '#ffe9f4';
  g.lineWidth = 4;
  g.strokeRect(5, 5, 54, 246);
  g.fillStyle = '#ffffff';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = signFont(HANBIT_NAME, 48);
  [...HANBIT_NAME].forEach((ch, i) => g.fillText(ch, 32, 38 + i * 60));
  return canvasTexture(c, { smooth: true });
}

/** A mesh from corners with uv. @param {number[]} pos @param {number[]} uv */
function pictureGeometry(pos, uv) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.computeVertexNormals();
  return geo;
}

/** A piece of the drum's wall between two angles, seen from outside. @param {number} r0 @param {number} r1 @param {number} y0 @param {number} y1 @param {number} a0 @param {number} a1 @param {number} n @param {number} us @param {number} v0 @param {number} v1 */
function bent(r0, r1, y0, y1, a0, a1, n, us, v0, v1) {
  const pos = [];
  const uv = [];
  for (let i = 0; i < n; i++) {
    const [p, q] = [i / n, (i + 1) / n];
    const [a, b] = [a0 + (a1 - a0) * p, a0 + (a1 - a0) * q];
    const [A, B, C, D] = [on(r0, y0, a), on(r0, y0, b), on(r1, y1, b), on(r1, y1, a)];
    pos.push(...A, ...B, ...C, ...A, ...C, ...D);
    uv.push(p * us, v0, q * us, v0, q * us, v1, p * us, v0, q * us, v1, p * us, v1);
  }
  return { pos, uv };
}

/** @param {{ pos: number[], uv: number[] }[]} parts */
const joined = (parts) => pictureGeometry(parts.flatMap((p) => p.pos), parts.flatMap((p) => p.uv));

/** A tube along an arc of the drum. @param {GeoAcc} acc @param {number} r @param {number} y @param {number} a0 @param {number} a1 @param {number} n @param {number} thick @param {number} hex */
function ring(acc, r, y, a0, a1, n, thick, hex) {
  const spine = Array.from({ length: n + 1 }, (_, i) => on(r, y, a0 + ((a1 - a0) * i) / n));
  acc.loft(spine, spine.map(() => thick), 6, hex, Math.abs(a1 - a0) < 6);
}

/** @param {GeoAcc} solid @param {GeoAcc} glow */
function drum(solid, glow) {
  const { r, lobby, body, top, mast, panel } = TOWER;
  solid.lathe(0, 0, 0, [[r, -2.6], [r, 0.12], [r - 0.16, 0.3], [0, 0.3]], 40, 0x7d7a76);
  for (let k = 0; k < 12; k++) {
    const a = ((k + 0.5) / 12) * Math.PI * 2;
    const foot = on(r - 0.62, 0.3, a);
    solid.loft([foot, on(r - 0.62, 0.62, a), on(r - 0.66, 2.6, a), on(r - 0.5, lobby - 0.35, a), on(r - 0.4, lobby + 0.05, a)], [0.42, 0.29, 0.24, 0.34, 0.6], 10, PALE);
    const lamp = on(r - 1.15, lobby - 0.12, a + 0.26);
    glow.lathe(lamp[0], lamp[1], lamp[2], [[0, -0.1], [0.24, -0.04], [0.28, 0.06]], 10, WHITE);
  }
  // The canopy with its lip, a tube of light under it and one over it.
  solid.lathe(0, 0, 0, [[r - 1.6, lobby - 0.02], [r + 0.16, lobby + 0.06], [r + 0.42, lobby + 0.3], [r + 0.42, lobby + 0.62], [r + 0.1, lobby + 0.92], [r - 0.7, lobby + 1.02]], 40, STEEL);
  ring(glow, r + 0.3, lobby + 0.02, 0, Math.PI * 2, 40, 0.075, PINK);
  ring(glow, r + 0.06, lobby + 1.08, 0, Math.PI * 2, 40, 0.07, CYAN);
  // Fins up the wall, not where the screen hangs, and a slab's edge at every floor.
  for (let k = 0; k < 26; k++) {
    const a = (k / 26) * Math.PI * 2;
    if (Math.cos(a) > Math.cos(panel.arc + 0.2)) continue;
    solid.loft([on(r - 0.5, lobby + 0.9, a), on(r - 0.16, lobby + 2.2, a), on(r - 0.16, body - 1.2, a), on(r - 0.5, body + 0.3, a)], [0.08, 0.17, 0.17, 0.08], 6, PALE);
  }
  for (let y = lobby + 4.2; y < body - 1; y += 3.45) solid.lathe(0, y, 0, [[r - 0.62, -0.13], [r - 0.36, -0.07], [r - 0.36, 0.07], [r - 0.62, 0.13]], 40, STEEL);
  solid.lathe(0, 0, 0, [[r - 0.7, body - 0.2], [r + 0.1, body + 0.05], [r + 0.3, body + 0.35], [r + 0.3, body + 0.65], [r - 0.1, body + 0.95], [r - 2.4, body + 1.05]], 40, STEEL);
  ring(glow, r + 0.34, body + 0.5, 0, Math.PI * 2, 40, 0.08, PINK);
  // Upper floors, their ribs, and the bright hoop that leans over the front.
  for (let k = 0; k < 14; k++) {
    const a = (k / 14) * Math.PI * 2;
    solid.loft([on(6.9, body + 1, a), on(6.75, top - 0.6, a), on(6.1, top + 0.35, a)], [0.16, 0.14, 0.06], 6, PALE);
  }
  solid.lathe(0, 0, 0, [[6.5, top - 0.5], [6.95, top - 0.2], [6.95, top + 0.1], [6.2, top + 0.5], [2.6, top + 0.75], [2.2, top + 1.5], [0, top + 1.7]], 32, DARK);
  const hoop = (/** @type {number} */ a, /** @type {number} */ out = 0) => /** @type {V3} */ ([Math.sin(a) * (8.7 + out), top + 1.5 - Math.cos(a) * 1.7, Math.cos(a) * (8.7 + out)]);
  const loop = Array.from({ length: 41 }, (_, i) => (i / 40) * Math.PI * 2);
  solid.loft(loop.map((a) => hoop(a)), loop.map(() => 0.34), 8, STEEL, false);
  glow.loft(loop.map((a) => hoop(a, 0.36)), loop.map(() => 0.1), 6, CYAN, false);
  for (let k = 0; k < 8; k++) {
    const a = ((k + 0.5) / 8) * Math.PI * 2;
    solid.loft([on(6.4, top - 0.1, a), on(7.8, top + 0.5 - Math.cos(a) * 0.9, a), hoop(a)], [0.15, 0.12, 0.17], 6, STEEL);
  }
  solid.loft([[0, top + 1.2, 0], [0, top + 3.2, 0], [0, mast, 0]], [0.42, 0.24, 0.07], 8, PALE);
  for (const [y, a, w] of [[top + 2.9, 0.7, 0.85], [top + 4.1, 2.6, 0.62], [top + 3.5, 4.5, 0.72]]) {
    const [x, , z] = on(0.6, 0, a);
    solid.ellipsoid(x, y, z, w, w, w * 0.45, 12, 6, 0xd4d6d8);
  }
  glow.ellipsoid(0, mast + 0.2, 0, 0.24, 0.3, 0.24, 10, 6, 0xff2a1c);
  // The housing of the screen: a rounded frame, ribs and lamps over it, speakers at its sides.
  const { y0, y1, arc } = panel;
  const R = panel.r;
  const n = 18;
  const frame = [];
  for (let i = 0; i <= n; i++) frame.push(on(R + 0.12, y0 - 0.32, -arc + (2 * arc * i) / n));
  for (let i = 0; i <= 3; i++) frame.push(on(R + 0.12, y0 + ((y1 - y0) * i) / 3, arc + 0.045));
  for (let i = 0; i <= n; i++) frame.push(on(R + 0.12, y1 + 0.32, arc - (2 * arc * i) / n));
  for (let i = 3; i >= 0; i--) frame.push(on(R + 0.12, y0 + ((y1 - y0) * i) / 3, -arc - 0.045));
  frame.push(frame[0]);
  solid.loft(frame, frame.map(() => 0.33), 8, DARK, false);
  // Behind it, and only there, the wall is closed.
  const wide = arc + 0.17;
  const shell = [[r - 0.75, y0 - 0.6], [R - 0.3, y0 - 0.35], [R - 0.3, y1 + 0.35], [r - 0.75, y1 + 0.6]];
  for (let i = 0; i < 20; i++) {
    const [a, b] = [-wide + (2 * wide * i) / 20, -wide + (2 * wide * (i + 1)) / 20];
    for (let k = 0; k < 3; k++) solid.quad(on(shell[k][0], shell[k][1], a), on(shell[k][0], shell[k][1], b), on(shell[k + 1][0], shell[k + 1][1], b), on(shell[k + 1][0], shell[k + 1][1], a), DARK);
  }
  for (const side of [-1, 1]) solid.quad(on(r - 0.75, y0 - 0.6, side * wide), on(R - 0.3, y0 - 0.35, side * wide), on(R - 0.3, y1 + 0.35, side * wide), on(r - 0.75, y1 + 0.6, side * wide), DARK);
  for (let i = 0; i < 7; i++) {
    const a = -arc + 0.12 + ((2 * arc - 0.24) * i) / 6;
    solid.loft([on(R - 0.2, y1 + 0.5, a), on(R + 0.8, y1 + 1.15, a), on(R + 1.35, y1 + 0.85, a)], [0.09, 0.07, 0.11], 6, STEEL);
    glow.ellipsoid(...on(R + 1.38, y1 + 0.74, a), 0.2, 0.12, 0.2, 8, 5, WHITE);
  }
  for (const side of [-1, 1]) {
    for (let k = 0; k < 4; k++) {
      const p = on(R + 0.04, y0 + 1 + k * 2, side * (arc + 0.115));
      solid.ellipsoid(p[0], p[1], p[2], 0.42, 0.62, 0.42, 10, 6, k % 2 ? 0x2c3038 : 0x343943);
    }
  }
  // The arms of the two standing signs.
  for (const side of [-1, 1]) for (const y of [8.4, 15.8]) solid.loft([on(r - 0.6, y, side * 1.32), on(r + 1.5, y, side * 1.32)], [0.1, 0.07], 6, DARK);
}

/** The lamps of the square, the strings of bulbs from them to the house, and the bays' lines of light. @param {GeoAcc} solid @param {GeoAcc} glow @param {import('./kuroshio/screen.js').ScreenPlace} place */
function square(solid, glow, place) {
  for (const m of place.masts) {
    const f = [Math.sin(m.yaw), Math.cos(m.yaw)];
    const p = (/** @type {number} */ out, /** @type {number} */ up) => /** @type {V3} */ ([m.x + f[0] * out, m.y + up, m.z + f[1] * out]);
    solid.lathe(m.x, m.y, m.z, [[0.42, -0.6], [0.42, 0.32], [0.3, 0.5], [0.2, 0.62]], 10, 0x8a8780);
    solid.loft([p(0, 0.4), p(0, 5), p(0.25, 7.6), p(1.3, 9.2), p(3.1, 9.6)], [0.17, 0.13, 0.12, 0.1, 0.07], 8, STEEL);
    const h = p(3.3, 9.45);
    solid.ellipsoid(h[0], h[1] + 0.08, h[2], 0.62, 0.2, 0.62, 12, 6, DARK);
    glow.ellipsoid(h[0], h[1] - 0.06, h[2], 0.5, 0.13, 0.5, 12, 5, 0xeaf4ff);
  }
  const [a, b] = place.masts;
  /** @type {[V3, V3][]} */
  const strings = [
    [[a.x, a.y + 7.2, a.z], [b.x, b.y + 7.2, b.z]],
    [[a.x, a.y + 7.4, a.z], [place.x + (a.x - place.x) * 0.31, place.y + 9.5, place.z + (a.z - place.z) * 0.31]],
  ];
  strings.forEach(([p, q], k) => {
    const n = 16;
    const at = (/** @type {number} */ t) => /** @type {V3} */ ([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t - 4 * 1.5 * t * (1 - t), p[2] + (q[2] - p[2]) * t]);
    const line = Array.from({ length: n + 1 }, (_, i) => at(i / n));
    solid.loft(line, line.map(() => 0.022), 4, 0x15161a, false);
    for (let i = 1; i < n; i++) glow.ellipsoid(line[i][0], line[i][1] - 0.13, line[i][2], 0.1, 0.13, 0.1, 6, 4, [WHITE, PINK, CYAN][(i + k) % 3]);
  });
  place.bays.forEach((bay, k) => {
    const [s, c] = [Math.sin(bay.yaw), Math.cos(bay.yaw)];
    const p = (/** @type {number} */ x, /** @type {number} */ z) => /** @type {V3} */ ([bay.x + x * c + z * s, bay.y + 0.035, bay.z - x * s + z * c]);
    const [w, l] = [BAY.w / 2, BAY.l / 2];
    // Three sides with cut corners, open to the road.
    const way = [p(w, l), p(w, -l + 0.5), p(w - 0.5, -l), p(0.5 - w, -l), p(-w, -l + 0.5), p(-w, l)];
    glow.loft(way, way.map(() => 0.045), 5, k % 2 ? CYAN : PINK);
  });
}

/** The player's car as the camera over the street would see it: every corner in its own color, lit from one side. @param {import('../vehicles/models.js').CarModel} model */
function wantedGeometry(model) {
  const { body, wheelGeo, wheels, mats, spec } = model;
  const geo = body.geometry;
  const position = [];
  const color = [];
  const push = (/** @type {THREE.BufferGeometry} */ from, /** @type {any[]} */ list, /** @type {THREE.Matrix4 | null} */ m) => {
    const [at, normal] = [from.getAttribute('position'), from.getAttribute('normal')];
    const v = new THREE.Vector3();
    const groups = from.groups.length ? from.groups : [{ start: 0, count: from.index?.count ?? at.count, materialIndex: 0 }];
    for (const { start, count, materialIndex } of groups) {
      const tone = list[materialIndex ?? 0]?.color ?? new THREE.Color(0x444444);
      for (let i = start; i < start + count; i++) {
        const k = from.index ? from.index.getX(i) : i;
        v.fromBufferAttribute(at, k);
        if (m) v.applyMatrix4(m);
        position.push(v.x, v.y, v.z);
        v.fromBufferAttribute(normal, k);
        if (m) v.transformDirection(m);
        const light = 0.12 + 0.5 * Math.max(0, v.y * 0.75 + v.x * 0.45 + v.z * 0.48) + 0.1 * Math.max(0, -v.x);
        color.push(tone.r * light + 0.02, tone.g * light + 0.02, tone.b * light + 0.025);
      }
    }
  };
  push(geo, /** @type {any[]} */ ([body.material].flat()), null);
  for (const { pivot, spin } of wheels) push(wheelGeo, [mats.tire, mats.rim], new THREE.Matrix4().makeRotationY(spin.children[0].rotation.y).setPosition(pivot.position.x, spec.wheelRadius, pivot.position.z));
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  return out;
}

export class ScreenView {
  /** @param {import('./kuroshio/screen.js').ScreenPlace} place @param {any} [grid] the baked lights */
  constructor(place, grid) {
    this.place = place;
    this.group = new THREE.Group();
    this.group.name = 'hanbit-screen';
    const house = new THREE.Matrix4().makeRotationY(place.yaw).setPosition(place.x, place.y, place.z);
    const [solid, glow, yard, bulbs] = [new GeoAcc(), new GeoAcc(), new GeoAcc(), new GeoAcc()];
    drum(solid, glow);
    square(yard, bulbs, place);
    const still = new THREE.Matrix4();
    const add = (/** @type {THREE.BufferGeometry} */ geo, /** @type {THREE.Material} */ mat, /** @type {string} */ name) => {
      const mesh = new THREE.Mesh(geo, mat);
      mesh.name = name;
      this.group.add(mesh);
      return mesh;
    };
    const baked = (/** @type {THREE.BufferGeometry} */ geo) => (grid ? bakeGeometry(geo, grid) : geo);
    const paint = psxLambert({ vertexColors: true, baked: !!grid, skin: 'metal', side: THREE.DoubleSide });
    const shine = psxBasic({ vertexColors: true, side: THREE.DoubleSide });
    add(baked(solid.build(house)), paint, 'screen-house');
    add(baked(yard.build(still)), paint, 'screen-yard');
    add(glow.build(house), shine, 'screen-tubes');
    add(bulbs.build(still), shine, 'screen-bulbs');

    const { r, lobby, body, top, panel } = TOWER;
    const glass = glassTextures();
    const all = Math.PI * 2;
    const walls = joined([
      bent(r - 0.62, r - 0.62, lobby + 0.9, body, 0, all, 40, 9, 0, 1),
      bent(6.75, 6.55, body + 1, top - 0.3, 0, all, 32, 7, 0, 0.5),
      bent(r - 1.75, r - 1.75, 0.3, lobby, 0, all, 40, 7, 0.02, 0.27),
    ]).applyMatrix4(house);
    if (!grid) walls.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(walls.getAttribute('position').count * 3).fill(1), 3));
    add(baked(walls), psxLambert({ map: glass.map, emissiveMap: glass.emissive, emissive: 0xffffff, emissiveIntensity: 1.5, baked: !!grid }), 'screen-glass');

    const signs = [];
    for (const side of [-1, 1]) {
      const a = side * 1.32;
      const [i, o] = [r - 0.1, r + 1.7];
      const n = [Math.cos(a) * 0.14, 0, -Math.sin(a) * 0.14];
      for (const face of [1, -1]) {
        const p = (/** @type {number} */ d, /** @type {number} */ y) => on(d, y, a).map((v, k) => v + n[k] * face);
        // Each face reads from its own side.
        const [l, m] = face > 0 ? [o, i] : [i, o];
        const [A, B, C, D] = [p(l, 7.6), p(m, 7.6), p(m, 16.6), p(l, 16.6)];
        signs.push({ pos: [...A, ...B, ...C, ...A, ...C, ...D], uv: [0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1] });
      }
    }
    add(joined(signs).applyMatrix4(house), psxBasic({ map: signTexture() }), 'screen-signs');

    this.canvas = Object.assign(document.createElement('canvas'), { width: SCREEN_W, height: SCREEN_H });
    this.ctx = /** @type {CanvasRenderingContext2D} */ (this.canvas.getContext('2d', { willReadFrequently: true }));
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.generateMipmaps = false;
    this.texture.minFilter = this.texture.magFilter = THREE.LinearFilter;
    const sheet = (/** @type {number} */ out) => joined([bent(panel.r + out, panel.r + out, panel.y0, panel.y1, -panel.arc, panel.arc, 18, 1, 0, 1)]).applyMatrix4(house);
    this.front = add(sheet(0.03), psxBasic({ map: this.texture, transparent: true }), 'screen-front');
    this.target = new THREE.WebGLRenderTarget(SCREEN_W, SCREEN_H, { samples: 0, type: THREE.HalfFloatType });
    this.back = add(sheet(0), psxBasic({ map: this.target.texture }), 'screen-back');
    this.back.visible = false;

    this.studio = new THREE.Scene();
    this.studio.background = new THREE.Color(0x0d1626);
    this.eye = new THREE.PerspectiveCamera(30, SCREEN_W / SCREEN_H, 0.5, 60);
    /** @type {THREE.Mesh | null} */
    this.wanted = null;
    /** @type {any} */
    this.model = null;
    this.next = 0;
    paintIdle(this.ctx, 0);
  }

  /**
   * @param {THREE.WebGLRenderer} renderer @param {THREE.Camera} camera @param {number} time s
   * @param {{ model: import('../vehicles/models.js').CarModel, name: string, heat: number, bounty: number } | null} wanted the player, while the police are after them
   */
  update(renderer, camera, time, wanted) {
    const { x, z } = this.place;
    const d = Math.hypot(camera.position.x - x, camera.position.z - z);
    this.group.visible = d < 1500;
    if (d > RUN.near || (time < this.next && this.next - time < 1)) return;
    this.next = time + 1 / RUN.fps;
    this.back.visible = !!wanted;
    this.ctx.clearRect(0, 0, SCREEN_W, SCREEN_H);
    if (wanted) {
      paintChase(this.ctx, time, wanted);
      this.film(renderer, time, wanted.model);
    } else paintIdle(this.ctx, time);
    this.texture.needsUpdate = true;
  }

  /** The car turns before the camera. @param {THREE.WebGLRenderer} renderer @param {number} time @param {import('../vehicles/models.js').CarModel} model */
  film(renderer, time, model) {
    if (this.model !== model) {
      this.model = model;
      this.wanted?.geometry.dispose();
      if (this.wanted) this.studio.remove(this.wanted);
      this.wanted = new THREE.Mesh(wantedGeometry(model), psxBasic({ vertexColors: true, side: THREE.DoubleSide, fog: false }));
      this.studio.add(this.wanted);
    }
    const a = time * 0.55;
    this.eye.position.set(Math.sin(a) * 9.6, 2.5, Math.cos(a) * 9.6);
    this.eye.lookAt(0, 0.55, 0);
    const before = renderer.getRenderTarget();
    const { autoUpdate } = renderer.shadowMap;
    renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(this.target);
    renderer.render(this.studio, this.eye);
    renderer.setRenderTarget(before);
    renderer.shadowMap.autoUpdate = autoUpdate;
  }
}
