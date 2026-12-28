// The ocean line's western islands: what stands where. Pure, like isles.js, which it plugs into; their meshes are in ../build-isles-west.js.
import { makeRng } from '../../core/rng.js';
import {
  ISLE_DEFS, addLocalBox, addLocalCircle, addLocalGlow, addLocalLight, baseEntry, buildSeawall, isleToWorld, makeClearChecker, placeYardSign, registerWestPlacer, setBasinShore,
} from './isles.js';

/** @typedef {import('./isles.js').IsleEntry} IsleEntry */
/** @typedef {import('./isles.js').IsleSign} IsleSign */
/** @typedef {[number, number]} P */

/** Offsets round a wish, the nearest first. @type {P[]} */
const AROUND = [];
for (let x = -96; x <= 96; x += 6) for (let z = -96; z <= 96; z += 6) AROUND.push([x, z]);
AROUND.sort((a, b) => Math.hypot(...a) - Math.hypot(...b));

/**
 * An island with its wall and sign, and a finder of free, level ground on it.
 * @param {any} ground @param {string} id @param {number} seed @param {number} wall where the sea wall begins, radians @param {IsleSign['style']} style
 */
function site(ground, id, seed, wall, style) {
  const def = /** @type {import('./isles.js').IsleDef} */ (ISLE_DEFS.find((d) => d.id === id));
  const e = baseEntry(ground, def);
  const clear = makeClearChecker(ground, e);
  const rng = makeRng(seed);
  placeYardSign(ground, e, clear, style);
  /** @type {[number, number, number, number][]} */
  const taken = [[e.sign.lx, e.sign.lz, 6, 6]];
  const level = (/** @type {number} */ lx, /** @type {number} */ lz) => {
    const [x, z] = isleToWorld(e, lx, lz);
    return Math.abs(ground.hf.at(x, z) - e.y) < 0.9;
  };
  /**
   * Free ground for a rectangle, as near as can be to a wish; it is taken then. @param {number} hx @param {number} hz @param {P} wish @param {boolean} [take] @returns {P | null}
   */
  const find = (hx, hz, [wx, wz], take = true) => {
    for (const [ox, oz] of AROUND) {
      const [lx, lz] = [wx + ox, wz + oz];
      if (taken.some(([tx, tz, tw, td]) => Math.abs(lx - tx) < hx + tw + 2 && Math.abs(lz - tz) < hz + td + 2)) continue;
      if (![-1, 0, 1].every((i) => [-1, 0, 1].every((j) => level(lx + i * hx, lz + j * hz)))) continue;
      if (!clear.isRectClear(lx, lz, hx, hz)) continue;
      if (take) taken.push([lx, lz, hx, hz]);
      return [lx, lz];
    }
    return null;
  };
  /** Paves the level ground on both sides of the road, strip by strip, so that no slab juts over the shore. @param {'concrete' | 'gravel'} kind */
  const apron = (kind) => {
    for (const k of [-1, 1]) {
      for (let lz = -200; lz <= 200; lz += 16) {
        /** @type {number[]} */
        const run = [];
        for (let lx = 20; lx <= 130; lx += 4) {
          const ok = level(k * lx, lz - 8) && level(k * lx, lz + 8) && level(k * (lx + 2), lz) && clear.isClear(k * lx, lz, 2, 4);
          if (ok) run.push(lx);
          else if (run.length) break;
        }
        if (run.length > 3) e.pads.push({ lx: (k * (run[0] + run[run.length - 1])) / 2, lz, w: run[run.length - 1] - run[0] + 3, d: 16, yaw: 0, y: 0.04, kind });
      }
    }
  };
  /** Where the sea begins that way, m from the middle, if it is near. @param {number} dir @param {number} lz */
  const sea = (dir, lz) => {
    for (let d = 40; d < 420; d += 3) {
      const [x, z] = isleToWorld(e, dir * d, lz);
      if (ground.hf.at(x, z) < -1.1) return d;
    }
    return 0;
  };
  return { e, clear, rng, find, sea, apron, done: () => { e.props.taken = taken; if (e.waterMode === 'ocean') buildSeawall(ground, e, clear, rng, wall, 0.45); return e; } };
}

/** Lamps and small trees where there is room. @param {ReturnType<typeof site>} s @param {P[]} spots @param {number} h @param {number} color @param {number[]} light */
function lamps({ e, find }, spots, h, color, light) {
  for (const w of spots) {
    const p = find(0.6, 0.6, w);
    if (!p) continue;
    e.lamps.push({ lx: p[0], lz: p[1], y: 0, h, yaw: p[0] < 0 ? Math.PI / 2 : -Math.PI / 2, color, lit: true, style: h > 7 ? 'mast' : 'park' });
    addLocalCircle(e, p[0], p[1], 0.3, e.y - 0.3, e.y + h);
    addLocalLight(e, p[0], e.y + h - 0.5, p[1], light, h * 2.8, 1);
  }
}

/** @param {ReturnType<typeof site>} s @param {P[]} spots @param {'palm' | 'pine' | 'shrub'} kind */
function plants({ e, find }, spots, kind) {
  spots.forEach((w, i) => {
    const p = find(1.2, 1.2, w);
    if (!p) return;
    e.trees.push({ lx: p[0], lz: p[1], y: 0, kind, s: 0.9 + (i % 3) * 0.13, seed: 500 + i });
    if (kind !== 'shrub') addLocalCircle(e, p[0], p[1], 0.35, e.y - 0.3, e.y + 6);
  });
}

/** A house of the kit, if there is room. @param {ReturnType<typeof site>} s @param {P} wish @param {Omit<import('./isles.js').IsleBuilding, 'lx' | 'lz' | 'y'>} b */
function house({ e, find }, wish, b) {
  const turned = Math.abs(Math.sin(b.yaw)) > 0.5;
  const p = find((turned ? b.d : b.w) / 2 + 1, (turned ? b.w : b.d) / 2 + 1, wish);
  if (!p) return;
  e.buildings.push({ lx: p[0], lz: p[1], y: 0, ...b });
  addLocalBox(e, p[0], p[1], b.w / 2, b.d / 2, b.yaw, e.y - 0.5, e.y + b.h + 1);
  addLocalLight(e, p[0], e.y + 3.6, p[1] + (turned ? 0 : b.d / 2 + 2), [1.7, 1.5, 1.1], 18);
}

/** Boxes stacked four across, cranes over them and at the quay, a ship alongside. @param {any} ground */
function containerIsle(ground) {
  const s = site(ground, 'container-isle', 0x51a711, 1.2, 'industrial');
  const { e, rng, find, sea } = s;
  s.apron('concrete');
  const cranes = /** @type {P[]} */ ([]);
  for (const w of /** @type {P[]} */ ([[72, -110], [72, 150]])) {
    const p = find(13, 10, w);
    if (p) cranes.push(p);
  }
  for (const [lx, lz] of cranes) for (const dx of [-10, 10]) for (const dz of [-8, 8]) addLocalBox(e, lx + dx, lz + dz, 0.9, 0.9, 0, e.y - 0.5, e.y + 30);
  cranes.forEach(([lx, lz]) => { addLocalGlow(e, lx, 46, lz, 0xff2a18, 1.1); addLocalLight(e, lx, e.y + 26, lz, [2.4, 2.1, 1.5], 44, 1); });
  /** @type {{ lx: number, lz: number, rows: number, seed: number }[]} */
  const stacks = [];
  for (const w of /** @type {P[]} */ ([[-70, -150], [-70, -78], [-70, 6], [-70, 118], [-70, 178], [92, -30], [92, 46], [-100, -40], [-100, 84], [92, 100]])) {
    const rows = 4;
    const p = find(6, rows * 6.5, w);
    if (!p) continue;
    stacks.push({ lx: p[0], lz: p[1], rows, seed: Math.floor(rng.next() * 1e6) });
    addLocalBox(e, p[0], p[1], 5.2, rows * 6.4, 0, e.y - 0.5, e.y + 10);
  }
  house(s, [58, 60], { w: 14, d: 8, h: 7.5, yaw: Math.PI / 2, kind: 'office', wall: 0xe4e2da, roof: 0x3d4752, trim: 0xd8761e, lit: 0xffeab0 });
  house(s, [-56, 48], { w: 20, d: 11, h: 6.4, yaw: Math.PI / 2, kind: 'warehouse', wall: 0xa9b6bf, roof: 0x38424c, trim: 0x2d6a94, lit: 0xffe0a0 });
  lamps(s, [[-50, -120], [-50, 0], [-50, 130], [50, -70], [50, 20], [50, 120]], 13, 0xfff0d0, [2.1, 1.9, 1.4]);
  const q = sea(1, 20);
  e.props = { cranes, stacks, ship: q ? { lx: q + 17, lz: 20, len: 128, beam: 19 } : null };
  return s.done();
}

/** Round tanks, domes, a pipe bridge, a flare that burns, a tanker with four domes. @param {any} ground */
function gasTerminal(ground) {
  const s = site(ground, 'gas-terminal', 0x51a712, 0.6, 'industrial');
  const { e, find, sea } = s;
  s.apron('gravel');
  /** @type {P[]} */
  const domes = [];
  for (const w of /** @type {P[]} */ ([[60, -118], [60, 60]])) {
    const p = find(14.5, 14.5, w);
    if (!p) continue;
    domes.push(p);
    addLocalCircle(e, p[0], p[1], 13.8, e.y - 0.5, e.y + 24);
    addLocalGlow(e, p[0], 25.4, p[1], 0xff2a18, 0.9);
  }
  /** @type {P[]} */
  const balls = [];
  for (const w of /** @type {P[]} */ ([[-72, -140], [-72, -112], [-72, 0], [-72, 104], [-72, 132], [60, -30]])) {
    const p = find(11, 11, w);
    if (!p) continue;
    balls.push(p);
    addLocalCircle(e, p[0], p[1], 9.5, e.y - 0.5, e.y + 21);
    addLocalLight(e, p[0] + (p[0] < 0 ? 11 : -11), e.y + 5, p[1], [1.7, 1.75, 1.6], 22);
  }
  const flare = find(4, 4, [90, 160]);
  if (flare) {
    addLocalBox(e, flare[0], flare[1], 2.4, 2.4, 0, e.y - 0.5, e.y + 40);
    addLocalLight(e, flare[0], e.y + 22, flare[1], [3.4, 1.7, 0.5], 60);
    addLocalGlow(e, flare[0], 55, flare[1], 0xffa030, 4);
  }
  house(s, [52, 52], { w: 15, d: 9, h: 6, yaw: Math.PI / 2, kind: 'control', wall: 0xdadcd6, roof: 0x3f4a50, trim: 0xc8a018, lit: 0xeaf6ff });
  house(s, [-56, 60], { w: 12, d: 8, h: 4.6, yaw: Math.PI / 2, kind: 'shed', wall: 0xb9bdb4, roof: 0x4d5a50, trim: 0x2f7a4a, lit: 0xffe2a4 });
  lamps(s, [[-50, -90], [-50, 20], [-50, 120], [48, -70], [48, 24], [48, 130]], 9, 0xe8f4ff, [1.6, 1.7, 1.8]);
  const q = sea(1, -20);
  e.props = { domes, balls, flare, ship: q ? { lx: q + 21, lz: -20, len: 150, beam: 24 } : null };
  return s.done();
}

/** The parking area that looks like a liner run aground, the cutter that dug the tunnel, two striped wind towers in the sea. @param {any} ground */
function umihotaru(ground) {
  const s = site(ground, 'umihotaru', 0x51a713, 2.2, 'park');
  const { e, find, sea } = s;
  const liner = find(15, 56, [72, -110]) ?? find(15, 56, [72, 120]);
  if (liner) {
    addLocalBox(e, liner[0], liner[1], 13, 52, 0, e.y - 0.5, e.y + 24);
    for (const dz of [-40, -20, 0, 20, 40]) addLocalLight(e, liner[0] - 16, e.y + 5, liner[1] + dz, [2.2, 1.9, 1.3], 24);
    addLocalGlow(e, liner[0], 42, liner[1] + 8, 0xff2a18, 1);
  }
  const cutter = find(9, 5, [64, 150]);
  if (cutter) {
    addLocalBox(e, cutter[0], cutter[1], 8, 1.8, 0, e.y - 0.5, e.y + 17);
    addLocalLight(e, cutter[0], e.y + 6, cutter[1] - 9, [2.4, 1.6, 0.8], 26);
  }
  const deck = find(13, 34, [-72, 130]);
  if (deck) {
    e.pads.push({ lx: deck[0], lz: deck[1], w: 24, d: 66, yaw: 0, y: 0.06, kind: 'wood' });
    for (let i = 0; i < 9; i++) addLocalGlow(e, deck[0] + (i % 2 ? 10 : -10), 3.6, deck[1] - 30 + i * 7.5, i % 3 ? 0xffd890 : 0xff9a60, 0.55);
  }
  house(s, [-60, 66], { w: 14, d: 8, h: 4.4, yaw: Math.PI / 2, kind: 'cafe', wall: 0xf4f1e6, roof: 0x24708c, trim: 0xe08a3c, lit: 0xffdca0 });
  house(s, [-60, 20], { w: 16, d: 9, h: 5, yaw: Math.PI / 2, kind: 'arcade', wall: 0xf0ece2, roof: 0x2a4c68, trim: 0xd84a52, lit: 0xfff0c0 });
  lamps(s, [[-46, 100], [-46, 160], [50, 40], [50, 90], [46, 180]], 5, 0xfff0cc, [1.7, 1.5, 1]);
  plants(s, [[52, -60], [52, -76], [52, -92], [52, -108], [52, -124], [52, -140], [52, 110], [52, 126], [-52, 96], [-52, 112], [-52, 128], [-52, 144]], 'palm');
  const q = sea(-1, 60);
  /** @type {P[]} */
  const towers = q ? [[-(q + 46), 40], [-(q + 62), 92]] : [];
  towers.forEach(([lx, lz], i) => addLocalGlow(e, lx, (i ? 62 : 84) - e.y, lz, 0xff2a18, 1.4));
  e.props = { liner, cutter, deck, towers };
  return s.done();
}

/** Two streets of shops round squares with a clock tower, a great mall with a glass hall, their car parks. @param {any} ground */
function outlets(ground) {
  const s = site(ground, 'shirahama-outlets', 0x51a714, 2.6, 'park');
  const { e, rng, find } = s;
  /** @type {{ lx: number, lz: number, clock: boolean, seed: number }[]} */
  const squares = [];
  for (const w of /** @type {P[]} */ ([[120, 175], [-130, 175]])) {
    const p = find(50, 40, w);
    if (!p) continue;
    squares.push({ lx: p[0], lz: p[1], clock: !squares.length, seed: Math.floor(rng.next() * 1e6) });
    e.pads.push({ lx: p[0], lz: p[1], w: 98, d: 78, yaw: 0, y: 0.05, kind: 'concrete' });
    addLocalBox(e, p[0], p[1] + 32, 46, 6, 0, e.y - 0.5, e.y + 9);
    for (const k of [-1, 1]) addLocalBox(e, p[0] + k * 40, p[1] - 8, 6, 30, 0, e.y - 0.5, e.y + 9);
    addLocalCircle(e, p[0], p[1], 3, e.y - 0.5, e.y + 24);
    for (const [dx, dz] of [[-24, 18], [0, 18], [24, 18], [-26, -18], [26, -18]]) addLocalLight(e, p[0] + dx, e.y + 5, p[1] + dz, [2.2, 1.8, 1.2], 24);
    for (let i = 0; i < 12; i++) addLocalGlow(e, p[0] - 30 + (i % 6) * 12, 6.4, p[1] + (i < 6 ? -14 : 10), [0xffd890, 0xff8a70, 0x9ad8ff][i % 3], 0.5);
  }
  const mall = find(56, 30, [-135, -165]);
  if (mall) {
    addLocalBox(e, mall[0], mall[1], 52, 24, 0, e.y - 0.5, e.y + 22);
    for (const dx of [-36, -12, 12, 36]) addLocalLight(e, mall[0] + dx, e.y + 7, mall[1] + 30, [2.4, 2.2, 1.9], 30);
    addLocalGlow(e, mall[0], 33, mall[1], 0xff2a18, 1);
  }
  for (const [w, hx, hz] of /** @type {[P, number, number][]} */ ([[[-135, -100], 50, 15], [[130, -165], 44, 34]])) {
    const p = find(hx, hz, w);
    if (p) e.pads.push({ lx: p[0], lz: p[1], w: hx * 2, d: hz * 2, yaw: 0, y: 0.05, kind: 'asphalt', lines: 'bays' });
  }
  const pylon = find(3, 3, [62, 120]);
  if (pylon) { addLocalBox(e, pylon[0], pylon[1], 2.2, 1, 0, e.y - 0.5, e.y + 26); addLocalLight(e, pylon[0], e.y + 12, pylon[1] - 5, [2.6, 1.2, 1.6], 30); }
  house(s, [70, -90], { w: 13, d: 9, h: 4.6, yaw: 0, kind: 'cafe', wall: 0xf3dfc0, roof: 0xb04a34, trim: 0x3c7a58, lit: 0xffdc9c });
  house(s, [-70, 100], { w: 13, d: 9, h: 4.6, yaw: 0, kind: 'cafe', wall: 0xd8e6e4, roof: 0x3a5a7a, trim: 0xd89030, lit: 0xffe6b8 });
  lamps(s, [[-70, -130], [66, -130], [180, -130], [66, 130], [-66, 130], [190, 130]], 9, 0xfff2d8, [1.9, 1.8, 1.5]);
  plants(s, Array.from({ length: 14 }, (_, i) => /** @type {P} */ ([(i % 2 ? 1 : -1) * (66 + (i >> 1) * 12), i % 4 < 2 ? 122 : 126])), 'palm');
  e.props = { squares, mall, pylon };
  return s.done();
}

/** TALA's own island: huts on stilts, a chapel, a court where somebody always plays, boats drawn up, palms. @param {any} ground */
function islaTala(ground) {
  const s = site(ground, 'isla-tala', 0x51a716, 2.2, 'harbor');
  const { e, find, sea } = s;
  const chapel = find(8, 13, [56, -60]);
  if (chapel) {
    addLocalBox(e, chapel[0], chapel[1], 6, 11, 0, e.y - 0.5, e.y + 14);
    addLocalLight(e, chapel[0], e.y + 5, chapel[1] - 14, [2.4, 2, 1.2], 26);
  }
  const court = find(9, 15.5, [-56, 40]);
  if (court) {
    e.pads.push({ lx: court[0], lz: court[1], w: 16, d: 29, yaw: 0, y: 0.06, kind: 'concrete' });
    for (const k of [-1, 1]) { addLocalCircle(e, court[0], court[1] + k * 14.6, 0.4, e.y - 0.3, e.y + 4.5); addLocalLight(e, court[0] + k * 8.6, e.y + 8, court[1], [2.4, 2.4, 2.1], 24, 1); }
  }
  /** @type {[number, number, number][]} */
  const huts = [];
  for (const w of /** @type {P[]} */ ([[60, 10], [60, 32], [60, 56], [60, 80], [-60, -20], [-60, -44], [-60, -70], [-60, 90], [-60, 112], [60, -110]])) {
    const p = find(4.4, 4, w);
    if (!p) continue;
    huts.push([p[0], p[1], p[0] < 0 ? 1 : -1]);
    addLocalBox(e, p[0], p[1], 3.4, 3, 0, e.y - 0.5, e.y + 7);
    if (huts.length % 2) addLocalLight(e, p[0] + (p[0] < 0 ? 5 : -5), e.y + 3.2, p[1], [2.1, 1.5, 0.8], 15);
  }
  /** @type {P[]} */
  const racks = [];
  for (const w of /** @type {P[]} */ ([[52, 120], [52, 136], [-52, 146], [-52, 162]])) {
    const p = find(7, 5.4, w);
    if (!p) continue;
    racks.push(p);
    addLocalBox(e, p[0], p[1], 6, 0.8, 0, e.y - 0.5, e.y + 1.7);
  }
  house(s, [50, -20], { w: 11, d: 7, h: 3.8, yaw: Math.PI / 2, kind: 'kiosk', wall: 0x4ab0a0, roof: 0xa8483a, trim: 0xf0c040, lit: 0xffd890 });
  house(s, [-50, 70], { w: 12, d: 7, h: 4, yaw: Math.PI / 2, kind: 'shed', wall: 0xe88a5a, roof: 0x8a8f94, trim: 0x2f7aa0, lit: 0xffe0a0 });
  lamps(s, [[-44, -60], [-44, 10], [-44, 130], [44, -90], [44, 44], [44, 100]], 5, 0xffe0a8, [1.7, 1.4, 0.8]);
  plants(s, Array.from({ length: 26 }, (_, i) => /** @type {P} */ ([(i % 2 ? 1 : -1) * (46 + (i % 3) * 14), -170 + (i >> 1) * 28])), 'palm');
  // Flags from side to side, as for a fiesta.
  const [q0, q1] = [sea(1, 40), sea(-1, -30)];
  /** @type {P[]} */
  const afloat = [];
  if (q0) afloat.push([q0 + 8, 30], [q0 + 11, 48], [q0 + 7, 66]);
  if (q1) afloat.push([-q1 - 8, -20], [-q1 - 10, -40]);
  e.props = { chapel, court, huts, racks, afloat };
  return s.done();
}

/** A harbor for yachts, a hotel like a sail, a small lighthouse. @param {any} ground */
function marinaBay(ground) {
  const s = site(ground, 'marina-bay', 0x51a715, 0.8, 'harbor');
  const { e, find } = s;
  const basin = find(44, 34, [-110, 170]);
  let water = 0.06;
  if (basin) {
    const [x, z] = basin;
    // The ground is not quite level; the water stands over its highest point, a wall round it.
    for (let u = -40; u <= 40; u += 4) for (let v = -30; v <= 30; v += 4) water = Math.max(water, ground.hf.at(...isleToWorld(e, x + u, z + v)) - e.y + 0.12);
    e.pads.push({ lx: x, lz: z, w: 76, d: 56, yaw: 0, y: water, kind: 'water' });
    for (const k of [-1, 1]) { addLocalBox(e, x + k * 39, z, 1.4, 29, 0, e.y - 0.8, e.y + water + 0.9); addLocalBox(e, x, z + k * 29, 40, 1.4, 0, e.y - 0.8, e.y + water + 0.9); }
    for (const [dx, dz] of [[-40, -30], [40, -30], [-40, 30], [40, 30], [0, -31], [0, 31]]) { addLocalLight(e, x + dx, e.y + 4, z + dz, [1.6, 1.7, 1.6], 26); addLocalGlow(e, x + dx, 3.2, z + dz, 0xe0f4ff, 0.6); }
  }
  setBasinShore(e, basin ? basin[0] : -110, basin ? basin[1] : 170, 40, 30);
  e.seawallLength = e.shoreLength;
  const hotel = find(26, 17, [-120, -170]);
  if (hotel) {
    e.pads.push({ lx: hotel[0], lz: hotel[1], w: 50, d: 32, yaw: 0, y: 0.05, kind: 'concrete' });
    addLocalBox(e, hotel[0], hotel[1], 23, 10, 0, e.y - 0.5, e.y + 112);
    for (const dx of [-18, 0, 18]) addLocalLight(e, hotel[0] + dx, e.y + 5, hotel[1] + 15, [2.6, 2.1, 1.3], 30);
    addLocalGlow(e, hotel[0] + 20, 122, hotel[1], 0xff2a18, 1.6);
  }
  const light = find(5, 5, [-60, 120]);
  if (light) {
    addLocalCircle(e, light[0], light[1], 3.4, e.y - 0.5, e.y + 22);
    addLocalGlow(e, light[0], 21.6, light[1], 0xfff4c0, 2.6);
    addLocalLight(e, light[0], e.y + 14, light[1], [2.6, 2.4, 1.6], 40);
  }
  house(s, [-60, 160], { w: 18, d: 10, h: 6.4, yaw: Math.PI / 2, kind: 'pavilion', wall: 0xf4f2ea, roof: 0x24506e, trim: 0xc89a40, lit: 0xffe2a4 });
  house(s, [-150, 110], { w: 22, d: 11, h: 7, yaw: 0, kind: 'warehouse', wall: 0xdfe6ea, roof: 0x3a5568, trim: 0x2f86a8, lit: 0xf0f8ff });
  lamps(s, [[-60, -120], [-180, -120], [-60, 200], [-170, 210]], 6, 0xfff0d0, [1.7, 1.6, 1.2]);
  plants(s, Array.from({ length: 12 }, (_, i) => /** @type {P} */ ([-70 - (i % 6) * 16, i < 6 ? -140 : 128])), 'palm');
  e.props = { basin, water, hotel, light };
  return s.done();
}

registerWestPlacer((/** @type {any} */ ground) => [marinaBay, umihotaru, outlets, containerIsle, islaTala, gasTerminal].map((make) => make(ground)));
