/**
 * Builds the weapon, case and item samples (weapon-samples.js) during idle time after unlock,
 * a few milliseconds per slice, and plays them on `AudioSystem`'s graph through the shared room.
 */

import { clamp } from '../core/mathx.js';
import { SLICE_MS, whenIdle } from './damage-sounds.js';
import { heardAt } from './hearing.js';
import { ACTS } from './turbo-sounds.js';
import {
  WEAPON_SPECS,
  beepCount,
  beepGo,
  blank,
  breakerSteel,
  breakerWood,
  caseCard,
  caseLeave,
  caseLid,
  caseLock,
  caseRung,
  caseStop,
  caseTake,
  cash,
  chainJump,
  empDischarge,
  empLock,
  empTarget,
  firecrackers,
  ghostSignal,
  heatDump,
  itemDeflector,
  itemPhoenix,
  itemShield,
  itemTireCrew,
  itemWelder,
  jammer,
  lockLength,
  mineArm,
  mineClunk,
  n2oClose,
  n2oOpen,
  oilTrail,
  radioBurst,
  runAll,
  flameJet,
  pulseWave,
  shockwave,
  stopLength,
  threatTick,
  uiBack,
  uiError,
  uiMove,
  uiSelect,
} from './weapon-samples.js';

/** Matches `ACTS.burst.gain` in turbo-sounds.js so sample dB targets match the turbo burst. */
export const WEAPON_GAIN = ACTS.burst.gain;
/** Share bypassing the camera low-pass, matching turbo-sounds.js. */
const DIRECT = 0.35;
/** Pre-generated CHAIN ARC jump variations (further jumps reuse the last with attenuation). */
const CHAIN_BANKS = 5;
/**
 * What each sound gets in the mix of a pursuit, by its name before the colon: louder by so many dB than its sample alone, and how far (dB) and how long (s) everything
 * that goes on steps back for it (`AudioSystem.makeRoom`). `tools/mix.html` says whether that is enough to be heard. @type {Record<string, [number, number, number]>}
 */
export const MIX = {
  empDischarge: [15, 11, 0.4], chainJump: [14, 11, 0.3], empTarget: [6, 0, 0], shockwave: [3, 8, 0.7], mineClunk: [15, 5.5, 0.15], mineArm: [6, 0, 0],
  heatDump: [3, 6, 0.6], radioBurst: [4, 7, 0.5], ghostSignal: [9, 6, 0.9], pulseWave: [8, 8, 0.6],
  itemShield: [8, 6, 0.5], itemPhoenix: [0, 9, 1.6], itemTireCrew: [15, 7, 0.7], itemDeflector: [16, 8, 0.3], itemWelder: [16, 4, 0.4],
  caseLid: [10, 4, 0.35], caseRung: [10, 3, 0.12], caseLock: [6, 7, 0.6], caseCard: [23, 3, 0.03], caseStop: [6, 7, 0.6], caseTake: [11, 4, 0.2], caseLeave: [8, 3, 0.2],
  cash: [20, 2, 0.15], beepCount: [8, 4, 0.2], beepGo: [8, 5, 0.5], threatTick: [6, 2, 0.05], breakerWood: [0, 6, 0.4], breakerSteel: [0, 6, 0.4], firecrackers: [8, 7, 0.5], n2oOpen: [3, 0, 0], n2oClose: [2, 0, 0],
};
/** Rarity names mapped to 0..4. @type {Record<string, number>} */
const RARITY_IDX = { street: 0, tuned: 1, works: 2, prototype: 3, blackline: 4 };

/** @typedef {{ pan?: number, d?: number, seen?: boolean, size?: number, town?: boolean, room?: number, rate?: number, gain?: number, target?: boolean, targetPan?: number, targetD?: number, targetSeen?: boolean, lockTime?: number, chain?: number, rarity?: number }} WeaponOpts */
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
    /** `from` is how far the lock was when it was started, at the time `at`. @type {(LoopVoice & { at: number, from: number }) | null} */
    this.lockVoice = null;
    this.chainQueue = [];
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
    add('pulseWave', WEAPON_SPECS.pulseWave.length, (o) => pulseWave(o, sr, 157));
    add('flameJet', WEAPON_SPECS.flameJet.length, (o) => flameJet(o, sr, 159));
    add('oilTrail', WEAPON_SPECS.oilTrail.length, (o) => oilTrail(o, sr, 163));
    add('heatDump', WEAPON_SPECS.heatDump.length, (o) => heatDump(o, sr, 167));
    add('jammer', WEAPON_SPECS.jammer.length, (o) => jammer(o, sr, 173));
    add('caseLid', WEAPON_SPECS.caseLid.length, (o) => caseLid(o, sr, 179));
    for (let r = 0; r < 5; r++) {
      add(`caseCard:${r}`, WEAPON_SPECS.caseCard.length, (o) => caseCard(o, sr, 181 + r * 11, r));
      add(`caseRung:${r}`, WEAPON_SPECS.caseRung.length, (o) => caseRung(o, sr, 251 + r * 17, r));
      add(`caseLock:${r}`, lockLength(r), (o) => caseLock(o, sr, 263 + r * 19, r));
      add(`caseStop:${r}`, stopLength(r), (o) => caseStop(o, sr, 193 + r * 13, r));
    }
    add('caseTake', WEAPON_SPECS.caseTake.length, (o) => caseTake(o, sr, 211));
    add('caseLeave', WEAPON_SPECS.caseLeave.length, (o) => caseLeave(o, sr, 223));
    add('uiMove', WEAPON_SPECS.uiMove.length, (o) => uiMove(o, sr, 271));
    add('uiSelect', WEAPON_SPECS.uiSelect.length, (o) => uiSelect(o, sr, 277));
    add('uiBack', WEAPON_SPECS.uiBack.length, (o) => uiBack(o, sr, 281));
    add('uiError', WEAPON_SPECS.uiError.length, (o) => uiError(o, sr, 283));
    add('cash', WEAPON_SPECS.cash.length, (o) => cash(o, sr, 293));
    add('beepCount', WEAPON_SPECS.beepCount.length, (o) => beepCount(o, sr, 307));
    add('beepGo', WEAPON_SPECS.beepGo.length, (o) => beepGo(o, sr, 311));
    add('threatTick:0', WEAPON_SPECS.threatTick.length, (o) => threatTick(o, sr, 313, false));
    add('threatTick:1', WEAPON_SPECS.threatTick.length, (o) => threatTick(o, sr, 317, true));
    add('breakerWood', WEAPON_SPECS.breakerWood.length, (o) => breakerWood(o, sr, 331));
    add('breakerSteel', WEAPON_SPECS.breakerSteel.length, (o) => breakerSteel(o, sr, 337));
    add('firecrackers', WEAPON_SPECS.firecrackers.length, (o) => firecrackers(o, sr, 341));
    add('n2oOpen', WEAPON_SPECS.n2oOpen.length, (o) => n2oOpen(o, sr, 347));
    add('n2oClose', WEAPON_SPECS.n2oClose.length, (o) => n2oClose(o, sr, 349));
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

  /** Runs queued generators between frames, `SLICE_MS` at a time. */
  scheduleIdle() {
    if ('startRendering' in this.au.ctx) return;
    const end = performance.now() + SLICE_MS;
    while (this.queue.length && performance.now() < end) {
      const job = this.pending.get(this.queue[0]);
      if (job && !job.gen.next().done) continue;
      if (job) this.commit(job);
      this.queue.shift();
    }
    if (this.queue.length) whenIdle(() => this.scheduleIdle());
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
   * @param {string} name @param {number} t @param {{ gain?: number, pan?: number, d?: number, seen?: boolean, size?: number, room?: number, rate?: number, ui?: boolean, view?: boolean, loud?: number }} [opts]
   */
  play(name, t, opts = {}) {
    const buf = this.get(name);
    if (!buf) return;
    const c = this.au.ctx;
    const d = opts.d ?? 0;
    const seen = d <= 8 ? true : (opts.seen ?? true);
    const far = d > 0 || !seen;
    const h = far ? heardAt(d, seen, opts.size ?? 1) : { gain: 1, tone: 0, late: 0, room: 0.1 };
    const key = name.split(':')[0];
    const [louder, room, hold] = MIX[key] ?? [0, 0, 0];
    const loud = opts.loud ?? (this.au.loud ? 1 : 0);
    const boostScale = key === 'beepCount' || key === 'beepGo' ? 1 / 3 : (loud ? 1 : 1 / 3);
    const gainVal = (opts.gain ?? 1) * h.gain * 10 ** ((louder * boostScale) / 20);
    if (gainVal < 0.004) return;
    if (room) this.au.makeRoom(room * h.gain ** 0.4, hold, t + h.late);
    const src = c.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = opts.rate ?? 1;
    // The interface's bus does not have the weapons' level and is at a half.
    const out = this.g(gainVal * (opts.ui ? 2 * WEAPON_GAIN : 1));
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
    end.connect(opts.ui ? this.au.bus.ui : (opts.view ? this.au.bus.view : this.bus));
    const roomAmt = opts.room !== undefined ? opts.room : (far ? h.room : 0.1);
    if (roomAmt > 0 && this.au.room) {
      const send = this.g(roomAmt);
      out.connect(send).connect(this.au.room.in);
    }
    src.start(t + h.late);
  }

  /**
   * Starts or stops a seamless looping sound (`oilTrail`, `jammer`, `flameJet`).
   * @param {'oil' | 'jammer' | 'flame'} slot @param {string} name @param {boolean} on @param {number} t @param {number} [room]
   */
  setLoop(slot, name, on, t, room = 0.08) {
    const key = slot === 'oil' ? 'oilVoice' : slot === 'flame' ? 'flameVoice' : 'jamVoice';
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

  /**
   * Rising EMP lock crackle; it fades on release, and is taken up again where the lock stands after a pause or in a slow shot.
   * @param {boolean} on @param {number} lockTime @param {number} t @param {number} [progress] of the lock, 0 to 1
   */
  setLock(on, lockTime, t, progress = 0) {
    const cur = this.lockVoice;
    const time = Math.max(0.25, lockTime || WEAPON_SPECS.empLock.length);
    if (on && cur && Math.abs(cur.from + (t - cur.at) / time - progress) < 0.25) return;
    if (cur) {
      this.lockVoice = null;
      cur.out.gain.cancelScheduledValues(t);
      cur.out.gain.setTargetAtTime(0, t, 0.015);
      cur.src.stop(t + 0.08);
    }
    const buf = on && this.get('empLock');
    if (!buf) return;
    const src = this.au.ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = clamp(buf.duration / time, 0.4, 2);
    const out = this.g(1);
    src.connect(out).connect(this.bus);
    src.start(t, progress * buf.duration);
    this.lockVoice = { src, out, at: t, from: progress };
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
      this.au.damage?.blast(d, pan, 'mine', t, { seen, town: opts.town });
    } else if (kind === 'tesla') {
      this.play('chainJump:3', t, { d, pan, seen, gain: 0.7, rate: 1.12 + 0.16 * Math.random() });
    } else if (kind === 'dump') {
      this.play('heatDump', t, { d, pan, seen, room: d > 8 || !seen ? undefined : 0.24 });
    } else if (kind === 'radio') {
      this.play('radioBurst', t, { d, pan, seen, room: d > 8 || !seen ? undefined : 0.2 });
    } else if (kind === 'ghost') {
      this.play('ghostSignal', t, { d, pan, seen, room: d > 8 || !seen ? undefined : 0.25 });
    } else if (kind === 'pulse') {
      this.play('pulseWave', t, { d, pan, seen, room: d > 8 || !seen ? undefined : 0.24 });
    } else if (kind === 'flame') {
      this.play('flameJet', t, { d, pan, seen, room: d > 8 || !seen ? undefined : 0.16 });
    } else if (kind === 'oil') {
      this.play('oilTrail', t, { d, pan, seen, room: 0.08 });
    } else if (kind === 'racerJam') {
      this.play('jammer', t, { d, pan, seen, room: 0.12 });
    } else if (kind === 'jammer') {
      this.setLoop('jammer', 'jammer', true, t, 0.08);
    }
  }

  /**
   * Plays case lid, ladder rung/lock, card tick, rarity stop, take and leave sounds.
   * @param {string} kind @param {number} t @param {number} [rarity]
   */
  draft(kind, t, rarity = 0) {
    if (kind === 'open') {
      this.play('caseLid', t, { ui: true, room: 0.12 });
    } else if (kind === 'rung') {
      const r = clamp(rarity | 0, 0, 4);
      this.play(`caseRung:${r}`, t, { ui: true, room: 0.08 });
    } else if (kind === 'lock') {
      const r = clamp(rarity | 0, 0, 4);
      // The two rarest locks (prototype, blackline) carry through the shared room.
      this.play(`caseLock:${r}`, t, { ui: true, room: r >= 3 ? 0.5 : 0.08 });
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
    this.setLoop('flame', 'flameJet', false, t);
    this.setLock(false, 0, t);
  }
}
