/**
 * The instruments in the binnacle, alive, each car's in its own style (`DASHES`): dials, a 1984 fluorescent display or a screen, painted
 * on one canvas 30 times a second while the cockpit is seen (0.45.0, in detail since 0.58.0). The speedometer of the HUD stays what the player reads; these
 * are what makes the cabin a car's. Below the face on the same canvas lie the small round gauges some cars carry on top of the dash.
 */

import * as THREE from 'three';
import { FONT, heavyText } from '../render/fonts.js';

/** The canvas, in its own units: the face above, `PODS` small round gauges below it. It has `px` pixels to a unit. */
export const DASH = { w: 512, face: 204, pod: 112, hz: 30, px: 2 };
const H = DASH.face + DASH.pod;
const FROM = Math.PI * 0.78;
const TO = Math.PI * 2.22;

/**
 * A dial: its middle (parts of the face's width and pixels), radius and what it shows. `face` and `ink` are its own colors where they
 * differ from the car's.
 * @typedef {{ show: 'rpm' | 'speed' | 'fuel' | 'temp' | 'boost' | 'n2o' | 'clock', x: number, y: number, r: number, face?: string, ink?: string, gear?: boolean }} Dial
 * @typedef {{ kind: 'dials' | 'screen' | 'tubes', back: string, face: string, ink: string, ring: string, needle: string, red: string, dials?: Dial[], pods?: Dial['show'][], ambient?: number,
 *   top?: number, odo: number, shiftLight?: boolean, clock?: [number, number], warn?: [number, number][] }} DashStyle
 * `top` is where its speed scale ends, `odo` what stood on its odometer when the player got it (km), `clock` and `warn` where on the face a digital clock and the warning lamps are.
 * @type {Record<string, DashStyle>}
 */
export const DASHES = {
  hayate: { top: 240, odo: 84213, shiftLight: true, warn: [[22, 192], [146, 192], [366, 192], [382, 124]],
    kind: 'dials', back: '#0b0b0d', face: '#101114', ink: '#f3efe8', ring: '#5c626c', needle: '#ff3a22', red: '#ff3a22',
    dials: [{ show: 'speed', x: 0.17, y: 112, r: 76 }, { show: 'rpm', x: 0.5, y: 104, r: 96, face: '#d2cfc6', ink: '#101114', gear: true }, { show: 'temp', x: 0.8, y: 74, r: 46 }, { show: 'fuel', x: 0.885, y: 142, r: 46 }],
    pods: ['boost', 'temp', 'n2o'],
  },
  rampart: { top: 260, odo: 61240, warn: [[234, 100], [278, 100], [238, 14], [274, 14]],
    kind: 'dials', back: '#15100c', face: '#cbbb92', ink: '#1a130c', ring: '#c9ccd0', needle: '#d8431a', red: '#c42a14',
    dials: [{ show: 'speed', x: 0.25, y: 104, r: 92 }, { show: 'rpm', x: 0.75, y: 104, r: 92 }, { show: 'fuel', x: 0.5, y: 54, r: 38 }, { show: 'temp', x: 0.5, y: 146, r: 38 }],
    pods: ['clock', 'n2o'],
  },
  vespera: { top: 340, odo: 12874, warn: [[22, 192], [146, 192], [366, 192], [382, 124]],
    kind: 'dials', back: '#0c0c0f', face: '#121216', ink: '#f2efe9', ring: '#6a6e76', needle: '#ff2a1c', red: '#e01810',
    dials: [{ show: 'speed', x: 0.17, y: 112, r: 74 }, { show: 'rpm', x: 0.5, y: 104, r: 97, face: '#f1bd14', ink: '#17130a', gear: true }, { show: 'temp', x: 0.8, y: 74, r: 46 }, { show: 'fuel', x: 0.885, y: 142, r: 46 }],
    pods: ['n2o'],
  },
  tsurugi: { odo: 5318, warn: [[204, 164], [204, 188], [308, 164], [308, 188]], kind: 'screen', back: '#04070d', face: '#0a1524', ink: '#dcecff', ring: '#2c5d92', needle: '#58b4ff', red: '#ff4632', ambient: 0x2f7fe0 },
  hikari: { odo: 48902, warn: [[440, 60], [440, 82], [440, 104], [440, 126]], kind: 'tubes', back: '#030605', face: '#07130e', ink: '#56f5ae', ring: '#17523a', needle: '#56f5ae', red: '#ff7a3a' },
  hachi: { top: 240, odo: 173406, clock: [226, 178], warn: [[40, 184], [70, 188], [436, 188], [466, 184]],
    kind: 'dials', back: '#0e0c0a', face: '#121110', ink: '#ffa23c', ring: '#3c3834', needle: '#ff5a1e', red: '#ff3a1c',
    dials: [{ show: 'fuel', x: 0.1, y: 112, r: 46 }, { show: 'speed', x: 0.34, y: 104, r: 84 }, { show: 'rpm', x: 0.68, y: 104, r: 92, gear: true }, { show: 'temp', x: 0.91, y: 112, r: 42 }],
    pods: ['temp', 'n2o'],
  },
  senko: { top: 300, odo: 39577, warn: [[148, 190], [172, 190], [348, 190], [372, 190]],
    kind: 'dials', back: '#08080a', face: '#0d0d10', ink: '#f6f4f0', ring: '#a4a9b2', needle: '#ff4a26', red: '#ff2c1c',
    dials: [{ show: 'speed', x: 0.21, y: 108, r: 74 }, { show: 'rpm', x: 0.5, y: 104, r: 97, gear: true }, { show: 'boost', x: 0.775, y: 74, r: 46 }, { show: 'fuel', x: 0.88, y: 142, r: 42 }, { show: 'temp', x: 0.055, y: 158, r: 26 }],
    pods: ['boost', 'n2o'],
  },
  suzaku: { top: 320, odo: 27160, warn: [[118, 190], [142, 190], [306, 192], [330, 192]],
    kind: 'dials', back: '#0a0a0c', face: '#0f1013', ink: '#eef2f6', ring: '#4a5058', needle: '#ff7a1c', red: '#ff3018',
    dials: [{ show: 'speed', x: 0.77, y: 108, r: 78 }, { show: 'rpm', x: 0.44, y: 104, r: 97, gear: true }, { show: 'temp', x: 0.172, y: 88, r: 34 }, { show: 'fuel', x: 0.113, y: 156, r: 36 }],
    pods: ['boost', 'n2o'], ambient: 0xe0651a,
  },
};

/** What a dial goes through: its ends, how many marks, what is written at them and where the red begins. */
const SCALES = {
  /** @param {any} spec */
  rpm: (spec) => {
    const max = Math.ceil((spec.engine.redline + 700) / 1000);
    return { min: 0, max: max * 1000, marks: max, text: (/** @type {number} */ i) => `${i}`, red: spec.engine.redline, of: (/** @type {any} */ g) => g.rpm };
  },
  speed: (/** @type {any} */ spec) => {
    const top = DASHES[spec.id]?.top ?? 360;
    const every = top > 260 ? 3 : 2;
    return { min: 0, max: top, marks: top / 20, text: (/** @type {number} */ i) => (i % every ? '' : `${i * 20}`), red: Infinity, of: (/** @type {any} */ g) => g.kmh };
  },
  fuel: (/** @type {any} */ spec) => ({ min: 0, max: spec.fuel.tank, marks: 4, text: (/** @type {number} */ i) => (i === 0 ? 'E' : i === 4 ? 'F' : ''), red: -1, of: (/** @type {any} */ g) => g.fuel }),
  temp: () => ({ min: 50, max: 130, marks: 4, text: (/** @type {number} */ i) => (i === 0 ? 'C' : i === 4 ? 'H' : ''), red: 112, of: (/** @type {any} */ g) => g.temp }),
  boost: () => ({ min: -1, max: 2, marks: 3, text: (/** @type {number} */ i) => `${i - 1}`, red: 1.7, of: (/** @type {any} */ g) => g.boost }),
  n2o: () => ({ min: 0, max: 1, marks: 4, text: (/** @type {number} */ i) => (i === 0 ? '0' : i === 4 ? '1' : ''), red: -1, of: (/** @type {any} */ g) => g.n2o }),
};
const NAMES = { rpm: 'x1000', speed: 'km/h', fuel: 'FUEL', temp: 'TEMP', boost: 'BAR', n2o: 'N2O' };
/** How many small marks lie between two large ones. */
const FINE = { rpm: 5, speed: 4, fuel: 2, temp: 2, boost: 5, n2o: 2 };

const angle = (/** @type {{ min: number, max: number }} */ s, /** @type {number} */ v) => FROM + (TO - FROM) * Math.min(1, Math.max(0, (v - s.min) / (s.max - s.min)));

/** @param {CanvasRenderingContext2D} g @param {number} x @param {number} y @param {number} r @param {string | CanvasGradient} fill */
function disc(g, x, y, r, fill) {
  g.fillStyle = fill;
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fill();
}

/** A gradient from the top to the bottom of a dial; `flat` where the canvas has none (tests). @param {CanvasRenderingContext2D} g @param {number} y @param {number} r @param {string[]} colors @param {string} flat */
function fall(g, y, r, colors, flat) {
  const f = g.createLinearGradient?.(0, y - r, 0, y + r);
  if (!f?.addColorStop) return flat;
  colors.forEach((c, i) => f.addColorStop(i / (colors.length - 1), c));
  return f;
}

/** The dial's ring and its sunk face: a bright bezel, its shade on the face. @param {CanvasRenderingContext2D} g @param {DashStyle} st @param {Dial} d @param {number} x */
function dialPlate(g, st, d, x) {
  const { y, r } = d;
  disc(g, x, y, r, '#050506');
  disc(g, x, y, r * 0.985, fall(g, y, r, ['#ffffff', st.ring, '#15161a', st.ring, '#d8dade'], st.ring));
  disc(g, x, y, r * 0.945, '#08080a');
  disc(g, x, y, r * 0.93, d.face ?? st.face);
  g.globalAlpha = 0.28;
  g.strokeStyle = '#000000';
  g.lineWidth = r * 0.05;
  g.beginPath();
  g.arc(x, y + r * 0.02, r * 0.91, Math.PI * 1.05, Math.PI * 1.95);
  g.stroke();
  g.globalAlpha = 1;
}

/** What of a dial never moves. @param {CanvasRenderingContext2D} g @param {DashStyle} st @param {Dial} d @param {number} x @param {any} spec */
function dialFace(g, st, d, x, spec) {
  const ink = d.ink ?? st.ink;
  const { y, r } = d;
  dialPlate(g, st, d, x);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  if (d.show === 'clock') {
    for (let i = 0; i < 12; i++) mark(g, x, y, r, (i * Math.PI) / 6, i % 3 ? 0.82 : 0.72, i % 3 ? 0.03 : 0.07, ink);
    return;
  }
  const s = SCALES[d.show](spec);
  const hot = (/** @type {number} */ v) => s.red > s.min && v >= s.red - 1e-6;
  if (s.red > s.min && s.red < s.max) {
    g.strokeStyle = st.red;
    g.lineWidth = r * 0.07;
    g.beginPath();
    g.arc(x, y, r * 0.875, angle(s, s.red), TO);
    g.stroke();
  }
  // Three digits of this wide face take the room of six narrow ones.
  const px = d.show === 'speed' ? r * 0.15 : Math.max(11, r * (s.marks > 7 ? 0.19 : 0.215));
  const at = d.show === 'speed' ? 0.6 : 0.59;
  const fine = FINE[/** @type {keyof typeof FINE} */ (d.show)];
  for (let i = 0; i <= s.marks * fine; i++) {
    const v = s.min + ((s.max - s.min) * i) / (s.marks * fine);
    const large = i % fine === 0;
    const half = !large && fine % 2 === 0 && i % (fine / 2) === 0;
    mark(g, x, y, r, angle(s, v), large ? 0.765 : half ? 0.81 : 0.845, large ? 0.04 : half ? 0.024 : 0.015, hot(v) ? st.red : ink);
    const text = large ? s.text(i / fine) : '';
    if (!text) continue;
    const a = angle(s, v);
    g.fillStyle = hot(v) ? st.red : ink;
    g.font = `${px}px ${FONT.display}`;
    heavyText(g, text, x + Math.cos(a) * r * at, y + Math.sin(a) * r * at, px);
  }
  g.fillStyle = ink;
  g.globalAlpha = 0.8;
  g.font = `${Math.max(8, r * 0.105)}px ${FONT.display}`;
  g.fillText(NAMES[d.show], x, y + r * (d.gear ? 0.36 : d.show === 'speed' ? 0.78 : 0.7));
  if (r > 60 && !(st.shiftLight && d.show === 'rpm')) {
    g.globalAlpha = 0.6;
    g.font = `${r * 0.085}px ${FONT.display}`;
    g.fillText(spec.name.split(' ')[0], x, y - r * 0.27);
  }
  g.globalAlpha = 1;
}

/** One mark of a scale. @param {CanvasRenderingContext2D} g @param {number} x @param {number} y @param {number} r @param {number} a @param {number} from @param {number} wide both in radii @param {string} color */
function mark(g, x, y, r, a, from, wide, color) {
  g.strokeStyle = color;
  g.lineWidth = r * wide;
  g.beginPath();
  g.moveTo(x + Math.cos(a) * r * from, y + Math.sin(a) * r * from);
  g.lineTo(x + Math.cos(a) * r * 0.905, y + Math.sin(a) * r * 0.905);
  g.stroke();
}

/** A needle that narrows to its tip, its shade under it. @param {CanvasRenderingContext2D} g @param {number} x @param {number} y @param {number} r @param {number} a @param {number} long @param {number} wide @param {string} color */
function needle(g, x, y, r, a, long, wide, color) {
  const [c, s] = [Math.cos(a), Math.sin(a)];
  for (const [off, fill, alpha] of /** @type {[number, string, number][]} */ ([[r * 0.035, '#000000', 0.4], [0, color, 1]])) {
    g.globalAlpha = alpha;
    g.fillStyle = fill;
    g.beginPath();
    g.moveTo(x - c * r * 0.2 - s * wide * 0.8 + off * 0.5, y - s * r * 0.2 + c * wide * 0.8 + off);
    g.lineTo(x + c * r * long - s * wide * 0.28 + off * 0.5, y + s * r * long + c * wide * 0.28 + off);
    g.lineTo(x + c * r * long + s * wide * 0.28 + off * 0.5, y + s * r * long - c * wide * 0.28 + off);
    g.lineTo(x - c * r * 0.2 + s * wide * 0.8 + off * 0.5, y - s * r * 0.2 - c * wide * 0.8 + off);
    g.fill();
  }
}

/** The kilometers in their little window, the last wheel the tenths. @param {CanvasRenderingContext2D} g @param {number} x @param {number} y @param {number} w of one digit @param {number} km */
function odometer(g, x, y, w, km) {
  const text = `${Math.floor(Math.max(0, km) * 10) % 1e7}`.padStart(7, '0');
  const left = x - w * 3.5;
  g.fillStyle = '#000000';
  g.fillRect(left - 1.5, y - w * 0.8 - 1.5, w * 7 + 3, w * 1.6 + 3);
  g.font = `${w * 0.95}px ${FONT.display}`;
  [...text].forEach((ch, i) => {
    g.fillStyle = i === 6 ? '#e8e4da' : '#1b1c20';
    g.fillRect(left + i * w + 0.4, y - w * 0.8, w - 0.8, w * 1.6);
    g.fillStyle = i === 6 ? '#1a1a1c' : '#ece8de';
    g.fillText(ch, left + (i + 0.5) * w, y + w * 0.06);
  });
}

/** A dial's needle and, in the big one, the gear. @param {CanvasRenderingContext2D} g @param {DashStyle} st @param {Dial} d @param {number} x @param {any} spec @param {any} v the readings */
function dialNeedle(g, st, d, x, spec, v) {
  const { y, r } = d;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  if (d.show === 'clock') {
    const h = v.hour ?? 0;
    needle(g, x, y, r, ((h % 12) / 6 - 0.5) * Math.PI, 0.48, r * 0.09, d.ink ?? st.ink);
    needle(g, x, y, r, ((h % 1) * 2 - 0.5) * Math.PI, 0.74, r * 0.06, d.ink ?? st.ink);
    disc(g, x, y, r * 0.09, st.needle);
    return;
  }
  const s = SCALES[d.show](spec);
  if (d.show === 'speed') odometer(g, x, y + r * 0.56, r * 0.1, st.odo + (v.km ?? 0));
  if (d.gear) {
    const px = r * 0.3;
    g.font = `${px}px ${FONT.display}`;
    g.fillStyle = v.shift || v.limiter ? st.red : d.ink ?? st.ink;
    heavyText(g, `${v.gear}`, x, y + r * 0.64, px);
  }
  if (st.shiftLight && d.show === 'rpm') {
    const lit = v.shift || v.limiter;
    if (lit) {
      g.globalAlpha = 0.35;
      disc(g, x, y - r * 0.3, r * 0.15, '#ff2a14');
      g.globalAlpha = 1;
    }
    disc(g, x, y - r * 0.3, r * 0.07, lit ? '#ff5a3c' : '#4a1a14');
  }
  needle(g, x, y, r, angle(s, s.of(v)), 0.84, Math.max(2.6, r * 0.05), st.needle);
  g.globalAlpha = 1;
  disc(g, x, y, r * 0.15, '#0c0d10');
  disc(g, x, y, r * 0.125, fall(g, y, r * 0.125, ['#5a5e66', '#16171b'], '#1a1b1f'));
}

/** The glass over a dial: a pale sheen across its upper half. @param {CanvasRenderingContext2D} g @param {Dial} d @param {number} x */
function sheen(g, d, x) {
  g.globalAlpha = 0.07;
  g.fillStyle = '#ffffff';
  g.beginPath();
  g.arc(x, d.y, d.r * 0.92, Math.PI * 1.08, Math.PI * 1.72);
  g.fill();
  g.globalAlpha = 1;
}

/** The time as a digital clock. @param {CanvasRenderingContext2D} g @param {number} x @param {number} y @param {number} hour @param {string} on @param {string} off */
function digital(g, x, y, hour, on, off) {
  const m = Math.floor((((hour % 24) + 24) % 24) * 60);
  segments(g, `${Math.floor(m / 60)}`.padStart(2, ' '), x, y, 11, 19, 2.6, on, off);
  segments(g, `${m % 60}`.padStart(2, '0'), x + 34, y, 11, 19, 2.6, on, off);
  g.fillStyle = on;
  g.fillRect(x + 28.5, y + 5, 2.6, 2.6);
  g.fillRect(x + 28.5, y + 11.5, 2.6, 2.6);
}

/** The warning lamps on the face: engine, coolant, fuel, body. @param {CanvasRenderingContext2D} g @param {DashStyle} st @param {any} v */
function warnings(g, st, v) {
  const on = [v.blown || v.damage > 0.45, v.temp > 112, v.fuel < v.tank * 0.12, (v.hull ?? 1) < 0.5];
  (st.warn ?? []).forEach(([x, y], i) => {
    const color = on[i] ? (i === 2 ? '#ffb02a' : '#ff3420') : '#2a2b30';
    if (on[i]) {
      g.globalAlpha = 0.25;
      disc(g, x, y, 11, color);
      g.globalAlpha = 1;
    }
    g.fillStyle = g.strokeStyle = color;
    g.lineWidth = 1.8;
    WARN[i](g, x, y);
  });
}

/** @type {((g: CanvasRenderingContext2D, x: number, y: number) => void)[]} */
const WARN = [
  (g, x, y) => {
    g.fillRect(x - 5, y - 3, 10, 7);
    g.fillRect(x - 2.5, y - 5.5, 5, 2);
    g.fillRect(x - 7.5, y - 1, 2, 4);
    g.fillRect(x + 5.5, y - 1.5, 2, 4.5);
  },
  (g, x, y) => {
    g.fillRect(x - 1, y - 6.5, 2, 9);
    disc(g, x, y + 3, 2.8, /** @type {string} */ (g.fillStyle));
    for (const k of [-5, -2.5]) g.fillRect(x + 1.5, y + k, 3.5, 1.2);
    g.fillRect(x - 6.5, y + 6, 13, 1.4);
  },
  (g, x, y) => {
    g.fillRect(x - 5, y - 6, 7, 12);
    g.fillRect(x + 3.4, y - 3, 1.5, 7);
    g.fillRect(x + 2, y + 3, 2.5, 1.4);
  },
  (g, x, y) => {
    g.beginPath();
    g.moveTo(x, y - 6);
    g.lineTo(x + 6.5, y + 5.5);
    g.lineTo(x - 6.5, y + 5.5);
    g.lineTo(x, y - 6);
    g.stroke();
    g.fillRect(x - 0.9, y - 2, 1.8, 4);
    g.fillRect(x - 0.9, y + 3, 1.8, 1.6);
  },
];

/** A row of `n` bars growing from the left that light up to `part`. @param {CanvasRenderingContext2D} g @param {(i: number) => [number, number, number, number]} box @param {number} n @param {number} part @param {(i: number) => string} on @param {string} off */
function bars(g, box, n, part, on, off) {
  for (let i = 0; i < n; i++) {
    g.fillStyle = (i + 0.5) / n <= part ? on(i) : off;
    g.fillRect(...box(i));
  }
}

const tachPart = (/** @type {any} */ spec, /** @type {any} */ v) => v.rpm / (spec.engine.redline * 1.06);
const redPart = 1 / 1.06;

/** What the GT's screen is set to: its name and color. */
const MODES = { drive: ['DRIVE', '#58b4ff'], race: ['RACE', '#ffb03a'], pursuit: ['PURSUIT', '#ff4a34'] };

/** The GT's screen: the revs as an arch of bars over the speed, the gear under it, engine and tank at the sides. It turns amber in a race and red with the police behind. @param {CanvasRenderingContext2D} g @param {DashStyle} st @param {any} spec @param {any} v */
function screen(g, st, spec, v) {
  const [name, tone] = MODES[/** @type {keyof typeof MODES} */ (v.mode)] ?? MODES.drive;
  const n = 48;
  const [x, y] = [256, 146];
  const part = tachPart(spec, v);
  for (let i = 0; i < n; i++) {
    const a = Math.PI * (1.02 + (0.96 * (i + 0.5)) / n);
    const u = (i + 0.5) / n;
    const lit = u <= part;
    g.strokeStyle = lit ? (u > redPart - 0.04 ? st.red : u > 0.75 ? st.ink : tone) : u > redPart - 0.04 ? '#3a1614' : '#10233a';
    g.lineWidth = 5.4;
    g.beginPath();
    g.moveTo(x + Math.cos(a) * 126, y + Math.sin(a) * 104);
    g.lineTo(x + Math.cos(a) * 150, y + Math.sin(a) * 128);
    g.stroke();
  }
  g.textBaseline = 'middle';
  g.textAlign = 'center';
  g.fillStyle = st.ink;
  g.font = `58px ${FONT.display}`;
  heavyText(g, `${Math.round(v.kmh)}`, x, 104, 58, 200);
  g.fillStyle = tone;
  g.font = `11px ${FONT.display}`;
  g.fillText('km/h', x, 140);
  g.strokeStyle = v.shift || v.limiter ? st.red : tone;
  g.lineWidth = 3;
  g.strokeRect(x - 21, 152, 42, 42);
  g.fillStyle = v.shift || v.limiter ? st.red : st.ink;
  g.font = `28px ${FONT.display}`;
  heavyText(g, `${v.gear}`, x, 174, 28);
  g.font = `10px ${FONT.display}`;
  g.fillStyle = tone;
  g.fillText(name, 366, 192);
  g.fillStyle = '#7f93ad';
  g.fillText(`${Math.floor(st.odo + (v.km ?? 0))} km`, 146, 192);
  const side = /** @type {[number, number, string, string][]} */ ([[(v.temp - 50) / 80, 0, 'TEMP', v.temp > 112 ? st.red : tone], [v.fuel / v.tank, 1, 'FUEL', v.fuel < v.tank * 0.12 ? '#ffb02a' : st.ink], [(v.boost + 1) / 2.6, 2, 'BOOST', '#7af0c8'], [v.n2o ?? 1, 3, 'N2O', '#58b4ff']]);
  for (const [value, i, label, color] of side) {
    const left = i < 2 ? 38 + i * 32 : 418 + (i - 2) * 32;
    bars(g, (k) => [left, 158 - k * 9.5, 24, 7], 10, value, () => color, '#10233a');
    g.fillStyle = '#7f93ad';
    g.font = `7px ${FONT.display}`;
    g.fillText(label, left + 12, 174);
  }
}

/** 1984: glowing tubes, the revs a hill of bars that climbs like the torque, the speed in segments beside it. @param {CanvasRenderingContext2D} g @param {DashStyle} st @param {any} spec @param {any} v */
function tubes(g, st, spec, v) {
  const n = 28;
  const hill = (/** @type {number} */ i) => 20 + 78 * Math.sin((Math.min(1, i / (n * 0.8)) * Math.PI) / 2) ** 1.5;
  bars(g, (i) => [64 + i * 6.4, 134 - hill(i), 4.7, hill(i)], n, tachPart(spec, v), (i) => ((i + 0.5) / n > redPart - 0.04 ? st.red : st.ink), '#0c231a');
  g.fillStyle = st.ring;
  g.fillRect(62, 138, 182, 2.5);
  g.textBaseline = 'middle';
  g.textAlign = 'center';
  g.font = `8px ${FONT.display}`;
  g.fillStyle = st.ink;
  const top = Math.ceil((spec.engine.redline * 1.06) / 1000);
  for (let k = 1; k < top; k++) g.fillText(`${k}`, 64 + ((k * 1000) / (spec.engine.redline * 1.06)) * n * 6.4, 147);
  segments(g, `${Math.round(v.kmh)}`.padStart(3, ' '), 262, 44, 42, 84, 10.5, st.ink, '#0a1c14');
  // The digits leave their own color behind.
  g.fillStyle = st.ink;
  g.fillText('km/h', 392, 142);
  segments(g, `${v.gear}`.replace('N', '0'), 322, 134, 14, 25, 4, '#ffb03a', '#1c1408');
  const low = /** @type {[string, number, (k: number) => string][]} */ ([['C  TEMP  H', (v.temp - 50) / 80, (k) => (k > 8 ? st.red : '#4ad8ff')], ['E  FUEL  F', v.fuel / v.tank, (k) => (k < 2 ? '#ffb03a' : '#4ad8ff')], ['BOOST', (v.boost + 1) / 2.6, () => st.ink], ['N2O', v.n2o ?? 1, () => (v.n2oOn ? '#d8f4ff' : '#4a9cff')]]);
  low.forEach(([label, part, color], i) => {
    bars(g, (k) => [66 + i * 97 + k * 7.4, 164, 5.6, 14], 12, part, color, '#0a1a20');
    g.fillStyle = '#3f8f72';
    g.font = `7.5px ${FONT.display}`;
    g.fillText(label, 66 + i * 97 + 43, 188);
  });
  segments(g, `${Math.floor(st.odo + (v.km ?? 0)) % 1e6}`.padStart(6, '0'), 316, 20, 9, 15, 2, '#3fd89a', '#0a1c14');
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
  if (st.clock) digital(g, st.clock[0], st.clock[1], v.hour ?? 0, st.ink, '#1c1510');
  warnings(g, st, v);
  (st.pods ?? []).forEach((show, i) => dialNeedle(g, st, pod(show), (i + 0.5) * DASH.pod, spec, v));
  for (const d of st.dials ?? []) sheen(g, d, d.x * DASH.w);
  (st.pods ?? []).forEach((show, i) => sheen(g, pod(show), (i + 0.5) * DASH.pod));
}

/** The canvas of a car's instruments and its texture; null without a page (tests). */
export class DashFace {
  /** @param {any} spec */
  constructor(spec) {
    this.spec = spec;
    this.style = DASHES[spec.id] ?? DASHES.hayate;
    this.back = document.createElement('canvas');
    this.front = document.createElement('canvas');
    const [back, front] = [this.back, this.front].map((c) => {
      [c.width, c.height] = [DASH.w * DASH.px, H * DASH.px];
      // Painted by the processor: one that lives on the graphics card held each picture up by 8 ms on its way into the texture.
      const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d', { willReadFrequently: true }));
      g.scale(DASH.px, DASH.px);
      return g;
    });
    drawBack(back, this.style, spec);
    this.g = front;
    this.g.drawImage(this.back, 0, 0, DASH.w, H);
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
    this.g.drawImage(this.back, 0, 0, DASH.w, H);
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
