/**
 * Pure low-poly geometry fittings built directly on a MeshBuilder (no three, no DOM).
 * Every closed part winds counter-clockwise when viewed from outside.
 */

/** @typedef {[number, number, number]} V3 */
/**
 * @typedef {{
 *   tri: (key: string, a: V3, b: V3, c: V3, ua?: [number, number], ub?: [number, number], uc?: [number, number]) => any,
 *   quad: (key: string, a: V3, b: V3, c: V3, d: V3, uv?: number[]) => any,
 *   setColor: (c: number | string) => any,
 *   color?: any
 * }} Builder
 */

/** @param {V3} a @param {V3} b @returns {V3} */
function sub(a, b) {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

/** @param {V3} a @param {V3} b @returns {number} */
function dot(a, b) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

/** @param {V3} a @param {V3} b @returns {V3} */
function cross(a, b) {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

/** @param {V3} v @returns {V3} */
function norm(v) {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}

/**
 * Projects a ring of points around an axis tangent `t` using a right-handed frame `(u, v, t)` where `u x v = t`.
 * @param {V3} u @param {V3} t @returns {V3}
 */
function frameV(t, u) {
  return cross(t, u);
}

/**
 * Connects successive same-length vertex rings with outward quads.
 * Rings must wind counter-clockwise when looking along the sweep direction from ring 0 toward ring k.
 * @param {Builder} b @param {string} key @param {V3[][]} rings
 * @param {{ closed?: boolean, capStart?: boolean, capEnd?: boolean, capKey?: string, uvU?: [number, number], uvV?: [number, number], flip?: boolean }} [opts]
 */
export function loftRings(b, key, rings, opts = {}) {
  const {
    closed = true,
    capStart = false,
    capEnd = false,
    capKey = key,
    uvU = [0, 1],
    uvV = [0, 1],
    flip = false,
  } = opts;
  if (rings.length < 2) return b;
  const n = rings[0].length;
  const segs = closed ? n : n - 1;
  const vSpan = uvV[1] - uvV[0];
  const uSpan = uvU[1] - uvU[0];
  for (let k = 0; k < rings.length - 1; k++) {
    const A = rings[k];
    const B = rings[k + 1];
    const v0 = uvV[0] + (k / (rings.length - 1)) * vSpan;
    const v1 = uvV[0] + ((k + 1) / (rings.length - 1)) * vSpan;
    for (let i = 0; i < segs; i++) {
      const j = (i + 1) % n;
      const u0 = uvU[0] + (i / segs) * uSpan;
      const u1 = uvU[0] + ((i + 1) / segs) * uSpan;
      if (flip) b.quad(key, A[i], B[i], B[j], A[j], [u0, v0, u1, v1]);
      else b.quad(key, A[i], A[j], B[j], B[i], [u0, v0, u1, v1]);
    }
  }
  if (capStart && closed && n >= 3) {
    const A = rings[0];
    for (let i = 1; i < n - 1; i++) {
      if (flip) b.tri(capKey, A[0], A[i], A[i + 1], [0.5, 0.5], [i / n, 0], [(i + 1) / n, 0]);
      else b.tri(capKey, A[0], A[i + 1], A[i], [0.5, 0.5], [(i + 1) / n, 0], [i / n, 0]);
    }
  }
  if (capEnd && closed && n >= 3) {
    const B = rings[rings.length - 1];
    for (let i = 1; i < n - 1; i++) {
      if (flip) b.tri(capKey, B[0], B[i + 1], B[i], [0.5, 0.5], [(i + 1) / n, 1], [i / n, 1]);
      else b.tri(capKey, B[0], B[i], B[i + 1], [0.5, 0.5], [i / n, 1], [(i + 1) / n, 1]);
    }
  }
  return b;
}

/**
 * Vertical n-sided tapered post from `y0` (radius `r0`) to `y1` (radius `r1`).
 * Supports optional top lean (`topDx`, `topDz`), slanted cut top (`topTilt`), and end caps.
 * @param {Builder} b @param {string} key
 * @param {number} x @param {number} y0 @param {number} z @param {number} y1
 * @param {number} r0 @param {number} r1 @param {number} [sides]
 * @param {{ capBottom?: boolean, capTop?: boolean, capKey?: string, yaw?: number, uvV?: [number, number], topDx?: number, topDz?: number, topTilt?: number }} [opts]
 */
export function taperedPost(b, key, x, y0, z, y1, r0, r1, sides = 8, opts = {}) {
  const {
    capBottom = false,
    capTop = false,
    capKey = key,
    yaw = 0,
    uvV = [0, 1],
    topDx = 0,
    topDz = 0,
    topTilt = 0,
  } = opts;
  /** @type {V3[]} */
  const bot = [];
  /** @type {V3[]} */
  const top = [];
  /** @type {[number, number][]} */
  const trig = [];
  for (let i = 0; i < sides; i++) {
    const a = yaw + (i / sides) * Math.PI * 2;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    trig.push([ca, sa]);
    bot.push([x + ca * r0, y0, z + sa * r0]);
    top.push([x + topDx + ca * r1, y1 + Math.cos(a - yaw) * topTilt, z + topDz + sa * r1]);
  }
  for (let i = 0; i < sides; i++) {
    const j = (i + 1) % sides;
    const u0 = i / sides;
    const u1 = (i + 1) / sides;
    if (r1 <= 1e-6) {
      b.tri(key, bot[i], top[0], bot[j], [u0, uvV[0]], [(u0 + u1) * 0.5, uvV[1]], [u1, uvV[0]]);
    } else if (r0 <= 1e-6) {
      b.tri(key, bot[0], top[i], top[j], [(u0 + u1) * 0.5, uvV[0]], [u0, uvV[1]], [u1, uvV[1]]);
    } else {
      b.quad(key, bot[i], top[i], top[j], bot[j], [u0, uvV[0], u1, uvV[1]]);
    }
  }
  if (capTop && r1 > 1e-6 && sides >= 3) {
    for (let i = 1; i < sides - 1; i++) {
      b.tri(
        capKey,
        top[0],
        top[i + 1],
        top[i],
        [0.5 + trig[0][0] * 0.5, 0.5 + trig[0][1] * 0.5],
        [0.5 + trig[i + 1][0] * 0.5, 0.5 + trig[i + 1][1] * 0.5],
        [0.5 + trig[i][0] * 0.5, 0.5 + trig[i][1] * 0.5],
      );
    }
  }
  if (capBottom && r0 > 1e-6 && sides >= 3) {
    for (let i = 1; i < sides - 1; i++) {
      b.tri(
        capKey,
        bot[0],
        bot[i],
        bot[i + 1],
        [0.5 + trig[0][0] * 0.5, 0.5 + trig[0][1] * 0.5],
        [0.5 + trig[i][0] * 0.5, 0.5 + trig[i][1] * 0.5],
        [0.5 + trig[i + 1][0] * 0.5, 0.5 + trig[i + 1][1] * 0.5],
      );
    }
  }
  return b;
}

/**
 * Sweeps an n-sided circular tube through 3D points `pts` with parallel-transport frames.
 * `radii` may be a constant radius or one radius per point.
 * @param {Builder} b @param {string} key @param {V3[]} pts @param {number | number[]} radii @param {number} [sides]
 * @param {{ capStart?: boolean, capEnd?: boolean, capKey?: string, twist?: number, uvScale?: number }} [opts]
 */
export function bentTube(b, key, pts, radii, sides = 8, opts = {}) {
  const { capStart = false, capEnd = false, capKey = key, twist = 0, uvScale = 0 } = opts;
  const count = pts.length;
  if (count < 2) return b;
  const radAt = (/** @type {number} */ k) => (Array.isArray(radii) ? radii[k] : radii);
  /** @type {V3[]} */
  const tangents = [];
  for (let k = 0; k < count; k++) {
    if (k === 0) tangents.push(norm(sub(pts[1], pts[0])));
    else if (k === count - 1) tangents.push(norm(sub(pts[count - 1], pts[count - 2])));
    else {
      const t0 = norm(sub(pts[k], pts[k - 1]));
      const t1 = norm(sub(pts[k + 1], pts[k]));
      const sum = /** @type {V3} */ ([t0[0] + t1[0], t0[1] + t1[1], t0[2] + t1[2]]);
      tangents.push(Math.hypot(sum[0], sum[1], sum[2]) > 1e-4 ? norm(sum) : t1);
    }
  }
  const t0 = tangents[0];
  const ref = /** @type {V3} */ (Math.abs(t0[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]);
  let u = norm(cross(ref, t0));
  /** @type {V3[][]} */
  const rings = [];
  let len = 0;
  /** @type {number[]} */
  const dists = [0];
  for (let k = 0; k < count; k++) {
    const t = tangents[k];
    if (k > 0) {
      const d = dot(u, t);
      const proj = /** @type {V3} */ ([u[0] - t[0] * d, u[1] - t[1] * d, u[2] - t[2] * d]);
      if (Math.hypot(proj[0], proj[1], proj[2]) > 1e-4) {
        u = norm(proj);
      } else {
        const fb = /** @type {V3} */ (Math.abs(t[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]);
        u = norm(cross(fb, t));
      }
      len += Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1], pts[k][2] - pts[k - 1][2]);
      dists.push(len);
    }
    const v = frameV(t, u);
    const r = radAt(k);
    const p = pts[k];
    /** @type {V3[]} */
    const ring = [];
    for (let i = 0; i < sides; i++) {
      const a = twist + (i / sides) * Math.PI * 2;
      const ca = Math.cos(a) * r;
      const sa = Math.sin(a) * r;
      ring.push([p[0] + u[0] * ca + v[0] * sa, p[1] + u[1] * ca + v[1] * sa, p[2] + u[2] * ca + v[2] * sa]);
    }
    rings.push(ring);
  }
  const vEnd = uvScale ? len * uvScale : 1;
  for (let k = 0; k < count - 1; k++) {
    const A = rings[k];
    const B = rings[k + 1];
    const v0 = len > 1e-6 ? (dists[k] / len) * vEnd : 0;
    const v1 = len > 1e-6 ? (dists[k + 1] / len) * vEnd : vEnd;
    for (let i = 0; i < sides; i++) {
      const j = (i + 1) % sides;
      b.quad(key, A[i], A[j], B[j], B[i], [i / sides, v0, (i + 1) / sides, v1]);
    }
  }
  if (capStart && radAt(0) > 1e-6 && sides >= 3) {
    const A = rings[0];
    for (let i = 1; i < sides - 1; i++) {
      b.tri(capKey, A[0], A[i + 1], A[i], [0.5, 0.5], [(i + 1) / sides, 0], [i / sides, 0]);
    }
  }
  if (capEnd && radAt(count - 1) > 1e-6 && sides >= 3) {
    const B = rings[count - 1];
    for (let i = 1; i < sides - 1; i++) {
      b.tri(capKey, B[0], B[i], B[i + 1], [0.5, 0.5], [i / sides, 1], [(i + 1) / sides, 1]);
    }
  }
  return b;
}

/**
 * Capsule (stadium-shaped) plate lying in the XY plane with depth `d` along Z.
 * Each semicircular end uses `steps` segments.
 * @param {Builder} b @param {string} key
 * @param {number} cx @param {number} cy @param {number} cz
 * @param {number} w @param {number} h @param {number} d @param {number} [steps]
 * @param {{ front?: boolean, back?: boolean, sides?: boolean, uvScale?: number }} [opts]
 */
export function capsulePlate(b, key, cx, cy, cz, w, h, d, steps = 6, opts = {}) {
  const { front = true, back = true, sides = true, uvScale = 0 } = opts;
  const r = h * 0.5;
  const sx = Math.max(0, w * 0.5 - r);
  const z0 = cz - d * 0.5;
  const z1 = cz + d * 0.5;
  /** @type {[number, number][]} */
  const outline = [];
  for (let i = 0; i <= steps; i++) {
    const a = -Math.PI * 0.5 + (i / steps) * Math.PI;
    outline.push([cx + sx + Math.cos(a) * r, cy + Math.sin(a) * r]);
  }
  for (let i = 0; i <= steps; i++) {
    const a = Math.PI * 0.5 + (i / steps) * Math.PI;
    outline.push([cx - sx + Math.cos(a) * r, cy + Math.sin(a) * r]);
  }
  const n = outline.length;
  const uv2 = (/** @type {number} */ px, /** @type {number} */ py) => /** @type {[number, number]} */ (
    uvScale ? [(px - cx) * uvScale + 0.5, (py - cy) * uvScale + 0.5] : [(px - cx) / Math.max(w, 1e-4) + 0.5, (py - cy) / Math.max(h, 1e-4) + 0.5]
  );
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const p0 = outline[i];
    const p1 = outline[j];
    if (sides) {
      b.quad(key, [p0[0], p0[1], z0], [p1[0], p1[1], z0], [p1[0], p1[1], z1], [p0[0], p0[1], z1], [i / n, 0, (i + 1) / n, 1]);
    }
    if (front) {
      b.tri(key, [cx, cy, z1], [p0[0], p0[1], z1], [p1[0], p1[1], z1], [0.5, 0.5], uv2(p0[0], p0[1]), uv2(p1[0], p1[1]));
    }
    if (back) {
      b.tri(key, [cx, cy, z0], [p1[0], p1[1], z0], [p0[0], p0[1], z0], [0.5, 0.5], uv2(p1[0], p1[1]), uv2(p0[0], p0[1]));
    }
  }
  return b;
}

/**
 * Generates an 8-point chamfered rectangle ring in XZ, CCW when viewed from above so extruding upward winds outward.
 * @param {number} cx @param {number} cz @param {number} hx @param {number} hz @param {number} ch
 * @returns {[number, number][]}
 */
function octRing(cx, cz, hx, hz, ch) {
  const c = Math.min(ch, hx * 0.45, hz * 0.45);
  return [
    [cx - hx + c, cz + hz],
    [cx + hx - c, cz + hz],
    [cx + hx, cz + hz - c],
    [cx + hx, cz - hz + c],
    [cx + hx - c, cz - hz],
    [cx - hx + c, cz - hz],
    [cx - hx, cz - hz + c],
    [cx - hx, cz + hz - c],
  ];
}

/**
 * Axis-aligned box centered at `(cx, cy, cz)` with vertical 45-degree corner cuts `ch`
 * and optional top/bottom horizontal chamfers (`topBevel`, `bottomBevel`).
 * @param {Builder} b @param {string} key
 * @param {number} cx @param {number} cy @param {number} cz
 * @param {number} sx @param {number} sy @param {number} sz @param {number} [ch]
 * @param {{ top?: boolean, bottom?: boolean, topBevel?: number, bottomBevel?: number, uvScale?: number }} [opts]
 */
export function chamferBox(b, key, cx, cy, cz, sx, sy, sz, ch = 0.03, opts = {}) {
  const { top = true, bottom = false, topBevel = 0, bottomBevel = 0, uvScale = 0 } = opts;
  const hx = sx * 0.5;
  const hz = sz * 0.5;
  const y0 = cy - sy * 0.5;
  const y1 = cy + sy * 0.5;
  const tb = Math.min(topBevel, sy * 0.35, hx * 0.45, hz * 0.45);
  const bb = Math.min(bottomBevel, sy * 0.35, hx * 0.45, hz * 0.45);
  const c = Math.min(ch, hx * 0.45, hz * 0.45);
  const outer = octRing(cx, cz, hx, hz, c);
  /** @type {{ y: number, pts: [number, number][] }[]} */
  const levels = [];
  if (bb > 1e-5) levels.push({ y: y0, pts: octRing(cx, cz, hx - bb, hz - bb, Math.max(c * 0.6, 1e-4)) });
  levels.push({ y: y0 + bb, pts: outer });
  levels.push({ y: y1 - tb, pts: outer });
  if (tb > 1e-5) levels.push({ y: y1, pts: octRing(cx, cz, hx - tb, hz - tb, Math.max(c * 0.6, 1e-4)) });

  for (let k = 0; k < levels.length - 1; k++) {
    const L0 = levels[k];
    const L1 = levels[k + 1];
    const v0 = uvScale ? L0.y * uvScale : k / (levels.length - 1);
    const v1 = uvScale ? L1.y * uvScale : (k + 1) / (levels.length - 1);
    for (let i = 0; i < 8; i++) {
      const j = (i + 1) % 8;
      const a0 = L0.pts[i];
      const b0 = L0.pts[j];
      const uLen = uvScale ? Math.hypot(b0[0] - a0[0], b0[1] - a0[1]) * uvScale : 1 / 8;
      const u0 = uvScale ? 0 : i / 8;
      b.quad(
        key,
        [a0[0], L0.y, a0[1]],
        [b0[0], L0.y, b0[1]],
        [L1.pts[j][0], L1.y, L1.pts[j][1]],
        [L1.pts[i][0], L1.y, L1.pts[i][1]],
        [u0, v0, u0 + uLen, v1],
      );
    }
  }
  const uvTop = (/** @type {[number, number]} */ p) => /** @type {[number, number]} */ (
    uvScale ? [(p[0] - cx) * uvScale + 0.5, (p[1] - cz) * uvScale + 0.5] : [0.5 + (p[0] - cx) / Math.max(sx, 1e-4), 0.5 + (p[1] - cz) / Math.max(sz, 1e-4)]
  );
  if (top) {
    const T = levels[levels.length - 1];
    for (let i = 1; i < 7; i++) {
      b.tri(key, [T.pts[0][0], T.y, T.pts[0][1]], [T.pts[i][0], T.y, T.pts[i][1]], [T.pts[i + 1][0], T.y, T.pts[i + 1][1]], uvTop(T.pts[0]), uvTop(T.pts[i]), uvTop(T.pts[i + 1]));
    }
  }
  if (bottom) {
    const B = levels[0];
    for (let i = 1; i < 7; i++) {
      b.tri(key, [B.pts[0][0], B.y, B.pts[0][1]], [B.pts[i + 1][0], B.y, B.pts[i + 1][1]], [B.pts[i][0], B.y, B.pts[i][1]], uvTop(B.pts[0]), uvTop(B.pts[i + 1]), uvTop(B.pts[i]));
    }
  }
  return b;
}

/**
 * Solid double-walled half-tube sun hood/visor extending along Z from `cz` toward `cz + dir * len`.
 * The lower sides taper shorter when `taper < 1` so it reads like a Japanese traffic signal visor.
 * @param {Builder} b @param {string} key
 * @param {number} cx @param {number} cy @param {number} cz
 * @param {number} r @param {number} len @param {number} [steps]
 * @param {{ dir?: 1 | -1, thick?: number, arcStart?: number, arcEnd?: number, taper?: number }} [opts]
 */
export function halfTubeHood(b, key, cx, cy, cz, r, len, steps = 6, opts = {}) {
  const {
    dir = -1,
    thick = 0.015,
    arcStart = -Math.PI * 0.1,
    arcEnd = Math.PI * 1.1,
    taper = 0.62,
  } = opts;
  const rOut = r + thick;
  /** @type {V3[]} */
  const ob = [];
  /** @type {V3[]} */
  const of_ = [];
  /** @type {V3[]} */
  const ib = [];
  /** @type {V3[]} */
  const if_ = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const a = arcStart + t * (arcEnd - arcStart);
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const reach = len * (taper + (1 - taper) * Math.max(0, sa));
    const zf = cz + dir * reach;
    ob.push([cx + ca * rOut, cy + sa * rOut, cz]);
    of_.push([cx + ca * rOut, cy + sa * rOut, zf]);
    ib.push([cx + ca * r, cy + sa * r, cz]);
    if_.push([cx + ca * r, cy + sa * r, zf]);
  }
  for (let i = 0; i < steps; i++) {
    const j = i + 1;
    const u0 = i / steps;
    const u1 = j / steps;
    if (dir < 0) {
      b.quad(key, of_[i], of_[j], ob[j], ob[i], [u0, 0, u1, 1]);
      b.quad(key, ib[i], ib[j], if_[j], if_[i], [u0, 0, u1, 1]);
      b.quad(key, of_[i], if_[i], if_[j], of_[j], [u0, 0, u1, 1]);
    } else {
      b.quad(key, ob[i], ob[j], of_[j], of_[i], [u0, 0, u1, 1]);
      b.quad(key, if_[i], if_[j], ib[j], ib[i], [u0, 0, u1, 1]);
      b.quad(key, if_[i], of_[i], of_[j], if_[j], [u0, 0, u1, 1]);
    }
  }
  if (dir < 0) {
    b.quad(key, ob[0], ib[0], if_[0], of_[0]);
    b.quad(key, ib[steps], ob[steps], of_[steps], if_[steps]);
  } else {
    b.quad(key, ib[0], ob[0], of_[0], if_[0]);
    b.quad(key, ob[steps], ib[steps], if_[steps], of_[steps]);
  }
  return b;
}

/**
 * Ring of vertical bolt heads arranged evenly around `(cx, y0, cz)` at radius `ringR`.
 * Set `cap = true` for low chamfered cone-cap bolts (`sides` tris each) or `false` for full prisms.
 * @param {Builder} b @param {string} key
 * @param {number} cx @param {number} y0 @param {number} cz
 * @param {number} ringR @param {number} [count] @param {number} [boltR] @param {number} [boltH]
 * @param {number} [sides] @param {{ yaw?: number, cap?: boolean }} [opts]
 */
export function boltRing(b, key, cx, y0, cz, ringR, count = 4, boltR = 0.022, boltH = 0.026, sides = 6, opts = {}) {
  const { yaw = Math.PI / count, cap = true } = opts;
  for (let i = 0; i < count; i++) {
    const a = yaw + (i / count) * Math.PI * 2;
    const bx = cx + Math.cos(a) * ringR;
    const bz = cz + Math.sin(a) * ringR;
    taperedPost(b, key, bx, y0, bz, y0 + boltH, boltR, cap ? 0 : boltR, sides, {
      capTop: !cap,
      capBottom: false,
      yaw: a,
    });
  }
  return b;
}
