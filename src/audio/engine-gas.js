/**
 * The gas in an engine, sample by sample: what the exhaust, the intake and the block sound like at a given speed and throttle. Every
 * cylinder has a volume, a pressure, a temperature and a mass of gas; valves open by crank angle and let it out; fuel burns over a stretch
 * of crank angle; pressure waves run both ways through the headers, collector, mufflers and tail pipe and come back from every joint. So a
 * V8 burbles because of its firing order, a boxer because of its unequal headers, and an idle is lumpy because burnt gas spoils the next
 * charge: none of it is painted on. Pure, like engine-dsp.js, which plays it.
 *
 * The method, the pipe and valve equations and the starting numbers of the engines are learned from Firing Order by Meenic
 * (https://github.com/Meenic/firing-order), a C++ simulator, rewritten here for a game that already knows its engine speed:
 *
 *   MIT License, Copyright (c) 2026 Meenic
 *
 *   Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the
 *   "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish,
 *   distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to
 *   the following conditions: The above copyright notice and this permission notice shall be included in all copies or substantial portions
 *   of the Software. THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE
 *   WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS
 *   BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN
 *   CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
 */

/**
 * @typedef {{
 *   fire: number[], bank: number[], header: number[], liters: number, stroke: number, squeeze: number, redline: number, idle: number,
 *   cam?: [number, number, number, number], breath?: number, burnVar?: number, diesel?: boolean, headerDia: number,
 *   exhaust: [number, number, number, number][], cross?: [number, number], steep?: number, hiss?: number, crackle?: number, bang?: number,
 *   runner?: number, plenum?: number, block?: [number, number, number], levels: [number, number, number], mix: [number, number, number]
 * }} GasSpec
 *
 * `fire` are the crank degrees each cylinder fires at, `bank` the exhaust it goes to, `header` its pipe to the collector (m). `cam` is when
 * the exhaust valve opens and closes and the intake valve opens and closes, in degrees after firing. `exhaust` is the way from the collector
 * out, each piece its length and width (m), the pitch above which its walls swallow the sound (Hz) and what it lets through. `cross` joins the
 * two banks after a piece, by a share. `steep` is how far loud waves pile up into a rasp, `crackle` how much
 * fuel burns in the pipes when the driver lifts off, `bang` how hard. `levels` make the exhaust, intake and block
 * equally loud at full throttle (`node tools/engine-levels.mjs` works them out), `mix` is how much of each is heard.
 */

const ATM = 101325;
const GAS = 287;
/** The heat capacity ratio of hot gas. */
const GAMMA = 1.33;
/** Joules in a kilogram of mixture, and of a diesel's air. */
const PETROL = 2.55e6;
const DIESEL = 1.75e6;
/** Steps of the volume and valve tables in the 720 degrees of a cycle. */
const TABLE = 1440;
/** The throttle never shuts all the way. */
const IDLE_AIR = 0.014;
const TAU = Math.PI * 2;

const clamp = (/** @type {number} */ v, /** @type {number} */ lo, /** @type {number} */ hi) => (v < lo ? lo : v > hi ? hi : v);

/** A pipe with a pressure wave running each way. */
class Pipe {
  /**
   * @param {number} sr @param {number} len @param {number} area @param {number} c speed of sound @param {number} rho density of the gas
   * @param {number} lossHz @param {number} gain @param {number} steep
   */
  constructor(sr, len, area, c, rho, lossHz, gain, steep) {
    this.z = (rho * c) / area;
    this.y = 1 / this.z;
    this.delay = Math.max(3, (len / c) * sr);
    let n = 16;
    while (n < this.delay * 1.5 + 16) n <<= 1;
    this.mask = n - 1;
    this.out = new Float32Array(n);
    this.back = new Float32Array(n);
    this.w = 0;
    this.loss = 1 - Math.exp((-TAU * lossHz) / sr);
    this.gain = gain;
    this.steep = steep * 8.9e-6;
    this.shift = 0;
    this.lpFar = 0;
    this.lpNear = 0;
    /** What arrives at the far end and at the engine's end. */
    this.far = 0;
    this.near = 0;
  }

  /** @param {number} speed of sound against that of a warm pipe: hot gas is faster */
  arrive(speed) {
    const { out, back, mask, w, gain, loss } = this;
    const d = this.delay / speed;
    // Loud crests run faster than troughs and catch up with them: the rasp.
    this.shift += 0.25 * (clamp(this.far * this.steep, -0.14, 0.14) - this.shift);
    let x = Math.max(1, d * (1 - this.shift));
    let i = x | 0;
    let f = x - i;
    this.lpFar += loss * (out[(w - i) & mask] * (1 - f) + out[(w - i - 1) & mask] * f - this.lpFar);
    this.far = this.lpFar * gain;
    x = Math.max(1, d);
    i = x | 0;
    f = x - i;
    this.lpNear += loss * (back[(w - i) & mask] * (1 - f) + back[(w - i - 1) & mask] * f - this.lpNear);
    this.near = this.lpNear * gain;
  }

  /** @param {number} out the wave sent on @param {number} back the wave sent toward the engine */
  send(out, back) {
    this.out[this.w & this.mask] = out;
    this.back[this.w & this.mask] = back;
    this.w = (this.w + 1) & 0x3fffffff;
  }
}

/** A band of the block that rings. */
class Ring {
  /** @param {number} sr @param {number} f @param {number} q */
  constructor(sr, f, q) {
    const w = (TAU * f) / sr;
    const a = Math.sin(w) / (2 * q);
    this.b = a / (1 + a);
    this.a1 = (-2 * Math.cos(w)) / (1 + a);
    this.a2 = (1 - a) / (1 + a);
    this.z1 = 0;
    this.z2 = 0;
  }

  /** @param {number} x */
  run(x) {
    const y = this.b * x + this.z1;
    this.z1 = -this.a1 * y + this.z2;
    this.z2 = -this.b * x - this.a2 * y;
    return y;
  }
}

export class GasEngine {
  /** @param {number} sampleRate @param {GasSpec} spec */
  constructor(sampleRate, spec) {
    const sr = sampleRate;
    this.sr = sr;
    this.dt = 1 / sr;
    this.spec = spec;
    this.seed = 0x9e3779b9;
    const n = spec.fire.length;
    const breath = spec.breath ?? 1;
    const steep = spec.steep ?? 1;
    const swept = (spec.liters * 1e-3) / n;
    const clearance = swept / (spec.squeeze - 1);
    const bore = Math.cbrt((4 * swept * spec.stroke) / Math.PI);
    this.piston = (Math.PI * bore * bore) / 4;
    const crank = swept / this.piston / 2;
    const rod = crank * 3.4;
    const [evo, evc, ivo, ivc] = spec.cam ?? [128, 374, 346, 588];
    this.evc = evc;
    this.ivc = ivc;
    const cam = (/** @type {number} */ a, /** @type {number} */ from, /** @type {number} */ to) => {
      const u = (a - from) / (to - from);
      if (u <= 0 || u >= 1) return 0;
      const s = Math.sin(Math.PI * u) ** 2;
      return s * (1.35 - 0.35 * s);
    };
    this.volume = new Float64Array(TABLE + 2);
    this.exhaustArea = new Float64Array(TABLE + 2);
    this.intakeArea = new Float64Array(TABLE + 2);
    for (let i = 0; i < TABLE + 2; i++) {
      const deg = (i * 720) / TABLE;
      const a = (deg * Math.PI) / 180;
      this.volume[i] = clearance + this.piston * (crank + rod - crank * Math.cos(a) - Math.sqrt(rod * rod - (crank * Math.sin(a)) ** 2));
      this.exhaustArea[i] = 0.12 * this.piston * breath * cam(deg, evo, evc);
      this.intakeArea[i] = 0.155 * this.piston * breath * cam(deg, ivo, ivc);
    }
    this.throttleArea = 0.085 * this.piston * n * breath * Math.max(1, 4 / n) ** 0.7;
    this.plenumVolume = (spec.plenum ?? 3) * 1e-3;
    this.sweptAll = swept;
    const headerArea = (Math.PI * spec.headerDia ** 2) / 4;
    this.cylinders = spec.fire.map((fire, i) => ({
      fire,
      bank: spec.bank[i % spec.bank.length],
      header: new Pipe(sr, spec.header[i % spec.header.length], headerArea, 610, 0.4, 14000, 0.985, steep),
      runner: new Pipe(sr, (spec.runner ?? 0.32) * (1 + 0.003 * this.either()), 0.28 * this.piston * breath, 345, 1.19, 6500, 1, 0),
      v: this.volume[0],
      p: ATM,
      t: 400,
      m: (ATM * this.volume[0]) / (GAS * 400),
      fresh: 0,
      back: 0,
      heat: 0,
      burnt: 0,
      from: 0,
      span: 50,
      burning: false,
      flow: 0,
      last: 0,
      power: 1,
      trim: 1 + 0.004 * this.either(),
    }));
    const banks = Math.max(...spec.bank) + 1;
    const tipDia = spec.exhaust[spec.exhaust.length - 1][1];
    this.banks = Array.from({ length: banks }, (_, b) => ({
      // A little longer on one side, so that two tail pipes do not sound like one.
      pipes: spec.exhaust.map(([len, dia, loss, gain]) => new Pipe(sr, len * (1 + (0.035 * b) / banks), (Math.PI * dia * dia) / 4, 546, 0.4, Math.min(loss, sr * 0.4), gain, steep)),
      cylinders: this.cylinders.filter((c) => c.bank === b),
      joint: 0,
      into: 0,
      tip: 0,
      noise: 0,
      rumble: 0,
      fuel: 0,
      pop: 0,
      tail: 0,
      rise: 0,
      size: 0,
      fade: 0.002,
    }));
    this.lp = {
      tip: 1 - Math.exp((-TAU * clamp((0.18 * 575 * 2) / tipDia, 800, 9000)) / sr),
      noise: 1 - Math.exp((-TAU * 3200) / sr),
      rumble: 1 - Math.exp((-TAU * 260) / sr),
      knock: 1 - Math.exp((-TAU * 700) / sr),
      tick: 1 - Math.exp((-TAU * 5500) / sr),
    };
    this.duct = new Pipe(sr, 0.45, this.throttleArea * 1.7, 345, 1.19, 7000, 0.97, 0);
    this.ductTip = 0;
    this.ductLp = 1 - Math.exp((-TAU * clamp((0.18 * 345) / Math.sqrt((this.throttleArea * 1.7) / Math.PI), 500, 6000)) / sr);
    this.inNoise = 0;
    this.rings = (spec.block ?? [850, 1900, 3600]).map((f, i) => new Ring(sr, f, i ? 3 : 2.2));
    this.knockLp = 0;
    this.tick = 0;
    this.tickLp = 0;
    this.plenum = spec.diesel ? ATM : ATM * 0.5;
    this.deg = 0;
    /** How hot the pipes are, 0 to 1: at once what the first load makes of them, then slowly. */
    this.warm = -1;
    this.cut = 0;
    this.lifted = 0;
    /** Each firing's thump as it leaves the tail pipe, 0 to about 1: struck as the exhaust valve opens, on its way as long as the pipes are and the body of the pulse takes to follow its front. */
    this.thump = 0;
    this.struck = 0;
    this.way = new Float32Array(Math.max(1, Math.round((spec.exhaust.reduce((s, p) => s + p[0], spec.header[0]) / 330) * sr)));
    this.wayAt = 0;
    this.evo = evo;
    /** What the last step sounded like: the exhaust, the intake and the block. */
    this.out = [0, 0, 0];
  }

  rand() {
    let x = this.seed;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.seed = x >>> 0;
    return this.seed / 4294967296;
  }

  either() {
    return this.rand() * 2 - 1;
  }

  bell() {
    return (this.rand() + this.rand() + this.rand() + this.rand() - 2) * 1.732;
  }

  /** Unburnt fuel that lights up in the pipes. @param {number} amount 0 to 1 */
  pop(amount) {
    const bank = this.banks[(this.rand() * this.banks.length) | 0];
    this.light(bank, 1 + 3 * amount);
  }

  /** @param {typeof this.banks[number]} bank @param {number} size */
  light(bank, size) {
    bank.size = size * (0.35 + 0.8 * this.rand()) * this.sweptAll * 1.2 * 55000;
    bank.pop = bank.tail = 1;
    bank.rise = 0;
    bank.fade = 0.003 + 0.007 * this.rand();
  }

  /**
   * Once a cycle, as a cylinder comes up to fire: how much heat this charge gives and when.
   * @param {typeof this.cylinders[number]} c @param {number} load @param {number} rpm @param {{ spark: number, rough: number }} state
   */
  arm(c, load, rpm, state) {
    const spec = this.spec;
    const n = clamp(rpm / spec.redline, 0, 1);
    const vary = spec.burnVar ?? 0.03;
    const misfire = this.rand() > state.spark;
    c.burning = false;
    c.power = 0;
    if (spec.diesel) {
      if (misfire) return;
      const full = c.fresh * DIESEL;
      c.heat = full * Math.min(1, 0.2 + 0.8 * load) * (1 + (vary + state.rough) * this.bell()) * c.trim;
      c.from = -9 - 7 * n;
      c.span = 62;
      c.burning = c.heat > 0;
      c.power = 0.7 + 0.3 * load;
      c.burnt = 0;
      c.fresh *= 1 - 0.9 * clamp(c.heat / Math.max(full, 1e-9), 0, 1);
      return;
    }
    const bank = this.banks[c.bank];
    // It crackles as it is lifted off, not all the way down.
    const crackle = (spec.crackle ?? 0) * clamp(1.4 - this.lifted, 0.08, 1);
    // Exhaust left in the cylinder slows the burn and now and then puts it out: the lumpy idle.
    const spoilt = clamp((1 - clamp(c.fresh / Math.max(c.m, 1e-9), 0, 1) - 0.16) / 0.4, 0, 1);
    const manifold = clamp(this.plenum / ATM, 0, 1);
    const unsteady = 1 - 0.65 * manifold;
    let strength = 1 - 0.45 * spoilt + (vary * unsteady * 1.4 + 0.16 * spoilt + state.rough) * this.bell();
    let late = 0;
    let fires = !misfire && this.rand() >= (spoilt - 0.62) * 0.9;
    if (fires && this.cut > 0) {
      // Lifted off at speed: most cylinders get no spark, a few burn so late that it goes down the pipe.
      if (this.rand() < crackle * 0.45 * this.cut) {
        late = 48 + 25 * this.rand();
        strength *= 0.95;
      } else if (this.rand() < this.cut) {
        bank.fuel += c.fresh * crackle * 0.6;
        fires = false;
      }
    } else if (!fires) bank.fuel += c.fresh * (0.01 + 0.04 * crackle);
    if (!fires) return;
    c.heat = c.fresh * PETROL * clamp(strength, 0.1, 1.25) * c.trim;
    c.from = -(9 + 17 * n + 6 * (1 - manifold) - 6 * spoilt) + late;
    c.span = 52 * (1 + 0.55 * spoilt) * (1 + 0.08 * unsteady * this.bell());
    c.burning = true;
    c.burnt = 0;
    c.power = clamp(strength, 0.1, 1.25);
    c.fresh *= 0.02;
  }

  /** The share of a charge that has burnt. @param {number} u how far through its span @param {number} load */
  burn(u, load) {
    if (!this.spec.diesel) return 1 - Math.exp(-6 * u * u * u);
    const clack = clamp(u / 0.085, 0, 1);
    const share = 0.34 - 0.2 * load;
    return share * clack * clack * (3 - 2 * clack) + (1 - share) * (1 - Math.exp(-4.6 * u));
  }

  /**
   * Gas through a valve between a cylinder and a pipe, solved for the end of the step so that it stays steady however wide the valve is.
   * Returns kg/s out of the cylinder; `this.toPipe` is the volume that enters the pipe.
   */
  valve(pc, tc, v, pp, tp, z, area) {
    if (pp < 0.1 * ATM) pp = 0.1 * ATM;
    const d = pc - pp;
    const out = d >= 0;
    const pu = out ? pc : pp;
    const tu = out ? tc : tp;
    const rho = pu / (GAS * tu);
    const grow = Math.min(6, pu / (out ? pp : pc)) * (out ? tp / tc : 1);
    const give = (GAMMA * pc * this.dt) / v;
    const zt = out ? z * grow + give : z + give * grow;
    const k = (2 * area * area) / rho;
    let u = 0.5 * (-k * zt + Math.sqrt(k * k * zt * zt + 4 * k * Math.abs(d)));
    u = Math.min(u, 0.67 * area * Math.sqrt(GAS * tu));
    if (!out) {
      this.toPipe = -u;
      return (-u * Math.max(0.1 * ATM, pp - z * u)) / (GAS * tp);
    }
    this.toPipe = u * grow;
    return u * rho;
  }

  /** Moves gas over a cylinder's edge, `rate` kg/s out. @param {typeof this.cylinders[number]} c @param {number} rate @param {number} tin @param {number} fresh */
  move(c, rate, tin, fresh) {
    const dm = rate * this.dt;
    if (dm >= 0) {
      const f = Math.min(0.5, dm / c.m);
      c.p -= (GAMMA * GAS * c.t * dm) / c.v;
      c.m *= 1 - f;
      c.fresh = Math.min(c.fresh * (1 - f), c.m * 0.97);
    } else {
      c.p -= (GAMMA * GAS * tin * dm) / c.v;
      c.m -= dm;
      c.fresh -= dm * fresh;
    }
    if (c.p < 3000) c.p = 3000;
    c.t = (c.p * c.v) / (c.m * GAS);
  }

  /**
   * One sample. `state.spark` is the share of charges that light, `state.rough` how unevenly they burn on top of the engine's own.
   * @param {number} rpm @param {number} load the throttle, 0 to 1 @param {number} boost bar @param {{ spark: number, rough: number }} state
   */
  step(rpm, load, boost, state) {
    const { dt, spec, volume, exhaustArea, intakeArea } = this;
    this.deg += rpm * 6 * dt;
    if (this.deg >= 720) this.deg -= 720;
    const omega = (rpm * TAU) / 60;
    const heat = clamp((load * rpm) / spec.redline, 0, 1);
    this.warm = this.warm < 0 ? heat : this.warm + (heat - this.warm) * dt * 1.2;
    const lifted = !spec.diesel && load < 0.03 && rpm > spec.idle * 2;
    this.lifted = lifted ? this.lifted + dt : 0;
    this.cut = clamp(this.cut + dt * (lifted ? 7 : load > 0.03 ? -40 : -4), 0, 1);
    const speed = 0.86 + 0.18 * this.warm;
    const wall = 1500 * this.piston * 2.2 * dt * (0.4 + omega * 2.2e-3);
    let knock = 0;
    let drawn = 0;
    this.struck -= this.struck * Math.min(1, (rpm * this.cylinders.length * dt) / (120 * 0.17));
    for (const c of this.cylinders) {
      let a = this.deg - c.fire;
      if (a < 0) a += 720;
      const ph = a > 360 ? a - 720 : a;
      if (c.last < -75 && ph >= -75) this.arm(c, load, rpm, state);
      const before = c.last < 0 ? c.last + 720 : c.last;
      if ((before < this.ivc && a >= this.ivc) || (before < this.evc && a >= this.evc && before > 90)) this.tick += (0.25 + rpm / spec.redline) ** 2 * (0.6 + 0.5 * this.rand());
      if (before < this.evo && a >= this.evo) this.struck = Math.max(this.struck, c.power);
      c.last = ph;
      const ti = (a * TABLE) / 720;
      const i = ti | 0;
      const f = ti - i;
      const v = volume[i] * (1 - f) + volume[i + 1] * f;
      const r = (v - c.v) / v;
      const was = c.p;
      c.p *= 1 - GAMMA * r + 0.5 * GAMMA * (GAMMA - 1) * r * r;
      let warmth = 0;
      if (c.burning && ph >= c.from) {
        const u = (ph - c.from) / c.span;
        const x = u >= 1 ? 1 : this.burn(u, load);
        if (u >= 1) c.burning = false;
        if (x > c.burnt) {
          warmth = c.heat * (x - c.burnt);
          c.burnt = x;
        }
      }
      c.t = (c.p * v) / (c.m * GAS);
      warmth -= wall * (0.25 + c.p * 4e-7) * (c.t - 460);
      c.p += ((GAMMA - 1) * warmth) / v;
      if (c.p < 3000) c.p = 3000;
      knock += c.p - was;
      c.v = v;

      const h = c.header;
      h.arrive(speed);
      c.flow = 0;
      const ax = exhaustArea[i] * (1 - f) + exhaustArea[i + 1] * f;
      if (ax > 1e-9) {
        // A charge that did not burn leaves cold and small: no bang.
        const rate = this.valve(c.p, c.t, v, ATM + 2 * h.near, clamp(c.t, 330, 850), h.z, ax);
        this.move(c, rate, 850, 0);
        c.flow = this.toPipe * (1 + 0.04 * (spec.hiss ?? 1) * this.either());
      }
      const q = c.runner;
      q.arrive(1);
      let pull = 0;
      const ai = intakeArea[i] * (1 - f) + intakeArea[i + 1] * f;
      if (ai > 1e-9) {
        const rate = this.valve(c.p, c.t, v, ATM + 2 * q.near, 315, q.z, ai);
        pull = this.toPipe;
        if (rate >= 0) {
          c.back += rate * dt * (1 - c.fresh / c.m);
          this.move(c, rate, 315, 1);
        } else {
          // It breathes its own exhaust back in first.
          const own = Math.min(c.back, -rate * dt) / Math.max(1e-12, -rate * dt);
          c.back -= own * -rate * dt;
          this.move(c, rate, 315 + 250 * own, 1 - own);
        }
      }
      const inBack = this.plenum - ATM - q.far;
      drawn += (q.far - inBack) * q.y;
      q.send(q.near + q.z * pull, inBack);
    }
    this.thump = this.way[this.wayAt];
    this.way[this.wayAt] = this.struck;
    this.wayAt = (this.wayAt + 1) % this.way.length;
    this.out[1] = this.intake(drawn, load, boost);
    this.out[0] = this.exhaust();
    this.out[2] = this.block(knock);
    return this.out;
  }

  /** The plenum, the throttle and the open end of the air duct. @param {number} drawn @param {number} load @param {number} boost */
  intake(drawn, load, boost) {
    const duct = this.duct;
    duct.arrive(1);
    const open = this.spec.diesel ? 1 : Math.min(1, IDLE_AIR + load ** 1.7);
    const outside = ATM + boost * 1e5 + 2 * duct.near;
    const rate = this.valve(this.plenum, 320, this.plenumVolume, outside, 310, duct.z, this.throttleArea * open);
    const u = this.toPipe;
    const up = rate >= 0 ? this.plenum : outside;
    this.plenum = clamp(this.plenum + ((1.4 * this.dt) / this.plenumVolume) * (drawn * this.plenum - (rate / Math.max(1e-3, up)) * GAS * 312 * up), 0.12 * ATM, 6 * ATM);
    this.inNoise += this.lp.noise * (this.either() - this.inNoise);
    this.ductTip += this.ductLp * (duct.far - this.ductTip);
    const back = -this.ductTip * 0.96;
    const heard = duct.far + back + this.inNoise * Math.abs(u) * duct.z * 0.018;
    duct.send(duct.near + duct.z * u, back);
    return heard * this.spec.levels[1];
  }

  /** The collectors, the pipes after them and what leaves the tail pipes. */
  exhaust() {
    const { banks, spec, lp, dt } = this;
    const count = spec.exhaust.length;
    const speed = 0.86 + 0.18 * this.warm;
    for (const b of banks) {
      for (const p of b.pipes) p.arrive(speed);
      const first = b.pipes[0];
      let num = first.y * first.near;
      let den = first.y;
      for (const c of b.cylinders) {
        num += c.header.y * c.header.far;
        den += c.header.y;
      }
      b.joint = (2 * num + this.afterfire(b)) / den;
      for (const c of b.cylinders) c.header.send(c.header.near + c.header.z * c.flow, b.joint - c.header.far);
      b.into = b.joint - first.near;
    }
    let heard = 0;
    for (let k = 0; k < count; k++) {
      if (k + 1 < count) {
        let mean = 0;
        for (const b of banks) {
          const p = b.pipes[k];
          const q = b.pipes[k + 1];
          b.joint = (2 * (p.y * p.far + q.y * q.near)) / (p.y + q.y);
          mean += b.joint / banks.length;
        }
        const share = spec.cross && spec.cross[0] === k ? spec.cross[1] : 0;
        for (const b of banks) {
          const p = b.pipes[k];
          const q = b.pipes[k + 1];
          const joint = b.joint + share * (mean - b.joint);
          const next = joint - q.near;
          p.send(b.into, joint - p.far);
          b.into = next;
        }
        continue;
      }
      for (const b of banks) {
        // The open end throws the low notes back upside down and lets the high ones out.
        const p = b.pipes[k];
        b.tip += lp.tip * (p.far - b.tip);
        const back = -b.tip * 0.88;
        b.noise += lp.noise * (this.either() - b.noise);
        b.rumble += lp.rumble * (b.noise - b.rumble);
        // A pop at the tip is a crack in the open air as well, which no muffler dulls.
        if (b.pop > 0.01) heard += (this.either() * b.pop * b.rise * 2.6 * (spec.bang ?? 1)) / spec.levels[0];
        heard += p.far + back + (b.noise - b.rumble) * Math.abs(p.far - back) * 0.009 * (spec.hiss ?? 1);
        p.send(b.into, back);
      }
    }
    // Dead still but for a breath: keeps the numbers from shrinking until they cost the processor dearly.
    return heard * spec.levels[0] + dt * 1e-12;
  }

  /** Unburnt fuel that catches in the hot pipe: a crack, not a thud, since the pocket shrinks as fast as it swells. */
  afterfire(b) {
    const { dt } = this;
    b.fuel -= b.fuel * dt * 1.6;
    if (b.pop < 0.02 && b.fuel > 0) {
      const f = b.fuel / (this.sweptAll * 1.2);
      if (f > 0.15 && this.warm > 0.12 && this.rand() < dt * Math.min(f, 6) * 7 * (0.15 + (this.spec.crackle ?? 0))) {
        this.light(b, Math.min(f, 4));
        b.fuel *= 0.35;
      }
    }
    if (b.tail <= 1e-4) return 0;
    b.pop -= (b.pop * dt) / b.fade;
    b.tail -= (b.tail * dt) / (b.fade * 4);
    b.rise += ((1 - b.rise) * dt) / 0.00012;
    return clamp(b.size * 1.25 * (b.pop - 0.25 * b.tail) * b.rise, -0.25, 0.6) * (this.spec.bang ?? 1) * (1 + 0.5 * this.either());
  }

  /** The block: each burn and each valve that shuts knocks on it. @param {number} knock */
  block(knock) {
    this.knockLp += this.lp.knock * (knock - this.knockLp);
    this.tickLp += this.lp.tick * (this.tick * (0.6 + this.either()) - this.tickLp);
    this.tick -= this.tick * Math.min(1, this.dt * 2600);
    const x = (knock - this.knockLp) * 2.2e-4 + this.tickLp * 2;
    return (this.rings[0].run(x) * 1.2 + this.rings[1].run(x) + this.rings[2].run(x) * 0.8) * this.spec.levels[2];
  }
}
