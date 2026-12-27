/**
 * Writes assets/models/police_station.json and police_hq.json. Lots, helipads, bays, signs, lamps and what is solid lie where the first models had
 * them (tools/blender/police_station.py, police_hq.py); lots.js and heli.js count on it. Run: node tools/make-police.mjs
 */
import { clamp, lerp, makeKit } from './model-kit.mjs';

const MATS = {
  apron: { color: 0x56575a, tex: 'concrete', tile: 5 }, wall: { color: 0xd3d6d6 }, plinth: { color: 0x5b5f63 }, trim: { color: 0x1d4fa6 }, conc: { color: 0x9a9894 }, dark: { color: 0x2b2e33 }, roof: { color: 0x55585d },
  pane: { color: 0x141d28 }, glass: { color: 0xffe6b4, emissive: true }, cool: { color: 0xbfe0ff, emissive: true }, blind: { color: 0x8f948f }, steel: { color: 0x7e858b }, helipad: { color: 0x34383e }, yellow: { color: 0xe8b828 }, white: { color: 0xe4e2da },
  shutter: { color: 0xc9ccd0, tex: 'shutter', tile: 4 }, 'red-lamp': { color: 0xff2418, emissive: true }, 'pad-lamp': { color: 0x3dff7a, emissive: true }, 'white-lamp': { color: 0xfff4dc, emissive: true }, 'sign-police': { color: 0xffffff, tex: 'sign:police', emissive: true },
};
const TURN = 2 * Math.PI;
const box = (x, z, w, d, y0, y1) => ({ x, z, hx: w / 2, hz: d / 2, y0, y1 });
const lamp = (x, y, z, c, range, spot = 0) => ({ x, y, z, c, range, spot });
let seed = 7;
const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

function build() {
  const kit = makeKit(MATS);
  const { quad, sheet, tube, lathe, torus, house, face, block } = kit;
  /** `house` about a middle of its own. */
  const at = (x, z, f) => { const push = kit.shift; push(x, z); f(); push(-x, -z); };

  /** A window that has depth: a frame that stands out, a sill, the pane behind it, sometimes a blind half down, and light in one of three. */
  function window_(o, dir, w, h, { lit = rnd() < 0.34, bars = false, mullions = 1 } = {}) {
    const [nx, nz] = dir;
    const [tx, tz] = [nz, -nx];
    const p = (u, y, out) => [o[0] + tx * u + nx * out, o[1] + y, o[2] + tz * u + nz * out];
    const yaw = Math.atan2(nx, nz);
    face(lit ? 'glass' : 'pane', p(-w / 2, 0, 0.035), p(w / 2, 0, 0.035), p(w / 2, h, 0.035), p(-w / 2, h, 0.035));
    if (rnd() < 0.5) { const down = h * (0.2 + 0.45 * rnd()); face('blind', p(-w / 2, h - down, 0.05), p(w / 2, h - down, 0.05), p(w / 2, h, 0.05), p(-w / 2, h, 0.05)); }
    for (const s of [-1, 1]) block('dark', p((s * (w + 0.1)) / 2, h / 2, 0.08), [0.055, h / 2 + 0.1, 0.1], 0, yaw);
    block('dark', p(0, h + 0.05, 0.08), [w / 2 + 0.1, 0.055, 0.1], 0, yaw);
    block('conc', p(0, -0.09, 0.13), [w / 2 + 0.2, 0.07, 0.17], 0, yaw);
    for (let i = 1; i <= mullions; i++) block('dark', p(lerp(-w / 2, w / 2, i / (mullions + 1)), h / 2, 0.06), [0.03, h / 2, 0.05], 0, yaw);
    if (bars) { for (let u = -w / 2 + 0.18; u < w / 2; u += 0.24) tube('steel', [p(u, -0.02, 0.24), p(u, h + 0.02, 0.24)], 0.02, 4); for (const y of [0.3, h - 0.3]) tube('steel', [p(-w / 2 - 0.05, y, 0.24), p(w / 2 + 0.05, y, 0.24)], 0.022, 5); }
  }
  /** An air unit on a wall or a roof, its fan behind a ring. */
  function unit_(x, y, z, yaw = 0) {
    block('blind', [x, y + 0.42, z], [0.55, 0.42, 0.24], 0.07, yaw);
    const [nx, nz] = [Math.sin(yaw), Math.cos(yaw)];
    sheet('dark', (u, v) => { const a = u * TURN; const r = 0.3 * v; return [x + nz * r * Math.cos(a) + nx * 0.25 - nz * 0.14, y + 0.42 + r * Math.sin(a), z - nx * r * Math.cos(a) + nz * 0.25 + nx * 0.14]; }, 14, 1);
    for (const r of [0.31, 0.2, 0.1]) tube('steel', Array.from({ length: 15 }, (_, i) => { const a = (i / 14) * TURN; return [x + nz * r * Math.cos(a) + nx * 0.28 - nz * 0.14, y + 0.42 + r * Math.sin(a), z - nx * r * Math.cos(a) + nz * 0.28 + nx * 0.14]; }), 0.012, 4);
  }
  /** A mast on three legs with its bracing, dishes and the red lamp. */
  function mast(x, z, y0, y1, r0) {
    const legs = [0, 1, 2].map((k) => (k / 3) * TURN + 0.5);
    const r = (y) => lerp(r0, 0.12, (y - y0) / (y1 - y0));
    const p = (k, y) => [x + r(y) * Math.cos(legs[k % 3]), y, z + r(y) * Math.sin(legs[k % 3])];
    for (let k = 0; k < 3; k++) tube('steel', [p(k, y0), p(k, y1)], 0.055, 6);
    const n = Math.round((y1 - y0) / 1.15);
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { const [a, b] = [lerp(y0, y1, i / n), lerp(y0, y1, (i + 1) / n)]; tube('steel', [p(k + (i & 1), a), p(k + 1 - (i & 1), b)], 0.022, 4); tube('steel', [p(k, a), p(k + 1, a)], 0.02, 4); }
    for (const [f, a, s] of [[0.45, 0.4, 0.62], [0.62, 2.6, 0.5], [0.8, 4.4, 0.42]]) {
      const y = lerp(y0, y1, f);
      const c = [x + (r(y) + 0.32) * Math.cos(a), y, z + (r(y) + 0.32) * Math.sin(a)];
      const [n0, t0] = [[Math.cos(a), 0, Math.sin(a)], [-Math.sin(a), 0, Math.cos(a)]];
      sheet('white', (u, v) => { const [b, q] = [u * TURN, v * s]; const back = 0.3 * (v * v) * s; return [0, 1, 2].map((i) => c[i] + n0[i] * back + (t0[i] * Math.cos(b) + (i === 1 ? Math.sin(b) : 0)) * q); }, 14, 3);
      sheet('steel', (u, v) => { const [b, q] = [u * TURN, v * s]; const back = 0.3 * (v * v) * s - 0.02; return [0, 1, 2].map((i) => c[i] + n0[i] * back + (t0[i] * Math.cos(b) + (i === 1 ? Math.sin(b) : 0)) * q); }, 14, 3, true);
      tube('dark', [c, [c[0] + n0[0] * s * 0.7, c[1], c[2] + n0[2] * s * 0.7]], 0.025, 5);
    }
    lathe('red-lamp', [x, y1, z], [[0.08, 0], [0.2, 0.08], [0.2, 0.3], [0, 0.42]], 10);
  }
  /** The pad on the roof: a round deck with its net, the ring, the H and green lamps. */
  function pad(x, z, y0, y, R, ring, H) {
    lathe(['conc', 'conc', 'helipad'], [x, 0, z], [[R - 0.5, y0], [R - 0.05, y - 0.16], [R, y], [0, y]], 40);
    const disc = (m, r0, r1, h, n = 40) => sheet(m, (u, v) => { const a = u * TURN; const r = lerp(r0, r1, v); return [x + r * Math.sin(a), h, z + r * Math.cos(a)]; }, n, 1, true);
    disc('yellow', ring[0], ring[1], y + 0.015);
    disc('white', R - 0.35, R - 0.15, y + 0.012);
    const [w, l, s] = H;
    for (const [x0, x1, z0, z1] of [[-w - s, -w, -l, l], [w, w + s, -l, l], [-w, w, -s / 2, s / 2]]) quad('yellow', [x + x0, y + 0.02, z + z1], [x + x1, y + 0.02, z + z1], [x + x1, y + 0.02, z + z0], [x + x0, y + 0.02, z + z0]);
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * TURN;
      const [c, d] = [Math.sin(a), Math.cos(a)];
      lathe(i & 1 ? 'steel' : 'pad-lamp', [x + c * (R - 0.55), y, z + d * (R - 0.55)], [[0.12, 0], [0.12, 0.08], [0.07, 0.17], [0, 0.19]], 8);
      tube('steel', [[x + c * R, y - 0.12, z + d * R], [x + c * (R + 0.75), y + 0.12, z + d * (R + 0.75)]], 0.025, 4);
    }
    for (const [q, h] of [[0.75, 0.12], [0.4, 0.0]]) tube('steel', Array.from({ length: 33 }, (_, i) => { const a = (i / 32) * TURN; return [x + (R + q) * Math.sin(a), y + h, z + (R + q) * Math.cos(a)]; }), 0.022, 4);
  }
  /** A wall round a lot: foot, posts and three rails. */
  function fence(x0, z0, x1, z1) {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const yaw = Math.atan2(x1 - x0, z1 - z0);
    block('conc', [(x0 + x1) / 2, 0.36, (z0 + z1) / 2], [0.17, 0.4, len / 2], 0.06, yaw);
    const n = Math.max(1, Math.round(len / (len > 40 ? 4.5 : 3)));
    for (let i = 0; i <= n; i++) { const [x, z] = [lerp(x0, x1, i / n), lerp(z0, z1, i / n)]; lathe('dark', [x, 0.7, z], [[0.075, 0], [0.06, 0.95], [0, 1.1]], 6); }
    for (const y of [0.98, 1.28, 1.58]) tube('steel', [[x0, y, z0], [x1, y, z1]], 0.035, 4);
  }
  const post = (x, z, h, r) => { lathe(['plinth', 'conc', 'dark', 'dark'], [x, 0, z], [[r, 0], [r, h * 0.2], [r * 0.82, h * 0.93], [r, h * 0.96], [0, h]], 8); lathe('white-lamp', [x, h, z], [[r * 0.4, -0.04], [r * 0.45, 0.1], [0, 0.22]], 8); };
  const flood = (x, z, h, w) => { lathe('steel', [x, 0, z], [[0.2, 0], [0.2, 0.3], [0.11, 0.5], [0.075, h]], 8); block('dark', [x, h, z + 0.2], [w / 2, 0.12, 0.3], 0.05); quad('white-lamp', [x - w / 2 + 0.06, h - 0.125, z + 0.44], [x + w / 2 - 0.06, h - 0.125, z + 0.44], [x + w / 2 - 0.06, h - 0.125, z - 0.04], [x - w / 2 + 0.06, h - 0.125, z - 0.04]); quad('white-lamp', [x - w / 2 + 0.06, h - 0.125, z - 0.04], [x + w / 2 - 0.06, h - 0.125, z - 0.04], [x + w / 2 - 0.06, h - 0.125, z + 0.44], [x - w / 2 + 0.06, h - 0.125, z + 0.44]); };
  /** An entrance roof like a wing, thin at its edge, with lamps under it. */
  function wing(x, y, z0, z1, w, thick) {
    const f = (sign) => (u, v) => { const q = lerp(-1, 1, u); const edge = Math.pow(1 - Math.pow(Math.abs(q), 6), 0.5) * Math.sin(clamp(v, 0.02, 0.98) * Math.PI) ** 0.4; return [x + (q * w) / 2, y + 0.35 * v * v + (sign * thick * edge) / 2, lerp(z0, z1, v)]; };
    sheet('conc', f(1), 18, 7, true);
    sheet('white', f(-1), 18, 7);
    tube('trim', Array.from({ length: 19 }, (_, i) => f(0)(i / 18, 0.995)), thick * 0.3, 8);
    for (let i = 0; i < 4; i++) lathe('cool', [x + lerp(-0.36, 0.36, i / 3) * w, y + 0.1 - thick / 2 - 0.05, lerp(z0, z1, 0.55)], [[0, 0], [0.16, 0], [0.16, 0.06]], 10);
  }
  const door = (x, z, w, h) => { face('cool', [x - w / 2, 0.06, z], [x + w / 2, 0.06, z], [x + w / 2, h, z], [x - w / 2, h, z]); for (let i = 0; i <= 4; i++) block('dark', [lerp(x - w / 2, x + w / 2, i / 4), h / 2, z + 0.03], [0.05, h / 2, 0.06], 0.02); block('dark', [x, h + 0.06, z + 0.05], [w / 2 + 0.1, 0.09, 0.1], 0.03); block('steel', [x, 1.05, z + 0.12], [0.35, 0.03, 0.03], 0.01); };
  const board = (x, y, z, w, h) => { block('dark', [x, y, z], [w / 2 + 0.2, h / 2 + 0.16, 0.12], 0.1); face('sign-police', [x - w / 2, y - h / 2, z + 0.13], [x + w / 2, y - h / 2, z + 0.13], [x + w / 2, y + h / 2, z + 0.13], [x - w / 2, y + h / 2, z + 0.13]); };
  return { ...kit, at, window_, unit_, mast, pad, fence, post, flood, wing, door, board };
}

// The district station, 36 by 28 m, two storeys.
{
  const k = build();
  const { quad, tube, lathe, house, block, face } = k;
  face('apron', [-18, 0.04, 14], [18, 0.04, 14], [18, 0.04, -14], [-18, 0.04, -14]);
  house([[0, 10.9, -11.9, -0.35, 1.7], [0.55, 10.9, -11.9, -0.35, 1.7], [0.6, 10.7, -11.75, -0.5, 1.7], [3.25, 10.7, -11.75, -0.5, 1.7], [3.4, 11.05, -12.05, 0.15, 2.0], [3.72, 11.05, -12.05, 0.15, 2.0], [3.8, 10.95, -11.95, 0.05, 2.0], [7.0, 10.95, -11.95, 0.05, 2.0], [7.1, 11.08, -12.08, 0.18, 2.0], [7.82, 11.08, -12.08, 0.18, 2.0], [7.86, 10.8, -11.8, -0.1, 1.9], [7.38, 10.76, -11.76, -0.14, 1.9]], ['plinth', 'plinth', 'wall', 'trim', 'trim', 'trim', 'wall', 'trim', 'trim', 'trim', 'roof'], 8);
  k.door(0, -0.46, 3.6, 2.8);
  for (const s of [-1, 1]) {
    for (const x of [3.6, 6.3, 8.1]) k.window_([s * x, 1.05, -0.5], [0, 1], x === 3.6 ? 1.5 : 1.35, 1.55, { bars: true });
    for (let i = 0; i < 4; i++) k.window_([s * (4.55 + i * 1.35), 4.45, 0.05], [0, 1], 1.02, 1.75, { mullions: 0 });
    for (let i = 0; i < 5; i++) block('trim', [s * (3.88 + i * 1.35), 5.4, 0.22], [0.05, 1.5, 0.24], 0.03);
    for (let i = 0; i < 4; i++) { const z = -2.8 - i * 2.2; k.window_([s * 10.95, 4.5, z], [s, 0], 1.4, 1.5); k.window_([s * 10.7, 1.1, z], [s, 0], 1.3, 1.4, { bars: true }); }
    k.unit_(s * 11.0, 0.05, -11.0, (s * Math.PI) / 2);
    tube('steel', [[s * 10.9, 0.1, -1.9], [s * 10.98, 3.3, -1.9], [s * 11.18, 3.5, -1.9], [s * 11.1, 7.2, -1.9]], 0.06, 6);
  }
  for (let i = 0; i < 8; i++) { const x = -8.4 + i * 2.4; k.window_([x, 4.5, -11.95], [0, -1], 1.5, 1.5); if (i % 2) k.unit_(x, 0.05, -12.25, Math.PI); else k.window_([x, 1.1, -11.75], [0, -1], 1.4, 1.3, { bars: true }); }
  k.wing(0, 3.35, -0.3, 3.7, 7.2, 0.42);
  for (const s of [-1, 1]) lathe(['plinth', 'conc', 'trim'], [s * 2.6, 0, 2.9], [[0.3, 0], [0.3, 0.5], [0.2, 2.9], [0.27, 3.35]], 12);
  tube('dark', [[0, 3.75, 3.1], [0, 4.0, 3.35]], 0.06, 6);
  lathe(['dark', 'red-lamp', 'red-lamp', 'red-lamp', 'red-lamp'], [0, 3.92, 3.38], [[0.12, 0], [0.16, 0.08], [0.31, 0.24], [0.34, 0.42], [0.24, 0.62], [0, 0.72]], 16);
  k.board(0, 5.05, 0.34, 7.0, 1.08);
  k.pad(0, -6, 7.4, 7.5, 5.95, [3.8, 4.5], [1.1, 2.3, 0.7]);
  block('conc', [8.5, 7.6, -9], [0.75, 0.25, 0.75], 0.1);
  k.mast(8.5, -9, 7.8, 18.0, 0.62);
  house([[7.4, 1.4, -4.4, -1.5, 0.5], [9.5, 1.4, -4.4, -1.5, 0.5], [9.6, 1.6, -4.6, -1.3, 0.6], [9.78, 1.6, -4.6, -1.3, 0.6]], ['wall', 'trim', 'trim'], 5, -8.8);
  for (const x of [-9.4, -7.9]) k.unit_(x, 7.45, -10.6, 0);
  for (const x of [-11.6, -8.8, -6.0]) { quad('white', [x - 1.2, 0.05, 4.15], [x + 1.2, 0.05, 4.15], [x + 1.2, 0.05, 4], [x - 1.2, 0.05, 4]); lathe(['yellow', 'dark', 'yellow', 'dark', 'yellow'], [x - 1, 0.13, 4.4], [[0.1, 0], [0.1, 0.4], [0.1, 0.8], [0.1, 1.2], [0.1, 1.6], [0.1, 2]], 6, 'x'); }
  for (const x of [-13, -10.2, -7.4, -4.6]) quad('white', [x - 0.07, 0.05, 10], [x + 0.07, 0.05, 10], [x + 0.07, 0.05, 4], [x - 0.07, 0.05, 4]);
  k.flood(-15, 7, 6, 0.9);
  for (const s of [-1, 1]) { k.post(s * 4.5, 13.5, 2.4, 0.45); k.fence(s * 17.35, 13.5, s * 4.95, 13.5); k.fence(s * 17.8, -13.8, s * 17.8, 13.5); }
  k.fence(-17.8, -13.8, 17.8, -13.8);
  k.save('police_station', {
    size: [36, 18.4, 28],
    colliders: [box(0, -6, 22, 12, 0, 7.9), box(-2.6, 2.9, 0.6, 0.6, 0, 3.3), box(2.6, 2.9, 0.6, 0.6, 0, 3.3), box(8.5, -9, 1.2, 1.2, 7.4, 18.2), box(-4.5, 13.5, 0.9, 0.9, 0, 2.5), box(4.5, 13.5, 0.9, 0.9, 0, 2.5), box(-15, 7, 0.35, 0.35, 0, 6), box(0, -13.8, 35.6, 0.4, 0, 1.8), box(-17.8, -0.15, 0.4, 27.3, 0, 1.8), box(17.8, -0.15, 0.4, 27.3, 0, 1.8), box(-11.15, 13.5, 12.4, 0.4, 0, 1.8), box(11.15, 13.5, 12.4, 0.4, 0, 1.8)],
    lights: [lamp(0, 3.0, 1.6, [1.6, 1.7, 1.9], 11, 1), lamp(0, 4.1, 3.9, [2.6, 0.25, 0.15], 10), lamp(0, 4.95, 1.2, [1.2, 1.35, 1.8], 8), lamp(0, 8.5, -6, [0.4, 1.5, 0.7], 13), lamp(0, 7.6, -11.8, [0.35, 1.3, 0.6], 6), lamp(0, 7.6, -0.2, [0.35, 1.3, 0.6], 6), lamp(-5.8, 7.6, -6, [0.35, 1.3, 0.6], 6), lamp(5.8, 7.6, -6, [0.35, 1.3, 0.6], 6), lamp(8.5, 18.2, -9, [2, 0.2, 0.1], 8), lamp(-15, 5.8, 7.5, [1.4, 1.45, 1.6], 14, 1)],
  });
}

// The headquarters, 140 by 110 m: two wings that slide past each other, a round tower with its mast, the motor pool under five vaults.
{
  const k = build();
  const { quad, tube, lathe, house, block, face, sheet, at } = k;
  face('apron', [-70, 0.04, 55], [70, 0.04, 55], [70, 0.04, -55], [-70, 0.04, -55]);
  /** One wing: x0 to x1, its back and front, storeys of 3.1 m between bands, windows between fins. */
  function wingOf(x0, x1, z0, z1, floors, foot, side) {
    const [cx, w] = [(x0 + x1) / 2, (x1 - x0) / 2];
    const top = floors * 3.1;
    const rings = [[0, w - 0.5, z0 + 0.4, z1 - 0.9, 1.6], [0.7, w - 0.5, z0 + 0.4, z1 - 0.9, 1.6], [0.75, w - 0.6, z0 + 0.5, z1 - 1, 1.6], [2.85, w - 0.6, z0 + 0.5, z1 - 1, 1.6]];
    const mats = [foot, foot, 'wall', 'conc'];
    for (let f = 1; f < floors; f++) { const y = f * 3.1; rings.push([y - 0.1, w, z0, z1, 2], [y + 0.24, w, z0, z1, 2], [y + 0.32, w - 0.14, z0 + 0.14, z1 - 0.14, 2], [y + 2.86, w - 0.14, z0 + 0.14, z1 - 0.14, 2]); mats.push(f % 2 ? 'trim' : 'conc', 'conc', 'wall', 'conc'); }
    rings.push([top, w + 0.12, z0 - 0.12, z1 + 0.12, 2.1], [top + 0.9, w + 0.12, z0 - 0.12, z1 + 0.12, 2.1], [top + 0.94, w - 0.3, z0 + 0.3, z1 - 0.3, 1.9], [top - 0.02, w - 0.34, z0 + 0.34, z1 - 0.34, 1.9]);
    mats.push('trim', 'trim', 'roof');
    at(cx, 0, () => house(rings, mats, 8));
    const n = Math.floor((2 * w - 5) / 2.05);
    for (let f = 0; f < floors; f++) for (let i = 0; i < n; i++) {
      const x = cx + (i - (n - 1) / 2) * 2.05;
      const y = f * 3.1 + (f ? 0.75 : 1.0);
      if (f || Math.abs(x + 14) > 6.2) k.window_([x, y, f ? z1 - 0.14 : z1 - 1], [0, 1], 1.55, f ? 1.75 : 1.5, { mullions: 1 });
      k.window_([x, y, f ? z0 + 0.14 : z0 + 0.5], [0, -1], 1.55, 1.6, { mullions: 1 });
    }
    for (let i = 0; i <= n; i += 2) { const x = cx + (i - n / 2) * 2.05; block(i % 4 ? 'conc' : 'trim', [x, 3.1 + (top - 3.1) / 2, z1 + 0.18], [0.09, (top - 3.1) / 2, 0.32], 0.04); }
    for (let f = 0; f < floors; f++) for (let i = 0; i < 6; i++) k.window_([side > 0 ? x1 - (f ? 0.14 : 0.6) : x0 + (f ? 0.14 : 0.6), f * 3.1 + 0.95, lerp(z0 + 3.4, z1 - 3.4, i / 5)], [side, 0], 1.6, 1.5);
  }
  wingOf(-42, -11.5, -34.6, -14.6, 4, 'plinth', -1);
  wingOf(-13.5, 14, -35, -13, 4, 'plinth', 1);
  k.pad(-26, -24, 12.4, 13, 8.95, [6.2, 7.0], [1.6, 3.2, 1.0]);
  at(0, -28, () => house([[12.4, 3, -3, 3, 0.8], [15.4, 3, -3, 3, 0.8], [15.5, 3.3, -3.3, 3.3, 0.9], [15.8, 3.3, -3.3, 3.3, 0.9]], ['wall', 'trim', 'trim'], 6));
  k.window_([0, 13.2, -25], [0, 1], 3.6, 1.5, { mullions: 3, lit: true });
  for (let i = 0; i < 4; i++) k.unit_(6.2 + i * 1.7, 12.42, -21, 0);
  for (const [x, z] of [[7, -26], [9.5, -26]]) { lathe(['steel', 'blind', 'dark'], [x, 12.4, z], [[0.9, 0], [0.9, 1.3], [1.0, 1.4], [0.7, 1.9]], 14); tube('steel', [[x, 12.6, z - 0.9], [x, 12.6, z - 3], [3.2, 12.6, z - 3]], 0.12, 7); }
  // The entrance: a wing on four slanted legs, stairs, the red lamp and the board.
  k.door(-14, -13.92, 8, 2.8);
  k.wing(-14, 3.7, -13.6, -5.6, 15, 0.7);
  for (const s of [-1, 1]) for (const d of [-0.9, 0.9]) tube('conc', [[-14 + s * (6 - d * 0.2), 0, -6.8], [-14 + s * (6 + d * 0.9), 3.72, -6.9 + Math.abs(d) * 0.1]], 0.19, 9);
  for (let i = 0; i < 3; i++) house([[0, 5.4 - i * 0.5, -13.8, -9.4 - i * 0.45, 0.6], [0.05 + i * 0.09, 5.4 - i * 0.5, -13.8, -9.4 - i * 0.45, 0.6]], ['conc'], 5, -14);
  lathe(['dark', 'red-lamp', 'red-lamp', 'red-lamp'], [-14, 4.3, -5.3], [[0.2, 0], [0.26, 0.1], [0.5, 0.42], [0.44, 0.85], [0, 1.08]], 18);
  k.board(-14, 6.1, -12.55, 11.6, 1.3);
  // The tower.
  const T = [18, -30];
  lathe(['plinth', 'wall', 'trim', 'wall', 'trim', 'wall', 'trim', 'wall', 'trim', 'pane', 'glass', 'pane', 'trim', 'conc', 'roof'], [T[0], 0, T[1]], [[4, 0], [4, 1.2], [3.7, 5.6], [3.8, 5.9], [3.55, 10.4], [3.65, 10.7], [3.4, 14.6], [3.5, 14.9], [3.35, 17], [3.95, 17.6], [3.95, 18.4], [3.95, 19.4], [3.95, 20.2], [4.05, 20.8], [3.8, 21.6], [0, 21.9]], 28);
  for (let i = 0; i < 28; i += 2) { const a = (i / 28) * TURN; block('dark', [T[0] + 3.98 * Math.cos(a), 18.9, T[1] - 3.98 * Math.sin(a)], [0.05, 1.35, 0.06], 0.02, a); }
  for (let f = 0; f < 3; f++) for (let i = 0; i < 5; i++) { const a = -0.5 + (i - 2) * 0.62 + Math.PI * 1.5; const [y, r] = [2.6 + f * 4.7, 3.86 - f * 0.16]; k.window_([T[0] + r * Math.cos(a) * 0.985, y, T[1] - r * Math.sin(a) * 0.985], [Math.cos(a), -Math.sin(a)], 0.7, 1.9, { mullions: 0 }); }
  k.mast(T[0], T[1], 21.7, 38, 1.1);
  // The motor pool.
  at(40, -22, () => house([[0, 17, -8, 8, 0.7], [0.7, 17, -8, 8, 0.7], [0.75, 16.9, -7.9, 7.9, 0.7], [4.5, 16.9, -7.9, 7.9, 0.7], [4.55, 17.12, -8.12, 8.12, 0.7], [5.1, 17.12, -8.12, 8.12, 0.7]], ['plinth', 'plinth', 'wall', 'trim', 'trim'], 5));
  for (let i = 0; i < 5; i++) {
    const x = 40 - 17 + 6.8 * (i + 0.5);
    sheet('steel', (u, v) => { const a = lerp(Math.PI, 0, u); return [x + 3.42 * Math.cos(a), 5.05 + 1.15 * Math.sin(a), lerp(-30.2, -13.6, v)]; }, 12, 6);
    for (const z of [-30.2, -13.6]) for (let q = 0; q < 12; q++) { const [a, b] = [(q / 12) * Math.PI, ((q + 1) / 12) * Math.PI]; const f = [[x, 5.05, z], [x + 3.42 * Math.cos(a), 5.05 + 1.15 * Math.sin(a), z], [x + 3.42 * Math.cos(b), 5.05 + 1.15 * Math.sin(b), z]]; if (z < -20) f.reverse(); k.tri(z < -20 || q % 3 ? 'wall' : 'pane', ...f); }
    face('shutter', [x - 2.6, 0.05, -13.94], [x + 2.6, 0.05, -13.94], [x + 2.6, 4, -13.94], [x - 2.6, 4, -13.94]);
    for (const s of [-1, 1]) block(i % 2 ? 'yellow' : 'dark', [x + s * 2.72, 2, -13.86], [0.12, 2, 0.16], 0.05);
    block('dark', [x, 4.12, -13.86], [2.84, 0.13, 0.2], 0.05);
    block('steel', [x, 4.42, -13.75], [0.7, 0.09, 0.2], 0.05);
    quad('white-lamp', [x - 0.6, 4.32, -13.9], [x + 0.6, 4.32, -13.9], [x + 0.6, 4.32, -13.6], [x - 0.6, 4.32, -13.6]);
  }
  for (let i = 0; i < 9; i++) { const x = 23 + i * 4.25; quad('white', [x - 0.08, 0.06, -4.5], [x + 0.08, 0.06, -4.5], [x + 0.08, 0.06, -10], [x - 0.08, 0.06, -10]); }
  // The lot: fence, gate, gatehouse, the sign and its flags, lamps.
  for (const [a, b, c, d] of [[-70, -55, 70, -55], [-70, -55, -70, 55], [70, -55, 70, 55], [-70, 55, -9.6, 55], [9.6, 55, 70, 55]]) k.fence(a, b, c, d);
  for (const s of [-1, 1]) k.post(s * 9, 55, 2.6, 0.6);
  lathe(['dark', 'yellow'], [-8.1, 0, 55.6], [[0.22, 0], [0.22, 0.95], [0.14, 1.1]], 9);
  for (let i = 0; i < 8; i++) tube(i % 2 ? 'red-lamp' : 'white', [[-8.1, 1 + i, 55.6], [-8.1, 2 + i, 55.6]], 0.07, 7);
  at(13, 49, () => house([[0, 1.95, -1.95, 1.95, 0.6], [0.9, 1.95, -1.95, 1.95, 0.6], [0.95, 1.88, -1.88, 1.88, 0.6], [2.5, 1.88, -1.88, 1.88, 0.6], [2.6, 2.35, -2.35, 2.5, 0.9], [2.85, 2.35, -2.35, 2.5, 0.9], [3.1, 1.2, -1.2, 1.2, 0.6]], ['plinth', 'trim', (q, n) => (q % 7 === 0 ? 'dark' : 'cool'), 'conc', 'trim', 'roof'], 6));
  house([[0, 4.5, 51.2, 52.8, 0.5], [0.8, 4.5, 51.2, 52.8, 0.5], [0.95, 4.2, 51.4, 52.6, 0.4]], ['conc', 'conc'], 5, -18);
  k.board(-18, 1.95, 52.1, 7.8, 1.8);
  for (const x of [-34, -30, -26]) { lathe(['conc', 'steel', 'steel'], [x, 0, 45], [[0.3, 0], [0.3, 0.2], [0.075, 0.3], [0.045, 11]], 8); lathe('yellow', [x, 11, 45], [[0, 0], [0.09, 0.08], [0, 0.17]], 8); sheet(x === -30 ? 'white' : 'trim', (u, v) => [x + 0.06 + 2.2 * u, 10.7 - 1.4 * v + 0.12 * Math.sin(u * 5), 45 + 0.22 * Math.sin(u * 6 + v)], 10, 3); sheet(x === -30 ? 'white' : 'trim', (u, v) => [x + 0.06 + 2.2 * u, 10.7 - 1.4 * v + 0.12 * Math.sin(u * 5), 44.99 + 0.22 * Math.sin(u * 6 + v)], 10, 3, true); }
  for (const [x, z] of [[-55, 30], [0, 25], [55, 30], [55, -40]]) k.flood(x, z, 12, 1.7);
  k.save('police_hq', {
    size: [140.25, 38.5, 110.81],
    colliders: [box(0, -55, 140.2, 0.45, 0, 1.8), box(-70, 0, 0.45, 110.2, 0, 1.8), box(70, 0, 0.45, 110.2, 0, 1.8), box(-39.5, 55, 61.2, 0.45, 0, 1.8), box(39.5, 55, 61.2, 0.45, 0, 1.8), box(-9, 55, 1.2, 1.2, 0, 2.6), box(9, 55, 1.2, 1.2, 0, 2.6), box(13, 49, 4, 4, 0, 3.5), box(-18, 52, 9, 1.6, 0, 3), box(-55, 30, 0.4, 0.4, 0, 12), box(0, 25, 0.4, 0.4, 0, 12), box(55, 30, 0.4, 0.4, 0, 12), box(55, -40, 0.4, 0.4, 0, 12), box(-14, -24, 56, 22, 0, 13.6), box(-14, -6.8, 13, 1.2, 0, 3.6), box(18, -30, 8, 8, 0, 22), box(40, -22, 34, 16, 0, 6.2)],
    lights: [lamp(-14, 4.6, -4.6, [2.6, 0.25, 0.15], 14), lamp(-14, 3.2, -9.5, [1.6, 1.7, 1.9], 13, 1), lamp(-26, 14.5, -24, [0.5, 1.6, 0.8], 14), ...[26.4, 33.2, 40, 46.8, 53.6].map((x) => lamp(x, 4.3, -12.5, [1.4, 1.45, 1.6], 10, 1)), lamp(-18, 2, 54, [1.2, 1.35, 1.8], 8), lamp(-55, 11.8, 31.5, [1.5, 1.55, 1.7], 30, 1), lamp(0, 11.8, 26.5, [1.5, 1.55, 1.7], 30, 1), lamp(55, 11.8, 31.5, [1.5, 1.55, 1.7], 30, 1), lamp(55, 11.8, -38.5, [1.5, 1.55, 1.7], 30, 1)],
  });
}
