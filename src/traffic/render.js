/**
 * Draws the traffic: one InstancedMesh per vehicle kind, so forty cars cost a dozen draw
 * calls. Paint is the instance color, brake lights come from an instanced attribute, and the
 * vehicles are lit by the same local light as the player's car.
 *
 * Each car within SHADOW_RANGE has a blob shadow on the road (one more draw call for all of them),
 * darker by day, as the player's car has.
 *
 * Their lamps: every car within FLARE_RANGE gets four flares (one more draw call for all of
 * them), white at the headlamps and red at the tail lamps, brighter when braking, found from the
 * body's own `lamp` vertices so they sit on the modeled lamps. The world shader's moving lights
 * (`uBeamPos` in psx.js) go first to the police light bars nearest the player, then to the lit
 * indicators, then to the headlight beams of the nearest cars.
 *
 * The street racers' tail lamps leave light trails at speed, as the player's do (`render/light-trails.js`),
 * for the RACER_TRAILS nearest within TRAIL_RANGE.
 */

import * as THREE from 'three';
import { BEAMS, psxBasic, psxFlare, psxUniforms } from '../render/psx.js';
import { psxPhong } from '../render/psx.js';
import { flareTexture, shadowTexture } from '../render/textures.js';
import { ALL_KINDS } from './kinds.js';
import { buildKindGeometry, modelGeometry } from './bodies.js';
import { jeepneyBoardGeometry, jeepneyBoardMaterial } from './jeepney-art.js';
import { barFlash, barOn, rearStrobes, stealthDark } from '../police/lights.js';
import { FX } from '../weapons/look.js';
import { lampLevel } from './spasm.js';
import { BASE_UNIT_IDS, DAMAGE, health, isUnit } from '../police/units.js';
import { tierAccessoryModel } from '../vehicles/bodies/police-tiers.js';
import { LightTrails } from '../render/light-trails.js';
import { lensShapes, streaks } from './lens-shapes.js';
import { tailLampsOn, trailGlow } from '../render/tail-lamps.js';
import { createMotion, stepMotion } from './motion.js';
import { lensSpots } from './wheels.js';
import { wrapAngle } from '../core/mathx.js';
import { rolledOffset } from './tumble.js';
import { crushPoint, packDent } from '../vehicles/crush.js';
import { wheelSag } from '../vehicles/damage.js';

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _tilt = new THREE.Quaternion();
const _e = new THREE.Euler();
const _off = { x: 0, y: 0 };
/**
 * The share of the springs' travel a traffic car shows.
 * shortcut: its wheels are one mesh with the body and tilt along, so more would sink them; raise it when they are drawn apart.
 */
const RIDE_SHARE = 0.45;
const _s = new THREE.Vector3();
const _c = new THREE.Color();
/** @type {number[]} */
const _packed = [0, 0, 0, 0];
const UP = new THREE.Vector3(0, 1, 0);
/** Cars this close to the player show their lamp flares, meters. */
const FLARE_RANGE = 420;
const MAX_FLARE_CARS = 60;
/** Cars this close to the player have a shadow (a flat quad: at a distance it fights the road), at most MAX_SHADOWS. */
const SHADOW_RANGE = 160;
const MAX_SHADOWS = 64;
/** The shadow's opacity by day and by night: the sun throws a hard one, the lamps a faint one. */
const SHADOW_DAY = 0.45;
const SHADOW_NIGHT = 0.45;
/** Flares per car: four lamps, up to four on one or two police light bars, two in the rear window of a hidden one, and its watch mark. */
const FLARES_PER_CAR = 11;
/** The mark over a unit that sees the player before a pursuit: amber, red once the bar is nearly full. */
const WATCH = new THREE.Color(2.2, 1.3, 0.2);
const WATCH_HOT = new THREE.Color(2.6, 0.35, 0.15);
const HEAD = new THREE.Color(0.55, 0.5, 0.39);
const TAIL = new THREE.Color(0.85, 0.06, 0.04);
const TAIL_BRAKE = new THREE.Color(1.6, 0.12, 0.06);
/** An indicator: amber, at the same brightness as a head lamp flare. */
const SIGNAL = new THREE.Color(1.5, 0.62, 0.06);
/** A police light bar: red on the car's left, blue on its right, flashing (police/lights.js). */
const BAR_RED = new THREE.Color(2.6, 0.18, 0.12);
const BAR_BLUE = new THREE.Color(0.25, 0.45, 2.8);
/** The unlit half of a light bar (and a bar light between pulses): black adds nothing. */
const BAR_OFF = new THREE.Color(0, 0, 0);
/** How big a lit bar flare is against a head lamp's, and the indicator flare when it blinks. */
const BAR_SIZE = 1.9;
const SIGNAL_GROW = 1.35;
/**
 * What a bar throws on its surroundings: a light above the roof shining down and out, wide enough
 * to reach the walls beside it, on the nearest BAR_POOLS units.
 */
const BAR_LIGHT = { range: 18, cos: -0.35, lift: 1.2 };
const BAR_POOLS = 4;
const BAR_RED_LIGHT = new THREE.Color(1.5, 0.08, 0.05);
const BAR_BLUE_LIGHT = new THREE.Color(0.12, 0.3, 1.7);
/** A lit indicator's small amber pool at the front corner, on the nearest SIGNAL_POOLS. */
const SIGNAL_LIGHT = { range: 6.5, cos: 0.1 };
const SIGNAL_POOLS = 3;
const SIGNAL_LIGHT_COLOR = new THREE.Color(1.1, 0.48, 0.04);
/** A burning car's light: all round it, orange. */
const FIRE_LIGHT = { range: 20, cos: -1 };
/** A headlight beam's color. */
const HEAD_LIGHT = new THREE.Color(1.0, 0.94, 0.8);
/** Seconds on and off for an indicator, so a queue does not blink in unison. */
const BLINK = 0.33;
/** Street racers whose tail lamps leave light trails: the nearest RACER_TRAILS within TRAIL_RANGE meters. */
const RACER_TRAILS = 6;
/** Tail lamps a car has at most: two rounds a side. */
const LAMPS = 4;
const TRAIL_RANGE = 260;
/** The meters a wheel has rolled start again here, before a 32 bit number gets coarse. */
const ROLL_WRAP = 4000;
/** A headlight beam: range (m), where its cone ends (cosine) and how far down it aims. */
const BEAM = { range: 42, cos: 0.86, pitch: -0.09 };

/**
 * A point of a car's body with the dents it has: what sits on the body goes along with it.
 * @param {import('./sim.js').Agent} a @param {number} x @param {number} y @param {number} z @param {THREE.Vector3} out
 */
const onBody = (a, x, y, z, out) => (a.dent ? crushPoint(x, y, z, a.kind.width / 2, a.kind.height, a.kind.length / 2, a.dent, out) : out.set(x, y, z));

/**
 * Where a body's lamps are: the middle of its head lamps and tail lamps on each side, from the
 * `lamp` vertex colors (tail lamps are the red ones, the same test the shader uses for braking).
 * @param {THREE.BufferGeometry} geo @param {import('./kinds.js').Kind} kind
 */
function lampSpots(geo, kind) {
  const pos = geo.attributes.position;
  const lamp = geo.attributes.lamp;
  const mask = /** @type {Uint8Array | undefined} */ (geo.userData.lampMask);
  // Only the lamps in the front and back quarters: a taxi's lit roof sign or a glowing stripe is not a head lamp.
  const lens = (/** @type {boolean} */ tail) => (/** @type {number} */ i) => {
    if (mask) {
      if (mask[i] !== (tail ? 2 : 1)) return false;
    } else {
      const [r, g, b] = [lamp.getX(i), lamp.getY(i), lamp.getZ(i)];
      if (r + g + b < 0.3 || (r - g - b > 0.2) !== tail) return false;
    }
    return tail ? pos.getZ(i) <= -kind.length * 0.25 : pos.getZ(i) >= kind.length * 0.25;
  };
  const spots = (/** @type {boolean} */ tail) => lensSpots(pos.array, lens(tail)).map((p, i) => p ?? [(i ? -1 : 1) * (kind.width / 2 - 0.3), 0.7, (tail ? -1 : 1) * (kind.length / 2)]);
  return { head: spots(false), tail: spots(true), shapes: streaks(lensShapes(pos.array, lens(true))) };
}

/** How bright a car's lamps are after an EMP. @param {import('./sim.js').Agent} a */
const lampsOf = (a) => (a.stallTime ?? 0) > 0 && !a.undercover ? lampLevel(a.spasm ? a.spasm.time - a.spasm.left : 9, a.stallTime ?? 0) : 1;

export class TrafficRenderer {
  /** @param {THREE.Object3D} parent */
  constructor(parent) {
    this.root = new THREE.Group();
    this.root.name = 'traffic';
    parent.add(this.root);
    this.time = 0;
    this.material = psxPhong({ vertexColors: true, local: true, lamp: true, paint: true, wheels: true, gloss: 0.5, specular: 0x303030, shininess: 34, side: THREE.DoubleSide });
    /** @type {Map<string, { mesh: THREE.InstancedMesh, brake: THREE.InstancedBufferAttribute, roll: THREE.InstancedBufferAttribute, dent: THREE.InstancedBufferAttribute, max: number, n: number, lamps: ReturnType<typeof lampSpots>, bar: number[] | null, bars: number[][] }>} */
    this.meshes = new Map();
    /** One instanced accessory mesh per tiered base police kind, swapping geometry between tiers 1..3. @type {Map<string, { mesh: THREE.InstancedMesh, geos: (THREE.BufferGeometry | null)[], activeTier: number, maxTier: number, brake: THREE.InstancedBufferAttribute, roll: THREE.InstancedBufferAttribute, dent: THREE.InstancedBufferAttribute, max: number, n: number }>} */
    this.tierMeshes = new Map();
    for (const kind of ALL_KINDS) {
      const max = isUnit(kind) ? 34 : kind.length > 7 ? 10 : 28;
      const geo = buildKindGeometry(kind);
      const brake = new THREE.InstancedBufferAttribute(new Float32Array(max), 1);
      geo.setAttribute('aBrake', brake);
      const roll = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3);
      geo.setAttribute('aRoll', roll);
      const dent = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4);
      geo.setAttribute('aDent', dent);
      if (!geo.getAttribute('aHub')) geo.setAttribute('aHub', new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count * 4), 4));
      // The body's own half sizes, for what crushes it.
      const hub = geo.getAttribute('aHub');
      for (let i = 0; i < hub.count; i++) if (hub.getW(i) < 0.5) hub.setXYZW(i, kind.width / 2, kind.height, kind.length / 2, 0);
      // A hand-made box body (the tanker) shines on its paint alone.
      if (!geo.getAttribute('aGloss')) geo.setAttribute('aGloss', geo.getAttribute('aPaint'));
      const mesh = new THREE.InstancedMesh(geo, this.material, max);
      mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3);
      mesh.frustumCulled = false;
      mesh.castShadow = mesh.receiveShadow = mesh.userData.casts = true;
      mesh.count = 0;
      mesh.name = kind.id;
      this.root.add(mesh);
      const bars = geo.userData.bars || (geo.userData.bar ? [geo.userData.bar] : []);
      this.meshes.set(kind.id, { mesh, brake, roll, dent, max, n: 0, lamps: lampSpots(geo, kind), bar: geo.userData.bar || null, bars });

      if (BASE_UNIT_IDS.includes(kind.id)) {
        const tBrake = new THREE.InstancedBufferAttribute(new Float32Array(max), 1);
        const tRoll = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3);
        const tDent = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4);
        /** @type {(THREE.BufferGeometry | null)[]} */
        const geos = [null];
        for (let t = 1; t <= 3; t++) {
          const data = tierAccessoryModel(kind.id, t);
          if (!data) {
            geos.push(null);
            continue;
          }
          const tGeo = modelGeometry(data);
          tGeo.setAttribute('aBrake', tBrake);
          tGeo.setAttribute('aRoll', tRoll);
          tGeo.setAttribute('aDent', tDent);
          const tHub = tGeo.getAttribute('aHub');
          for (let i = 0; i < tHub.count; i++) tHub.setXYZW(i, kind.width / 2, kind.height, kind.length / 2, 0);
          geos.push(tGeo);
        }
        if (geos[1]) {
          const tMesh = new THREE.InstancedMesh(geos[1], this.material, max);
          tMesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3);
          tMesh.frustumCulled = false;
          tMesh.castShadow = tMesh.receiveShadow = tMesh.userData.casts = true;
          tMesh.count = 0;
          tMesh.visible = false;
          tMesh.name = `${kind.id}-tier`;
          this.root.add(tMesh);
          this.tierMeshes.set(kind.id, { mesh: tMesh, geos, activeTier: 1, maxTier: 0, brake: tBrake, roll: tRoll, dent: tDent, max, n: 0 });
        }
      }
    }
    const boardMax = this.meshes.get('jeepney')?.max ?? 28;
    const boardGeo = jeepneyBoardGeometry();
    this.jeepneyBoardRow = new THREE.InstancedBufferAttribute(new Float32Array(boardMax), 1);
    boardGeo.setAttribute('aRow', this.jeepneyBoardRow);
    this.jeepneyBoards = new THREE.InstancedMesh(boardGeo, jeepneyBoardMaterial(), boardMax);
    this.jeepneyBoards.frustumCulled = false;
    this.jeepneyBoards.visible = false;
    this.jeepneyBoards.count = 0;
    this.jeepneyBoards.name = 'jeepney-boards';
    this.root.add(this.jeepneyBoards);
    this.jeepneyBoardCount = 0;
    const flat = new THREE.PlaneGeometry(1, 1);
    flat.rotateX(-Math.PI / 2);
    this.shadows = new THREE.InstancedMesh(flat, psxBasic({ map: shadowTexture(), transparent: true, depthWrite: false, color: 0xffffff }), MAX_SHADOWS);
    this.shadows.frustumCulled = false;
    this.shadows.renderOrder = -1;
    this.shadows.count = 0;
    this.shadows.name = 'traffic-shadows';
    this.root.add(this.shadows);
    const quad = new THREE.PlaneGeometry(1, 1);
    this.flareDir = new THREE.InstancedBufferAttribute(new Float32Array(MAX_FLARE_CARS * FLARES_PER_CAR * 3), 3);
    quad.setAttribute('aDir', this.flareDir);
    this.flares = new THREE.InstancedMesh(quad, psxFlare(flareTexture(), FLARE_RANGE), MAX_FLARE_CARS * FLARES_PER_CAR);
    this.flares.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX_FLARE_CARS * FLARES_PER_CAR * 3), 3);
    this.flares.frustumCulled = false;
    this.flares.renderOrder = 2;
    this.flares.count = 0;
    /** Ids of the units that see the player before a pursuit, and the detection bar (0 to 1). */
    this.watchers = new Set();
    this.detect = 0;
    this.flares.name = 'traffic-lamps';
    this.root.add(this.flares);
    /** @type {{ a: import('./sim.js').Agent, d: number }[]} */
    this.near = [];
    /** The player, whom the light bars face. @type {{ x: number, z: number } | undefined} */
    this.focus = undefined;
    /** Burning cars' lights, nearest first (`DamageFx.fires`). @type {{ x: number, y: number, z: number, power: number }[]} */
    this.fires = [];
    /** The light of electric arcs (`WeaponEffects.lights`) and of STEALTH's ghost car. @type {{ x: number, y: number, z: number, r: number, g: number, b: number }[]} */
    this.arcs = [];
    this.trails = new LightTrails(RACER_TRAILS * LAMPS);
    this.root.add(this.trails.mesh);
    /** @type {{ a: import('./sim.js').Agent, d: number }[]} */
    this.racers = [];
    /** How each car's body moves, and where that puts it. @type {Map<number, { motion: import('./motion.js').Motion, m: THREE.Matrix4, seen: number, x: number, z: number, yaw: number, rolled: number, steer: number }>} */
    this.bodies = new Map();
    this.frame = 0;
  }

  /**
   * @param {import('./sim.js').Agent[]} agents
   * @param {{ x: number, z: number }} [focus] the player, for the flares and the beams
   * @param {number} [time] seconds, for the indicator blink
   * @param {((x: number, z: number, y: number) => number) | null} [ground] the road's height, for the slope a car stands on
   */
  update(agents, focus, time = 0, ground = null) {
    const dt = Math.max(0, Math.min(0.05, time - this.time));
    this.time = time;
    this.frame++;
    this.focus = focus;
    for (const m of this.meshes.values()) m.n = 0;
    for (const tm of this.tierMeshes.values()) {
      tm.n = 0;
      tm.maxTier = 0;
    }
    this.near.length = 0;
    this.racers.length = 0;
    let shadows = 0;
    let boardN = 0;
    for (const a of agents) {
      const m = this.meshes.get(a.kind.id);
      if (!m || m.n >= m.max) continue;
      const i = m.n++;
      let body = this.bodies.get(a.id);
      if (!body) this.bodies.set(a.id, (body = { motion: createMotion(), m: new THREE.Matrix4(), seen: 0, x: a.x, z: a.z, yaw: a.yaw, rolled: 0, steer: 0 }));
      body.seen = this.frame;
      const near = !focus || Math.hypot(a.x - focus.x, a.z - focus.z) < SHADOW_RANGE;
      const mo = body.motion;
      stepMotion(mo, a, near ? ground : null, dt);
      const hop = a.hop;
      _off.x = 0;
      _off.y = 0;
      if (hop) rolledOffset(hop.roll, a.kind.width, a.kind.height, _off, hop.pitch, a.kind.length);
      const sag = wheelSag(hop ? 0 : a.wheels || 0, a.kind.height * 0.23, a.kind.length * 0.58, a.kind.width * 0.85);
      _q.setFromAxisAngle(UP, a.yaw);
      _p.set(a.x + _off.x * Math.cos(a.yaw), mo.y + sag.y + (a.landY || 0) + _off.y + (hop ? hop.h : mo.ride.y * RIDE_SHARE), a.z - _off.x * Math.sin(a.yaw));
      const share = hop ? 0 : RIDE_SHARE;
      _e.set(-mo.pitch - sag.pitch + mo.ride.pitch * share + (hop ? hop.pitch : 0), 0, mo.roll + sag.roll + mo.ride.roll * share + (hop ? hop.roll : 0));
      _q.multiply(_tilt.setFromEuler(_e));
      const f = a.fade < 1 ? Math.max(0.01, a.fade) : 1;
      _s.set(f, f, f);
      _m.compose(_p, _q, _s);
      m.mesh.setMatrixAt(i, _m);
      body.m.copy(_m);
      if (a.kind.id === 'jeepney' && boardN < this.jeepneyBoards.instanceMatrix.count) {
        this.jeepneyBoards.setMatrixAt(boardN, _m);
        this.jeepneyBoardRow.setX(boardN, a.id % 3);
        boardN++;
      }
      _c.set(a.paint);
      // A destroyed car is burnt black, all of it: below zero the color counts for every part and not for the paint alone (psx.js).
      // A badly hurt unit is dulled by smoke and dents.
      if (a.destroyed || a.totaled) _c.multiplyScalar(-0.16);
      else if (isUnit(a.kind) && health(a) < DAMAGE.smoke) _c.multiplyScalar(0.72);
      m.mesh.setColorAt(i, _c);
      const dark = stealthDark(a, focus);
      const lamps = lampsOf(a);
      const brakeVal = dark ? -1 : lamps === 1 ? a.brake : lamps ? 1 : -1;
      // Below zero every lens is dark.
      m.brake.setX(i, brakeVal);
      this.rollWheels(body, a, dt);
      m.roll.setXYZ(i, body.rolled, body.steer, a.wheels || 0);
      if (a.dent) packDent(a.dent, _packed);
      else _packed.fill(0);
      m.dent.setXYZW(i, _packed[0], _packed[1], _packed[2], _packed[3]);
      const tier = Math.min(3, Math.max(0, /** @type {any} */ (a).tier || 0));
      if (tier >= 1) {
        const tm = this.tierMeshes.get(a.kind.id);
        if (tm && tm.n < tm.max) {
          const ti = tm.n++;
          tm.maxTier = Math.max(tm.maxTier, tier);
          tm.mesh.setMatrixAt(ti, _m);
          tm.mesh.setColorAt(ti, _c);
          tm.brake.setX(ti, brakeVal);
          tm.roll.setXYZ(ti, body.rolled, body.steer, a.wheels || 0);
          tm.dent.setXYZW(ti, _packed[0], _packed[1], _packed[2], _packed[3]);
        }
      }
      if (shadows < MAX_SHADOWS && near) {
        // The shadow lies on the slope, whatever the car does above it.
        _q.setFromAxisAngle(UP, a.yaw).multiply(_tilt.setFromEuler(_e.set(-mo.pitch, 0, mo.roll)));
        _p.set(a.x, a.y + 0.04, a.z);
        _s.set((a.kind.width + 0.5) * f, 1, (a.kind.length + 0.7) * f);
        _m.compose(_p, _q, _s);
        this.shadows.setMatrixAt(shadows++, _m);
      }
      if (focus) {
        const d = Math.hypot(a.x - focus.x, a.z - focus.z);
        // A burnt-out unit, dark undercover car, or distant stealth car throws no light.
        if (d < FLARE_RANGE && a.fade > 0.2 && !a.destroyed && !a.totaled && !a.undercover && !a.empty && !dark) this.near.push({ a, d });
        if (d < TRAIL_RANGE && a.kind.id.startsWith('rv-') && a.fade >= 1) this.racers.push({ a, d });
      }
    }
    for (const [id, b] of this.bodies) if (b.seen !== this.frame) this.bodies.delete(id);
    this.lamps();
    this.racerTrails();
    this.shadows.count = shadows;
    this.shadows.visible = shadows > 0;
    this.shadows.instanceMatrix.needsUpdate = true;
    /** @type {THREE.MeshBasicMaterial} */ (this.shadows.material).opacity = SHADOW_DAY + (SHADOW_NIGHT - SHADOW_DAY) * psxUniforms.uLamp.value;
    for (const m of this.meshes.values()) {
      m.mesh.count = m.n;
      m.mesh.visible = m.n > 0;
      m.mesh.instanceMatrix.needsUpdate = true;
      if (m.mesh.instanceColor) m.mesh.instanceColor.needsUpdate = true;
      m.brake.needsUpdate = true;
      m.roll.needsUpdate = true;
      m.dent.needsUpdate = true;
    }
    for (const tm of this.tierMeshes.values()) {
      if (tm.n > 0 && tm.maxTier !== tm.activeTier && tm.geos[tm.maxTier]) {
        tm.mesh.geometry = /** @type {THREE.BufferGeometry} */ (tm.geos[tm.maxTier]);
        tm.activeTier = tm.maxTier;
      }
      tm.mesh.count = tm.n;
      tm.mesh.visible = tm.n > 0;
      if (tm.n > 0) {
        tm.mesh.instanceMatrix.needsUpdate = true;
        if (tm.mesh.instanceColor) tm.mesh.instanceColor.needsUpdate = true;
        tm.brake.needsUpdate = true;
        tm.roll.needsUpdate = true;
        tm.dent.needsUpdate = true;
      }
    }
    this.jeepneyBoardCount = boardN;
    this.jeepneyBoards.count = boardN;
    this.jeepneyBoards.visible = boardN > 0;
    this.jeepneyBoards.instanceMatrix.needsUpdate = true;
    this.jeepneyBoardRow.needsUpdate = true;
  }

  /**
   * Flares for the cars near the player, and the moving lights of the world shader: first the
   * light bars of the nearest units (red or blue as they flash, lighting the road, the walls and
   * the player's car), then the lit indicators nearest (a small amber pool at the corner), then
   * headlight beams for the nearest cars, until the slots run out.
   */
  lamps() {
    this.near.sort((p, q) => p.d - q.d);
    const beamPos = psxUniforms.uBeamPos.value;
    const beamDir = psxUniforms.uBeamDir.value;
    const beamCol = psxUniforms.uBeamCol.value;
    let f = 0;
    let beams = 0;
    /** @param {number} x @param {number} y @param {number} z @param {number} range @param {number} dx @param {number} dy @param {number} dz @param {number} cos @param {THREE.Color} col */
    const beam = (x, y, z, range, dx, dy, dz, cos, col) => {
      if (beams >= BEAMS) return;
      beamPos[beams].set(x, y, z, range);
      beamDir[beams].set(dx, dy, dz, cos);
      beamCol[beams].set(col.r, col.g, col.b, 0);
      beams++;
    };
    const bars = [];
    const signals = [];
    for (const { a } of this.near) {
      const m = this.meshes.get(a.kind.id);
      if (!m || f + FLARES_PER_CAR > MAX_FLARE_CARS * FLARES_PER_CAR) break;
      const c = Math.cos(a.yaw);
      const s = Math.sin(a.yaw);
      const placed = /** @type {THREE.Matrix4} */ (this.bodies.get(a.id)?.m);
      const world = (p) => onBody(a, p[0], p[1], p[2], _p).applyMatrix4(placed);
      const size = Math.min(2.2, 1.25 + a.kind.width * 0.2);
      // An indicator takes over the outer lamp on the side being signalled, at both ends
      // of the car, and blinks about 1.5 Hz with a phase per car.
      const sig = a.signal || 0;
      const lamps = lampsOf(a);
      const on = lamps > 0 && sig !== 0 && ((this.time * (1 / (BLINK * 2)) + a.id * 0.37) % 1) < 0.5;
      for (const [spots, color, dir, k] of [[m.lamps.head, HEAD, 1, 1], [m.lamps.tail, a.brake > 0.5 ? TAIL_BRAKE : TAIL, -1, a.brake > 0.5 ? 0.95 : 0.7]]) {
        for (let i = 0; lamps > 0 && i < spots.length; i++) {
          const p = spots[i];
          // Local +x is the car's left, and spot 0 is that side.
          const side = i === 0 ? -1 : 1;
          const amber = on && (sig === 2 || sig === side);
          world(p);
          const grow = (amber ? SIGNAL_GROW : 1) * lamps;
          _s.set(size * k * grow, size * k * grow, size * k * grow);
          _m.compose(_p, _q.identity(), _s);
          this.flares.setMatrixAt(f, _m);
          this.flares.setColorAt(f, amber ? SIGNAL : color);
          this.flareDir.setXYZ(f, s * dir, 0, c * dir);
          f++;
          if (amber && dir > 0 && signals.length < SIGNAL_POOLS) signals.push([_p.x, _p.y, _p.z]);
        }
      }
      // A police light bar (or two on RAIJIN): red on the car's left, blue on its right, in the quad flash.
      if (a.kind.lightBar && barOn(a)) {
        const flash = barFlash(this.time, a.id);
        const barSpots = m.bars.length ? m.bars : [null];
        for (let b = 0; b < barSpots.length; b++) {
          const bar = barSpots[b];
          const fBar = b % 2 ? { red: flash.blue, blue: flash.red } : flash;
          for (let i = 0; i < 2; i++) {
            const red = i === 0;
            const lit = red ? fBar.red : fBar.blue;
            // On the model's own lenses when it has them, else above the roof.
            const spot = bar ? [(red ? 1 : -1) * Math.abs(bar[0]), bar[1] + 0.02, bar[2]] : [(red ? 1 : -1) * 0.42, a.kind.height + 0.06, 0.1];
            world(spot);
            const k = lit ? BAR_SIZE : 0.35;
            _s.set(size * k, size * k, size * k);
            _m.compose(_p, _q.identity(), _s);
            this.flares.setMatrixAt(f, _m);
            this.flares.setColorAt(f, lit ? (red ? BAR_RED : BAR_BLUE) : BAR_OFF);
            // A bar is seen from every side: it faces whoever is watching, the player.
            const fx = this.focus ? this.focus.x - _p.x : 0;
            const fz = this.focus ? this.focus.z - _p.z : 0;
            const fl = Math.hypot(fx, fz) || 1;
            this.flareDir.setXYZ(f, (fx / fl) * 0.85, 0.5, (fz / fl) * 0.85);
            f++;
          }
        }
        if (a.kind.hidden) {
          const rear = rearStrobes(a.kind);
          for (let i = 0; i < rear.length; i++) {
            const red = i === 0;
            const lit = red ? flash.red : flash.blue;
            world(rear[i]);
            const k = (lit ? BAR_SIZE : 0.35) * 0.8;
            _s.set(size * k, size * k, size * k);
            _m.compose(_p, _q.identity(), _s);
            this.flares.setMatrixAt(f, _m);
            this.flares.setColorAt(f, lit ? (red ? BAR_RED : BAR_BLUE) : BAR_OFF);
            const fx = this.focus ? this.focus.x - _p.x : 0;
            const fz = this.focus ? this.focus.z - _p.z : 0;
            const fl = Math.hypot(fx, fz) || 1;
            this.flareDir.setXYZ(f, (-s * 0.55 + (fx / fl) * 0.45) * 0.85, 0.5, (-c * 0.55 + (fz / fl) * 0.45) * 0.85);
            f++;
          }
        }
        if (bars.length < BAR_POOLS) {
          world([0, a.kind.height + BAR_LIGHT.lift, 0]);
          bars.push([_p.x, _p.y, _p.z, flash.red ? BAR_RED_LIGHT : flash.blue ? BAR_BLUE_LIGHT : BAR_OFF]);
        }
      }
      if (this.watchers.has(a.id)) {
        world([0, a.kind.height + 1.15, 0]);
        const k = (0.8 + 0.25 * Math.sin(this.time * 9)) * (0.7 + 0.5 * this.detect);
        _s.set(size * k, size * k, size * k);
        _m.compose(_p, _q.identity(), _s);
        this.flares.setMatrixAt(f, _m);
        this.flares.setColorAt(f, this.detect > 0.66 ? WATCH_HOT : WATCH);
        const fx = this.focus ? this.focus.x - _p.x : 0;
        const fz = this.focus ? this.focus.z - _p.z : 0;
        const fl = Math.hypot(fx, fz) || 1;
        this.flareDir.setXYZ(f, (fx / fl) * 0.85, 0.5, (fz / fl) * 0.85);
        f++;
      }
    }
    for (const f of this.fires) beam(f.x, f.y + 0.6, f.z, FIRE_LIGHT.range, 0, -1, 0, FIRE_LIGHT.cos, _c.setRGB(1.9 * f.power, 0.72 * f.power, 0.16 * f.power));
    for (const l of this.arcs) beam(l.x, l.y, l.z, FX.light.range, 0, -1, 0, FIRE_LIGHT.cos, _c.setRGB(l.r, l.g, l.b));
    for (const [x, y, z, col] of bars) beam(x, y, z, BAR_LIGHT.range, 0, -1, 0, BAR_LIGHT.cos, col);
    for (const [x, y, z] of signals) beam(x, y + 0.5, z, SIGNAL_LIGHT.range, 0, -1, 0, SIGNAL_LIGHT.cos, SIGNAL_LIGHT_COLOR);
    for (const { a } of this.near) {
      if (beams >= BEAMS) break;
      const m = this.meshes.get(a.kind.id);
      // A car on its side or its roof lights nothing.
      if (!m || a.hop?.done || !lampsOf(a)) continue;
      const c = Math.cos(a.yaw);
      const s = Math.sin(a.yaw);
      const h = m.lamps.head;
      onBody(a, (h[0][0] + h[1][0]) / 2, (h[0][1] + h[1][1]) / 2, (h[0][2] + h[1][2]) / 2, _p);
      const [lx, ly, lz] = [_p.x, _p.y, _p.z];
      const cp = Math.cos(BEAM.pitch);
      beam(a.x + lx * c + lz * s, a.y + ly, a.z - lx * s + lz * c, BEAM.range, s * cp, Math.sin(BEAM.pitch), c * cp, BEAM.cos, HEAD_LIGHT);
    }
    for (let b = beams; b < BEAMS; b++) beamPos[b].w = 0;
    this.flares.count = f;
    this.flares.instanceMatrix.needsUpdate = true;
    if (this.flares.instanceColor) this.flares.instanceColor.needsUpdate = true;
    this.flareDir.needsUpdate = true;
  }

  /**
   * How far the wheels have rolled and how the front ones stand, from how the car really moved.
   * @param {{ x: number, z: number, yaw: number, rolled: number, steer: number }} body @param {import('./sim.js').Agent} a @param {number} dt
   */
  rollWheels(body, a, dt) {
    const s = Math.sin(a.yaw);
    const c = Math.cos(a.yaw);
    const went = (a.x - body.x) * s + (a.z - body.z) * c;
    if (dt > 0) {
      const turned = wrapAngle(a.yaw - body.yaw);
      // A car that was put somewhere else has not rolled there.
      if (Math.abs(went) < 5) body.rolled = (body.rolled + went) % ROLL_WRAP;
      const want = Math.abs(went) > 0.01 ? Math.max(-0.55, Math.min(0.55, Math.atan((turned / went) * a.kind.length * 0.6))) : body.steer;
      body.steer += (want - body.steer) * (1 - Math.exp(-dt / 0.09));
    }
    body.x = a.x;
    body.z = a.z;
    body.yaw = a.yaw;
  }

  /** The light trails of the nearest street racers. */
  racerTrails() {
    this.racers.sort((p, q) => p.d - q.d);
    const on = tailLampsOn(psxUniforms.uLamp.value, psxUniforms.uWet.value);
    for (let r = 0; r < Math.min(RACER_TRAILS, this.racers.length); r++) {
      const a = this.racers[r].a;
      const m = this.meshes.get(a.kind.id);
      if (!m) continue;
      const glow = trailGlow(a.speed, on, a.brake > 0.5 ? 1 : 0);
      // From where the lamp is drawn, with the body's lean and lift: the same place its glow has.
      const placed = /** @type {THREE.Matrix4} */ (this.bodies.get(a.id)?.m);
      m.lamps.shapes.forEach((q, i) => {
        onBody(a, q.x, q.y, q.z, _p).applyMatrix4(placed);
        this.trails.feed(`${a.id}:${i}`, q, _p.x, _p.y, _p.z, glow, this.time);
      });
    }
    this.trails.update(this.time);
  }

  dispose() {
    for (const b of psxUniforms.uBeamPos.value) b.w = 0;
    this.trails.dispose();
    this.root.parent?.remove(this.root);
    for (const m of this.meshes.values()) {
      m.mesh.geometry.dispose();
      m.mesh.dispose();
    }
    for (const tm of this.tierMeshes.values()) {
      for (const g of tm.geos) g?.dispose();
      tm.mesh.dispose();
    }
    this.jeepneyBoards.geometry.dispose();
    /** @type {THREE.Material} */ (this.jeepneyBoards.material).dispose();
    this.jeepneyBoards.dispose();
    this.material.dispose();
    this.flares.geometry.dispose();
    /** @type {THREE.Material} */ (this.flares.material).dispose();
  }
}
