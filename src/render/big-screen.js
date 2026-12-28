/** The drawn pictures of the big screen in HANBIT, on a canvas of `SCREEN_W` by `SCREEN_H` (its lamps are as coarse as that). */

import { heavyText, FONT, signFont } from './fonts.js';
import { HANBIT_FLOOR_SIGNS, HANBIT_NAME, HANBIT_SCREEN_WORDS } from '../world/kuroshio/hanbit-signs.js';

export const SCREEN_W = 224;
export const SCREEN_H = 128;
/** Seconds a picture stays, and how long the next one takes to push it away. */
export const SHOW = { stay: 7, wipe: 0.45 };

/** @typedef {CanvasRenderingContext2D} G */

/** @param {G} g @param {string} text @param {number} x @param {number} y @param {number} px @param {string} color @param {CanvasTextAlign} [align] @param {number} [most] */
function word(g, text, x, y, px, color, align = 'center', most) {
  g.font = signFont(text, px);
  g.textAlign = align;
  g.textBaseline = 'middle';
  g.fillStyle = 'rgba(0,0,0,0.55)';
  g.fillText(text, x + 2, y + 2, most);
  g.fillStyle = color;
  g.fillText(text, x, y, most);
}

/** @param {G} g @param {string} text @param {number} x @param {number} y @param {number} px @param {string} color @param {CanvasTextAlign} [align] */
function latin(g, text, x, y, px, color, align = 'center') {
  g.font = `${px}px ${FONT.display}`;
  g.textAlign = align;
  g.textBaseline = 'middle';
  g.fillStyle = color;
  heavyText(g, text, x, y, px);
}

/** @param {G} g @param {string} top @param {string} low */
function backdrop(g, top, low) {
  const fill = g.createLinearGradient(0, 0, 0, SCREEN_H);
  fill.addColorStop(0, top);
  fill.addColorStop(1, low);
  g.fillStyle = fill;
  g.fillRect(0, 0, SCREEN_W, SCREEN_H);
}

/** The street's name over rays that turn. @param {G} g @param {number} t */
function name(g, t) {
  backdrop(g, '#2a0a52', '#c0206e');
  g.save();
  g.translate(SCREEN_W / 2, SCREEN_H * 0.78);
  g.rotate(t * 0.12);
  for (let k = 0; k < 14; k++) {
    g.fillStyle = k % 2 ? 'rgba(255,120,190,0.42)' : 'rgba(80,220,255,0.30)';
    g.beginPath();
    g.moveTo(0, 0);
    g.arc(0, 0, 190, (k / 14) * Math.PI * 2, ((k + 0.5) / 14) * Math.PI * 2);
    g.fill();
  }
  g.restore();
  word(g, HANBIT_NAME, SCREEN_W / 2, 56 + Math.sin(t * 2) * 2, 50, '#fff6d8');
  latin(g, 'HANBIT', SCREEN_W / 2, 99, 17, '#7cf4ff');
}

/** A cup of coffee that steams. @param {G} g @param {number} t */
function coffee(g, t) {
  backdrop(g, '#f0b468', '#8a3c1c');
  g.fillStyle = '#5c2410';
  g.beginPath();
  g.ellipse(60, 114, 52, 11, 0, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#fbf3e2';
  g.beginPath();
  g.moveTo(26, 58);
  g.quadraticCurveTo(30, 108, 48, 110);
  g.lineTo(72, 110);
  g.quadraticCurveTo(90, 108, 94, 58);
  g.fill();
  g.strokeStyle = '#fbf3e2';
  g.lineWidth = 7;
  g.beginPath();
  g.arc(95, 76, 13, -1.3, 1.6);
  g.stroke();
  g.fillStyle = '#3a1608';
  g.beginPath();
  g.ellipse(60, 58, 34, 8, 0, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#c87a3a';
  g.beginPath();
  g.ellipse(60, 58, 17, 4, t * 0.4, 0, Math.PI * 2);
  g.fill();
  g.lineWidth = 4;
  for (let k = 0; k < 3; k++) {
    g.strokeStyle = `rgba(255,250,235,${0.75 - k * 0.12})`;
    g.beginPath();
    for (let i = 0; i <= 8; i++) {
      const y = 46 - i * 5;
      const x = 46 + k * 14 + Math.sin(i * 0.8 - t * 3 + k) * (1.5 + i * 0.6);
      if (i) g.lineTo(x, y);
      else g.moveTo(x, y);
    }
    g.stroke();
  }
  word(g, HANBIT_FLOOR_SIGNS[3], 160, 50, 23, '#fff6e0', 'center', 112);
  latin(g, '24 H', 160, 86, 22, '#ffe07a');
}

/** A car drives into the sunset: the crew's call. @param {G} g @param {number} t */
function run(g, t) {
  backdrop(g, '#1c0b4a', '#ff5a5a');
  g.fillStyle = '#ffd35c';
  g.beginPath();
  g.arc(112, 66, 30, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#ff5a5a';
  for (let k = 0; k < 4; k++) g.fillRect(80, 58 + k * 8, 64, 1.5 + k);
  g.fillStyle = '#160a30';
  g.fillRect(0, 74, SCREEN_W, SCREEN_H);
  for (let k = 0; k < 13; k++) {
    const h = 10 + ((k * 37) % 23);
    g.fillRect(k * 18 - 3, 75 - h, 15, h);
  }
  g.strokeStyle = '#ff4fc3';
  g.lineWidth = 1.5;
  g.beginPath();
  for (let k = -8; k <= 8; k++) {
    g.moveTo(112 + k * 7, 75);
    g.lineTo(112 + k * 58, SCREEN_H);
  }
  for (let k = 0; k < 7; k++) {
    const y = 75 + 53 * ((k + ((t * 1.6) % 1)) / 7) ** 2;
    g.moveTo(0, y);
    g.lineTo(SCREEN_W, y);
  }
  g.stroke();
  const [x, y] = [112 + Math.sin(t * 1.3) * 9, 101];
  g.fillStyle = '#0c0a14';
  g.fillRect(x - 27, y + 6, 11, 13);
  g.fillRect(x + 16, y + 6, 11, 13);
  g.fillStyle = '#d6203a';
  g.beginPath();
  g.moveTo(x - 30, y + 12);
  g.lineTo(x - 31, y - 3);
  g.lineTo(x - 24, y - 8);
  g.lineTo(x - 17, y - 21);
  g.lineTo(x + 17, y - 21);
  g.lineTo(x + 24, y - 8);
  g.lineTo(x + 31, y - 3);
  g.lineTo(x + 30, y + 12);
  g.fill();
  g.fillStyle = '#1a2440';
  g.beginPath();
  g.moveTo(x - 20, y - 8);
  g.lineTo(x - 14, y - 18);
  g.lineTo(x + 14, y - 18);
  g.lineTo(x + 20, y - 8);
  g.fill();
  g.fillStyle = '#ffe9e0';
  for (const s of [-1, 1]) for (const d of [15, 24]) {
    g.beginPath();
    g.arc(x + s * d, y + 1, 3.6, 0, Math.PI * 2);
    g.fill();
  }
  word(g, HANBIT_SCREEN_WORDS.race, 112, 20, 25, '#fff2c0');
}

/** A bowl of soup with rice. @param {G} g @param {number} t */
function bowl(g, t) {
  backdrop(g, '#8c1414', '#e0641c');
  g.fillStyle = '#231814';
  g.beginPath();
  g.moveTo(112, 72);
  g.quadraticCurveTo(118, 120, 146, 122);
  g.lineTo(178, 122);
  g.quadraticCurveTo(206, 120, 212, 72);
  g.fill();
  g.fillStyle = '#e8d8b0';
  g.beginPath();
  g.ellipse(162, 72, 50, 15, 0, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#c8481c';
  g.beginPath();
  g.ellipse(162, 73, 43, 11, 0, 0, Math.PI * 2);
  g.fill();
  const bits = ['#fff4d2', '#4c9a3a', '#fff4d2', '#f0b83c', '#4c9a3a', '#f4e6c0', '#d8322a'];
  bits.forEach((c, k) => {
    g.fillStyle = c;
    g.beginPath();
    g.ellipse(134 + k * 9.4, 73 + Math.sin(t * 1.7 + k * 2) * 4, 5, 3, k, 0, Math.PI * 2);
    g.fill();
  });
  g.strokeStyle = '#d8b27a';
  g.lineWidth = 3.5;
  g.beginPath();
  g.moveTo(176, 66);
  g.lineTo(214, 20 + Math.sin(t * 2) * 3);
  g.moveTo(183, 68);
  g.lineTo(222, 26 + Math.sin(t * 2) * 3);
  g.stroke();
  word(g, HANBIT_FLOOR_SIGNS[6], 58, 50, 26, '#fff0b4', 'center', 104);
  latin(g, '¥ 700', 58, 86, 19, '#ffffff');
}

/** The bars of a song. @param {G} g @param {number} t */
function song(g, t) {
  backdrop(g, '#04243c', '#0a6a7c');
  for (let k = 0; k < 16; k++) {
    const h = 12 + 62 * Math.abs(Math.sin(t * (2.1 + (k % 5) * 0.37) + k * 1.7)) * (0.55 + 0.45 * Math.sin(k * 0.6 + t));
    const lit = Math.max(2, Math.round(h / 6));
    for (let i = 0; i < lit; i++) {
      g.fillStyle = i > 8 ? '#ff4fa8' : i > 5 ? '#ffe45c' : '#4df0d8';
      g.fillRect(10 + k * 13, 120 - i * 6, 10, 4);
    }
  }
  word(g, HANBIT_FLOOR_SIGNS[0], SCREEN_W / 2, 30, 31, '#ffffff');
}

/** What it shows on a quiet night, in this order. */
export const PICTURES = [name, run, coffee, song, bowl];

/** @param {G} g @param {number} t seconds */
export function paintIdle(g, t) {
  const n = Math.floor(t / SHOW.stay);
  const into = t - n * SHOW.stay;
  const last = PICTURES[(n + PICTURES.length - 1) % PICTURES.length];
  const k = Math.min(1, into / SHOW.wipe);
  if (k < 1 && n > 0) last(g, t);
  g.save();
  g.translate(SCREEN_W * (n > 0 ? 1 - k * k * (3 - 2 * k) : 0), 0);
  g.beginPath();
  g.rect(0, 0, SCREEN_W, SCREEN_H);
  g.clip();
  PICTURES[n % PICTURES.length](g, t);
  g.restore();
}

/** What lies over the picture of the wanted car: the middle stays clear. @param {G} g @param {number} t @param {{ name: string, heat: number, bounty: number }} wanted */
export function paintChase(g, t, { name: car, heat, bounty }) {
  g.clearRect(0, 0, SCREEN_W, SCREEN_H);
  const blink = Math.floor(t * 2.5) % 2 === 0;
  g.fillStyle = blink ? '#e01828' : '#1c50e0';
  g.fillRect(0, 0, SCREEN_W, 23);
  word(g, HANBIT_SCREEN_WORDS.chase, 8, 12, 17, '#ffffff', 'left');
  word(g, HANBIT_SCREEN_WORDS.live, SCREEN_W - 8, 12, 14, blink ? '#ffffff' : '#ffd84a', 'right');
  g.fillStyle = 'rgba(8,8,14,0.86)';
  g.fillRect(0, 94, SCREEN_W, 34);
  g.fillStyle = '#ffce3a';
  g.fillRect(0, 93, SCREEN_W, 2);
  latin(g, car, 7, 103, 9, '#ffffff', 'left');
  latin(g, `¥${Math.round(bounty).toLocaleString('en-US')}`, 7, 118, 13, '#ffce3a', 'left');
  latin(g, `HEAT ${heat}`, SCREEN_W - 7, 111, 15, '#ff6a4a', 'right');
}
