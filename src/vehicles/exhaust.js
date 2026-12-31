/**
 * What comes out of the tailpipes, as numbers. Pure, no three.js. `physics.js` calls
 * `stepExhaust` once per tick; `exhaust-fx.js` draws flames, sparks and smoke from the
 * result and `audio.js` turns `pops` into exhaust pops.
 *
 *  - flame 0 to 1: a flame at the tips. Bursts on a shift at high revs, flickers on a
 *    lift-off pop, crackles on the limiter and while over-revving.
 *  - sparks 0 to 1: a steady stream of sparks while over-revving, a short one on a shift.
 *  - smoke 0 to 1: a puff at a money shift, thin smoke from a badly damaged engine.
 *  - steam 0 to 1: what rises over the engine of a badly hurt car (`ailing`); coughs: counter, +1 for every puff of oil and steam
 *    its pipes throw out; `cough` is the size of the last one.
 *  - heat 0 to 1: how hot the pipes are.
 *  - pops: counter, +1 for every bang; `level` is the size of the last one.
 *  - n2o 0 to 1: the long blue flame while nitrous flows (`nitrous.js`); it lights in a tenth
 *    of a second and dies in a quarter.
 *  - turbo 0 to 1: the long hot flame of a turbo's burst, there at once and gone at once; sick 0 to 1: how much black smoke a broken one
 *    coughs up while it winds up (`stepEngineWeapons` in drive.js says so on the state, `blast` and `sick`).
 *  - gusts: counter, +1 for every great black cloud it throws out at once; `gust` is the size of the last one.
 */

import { clamp, lerp } from '../core/mathx.js';
import { ailing, leaking } from './strain.js';
import { TEMP_MIN } from './thermal.js';

/** @typedef {import('./specs.js').CarSpec} CarSpec */
/** @typedef {ReturnType<typeof createFx>} Fx */

/** Rpm, as a fraction of the redline, above which a shift throws a flame. */
const SHIFT_FLAME_RPM = 0.85;
const BURST_TIME = 0.16;
const PUFF_TIME = 1.8;

export function createFx() {
  return {
    flame: 0, sparks: 0, smoke: 0, pops: 0, level: 0, n2o: 0, turbo: 0, sick: 0, gusts: 0, gust: 0,
    steam: 0, coughs: 0, cough: 0, choke: 0,
    burst: 0, puff: 0, heat: 0, queue: 0, gap: 0, crackle: 0, peak: 0, shifts: 0, blows: 0, seed: 1,
  };
}

/** @param {Fx} fx */
function rand(fx) {
  fx.seed = (Math.imul(fx.seed, 1664525) + 1013904223) >>> 0;
  return fx.seed / 4294967296;
}

/** One bang and its flame. @param {Fx} fx @param {number} level */
function pop(fx, level) {
  fx.pops++;
  fx.level = level;
  fx.flame = Math.max(fx.flame, 0.35 + 0.65 * level);
}

/**
 * @param {ReturnType<typeof import('./physics.js').createVehicleState>} s
 * @param {CarSpec} spec @param {number} dt
 */
export function stepExhaust(s, spec, dt) {
  const fx = s.fx;
  const red = spec.engine.redline;
  const frac = s.rpm / red;
  const on = s.engineOn;

  if (s.shiftCount !== fx.shifts) {
    fx.shifts = s.shiftCount;
    if (on && s.shiftTo > s.shiftFrom && s.shiftRpm > red * SHIFT_FLAME_RPM) {
      fx.burst = BURST_TIME;
      pop(fx, 1);
    }
  }

  fx.peak = Math.max(s.throttle, fx.peak - dt * 2);
  if (on && s.throttle < 0.1 && fx.peak > 0.6 && frac > 0.55) {
    fx.queue = 2 + Math.floor(rand(fx) * 3);
    fx.gap = 0;
    fx.peak = 0;
  }
  if (fx.queue > 0) {
    fx.gap -= dt;
    if (fx.gap <= 0) {
      pop(fx, 0.35 + 0.4 * rand(fx));
      fx.queue--;
      fx.gap = 0.06 + 0.07 * rand(fx);
    }
  }

  const over = on ? s.overrev : 0;
  const limiting = on && s.limiter > 0 && s.throttle > 0.5 && frac > 0.9;
  if (over > 0 || limiting) {
    fx.crackle -= dt;
    if (fx.crackle <= 0) {
      pop(fx, clamp(0.3 + 0.7 * over + 0.2 * rand(fx), 0, 1));
      fx.crackle = lerp(0.14, 0.045, over) + 0.04 * rand(fx);
    }
  }

  fx.n2o = s.n2oOn ? Math.min(1, fx.n2o + dt * 10) : Math.max(0, fx.n2o - dt * 4);
  fx.turbo = s.blast ? Math.min(1, fx.turbo + dt * 14) : Math.max(0, fx.turbo - dt * 12);
  fx.sick = s.sick || Math.max(0, fx.sick - dt * 2);
  fx.burst = Math.max(0, fx.burst - dt);
  fx.flame = Math.max(0, fx.flame - dt * 9);
  if (fx.burst > 0) fx.flame = Math.max(fx.flame, 0.7 + 0.3 * rand(fx));
  fx.sparks = over > 0 ? 0.35 + 0.65 * over : fx.burst > 0 ? 0.6 : 0;

  if (s.blowCount !== fx.blows) {
    fx.blows = s.blowCount;
    fx.puff = PUFF_TIME;
  }
  fx.puff = Math.max(0, fx.puff - dt);
  const steady = Math.max(s.damage > 0.4 ? 0.35 * s.damage : 0, 0.95 * leaking(s));
  fx.smoke = on && !s.totaled ? Math.max(steady, Math.min(1, fx.puff / 0.8)) : 0;
  const ill = s.totaled ? 0 : ailing(s);
  // Switched off it steams until the water has cooled.
  const steam = on ? ill : ill * clamp((s.temp - TEMP_MIN) / 10, 0, 1);
  fx.steam += clamp(steam - fx.steam, -dt, dt);
  if (on && ill > 0) {
    fx.choke -= dt;
    if (fx.choke <= 0) {
      fx.coughs++;
      fx.cough = ill;
      fx.choke = (0.5 + 1.1 * rand(fx)) / (0.5 + ill);
    }
  }
  fx.heat = on ? clamp((s.exh - 620) / 260, 0, 1) : Math.max(0, fx.heat - dt * 0.3);
}
