/**
 * What a breaking car sounds like: fire, explosions, bursting tires, a flat slapping round, a rim on the road, wheels and
 * panels that hit the ground, the starter and an engine that ticks as it cools. The numbers at the top are pure; the
 * `DamageSounds` below plays them on the graph of `AudioSystem` (audio.js), through the camera low-pass like the tires.
 */

import { clamp } from '../core/mathx.js';
import { AFTER_DB, AFTER_STARTS, BODY_NAMES, DOUBLE_GAP, afterSteps, blastPlan, bodySteps, chuff, crunch, doubleBigSteps, doublePopSteps, drip, knock, leak, pop, whole } from './damage-samples.js';
import { leaking } from '../vehicles/strain.js';
import { HEAR_OUT, heardAt } from './hearing.js';
import { panOf } from './traffic-voices.js';

/** How far each is heard, meters. */
export const HEARD = { blast: HEAR_OUT, fire: 85, scrape: 120, part: 90 };
/** Milliseconds a frame may lose to the making of a sound. */
export const SLICE_MS = 4;
/** Soon, when the page has nothing better to do; Safari has no requestIdleCallback. @param {() => void} fn */
export function whenIdle(fn) {
  if (globalThis.requestIdleCallback) globalThis.requestIdleCallback(fn, { timeout: 50 });
  else setTimeout(fn, 20);
}
/** Seconds between two parts heard landing, so a shower of them stays a clatter. */
const PART_GAP = 0.045;
/** Blast gain calibrated so a car blast (-1 dB sample peak) at 10 m matches the previous loudness. */
const LEVEL = { roar: 1.7, crackle: 3.2, flap: 0.8, scrape: 1.25, grind: 0.12, steam: 0.1, blast: 3.9, pop: 1.6, leak: 0.95, knock: 0.62, drip: 0.3, chuff: 0.6, part: 1.7 };
/** How far the engine and the rest step back for a blast right here, dB. */
const ROOM = { blast: 10 };
/** Seconds after a burst before the flat is heard slapping: first the burst and the rush of air. */
const FLAP_AFTER = 1.1;

/** How bright a fire's roar is at rest, Hz. */
const FIRE_TONE = 620;

/** @typedef {{ x: number, y?: number, z: number, power?: number }} Source */
/** @typedef {{ x: number, z: number, yaw: number }} Ear */
/** @typedef {import('./damage-samples.js').BlastKind} BlastKind */
/** @typedef {import('./damage-samples.js').BodyName} BodyName */
/** @typedef {'glass' | 'parts' | 'fire' | 'dirt'} BakedAfterName */
/** @typedef {{ kind: 'body' | 'after' | 'doublePop' | 'doubleBig', name: string, i: number, steps: Generator<number, Float32Array> }} BlastJob */
/** `shape` is how it looks, if it is seen (traffic/blasts.js). @typedef {{ seen?: boolean, size?: number, town?: boolean, shape?: import('../traffic/blasts.js').BlastShape }} BlastOpts */

/** What each of the ways a car goes up sounds like. @type {Partial<Record<import('../traffic/blasts.js').BlastShape, BodyName>>} */
export const SHAPE_BODY = { mushroom: 'crump', jets: 'tear', fountain: 'snap', double: 'double', soot: 'whoomp' };

const BAKED_AFTERS = /** @type {const} */ (['glass', 'parts', 'fire', 'dirt']);
const TAKES = 2;

/** Loudness by distance: whole within a few meters, nothing at `range`. @param {number} d @param {number} range @param {number} near m at which it is halved */
export function fade(d, range, near) {
  return d >= range ? 0 : (1 / (1 + d / near)) * (1 - d / range);
}

/**
 * The fires as one voice: how loud, and from which side.
 * @param {Source[]} fires @param {Ear} ear @returns {{ gain: number, pan: number }}
 */
export function fireHeard(fires, ear) {
  let gain = 0;
  let pan = 0;
  for (const f of fires) {
    const d = Math.hypot(f.x - ear.x, f.z - ear.z);
    const g = fade(d, HEARD.fire, 9) * Math.min(1, f.power ?? 1);
    gain += g;
    // One's own fire is all round.
    if (d > 3) pan += g * panOf(ear, f.x, f.z);
  }
  return { gain: Math.min(1.2, gain), pan: gain ? clamp(pan / gain, -1, 1) : 0 };
}

/**
 * What the player's bad wheels do: the slap of a flat, once a turn (`rate` Hz), and the rims on the road.
 * @param {{ tires: string[], speed: number, contact: boolean }} s @param {number} [radius] of a wheel
 */
export function wheelsHeard(s, radius = 0.33) {
  const flat = s.tires.filter((t) => t === 'flat').length;
  const gone = s.tires.filter((t) => t === 'gone').length;
  if (!s.contact || (!flat && !gone)) return { flap: 0, rate: 1, scrape: 0 };
  return {
    flap: flat ? clamp(s.speed / 14, 0, 1) * (0.65 + 0.35 * Math.min(1, flat / 2)) : 0,
    rate: clamp(s.speed / (2 * Math.PI * radius), 1, 26),
    // A bare rim always grinds, a flat's only once it runs on it fast.
    scrape: Math.min(1, clamp(s.speed / 22, 0, 1) * (0.7 * Math.min(1.4, gone)) + (flat ? 0.3 * clamp((s.speed - 15) / 25, 0, 1) : 0)),
  };
}

/** The loudest wreck sliding on its rims. @param {{ x: number, z: number, speed: number }[]} wrecks @param {Ear} ear */
export function wrecksHeard(wrecks, ear) {
  let best = { gain: 0, pan: 0, speed: 0 };
  for (const w of wrecks) {
    const gain = fade(Math.hypot(w.x - ear.x, w.z - ear.z), HEARD.scrape, 12) * clamp(w.speed / 18, 0, 1);
    if (gain > best.gain) best = { gain, pan: panOf(ear, w.x, w.z), speed: w.speed };
  }
  return best;
}

/** Maps a vehicle kind id to its blast category. @param {string} [kindId] @returns {BlastKind} */
export function blastKindOf(kindId = '') {
  if (kindId === 'tanker') return 'tank';
  if (kindId === 'truck' || kindId === 'semi' || kindId === 'bus' || kindId === 'garbage' || kindId === 'firetruck' || kindId === 'police-heavy' || kindId === 'police-swat' || kindId === 'police-apc') return 'heavy';
  return 'car';
}

export class DamageSounds {
  /**
   * @param {import('./audio.js').AudioSystem} au
   * @param {{ g: (v?: number) => GainNode, bq: (type: BiquadFilterType, f: number, q?: number) => BiquadFilterNode, loop: (b: AudioBuffer) => AudioBufferSourceNode, lfo: (type: OscillatorType, f: number, depth: number, to: AudioParam) => OscillatorNode, pink: AudioBuffer, white: AudioBuffer, crackle: AudioBuffer }} kit
   */
  constructor(au, { g, bq, loop, lfo, pink, white, crackle }) {
    this.au = au;
    const c = au.ctx;
    const pan = () => (c.createStereoPanner ? c.createStereoPanner() : g(1));
    // Fire: a low roar that never burns evenly, and wood-like crackle over it.
    const flutter = g(0.62);
    lfo('sine', 2.3, 0.2, flutter.gain);
    lfo('triangle', 5.9, 0.13, flutter.gain);
    lfo('sine', 0.7, 0.12, flutter.gain);
    this.fireTone = bq('lowpass', FIRE_TONE, 0.6);
    this.roar = g(0);
    this.crackle = g(0);
    this.firePan = pan();
    loop(pink).connect(this.fireTone).connect(flutter).connect(this.roar).connect(this.firePan);
    loop(crackle).connect(bq('bandpass', 1900, 0.5)).connect(this.crackle).connect(this.firePan);
    this.firePan.connect(au.bus.loops);
    // A flat: a saw opens the noise at once and lets it fall, so each turn is a slap.
    const slap = g(0.42);
    this.flapRate = lfo('sawtooth', 8, -0.42, slap.gain);
    this.flap = g(0);
    loop(pink).connect(bq('lowpass', 260, 1.1)).connect(slap);
    // The rubber's own smack, which cuts through the engine.
    loop(white).connect(bq('bandpass', 760, 1.4)).connect(g(0.5)).connect(slap);
    slap.connect(this.flap).connect(au.bus.view);
    this.rims = [0, 1].map(() => {
      // Steel on asphalt: two hard bands of noise and a buzz under them.
      const out = g(0);
      const side = pan();
      const low = bq('bandpass', 1750, 5);
      const high = bq('bandpass', 3400, 7);
      const src = loop(white);
      src.connect(low).connect(out);
      src.connect(high).connect(g(0.7)).connect(out);
      loop(crackle).connect(bq('highpass', 2400, 0.7)).connect(g(0.5)).connect(out);
      const buzz = c.createOscillator();
      buzz.type = 'sawtooth';
      buzz.frequency.value = 310;
      buzz.start();
      buzz.connect(bq('bandpass', 1250, 2)).connect(g(LEVEL.grind / LEVEL.scrape)).connect(out);
      out.connect(side).connect(au.bus.view);
      return { out, side, low, high, buzz };
    });
    this.steam = g(0);
    loop(white).connect(bq('highpass', 4600, 0.6)).connect(this.steam).connect(au.bus.view);
    /** What the wheels, the key and the engine were the last frame. @type {string[]} */
    this.tires = ['ok', 'ok', 'ok', 'ok'];
    this.ignition = true;
    this.tickAt = 0;
    this.partAt = -1;
    this.flatAt = -10;
    /** @type {Record<BodyName, (AudioBuffer | null)[]>} */
    this.bodies = {
      snap: [null, null],
      whoomp: [null, null],
      double: [null, null],
      crump: [null, null],
      tear: [null, null],
      boom: [null, null],
    };
    /** @type {Record<'pop' | 'big', (AudioBuffer | null)[]>} */
    this.doubleParts = {
      pop: [null, null],
      big: [null, null],
    };
    /** @type {Record<BakedAfterName, (AudioBuffer | null)[]>} */
    this.afters = {
      glass: [null, null],
      parts: [null, null],
      fire: [null, null],
      dirt: [null, null],
    };
    /** @type {Record<string, number>} */
    this.lastTake = {};
    /** Last two body names picked for `car` blasts so neither repeats. @type {BodyName[]} */
    this.lastCarBodies = [];
    /** The blast bodies and after-effects still to be made between frames. @type {BlastJob[]} */
    this.blastTodo = [
      ...BODY_NAMES.filter((name) => name !== 'double').flatMap((name) =>
        Array.from({ length: TAKES }, (_, i) => /** @type {BlastJob} */ ({
          kind: 'body',
          name,
          i,
          steps: bodySteps(c.sampleRate, name, 11 + i * 37 + name.charCodeAt(0) * 19, 1, -1),
        }))),
      ...Array.from({ length: TAKES }, (_, i) => /** @type {BlastJob} */ ({
        kind: 'doublePop',
        name: 'double',
        i,
        steps: doublePopSteps(c.sampleRate, 11 + i * 37 + 'double'.charCodeAt(0) * 19, 1, -1),
      })),
      ...Array.from({ length: TAKES }, (_, i) => /** @type {BlastJob} */ ({
        kind: 'doubleBig',
        name: 'double',
        i,
        steps: doubleBigSteps(c.sampleRate, (11 + i * 37 + 'double'.charCodeAt(0) * 19) ^ 0x4b1d, 1, -1),
      })),
      ...BAKED_AFTERS.flatMap((name) =>
        Array.from({ length: TAKES }, (_, i) => /** @type {BlastJob} */ ({
          kind: 'after',
          name,
          i,
          steps: afterSteps(c.sampleRate, name, 29 + i * 41 + name.charCodeAt(0) * 23, 1, -1),
        }))),
    ];
    this.scheduleBlasts();
    /** @param {(sr: number, seed: number) => Float32Array} make @param {number} count */
    const bank = (make, count) =>
      Array.from({ length: count }, (_, i) => {
        const data = make(c.sampleRate, 11 + i * 37);
        const buf = c.createBuffer(1, data.length, c.sampleRate);
        buf.getChannelData(0).set(data);
        return buf;
      });
    this.pops = bank(pop, 3);
    this.leaks = bank(leak, 2);
    this.knocks = bank(knock, 3);
    this.drips = bank(drip, 3);
    this.chuffs = bank(chuff, 3);
    /** When a worn engine knocks, oil drips and smoke puffs next. */
    this.next = { knocks: 0, drips: 0, chuffs: 0 };
    this.crunches = bank(crunch, 4);
  }

  /** Makes the blasts between frames, `SLICE_MS` at a time. */
  scheduleBlasts() {
    if ('startRendering' in this.au.ctx) return;
    const end = performance.now() + SLICE_MS;
    while (this.blastTodo.length && performance.now() < end) {
      const step = this.blastTodo[0].steps.next();
      if (step.done) this.keepBlast(this.blastTodo[0], step.value);
    }
    if (this.blastTodo.length) whenIdle(() => this.scheduleBlasts());
  }

  /** @param {BlastJob} job @param {Float32Array} data */
  keepBlast(job, data) {
    const c = this.au.ctx;
    const buf = c.createBuffer(1, data.length, c.sampleRate);
    buf.getChannelData(0).set(data);
    if (job.kind === 'body') this.bodies[/** @type {BodyName} */ (job.name)][job.i] = buf;
    else if (job.kind === 'doublePop') this.doubleParts.pop[job.i] = buf;
    else if (job.kind === 'doubleBig') this.doubleParts.big[job.i] = buf;
    else this.afters[/** @type {BakedAfterName} */ (job.name)][job.i] = buf;
    const idx = this.blastTodo.indexOf(job);
    if (idx >= 0) this.blastTodo.splice(idx, 1);
    return buf;
  }

  /** Picks one of two takes without repeating the previous take for `key`. @param {string} key */
  pickTake(key) {
    const prev = this.lastTake[key] ?? -1;
    let i = Math.floor(Math.random() * TAKES);
    if (TAKES > 1 && i === prev) i = (i + 1) % TAKES;
    this.lastTake[key] = i;
    return i;
  }

  /** One take of a blast body, using a ready take before baking a pending one synchronously. @param {BodyName} name @param {number} i @returns {AudioBuffer} */
  getBody(name, i) {
    const list = this.bodies[name];
    const have = list[i] ?? list.find(Boolean);
    if (have) return have;
    const job = this.blastTodo.find((x) => x.kind === 'body' && x.name === name && x.i === i);
    if (job) return this.keepBlast(job, whole(job.steps));
    return this.keepBlast({ kind: 'body', name, i, steps: bodySteps(this.au.ctx.sampleRate, name, 11 + i * 37 + name.charCodeAt(0) * 19, 1, -1) }, whole(bodySteps(this.au.ctx.sampleRate, name, 11 + i * 37 + name.charCodeAt(0) * 19, 1, -1)));
  }

  /** One take of a part of the `double` blast body. @param {'pop' | 'big'} part @param {number} i @returns {AudioBuffer} */
  getDoublePart(part, i) {
    const list = this.doubleParts[part];
    const have = list[i] ?? list.find(Boolean);
    if (have) return have;
    const kind = part === 'pop' ? 'doublePop' : 'doubleBig';
    const job = this.blastTodo.find((x) => x.kind === kind && x.i === i);
    return this.keepBlast(/** @type {BlastJob} */ (job), whole(/** @type {BlastJob} */ (job).steps));
  }

  /** One take of a baked after-effect. @param {BakedAfterName} name @param {number} i @returns {AudioBuffer} */
  getAfter(name, i) {
    const list = this.afters[name];
    const have = list[i] ?? list.find(Boolean);
    if (have) return have;
    const job = this.blastTodo.find((x) => x.kind === 'after' && x.name === name && x.i === i);
    return this.keepBlast(/** @type {BlastJob} */ (job), whole(/** @type {BlastJob} */ (job).steps));
  }

  /** @param {AudioParam} p @param {number} v @param {number} t @param {number} [tau] */
  to(p, v, t, tau = 0.08) {
    p.cancelScheduledValues(t);
    p.setTargetAtTime(v, t, tau);
  }

  /**
   * One drive frame.
   * @param {any} s the vehicle state @param {Source[]} fires @param {{ x: number, z: number, speed: number }[]} wrecks sliding on their rims @param {number} t
   */
  update(s, fires, wrecks, t) {
    const fire = fireHeard(fires, s);
    this.to(this.roar.gain, fire.gain * LEVEL.roar, t, 0.15);
    this.to(this.crackle.gain, fire.gain * LEVEL.crackle, t, 0.15);
    // The wind tears at the fire of a car that moves.
    this.to(this.fireTone.frequency, FIRE_TONE + Math.min(700, s.speed * 16), t, 0.2);
    if ('pan' in this.firePan) this.to(this.firePan.pan, fire.pan * 0.8, t, 0.1);

    const own = wheelsHeard(s);
    this.to(this.flap.gain, own.flap * LEVEL.flap * clamp((t - this.flatAt - FLAP_AFTER) / 1.2, 0, 1), t, 0.05);
    this.to(this.flapRate.frequency, own.rate, t, 0.05);
    const far = wrecksHeard(wrecks, s);
    for (const [k, v] of [{ gain: own.scrape, pan: 0, speed: s.speed }, far].entries()) {
      const r = this.rims[k];
      this.to(r.out.gain, v.gain * LEVEL.scrape, t, 0.05);
      if (v.gain <= 0) continue;
      this.to(r.low.frequency, 1300 + v.speed * 16, t, 0.08);
      this.to(r.high.frequency, 2700 + v.speed * 26, t, 0.08);
      this.to(r.buzz.frequency, 190 + v.speed * 6, t, 0.08);
      if ('pan' in r.side) this.to(r.side.pan, v.pan * 0.8, t, 0.08);
    }

    s.tires.forEach((/** @type {string} */ now, /** @type {number} */ i) => {
      const was = this.tires[i];
      if (now !== was && now !== 'ok') {
        const pan = i % 2 ? 0.45 : -0.45;
        if (now === 'gone') this.wheelOff(t, pan, was === 'ok');
        // Over a strip the wheels go one after the other, the rear ones when they get there.
        // A wheel that TIRE CREW puts back on is a flat too.
        else if (was === 'ok') this.burst(t + (i % 2) * 0.05 + (i > 1 ? 2.6 / Math.max(8, s.speed) : 0), pan);
      }
      this.tires[i] = now;
    });

    if (s.ignition !== this.ignition) {
      this.ignition = s.ignition;
      if (s.ignition) this.starter(t, s.starting);
      else this.keyOff(t);
      this.tickAt = t + 1;
    }
    // The worse it is, the more often: a worn engine knocks, the more so while it is strained, a battered car drips, a smoking one puffs.
    const runs = s.engineOn && !s.totaled;
    const worn = runs ? clamp((s.damage - 0.25) / 0.6, 0, 1) + (s.strain > 0.55 ? 0.35 : 0) : 0;
    const oil = s.totaled ? 0 : leaking(s);
    this.now('knocks', t, worn, 1.9, 0.35);
    this.now('drips', t, oil * (1 - 0.8 * clamp(s.speed / 26, 0, 1)), 2.6, 0.5);
    // One is heard with every puff that is seen.
    if (s.fx.coughs !== this.coughs) {
      this.coughs = s.fx.coughs;
      this.next.chuffs = t;
    }
    this.now('chuffs', t, runs ? clamp(s.fx.smoke, 0, 1) : 0, 1.3, 0.3);
    // Hot metal ticks as it shrinks, slower as it cools.
    const hot = s.ignition || s.totaled ? 0 : clamp((s.temp - 81) / 24, 0, 1);
    if (hot > 0 && t >= this.tickAt) {
      this.au.blip(t, { f: 3100 + Math.random() * 1500, dur: 0.05, gain: 0.05 + 0.06 * hot, type: 'triangle', dest: this.au.bus.view });
      this.tickAt = t + (0.25 + Math.random() * 1.1) / (0.35 + hot);
    }
    this.to(this.steam.gain, LEVEL.steam * 0.6 * s.fx.steam, t, 0.3);
  }

  /** One more of a kind, when its time has come. @param {'knocks' | 'drips' | 'chuffs'} kind @param {number} t @param {number} how 0 to 1 @param {number} every seconds between two of them @param {number} least the quickest */
  now(kind, t, how, every, least) {
    if (how < 0.02 || t < this.next[kind]) return;
    this.next[kind] = t + Math.max(least, (every * (0.5 + Math.random())) / (0.35 + 1.6 * how));
    const list = this[kind];
    const level = LEVEL[/** @type {'knock' | 'drip' | 'chuff'} */ (kind.slice(0, -1))];
    this.play(list[Math.floor(Math.random() * list.length)], t, { gain: level * (0.45 + 0.55 * Math.min(1, how)), dest: this.place((Math.random() - 0.5) * 0.3), rate: 0.9 + 0.2 * Math.random() });
  }

  /** A gain and a side for one sound, gone by itself. @param {number} pan */
  place(pan) {
    const c = this.au.ctx;
    const p = c.createStereoPanner ? c.createStereoPanner() : c.createGain();
    if ('pan' in p) p.pan.value = clamp(pan, -1, 1) * 0.85;
    p.connect(this.au.bus.view);
    return p;
  }

  /**
   * Plays one of the sounds of damage-samples.js.
   * @param {AudioBuffer} buf @param {number} t
   * @param {{ gain: number, dest: AudioNode, rate?: number, tone?: number, room?: number }} o `tone` is a low-pass, Hz
   */
  play(buf, t, { gain, dest, rate = 1, tone = 0, room = 0 }) {
    const c = this.au.ctx;
    const src = c.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate;
    const out = c.createGain();
    out.gain.value = gain;
    if (tone) {
      const f = c.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = tone;
      f.Q.value = 0.5;
      src.connect(f).connect(out);
    } else src.connect(out);
    out.connect(dest);
    if (room > 0 && this.au.room) {
      const send = c.createGain();
      send.gain.value = room;
      out.connect(send).connect(this.au.room.in);
    }
    src.start(t);
  }

  /**
   * Something blows up as a body plus after-effects, routed through `hearing.js` and the shared
   * room. Car blasts never reuse the last two body shapes; `opts.town` switches to a wall slap.
   * @param {number} d meters away @param {number} pan @param {BlastKind | number} [kindOrSize]
   * @param {number} [at] @param {BlastOpts} [opts]
   */
  blast(d, pan, kindOrSize = 'car', at = this.au.ctx.currentTime, opts = {}) {
    /** @type {BlastKind} */
    let kind = 'car';
    const size = opts.size ?? 1;
    if (typeof kindOrSize === 'string') kind = kindOrSize;
    else if (kindOrSize <= 0.6) kind = 'small';
    else if (kindOrSize >= 1.3) kind = 'heavy';
    const seen = d <= 8 ? true : (opts.seen ?? true);
    const h = heardAt(d, seen, size);
    if (h.gain < 0.004) return;
    const plan = blastPlan(kind, Math.random, this.lastCarBodies, opts.town ?? this.au.town, SHAPE_BODY[opts.shape ?? 'mine']);
    if (kind === 'car') {
      this.lastCarBodies.push(plan.bodies[0].name);
      if (this.lastCarBodies.length > 2) this.lastCarBodies.shift();
    }
    const baseGain = LEVEL.blast * h.gain * 10 ** ((plan.db + 1) / 20);
    const dest = this.place(d < 4 ? 0 : pan);
    const t0 = at + h.late;
    this.au.makeRoom(ROOM.blast * h.gain ** 0.4, 0.55, t0);
    /** @type {{ parts: { buf: AudioBuffer, off: number, gain: number }[], rate: number } | null} */
    let main = null;
    for (const b of plan.bodies) {
      const gain = baseGain * 10 ** (b.db / 20);
      const rate = plan.pitch * b.pitchMul;
      if (b.name === 'double') {
        const take = this.pickTake('body:double');
        const popBuf = this.getDoublePart('pop', take);
        const bigBuf = this.getDoublePart('big', take);
        this.play(popBuf, t0 + b.delay, { gain: gain * 0.5, dest, rate, tone: h.tone, room: h.room });
        this.play(bigBuf, t0 + b.delay + DOUBLE_GAP, { gain, dest, rate, tone: h.tone, room: h.room });
        if (!main) main = { parts: [{ buf: popBuf, off: b.delay, gain: gain * 0.5 }, { buf: bigBuf, off: b.delay + DOUBLE_GAP, gain }], rate };
        continue;
      }
      const buf = this.getBody(b.name, this.pickTake(`body:${b.name}`));
      this.play(buf, t0 + b.delay, { gain, dest, rate, tone: h.tone, room: h.room });
      if (!main) main = { parts: [{ buf, off: b.delay, gain }], rate };
    }
    for (const a of plan.afters) {
      if (a.name === 'pops') {
        const count = 2 + Math.floor(Math.random() * 4);
        const [s0, s1] = AFTER_STARTS.pops;
        const layerGain = baseGain * 10 ** (AFTER_DB.pops / 20);
        for (let k = 0; k < count; k++) {
          const buf = this.getBody('snap', this.pickTake('body:snap'));
          const amp = (0.3 + 0.3 * Math.random()) / 0.6;
          this.play(buf, t0 + s0 + (s1 - s0) * Math.random(), {
            gain: layerGain * amp,
            dest,
            rate: 0.8 + 0.8 * Math.random(),
            tone: h.tone,
            room: h.room,
          });
        }
        continue;
      }
      const buf = this.getAfter(a.name, this.pickTake(`after:${a.name}`));
      this.play(buf, t0 + a.delay, {
        gain: baseGain * 10 ** (a.db / 20),
        dest,
        rate: 0.92 + 0.16 * Math.random(),
        tone: h.tone,
        room: h.room,
      });
    }
    if (plan.slapDelay >= 0 && main) {
      const slapTone = h.tone > 0 ? Math.min(1300, h.tone) : 1300;
      for (const part of main.parts) {
        this.play(part.buf, t0 + part.off + plan.slapDelay, {
          gain: part.gain * 10 ** (AFTER_DB.slap / 20),
          dest,
          rate: main.rate,
          tone: slapTone,
          room: h.room,
        });
      }
    }
  }

  /** A tire bursts: the pop, then its air whistles out. @param {number} t @param {number} pan @param {number} [k] how loud, 1 for the player's own */
  burst(t, pan, k = 1) {
    if (k < 0.02) return;
    const dest = this.place(pan);
    this.play(this.pops[Math.floor(Math.random() * this.pops.length)], t, { gain: LEVEL.pop * k, dest, rate: 0.88 + 0.24 * Math.random() });
    this.play(this.leaks[Math.floor(Math.random() * this.leaks.length)], t + 0.02, { gain: LEVEL.leak * k, dest, rate: 0.9 + 0.2 * Math.random() });
    if (k === 1) this.flatAt = t;
  }

  /** A wheel comes off: the hub drops, the studs ring. @param {number} t @param {number} pan @param {boolean} full whether there was still air in it */
  wheelOff(t, pan, full) {
    const { au } = this;
    const dest = this.place(pan);
    if (full) {
      au.noiseBurst(t, { f: 950, q: 0.6, dur: 0.075, gain: 1.7, dest });
      au.blip(t, { f: 210, f2: 58, dur: 0.12, gain: 1.0, type: 'sine', dest });
      au.noiseBurst(t + 0.03, { f: 3100, q: 0.8, dur: 0.6, gain: 0.32, type: 'highpass', dest });
    }
    au.noiseBurst(t + 0.02, { f: 620, q: 0.8, dur: 0.16, gain: 1.0, type: 'lowpass', dest });
    this.clang(t + 0.04, 410, 0.4, 0.6, dest);
  }

  /** Struck steel: partials that belong to no chord. @param {number} t @param {number} f @param {number} gain @param {number} dur @param {AudioNode} dest */
  clang(t, f, gain, dur, dest) {
    [[1, 1], [1.77, 0.7], [2.76, 0.5], [4.21, 0.3]].forEach(([m, a]) => this.au.blip(t, { f: f * m, dur: dur / Math.sqrt(m), gain: gain * a, type: 'triangle', dest }));
  }

  /** The starter: it whirs in jerks, then the engine catches. @param {number} t @param {number} time seconds it turns */
  starter(t, time) {
    if (!(time > 0)) return;
    const { au } = this;
    this.au.click(t, 0.9);
    for (let k = 0, at = t + 0.05; at < t + time; k++, at += 0.088) {
      au.blip(at, { f: 118 + k * 3, f2: 82, dur: 0.075, gain: 0.34, type: 'sawtooth', dest: au.bus.view });
      au.noiseBurst(at, { f: 1500, q: 1.6, dur: 0.06, gain: 0.34, dest: au.bus.view });
    }
    au.noiseBurst(t + time, { f: 260, q: 0.8, dur: 0.22, gain: 0.8, type: 'lowpass', dest: au.bus.view });
  }

  /** The key turned back: a click, and the engine shakes once as it stops. @param {number} t */
  keyOff(t) {
    this.au.click(t, 1);
    this.au.blip(t + 0.05, { f: 62, f2: 30, dur: 0.24, gain: 0.55, type: 'sine', dest: this.au.bus.view });
  }

  /**
   * A part hits the road. @param {string} kind @param {number} hit m/s @param {number} d meters away @param {number} pan @param {number} [at]
   */
  part(kind, hit, d, pan, at = this.au.ctx.currentTime) {
    const k = fade(d, HEARD.part, 22) * clamp(hit / 5, 0.3, 1);
    if (k < 0.03 || at < this.partAt + PART_GAP) return;
    this.partAt = at;
    const { au } = this;
    const dest = this.place(pan);
    if (kind === 'wheel') {
      // Rubber: a hollow thump, with a little of the rim.
      au.blip(at, { f: 135, f2: 62, dur: 0.17, gain: 0.95 * k, type: 'sine', dest });
      au.noiseBurst(at, { f: 480, q: 0.9, dur: 0.09, gain: 0.7 * k, type: 'lowpass', dest });
      return;
    }
    // Big panels land lower, small pieces higher.
    const rate = ({ bumper: 1.05, hood: 0.82, door: 0.74, mirror: 1.6, scrap: 1.25 }[kind] ?? 1) * (0.92 + 0.16 * Math.random());
    this.play(this.crunches[Math.floor(Math.random() * this.crunches.length)], at, { gain: LEVEL.part * k, dest, rate });
  }

  /** Quiet at once: the drive starts anew, or another car takes over with what it has been through. @param {{ tires: string[], ignition?: boolean } | null} [state] */
  reset(state = null) {
    this.tires = state ? [...state.tires] : ['ok', 'ok', 'ok', 'ok'];
    this.ignition = state?.ignition ?? true;
    this.flatAt = -10;
  }
}
