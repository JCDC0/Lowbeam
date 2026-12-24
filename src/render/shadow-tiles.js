/**
 * Which part of a rolling shadow map has to be drawn. The map is a ring of tiles laid over the plane across the light: tile (i, j) of the
 * endless plane always lies in slot (i mod SIDE, j mod SIDE), so when the view moves on, only the tiles that come into it are drawn, each over
 * one that has gone out of it, and everything else stays where it is. Pure.
 */

/** Tiles a side, and the side of one in meters. */
export const TILES = { side: 16, size: 32 };

/** @typedef {{ i: number, j: number, w: number, h: number }} TileRect tiles of the plane, from (i, j), that lie side by side in the ring too */

const NONE = -2147483648;
const slot = (/** @type {number} */ i) => ((i % TILES.side) + TILES.side) % TILES.side;

export class TileRing {
  constructor() {
    this.held = new Int32Array(TILES.side * TILES.side * 2).fill(NONE);
    /** The tile in the corner of what is in view. */
    this.i0 = 0;
    this.j0 = 0;
  }

  /** Forgets everything drawn. */
  clear() {
    this.held.fill(NONE);
  }

  /** Moves the view so that the point (a, b) of the plane, in meters, is in its middle. @param {number} a @param {number} b */
  center(a, b) {
    this.i0 = Math.round(a / TILES.size) - TILES.side / 2;
    this.j0 = Math.round(b / TILES.size) - TILES.side / 2;
  }

  /** @param {number} i @param {number} j */
  has(i, j) {
    const k = (slot(j) * TILES.side + slot(i)) * 2;
    return this.held[k] === i && this.held[k + 1] === j;
  }

  /** How many tiles in view are not drawn yet. */
  missing() {
    let n = 0;
    for (let j = 0; j < TILES.side; j++) for (let i = 0; i < TILES.side; i++) if (!this.has(this.i0 + i, this.j0 + j)) n++;
    return n;
  }

  /**
   * The next stretch to draw: the missing tile nearest the middle and those beside it in a row or a column, `most` at the most. It never runs
   * over the ring's edge, so it is one rectangle there. The tiles count as drawn from now on.
   * @param {number} most
   * @returns {TileRect | null}
   */
  next(most) {
    const mid = (TILES.side - 1) / 2;
    let best = Infinity;
    let at = [0, 0];
    for (let j = 0; j < TILES.side; j++) {
      for (let i = 0; i < TILES.side; i++) {
        const d = (i - mid) ** 2 + (j - mid) ** 2;
        if (d < best && !this.has(this.i0 + i, this.j0 + j)) {
          best = d;
          at = [this.i0 + i, this.j0 + j];
        }
      }
    }
    if (best === Infinity) return null;
    const run = (/** @type {number} */ di, /** @type {number} */ dj) => {
      let [i, j] = at;
      const free = (/** @type {number} */ x, /** @type {number} */ y) => x >= this.i0 && y >= this.j0 && x < this.i0 + TILES.side && y < this.j0 + TILES.side && !this.has(x, y);
      let n = 1;
      while (n < most && slot(i * di + j * dj) > 0 && free(i - di, j - dj)) { i -= di; j -= dj; n++; }
      while (n < most && slot((i + di * n) * di + (j + dj * n) * dj) > 0 && free(i + di * n, j + dj * n)) n++;
      return { i, j, w: di ? n : 1, h: dj ? n : 1 };
    };
    const [row, column] = [run(1, 0), run(0, 1)];
    const rect = row.w >= column.h ? row : column;
    this.hold(rect);
    return rect;
  }

  /** @param {TileRect} rect */
  hold({ i, j, w, h }) {
    for (let y = j; y < j + h; y++) {
      for (let x = i; x < i + w; x++) {
        const k = (slot(y) * TILES.side + slot(x)) * 2;
        this.held[k] = x;
        this.held[k + 1] = y;
      }
    }
  }

  /** Where a rectangle lies in the map, as shares of its side: x, y, width, height. @param {TileRect} rect @returns {[number, number, number, number]} */
  place({ i, j, w, h }) {
    return [slot(i) / TILES.side, slot(j) / TILES.side, w / TILES.side, h / TILES.side];
  }

  /** The whole view as rectangles that do not run over the ring's edge: up to four. @returns {TileRect[]} */
  whole() {
    const cut = (/** @type {number} */ from) => {
      const first = TILES.side - slot(from);
      return first === TILES.side ? [[from, TILES.side]] : [[from, first], [from + first, TILES.side - first]];
    };
    return cut(this.j0).flatMap(([j, h]) => cut(this.i0).map(([i, w]) => ({ i, j, w, h })));
  }
}
