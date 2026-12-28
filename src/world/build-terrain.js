/**
 * Terrain mesh from the carved heightfield, in square chunks so the camera can cull
 * them. Each cell is split along the same diagonal as Heightfield.at, from (i, j) to
 * (i + 1, j + 1), so the car sits exactly on the triangles you see. Normals come from
 * the whole grid, so chunk edges do not show a seam.
 */

import * as THREE from 'three';
import { psxLambert } from '../render/psx.js';
import { bakeGeometry } from '../render/bake.js';
import { terrainTexture } from '../render/textures.js';
import { fbm } from '../core/rng.js';
import { WATER_LEVEL } from './layout.js';
import { TERRAIN } from './ground.js';
import { cityStyle, onLawn } from './layout.js';
import { ALPINE, bareAt, snowAt } from './alpine.js';

/** Cells per chunk side. */
const CHUNK = 32;
/** Meters per repeat of the detail texture. */
const DETAIL = 6;

const SURFACE_COLORS = [0x5b5a32, 0x6e5c42, 0x5a5955, 0x8a7d5e, 0x6e6d6a].map((h) => new THREE.Color(h));
/** The open ground between a city's buildings. */
const OLD_ASPHALT = new THREE.Color(0x6a6a68);
/** Behind houses: trodden earth, and the grass that grows in it. */
const YARD_EARTH = new THREE.Color(0x605a4c);
const YARD_GRASS = new THREE.Color(0x54563a);
/** What somebody mows. */
const LAWN = new THREE.Color(0x5c6b38);
/** Autumn warmth blended into green vertex colors. */
const AUTUMN = new THREE.Color(0xd8c49a);
/** The high country: tawny grass over the tree line, grey rock, snow. */
const MEADOW = new THREE.Color(0x7d6a3e);
const CRAG = new THREE.Color(0x605f63);
const SNOW = new THREE.Color(0xb4bccd).multiplyScalar(0.5);

/**
 * Takes the ground's color to meadow, crag and snow by height and slope. The distant range is painted by it too.
 * @param {THREE.Color} col @param {number} x @param {number} z @param {number} h @param {number} slope rise over run @param {number} v the ground's own light and dark
 */
export function highGround(col, x, z, h, slope, v) {
  const bare = bareAt(x, z, h);
  if (bare) col.lerp(_mix.copy(MEADOW).lerp(CRAG, Math.min(1, Math.max(0, slope * 2.2 - 0.9))).multiplyScalar(v), bare);
  const snow = snowAt(x, z, h, slope);
  if (snow) col.lerp(_mix.copy(SNOW).multiplyScalar(0.86 + 0.16 * v), snow);
}
const _mix = new THREE.Color();

/**
 * @param {import('./ground.js').Ground} ground
 * @param {import('../render/bake.js').LightGrid} grid
 */
export function buildTerrain(ground, grid) {
  const hf = ground.hf;
  const n = hf.n;
  const cells = n - 1;
  const cs = hf.cell;
  const mat = psxLambert({ vertexColors: true, map: terrainTexture(), baked: true });
  // The game plays from sunset on: open ground has to show without a lamp.
  mat.color.setScalar(1.9);
  if (ALPINE) {
    // Snow is bluer than any ground: the straw and earth of the detail texture stay out of it. Far slopes lose it too, or its tiles show as bricks.
    const patch = mat.onBeforeCompile;
    mat.onBeforeCompile = (shader, renderer) => {
      patch.call(mat, shader, renderer);
      shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `vec3 bareColor = diffuseColor.rgb;
#include <map_fragment>
diffuseColor.rgb = mix(diffuseColor.rgb, bareColor * 0.84, max(0.85 * smoothstep(0.0, 0.05, vColor.b - vColor.r), 0.8 * smoothstep(90.0, 320.0, length(vViewPosition))));`);
    };
    mat.customProgramCacheKey = () => 'psx-alpine-ground';
  }
  const group = new THREE.Group();
  group.name = 'terrain';
  /** @type {{ mesh: THREE.Mesh, x: number, z: number }[]} */
  const chunks = [];
  group.userData.chunks = chunks;
  const col = new THREE.Color();
  const autumn = new THREE.Color();
  const H = (i, j) => hf.h[Math.min(n - 1, Math.max(0, j)) * n + Math.min(n - 1, Math.max(0, i))];

  for (let cj = 0; cj < cells; cj += CHUNK) {
    for (let ci = 0; ci < cells; ci += CHUNK) {
      const ni = Math.min(CHUNK, cells - ci) + 1;
      const nj = Math.min(CHUNK, cells - cj) + 1;
      const count = ni * nj;
      // The sea lies over its bed like a lid.
      let top = -Infinity;
      for (let j = 0; j < nj; j++) for (let i = 0; i < ni; i++) top = Math.max(top, H(ci + i, cj + j));
      if (top < WATER_LEVEL - 4) continue;
      const pos = new Float32Array(count * 3);
      const nrm = new Float32Array(count * 3);
      const clr = new Float32Array(count * 3);
      const uv = new Float32Array(count * 2);
      let k = 0;
      for (let j = 0; j < nj; j++) {
        for (let i = 0; i < ni; i++, k++) {
          const gi = ci + i;
          const gj = cj + j;
          const x = hf.vx(gi);
          const z = hf.vz(gj);
          const h = H(gi, gj);
          pos[k * 3] = x;
          pos[k * 3 + 1] = h;
          pos[k * 3 + 2] = z;
          const gx = (H(gi + 1, gj) - H(gi - 1, gj)) / (2 * cs);
          const gz = (H(gi, gj + 1) - H(gi, gj - 1)) / (2 * cs);
          const l = Math.hypot(gx, 1, gz);
          nrm[k * 3] = -gx / l;
          nrm[k * 3 + 1] = 1 / l;
          nrm[k * 3 + 2] = -gz / l;
          const surf = ground.surface[gj * n + gi];
          const paved = (surf === TERRAIN.grass || surf === TERRAIN.dirt) && ground.town[gj * n + gi] === 1;
          if (paved && surf === TERRAIN.grass && cityStyle(x, z) === 'residential') col.copy(YARD_EARTH).lerp(YARD_GRASS, Math.min(1, Math.max(0, fbm(x * 0.06, z * 0.06, 47, 2) * 2.4 - 0.7)));
          else col.copy(paved ? OLD_ASPHALT : SURFACE_COLORS[surf]);
          const lawn = !paved && surf !== TERRAIN.sand && !!onLawn?.(x, z);
          if (lawn) col.copy(LAWN);
          if (!lawn && !paved && col.g > col.r && col.g > col.b) {
            autumn.copy(col).multiply(AUTUMN);
            col.lerp(autumn, 0.45);
          }
          const v = 0.82 + 0.3 * fbm(x * 0.02, z * 0.02, 91, 3);
          const slope = Math.min(1, Math.hypot(gx, gz));
          col.multiplyScalar(v * (1 - 0.25 * slope));
          if (ALPINE && !paved) highGround(col, x, z, h, Math.hypot(gx, gz), v);
          if (h < WATER_LEVEL + 0.2) col.multiplyScalar(0.6);
          clr[k * 3] = col.r;
          clr[k * 3 + 1] = col.g;
          clr[k * 3 + 2] = col.b;
          uv[k * 2] = x / DETAIL;
          uv[k * 2 + 1] = z / DETAIL;
        }
      }
      const idx = [];
      const holes = ground.holes && ground.holes.size ? ground.holes : null;
      for (let j = 0; j < nj - 1; j++) {
        for (let i = 0; i < ni - 1; i++) {
          if (holes && holes.has((cj + j) * n + (ci + i))) continue;
          const a00 = j * ni + i;
          const a10 = a00 + 1;
          const a01 = a00 + ni;
          const a11 = a01 + 1;
          idx.push(a00, a11, a10, a00, a01, a11);
        }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
      geo.setAttribute('color', new THREE.BufferAttribute(clr, 3));
      geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      geo.setIndex(idx);
      geo.computeBoundingSphere();
      bakeGeometry(geo, grid);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.matrixAutoUpdate = false;
      group.add(mesh);
      chunks.push({ mesh, x: (hf.vx(ci) + hf.vx(ci + ni - 1)) / 2, z: (hf.vz(cj) + hf.vz(cj + nj - 1)) / 2 });
    }
  }
  return group;
}
