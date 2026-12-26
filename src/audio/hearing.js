/**
 * How far a sound travels and whether something stands between it and the player. Pure:
 * damage-sounds.js, contact-sounds.js, weapon-sounds.js and audio.js all read the same curve.
 */

import { clamp } from '../core/mathx.js';

/** Speed of sound, m/s. */
export const SOUND_SPEED = 343;
/** Distance inside which a sound plays at full strength, m. */
export const HEAR_NEAR = 8;
/** Distance at which a sound dies out, m. */
export const HEAR_OUT = 700;
/** Falloff exponent past `HEAR_NEAR`: a car's blast is 13 dB down at 100 m against 10, a thud at 300. The last `FADE` meters take it to nothing. */
const FALLOFF = 0.75;
const FADE = 250;

/** Low-pass cutoff knots `[distance m, Hz]`, interpolated in log frequency. */
const TONE_KNOTS = /** @type {const} */ ([
  [0, 16000],
  [60, 6000],
  [200, 1600],
  [500, 500],
]);

/** Multiplier on gain and cutoff when blocked from sight, and fixed room send while hidden. */
export const HIDDEN = { gain: 0.45, tone: 0.3, room: 0.5 };
/** Room send near the listener and far away while in sight. */
export const ROOM = { near: 0.1, far: 0.6, farAt: 500 };

/** @param {number} d effective distance, m */
function toneAt(d) {
  if (d <= TONE_KNOTS[0][0]) return TONE_KNOTS[0][1];
  for (let i = 1; i < TONE_KNOTS.length; i++) {
    const [d0, f0] = TONE_KNOTS[i - 1];
    const [d1, f1] = TONE_KNOTS[i];
    if (d <= d1) return f0 * (f1 / f0) ** ((d - d0) / (d1 - d0));
  }
  return TONE_KNOTS[TONE_KNOTS.length - 1][1];
}

/**
 * Computes gain, low-pass cutoff (Hz), arrival delay (s) and room send (0 to 1) for a sound at
 * distance `d` meters. `seen` is false when a building, hill or deck sits between; `size` scales
 * how far the source carries (1 for a car).
 * @param {number} d meters from the listener
 * @param {boolean} [seen]
 * @param {number} [size]
 * @returns {{ gain: number, tone: number, late: number, room: number }}
 */
export function heardAt(d, seen = true, size = 1) {
  const dist = Math.max(0, Number.isFinite(d) ? d : HEAR_OUT);
  const scale = Math.max(0.1, size);
  const eff = dist / scale;
  let gain = (eff <= HEAR_NEAR ? 1 : (HEAR_NEAR / eff) ** FALLOFF) * clamp((HEAR_OUT - eff) / FADE, 0, 1);
  let tone = toneAt(eff);
  let room = ROOM.near + (ROOM.far - ROOM.near) * clamp((eff - HEAR_NEAR) / (ROOM.farAt - HEAR_NEAR), 0, 1);
  if (!seen) {
    gain *= HIDDEN.gain;
    tone *= HIDDEN.tone;
    room = HIDDEN.room;
  }
  return { gain, tone, late: dist / SOUND_SPEED, room };
}
