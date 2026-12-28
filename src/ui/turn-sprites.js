/**
 * Canvas-painted sprite atlas for GPS rally-style turn arrows (`TURN_KINDS`).
 * Painted once on a 5x2 grid with extruded bevel walls, top-lit metallic gradients,
 * dark crisp contours, upper specular rims and a soft grounded shadow.
 */

import { TURN_KINDS } from './turn-notes.js';

export const TURN_COLS = 5;
export const TURN_ROWS = 2;
export const TURN_CELL = 128;

/** @type {string | null} */
let cachedUrl = null;

/**
 * CSS `background-position` percentages for a turn arrow kind on the 5x2 atlas.
 * @param {import('./turn-notes.js').TurnKind} kind
 * @returns {string}
 */
export function turnSpritePos(kind) {
  const i = Math.max(0, TURN_KINDS.indexOf(kind));
  const x = ((i % TURN_COLS) / (TURN_COLS - 1)) * 100;
  const y = (Math.floor(i / TURN_COLS) / (TURN_ROWS - 1)) * 100;
  return `${x}% ${y}%`;
}

/**
 * Draws a thick ribbon-arrow silhouette along a polyline with a pointed triangular head.
 * @param {CanvasRenderingContext2D} g
 * @param {[number, number][]} pts
 * @param {number} hw half width of shaft
 * @param {number} headLen length of triangular head
 * @param {number} headW half width of head wings
 */
function traceArrowPath(g, pts, hw, headLen, headW) {
  const n = pts.length;
  const last = pts[n - 1];
  const prev = pts[n - 2];
  const dx = last[0] - prev[0];
  const dy = last[1] - prev[1];
  const dl = Math.hypot(dx, dy) || 1;
  const fx = dx / dl;
  const fy = dy / dl;
  const nx = -fy;
  const ny = fx;

  const neckX = last[0] - fx * headLen;
  const neckY = last[1] - fy * headLen;
  const body = [...pts.slice(0, n - 1), [neckX, neckY]];

  /** @type {[number, number][]} */
  const left = [];
  /** @type {[number, number][]} */
  const right = [];
  for (let i = 0; i < body.length; i++) {
    let tx;
    let ty;
    if (i === 0) {
      tx = body[1][0] - body[0][0];
      ty = body[1][1] - body[0][1];
    } else if (i === body.length - 1) {
      tx = fx;
      ty = fy;
    } else {
      const a0 = body[i][0] - body[i - 1][0];
      const a1 = body[i][1] - body[i - 1][1];
      const al = Math.hypot(a0, a1) || 1;
      const b0 = body[i + 1][0] - body[i][0];
      const b1 = body[i + 1][1] - body[i][1];
      const bl = Math.hypot(b0, b1) || 1;
      tx = a0 / al + b0 / bl;
      ty = a1 / al + b1 / bl;
    }
    const tl = Math.hypot(tx, ty) || 1;
    tx /= tl;
    ty /= tl;
    const lx = -ty;
    const ly = tx;
    let miter = 1;
    if (i > 0 && i < body.length - 1) {
      const a0 = body[i][0] - body[i - 1][0];
      const a1 = body[i][1] - body[i - 1][1];
      const al = Math.hypot(a0, a1) || 1;
      const denom = Math.max(0.58, (-a1 / al) * lx + (a0 / al) * ly);
      miter = Math.min(1.55, 1 / denom);
    }
    left.push([body[i][0] + lx * hw * miter, body[i][1] + ly * hw * miter]);
    right.push([body[i][0] - lx * hw * miter, body[i][1] - ly * hw * miter]);
  }

  g.beginPath();
  g.moveTo(left[0][0], left[0][1]);
  for (let i = 1; i < left.length; i++) g.lineTo(left[i][0], left[i][1]);
  g.lineTo(neckX + nx * headW, neckY + ny * headW);
  g.lineTo(last[0], last[1]);
  g.lineTo(neckX - nx * headW, neckY - ny * headW);
  for (let i = right.length - 1; i >= 0; i--) g.lineTo(right[i][0], right[i][1]);
  g.closePath();
}

/**
 * Renders one beveled, top-lit, rimmed shape via a callback `trace(g)`.
 * @param {CanvasRenderingContext2D} g
 * @param {(g: CanvasRenderingContext2D) => void} trace
 * @param {{ top: string, mid: string, bot: string, wall: string, wallDark: string, rim: string, spec: string, edge: string }} pal
 * @param {number} depth
 */
function paintBevel(g, trace, pal, depth = 7) {
  g.lineJoin = 'round';
  g.lineCap = 'round';

  g.save();
  g.translate(3, depth + 4);
  trace(g);
  g.fillStyle = 'rgba(0, 4, 12, 0.56)';
  g.fill();
  g.restore();

  for (let d = depth; d >= 1; d--) {
    g.save();
    g.translate(0, d);
    trace(g);
    g.strokeStyle = pal.edge;
    g.lineWidth = 4.5;
    g.stroke();
    g.fillStyle = d > depth * 0.55 ? pal.wallDark : pal.wall;
    g.fill();
    g.restore();
  }

  g.save();
  trace(g);
  g.strokeStyle = pal.edge;
  g.lineWidth = 4.5;
  g.stroke();
  const face = g.createLinearGradient(0, 14, 0, 114);
  face.addColorStop(0, pal.top);
  face.addColorStop(0.46, pal.mid);
  face.addColorStop(1, pal.bot);
  g.fillStyle = face;
  g.fill();

  g.clip();
  g.save();
  g.translate(-1, -2.5);
  trace(g);
  g.strokeStyle = pal.wallDark;
  g.globalAlpha = 0.55;
  g.lineWidth = 5.5;
  g.stroke();
  g.restore();

  g.save();
  g.translate(0, 2.5);
  trace(g);
  g.strokeStyle = pal.rim;
  g.globalAlpha = 0.85;
  g.lineWidth = 4;
  g.stroke();
  g.restore();

  const sheen = g.createLinearGradient(12, 12, 108, 96);
  sheen.addColorStop(0, 'rgba(255, 255, 255, 0.34)');
  sheen.addColorStop(0.38, 'rgba(255, 255, 255, 0.06)');
  sheen.addColorStop(0.5, 'rgba(255, 255, 255, 0.24)');
  sheen.addColorStop(0.62, 'rgba(255, 255, 255, 0)');
  g.fillStyle = sheen;
  g.fillRect(0, 0, TURN_CELL, TURN_CELL);
  g.restore();

  g.save();
  trace(g);
  g.strokeStyle = pal.spec;
  g.lineWidth = 1.4;
  g.stroke();
  g.restore();
}

const CYAN_PAL = {
  top: '#ebfcff',
  mid: '#2ad6ff',
  bot: '#006fb2',
  wall: '#0b4a70',
  wallDark: '#041f33',
  rim: '#ffffff',
  spec: 'rgba(180, 246, 255, 0.8)',
  edge: '#030d16',
};

const AMBER_PAL = {
  top: '#fff4cf',
  mid: '#ffb02a',
  bot: '#a84b00',
  wall: '#6e2e00',
  wallDark: '#2c1000',
  rim: '#fffbe6',
  spec: 'rgba(255, 236, 178, 0.85)',
  edge: '#160800',
};

const STEEL_PAL = {
  top: '#dbe6f0',
  mid: '#7f98b0',
  bot: '#384c60',
  wall: '#1d2b38',
  wallDark: '#0d151e',
  rim: '#eef5fb',
  spec: 'rgba(210, 228, 245, 0.65)',
  edge: '#050a10',
};

/**
 * Draws a subtle recessed dark octagonal bevel plate behind each sprite so it anchors cleanly.
 * @param {CanvasRenderingContext2D} g
 */
function paintPlate(g) {
  const trace = (ctx) => {
    ctx.beginPath();
    ctx.moveTo(24, 10);
    ctx.lineTo(104, 10);
    ctx.lineTo(118, 24);
    ctx.lineTo(118, 104);
    ctx.lineTo(104, 118);
    ctx.lineTo(24, 118);
    ctx.lineTo(10, 104);
    ctx.lineTo(10, 24);
    ctx.closePath();
  };
  g.save();
  trace(g);
  const bg = g.createLinearGradient(0, 10, 0, 118);
  bg.addColorStop(0, 'rgba(18, 30, 46, 0.56)');
  bg.addColorStop(1, 'rgba(4, 9, 16, 0.72)');
  g.fillStyle = bg;
  g.fill();
  g.strokeStyle = 'rgba(0, 215, 255, 0.28)';
  g.lineWidth = 2;
  g.stroke();
  g.beginPath();
  g.moveTo(24, 12);
  g.lineTo(104, 12);
  g.strokeStyle = 'rgba(220, 248, 255, 0.36)';
  g.lineWidth = 1.5;
  g.stroke();
  g.restore();
}

/**
 * @param {CanvasRenderingContext2D} g
 * @param {import('./turn-notes.js').TurnKind} kind
 */
function drawIcon(g, kind) {
  paintPlate(g);
  if (kind === 'ahead') {
    paintBevel(g, (c) => traceArrowPath(c, [[64, 104], [64, 22]], 13, 34, 30), CYAN_PAL);
  } else if (kind === 'bear-left') {
    paintBevel(g, (c) => traceArrowPath(c, [[80, 104], [80, 68], [38, 26]], 12.5, 32, 28), CYAN_PAL);
  } else if (kind === 'bear-right') {
    paintBevel(g, (c) => traceArrowPath(c, [[48, 104], [48, 68], [90, 26]], 12.5, 32, 28), CYAN_PAL);
  } else if (kind === 'left') {
    paintBevel(g, (c) => traceArrowPath(c, [[84, 104], [84, 48], [22, 48]], 12.5, 32, 28), CYAN_PAL);
  } else if (kind === 'right') {
    paintBevel(g, (c) => traceArrowPath(c, [[44, 104], [44, 48], [106, 48]], 12.5, 32, 28), CYAN_PAL);
  } else if (kind === 'sharp-left') {
    paintBevel(g, (c) => traceArrowPath(c, [[86, 104], [86, 36], [28, 86]], 11.5, 30, 26), CYAN_PAL);
  } else if (kind === 'sharp-right') {
    paintBevel(g, (c) => traceArrowPath(c, [[42, 104], [42, 36], [100, 86]], 11.5, 30, 26), CYAN_PAL);
  } else if (kind === 'uturn') {
    /** @type {[number, number][]} */
    const pts = [[82, 104], [82, 46]];
    for (let i = 1; i <= 7; i++) {
      const a = (i / 8) * Math.PI;
      pts.push([60 + Math.cos(a) * 22, 46 - Math.sin(a) * 22]);
    }
    pts.push([38, 46], [38, 102]);
    paintBevel(g, (c) => traceArrowPath(c, pts, 11, 28, 25), AMBER_PAL);
  } else if (kind === 'ramp') {
    paintBevel(g, (c) => traceArrowPath(c, [[44, 104], [44, 24]], 9.5, 22, 19), STEEL_PAL, 5);
    paintBevel(g, (c) => traceArrowPath(c, [[44, 84], [44, 62], [94, 30]], 10, 26, 23), CYAN_PAL, 7);
  } else if (kind === 'goal') {
    paintBevel(g, (c) => {
      c.beginPath();
      c.moveTo(32, 106);
      c.lineTo(42, 106);
      c.lineTo(42, 22);
      c.lineTo(32, 22);
      c.closePath();
    }, STEEL_PAL, 6);
    paintBevel(g, (c) => {
      c.beginPath();
      c.moveTo(42, 24);
      c.lineTo(100, 24);
      c.lineTo(90, 44);
      c.lineTo(100, 64);
      c.lineTo(42, 64);
      c.closePath();
    }, CYAN_PAL, 7);
    g.save();
    g.beginPath();
    g.moveTo(44, 26);
    g.lineTo(97, 26);
    g.lineTo(88, 44);
    g.lineTo(97, 62);
    g.lineTo(44, 62);
    g.closePath();
    g.clip();
    const cell = 12;
    for (let r = 0; r < 4; r++) {
      for (let col = 0; col < 5; col++) {
        g.fillStyle = (r + col) % 2 === 0 ? 'rgba(240, 252, 255, 0.92)' : 'rgba(6, 24, 38, 0.85)';
        g.fillRect(42 + col * cell, 22 + r * cell, cell, cell);
      }
    }
    const gloss = g.createLinearGradient(0, 24, 0, 64);
    gloss.addColorStop(0, 'rgba(255, 255, 255, 0.35)');
    gloss.addColorStop(0.5, 'rgba(0, 210, 255, 0.12)');
    gloss.addColorStop(1, 'rgba(0, 28, 48, 0.35)');
    g.fillStyle = gloss;
    g.fillRect(42, 24, 60, 40);
    g.restore();
    paintBevel(g, (c) => {
      c.beginPath();
      c.arc(37, 22, 6.5, 0, Math.PI * 2);
      c.closePath();
    }, AMBER_PAL, 4);
  }
}

/**
 * Paints all `TURN_KINDS` sprites once onto `canvas` (`TURN_COLS * TURN_CELL` x `TURN_ROWS * TURN_CELL`).
 * @param {HTMLCanvasElement} canvas
 */
export function drawTurnAtlas(canvas) {
  canvas.width = TURN_COLS * TURN_CELL;
  canvas.height = TURN_ROWS * TURN_CELL;
  const g = /** @type {CanvasRenderingContext2D | null} */ (canvas.getContext('2d'));
  if (!g) return canvas;
  g.clearRect(0, 0, canvas.width, canvas.height);
  for (let i = 0; i < TURN_KINDS.length; i++) {
    const col = i % TURN_COLS;
    const row = Math.floor(i / TURN_COLS);
    g.save();
    g.translate(col * TURN_CELL, row * TURN_CELL);
    drawIcon(g, TURN_KINDS[i]);
    g.restore();
  }
  return canvas;
}

/**
 * Returns a cached data URL for the turn arrow atlas, creating and painting it once on first call.
 * Returns empty string in environments without DOM canvas support.
 * @returns {string}
 */
export function turnAtlasUrl() {
  if (cachedUrl !== null) return cachedUrl;
  if (typeof document === 'undefined') return '';
  const c = document.createElement('canvas');
  drawTurnAtlas(c);
  cachedUrl = typeof c.toDataURL === 'function' ? c.toDataURL('image/png') : '';
  return cachedUrl;
}
