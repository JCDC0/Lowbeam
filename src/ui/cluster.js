/**
 * The arcade gauge cluster, drawn on an upright canvas in the bottom right: a big round
 * tachometer with a red zone, needle and shift lights, digital speed and gear in its lower gap,
 * four small dials curving up its left side and over its top (FUEL, TEMP, BOOST or VAC, EXH), the
 * warning symbols in a block at the top right, and the nitrous up its right rim.
 */

import { BOOST_MIN, EXH_MAX, EXH_MIN, INTAKE_MIN, TEMP_MAX, TEMP_MIN, TEMP_RED } from '../vehicles/gauges.js';
import { MAJOR } from '../vehicles/thermal.js';
import { clamp } from '../core/mathx.js';
import { FONT as FACES, heavyText } from '../render/fonts.js';
import { hudBacking, hudPixels } from './pixel-hud.js';

/** @typedef {import('../vehicles/gauges.js').Gauges} Gauges */
/** @typedef {import('../vehicles/specs.js').CarSpec} CarSpec */
/** @typedef {'engine' | 'wrench' | 'overrev' | 'battery' | 'temp' | 'fuel' | 'nitrous'} IconName */

const FONT = FACES.display;
const AMBER = '#ffb43c';
const RED = '#ff3b2f';
const INK = '#e9edf2';
const DIM = '#6f7a8a';
const BG = 'rgba(6, 9, 15, 0.86)';

/** Small dial sweep: 270 degrees clockwise from lower left, leaving the bottom open. */
const A0 = Math.PI * 0.75;
const SWEEP = Math.PI * 1.5;
/** The tach sweeps 240 degrees so the speed digits fit in the wider gap below. */
const T0 = (Math.PI * 5) / 6;
const TSWEEP = (Math.PI * 4) / 3;

/** The cluster canvas, upright. */
export const CLUSTER_W = 300;
export const CLUSTER_H = 400;
/** Where the main dial sits, and its radius. */
export const MAIN = { x: 172, y: 290, r: 100 };

/** The colors of a lit warning symbol. */
export const LAMP_AMBER = '#ffa020';
export const LAMP_RED = '#ff3a2a';

/** The nitrous' blue, and the brighter blue while it flows. */
export const N2O_BLUE = '#2a7cff';
export const N2O_FLOW = '#8fd8ff';
/** The nitrous on the main dial's right rim, from its foot to its top (radians on the canvas), and its symbol. */
export const N2O_RIM = { r: 108, from: Math.PI * 0.4, to: -Math.PI * 0.455, w: 7, pieces: 8, icon: { x: 262, y: 380 } };
/** The block of warning symbols: its first one, the steps to the next, and their size. */
export const LAMP_BLOCK = { x: 258, y: 124, across: 28, down: 26, size: 20 };
const LAMP_OFF = 'rgba(233, 237, 242, 0.2)';

const W = CLUSTER_W;
const H = CLUSTER_H;
const TACH = MAIN;

/**
 * A spot on the arc the small gauges follow round the main dial: `deg` measured on the canvas
 * (180 is straight left, 270 straight up), `gap` from the main dial's rim to the small one's center.
 * @param {number} deg @param {number} gap @param {{ x: number, y: number, r: number }} [main]
 */
export function arcSpot(deg, gap, main = MAIN) {
  const a = (deg * Math.PI) / 180;
  const d = main.r + gap;
  return { x: main.x + Math.cos(a) * d, y: main.y + Math.sin(a) * d };
}

/**
 * The warning and nitrous symbols, drawn as strokes so they read at any size.
 * Centered on (x, y), `size` across.
 * @param {CanvasRenderingContext2D} g @param {IconName} name @param {number} x @param {number} y
 * @param {number} size @param {string} color @param {number} [glow] blur of the glow, 0 for none
 */
export function paintIcon(g, name, x, y, size, color, glow = 0) {
  const u = size / 24;
  const path = (pts, close = true) => {
    g.beginPath();
    pts.forEach(([a, b], i) => (i ? g.lineTo(x + a * u, y + b * u) : g.moveTo(x + a * u, y + b * u)));
    if (close) g.closePath();
    g.stroke();
  };
  g.strokeStyle = color;
  g.fillStyle = color;
  g.lineWidth = Math.max(1, 2 * u);
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.shadowColor = color;
  g.shadowBlur = glow;
  if (name === 'engine') {
    path([[-8, -2], [-6, -2], [-6, -5], [-3, -5], [-3, -8], [3, -8], [3, -5], [6, -5], [8, -3], [10, -3], [10, 4], [8, 4], [6, 7], [-3, 7], [-5, 4], [-8, 4]]);
    path([[-11, -3], [-11, 5]], false);
    path([[-11, 1], [-8, 1]], false);
  } else if (name === 'wrench') {
    g.lineWidth = Math.max(1, 3.2 * u);
    path([[-8, 8], [2, -2]], false);
    g.lineWidth = Math.max(1, 2.6 * u);
    g.beginPath();
    g.arc(x + 5 * u, y - 5 * u, 4.5 * u, -Math.PI / 4 + 0.8, -Math.PI / 4 - 0.8 + Math.PI * 2);
    g.stroke();
  } else if (name === 'overrev') {
    g.beginPath();
    g.arc(x, y + 5 * u, 11 * u, Math.PI * 1.05, Math.PI * 1.95);
    g.stroke();
    path([[-9, -1], [-7, 1]], false);
    path([[9, -1], [7, 1]], false);
    g.lineWidth = Math.max(1, 2.6 * u);
    path([[0, 5], [8, -3]], false);
    g.beginPath();
    g.arc(x, y + 5 * u, 2.4 * u, 0, Math.PI * 2);
    g.fill();
  } else if (name === 'battery') {
    g.strokeRect(x - 10 * u, y - 5 * u, 20 * u, 13 * u);
    g.fillRect(x - 7 * u, y - 8 * u, 4 * u, 3 * u);
    g.fillRect(x + 3 * u, y - 8 * u, 4 * u, 3 * u);
    path([[-7, 1.5], [-3, 1.5]], false);
    path([[3, 1.5], [7, 1.5]], false);
    path([[5, -0.5], [5, 3.5]], false);
  } else if (name === 'temp') {
    g.lineWidth = Math.max(1, 2.6 * u);
    path([[0, -10], [0, 3]], false);
    g.beginPath();
    g.arc(x, y + 5 * u, 3.4 * u, 0, Math.PI * 2);
    g.fill();
    g.lineWidth = Math.max(1, 1.8 * u);
    path([[2, -7], [5, -7]], false);
    path([[2, -3], [5, -3]], false);
    path([[-11, 10], [-9, 8], [-7, 10], [-5, 8]], false);
    path([[5, 8], [7, 10], [9, 8], [11, 10]], false);
  } else if (name === 'fuel') {
    g.strokeRect(x - 9 * u, y - 9 * u, 11 * u, 19 * u);
    g.fillRect(x - 7 * u, y - 7 * u, 7 * u, 5 * u);
    path([[2, -5], [6, -5], [8, -3], [8, 6], [6, 8]], false);
  } else if (name === 'nitrous') {
    path([[-4, -5], [-5, -3], [-5, 10], [5, 10], [5, -3], [4, -5], [2, -6], [-2, -6]]);
    g.fillRect(x - 2 * u, y - 9 * u, 4 * u, 3 * u);
    path([[0, -9], [0, -11], [6, -11]], false);
    path([[-5, 2], [5, 2]], false);
  }
  g.shadowBlur = 0;
  g.lineCap = 'butt';
  g.lineJoin = 'miter';
}

/**
 * The warning lamps, lit or not, in fixed order, each with its symbol.
 * @param {Gauges} gs @param {number} t
 * @returns {{ label: string, icon: IconName, on: boolean, red: boolean }[]}
 */
export function warningLamps(gs, t) {
  const blink = Math.floor(t * 4) % 2 === 0;
  const fast = Math.floor(t * 12) % 2 === 0;
  return [
    { label: 'CHECK', icon: 'engine', on: (gs.damage ?? 0) >= MAJOR && blink, red: false },
    { label: 'DMG', icon: 'wrench', on: (gs.damage ?? 0) > 0.3, red: false },
    { label: 'REV', icon: 'overrev', on: (gs.overrev ?? 0) > 0 && fast, red: true },
    { label: 'ENG OFF', icon: 'battery', on: !gs.engineOn, red: true },
    { label: 'HOT', icon: 'temp', on: (gs.temp ?? 84) >= 115, red: true },
    { label: 'FUEL', icon: 'fuel', on: gs.tank > 0 && gs.fuel / gs.tank < 0.15, red: false },
  ];
}

/**
 * The warning symbols in a block of two columns at the top right, off the dial's face: lit ones in amber or red with a glow, the
 * rest a faint outline, so nothing moves when one lights.
 * @param {CanvasRenderingContext2D} g @param {ReturnType<typeof warningLamps>} lamps
 */
export function paintLamps(g, lamps) {
  const { x, y, across, down, size } = LAMP_BLOCK;
  lamps.forEach((l, i) => {
    paintIcon(g, l.icon, x + (i % 2) * across, y + Math.floor(i / 2) * down, size, l.on ? (l.red ? LAMP_RED : LAMP_AMBER) : LAMP_OFF, l.on ? 9 : 0);
  });
}

/**
 * The nitrous bottle: eight blue pieces up the right rim of the main dial, across from the hull's arc on the left (`HULL_ARC_D` in hud.js),
 * with the bottle symbol at its foot. It glows while it flows and blinks the symbol when the bottle is empty.
 * @param {CanvasRenderingContext2D} g @param {Gauges} gs @param {number} t
 */
export function paintNitrous(g, gs, t) {
  const { r, from, to, w, pieces } = N2O_RIM;
  const level = clamp(gs.n2o ?? 1, 0, 1);
  const flow = !!gs.n2oOn;
  const arc = (/** @type {number} */ a, /** @type {number} */ b, /** @type {string} */ color, /** @type {number} */ width) => {
    g.strokeStyle = color;
    g.lineWidth = width;
    g.beginPath();
    g.arc(MAIN.x, MAIN.y, r, Math.min(a, b), Math.max(a, b));
    g.stroke();
  };
  g.save();
  arc(from + 0.02, to - 0.02, 'rgba(0, 0, 0, 0.55)', w + 3);
  const step = (to - from) / pieces;
  g.shadowColor = N2O_FLOW;
  for (let i = 0; i < pieces; i++) {
    const [a, b] = [from + step * (i + 0.07), from + step * (i + 0.93)];
    const full = clamp(level * pieces - i, 0, 1);
    g.shadowBlur = 0;
    arc(a, b, 'rgba(90, 130, 200, 0.25)', w);
    g.shadowBlur = flow ? 8 : 0;
    if (full > 0) arc(a, a + (b - a) * full, flow ? N2O_FLOW : N2O_BLUE, w);
  }
  g.shadowBlur = 0;
  const empty = level <= 0.001;
  const color = empty ? (Math.floor(t * 3) % 2 === 0 ? LAMP_AMBER : '#3a3a3a') : flow ? N2O_FLOW : N2O_BLUE;
  paintIcon(g, 'nitrous', N2O_RIM.icon.x, N2O_RIM.icon.y, 20, color, flow ? 8 : 0);
  g.restore();
}

/**
 * End of the tach scale: the redline plus 1,000 rpm, rounded up to the next 1,000. The blow
 * rpm (`engine.blowRpm`) stays in the engine logic and is never drawn, so the scale does not
 * read as a target.
 * @param {CarSpec} spec
 */
export const maxRpmOf = (spec) => Math.ceil((spec.engine.redline + 1000) / 1000) * 1000;

/**
 * Needle angle for an rpm on a car's tach. Past the end of the scale the needle pins at the
 * end stop; it never wraps round.
 * @param {number} rpm @param {CarSpec} spec
 */
export const tachAngle = (rpm, spec) => T0 + TSWEEP * clamp(rpm / maxRpmOf(spec), 0, 1);

/** Angle of the tach's end stop. */
export const TACH_END = T0 + TSWEEP;

/**
 * One small dial: a 270 degree scale, a warning band, a needle and a value/label.
 * @param {CanvasRenderingContext2D} g
 * @param {number} x @param {number} y @param {number} r
 * @param {number} frac
 * @param {string} label
 * @param {string} value
 * @param {boolean} warn
 * @param {number} warnFrom
 * @param {boolean} [warnHigh]
 * @param {boolean} [cockpit]
 * @param {boolean} [hot]
 */
function subDial(g, x, y, r, frac, label, value, warn, warnFrom, warnHigh = true, cockpit = false, hot = false) {
  g.fillStyle = BG;
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = 'rgba(255, 180, 60, 0.45)';
  g.lineWidth = cockpit ? 3 : 1.5;
  g.stroke();

  const arcR = r - (cockpit ? 7 : 6);
  g.lineWidth = cockpit ? 6 : 3;
  g.strokeStyle = 'rgba(233, 237, 242, 0.25)';
  g.beginPath();
  g.arc(x, y, arcR, A0, A0 + SWEEP);
  g.stroke();

  if (warnFrom > 0 && warnFrom < 1) {
    g.strokeStyle = RED;
    g.beginPath();
    if (warnHigh) g.arc(x, y, arcR, A0 + SWEEP * warnFrom, A0 + SWEEP);
    else g.arc(x, y, arcR, A0, A0 + SWEEP * warnFrom);
    g.stroke();
  }

  g.strokeStyle = INK;
  g.lineWidth = cockpit ? 2.5 : 1.5;
  const ticks = cockpit ? 2 : 4;
  for (let i = 0; i <= ticks; i++) {
    const a = A0 + (SWEEP * i) / ticks;
    const len = cockpit ? 8 : 7;
    g.beginPath();
    g.moveTo(x + Math.cos(a) * (r - 11), y + Math.sin(a) * (r - 11));
    g.lineTo(x + Math.cos(a) * (r - 11 + len), y + Math.sin(a) * (r - 11 + len));
    g.stroke();
  }

  const a = A0 + SWEEP * clamp(frac, 0, 1);
  g.strokeStyle = warn ? RED : AMBER;
  g.lineWidth = cockpit ? 5 : 2.5;
  g.shadowColor = g.strokeStyle;
  g.shadowBlur = cockpit ? 8 : 6;
  g.beginPath();
  g.moveTo(x - Math.cos(a) * (cockpit ? 6 : 4), y - Math.sin(a) * (cockpit ? 6 : 4));
  g.lineTo(x + Math.cos(a) * (r - (cockpit ? 8 : 7)), y + Math.sin(a) * (r - (cockpit ? 8 : 7)));
  g.stroke();
  g.shadowBlur = 0;

  g.fillStyle = '#1b1f27';
  g.beginPath();
  g.arc(x, y, cockpit ? 5 : 3.5, 0, Math.PI * 2);
  g.fill();

  g.textAlign = 'center';
  g.textBaseline = 'middle';
  if (cockpit) {
    if (hot) {
      g.fillStyle = RED;
      g.font = `22px ${FONT}`;
      heavyText(g, 'HOT', x, y - r * 0.28, 22, r * 1.4);
    } else {
      const shortLabel = label === 'FUEL' ? 'F' : label === 'TEMP' ? 'T' : label === 'BOOST' ? 'B' : label === 'VAC' ? 'V' : 'E';
      g.fillStyle = warn ? RED : DIM;
      g.font = `24px ${FONT}`;
      heavyText(g, shortLabel, x, y - r * 0.28, 24, r * 1.2);
    }
  } else {
    // In squares the small print needs a few more of them.
    const more = /** @type {any} */ (g).coarse ? 1.35 : 1;
    g.fillStyle = hot ? RED : DIM;
    g.font = `${7 * more}px ${FONT}`;
    g.fillText(hot ? 'HOT' : label, x, y - r * 0.38, r * 1.4);
    g.fillStyle = warn ? RED : INK;
    g.font = `${8 * more}px ${FONT}`;
    g.fillText(value, x, y + r * 0.6, r * 1.6);
  }
}

/** The four sub-dials on the arc round the tach: up its left side and over its top. */
const SUBS = [196, 226, 256, 286].map((deg) => ({ ...arcSpot(deg, 42), r: 31 }));

/**
 * Renders the arcade gauge cluster onto any canvas context: one large round tachometer
 * with an illuminated rpm arc, red zone, shift lights, sweeping needle, digital speed
 * and gear in the lower gap, and four round sub-dials around it (FUEL, TEMP, BOOST or VAC, EXH).
 * When `cockpit` is true, renders high-contrast bold dials suitable for 240p interior view.
 * @param {CanvasRenderingContext2D} g
 * @param {Gauges} gs
 * @param {CarSpec} spec
 * @param {number} t seconds, for blinking
 * @param {number} [w]
 * @param {number} [h]
 * @param {boolean} [cockpit]
 */
export function drawCluster(g, gs, spec, t, w = W, h = H, cockpit = Boolean(/** @type {*} */ (g).cockpit)) {
  g.clearRect(0, 0, w, h);
  g.save();
  const s = Math.min(w / W, h / H);
  const ox = (w - W * s) / 2;
  const oy = (h - H * s) / 2;
  if (ox !== 0 || oy !== 0) g.translate(ox, oy);
  if (s !== 1) g.scale(s, s);

  const max = maxRpmOf(spec);
  const red = spec.engine.redline;
  const { x: cx, y: cy, r: R } = TACH;
  const rpmA = (rpm) => tachAngle(rpm, spec);
  const flash = Math.floor(t * 12) % 2 === 0;

  const temp = gs.temp ?? 84;
  const exh = gs.exh ?? 360;
  const overrev = gs.overrev ?? 0;
  const damage = gs.damage ?? 0;

  const fuelFrac = gs.tank > 0 ? gs.fuel / gs.tank : 0;
  subDial(g, SUBS[0].x, SUBS[0].y, SUBS[0].r, fuelFrac, 'FUEL', `${gs.fuel.toFixed(0)}L`, fuelFrac < 0.15 && flash, 0.15, false, cockpit);

  const tMin = TEMP_MIN ?? 80;
  const tMax = TEMP_MAX ?? 120;
  const tRed = TEMP_RED ?? 110;
  const tf = (temp - tMin) / (tMax - tMin);
  const hot = temp >= 115;
  const tempWarn = temp >= tRed;
  const tempWarnFrom = (tRed - tMin) / (tMax - tMin);
  subDial(g, SUBS[1].x, SUBS[1].y, SUBS[1].r, tf, 'TEMP', `${Math.round(temp)}°C`, tempWarn, tempWarnFrom, true, cockpit, hot);

  if (gs.turbo) {
    const top = spec.engine.turbo?.boost ?? 1.2;
    const bf = (gs.boost - BOOST_MIN) / (top - BOOST_MIN);
    const sign = gs.boost >= 0 ? '+' : '';
    subDial(g, SUBS[2].x, SUBS[2].y, SUBS[2].r, bf, 'BOOST', `${sign}${gs.boost.toFixed(1)}`, gs.boost > top * 0.9, (top * 0.9 - BOOST_MIN) / (top - BOOST_MIN), true, cockpit);
  } else {
    const vf = (gs.intake - INTAKE_MIN) / -INTAKE_MIN;
    subDial(g, SUBS[2].x, SUBS[2].y, SUBS[2].r, vf, 'VAC', gs.intake.toFixed(2), false, 1.01, true, cockpit);
  }

  const ef = (exh - EXH_MIN) / (EXH_MAX - EXH_MIN);
  subDial(g, SUBS[3].x, SUBS[3].y, SUBS[3].r, ef, 'EXH', `${Math.round(exh)}°C`, exh > 820, (820 - EXH_MIN) / (EXH_MAX - EXH_MIN), true, cockpit);

  const bg = g.createRadialGradient(cx, cy, R * 0.2, cx, cy, R);
  bg.addColorStop(0, 'rgba(14, 18, 28, 0.9)');
  bg.addColorStop(1, 'rgba(4, 6, 10, 0.92)');
  g.fillStyle = bg;
  g.beginPath();
  g.arc(cx, cy, R, 0, Math.PI * 2);
  g.fill();

  g.strokeStyle = 'rgba(255, 180, 60, 0.55)';
  g.lineWidth = cockpit ? 3 : 2;
  g.stroke();
  g.strokeStyle = 'rgba(255, 255, 255, 0.06)';
  g.lineWidth = 1;
  g.beginPath();
  g.arc(cx, cy, R - 5, 0, Math.PI * 2);
  g.stroke();

  const bandR = R - (cockpit ? 15 : 13);
  g.lineWidth = cockpit ? 14 : 9;
  g.strokeStyle = ((gs.limiter || overrev > 0) && flash) ? '#ff8070' : 'rgba(255, 59, 47, 0.85)';
  g.beginPath();
  g.arc(cx, cy, bandR, rpmA(red), T0 + TSWEEP);
  g.stroke();

  g.lineWidth = cockpit ? 6 : 3;
  g.strokeStyle = 'rgba(255, 180, 60, 0.85)';
  g.beginPath();
  g.arc(cx, cy, R - (cockpit ? 15 : 10), T0, rpmA(Math.min(gs.rpm, max)));
  g.stroke();

  g.textAlign = 'center';
  g.textBaseline = 'middle';
  if (cockpit) {
    for (let rpm = 0; rpm <= max; rpm += 1000) {
      const a = rpmA(rpm);
      const isRed = rpm >= red;
      g.strokeStyle = isRed ? RED : INK;
      g.lineWidth = 4;
      g.beginPath();
      g.moveTo(cx + Math.cos(a) * (R - 6), cy + Math.sin(a) * (R - 6));
      g.lineTo(cx + Math.cos(a) * (R - 22), cy + Math.sin(a) * (R - 22));
      g.stroke();
      g.fillStyle = isRed ? RED : INK;
      g.font = `24px ${FONT}`;
      heavyText(g, String(rpm / 1000), cx + Math.cos(a) * (R - 38), cy + Math.sin(a) * (R - 38), 24, 34);
    }
  } else {
    for (let rpm = 0; rpm <= max; rpm += 250) {
      const a = rpmA(rpm);
      const major = rpm % 1000 === 0;
      const half = rpm % 500 === 0;
      const len = major ? 15 : half ? 9 : 5;
      g.strokeStyle = rpm >= red ? RED : INK;
      g.lineWidth = major ? 3 : half ? 2 : 1;
      g.beginPath();
      g.moveTo(cx + Math.cos(a) * (R - 6), cy + Math.sin(a) * (R - 6));
      g.lineTo(cx + Math.cos(a) * (R - 6 - len), cy + Math.sin(a) * (R - 6 - len));
      g.stroke();
      if (major) {
        g.fillStyle = rpm >= red ? RED : INK;
        g.font = `14px ${FONT}`;
        g.fillText(String(rpm / 1000), cx + Math.cos(a) * (R - 32), cy + Math.sin(a) * (R - 32));
      }
    }
    g.fillStyle = DIM;
    g.font = `7px ${FONT}`;
    if (!(/** @type {any} */ (g).coarse)) g.fillText('x1000 r/min', cx, cy - R * 0.13);
  }

  const leds = 5;
  const from = spec.engine.shiftUp * 0.8;
  const ledSpacing = cockpit ? 16 : 13;
  const ledRadius = cockpit ? 6 : 4;
  for (let i = 0; i < leds; i++) {
    const on = gs.engineOn && (gs.shift ? flash : gs.rpm > from + ((spec.engine.shiftUp - from) * i) / leds);
    const color = i < 2 ? '#3dff6a' : i < 4 ? AMBER : RED;
    const lx = cx + (i - (leds - 1) / 2) * ledSpacing;
    const ly = cy - R * (cockpit ? 0.42 : 0.52);
    g.fillStyle = on ? (gs.shift ? RED : color) : 'rgba(255, 255, 255, 0.08)';
    g.shadowColor = g.fillStyle;
    g.shadowBlur = on ? (cockpit ? 10 : 8) : 0;
    g.beginPath();
    g.arc(lx, ly, ledRadius, 0, Math.PI * 2);
    g.fill();
  }
  g.shadowBlur = 0;

  if (!cockpit) paintLamps(g, warningLamps(gs, t));
  else if (damage >= MAJOR) {
    g.fillStyle = flash ? RED : 'rgba(255, 59, 47, 0.2)';
    g.font = `24px ${FONT}`;
    heavyText(g, 'CHECK ENGINE', cx, cy - R * 0.18, 24, R * 1.35);
  } else if (overrev > 0) {
    g.fillStyle = flash ? RED : 'rgba(255, 59, 47, 0.2)';
    g.font = `24px ${FONT}`;
    heavyText(g, 'OVERREV', cx, cy - R * 0.18, 24, R * 1.25);
  } else if (damage > 0.3) {
    g.fillStyle = AMBER;
    g.font = `24px ${FONT}`;
    heavyText(g, 'DMG', cx, cy - R * 0.18, 24, R * 1.1);
  }

  const kmh = String(Math.round(gs.kmh));
  if (cockpit) {
    g.fillStyle = INK;
    g.font = `50px ${FONT}`;
    heavyText(g, kmh, cx - 18, cy + R * 0.58, 50, R * 1.1);
    g.fillStyle = DIM;
    g.font = `22px ${FONT}`;
    heavyText(g, 'KM/H', cx - 18, cy + R * 0.84, 22, R * 0.9);

    const gx = cx + R * 0.16;
    const gy = cy + R * 0.16;
    const gw = 40;
    const gh = 44;
    g.strokeStyle = 'rgba(255, 180, 60, 0.7)';
    g.lineWidth = 3;
    g.strokeRect(gx, gy, gw, gh);
    g.fillStyle = gs.gear === 'R' ? RED : AMBER;
    g.font = `34px ${FONT}`;
    heavyText(g, gs.gear, gx + gw / 2, gy + gh / 2 + 1, 34, gw - 6);
  } else {
    g.fillStyle = INK;
    g.font = `30px ${FONT}`;
    g.fillText(kmh, cx, cy + R * 0.62, R * 1.15);
    g.fillStyle = DIM;
    g.font = `${/** @type {any} */ (g).coarse ? 10 : 8}px ${FONT}`;
    g.fillText('KM/H', cx, cy + R * 0.87, R * 0.8);

    g.strokeStyle = 'rgba(255, 180, 60, 0.6)';
    g.lineWidth = 1.5;
    g.strokeRect(cx + R * 0.18, cy + R * 0.02, 30, 32);
    g.fillStyle = gs.gear === 'R' ? RED : AMBER;
    g.font = `22px ${FONT}`;
    g.fillText(gs.gear, cx + R * 0.18 + 15, cy + R * 0.02 + 17, 26);
  }

  const a = rpmA(gs.rpm);
  g.strokeStyle = '#fff4e0';
  g.shadowColor = AMBER;
  g.shadowBlur = cockpit ? 12 : 10;
  g.lineWidth = cockpit ? 7 : 3.5;
  g.beginPath();
  g.moveTo(cx - Math.cos(a) * (cockpit ? 16 : 14), cy - Math.sin(a) * (cockpit ? 16 : 14));
  g.lineTo(cx + Math.cos(a) * (R - (cockpit ? 10 : 12)), cy + Math.sin(a) * (R - (cockpit ? 10 : 12)));
  g.stroke();
  g.shadowBlur = 0;

  g.fillStyle = '#20242c';
  g.beginPath();
  g.arc(cx, cy, cockpit ? 10 : 8, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = AMBER;
  g.lineWidth = cockpit ? 2.5 : 1.5;
  g.stroke();

  if (cockpit && !gs.engineOn) {
    g.fillStyle = flash ? RED : 'rgba(255, 59, 47, 0.4)';
    g.font = `24px ${FONT}`;
    heavyText(g, 'ENGINE OFF', cx, cy - R * 0.65, 24, R * 1.25);
  }

  g.restore();
}

export class Cluster {
  /** @param {HTMLElement} parent @param {CarSpec} spec */
  constructor(parent, spec) {
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'gauges';
    this.slot = parent;
    parent.appendChild(this.canvas);
    this.g = /** @type {CanvasRenderingContext2D} */ (this.canvas.getContext('2d'));
    this.version = -1;
    this.fit();
    this.setSpec(spec);
    this.t = 0;
  }

  /** Gives the canvas as many pixels as it has room for on the screen, or as many squares (pixel-hud.js). */
  fit() {
    const px = hudPixels();
    if (px.version === this.version) return;
    this.version = px.version;
    const wide = hudBacking(this.canvas.clientWidth || W, Math.min(2, window.devicePixelRatio || 1) * Math.max(1, W / (this.canvas.clientWidth || W)));
    this.canvas.width = wide;
    this.canvas.height = Math.round((wide * H) / W);
    this.scale = wide / W;
    this.coarse = px.on;
  }

  /** @param {CarSpec} spec */
  setSpec(spec) {
    this.spec = spec;
    this.maxRpm = maxRpmOf(spec);
  }

  /** Hides the dials but keeps their place, in which the damage readout stands (`hud-status`). @param {boolean} on */
  show(on) {
    this.slot.classList?.toggle('no-dials', !on);
  }

  /** @param {Gauges} gs @param {number} dt */
  draw(gs, dt) {
    this.t += dt;
    this.fit();
    this.g.setTransform(this.scale, 0, 0, this.scale, 0, 0);
    /** @type {any} */ (this.g).coarse = this.coarse;
    drawCluster(this.g, gs, this.spec, this.t, W, H, false);
    paintNitrous(this.g, gs, this.t);
  }
}
