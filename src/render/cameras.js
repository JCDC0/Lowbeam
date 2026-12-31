/**
 * Driving cameras. Chase and far follow on a damped heading with a speed-sensitive field of
 * view, car is the near view from behind that keeps the whole car framed; hood,
 * bumper and cockpit ride on the car. The cockpit camera sits at the
 * driver's eye inside the leaning body, so it rolls and pitches with the car.
 */

import { SEAT } from '../vehicles/cockpit.js';
import * as THREE from 'three';
import { damp, wrapAngle, clamp } from '../core/mathx.js';
import { Impact } from './impact.js';

export const VIEWS = /** @type {const} */ (['chase', 'car', 'far', 'hood', 'bumper', 'cockpit']);

/**
 * The three cameras that follow the car from behind; `far` is what `chase` was until 0.96.8 (Jc: the car closer, the old view kept). At speed the camera falls behind by speed / `posRate`: that, more than
 * `dist`, is what made the car small. `lean` is how far the camera swings
 * toward the direction of travel in a slide; `car` keeps the car's tail in frame instead.
 */
const FOLLOW = {
  chase: { dist: 5, distSpeed: 0.01, distMax: 0.6, height: 1.75, heightSpeed: 0.004, heightMax: 0.25, lean: 0.35, yawRate: 5, posRate: 18, yRate: 7, ahead: 2.5, lookY: 1.05, fov: 62, fovSpeed: 0.24, fovMax: 16 },
  far: { dist: 6.2, distSpeed: 0.025, distMax: 1.6, height: 2.0, heightSpeed: 0.006, heightMax: 0.4, lean: 0.35, yawRate: 5, posRate: 12, yRate: 7, ahead: 2.5, lookY: 1.05, fov: 62, fovSpeed: 0.24, fovMax: 16 },
  car: { dist: 4.4, distSpeed: 0.01, distMax: 0.7, height: 1.55, heightSpeed: 0.003, heightMax: 0.2, lean: 0, yawRate: 14, posRate: 28, yRate: 12, ahead: 7, lookY: 1.05, fov: 60, fovSpeed: 0.14, fovMax: 10 },
};

/**
 * The cockpit camera is solved per car in cockpit.js (`seatCamera`): above the modeled eye, high
 * enough to see the road from about 5 m ahead over the cowl, pitched down so the horizon sits a third
 * of the way down and the binnacle shows under the road.
 */

const _eye = new THREE.Vector3();
const _look = new THREE.Vector3();

export class CameraRig {
  /** @param {THREE.PerspectiveCamera} camera @param {number | string} [mode] a view index or name */
  constructor(camera, mode = 0) {
    this.camera = camera;
    this.mode = typeof mode === 'string' ? Math.max(0, VIEWS.indexOf(/** @type {any} */ (mode))) : mode;
    this.yaw = 0;
    this.pos = new THREE.Vector3();
    this.fov = 62;
    this.impact = new Impact();
    this.fresh = true;
    /** @type {{ pos: THREE.Vector3, quat: THREE.Quaternion, up: THREE.Vector3, fov: number, near: number, far: number } | null} */
    this._saved = null;
  }

  get view() {
    return VIEWS[this.mode];
  }

  /** Whether the car is seen from behind. */
  get outside() {
    return this.view in FOLLOW;
  }

  cycle() {
    this.mode = (this.mode + 1) % VIEWS.length;
    this.fresh = true;
    return this.view;
  }

  /** Skip smoothing on the next update, after a reset or a tow. */
  snap() {
    this.fresh = true;
  }

  /** A hit: the camera shakes and the picture bulges by how hard it was. @param {number} amount m/s */
  bump(amount) {
    this.impact.hit(amount);
  }

  /**
   * @param {import('../vehicles/car.js').Car} car
   * @param {(x: number, z: number, y?: number) => { h: number }} ground
   * @param {number} dt
   */
  update(car, ground, dt) {
    const cam = this.camera;
    const s = car.state;
    const p = car.lerped;
    const view = this.view;
    car.showCockpit(view === 'cockpit');
    let fov = 62;
    if (view === 'chase' || view === 'car' || view === 'far') {
      const f = FOLLOW[view];
      const speed = s.speed;
      // Follow the direction of travel a little when sliding, so a drift shows the car's angle.
      const travel = speed > 3 ? Math.atan2(s.vx, s.vz) : p.yaw;
      const want = p.yaw + wrapAngle(travel - p.yaw) * f.lean * clamp((speed - 3) / 10, 0, 1);
      this.yaw = this.fresh ? want : this.yaw + wrapAngle(want - this.yaw) * (1 - Math.exp(-f.yawRate * dt));
      const dist = f.dist + Math.min(f.distMax, speed * f.distSpeed);
      const height = f.height + Math.min(f.heightMax, speed * f.heightSpeed);
      _eye.set(p.x - Math.sin(this.yaw) * dist, p.y + height, p.z - Math.cos(this.yaw) * dist);
      const g = ground(_eye.x, _eye.z, _eye.y).h + 0.7;
      if (_eye.y < g) _eye.y = g;
      if (this.fresh) this.pos.copy(_eye);
      else {
        this.pos.x = damp(this.pos.x, _eye.x, f.posRate, dt);
        this.pos.z = damp(this.pos.z, _eye.z, f.posRate, dt);
        this.pos.y = damp(this.pos.y, _eye.y, f.yRate, dt);
      }
      cam.position.copy(this.pos);
      _look.set(p.x + Math.sin(this.yaw) * f.ahead, p.y + f.lookY, p.z + Math.cos(this.yaw) * f.ahead);
      cam.up.set(0, 1, 0);
      cam.lookAt(_look);
      fov = f.fov + Math.min(f.fovMax, speed * f.fovSpeed);
      cam.near = 0.25;
    } else {
      const k = car.model.kit;
      const def = car.model.def;
      const parent = view === 'cockpit' ? car.model.bodyRoot : car.model.group;
      if (view === 'cockpit') {
        const c = car.cockpit.camera;
        _eye.set(c.x, c.y, c.z);
        fov = SEAT.lens;
        cam.near = 0.08;
      } else if (view === 'hood') {
        const z = def.glass.front[1] + 0.2;
        _eye.set(0, k.topY(z) + 0.26, z);
        fov = 66;
        cam.near = 0.15;
      } else {
        _eye.set(0, 0.5, k.zMax + 0.12);
        fov = 68;
        cam.near = 0.15;
      }
      _look.copy(_eye);
      _look.z += 10;
      _look.y -= view === 'cockpit' ? Math.tan(car.cockpit.camera.pitch) * 10 : 0.5;
      parent.updateWorldMatrix(true, false);
      parent.localToWorld(_eye);
      parent.localToWorld(_look);
      cam.position.copy(_eye);
      cam.up.set(0, 1, 0).applyQuaternion(parent.getWorldQuaternion(_q));
      cam.lookAt(_look);
      fov += Math.min(8, s.speed * 0.08);
    }
    // A turbo's burst stretches the view, and lets go of it as suddenly.
    if (s.blast) fov += 11;
    this.impact.step(dt);
    if (this.impact.trauma > 0) {
      const k = this.impact.shake();
      cam.translateX(k.x);
      cam.translateY(k.y);
      cam.rotateZ(k.roll);
    }
    this.fov = this.fresh ? fov : damp(this.fov, fov, s.blast ? 9 : 4, dt);
    cam.fov = this.fov;
    cam.updateProjectionMatrix();
    this.fresh = false;
  }

  /**
   * Moves the camera to a flight pose, saving the driving camera on first call; pass `null` to
   * restore the saved camera exactly as it was.
   * @param {{ pos: readonly [number, number, number], quat: readonly [number, number, number, number], fov: number, near?: number, far?: number } | null} pose
   */
  applyFlight(pose) {
    const cam = this.camera;
    if (!pose) {
      if (!this._saved) return;
      cam.position.copy(this._saved.pos);
      cam.quaternion.copy(this._saved.quat);
      cam.up.copy(this._saved.up);
      cam.fov = this._saved.fov;
      cam.near = this._saved.near;
      cam.far = this._saved.far;
      cam.updateProjectionMatrix();
      this.fov = this._saved.fov;
      this._saved = null;
      return;
    }
    if (!this._saved) {
      this._saved = {
        pos: cam.position.clone(),
        quat: cam.quaternion.clone(),
        up: cam.up.clone(),
        fov: cam.fov,
        near: cam.near,
        far: cam.far,
      };
    }
    cam.position.set(pose.pos[0], pose.pos[1], pose.pos[2]);
    cam.quaternion.set(pose.quat[0], pose.quat[1], pose.quat[2], pose.quat[3]);
    cam.fov = pose.fov;
    if (pose.near !== undefined) cam.near = pose.near;
    if (pose.far !== undefined) cam.far = pose.far;
    cam.updateProjectionMatrix();
  }
}

const _q = new THREE.Quaternion();
