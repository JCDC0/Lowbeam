/**
 * The player's car: physics state, model, headlights, the light trails of its tail lamps at speed, and
 * cockpit. Physics steps at a
 * fixed 120 Hz; `pose(alpha)` draws the model between the last two steps so motion is
 * smooth at any frame rate.
 */

import * as THREE from 'three';
import { CarModel } from './models.js';
import { STEER_RATIO, buildCockpit } from './cockpit.js';
import { createVehicleState, jolt, placeVehicle, stepVehicle, DT } from './physics.js';
import { ExhaustFx } from './exhaust-fx.js';
import { crash } from './damage.js';
import { psxUniforms } from '../render/psx.js';
import { LightTrails } from '../render/light-trails.js';
import { trailGlow } from '../render/tail-lamps.js';
import { lerp, wrapAngle } from '../core/mathx.js';

/** @typedef {import('./specs.js').CarSpec} CarSpec */
/** @typedef {import('./physics.js').DriveInput} DriveInput */
/** @typedef {import('./physics.js').GroundFn} GroundFn */

const _lamp = new THREE.Vector3();
/** With the falloff of 1 below: no brighter on the road before the bumper than a real lamp's falloff, twice as bright at 30 m, where the shadows of posts and cars are seen. */
const HEAD_CANDELA = 260;
/** The light comes from this much above the lenses (m): from their own height it only grazes the road, which stayed dark while posts shone (0.44.0). */
const HEAD_RAISE = 1.3;

export class Car {
  /** @param {CarSpec} spec @param {number} paintIndex @param {import('../render/puffs.js').Puffs | null} [puffs] the drive's smoke and fire, which the pipes share */
  constructor(spec, paintIndex, puffs = null) {
    this.spec = spec;
    this.state = createVehicleState(spec);
    this.model = new CarModel(spec, paintIndex);
    this.cockpit = buildCockpit(this.model);
    this.fx = new ExhaustFx(this.model, puffs);
    this.prev = { x: 0, y: 0, z: 0, yaw: 0 };
    this.lerped = { x: 0, y: 0, z: 0, yaw: 0 };
    this.headlights = this.makeHeadlights();
    this.aimHeadlights();
    this.trails = new LightTrails(this.model.tailShapes.length);
    // In the world-space group the drive adds to the scene, with the exhaust.
    this.fx.group.add(this.trails.mesh);
    this.clock = 0;
  }

  get group() {
    return this.model.group;
  }

  makeHeadlights() {
    const k = this.model.kit;
    const zf = k.zMax - 0.15;
    const y = Math.min(0.68, k.topY(zf) - 0.12);
    const x = this.spec.width / 2 - 0.3;
    // A hero body shines from its own lenses.
    const spots = this.model.headSpots || [[x, y, zf], [-x, y, zf]];
    const lights = [];
    for (const [sx, sy, sz] of spots) {
      const l = new THREE.SpotLight(0xfff0d8, HEAD_CANDELA, 95, 0.6, 0.9, 1);
      this.model.group.add(l, l.target);
      lights.push(l);
    }
    /** Where the lenses are on the body as it left the factory. */
    this.headAt = spots;
    return lights;
  }

  /** The headlights shine from their lenses, wherever those are after a hit. */
  aimHeadlights() {
    this.bends = this.model.bends;
    this.headlights.forEach((l, i) => {
      const [x, y, z] = this.headAt[i];
      this.model.bent(x, y, z, _lamp);
      l.position.set(_lamp.x, _lamp.y + HEAD_RAISE, _lamp.z);
      l.target.position.set(_lamp.x * 0.4, 0, _lamp.z + 26);
    });
  }

  /**
   * @param {number} x @param {number} z @param {number} yaw @param {GroundFn} ground
   * @param {number} [y] a deck's height to place the car on; the ground when left out
   */
  place(x, z, yaw, ground, y = -Infinity) {
    placeVehicle(this.state, this.spec, x, z, yaw, ground, y);
    this.state.gear = 1;
    this.state.rpm = this.spec.engine.idle;
    this.save();
  }

  save() {
    const s = this.state;
    this.prev.x = s.x;
    this.prev.y = s.y;
    this.prev.z = s.z;
    this.prev.yaw = s.yaw;
  }

  /** The headlights: out with the engine off, and on a wreck; pale by day. @param {boolean} on */
  lit(on) {
    for (const l of this.headlights) l.intensity = on ? HEAD_CANDELA * (0.2 + 0.8 * psxUniforms.uLamp.value) : 0;
  }

  /**
   * One physics step plus static collisions. Returns the impact speed, if any.
   * @param {DriveInput} input @param {GroundFn} ground
   * @param {import('../world/collision.js').Colliders} colliders
   */
  step(input, ground, colliders) {
    this.save();
    stepVehicle(this.state, this.spec, input, ground, DT);
    if (!colliders) return 0;
    const s = this.state;
    const { vx, vz } = s;
    const hit = colliders.resolve(s, this.spec);
    if (hit > 0) {
      jolt(s, s.vx - vx, s.vz - vz);
      crash(s, s.vx - vx, s.vz - vz, colliders.at);
    }
    return hit;
  }

  /**
   * Draws the car `alpha` of the way from the previous step to the current one.
   * @param {number} alpha @param {number} dt
   */
  pose(alpha, dt) {
    const s = this.state;
    const p = this.prev;
    const o = this.lerped;
    o.x = lerp(p.x, s.x, alpha);
    o.y = lerp(p.y, s.y, alpha);
    o.z = lerp(p.z, s.z, alpha);
    o.yaw = p.yaw + wrapAngle(s.yaw - p.yaw) * alpha;
    this.model.pose(s, dt, o);
    if (this.bends !== this.model.bends) this.aimHeadlights();
    this.cockpit.wheel.rotation.z = -s.steer * STEER_RATIO;
    this.fx.update(s, dt);
    this.clock += dt;
    const m = this.model;
    const glow = m.veiled > 0.5 ? 0 : trailGlow(s.speed, m.lampsOn, m.brake);
    m.bodyRoot.updateWorldMatrix(true, false);
    m.tailShapes.forEach((q, i) => {
      m.bent(q.x, q.y, q.z, _lamp).applyMatrix4(m.bodyRoot.matrixWorld);
      this.trails.feed(i, q, _lamp.x, _lamp.y, _lamp.z, glow, this.clock);
    });
    this.trails.update(this.clock);
  }

  /** @param {boolean} on */
  showCockpit(on) {
    this.cockpit.group.visible = on;
  }

  dispose() {
    this.model.dispose();
    this.cockpit.dispose();
    this.fx.dispose();
    this.trails.dispose();
    for (const l of this.headlights) l.dispose();
  }
}
