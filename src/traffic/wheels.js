/**
 * What a traffic car's baked geometry says about its wheels and lamps, so that the wheels can turn and the glow
 * sits on the lens. Pure: positions are flat triangles, nine numbers each.
 */

/** Two axles are nearer than this only when they are one. */
const AXLE_GAP = 0.45;

/**
 * The hub each wheel vertex turns around: x, y, z of the wheel's middle, and 1 on a wheel that steers or 2 on one that
 * does not; all 0 on the rest of the car. The front axle steers, on a long vehicle too.
 * @param {ArrayLike<number>} pos @param {(i: number) => boolean} isWheel by vertex
 * @returns {Float32Array} four numbers a vertex
 */
export function wheelHubs(pos, isWheel) {
  const n = pos.length / 3;
  const out = new Float32Array(n * 4);
  for (const side of [1, -1]) {
    /** @type {number[]} */
    const own = [];
    for (let i = 0; i < n; i++) if (isWheel(i) && Math.sign(pos[i * 3] || 1) === side) own.push(i);
    own.sort((a, b) => pos[b * 3 + 2] - pos[a * 3 + 2]);
    let first = true;
    for (let a = 0; a < own.length; ) {
      // Along the car from the front: a wheel ends a diameter behind where it begins.
      const z0 = pos[own[a] * 3 + 2];
      let top = 0;
      for (let k = a; k < own.length && z0 - pos[own[k] * 3 + 2] < AXLE_GAP; k++) top = Math.max(top, pos[own[k] * 3 + 1]);
      let b = a;
      while (b < own.length && z0 - pos[own[b] * 3 + 2] <= Math.max(AXLE_GAP, top * 1.12)) b++;
      const lo = [Infinity, Infinity, Infinity];
      const hi = [-Infinity, -Infinity, -Infinity];
      for (let k = a; k < b; k++) {
        for (let c = 0; c < 3; c++) {
          lo[c] = Math.min(lo[c], pos[own[k] * 3 + c]);
          hi[c] = Math.max(hi[c], pos[own[k] * 3 + c]);
        }
      }
      for (let k = a; k < b; k++) out.set([(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2, first && (lo[2] + hi[2]) / 2 > 0 ? 1 : 2], own[k] * 4);
      first = false;
      a = b;
    }
  }
  return out;
}

/**
 * The middle of what one sees of a pair of lamps from straight behind (or ahead), the car's left (+x) first: each
 * triangle counts by the size it shows, so the part of a lens that runs round the corner does not pull it inward.
 * @param {ArrayLike<number>} pos @param {(i: number) => boolean} isLens by a triangle's first vertex
 * @returns {([number, number, number] | null)[]}
 */
export function lensSpots(pos, isLens) {
  const acc = [[0, 0, 0, 0], [0, 0, 0, 0]];
  for (let i = 0; i + 2 < pos.length / 3; i += 3) {
    if (!isLens(i)) continue;
    const p = i * 3;
    const shown = Math.abs((pos[p + 3] - pos[p]) * (pos[p + 7] - pos[p + 1]) - (pos[p + 6] - pos[p]) * (pos[p + 4] - pos[p + 1])) + 1e-7;
    const x = (pos[p] + pos[p + 3] + pos[p + 6]) / 3;
    const a = acc[x > 0 ? 0 : 1];
    a[0] += x * shown;
    a[1] += ((pos[p + 1] + pos[p + 4] + pos[p + 7]) / 3) * shown;
    a[2] += ((pos[p + 2] + pos[p + 5] + pos[p + 8]) / 3) * shown;
    a[3] += shown;
  }
  return acc.map((a) => (a[3] ? [a[0] / a[3], a[1] / a[3], a[2] / a[3]] : null));
}
