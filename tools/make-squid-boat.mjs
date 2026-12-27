/**
 * Writes assets/models/kuro_squid_boat.json: an 18.6 m squid boat, its origin at the waterline, the bow to +z. Lofted, turned and bent parts only
 * (P35-1: no blocks). Run: node tools/make-squid-boat.mjs
 */
import fs from 'node:fs';

/** @typedef {number[]} V */
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); };
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

const MATS = {
  hull: { color: 0xdfe2e0 }, stripe: { color: 0x24508f }, red: { color: 0x7a2a22 }, rail: { color: 0x2a2624 }, deck: { color: 0x5a4a38 }, cabin: { color: 0xe6e6e0 }, trim: { color: 0x2f6f8f },
  glass: { color: 0x14222b }, steel: { color: 0x565e63 }, dark: { color: 0x26292c }, rope: { color: 0xa88a58 }, net: { color: 0x2f5a4c }, orange: { color: 0xd8602a }, buoy: { color: 0xe0b040 },
  beacon: { color: 0xff2a18, emissive: true }, bulb: { color: 0xf4fff6, emissive: true }, port: { color: 0xff4030, emissive: true }, star: { color: 0x40ff80, emissive: true },
};
const parts = Object.fromEntries(Object.keys(MATS).map((k) => [k, { p: [], n: [] }]));
function tri(m, a, b, c, na, nb, nc) {
  const n = unit(cross(sub(b, a), sub(c, a)));
  if (!Number.isFinite(n[0]) || Math.hypot(...cross(sub(b, a), sub(c, a))) < 1e-7) return;
  parts[m].p.push(...a, ...b, ...c);
  parts[m].n.push(...(na || n), ...(nb || n), ...(nc || n));
}
const quad = (m, a, b, c, d, na, nb, nc, nd) => { tri(m, a, b, c, na, nb, nc); tri(m, a, c, d, na, nc, nd); };

/** A surface over u and v in 0..1, smooth; `mat(u, v)` names the material of a patch. */
function sheet(mat, f, nu, nv, flip = false) {
  const e = 1e-3;
  const at = (u, v) => f(u, v);
  const nrm = (u, v) => { const du = sub(at(Math.min(1, u + e), v), at(Math.max(0, u - e), v)); const dv = sub(at(u, Math.min(1, v + e)), at(u, Math.max(0, v - e))); const n = unit(cross(du, dv)); return flip ? n.map((x) => -x) : n; };
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
    const q = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]].map(([a, b]) => [a / nu, b / nv]);
    if (flip) q.reverse();
    const m = typeof mat === 'string' ? mat : mat((i + 0.5) / nu, (j + 0.5) / nv);
    if (m) quad(m, ...q.map(([u, v]) => at(u, v)), ...q.map(([u, v]) => nrm(u, v)));
  }
}
/** A bent tube through points. */
function tube(m, pts, r, sides = 8) {
  const rings = pts.map((p, i) => {
    const t = unit(sub(pts[Math.min(pts.length - 1, i + 1)], pts[Math.max(0, i - 1)]));
    const s = unit(cross(Math.abs(t[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], t));
    const u = cross(t, s);
    return Array.from({ length: sides }, (_, k) => { const a = (k / sides) * 2 * Math.PI; const n = [0, 1, 2].map((q) => s[q] * Math.cos(a) + u[q] * Math.sin(a)); return { p: [0, 1, 2].map((q) => p[q] + n[q] * r), n }; });
  });
  for (let i = 1; i < rings.length; i++) for (let k = 0; k < sides; k++) { const l = (k + 1) % sides; const [a, b, c, d] = [rings[i - 1][k], rings[i - 1][l], rings[i][l], rings[i][k]]; quad(m, a.p, b.p, c.p, d.p, a.n, b.n, c.n, d.n); }
  for (const [ring, way] of [[rings[0], 1], [rings[rings.length - 1], -1]]) for (let k = 1; k + 1 < sides; k++) way > 0 ? tri(m, ring[0].p, ring[k + 1].p, ring[k].p) : tri(m, ring[0].p, ring[k].p, ring[k + 1].p);
}
/** A turned body: [radius, height] from below, about an axis through `o`; `axis` 'x' lays it on its side. */
function lathe(m, o, prof, sides = 12, axis = 'y') {
  const put = (r, y, a) => axis === 'y' ? [o[0] + r * Math.cos(a), o[1] + y, o[2] - r * Math.sin(a)] : [o[0] + y, o[1] + r * Math.cos(a), o[2] + r * Math.sin(a)];
  for (let i = 1; i < prof.length; i++) for (let k = 0; k < sides; k++) { const [a0, a1] = [(k / sides) * 2 * Math.PI, ((k + 1) / sides) * 2 * Math.PI]; const [p, q] = [prof[i - 1], prof[i]]; const mm = Array.isArray(m) ? m[i - 1] : m; const s = unit([q[1] - p[1], p[0] - q[0], 0]); const nn = (a) => sub(put(s[0], s[1], a), put(0, 0, a)); quad(mm, put(p[0], p[1], a0), put(p[0], p[1], a1), put(q[0], q[1], a1), put(q[0], q[1], a0), nn(a0), nn(a1), nn(a1), nn(a0)); }
}
function torus(m, o, R, r, face, n = 14, k = 7) {
  sheet(m, (u, v) => { const [a, b] = [u * 2 * Math.PI, v * 2 * Math.PI]; const q = (R + r * Math.cos(b)); const h = r * Math.sin(b); return face === 'x' ? [o[0] + h, o[1] + q * Math.cos(a), o[2] + q * Math.sin(a)] : face === 'y' ? [o[0] + q * Math.sin(a), o[1] + h, o[2] + q * Math.cos(a)] : [o[0] + q * Math.cos(a), o[1] + q * Math.sin(a), o[2] + h]; }, n, k);
}
/** A house with round corners: rings of [y, half width, z back, z front, corner radius], a material for each storey between them. */
function house(rings, mats, seg = 6) {
  const ring = ([y, w, z0, z1, r]) => { const out = []; for (const [cx, cz, a0] of [[w - r, z1 - r, 0], [-w + r, z1 - r, 90], [-w + r, z0 + r, 180], [w - r, z0 + r, 270]]) for (let i = 0; i <= seg; i++) { const a = ((a0 + (i / seg) * 90) * Math.PI) / 180; out.push({ p: [cx + r * Math.cos(a), y, cz + r * Math.sin(a)], n: [Math.cos(a), 0.12, Math.sin(a)] }); } return out; };
  const R = rings.map(ring);
  for (let i = 1; i < R.length; i++) { const n = R[i].length; for (let k = 0; k < n; k++) { const l = (k + 1) % n; const mat = typeof mats[i - 1] === 'function' ? mats[i - 1](k, n) : mats[i - 1]; quad(mat, R[i - 1][l].p, R[i - 1][k].p, R[i][k].p, R[i][l].p, R[i - 1][l].n, R[i - 1][k].n, R[i][k].n, R[i][l].n); } }
  const top = R[R.length - 1]; const c = [0, top[0].p[1] + 0.06, (rings[rings.length - 1][2] + rings[rings.length - 1][3]) / 2]; for (let k = 0; k < top.length; k++) tri(mats[mats.length - 1] === 'glass' ? 'cabin' : mats[mats.length - 1], c, top[(k + 1) % top.length].p, top[k].p);
}

// The hull.
const zOf = (u) => lerp(-9, 8.7, u);
const sheer = (z) => 1.62 + 1.55 * Math.pow(Math.max(0, z) / 8.7, 2.1) + 0.3 * Math.pow(Math.max(0, -z) / 9, 2);
const beam = (z) => 2.12 * (z > 0.5 ? Math.sqrt(Math.max(0, 1 - Math.pow((z - 0.5) / 8.25, 2.6))) : 1 - 0.13 * Math.pow((0.5 - z) / 9.5, 2.2));
function side(sign) {
  return (u, v) => {
    const z = zOf(u);
    const bow = Math.max(0, (z - 1) / 7.7);
    const y = lerp(-1.1 + 0.75 * bow * bow, sheer(z), v);
    const open = lerp(0.16 + 0.84 * Math.pow(v, 0.32), 0.04 + 0.96 * Math.pow(v, 1.25), Math.pow(bow, 0.8));
    return [sign * beam(z) * open, y, z + 0.95 * Math.pow(bow, 3) * v];
  };
}
const paint = (u, v) => { const [, y] = side(1)(u, v); const top = sheer(zOf(u)); return y < 0.16 ? 'red' : y > top - 0.42 && y < top - 0.16 ? 'stripe' : 'hull'; };
sheet(paint, side(1), 34, 16, true);
sheet(paint, side(-1), 34, 16);
sheet('hull', (u, v) => { const a = side(1)(0, v); return [lerp(-a[0], a[0], u), a[1], -9 - 0.22 * Math.sin(u * Math.PI)]; }, 8, 10, true);
const inner = (sign) => (u, v) => { const p = side(sign)(u * 0.985, 1); const top = p[1]; return [p[0] - sign * 0.1, lerp(top, deckAt(p[2]), v), p[2] - 0.05]; };
function deckAt(z) { return 0.86 + 1.0 * Math.pow(Math.max(0, z) / 8.7, 2.2); }
sheet('cabin', inner(1), 34, 2);
sheet('cabin', inner(-1), 34, 2, true);
sheet('deck', (u, v) => { const p = inner(1)(u, 1); return [lerp(-p[0], p[0], v), p[1] + 0.05 * Math.sin(v * Math.PI), p[2]]; }, 34, 8);
for (const s of [1, -1]) {
  tube('rail', Array.from({ length: 33 }, (_, i) => { const p = side(s)(i / 32, 1); return [p[0], p[1] + 0.03, p[2]]; }), 0.09, 7);
  tube('rail', Array.from({ length: 27 }, (_, i) => { const p = side(s)(i / 32, 0.74); return [p[0] + s * 0.03, p[1], p[2]]; }), 0.06, 6);
}
tube('rail', [[-1.8, 1.95, -9.05], [-0.9, 1.95, -9.2], [0, 1.95, -9.24], [0.9, 1.95, -9.2], [1.8, 1.95, -9.05]], 0.09, 7);

// The wheelhouse: a low house with a raked bridge on it, windows all round the front, a visor.
const pane = (k, n) => { const f = k / n; return k % 7 === 0 || (f > 0.56 && f < 0.7) ? 'cabin' : 'glass'; };
house([[0.8, 1.5, -6.9, -1.4, 0.45], [1.15, 1.5, -6.9, -1.4, 0.45], [1.3, 1.46, -6.88, -1.42, 0.45], [2.55, 1.42, -6.8, -1.5, 0.45], [2.68, 1.55, -6.9, -1.35, 0.5], [2.76, 1.5, -6.85, -1.4, 0.5]], ['trim', 'trim', 'cabin', 'cabin', 'cabin']);
house([[2.7, 1.28, -5.4, -1.75, 0.5], [3.28, 1.26, -5.36, -1.72, 0.5], [3.98, 1.18, -5.2, -1.38, 0.48], [4.06, 1.18, -5.2, -1.36, 0.48], [4.1, 1.42, -5.5, -1.0, 0.6], [4.2, 1.42, -5.5, -1.0, 0.6], [4.3, 1.2, -5.2, -1.25, 0.6]], ['cabin', pane, 'cabin', 'trim', 'cabin', 'cabin']);
for (const s of [1, -1]) { for (const z of [-5.7, -4.4, -3.1]) { torus('steel', [s * 1.45, 1.98, z], 0.21, 0.04, 'x', 14, 6); lathe('glass', [s * 1.43, 1.98, z], [[0.2, 0], [0.12, s * 0.03], [0, s * 0.035]], 14, 'x'); } }
tube('steel', [[0, 4.3, -3.6], [0, 5.6, -3.65], [0, 8.1, -3.75]], 0.075, 8);
for (const y of [5.4, 6.3, 7.2]) tube('steel', [[-0.75 + (y - 5.4) * 0.2, y, -3.68], [0.75 - (y - 5.4) * 0.2, y, -3.68]], 0.03, 6);
tube('dark', [[-0.8, 5.05, -2.9], [0.8, 5.05, -2.9]], 0.085, 8);
lathe('cabin', [0, 4.28, -2.9], [[0.24, 0], [0.24, 0.3], [0.16, 0.42], [0.09, 0.66], [0, 0.7]], 12);
lathe('steel', [-0.75, 4.25, -4.5], [[0.2, 0], [0.2, 1.1], [0.26, 1.16], [0.26, 1.32], [0.14, 1.36]], 12);
lathe('beacon', [0, 8.1, -3.75], [[0.04, 0], [0.11, 0.05], [0.11, 0.18], [0, 0.26]], 10);
lathe('port', [-1.38, 4.42, -1.9], [[0.05, 0], [0.09, 0.04], [0.09, 0.15], [0, 0.2]], 8);
lathe('star', [1.38, 4.42, -1.9], [[0.05, 0], [0.09, 0.04], [0.09, 0.15], [0, 0.2]], 8);
torus('orange', [0, 3.0, -1.64], 0.3, 0.075, 'z', 18, 8);

// The rack of lamps: bent frames, two rails, wires, and the bulbs in their caps.
const railY = (z) => 5.02 + 0.32 * Math.pow(Math.abs(z) / 8, 2);
for (const z of [7.2, 3.4, -0.6, -7.9]) tube('steel', [[-1.7 * clamp(beam(z) / 2.1, 0.5, 1), sheer(z), z], [-1.62 * clamp(beam(z) / 2.1, 0.5, 1), 3.6, z], [-1.1, railY(z) - 0.05, z], [0, railY(z) + 0.18, z], [1.1, railY(z) - 0.05, z], [1.62 * clamp(beam(z) / 2.1, 0.5, 1), 3.6, z], [1.7 * clamp(beam(z) / 2.1, 0.5, 1), sheer(z), z]], 0.06, 8);
for (const x of [-1.1, 1.1]) {
  tube('steel', Array.from({ length: 13 }, (_, i) => { const z = lerp(-8.2, 7.6, i / 12); return [x, railY(z), z]; }), 0.045, 7);
  tube('dark', Array.from({ length: 25 }, (_, i) => { const z = lerp(-8.1, 7.5, i / 24); return [x + 0.05, railY(z) - 0.05 - (i % 2) * 0.05, z]; }), 0.016, 4);
  for (let i = 0; i < 15; i++) {
    const z = lerp(-7.6, 7.0, i / 14);
    const y = railY(z);
    lathe(['dark', 'steel', 'steel'], [x, y - 0.27, z], [[0.075, 0], [0.085, 0.1], [0.05, 0.2], [0.02, 0.26]], 7);
    lathe('bulb', [x, y - 0.72, z], [[0, 0], [0.13, 0.06], [0.165, 0.2], [0.07, 0.46]], 8);
  }
}

// The jigging drums along the rails, each with its two reels and the roller outboard.
for (const s of [1, -1]) for (const z of [5.0, 3.2, 1.4, -0.2]) {
  const p = side(s)((z + 9) / 17.7, 1);
  lathe('trim', [p[0] - s * 0.34 - 0.16, p[1] + 0.42, z], [[0, 0], [0.13, 0], [0.13, 0.32], [0, 0.32]], 10, 'x');
  for (const d of [-0.42, 0.42]) sheet('orange', (u, v) => { const [a, b] = [u * 2 * Math.PI, v * Math.PI]; return [p[0] - s * 0.18 + 0.1 * Math.cos(b), p[1] + 0.42 + 0.3 * Math.sin(b) * Math.sin(a), z + d + 0.2 * Math.sin(b) * Math.cos(a)]; }, 12, 5);
  tube('steel', [[p[0] - s * 0.3, p[1] + 0.05, z], [p[0] + s * 0.3, p[1] + 0.34, z]], 0.035, 6);
  tube('steel', [[p[0] + s * 0.72, p[1] + 0.22, z - 0.62], [p[0] + s * 0.72, p[1] + 0.22, z + 0.62]], 0.05, 8);
  for (const d of [-0.5, 0.5]) tube('steel', [[p[0], p[1] + 0.05, z + d], [p[0] + s * 0.72, p[1] + 0.22, z + d]], 0.025, 5);
}

// Foredeck: hatch, winch, anchor, coils, nets, buoys. Fenders outside.
house([[deckAt(2.2), 0.95, 1.2, 3.6, 0.2], [deckAt(2.2) + 0.34, 0.92, 1.22, 3.58, 0.2], [deckAt(2.2) + 0.42, 0.8, 1.35, 3.45, 0.2]], ['trim', 'deck'], 4);
lathe('steel', [-0.75, deckAt(5.6) + 0.5, 5.6], [[0.34, 0], [0.34, 0.06], [0.17, 0.1], [0.17, 1.4], [0.34, 1.44], [0.34, 1.5], [0, 1.5]], 14, 'x');
for (const x of [-0.55, 0.55]) lathe('rope', [x - 0.3, deckAt(5.6) + 0.5, 5.6], [[0.17, 0], [0.26, 0.04], [0.26, 0.56], [0.17, 0.6]], 14, 'x');
for (const x of [-0.85, 0.85]) sheet('dark', (u, v) => [x + (v - 0.5) * 0.12, deckAt(5.6) + 0.78 * Math.sin(u * Math.PI), 5.6 + 0.5 * Math.cos(u * Math.PI)], 10, 1);
tube('dark', [[0, sheer(8.2) + 0.2, 7.6], [0, sheer(8.6) + 0.18, 9.2], [0, sheer(8.6) - 0.35, 9.72]], 0.05, 7);
tube('dark', [[-0.4, sheer(8.6) - 0.45, 9.45], [-0.16, sheer(8.6) - 0.72, 9.66], [0, sheer(8.6) - 0.76, 9.7], [0.16, sheer(8.6) - 0.72, 9.66], [0.4, sheer(8.6) - 0.45, 9.45]], 0.055, 7);
for (const s of [1, -1]) {
  const top = Array.from({ length: 12 }, (_, i) => { const p = side(s)(lerp(0.74, 0.985, i / 11), 1); return [p[0] * 0.97, p[1] + 0.72, p[2]]; });
  tube('steel', top, 0.03, 6);
  for (let i = 0; i < 12; i += 2) tube('steel', [[top[i][0], top[i][1] - 0.7, top[i][2]], top[i]], 0.024, 5);
}
for (const [x, z, r] of [[-0.9, 4.4, 0.36], [0.95, -7.9, 0.42]]) for (let i = 0; i < 4; i++) torus('rope', [x, deckAt(z) + 0.1 + i * 0.09, z], r - i * 0.035, 0.05, 'y', 16, 5);
sheet('net', (u, v) => { const [a, r] = [u * 2 * Math.PI, v]; const lump = 0.62 * (1 - r * r) * (0.8 + 0.2 * Math.sin(a * 3) + 0.12 * Math.sin(a * 7 + r * 9)); return [-0.45 + (1.0 + 0.12 * Math.sin(a * 5)) * r * Math.cos(a), 0.9 + lump, -7.9 - (0.7 + 0.1 * Math.cos(a * 4)) * r * Math.sin(a)]; }, 18, 6);
for (const [x, y, z] of [[0.1, 1.42, -7.75], [-0.7, 1.4, -8.2], [-1.05, 1.24, -7.6]]) sheet('buoy', (u, v) => { const [a, b] = [u * 2 * Math.PI, v * Math.PI]; return [x + 0.17 * Math.sin(b) * Math.cos(a), y + 0.17 * Math.cos(b), z + 0.17 * Math.sin(b) * Math.sin(a)]; }, 10, 7);
for (const s of [1, -1]) for (const z of [-7.4, -4.8, -2.2, 0.6]) { const p = side(s)((z + 9) / 17.7, 0.72); torus('dark', [p[0] + s * 0.13, p[1] - 0.12, z], 0.27, 0.11, 'x', 16, 8); tube('rope', [[p[0] + s * 0.12, p[1] + 0.2, z], [p[0] + s * 0.04, sheer(z) + 0.05, z]], 0.018, 4); }

const out = { name: 'kuro_squid_boat', size: [5.6, 9.45, 18.9], materials: [], groups: [], position: [], normal: [], uv: [], colliders: [{ x: 0, z: 0, hx: 2.15, hz: 9, y0: -1, y1: 5 }],
  lights: [{ x: 0, y: 4.6, z: 3, c: [2, 2.2, 2], range: 24, spot: 0 }, { x: 0, y: 4.6, z: -6.5, c: [1.6, 1.8, 1.65], range: 20, spot: 0 }] };
const r3 = (v) => Math.round(v * 1000) / 1000;
for (const [k, m] of Object.entries(MATS)) {
  const q = parts[k];
  if (!q.p.length) continue;
  out.groups.push({ material: out.materials.length, start: out.position.length / 3, count: q.p.length / 3 });
  out.materials.push({ name: k, color: m.color, tex: '', emissive: !!m.emissive });
  for (let i = 0; i < q.p.length; i++) { out.position.push(r3(q.p[i])); out.normal.push(Math.round(q.n[i] * 100) / 100); }
  for (let i = 0; i < q.p.length; i += 3) out.uv.push(0, 0);
}
fs.writeFileSync(new URL('../assets/models/kuro_squid_boat.json', import.meta.url), JSON.stringify(out));
console.log('triangles', out.position.length / 9, 'materials', out.materials.length);
