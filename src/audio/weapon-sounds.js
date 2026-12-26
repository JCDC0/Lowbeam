/**
 * Builds the weapon, case and item samples (weapon-samples.js) during idle time after unlock,
 * a few milliseconds per slice, and plays them on `AudioSystem`'s graph through the shared room.
 */

import { clamp } from '../core/mathx.js';
import { heardAt } from './hearing.js';
import { ACTS } from './turbo-sounds.js';
import {
  WEAPON_SPECS,
  blank,
  caseCard,
  caseLeave,
  caseLid,
  caseStop,
  caseTake,
  chainJump,
  empDischarge,
  empLock,
  empTarget,
  ghostSignal,
  heatDump,
  itemDeflector,
  itemPhoenix,
  itemShield,
  itemTireCrew,
  itemWelder,
  jammer,
  mineArm,
  mineClunk,
  oilTrail,
  radioBurst,
  runAll,
  scrapStorm,
  shockwave,
  stopLength,
} from './weapon-samples.js';

/** Matches `ACTS.burst.gain` in turbo-sounds.js so sample dB targets match the turbo burst. */
export const WEAPON_GAIN = ACTS.burst.gain;
/** Share bypassing the camera low-pass, matching turbo-sounds.js. */
const DIRECT = 0.35;
/** Idle slice budget in milliseconds. */
const SLICE_MS = 4;
/** Pre-generated CHAIN ARC jump variations (further jumps reuse the last with attenuation). */
const CHAIN_BANKS = 5;
/** Rarity names mapped to 0..4. @type {Record<string, number>} */
const RARITY_IDX = { street: 0, tuned: 1, works: 2, prototype: 3, blackline: 4 };

/** @typedef {{ pan?: number, d?: number, seen?: boolean, size?: number, room?: number, rate?: number, gain?: number, target?: boolean, targetPan?: number, targetD?: number, targetSeen?: boolean, lockTime?: number, chain?: number, rarity?: number }} WeaponOpts */
/** @typedef {{ name: string, out: Float32Array[], gen: Generator<number> }} Job */
/** @typedef {{ src: AudioBufferSourceNode, out: GainNode, send?: GainNode }} LoopVoice */

export class WeaponSounds {
  /** @param {import('./audio.js').AudioSystem} au @param {{ g: (v?: number) => GainNode, bq: (type: BiquadFilterType, f: number, q?: number) => BiquadFilterNode }} kit */
  constructor(au, { g, bq }) {
    this.au = au;
    this.g = g;
    this.bq = bq;
    const c = au.ctx;
    this.bus = g(WEAPON_GAIN);
    this.bus.connect(g(1 - DIRECT)).connect(au.bus.view);
    this.bus.connect(g(DIRECT)).connect(au.bus.modeFx);
    /** Completed buffers by key. @type {Map<string, AudioBuffer>} */
    this.ready = new Map();
    /** In-flight generator jobs by key. @type {Map<string, Job>} */
    this.pending = new Map();
    /** @type {string[]} */
    this.queue = [];
    /** @type {LoopVoice | null} */
    this.oilVoice = null;
    /** @type {LoopVoice | null} */
    this.jamVoice = null;
    /** @type {LoopVoice | null} */
    this.lockVoice = null;
    this.chainQueue = [];
    this.idleTimer = /** @type {any} */ (0);
    this.enqueueAll();
    this.scheduleIdle();
  }

  enqueueAll() {
    const sr = this.au.ctx.sampleRate;
    const add = (/** @type {string} */ name, /** @type {number} */ seconds, /** @type {(out: Float32Array[]) => Generator<number>} */ make) => {
      const out = blank(sr, seconds);
      this.pending.set(name, { name, out, gen: make(out) });
      this.queue.push(name);
    };
    add('empLock', WEAPON_SPECS.empLock.length, (o) => empLock(o, sr, 101));
    add('empDischarge', WEAPON_SPECS.empDischarge.length, (o) => empDischarge(o, sr, 103));
    add('empTarget', WEAPON_SPECS.empTarget.length, (o) => empTarget(o, sr, 107));
    add('shockwave', WEAPON_SPECS.shockwave.length, (o) => shockwave(o, sr, 109));
    add('mineClunk', WEAPON_SPECS.mineClunk.length, (o) => mineClunk(o, sr, 113));
    add('mineArm', WEAPON_SPECS.mineArm.length, (o) => mineArm(o, sr, 127));
    for (let j = 0; j < CHAIN_BANKS; j++) add(`chainJump:${j}`, WEAPON_SPECS.chainJump.length, (o) => chainJump(o, sr, 131 + j * 17, j));
    add('radioBurst', WEAPON_SPECS.radioBurst.length, (o) => radioBurst(o, sr, 149));
    add('ghostSignal', WEAPON_SPECS.ghostSignal.length, (o) => ghostSignal(o, sr, 151));
    add('scrapStorm', WEAPON_SPECS.scrapStorm.length, (o) => scrapStorm(o, sr, 157));
    add('oilTrail', WEAPON_SPECS.oilTrail.length, (o) => oilTrail(o, sr, 163));
    add('heatDump', WEAPON_SPECS.heatDump.length, (o) => heatDump(o, sr, 167));
    add('jammer', WEAPON_SPECS.jammer.length, (o) => jammer(o, sr, 173));
    add('caseLid', WEAPON_SPECS.caseLid.length, (o) => caseLid(o, sr, 179));
    for (let r = 0; r < 5; r++) {
      add(`caseCard:${r}`, WEAPON_SPECS.caseCard.length, (o) => caseCard(o, sr, 181 + r * 11, r));
      add(`caseStop:${r}`, stopLength(r), (o) => caseStop(o, sr, 193 + r * 13, r));
    }
    add('caseTake', WEAPON_SPECS.caseTake.length, (o) => caseTake(o, sr, 211));
    add('caseLeave', WEAPON_SPECS.caseLeave.length, (o) => caseLeave(o, sr, 223));
    add('itemShield', WEAPON_SPECS.itemShield.length, (o) => itemShield(o, sr, 227));
    add('itemPhoenix', WEAPON_SPECS.itemPhoenix.length, (o) => itemPhoenix(o, sr, 229));
    add('itemTireCrew', WEAPON_SPECS.itemTireCrew.length, (o) => itemTireCrew(o, sr, 233));
    add('itemDeflector', WEAPON_SPECS.itemDeflector.length, (o) => itemDeflector(o, sr, 239));
    add('itemWelder', WEAPON_SPECS.itemWelder.length, (o) => itemWelder(o, sr, 241));
  }

  /** Converts a finished stereo Float32Array pair into an AudioBuffer. @param {Job} job */
  commit(job) {
    const c = this.au.ctx;
    const buf = c.createBuffer(2, job.out[0].length, c.sampleRate);
    buf.getChannelData(0).set(job.out[0]);
    buf.getChannelData(1).set(job.out[1]);
    this.ready.set(job.name, buf);
    this.pending.delete(job.name);
    return buf;
  }

  /** Runs queued generators in small idle slices after the first key press unlocks audio. */
  scheduleIdle() {
    if (!this.queue.length || 'startRendering' in this.au.ctx) return;
    const idle = /** @type {any} */ (globalThis).requestIdleCallback;
    const tick = (/** @type {any} */ deadline) => {
      const start = performance.now();
      while (this.queue.length) {
        const name = this.queue[0];
        const job = this.pending.get(name);
        if (!job) {
          this.queue.shift();
          continue;
        }
        const step = job.gen.next();
        if (step.done) {
          this.commit(job);
          this.queue.shift();
        }
        const left = deadline?.timeRemaining ? deadline.timeRemaining() : SLICE_MS - (performance.now() - start);
        if (left <= 0.5 || performance.now() - start >= SLICE_MS) break;
      }
      if (this.queue.length) this.scheduleIdle();
    };
    if (idle) this.idleTimer = idle(tick, { timeout: 250 });
    else this.idleTimer = setTimeout(() => tick(null), 20);
  }

  /** Returns the AudioBuffer for `name`, finishing its generator immediately if idle hasn't yet. @param {string} name */
  get(name) {
    const buf = this.ready.get(name);
    if (buf) return buf;
    const job = this.pending.get(name);
    if (!job) return null;
    runAll(job.gen, job.out);
    return this.commit(job);
  }

  /**
   * Plays a completed buffer through the shared room and camera/UI bus.
   * @param {string} name @param {number} t @param {{ gain?: number, pan?: number, d?: number, seen?: boolean, size?: number, room?: number, rate?: number, ui?: boolean }} [opts]
   */
  play(name, t, opts = {}) {
    const buf = this.get(name);
    if (!buf) return;
    const c = this.au.ctx;
    const d = opts.d ?? 0;
    const seen = d <= 8 ? true : (opts.seen ?? true);
    const far = d > 0 || !seen;
    const h = far ? heardAt(d, seen, opts.size ?? 1) : { gain: 1, tone: 0, late: 0, room: 0.1 };
    const gainVal = (opts.gain ?? 1) * h.gain;
    if (gainVal < 0.004) return;
    const src = c.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = opts.rate ?? 1;
    const out = this.g(gainVal);
    /** @type {AudioNode} */
    let chain = src;
    if (far && h.tone > 0 && h.tone < 15500) {
      const lp = this.bq('lowpass', h.tone, 0.5);
      chain = chain.connect(lp);
    }
    chain.connect(out);
    /** @type {AudioNode} */
    let end = out;
    if (opts.pan && c.createStereoPanner) {
      const p = c.createStereoPanner();
      p.pan.value = clamp(opts.pan, -1, 1) * 0.85;
      end = end.connect(p);
    }
    end.connect(opts.ui ? this.au.bus.ui : this.bus);
    const roomAmt = opts.room !== undefined ? opts.room : (far ? h.room : 0.1);
    if (roomAmt > 0 && this.au.room) {
      const send = this.g(roomAmt);
      out.connect(send).connect(this.au.room.in);
    }
    src.start(t + h.late);
  }

  /**
   * Starts or stops a seamless looping sound (`oilTrail`, `jammer`).
   * @param {'oil' | 'jammer'} slot @param {string} name @param {boolean} on @param {number} t @param {number} [room]
   */
  setLoop(slot, name, on, t, room = 0.08) {
    const key = slot === 'oil' ? 'oilVoice' : 'jamVoice';
    const cur = this[key];
    if (on === !!cur) return;
    if (!on && cur) {
      this[key] = null;
      cur.out.gain.cancelScheduledValues(t);
      cur.out.gain.setTargetAtTime(0, t, 0.05);
      cur.src.stop(t + 0.25);
      return;
    }
    const buf = this.get(name);
    if (!buf) return;
    const c = this.au.ctx;
    const src = c.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const out = this.g(0);
    src.connect(out).connect(this.bus);
    out.gain.setTargetAtTime(1, t, 0.04);
    let send;
    if (room > 0 && this.au.room) {
      send = this.g(room);
      out.connect(send).connect(this.au.room.in);
    }
    src.start(t);
    this[key] = { src, out, send };
  }

  /** Rising EMP lock crackle; starts once when `on` turns true and fades cleanly on release. @param {boolean} on @param {number} lockTime @param {number} t */
  setLock(on, lockTime, t) {
    const cur = this.lockVoice;
    if (!on) {
      if (!cur) return;
      this.lockVoice = null;
      cur.out.gain.cancelScheduledValues(t);
      cur.out.gain.setTargetAtTime(0, t, 0.015);
      cur.src.stop(t + 0.08);
      return;
    }
    if (cur) return;
    const buf = this.get('empLock');
    if (!buf) return;
    const c = this.au.ctx;
    const src = c.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = clamp(WEAPON_SPECS.empLock.length / Math.max(0.25, lockTime || WEAPON_SPECS.empLock.length), 0.4, 2);
    const out = this.g(1);
    src.connect(out).connect(this.bus);
    src.start(t);
    this.lockVoice = { src, out };
  }

  /**
   * Plays a weapon event, supporting spatialized police/racer shots and CHAIN ARC jump offsets.
   * @param {string} kind @param {number} t @param {WeaponOpts} [opts]
   */
  weapon(kind, t, opts = {}) {
    const { d = 0, pan = 0, seen = true } = opts;
    if (kind === 'emp') {
      if (opts.chain !== undefined && opts.chain > 0) {
        const j = opts.chain;
        const bank = Math.min(CHAIN_BANKS - 1, j);
        const extraDb = j >= CHAIN_BANKS ? -2 * (j - (CHAIN_BANKS - 1)) : 0;
        const extraRate = j >= CHAIN_BANKS ? (1 + 0.08 * j) / (1 + 0.08 * (CHAIN_BANKS - 1)) : 1;
        this.play(`chainJump:${bank}`, t + 0.08 * j, {
          d,
          pan,
          seen,
          gain: 10 ** (extraDb / 20),
          rate: extraRate,
          room: d > 8 || !seen ? undefined : 0.16,
        });
      } else if (opts.chain === 0) {
        this.play('chainJump:0', t, { d, pan, seen, room: d > 8 || !seen ? undefined : 0.18 });
      } else {
        this.play('empDischarge', t, { d, pan, seen, room: d > 8 || !seen ? undefined : 0.22 });
      }
      if (opts.target) {
        this.play('empTarget', t + 0.06, {
          d: opts.targetD ?? d,
          pan: opts.targetPan ?? pan,
          seen: opts.targetSeen ?? seen,
          room: (opts.targetD ?? d) > 8 ? undefined : 0.18,
        });
      }
    } else if (kind === 'shockwave') {
      this.play('shockwave', t, { d, pan, seen, room: d > 8 || !seen ? undefined : 0.26 });
    } else if (kind === 'mineDrop') {
      this.play('mineClunk', t, { d, pan, seen, room: d > 8 || !seen ? undefined : 0.12 });
      this.play('mineArm', t + 0.12, { d, pan, seen, room: d > 8 || !seen ? undefined : 0.08 });
    } else if (kind === 'mine') {
      this.au.damage?.blast(d, pan, 'small', t, { seen });
    } else if (kind === 'dump') {
      this.play('heatDump', t, { d, pan, seen, room: d > 8 || !seen ? undefined : 0.24 });
    } else if (kind === 'radio') {
      this.play('radioBurst', t, { d, pan, seen, room: d > 8 || !seen ? undefined : 0.2 });
    } else if (kind === 'ghost') {
      this.play('ghostSignal', t, { d, pan, seen, room: d > 8 || !seen ? undefined : 0.25 });
    } else if (kind === 'scrap') {
      this.play('scrapStorm', t, { d, pan, seen, room: d > 8 || !seen ? undefined : 0.24 });
    } else if (kind === 'oil') {
      this.play('oilTrail', t, { d, pan, seen, room: 0.08 });
    } else if (kind === 'jammer') {
      this.setLoop('jammer', 'jammer', true, t, 0.08);
    }
  }

  /**
   * Plays case lid, card tick, rarity stop, take and leave sounds.
   * @param {string} kind @param {number} t @param {number} [rarity]
   */
  draft(kind, t, rarity = 0) {
    if (kind === 'open') {
      this.play('caseLid', t, { ui: true, room: 0.12 });
    } else if (kind === 'tick') {
      const r = clamp(rarity | 0, 0, 4);
      this.play(`caseCard:${r}`, t, { ui: true, room: 0 });
    } else if (kind === 'take') {
      this.play('caseTake', t, { ui: true, room: 0.1 });
    } else if (kind === 'skip' || kind === 'leave') {
      this.play('caseLeave', t, { ui: true, room: 0.1 });
    } else if (kind in RARITY_IDX) {
      const r = RARITY_IDX[kind];
      // The two rarest stops (prototype, blackline) carry through the shared room.
      this.play(`caseStop:${r}`, t, { ui: true, room: r >= 3 ? 0.5 : 0.08 });
    }
  }

  /**
   * Item trigger sounds: shield, phoenix, tire crew, spike deflector and field welder.
   * @param {'shield' | 'phoenix' | 'tireCrew' | 'deflector' | 'welder'} kind @param {number} t
   */
  item(kind, t) {
    if (kind === 'shield') this.play('itemShield', t, { room: 0.28 });
    else if (kind === 'phoenix') this.play('itemPhoenix', t, { room: 0.35 });
    else if (kind === 'tireCrew') this.play('itemTireCrew', t, { room: 0.12 });
    else if (kind === 'deflector') this.play('itemDeflector', t, { room: 0.2 });
    else if (kind === 'welder') this.play('itemWelder', t, { room: 0.12 });
  }

  /** Stops all looping weapon sounds (oil trail, jammer, EMP lock). @param {number} t */
  stopAll(t) {
    this.setLoop('oil', 'oilTrail', false, t);
    this.setLoop('jammer', 'jammer', false, t);
    this.setLock(false, 0, t);
  }
}
