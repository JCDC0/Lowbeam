/**
 * All sound, synthesized: nothing is loaded from a file. One `audio` singleton owns the
 * Web Audio graph. The page calls `unlock()` on the first key or click (browsers keep
 * audio suspended until then), `setMode()` when the screen changes, `setCar()` when the
 * car changes and `update()` once per drive frame.
 *
 * Channels, each with a volume (0 to 1) and an on switch, saved in localStorage:
 *   master    everything
 *   engine    the engine voice
 *   effects   tires, road, wind, impacts, the pump, menu chirps
 *   ambience  crickets, wind in the trees, the lake, the town hum
 *   music     the soundtrack
 *
 * A settings menu needs only: `audio.settings`, `setVolume`, `setOn`, `toggle`, `onChange`
 * and `ui(name)` for menu chirps.
 *
 * Every time-dependent call takes an optional `at` (seconds on the context clock), so the
 * same code runs live and in an OfflineAudioContext for rendering and tests.
 */

import { SIREN_VOICES } from './siren.js';
import { store } from '../core/store.js';
import { clamp } from '../core/mathx.js';
import { MusicPlayer } from './music.js';
import { ContactSounds } from './contact-sounds.js';
import { PassBy } from './passby.js';
import { TRAFFIC_VOICES, trafficVoices, hornOf, panOf } from './traffic-voices.js';
import { rainGains } from './rain.js';
import { DamageSounds, fade, HEARD } from './damage-sounds.js';
import { Tunes } from './tunes.js';
import { TurboSounds } from './turbo-sounds.js';
import { boreRoom, room as turboRoom } from './turbo-samples.js';
import { BORE_AUDIO } from './env.js';
import { WeaponSounds } from './weapon-sounds.js';
import { heardAt } from './hearing.js';
import { fallHeard, waterfallLoop } from './water-samples.js';
import { weatherLook } from '../render/weather.js';

/** @typedef {string} Channel */
/** @typedef {'title' | 'garage' | 'loading' | 'drive' | 'pause' | 'map' | 'free'} Mode */
/** @typedef {{ volume: number, on: boolean }} ChannelSetting */
/** @typedef {import('./passby.js').PassByEvent} PassByEvent */

export const CHANNELS = /** @type {const} */ (['master', 'engine', 'effects', 'ambience', 'music', 'rain']);

/** @type {Record<Channel, ChannelSetting>} */
const DEFAULTS = {
  master: { volume: 0.85, on: true },
  engine: { volume: 0.9, on: true },
  effects: { volume: 0.9, on: true },
  ambience: { volume: 0.8, on: true },
  music: { volume: 0.55, on: true },
  rain: { volume: 0.85, on: true },
};

/** How loud each part of the world is on each screen. */
const MODES = {
  title: { engine: 0, fx: 0, amb: 0, music: 1, rain: 0 },
  garage: { engine: 0.75, fx: 0, amb: 0, music: 0.8, rain: 0.25 },
  loading: { engine: 0, fx: 0, amb: 0, music: 0.5, rain: 0 },
  drive: { engine: 1, fx: 1, amb: 1, music: 1, rain: 1 },
  pause: { engine: 0, fx: 0, amb: 0.2, music: 0.45, rain: 0.4 },
  map: { engine: 0.18, fx: 0.35, amb: 0.4, music: 0.7, rain: 0.5 },
  free: { engine: 1, fx: 1, amb: 1, music: 1, rain: 1 },
};

/** Low-pass cutoff and loudness of the vehicle sounds per camera. The cockpit is a closed room. */
const VIEW = {
  chase: { lp: 9000, gain: 1 },
  car: { lp: 9500, gain: 1 },
  far: { lp: 9000, gain: 1 },
  hood: { lp: 3600, gain: 0.95 },
  bumper: { lp: 12000, gain: 1.05 },
  cockpit: { lp: 1700, gain: 0.82 },
};

const LOOSE = new Set(['gravel', 'dirt', 'grass', 'sand', 'rock']);

/** @param {AudioParam} p @param {number} v @param {number} t @param {number} [tau] */
function glide(p, v, t, tau = 0.06) {
  p.cancelScheduledValues(t);
  p.setTargetAtTime(v, t, tau);
}

/** @param {AudioParam} p @param {number} v @param {number} t */
function put(p, v, t) {
  p.cancelScheduledValues(t);
  p.setValueAtTime(v, t);
}

/**
 * A looping noise buffer.
 * @param {BaseAudioContext} ctx @param {number} seconds @param {'white' | 'pink' | 'crackle'} kind
 */
function noiseBuffer(ctx, seconds, kind) {
  const n = Math.round(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(1, n, ctx.sampleRate);
  const d = buf.getChannelData(0);
  if (kind === 'white') {
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
  } else if (kind === 'pink') {
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < n; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + w * 0.0555179;
      b1 = 0.99332 * b1 + w * 0.0750759;
      b2 = 0.969 * b2 + w * 0.153852;
      b3 = 0.8665 * b3 + w * 0.3104856;
      b4 = 0.55 * b4 + w * 0.5329522;
      b5 = -0.7616 * b5 - w * 0.016898;
      d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
      b6 = w * 0.115926;
    }
  } else {
    const p = 600 / ctx.sampleRate;
    for (let i = 0; i < n; i++) d[i] = Math.random() < p ? (Math.random() * 2 - 1) * (0.3 + Math.random() * 0.7) : 0;
  }
  return buf;
}

/** Peak gain of a siren right beside the player, and of the rotor overhead. */
const SIREN_LEVEL = 0.16;
const ROTOR_LEVEL = 0.9;
/** Peak gain of a nearby car's engine, and of its tires on the road. */
const TRAFFIC_LEVEL = 0.8;
const TRAFFIC_TIRE_LEVEL = 0.2;
/** Peak gain of a horn beside the player, and of a car's tires screeching to a stop. */
const HORN_LEVEL = 0.25;
const SCREECH_LEVEL = 0.5;
/** The nitrous hiss while it flows. */
const N2O_LEVEL = 0.14;

/** How loud what goes on all the time is against what happens. */
const BED = 0.67;

export class AudioSystem {
  constructor() {
    /** @type {Record<Channel, ChannelSetting>} */
    this.settings = JSON.parse(JSON.stringify(DEFAULTS));
    const saved = store.get('audio', null);
    if (saved) for (const c of CHANNELS) if (saved[c]) Object.assign(this.settings[c], { volume: clamp(Number(saved[c].volume), 0, 1), on: saved[c].on !== false });
    /** @type {(() => void)[]} */
    this.listeners = [];
    /** @type {BaseAudioContext | null} */
    this.ctx = null;
    this.built = false;
    /** @type {Mode} */
    this.mode = 'title';
    this.view = 'chase';
    /** @type {any} */
    this.bus = null;
    /** @type {any} */
    this.fx = null;
    /** @type {any} */
    this.amb = null;
    /** @type {any} */
    this.white = null;
    /** @type {any} */
    this.crackle = null;
    /** @type {any} */
    this.analyser = null;
    /** @type {any} */
    this.scratch = null;
    /** @type {any} */
    this.engine = null;
    this.spec = null;
    this.bovN = 0;
    this.popN = 0;
    this.blowN = 0;
    this.lastPops = 0;
    this.lastBlow = 0;
    this.lastGear = 1;
    this.lastThrottle = 0;
    this.lastN2o = false;
    this.pumping = false;
    this.music = null;
    /** Fires, bursts and what else a breaking car does. @type {DamageSounds | null} */
    this.damage = null;
    /** Crashes, scrapes and passing cars. @type {ContactSounds | null} */
    this.contacts = null;
    /** The turbo weapon. @type {TurboSounds | null} */
    this.turbine = null;
    /** Weapons, cases and items. @type {WeaponSounds | null} */
    this.weapons = null;
    /** @type {Tunes | null} */
    this.tunes = null;
    /** What `makeRoom` was asked for lately. @type {{ from: number, to: number, v: number }[]} */
    this.rooms = [];
    this.roomLevel = 1;
    /** Whether there are houses round the player: a blast comes back from their walls. */
    this.town = false;
    this.loud = 0;
    /** Shared convolver room matching the turbo room. @type {{ hall: ConvolverNode, in: GainNode, out: GainNode } | null} */
    this.room = null;
    /** Deep concrete room created on first entry into a bore. @type {{ hall: ConvolverNode, in: GainNode, out: GainNode } | null} */
    this.boreRoom = null;
    this.humCrackleAt = 0;
    /** Watches the nearby traffic for cars going past the player. */
    this.passby = new PassBy();
    /** Called with each recorded track as it starts, for a "now playing" line. */
    this.onTrack = /** @type {((t: import('./soundtrack.js').Track) => void) | null} */ (null);
  }

  /** The graph node the music player connects to, once unlocked. */
  get musicBus() {
    return this.bus ? this.bus.musicMode : null;
  }

  /** Called after any setting changes. @param {() => void} fn */
  onChange(fn) {
    this.listeners.push(fn);
    return () => (this.listeners = this.listeners.filter((l) => l !== fn));
  }

  /** RMS of what is going to the speakers right now, 0 to 1. For checks and meters. */
  level() {
    if (!this.built) return 0;
    if (!this.analyser) {
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 1024;
      this.bus.out.connect(this.analyser);
      this.scratch = new Float32Array(1024);
    }
    this.analyser.getFloatTimeDomainData(this.scratch);
    let sum = 0;
    for (const x of this.scratch) sum += x * x;
    return Math.sqrt(sum / this.scratch.length);
  }

  /** @param {Channel} ch @param {number} v 0 to 1 */
  setVolume(ch, v) {
    this.settings[ch].volume = clamp(v, 0, 1);
    this.commit();
  }

  /** @param {Channel} ch @param {boolean} on */
  setOn(ch, on) {
    this.settings[ch].on = !!on;
    this.commit();
  }

  /** @param {Channel} ch */
  toggle(ch) {
    this.setOn(ch, !this.settings[ch].on);
    return this.settings[ch].on;
  }

  commit() {
    store.set('audio', this.settings);
    this.applyChannels();
    for (const l of this.listeners) l();
  }

  applyChannels(at = this.ctx ? this.ctx.currentTime : 0) {
    if (!this.bus) return;
    for (const c of CHANNELS) {
      const s = this.settings[c];
      glide(this.bus[c].gain, s.on ? s.volume * s.volume : 0, at, 0.04);
    }
  }

  /**
   * Starts audio. Call from a key or click; later calls only resume a suspended context.
   * @param {BaseAudioContext} [context] an OfflineAudioContext, for rendering
   */
  async unlock(context) {
    if (!this.ctx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!context && !Ctx) return false;
      this.ctx = context || new Ctx({ latencyHint: 'interactive' });
      try {
        await this.build(this.ctx);
      } catch (err) {
        console.warn('audio: could not start', err);
        this.ctx = null;
        return false;
      }
    }
    if (this.ctx.state === 'suspended' && !('startRendering' in this.ctx)) await /** @type {AudioContext} */ (this.ctx).resume();
    return true;
  }

  /** @param {BaseAudioContext} c */
  async build(c) {
    await c.audioWorklet.addModule(new URL('./engine-worklet.js', import.meta.url).href);
    const g = (v = 0) => {
      const n = c.createGain();
      n.gain.value = v;
      return n;
    };
    const bq = (type, f, q = 1) => {
      const n = c.createBiquadFilter();
      n.type = type;
      n.frequency.value = f;
      n.Q.value = q;
      return n;
    };
    /** @type {any} */
    const bus = (this.bus = {});
    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.knee.value = 14;
    comp.ratio.value = 4;
    comp.attack.value = 0.004;
    comp.release.value = 0.2;
    bus.master = g(0);
    // What happens is loud on purpose (`makeRoom`): the last few dB are held here, or they would be cut off square.
    const limit = c.createDynamicsCompressor();
    limit.threshold.value = -4;
    limit.knee.value = 3;
    limit.ratio.value = 20;
    limit.attack.value = 0.001;
    limit.release.value = 0.08;
    bus.out = limit;
    bus.master.connect(comp).connect(limit).connect(c.destination);
    // What goes on all the time, and steps back when something happens (`makeRoom`): the channels in `bed`, the effects that go on in `loops`.
    bus.bed = g(BED);
    bus.bed.connect(bus.master);
    bus.loops = g(BED);
    for (const ch of CHANNELS) if (ch !== 'master') (bus[ch] = g(0)).connect(ch === 'effects' ? bus.master : bus.bed);
    bus.modeEngine = g(0);
    bus.modeFx = g(0);
    bus.modeAmb = g(0);
    bus.musicMode = g(0);
    bus.modeRain = g(0);
    bus.view = bq('lowpass', 9000, 0.7);
    bus.viewGain = g(1);
    bus.view.connect(bus.viewGain);
    bus.loops.connect(bus.view);
    bus.viewGain.connect(bus.modeFx);
    bus.viewE = bq('lowpass', 9000, 0.7);
    bus.viewEGain = g(1);
    bus.engineIn = g(1);
    bus.engineTune = g(1);
    bus.boreE = bq('lowpass', 12000, 0.7);
    bus.boreEGain = g(1);
    bus.boreEngineSend = g(0);
    bus.engineIn.connect(bus.engineTune).connect(bus.modeEngine);
    bus.modeEngine.connect(bus.boreE).connect(bus.boreEGain).connect(bus.viewE);
    bus.modeEngine.connect(bus.boreEngineSend);
    bus.viewE.connect(bus.viewEGain);
    bus.viewEGain.connect(bus.engine);
    bus.viewRain = bq('lowpass', 9500, 0.7);
    bus.viewRainGain = g(1);
    bus.viewRain.connect(bus.viewRainGain);
    bus.viewRainGain.connect(bus.modeRain);
    bus.modeFx.connect(bus.effects);
    bus.modeAmb.connect(bus.ambience);
    bus.musicDuck = g(1);
    bus.musicTune = g(1);
    bus.musicMode.connect(bus.musicDuck).connect(bus.musicTune).connect(bus.music);
    bus.modeRain.connect(bus.rain);
    bus.ui = g(0.5);
    bus.ui.connect(bus.effects);

    const white = noiseBuffer(c, 2, 'white');
    const pink = noiseBuffer(c, 4, 'pink');
    const crackle = noiseBuffer(c, 3, 'crackle');
    this.white = white;
    this.crackle = crackle;
    /** @param {AudioBuffer} buf */
    const loop = (buf) => {
      const s = c.createBufferSource();
      s.buffer = buf;
      s.loop = true;
      s.start(0, Math.random() * buf.duration);
      return s;
    };
    /** Looped noise through a filter into a gain that is returned. */
    const layer = (buf, filter, dest = bus.loops) => {
      const gain = g(0);
      loop(buf).connect(filter).connect(gain).connect(dest);
      return { gain, filter };
    };

    this.fx = {
      road: layer(pink, bq('lowpass', 260, 0.7)),
      gravel: layer(crackle, bq('bandpass', 2300, 0.6)),
      wind: layer(pink, bq('bandpass', 700, 0.5)),
      scrub: layer(white, bq('bandpass', 950, 1.3)),
      squeal: layer(white, bq('bandpass', 1250, 14)),
      squeal2: layer(white, bq('bandpass', 2150, 9)),
      // Nitrous: a high hiss from the lines while it flows.
      n2o: layer(white, bq('highpass', 3400, 0.7)),
      // Wet tire hiss on tarmac at speed.
      wetTire: layer(white, bq('highpass', 3200, 0.7)),
      // Splash hiss from wheels driving through a ford.
      fordHiss: layer(white, bq('bandpass', 2600, 0.8)),
    };

    // Rain bed, stationary patter and roof drumming (under shelter).
    const rainBedFilter = bq('lowpass', 2400, 0.7);
    const rainBedGain = g(0);
    loop(pink).connect(rainBedFilter).connect(rainBedGain).connect(bus.viewRain);

    const rainPatterFilter = bq('bandpass', 1500, 1.8);
    const rainPatterGain = g(0);
    loop(crackle).connect(rainPatterFilter).connect(rainPatterGain).connect(bus.viewRain);

    const roofPatterFilter = bq('bandpass', 920, 2.5);
    const roofPatterGain = g(0);
    loop(white).connect(roofPatterFilter).connect(roofPatterGain).connect(bus.viewRain);

    this.rainNodes = {
      bedFilter: rainBedFilter, bedGain: rainBedGain,
      patterFilter: rainPatterFilter, patterGain: rainPatterGain,
      roofFilter: roofPatterFilter, roofGain: roofPatterGain,
    };

    const pumpHum = c.createOscillator();
    pumpHum.type = 'triangle';
    pumpHum.frequency.value = 93;
    pumpHum.start();
    const pumpGain = g(0);
    pumpHum.connect(bq('lowpass', 420)).connect(pumpGain).connect(bus.view);
    const pumpFlow = layer(pink, bq('lowpass', 520, 0.8));
    this.fx.pump = { gain: pumpGain, flow: pumpFlow.gain };

    const lfo = (type, freq, depth, target) => {
      const o = c.createOscillator();
      o.type = type;
      o.frequency.value = freq;
      const d = g(depth);
      o.connect(d).connect(target);
      o.start();
      return o;
    };
    /** @type {any} */
    const amb = (this.amb = {});
    const ambLayer = (buf, filter, base, lfoHz, lfoDepth) => {
      const mod = g(base);
      loop(buf).connect(filter).connect(mod);
      if (lfoHz) lfo('sine', lfoHz, lfoDepth, mod.gain);
      const level = g(0);
      mod.connect(level).connect(bus.modeAmb);
      return level;
    };
    amb.trees = ambLayer(pink, bq('bandpass', 560, 0.45), 0.6, 0.071, 0.4);
    amb.breeze = ambLayer(pink, bq('lowpass', 380, 0.5), 0.7, 0.043, 0.3);
    amb.water = ambLayer(pink, bq('lowpass', 520, 0.6), 0.55, 0.19, 0.45);
    amb.crickets = g(0);
    amb.crickets.connect(bus.modeAmb);
    [[4300, 31, 0.19], [4750, 27, 0.27], [5180, 36, 0.11], [5600, 24, 0.35]].forEach(([f, rate, burstRate]) => {
      const gate = g(0.5);
      lfo('square', rate, 0.5, gate.gain);
      const burst = g(0.5);
      lfo('sine', burstRate, 0.5, burst.gain);
      loop(white).connect(bq('bandpass', f, 45)).connect(g(10)).connect(gate).connect(burst).connect(amb.crickets);
    });
    amb.town = ambLayer(pink, bq('bandpass', 180, 0.45), 0.7, 0.053, 0.22);
    amb.hum = g(0);
    [[100, 1], [200, 0.6], [300, 0.35]].forEach(([f, weight]) => {
      loop(white).connect(bq('bandpass', f, 30)).connect(g(weight)).connect(amb.hum);
    });
    amb.hum.connect(bus.modeAmb);

    // Three police sirens: a square and a slightly detuned saw through a band-pass (the horn) into
    // a panner, through the camera low-pass so the cockpit muffles them like the tires.
    this.sirenSlots = Array.from({ length: SIREN_VOICES }, () => {
      const osc = c.createOscillator();
      osc.type = 'square';
      osc.frequency.value = 700;
      const osc2 = c.createOscillator();
      osc2.type = 'sawtooth';
      osc2.frequency.value = 704;
      const horn = bq('bandpass', 1500, 0.8);
      const soft = bq('lowpass', 3600, 0.7);
      const gain = g(0);
      const roomSend = g(0);
      const boreSend = g(0);
      const pan = c.createStereoPanner ? c.createStereoPanner() : g(1);
      osc.connect(horn);
      osc2.connect(g(0.5)).connect(horn);
      horn.connect(soft).connect(gain).connect(pan).connect(bus.loops);
      soft.connect(roomSend);
      soft.connect(boreSend);
      osc.start();
      osc2.start();
      return { osc, osc2, soft, gain, roomSend, boreSend, pan, key: -1 };
    });
    // The cars around the player (traffic-voices.js): an engine voice through a low-pass that opens
    // with the revs, and its tires on the road, panned together.
    this.trafficSlots = Array.from({ length: TRAFFIC_VOICES }, () => {
      const node = new AudioWorkletNode(c, 'lowbeam-engine', { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [1], processorOptions: { voice: 'i4', half: true } });
      const tone = bq('lowpass', 800, 0.8);
      const gain = g(0);
      const pan = c.createStereoPanner ? c.createStereoPanner() : g(1);
      node.connect(tone);
      tone.connect(gain).connect(pan);
      const tire = g(0);
      const tireFilter = bq('bandpass', 900, 0.7);
      loop(white).connect(tireFilter).connect(tire).connect(pan);
      pan.connect(bus.loops);
      const p = node.parameters;
      return { node, engine: 'i4', rpm: p.get('rpm'), load: p.get('load'), tone, gain, tire, tireFilter, pan, key: -1 };
    });
    // The rotor: low noise chopped by the blade pass.
    {
      const chop = g(0.5);
      const lfoOsc = c.createOscillator();
      lfoOsc.type = 'triangle';
      lfoOsc.frequency.value = 11;
      lfoOsc.connect(g(0.5)).connect(chop.gain);
      lfoOsc.start();
      const level = g(0);
      loop(pink).connect(bq('lowpass', 170, 0.9)).connect(chop).connect(level).connect(bus.loops);
      this.rotor = { lfo: lfoOsc, level };
    }

    const ears = turboRoom(c.sampleRate, 7);
    const roomBuf = c.createBuffer(2, ears[0].length, c.sampleRate);
    ears.forEach((d, i) => roomBuf.getChannelData(i).set(d));
    const hall = c.createConvolver();
    hall.normalize = false;
    hall.buffer = roomBuf;
    const roomIn = g(1);
    const roomOut = g(1);
    roomIn.connect(hall).connect(roomOut);
    roomOut.connect(g(0.65)).connect(bus.view);
    roomOut.connect(g(0.35)).connect(bus.modeFx);
    const fallRaw = waterfallLoop(c.sampleRate, 91, 4.0);
    const fallBuf = c.createBuffer(1, fallRaw.length, c.sampleRate);
    fallBuf.getChannelData(0).set(fallRaw);
    const fallFilter = bq('lowpass', 12000, 0.7);
    const fallGain = g(0);
    const fallRoomSend = g(0);
    loop(fallBuf).connect(fallFilter).connect(fallGain).connect(bus.modeAmb);
    fallGain.connect(fallRoomSend);
    this.fallVoice = { filter: fallFilter, gain: fallGain, roomSend: fallRoomSend };

    this.room = { hall, in: roomIn, out: roomOut };
    for (const slot of this.sirenSlots) slot.roomSend.connect(roomIn);
    fallRoomSend.connect(roomIn);

    this.damage = new DamageSounds(this, { g, bq, loop, lfo, pink, white, crackle });
    this.contacts = new ContactSounds(this, { g, bq });
    this.turbine = new TurboSounds(this, { g });
    this.weapons = new WeaponSounds(this, { g, bq });
    this.tunes = new Tunes(this, { g });

    this.built = true;
    this.applyChannels(0);
    this.setMode(this.mode, 0);
    if (this.spec) this.setCar(this.spec);
    this.music = new MusicPlayer(this);
    this.music.setMode(this.mode, 0);
  }

  /** Lazily builds the 1.8 s concrete bore reverb room on first tunnel entry. */
  ensureBoreRoom() {
    if (this.boreRoom || !this.ctx || !this.bus) return;
    const c = this.ctx;
    const ears = boreRoom(c.sampleRate, 13, BORE_AUDIO.tail);
    const buf = c.createBuffer(2, ears[0].length, c.sampleRate);
    ears.forEach((d, i) => buf.getChannelData(i).set(d));
    const hall = c.createConvolver();
    hall.normalize = false;
    hall.buffer = buf;
    const input = c.createGain();
    const out = c.createGain();
    input.connect(hall).connect(out).connect(this.bus.view);
    this.bus.boreEngineSend.connect(input);
    for (const slot of this.sirenSlots || []) slot.boreSend.connect(input);
    this.boreRoom = { hall, in: input, out };
  }

  /** @param {Mode} mode @param {number} [at] */
  setMode(mode, at) {
    this.mode = mode;
    if (!this.built) return;
    const t = at ?? this.ctx.currentTime;
    const m = MODES[mode] || MODES.drive;
    glide(this.bus.modeEngine.gain, m.engine, t, 0.12);
    glide(this.bus.modeFx.gain, m.fx, t, 0.08);
    glide(this.bus.modeAmb.gain, m.amb, t, 0.4);
    glide(this.bus.musicMode.gain, m.music, t, 0.5);
    glide(this.bus.modeRain.gain, m.rain ?? 0, t, 0.3);
    if (m.fx === 0) this.tunes?.stop(t);
    if (mode === 'title' || mode === 'loading') {
      this.loud = 0;
      this.pump(false, t);
      this.turbo('', {}, t);
      this.weapons?.stopAll(t);
    }
    this.music?.setMode(mode, t);
  }

  /** @param {'chase' | 'car' | 'far' | 'hood' | 'bumper' | 'cockpit'} view @param {number} [at] */
  setView(view, at) {
    if (view === this.view || !this.built) {
      this.view = view;
      return;
    }
    this.view = view;
    const t = at ?? this.ctx.currentTime;
    const v = VIEW[view] || VIEW.chase;
    for (const [filter, gain] of [[this.bus.view, this.bus.viewGain], [this.bus.viewE, this.bus.viewEGain]]) {
      glide(filter.frequency, v.lp, t, 0.05);
      glide(gain.gain, v.gain, t, 0.05);
    }
    const interior = view === 'cockpit';
    glide(this.bus.viewRain.frequency, interior ? 1600 : 9500, t, 0.05);
    glide(this.bus.viewRainGain.gain, interior ? 0.55 : 1, t, 0.05);
  }

  /** Builds a fresh engine voice for the car. @param {import('../vehicles/specs.js').CarSpec} spec */
  setCar(spec, state = null) {
    this.spec = spec;
    if (!this.built) return;
    const c = this.ctx;
    if (this.engine) {
      // Taken off the graph it would go on computing, unheard.
      this.engine.node.port.postMessage('stop');
      this.engine.node.disconnect();
      this.engine = null;
    }
    const node = new AudioWorkletNode(c, 'lowbeam-engine', { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [1], processorOptions: { voice: spec.engine.voice } });
    node.connect(this.bus.engineIn);
    const p = node.parameters;
    this.engine = { node, rpm: p.get('rpm'), load: p.get('load'), boost: p.get('boost'), limiter: p.get('limiter'), on: p.get('on'), bov: p.get('bov'), pop: p.get('pop'), damage: p.get('damage'), overrev: p.get('overrev'), blow: p.get('blow') };
    put(this.engine.rpm, spec.engine.idle, c.currentTime);
    put(this.engine.on, 1, c.currentTime);
    this.bovN = 0;
    this.popN = 0;
    this.blowN = 0;
    this.lastPops = state?.fx.pops ?? 0;
    this.lastBlow = state?.blowCount ?? 0;
  }

  /** The engine blips when a car is chosen in the garage. @param {number} [at] */
  garageBlip(at) {
    if (!this.engine || !this.spec) return;
    const t = at ?? this.ctx.currentTime;
    const e = this.engine;
    const idle = this.spec.engine.idle;
    const top = Math.min(this.spec.engine.redline * 0.62, 5200);
    for (const [p, v0, v1, v2] of [[e.rpm, idle, top, idle], [e.load, 0.04, 1, 0.04]]) {
      p.cancelScheduledValues(t);
      p.setValueAtTime(v0, t);
      p.linearRampToValueAtTime(v1, t + 0.16);
      p.setValueAtTime(v1, t + 0.28);
      p.linearRampToValueAtTime(v2, t + 0.85);
    }
    put(e.on, 1, t);
    if (this.spec.engine.turbo) {
      put(e.boost, 0, t);
      e.boost.setValueAtTime(0, t);
      e.boost.linearRampToValueAtTime(this.spec.engine.turbo.boost * 0.7, t + 0.3);
      e.boost.linearRampToValueAtTime(0, t + 0.9);
      this.bovN++;
      put(e.bov, this.bovN + 0.8, t + 0.3);
    }
  }

  /**
   * One drive frame. `f.state` is the vehicle state, `f.boost` the gauge boost in bar,
   * `f.env` the EnvMap result around the car. `f.mountain` (on the pass) and `f.rival` (meters
   * to the nearest street racer) set the music's mood.
   * `f.sirens` are the police sirens heard this frame and `f.rotor` the helicopter (siren.js);
   * `f.pursuit` says the police are after the player, for the music.
   * `f.horns` and `f.screeches` are the civilians' horns and tires since the last frame (manners.js).
   * @param {{ dt: number, state: any, spec: any, boost: number, view: string, env: { forest: number, town: number, water: number, bore?: number }, pad: boolean, humDist?: number, lampTicks?: number, plankTicks?: number, oilPour?: boolean, flaming?: boolean, jamming?: boolean, mountain?: boolean, rival?: number, rally?: boolean, traffic?: any[], sirens?: (ReturnType<typeof import('./siren.js').sirenVoices>[number] & { d?: number, seen?: boolean })[], rotor?: { rate: number, gain: number }, pursuit?: boolean, horns?: import('../traffic/manners.js').Horn[], screeches?: import('../traffic/manners.js').Screech[], weather?: number, wet?: number, underRoof?: boolean, fires?: import('./damage-sounds.js').Source[], wrecks?: { x: number, z: number, speed: number }[], rub?: import('./contact-sounds.js').Rub | null, fall?: { d: number, seen?: boolean } | null }} f
   * @param {number} [at]
   */
  update(f, at) {
    if (!this.built || !this.engine) return;
    const t = at ?? this.ctx.currentTime;
    const s = f.state;
    const spec = f.spec;
    const weather = f.weather || 0;
    const wet = f.wet ?? weatherLook(weather).wet;
    this.setView(/** @type {any} */ (f.view), t);
    this.music?.setSpeed(f.state.speed * 3.6, t);
    this.music?.setScene(!!f.mountain, f.rival ?? Infinity, !!f.pursuit);
    const env = f.env;
    const inBore = (env.bore || 0) > 0.5;
    if (inBore) this.ensureBoreRoom();
    glide(this.bus.boreEGain.gain, inBore ? BORE_AUDIO.boostGain : 1, t, 0.08);
    glide(this.bus.boreE.frequency, inBore ? BORE_AUDIO.engineLp : 12000, t, 0.08);
    glide(this.bus.boreEngineSend.gain, inBore && this.boreRoom ? 0.85 : 0, t, 0.12);
    this.loud = f.pursuit ? 1 : 0;
    this.sirens(f.sirens || [], f.rotor || { rate: 0, gain: 0 }, t, inBore);
    if (inBore && (f.lampTicks || 0) > 0) {
      const n = Math.min(3, f.lampTicks || 0);
      for (let k = 0; k < n; k++) {
        this.noiseBurst(t + k * 0.04, { f: 650, q: 1.4, dur: 0.025, gain: 0.06, dest: this.bus.view });
      }
    }
    for (let k = 0; k < Math.min(3, f.plankTicks || 0); k++) {
      this.noiseBurst(t + k * 0.03, { f: 190 + Math.random() * 130, q: 2.2, dur: 0.05, gain: 0.16, dest: this.bus.view });
    }
    if (f.traffic) for (const ev of this.passby.update(s, f.traffic)) this.passbyVoice(ev, t);
    this.trafficEngines(f.traffic ? trafficVoices(f.traffic, s, wet) : [], t);
    for (const h of f.horns || []) this.horn(h, s, t);
    for (const k of f.screeches || []) this.screech(k, s, t, wet);
    this.damage?.update(s, f.fires || [], f.wrecks || [], t);
    this.contacts?.rub(f.rub ?? null, f.dt, t);
    if (f.flaming !== undefined) this.weapons?.setLoop('flame', 'flameJet', !!f.flaming, t, 0.2);
    if (f.oilPour !== undefined) this.weapons?.setLoop('oil', 'oilTrail', !!f.oilPour, t, 0.08);
    if (f.jamming !== undefined) this.weapons?.setLoop('jammer', 'jammer', !!f.jamming, t, 0.08);

    const e = this.engine;
    const shifting = s.shiftTimer > 0;
    const load = s.engineOn ? (shifting ? 0.08 : s.throttle) : 0;
    put(e.rpm, s.rpm, t);
    put(e.load, load, t);
    put(e.on, s.engineOn ? 1 : 0, t);
    put(e.limiter, s.limiter > 0 ? 1 : 0, t);
    const turbo = !!spec.engine.turbo;
    put(e.boost, turbo ? clamp(f.boost, 0, 1.4) : 0, t);
    if (turbo && this.lastThrottle > 0.6 && load < 0.12 && f.boost > 0.35) {
      this.bovN++;
      put(e.bov, this.bovN + clamp(f.boost / 1.2, 0.3, 1), t);
    }
    put(e.damage, s.damage, t);
    put(e.overrev, s.overrev, t);
    if (s.blowCount !== this.lastBlow) {
      this.lastBlow = s.blowCount;
      this.blowN++;
      put(e.blow, this.blowN, t);
    }
    if (s.fx.pops !== this.lastPops) {
      this.lastPops = s.fx.pops;
      this.popN++;
      put(e.pop, this.popN + clamp(s.fx.level, 0.15, 0.95), t);
    }
    this.lastGear = s.gear;
    this.lastThrottle = load;
    const n2o = !!s.n2oOn;
    glide(this.fx.n2o.gain.gain, n2o ? N2O_LEVEL : 0, t, n2o ? 0.03 : 0.08);
    // The solenoid: a valve that slams and hisses open, then a fluttering purge as it closes.
    if (n2o !== this.lastN2o) {
      this.lastN2o = n2o;
      if (n2o) this.weapons?.play('n2oOpen', t, { view: true, room: 0.08 });
      else this.weapons?.play('n2oClose', t, { view: true, room: 0.08 });
    }

    const speed = s.speed;
    const loose = LOOSE.has(s.surfRear) || LOOSE.has(s.surfFront);
    const skidN = s.contact ? clamp((s.skid - 1.2) / 5.5, 0, 1) : 0;
    const fx = this.fx;
    glide(fx.road.gain.gain, s.contact ? Math.pow(clamp(speed / 40, 0, 1), 0.8) * (loose ? 0.3 : 0.2) : 0, t);
    glide(fx.gravel.gain.gain, loose && s.contact ? clamp(speed / 25, 0, 1) * (0.5 + 0.5 * skidN) * 0.6 : 0, t);
    glide(fx.wind.gain.gain, Math.pow(clamp((speed - 8) / 60, 0, 1), 2) * 0.55, t);
    glide(fx.wind.filter.frequency, 450 + speed * 14, t);
    glide(fx.scrub.gain.gain, skidN * (loose ? 0.45 : 0.12), t);
    // A narrow band-pass keeps only a sliver of the noise power, so the gains are large.
    const sq = loose ? 0 : Math.pow(skidN, 1.2) * 1.9 * (1 - 0.35 * wet) * (1 - 0.85 * (s.oil || 0));
    const sqTau = 0.04 + 0.04 * wet;
    glide(fx.squeal.gain.gain, sq, t, sqTau);
    glide(fx.squeal2.gain.gain, sq * 0.55, t, sqTau);
    const pitch = 820 + speed * 9 + skidN * 260;
    glide(fx.squeal.filter.frequency, pitch, t, 0.08);
    glide(fx.squeal2.filter.frequency, pitch * 1.63, t, 0.08);
    if (s.landing > 1.5) this.impact(clamp(s.landing * 0.9, 2, 20), { on: 'ground', at: t });

    this.town = env.town > 0.4;
    const a = this.amb;
    const quiet = 1 - clamp(speed / 30, 0, 1) * 0.7;
    glide(a.crickets.gain, 0.07 * (1 - env.town * 0.9) * quiet * (1 - env.forest * 0.15), t, 0.5);
    glide(a.trees.gain, (0.05 + env.forest * 0.3) * quiet, t, 0.5);
    glide(a.breeze.gain, 0.12 * quiet, t, 0.5);
    glide(a.water.gain, env.water * 0.65 * quiet, t, 0.5);
    glide(a.town.gain, env.town * 0.22, t, 0.5);
    const humDist = f.humDist ?? Infinity;
    const humK = humDist < 14 ? (1 - humDist / 14) ** 1.5 : 0;
    // Calibrated ~20 dB under engine idle from white noise through Q 30 at 100/200/300 Hz.
    glide(a.hum.gain, humK * 0.65, t, 0.2);
    if (humK > 0) {
      if (this.humCrackleAt === 0) {
        this.humCrackleAt = t + 3 + Math.random() * 6;
      } else if (t >= this.humCrackleAt) {
        this.noiseBurst(t, { f: 2400, q: 1.2, dur: 0.06, gain: humK * 0.14, type: 'highpass', buf: this.crackle, dest: this.bus.modeAmb });
        this.humCrackleAt = t + 3 + Math.random() * 6;
      }
    } else {
      this.humCrackleAt = 0;
    }

    if (this.rainNodes) {
      const rg = inBore ? { bed: 0, patter: 0, roof: 0, wetTire: 0, filterFreq: 1200 } : rainGains(weather, { speed, underRoof: !!f.underRoof });
      const rn = this.rainNodes;
      glide(rn.bedGain.gain, rg.bed, t, 0.25);
      glide(rn.bedFilter.frequency, rg.filterFreq, t, 0.25);
      glide(rn.patterGain.gain, rg.patter, t, 0.2);
      glide(rn.roofGain.gain, rg.roof, t, 0.25);
      if (fx.wetTire) glide(fx.wetTire.gain.gain, rg.wetTire, t, 0.1);
    }
    if (fx.fordHiss) {
      const inFord = s.contact && (s.surfFront === 'ford' || s.surfRear === 'ford' || s.surfFront === 'riverbed' || s.surfRear === 'riverbed') && speed > 0.5;
      glide(fx.fordHiss.gain.gain, inFord ? clamp(speed / 12, 0.18, 1) * 0.65 : 0, t, 0.08);
      if (inFord) glide(fx.fordHiss.filter.frequency, 1500 + speed * 110, t, 0.08);
    }
    if (this.fallVoice) {
      if (f.fall && f.fall.d < 250) {
        const fh = fallHeard(f.fall.d, f.fall.seen ?? true);
        glide(this.fallVoice.gain.gain, fh.gain * 0.72, t, 0.18);
        glide(this.fallVoice.filter.frequency, Math.min(12000, fh.tone), t, 0.18);
        glide(this.fallVoice.roomSend.gain, fh.room * 0.5, t, 0.2);
      } else {
        glide(this.fallVoice.gain.gain, 0, t, 0.25);
        glide(this.fallVoice.roomSend.gain, 0, t, 0.25);
      }
    }
  }

  /**
   * The police sirens and the helicopter rotor for this frame. Each siren voice follows one unit
   * (by its key) so a car's sweep does not jump between voices; a voice with no unit fades out.
   * @param {(ReturnType<typeof import('./siren.js').sirenVoices>[number] & { d?: number, seen?: boolean })[]} voices
   * @param {{ rate: number, gain: number }} rotor @param {number} t
   */
  sirens(voices, rotor, t, inBore = false) {
    const slots = this.sirenSlots;
    if (!slots) return;
    const used = new Set();
    const boost = inBore ? BORE_AUDIO.boostGain : 1;
    for (const v of voices) {
      let slot = slots.find((s) => s.key === v.key);
      if (!slot) slot = slots.find((s) => !used.has(s) && !voices.some((w) => w.key === s.key));
      if (!slot) continue;
      used.add(slot);
      slot.key = v.key;
      const seen = v.d !== undefined && v.d <= 8 ? true : (v.seen ?? true);
      const h = v.d !== undefined ? heardAt(v.d, seen, 1) : { gain: 1, tone: 3600, late: 0, room: 0.1 };
      const occ = seen ? 1 : 0.45;
      const cutoff = inBore ? Math.min(3600, h.tone, BORE_AUDIO.sirenLp) : Math.min(3600, h.tone);
      glide(slot.osc.frequency, v.pitch, t, 0.012);
      glide(slot.osc2.frequency, v.pitch * 1.006, t, 0.012);
      glide(slot.soft.frequency, cutoff, t, 0.08);
      glide(slot.gain.gain, v.gain * occ * SIREN_LEVEL * boost, t, 0.05);
      glide(slot.roomSend.gain, inBore ? 0 : v.gain * occ * SIREN_LEVEL * h.room, t, 0.1);
      glide(slot.boreSend.gain, inBore && this.boreRoom ? v.gain * occ * SIREN_LEVEL * boost * 0.9 : 0, t, 0.1);
      if ('pan' in slot.pan) glide(slot.pan.pan, v.pan * 0.8, t, 0.05);
    }
    for (const s of slots) {
      if (used.has(s)) continue;
      s.key = -1;
      glide(s.gain.gain, 0, t, 0.15);
      glide(s.roomSend.gain, 0, t, 0.15);
      glide(s.boreSend.gain, 0, t, 0.15);
    }
    glide(this.rotor.lfo.frequency, Math.max(1, rotor.rate), t, 0.2);
    glide(this.rotor.level.gain, rotor.gain * ROTOR_LEVEL, t, 0.2);
  }

  /**
   * The engines and tires of the nearest cars for this frame. As with the sirens, each voice
   * follows one car by its key so a pass sweeps down smoothly; a voice with no car fades out.
   * @param {import('./traffic-voices.js').TrafficVoice[]} voices @param {number} t
   */
  trafficEngines(voices, t) {
    const slots = this.trafficSlots;
    if (!slots) return;
    const used = new Set();
    for (const v of voices) {
      let slot = slots.find((s) => s.key === v.key);
      const fresh = !slot;
      if (!slot) slot = slots.find((s) => !used.has(s) && !voices.some((w) => w.key === s.key));
      if (!slot) continue;
      used.add(slot);
      slot.key = v.key;
      if (slot.engine !== v.engine) {
        slot.engine = v.engine;
        slot.node.port.postMessage(v.engine);
      }
      // A new car starts at its own pitch; one already heard glides, so the Doppler drop is smooth.
      const lag = fresh ? 0.001 : 0.05;
      glide(slot.rpm, v.rpm, t, lag);
      glide(slot.load, v.load, t, 0.12);
      glide(slot.tone.frequency, v.cutoff, t, 0.08);
      glide(slot.gain.gain, v.gain * TRAFFIC_LEVEL, t, 0.08);
      glide(slot.tire.gain, v.tire * TRAFFIC_TIRE_LEVEL, t, 0.08);
      if (slot.tireFilter) glide(slot.tireFilter.frequency, v.tireFilter ?? 900, t, 0.08);
      if ('pan' in slot.pan) glide(slot.pan.pan, v.pan * 0.85, t, 0.06);
    }
    for (const s of slots) {
      if (used.has(s)) continue;
      s.key = -1;
      glide(s.gain.gain, 0, t, 0.2);
      glide(s.tire.gain, 0, t, 0.2);
    }
  }

  /**
   * A civilian's horn: its two notes together through a band-pass, as a quick tap, a long lean or
   * two taps, panned to where the car is.
   * @param {import('../traffic/manners.js').Horn} h @param {{ x: number, z: number, yaw: number }} player @param {number} t
   */
  horn(h, player, t) {
    const d = Math.hypot(h.x - player.x, h.z - player.z);
    const { notes, wave, gain } = hornOf(h.kind, d);
    if (gain < 0.01) return;
    const c = this.ctx;
    const out = c.createGain();
    out.gain.value = 0;
    const pan = c.createStereoPanner ? c.createStereoPanner() : c.createGain();
    if ('pan' in pan) pan.pan.value = panOf(player, h.x, h.z) * 0.85;
    const band = c.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = notes[1] * 2.2;
    band.Q.value = 0.9;
    band.connect(out).connect(pan).connect(this.bus.view);
    const blasts = h.blast === 'double' ? [[0, 0.16], [0.28, 0.2]] : h.blast === 'long' ? [[0, 0.85]] : [[0, 0.28]];
    const peak = gain * HORN_LEVEL;
    for (const [at, len] of blasts) {
      out.gain.setValueAtTime(0, t + at);
      out.gain.linearRampToValueAtTime(peak, t + at + 0.015);
      out.gain.setValueAtTime(peak, t + at + len);
      out.gain.linearRampToValueAtTime(0, t + at + len + 0.04);
    }
    const end = t + blasts[blasts.length - 1][0] + blasts[blasts.length - 1][1] + 0.1;
    for (const f of notes) {
      const o = c.createOscillator();
      o.type = wave;
      o.frequency.value = f;
      o.connect(band);
      o.start(t);
      o.stop(end);
    }
  }

  /**
   * A civilian's tires screeching as it brakes hard: a narrow band of noise that falls in pitch as
   * the car slows, longer from a higher speed.
   * @param {import('../traffic/manners.js').Screech} k @param {{ x: number, z: number, yaw: number }} player @param {number} t @param {number} [wet]
   */
  screech(k, player, t, wet = 0) {
    const d = Math.hypot(k.x - player.x, k.z - player.z);
    if (d > 120) return;
    const wetFactor = 1 - 0.35 * clamp(wet, 0, 1);
    const gain = (1 / (1 + d / 10)) * (1 - d / 120) * SCREECH_LEVEL * wetFactor;
    const dur = Math.min(1.8, (0.35 + k.speed * 0.035) * (1 + 0.35 * clamp(wet, 0, 1)));
    const c = this.ctx;
    const src = c.createBufferSource();
    src.buffer = this.white;
    const band = c.createBiquadFilter();
    band.type = 'bandpass';
    band.Q.value = 7;
    band.frequency.setValueAtTime(1500, t);
    band.frequency.exponentialRampToValueAtTime(1050, t + dur);
    const env = c.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(gain, t + 0.05);
    env.gain.setValueAtTime(gain, t + dur * 0.7);
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const pan = c.createStereoPanner ? c.createStereoPanner() : c.createGain();
    if ('pan' in pan) pan.pan.value = panOf(player, k.x, k.z) * 0.85;
    src.connect(band).connect(env).connect(pan).connect(this.bus.view);
    src.start(t, Math.random() * 1.5);
    src.stop(t + dur + 0.05);
  }

  /** @param {boolean} on @param {number} [at] */
  pump(on, at) {
    if (!this.built || on === this.pumping) return;
    this.pumping = on;
    const t = at ?? this.ctx.currentTime;
    glide(this.fx.pump.gain.gain, on ? 0.2 : 0, t, 0.12);
    glide(this.fx.pump.flow.gain, on ? 0.32 : 0, t, 0.15);
    this.click(t, on ? 1 : 0.7);
  }

  /** A short mechanical click. @param {number} t @param {number} amount */
  click(t, amount = 1) {
    if (!this.built) return;
    this.noiseBurst(t, { f: 1800, q: 1.5, dur: 0.04, gain: 0.5 * amount, dest: this.bus.modeFx });
  }

  /**
   * A burst of noise through a filter with an exponential decay.
   * @param {number} t @param {{ f: number, q: number, dur: number, gain: number, dest?: AudioNode, type?: BiquadFilterType, buf?: AudioBuffer }} o
   */
  noiseBurst(t, { f, q, dur, gain, dest = this.bus.view, type = 'bandpass', buf }) {
    const c = this.ctx;
    const src = c.createBufferSource();
    src.buffer = buf || this.white;
    const filt = c.createBiquadFilter();
    filt.type = type;
    filt.frequency.value = f;
    filt.Q.value = q;
    const env = c.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(gain, t + 0.003);
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(filt).connect(env).connect(dest);
    src.start(t, Math.random() * 1.5);
    src.stop(t + dur + 0.05);
  }

  /** A pitched blip. @param {number} t @param {{ f: number, f2?: number, dur: number, gain: number, type?: OscillatorType, dest?: AudioNode }} o */
  blip(t, { f, f2, dur, gain, type = 'square', dest }) {
    const c = this.ctx;
    const o = c.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
    const env = c.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(gain, t + 0.004);
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(env).connect(dest || this.bus.ui);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  /** A unit taken out: the crash under its explosion. @param {number} [at] */
  takedown(at) {
    if (!this.built) return;
    const t = at ?? this.ctx.currentTime;
    this.damage?.play(this.damage.crunches[0], t, { gain: 1.3, dest: this.bus.view, rate: 0.7 });
  }

  /** @param {number} t @param {boolean} cancelled */
  scheduleRoom(t, cancelled) {
    const at = (/** @type {number} */ x) => this.rooms.reduce((v, r) => (x >= r.from && x < r.to ? Math.min(v, r.v) : v), 1);
    const times = [t, ...this.rooms.flatMap((r) => [r.from, r.to])].filter((x) => x >= t).sort((a, b) => a - b);
    const first = at(t);
    for (const { gain } of [this.bus.bed, this.bus.loops]) {
      gain.cancelScheduledValues(t);
      let was = this.roomLevel;
      let start = true;
      for (const x of times) {
        const v = at(x);
        if (v !== was || (start && (cancelled || v !== 1))) gain.setTargetAtTime(v * BED, x, v < was ? 0.012 : 0.12);
        was = v;
        start = false;
      }
    }
    this.roomLevel = first;
    return first;
  }

  /**
   * The engine, the sirens, the music and the wind step back for something that happens, or it would drown in them (0.68.0: in a pursuit nobody heard most of it).
   * Where several ask, the most counts. @param {number} db how far @param {number} seconds @param {number} t when it begins
   * @returns {{ from: number, to: number, v: number }}
   */
  makeRoom(db, seconds, t) {
    // Nothing makes room for what the EFFECTS setting keeps silent.
    if (!this.heard) db = 0;
    this.rooms = this.rooms.filter((r) => r.to > t - 1);
    const cancelled = this.rooms.some((r) => r.to >= t);
    if (!this.rooms.length) this.roomLevel = 1;
    const entry = { from: t, to: t + seconds, v: 10 ** (-db / 20) };
    this.rooms.push(entry);
    this.scheduleRoom(t, cancelled);
    return entry;
  }

  /** Whether the effects can be heard at all by the settings. */
  get heard() {
    const { on, volume } = this.settings.effects;
    return on && volume > 0;
  }

  /** Stops all sound while nobody looks at the page, and lets it go on; the player's own pause of the music stays. @param {boolean} on */
  hush(on) {
    const ctx = /** @type {AudioContext} */ (this.ctx);
    if (!this.built || !ctx?.resume) return;
    const el = this.music?.stream?.el;
    if (on) {
      ctx.suspend();
      el?.pause();
    } else {
      ctx.resume();
      if (!this.music?.paused) el?.play()?.catch(() => {});
    }
  }

  /** Ends one room request early and reschedules the bed. @param {{ from: number, to: number, v: number } | null} entry @param {number} t */
  endRoom(entry, t) {
    if (!entry || entry.to <= t) return;
    entry.to = t;
    const cancelled = this.rooms.some((r) => r.to >= t);
    this.scheduleRoom(t, cancelled);
  }

  /** The tune at the end of a pursuit or a race. @param {import('./tunes.js').TuneKind} kind @param {number} [at] */
  stinger(kind, at) {
    if (this.built) this.tunes?.play(kind, at ?? this.ctx.currentTime);
  }

  /**
   * Pursuit breaker hit sound: wood knocks for logs, else a crack and steel groan.
   * @param {string} kind @param {number} [at]
   */
  breakerHit(kind, at) {
    if (!this.built) return;
    const t = at ?? this.ctx.currentTime;
    this.weapons?.play(kind === 'logs' ? 'breakerWood' : 'breakerSteel', t, { view: true, room: 0.18 });
  }

  /**
   * Pursuit breaker landing sound scaled by distance and sight: dull wood knocks for logs, else a
   * `heavy` explosion.
   * @param {string} kind @param {number} [dist] @param {number} [at] @param {boolean} [seen]
   */
  breakerLand(kind, dist = 0, at, seen = true) {
    if (!this.built) return;
    const t = at ?? this.ctx.currentTime;
    const h = heardAt(dist, dist <= 8 ? true : seen, 1);
    if (h.gain < 0.015) return;
    if (kind === 'logs') {
      const att = h.gain;
      for (const [off, nf, g] of [
        [0, 320, 0.95],
        [0.02, 460, 0.72],
        [0.09, 380, 0.6],
        [0.17, 580, 0.45],
        [0.27, 410, 0.38],
      ]) {
        this.noiseBurst(t + h.late + off, { f: Math.min(nf, h.tone), q: 1.5, dur: 0.12, gain: g * att, dest: this.bus.view });
      }
      return;
    }
    this.damage?.blast(dist, 0, 'heavy', t, { seen });
  }

  /** Another car's tires burst `d` meters away. @param {number} d @param {number} pan */
  burst(d, pan) {
    if (this.built) this.damage?.burst(this.ctx.currentTime, pan, fade(d, HEARD.scrape, 14));
  }

  /**
   * A car, tank, mine or breaker blows up `d` meters away.
   * @param {number} d @param {number} pan @param {import('./damage-samples.js').BlastKind | number} [kindOrSize]
   * @param {number} [at] @param {import('./damage-sounds.js').BlastOpts} [opts]
   */
  blast(d, pan, kindOrSize, at, opts) {
    if (this.built) this.damage?.blast(d, pan, kindOrSize, at, opts);
  }

  /**
   * A crash, or with `on` 'ground' the car landing. @param {number} speed the closing speed, m/s
   * @param {{ pan?: number, on?: 'car' | 'wall' | 'ground', at?: number, d?: number, seen?: boolean }} [o] `pan` is the side of the car it hit, -1 left to 1 right
   */
  impact(speed, { pan = 0, on = 'car', at, d = 0, seen = true } = {}) {
    if (this.built) this.contacts?.crash(speed, pan, on, at ?? this.ctx.currentTime, { d, seen });
  }

  /**
   * A roadside clutter break sound (tin, wood or plastic) through `heardAt`.
   * @param {import('./clutter-samples.js').ClutterSoundKind} kind
   * @param {{ pan?: number, speed?: number, at?: number, d?: number, seen?: boolean }} [o]
   */
  clutter(kind, { pan = 0, speed = 15, at, d = 0, seen = true } = {}) {
    if (this.built) this.contacts?.clutter(kind, pan, speed, at ?? this.ctx.currentTime, { d, seen });
  }

  /** A car about to go past. @param {PassByEvent} ev @param {number} [at] */
  passbyVoice(ev, at) {
    if (this.built) this.contacts?.pass(ev, at ?? this.ctx.currentTime);
  }

  /** Menu relay clicks for the screens. @param {'move' | 'select' | 'back' | 'error'} name @param {number} [at] */
  ui(name, at) {
    if (!this.built) return;
    const t = at ?? this.ctx.currentTime;
    const key = name === 'move' ? 'uiMove' : name === 'select' ? 'uiSelect' : name === 'back' ? 'uiBack' : 'uiError';
    this.weapons?.play(key, t, { ui: true, room: 0 });
  }

  /** The engine catches for a moment and dies again: what an EMP leaves of it. @param {number} [at] */
  cough(at) {
    if (!this.built) return;
    const t = at ?? this.ctx.currentTime;
    this.noiseBurst(t, { f: 170, q: 0.7, dur: 0.2, gain: 0.9, type: 'lowpass' });
    this.noiseBurst(t + 0.05, { f: 900, q: 0.8, dur: 0.09, gain: 0.22 });
  }

  /** Coins grabbed off the road: two resonant coin strikes, pitched slightly each time. @param {number} [at] */
  cash(at) {
    if (!this.built) return;
    const t = at ?? this.ctx.currentTime;
    if (t - (this.cashAt ?? -1) < 0.07) return;
    this.cashAt = t;
    this.weapons?.play('cash', t, { ui: true, rate: 0.94 + 0.14 * Math.random(), room: 0.06 });
  }

  /**
   * Case and draft sounds played through `WeaponSounds` (no triangle waves).
   * @param {'open' | 'rung' | 'lock' | 'tick' | 'take' | 'skip' | 'leave' | 'street' | 'tuned' | 'works' | 'prototype' | 'blackline'} kind
   * @param {number} [at] @param {number} [rarity]
   */
  draft(kind, at, rarity = 0) {
    if (this.built) this.weapons?.draft(kind, at ?? this.ctx.currentTime, rarity);
  }

  /**
   * Weapon effects played through `WeaponSounds` and the shared room.
   * @param {'emp' | 'shockwave' | 'mineDrop' | 'mine' | 'dump' | 'oil' | 'radio' | 'ghost' | 'pulse' | 'flame' | 'jammer' | 'racerJam'} kind
   * @param {number} [at] @param {import('./weapon-sounds.js').WeaponOpts} [opts]
   */
  weapon(kind, at, opts = {}) {
    if (this.built) this.weapons?.weapon(kind, at ?? this.ctx.currentTime, opts);
  }

  /**
   * Item activation sound: shield, phoenix, tire crew, spike deflector or field welder.
   * @param {'shield' | 'phoenix' | 'tireCrew' | 'deflector' | 'welder'} kind @param {number} [at]
   */
  item(kind, at) {
    if (this.built) this.weapons?.item(kind, at ?? this.ctx.currentTime);
  }

  /** Starts or stops the rising EMP lock crackle. @param {boolean} on @param {number} [lockTime] @param {number} [progress] @param {number} [at] */
  empLock(on, lockTime = 0.9, progress = 0, at) {
    if (this.built) this.weapons?.setLock(on, lockTime, at ?? this.ctx.currentTime, progress);
  }

  /**
   * The turbo weapon: called once as each act begins, and with '' to end whatever still sounds.
   * @param {import('./turbo-sounds.js').TurboPhase} phase @param {import('./turbo-sounds.js').TurboOrder} [order] @param {number} [at]
   */
  turbo(phase, order = {}, at) {
    if (this.built) this.turbine?.play(phase, order, at ?? this.ctx.currentTime);
  }

  /** Short lock-on crackle grain when called directly outside `empLock`. @param {number} progress @param {number} [at] */
  weaponTick(progress, at) {
    if (!this.built) return;
    const t = at ?? this.ctx.currentTime;
    const p = clamp(progress, 0, 1);
    this.noiseBurst(t, { f: 2400, q: 1.1, dur: 0.008, gain: 0.08 + 0.12 * p, type: 'highpass', dest: this.bus.ui });
  }

  /** Alternating warning buzz for a police EMP lock; the lower pitch drops a fourth. @param {number} freq @param {number} [at] */
  threatTick(freq, at) {
    if (!this.built) return;
    const t = at ?? this.ctx.currentTime;
    this.weapons?.play(freq < 770 ? 'threatTick:1' : 'threatTick:0', t, { ui: true, room: 0 });
  }

  /** Countdown tones for the rally start. @param {'count' | 'go'} kind @param {number} [at] */
  beep(kind, at) {
    if (!this.built) return;
    const t = at ?? this.ctx.currentTime;
    this.weapons?.play(kind === 'count' ? 'beepCount' : 'beepGo', t, { ui: true, room: 0.08 });
  }

  /** @param {number} d @param {number} pan @param {boolean} seen @param {number} [at] */
  firecrackers(d, pan, seen, at) {
    if (!this.built) return;
    this.weapons?.play('firecrackers', at ?? this.ctx.currentTime, { d, pan, seen, room: d > 8 || !seen ? undefined : 0.25 });
  }
}

export const audio = new AudioSystem();
