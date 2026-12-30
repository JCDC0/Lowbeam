/**
 * Renders `DamageNumbers` on one full-screen canvas sized in HUD square pixels (`hudBacking`).
 * Sits inside `#hud` so pause, map and the takedown slow shot hide it and `--move` sways it.
 */

import { FONT, heavyText } from '../render/fonts.js';
import { hudBacking, hudPixels } from './pixel-hud.js';

export class DamageNumbersView {
  /** @param {HTMLElement} parent */
  constructor(parent) {
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'dmg-canvas';
    parent.appendChild(this.canvas);
    this.ctx = /** @type {CanvasRenderingContext2D | null} */ (this.canvas.getContext('2d'));
    this.lastVersion = -1;
    this.lastW = 0;
    this.lastH = 0;
    this.dirty = false;
    this.visible = true;
    /** @type {string[]} */
    this._fonts = ['', '', '', '', ''];
    this._scale = 1;
  }

  /** Resizes the backing store only when the viewport or pixel-HUD setting changes. */
  fit() {
    const w = window.innerWidth || 1280;
    const h = window.innerHeight || 720;
    const v = hudPixels().version;
    if (v === this.lastVersion && w === this.lastW && h === this.lastH) return;
    this.lastVersion = v;
    this.lastW = w;
    this.lastH = h;
    const dpr = window.devicePixelRatio || 1;
    this.canvas.width = hudBacking(w, dpr);
    this.canvas.height = hudBacking(h, dpr);
    this._scale = h / 720;
    const base = [15, 19, 23, 28, 30];
    for (let i = 0; i < base.length; i++) {
      this._fonts[i] = `${Math.round(base[i] * this._scale)}px ${FONT.display}`;
    }
    this.dirty = true;
  }

  /**
   * Draws all visible damage numbers onto the canvas; clears once and skips work when empty or hidden.
   * @param {import('./damage-numbers.js').DamageNumbers} numbers
   * @param {(x: number, y: number, z: number) => { x: number, y: number } | null} project
   * @param {boolean} show
   * @param {boolean} [shot] in the slow shot of a takedown, where only TOTALED is shown
   */
  draw(numbers, project, show, shot = false) {
    const g = this.ctx;
    if (!g) return;
    this.fit();
    const w = this.lastW;
    const h = this.lastH;
    const cw = this.canvas.width;
    const ch = this.canvas.height;
    if (!show || !numbers.activeCount) {
      if (this.dirty) {
        g.setTransform(1, 0, 0, 1, 0, 0);
        g.clearRect(0, 0, cw, ch);
        this.dirty = false;
      }
      return;
    }
    const count = numbers.sample(project);
    if (!count) {
      if (this.dirty) {
        g.setTransform(1, 0, 0, 1, 0, 0);
        g.clearRect(0, 0, cw, ch);
        this.dirty = false;
      }
      return;
    }
    const sx = cw / w;
    const sy = ch / h;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, cw, ch);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const items = numbers.drawn;
    const s = this._scale;
    const coarse = hudPixels().on;
    for (let i = 0; i < count; i++) {
      const it = items[i];
      if (shot && !it.totaled) continue;
      const px = Math.round(it.size * s);
      // Snap screen position to backing pixels so glyphs sit cleanly on the square grid.
      const x = Math.round(it.x * sx) / sx;
      // The banners stand in the middle, 21 to 33 % down: a TOTALED there goes under them.
      const low = it.totaled && Math.abs(it.x - w / 2) < w * 0.3 && it.y > h * 0.12 ? Math.max(it.y, h * 0.38) : it.y;
      const y = Math.round(low * sy) / sy;
      g.save();
      g.globalAlpha = it.alpha;
      g.setTransform(sx * it.scale, 0, 0, sy * it.scale, x * sx, y * sy);
      g.font = this._fonts[it.tier] || this._fonts[0];

      if (it.totaled) {
        const hw = Math.round(px * 2.5);
        const by = Math.round(px * 0.62);
        const slant = Math.round(px * 0.16);
        g.fillStyle = '#090b10';
        g.beginPath();
        g.moveTo(-hw - 3 + slant, by - 2);
        g.lineTo(hw + 3 + slant, by - 2);
        g.lineTo(hw + 3 - slant, by + 5);
        g.lineTo(-hw - 3 - slant, by + 5);
        g.closePath();
        g.fill();
        g.fillStyle = it.color;
        g.beginPath();
        g.moveTo(-hw + slant, by);
        g.lineTo(hw * 0.25 + slant, by);
        g.lineTo(hw * 0.25 - slant, by + 3);
        g.lineTo(-hw - slant, by + 3);
        g.closePath();
        g.fill();
        g.fillStyle = it.rim;
        g.beginPath();
        g.moveTo(hw * 0.25 + slant, by);
        g.lineTo(hw + slant, by);
        g.lineTo(hw - slant, by + 3);
        g.lineTo(hw * 0.25 - slant, by + 3);
        g.closePath();
        g.fill();
      }

      g.fillStyle = it.shadow;
      heavyText(g, it.text, 0, Math.max(1.5, px * 0.11), px);
      g.strokeStyle = '#090b10';
      g.lineWidth = Math.max(coarse ? 2 : 3, px * 0.22);
      g.lineJoin = 'round';
      g.strokeText(it.text, 0, 0);
      g.fillStyle = it.rim;
      g.fillText(it.text, 0, -Math.max(0.75, px * 0.045));
      g.fillStyle = it.color;
      heavyText(g, it.text, 0, 0, px);
      g.restore();
    }
    this.dirty = true;
  }

  /** Removes the overlay canvas. */
  dispose() {
    this.canvas.remove();
  }
}
