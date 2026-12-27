/**
 * Writes assets/models/kuro_containers.json (stacks two long, three wide, up to five high, with the corrugation, frames and door rods of real ones) and
 * assets/models/oku_station.json (the ropeway's station, its mouth to +z, the cable leaving at y 6.4). What is solid, the lamps and the places of the
 * wheel and the cable are those of the first models (tools/blender/kuroshio_landmarks.py, okuyama_landmarks.py). Run: node tools/make-port-and-ropeway.mjs
 */
import { lerp, makeKit } from './model-kit.mjs';

const box = (x, z, w, d, y0, y1) => ({ x, z, hx: w / 2, hz: d / 2, y0, y1 });
const lamp = (x, y, z, c, range) => ({ x, y, z, c, range, spot: 0 });

{
  const TINTS = { 'box-red': 0x8f3226, 'box-blue': 0x2c5684, 'box-green': 0x3a684c, 'box-ochre': 0xa87a2e, 'box-white': 0xb4b6b0 };
  const MATS = Object.fromEntries(Object.entries(TINTS).map(([k, color]) => [k, { color }]));
  // The light on a quay is flat: the folds carry their own shade.
  for (const [k, c] of Object.entries(TINTS)) MATS[`${k}-low`] = { color: [16, 8, 0].reduce((v, s) => (v << 8) | Math.round(((c >> s) & 255) * 0.62), 0) };
  MATS.frame = { color: 0x3b3a39 };
  MATS.rod = { color: 0x8d9295 };
  MATS.label = { color: 0xd9d8d0 };
  const { quad, tube, block, save } = makeKit(MATS);
  const names = Object.keys(TINTS);
  const STACK = [[5, 4, 5], [3, 5, 4]];
  const [CW, CD, CH] = [12.2, 2.44, 2.6];
  const high = (i, j) => STACK[i]?.[j] ?? 0;
  /** A corrugated sheet from a to b at depth z, seen from `side`: trapezoid folds 3.6 cm deep. */
  function sheet(m, x0, x1, y0, y1, z, side, folds) {
    const pts = [];
    for (let k = 0; k < folds; k++) for (const [t, d] of [[0.06, 0], [0.38, 0], [0.56, 0.075], [0.88, 0.075]]) pts.push([lerp(x0, x1, (k + t) / folds), z - side * d]);
    pts.unshift([x0, z]);
    pts.push([x1, z]);
    for (let k = 1; k < pts.length; k++) { const [a, b] = side > 0 ? [pts[k - 1], pts[k]] : [pts[k], pts[k - 1]]; quad(k % 4 === 0 ? `${m}-low` : m, [a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]]); }
  }
  STACK.forEach((row, i) => row.forEach((tall, j) => {
    const x0 = -CW - 0.15 + i * (CW + 0.3);
    const x1 = x0 + CW;
    const z0 = (j - 1.5) * (CD + 0.08);
    const z1 = z0 + CD;
    for (let k = 0; k < tall; k++) {
      const [y0, y1] = [k * CH + 0.05, (k + 1) * CH];
      const m = names[(i * 3 + j * 2 + k * 3 + ((k * j) % 2)) % 5];
      const mid = [(x0 + x1) / 2, (z0 + z1) / 2];
      const [front, back, left, right] = [high(i, j + 1) <= k, high(i, j - 1) <= k, high(i - 1, j) <= k, high(i + 1, j) <= k];
      for (const [open, z, s] of [[front, z1, 1], [back, z0, -1]]) {
        if (!open) continue;
        sheet(m, x0 + 0.12, x1 - 0.12, y0 + 0.16, y1 - 0.12, z - s * 0.03, s, 22);
        block(m, [mid[0], y0 + 0.09, z - s * 0.06], [CW / 2, 0.08, 0.06], 0);
        block(m, [mid[0], y1 - 0.06, z - s * 0.06], [CW / 2, 0.055, 0.06], 0);
        if ((i + j + k) % 3 === 0) { const [a, b] = s > 0 ? [x0 + 1.2, x0 + 3.6] : [x0 + 3.6, x0 + 1.2]; quad('label', [a, y0 + 1.5, z + s * 0.008], [b, y0 + 1.5, z + s * 0.008], [b, y0 + 2.0, z + s * 0.008], [a, y0 + 2.0, z + s * 0.008]); }
      }
      for (const [open, x, s] of [[left, x0, -1], [right, x1, 1]]) {
        if (!open) continue;
        const [a, b] = s > 0 ? [z1, z0] : [z0, z1];
        quad(m, [x - s * 0.05, y0 + 0.1, a], [x - s * 0.05, y0 + 0.1, b], [x - s * 0.05, y1 - 0.08, b], [x - s * 0.05, y1 - 0.08, a]);
        block(m, [x - s * 0.05, y0 + 0.09, mid[1]], [0.05, 0.08, CD / 2], 0);
        block(m, [x - s * 0.05, y1 - 0.06, mid[1]], [0.05, 0.055, CD / 2], 0);
        for (const u of [-0.85, -0.32, 0.32, 0.85]) {
          tube('rod', [[x + s * 0.03, y0 + 0.12, mid[1] + u], [x + s * 0.03, y1 - 0.1, mid[1] + u]], 0.022, 5);
          block('rod', [x + s * 0.03, y0 + 0.95, mid[1] + u + 0.09], [0.018, 0.02, 0.12], 0);
        }
        block('frame', [x, (y0 + y1) / 2, mid[1]], [0.012, CH / 2 - 0.14, 0.02], 0);
      }
      for (const [x, sx] of [[x0, 1], [x1, -1]]) for (const [z, sz] of [[z0, 1], [z1, -1]]) {
        if (!((sz > 0 ? back : front) || (sx > 0 ? left : right))) continue;
        block(m, [x + sx * 0.07, (y0 + y1) / 2, z + sz * 0.07], [0.075, CH / 2 - 0.03, 0.075], 0.03);
        for (const y of [y0 + 0.07, y1 - 0.06]) block('frame', [x + sx * 0.075, y, z + sz * 0.075], [0.09, 0.075, 0.09], 0);
      }
      if (k === tall - 1) {
        for (let q = 0; q < 8; q++) { const [a, b] = [lerp(x0, x1, q / 8), lerp(x0, x1, (q + 1) / 8)]; const y = y1 - 0.02; quad(m, [a, y, z1], [b, y, z1], [b, y, z0], [a, y, z0]); block(m, [a + 0.4, y, mid[1]], [0.22, 0.025, CD / 2 - 0.12], 0); }
      }
    }
  }));
  save('kuro_containers', { size: [24.7, 12.95, 7.48], colliders: [box(0, 0, 25, 7.7, -1, 13)], lights: [] });
}

{
  const MATS = {
    concrete: { color: 0x8f9294 }, cream: { color: 0xd9d6c8 }, 'lit-glass': { color: 0xffd9a0, emissive: true }, steel: { color: 0x59616b }, red: { color: 0xa8301f }, snow: { color: 0xdfe6f2 }, dark: { color: 0x25282d }, wood: { color: 0x6a4a30 },
  };
  const { quad, sheet, tube, lathe, torus, house, block, tri, save } = makeKit(MATS);
  const TURN = 2 * Math.PI;
  house([[-12, 7.4, -11.9, 8.1, 1.4], [-4, 6.9, -11.4, 7.5, 1.4], [3.1, 6.5, -11, 7, 1.4], [3.15, 6.72, -11.2, 7.3, 1.5], [3.4, 6.72, -11.2, 7.3, 1.5]], ['concrete', 'concrete', 'red', 'concrete'], 6);
  for (const s of [-1, 1]) for (const z of [-7.5, -1.5, 4.5]) for (const d of [-0.45, 0.45]) { const p = [[s * 8.2, -12, z + d], [s * 6.5, 2.6, z + d], [s * 6.2, 2.6, z + d], [s * 6.2, -12, z + d]]; if (s * d < 0) p.reverse(); quad('concrete', ...p); if (d > 0) { const f = [[s * 8.2, -12, z + d], [s * 8.2, -12, z - d], [s * 6.5, 2.6, z - d], [s * 6.5, 2.6, z + d]]; if (s < 0) f.reverse(); quad('concrete', ...f); } }
  // The hall: a barrel that opens and lifts toward the valley, glass along both sides between bent ribs.
  const open = (z) => (z + 10.4) / 20;
  const arch = (z, r = 0) => { const h = 7.2 + 1.0 * open(z); const rise = 2.0 + 0.7 * open(z); const w = 6.05 + 0.45 * open(z); return (u) => { const a = Math.PI * u; return [-(w + r) * Math.cos(a), h + (rise + r) * Math.sin(a), z]; }; };
  sheet((u, v) => (u > 0.2 && u < 0.8 && v < 0.8 ? 'snow' : 'red'), (u, v) => arch(lerp(-11.6, 9.4, v), 0.32)(lerp(-0.03, 1.03, u)), 20, 7);
  sheet('wood', (u, v) => arch(lerp(-11.6, 9.4, v), 0.1)(lerp(-0.03, 1.03, u)), 20, 5, true);
  for (const z of [-11.6, 9.4]) for (let q = 0; q < 20; q++) { const [a, b] = [q / 20, (q + 1) / 20].map((t) => lerp(-0.03, 1.03, t)); const f = [arch(z, 0.1)(a), arch(z, 0.32)(a), arch(z, 0.32)(b), arch(z, 0.1)(b)]; if (z < 0) f.reverse(); quad('red', ...f); }
  for (const s of [-1, 1]) {
    const at = (z, y) => [s * lerp(6.05, 6.05 + 0.45 * open(z), (y - 3.4) / 4), y, z];
    const wall = (m, y0, y1, a, b) => { const f = [at(a, y0), at(b, y0), at(b, y1), at(a, y1)]; if (s > 0) f.reverse(); quad(m, ...f); quad(m, ...[...f].reverse()); };
    wall('cream', 3.4, 4.4, -10.6, 5.6);
    wall('lit-glass', 4.4, 6.9, -7.4, 5.2);
    wall('cream', 4.4, 7.35, -10.6, -7.4);
    wall('cream', 6.9, 7.6, -7.4, 5.6);
    for (let k = 0; k < 7; k++) { const z = -7.4 + k * 2.1; tube('steel', [at(z, 3.4), at(z, 5.5), at(z, 7.3)].map((p) => [p[0] + s * 0.06, p[1], p[2]]), 0.09, 6); }
    for (const y of [4.42, 5.65, 6.9]) tube('steel', [at(-7.4, y), at(5.4, y)].map((p) => [p[0] + s * 0.05, p[1], p[2]]), 0.05, 5);
    tube('steel', [[s * 6.4, 0.4, 7.1], [s * 6.55, 4, 7.5], [s * 6.6, 7.4, 8.7], [s * 6.0, 8.9, 9.1]], 0.2, 8);
    for (let k = 0; k < 6; k++) tube('red', [[s * (1.2 + k), 3.42, 7.0], [s * (1.2 + k), 4.35, 7.0]], 0.03, 5);
    tube('red', [[s * 1.2, 4.35, 7.0], [s * 6.3, 4.35, 7.0]], 0.045, 6);
  }
  // Back wall with its round window, and the lower entrance.
  for (let q = 0; q < 12; q++) { const [a, b] = [arch(-10.9)(q / 12), arch(-10.9)((q + 1) / 12)]; tri('cream', [0, 5.4, -10.9], a, b); tri('cream', [0, 5.4, -10.9], b, a); }
  quad('cream', [6.05, 3.4, -10.9], [-6.05, 3.4, -10.9], [-6.05, 7.25, -10.9], [6.05, 7.25, -10.9]);
  torus('steel', [0, 7.2, -10.96], 1.25, 0.12, 'z', 20, 7);
  for (let q = 0; q < 16; q++) { const [a, b] = [(q / 16) * TURN, ((q + 1) / 16) * TURN]; tri('lit-glass', [0, 7.2, -10.97], [1.2 * Math.cos(b), 7.2 + 1.2 * Math.sin(b), -10.97], [1.2 * Math.cos(a), 7.2 + 1.2 * Math.sin(a), -10.97]); }
  house([[-2, 3.2, -13.5, -10.6, 0.7], [0.4, 3.2, -13.5, -10.6, 0.7], [0.45, 3.1, -13.4, -10.6, 0.7], [3.1, 3.1, -13.4, -10.6, 0.7], [3.15, 3.8, -15.2, -10.6, 1.1], [3.42, 3.8, -15.2, -10.6, 1.1], [3.75, 2.9, -13.6, -10.6, 0.8]], ['concrete', 'concrete', 'cream', 'cream', 'red', 'snow'], 6);
  quad('lit-glass', [1.7, 0.2, -13.44], [-1.7, 0.2, -13.44], [-1.7, 2.6, -13.44], [1.7, 2.6, -13.44]);
  for (const x of [-1.75, -0.6, 0.6, 1.75]) block('steel', [x, 1.4, -13.47], [0.05, 1.22, 0.06], 0.02);
  block('steel', [0, 2.65, -13.47], [1.85, 0.07, 0.07], 0.02);
  for (const s of [-1, 1]) tube('steel', [[s * 3.3, 0, -14.8], [s * 3.3, 2.4, -14.8], [s * 3.1, 3.15, -14.6]], 0.08, 7);
  // The wheel on its frame, the rollers the cable leaves over.
  lathe('dark', [0, 0, 1.6], [[1.5, 6.24], [1.95, 6.2], [1.86, 6.33], [1.95, 6.5], [1.5, 6.46]], 24);
  for (let q = 0; q < 6; q++) { const a = (q / 6) * TURN; tube('dark', [[0.2 * Math.cos(a), 6.35, 1.6 + 0.2 * Math.sin(a)], [1.6 * Math.cos(a), 6.35, 1.6 + 1.6 * Math.sin(a)]], 0.07, 6); }
  lathe('steel', [0, 0, 1.6], [[0.42, 6.0], [0.42, 6.7], [0.3, 7.0], [0.3, 8.2]], 12);
  for (const s of [-1, 1]) {
    tube('steel', [[s * 5.9, 3.4, 1.6], [s * 5.6, 6.2, 1.6], [s * 4.6, 7.0, 1.6], [0, 7.1, 1.6]], 0.17, 8);
    tube('steel', [[s * 1.9, 6.62, 2.4], [s * 1.9, 6.62, 9.3]], 0.09, 7);
    for (let q = 0; q < 5; q++) lathe('dark', [s * 1.9 - 0.06, 6.42, 3.2 + q * 1.4], [[0.1, 0], [0.16, 0.02], [0.13, 0.06], [0.16, 0.1], [0.1, 0.12]], 9, 'x');
  }
  save('oku_station', {
    size: [14.4, 23.1, 25.6], colliders: [box(0, -2, 13, 18, -12, 11), box(0, -12.3, 6.4, 2.4, -2, 3.5)],
    lights: [lamp(0, 6, 4.5, [1.5, 1.25, 0.8], 15), lamp(0, 2.4, -15.5, [1.6, 1.25, 0.75], 12), lamp(-8, 5, -2, [0.9, 0.7, 0.4], 11), lamp(8, 5, -2, [0.9, 0.7, 0.4], 11)],
  });
}
