/**
 * The pass-by whoosh: the sound of a car going past you, as strong as the speed between you.
 * Pure, no Web Audio and no three.js, so a test can step it and a Node script can render the
 * same voice offline to a WAV.
 *
 * `PassBy` is the tracker: it watches every nearby agent's relative position and velocity and
 * emits one event shortly before the closest approach (`passLead`), so that the sound is loudest as the car is
 * level with the player and not after it. A car going past never whooshes twice
 * for the same pass and a car matching your speed beside you never whooshes at all.
 *
 * The voice itself is `whoosh` in contact-samples.js. `passbyGain`
 * is the loudness curve both the game and the tests read, so a pass that should be violent and
 * one that should be nearly nothing are decided in one place.
 */

import { clamp } from '../core/mathx.js';
import { passLead } from './contact-samples.js';

/** @typedef {{ speed: number, dist: number, side: number, heavy: boolean, kind: string, in: number }} PassByEvent `dist` is how close it will come, `in` the seconds until then */
/** @typedef {{ x: number, y: number, z: number, vx: number, vz: number, yaw: number }} PlayerState */
/** @typedef {{ id: number, x: number, y: number, z: number, vx: number, vz: number, kind: { id: string, mass: number } }} TrackedAgent */

/** How close a car has to be, in meters, before it is tracked at all. */
const RANGE = 80;
/** The miss distance that still counts as a pass, in meters. */
const MISS = 14;
/** The relative speed a pass has to make to be worth hearing, m/s. A creep under this is nothing. */
const MIN_SPEED = 4;
/** A car over this mass is heavy enough to get the low rumble (trucks, buses, tankers, semis). */
const HEAVY_MASS = 4000;

/**
 * Loudness of a pass, 0 to about 1.6. Strong at 30 m/s and up, falling with the miss distance
 * so a car that goes past 14 m away is nearly nothing. Heavy vehicles get a little more body.
 * @param {number} speed relative speed in m/s @param {number} dist miss distance in meters
 * @param {boolean} [heavy]
 */
export function passbyGain(speed, dist, heavy = false) {
  const bySpeed = Math.pow(clamp((speed - MIN_SPEED) / (30 - MIN_SPEED), 0, 1), 1.1) * 1.6;
  const byDist = 0.12 + 0.88 * Math.pow(clamp(1 - (dist - 1.5) / (MISS - 1.5), 0, 1), 1.4);
  return bySpeed * byDist * (heavy ? 1.2 : 1);
}

export class PassBy {
  constructor() {
    /** Which cars have had their whoosh. @type {Map<number, { fired: boolean }>} */
    this.tracked = new Map();
  }

  /**
   * Steps every nearby agent and returns the passes about to happen, once each: from how the two move now follow the moment and the
   * distance of the closest approach. A car that is already opening has gone by.
   * @param {PlayerState} player @param {TrackedAgent[]} agents @returns {PassByEvent[]}
   */
  update(player, agents) {
    const events = [];
    const seen = new Set();
    const px = player.x;
    const pz = player.z;
    const pvx = player.vx || 0;
    const pvz = player.vz || 0;
    // The player's own frame: -1 is its left, 1 its right.
    const fx = Math.sin(player.yaw);
    const fz = Math.cos(player.yaw);
    const lx = fz;
    const lz = -fx;
    for (const a of agents) {
      if (Math.abs(a.y - player.y) > 6) continue;
      const rx = a.x - px;
      const rz = a.z - pz;
      const dist = Math.hypot(rx, rz);
      if (dist > RANGE) {
        this.tracked.delete(a.id);
        continue;
      }
      seen.add(a.id);
      const rvx = a.vx - pvx;
      const rvz = a.vz - pvz;
      const relSpeed = Math.hypot(rvx, rvz);
      const dot = rx * rvx + rz * rvz;
      let prev = this.tracked.get(a.id);
      if (!prev) this.tracked.set(a.id, (prev = { fired: false }));
      if (prev.fired || dot >= 0 || relSpeed < MIN_SPEED) continue;
      const wait = -dot / relSpeed ** 2;
      const miss = Math.sqrt(Math.max(0, dist * dist - (dot / relSpeed) ** 2));
      if (wait > passLead(relSpeed) || miss > MISS) continue;
      prev.fired = true;
      const heavy = a.kind.mass > HEAVY_MASS;
      // Which side of the player the car is on, in the player's own frame.
      const lateral = rx * lx + rz * lz;
      events.push({ speed: relSpeed, dist: miss, side: lateral > 0 ? -1 : 1, heavy, kind: a.kind.id, in: wait });
    }
    for (const id of [...this.tracked.keys()]) if (!seen.has(id)) this.tracked.delete(id);
    return events;
  }
}