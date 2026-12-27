/**
 * Rivers as they look: dark water that runs, broken reflections, a shallow bed one sees through it, foam along the banks, and white water in steps
 * where the land falls. One mesh a river, drawn by the material of the game with its own surface.
 */

import * as THREE from 'three';
import { bakeGeometry } from '../render/bake.js';
import { psxLambert } from '../render/psx.js';

/** @typedef {import('./waters.js').RiverWater} RiverWater */

/** Vertices across a river, and how far apart along it where it falls and where it is slow, meters. */
const ACROSS = 6;
const STEEP = 1.6;
/** Where the water begins to turn white, and where it is all white (drop per meter). */
const WHITE = [0.035, 0.3];

const PARS = /* glsl */ `
uniform float uFlowT;
varying vec4 vFlow;
varying vec2 vBed;
float fHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float fNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(fHash(i), fHash(i + vec2(1.0, 0.0)), f.x), mix(fHash(i + vec2(0.0, 1.0)), fHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float riverFoam = 0.0;
vec3 riverTilt = vec3(0.0, 1.0, 0.0);
`;

/** `vFlow`: meters across, meters along, the drop per meter, how near the bank (0 to 1). `vBed`: how shallow, half the width. */
const SURFACE = /* glsl */ `
{
  float white = smoothstep(${WHITE[0].toFixed(3)}, ${WHITE[1].toFixed(2)}, vFlow.z);
  vec2 q = floor(vFlow.xy * 7.0) / 7.0;
  float mid = 1.0 - vFlow.w * vFlow.w;
  float run = q.y - uFlowT * mix(1.1 + 0.9 * mid, 8.0, white);
  float slow = fNoise(vec2(q.x * 0.55 + 3.0 * fNoise(vec2(q.x * 0.2, run * 0.05)), run * 0.22));
  float fine = fNoise(vec2(q.x * 1.9, run * 0.75 + slow * 2.0));
  float thread = fNoise(vec2(q.x * 3.2, run * 0.3));
  vec3 deep = mix(vec3(0.012, 0.036, 0.040), vec3(0.030, 0.070, 0.066), slow);
  vec2 under = q + vec2(fine - 0.5, slow - 0.5) * 1.1;
  float stones = 0.6 * fNoise(under * 1.15) + 0.4 * fNoise(under * 2.9 + 11.0);
  vec3 bed = mix(vec3(0.030, 0.040, 0.034), vec3(0.125, 0.125, 0.098), smoothstep(0.32, 0.74, stones));
  vec2 dance = vec2(q.x, run * 0.8) + 0.8 * vec2(fNoise(vec2(q.x * 0.8, run * 0.5)), fNoise(vec2(run * 0.7, q.x)));
  float net = abs(fNoise(dance * 1.25) - 0.5) + abs(fNoise(dance * 0.8 + 5.0) - 0.5);
  bed += vec3(0.10, 0.115, 0.095) * smoothstep(0.13, 0.03, net);
  float clear_ = vBed.x * (0.42 + 0.22 * slow) + 0.35 * smoothstep(0.55, 1.0, vFlow.w);
  vec3 water = mix(deep, bed * vec3(0.72, 0.92, 0.86), clamp(clear_, 0.0, 0.8));
  float bank = smoothstep(0.84 - 0.14 * slow, 1.0, vFlow.w) * step(0.52, 0.6 * fine + 0.4 * slow);
  float curl = step(0.78, thread) * step(0.5, slow) * min(1.0, white * 6.0);
  float churn = fNoise(vec2(q.x * 0.7, run * 0.16));
  float rapid = step(1.0 - white * (0.62 + 0.5 * churn), 0.52 * thread + 0.48 * fine);
  riverFoam = clamp(max(max(bank * 0.55, curl * 0.7), rapid), 0.0, 1.0);
  diffuseColor.rgb = mix(water, vec3(0.70, 0.80, 0.83) * (0.40 + 0.34 * churn + 0.26 * fine), riverFoam);
  riverTilt = normalize(vec3((fine - 0.5) * 0.34, 1.0, (slow - 0.5) * 0.3));
}`;

/** The sky in it, broken by the ripples and gone under the foam. */
const SKY_IN_IT = /* glsl */ `
{
  vec3 seen = normalize(cameraPosition - vPoolPos);
  float facing = clamp(dot(seen, riverTilt), 0.0, 1.0);
  float glance = 0.03 + 0.5 * pow(1.0 - facing, 5.0);
  vec3 up = reflect(-seen, riverTilt);
  totalEmissiveRadiance += mix(uEnvHorizon, uEnvSky, smoothstep(0.02, 0.35, up.y)) * glance * (1.0 - riverFoam);
}
`;

/** @param {{ value: number }} uFlowT */
export function makeRiverMaterial(uFlowT) {
  const mat = psxLambert({ baked: true, wet: true, skin: false, side: THREE.DoubleSide });
  const base = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    base.call(mat, shader, renderer);
    shader.uniforms.uFlowT = uFlowT;
    shader.vertexShader = `attribute vec4 aFlow;\nattribute vec2 aBed;\nvarying vec4 vFlow;\nvarying vec2 vBed;\n${shader.vertexShader}`
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFlow = aFlow;\nvBed = aBed;');
    shader.fragmentShader = PARS + shader.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>\n${SURFACE}`)
      .replace('totalEmissiveRadiance += (uPoolsOn', `${SKY_IN_IT}totalEmissiveRadiance += (uPoolsOn`);
  };
  mat.customProgramCacheKey = () => 'psx-river';
  return mat;
}

/** Steps of a rapid: the water stands in them and falls from one into the next, every 3 to 6 m. @param {number} s @param {number} u */
const ledge = (s, u) => {
  const at = s / 4.6 + 0.35 * Math.sin(u * 0.8 + s * 0.13);
  const f = at - Math.floor(at);
  return (f < 0.72 ? f * 0.25 : 0.18 + (f - 0.72) * 2.93) - f;
};

/**
 * @param {RiverWater} river @param {THREE.Material} mat @param {import('../render/bake.js').LightGrid} grid
 * @returns {THREE.Mesh}
 */
export function buildRiver(river, mat, grid) {
  /** @type {number[][]} */
  const [pos, flow, bed, idx] = [[], [], [], []];
  const shallow = (river.depth ?? 1.6) <= 0.5 ? 1 : 0;
  const w = ACROSS + 1;
  let s = 0;
  let rows = 0;
  river.points.forEach((p, i) => {
    const a = river.points[Math.max(0, i - 1)];
    const len = i ? Math.hypot(p.x - a.x, p.z - a.z) : 0;
    const drop = len ? Math.max(0, (a.y - p.y) / len) : 0;
    const n = i ? (drop > WHITE[0] ? Math.max(1, Math.round(len / STEEP)) : 1) : 1;
    for (let k = 1; k <= n; k++) {
      const t = i ? k / n : 1;
      const mix = (/** @type {number} */ from, /** @type {number} */ to) => from + (to - from) * t;
      const at = s + len * t;
      for (let c = 0; c <= ACROSS; c++) {
        const side = (c / ACROSS) * 2 - 1;
        const half = side < 0 ? mix(a.half[0], p.half[0]) : mix(a.half[1], p.half[1]);
        const fall = Math.max(0, mix(a.fall, p.fall));
        // White water is never as straight as its bed.
        const u = side * half * (1 - Math.min(1, fall / 0.2) * (0.17 + 0.17 * Math.sin(at * 0.21 + (side < 0 ? 0 : 2.4)) * Math.sin(at * 0.083 + 1)));
        const step = fall > WHITE[0] ? ledge(at, u) * -6 * Math.min(fall, 0.5) * (1 - side * side * 0.6) : 0;
        pos.push(mix(a.x, p.x) + mix(a.nx, p.nx) * u, mix(a.y, p.y) + step, mix(a.z, p.z) + mix(a.nz, p.nz) * u);
        flow.push(u, at, fall, Math.abs(side));
        bed.push(shallow, half);
      }
      if (rows) for (let c = 0; c < ACROSS; c++) idx.push((rows - 1) * w + c, rows * w + c, rows * w + c + 1, (rows - 1) * w + c, rows * w + c + 1, (rows - 1) * w + c + 1);
      rows++;
    }
    s += len;
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('aFlow', new THREE.Float32BufferAttribute(flow, 4));
  geo.setAttribute('aBed', new THREE.Float32BufferAttribute(bed, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const nrm = geo.getAttribute('normal');
  for (let i = 0; i < nrm.count; i++) if (nrm.getY(i) < 0) nrm.setXYZ(i, -nrm.getX(i), -nrm.getY(i), -nrm.getZ(i));
  const mesh = new THREE.Mesh(bakeGeometry(geo, grid), mat);
  mesh.name = `river-${river.id || 'stream'}`;
  return mesh;
}
