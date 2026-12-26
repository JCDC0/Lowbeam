/**
 * How a car's body gives way where it was hit (Jc, 0.57.0). Pure. The shader bends the body (`CRUSH`, `patchPsx` in render/psx.js), and
 * `crushPoint` says where that leaves a point of it, for all that sits on the body and is placed by the game: the glow of the lamps, light
 * trails, headlights, light bars, the exhaust's flames. The two are the same formula twice; `tests/crush.test.mjs` runs one against the other.
 */

import { clamp, lerp, smoothstep } from '../core/mathx.js';

/** The parts of a body, how far each is pushed in from 0 to 1: the corners front left, front right, rear left and rear right, the left and the right side, the roof. */
export const ZONES = 7;
/** @returns {number[]} */
export const noDent = () => new Array(ZONES).fill(0);

/**
 * The seven zones in the four numbers a vertex has room for: two to a number, as whole 255ths before the point and a fraction behind it.
 * @param {ArrayLike<number>} dent @param {number[]} out @returns {number[]}
 */
export function packDent(dent, out) {
  for (let i = 0; i < 3; i++) out[i] = Math.floor(clamp(dent[i * 2], 0, 1) * 255) + clamp(dent[i * 2 + 1], 0, 1) * 0.999;
  out[3] = clamp(dent[6], 0, 1);
  return out;
}

/**
 * `p` in the car's frame (its left +x, up +y, front +z), `h` its half width, height and half length, `d` a packed dent. Everything is a smooth
 * push of the panels, less deep on a short car, whose wheels would stand out behind it, plus a folded noise that is the same for every vertex of a place, so no seam opens. `crushN` turns the normals with the folds.
 */
export const CRUSH = /* glsl */ `
float crease(vec3 p) {
  return sin(p.x * 5.3 + p.y * 9.1) * sin(p.z * 4.7 - p.y * 6.3) + 0.5 * sin(p.x * 11.0 - p.z * 8.0 + p.y * 5.0);
}
vec3 crush(vec3 p, vec3 h, vec4 d) {
  vec3 a = floor(d.xyz) / 255.0;
  vec3 b = fract(d.xyz) / 0.999;
  float n = crease(p);
  float w = smoothstep(-0.55, 0.55, p.x / h.x);
  float f = smoothstep(h.z - 1.7, h.z, p.z) * mix(b.x, a.x, w);
  float r = smoothstep(h.z - 1.5, h.z, -p.z) * mix(b.y, a.y, w);
  float mid = 1.0 - 0.6 * smoothstep(0.3, 1.0, abs(p.z) / h.z);
  float sl = smoothstep(0.1, h.x, p.x) * a.z * mid;
  float sr = smoothstep(0.1, h.x, -p.x) * b.z * mid;
  float t = smoothstep(h.y * 0.5, h.y, p.y) * d.w;
  float k = max(max(f, r), max(max(sl, sr), t));
  p.z += (-f * (0.85 + 0.22 * n) + r * (0.75 + 0.2 * n)) * clamp(h.z / 2.3, 0.6, 1.0);
  p.y += (f + r) * (0.13 * sin(p.z * 6.0 + p.x * 2.0) + 0.05 * n) * smoothstep(0.35, 0.8, p.y);
  p.x += f * 0.16 * sin(p.z * 3.0 + 1.3) - 0.22 * (f * (a.x - b.x) + r * (a.y - b.y)) - (sl - sr) * (0.46 + 0.26 * n);
  p.y -= t * (0.4 + 0.14 * n + 0.12 * p.x);
  p.x += t * 0.12 * p.y;
  p += 0.035 * k * n * vec3(sign(p.x), 0.4, sign(p.z));
  return p;
}
vec3 crushN(vec3 n, vec3 p, vec3 h, vec4 d) {
  vec3 a = floor(d.xyz) / 255.0;
  vec3 b = fract(d.xyz) / 0.999;
  float w = smoothstep(-0.55, 0.55, p.x / h.x);
  float f = smoothstep(h.z - 1.9, h.z - 0.3, p.z) * mix(b.x, a.x, w);
  float r = smoothstep(h.z - 1.7, h.z - 0.3, -p.z) * mix(b.y, a.y, w);
  float s = 1.1 * (smoothstep(0.1, h.x, p.x) * a.z + smoothstep(0.1, h.x, -p.x) * b.z);
  float k = max(max(f, r), max(s, d.w * smoothstep(h.y * 0.4, h.y, p.y)));
  return normalize(n + k * 0.85 * vec3(sin(p.z * 9.0 + p.y * 13.0), sin(p.x * 11.0 + p.z * 7.0), sin(p.y * 12.0 - p.x * 9.0)));
}
`;

/**
 * Where a point of the body is once the body is dented: `crush` above.
 * @template {{ x: number, y: number, z: number }} P
 * @param {number} x @param {number} y @param {number} z in the car's frame
 * @param {number} hx @param {number} hy @param {number} hz the body's half width, height and half length
 * @param {ArrayLike<number>} dent the seven zones @param {P} out @returns {P}
 */
export function crushPoint(x, y, z, hx, hy, hz, dent, out) {
  const n = Math.sin(x * 5.3 + y * 9.1) * Math.sin(z * 4.7 - y * 6.3) + 0.5 * Math.sin(x * 11 - z * 8 + y * 5);
  const w = smoothstep(-0.55, 0.55, x / hx);
  const f = smoothstep(hz - 1.7, hz, z) * lerp(dent[1], dent[0], w);
  const r = smoothstep(hz - 1.5, hz, -z) * lerp(dent[3], dent[2], w);
  const mid = 1 - 0.6 * smoothstep(0.3, 1, Math.abs(z) / hz);
  const sl = smoothstep(0.1, hx, x) * dent[4] * mid;
  const sr = smoothstep(0.1, hx, -x) * dent[5] * mid;
  const t = smoothstep(hy * 0.5, hy, y) * dent[6];
  const k = Math.max(f, r, sl, sr, t);
  z += (-f * (0.85 + 0.22 * n) + r * (0.75 + 0.2 * n)) * clamp(hz / 2.3, 0.6, 1);
  y += (f + r) * (0.13 * Math.sin(z * 6 + x * 2) + 0.05 * n) * smoothstep(0.35, 0.8, y);
  x += f * 0.16 * Math.sin(z * 3 + 1.3) - 0.22 * (f * (dent[0] - dent[1]) + r * (dent[2] - dent[3])) - (sl - sr) * (0.46 + 0.26 * n);
  y -= t * (0.4 + 0.14 * n + 0.12 * x);
  x += t * 0.12 * y;
  out.x = x + 0.035 * k * n * Math.sign(x);
  out.y = y + 0.035 * k * n * 0.4;
  out.z = z + 0.035 * k * n * Math.sign(z);
  return out;
}
