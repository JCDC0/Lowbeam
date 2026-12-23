/**
 * The cockpit interior: dash, plain closed hooded binnacle, pillars, roof, mirror, seats and
 * steering wheel turning with the steering. Speed and engine readouts live on the classic HUD
 * cluster in every view, including the cockpit.
 *
 * Body space as in models.js: +Z forward, +X is the car's LEFT, y up.
 */

import * as THREE from 'three';
import { MeshBuilder } from '../render/builder.js';
import { psxBasic, psxLambert, psxPhong } from '../render/psx.js';

/** Steering wheel turns per radian of front wheel angle. */
export const STEER_RATIO = 4.5;
/**
 * The cockpit camera, solved per car (`cockpitCamera`): the road shows from `road` meters ahead
 * over the cowl, the camera never closer than `headroom` to the roof liner, and it pitches down
 * `pitch` radians so the horizon sits about a third of the way down the frame.
 */
export const COCKPIT_VIEW = { road: 5, forward: 0.25, headroom: 0.09, pitch: 0.17 };

/**
 * The binnacle stands on the dash top `ahead` meters past the dash lip, under the windshield,
 * scaled by `scale`, its hood a short dark tunnel `tunnel` (pod units) deep. The wheel's rim
 * rises to `wheelGap` radians under the binnacle as the camera sees it, so the wheel frames it
 * from below.
 */
export const BINNACLE = { ahead: 0.12, scale: 0.58, tunnel: 0.15, wheelGap: 0.085 };

/**
 * Per-car binnacle housing dimensions (width and height in pod units), matching each car's
 * original binnacle so the hood height and steering wheel framing stay unchanged.
 * @type {Record<string, { w: number, h: number }>}
 */
const BINNACLES = {
  hayate: { w: 0.34, h: 0.16 },
  rampart: { w: 0.32, h: 0.16 },
  vespera: { w: 0.38, h: 0.17 },
  tsurugi: { w: 0.38, h: 0.16 },
  hikari: { w: 0.4, h: 0.15 },
};

/**
 * Where the cockpit camera sits for a car, in body space (y is the height above the ground):
 * `COCKPIT_VIEW.forward` ahead of the modeled eye (so the roof header leaves the top of the frame),
 * high enough that the sight line over the cowl meets the road
 * `COCKPIT_VIEW.road` meters ahead of the camera, capped under the roof.
 * @param {{ x: number, y: number, z: number }} eye @param {number} cowlY @param {number} cowlZ @param {number} roofY
 */
export function cockpitCamera(eye, cowlY, cowlZ, roofY) {
  const D = COCKPIT_VIEW.road;
  const z = eye.z + COCKPIT_VIEW.forward;
  const run = Math.max(0.3, cowlZ - z);
  const want = (D * cowlY) / Math.max(0.5, D - run);
  const y = Math.min(roofY - COCKPIT_VIEW.headroom, Math.max(eye.y, want));
  return { x: eye.x, y, z, pitch: COCKPIT_VIEW.pitch, hit: (y * run) / Math.max(0.01, y - cowlY) };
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

/**
 * The hooded binnacle shell in pod space: a plain dark face closing the back, sides buried into
 * the dash, an arched hood over the top reaching `hood` toward the driver, and tunnel walls and
 * sill forward to the same depth.
 * @param {number} w @param {number} h @param {number} hood
 */
function podShell(w, h, hood) {
  const b = new MeshBuilder();
  const hw = w / 2 + 0.02;
  const hh = h / 2 + 0.02;
  const back = -0.09;
  b.quad('pod', [-hw, -hh, 0], [hw, -hh, 0], [hw, hh, 0], [-hw, hh, 0]);
  b.quad('pod', [-hw, -hh, back], [hw, -hh, back], [hw, -hh, 0], [-hw, -hh, 0]);
  b.quad('pod', [hw, -hh, back], [hw, hh, back], [hw, hh, 0], [hw, -hh, 0]);
  b.quad('pod', [-hw, hh, back], [-hw, -hh, back], [-hw, -hh, 0], [-hw, hh, 0]);
  const steps = 10;
  const arch = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const a = Math.PI * (1 - t);
    arch.push([Math.cos(a) * (hw + 0.012), hh - 0.03 + Math.sin(a) * 0.06]);
  }
  const front = hood;
  for (let i = 0; i < steps; i++) {
    const [x0, y0] = arch[i];
    const [x1, y1] = arch[i + 1];
    b.quad('pod', [x0, y0, back], [x1, y1, back], [x1, y1, front], [x0, y0, front]);
    b.quad('pod', [x0, y0 - 0.012, front], [x1, y1 - 0.012, front], [x1, y1, front], [x0, y0, front]);
  }
  const sx = hw + 0.012;
  const top = hh - 0.03;
  for (const s of [1, -1]) {
    b.quad('pod', [s * sx, -hh, 0], [s * sx, -hh, front], [s * sx, top, front], [s * sx, top, 0]);
    b.quad('pod', [s * sx, -hh, front], [s * (sx + 0.012), -hh, front], [s * (sx + 0.012), top, front], [s * sx, top, front]);
  }
  b.quad('pod', [-sx, -hh, 0], [sx, -hh, 0], [sx, -hh, front], [-sx, -hh, front]);
  b.quad('pod', [-sx, -hh - 0.012, front], [sx, -hh - 0.012, front], [sx, -hh, front], [-sx, -hh, front]);
  return b;
}

/**
 * Builds the interior for the cockpit camera, in body space so it leans with the body.
 * @param {import('./models.js').CarModel} model
 */
export function buildCockpit(model) {
  const k = model.kit;
  const def = model.def;
  const spec = model.spec;
  const cowlZ = def.glass.front[1];
  const roofZ = def.glass.front[0];
  const sc = k.at(cowlZ);
  const sr = k.at(roofZ);
  const beltY = sc[5];
  const halfIn = sc[6] - 0.07;
  const roofY = sr[7];
  const cowlY = sc[7];
  const floorY = sc[1] + 0.02;
  const dx = def.driver * Math.min(0.4, halfIn * 0.45);
  const eye = new THREE.Vector3(dx, roofY - 0.23, roofZ - 0.48);
  const dashBack = eye.z + 0.64;
  const cam = cockpitCamera(eye, cowlY, cowlZ, roofY);
  const b = new MeshBuilder();
  const E = [eye.x, eye.y, eye.z];
  /** Quad wound toward the eye. */
  const q = (key, a, c, d, e) => {
    const ux = c[0] - a[0], uy = c[1] - a[1], uz = c[2] - a[2];
    const vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const toward = (E[0] - a[0]) * nx + (E[1] - a[1]) * ny + (E[2] - a[2]) * nz;
    if (toward >= 0) b.quad(key, a, c, d, e);
    else b.quad(key, a, e, d, c);
  };

  q('dash', [-halfIn, beltY, dashBack], [halfIn, beltY, dashBack], [halfIn, cowlY, cowlZ + 0.02], [-halfIn, cowlY, cowlZ + 0.02]);
  q('dash', [-halfIn, beltY - 0.03, dashBack - 0.04], [halfIn, beltY - 0.03, dashBack - 0.04], [halfIn, beltY, dashBack], [-halfIn, beltY, dashBack]);
  q('dash', [-halfIn, beltY - 0.4, dashBack - 0.02], [halfIn, beltY - 0.4, dashBack - 0.02], [halfIn, beltY - 0.03, dashBack - 0.04], [-halfIn, beltY - 0.03, dashBack - 0.04]);
  q('floor', [halfIn, floorY, cowlZ + 0.02], [-halfIn, floorY, cowlZ + 0.02], [-halfIn, cowlY, cowlZ + 0.02], [halfIn, cowlY, cowlZ + 0.02]);
  q('floor', [-halfIn, floorY, cowlZ + 0.02], [halfIn, floorY, cowlZ + 0.02], [halfIn, floorY, eye.z - 0.95], [-halfIn, floorY, eye.z - 0.95]);
  b.box('dash', 0, beltY - 0.33, dashBack - 0.3, 0.26, 0.2, 0.64);
  b.box('trim', 0, beltY - 0.06, dashBack - 0.045, halfIn * 2 - 0.1, 0.012, 0.01);
  for (const x of [-dx * 1.75, dx * 0.12]) b.box('vent', x, beltY - 0.12, dashBack - 0.045, 0.12, 0.05, 0.012);

  const w3c = sc[8];
  const y3c = sc[7];
  const w3r = sr[8];
  for (const s of [1, -1]) {
    q('pillar', [s * w3c, y3c, cowlZ], [s * (w3c - 0.11), y3c - 0.01, cowlZ - 0.04], [s * (w3r - 0.11), roofY - 0.03, roofZ - 0.04], [s * w3r, roofY, roofZ]);
    b.tri('pillar', [s * w3c, y3c, cowlZ], [s * halfIn, beltY, cowlZ - 0.06], [s * (w3c - 0.11), y3c - 0.01, cowlZ - 0.04]);
    q('panel', [s * halfIn, floorY, cowlZ - 0.04], [s * halfIn, floorY, eye.z - 0.95], [s * halfIn, beltY, eye.z - 0.95], [s * halfIn, beltY, cowlZ - 0.04]);
    q('dash', [s * halfIn, beltY, cowlZ - 0.04], [s * halfIn, beltY, eye.z - 0.95], [s * (halfIn + 0.07), beltY + 0.01, eye.z - 0.95], [s * (halfIn + 0.07), beltY + 0.01, cowlZ - 0.04]);
    b.box('trim', s * (halfIn - 0.01), beltY - 0.12, eye.z + 0.1, 0.03, 0.03, 0.18);
  }
  q('pillar', [-w3r, roofY, roofZ], [w3r, roofY, roofZ], [w3r - 0.02, roofY - 0.05, roofZ - 0.03], [-w3r + 0.02, roofY - 0.05, roofZ - 0.03]);
  q('liner', [-w3r, roofY - 0.02, roofZ], [w3r, roofY - 0.02, roofZ], [w3r, roofY - 0.02, roofZ - 1.6], [-w3r, roofY - 0.02, roofZ - 1.6]);
  b.box('dash', 0, roofY - 0.045, roofZ + 0.04, 0.16, 0.045, 0.025);
  q('mirror', [-0.07, roofY - 0.064, roofZ + 0.026], [0.07, roofY - 0.064, roofZ + 0.026], [0.07, roofY - 0.028, roofZ + 0.026], [-0.07, roofY - 0.028, roofZ + 0.026]);
  b.box('seat', -dx, floorY + 0.14, eye.z + 0.05, 0.48, 0.22, 0.48);
  b.box('seat', -dx, floorY + 0.52, eye.z - 0.22, 0.48, 0.65, 0.12);

  const o = { local: true };
  const dbl = { side: THREE.DoubleSide };
  const mats = {
    dash: psxLambert({ color: 0x4a4c55, ...dbl, ...o }),
    trim: psxPhong({ color: 0x8a8e96, specular: 0x444444, shininess: 40, ...dbl, ...o }),
    vent: psxLambert({ color: 0x16181c, ...dbl, ...o }),
    pillar: psxLambert({ color: 0x4c4e56, ...dbl, ...o }),
    panel: psxLambert({ color: 0x5c5850, ...dbl, ...o }),
    liner: psxLambert({ color: 0x3e3c38, ...dbl, ...o }),
    floor: psxLambert({ color: 0x282a30, ...dbl, ...o }),
    mirror: psxBasic({ color: 0x101622, ...dbl }),
    seat: psxLambert({ color: 0x24201e, ...dbl, ...o }),
    pod: psxLambert({ color: 0x34363d, ...dbl, ...o }),
    rim: psxPhong({ color: 0x74747e, specular: 0x666666, shininess: 30, ...o }),
    marker: psxBasic({ color: 0xf2c51c }),
  };
  const shell = b.mesh(mats);

  const group = new THREE.Group();
  group.name = 'cockpit';
  group.add(shell);

  const pod = BINNACLES[spec.id] || BINNACLES.hayate;
  const scale = BINNACLE.scale;
  const z = dashBack + BINNACLE.ahead;
  const t = (z - dashBack) / Math.max(0.05, cowlZ + 0.02 - dashBack);
  const top = beltY + (cowlY - beltY) * Math.min(1, t);
  const half = ((pod.h + 0.04) / 2) * scale;
  const center = new THREE.Vector3(dx, top + half, z);
  const binnacle = { center, half };
  const frame = podFrame(center, eye, scale);
  const podMesh = podShell(pod.w, pod.h, BINNACLE.tunnel).mesh({ pod: mats.pod });
  frame.add(podMesh);
  frame.updateMatrixWorld(true);
  group.add(frame);

  const wheel = new THREE.Group();
  // The rim's top sits just under the binnacle as the camera sees it; tilted -0.4 rad, the rim's
  // top lies 0.18 sin 0.4 toward the driver and 0.18 cos 0.4 above the hub.
  const tilt = -0.4;
  const topZ = cam.z + 0.2;
  const under = Math.atan2(cam.y - (binnacle.center.y - binnacle.half), binnacle.center.z - cam.z) + BINNACLE.wheelGap;
  const topY = cam.y - (topZ - cam.z) * Math.tan(under);
  wheel.position.set(dx, topY - 0.18 * Math.cos(tilt), topZ - 0.18 * Math.sin(tilt));
  wheel.rotation.x = tilt;
  const spin = new THREE.Group();
  wheel.add(spin);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.019, 6, 24), mats.rim);
  const wb = new MeshBuilder();
  wb.box('s', 0, -0.09, 0, 0.045, 0.16, 0.02);
  wb.box('s', -0.1, -0.01, 0, 0.16, 0.035, 0.02);
  wb.box('s', 0.1, -0.01, 0, 0.16, 0.035, 0.02);
  wb.box('s', 0, -0.01, -0.012, 0.1, 0.075, 0.035);
  wb.box('m', 0, 0.178, 0.006, 0.01, 0.022, 0.04);
  const spokes = wb.mesh({ s: mats.trim, m: mats.marker });
  spin.add(rim, spokes);
  group.add(wheel);
  group.visible = false;
  model.bodyRoot.add(group);

  return {
    group,
    wheel: spin,
    eye,
    /** The camera's place and pitch in body space (`cockpitCamera`). */
    camera: cam,
    dispose() {
      for (const x of [shell.geometry, rim.geometry, spokes.geometry, podMesh.geometry, ...Object.values(mats)]) x?.dispose();
    },
  };
}
