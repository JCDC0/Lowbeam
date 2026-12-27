/**
 * A small kit for models written as code: lofted sheets, bent tubes, turned bodies, houses with round corners, and the file the game loads
 * (assets/models/<name>.json). Parts without a `tex` get their surface from src/render/surface.js by their color. No blocks (P35-1).
 */
import fs from 'node:fs';

/** @typedef {number[]} V */
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const unit = (a) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); };
export const lerp = (a, b, t) => a + (b - a) * t;
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/**
 * @param {Record<string, { color: number, tex?: string, emissive?: boolean, tile?: number }>} MATS
 */
export function makeKit(MATS) {
  const parts = Object.fromEntries(Object.keys(MATS).map((k) => [k, { p: [], n: [], uv: [] }]));
  let [ox, oz] = [0, 0];
  /** Everything after it stands that much farther on. */
  const shift = (x, z) => { ox += x; oz += z; };
  function tri(m, a, b, c, na, nb, nc, uv) {
    if (ox || oz) [a, b, c] = [a, b, c].map((p) => [p[0] + ox, p[1], p[2] + oz]);
    const n = unit(cross(sub(b, a), sub(c, a)));
    if (!Number.isFinite(n[0]) || Math.hypot(...cross(sub(b, a), sub(c, a))) < 1e-7) return;
    parts[m].p.push(...a, ...b, ...c);
    parts[m].n.push(...(na || n), ...(nb || n), ...(nc || n));
    const tile = MATS[m].tile || 4;
    const lie = (p) => Math.abs(n[1]) > 0.7 ? [p[0] / tile, p[2] / tile] : Math.abs(n[0]) > Math.abs(n[2]) ? [p[2] / tile, p[1] / tile] : [p[0] / tile, p[1] / tile];
    parts[m].uv.push(...(uv ?? [...lie(a), ...lie(b), ...lie(c)]));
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
  function house(rings, mats, seg = 6, x = 0) {
    const ring = ([y, w, z0, z1, r]) => { const out = []; for (const [cx, cz, a0] of [[w - r, z1 - r, 0], [-w + r, z1 - r, 90], [-w + r, z0 + r, 180], [w - r, z0 + r, 270]]) for (let i = 0; i <= seg; i++) { const a = ((a0 + (i / seg) * 90) * Math.PI) / 180; out.push({ p: [x + cx + r * Math.cos(a), y, cz + r * Math.sin(a)], n: [Math.cos(a), 0.12, Math.sin(a)] }); } return out; };
    const R = rings.map(ring);
    for (let i = 1; i < R.length; i++) { const n = R[i].length; for (let k = 0; k < n; k++) { const l = (k + 1) % n; const mat = typeof mats[i - 1] === 'function' ? mats[i - 1](k, n) : mats[i - 1]; quad(mat, R[i - 1][l].p, R[i - 1][k].p, R[i][k].p, R[i][l].p, R[i - 1][l].n, R[i - 1][k].n, R[i][k].n, R[i][l].n); } }
    const top = R[R.length - 1]; const c = [x, top[0].p[1] + 0.06, (rings[rings.length - 1][2] + rings[rings.length - 1][3]) / 2]; for (let k = 0; k < top.length; k++) tri(mats[mats.length - 1] === 'glass' ? 'cabin' : mats[mats.length - 1], c, top[(k + 1) % top.length].p, top[k].p);
  }

  /** A picture on a board: from below left, against the clock. */
  function face(m, a, b, c, d) {
    tri(m, a, b, c, null, null, null, [0, 0, 1, 0, 1, 1]);
    tri(m, a, c, d, null, null, null, [0, 0, 1, 1, 0, 1]);
  }

  /** A block with every edge cut off by `cut`: middle, half sizes, turned by `yaw`. */
  function block(m, [x, y, z], [hx, hy, hz], cut = 0.04, yaw = 0) {
    const c = Math.min(cut, hx * 0.45, hy * 0.45, hz * 0.45);
    const [co, si] = [Math.cos(yaw), Math.sin(yaw)];
    const put = (p) => [x + p[0] * co + p[2] * si, y + p[1], z - p[0] * si + p[2] * co];
    const H = [hx, hy, hz];
    for (let q = 0; q < 3; q++) for (const s of [1, -1]) {
      const [u, v] = [(q + 1) % 3, (q + 2) % 3];
      const at = (a, b2) => { const p = [0, 0, 0]; p[q] = s * H[q]; p[u] = a * (H[u] - c); p[v] = b2 * (H[v] - c); return put(p); };
      const f = [at(-1, -1), at(1, -1), at(1, 1), at(-1, 1)];
      if (s < 0) f.reverse();
      quad(m, ...f);
    }
    if (c <= 0) return;
    for (let q = 0; q < 3; q++) for (const s of [1, -1]) for (const t of [1, -1]) {
      const [u, v] = [(q + 1) % 3, (q + 2) % 3];
      const at = (e, inU) => { const p = [0, 0, 0]; p[q] = e * (H[q] - c); p[u] = s * (H[u] - (inU ? 0 : c)); p[v] = t * (H[v] - (inU ? c : 0)); return put(p); };
      const f = [at(-1, true), at(1, true), at(1, false), at(-1, false)];
      if (s * t < 0) f.reverse();
      f.reverse();
      quad(m, ...f);
    }
    for (const a of [1, -1]) for (const b2 of [1, -1]) for (const d of [1, -1]) {
      const f = [[a * hx, b2 * (hy - c), d * (hz - c)], [a * (hx - c), b2 * hy, d * (hz - c)], [a * (hx - c), b2 * (hy - c), d * hz]].map(put);
      if (a * b2 * d < 0) f.reverse();
      tri(m, ...f);
    }
  }

  /** @param {string} name @param {{ size: number[], colliders: object[], lights: object[] }} o */
  function save(name, o) {
    const out = { name, size: o.size, materials: [], groups: [], position: [], normal: [], uv: [], colliders: o.colliders, lights: o.lights };
    const r3 = (v) => Math.round(v * 1000) / 1000;
    for (const [k, m] of Object.entries(MATS)) {
      const q = parts[k];
      if (!q.p.length) continue;
      out.groups.push({ material: out.materials.length, start: out.position.length / 3, count: q.p.length / 3 });
      out.materials.push({ name: k, color: m.color, tex: m.tex || '', emissive: !!m.emissive });
      for (let i = 0; i < q.p.length; i++) { out.position.push(r3(q.p[i])); out.normal.push(Math.round(q.n[i] * 100) / 100); }
      for (const v of q.uv) out.uv.push(m.tex ? r3(v) : 0);
    }
    fs.writeFileSync(new URL(`../assets/models/${name}.json`, import.meta.url), JSON.stringify(out));
    console.log(name, 'triangles', out.position.length / 9, 'materials', out.materials.length);
  }

  return { shift, tri, quad, sheet, tube, lathe, torus, house, face, block, save };
}
