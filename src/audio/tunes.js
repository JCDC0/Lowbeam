/**
 * Plays the tunes of tune-samples.js. One take of each is made between frames after the first key; when it has been played the next take is made in its place, so that the same
 * one is not heard twice in a row.
 */

import { SLICE_MS, whenIdle } from './damage-sounds.js';
import { TUNES, tuneLength, tuneSteps } from './tune-samples.js';

/** @typedef {keyof typeof TUNES} TuneKind */

/** What the music and the engine are turned down to under a tune, how far everything else steps back (dB), and how loud it is (7 dB quieter than 0.80.0). */
const UNDER = { music: 0.12, engine: 0.6, rest: 8 };
const CUT_7DB = 10 ** (-7 / 20);
export const LEVEL = { escaped: 0.95 * CUT_7DB, won: 0.85 * CUT_7DB, busted: 0.95 * CUT_7DB };

export class Tunes {
  /** @param {import('./audio.js').AudioSystem} au @param {{ g: (v?: number) => GainNode }} kit */
  constructor(au, { g }) {
    this.au = au;
    this.g = g;
    /** @type {Record<string, AudioBuffer | null>} */
    this.ready = {};
    /** @type {{ kind: TuneKind, steps: ReturnType<typeof tuneSteps> }[]} */
    this.todo = [];
    /** @type {Record<string, number>} */
    this.take = {};
    /** @type {GainNode | null} */
    this.now = null;
    /** @type {AudioBufferSourceNode | null} */
    this.nowSrc = null;
    this.nowEnd = 0;
    /** @type {{ from: number, to: number, v: number } | null} */
    this.roomEntry = null;
    for (const kind of /** @type {TuneKind[]} */ (Object.keys(TUNES))) this.order(kind, Math.floor(Math.random() * 6));
    this.make();
  }

  /** @param {TuneKind} kind @param {number} take */
  order(kind, take) {
    this.take[kind] = take;
    this.todo.push({ kind, steps: tuneSteps(this.au.ctx.sampleRate, kind, 1 + Math.floor(Math.random() * 1e9), take) });
  }

  /** Makes them between frames. */
  make() {
    if ('startRendering' in this.au.ctx) return;
    const end = performance.now() + SLICE_MS;
    while (this.todo.length && performance.now() < end) {
      const step = this.todo[0].steps.next();
      if (step.done) this.keep(this.todo[0].kind, step.value);
    }
    if (this.todo.length) whenIdle(() => this.make());
  }

  /** @param {TuneKind} kind @param {Float32Array[]} data */
  keep(kind, data) {
    const c = this.au.ctx;
    const buf = c.createBuffer(2, data[0].length, c.sampleRate);
    data.forEach((d, i) => buf.getChannelData(i).set(d));
    this.todo = this.todo.filter((j) => j.kind !== kind);
    this.ready[kind] = buf;
    return buf;
  }

  /** @param {TuneKind} kind @param {number} t */
  play(kind, t) {
    let buf = this.ready[kind];
    if (!buf) {
      const job = this.todo.find((j) => j.kind === kind);
      if (!job) return;
      let step = job.steps.next();
      while (!step.done) step = job.steps.next();
      buf = this.keep(kind, step.value);
    }
    if (this.now && t < this.nowEnd) {
      this.now.gain.cancelScheduledValues(t);
      this.now.gain.setTargetAtTime(0, t, 0.05);
      if (this.nowSrc?.stop) this.nowSrc.stop(Math.min(this.nowEnd, t + 0.4));
      this.au.endRoom(this.roomEntry, t);
    }
    const src = this.au.ctx.createBufferSource();
    src.buffer = buf;
    const out = (this.now = this.g(LEVEL[kind]));
    this.nowSrc = src;
    src.connect(out).connect(this.au.bus.modeFx);
    if (this.au.room) out.connect(this.g(0.14)).connect(this.au.room.in);
    src.start(t);
    const { musicTune, engineTune } = this.au.bus;
    const len = tuneLength(kind);
    const end = t + len;
    const hold = Math.max(0, len - 0.45);
    this.nowEnd = end;
    for (const [node, v] of /** @type {[GainNode, number][]} */ ([[musicTune, UNDER.music], [engineTune, UNDER.engine]])) {
      node.gain.cancelScheduledValues(t);
      node.gain.setTargetAtTime(this.au.heard ? v : 1, t, 0.04);
      node.gain.setTargetAtTime(1, t + hold, 0.12);
    }
    this.roomEntry = this.au.makeRoom(UNDER.rest, hold, t);
    this.order(kind, this.take[kind] + 1);
    whenIdle(() => this.make());
  }

  /** Fades out a playing tune, releases its gains and ends its room. @param {number} [t] */
  stop(t = this.au.ctx.currentTime) {
    if (!this.now || t >= this.nowEnd) {
      if (this.now && t >= this.nowEnd) {
        this.now = null;
        this.nowSrc = null;
        this.roomEntry = null;
      }
      return;
    }
    const out = this.now;
    const src = this.nowSrc;
    const room = this.roomEntry;
    const end = this.nowEnd;
    this.now = null;
    this.nowSrc = null;
    this.roomEntry = null;
    out.gain.cancelScheduledValues(t);
    out.gain.setTargetAtTime(0, t, 0.05);
    if (src?.stop) src.stop(Math.min(end, t + 0.4));
    const { musicTune, engineTune } = this.au.bus;
    for (const node of /** @type {GainNode[]} */ ([musicTune, engineTune])) {
      node.gain.cancelScheduledValues(t);
      node.gain.setTargetAtTime(1, t, 0.1);
    }
    this.au.endRoom(room, t);
  }
}
