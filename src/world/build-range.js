/**
 * The mountains as the horizon: one coarse sheet over all the high land, drawn from where the real ground stops being
 * drawn to the far side of the map. It takes the ground's own colors (snow, crag, meadow), light and thin mountain haze
 * (`uHigh` in psx.js), so there is no line where the two meet. The camera sees 1,900 m, so what lies farther is pulled in toward the eye along
 * its own line of sight, which changes its depth and nothing on the screen.
 */

import * as THREE from 'three';
import { HIGH_FOG, psxLambert } from '../render/psx.js';
import { SKY_HORIZON_GLSL } from '../render/sky.js';
import { fbm } from '../core/rng.js';
import { highGround } from './build-terrain.js';

/** Height cells a side of one square of the sheet, and the least height that is drawn. */
const EVERY = 4;
const LOWEST = 3;
/** From here on the sheet shows; up to `SUNK_TO` it lies `SUNK` meters low, under the real ground that may still be there. */
const FROM = 440;
const SUNK = 16;
const SUNK_TO = 1000;
/** Distances over the first are squeezed into the second: the far plane is at 1,900 m. */
const TRUE_TO = 1100;
const SQUEEZE = 700;

/** Woods seen from far, over the ground's color. */
const WOOD = new THREE.Color(0x4a4a2a);

/** The haze takes the color of the sky behind it from the first distance to the second: ridge behind ridge, each paler. */
const HAZE = [500, 3000];

/** @param {import('./ground.js').Ground} ground @param {import('../render/sky.js').SkyView} skyView */
export function buildRange(ground, skyView) {
  const { hf } = ground;
  const n = Math.floor((hf.n - 1) / EVERY) + 1;
  const at = (/** @type {number} */ i, /** @type {number} */ j) => hf.h[Math.min(n - 1, Math.max(0, j)) * EVERY * hf.n + Math.min(n - 1, Math.max(0, i)) * EVERY];
  const id = new Int32Array(n * n).fill(-1);
  /** @type {number[]} */
  const pos = [];
  /** @type {number[]} */
  const nrm = [];
  /** @type {number[]} */
  const clr = [];
  /** @type {number[]} */
  const idx = [];
  const col = new THREE.Color();
  const step = EVERY * hf.cell;
  const vertex = (/** @type {number} */ i, /** @type {number} */ j) => {
    const k = j * n + i;
    if (id[k] >= 0) return id[k];
    const x = hf.vx(i * EVERY);
    const z = hf.vz(j * EVERY);
    const h = at(i, j);
    const gx = (at(i + 1, j) - at(i - 1, j)) / (2 * step);
    const gz = (at(i, j + 1) - at(i, j - 1)) / (2 * step);
    const l = Math.hypot(gx, 1, gz);
    const v = 0.82 + 0.3 * fbm(x * 0.02, z * 0.02, 91, 3);
    col.copy(WOOD).multiplyScalar(v);
    // Coarse squares flatten the slopes: the faces are taken as a little steeper than they come out.
    highGround(col, x, z, h, Math.hypot(gx, gz) * 1.12, v);
    pos.push(x, h, z);
    nrm.push(-gx / l, 1 / l, -gz / l);
    clr.push(col.r, col.g, col.b);
    return (id[k] = pos.length / 3 - 1);
  };
  for (let j = 0; j + 1 < n; j++) {
    for (let i = 0; i + 1 < n; i++) {
      if (Math.max(at(i, j), at(i + 1, j), at(i, j + 1), at(i + 1, j + 1)) < LOWEST) continue;
      const [a, b, c, d] = [vertex(i, j), vertex(i + 1, j), vertex(i, j + 1), vertex(i + 1, j + 1)];
      idx.push(a, d, b, a, c, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(clr, 3));
  geo.setIndex(idx);

  const mat = psxLambert({ vertexColors: true });
  // The ground's material carries the same factor, over a texture a little darker than white.
  mat.color.setScalar(1.55);
  const patch = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    patch.call(mat, shader, renderer);
    for (const k of ['uHorizon', 'uHorizonC', 'uGlow', 'uSunDir', 'uSunCol', 'uSunGlow', 'uCity']) shader.uniforms[k] = skyView.uniforms[k];
    shader.vertexShader = `varying float vAway;\nvarying vec3 vSight;\n${shader.vertexShader}`
      .replace('#include <begin_vertex>', `#include <begin_vertex>
vec3 truly = transformed;
vAway = distance(truly.xz, cameraPosition.xz);
float away = distance(truly, cameraPosition);
truly.y -= ${SUNK.toFixed(1)} * (1.0 - smoothstep(${FROM.toFixed(1)}, ${SUNK_TO.toFixed(1)}, vAway));
vSight = truly - cameraPosition;
float near_ = away < ${TRUE_TO.toFixed(1)} ? away : ${TRUE_TO.toFixed(1)} + ${SQUEEZE.toFixed(1)} * (1.0 - exp((${TRUE_TO.toFixed(1)} - away) / 1600.0));
transformed = cameraPosition + (truly - cameraPosition) * (near_ / max(away, 1.0));`)
      .replace(HIGH_FOG, `// Even low land keeps a little of its own shape, or a hill is a cutout.
vHigh = max(smoothstep(uHigh.x, uHigh.y, truly.y), 0.4 * smoothstep(15.0, 110.0, truly.y));
vFogDepth = away * (1.0 - uHigh.z * vHigh);`);
    shader.fragmentShader = `varying float vAway;
varying vec3 vSight;
uniform vec3 uHorizon;
uniform vec3 uHorizonC;
uniform vec3 uGlow;
uniform vec3 uSunDir;
uniform vec3 uSunCol;
uniform float uSunGlow;
uniform float uCity;
${SKY_HORIZON_GLSL}
${shader.fragmentShader}`
      .replace('fogColor, fogFactor )', `mix(fogColor, skyHorizon(normalize(vSight)), smoothstep(${HAZE[0].toFixed(1)}, ${HAZE[1].toFixed(1)}, vAway) * 0.8), fogFactor)`)
      .replace('#include <color_fragment>', `#include <color_fragment>\nif (vAway < ${FROM.toFixed(1)}) discard;`);
  };
  mat.customProgramCacheKey = () => 'psx-range';
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'range';
  mesh.frustumCulled = false;
  mesh.matrixAutoUpdate = false;
  return mesh;
}
