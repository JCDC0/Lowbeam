/**
 * The instruments in the binnacle, alive, each car's in its own style (`DASHES`): dials, a 1984 fluorescent display or a screen, painted
 * on one small canvas 20 times a second while the cockpit is seen (0.45.0). The speedometer of the HUD stays what the player reads; these
 * are what makes the cabin a car's. Below the face on the same canvas lie the small round gauges some cars carry on top of the dash.
 */

import * as THREE from 'three';
import { FONT, heavyText } from '../render/fonts.js';

/** The canvas: the face above, `PODS` small round gauges below it. */
export const DASH = { w: 512, face: 204, pod: 112, hz: 20 };
const H = DASH.face + DASH.pod;
const FROM = Math.PI * 0.78;
const TO = Math.PI * 2.22;

/**
 * A dial: its middle (parts of the face's width and pixels), radius and what it shows. `face` and `ink` are its own colors where they
 * differ from the car's.
 * @typedef {{ show: 'rpm' | 'speed' | 'fuel' | 'temp' | 'boost' | 'n2o', x: number, y: number, r: number, face?: string, ink?: string, gear?: boolean }} Dial
 * @typedef {{ kind: 'dials' | 'screen' | 'tubes', back: string, face: string, ink: string, ring: string, needle: string, red: string, dials?: Dial[], pods?: Dial['show'][], ambient?: number }} DashStyle
 * @type {Record<string, DashStyle>}
 */
export const DASHES = {
  hayate: {
    kind: 'dials', back: '#0b0b0d', face: '#101114', ink: '#f3efe8', ring: '#5c626c', needle: '#ff3a22', red: '#ff3a22',
    dials: [{ show: 'speed', x: 0.17, y: 112, r: 76 }, { show: 'rpm', x: 0.5, y: 104, r: 96, face: '#d2cfc6', ink: '#101114', gear: true }, { show: 'temp', x: 0.8, y: 74, r: 46 }, { show: 'fuel', x: 0.885, y: 142, r: 46 }],
    pods: ['boost', 'temp', 'n2o'],
  },
  rampart: {
    kind: 'dials', back: '#15100c', face: '#cbbb92', ink: '#1a130c', ring: '#c9ccd0', needle: '#d8431a', red: '#c42a14',
    dials: [{ show: 'speed', x: 0.25, y: 104, r: 92 }, { show: 'rpm', x: 0.75, y: 104, r: 92 }, { show: 'fuel', x: 0.5, y: 54, r: 38 }, { show: 'temp', x: 0.5, y: 146, r: 38 }],
  },
  vespera: {
    kind: 'dials', back: '#0c0c0f', face: '#121216', ink: '#f2efe9', ring: '#6a6e76', needle: '#ff2a1c', red: '#e01810',
    dials: [{ show: 'speed', x: 0.17, y: 112, r: 74 }, { show: 'rpm', x: 0.5, y: 104, r: 97, face: '#f1bd14', ink: '#17130a', gear: true }, { show: 'temp', x: 0.8, y: 74, r: 46 }, { show: 'fuel', x: 0.885, y: 142, r: 46 }],
  },
  tsurugi: { kind: 'screen', back: '#04070d', face: '#0a1524', ink: '#dcecff', ring: '#2c5d92', needle: '#58b4ff', red: '#ff4632', ambient: 0x2f7fe0 },
  hikari: { kind: 'tubes', back: '#030605', face: '#07130e', ink: '#56f5ae', ring: '#17523a', needle: '#56f5ae', red: '#ff7a3a' },
  hachi: {
    kind: 'dials', back: '#0e0c0a', face: '#121110', ink: '#ffa23c', ring: '#3c3834', needle: '#ff5a1e', red: '#ff3a1c',
    dials: [{ show: 'fuel', x: 0.1, y: 112, r: 46 }, { show: 'speed', x: 0.34, y: 104, r: 84 }, { show: 'rpm', x: 0.68, y: 104, r: 92, gear: true }, { show: 'temp', x: 0.91, y: 112, r: 42 }],
    pods: ['temp'],
  },
  senko: {
    kind: 'dials', back: '#08080a', face: '#0d0d10', ink: '#f6f4f0', ring: '#a4a9b2', needle: '#ff4a26', red: '#ff2c1c',
    dials: [{ show: 'speed', x: 0.21, y: 108, r: 74 }, { show: 'rpm', x: 0.5, y: 104, r: 97, gear: true }, { show: 'boost', x: 0.775, y: 74, r: 46 }, { show: 'fuel', x: 0.88, y: 142, r: 42 }, { show: 'temp', x: 0.055, y: 158, r: 26 }],
    pods: ['boost', 'n2o'],
  },
  suzaku: {
    kind: 'dials', back: '#0a0a0c', face: '#0f1013', ink: '#eef2f6', ring: '#4a5058', needle: '#ff7a1c', red: '#ff3018',
    dials: [{ show: 'speed', x: 0.77, y: 108, r: 78 }, { show: 'rpm', x: 0.44, y: 104, r: 97, gear: true }, { show: 'temp', x: 0.13, y: 66, r: 42 }, { show: 'fuel', x: 0.13, y: 150, r: 42 }],
    pods: ['boost'], ambient: 0xe0651a,
  },
};

/** What a dial goes through: its ends, how many marks, what is written at them and where the red begins. */
const SCALES = {
  /** @param {any} spec */
  rpm: (spec) => {
    const max = Math.ceil((spec.engine.redline + 700) / 1000);
    return { min: 0, max: max * 1000, marks: max, text: (/** @type {number} */ i) => `${i}`, red: spec.engine.redline, of: (/** @type {any} */ g) => g.rpm };
  },
  speed: () => ({ min: 0, max: 360, marks: 9, text: (/** @type {number} */ i) => (i % 2 ? '' : `${i * 40}`), red: Infinity, of: (/** @type {any} */ g) => g.kmh }),
  fuel: (/** @type {any} */ spec) => ({ min: 0, max: spec.fuel.tank, marks: 4, text: (/** @type {number} */ i) => (i === 0 ? 'E' : i === 4 ? 'F' : ''), red: -1, of: (/** @type {any} */ g) => g.fuel }),
  temp: () => ({ min: 50, max: 130, marks: 4, text: (/** @type {number} */ i) => (i === 0 ? 'C' : i === 4 ? 'H' : ''), red: 112, of: (/** @type {any} */ g) => g.temp }),
  boost: () => ({ min: -1, max: 2, marks: 3, text: (/** @type {number} */ i) => `${i - 1}`, red: 1.7, of: (/** @type {any} */ g) => g.boost }),
  n2o: () => ({ min: 0, max: 1, marks: 4, text: () => '', red: -1, of: (/** @type {any} */ g) => g.n2o }),
};
const NAMES = { rpm: 'x1000', speed: 'km/h', fuel: 'FUEL', temp: 'TEMP', boost: 'BOOST', n2o: 'N2O' };

const angle = (/** @type {{ min: number, max: number }} */ s, /** @type {number} */ v) => FROM + (TO - FROM) * Math.min(1, Math.max(0, (v - s.min) / (s.max - s.min)));

/** What of a dial never moves. @param {CanvasRenderingContext2D} g @param {DashStyle} st @param {Dial} d @param {number} x @param {any} spec */
function dialFace(g, st, d, x, spec) {
  const s = SCALES[d.show](spec);
  const ink = d.ink ?? st.ink;
  const { y, r } = d;
  g.fillStyle = st.ring;
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = d.face ?? st.face;
  g.beginPath();
  g.arc(x, y, r * 0.95, 0, Math.PI * 2);
  g.fill();
  if (s.red > s.min && s.red < s.max) {
    g.strokeStyle = st.red;
    g.lineWidth = r * 0.12;
    g.beginPath();
    g.arc(x, y, r * 0.84, angle(s, s.red), TO);
    g.stroke();
  }
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const px = Math.max(13, r * (s.marks > 8 && d.show === 'rpm' ? 0.2 : 0.22));
  for (let i = 0; i <= s.marks * 2; i++) {
    const a = FROM + ((TO - FROM) * i) / (s.marks * 2);
    const big = i % 2 === 0;
    const v = s.min + ((s.max - s.min) * i) / (s.marks * 2);
    g.strokeStyle = v >= s.red && s.red > s.min ? st.red : ink;
    g.lineWidth = big ? r * 0.055 : r * 0.03;
    g.beginPath();
    g.moveTo(x + Math.cos(a) * r * (big ? 0.76 : 0.82), y + Math.sin(a) * r * (big ? 0.76 : 0.82));
    g.lineTo(x + Math.cos(a) * r * 0.91, y + Math.sin(a) * r * 0.91);
    g.stroke();
    const text = big ? s.text(i / 2) : '';
    if (!text) continue;
    g.fillStyle = v >= s.red && s.red > s.min ? st.red : ink;
    g.font = `${px}px ${FONT.display}`;
    heavyText(g, text, x + Math.cos(a) * r * 0.57, y + Math.sin(a) * r * 0.57, px);
  }
  g.fillStyle = ink;
  g.globalAlpha = 0.75;
  g.font = `${Math.max(10, r * 0.13)}px ${FONT.display}`;
  g.fillText(NAMES[d.show], x, y + r * (d.gear ? 0.34 : 0.5));
  g.globalAlpha = 1;
}

/** A dial's needle and, in the big one, the gear. @param {CanvasRenderingContext2D} g @param {DashStyle} st @param {Dial} d @param {number} x @param {any} spec @param {any} v the readings */
function dialNeedle(g, st, d, x, spec, v) {
  const s = SCALES[d.show](spec);
  const { y, r } = d;
  const a = angle(s, s.of(v));
  const [c, n] = [Math.cos(a), Math.sin(a)];
  g.strokeStyle = st.needle;
  g.lineCap = 'round';
  g.lineWidth = Math.max(4, r * 0.075);
  g.beginPath();
  g.moveTo(x - c * r * 0.16, y - n * r * 0.16);
  g.lineTo(x + c * r * 0.8, y + n * r * 0.8);
  g.stroke();
  g.lineCap = 'butt';
  g.fillStyle = '#1a1b1f';
  g.beginPath();
  g.arc(x, y, r * 0.15, 0, Math.PI * 2);
  g.fill();
  if (!d.gear) return;
  const px = r * 0.34;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = `${px}px ${FONT.display}`;
  g.fillStyle = v.shift || v.limiter ? st.red : d.ink ?? st.ink;
  heavyText(g, `${v.gear}`, x, y + r * 0.66, px);
}

/** A row of `n` bars growing from the left that light up to `part`. @param {CanvasRenderingContext2D} g @param {(i: number) => [number, number, number, number]} box @param {number} n @param {number} part @param {(i: number) => string} on @param {string} off */
function bars(g, box, n, part, on, off) {
  for (let i = 0; i < n; i++) {
    g.fillStyle = (i + 0.5) / n <= part ? on(i) : off;
    g.fillRect(...box(i));
  }
}

const tachPart = (/** @type {any} */ spec, /** @type {any} */ v) => v.rpm / (spec.engine.redline * 1.06);
const redPart = 1 / 1.06;

/** The GT's screen: revs as a sweep across the top, the speed large, the gear in its frame, three small bars. @param {CanvasRenderingContext2D} g @param {DashStyle} st @param {any} spec @param {any} v */
function screen(g, st, spec, v) {
  const n = 40;
  bars(g, (i) => {
    const u = i / (n - 1);
    const h = 22 + 34 * u;
    return [24 + i * 11.7, 66 - h + 6 * (1 - u), 8.6, h];
  }, n, tachPart(spec, v), (i) => ((i + 0.5) / n > redPart - 0.04 ? st.red : (i + 0.5) / n > 0.75 ? st.ink : st.needle), '#10233a');
  g.textBaseline = 'middle';
  g.textAlign = 'right';
  g.fillStyle = st.ink;
  g.font = `72px ${FONT.display}`;
  heavyText(g, `${Math.round(v.kmh)}`, 336, 132, 72, 226);
  g.textAlign = 'left';
  g.fillStyle = st.needle;
  g.font = `16px ${FONT.display}`;
  g.fillText('km/h', 344, 158);
  g.strokeStyle = v.shift || v.limiter ? st.red : st.ring;
  g.lineWidth = 5;
  g.strokeRect(410, 90, 78, 84);
  g.textAlign = 'center';
  g.fillStyle = v.shift || v.limiter ? st.red : st.ink;
  g.font = `58px ${FONT.display}`;
  heavyText(g, `${v.gear}`, 449, 134, 58);
  const small = /** @type {[number, string][]} */ ([[(v.temp - 50) / 80, st.needle], [v.fuel / v.tank, st.ink], [(v.boost + 1) / 2.6, '#7af0c8']]);
  small.forEach(([part, color], i) => {
    g.fillStyle = '#10233a';
    g.fillRect(24, 96 + i * 28, 64, 14);
    g.fillStyle = i === 0 && v.temp > 112 ? st.red : color;
    g.fillRect(24, 96 + i * 28, 64 * Math.min(1, Math.max(0.03, part)), 14);
  });
}

/** 1984: glowing tubes, the revs a hill of bars that climbs like the torque, the speed in segments beside it. @param {CanvasRenderingContext2D} g @param {DashStyle} st @param {any} spec @param {any} v */
function tubes(g, st, spec, v) {
  const n = 26;
  bars(g, (i) => {
    const h = 26 + 88 * Math.sin((Math.min(1, i / (n * 0.8)) * Math.PI) / 2) ** 1.5;
    return [20 + i * 10.4, 142 - h, 7.4, h];
  }, n, tachPart(spec, v), (i) => ((i + 0.5) / n > redPart - 0.04 ? st.red : st.ink), '#0c231a');
  g.fillStyle = st.ring;
  g.fillRect(18, 148, 272, 4);
  segments(g, `${Math.round(v.kmh)}`.padStart(3, ' '), 316, 40, 50, 100, 13, st.ink, '#0a1c14');
  g.textBaseline = 'middle';
  g.textAlign = 'left';
  g.fillStyle = st.ink;
  g.font = `15px ${FONT.display}`;
  g.fillText('km/h', 440, 162);
  segments(g, `${v.gear}`.replace('N', '0'), 322, 156, 20, 36, 6, '#ffb03a', '#1c1408');
  for (const [i, part] of [(v.temp - 50) / 80, v.fuel / v.tank].entries()) {
    bars(g, (k) => [20 + i * 142 + k * 13, 166, 10, 20], 9, part, (k) => (i === 0 && k > 6 ? st.red : '#4ad8ff'), '#0a1a20');
  }
}

/** Digits of seven strokes, `text` from the left. @param {CanvasRenderingContext2D} g @param {string} text @param {number} x @param {number} y @param {number} w @param {number} h @param {number} t @param {string} on @param {string} off */
function segments(g, text, x, y, w, h, t, on, off) {
  const S = [0b1111110, 0b0110000, 0b1101101, 0b1111001, 0b0110011, 0b1011011, 0b1011111, 0b1110000, 0b1111111, 0b1111011];
  for (const ch of text) {
    const lit = ch === 'R' ? 0b0000101 : ch >= '0' && ch <= '9' ? S[Number(ch)] : 0;
    const m = h / 2;
    const parts = [[t * 0.6, 0, w - t * 1.2, t], [w - t, t * 0.6, t, m - t * 0.9], [w - t, m + t * 0.3, t, m - t * 0.9], [t * 0.6, h - t, w - t * 1.2, t], [0, m + t * 0.3, t, m - t * 0.9], [0, t * 0.6, t, m - t * 0.9], [t * 0.6, m - t / 2, w - t * 1.2, t]];
    parts.forEach(([px, py, pw, ph], i) => {
      g.fillStyle = lit & (64 >> i) ? on : off;
      g.fillRect(x + px, y + py, pw, ph);
    });
    x += w + t;
  }
}

/** Paints what stands still. @param {CanvasRenderingContext2D} g @param {DashStyle} st @param {any} spec */
export function drawBack(g, st, spec) {
  // Round the small gauges nothing is painted, and the material leaves it out.
  g.clearRect(0, 0, DASH.w, H);
  g.fillStyle = st.back;
  g.fillRect(0, 0, DASH.w, DASH.face);
  if (st.kind !== 'dials') {
    g.fillStyle = st.face;
    g.fillRect(6, 6, DASH.w - 12, DASH.face - 12);
  }
  // The small dials first: the big one stands before them.
  for (const d of [...(st.dials ?? [])].sort((a, b) => a.r - b.r)) dialFace(g, st, d, d.x * DASH.w, spec);
  (st.pods ?? []).forEach((show, i) => dialFace(g, st, pod(show), (i + 0.5) * DASH.pod, spec));
}

/** @param {Dial['show']} show @returns {Dial} */
const pod = (show) => ({ show, x: 0, y: DASH.face + DASH.pod / 2, r: DASH.pod / 2 - 2 });

/** Paints what moves, over the back. @param {CanvasRenderingContext2D} g @param {DashStyle} st @param {any} spec @param {any} v `Gauges` */
export function drawLive(g, st, spec, v) {
  if (st.kind === 'screen') screen(g, st, spec, v);
  else if (st.kind === 'tubes') tubes(g, st, spec, v);
  for (const d of [...(st.dials ?? [])].sort((a, b) => a.r - b.r)) dialNeedle(g, st, d, d.x * DASH.w, spec, v);
  (st.pods ?? []).forEach((show, i) => dialNeedle(g, st, pod(show), (i + 0.5) * DASH.pod, spec, v));
}

/** The canvas of a car's instruments and its texture; null without a page (tests). */
export class DashFace {
  /** @param {any} spec */
  constructor(spec) {
    this.spec = spec;
    this.style = DASHES[spec.id] ?? DASHES.hayate;
    this.back = document.createElement('canvas');
    this.front = document.createElement('canvas');
    for (const c of [this.back, this.front]) [c.width, c.height] = [DASH.w, H];
    drawBack(/** @type {CanvasRenderingContext2D} */ (this.back.getContext('2d')), this.style, spec);
    this.g = /** @type {CanvasRenderingContext2D} */ (this.front.getContext('2d'));
    this.g.drawImage(this.back, 0, 0);
    this.texture = new THREE.CanvasTexture(this.front);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.wait = 0;
  }

  /** @param {any} gauges the readings (`stepGauges`) @param {number} dt */
  update(gauges, dt) {
    this.wait -= dt;
    if (this.wait > 0) return;
    this.wait = 1 / DASH.hz;
    this.g.clearRect(0, DASH.face, DASH.w, DASH.pod);
    this.g.drawImage(this.back, 0, 0);
    // With the engine off the tubes and the screen are dark, and the needles lie down.
    const on = gauges.engineOn !== false;
    if (on || this.style.kind === 'dials') drawLive(this.g, this.style, this.spec, on ? gauges : { ...gauges, rpm: 0, boost: -1 });
    this.texture.needsUpdate = true;
  }

  dispose() {
    this.texture.dispose();
  }
}

/** The texture coordinates of the face, or of the small gauge `i` below it: left, bottom, right, top. A gauge's keep off the edges, where the face would show. @param {number} [i] */
export function dashUv(i = -1) {
  if (i < 0) return [0, 1 - DASH.face / H, 1, 1];
  const e = 1.5;
  return [(i * DASH.pod + e) / DASH.w, e / H, ((i + 1) * DASH.pod - e) / DASH.w, (DASH.pod - e) / H];
}
