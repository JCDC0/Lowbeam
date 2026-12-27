/**
 * Painted jeepney route name boards (TALA, PALENGKE, SIMBAHAN) and side slogans using FONT.display.
 * Rendered as a single companion InstancedMesh so the main jeepney body stays pure and vertex-colored.
 */

import * as THREE from 'three';
import { FONT, heavyText } from '../render/fonts.js';
import { psxBasic } from '../render/psx.js';
import { canvasTexture, makeCanvas } from '../render/textures.js';
import { JEEPNEY_NAMES, JEEPNEY_SLOGANS } from '../vehicles/bodies/tala.js';

const VARIANTS = JEEPNEY_NAMES.length;
const ROW_H = 128;
const W = 512;

/** @type {THREE.Texture | null} */
let cachedTex = null;

/** @param {CanvasRenderingContext2D} g @param {string} label @param {number} y @param {string} bg @param {string} rim @param {string} ink */
function paintBoard(g, label, y, bg, rim, ink) {
  g.fillStyle = bg;
  g.fillRect(0, y, W, ROW_H / 2);
  g.strokeStyle = rim;
  g.lineWidth = 6;
  g.strokeRect(4, y + 4, W - 8, ROW_H / 2 - 8);
  g.fillStyle = ink;
  g.font = `36px ${FONT.display}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  heavyText(g, label, W / 2, y + ROW_H / 4 + 1, 36, W - 36);
}

/** @param {CanvasRenderingContext2D} g @param {string} slogan @param {number} y @param {string} bg @param {string} ink */
function paintSlogan(g, slogan, y, bg, ink) {
  g.fillStyle = bg;
  g.fillRect(0, y, W, ROW_H / 2);
  g.fillStyle = '#f4c424';
  g.fillRect(0, y + 2, W, 6);
  g.fillRect(0, y + ROW_H / 2 - 8, W, 6);
  g.fillStyle = ink;
  g.font = `30px ${FONT.display}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  heavyText(g, slogan, W / 2, y + ROW_H / 4 + 1, 30, W - 40);
}

/** Shared atlas holding 3 route boards and 3 matching side slogan bands. */
export function jeepneyArtTexture() {
  if (cachedTex) return cachedTex;
  const c = makeCanvas(W, ROW_H * VARIANTS);
  const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d'));
  const boardStyles = [
    ['#155098', '#ffd84c', '#fff7e0'],
    ['#b52a20', '#f6d44c', '#fff8eb'],
    ['#16684a', '#f2e8c0', '#fff29c'],
  ];
  const sloganStyles = [
    ['#161b28', '#ffe458'],
    ['#2a1218', '#fff4df'],
    ['#10261f', '#ffda54'],
  ];
  for (let i = 0; i < VARIANTS; i++) {
    const y = i * ROW_H;
    paintBoard(g, JEEPNEY_NAMES[i], y, boardStyles[i][0], boardStyles[i][1], boardStyles[i][2]);
    paintSlogan(g, JEEPNEY_SLOGANS[i], y + ROW_H / 2, sloganStyles[i][0], sloganStyles[i][1]);
  }
  cachedTex = canvasTexture(c, { smooth: true });
  return cachedTex;
}

/** Geometry for the route board over the windshield and both lower side slogan banners. */
export function jeepneyBoardGeometry() {
  const pos = [];
  const uv = [];
  /** @param {number[]} a @param {number[]} b @param {number[]} c @param {number[]} d @param {number} v0 @param {number} v1 */
  const quad = (a, b, c, d, v0, v1) => {
    pos.push(...a, ...b, ...c, ...a, ...c, ...d);
    uv.push(1, v0, 0, v0, 0, v1, 1, v0, 0, v1, 1, v1);
  };
  const h = 1 / VARIANTS;
  const bV0 = 1 - h * 0.5;
  const bV1 = 1;
  const sV0 = 1 - h;
  const sV1 = 1 - h * 0.5;
  quad([0.66, 2.065, 0.668], [-0.66, 2.065, 0.668], [-0.66, 2.225, 0.668], [0.66, 2.225, 0.668], bV0, bV1);
  quad([0.942, 0.925, -0.78], [0.942, 0.925, 0.88], [0.942, 1.035, 0.88], [0.942, 1.035, -0.78], sV0, sV1);
  quad([-0.942, 0.925, 0.88], [-0.942, 0.925, -0.78], [-0.942, 1.035, -0.78], [-0.942, 1.035, 0.88], sV0, sV1);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

/** Creates an instanced material shifting UV vertically by `aRow` (0, 1, or 2). */
export function jeepneyBoardMaterial() {
  const mat = psxBasic({ map: jeepneyArtTexture(), fog: true, side: THREE.DoubleSide });
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    prev.call(mat, shader, renderer);
    shader.vertexShader = `attribute float aRow;\n${shader.vertexShader}`.replace(
      '#include <uv_vertex>',
      `#include <uv_vertex>\nvMapUv.y -= aRow * ${(1 / VARIANTS).toFixed(6)};`,
    );
  };
  mat.customProgramCacheKey = () => 'psx-jeepney-boards';
  return mat;
}
