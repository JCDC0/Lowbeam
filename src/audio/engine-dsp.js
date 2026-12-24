/**
 * Engine sound, one voice, synthesized per sample. Pure: no Web Audio, no DOM, so Node can
 * test it and render it to a file. The AudioWorklet in engine-worklet.js is a thin shell
 * around `EngineVoice`.
 *
 * The engine itself is simulated (`GasEngine` in engine-gas.js): gas, valves, fire and the waves in the pipes, at the speed and throttle
 * the game says. This file holds the engines' numbers and adds what is not gas in a pipe: the turbo's whistle and blow-off, the gears, an
 * engine that breaks, and a recorder's level control, so an idle is heard and a full throttle does not clip.
 */

import { GasEngine } from './engine-gas.js';

/**
 * @typedef {{ cyl: number, gas: import('./engine-gas.js').GasSpec, whistle: number, whine: number, rough: number, felt: number, gain: number, flutter?: number }} VoiceSpec
 *
 * `rough` is how much the speed wavers, `felt` how much each firing is a thump of its own at low revs, `flutter` chops the blow-off, 0 to 1.
 */

/** Crank degrees of `n` even firings. @param {number} n */
const even = (n) => Array.from({ length: n }, (_, i) => (i * 720) / n);

/** @type {Record<string, VoiceSpec>} */
export const VOICES = {
  // Flat-four turbo: one side's headers are almost a meter longer, so its firings reach the collector late, in pairs.
  boxer: {
    cyl: 4, whistle: 1.4, whine: 0, rough: 0.014, felt: 1, gain: 1.5, flutter: 0.9,
    gas: {
      fire: even(4), bank: [0], header: [0.5, 0.58, 1.35, 1.48], liters: 2.5, stroke: 1.26, squeeze: 8.4, idle: 850, redline: 6900,
      burnVar: 0.06, headerDia: 0.044, exhaust: [[0.22, 0.055, 3500, 0.88], [1.9, 0.076, 6500, 0.97], [0.45, 0.165, 2600, 0.94], [0.45, 0.076, 7000, 0.97]],
      steep: 0.9, crackle: 0.6, levels: [0.000789, 0.0036, 0.276], mix: [1, 0.32, 0.18],
    },
  },
  // Cross-plane V8, firing order 1-8-4-3-6-5-7-2: each bank fires unevenly, and that is the burble.
  v8: {
    cyl: 8, whistle: 0, whine: 0, rough: 0.02, felt: 1, gain: 1.1,
    gas: {
      fire: even(8), bank: [0, 1, 1, 0, 1, 0, 0, 1], header: [0.62, 0.78, 0.55, 0.85, 0.7, 0.6, 0.9, 0.66], liters: 7.2, stroke: 1.12, squeeze: 10.5, idle: 750, redline: 6600,
      cam: [116, 386, 336, 600], burnVar: 0.06, headerDia: 0.046, exhaust: [[1.3, 0.07, 8000, 0.97], [0.9, 0.068, 7000, 0.97], [0.5, 0.15, 2600, 0.93], [0.75, 0.066, 7000, 0.97]],
      cross: [0, 0.35], steep: 1, crackle: 0.35, bang: 2.6, levels: [0.000718, 0.0158, 0.164], mix: [1, 0.3, 0.18],
    },
  },
  // The Hikari's turbo six: even firings through one narrow 1980s pipe, a dry rasp and a good deal of whistle.
  i6: {
    cyl: 6, whistle: 1.5, whine: 0.2, rough: 0.008, felt: 1, gain: 1, flutter: 0.5,
    gas: {
      fire: even(6), bank: [0], header: [0.446, 0.45, 0.454, 0.448, 0.452, 0.456], liters: 2.8, stroke: 1.0, squeeze: 9, idle: 850, redline: 7000,
      burnVar: 0.04, headerDia: 0.04, exhaust: [[0.18, 0.05, 4500, 0.86], [0.9, 0.062, 9000, 0.97], [0.3, 0.12, 4200, 0.94], [0.35, 0.056, 10000, 0.97]],
      steep: 1.35, hiss: 1.3, crackle: 0.5, levels: [0.00203, 0.0114, 0.19], mix: [1, 0.6, 0.24],
    },
  },
  // The Tsurugi's twin-turbo straight-six: unlike headers into a long wide pipe, deeper.
  i6tt: {
    cyl: 6, whistle: 0.8, whine: 0.12, rough: 0.01, felt: 1, gain: 1, flutter: 0.8,
    gas: {
      fire: even(6), bank: [0], header: [0.47, 0.462, 0.484, 0.466, 0.49, 0.474], liters: 3.8, stroke: 1.05, squeeze: 9, idle: 850, redline: 7800,
      burnVar: 0.045, headerDia: 0.044, exhaust: [[0.18, 0.055, 3500, 0.82], [2.1, 0.089, 4200, 0.97], [0.6, 0.18, 2200, 0.94], [0.8, 0.089, 5000, 0.97]],
      steep: 0.9, hiss: 0.7, crackle: 0.7, levels: [0.00268, 0.00561, 0.143], mix: [1, 0.4, 0.18],
    },
  },
  // V12: six a side, near equal headers, small cylinders that breathe well: a wail.
  v12: {
    cyl: 12, whistle: 0, whine: 0.45, rough: 0.003, felt: 0.95, gain: 1,
    gas: {
      fire: even(12), bank: [0, 1], header: [0.578, 0.58, 0.582, 0.579, 0.581, 0.583], liters: 6.5, stroke: 1.2, squeeze: 12, idle: 950, redline: 8500,
      cam: [124, 378, 344, 596], breath: 1.15, burnVar: 0.012, headerDia: 0.042, exhaust: [[1.1, 0.066, 10000, 0.98], [0.4, 0.13, 4500, 0.94], [0.55, 0.06, 10000, 0.98]],
      cross: [0, 0.2], steep: 1.15, crackle: 0.4, levels: [0.00048, 0.0111, 0.0597], mix: [1, 0.45, 0.18],
    },
  },
  // The Hachi's twin-cam four: no turbo, wide cams, four open throats and a short free pipe. It breathes loudly and sings to nine thousand.
  i4twin: {
    cyl: 4, whistle: 0, whine: 0.3, rough: 0.013, felt: 1, gain: 1,
    gas: {
      fire: even(4), bank: [0], header: [0.36, 0.375, 0.366, 0.38], liters: 1.6, stroke: 0.95, squeeze: 11, idle: 950, redline: 9200,
      cam: [118, 384, 336, 602], breath: 1.12, burnVar: 0.05, headerDia: 0.032, exhaust: [[0.3, 0.042, 14000, 0.97], [0.9, 0.046, 14000, 0.98], [0.2, 0.1, 7000, 0.95], [0.3, 0.044, 14000, 0.975]],
      steep: 2.4, hiss: 1.1, crackle: 0.55, levels: [0.00153, 0.01, 0.0992], mix: [1, 0.33, 0.25],
    },
  },
  // The Senko's two rotors: two firings a turn like a four, through ports that never quite close, so the idle stumbles ("brap") and the top is a buzz saw.
  rotary: {
    cyl: 4, whistle: 1.3, whine: 0.1, rough: 0.03, felt: 1, gain: 1.05, flutter: 0.7,
    gas: {
      fire: even(4), bank: [0], header: [0.3, 0.34, 0.3, 0.34], liters: 2.6, stroke: 0.8, squeeze: 9, idle: 950, redline: 8600,
      cam: [104, 408, 318, 616], burnVar: 0.17, headerDia: 0.05, exhaust: [[0.16, 0.06, 6000, 0.86], [1.7, 0.08, 9000, 0.97], [0.34, 0.15, 4500, 0.94], [0.4, 0.08, 11000, 0.97]],
      steep: 2.1, hiss: 1, crackle: 0.95, bang: 2.3, levels: [0.00169, 0.00911, 0.147], mix: [1, 0.36, 0.12],
    },
  },
  // The Suzaku's six behind one big turbo: smoother than the Tsurugi's, a long wide pipe, a whistle one hears coming and a fluttering blow-off.
  i6big: {
    cyl: 6, whistle: 1.9, whine: 0.1, rough: 0.009, felt: 1, gain: 1, flutter: 1,
    gas: {
      fire: even(6), bank: [0], header: [0.62, 0.6, 0.63, 0.61, 0.6, 0.62], liters: 3, stroke: 1, squeeze: 8.5, idle: 800, redline: 7800,
      burnVar: 0.05, headerDia: 0.045, exhaust: [[0.2, 0.07, 3200, 0.8], [2.4, 0.1, 5200, 0.97], [0.4, 0.17, 2800, 0.94], [0.5, 0.1, 6500, 0.97]],
      steep: 1.05, hiss: 0.9, crackle: 0.8, bang: 1.6, levels: [0.00185, 0.00584, 0.148], mix: [1, 0.44, 0.16],
    },
  },
  // The traffic's engines (traffic-voices.js), well muffled: a kei car's three, a family car's four, a truck's diesel six.
  i3: {
    cyl: 3, whistle: 0, whine: 0.25, rough: 0.02, felt: 0.95, gain: 1,
    gas: {
      fire: even(3), bank: [0], header: [0.35, 0.37, 0.36], liters: 0.66, stroke: 0.95, squeeze: 11, idle: 900, redline: 7500,
      burnVar: 0.05, headerDia: 0.032, exhaust: [[1.9, 0.038, 5000, 0.96], [0.4, 0.13, 2600, 0.92], [0.5, 0.036, 5000, 0.96]],
      crackle: 0, levels: [0.00197, 0.00877, 0.177], mix: [1, 0.5, 0.25],
    },
  },
  i4: {
    cyl: 4, whistle: 0, whine: 0.1, rough: 0.014, felt: 0.95, gain: 1,
    gas: {
      fire: even(4), bank: [0], header: [0.6, 0.64, 0.62, 0.66], liters: 2, stroke: 1, squeeze: 10.5, idle: 800, redline: 6800,
      burnVar: 0.04, headerDia: 0.04, exhaust: [[1.9, 0.054, 5000, 0.96], [0.5, 0.17, 2200, 0.92], [0.4, 0.05, 5000, 0.96]],
      crackle: 0, levels: [0.00126, 0.00569, 0.215], mix: [1, 0.4, 0.2],
    },
  },
  // Diesel: the fuel goes off with a clack, and the block rings with it.
  diesel: {
    cyl: 6, whistle: 0.35, whine: 0.5, rough: 0.012, felt: 0.95, gain: 1,
    gas: {
      fire: even(6), bank: [0], header: [0.4, 0.45, 0.5, 0.42, 0.48, 0.52], liters: 13, stroke: 0.81, squeeze: 16.5, idle: 600, redline: 2400, diesel: true,
      cam: [126, 372, 348, 580], burnVar: 0.05, headerDia: 0.055, exhaust: [[0.25, 0.08, 2600, 0.85], [2.2, 0.127, 5000, 0.97], [0.9, 0.26, 2200, 0.93], [1.6, 0.127, 5000, 0.97]],
      steep: 0.8, plenum: 12, block: [620, 1450, 2700], levels: [0.0017, 0.0252, 0.418], mix: [1, 0.3, 0.62],
    },
  },
};

const TAU = Math.PI * 2;
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

const BLOCK = 64;
/** How loud the level control plays an engine at full throttle. */
const LEVEL = 0.32;
const TILT = Math.tanh(0.3);

export class EngineVoice {
  /** @param {number} sampleRate @param {string} [voice] @param {boolean} [half] simulate at half the rate, for the cars around: half the work */
  constructor(sampleRate, voice = 'boxer', half = false) {
    this.sr = sampleRate;
    this.halved = half;
    this.setVoice(voice);
    this.rpm = 900;
    this.load = 0;
    this.boost = 0;
    this.limiter = false;
    this.on = true;
    this.target = { rpm: 900, load: 0, boost: 0, limiter: 0, on: 1, damage: 0, overrev: 0 };
    this.damage = 0;
    this.overrev = 0;
    this.blow = 0;
    this.clank = 0;
    this.stutter = 0;
    this.knock = 0;
    this.blowLp = 0;
    this.knockPhase = 0;
    this.clankPhase = 0;
    this.clankPhase2 = 0;
    this.level = 0;
    this.phase = 0;
    this.cycle = 0;
    this.seed = 0x9e3779b9;
    this.rpmWobble = 0;
    this.dull = 0;
    this.low = 0;
    this.gust = 0;
    this.rasp = 0;
    this.bite = 1;
    this.body = 0;
    this.offset = 0;
    this.loud = 0.004;
    this.leveled = 0.2;
    this.noiseLp = 0;
    this.whistlePhase = 0;
    this.whinePhase = 0;
    this.bov = 0;
    this.bovLp = 0;
    this.sinceBlock = BLOCK;
  }

  /** @param {string} name */
  setVoice(name) {
    this.v = VOICES[name] || VOICES.boxer;
    this.name = name;
    this.gas = new GasEngine(this.halved ? this.sr / 2 : this.sr, this.v.gas);
    /** What the gas is told: how many charges light and how unevenly they burn. */
    this.burn = { spark: 1, rough: 0 };
    this.half = false;
    /** Seconds until the pipes have filled: the rush of it is no engine, and it would hold the level down for seconds. */
    this.settling = 0.13;
    this.next = 0;
    this.prev = 0;
    this.flutterPhase = 0;
  }

  /**
   * Targets for the next blocks. Values are smoothed inside.
   * @param {{ rpm?: number, load?: number, boost?: number, limiter?: number | boolean, on?: number | boolean, damage?: number, overrev?: number }} p
   */
  set(p) {
    const t = this.target;
    if (p.rpm !== undefined) t.rpm = p.rpm;
    if (p.load !== undefined) t.load = clamp(p.load, 0, 1);
    if (p.boost !== undefined) t.boost = clamp(p.boost, 0, 1.4);
    if (p.limiter !== undefined) t.limiter = +p.limiter;
    if (p.on !== undefined) t.on = +p.on;
    if (p.damage !== undefined) t.damage = clamp(p.damage, 0, 1);
    if (p.overrev !== undefined) t.overrev = clamp(p.overrev, 0, 1);
  }

  /** Blow-off valve release: the hiss after lifting off at boost. @param {number} amount 0 to 1 */
  triggerBov(amount) {
    this.bov = Math.max(this.bov, amount);
  }

  /** A single exhaust pop, for upshifts and decel. @param {number} amount 0 to 1 */
  triggerPop(amount) {
    this.gas.pop(amount);
  }

  /** The engine blowing: a bang, a metal clank and a stumble. */
  triggerBlow() {
    this.blow = 1;
    this.clank = 1;
    this.stutter = 1;
  }

  rand() {
    let x = this.seed;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.seed = x >>> 0;
    return this.seed / 4294967296;
  }

  /** Smooths the targets. */
  updateBlock() {
    const dt = BLOCK / this.sr;
    const t = this.target;
    const k = (tau) => 1 - Math.exp(-dt / tau);
    this.rpm += (t.rpm - this.rpm) * k(0.03);
    this.load += (t.load - this.load) * k(0.05);
    this.boost += (t.boost - this.boost) * k(0.12);
    this.level += (t.on - this.level) * k(t.on > this.level ? 0.15 : 0.04);
    this.damage += (t.damage - this.damage) * k(0.15);
    this.overrev += (t.overrev - this.overrev) * k(0.08);
    this.stutter = Math.max(0, this.stutter - dt / 0.45);
    this.limiter = t.limiter > 0.5;
    this.rpmWobble += (this.rand() - 0.5 - this.rpmWobble * 0.4) * 0.35;
    // The limiter cuts the spark of three charges in four; a hurt engine misses some and burns the rest unevenly.
    this.burn.spark = (this.limiter && this.cycle & 1 ? 0 : 1) * (1 - 0.7 * this.damage);
    this.burn.rough = 0.8 * this.damage;
  }

  /** One sample of the engine: exhaust, intake and block, mixed as they are heard from outside. @param {number} rpm */
  engine(rpm) {
    const heard = this.gas.step(rpm, this.load, this.v.whistle ? this.boost : 0, this.burn);
    const m = this.v.gas.mix;
    return heard[0] * m[0] + heard[1] * m[1] + heard[2] * m[2];
  }

  /**
   * Fills `out` with mono samples.
   * @param {Float32Array} out @param {number} n
   */
  process(out, n = out.length) {
    const v = this.v;
    const sr = this.sr;
    const air = 1 - Math.exp((-TAU * 11000) / sr);
    const deep = 1 - Math.exp((-TAU * 170) / sr);
    const dc = 1 - Math.exp((-TAU * 38) / sr);
    for (let i = 0; i < n; i++) {
      if (this.sinceBlock >= BLOCK) {
        this.updateBlock();
        this.sinceBlock = 0;
      }
      this.sinceBlock++;
      const load = this.load;
      const rpm = this.rpm * (1 + v.rough * this.rpmWobble * (1.3 - load));
      this.phase += rpm / 120 / sr;
      if (this.phase >= 1) {
        this.phase -= 1;
        this.cycle++;
        if (this.damage > 0.02) this.knock = Math.max(this.knock, this.damage * (0.4 + 0.6 * this.rand()));
      }
      const white = this.rand() * 2 - 1;
      this.noiseLp += (white - this.noiseLp) * 0.3;

      let y;
      if (this.halved) {
        this.half = !this.half;
        if (this.half) {
          this.prev = this.next;
          this.next = this.engine(rpm);
          y = this.prev;
        } else y = (this.prev + this.next) / 2;
      } else y = this.engine(rpm);
      this.dull += air * (y - this.dull);
      this.low += dc * (this.dull - this.low);
      y = this.dull - this.low;
      if (this.settling > 0) {
        this.settling -= 1 / sr;
        y = 0;
      }
      // Felt, not only heard: at low revs the sound opens with each firing and shuts behind it, with a rasp on top.
      const slow = Math.min(1, Math.max(0, (4200 - rpm) / 3000));
      this.gust += (this.gas.thump - this.gust) * 0.12;
      const open = Math.min(1.2, this.gust) ** (1 + 0.8 * slow);
      const chop = v.felt * (0.2 + 0.77 * slow);
      this.rasp += (white - this.rasp) * 0.32;
      // The limiter kills one cycle and lets the next one fire: it stutters.
      this.bite += ((this.limiter && this.cycle & 1 ? 0.3 : 1) - this.bite) * 0.01;
      // A recorder's level control, as an engine's idle is thirty times quieter than its full throttle.
      const power = y * y;
      // Slow, and it does not make up for the limiter, or it would iron out the very thing that is heard.
      if (power > this.loud || !this.limiter) this.loud += (power > this.loud ? 0.0002 : 0.00002) * (power - this.loud);
      this.leveled += 0.002 * (Math.min(5, LEVEL * (Math.sqrt(this.loud) + 1e-4) ** -0.55) - this.leveled);
      y *= this.leveled * (0.54 + 0.46 * load + 2 * slow ** 4 * (1 - 0.5 * load)) * (1 - 0.35 * this.damage) * this.bite;
      // The ear stands nearer to a slow engine: less of the bass that is only pressure, more of the bark on it.
      this.body += deep * (y - this.body);
      y += slow * (1.6 * (y - this.body) - 0.35 * this.body);
      y = y * (1 + 0.9 * chop) * (1 - chop + chop * open) + this.rasp * open * open * v.felt * (0.03 + 0.2 * slow + 0.03 * load);
      // Pushed one way harder than the other, it growls and is heard on small speakers too.
      y = (Math.tanh(y * 2 + 0.3) - TILT) / 1.6;
      this.offset += dc * (y - this.offset);
      y -= this.offset;

      if (v.whistle) {
        const b = clamp(this.boost, 0, 1.3) / 1.3;
        this.whistlePhase += (TAU * (1400 + 2800 * b + (rpm / 8000) * 700)) / sr;
        if (this.whistlePhase > TAU) this.whistlePhase -= TAU;
        y += Math.sin(this.whistlePhase) * v.whistle * 0.085 * b * b * (0.5 + 0.5 * Math.min(1, rpm / 5000)) * (0.7 + 0.3 * white);
      }
      if (v.whine) {
        this.whinePhase += (TAU * (rpm / 60) * 7.3) / sr;
        if (this.whinePhase > TAU) this.whinePhase -= TAU;
        y += Math.sin(this.whinePhase) * v.whine * 0.035 * (0.35 + 0.65 * load) * Math.min(1, rpm / 3000);
      }

      if (this.knock > 0.002) {
        this.knockPhase += (TAU * (170 + 90 * this.knock)) / sr;
        if (this.knockPhase > TAU) this.knockPhase -= TAU;
        y += (Math.sin(this.knockPhase) * 0.5 + (white - this.noiseLp) * 0.5) * this.knock * 0.55;
        this.knock *= 0.9987;
      }
      if (this.overrev > 0.01) {
        // Valves floating and the whole engine screaming: a harsh rasp and more drive.
        y += (white - this.noiseLp) * this.overrev * 0.22;
        y *= 1 + 0.5 * this.overrev;
      }
      let crash = 0;
      if (this.blow > 0.001) {
        this.blowLp += (white - this.blowLp) * 0.09;
        crash += this.blowLp * this.blow * 8;
        this.blow *= 0.99988;
      }
      if (this.clank > 0.001) {
        this.clankPhase += (TAU * 640) / sr;
        this.clankPhase2 += (TAU * 1130) / sr;
        if (this.clankPhase > TAU) this.clankPhase -= TAU;
        if (this.clankPhase2 > TAU) this.clankPhase2 -= TAU;
        crash += (Math.sin(this.clankPhase) * 0.5 + Math.sin(this.clankPhase2) * 0.35) * this.clank * 0.5;
        this.clank *= 0.99955;
      }
      if (this.bov > 0.001) {
        this.bovLp += (white - this.bovLp) * 0.55;
        let hiss = (white - this.bovLp) * this.bov * 0.55;
        if (v.flutter) {
          // The compressor stalling against a shut throttle: the air chops, slower as it runs out.
          this.flutterPhase += (TAU * (13 + 17 * this.bov)) / sr;
          hiss = (hiss * 0.6 + this.bovLp * this.bov * 0.8) * (1 - v.flutter * (0.5 + 0.5 * Math.sin(this.flutterPhase)));
        }
        y += hiss;
        this.bov *= 0.99992;
      }

      y = Math.tanh(y * 1.25 * v.gain) * this.level * (1 - 0.85 * this.stutter * (0.5 + 0.5 * Math.sin(this.cycle * 2.7)));
      out[i] = (y + Math.tanh(crash)) * 0.62;
    }
    return out;
  }
}
