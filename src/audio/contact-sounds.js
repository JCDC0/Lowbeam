/**
 * Plays the sounds of cars that touch or nearly do (contact-samples.js) on the graph of `AudioSystem` (audio.js), through the camera
 * low-pass like the tires: crashes, a body scraping along a wall or another car, and the air of a passing car.
 */

import { clamp } from '../core/mathx.js';
import { makeRng } from '../core/rng.js';
import { crash, passLead, scrape, whoosh } from './contact-samples.js';
import { clutterSample } from './clutter-samples.js';
import { passbyGain } from './passby.js';
import { heardAt } from './hearing.js';

/** @typedef {{ slide: number, side: number }} Rub how fast the car slides along what it touches, m/s, and on which side: 1 is its left */

const LEVEL = { crash: 1.75, scrape: 1.15, pass: 1.6, land: 1.1, clutter: 0.95 };
const CLUTTER_KINDS = /** @type {const} */ (['tin', 'wood', 'plastic']);
const CLUTTER_GAP = 0.04;
/** How hard the crashes kept ready are, and how many of each. */
const FORCES = [0.1, 0.5, 1];
const TAKES = 2;
/** The passes kept: by the nearest of these speeds (m/s) and distances (m). */
const SPEEDS = [8, 14, 22, 33, 50, 75];
const DISTANCES = [2, 4, 8];
/** Within this many seconds of a crash only a harder one is heard: a car against a wall strikes it many times a second. */
const GAP = 0.13;
/** Milliseconds between the sounds made ahead: each takes up to 30. */
const PREPARE = 60;

/** A blow's force, 0 to 1, by the closing speed in m/s. @param {number} speed */
export const forceOf = (speed) => clamp((speed - 1.5) / 20, 0, 1) ** 0.75;

/** How loud a slide is, 0 to 1. @param {number} slide m/s */
export const rubLevel = (slide) => clamp((slide - 1) / 16, 0, 1) ** 0.7;

/** @param {number[]} list @param {number} v */
const nearest = (list, v) => list.reduce((a, b) => (Math.abs(b - v) < Math.abs(a - v) ? b : a));

export class ContactSounds {
  /** @param {import('./audio.js').AudioSystem} au @param {{ g: (v?: number) => GainNode, bq: (type: BiquadFilterType, f: number, q?: number) => BiquadFilterNode }} kit */
  constructor(au, { g, bq }) {
    this.au = au;
    const c = au.ctx;
    /** Sounds made so far, by name. @type {Map<string, AudioBuffer>} */
    this.made = new Map();
    /** What is still to be made, one after another while the menu is up, so that nothing waits for it. @type {(() => void)[]} */
    this.todo = [];
    for (const on of ['car', 'wall']) for (const force of FORCES) for (let k = 0; k < TAKES; k++) this.todo.push(() => this.crashOf(on, force, k));
    for (const speed of SPEEDS) for (const dist of DISTANCES) this.todo.push(() => this.passOf(speed, dist, false, 0));
    for (const speed of SPEEDS) for (const dist of DISTANCES) this.todo.push(() => this.passOf(speed, dist, true, 0));
    for (const kind of CLUTTER_KINDS) for (let k = 0; k < TAKES; k++) this.todo.push(() => this.clutterOf(kind, k));
    const next = () => {
      this.todo.shift()?.();
      if (this.todo.length) setTimeout(next, PREPARE);
    };
    setTimeout(next, PREPARE);
    this.out = g(0);
    this.tone = bq('lowpass', 6000, 0.5);
    this.side = c.createStereoPanner ? c.createStereoPanner() : g(1);
    this.out.connect(this.tone).connect(this.side).connect(au.bus.view);
    /** @type {AudioBufferSourceNode | null} */
    this.src = null;
    this.level = 0;
    this.last = { at: -1, speed: 0 };
    this.clutterAt = -1;
  }

  /** @param {string} name @param {() => Float32Array[]} make */
  keep(name, make) {
    let buf = this.made.get(name);
    if (!buf) {
      const data = make();
      buf = this.au.ctx.createBuffer(data.length, data[0].length, this.au.ctx.sampleRate);
      data.forEach((d, i) => /** @type {AudioBuffer} */ (buf).getChannelData(i).set(d));
      this.made.set(name, buf);
    }
    return buf;
  }

  /** @param {string} on @param {number} force @param {number} take */
  crashOf(on, force, take) {
    return this.keep(`crash ${on} ${force} ${take}`, () => [crash(this.au.ctx.sampleRate, 11 + take * 37 + force * 100, force, on === 'wall')]);
  }

  /** @param {import('./clutter-samples.js').ClutterSoundKind} kind @param {number} take */
  clutterOf(kind, take) {
    return this.keep(`clutter ${kind} ${take}`, () => [clutterSample(this.au.ctx.sampleRate, 307 + take * 53 + kind.charCodeAt(0) * 19, kind)]);
  }

  /**
   * Plays a noise-based clutter break sound through `heardAt`.
   * @param {import('./clutter-samples.js').ClutterSoundKind} kind @param {number} pan @param {number} speed @param {number} t
   * @param {{ d?: number, seen?: boolean }} [opts]
   */
  clutter(kind, pan, speed, t, opts = {}) {
    if (t < this.clutterAt + CLUTTER_GAP) return;
    const d = opts.d ?? 0;
    const seen = d <= 8 ? true : (opts.seen ?? true);
    const far = d > 0 || !seen;
    const h = far ? heardAt(d, seen, 1) : { gain: 1, tone: 0, late: 0, room: 0.08 };
    if (h.gain < 0.01) return;
    this.clutterAt = t;
    const take = Math.floor(Math.random() * TAKES);
    const intensity = clamp(0.45 + speed / 35, 0.45, 1.0);
    const rate = 0.9 + 0.2 * Math.random();
    this.play(this.clutterOf(kind, take), t + h.late, {
      gain: LEVEL.clutter * intensity * h.gain,
      rate,
      pan: d < 4 ? 0 : pan * 0.75,
      tone: far ? h.tone : 0,
      room: h.room,
    });
  }

  /** @param {number} speed @param {number} dist @param {boolean} heavy @param {1 | -1 | 0} side 0 only makes it, for both sides */
  passOf(speed, dist, heavy, side) {
    /** @type {Float32Array[] | null} */
    let ears = null;
    const make = (/** @type {number} */ s) => () => {
      ears ??= whoosh(this.au.ctx.sampleRate, Math.round(speed * 10 + dist), speed, dist, heavy);
      return s < 0 ? ears : [ears[1], ears[0]];
    };
    const name = (/** @type {number} */ s) => `pass ${speed} ${dist} ${heavy} ${s}`;
    const left = this.keep(name(-1), make(-1));
    const right = this.keep(name(1), make(1));
    return side > 0 ? right : left;
  }

  /**
   * @param {AudioBuffer} buf @param {number} t @param {{ gain: number, rate?: number, pan?: number, tone?: number, from?: number, room?: number }} o `tone` is a low-pass in Hz, `from` skips the first seconds
   */
  play(buf, t, { gain, rate = 1, pan = 0, tone = 0, from = 0, room = 0 }) {
    const c = this.au.ctx;
    const src = c.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate;
    const out = c.createGain();
    out.gain.value = gain;
    /** @type {AudioNode} */
    let last = src.connect(out);
    if (tone) {
      const f = c.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = tone;
      f.Q.value = 0.5;
      last = last.connect(f);
    }
    if (pan && c.createStereoPanner) {
      const p = c.createStereoPanner();
      p.pan.value = clamp(pan, -1, 1);
      last = last.connect(p);
    }
    last.connect(this.au.bus.view);
    if (room > 0 && this.au.room) {
      const send = c.createGain();
      send.gain.value = room;
      out.connect(send).connect(this.au.room.in);
    }
    src.start(t, from);
  }

  /** @param {number} speed m/s @param {number} pan @param {'car' | 'wall' | 'ground'} on @param {number} t @param {{ d?: number, seen?: boolean }} [opts] */
  crash(speed, pan, on, t, opts = {}) {
    const d = opts.d ?? 0;
    const seen = d <= 8 ? true : (opts.seen ?? true);
    const far = d > 0 || !seen;
    const h = far ? heardAt(d, seen, 1) : { gain: 1, tone: 0, late: 0, room: 0 };
    if (h.gain < 0.01) return;
    // By how loud they are: one far off must not swallow the player's own.
    const loud = speed * h.gain;
    if (t < this.last.at + GAP && loud < this.last.speed * 1.4) return;
    this.last = { at: t, speed: loud };
    const force = forceOf(speed);
    const take = Math.floor(Math.random() * TAKES);
    const rate = 0.9 + 0.2 * Math.random();
    // A landing is the weight on the springs: the same blow, with the metal kept out.
    if (on === 'ground') {
      const baseTone = 420 + 900 * force;
      this.play(this.crashOf('wall', FORCES[0], take), t + h.late, {
        gain: LEVEL.land * (0.35 + 0.65 * force) * h.gain,
        rate: 0.7 * rate,
        pan: d < 4 ? 0 : pan * 0.7,
        tone: far ? Math.min(baseTone, h.tone) : baseTone,
        room: h.room,
      });
      return;
    }
    const near = nearest(FORCES, force);
    const baseTone = 2600 + 15000 * force;
    this.play(this.crashOf(on, near, take), t + h.late, {
      gain: LEVEL.crash * (0.22 + 0.78 * force) * h.gain,
      rate: rate * (1 + 0.25 * (near - force)),
      pan: d < 4 ? 0 : pan * 0.7,
      tone: far ? Math.min(baseTone, h.tone) : baseTone,
      room: h.room,
    });
  }

  /** The car slides along something, or no longer does. @param {Rub | null} rub @param {number} dt @param {number} t */
  rub(rub, dt, t) {
    const want = rub ? rubLevel(rub.slide) : 0;
    // It lets go more slowly than it grips: the touches of a car pressed to a wall come and go within a few frames.
    this.level += (want - this.level) * (1 - Math.exp(-dt / (want > this.level ? 0.02 : 0.13)));
    if (this.level < 0.01) {
      if (this.src) {
        this.out.gain.setTargetAtTime(0, t, 0.02);
        this.src.stop(t + 0.15);
        this.src = null;
      }
      return;
    }
    if (!this.src) {
      const c = this.au.ctx;
      this.src = c.createBufferSource();
      this.src.buffer = this.keep('scrape', () => [scrape(c.sampleRate, 11)]);
      this.src.loop = true;
      this.src.connect(this.out);
      this.src.start(t, Math.random() * 2);
    }
    this.out.gain.setTargetAtTime(this.level * LEVEL.scrape, t, 0.015);
    if (!rub) return;
    this.src.playbackRate.setTargetAtTime(0.62 + 0.55 * clamp(rub.slide / 45, 0, 1), t, 0.06);
    this.tone.frequency.setTargetAtTime(1500 + 230 * Math.min(45, rub.slide), t, 0.06);
    if ('pan' in this.side) this.side.pan.setTargetAtTime(-0.6 * rub.side, t, 0.05);
  }

  /** @param {import('./passby.js').PassByEvent} ev @param {number} t */
  pass(ev, t) {
    const gain = passbyGain(ev.speed, ev.dist, ev.heavy);
    if (gain < 0.02) return;
    const speed = nearest(SPEEDS, ev.speed);
    const rate = clamp(ev.speed / speed, 0.8, 1.25);
    this.play(this.passOf(speed, nearest(DISTANCES, ev.dist), ev.heavy, ev.side < 0 ? -1 : 1), t, {
      gain: LEVEL.pass * gain, rate, from: Math.max(0, passLead(speed) - ev.in * rate),
    });
  }
}
