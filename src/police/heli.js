/**
 * The police helicopter. Pure: where it is, how it flies, where its searchlight falls and whether
 * the light is on the target. It parks on the helipad on the police headquarters' roof, spins up,
 * lifts off, follows a target from behind and above with some lead, keeps clear of the ground and
 * the tower tops (`Skyline`), banks and pitches with its acceleration, and flies back to land when
 * recalled. The light follows the target with a lag, so a hard turn can shake it, and it cannot see
 * through a deck: a car under a viaduct or an overpass is lost to it. heli-view.js draws it.
 *
 * Frame: the nose faces +z of the model, yaw 0 faces +Z (the same as the cars), forward is
 * (sin yaw, cos yaw) and left is (cos yaw, -sin yaw). Pitch is positive nose down, roll positive
 * left side up.
 */

import { floorOf, lotFrame, toWorld } from '../world/lots.js';
import { clearLine } from './sight.js';
import { ringSlot } from './gunship.js';
import { createHunterState, stepHunter } from './hunter.js';

/** Where the parts sit on the body, from tools/blender/heli.py. */
export const HELI_PARTS = { mast: [0, 2.95, 0.15], tail: [0.3, 2.05, -6.15], light: [0, 0.3, 2.1] };
/** Where the parts sit on the hunter model; matches HELI_PARTS until the hunter mesh lands. */
export const HUNTER_PARTS = { mast: [0, 3.22, 0.1], tail: [0, 2.16, -6.2], light: [0, 0.62, 3.75], racks: [[1.36, 0.7, 0.05], [-1.36, 0.7, 0.05]] };
/** The gunship's: two rotors on one mast, no tail rotor (tools/blender/heli_gunship.py). `tail` is its upper rotor's hub. */
export const GUNSHIP_PARTS = { mast: [0, 3.62, 0], tail: [0, 4.58, 0], light: [0, 0.52, 4.3], racks: [[1.5, 0.95, 0], [-1.5, 0.95, 0]], pods: [[2.62, 1.26, 1.25], [-2.62, 1.26, 1.25]] };
/** The helipad on the police headquarters' roof, in the HQ model's frame (tools/blender/police_hq.py). */
export const HELIPAD = { x: -26, y: 13.0, z: -24 };
/**
 * How it flies. Speeds in m/s (100 is 360 km/h), heights in meters over whatever is below,
 * times in seconds.
 */
export const HELI = {
  spinUp: 5, spinDown: 8, climb: 7, descend: 3.5, hover: 22,
  cruise: 55, clear: 28, maxSpeed: 100, minSpeed: 16, accel: 16, vAccel: 5, vMax: 10, yawRate: 1.6, gain: 0.55,
  lead: 1.2, behind: 32, side: 14, lookahead: 2.5,
  spotterWeaveW: 40, spotterWeaveL: 24, spotterWeaveT: 9,
  spotterSlowSpeed: 12, spotterOrbitR: 38, spotterOrbitV: 20,
  lightRange: 190, spotR: 7, spotFollow: 2.2,
  /** Hit by an EMP: turns a second on its own axis, how fast it sinks (m/s) and how low (m over what is below), and the seconds blind once it has caught itself. Shot down: how fast it falls at most, how far it drifts, and seconds until the next one comes. */
  spinRate: 5.5, spinSink: 6, spinLow: 15, spinAfter: 2, fallMax: 34, fallTurn: 9, away: 45,
  fuel: 115, fuelBreak: 15, refuelTime: 40, fuelEarly: 12, fuelSign: 6,
};
/** What each flying unit is called and worth when it goes down (yen). */
export const HELI_WORTH = /** @type {Record<string, [string, number]>} */ ({ spotter: ['SPOTTER', 15000], hunter: ['HUNTER', 25000], gunship: ['GUNSHIP', 40000], carrier: ['CARRIER', 50000] });
const SUBSTEP_HZ = 120;
const TAU = Math.PI * 2;

/**
 * The HUD's fuel warning for the helicopters of a pursuit (C7): `'leaving'` once any of them has
 * turned away to refuel within `HELI.fuelSign` s, `'low'` in the last `HELI.fuelEarly` s before one does, null
 * otherwise. A helicopter on its way home to refuel is the more urgent of the two.
 * @param {{ fuel: number, refueling: boolean, awayFor?: number }[]} helis
 * @returns {'low' | 'leaving' | null}
 */
export function fuelWarning(helis) {
  let low = false;
  for (const h of helis) {
    if (h.refueling) {
      if ((h.awayFor ?? 0) < HELI.fuelSign) return 'leaving';
    } else if (h.fuel < HELI.fuelBreak + HELI.fuelEarly) low = true;
  }
  return low ? 'low' : null;
}

/**
 * Where each helicopter of a pursuit holds station on the target, by slot: `behind` meters back along
 * its heading (negative is ahead), `side` meters to its right. The first sits behind as before, the
 * others ahead on the left and wide on the right, so three searchlights cover different streets.
 */
export const HELI_SLOTS = [
  { behind: HELI.behind, side: HELI.side },
  { behind: -45, side: -26 },
  { behind: 8, side: 48 },
];

/** @typedef {{ x: number, y: number, z: number, vx: number, vz: number, yaw?: number }} HeliTarget */
/** @typedef {'hunter' | 'spotter' | 'gunship'} HeliRole */
/**
 * What the helicopter needs from the world each step.
 * @typedef {{ target: HeliTarget | null, skyline: Skyline, groundAt: (x: number, z: number) => number, floorAt?: (x: number, z: number, y: number) => number,
 *   covered?: (x: number, z: number, y: number) => boolean,
 *   stations?: { x: number, y: number, z: number, yaw: number }[],
 *   solid?: (x: number, z: number, y: number) => boolean,
 *   weather?: number,
 *   heat?: number, hidden?: boolean,
 *   road?: import('./hunter.js').HunterRoad,
 *   mineLanes?: Map<string, import('./hunter.js').MineLaneEntry> }} HeliWorld
 */

/** The helipad on a police station in world space. @param {any} st */
export function helipadOf(st) {
  const f = lotFrame(st);
  const isHq = st.lot?.model === 'police_hq' || !st.lot;
  const pos = isHq ? HELIPAD : { x: 0, y: 7.5, z: -6 };
  const [x, z] = toWorld(f, pos.x, pos.z);
  return { x, y: floorOf(f, pos.x) + pos.y, z, yaw: f.yaw };
}

/**
 * The nearest landmark lot of `kind` to (x, z).
 * @param {number} x @param {number} z @param {import('../world/lots.js').LotPad[]} lots @param {string} [kind]
 */
export function nearestStation(x, z, lots, kind = 'police') {
  const matching = lots.filter((p) => p.lot?.kind === kind);
  let best = matching[0] || null;
  let bd = Infinity;
  for (const p of matching) {
    const d = Math.hypot(p.cx - x, p.cz - z);
    if (d < bd) {
      bd = d;
      best = p;
    }
  }
  return best;
}

/**
 * The highest thing in each 32 m cell, ground or roof, for the helicopter to clear. `at` reads the
 * cell and its eight neighbors, so a 13 m wide aircraft never clips a tower standing in the next one.
 */
export class Skyline {
  /**
   * @param {(x: number, z: number) => number} heightAt the ground
   * @param {{ x: number, z: number, y: number, w: number, d: number, h: number }[]} buildings
   * @param {number} half half the map's size @param {number} [cell]
   */
  constructor(heightAt, buildings, half, cell = 32) {
    this.cell = cell;
    this.half = half;
    this.n = Math.ceil((half * 2) / cell);
    const n = this.n;
    this.top = new Float32Array(n * n);
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const x0 = -half + i * cell;
        const z0 = -half + j * cell;
        let h = -Infinity;
        for (const [u, v] of [[0, 0], [1, 0], [0, 1], [1, 1], [0.5, 0.5]]) h = Math.max(h, heightAt(x0 + u * cell, z0 + v * cell));
        this.top[j * n + i] = h;
      }
    }
    for (const b of buildings) {
      const r = Math.hypot(b.w, b.d) / 2;
      const roof = b.y + b.h;
      for (let z = b.z - r; z <= b.z + r + cell; z += cell) {
        for (let x = b.x - r; x <= b.x + r + cell; x += cell) {
          const k = this.key(Math.min(x, b.x + r), Math.min(z, b.z + r));
          if (k >= 0 && this.top[k] < roof) this.top[k] = roof;
        }
      }
    }
  }

  /** @param {number} x @param {number} z */
  key(x, z) {
    const i = Math.floor((x + this.half) / this.cell);
    const j = Math.floor((z + this.half) / this.cell);
    if (i < 0 || j < 0 || i >= this.n || j >= this.n) return -1;
    return j * this.n + i;
  }

  /** The highest ground or roof within about a cell of (x, z). @param {number} x @param {number} z */
  at(x, z) {
    let h = -Infinity;
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const k = this.key(x + dx * this.cell, z + dz * this.cell);
        if (k >= 0) h = Math.max(h, this.top[k]);
      }
    }
    return h === -Infinity ? 0 : h;
  }
}

/** @param {number} a */
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
/** @param {number} v @param {number} lo @param {number} hi */
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/**
 * @typedef {'parked' | 'spinup' | 'takeoff' | 'chase' | 'return' | 'landing' | 'spindown' | 'spin' | 'fall'} HeliState
 */
export class Heli {
  /**
   * @param {{ x: number, y: number, z: number, yaw: number }} pad
   * @param {{ slot?: number, sky?: boolean, fuel?: number, role?: HeliRole, rand?: (() => number) | null }} [opts] `slot` picks where it holds station
   *   (`HELI_SLOTS`); a `sky` helicopter has no helipad: `pad` is a point in the sky it flies in from
   *   and back to, and it is put away there instead of landing.
   */
  constructor(pad, { slot = 0, sky = false, fuel = HELI.fuel, role = 'spotter', rand = null } = {}) {
    this.pad = pad;
    this.basePad = pad;
    this.slot = slot;
    this.sky = sky;
    /** @type {HeliRole} */
    this.role = role;
    this.hunter = role === 'spotter' ? null : createHunterState(slot, rand, role === 'gunship');
    /** Whether it is its turn to attack, since when it waits, and its attacks when the turn came (`shareAttack`). */
    this.turn = true;
    this.turnAt = -1;
    this.turnFrom = 0;
    /** Its place in the queue of those that attack, the nearest to the player first. @type {number | null} */
    this.place = null;
    /** One of the many of high heat: it waits in the ring and has no station to go to. */
    this.ring = slot >= HELI_SLOTS.length ? ringSlot(slot) : null;
    this.fuel = fuel;
    this.refuelTimer = 0;
    this.refueling = false;
    /** Seconds since it turned away to refuel. */
    this.awayFor = 0;
    this.x = pad.x;
    this.y = pad.y;
    this.z = pad.z;
    this.yaw = pad.yaw;
    this.vx = 0;
    this.vy = 0;
    this.vz = 0;
    this.pitch = 0;
    this.roll = 0;
    /** Rotor speed, 0 stopped to 1 flying. */
    this.rotor = 0;
    this.rotorAngle = 0;
    this.tailAngle = 0;
    /** @type {HeliState} */
    this.state = 'parked';
    /** Where the searchlight falls, and whether it is on the target. */
    this.spot = { x: pad.x, y: pad.y, z: pad.z, on: false, sees: false, r: HELI.spotR };
    /** Seconds since the light was last on the target. */
    this.lost = 0;
    /** Seconds left out of control, and which way it turns. */
    this.spinLeft = 0;
    this.spinWay = slot % 2 ? 1 : -1;
    /** Seconds left while blinded by an EMP. */
    this.blindTime = 0;
    this.time = 0;
  }

  get airborne() {
    return this.state === 'spin' || this.state === 'fall' || this.state === 'takeoff' || this.state === 'chase' || this.state === 'return' || this.state === 'landing';
  }

  /**
   * An EMP hits it: it loses control for `time` s. One that is hit again meanwhile, or hit by one strong enough to `kill`, goes down. True when it does.
   * @param {number} time @param {boolean} [kill]
   */
  hit(time, kill = false) {
    if (!this.airborne || this.state === 'fall') return false;
    const down = kill || this.state === 'spin';
    this.state = down ? 'fall' : 'spin';
    this.spinLeft = time;
    this.blindTime = Math.max(this.blindTime, time + HELI.spinAfter);
    this.turn = false;
    this.place = null;
    if (this.hunter) {
      this.hunter.phase = 'stalk';
      this.hunter.aim = 0;
      this.hunter.phaseTime = 0;
    }
    return down;
  }

  /** Out of control: round its own axis, on along its way, and down. @param {number} dt @param {HeliWorld} w @param {{ type: string, [k: string]: any }[]} events */
  tumble(dt, w, events) {
    const falls = this.state === 'fall';
    const under = Math.max(w.floorAt ? w.floorAt(this.x, this.z, this.y) : w.groundAt(this.x, this.z), -1);
    const roof = w.solid?.(this.x, this.z, this.y - 1.5) ? this.y : under;
    const drag = Math.exp(-dt * (falls ? 0.35 : 0.7));
    this.vx *= drag;
    this.vz *= drag;
    const turn = (falls ? HELI.fallTurn : HELI.spinRate) * this.spinWay;
    // It corkscrews: the way it leans goes round with it.
    this.vx += Math.sin(this.yaw) * (falls ? 9 : 5) * dt;
    this.vz += Math.cos(this.yaw) * (falls ? 9 : 5) * dt;
    const low = w.skyline.at(this.x, this.z) + HELI.spinLow;
    const want = falls ? -HELI.fallMax : this.y > low ? -HELI.spinSink : clamp((low - this.y) * 1.5, 0, 6);
    this.vy += clamp(want - this.vy, -(falls ? 11 : 9) * dt, 14 * dt);
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    this.z += this.vz * dt;
    this.yaw = wrap(this.yaw + turn * dt);
    const k = Math.min(1, dt * 2);
    this.pitch += ((falls ? 0.62 : 0.28) - this.pitch) * k;
    this.roll += (this.spinWay * (falls ? 0.5 : 0.3) - this.roll) * k;
    if (falls) {
      if (this.y > roof + 1.2) return;
      events.push({ type: 'heliCrash', x: this.x, y: roof, z: this.z, vx: this.vx, vz: this.vz });
      this.state = 'parked';
      this.vx = this.vy = this.vz = this.pitch = this.roll = 0;
      this.rotor = 0;
      this.spinLeft = 0;
      // The next one is fetched.
      this.pad = this.basePad;
      [this.x, this.y, this.z, this.yaw] = [this.pad.x, this.pad.y, this.pad.z, this.pad.yaw];
      this.refueling = true;
      this.awayFor = HELI.fuelSign;
      this.refuelTimer = HELI.refuelTime - HELI.away;
      return;
    }
    this.spinLeft -= dt;
    if (this.spinLeft <= 0) this.state = w.target && !this.refueling ? 'chase' : 'return';
  }

  /** What it can fly for (s). Those of the ring have less by turns, or they would all leave at once. */
  get tank() {
    return HELI.fuel - (this.ring ? (this.slot * 7) % 45 : 0);
  }

  /** Puts one of the ring in the dark round somebody, to come in from there. @param {{ x: number, y: number, z: number }} t @param {(x: number, z: number) => number} groundAt */
  comeRound(t, groundAt) {
    const a = this.slot * 2.4 + this.time;
    const [x, z] = [t.x + Math.sin(a) * 650, t.z + Math.cos(a) * 650];
    this.pad = this.basePad = { x, y: Math.max(groundAt(x, z), t.y) + 90, z, yaw: a + Math.PI };
    this.turn = false;
  }

  /** Readable hunter phase for the view, HUD and tests; null for a spotter. */
  get phase() {
    return this.hunter ? this.hunter.phase : null;
  }

  /** Scrambles: spins up on the pad, or turns round if it was flying home. */
  launch() {
    if (this.refueling) return;
    if (this.state === 'parked') this.fuel = this.tank;
    if (this.sky && this.state === 'parked') {
      this.x = this.pad.x;
      this.y = this.pad.y;
      this.z = this.pad.z;
      this.rotor = 1;
      this.state = 'chase';
      return;
    }
    if (this.state === 'parked' || this.state === 'spindown') this.state = 'spinup';
    else if (this.state === 'return' || this.state === 'landing') this.state = 'chase';
  }

  /** Sends it home to land. */
  recall() {
    if (this.refueling) return;
    if (this.sky) this.pad = this.basePad;
    if (this.state === 'spinup') this.state = 'spindown';
    else if (this.state === 'takeoff' || this.state === 'chase') this.state = 'return';
  }

  /** @param {number} dt @param {HeliWorld} w */
  update(dt, w) {
    /** @type {{ type: string, [k: string]: any }[]} */
    const events = [];
    if (!(dt > 0)) {
      this.light(0, w);
      return events;
    }
    const n = Math.max(1, Math.ceil(dt * SUBSTEP_HZ - 1e-9));
    const h = dt / n;
    for (let i = 0; i < n; i++) this.stepSub(h, w, events);
    return events;
  }

  /**
   * @param {number} dt
   * @param {HeliWorld} w
   * @param {{ type: string, [k: string]: any }[]} events
   */
  stepSub(dt, w, events) {
    this.time += dt;
    if (this.refueling) this.awayFor += dt;
    if (this.blindTime > 0) this.blindTime = Math.max(0, this.blindTime - dt);
    if (this.state === 'chase') {
      this.fuel = Math.max(0, this.fuel - dt);
      if (this.fuel <= HELI.fuelBreak && !this.refueling) {
        this.refueling = true;
        this.awayFor = 0;
        this.state = 'return';
        if (!this.ring) events.push({ type: 'heliLeaving' });
        if (this.ring) this.pad = this.basePad;
        else if (w.stations && w.stations.length) {
          let best = w.stations[0];
          let bd = Math.hypot(best.x - this.x, best.z - this.z);
          for (let i = 1; i < w.stations.length; i++) {
            const st = w.stations[i];
            const d = Math.hypot(st.x - this.x, st.z - this.z);
            if (d < bd) {
              bd = d;
              best = st;
            }
          }
          this.pad = best;
        }
      }
    }
    if (this.state === 'parked') {
      if (this.refueling) {
        this.refuelTimer += dt;
        if (this.refuelTimer >= HELI.refuelTime) {
          this.fuel = HELI.fuel;
          this.refueling = false;
          this.refuelTimer = 0;
          this.pad = this.basePad;
          if (this.ring && w.target) this.comeRound(w.target, w.groundAt);
          if (this.sky) {
            this.x = this.basePad.x;
            this.y = this.basePad.y;
            this.z = this.basePad.z;
          }
          if (w.target) {
            this.launch();
            if (!this.ring) events.push({ type: 'heliBack' });
          }
        }
      } else {
        this.fuel = HELI.fuel;
      }
    }
    const P = this.pad;
    switch (this.state) {
      case 'spin':
      case 'fall':
        this.tumble(dt, w, events);
        break;
      case 'parked':
        this.rotor = Math.max(0, this.rotor - dt / HELI.spinDown);
        break;
      case 'spinup':
        this.rotor = Math.min(1, this.rotor + dt / HELI.spinUp);
        if (this.rotor >= 1) this.state = 'takeoff';
        break;
      case 'takeoff':
        this.fly(dt, w, this.x, P.y + HELI.hover + 4, this.z, null);
        if (this.y > P.y + HELI.hover) {
          this.state = w.target ? 'chase' : 'return';
          if (this.state === 'chase' && Math.hypot(this.vx, this.vz) < HELI.minSpeed) {
            this.vx = Math.sin(this.yaw) * HELI.minSpeed;
            this.vz = Math.cos(this.yaw) * HELI.minSpeed;
          }
        }
        break;
      case 'chase': {
        const t = w.target;
        if (!t) {
          this.state = 'return';
          break;
        }
        if (this.hunter && this.turn) {
          stepHunter(
            this,
            dt,
            w,
            this.hunter,
            events,
            (sdt, sw, gx, gy, gz, face, opts) => this.fly(sdt, sw, gx, gy, gz, face, opts),
            HELI.clear,
            HELI.maxSpeed,
          );
          break;
        }
        const sp = Math.hypot(t.vx, t.vz);
        if (sp < HELI.spotterSlowSpeed) {
          const rx = this.x - t.x;
          const rz = this.z - t.z;
          const r = Math.hypot(rx, rz) || 1;
          const ux = rx / r;
          const uz = rz / r;
          const dir = this.slot % 2 ? -1 : 1;
          const tx = -uz * dir;
          const tz = ux * dir;
          const vr = clamp((HELI.spotterOrbitR - r) * 0.9, -18, 18);
          const gy = w.groundAt(this.x, this.z) + HELI.cruise;
          if (r > HELI.spotterOrbitR + 25) {
            this.fly(dt, w, t.x + ux * HELI.spotterOrbitR, gy, t.z + uz * HELI.spotterOrbitR, t, { minSpeed: HELI.minSpeed });
          } else {
            this.fly(dt, w, this.x + tx * 20, gy, this.z + tz * 20, t, {
              vx: tx * HELI.spotterOrbitV + ux * vr + t.vx,
              vz: tz * HELI.spotterOrbitV + uz * vr + t.vz,
              minSpeed: HELI.minSpeed,
            });
          }
          break;
        }
        const dx = sp > 3 ? t.vx / sp : Math.sin(this.yaw);
        const dz = sp > 3 ? t.vz / sp : Math.cos(this.yaw);
        const st = this.ring ?? HELI_SLOTS[this.slot] ?? HELI_SLOTS[0];
        const theta = (TAU * this.time) / HELI.spotterWeaveT + this.slot * 2.1;
        const weaveAcross = (HELI.spotterWeaveW * 0.5) * Math.sin(theta);
        const weaveAlong = (HELI.spotterWeaveL * 0.5) * Math.sin(theta * 2);
        const gx = t.x + t.vx * HELI.lead - dx * (st.behind - weaveAlong) + dz * (st.side + weaveAcross);
        const gz = t.z + t.vz * HELI.lead - dz * (st.behind - weaveAlong) - dx * (st.side + weaveAcross);
        this.fly(dt, w, gx, w.groundAt(gx, gz) + (this.ring?.high ?? HELI.cruise), gz, t, {
          vx: t.vx + (gx - this.x) * HELI.gain,
          vz: t.vz + (gz - this.z) * HELI.gain,
          minSpeed: HELI.minSpeed,
        });
        break;
      }
      case 'return': {
        if (this.sky && (!this.refueling || this.ring)) {
          this.fly(dt, w, P.x, P.y, P.z, null);
          if (Math.hypot(this.x - P.x, this.z - P.z) < 40) {
            this.state = 'parked';
            if (!this.refueling) this.fuel = HELI.fuel;
            this.rotor = 0;
            this.vx = this.vy = this.vz = 0;
          }
          break;
        }
        this.fly(dt, w, P.x, P.y + HELI.hover, P.z, null);
        if (Math.hypot(this.x - P.x, this.z - P.z) < 5 && Math.hypot(this.vx, this.vz) < 2.5) this.state = 'landing';
        break;
      }
      case 'landing': {
        const left = this.y - P.y;
        const down = Math.min(HELI.descend, left * 0.7 + 0.4);
        this.x += (P.x - this.x) * Math.min(1, dt * 2);
        this.z += (P.z - this.z) * Math.min(1, dt * 2);
        this.vx = 0;
        this.vz = 0;
        this.vy = -down;
        this.y = Math.max(P.y, this.y - down * dt);
        this.yaw += clamp(wrap(P.yaw - this.yaw), -HELI.yawRate * 0.5 * dt, HELI.yawRate * 0.5 * dt);
        this.pitch *= 1 - Math.min(1, dt * 2);
        this.roll *= 1 - Math.min(1, dt * 2);
        if (this.y <= P.y + 0.01) {
          this.y = P.y;
          this.vy = 0;
          this.state = 'spindown';
        }
        break;
      }
      case 'spindown':
        this.rotor = Math.max(0, this.rotor - dt / HELI.spinDown);
        if (this.rotor <= 0) {
          this.state = 'parked';
          if (!this.refueling) this.fuel = HELI.fuel;
        }
        break;
    }
    this.rotorAngle = (this.rotorAngle + this.rotor * dt * Math.PI * 2 * 5.5) % (Math.PI * 2);
    this.tailAngle = (this.tailAngle + this.rotor * dt * Math.PI * 2 * 23) % (Math.PI * 2);
    this.light(dt, w);
  }

  /**
   * Flies toward (gx, gy, gz): a velocity toward it, eased in by the acceleration limits, never
   * lower than the clearance over the skyline here and a little ahead (unless `useLowFloor` lets
   * the hunter fly a clear road corridor). Faces the way it flies when moving, or `face` when hovering.
   * @param {number} dt @param {HeliWorld} w @param {number} gx @param {number} gy @param {number} gz
   * @param {HeliTarget | null} face
   * @param {{
   *   vx?: number, vz?: number, maxSpeed?: number, minSpeed?: number,
   *   vClimb?: number, vDescend?: number, vAccel?: number,
   *   yawRateMax?: number, pitchMax?: number, rollMax?: number,
   *   pitchGain?: number, rollGain?: number, pitchBias?: number,
   *   useLowFloor?: boolean,
   * }} [opts]
   */
  fly(dt, w, gx, gy, gz, face, opts = {}) {
    const aheadX = this.x + this.vx * HELI.lookahead;
    const aheadZ = this.z + this.vz * HELI.lookahead;
    const skyHere = w.skyline.at(this.x, this.z);
    const floor = Math.max(skyHere, w.skyline.at(aheadX, aheadZ), w.skyline.at(gx, gz)) + HELI.clear;
    const ty = opts.useLowFloor ? Math.max(gy, w.groundAt(this.x, this.z) + 4) : Math.max(gy, floor);
    const maxSpeed = opts.maxSpeed ?? HELI.maxSpeed;
    const minSpeed = opts.minSpeed ?? 0;
    let wx = opts.vx !== undefined ? opts.vx : (gx - this.x) * HELI.gain;
    let wz = opts.vz !== undefined ? opts.vz : (gz - this.z) * HELI.gain;
    const ws = Math.hypot(wx, wz);
    if (ws > maxSpeed) {
      wx *= maxSpeed / ws;
      wz *= maxSpeed / ws;
    } else if (minSpeed > 0 && ws < minSpeed) {
      const fx = ws > 1e-4 ? wx / ws : Math.sin(this.yaw);
      const fz = ws > 1e-4 ? wz / ws : Math.cos(this.yaw);
      wx = fx * minSpeed;
      wz = fz * minSpeed;
    }
    const vClimb = opts.vClimb ?? HELI.vMax;
    const vDescend = opts.vDescend ?? HELI.vMax;
    const vAccel = opts.vAccel ?? HELI.vAccel;
    const wy = clamp((ty - this.y) * 1.2, -vDescend, vClimb);
    let ax = (wx - this.vx) / Math.max(dt, 1e-3);
    let az = (wz - this.vz) / Math.max(dt, 1e-3);
    const a = Math.hypot(ax, az);
    if (a > HELI.accel) {
      ax *= HELI.accel / a;
      az *= HELI.accel / a;
    }
    const ay = clamp((wy - this.vy) / Math.max(dt, 1e-3), -vAccel, vAccel);
    this.vx += ax * dt;
    this.vz += az * dt;
    this.vy += ay * dt;
    if (minSpeed > 0) {
      const sp = Math.hypot(this.vx, this.vz);
      if (sp < minSpeed) {
        const fx = sp > 1e-4 ? this.vx / sp : Math.sin(this.yaw);
        const fz = sp > 1e-4 ? this.vz / sp : Math.cos(this.yaw);
        this.vx = fx * minSpeed;
        this.vz = fz * minSpeed;
      }
    }
    this.x += this.vx * dt;
    this.z += this.vz * dt;
    this.y += this.vy * dt;
    const groundHere = w.groundAt(this.x, this.z);
    if (opts.useLowFloor) {
      const lowHard = groundHere + 4;
      if (this.y < lowHard) {
        this.y = lowHard;
        this.vy = Math.max(this.vy, 0);
      }
      const hitNow = (w.solid && w.solid(this.x, this.z, this.y)) || (w.covered && w.covered(this.x, this.z, this.y));
      if (hitNow) {
        const skyHard = w.skyline.at(this.x, this.z) + HELI.clear * 0.5;
        if (this.y < skyHard) {
          this.y = skyHard;
          this.vy = Math.max(this.vy, 0);
        }
      }
    } else {
      const blockedNow = w.solid
        ? (w.solid(this.x, this.z, this.y) || (w.covered && w.covered(this.x, this.z, this.y)))
        : this.y < w.skyline.at(this.x, this.z) + HELI.clear * 0.5;
      const skyHard = Math.max(groundHere + 4, this.hunter && !blockedNow ? groundHere + 4 : w.skyline.at(this.x, this.z) + HELI.clear * 0.5);
      if (this.y < skyHard) {
        this.y = skyHard;
        this.vy = Math.max(this.vy, 0);
      }
    }
    const speed = Math.hypot(this.vx, this.vz);
    const want = speed > 10 ? Math.atan2(this.vx, this.vz) : face ? Math.atan2(face.x - this.x, face.z - this.z) : this.yaw;
    const yawRate = opts.yawRateMax ?? HELI.yawRate;
    this.yaw = wrap(this.yaw + clamp(wrap(want - this.yaw), -yawRate * dt, yawRate * dt));
    const fx = Math.sin(this.yaw);
    const fz = Math.cos(this.yaw);
    const along = ax * fx + az * fz;
    const across = ax * fz - az * fx;
    const fwd = this.vx * fx + this.vz * fz;
    const pitchMax = opts.pitchMax ?? 0.35;
    const pitchMin = opts.pitchMax !== undefined ? -opts.pitchMax : -0.3;
    const rollMax = opts.rollMax ?? 0.5;
    const pitch = clamp(along * (opts.pitchGain ?? 0.03) + fwd * 0.0035 + (opts.pitchBias ?? 0), pitchMin, pitchMax);
    const roll = clamp(-across * (opts.rollGain ?? 0.045), -rollMax, rollMax);
    const k = Math.min(1, dt * 2.5);
    this.pitch += (pitch - this.pitch) * k;
    this.roll += (roll - this.roll) * k;
  }

  /** The searchlight: on while flying high enough, chasing the target with a lag. @param {number} dt @param {HeliWorld} w */
  light(dt, w) {
    const sp = this.spot;
    const t = w.target;
    const high = this.airborne && this.y - w.groundAt(this.x, this.z) > 8;
    sp.on = high;
    if (!high) {
      sp.sees = false;
      this.lost += dt;
      return;
    }
    let tx;
    let tz;
    if (t && this.state === 'chase') {
      tx = t.x + t.vx * 0.25;
      tz = t.z + t.vz * 0.25;
    } else {
      tx = this.x + Math.sin(this.yaw) * 30;
      tz = this.z + Math.cos(this.yaw) * 30;
    }
    const k = 1 - Math.exp(-HELI.spotFollow * dt);
    sp.x += (tx - sp.x) * k;
    sp.z += (tz - sp.z) * k;
    sp.y = t && this.state === 'chase' && Math.hypot(sp.x - t.x, sp.z - t.z) < sp.r * 2 ? t.y : w.groundAt(sp.x, sp.z);
    const range = Math.hypot(sp.x - this.x, sp.y - this.y, sp.z - this.z);
    const clear = !!t && (!w.solid || (clearLine(sp, t, w.solid) && clearLine({ x: this.x, y: this.y, z: this.z }, t, w.solid)));
    const weather = clamp(w.weather ?? 0, 0, 1);
    const lightRange = HELI.lightRange * (1 - 0.3 * weather);
    sp.sees = this.blindTime <= 0 && !!t && this.state === 'chase' && range < lightRange && Math.hypot(sp.x - t.x, sp.z - t.z) < sp.r * 1.2 && !(w.covered && w.covered(t.x, t.z, t.y)) && clear;
    this.lost = sp.sees ? 0 : this.lost + dt;
  }
}
