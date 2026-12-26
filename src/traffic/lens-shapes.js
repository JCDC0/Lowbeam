/**
 * The shapes of a car's tail lamps as seen from straight behind: a bar, a block, one or two rounds a side, a strip from end to
 * end. The light trails are drawn in them (`render/light-trails.js`). Pure: positions are flat triangles, nine numbers each.
 */

/** @typedef {{ x: number, y: number, z: number, hw: number, hh: number, round: boolean }} LampShape the middle, the half width and height, and whether it is a disc */

/** Lenses nearer to each other than this are one lamp behind a bezel, meters. */
const GAP = 0.03;
/** A lens that shows less than this share of the largest is a reflector and no lamp. */
const SMALL = 0.2;

/**
 * @param {ArrayLike<number>} pos @param {(i: number) => boolean} isLens by a triangle's first vertex
 * @returns {LampShape[]} from the car's left (+x) to its right
 */
export function lensShapes(pos, isLens) {
  /** @type {{ x0: number, x1: number, y0: number, y1: number, area: number, z: number }[]} */
  const parts = [];
  for (let i = 0; i + 2 < pos.length / 3; i += 3) {
    if (!isLens(i)) continue;
    const p = i * 3;
    // Twice the size it shows from behind, positive when it faces that way: what runs round the corner hardly counts.
    const shown = (pos[p + 6] - pos[p]) * (pos[p + 4] - pos[p + 1]) - (pos[p + 3] - pos[p]) * (pos[p + 7] - pos[p + 1]);
    const long = Math.max(Math.hypot(pos[p + 3] - pos[p], pos[p + 4] - pos[p + 1], pos[p + 5] - pos[p + 2]), Math.hypot(pos[p + 6] - pos[p], pos[p + 7] - pos[p + 1], pos[p + 8] - pos[p + 2]));
    if (Math.abs(shown) < 1e-6 || Math.abs(shown) < long * long * 0.004) continue;
    const xs = [pos[p], pos[p + 3], pos[p + 6]];
    const ys = [pos[p + 1], pos[p + 4], pos[p + 7]];
    let one = { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys), area: Math.abs(shown) / 2, z: ((pos[p + 2] + pos[p + 5] + pos[p + 8]) / 3) * (Math.abs(shown) / 2) };
    // What it touches becomes one with it.
    for (let k = parts.length - 1; k >= 0; k--) {
      const q = parts[k];
      if (q.x0 > one.x1 + GAP || q.x1 < one.x0 - GAP || q.y0 > one.y1 + GAP || q.y1 < one.y0 - GAP) continue;
      one = { x0: Math.min(one.x0, q.x0), x1: Math.max(one.x1, q.x1), y0: Math.min(one.y0, q.y0), y1: Math.max(one.y1, q.y1), area: one.area + q.area, z: one.z + q.z };
      parts.splice(k, 1);
      k = parts.length;
    }
    parts.push(one);
  }
  const most = Math.max(0, ...parts.map((p) => p.area));
  return parts.filter((p) => p.area > most * SMALL).map((p) => {
    const hw = (p.x1 - p.x0) / 2;
    const hh = (p.y1 - p.y0) / 2;
    const full = p.area / (4 * hw * hh);
    return { x: (p.x0 + p.x1) / 2, y: (p.y0 + p.y1) / 2, z: p.z / p.area, hw, hh, round: Math.abs(hw / hh - 1) < 0.25 && full < 0.9 };
  }).sort((a, b) => b.x - a.x);
}

/**
 * The shapes the light trails are drawn in: a strip from end to end leaves a band at each end, since the whole of it would lie over the lane like a carpet.
 * @param {LampShape[]} shapes @returns {LampShape[]}
 */
export function streaks(shapes) {
  return shapes.flatMap((q) => (q.hw > 0.5 ? [1, -1].map((side) => ({ ...q, x: q.x + side * q.hw * 0.75, hw: q.hw * 0.25 })) : [q]));
}
