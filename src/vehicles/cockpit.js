/**
 * The cockpit interior: a padded dash over a lower half, center stack with vents, radio and climate, console, door cards, seats, roof
 * and a steering wheel that turns with the steering, in each car's own style (`CABINS`). In the binnacle live instruments (`dash.js`, 0.45.0)
 * glow in each car's own style; the HUD's speedometer stays what the player reads. Five materials and under 8,000 triangles a car.
 *
 * Body space as in models.js: +Z forward, +X is the car's LEFT, y up.
 */

import * as THREE from 'three';
import { DASHES, DashFace, dashUv } from './dash.js';
import { MeshBuilder, smoothNormals } from '../render/builder.js';
import { psxBasic, psxLambert, psxPhong } from '../render/psx.js';

/** Steering wheel turns per radian of front wheel angle. */
export const STEER_RATIO = 4.5;
/**
 * The place the cabin is laid out for, solved per car (`cockpitCamera`): under the windshield's upper edge, `headroom` under the roof. The dash's far edge
 * lies `dash` radians under the middle of the picture from there. The camera itself (`SEAT`) stands a little behind and under it.
 */
export const COCKPIT_VIEW = { headroom: 0.12, dash: 0.347 };
/**
 * Where the camera really is (0.65.0, Jc: to see the top and half of the wheel): meters back and down from there, and how far under the middle of the picture
 * the wheel's hub is, in half heights of the picture. The road still comes first (0.60.0, Jc): two thirds of the picture are outside.
 */
export const SEAT = { back: 0.18, drop: 0.06, hub: 0.97, lens: 72 };

/**
 * The binnacle and the wheel stand square in the car, wherever the camera looks: until 0.58.0 they were hung from the picture, the wheel with its top
 * toward the driver. The cabin is only drawn in this view, so it is laid out for it: the binnacle stands on the dash, `z` before the driver's head and `low` radians
 * under the middle of the picture. Its face leans back by `lean`, scaled by `scale`, its hood `tunnel` (pod units) deep; behind, the hood runs out into the dash
 * over `run` meters at most.
 */
export const BINNACLE = { low: 0.48, z: 0.53, lean: 0.42, scale: 0.56, tunnel: 0.05, run: 0.27 };
/** The wheel's hub before the driver's head, how far under the middle of the picture the top of its rim is, and how far that leans away from the driver. */
export const WHEEL = { z: 0.33, low: 0.635, tilt: 0.44 };

/**
 * Per-car binnacle housing dimensions (width and height in pod units). The heights keep the hood and
 * the steering wheel's framing where they were; the widths make room for the instruments.
 * @type {Record<string, { w: number, h: number }>}
 */
const BINNACLES = {
  hayate: { w: 0.46, h: 0.16 },
  rampart: { w: 0.46, h: 0.16 },
  vespera: { w: 0.48, h: 0.17 },
  tsurugi: { w: 0.46, h: 0.16 },
  hikari: { w: 0.46, h: 0.15 },
  hachi: { w: 0.46, h: 0.16 },
  senko: { w: 0.46, h: 0.16 },
  suzaku: { w: 0.48, h: 0.16 },
};

/**
 * Each cabin's colors and fittings. `pad` is the top of the dash, `low` its lower half, `trim` the strip between them (glossy), `seam` the
 * thread, `light` what glows at night. `square` bends the binnacle's hood from an arch (1) to a box (0). `sill` is how high the body's door stands over the belt line, `inset` how far it reaches in, `climb` how much higher it is behind the driver, `rail` how much narrower the roof is than the loft says. `rise` is how far the center stack
 * stands over the dash; `vents` are round or slats; `deck` is what plays the music; `extra` lies on the dash.
 * The wheel: its `rim` (`gloss` for lacquered wood), `r` how thick, `flat` where a flat bottom cuts it, `spokes` and their color, `hub`.
 * @typedef {{ pad: number, low: number, trim: number, seam: number, door: number, seat: number, insert: number, liner: number, light: number,
 *   square: number, sill: number, inset: number, climb?: number, rail?: number, rise: number, vents: 'round' | 'slats', deck: 'radio' | 'cassette' | 'screen' | 'dial', extra?: 'detector' | 'crown' | 'cup',
 *   wheel: { rim: number, grip: number, r: number, gloss?: boolean, flat?: number, spokes: 'drilled' | 'slotted' | 'twin' | 'airbag' | 'slab', metal: number, hub: number, badge: number, mark?: number } }} Cabin
 * @type {Record<string, Cabin>}
 */
const CABINS = {
  hayate: {
    pad: 0x5e626c, low: 0x3c3e45, trim: 0x9aa1aa, seam: 0xe0402c, door: 0x3c3e45, seat: 0x2e3036, insert: 0xb42c24, liner: 0x8b8a86, light: 0xff5a28,
    square: 0.8, sill: 0.034, inset: 0.045, rise: 0.05, vents: 'round', deck: 'radio', extra: 'detector',
    wheel: { rim: 0x2b2b30, grip: 0x1d1d21, r: 0.018, spokes: 'drilled', metal: 0x3a3c42, hub: 0x1c1c20, badge: 0xd8a62a, mark: 0xf2c51c },
  },
  rampart: {
    pad: 0x4a4039, low: 0x4a3226, trim: 0x7a4522, seam: 0x17120f, door: 0x5a3a28, seat: 0x54331f, insert: 0x7a4c2c, liner: 0xa89a84, light: 0x58d890,
    square: 0.7, sill: 0.028, inset: 0.12, rise: 0.035, vents: 'round', deck: 'dial',
    wheel: { rim: 0x8a4a20, grip: 0x6e3816, r: 0.016, gloss: true, spokes: 'slotted', metal: 0xb8bcc2, hub: 0x232326, badge: 0xd8dce2 },
  },
  vespera: {
    pad: 0x46464e, low: 0xa8683a, trim: 0x25272c, seam: 0xe8b070, door: 0xa8683a, seat: 0xb06c3a, insert: 0x2a2a2e, liner: 0x5a5652, light: 0xff4030,
    square: 0.9, sill: 0.09, inset: 0.045, rise: 0.045, vents: 'round', deck: 'radio',
    wheel: { rim: 0x26262b, grip: 0x8e5630, r: 0.02, flat: 0.145, spokes: 'twin', metal: 0x2c2e34, hub: 0x1b1b1f, badge: 0xf0c020, mark: 0xc8281e },
  },
  tsurugi: {
    pad: 0x505562, low: 0x2a2d35, trim: 0xa9b0ba, seam: 0xd6dae2, door: 0x30333c, seat: 0x34373f, insert: 0x5a606c, liner: 0x74767c, light: 0x58b4ff,
    square: 0.55, sill: 0.042, inset: 0.045, rail: 0.06, rise: 0.105, vents: 'slats', deck: 'screen',
    wheel: { rim: 0x2c2e36, grip: 0x1f2128, r: 0.021, flat: 0.16, spokes: 'airbag', metal: 0x9aa2ae, hub: 0x2a2c34, badge: 0xc8ced8 },
  },
  hikari: {
    pad: 0x6c484a, low: 0x442a2c, trim: 0x2a2224, seam: 0x2c1c1e, door: 0x5c3438, seat: 0x6a3a40, insert: 0x8c6a60, liner: 0xa0928a, light: 0x48e8a0,
    square: 0.35, sill: 0.046, inset: 0.045, rise: 0.06, vents: 'slats', deck: 'cassette', extra: 'crown',
    wheel: { rim: 0x3a2628, grip: 0x3a2628, r: 0.017, spokes: 'slab', metal: 0x3c282a, hub: 0x4a3032, badge: 0xd0b070 },
  },
  hachi: {
    pad: 0x544c48, low: 0x3a3431, trim: 0x24201e, seam: 0xb8772c, door: 0x453d3a, seat: 0x2e2a2a, insert: 0x7c2420, liner: 0xa8a298, light: 0xffa23c,
    square: 0.32, sill: 0.04, inset: 0.045, rise: 0.045, vents: 'slats', deck: 'cassette', extra: 'cup',
    wheel: { rim: 0x26262a, grip: 0x1c1c20, r: 0.016, spokes: 'slotted', metal: 0x8e939b, hub: 0x1b1b1f, badge: 0xc82a1e },
  },
  senko: {
    pad: 0x44464e, low: 0x2c2d33, trim: 0x16171b, seam: 0xd8301f, door: 0x34353c, seat: 0x2a2b31, insert: 0x9a1c1a, liner: 0x55565c, light: 0xff5a3c,
    square: 0.9, sill: 0.045, inset: 0.045, climb: 0.05, rise: 0.06, vents: 'round', deck: 'radio',
    wheel: { rim: 0x26272c, grip: 0x18181c, r: 0.0195, spokes: 'twin', metal: 0x2e3037, hub: 0x18181c, badge: 0xd8dce2, mark: 0xd8301f },
  },
  suzaku: {
    pad: 0x4a4c54, low: 0x34363d, trim: 0x585d67, seam: 0xe06a1e, door: 0x3a3c44, seat: 0x2c2d33, insert: 0xa24416, liner: 0x74757a, light: 0xff9040,
    square: 0.62, sill: 0.04, inset: 0.045, climb: 0.05, rise: 0.075, vents: 'slats', deck: 'screen',
    wheel: { rim: 0x292a30, grip: 0x1d1e23, r: 0.02, spokes: 'airbag', metal: 0x7c828d, hub: 0x25262c, badge: 0xe06a1e },
  },
};

/**
 * Where the cockpit camera sits for a car, in body space (y is the height above the ground), how far it looks down, and `hit`, how far ahead the road
 * shows over the cowl.
 * @param {number} x @param {number} cowlY @param {number} cowlZ @param {number} roofY @param {number} roofZ
 */
export function cockpitCamera(x, cowlY, cowlZ, roofY, roofZ) {
  const [y, z] = [roofY - COCKPIT_VIEW.headroom, roofZ];
  const pitch = Math.max(-0.1, Math.min(0.1, Math.atan2(y - cowlY, cowlZ - z) - COCKPIT_VIEW.dash));
  return { x, y, z, pitch, hit: (y * (cowlZ - z)) / Math.max(0.01, y - cowlY) };
}

/**
 * The camera, behind and under the place the cabin is laid out for, tilted so that the wheel's hub is at the picture's lower edge in every car.
 * @param {{ x: number, y: number, z: number }} from @param {{ y: number, z: number }} hub @param {number} cowlY @param {number} cowlZ
 */
function seatCamera(from, hub, cowlY, cowlZ) {
  const [y, z] = [from.y - SEAT.drop, from.z - SEAT.back];
  const pitch = Math.atan2(y - hub.y, hub.z - z) - Math.atan(SEAT.hub * Math.tan((SEAT.lens * Math.PI) / 360));
  return { x: from.x, y, z, pitch, hit: (y * (cowlZ - z)) / Math.max(0.01, y - cowlY) };
}

/**
 * A group whose local axes are u (driver's right), v (up) and n (toward the eye), scaled by `scale`.
 * @param {THREE.Vector3} center @param {THREE.Vector3} eye @param {number} [scale]
 */
function podFrame(center, eye, scale = 1) {
  const n = new THREE.Vector3().subVectors(eye, center).normalize();
  const u = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), n).normalize();
  const v = new THREE.Vector3().crossVectors(n, u);
  const grp = new THREE.Group();
  grp.matrixAutoUpdate = false;
  grp.matrix.makeBasis(u.multiplyScalar(scale), v.multiplyScalar(scale), n.multiplyScalar(scale)).setPosition(center);
  return grp;
}

/** The hood's outline over a binnacle, in pod space: an arch or, by `square`, nearly a box. @param {number} w @param {number} h @param {Cabin} cab */
function podArch(w, h, cab) {
  const steps = 20;
  return Array.from({ length: steps + 1 }, (_, i) => {
    const a = Math.PI * (1 - i / steps);
    const c = Math.cos(a);
    return [Math.sign(c) * Math.abs(c) ** cab.square * (w / 2 + 0.032), h / 2 - 0.01 + Math.sin(a) ** cab.square * 0.06];
  });
}

/**
 * The hooded binnacle shell in pod space: a dark face closing the back, sides buried into the dash, a hood over the top reaching `hood`
 * toward the driver, tunnel walls and sill forward to the same depth, thread along the hood's lip and a strip of the car's light at its foot.
 * @param {number} w @param {number} h @param {number} hood @param {Cabin} cab
 */
function podShell(w, h, hood, cab) {
  const b = new MeshBuilder();
  const hw = w / 2 + 0.02;
  const hh = h / 2 + 0.02;
  const back = -0.09;
  const face = new THREE.Color(cab.pad).multiplyScalar(0.12);
  b.setColor(face);
  b.quad('hard', [-hw, -hh, 0], [hw, -hh, 0], [hw, hh, 0], [-hw, hh, 0]);
  b.setColor(cab.pad);
  b.quad('soft', [-hw, -hh, back], [hw, -hh, back], [hw, -hh, 0], [-hw, -hh, 0]);
  b.quad('soft', [hw, -hh, back], [hw, hh, back], [hw, hh, 0], [hw, -hh, 0]);
  b.quad('soft', [-hw, hh, back], [-hw, -hh, back], [-hw, -hh, 0], [-hw, hh, 0]);
  const arch = podArch(w, h, cab);
  const steps = arch.length - 1;
  const lip = 0.016;
  for (let i = 0; i < steps; i++) {
    const [x0, y0] = arch[i];
    const [x1, y1] = arch[i + 1];
    b.setColor(cab.pad);
    b.quad('soft', [x0, y0, back], [x1, y1, back], [x1, y1, hood], [x0, y0, hood]);
    b.quad('soft', [x0, y0 - lip, hood + 0.006], [x1, y1 - lip, hood + 0.006], [x1, y1, hood], [x0, y0, hood]);
    b.setColor(face);
    b.quad('soft', [x0 * 0.97, y0 - lip, 0], [x1 * 0.97, y1 - lip, 0], [x1, y1 - lip, hood + 0.006], [x0, y0 - lip, hood + 0.006]);
    b.setColor(cab.seam);
    const at = (/** @type {number} */ t) => [x0 + (x1 - x0) * t, y0 + (y1 - y0) * t + 0.002];
    for (const t of [0.1, 0.6]) {
      const [p, q] = [at(t), at(t + 0.3)];
      b.quad('soft', [p[0], p[1], hood - 0.03], [q[0], q[1], hood - 0.03], [q[0], q[1], hood - 0.036], [p[0], p[1], hood - 0.036]);
    }
  }
  const sx = hw + 0.012;
  const top = hh - 0.03;
  // The back wall out to the tunnel's sides, or the dash's trim shows through beside the instruments.
  b.setColor(face);
  for (const [x0, x1] of [[-sx, -hw], [hw, sx]]) b.quad('hard', [x0, -hh, 0], [x1, -hh, 0], [x1, top, 0], [x0, top, 0]);
  for (const s of [1, -1]) {
    b.setColor(face);
    b.quad('soft', [s * sx, -hh, 0], [s * sx, -hh, hood], [s * sx, top, hood], [s * sx, top, 0]);
    b.setColor(cab.pad);
    b.quad('soft', [s * sx, -hh, hood], [s * (sx + 0.012), -hh, hood], [s * (sx + 0.012), top, hood], [s * sx, top, hood]);
    b.quad('soft', [s * (sx + 0.012), -hh, back], [s * (sx + 0.012), -hh, hood], [s * (sx + 0.012), top, hood], [s * (sx + 0.012), top, back]);
  }
  b.setColor(face);
  b.quad('soft', [-sx, -hh, 0], [sx, -hh, 0], [sx, -hh, hood], [-sx, -hh, hood]);
  b.setColor(cab.pad);
  b.quad('soft', [-sx, -hh - 0.012, hood], [sx, -hh - 0.012, hood], [sx, -hh, hood], [-sx, -hh, hood]);
  return b;
}

/** The instruments: a plate just before the binnacle's back wall, in pod space. @param {number} w @param {number} h @param {THREE.Material} mat */
function podFace(w, h, mat) {
  const b = new MeshBuilder();
  const [x, y] = [w / 2 + 0.012, h / 2 + 0.012];
  b.setColor(0xffffff).quad('face', [-x, -y, 0.004], [x, -y, 0.004], [x, y, 0.004], [-x, y, 0.004], dashUv());
  return b.mesh({ face: mat });
}

/** The segments of the digits 0 to 9: top, upper right, lower right, bottom, lower left, upper left, middle. */
const SEGMENTS = [0b1111110, 0b0110000, 0b1101101, 0b1111001, 0b0110011, 0b1011011, 0b1011111, 0b1110000, 0b1111111, 0b1111011];

/** Lit digits `h` high from (x, y) to the right, on a panel facing +z; a point is a dot. @param {MeshBuilder} b @param {string} text @param {number} x @param {number} y @param {number} h */
function digits(b, text, x, y, h) {
  const w = h * 0.52;
  const t = h * 0.13;
  const z = 0.002;
  for (const ch of text) {
    if (ch === '.') {
      b.quad('glow', [x, y, z], [x + t, y, z], [x + t, y + t, z], [x, y + t, z]);
      x += t * 2.2;
      continue;
    }
    const on = SEGMENTS[Number(ch)];
    const bars = [[0, h - t, w, h], [w - t, h / 2, w, h], [w - t, 0, w, h / 2], [0, 0, w, t], [0, 0, t, h / 2], [0, h / 2, t, h], [0, h / 2 - t / 2, w, h / 2 + t / 2]];
    bars.forEach(([x0, y0, x1, y1], i) => {
      if (on & (64 >> i)) b.quad('glow', [x + x0, y + y0, z], [x + x1, y + y0, z], [x + x1, y + y1, z], [x + x0, y + y1, z]);
    });
    x += w + t * 2;
  }
}

/** An air vent on a panel facing +z. @param {MeshBuilder} b @param {Cabin} cab @param {number} x @param {number} y @param {number} w @param {number} h */
function vent(b, cab, x, y, w, h) {
  if (cab.vents === 'round') {
    const r = h / 2;
    b.setColor(cab.trim).cylinder('hard', x, y, 0.004, r, 0.012, 14, 'z');
    b.setColor(0x08080a).cylinder('soft', x, y, 0.006, r * 0.82, 0.012, 14, 'z');
    b.setColor(0x55585f);
    for (const k of [-0.45, 0, 0.45]) b.box('soft', x, y + k * r, 0.012, r * 1.55 * Math.cos(k), r * 0.14, 0.006);
    b.setColor(cab.trim).cylinder('hard', x, y, 0.014, r * 0.2, 0.008, 8, 'z');
    return;
  }
  b.setColor(cab.trim).box('hard', x, y, 0.002, w, h, 0.008);
  b.setColor(0x08080a).box('soft', x, y, 0.004, w * 0.93, h * 0.86, 0.008);
  b.setColor(0x4a4d54);
  for (let i = 0; i < 4; i++) b.box('soft', x, y + h * (-0.3 + i * 0.2), 0.009, w * 0.9, h * 0.07, 0.006);
  b.setColor(0x787c84).box('soft', x, y, 0.014, w * 0.05, h * 0.5, 0.006);
}

/** What stands in the middle of the dash, on a panel `w` by `h` facing +z round its own middle. @param {MeshBuilder} b @param {Cabin} cab @param {number} w @param {number} h */
function stack(b, cab, w, h) {
  const top = h / 2;
  const knobs = (/** @type {number} */ y, /** @type {number} */ r, /** @type {number[]} */ xs) => {
    for (const x of xs) {
      b.setColor(0x17181b).cylinder('soft', x, y, 0.008, r, 0.02, 12, 'z');
      b.setColor(cab.trim).cylinder('hard', x, y, 0.017, r * 0.72, 0.012, 12, 'z');
      b.setColor(cab.light).box('glow', x, y + r * 0.45, 0.024, r * 0.14, r * 0.5, 0.002);
    }
  };
  const buttons = (/** @type {number} */ y, /** @type {number} */ n, /** @type {number} */ bw, /** @type {number} */ bh, lit = 2) => {
    for (let i = 0; i < n; i++) {
      const x = (i - (n - 1) / 2) * (w * 0.86) / n;
      b.setColor(0x4c5058).box('soft', x, y, 0.006, bw, bh, 0.008);
      if (i % lit === 0) b.setColor(cab.light).box('glow', x, y + bh * 0.22, 0.0105, bw * 0.45, bh * 0.14, 0.001);
    }
  };
  b.setColor(0x0e0f11).box('hard', 0, 0, -0.004, w * 0.96, h * 0.96, 0.006);
  if (cab.deck === 'screen') {
    // A map of nowhere: a few roads, a place, the bar under them.
    b.setColor(0x0b1a2a).box('glow', 0, top - 0.055, 0.001, w * 0.86, 0.084, 0.002);
    const line = (/** @type {number[]} */ p, /** @type {number[]} */ q, /** @type {number} */ t, /** @type {number} */ c) => {
      const l = Math.hypot(q[0] - p[0], q[1] - p[1]);
      const [nx, ny] = [(-(q[1] - p[1]) / l) * t, ((q[0] - p[0]) / l) * t];
      b.setColor(c).quad('glow', [p[0] - nx, p[1] - ny, 0.003], [q[0] - nx, q[1] - ny, 0.003], [q[0] + nx, q[1] + ny, 0.003], [p[0] + nx, p[1] + ny, 0.003]);
    };
    const y = top - 0.055;
    line([-0.13, y - 0.02], [-0.02, y + 0.004], 0.0012, 0x35648c);
    line([-0.02, y + 0.004], [0.13, y + 0.03], 0.0012, 0x35648c);
    line([-0.05, y - 0.04], [-0.07, y + 0.038], 0.0012, 0x2a4c6c);
    line([0.05, y - 0.04], [0.07, y + 0.038], 0.0012, 0x2a4c6c);
    line([0.03, y - 0.04], [-0.02, y + 0.004], 0.0022, cab.light);
    line([-0.02, y + 0.004], [-0.006, y + 0.038], 0.0022, cab.light);
    b.setColor(0xffffff).box('glow', 0.012, y - 0.024, 0.004, 0.007, 0.007, 0.001);
    vent(b, cab, -w * 0.24, top - 0.127, w * 0.42, 0.036);
    vent(b, cab, w * 0.24, top - 0.127, w * 0.42, 0.036);
    buttons(top - 0.162, 7, 0.026, 0.014, 3);
    return;
  }
  const y = top - 0.034;
  if (cab.vents === 'round') for (const x of cab.deck === 'dial' ? [-0.3, 0.3] : [-0.32, 0, 0.32]) vent(b, cab, x * w, y, 0.054, 0.054);
  else for (const x of [-0.25, 0.25]) vent(b, cab, x * w, y, w * 0.44, 0.042);
  const dy = top - 0.088;
  b.setColor(0x1c1e22).box('hard', 0, dy, 0, w * 0.88, 0.044, 0.012);
  b.pushMatrix(new THREE.Matrix4().makeTranslation(0, 0, 0.007));
  if (cab.deck === 'dial') {
    // A row of stations behind a needle, two knobs beside it.
    b.setColor(0x10291c).box('glow', 0, dy, 0, w * 0.5, 0.028, 0.002);
    b.setColor(cab.light);
    for (let i = 0; i < 13; i++) b.box('glow', (i - 6) * w * 0.036, dy + 0.006, 0.002, 0.0014, i % 3 ? 0.005 : 0.01, 0.001);
    b.setColor(0xff6030).box('glow', w * 0.09, dy, 0.003, 0.002, 0.024, 0.001);
    knobs(dy, 0.014, [-w * 0.35, w * 0.35]);
  } else {
    b.setColor(0x07100c).box('glow', w * 0.12, dy + 0.004, 0, w * 0.4, 0.026, 0.002);
    b.setColor(cab.light);
    digits(b, cab.deck === 'cassette' ? '84.7' : '80.0', w * 0.0, dy - 0.004, 0.016);
    if (cab.deck === 'cassette') {
      b.setColor(0x050506).box('soft', -w * 0.24, dy + 0.004, 0.001, w * 0.28, 0.018, 0.004);
      for (let i = 0; i < 7; i++) {
        b.setColor(i % 3 ? 0xffa030 : 0xff5020);
        b.box('glow', w * (0.2 + i * 0.018), dy - 0.004 + 0.003 + ((i * 5) % 4) * 0.002, 0.002, 0.0036, 0.006 + ((i * 5) % 4) * 0.004, 0.001);
      }
    } else knobs(dy, 0.012, [-w * 0.34, w * 0.38]);
    b.setColor(0x5a5e66);
    for (let i = 0; i < 6; i++) b.box('soft', -w * 0.2 + i * w * 0.08, dy - 0.0165, 0.002, w * 0.06, 0.005, 0.004);
  }
  b.pop();
  if (cab.deck === 'cassette') {
    // Climate levers in their slots.
    for (let i = 0; i < 3; i++) {
      b.setColor(0x050506).box('soft', 0, top - 0.128 - i * 0.012, 0, w * 0.7, 0.004, 0.004);
      b.setColor(0xc8c0b8).box('hard', w * (-0.2 + ((i * 2) % 3) * 0.17), top - 0.128 - i * 0.012, 0.008, 0.009, 0.009, 0.016);
    }
  } else if (cab.extra === 'detector') {
    // A rally car's switches under their red guards.
    for (let i = 0; i < 5; i++) {
      const x = (i - 2) * w * 0.17;
      b.setColor(cab.trim).cylinder('hard', x, top - 0.136, 0.004, 0.009, 0.01, 8, 'z');
      b.setColor(0xd8dce0).box('hard', x, top - 0.13, 0.014, 0.005, 0.014, 0.006);
      b.setColor(i === 1 ? 0x40e060 : 0xc02018).box(i === 1 ? 'glow' : 'soft', x, top - 0.153, 0.004, 0.007, 0.004, 0.003);
    }
  } else knobs(top - 0.14, 0.017, [-w * 0.3, 0, w * 0.3]);
}

/**
 * The rim, round its middle, the driver on the -z side.
 * @param {Cabin['wheel']} w
 */
function wheelRim(w) {
  const b = new MeshBuilder();
  const [N, M] = [48, 12];
  /** @param {number} i @param {number} j @param {number} [over] @returns {[number, number, number]} */
  const p = (i, j, over = 0) => {
    const a = (i / N) * Math.PI * 2;
    const c = (j / M) * Math.PI * 2;
    const down = -Math.sin(a);
    const R = w.flat && down > w.flat / 0.18 ? w.flat / down : 0.18;
    const thick = w.r * (Math.abs(Math.cos(a)) > 0.86 && Math.sin(a) > -0.2 && !w.gloss ? 1.14 : 1) + over;
    const q = R + Math.cos(c) * thick;
    return [Math.cos(a) * q, Math.sin(a) * q, Math.sin(c) * thick];
  };
  const key = w.gloss ? 'hard' : 'soft';
  for (let i = 0; i < N; i++) {
    const a = ((i + 0.5) / N) * Math.PI * 2;
    b.setColor(Math.abs(Math.cos(a)) > 0.72 && Math.sin(a) > -0.45 ? w.grip : w.rim);
    if (w.gloss) b.color.multiplyScalar(i % 2 ? 1 : 0.86);
    for (let j = 0; j < M; j++) b.quad(key, p(i, j), p(i + 1, j), p(i + 1, j + 1), p(i, j + 1));
  }
  if (w.mark !== undefined) {
    b.setColor(w.mark);
    const [i0, i1] = [N / 4 - 0.28, N / 4 + 0.28];
    for (let j = 0; j < M; j++) b.quad(key, p(i0, j, 0.0015), p(i1, j, 0.0015), p(i1, j + 1, 0.0015), p(i0, j + 1, 0.0015));
  }
  return b;
}

/** What holds the rim: spokes, hub, badge, the thread and the mark at the top. @param {Cabin} cab */
function wheelSpokes(cab) {
  const w = cab.wheel;
  const b = new MeshBuilder();
  /** A bar from the hub to the rim at `a`, `w0` wide in the middle and `w1` at the rim, shifted sideways by `off`; the hub lies `dish` deeper than the rim. */
  const bar = (/** @type {string} */ key, /** @type {number} */ a, /** @type {number} */ w0, /** @type {number} */ w1, /** @type {number} */ dish, off = 0, r0 = 0.03, r1 = 0.172) => {
    const [c, s] = [Math.cos(a), Math.sin(a)];
    const at = (/** @type {number} */ r, /** @type {number} */ side, /** @type {number} */ z) => /** @type {[number, number, number]} */ ([c * r - s * side, s * r + c * side, z]);
    const t = 0.004;
    const A = [at(r0, off - w0 / 2, dish - t), at(r1, off - w1 / 2, -t), at(r1, off + w1 / 2, -t), at(r0, off + w0 / 2, dish - t)];
    const B = A.map((p) => /** @type {[number, number, number]} */ ([p[0], p[1], p[2] + 2 * t]));
    b.quad(key, A[0], A[3], A[2], A[1]);
    b.quad(key, B[0], B[1], B[2], B[3]);
    b.quad(key, A[0], A[1], B[1], B[0]);
    b.quad(key, A[2], A[3], B[3], B[2]);
  };
  const R = 0;
  const L = Math.PI;
  const D = -Math.PI / 2;
  b.setColor(w.metal);
  let front = 0;
  if (w.spokes === 'drilled') {
    front = 0.022;
    for (const a of [R, L, D]) {
      b.setColor(w.metal);
      for (const off of [-0.017, 0.017]) bar('hard', a, 0.012, 0.016, 0.03, off);
      bar('hard', a, 0.044, 0.044, 0.004, 0, 0.145, 0.172);
      bar('hard', a, 0.046, 0.046, 0.022, 0, 0.03, 0.075);
    }
    b.setColor(w.metal).cylinder('hard', 0, 0, 0.028, 0.052, 0.012, 18, 'z');
    b.setColor(w.badge);
    for (let i = 0; i < 6; i++) b.cylinder('hard', Math.cos(i * 1.047) * 0.043, Math.sin(i * 1.047) * 0.043, 0.02, 0.005, 0.008, 6, 'z');
    b.setColor(w.hub).cylinder('soft', 0, 0, 0.012, 0.032, 0.03, 16, 'z');
  } else if (w.spokes === 'slotted') {
    front = 0.014;
    for (const a of [R + 0.16, L - 0.16, D]) {
      b.setColor(w.metal);
      bar('hard', a, 0.05, 0.036, 0.02);
      b.setColor(0x101012);
      for (const r of [0.075, 0.105, 0.133]) b.cylinder('soft', Math.cos(a) * r, Math.sin(a) * r, 0.012 - r * 0.09, 0.011 - r * 0.03, 0.008, 10, 'z');
    }
    b.setColor(w.metal).cylinder('hard', 0, 0, 0.012, 0.05, 0.026, 20, 'z');
    b.setColor(w.hub).cylinder('soft', 0, 0, 0.008, 0.042, 0.03, 20, 'z');
  } else if (w.spokes === 'twin') {
    front = 0;
    for (const a of [R - 0.12, L + 0.12]) bar('hard', a, 0.05, 0.034, 0.012);
    for (const off of [-0.022, 0.022]) bar('hard', D, 0.016, 0.016, 0.012, off, 0.03, 0.142);
    b.setColor(w.hub).cylinder('soft', 0, 0, 0.012, 0.047, 0.034, 20, 'z');
    b.setColor(cab.light).cylinder('glow', 0.092, -0.022, -0.002, 0.008, 0.008, 10, 'z');
    b.setColor(0x9aa0a8).cylinder('hard', -0.092, -0.022, 0.0, 0.011, 0.008, 10, 'z');
  } else if (w.spokes === 'airbag') {
    front = -0.012;
    for (const a of [R - 0.06, L + 0.06]) {
      b.setColor(w.hub);
      bar('soft', a, 0.075, 0.05, 0.004);
      b.setColor(w.metal);
      bar('hard', a, 0.01, 0.008, -0.006, a === L + 0.06 ? 0.026 : -0.026, 0.06, 0.168);
    }
    b.setColor(w.metal);
    for (const off of [-0.02, 0.02]) bar('hard', D, 0.012, 0.012, 0, off, 0.05, 0.156);
    b.setColor(w.hub).box('soft', 0, 0.002, 0.004, 0.13, 0.086, 0.03, { bottom: true });
    b.box('soft', 0, -0.05, 0.006, 0.09, 0.03, 0.026, { bottom: true });
    for (const s of [1, -1]) {
      for (const [x, y] of [[0.088, 0.012], [0.106, 0.012], [0.097, -0.008]]) {
        b.setColor(0x6a707c).box('soft', s * x, y, -0.002, 0.012, 0.011, 0.012);
        b.setColor(cab.light).box('glow', s * x, y, -0.0085, 0.006, 0.0018, 0.001);
      }
    }
  } else {
    front = -0.014;
    for (const a of [R - 0.18, L + 0.18]) bar('soft', a, 0.07, 0.052, 0.004);
    b.setColor(w.hub).box('soft', 0, -0.012, 0.004, 0.17, 0.078, 0.032, { bottom: true });
    b.setColor(cab.trim).box('soft', 0, -0.03, -0.0125, 0.15, 0.003, 0.002);
  }
  b.setColor(w.badge);
  if (w.spokes === 'airbag' || w.spokes === 'slab') b.box('hard', 0, 0.004, front - 0.001, 0.026, 0.012, 0.004, { bottom: true });
  else b.cylinder('hard', 0, 0, front - 0.026, 0.013, 0.006, 12, 'z');
  if (!w.gloss) {
    b.setColor(cab.seam);
    for (let i = 0; i < 44; i++) {
      const a = (i / 44) * Math.PI * 2;
      if (w.flat && -Math.sin(a) > w.flat / 0.18) continue;
      bar('soft', a, 0.003, 0.003, -w.r * 0.72, 0, 0.18 - w.r * 0.86, 0.18 - w.r * 0.56);
    }
  }
  return b;
}

/** A small tile of leather grain, in greys near white: it only breaks up the flat colors. Not a canvas, so that the cabin can be built without a page. */
function grain() {
  const S = 32;
  const data = new Uint8Array(S * S * 4);
  let n = 7;
  for (let i = 0; i < S * S; i++) {
    n = (n * 1103515245 + 12345) & 0x7fffffff;
    const v = 230 + ((n >> 12) % 26);
    data.set([v, v, v, 255], i * 4);
  }
  const t = new THREE.DataTexture(data, S, S);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.NearestFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

/**
 * Lays the grain over a mesh by where its faces are, 16 cm a tile, rounds its soft edges, and bakes in the light of the cabin's own lamps
 * (the `lamp` attribute, psx.js), so that at night things near the radio and the binnacle stand out and the rest sinks away.
 * @param {THREE.Mesh} mesh @param {THREE.Matrix4} at where the mesh stands @param {{ p: THREE.Vector3, c: THREE.Color }[]} lamps
 */
function finish(mesh, at, lamps) {
  const g = smoothNormals(mesh.geometry, 42);
  const [p, n, uv, col] = [g.getAttribute('position'), g.getAttribute('normal'), g.getAttribute('uv'), g.getAttribute('color')];
  const glow = new Float32Array(p.count * 3);
  const [v, m, to] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  for (let i = 0; i < p.count; i += 3) {
    const [nx, ny, nz] = [Math.abs(n.getX(i)), Math.abs(n.getY(i)), Math.abs(n.getZ(i))];
    for (let k = i; k < i + 3; k++) {
      uv.setXY(k, (nx > ny && nx > nz ? p.getZ(k) : p.getX(k)) / 0.16, (ny > nx && ny > nz ? p.getZ(k) : p.getY(k)) / 0.16);
      v.fromBufferAttribute(p, k).applyMatrix4(at);
      m.fromBufferAttribute(n, k).transformDirection(at);
      for (const l of lamps) {
        const d = to.subVectors(l.p, v).length();
        // Either side of a face may be the one that is seen.
        const e = (0.35 + 0.65 * Math.abs(to.dot(m)) / Math.max(d, 1e-3)) / (1 + 40 * d * d);
        glow[k * 3] += l.c.r * e * col.getX(k);
        glow[k * 3 + 1] += l.c.g * e * col.getY(k);
        glow[k * 3 + 2] += l.c.b * e * col.getZ(k);
      }
    }
  }
  g.setAttribute('lamp', new THREE.BufferAttribute(glow, 3));
  return mesh;
}

/**
 * Builds the interior for the cockpit camera, in body space so it leans with the body.
 * @param {import('./models.js').CarModel} model
 */
export function buildCockpit(model) {
  const k = model.kit;
  const def = model.def;
  const spec = model.spec;
  const cab = CABINS[spec.id] || CABINS.hayate;
  const cowlZ = def.glass.front[1];
  const roofZ = def.glass.front[0];
  const sc = k.at(cowlZ);
  const sr = k.at(roofZ);
  const beltY = sc[5];
  const halfIn = sc[6] - 0.07;
  const roofY = sr[7];
  const cowlY = sc[7];
  const dx = def.driver * Math.min(0.4, halfIn * 0.38);
  const cam = cockpitCamera(dx, cowlY, cowlZ, roofY, roofZ);
  const eye = new THREE.Vector3(cam.x, cam.y, cam.z);
  const end = cowlZ + 0.02;
  const dashBack = Math.min(eye.z + 0.5, end - 0.2);
  // The dash's lip: at the belt line, or as low as it takes to stay under the instruments.
  const lipY = Math.min(beltY, eye.y - Math.tan(0.72 + cam.pitch) * (dashBack - eye.z));
  // Under the seats: at the cowl the body's edge runs over the front wheels.
  const floorY = k.at(roofZ - 0.48)[1] + 0.02;
  const b = new MeshBuilder();
  const dark = (/** @type {number} */ c, /** @type {number} */ f) => new THREE.Color(c).multiplyScalar(f);

  const pod = BINNACLES[spec.id] || BINNACLES.hayate;
  const scale = BINNACLE.scale;
  /** The top of the dash at a depth. @param {number} at */
  const topY = (at) => lipY + (cowlY - lipY) * Math.min(1, Math.max(0, (at - dashBack) / Math.max(0.05, end - dashBack)));
  /** How high a point `ahead` of the driver's head is that shows `low` radians under the middle of the picture. @param {number} low @param {number} ahead */
  const under = (low, ahead) => cam.y - Math.tan(low + cam.pitch) * ahead;
  const center = new THREE.Vector3(dx, under(BINNACLE.low, BINNACLE.z), eye.z + BINNACLE.z);
  const frame = podFrame(center, center.clone().add(new THREE.Vector3(0, Math.sin(BINNACLE.lean), -Math.cos(BINNACLE.lean))), scale);

  const edge = new THREE.Color(cab.trim).lerp(new THREE.Color(0xd8dce2), 0.75);
  // The dash from its foot over the lip to the windshield: its line (how far from the lip, how high over it) and what each stretch of it is.
  /** @type {[number, number, string, THREE.Color | number][]} */
  const line = [
    [0.1, -0.42, 'soft', cab.low], [0, -0.2, 'soft', cab.low], [-0.012, -0.09, 'hard', edge], [-0.032, -0.087, 'hard', edge],
    [-0.033, -0.081, 'hard', cab.trim], [-0.036, -0.05, 'hard', edge], [-0.036, -0.045, 'soft', dark(cab.low, 0.3)], [-0.022, -0.041, 'soft', dark(cab.pad, 0.6)], [-0.056, -0.032, 'soft', cab.pad],
    [-0.057, -0.016, 'soft', cab.pad], [-0.044, -0.002, 'soft', cab.pad], [-0.015, 0.003, 'soft', cab.pad],
  ];
  const cols = 14;
  const deep = end - dashBack - 0.13;
  const shape = (/** @type {number} */ i, /** @type {number} */ j) => {
    const u = (i / cols) * 2 - 1;
    const x = u * halfIn;
    if (j >= line.length) {
      const at = j === line.length ? dashBack + deep : end;
      return /** @type {[number, number, number]} */ ([x, topY(at) + (j === line.length ? 0.003 : 0), at]);
    }
    const [dz, dy] = line[j];
    return /** @type {[number, number, number]} */ ([x, lipY + dy - 0.012 * u ** 4, dashBack + dz - 0.022 * (1 - u * u)]);
  };
  for (let i = 0; i < cols; i++) {
    for (let j = 0; j <= line.length; j++) {
      const [, , key, color] = line[j] ?? [0, 0, 'soft', dark(cab.pad, 0.62)];
      b.setColor(color);
      if (color === cab.trim && cab.wheel.gloss) b.color.multiplyScalar(0.8 + ((i * 7) % 5) * 0.09);
      b.quad(key, shape(i, j), shape(i + 1, j), shape(i + 1, j + 1), shape(i, j + 1));
    }
  }
  // Thread along the lip, and a second row that parts the pad from its middle.
  b.setColor(cab.seam);
  for (let x = -halfIn + 0.04; x < halfIn - 0.05; x += 0.019) {
    const bow = 0.022 * (1 - (x / halfIn) ** 2);
    for (const at of [dashBack - 0.026 - bow, dashBack + deep * 0.72]) {
      const y = (at < dashBack ? lipY - 0.012 * (x / halfIn) ** 4 + 0.0025 : topY(at) + 0.005);
      b.quad('soft', [x, y, at], [x + 0.011, y, at], [x + 0.011, y, at + 0.004], [x, y, at + 0.004]);
    }
  }
  // The defroster's slot under the windshield, and a grille in the middle of the top.
  const slot = (/** @type {number} */ x0, /** @type {number} */ x1, /** @type {number} */ z0, /** @type {number} */ z1, /** @type {number} */ step) => {
    const up = (/** @type {number} */ at, /** @type {number} */ o) => topY(at) + o;
    b.setColor(0x060607).quad('soft', [x0, up(z0, 0.0045), z0], [x1, up(z0, 0.0045), z0], [x1, up(z1, 0.0045), z1], [x0, up(z1, 0.0045), z1]);
    b.setColor(dark(cab.pad, 0.8));
    for (let x = x0 + step / 2; x < x1; x += step) b.quad('soft', [x, up(z0, 0.006), z0], [x + step * 0.36, up(z0, 0.006), z0], [x + step * 0.36, up(z1, 0.006), z1], [x, up(z1, 0.006), z1]);
  };
  slot(-halfIn + 0.16, halfIn - 0.16, end - 0.1, end - 0.062, 0.03);
  slot(-0.12, 0.12, dashBack + deep * 0.8, dashBack + deep * 0.96, 0.016);

  // The center stack: a block over the lip, its face tipped back, `rise` over the dash. In a narrow car it makes room for the binnacle.
  const aside = -Math.sign(dx) * Math.max(0, 0.161 - (Math.abs(dx) - (pod.w / 2 + 0.044) * scale));
  b.pushMatrix(new THREE.Matrix4().makeTranslation(aside, 0, 0));
  const [sw, sTop, sLow] = [0.155, lipY + cab.rise, lipY - 0.15];
  const [zLow, zTop] = [dashBack - 0.105, dashBack - 0.06];
  const zEnd = dashBack + 0.16;
  b.setColor(cab.pad);
  b.quad('soft', [sw, sLow, zLow], [-sw, sLow, zLow], [-sw, sTop, zTop], [sw, sTop, zTop]);
  b.quad('soft', [sw, sTop, zTop], [-sw, sTop, zTop], [-sw, sTop - 0.002, zTop + 0.05], [sw, sTop - 0.002, zTop + 0.05]);
  b.quad('soft', [sw, sTop - 0.002, zTop + 0.05], [-sw, sTop - 0.002, zTop + 0.05], [-sw, topY(zEnd), zEnd], [sw, topY(zEnd), zEnd]);
  for (const s of [1, -1]) {
    b.quad('soft', [s * sw, sLow, zLow], [s * sw, sTop, zTop], [s * sw, sTop - 0.002, zTop + 0.05], [s * sw, sLow, dashBack]);
    b.tri('soft', [s * sw, sTop - 0.002, zTop + 0.05], [s * sw, topY(zEnd), zEnd], [s * sw, sLow, dashBack]);
  }
  const lean = Math.atan2(zTop - zLow, sTop - sLow);
  const tall = Math.hypot(zTop - zLow, sTop - sLow);
  b.pushMatrix(new THREE.Matrix4().makeRotationX(-lean).premultiply(new THREE.Matrix4().makeRotationY(Math.PI)).setPosition(0, (sTop + sLow) / 2, (zTop + zLow) / 2 - 0.002));
  stack(b, cab, sw * 2, tall);
  b.pop();
  b.pop();

  // Vents at the dash's two ends.
  for (const s of [1, -1]) {
    b.pushMatrix(new THREE.Matrix4().makeRotationX(-0.5).premultiply(new THREE.Matrix4().makeRotationY(Math.PI)).setPosition(s * (halfIn - cab.inset - 0.045), lipY + 0.016, dashBack - 0.03));
    b.setColor(cab.pad).box('soft', 0, -0.004, -0.022, 0.1, 0.066, 0.044);
    vent(b, cab, 0, 0, 0.086, 0.052);
    b.pop();
  }

  // The console: down from the stack and back between the seats, with the lever and the hand brake.
  const cons = beltY - 0.36;
  b.pushMatrix(new THREE.Matrix4().makeTranslation(aside, 0, 0));
  b.setColor(cab.low);
  b.quad('soft', [0.13, sLow, zLow], [-0.13, sLow, zLow], [-0.13, cons, zLow - 0.13], [0.13, cons, zLow - 0.13]);
  for (const s of [1, -1]) b.quad('soft', [s * 0.13, sLow, zLow], [s * 0.13, cons, zLow - 0.13], [s * 0.13, floorY, zLow - 0.13], [s * 0.13, floorY, dashBack]);
  b.box('soft', 0, (cons + floorY) / 2, zLow - 0.13 - 0.4, 0.26, cons - floorY, 0.8);
  b.setColor(cab.trim).box('hard', 0, cons, zLow - 0.24, 0.19, 0.008, 0.19);
  b.setColor(0x17171a).cone('soft', 0, cons, zLow - 0.24, 0.05, 0.12, 8);
  b.setColor(0xb8bcc4).cylinder('hard', 0, cons + 0.1, zLow - 0.24, 0.007, 0.12, 8);
  b.setColor(cab.wheel.gloss ? 0xe0e4ea : cab.wheel.badge);
  if (cab.wheel.gloss) b.box('hard', 0, cons + 0.165, zLow - 0.24, 0.1, 0.024, 0.026, { bottom: true });
  else b.cylinder('hard', 0, cons + 0.17, zLow - 0.24, 0.021, 0.044, 10);
  b.setColor(0x1c1c20).box('soft', -def.driver * 0.08, cons + 0.03, zLow - 0.5, 0.03, 0.034, 0.24, { bottom: true });
  b.setColor(cab.seat).box('soft', 0, cons + 0.045, zLow - 0.72, 0.2, 0.09, 0.28);
  b.pop();

  // Doors: the sill out to the glass, the card with its colored panel, arm rest, handle, speaker and window switches.
  const [doorA, doorB] = [cowlZ - 0.04, eye.z - 0.95];
  for (const s of [1, -1]) {
    const side = s * (halfIn - cab.inset);
    const sill = beltY + cab.sill;
    const back = sill + (cab.climb ?? 0);
    b.setColor(cab.door);
    b.quad('soft', [side, floorY, doorA], [side, floorY, doorB], [side, beltY - 0.02, doorB], [side, beltY - 0.02, doorA]);
    b.setColor(cab.pad);
    b.quad('soft', [side, beltY - 0.02, doorA], [side, beltY - 0.02, doorB], [side + s * 0.025, back, doorB], [side + s * 0.025, sill, doorA]);
    b.quad('soft', [side + s * 0.025, sill, doorA], [side + s * 0.025, back, doorB], [side + s * (0.14 + cab.inset), back, doorB], [side + s * (0.14 + cab.inset), sill, doorA]);
    b.setColor(cab.seam);
    for (let at = eye.z - 0.5; at < doorA - 0.05; at += 0.022) {
      const y = sill + ((back - sill) * (doorA - at)) / (doorA - doorB) + 0.002;
      b.quad('soft', [side + s * 0.03, y, at], [side + s * 0.034, y, at], [side + s * 0.034, y, at + 0.012], [side + s * 0.03, y, at + 0.012]);
    }
    b.setColor(cab.insert).box('soft', side - s * 0.004, beltY - 0.17, eye.z + 0.02, 0.012, 0.16, 0.8);
    b.setColor(cab.trim).box('hard', side - s * 0.008, beltY - 0.085, eye.z + 0.02, 0.012, 0.01, 0.8);
    b.setColor(cab.pad).box('soft', side - s * 0.035, beltY - 0.29, eye.z + 0.02, 0.075, 0.05, 0.5, { bottom: true });
    b.setColor(cab.trim).box('hard', side - s * 0.018, beltY - 0.13, eye.z + 0.33, 0.014, 0.022, 0.1, { bottom: true });
    b.setColor(0x101013).cylinder('soft', side - s * 0.004, beltY - 0.4, eye.z + 0.4, 0.075, 0.016, 14, 'x');
    b.setColor(cab.trim).cylinder('hard', side - s * 0.006, beltY - 0.4, eye.z + 0.4, 0.028, 0.02, 10, 'x');
    for (let i = 0; i < 2; i++) {
      b.setColor(0x4a4e56).box('soft', side - s * 0.04, beltY - 0.262, eye.z + 0.2 - i * 0.045, 0.026, 0.01, 0.03);
      b.setColor(cab.light).box('glow', side - s * 0.04, beltY - 0.2565, eye.z + 0.2 - i * 0.045, 0.012, 0.001, 0.004);
    }
  }

  b.setColor(0x26272c);
  b.quad('soft', [halfIn, floorY, end], [-halfIn, floorY, end], [-halfIn, cowlY, end], [halfIn, cowlY, end]);
  // The carpet, in pieces small enough for the lamps to fall off over it, with a mat before each seat that has the thread's border.
  const carpet = (/** @type {number} */ x0, /** @type {number} */ x1, /** @type {number} */ z0, /** @type {number} */ z1, /** @type {number} */ up, /** @type {number} */ step) => {
    const [nx, nz] = [Math.ceil((x1 - x0) / step), Math.ceil((z1 - z0) / step)];
    const at = (/** @type {number} */ i, /** @type {number} */ j) => /** @type {[number, number, number]} */ ([x0 + ((x1 - x0) * i) / nx, floorY + up, z0 + ((z1 - z0) * j) / nz]);
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) b.quad('soft', at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1));
  };
  b.setColor(dark(cab.low, 0.9));
  carpet(-halfIn, halfIn, doorB, end, 0, 0.24);
  for (const s of [1, -1]) {
    const [x0, x1, z0, z1] = [s * dx - 0.19, s * dx + 0.19, dashBack - 0.46, dashBack + 0.08];
    b.setColor(cab.seam);
    carpet(x0, x1, z0, z1, 0.004, 0.6);
    b.setColor(dark(cab.pad, 0.8));
    carpet(x0 + 0.008, x1 - 0.008, z0 + 0.008, z1 - 0.008, 0.007, 0.14);
  }
  b.setColor(0xb4b8c0);
  for (const [x, w, tall] of [[0.12, 0.062, 0.07], [0, 0.07, 0.07], [-0.115, 0.05, 0.13]]) {
    b.pushMatrix(new THREE.Matrix4().makeRotationX(0.5).setPosition(dx + x, floorY + 0.15, dashBack + 0.02));
    b.setColor(0x9aa0a8).box('hard', 0, 0, 0, w, tall, 0.01, { bottom: true });
    b.setColor(0x1a1b1f);
    for (let i = 0; i < 4; i++) b.box('soft', 0, (i - 1.5) * tall * 0.23, -0.006, w * 0.8, 0.006, 0.004, { bottom: true });
    b.setColor(0x34363c).box('soft', 0, tall / 2 + 0.12, 0.012, 0.014, 0.25, 0.01, { bottom: true });
    b.pop();
  }

  // The passenger's seat: cushion and back between their bolsters, the insert in its own color.
  for (const [y, at, h, d] of [[floorY + 0.17, eye.z + 0.05, 0.16, 0.5], [floorY + 0.55, eye.z - 0.24, 0.66, 0.12]]) {
    b.setColor(cab.insert).box('soft', -dx, y, at, 0.28, h, d);
    b.setColor(cab.seat);
    for (const s of [1, -1]) b.box('soft', -dx + s * 0.19, y + (h < d ? 0.035 : 0), at + (h < d ? 0 : 0.04), 0.1, h, d);
  }
  b.setColor(cab.seat).box('soft', -dx, floorY + 0.98, eye.z - 0.26, 0.24, 0.17, 0.1, { bottom: true });

  // The roof: header, headlining, sun visors, map light and mirror. The pillars are the body's own, dark from inside (`crush` in psx.js).
  const w3r = sr[8] - (cab.rail ?? 0);
  b.setColor(dark(cab.liner, 0.75));
  b.quad('soft', [-w3r, roofY, roofZ], [w3r, roofY, roofZ], [w3r - 0.02, roofY - 0.05, roofZ - 0.03], [-w3r + 0.02, roofY - 0.05, roofZ - 0.03]);
  b.setColor(cab.liner);
  b.quad('soft', [-w3r, roofY - 0.02, roofZ], [w3r, roofY - 0.02, roofZ], [w3r, roofY - 0.02, roofZ - 1.6], [-w3r, roofY - 0.02, roofZ - 1.6]);
  for (const s of [1, -1]) {
    b.setColor(dark(cab.liner, 1.12)).box('soft', s * 0.32, roofY - 0.028, roofZ - 0.085, 0.36, 0.012, 0.11, { bottom: true });
    b.setColor(0x9a9ca2).box('hard', s * 0.12, roofY - 0.04, roofZ - 0.05, 0.03, 0.01, 0.01, { bottom: true });
  }
  b.setColor(0x2a2b30).box('soft', 0, roofY - 0.028, roofZ - 0.09, 0.12, 0.014, 0.1, { bottom: true });
  b.setColor(0xffd9a0).box('glow', 0, roofY - 0.0362, roofZ - 0.09, 0.03, 0.002, 0.012, { bottom: true });
  b.setColor(0x1a1b1f).box('soft', 0, roofY - 0.02, roofZ + 0.045, 0.02, 0.04, 0.02);
  b.box('soft', 0, roofY - 0.048, roofZ + 0.04, 0.2, 0.052, 0.022, { bottom: true });
  const glassAt = roofZ + 0.0285;
  b.setColor(0x26304a).quad('glow', [-0.093, roofY - 0.048, glassAt], [0.093, roofY - 0.048, glassAt], [0.093, roofY - 0.026, glassAt], [-0.093, roofY - 0.026, glassAt]);
  b.setColor(0x10131a).quad('glow', [-0.093, roofY - 0.07, glassAt], [0.093, roofY - 0.07, glassAt], [0.093, roofY - 0.048, glassAt], [-0.093, roofY - 0.048, glassAt]);

  // What the owner of the car has put on the dash, on the passenger's side.
  const ez = dashBack + 0.1;
  const ex = -dx * 0.75;
  if (cab.extra === 'detector') {
    b.setColor(0x1a1b1f).box('soft', ex, topY(ez) + 0.018, ez, 0.075, 0.026, 0.1);
    b.setColor(0xff3020).box('glow', ex + 0.02, topY(ez) + 0.022, ez - 0.051, 0.008, 0.006, 0.002);
    b.setColor(0x30303a).box('hard', ex - 0.012, topY(ez) + 0.022, ez - 0.051, 0.03, 0.012, 0.002);
  } else if (cab.extra === 'cup') {
    // Water to the brim: who spills none has learned the mountain.
    b.setColor(0x1b1c20).cylinder('soft', ex, topY(ez) + 0.01, ez, 0.024, 0.016, 12);
    b.setColor(0xe6e8ea).cylinder('soft', ex, topY(ez) + 0.034, ez, 0.0205, 0.05, 12);
    b.setColor(0x9fc4d8).cylinder('hard', ex, topY(ez) + 0.0565, ez, 0.0185, 0.006, 12);
  } else if (cab.extra === 'crown') {
    b.setColor(0x5c1020).cylinder('soft', ex, topY(ez) + 0.012, ez, 0.03, 0.018, 12);
    b.setColor(0xd8a838).cylinder('hard', ex, topY(ez) + 0.026, ez, 0.031, 0.01, 12);
    for (let i = 0; i < 6; i++) b.cone('hard', ex + Math.cos(i * 1.047) * 0.026, topY(ez) + 0.03, ez + Math.sin(i * 1.047) * 0.026, 0.008, 0.026, 4);
  }

  // Small round gauges on top of the dash, between the binnacle and the middle, turned to the driver.
  const style = DASHES[spec.id] ?? DASHES.hayate;
  const cups = new MeshBuilder();
  const cupZ = dashBack + 0.075;
  (style.pods ?? []).forEach((_, i) => {
    const r = 0.029;
    const x = dx - Math.sign(dx) * ((pod.w / 2 + 0.05) * scale + r + 0.032 + i * (r * 2 + 0.006));
    const at = new THREE.Vector3(x, Math.max(topY(cupZ), Math.abs(x - aside) < 0.155 + r ? lipY + cab.rise * 0.72 : 0) + r + 0.004, cupZ);
    const turn = new THREE.Matrix4().lookAt(new THREE.Vector3(cam.x, cam.y, cam.z), at, new THREE.Vector3(0, 1, 0)).setPosition(at);
    b.pushMatrix(turn);
    b.setColor(0x141518).cylinder('hard', 0, 0, -0.012, r, 0.036, 18, 'z');
    b.setColor(0x2a2c31).box('soft', 0, -r, -0.012, 0.012, 0.014, 0.02);
    b.pop();
    cups.pushMatrix(turn);
    const e = r * 0.93;
    cups.setColor(0xffffff).quad('face', [-e, -e, 0.0075], [e, -e, 0.0075], [e, e, 0.0075], [-e, e, 0.0075], dashUv(i));
    cups.pop();
  });
  // A line of light under the pad, in the cars that have one.
  if (style.ambient) {
    b.setColor(style.ambient);
    for (let i = 0; i < cols; i++) {
      const [p, q] = [shape(i, 9), shape(i + 1, 9)];
      b.quad('glow', [p[0], p[1] - 0.001, p[2] - 0.002], [q[0], q[1] - 0.001, q[2] - 0.002], [q[0], q[1] + 0.002, q[2] - 0.001], [p[0], p[1] + 0.002, p[2] - 0.001]);
    }
  }

  const wheel = new THREE.Group();
  const RIM = 0.19;
  wheel.position.set(dx, under(WHEEL.low, WHEEL.z + RIM * Math.sin(WHEEL.tilt)) - RIM * Math.cos(WHEEL.tilt), eye.z + WHEEL.z);
  wheel.rotation.x = WHEEL.tilt;
  wheel.updateMatrix();
  // The column with its stalks stands still, so it belongs to the shell: a round shroud from the dash to the hub, on the wheel's own axis.
  b.pushMatrix(wheel.matrix.clone().scale(new THREE.Vector3(1, 0.86, 1)));
  b.setColor(dark(cab.low, 0.85)).cylinder('soft', 0, -0.008, 0.075, 0.047, 0.07, 18, 'z', { r2: 0.056 });
  b.cylinder('soft', 0, -0.008, 0.18, 0.056, 0.14, 18, 'z', { r2: 0.068 });
  b.pop();
  b.pushMatrix(wheel.matrix);
  for (const s of [1, -1]) {
    b.setColor(0x202126).cylinder('soft', s * 0.095, 0.02, 0.066, 0.0065, 0.11, 8, 'x');
    b.cylinder('soft', s * 0.158, 0.02, 0.066, 0.011, 0.036, 10, 'x');
    b.setColor(cab.light).cylinder('glow', s * 0.1765, 0.02, 0.066, 0.005, 0.002, 8, 'x');
  }
  b.pop();
  // The hood runs out into the dash: from the binnacle's arch down to the pad, in one line with it.
  const arch = podArch(pod.w, pod.h, cab);
  const rows = 7;
  const over = (/** @type {number} */ i, /** @type {number} */ j) => {
    const t = j / rows;
    const from = new THREE.Vector3(arch[i][0], arch[i][1], -0.02).applyMatrix4(frame.matrix);
    const at = from.z + Math.min(BINNACLE.run, end - 0.03 - from.z) * t;
    const pad = topY(at) - 0.004;
    const fall = 1 - t * t * (3 - 2 * t);
    return /** @type {[number, number, number]} */ ([dx + (from.x - dx) * (1 + 0.12 * t), pad + (from.y - pad) * fall, at]);
  };
  b.setColor(cab.pad);
  for (let i = 0; i + 1 < arch.length; i++) for (let j = 0; j < rows; j++) b.quad('soft', over(i, j), over(i + 1, j), over(i + 1, j + 1), over(i, j + 1));

  // The roof keeps half of the light outside out, or the lamps of the street wash the cabin's own away.
  const o = { local: 0.45, side: THREE.DoubleSide, vertexColors: true };
  const tile = grain();
  const own = new THREE.Color(cab.light);
  const lamp = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ at, /** @type {number} */ k, color = own) => ({ p: new THREE.Vector3(x, y, at), c: color.clone().multiplyScalar(k) });
  const lamps = [
    lamp(dx, center.y + 0.01, center.z - 0.12, 1.5, new THREE.Color(style.dials?.some((d) => !d.face) && new THREE.Color(style.ink).g > new THREE.Color(style.face).g ? style.ink : style.kind === 'dials' ? style.face : style.needle).lerp(own, 0.35)),
    lamp(aside, (sTop + sLow) / 2 + 0.03, zTop - 0.1, 0.55),
    lamp(dx * 0.2, roofY - 0.2, roofZ + 0.1, 0.8, new THREE.Color(0xc8ccff)),
    // Two small ones under the dash, for the feet.
    lamp(dx, beltY - 0.3, dashBack - 0.02, 0.7),
    lamp(-dx, beltY - 0.3, dashBack - 0.02, 0.5),
  ];
  const mats = {
    soft: psxLambert({ map: tile, lamp: true, ...o }),
    hard: psxPhong({ specular: 0x777777, shininess: 34, lamp: true, ...o }),
    glow: psxBasic({ vertexColors: true, side: THREE.DoubleSide }),
  };
  const shell = finish(b.mesh(mats), new THREE.Matrix4(), lamps);

  const group = new THREE.Group();
  group.name = 'cockpit';
  group.add(shell);

  const podMesh = finish(podShell(pod.w, pod.h, BINNACLE.tunnel, cab).mesh(mats), frame.matrix, lamps);
  frame.add(podMesh);
  // Without a page (tests) the instruments are bare plates.
  const face = typeof document === 'undefined' ? null : new DashFace(spec);
  // A little under white: lit instruments read, they do not dazzle.
  const glass = psxBasic({ map: face?.texture ?? null, color: 0xb4b4b4, side: THREE.DoubleSide, alphaTest: 0.5 });
  const plate = podFace(pod.w, pod.h, glass);
  plate.name = 'instruments';
  frame.add(plate);
  frame.updateMatrixWorld(true);
  group.add(frame);

  const spin = new THREE.Group();
  wheel.add(spin);
  const rim = finish(wheelRim(cab.wheel).mesh(mats), wheel.matrix, lamps);
  const spokes = finish(wheelSpokes(cab).mesh(mats), wheel.matrix, lamps);
  spin.add(rim, spokes);
  group.add(wheel);
  /** @type {THREE.Mesh | null} */
  let small = null;
  if (style.pods?.length) {
    small = cups.mesh({ face: glass });
    small.name = 'small gauges';
    group.add(small);
  }
  group.visible = false;
  model.bodyRoot.add(group);

  return {
    group,
    wheel: spin,
    eye,
    /** The camera's place and pitch in body space (`seatCamera`). */
    camera: seatCamera(cam, wheel.position, cowlY, cowlZ),
    /** Moves the needles while the cabin is seen. @param {any} gauges @param {number} dt */
    update(gauges, dt) {
      if (group.visible && gauges) face?.update(gauges, dt);
    },
    dispose() {
      face?.dispose();
      small?.geometry.dispose();
      for (const x of [shell.geometry, rim.geometry, spokes.geometry, podMesh.geometry, plate.geometry, glass, tile, ...Object.values(mats)]) x.dispose();
    },
  };
}
