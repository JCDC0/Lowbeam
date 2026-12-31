/**
 * Plays the turbo weapon (turbo-samples.js) on the graph of `AudioSystem` (audio.js): through the camera low-pass like the engine, in a large room,
 * with the engine and the music stepping back while it winds up and bursts.
 *
 * A sound is made while it plays, a piece at a time: its length is known only when it begins, and a whole one at once would cost a frame.
 */

import { clamp } from '../core/mathx.js';
import { blank, burst, room, windDown, windUp } from './turbo-samples.js';

/** @typedef {'charge' | 'burst' | 'tired' | ''} TurboPhase */
/** `seconds` is how long the phase lasts, `sick` how broken the turbo is (0 to 1), `short` the brutal short one. @typedef {{ seconds?: number, sick?: number, short?: boolean }} TurboOrder */

/** How loud each act is, how much of it the room gives back, and what the engine and the music are turned down to meanwhile. */
export const ACTS = {
  charge: { gain: 1.8, wet: 0.5, engine: 0.65, music: 0.65 },
  burst: { gain: 1.7, wet: 0.26, engine: 0.8, music: 0.6 },
  tired: { gain: 1.1, wet: 0.5, engine: 1, music: 1 },
};
/** The share that goes round the camera low-pass: in the cockpit the scream would be lost behind the glass. */
const DIRECT = 0.35;
/** Seconds the burst goes on past its time: a game that runs late must not leave a hole before the cut. */
const SPARE = 0.6;
/** Seconds made before a sound starts, and in each piece after it. */
const FIRST = 0.22;
const PIECE = 0.12;
/** The longest any act may sound. */
const LONGEST = 12;

export class TurboSounds {
  /** @param {import('./audio.js').AudioSystem} au @param {{ g: (v?: number) => GainNode }} kit */
  constructor(au, { g }) {
    this.au = au;
    this.g = g;
    const c = au.ctx;
    const ears = room(c.sampleRate, 7);
    const buf = c.createBuffer(2, ears[0].length, c.sampleRate);
    ears.forEach((d, i) => buf.getChannelData(i).set(d));
    const hall = c.createConvolver();
    // It is levelled already.
    hall.normalize = false;
    hall.buffer = buf;
    this.in = g(1);
    this.send = g(0);
    this.tail = g(1);
    const out = g(1);
    this.in.connect(out);
    this.send.connect(hall).connect(this.tail).connect(out);
    out.connect(g(1 - DIRECT)).connect(au.bus.view);
    out.connect(g(DIRECT)).connect(au.bus.modeFx);
    /** What sounds now. @type {{ out: GainNode, src: AudioBufferSourceNode[], timer: any } | null} */
    this.now = null;
  }

  /**
   * One act begins, or with '' all of it ends. @param {TurboPhase} phase @param {TurboOrder} o @param {number} t
   */
  play(phase, { seconds = 1, sick = 0, short = false }, t) {
    this.stop(t);
    const act = phase ? ACTS[phase] : null;
    const { engineIn, musicDuck } = this.au.bus;
    const under = this.au.heard ? act : null;
    for (const [node, v] of [[engineIn, under?.engine ?? 1], [musicDuck, under?.music ?? 1]]) {
      node.gain.cancelScheduledValues(t);
      node.gain.setTargetAtTime(v, t, v < 1 ? 0.05 : 0.25);
      // Should nobody say that it is over.
      if (v < 1) node.gain.setTargetAtTime(1, t + seconds + SPARE, 0.25);
    }
    this.tail.gain.cancelScheduledValues(t);
    this.tail.gain.setTargetAtTime(act ? 1 : 0, t, act ? 0.005 : 0.12);
    if (!act) return;
    const sr = this.au.ctx.sampleRate;
    const seed = Math.floor(Math.random() * 1e9);
    const time = clamp(seconds, 0.1, LONGEST);
    const out = blank(sr, phase === 'burst' ? time + SPARE : phase === 'tired' ? Math.min(time, 2) : time);
    const make = phase === 'charge' ? windUp(out, sr, seed, clamp(sick, 0, 1)) : phase === 'burst' ? burst(out, sr, seed, time, short) : windDown(out, sr, seed);
    this.send.gain.setValueAtTime(act.wet, t);
    this.stream(out, make, act.gain, t);
  }

  /** Plays `out` from `t` on while `make` still fills it. @param {Float32Array[]} out @param {Generator<number>} make @param {number} gain @param {number} t */
  stream(out, make, gain, t) {
    const c = this.au.ctx;
    const sr = c.sampleRate;
    const start = Math.ceil(t * sr);
    const voice = { out: this.g(gain), src: /** @type {AudioBufferSourceNode[]} */ ([]), timer: /** @type {any} */ (0) };
    voice.out.connect(this.in);
    voice.out.connect(this.send);
    this.now = voice;
    const live = !('startRendering' in c);
    let done = 0;
    const next = () => {
      const from = done;
      const want = from + sr * (from ? PIECE : FIRST);
      while (done < Math.min(want, out[0].length)) done = make.next().value;
      const buf = c.createBuffer(2, done - from, sr);
      out.forEach((d, i) => buf.getChannelData(i).set(d.subarray(from, done)));
      const src = c.createBufferSource();
      src.buffer = buf;
      src.connect(voice.out);
      // A piece that comes late starts in its middle, so the ones after it stay on time.
      const late = Math.max(0, c.currentTime - (start + from) / sr);
      if (late < buf.duration) {
        src.start((start + from) / sr + late, late);
        voice.src.push(src);
      }
      if (done >= out[0].length) return;
      if (live) voice.timer = setTimeout(next, 15);
      else next();
    };
    next();
  }

  /** What sounds now is gone in a few hundredths of a second, without a click. @param {number} t */
  stop(t) {
    const voice = this.now;
    if (!voice) return;
    this.now = null;
    clearTimeout(voice.timer);
    voice.out.gain.cancelScheduledValues(t);
    voice.out.gain.setTargetAtTime(0, t, 0.007);
    for (const src of voice.src) src.stop(t + 0.08);
  }
}
