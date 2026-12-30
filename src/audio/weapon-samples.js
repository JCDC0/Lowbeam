/**
 * Weapons, cases and items written sample by sample as noise and narrow resonances, matching the
 * style of turbo-samples.js. Pure: Node tests and renders them (`tools/render-weapons.mjs`),
 * weapon-sounds.js builds them during idle time after unlock and plays them through the turbo room.
 *
 * Each maker is a generator yielding how many samples are done, so the browser can advance a few
 * milliseconds at a time without stalling a frame.
 */

import { clamp, lerp } from '../core/mathx.js';
import { makeRng } from '../core/rng.js';
import { SvFilter, TURBO_PEAK, carBlast3Steps, dbToPeak, decay, pole, tankBlastSteps, wanderer } from './damage-samples.js';

export { TURBO_PEAK, dbToPeak };

/** Control-rate step and samples per generator yield. */
const STEP = 32;
const SLICE = STEP * 64;

/** Case card and plate parameters by rarity (0 street .. 4 blackline). */
export const CARD_FREQ = /** @type {const} */ ([2300, 2050, 1800, 1550, 1300]);
export const STOP_FREQ = /** @type {const} */ ([520, 440, 370, 310, 260]);
export const STOP_DECAY_MS = /** @type {const} */ ([250, 420, 650, 1000, 1700]);
export const STOP_DB = /** @type {const} */ ([-12, -10.25, -8.5, -6.75, -5]);
/** Case ladder rung and lock parameters by rarity (0 street .. 4 blackline). */
export const RUNG_FREQ = /** @type {const} */ ([330, 415, 520, 660, 880]);
export const RUNG_DB = /** @type {const} */ ([-17, -15, -13, -11, -9]);
export const LOCK_DECAY_MS = /** @type {const} */ ([300, 500, 750, 1050, 1400]);
export const LOCK_DB = /** @type {const} */ ([-11, -9.5, -8, -6.5, -5]);

/** Nominal lengths (s) and peak levels (dB vs turbo burst peak). */
export const WEAPON_SPECS = /** @type {const} */ ({
  empLock: { length: 0.9, db: -12, startDb: -20 },
  empDischarge: { length: 0.5, db: -6 },
  empTarget: { length: 1.0, db: -13 },
  shockwave: { length: 1.3, db: -3 },
  mineClunk: { length: 0.25, db: -14 },
  mineArm: { length: 0.42, db: -20 },
  chainJump: { length: 0.3, db: -8 },
  radioBurst: { length: 0.8, db: -7 },
  ghostSignal: { length: 1.1, db: -13 },
  pulseWave: { length: 0.9, db: -6 },
  flameJet: { length: 2.0, db: -10, loop: true },
  oilTrail: { length: 1.0, db: -15, loop: true },
  heatDump: { length: 1.6, db: -5 },
  jammer: { length: 3.0, db: -19, loop: true },
  caseLid: { length: 0.35, db: -14 },
  caseCard: { length: 0.02, db: -22 },
  caseRung: { length: 0.32, db: -9 },
  caseTake: { length: 0.2, db: -15 },
  caseLeave: { length: 0.2, db: -15 },
  uiMove: { length: 0.06, db: -14.5 },
  uiSelect: { length: 0.14, db: -14 },
  uiBack: { length: 0.14, db: -15 },
  uiError: { length: 0.22, db: -16 },
  cash: { length: 0.45, db: -23 },
  beepCount: { length: 0.22, db: -18 },
  beepGo: { length: 0.58, db: -19 },
  threatTick: { length: 0.065, db: -20 },
  breakerWood: { length: 0.55, db: -2 },
  breakerSteel: { length: 0.6, db: -2 },
  firecrackers: { length: 3.0, db: -4 },
  n2oOpen: { length: 0.12, db: -10 },
  n2oClose: { length: 0.34, db: -11 },
  itemShield: { length: 0.8, db: -9 },
  itemPhoenix: { length: 4.5, db: -2 },
  itemTireCrew: { length: 0.8, db: -15 },
  itemDeflector: { length: 0.3, db: -12 },
  itemWelder: { length: 0.4, db: -21 },
});

/** Nominal stop length for a rarity (s). @param {number} rarity */
export const stopLength = (rarity) => Math.max(0.8, 3.2 * (STOP_DECAY_MS[clamp(rarity | 0, 0, 4)] / 1000));

/** Nominal lock length for a rarity (s). @param {number} rarity */
export const lockLength = (rarity) => Math.max(0.95, 3.0 * (LOCK_DECAY_MS[clamp(rarity | 0, 0, 4)] / 1000));

/** Seed spread factors: length in [0.9, 1.1], pitch in [0.95, 1.05]. @param {() => number} rand */
const spread = (rand) => ({ kLen: 0.9 + 0.2 * rand(), kPitch: 0.95 + 0.1 * rand() });

/** Two stereo channels of `seconds`. @param {number} sr @param {number} seconds */
export const blank = (sr, seconds) => [0, 1].map(() => new Float32Array(Math.max(1, Math.round(sr * seconds))));

/** Removes DC per channel, tapers tails and scales both ears together to `peak`. @param {Float32Array[]} out @param {number} sr @param {number} peak @param {number} [fadeSec] */
function finishStereo([l, r], sr, peak, fadeSec = 0.02) {
  const n = l.length;
  const kHold = pole(24, sr);
  const fadeN = fadeSec > 0 ? Math.max(1, Math.min(Math.round(sr * fadeSec), Math.floor(n * 0.25))) : 0;
  let [hl, hr, m] = [0, 0, 1e-9];
  for (let i = 0; i < n; i++) {
    hl += (l[i] - hl) * kHold;
    hr += (r[i] - hr) * kHold;
    let yl = l[i] - hl;
    let yr = r[i] - hr;
    if (fadeN && i > n - fadeN) {
      const f = (n - i) / fadeN;
      yl *= f;
      yr *= f;
    }
    l[i] = yl;
    r[i] = yr;
    const ay = Math.max(Math.abs(yl), Math.abs(yr));
    if (ay > m) m = ay;
  }
  const s = peak / m;
  for (let i = 0; i < n; i++) {
    l[i] *= s;
    r[i] *= s;
  }
}

/**
 * Wraps `[l, r]` (length `n + over`) into `n` samples with an equal-power seam crossfade, removes
 * DC and scales to `peak`.
 * @param {Float32Array} rawL @param {Float32Array} rawR @param {number} n @param {number} over @param {number} sr @param {number} peak
 */
function finishLoop(rawL, rawR, n, over, sr, peak) {
  const l = rawL.slice(0, n);
  const r = rawR.slice(0, n);
  for (let i = 0; i < over; i++) {
    const k = i / over;
    const a = Math.sqrt(k);
    const b = Math.sqrt(1 - k);
    l[i] = rawL[i] * a + rawL[n + i] * b;
    r[i] = rawR[i] * a + rawR[n + i] * b;
  }
  finishStereo([l, r], sr, peak, 0);
  return [l, r];
}

/** Advances a generator to completion and returns `[l, r]`. @param {Generator<number>} gen @param {Float32Array[]} out */
export function runAll(gen, out) {
  for (const _ of gen) {
    // Drain slices until the buffer is filled.
  }
  return out;
}

/**
 * Builds one stereo buffer synchronously for tests, renders and fallback calls.
 * @param {number} sr @param {number} seconds @param {(out: Float32Array[]) => Generator<number>} factory
 */
export function renderWeapon(sr, seconds, factory) {
  const out = blank(sr, seconds);
  return runAll(factory(out), out);
}

/**
 * EMP locking crackle: grains of HP 2400 ramping 6 -> 60/s over `seconds`, 3 ms each, -20 -> -12 dB.
 * @param {Float32Array[]} out @param {number} sr @param {number} seed @param {number} [seconds]
 */
export function* empLock(out, sr, seed, seconds = WEAPON_SPECS.empLock.length) {
  const [l, r] = out;
  const n = l.length;
  const rand = makeRng(seed).next;
  const kPitch = 0.95 + 0.1 * rand();
  const hpL = new SvFilter();
  const hpR = new SvFilter();
  hpL.tune(2400 * kPitch, 0.85, sr);
  hpR.tune(2400 * kPitch, 0.85, sr);
  let [gL, gR, pan, nextAt] = [0, 0, 0.5, 0];
  const gFall = decay(0.0014, sr);
  const startAmp = dbToPeak(-20);
  const endAmp = dbToPeak(-12);
  const dur = Math.max(0.05, seconds);
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const u = clamp(t / dur, 0, 1);
    const rate = lerp(6, 60, u * u);
    if (i >= nextAt) {
      const amp = lerp(startAmp, endAmp, u);
      const jit = 0.72 + 0.28 * rand();
      pan = 0.25 + 0.5 * rand();
      gL = amp * jit * Math.sqrt(1 - pan);
      gR = amp * jit * Math.sqrt(pan);
      nextAt = i + Math.max(Math.round(0.004 * sr), Math.round((sr / rate) * (0.65 + 0.7 * rand())));
    }
    const w = rand() * 2 - 1;
    const v = rand() * 2 - 1;
    hpL.step(w);
    hpR.step(v);
    l[i] = hpL.hp * gL;
    r[i] = hpR.hp * gR;
    gL *= gFall;
    gR *= gFall;
    if ((i + 1) % SLICE === 0) yield i + 1;
  }
  finishStereo(out, sr, dbToPeak(WEAPON_SPECS.empLock.db), 0.004);
  yield n;
}

/**
 * Shared EMP discharge core used by `empDischarge` (0.5 s, -6 dB) and `chainJump` (0.3 s, -8 dB - 2*jump).
 * @param {Float32Array[]} out @param {number} sr @param {number} seed @param {number} pitchMul @param {number} db
 */
function* makeEmpDischarge(out, sr, seed, pitchMul, db) {
  const [l, r] = out;
  const n = l.length;
  const rand = makeRng(seed).next;
  const { kLen, kPitch } = spread(rand);
  const p = kPitch * pitchMul;
  const tearL = new SvFilter();
  const tearR = new SvFilter();
  const slapF = new SvFilter();
  const resL = new SvFilter();
  const resR = new SvFilter();
  slapF.tune(900 * p, 0.75, sr);
  const wRes = wanderer(rand, 10.5, sr);
  const dTear = 0.06 * kLen;
  const dSlap = 0.04 * kLen;
  const dRes = 0.26 * kLen;
  let chopPhase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    if (i % STEP === 0) {
      const uTear = clamp(t / dTear, 0, 1);
      const fTear = (1500 + (6500 - 1500) * uTear) * p;
      tearL.tune(fTear, 0.8, sr);
      tearR.tune(fTear * 1.03, 0.8, sr);
      const uRes = clamp(t / dRes, 0, 1);
      const fRes = 2100 * (500 / 2100) ** uRes * p * (1 + 0.015 * wRes());
      resL.tune(fRes, 5, sr);
      resR.tune(fRes * 1.015, 5, sr);
    }
    chopPhase += (140 * p) / sr;
    const chop = (chopPhase % 1) < 0.55 ? 1 : 0.15;
    const w = rand() * 2 - 1;
    const v = rand() * 2 - 1;
    tearL.step(w);
    tearR.step(v);
    slapF.step(w + v);
    resL.step(w);
    resR.step(v);
    const tearEnv = Math.exp(-t / (dTear * 1.5)) * (t < dTear * 3 ? 1 : Math.exp(-(t - dTear * 3) / 0.06)) * chop;
    const slap = slapF.lp * 1.9 * (1 - Math.exp(-t / 0.0005)) * Math.exp(-t / dSlap);
    const resEnv = Math.min(1, t / 0.004) * Math.exp(-t / (dRes * 0.72));
    l[i] = Math.tanh(tearL.hp * 1.4 * tearEnv + slap + resL.bp * 2.4 * resEnv);
    r[i] = Math.tanh(tearR.hp * 1.4 * tearEnv + slap + resR.bp * 2.4 * resEnv);
    if ((i + 1) % SLICE === 0) yield i + 1;
  }
  finishStereo(out, sr, dbToPeak(db), 0.03);
  yield n;
}

/**
 * EMP discharge: tear HP 1500 > 6500 in 60 ms chopped at 140 Hz, slap LP 900 D 40 ms,
 * N(2100, 5) > N(500, 5) in 260 ms. 0.5 s, -6 dB.
 * @param {Float32Array[]} out @param {number} sr @param {number} seed
 */
export function* empDischarge(out, sr, seed) {
  yield* makeEmpDischarge(out, sr, seed, 1, WEAPON_SPECS.empDischarge.db);
}

/**
 * CHAIN ARC jump: EMP discharge at pitch `1 + 0.08 * jump`, -8 - 2*jump dB, 0.3 s.
 * @param {Float32Array[]} out @param {number} sr @param {number} seed @param {number} [jump]
 */
export function* chainJump(out, sr, seed, jump = 0) {
  yield* makeEmpDischarge(out, sr, seed, 1 + 0.08 * jump, WEAPON_SPECS.chainJump.db - 2 * jump);
}

/**
 * EMP target electrics dying: four relays (HP 3000, 2 ms) in 0.4 s, whine N(1400, 24) > N(180, 24)
 * in 900 ms. 1.0 s, -13 dB.
 * @param {Float32Array[]} out @param {number} sr @param {number} seed
 */
export function* empTarget(out, sr, seed) {
  const [l, r] = out;
  const n = l.length;
  const rand = makeRng(seed).next;
  const { kLen, kPitch } = spread(rand);
  const relayF = new SvFilter();
  const whineL = new SvFilter();
  const whineR = new SvFilter();
  relayF.tune(3000 * kPitch, 0.85, sr);
  const wWhine = wanderer(rand, 9.2, sr);
  const relays = [0.02, 0.13, 0.24, 0.36].map((at) => (at + 0.025 * (rand() - 0.5)) * kLen);
  const dWhine = 0.9 * kLen;
  let relay = 0;
  let rk = 0;
  const rFall = decay(0.001, sr);
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    if (rk < relays.length && t >= relays[rk]) {
      relay = 0.75 + 0.35 * rand();
      rk++;
    }
    if (i % STEP === 0) {
      const u = clamp(t / dWhine, 0, 1);
      const f = 1400 * (180 / 1400) ** u * kPitch * (1 + 0.016 * wWhine());
      whineL.tune(f, 24, sr);
      whineR.tune(f * 1.008, 24, sr);
    }
    const w = rand() * 2 - 1;
    const v = rand() * 2 - 1;
    relayF.step(w);
    whineL.step(w);
    whineR.step(v);
    const click = relayF.hp * relay * 1.8;
    const wEnv = Math.min(1, t / 0.015) * (1 - clamp(t / dWhine, 0, 1)) ** 1.1;
    l[i] = click + whineL.bp * 3.4 * wEnv;
    r[i] = click * 0.92 + whineR.bp * 3.4 * wEnv;
    relay *= rFall;
    if ((i + 1) % SLICE === 0) yield i + 1;
  }
  finishStereo(out, sr, dbToPeak(WEAPON_SPECS.empTarget.db), 0.06);
  yield n;
}

/**
 * Shockwave: draw HP 700 rising 0.2 s cut 15 ms before slam, slam LP 320 A 2 D 210 ms and LP 90
 * D 420 ms, rattle N(1900, 6) and N(2700, 6) at 24 hits/s for 0.5 s. 1.3 s, -3 dB.
 * @param {Float32Array[]} out @param {number} sr @param {number} seed
 */
export function* shockwave(out, sr, seed) {
  const [l, r] = out;
  const n = l.length;
  const rand = makeRng(seed).next;
  const { kLen, kPitch } = spread(rand);
  const drawF = new SvFilter();
  const slamF = new SvFilter();
  const subF = new SvFilter();
  const rat1 = new SvFilter();
  const rat2 = new SvFilter();
  slamF.tune(320 * kPitch, 0.72, sr);
  subF.tune(90 * kPitch, 0.75, sr);
  const wR = wanderer(rand, 11.3, sr);
  const slamAt = 0.2 * kLen;
  const drawCut = 0.185 * kLen;
  const dSlam = 0.21 * kLen;
  const dSub = 0.42 * kLen;
  const rattleEnd = slamAt + 0.5 * kLen;
  let ratHit = 0;
  let nextRat = slamAt + 0.03 * kLen;
  const ratFall = decay(0.012 * kLen, sr);
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    if (i % STEP === 0) {
      const uDraw = clamp(t / Math.max(0.01, drawCut), 0, 1);
      drawF.tune((700 + 2200 * uDraw * uDraw) * kPitch, 0.85, sr);
      const drift = 1 + 0.018 * wR();
      rat1.tune(1900 * kPitch * drift, 6, sr);
      rat2.tune(2700 * kPitch * drift, 6, sr);
    }
    const w = rand() * 2 - 1;
    const v = rand() * 2 - 1;
    let both = 0;
    let rl = 0;
    let rr = 0;
    if (t < drawCut) {
      drawF.step(w);
      const env = (t / drawCut) ** 2 * Math.min(1, (drawCut - t) / 0.008);
      both += drawF.hp * 0.18 * env;
    }
    const ts = t - slamAt;
    if (ts >= 0) {
      slamF.step(w);
      subF.step(v);
      const sEnv = (1 - Math.exp(-ts / 0.002)) * Math.exp(-ts / dSlam);
      const bEnv = (1 - Math.exp(-ts / 0.006)) * Math.exp(-ts / dSub);
      both += slamF.lp * 5.6 * sEnv + subF.lp * 10.5 * bEnv;
      if (t >= nextRat && t < rattleEnd) {
        ratHit = (0.45 + 0.55 * rand()) * (1 - (t - slamAt) / (0.55 * kLen));
        nextRat = t + (1 / 24) * (0.7 + 0.6 * rand()) * kLen;
      }
      rat1.step(w * ratHit);
      rat2.step(v * ratHit);
      rl = rat1.bp * 1.4;
      rr = rat2.bp * 1.4;
      ratHit *= ratFall;
    }
    l[i] = Math.tanh((both + rl) * 1.3);
    r[i] = Math.tanh((both + rr) * 1.3);
    if ((i + 1) % SLICE === 0) yield i + 1;
  }
  finishStereo(out, sr, dbToPeak(WEAPON_SPECS.shockwave.db), 0.12);
  yield n;
}

/**
 * Mine magnet clunk: N(420, 6) and N(1150, 7), D 45 ms. 0.25 s, -14 dB.
 * @param {Float32Array[]} out @param {number} sr @param {number} seed
 */
export function* mineClunk(out, sr, seed) {
  const [l, r] = out;
  const n = l.length;
  const rand = makeRng(seed).next;
  const { kLen, kPitch } = spread(rand);
  const f1 = new SvFilter();
  const f2 = new SvFilter();
  const w1 = wanderer(rand, 8.1, sr);
  const d = 0.045 * kLen;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    if (i % STEP === 0) {
      const drift = 1 + 0.015 * w1();
      f1.tune(420 * kPitch * drift, 6, sr);
      f2.tune(1150 * kPitch * drift, 7, sr);
    }
    const w = rand() * 2 - 1;
    const v = rand() * 2 - 1;
    f1.step(w);
    f2.step(v);
    const env = (1 - Math.exp(-t / 0.0015)) * Math.exp(-t / d);
    l[i] = (f1.bp * 1.8 + f2.bp * 1.2) * env;
    r[i] = (f1.bp * 1.7 + f2.bp * 1.3) * env;
    if ((i + 1) % SLICE === 0) yield i + 1;
  }
  finishStereo(out, sr, dbToPeak(WEAPON_SPECS.mineClunk.db), 0.02);
  yield n;
}

/**
 * Mine arming ticks: three HP 3400 ticks, 0.16 s apart. 0.42 s, -20 dB.
 * @param {Float32Array[]} out @param {number} sr @param {number} seed
 */
export function* mineArm(out, sr, seed) {
  const [l, r] = out;
  const n = l.length;
  const rand = makeRng(seed).next;
  const { kLen, kPitch } = spread(rand);
  const hp = new SvFilter();
  hp.tune(3400 * kPitch, 1.2, sr);
  const ticks = [0.01, 0.17, 0.33].map((at) => at * kLen);
  let k = 0;
  let env = 0;
  const fall = decay(0.0028, sr);
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    if (k < ticks.length && t >= ticks[k]) {
      env = 0.8 + 0.1 * k;
      k++;
    }
    hp.step(rand() * 2 - 1);
    const x = hp.hp * env;
    l[i] = x;
    r[i] = x * 0.95;
    env *= fall;
    if ((i + 1) % SLICE === 0) yield i + 1;
  }
  finishStereo(out, sr, dbToPeak(WEAPON_SPECS.mineArm.db), 0.01);
  yield n;
}

/**
 * RADIO BURST: static HP 900 opening LP 600 > 9000 in 90 ms, gated by random 20-50 Hz square,
 * closing in 0.5 s; slap LP 500. 0.8 s, -7 dB.
 * @param {Float32Array[]} out @param {number} sr @param {number} seed
 */
export function* radioBurst(out, sr, seed) {
  const [l, r] = out;
  const n = l.length;
  const rand = makeRng(seed).next;
  const { kLen, kPitch } = spread(rand);
  const hpL = new SvFilter();
  const hpR = new SvFilter();
  const lpL = new SvFilter();
  const lpR = new SvFilter();
  const slapF = new SvFilter();
  hpL.tune(900 * kPitch, 0.72, sr);
  hpR.tune(900 * kPitch, 0.72, sr);
  slapF.tune(500 * kPitch, 0.72, sr);
  const openT = 0.09 * kLen;
  const closeT = 0.5 * kLen;
  let gate = 1;
  let nextGate = 0;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    if (i >= nextGate) {
      gate = rand() < 0.65 ? 1 : 0.1;
      const hz = 20 + 30 * rand();
      nextGate = i + Math.max(1, Math.round(sr / (hz * 2)));
    }
    if (i % STEP === 0) {
      const fLp = t < openT
        ? lerp(600, 9000, t / openT)
        : lerp(9000, 600, clamp((t - openT) / closeT, 0, 1) ** 1.4);
      lpL.tune(fLp * kPitch, 0.75, sr);
      lpR.tune(fLp * 1.02 * kPitch, 0.75, sr);
    }
    const w = rand() * 2 - 1;
    const v = rand() * 2 - 1;
    hpL.step(w);
    hpR.step(v);
    lpL.step(hpL.hp);
    lpR.step(hpR.hp);
    slapF.step(w);
    const slap = slapF.lp * 2.2 * (1 - Math.exp(-t / 0.002)) * Math.exp(-t / (0.045 * kLen));
    const door = Math.min(1, t / 0.01) * (t < openT + closeT ? 1 : Math.exp(-(t - (openT + closeT)) / 0.12));
    l[i] = Math.tanh(lpL.lp * 1.5 * gate * door + slap);
    r[i] = Math.tanh(lpR.lp * 1.5 * gate * door + slap);
    if ((i + 1) % SLICE === 0) yield i + 1;
  }
  finishStereo(out, sr, dbToPeak(WEAPON_SPECS.radioBurst.db), 0.05);
  yield n;
}

/**
 * GHOST SIGNAL: noise through three vowels backwards N(700, 9), N(1100, 10), N(2500, 11) >
 * N(300, 9), N(2200, 10), N(3000, 11), swelling and cut, through radio BP 400..3400. 1.1 s, -13 dB.
 * @param {Float32Array[]} out @param {number} sr @param {number} seed
 */
export function* ghostSignal(out, sr, seed) {
  const [l, r] = out;
  const n = l.length;
  const rand = makeRng(seed).next;
  const { kLen, kPitch } = spread(rand);
  const v1 = new SvFilter();
  const v2 = new SvFilter();
  const v3 = new SvFilter();
  const radioHp = new SvFilter();
  const radioLp = new SvFilter();
  radioHp.tune(400, 0.72, sr);
  radioLp.tune(3400, 0.72, sr);
  const wV = wanderer(rand, 8.7, sr);
  const len = n / sr;
  const cuts = [0.34, 0.68, 0.96].map((u) => u * len);
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const u = clamp(t / len, 0, 1);
    if (i % STEP === 0) {
      const d = kPitch * (1 + 0.018 * wV());
      v1.tune(lerp(700, 300, u) * d, 9, sr);
      v2.tune(lerp(1100, 2200, u) * d, 10, sr);
      v3.tune(lerp(2500, 3000, u) * d, 11, sr);
    }
    // Backwards syllables swell exponentially up to a hard cut.
    let env = 0.05;
    let prev = 0;
    for (const c of cuts) {
      if (t >= prev && t < c) {
        const s = (t - prev) / Math.max(0.01, c - prev);
        const drop = Math.min(1, (c - t) / 0.008);
        env = (0.06 + 0.94 * s ** 2.6) * drop;
      }
      prev = c;
    }
    const exc = (rand() * 2 - 1) * env * (0.4 + 0.6 * kLen);
    v1.step(exc);
    v2.step(exc);
    v3.step(exc);
    const voice = v1.bp * 1.5 + v2.bp * 1.2 + v3.bp * 0.9;
    radioHp.step(voice);
    radioLp.step(radioHp.hp);
    const x = radioLp.lp;
    l[i] = x;
    r[i] = x * 0.92 + (rand() * 2 - 1) * 0.01;
    if ((i + 1) % SLICE === 0) yield i + 1;
  }
  finishStereo(out, sr, dbToPeak(WEAPON_SPECS.ghostSignal.db), 0.02);
  yield n;
}

/**
 * PULSE WAVE: the air is drawn in for 60 ms, leaves with a hollow thump (two tubes that fall from 210 and 340 Hz), and rolls away down the road as a
 * band of noise that sinks from 2600 to 260 Hz and wanders from the left to the right. 0.9 s, -6 dB.
 * @param {Float32Array[]} out @param {number} sr @param {number} seed
 */
export function* pulseWave(out, sr, seed) {
  const [l, r] = out;
  const n = l.length;
  const rand = makeRng(seed).next;
  const { kLen, kPitch } = spread(rand);
  const [draw, tubeA, tubeB, low, awayL, awayR] = Array.from({ length: 6 }, () => new SvFilter());
  low.tune(120 * kPitch, 0.72, sr);
  const drift = wanderer(rand, 9.1, sr);
  const go = 0.06 * kLen;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const ts = t - go;
    if (i % STEP === 0) {
      draw.tune((900 + 2600 * clamp(t / go, 0, 1) ** 2) * kPitch, 0.9, sr);
      const sink = Math.exp(-Math.max(0, ts) / 0.11) * kPitch;
      tubeA.tune(120 + 210 * sink, 5, sr);
      tubeB.tune(190 + 340 * sink, 4, sr);
      const away = (260 + 2340 * Math.exp(-Math.max(0, ts) / (0.2 * kLen))) * (1 + 0.05 * drift());
      awayL.tune(away, 1.1, sr);
      awayR.tune(away * 1.07, 1.1, sr);
    }
    const w = rand() * 2 - 1;
    const v = rand() * 2 - 1;
    if (ts < 0) {
      draw.step(w);
      l[i] = r[i] = draw.bp * 0.5 * (t / go) ** 2;
    } else {
      const hit = (1 - Math.exp(-ts / 0.0015)) * Math.exp(-ts / 0.13);
      tubeA.step(w * hit);
      tubeB.step(v * hit);
      low.step(w);
      awayL.step(w);
      awayR.step(v);
      const thump = tubeA.bp * 3 + tubeB.bp * 1.9 + low.lp * 7 * (1 - Math.exp(-ts / 0.004)) * Math.exp(-ts / 0.2);
      const roll = (1 - Math.exp(-ts / 0.02)) * Math.exp(-ts / (0.26 * kLen));
      const pan = clamp(ts / (0.7 * kLen), 0, 1);
      l[i] = Math.tanh(thump + awayL.bp * 1.7 * roll * (1.15 - 0.4 * pan));
      r[i] = Math.tanh(thump + awayR.bp * 1.7 * roll * (0.75 + 0.4 * pan));
    }
    if ((i + 1) % SLICE === 0) yield i + 1;
  }
  finishStereo(out, sr, dbToPeak(WEAPON_SPECS.pulseWave.db), 0.1);
  yield n;
}

/**
 * FLAMETHROWER loop: a jet of burning gas. Brown noise under 420 Hz that flutters 6 to 17 times a second, a hiss over 1800 Hz, and drops that catch
 * fire (short knocks at 90 to 260 Hz, 14 a second). Seamless loop of 2 s, -10 dB.
 * @param {Float32Array[]} out @param {number} sr @param {number} seed
 */
export function* flameJet(out, sr, seed) {
  const n = out[0].length;
  const over = Math.round(sr * 0.25);
  const total = n + over;
  const [rawL, rawR] = [new Float32Array(total), new Float32Array(total)];
  const rand = makeRng(seed).next;
  const [bodyL, bodyR, hissL, hissR, knock] = Array.from({ length: 5 }, () => new SvFilter());
  for (const f of [bodyL, bodyR]) f.tune(420, 0.8, sr);
  for (const f of [hissL, hissR]) f.tune(1800, 0.75, sr);
  const breath = wanderer(rand, 11.7, sr);
  let [brownL, brownR, flap, want, next, hit] = [0, 0, 0.8, 0.8, 0, 0];
  const fall = decay(0.03, sr);
  for (let i = 0; i < total; i++) {
    if (i % STEP === 0) want = clamp(0.8 + 0.42 * breath(), 0.3, 1.25);
    flap += (want - flap) * 0.002;
    if (i >= next) {
      next = i + Math.round((sr / 14) * (0.4 + 1.2 * rand()));
      hit = 0.5 + 0.5 * rand();
      knock.tune(90 + 170 * rand(), 3, sr);
    }
    const w = rand() * 2 - 1;
    const v = rand() * 2 - 1;
    brownL = brownL * 0.985 + w * 0.17;
    brownR = brownR * 0.985 + v * 0.17;
    bodyL.step(brownL);
    bodyR.step(brownR);
    hissL.step(w);
    hissR.step(v);
    knock.step((w + v) * 0.5 * hit);
    hit *= fall;
    rawL[i] = Math.tanh((bodyL.lp * 1.7 + hissL.hp * 0.2) * flap + knock.bp * 1.6);
    rawR[i] = Math.tanh((bodyR.lp * 1.7 + hissR.hp * 0.2) * flap + knock.bp * 1.6);
    if ((i + 1) % SLICE === 0) yield Math.min(n, i + 1);
  }
  const [l, r] = finishLoop(rawL, rawR, n, over, sr, dbToPeak(WEAPON_SPECS.flameJet.db));
  out[0].set(l);
  out[1].set(r);
  yield n;
}

/**
 * OIL TRAIL loop: gulps N(240 > 420, 5), A 15 D 60 ms, seven a second, over pour LP 900.
 * Seamless loop of `out[0].length` (1.0 s), -15 dB.
 * @param {Float32Array[]} out @param {number} sr @param {number} seed
 */
export function* oilTrail(out, sr, seed) {
  const n = out[0].length;
  const over = Math.round(sr * 0.14);
  const total = n + over;
  const rawL = new Float32Array(total);
  const rawR = new Float32Array(total);
  const rand = makeRng(seed).next;
  const kPitch = 0.95 + 0.1 * rand();
  const gulpL = new SvFilter();
  const gulpR = new SvFilter();
  const pourL = new SvFilter();
  const pourR = new SvFilter();
  pourL.tune(900 * kPitch, 0.72, sr);
  pourR.tune(900 * kPitch, 0.72, sr);
  const period = sr / 7;
  let gulpStart = 0;
  let nextGulp = 0;
  for (let i = 0; i < total; i++) {
    if (i >= nextGulp) {
      gulpStart = i;
      nextGulp = i + period * (0.88 + 0.24 * rand());
    }
    const tg = (i - gulpStart) / sr;
    const u = clamp(tg / 0.085, 0, 1);
    if (i % STEP === 0) {
      const f = lerp(240, 420, u) * kPitch;
      gulpL.tune(f, 5, sr);
      gulpR.tune(f * 1.03, 5, sr);
    }
    const w = rand() * 2 - 1;
    const v = rand() * 2 - 1;
    gulpL.step(w);
    gulpR.step(v);
    pourL.step(v);
    pourR.step(w);
    const gEnv = (1 - Math.exp(-tg / 0.015)) * Math.exp(-tg / 0.06);
    rawL[i] = gulpL.bp * 2.2 * gEnv + pourL.lp * 0.7;
    rawR[i] = gulpR.bp * 2.2 * gEnv + pourR.lp * 0.7;
    if ((i + 1) % SLICE === 0) yield Math.min(n, i + 1);
  }
  const [l, r] = finishLoop(rawL, rawR, n, over, sr, dbToPeak(WEAPON_SPECS.oilTrail.db));
  out[0].set(l);
  out[1].set(r);
  yield n;
}

/**
 * HEAT DUMP: valve N(3100, 14) and N(4650, 12) for 0.25 s, steam HP 1600 > 700 D 900 ms,
 * thump LP 140. 1.6 s, -5 dB.
 * @param {Float32Array[]} out @param {number} sr @param {number} seed
 */
export function* heatDump(out, sr, seed) {
  const [l, r] = out;
  const n = l.length;
  const rand = makeRng(seed).next;
  const { kLen, kPitch } = spread(rand);
  const v1 = new SvFilter();
  const v2 = new SvFilter();
  const steamL = new SvFilter();
  const steamR = new SvFilter();
  const thumpF = new SvFilter();
  thumpF.tune(140 * kPitch, 0.72, sr);
  const wV = wanderer(rand, 12.1, sr);
  const valveEnd = 0.25 * kLen;
  const dSteam = 0.9 * kLen;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    if (i % STEP === 0) {
      const d = kPitch * (1 + 0.015 * wV());
      v1.tune(3100 * d, 14, sr);
      v2.tune(4650 * d, 12, sr);
      const uSteam = clamp(t / (1.2 * kLen), 0, 1);
      const fSteam = lerp(1600, 700, uSteam) * kPitch;
      steamL.tune(fSteam, 0.72, sr);
      steamR.tune(fSteam * 1.02, 0.72, sr);
    }
    const w = rand() * 2 - 1;
    const v = rand() * 2 - 1;
    v1.step(w);
    v2.step(v);
    steamL.step(w);
    steamR.step(v);
    thumpF.step(w);
    const valveEnv = t < valveEnd
      ? Math.min(1, t / 0.006) * (1 - 0.15 * (t / valveEnd))
      : Math.exp(-(t - valveEnd) / (0.04 * kLen));
    const steamEnv = Math.min(1, t / 0.03) * Math.exp(-t / dSteam);
    const thump = thumpF.lp * 3.8 * (1 - Math.exp(-t / 0.003)) * Math.exp(-t / (0.14 * kLen));
    const valve = (v1.bp * 1.6 + v2.bp * 1.2) * valveEnv;
    l[i] = Math.tanh(valve + steamL.hp * 1.15 * steamEnv + thump);
    r[i] = Math.tanh(valve * 0.9 + steamR.hp * 1.15 * steamEnv + thump);
    if ((i + 1) % SLICE === 0) yield i + 1;
  }
  finishStereo(out, sr, dbToPeak(WEAPON_SPECS.heatDump.db), 0.16);
  yield n;
}

/**
 * JAMMER loop: HP 500 noise in two copies beating at 3 Hz (left) and 4.3 Hz (right).
 * Seamless loop of `out[0].length` (3.0 s), -19 dB.
 * @param {Float32Array[]} out @param {number} sr @param {number} seed
 */
export function* jammer(out, sr, seed) {
  const n = out[0].length;
  const over = Math.round(sr * 0.25);
  const total = n + over;
  const rawL = new Float32Array(total);
  const rawR = new Float32Array(total);
  const rand = makeRng(seed).next;
  const kPitch = 0.95 + 0.1 * rand();
  const hpL = new SvFilter();
  const hpR = new SvFilter();
  hpL.tune(500 * kPitch, 0.72, sr);
  hpR.tune(500 * kPitch, 0.72, sr);
  for (let i = 0; i < total; i++) {
    const t = i / sr;
    hpL.step(rand() * 2 - 1);
    hpR.step(rand() * 2 - 1);
    rawL[i] = hpL.hp * (0.45 + 0.55 * (0.5 + 0.5 * Math.sin(2 * Math.PI * 3.0 * t)));
    rawR[i] = hpR.hp * (0.45 + 0.55 * (0.5 + 0.5 * Math.sin(2 * Math.PI * 4.3 * t)));
    if ((i + 1) % SLICE === 0) yield Math.min(n, i + 1);
  }
  const [l, r] = finishLoop(rawL, rawR, n, over, sr, dbToPeak(WEAPON_SPECS.jammer.db));
  out[0].set(l);
  out[1].set(r);
  yield n;
}

/**
 * Case lid opening: two latches N(1700, 8) and N(2600, 9), D 18 ms, 90 ms apart; hiss HP 2500
 * D 160 ms. 0.35 s, -14 dB.
 * @param {Float32Array[]} out @param {number} sr @param {number} seed
 */
export function* caseLid(out, sr, seed) {
  const [l, r] = out;
  const n = l.length;
  const rand = makeRng(seed).next;
  const { kLen, kPitch } = spread(rand);
  const f1 = new SvFilter();
  const f2 = new SvFilter();
  const hissF = new SvFilter();
  hissF.tune(2500 * kPitch, 0.75, sr);
  const wL = wanderer(rand, 10.2, sr);
  const latch2At = 0.09 * kLen;
  const dLatch = 0.018 * kLen;
  const dHiss = 0.16 * kLen;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    if (i % STEP === 0) {
      const d = kPitch * (1 + 0.012 * wL());
      f1.tune(1700 * d, 8, sr);
      f2.tune(2600 * d, 9, sr);
    }
    const w = rand() * 2 - 1;
    const v = rand() * 2 - 1;
    f1.step(w);
    f2.step(v);
    hissF.step(w);
    const e1 = Math.exp(-t / dLatch);
    const dt2 = t - latch2At;
    const e2 = dt2 > 0 ? Math.exp(-dt2 / dLatch) : 0;
    const hEnv = dt2 > 0 ? Math.min(1, dt2 / 0.01) * Math.exp(-dt2 / dHiss) : 0;
    const latch = (f1.bp * 1.9 + f2.bp * 1.5) * (e1 + 0.9 * e2);
    l[i] = latch + hissF.hp * 0.45 * hEnv;
    r[i] = latch * 0.92 + hissF.hp * 0.45 * hEnv;
    if ((i + 1) % SLICE === 0) yield i + 1;
  }
  finishStereo(out, sr, dbToPeak(WEAPON_SPECS.caseLid.db), 0.02);
  yield n;
}

/**
 * Case card tick: N(f, 7), D 9 ms, `f` 2300/2050/1800/1550/1300 by rarity. 20 ms, -22 dB.
 * @param {Float32Array[]} out @param {number} sr @param {number} seed @param {number} [rarity]
 */
export function* caseCard(out, sr, seed, rarity = 0) {
  const [l, r] = out;
  const n = l.length;
  const rand = makeRng(seed).next;
  const { kLen, kPitch } = spread(rand);
  const f0 = CARD_FREQ[clamp(rarity | 0, 0, 4)] * kPitch;
  const sv = new SvFilter();
  sv.tune(f0, 7, sr);
  const d = 0.009 * kLen;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    sv.step(rand() * 2 - 1);
    const y = sv.bp * Math.exp(-t / d);
    l[i] = y;
    r[i] = y;
  }
  finishStereo(out, sr, dbToPeak(WEAPON_SPECS.caseCard.db), 0.002);
  yield n;
}

/**
 * Case stop by rarity: slam LP 260 D 90 ms, plate N(f, 18), N(1.5 f, 18), N(2.02 f, 20),
 * D 250..1700 ms, f 520..260 Hz, -12 to -5 dB. No triangle waves.
 * @param {Float32Array[]} out @param {number} sr @param {number} seed @param {number} [rarity]
 */
export function* caseStop(out, sr, seed, rarity = 0) {
  const [l, r] = out;
  const n = l.length;
  const idx = clamp(rarity | 0, 0, 4);
  const rand = makeRng(seed).next;
  const { kLen, kPitch } = spread(rand);
  const fBase = STOP_FREQ[idx] * kPitch;
  const dPlate = (STOP_DECAY_MS[idx] / 1000) * kLen;
  const dSlam = 0.09 * kLen;
  const slamF = new SvFilter();
  slamF.tune(260 * kPitch, 0.72, sr);
  const plates = [
    { m: 1, q: 18, a: 1, svL: new SvFilter(), svR: new SvFilter(), w: wanderer(rand, 7.6, sr) },
    { m: 1.5, q: 18, a: 0.72, svL: new SvFilter(), svR: new SvFilter(), w: wanderer(rand, 9.8, sr) },
    { m: 2.02, q: 20, a: 0.5, svL: new SvFilter(), svR: new SvFilter(), w: wanderer(rand, 11.9, sr) },
  ];
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    if (i % STEP === 0) {
      for (const p of plates) {
        const hz = fBase * p.m * (1 + 0.013 * p.w());
        p.svL.tune(hz, p.q, sr);
        p.svR.tune(hz * 1.004, p.q, sr);
      }
    }
    const w = rand() * 2 - 1;
    const v = rand() * 2 - 1;
    slamF.step(w);
    const slam = slamF.lp * 2.4 * (1 - Math.exp(-t / 0.002)) * Math.exp(-t / dSlam);
    const pEnv = Math.min(1, t / 0.006) * Math.exp(-t / dPlate);
    let pl = 0;
    let pr = 0;
    for (const p of plates) {
      p.svL.step(w);
      p.svR.step(v);
      pl += p.svL.bp * p.a;
      pr += p.svR.bp * p.a;
    }
    l[i] = Math.tanh(slam + pl * 2.4 * pEnv);
    r[i] = Math.tanh(slam + pr * 2.4 * pEnv);
    if ((i + 1) % SLICE === 0) yield i + 1;
  }
  finishStereo(out, sr, dbToPeak(STOP_DB[idx]), Math.min(0.18, (n / sr) * 0.12));
  yield n;
}

/**
 * Case take: a bolt shot home N(900, 7) and N(380, 6), 55 ms apart. 0.2 s, -15 dB.
 * @param {Float32Array[]} out @param {number} sr @param {number} seed
 */
export function* caseTake(out, sr, seed) {
  const [l, r] = out;
  const n = l.length;
  const rand = makeRng(seed).next;
  const { kLen, kPitch } = spread(rand);
  const f1 = new SvFilter();
  const f2 = new SvFilter();
  const wB = wanderer(rand, 9.5, sr);
  const at2 = 0.055 * kLen;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    if (i % STEP === 0) {
      const d = kPitch * (1 + 0.015 * wB());
      f1.tune(900 * d, 7, sr);
      f2.tune(380 * d, 6, sr);
    }
    const w = rand() * 2 - 1;
    f1.step(w);
    f2.step(w);
    const e1 = Math.exp(-t / (0.018 * kLen));
    const dt2 = t - at2;
    const e2 = dt2 > 0 ? Math.exp(-dt2 / (0.028 * kLen)) : 0;
    const y = f1.bp * 1.9 * e1 + f2.bp * 2.2 * e2;
    l[i] = y;
    r[i] = y * 0.96;
    if ((i + 1) % SLICE === 0) yield i + 1;
  }
  finishStereo(out, sr, dbToPeak(WEAPON_SPECS.caseTake.db), 0.015);
  yield n;
}

/**
 * Case leave: a lid dropped LP 400 D 60 ms. 0.2 s, -15 dB.
 * @param {Float32Array[]} out @param {number} sr @param {number} seed
 */
export function* caseLeave(out, sr, seed) {
  const [l, r] = out;
  const n = l.length;
  const rand = makeRng(seed).next;
  const { kLen, kPitch } = spread(rand);
  const lp = new SvFilter();
  lp.tune(400 * kPitch, 0.72, sr);
  const d = 0.06 * kLen;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    lp.step(rand() * 2 - 1);
    const y = lp.lp * 2.5 * (1 - Math.exp(-t / 0.002)) * Math.exp(-t / d);
    l[i] = y;
    r[i] = y * 0.95;
    if ((i + 1) % SLICE === 0) yield i + 1;
  }
  finishStereo(out, sr, dbToPeak(WEAPON_SPECS.caseLeave.db), 0.02);
  yield n;
}

/**
 * SHIELD: glass bell of noise N(1250, 26), N(1900, 24), N(2950, 22), D 480 ms, with LP 300 hit.
 * 0.8 s, -9 dB.
 * @param {Float32Array[]} out @param {number} sr @param {number} seed
 */
export function* itemShield(out, sr, seed) {
  const [l, r] = out;
  const n = l.length;
  const rand = makeRng(seed).next;
  const { kLen, kPitch } = spread(rand);
  const hitF = new SvFilter();
  hitF.tune(300 * kPitch, 0.72, sr);
  const bells = [
    { f: 1250 * kPitch, q: 26, a: 1, svL: new SvFilter(), svR: new SvFilter(), w: wanderer(rand, 7.8, sr) },
    { f: 1900 * kPitch, q: 24, a: 0.82, svL: new SvFilter(), svR: new SvFilter(), w: wanderer(rand, 10.4, sr) },
    { f: 2950 * kPitch, q: 22, a: 0.6, svL: new SvFilter(), svR: new SvFilter(), w: wanderer(rand, 12.6, sr) },
  ];
  const dBell = 0.48 * kLen;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    if (i % STEP === 0) {
      for (const b of bells) {
        const hz = b.f * (1 + 0.012 * b.w());
        b.svL.tune(hz, b.q, sr);
        b.svR.tune(hz * 1.004, b.q, sr);
      }
    }
    const w = rand() * 2 - 1;
    const v = rand() * 2 - 1;
    hitF.step(w);
    const hit = hitF.lp * 2.5 * (1 - Math.exp(-t / 0.002)) * Math.exp(-t / (0.09 * kLen));
    const bEnv = Math.min(1, t / 0.005) * Math.exp(-t / dBell);
    let bl = 0;
    let br = 0;
    for (const b of bells) {
      b.svL.step(w);
      b.svR.step(v);
      bl += b.svL.bp * b.a;
      br += b.svR.bp * b.a;
    }
    l[i] = Math.tanh(hit + bl * 3.1 * bEnv);
    r[i] = Math.tanh(hit + br * 3.1 * bEnv);
    if ((i + 1) % SLICE === 0) yield i + 1;
  }
  finishStereo(out, sr, dbToPeak(WEAPON_SPECS.itemShield.db), 0.06);
  yield n;
}

/**
 * PHOENIX: the tank blast backwards for 0.5 s, then car blast 3. 4.5 s, -2 dB.
 * @param {Float32Array[]} out @param {number} sr @param {number} seed
 */
export function* itemPhoenix(out, sr, seed) {
  const [l, r] = out;
  const n = l.length;
  const preN = Math.min(n, Math.round(sr * 0.5));
  const tank = yield* tankBlastSteps(sr, seed);
  const blast = yield* carBlast3Steps(sr, seed ^ 0x51a3);
  for (let i = 0; i < preN; i++) {
    const src = preN - 1 - i;
    const swell = (i / preN) ** 1.4;
    const x = (src < tank.length ? tank[src] : 0) * swell;
    l[i] = x;
    r[i] = x;
  }
  for (let i = preN; i < n; i++) {
    const src = i - preN;
    const x = src < blast.length ? blast[src] : 0;
    l[i] = x;
    r[i] = x;
    if ((i + 1) % SLICE === 0) yield i + 1;
  }
  finishStereo(out, sr, dbToPeak(WEAPON_SPECS.itemPhoenix.db), 0.3);
  yield n;
}

/**
 * TIRE CREW: compressor LP 1300 chopped at 26 -> 34 Hz for 0.7 s, then cap N(1500, 8). 0.8 s, -15 dB.
 * @param {Float32Array[]} out @param {number} sr @param {number} seed
 */
export function* itemTireCrew(out, sr, seed) {
  const [l, r] = out;
  const n = l.length;
  const rand = makeRng(seed).next;
  const { kLen, kPitch } = spread(rand);
  const fillF = new SvFilter();
  const capF = new SvFilter();
  fillF.tune(1300 * kPitch, 0.72, sr);
  const wC = wanderer(rand, 10.1, sr);
  const fillEnd = 0.7 * kLen;
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    if (i % STEP === 0) capF.tune(1500 * kPitch * (1 + 0.015 * wC()), 8, sr);
    const w = rand() * 2 - 1;
    fillF.step(w);
    capF.step(w);
    let x = 0;
    if (t < fillEnd) {
      const u = clamp(t / fillEnd, 0, 1);
      phase += lerp(26, 34, u) / sr;
      const chop = 0.2 + 0.8 * ((phase % 1) < 0.5 ? 1 : 0);
      x = fillF.lp * chop * Math.min(1, t / 0.02);
    } else {
      const dt = t - fillEnd;
      x = capF.bp * 2.6 * (1 - Math.exp(-dt / 0.001)) * Math.exp(-dt / (0.022 * kLen));
    }
    l[i] = x;
    r[i] = x * 0.96;
    if ((i + 1) % SLICE === 0) yield i + 1;
  }
  finishStereo(out, sr, dbToPeak(WEAPON_SPECS.itemTireCrew.db), 0.02);
  yield n;
}

/**
 * SPIKE DEFLECTOR: three steel glances N(1650, 12) and N(2480, 12), 30 ms apart. 0.3 s, -12 dB.
 * @param {Float32Array[]} out @param {number} sr @param {number} seed
 */
export function* itemDeflector(out, sr, seed) {
  const [l, r] = out;
  const n = l.length;
  const rand = makeRng(seed).next;
  const { kLen, kPitch } = spread(rand);
  const f1 = new SvFilter();
  const f2 = new SvFilter();
  const wG = wanderer(rand, 11.4, sr);
  const hits = [0, 0.03, 0.06].map((at) => at * kLen);
  let k = 0;
  let env = 0;
  const fall = decay(0.032 * kLen, sr);
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    if (k < hits.length && t >= hits[k]) {
      env = Math.max(env, 0.95 - 0.12 * k);
      k++;
    }
    if (i % STEP === 0) {
      const d = kPitch * (1 + 0.015 * wG());
      f1.tune(1650 * d, 12, sr);
      f2.tune(2480 * d, 12, sr);
    }
    const w = rand() * 2 - 1;
    const v = rand() * 2 - 1;
    f1.step(w);
    f2.step(v);
    l[i] = (f1.bp * 1.9 + f2.bp * 1.5) * env;
    r[i] = (f1.bp * 1.6 + f2.bp * 1.8) * env;
    env *= fall;
    if ((i + 1) % SLICE === 0) yield i + 1;
  }
  finishStereo(out, sr, dbToPeak(WEAPON_SPECS.itemDeflector.db), 0.04);
  yield n;
}

/**
 * FIELD WELDER: arc HP 2000 chopped at 100 Hz with dropouts. 0.4 s, -21 dB.
 * @param {Float32Array[]} out @param {number} sr @param {number} seed
 */
export function* itemWelder(out, sr, seed) {
  const [l, r] = out;
  const n = l.length;
  const rand = makeRng(seed).next;
  const { kPitch } = spread(rand);
  const hp = new SvFilter();
  hp.tune(2000 * kPitch, 0.85, sr);
  let drop = 1;
  let nextDrop = 0;
  let phase = 0;
  for (let i = 0; i < n; i++) {
    if (i >= nextDrop) {
      drop = rand() < 0.72 ? 1 : 0.08;
      nextDrop = i + Math.round(sr * (0.012 + 0.028 * rand()));
    }
    phase += (100 * kPitch) / sr;
    const chop = (phase % 1) < 0.55 ? 1 : 0.2;
    hp.step(rand() * 2 - 1);
    const x = hp.hp * chop * drop;
    l[i] = x;
    r[i] = x * 0.96;
    if ((i + 1) % SLICE === 0) yield i + 1;
  }
  finishStereo(out, sr, dbToPeak(WEAPON_SPECS.itemWelder.db), 0.02);
  yield n;
}

/**
 * Case ladder rung: ratchet click plus short steel tone N(f, 16) with f = 330..880 Hz, D 90 ms,
 * louder each rung (-17 to -9 dB).
 * @param {Float32Array[]} out @param {number} sr @param {number} seed @param {number} [rarity]
 */
export function* caseRung(out, sr, seed, rarity = 0) {
  const [l, r] = out;
  const n = l.length;
  const idx = clamp(rarity | 0, 0, 4);
  const rand = makeRng(seed).next;
  const { kLen, kPitch } = spread(rand);
  const fBase = RUNG_FREQ[idx] * kPitch;
  const rClick = new SvFilter();
  const rHp = new SvFilter();
  const toneL = new SvFilter();
  const toneR = new SvFilter();
  const wTone = wanderer(rand, 9.4, sr);
  rClick.tune(1900 * kPitch, 7, sr);
  rHp.tune(2600 * kPitch, 0.85, sr);
  const dTone = 0.09 * kLen;
  const dClick = 0.005 * kLen;
  const tooth2 = 0.016 * kLen;
  const toneGain = 14 * Math.sqrt(330 / fBase);
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    if (i % STEP === 0) {
      const hz = fBase * (1 + 0.012 * wTone());
      toneL.tune(hz, 16, sr);
      toneR.tune(hz * 1.005, 16, sr);
    }
    const w = rand() * 2 - 1;
    const v = rand() * 2 - 1;
    rClick.step(w);
    rHp.step(w);
    toneL.step(w);
    toneR.step(v);
    const e1 = Math.exp(-t / dClick);
    const dt2 = t - tooth2;
    const e2 = dt2 > 0 ? 0.35 * Math.exp(-dt2 / dClick) : 0;
    const ratchet = (rClick.bp * 1.4 + rHp.hp * 0.16) * (e1 + e2);
    const tEnv = Math.min(1, t / 0.002) * Math.exp(-t / dTone);
    l[i] = Math.tanh(ratchet + toneL.bp * toneGain * tEnv);
    r[i] = Math.tanh(ratchet * 0.94 + toneR.bp * toneGain * tEnv);
    if ((i + 1) % SLICE === 0) yield i + 1;
  }
  finishStereo(out, sr, dbToPeak(RUNG_DB[idx]), 0.025);
  yield n;
}

/**
 * Case ladder lock: bolt slammed home (LP 300 D 110 ms) under the chord f, 1.5 f, 2 f (noise
 * through resonances, D 300 to 1400 ms by rarity).
 * @param {Float32Array[]} out @param {number} sr @param {number} seed @param {number} [rarity]
 */
export function* caseLock(out, sr, seed, rarity = 0) {
  const [l, r] = out;
  const n = l.length;
  const idx = clamp(rarity | 0, 0, 4);
  const rand = makeRng(seed).next;
  const { kLen, kPitch } = spread(rand);
  const fBase = RUNG_FREQ[idx] * kPitch;
  const dChord = (LOCK_DECAY_MS[idx] / 1000) * kLen;
  const dBolt = 0.11 * kLen;
  const boltF = new SvFilter();
  const snapF = new SvFilter();
  boltF.tune(300 * kPitch, 0.72, sr);
  snapF.tune(1800 * kPitch, 0.85, sr);
  const notes = [
    { m: 1, q: 18, a: 1, svL: new SvFilter(), svR: new SvFilter(), w: wanderer(rand, 7.4, sr) },
    { m: 1.5, q: 18, a: 0.78, svL: new SvFilter(), svR: new SvFilter(), w: wanderer(rand, 9.6, sr) },
    { m: 2, q: 20, a: 0.62, svL: new SvFilter(), svR: new SvFilter(), w: wanderer(rand, 11.7, sr) },
  ];
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    if (i % STEP === 0) {
      for (const note of notes) {
        const hz = fBase * note.m * (1 + 0.012 * note.w());
        note.svL.tune(hz, note.q, sr);
        note.svR.tune(hz * 1.004, note.q, sr);
      }
    }
    const w = rand() * 2 - 1;
    const v = rand() * 2 - 1;
    boltF.step(w);
    snapF.step(w);
    const bolt = boltF.lp * 3.1 * (1 - Math.exp(-t / 0.002)) * Math.exp(-t / dBolt)
      + snapF.hp * 0.32 * Math.exp(-t / (0.006 * kLen));
    const cEnv = Math.min(1, t / 0.005) * Math.exp(-t / dChord);
    const chordGain = 15 * Math.sqrt(330 / fBase);
    let cl = 0;
    let cr = 0;
    for (const note of notes) {
      note.svL.step(w);
      note.svR.step(v);
      cl += note.svL.bp * note.a;
      cr += note.svR.bp * note.a;
    }
    l[i] = Math.tanh(bolt + cl * chordGain * cEnv);
    r[i] = Math.tanh(bolt + cr * chordGain * cEnv);
    if ((i + 1) % SLICE === 0) yield i + 1;
  }
  finishStereo(out, sr, dbToPeak(LOCK_DB[idx]), Math.min(0.18, (n / sr) * 0.12));
  yield n;
}

/**
 * UI move: single dry relay click N(2400, 9), D 8 ms.
 * @param {Float32Array[]} out @param {number} sr @param {number} seed
 */
export function* uiMove(out, sr, seed) {
  const [l, r] = out;
  const n = l.length;
  const rand = makeRng(seed).next;
  const { kLen, kPitch } = spread(rand);
  const f = new SvFilter();
  f.tune(2400 * kPitch, 9, sr);
  const d = 0.008 * kLen;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    f.step(rand() * 2 - 1);
    const y = Math.tanh(f.bp * 3.8 * (1 - Math.exp(-t / 0.0005)) * Math.exp(-t / d));
    l[i] = y;
    r[i] = y * 0.96;
  }
  finishStereo(out, sr, dbToPeak(WEAPON_SPECS.uiMove.db), 0.005);
  yield n;
}

/**
 * Shared two-click UI relay helper used by `uiSelect` and `uiBack`.
 * @param {Float32Array[]} out @param {number} sr @param {number} seed @param {number} f1 @param {number} q1 @param {number} f2 @param {number} q2 @param {number} db
 */
function* relayPair(out, sr, seed, f1, q1, f2, q2, db) {
  const [l, r] = out;
  const n = l.length;
  const rand = makeRng(seed).next;
  const { kLen, kPitch } = spread(rand);
  const sv1 = new SvFilter();
  const sv2 = new SvFilter();
  sv1.tune(f1 * kPitch, q1, sr);
  sv2.tune(f2 * kPitch, q2, sr);
  const at2 = 0.052 * kLen;
  const d = 0.01 * kLen;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const w = rand() * 2 - 1;
    sv1.step(w);
    sv2.step(w);
    const e1 = (1 - Math.exp(-t / 0.0005)) * Math.exp(-t / d);
    const dt2 = t - at2;
    const e2 = dt2 > 0 ? (1 - Math.exp(-dt2 / 0.0005)) * Math.exp(-dt2 / d) : 0;
    const y = Math.tanh((sv1.bp * e1 + sv2.bp * e2) * 3.8);
    l[i] = y;
    r[i] = y * 0.96;
  }
  finishStereo(out, sr, dbToPeak(db), 0.008);
  yield n;
}

/**
 * UI select: two dry relay clicks, N(1500, 8) then N(2300, 9).
 * @param {Float32Array[]} out @param {number} sr @param {number} seed
 */
export function* uiSelect(out, sr, seed) {
  yield* relayPair(out, sr, seed, 1500, 8, 2300, 9, WEAPON_SPECS.uiSelect.db);
}

/**
 * UI back: two dry relay clicks downward, N(2300, 9) then N(1500, 8).
 * @param {Float32Array[]} out @param {number} sr @param {number} seed
 */
export function* uiBack(out, sr, seed) {
  yield* relayPair(out, sr, seed, 2300, 9, 1500, 8, WEAPON_SPECS.uiBack.db);
}

/**
 * UI error: dull double thud.
 * @param {Float32Array[]} out @param {number} sr @param {number} seed
 */
export function* uiError(out, sr, seed) {
  const [l, r] = out;
  const n = l.length;
  const rand = makeRng(seed).next;
  const { kLen, kPitch } = spread(rand);
  const lp = new SvFilter();
  const res = new SvFilter();
  lp.tune(260 * kPitch, 0.8, sr);
  res.tune(170 * kPitch, 4, sr);
  const at2 = 0.078 * kLen;
  const d = 0.032 * kLen;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const w = rand() * 2 - 1;
    lp.step(w);
    res.step(w);
    const e1 = (1 - Math.exp(-t / 0.002)) * Math.exp(-t / d);
    const dt2 = t - at2;
    const e2 = dt2 > 0 ? 0.88 * (1 - Math.exp(-dt2 / 0.002)) * Math.exp(-dt2 / (d * 1.15)) : 0;
    const y = Math.tanh((lp.lp * 2.4 + res.bp * 1.8) * (e1 + e2) * 1.8);
    l[i] = y;
    r[i] = y * 0.96;
  }
  finishStereo(out, sr, dbToPeak(WEAPON_SPECS.uiError.db), 0.015);
  yield n;
}

/**
 * Cash coin: N(3150, 40), N(4720, 38), N(7300, 34), D 120 ms, two strikes 60 ms apart.
 * @param {Float32Array[]} out @param {number} sr @param {number} seed
 */
export function* cash(out, sr, seed) {
  const [l, r] = out;
  const n = l.length;
  const rand = makeRng(seed).next;
  const kLen = 0.96 + 0.08 * rand();
  const kPitch = 0.98 + 0.04 * rand();
  const at2 = 0.06 * kLen;
  const d = 0.12 * kLen;
  const partials = [
    { f: 3150 * kPitch, q: 40, a: 1.0, svL: new SvFilter(), svR: new SvFilter(), w: wanderer(rand, 8.2, sr) },
    { f: 4720 * kPitch, q: 38, a: 0.82, svL: new SvFilter(), svR: new SvFilter(), w: wanderer(rand, 10.6, sr) },
    { f: 7300 * kPitch, q: 34, a: 0.62, svL: new SvFilter(), svR: new SvFilter(), w: wanderer(rand, 12.1, sr) },
  ];
  const clink = new SvFilter();
  clink.tune(5200 * kPitch, 1.2, sr);
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    if (i % STEP === 0) {
      for (const p of partials) {
        const hz = p.f * (1 + 0.008 * p.w());
        p.svL.tune(hz, p.q, sr);
        p.svR.tune(hz * 1.003, p.q, sr);
      }
    }
    const w = rand() * 2 - 1;
    const v = rand() * 2 - 1;
    const e1 = Math.min(1, t / 0.001) * Math.exp(-t / d);
    const dt2 = t - at2;
    const e2 = dt2 > 0 ? 0.86 * Math.min(1, dt2 / 0.001) * Math.exp(-dt2 / d) : 0;
    const hit1 = Math.exp(-t / 0.004);
    const hit2 = dt2 > 0 ? 0.8 * Math.exp(-dt2 / 0.004) : 0;
    clink.step(w * (hit1 + hit2));
    let bl = 0;
    let br = 0;
    for (const p of partials) {
      p.svL.step(w);
      p.svR.step(v);
      bl += p.svL.bp * p.a;
      br += p.svR.bp * p.a;
    }
    const env = e1 + e2;
    l[i] = bl * 6.5 * env + clink.hp * 0.08;
    r[i] = br * 6.5 * env + clink.hp * 0.08;
    if ((i + 1) % SLICE === 0) yield i + 1;
  }
  finishStereo(out, sr, dbToPeak(WEAPON_SPECS.cash.db), 0.03);
  yield n;
}

/**
 * Shared relay + noise horn used by `beepCount` (N(520,30), N(1040,26), 160 ms) and `beepGo`
 * (octave up, 500 ms).
 * @param {Float32Array[]} out @param {number} sr @param {number} seed @param {number} baseHz @param {number} holdSec @param {number} db
 */
function* hornBeep(out, sr, seed, baseHz, holdSec, db) {
  const [l, r] = out;
  const n = l.length;
  const rand = makeRng(seed).next;
  const kPitch = 0.98 + 0.04 * rand();
  const relay = new SvFilter();
  relay.tune(2200 * kPitch, 5, sr);
  const h1L = new SvFilter();
  const h1R = new SvFilter();
  const h2L = new SvFilter();
  const h2R = new SvFilter();
  const w1 = wanderer(rand, 8.8, sr);
  const w2 = wanderer(rand, 11.2, sr);
  const endRel = 0.035;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    if (i % STEP === 0) {
      const d1 = kPitch * (1 + 0.008 * w1());
      const d2 = kPitch * (1 + 0.008 * w2());
      h1L.tune(baseHz * d1, 30, sr);
      h1R.tune(baseHz * d1 * 1.003, 30, sr);
      h2L.tune(baseHz * 2 * d2, 26, sr);
      h2R.tune(baseHz * 2 * d2 * 1.003, 26, sr);
    }
    const w = rand() * 2 - 1;
    const v = rand() * 2 - 1;
    relay.step(w);
    h1L.step(w);
    h1R.step(v);
    h2L.step(w);
    h2R.step(v);
    const click = relay.bp * 0.9 * Math.exp(-t / 0.004);
    const hornGain = 6 * Math.sqrt(520 / baseHz);
    const env = t < holdSec
      ? Math.min(1, t / 0.005) * (1 - 0.12 * (t / holdSec))
      : 0.88 * Math.exp(-(t - holdSec) / endRel);
    l[i] = Math.tanh(click + (h1L.bp + h2L.bp * 0.55) * hornGain * env);
    r[i] = Math.tanh(click * 0.94 + (h1R.bp + h2R.bp * 0.55) * hornGain * env);
    if ((i + 1) % SLICE === 0) yield i + 1;
  }
  finishStereo(out, sr, dbToPeak(db), 0.015);
  yield n;
}

/**
 * Countdown beep: relay with horn N(520, 30), N(1040, 26) for 160 ms.
 * @param {Float32Array[]} out @param {number} sr @param {number} seed
 */
export function* beepCount(out, sr, seed) {
  yield* hornBeep(out, sr, seed, 520, 0.16, WEAPON_SPECS.beepCount.db);
}

/**
 * Countdown GO: relay with horn an octave up N(1040, 30), N(2080, 26) for 500 ms.
 * @param {Float32Array[]} out @param {number} sr @param {number} seed
 */
export function* beepGo(out, sr, seed) {
  yield* hornBeep(out, sr, seed, 1040, 0.5, WEAPON_SPECS.beepGo.db);
}

/**
 * Police lock threat tick: hard buzz N(1900, 14) chopped at 60 Hz for 45 ms; `low` drops a fourth.
 * @param {Float32Array[]} out @param {number} sr @param {number} seed @param {boolean} [low]
 */
export function* threatTick(out, sr, seed, low = false) {
  const [l, r] = out;
  const n = l.length;
  const rand = makeRng(seed).next;
  const kPitch = 0.98 + 0.04 * rand();
  const baseHz = (low ? 1900 * 0.75 : 1900) * kPitch;
  const svL = new SvFilter();
  const svR = new SvFilter();
  const wBuzz = wanderer(rand, 10.3, sr);
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    if (i % STEP === 0) {
      const hz = baseHz * (1 + 0.01 * wBuzz());
      svL.tune(hz, 14, sr);
      svR.tune(hz * 1.004, 14, sr);
    }
    phase += 60 / sr;
    const chop = (phase % 1) < 0.55 ? 1 : 0.12;
    const env = t < 0.045 ? Math.min(1, t / 0.002) : Math.exp(-(t - 0.045) / 0.007);
    svL.step(rand() * 2 - 1);
    svR.step(rand() * 2 - 1);
    l[i] = Math.tanh(svL.bp * 4.5 * chop * env);
    r[i] = Math.tanh(svR.bp * 4.5 * chop * env);
  }
  finishStereo(out, sr, dbToPeak(WEAPON_SPECS.threatTick.db), 0.005);
  yield n;
}

/**
 * Wood breaker hit: three knocks N(240, 5), N(610, 6).
 * @param {Float32Array[]} out @param {number} sr @param {number} seed
 */
export function* breakerWood(out, sr, seed) {
  const [l, r] = out;
  const n = l.length;
  const rand = makeRng(seed).next;
  const { kLen, kPitch } = spread(rand);
  const knocks = [
    [0, 1.0],
    [0.14 * kLen, 0.78],
    [0.3 * kLen, 0.56],
  ];
  const f1 = new SvFilter();
  const f2 = new SvFilter();
  const tap = new SvFilter();
  const wWood = wanderer(rand, 8.6, sr);
  tap.tune(1100 * kPitch, 1.1, sr);
  const d = 0.036 * kLen;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    if (i % STEP === 0) {
      const drift = kPitch * (1 + 0.015 * wWood());
      f1.tune(240 * drift, 5, sr);
      f2.tune(610 * drift, 6, sr);
    }
    const w = rand() * 2 - 1;
    const v = rand() * 2 - 1;
    f1.step(w);
    f2.step(v);
    tap.step(w);
    let env = 0;
    let tEnv = 0;
    for (const [at, amp] of knocks) {
      const dt = t - at;
      if (dt >= 0) {
        env += amp * (1 - Math.exp(-dt / 0.0018)) * Math.exp(-dt / d);
        tEnv += amp * Math.exp(-dt / 0.006);
      }
    }
    const y = Math.tanh((f1.bp * 12 + f2.bp * 8) * env + tap.bp * 1.2 * tEnv);
    l[i] = y;
    r[i] = y * 0.96;
    if ((i + 1) % SLICE === 0) yield i + 1;
  }
  finishStereo(out, sr, dbToPeak(WEAPON_SPECS.breakerWood.db), 0.04);
  yield n;
}

/**
 * Steel breaker hit: groan N(180 > 110, 9), N(430 > 260, 8) with a crack.
 * @param {Float32Array[]} out @param {number} sr @param {number} seed
 */
export function* breakerSteel(out, sr, seed) {
  const [l, r] = out;
  const n = l.length;
  const rand = makeRng(seed).next;
  const { kLen, kPitch } = spread(rand);
  const g1 = new SvFilter();
  const g2 = new SvFilter();
  const crackF = new SvFilter();
  const gritF = new SvFilter();
  const wG = wanderer(rand, 7.9, sr);
  crackF.tune(2200 * kPitch, 1.1, sr);
  gritF.tune(1500 * kPitch, 0.9, sr);
  const dur = 0.5 * kLen;
  let grit = 0;
  const gFall = decay(0.003, sr);
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    if (i % STEP === 0) {
      const u = clamp(t / dur, 0, 1);
      const drift = kPitch * (1 + 0.015 * wG());
      g1.tune(lerp(180, 110, u) * drift, 9, sr);
      g2.tune(lerp(430, 260, u) * drift, 8, sr);
    }
    const w = rand() * 2 - 1;
    const v = rand() * 2 - 1;
    g1.step(w);
    g2.step(v);
    crackF.step(w);
    const crack = crackF.hp * 0.75 * (1 - Math.exp(-t / 0.0005)) * Math.exp(-t / (0.018 * kLen));
    const groanEnv = Math.min(1, t / 0.025) * (t < dur ? 1 - 0.35 * (t / dur) : Math.exp(-(t - dur) / 0.06));
    if (t > 0.03 && t < dur * 0.85 && rand() < 36 / sr) grit = 0.3 + 0.7 * rand();
    grit *= gFall;
    gritF.step(v * grit);
    l[i] = Math.tanh(crack + (g1.bp * 18 + g2.bp * 12) * groanEnv + gritF.bp * 0.5);
    r[i] = Math.tanh(crack * 0.94 + (g1.bp * 17 + g2.bp * 13) * groanEnv + gritF.bp * 0.5);
    if ((i + 1) % SLICE === 0) yield i + 1;
  }
  finishStereo(out, sr, dbToPeak(WEAPON_SPECS.breakerSteel.db), 0.04);
  yield n;
}

/**
 * Nitrous solenoid opening: valve slams and hisses open, N(5200, 3) over HP 2500, 90 ms.
 * @param {Float32Array[]} out @param {number} sr @param {number} seed
 */
export function* n2oOpen(out, sr, seed) {
  const [l, r] = out;
  const n = l.length;
  const rand = makeRng(seed).next;
  const kPitch = 0.95 + 0.1 * rand();
  const slamF = new SvFilter();
  const clickF = new SvFilter();
  const bandF = new SvFilter();
  const hpF = new SvFilter();
  slamF.tune(320 * kPitch, 0.75, sr);
  clickF.tune(1500 * kPitch, 2.2, sr);
  bandF.tune(5200 * kPitch, 3, sr);
  hpF.tune(2500 * kPitch, 0.72, sr);
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const w = rand() * 2 - 1;
    slamF.step(w);
    clickF.step(w);
    bandF.step(w);
    hpF.step(w);
    const slam = slamF.lp * 2.8 * (1 - Math.exp(-t / 0.001)) * Math.exp(-t / 0.018)
      + clickF.bp * 1.4 * Math.exp(-t / 0.005);
    const hissEnv = Math.min(1, t / 0.004) * (t < 0.09 ? 1 - 0.2 * (t / 0.09) : Math.exp(-(t - 0.09) / 0.015));
    const hiss = (bandF.bp * 1.2 + hpF.hp * 0.55) * hissEnv;
    const y = Math.tanh(slam + hiss);
    l[i] = y;
    r[i] = y * 0.96;
  }
  finishStereo(out, sr, dbToPeak(WEAPON_SPECS.n2oOpen.db), 0.01);
  yield n;
}

/**
 * Nitrous solenoid closing: purge that flutters shut in 300 ms (N(5200, 3) over HP 2500).
 * @param {Float32Array[]} out @param {number} sr @param {number} seed
 */
export function* n2oClose(out, sr, seed) {
  const [l, r] = out;
  const n = l.length;
  const rand = makeRng(seed).next;
  const kPitch = 0.95 + 0.1 * rand();
  const bandF = new SvFilter();
  const hpF = new SvFilter();
  bandF.tune(5200 * kPitch, 3, sr);
  hpF.tune(2500 * kPitch, 0.72, sr);
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const u = clamp(t / 0.3, 0, 1);
    phase += lerp(28, 12, u) / sr;
    const flutter = lerp(1, 0.12, (phase % 1) ** 0.7 * Math.min(1, t / 0.03));
    const env = Math.min(1, t / 0.005) * (t < 0.3 ? (1 - u) ** 1.15 : Math.exp(-(t - 0.3) / 0.015));
    const w = rand() * 2 - 1;
    const v = rand() * 2 - 1;
    bandF.step(w);
    hpF.step(v);
    l[i] = Math.tanh((bandF.bp * 1.25 + hpF.hp * 0.5) * flutter * env);
    r[i] = Math.tanh((bandF.bp * 1.15 + hpF.hp * 0.5) * flutter * env);
    if ((i + 1) % SLICE === 0) yield i + 1;
  }
  finishStereo(out, sr, dbToPeak(WEAPON_SPECS.n2oClose.db), 0.02);
  yield n;
}

/** @param {Float32Array[]} out @param {number} sr @param {number} seed */
export function* firecrackers(out, sr, seed) {
  const [l, r] = out;
  const n = l.length;
  const rand = makeRng(seed).next;
  const hpL = new SvFilter();
  const bpL = new SvFilter();
  const hpR = new SvFilter();
  const bpR = new SvFilter();
  hpL.tune(2100, 0.85, sr);
  bpL.tune(1450, 2.2, sr);
  hpR.tune(2400, 0.85, sr);
  bpR.tune(1750, 2.4, sr);
  let snapL = 0;
  let snapR = 0;
  let nextGap = Math.floor(0.01 * sr);
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const density = t < 0.2 ? 0.6 : t < 2.2 ? 1.0 : Math.max(0.15, (3.0 - t) / 0.8);
    if (i >= nextGap && t < 2.94) {
      const gap = (0.014 + rand() * 0.052) / Math.max(0.25, density);
      nextGap = i + Math.floor(gap * sr);
      const amp = 0.45 + 0.55 * rand();
      const pan = rand();
      snapL = Math.max(snapL, amp * (0.5 + 0.5 * pan));
      snapR = Math.max(snapR, amp * (1.0 - 0.5 * pan));
      bpL.tune(1100 + rand() * 1900, 1.8 + rand() * 1.4, sr);
      bpR.tune(1200 + rand() * 1800, 1.8 + rand() * 1.4, sr);
    }
    const w = rand() * 2 - 1;
    const v = rand() * 2 - 1;
    hpL.step(w * snapL);
    bpL.step(w * snapL);
    hpR.step(v * snapR);
    bpR.step(v * snapR);
    snapL *= Math.exp(-1 / (0.0045 * sr));
    snapR *= Math.exp(-1 / (0.0045 * sr));
    const tail = t < 2.9 ? 1 : Math.exp(-(t - 2.9) / 0.04);
    l[i] = Math.tanh((hpL.hp * 1.65 + bpL.bp * 1.15) * tail);
    r[i] = Math.tanh((hpR.hp * 1.65 + bpR.bp * 1.15) * tail);
    if ((i + 1) % SLICE === 0) yield i + 1;
  }
  finishStereo(out, sr, dbToPeak(WEAPON_SPECS.firecrackers.db), 0.02);
  yield n;
}
