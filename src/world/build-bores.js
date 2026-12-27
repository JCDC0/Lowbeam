/**
 * Meshes for mountain road bores (`bores.js`): arched tile-and-concrete lining, curbs, dry lane
 * asphalt, sodium lamps with glows, emergency exit signs, phone niches, jet fans, concrete
 * portals with arch rings, nameplates, height bars and length signs.
 */

import * as THREE from 'three';
import { MeshBuilder } from '../render/builder.js';
import { psxBasic, psxFlare, psxLambert } from '../render/psx.js';
import { bakeGeometry } from '../render/bake.js';
import { canvasTexture, concreteTexture, drawAsphaltBase, drawWornPaint, flareTexture, makeCanvas } from '../render/textures.js';
import { FONT, heavyText } from '../render/fonts.js';
import { makeRng } from '../core/rng.js';
import { AREA_JP } from './layout.js';
import { BORE } from './roads.js';
import {
  BORE_ARCH,
  BORE_DARK,
  BORE_LIGHTS,
  boreArchProfile,
  boreFixtureStations,
  boreLampOffset,
  boreLampStations,
  boreLightFactor,
  boreSamples,
  boreVisible,
} from './bores.js';

/** @typedef {import('./ground.js').Ground} Ground */
/** @typedef {import('./ground.js').Portal} Portal */
/** @typedef {import('./roads.js').Road} Road */
/** @typedef {import('./roads.js').BoreSpan} BoreSpan */
/** @typedef {import('../render/bake.js').LightGrid} LightGrid */
/** @typedef {[number, number, number]} V3 */

const ASPHALT_TILE = 12;
const FLOOR_LIFT = 0.012;
const FLARE_RANGE = 260;

/** @type {Map<string, THREE.Texture>} */
const texCache = new Map();

/** @param {string} key @param {() => THREE.Texture} make */
function cached(key, make) {
  let t = texCache.get(key);
  if (!t) {
    t = make();
    texCache.set(key, t);
  }
  return t;
}

/**
 * Wraps a baked PSX material so its pool light brightness ignores daytime dimming (`uLamp = 1`).
 * @param {THREE.MeshLambertMaterialParameters & { baked?: boolean, wet?: boolean }} params
 */
function alwaysLitLambert(params) {
  const mat = psxLambert(params);
  const origPatch = mat.onBeforeCompile;
  const origKey = mat.customProgramCacheKey;
  mat.onBeforeCompile = (shader, renderer) => {
    origPatch.call(mat, shader, renderer);
    shader.uniforms.uLamp = { value: 1 };
  };
  mat.customProgramCacheKey = () => `${origKey.call(mat)}-borelit`;
  return mat;
}

/** Yellowed glazed tile wall texture (0.4 m tiles, red stripe at 1.1 m, soot above 1.6 m). */
function tunnelTileTexture() {
  return cached('bore-tiles', () => {
    const W = 256;
    const H = 256;
    const c = makeCanvas(W, H);
    const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d'));
    const rng = makeRng(401);
    const wallSpan = BORE_ARCH.wallHeight - BORE_ARCH.curbHeight;
    const cols = 4;
    const tw = W / cols;
    const th = (BORE_ARCH.tileSize / wallSpan) * H;
    g.fillStyle = '#5f5946';
    g.fillRect(0, 0, W, H);
    const rows = Math.ceil(H / th) + 1;
    for (let r = 0; r < rows; r++) {
      for (let col = 0; col < cols; col++) {
        const yBottom = H - r * th;
        const yTop = Math.max(0, yBottom - th);
        const hPx = yBottom - yTop;
        if (hPx <= 1) continue;
        const warm = rng.range(-10, 10);
        const red = Math.round(212 + warm);
        const green = Math.round(202 + warm * 0.9);
        const blue = Math.round(166 + warm * 0.7);
        g.fillStyle = `rgb(${red},${green},${blue})`;
        g.fillRect(col * tw + 2, yTop + 2, tw - 4, Math.max(1, hPx - 3));
        g.fillStyle = 'rgba(255,252,235,0.2)';
        g.fillRect(col * tw + 2, yTop + 2, tw - 4, 2);
      }
    }
    const redY = H * (1 - (BORE_ARCH.redLineY - BORE_ARCH.curbHeight) / wallSpan);
    const redH = Math.max(8, Math.round((0.12 / wallSpan) * H));
    g.fillStyle = '#a92c24';
    g.fillRect(0, redY - redH / 2, W, redH);
    g.fillStyle = 'rgba(22,18,16,0.22)';
    for (let i = 0; i < 60; i++) {
      g.fillRect(rng.range(0, W - 4), redY - redH / 2 + rng.range(0, redH - 2), rng.range(2, 10), rng.range(1, 3));
    }
    const sootTop = H * (1 - (BORE_ARCH.sootY - BORE_ARCH.curbHeight) / wallSpan);
    const soot = g.createLinearGradient(0, sootTop, 0, 0);
    soot.addColorStop(0, 'rgba(20,18,15,0)');
    soot.addColorStop(0.55, 'rgba(22,19,15,0.46)');
    soot.addColorStop(1, 'rgba(18,16,14,0.78)');
    g.fillStyle = soot;
    g.fillRect(0, 0, W, sootTop);
    for (let i = 0; i < 24; i++) {
      const sx = rng.range(0, W - 6);
      const sw = rng.range(2, 7);
      const sl = rng.range(30, 120);
      const drip = g.createLinearGradient(0, 0, 0, sl);
      drip.addColorStop(0, 'rgba(16,14,12,0.52)');
      drip.addColorStop(1, 'rgba(16,14,12,0)');
      g.fillStyle = drip;
      g.fillRect(sx, 0, sw, sl);
    }
    const grime = g.createLinearGradient(0, H - 36, 0, H);
    grime.addColorStop(0, 'rgba(30,26,20,0)');
    grime.addColorStop(1, 'rgba(28,24,18,0.42)');
    g.fillStyle = grime;
    g.fillRect(0, H - 36, W, 36);
    const t = canvasTexture(c, { repeat: true, smooth: true });
    t.wrapT = THREE.ClampToEdgeWrapping;
    return t;
  });
}

/** Bare sooty vault concrete with an expansion seam every 12 m along `u`. */
function tunnelConcreteTexture() {
  return cached('bore-concrete', () => {
    const S = 256;
    const c = makeCanvas(S, S);
    const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d'));
    const rng = makeRng(409);
    g.fillStyle = '#6d6961';
    g.fillRect(0, 0, S, S);
    const img = g.getImageData(0, 0, S, S);
    const d = img.data;
    for (let y = 0; y < S; y++) {
      const band = Math.sin((y / S) * Math.PI);
      const soot = 0.62 + 0.24 * band;
      for (let x = 0; x < S; x++) {
        const n = 1 + (rng.next() - 0.5) * 0.16;
        const o = (y * S + x) * 4;
        d[o] = Math.min(255, Math.max(0, Math.round(118 * soot * n)));
        d[o + 1] = Math.min(255, Math.max(0, Math.round(114 * soot * n)));
        d[o + 2] = Math.min(255, Math.max(0, Math.round(104 * soot * n)));
        d[o + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
    g.fillStyle = 'rgba(22,20,17,0.75)';
    g.fillRect(0, 0, 4, S);
    g.fillStyle = 'rgba(155,150,138,0.18)';
    g.fillRect(4, 0, 2, S);
    for (const fy of [64, 128, 192]) {
      g.fillStyle = 'rgba(30,27,23,0.32)';
      g.fillRect(0, fy, S, 2);
    }
    for (let i = 0; i < 32; i++) {
      const sx = rng.range(6, S - 6);
      const sy = rng.range(0, S);
      const len = rng.range(24, 90);
      g.fillStyle = `rgba(18,16,14,${rng.range(0.14, 0.34).toFixed(3)})`;
      g.fillRect(sx, sy, rng.range(2, 6), len);
    }
    const t = canvasTexture(c, { repeat: true, smooth: true });
    t.wrapT = THREE.ClampToEdgeWrapping;
    return t;
  });
}

/** Stained concrete with moss and runoff streaks for tunnel headwalls and wing walls. */
function portalConcreteTexture() {
  return cached('bore-portal-concrete', () => {
    const S = 256;
    const c = makeCanvas(S, S);
    const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d'));
    const rng = makeRng(421);
    g.fillStyle = '#8b8579';
    g.fillRect(0, 0, S, S);
    const img = g.getImageData(0, 0, S, S);
    const d = img.data;
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const n = 1 + (rng.next() - 0.5) * 0.14;
        const o = (y * S + x) * 4;
        d[o] = Math.min(255, Math.round(138 * n));
        d[o + 1] = Math.min(255, Math.round(132 * n));
        d[o + 2] = Math.min(255, Math.round(120 * n));
        d[o + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
    for (const fy of [0, 64, 128, 192]) {
      g.fillStyle = 'rgba(42,39,34,0.42)';
      g.fillRect(0, fy, S, 2);
    }
    for (const fx of [0, 128]) {
      g.fillStyle = 'rgba(42,39,34,0.32)';
      g.fillRect(fx, 0, 2, S);
    }
    const edgeStain = g.createLinearGradient(0, 0, 0, 96);
    edgeStain.addColorStop(0, 'rgba(26,24,18,0.62)');
    edgeStain.addColorStop(0.5, 'rgba(34,34,24,0.28)');
    edgeStain.addColorStop(1, 'rgba(34,34,24,0)');
    g.fillStyle = edgeStain;
    g.fillRect(0, 0, S, 96);
    for (let i = 0; i < 36; i++) {
      const sx = rng.range(0, S - 5);
      const sw = rng.range(2, 8);
      const sl = rng.range(36, 170);
      const grad = g.createLinearGradient(0, 0, 0, sl);
      grad.addColorStop(0, `rgba(28,28,18,${rng.range(0.28, 0.56).toFixed(3)})`);
      grad.addColorStop(1, 'rgba(28,28,18,0)');
      g.fillStyle = grad;
      g.fillRect(sx, 0, sw, sl);
    }
    const mossColors = ['rgba(62,78,38,0.58)', 'rgba(78,94,46,0.48)', 'rgba(44,58,28,0.55)'];
    for (let i = 0; i < 70; i++) {
      const mx = rng.range(0, S);
      const my = i < 45 ? rng.range(0, 52) : rng.range(S - 46, S);
      g.fillStyle = rng.pick(mossColors);
      g.beginPath();
      g.ellipse(mx, my, rng.range(5, 16), rng.range(3, 10), rng.range(-0.4, 0.4), 0, Math.PI * 2);
      g.fill();
    }
    const t = canvasTexture(c, { repeat: true, smooth: true });
    t.wrapT = THREE.ClampToEdgeWrapping;
    return t;
  });
}

/**
 * Dry tunnel asphalt with lane markings aligned to the carriageway width and darker exhaust bands
 * down the middle of each lane.
 * @param {number} lanes @param {boolean} twoWay @param {number} hw
 */
function tunnelAsphaltTexture(lanes, twoWay, hw) {
  const key = `bore-asphalt-${lanes}-${twoWay ? 2 : 1}-${Math.round(hw * 10)}`;
  return cached(key, () => {
    const W = 512;
    const H = 768;
    const c = makeCanvas(W, H);
    const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d'));
    drawAsphaltBase(g, W, H, 11);
    const floorHalf = hw + BORE.wall - BORE_ARCH.curbWidth;
    const roadStart = Math.round(((floorHalf - hw) / (floorHalf * 2)) * W);
    const roadW = W - roadStart * 2;
    const count = Math.max(1, lanes || 2);
    const laneW = roadW / count;
    for (let i = 0; i < count; i++) {
      const mid = roadStart + laneW * (i + 0.5);
      const band = g.createLinearGradient(mid - laneW * 0.34, 0, mid + laneW * 0.34, 0);
      band.addColorStop(0, 'rgba(0,0,0,0)');
      band.addColorStop(0.5, 'rgba(10,10,12,0.34)');
      band.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = band;
      g.fillRect(mid - laneW * 0.34, 0, laneW * 0.68, H);
    }
    drawWornPaint(g, roadStart + 8, 0, 14, H, 51 + count * 3);
    drawWornPaint(g, roadStart + roadW - 22, 0, 14, H, 52 + count * 3);
    for (let i = 1; i < count; i++) {
      if (twoWay && i * 2 === count) {
        for (const off of [-14, 4]) drawWornPaint(g, W / 2 + off, 0, 10, H, 70 + off, { color: 0xd9a432 });
      } else {
        drawWornPaint(g, Math.round(roadStart + laneW * i) - 7, 64, 14, 320, 60 + count * 7 + i);
      }
    }
    return canvasTexture(c, { repeat: true, smooth: true });
  });
}

/** Green lit emergency exit sign with a running man. */
function exitSignTexture() {
  return cached('bore-exit-sign', () => {
    const W = 256;
    const H = 128;
    const c = makeCanvas(W, H);
    const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d'));
    g.fillStyle = '#096b38';
    g.fillRect(0, 0, W, H);
    g.strokeStyle = '#e8fff0';
    g.lineWidth = 6;
    g.strokeRect(6, 6, W - 12, H - 12);
    g.fillStyle = '#e8fff0';
    g.fillRect(28, 22, 54, 84);
    g.fillStyle = '#096b38';
    g.beginPath();
    g.arc(72, 42, 7, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = '#096b38';
    g.lineWidth = 9;
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.beginPath();
    g.moveTo(64, 52);
    g.lineTo(54, 72);
    g.lineTo(42, 92);
    g.moveTo(54, 72);
    g.lineTo(74, 82);
    g.lineTo(78, 96);
    g.moveTo(62, 56);
    g.lineTo(44, 62);
    g.moveTo(62, 56);
    g.lineTo(78, 66);
    g.stroke();
    g.fillStyle = '#e8fff0';
    g.beginPath();
    g.moveTo(106, 64);
    g.lineTo(132, 44);
    g.lineTo(132, 56);
    g.lineTo(156, 56);
    g.lineTo(156, 72);
    g.lineTo(132, 72);
    g.lineTo(132, 84);
    g.closePath();
    g.fill();
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = `bold 30px ${FONT.jp}`;
    g.fillText('非常口', 202, 52);
    g.font = `16px ${FONT.display}`;
    heavyText(g, 'EXIT', 202, 86, 16, 72);
    return canvasTexture(c);
  });
}

/** Emergency phone face plate inside a bore niche. */
function phoneSignTexture() {
  return cached('bore-phone-sign', () => {
    const W = 128;
    const H = 192;
    const c = makeCanvas(W, H);
    const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d'));
    g.fillStyle = '#d4741a';
    g.fillRect(0, 0, W, H);
    g.strokeStyle = '#f8f4ec';
    g.lineWidth = 6;
    g.strokeRect(5, 5, W - 10, H - 10);
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.arc(64, 58, 22, 0.25, Math.PI - 0.25);
    g.lineWidth = 10;
    g.strokeStyle = '#ffffff';
    g.stroke();
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = `bold 24px ${FONT.jp}`;
    g.fillText('非常電話', 64, 118);
    g.font = `24px ${FONT.display}`;
    heavyText(g, 'SOS', 64, 152, 24, 96);
    return canvasTexture(c);
  });
}

/** Yellow and black diagonal stripes for the portal height bar. */
function hazardBarTexture() {
  return cached('bore-height-bar', () => {
    const W = 256;
    const H = 64;
    const c = makeCanvas(W, H);
    const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d'));
    g.fillStyle = '#e8b818';
    g.fillRect(0, 0, W, H);
    g.fillStyle = '#141416';
    for (let x = -H; x < W + H; x += 48) {
      g.beginPath();
      g.moveTo(x, H);
      g.lineTo(x + 24, H);
      g.lineTo(x + 24 + H, 0);
      g.lineTo(x + H, 0);
      g.closePath();
      g.fill();
    }
    g.strokeStyle = '#141416';
    g.lineWidth = 4;
    g.strokeRect(2, 2, W - 4, H - 4);
    return canvasTexture(c, { repeat: true, smooth: true });
  });
}

/** Portal nameplate carrying romaji, kanji, and bore length. @param {string} name @param {string} jp @param {number} lengthM */
function nameplateTexture(name, jp, lengthM) {
  const lenText = `${Math.round(lengthM)}m`;
  return cached(`bore-plate-${name}-${jp}-${lenText}`, () => {
    const W = 512;
    const H = 128;
    const c = makeCanvas(W, H);
    const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d'));
    g.fillStyle = '#2b2e33';
    g.fillRect(0, 0, W, H);
    g.fillStyle = '#dcd7c9';
    g.fillRect(8, 8, W - 16, H - 16);
    g.strokeStyle = '#5a564c';
    g.lineWidth = 3;
    g.strokeRect(14, 14, W - 28, H - 28);
    g.fillStyle = '#1a1e22';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const title = jp ? `${name}   ${jp}` : name;
    g.font = jp ? `bold 40px ${FONT.jp}` : `36px ${FONT.display}`;
    if (jp) g.fillText(title, W / 2, 48, W - 56);
    else heavyText(g, title, W / 2, 48, 36, W - 56);
    g.fillStyle = '#3c4044';
    g.font = `24px ${FONT.display}`;
    heavyText(g, lenText, W / 2, 92, 24, 180);
    return canvasTexture(c, { smooth: true });
  });
}

/** Approach sign displaying tunnel name and length. @param {string} name @param {string} jp @param {number} lengthM */
function lengthSignTexture(name, jp, lengthM) {
  const lenText = `${Math.round(lengthM)}m`;
  return cached(`bore-len-${name}-${jp}-${lenText}`, () => {
    const W = 256;
    const H = 160;
    const c = makeCanvas(W, H);
    const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d'));
    g.fillStyle = '#0d6a43';
    g.fillRect(0, 0, W, H);
    g.strokeStyle = '#f2f4f2';
    g.lineWidth = 6;
    g.strokeRect(8, 8, W - 16, H - 16);
    g.fillStyle = '#f2f4f2';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    if (jp) {
      g.font = `bold 32px ${FONT.jp}`;
      g.fillText(jp, W / 2, 48, W - 36);
      g.font = `14px ${FONT.display}`;
      g.fillText(name, W / 2, 82, W - 36);
    } else {
      g.font = `22px ${FONT.display}`;
      heavyText(g, name, W / 2, 62, 22, W - 36);
    }
    g.fillStyle = '#ffd24c';
    g.font = `bold 30px ${FONT.jp}`;
    g.fillText(`延長 ${lenText}`, W / 2, 122, W - 36);
    return canvasTexture(c, { smooth: true });
  });
}

/**
 * Emits an inward-facing quad between cross-section vertices at `s0` and `s1` with `u` along `s`
 * and `v` along the cross-section edge.
 * @param {MeshBuilder} b @param {string} key
 * @param {V3} a @param {V3} b1 @param {V3} c @param {V3} d
 * @param {number} u0 @param {number} u1 @param {number} v0 @param {number} v1
 */
function inwardQuad(b, key, a, b1, c, d, u0, u1, v0, v1) {
  b.tri(key, a, d, c, [u0, v0], [u0, v1], [u1, v1]);
  b.tri(key, a, c, b1, [u0, v0], [u1, v1], [u1, v0]);
}

/**
 * Emits the solid lining, curbs, dry floor, lamps, exit signs, phones, and jet fans for one bore.
 * @param {MeshBuilder} b
 * @param {Road} road
 * @param {BoreSpan} bore
 * @param {THREE.Vector4[]} flareList `[x, y, z, size]` plus tint flag via parallel `flareRed`
 * @param {boolean[]} flareRed
 */
function buildBoreInterior(b, road, bore, flareList, flareRed) {
  const samples = boreSamples(road, bore.from, bore.to);
  const lift = 0.012 * road.priority + FLOOR_LIFT;
  /** @param {number} s @param {number} d @param {number} y @returns {V3} */
  const at = (s, d, y) => {
    const q = road.path.sample(s);
    return [q.x + q.tz * d, road.heightAt(s) + lift + y, q.z - q.tx * d];
  };
  for (let i = 0; i < samples.length - 1; i++) {
    const s0 = samples[i];
    const s1 = samples[i + 1];
    const p0 = boreArchProfile(road.hwAt(s0));
    const p1 = boreArchProfile(road.hwAt(s1));
    const uTile0 = (s0 - bore.from) / (BORE_ARCH.tileSize * 4);
    const uTile1 = (s1 - bore.from) / (BORE_ARCH.tileSize * 4);
    const uConc0 = (s0 - bore.from) / BORE_ARCH.seamStep;
    const uConc1 = (s1 - bore.from) / BORE_ARCH.seamStep;
    for (let k = 0; k < BORE_ARCH.pieces; k++) {
      const a0 = p0.arch[k];
      const a1 = p0.arch[k + 1];
      const b0 = p1.arch[k];
      const b1 = p1.arch[k + 1];
      const isTile = k === 0 || k === BORE_ARCH.pieces - 1;
      if (isTile) {
        const v0 = k === 0 ? 0 : 1;
        const v1 = k === 0 ? 1 : 0;
        inwardQuad(b, 'tile', at(s0, a0[0], a0[1]), at(s1, b0[0], b0[1]), at(s1, b1[0], b1[1]), at(s0, a1[0], a1[1]), uTile0, uTile1, v0, v1);
      } else {
        const v0 = (k - 1) / BORE_ARCH.vaultPieces;
        const v1 = k / BORE_ARCH.vaultPieces;
        inwardQuad(b, 'concrete', at(s0, a0[0], a0[1]), at(s1, b0[0], b0[1]), at(s1, b1[0], b1[1]), at(s0, a1[0], a1[1]), uConc0, uConc1, v0, v1);
      }
    }
    for (const curb of [p0.rightCurb, p0.leftCurb]) {
      const c1 = curb === p0.rightCurb ? p1.rightCurb : p1.leftCurb;
      for (let k = 0; k < 2; k++) {
        inwardQuad(b, 'curb', at(s0, curb[k][0], curb[k][1]), at(s1, c1[k][0], c1[k][1]), at(s1, c1[k + 1][0], c1[k + 1][1]), at(s0, curb[k + 1][0], curb[k + 1][1]), uConc0 * 3, uConc1 * 3, k * 0.5, (k + 1) * 0.5);
      }
    }
    const f0 = p0.floor;
    const f1 = p1.floor;
    const vFloor0 = (s0 - bore.from) / ASPHALT_TILE;
    const vFloor1 = (s1 - bore.from) / ASPHALT_TILE;
    b.tri('asphalt', at(s0, f0[0][0], 0), at(s0, f0[1][0], 0), at(s1, f1[1][0], 0), [1, vFloor0], [0, vFloor0], [0, vFloor1]);
    b.tri('asphalt', at(s0, f0[0][0], 0), at(s1, f1[1][0], 0), at(s1, f1[0][0], 0), [1, vFloor0], [0, vFloor1], [1, vFloor1]);
  }

  for (const s of boreLampStations(bore.from, bore.to)) {
    const q = road.path.sample(s);
    const h = road.heightAt(s) + lift;
    const off = boreLampOffset(road.hwAt(s));
    const yaw = Math.atan2(q.tx, q.tz);
    for (const side of [-1, 1]) {
      const lx = q.x + q.tz * off * side;
      const lz = q.z - q.tx * off * side;
      b.push(lx, h + BORE_LIGHTS.height, lz, yaw);
      b.box('steel', 0, 0.06, 0, 0.36, 0.14, 0.92, { top: true, bottom: false });
      b.quad('lamp', [-0.14, -0.015, -0.38], [0.14, -0.015, -0.38], [0.14, -0.015, 0.38], [-0.14, -0.015, 0.38]);
      b.pop();
      flareList.push(new THREE.Vector4(lx, h + BORE_LIGHTS.height - 0.08, lz, BORE_LIGHTS.lampGlowSize));
      flareRed.push(false);
    }
  }

  const fixtures = boreFixtureStations(bore.from, bore.to);
  for (const s of fixtures.exits) {
    const q = road.path.sample(s);
    const h = road.heightAt(s) + lift;
    const w = road.hwAt(s) + BORE.wall;
    const yaw = Math.atan2(q.tx, q.tz);
    b.push(q.x + q.tz * (w - 0.06), h + 1.8, q.z - q.tx * (w - 0.06), yaw);
    b.box('steel', 0.04, 0, 0, 0.08, 0.56, 1.06, { bottom: true });
    b.quad('exit', [-0.005, -0.25, -0.5], [-0.005, -0.25, 0.5], [-0.005, 0.25, 0.5], [-0.005, 0.25, -0.5]);
    b.pop();
  }

  for (const ph of fixtures.phones) {
    const q = road.path.sample(ph.s);
    const h = road.heightAt(ph.s) + lift;
    const w = road.hwAt(ph.s) + BORE.wall;
    const yaw = Math.atan2(q.tx, q.tz);
    const sx = ph.side;
    b.push(q.x + q.tz * sx * (w - 0.06), h + BORE_ARCH.curbHeight, q.z - q.tx * sx * (w - 0.06), yaw);
    b.box('steel', sx * 0.02, 0.92, -0.62, 0.26, 1.84, 0.14, { bottom: true });
    b.box('steel', sx * 0.02, 0.92, 0.62, 0.26, 1.84, 0.14, { bottom: true });
    b.box('steel', sx * 0.02, 1.78, 0, 0.26, 0.14, 1.38, { bottom: true });
    b.box('steel', sx * 0.02, 0.07, 0, 0.26, 0.14, 1.38, { bottom: true });
    b.box('dark', sx * 0.04, 0.92, 0, 0.06, 1.56, 1.1, { bottom: true });
    b.box('phone', -sx * 0.06, 1.05, 0, 0.16, 0.68, 0.44, { bottom: true });
    b.box('red', -sx * 0.08, 1.98, 0, 0.18, 0.18, 0.22, { bottom: true });
    b.pop();
    const rx = q.x + q.tz * sx * (w - 0.2);
    const rz = q.z - q.tx * sx * (w - 0.2);
    flareList.push(new THREE.Vector4(rx, h + BORE_ARCH.curbHeight + 1.98, rz, BORE_LIGHTS.redGlowSize));
    flareRed.push(true);
  }

  for (const s of fixtures.fans) {
    const q = road.path.sample(s);
    const h = road.heightAt(s) + lift;
    const yaw = Math.atan2(q.tx, q.tz);
    b.push(q.x, h, q.z, yaw);
    for (const side of [-1, 1]) {
      const fx = side * BORE_LIGHTS.fanOffset;
      b.cylinder('fan', fx, BORE_LIGHTS.fanY, 0, BORE_LIGHTS.fanRadius, BORE_LIGHTS.fanLen, 8, 'z', { caps: true, capKey: 'dark' });
      for (const ez of [-BORE_LIGHTS.fanLen * 0.46, BORE_LIGHTS.fanLen * 0.46]) {
        b.cylinder('steel', fx, BORE_LIGHTS.fanY, ez, BORE_LIGHTS.fanRadius + 0.06, 0.14, 8, 'z', { caps: false });
      }
      for (const hz of [-0.9, 0.9]) {
        b.box('steel', fx, (BORE_LIGHTS.fanY + BORE_LIGHTS.fanRadius + BORE.roof) * 0.5, hz, 0.12, Math.max(0.2, BORE.roof - (BORE_LIGHTS.fanY + BORE_LIGHTS.fanRadius * 0.85)), 0.12);
      }
    }
    b.pop();
  }
}

/**
 * Emits a portal headwall, chamfer, wing walls, arch ring, nameplate, two lamps, height bar,
 * length sign, and terrain hole caps so no opening leaks sky or sea.
 * @param {MeshBuilder} b @param {Portal} pt @param {BoreSpan} bore @param {Ground} ground
 * @param {string} plateKey @param {string} lenSignKey
 * @param {THREE.Vector4[]} flareList @param {boolean[]} flareRed
 */
function buildPortal(b, pt, bore, ground, plateKey, lenSignKey, flareList, flareRed) {
  const hw = pt.hw;
  const prof = boreArchProfile(hw);
  const w = prof.w;
  const headW = hw + BORE_ARCH.headwallMargin;
  const fx = Math.sin(pt.yaw);
  const fz = Math.cos(pt.yaw);
  const rx = Math.cos(pt.yaw);
  const rz = -Math.sin(pt.yaw);
  const toWorld = (/** @type {number} */ lx, /** @type {number} */ lz) => [pt.x + rx * lx + fx * lz, pt.z + rz * lx + fz * lz];
  const hfLocal = (/** @type {number} */ lx, /** @type {number} */ lz) => {
    const [wx, wz] = toWorld(lx, lz);
    return ground.hf.at(wx, wz) - pt.h;
  };
  const topAt = (/** @type {number} */ lx) => {
    let highest = BORE.roof + 0.5;
    for (const lz of [-2, -6, -10, -14, -18]) highest = Math.max(highest, hfLocal(lx, lz));
    return Math.max(BORE.roof + 2.5, highest + BORE_ARCH.headwallOver);
  };
  const uHead = (/** @type {number} */ lx) => (lx + headW) / 6;

  b.push(pt.x, pt.h, pt.z, pt.yaw);

  // Arch-shaped headwall face and chamfered coping running back over the cut portal cells.
  const arch = prof.arch;
  const ch = BORE_ARCH.chamfer;
  const cols = [-headW, -headW + 7, ...arch.map((p) => p[0]), headW - 7, headW];
  for (let i = 0; i < cols.length - 1; i++) {
    const x0 = cols[i];
    const x1 = cols[i + 1];
    const inOpening = i >= 2 && i < 2 + arch.length - 1;
    const yb0 = inOpening ? arch[i - 2][1] : Math.min(-2, hfLocal(x0, 0) - 2);
    const yb1 = inOpening ? arch[i - 1][1] : Math.min(-2, hfLocal(x1, 0) - 2);
    const yt0 = topAt(x0);
    const yt1 = topAt(x1);
    const v0 = (yt0 - yb0) / 6;
    const v1 = (yt1 - yb1) / 6;
    b.tri('portal', [x0, yb0, 0], [x1, yb1, 0], [x1, yt1 - ch, 0], [uHead(x0), v0], [uHead(x1), v1], [uHead(x1), 0.1]);
    b.tri('portal', [x0, yb0, 0], [x1, yt1 - ch, 0], [x0, yt0 - ch, 0], [uHead(x0), v0], [uHead(x1), 0.1], [uHead(x0), 0.1]);
    b.quad('portal', [x0, yt0 - ch, 0], [x1, yt1 - ch, 0], [x1, yt1, -ch], [x0, yt0, -ch], [uHead(x0), 0.1, uHead(x1), 0]);
    const backSteps = [-ch, -8, -16, -BORE_ARCH.apronBack];
    for (let j = 0; j < backSteps.length - 1; j++) {
      const z0 = backSteps[j];
      const z1 = backSteps[j + 1];
      const yA = (/** @type {number} */ lx, /** @type {number} */ lz) => {
        const t = Math.min(1, Math.max(0, (-lz - ch) / (BORE_ARCH.apronBack - ch)));
        const ht = j === 0 && lz === -ch ? topAt(lx) : topAt(lx) * (1 - t) + Math.max(BORE.roof + 0.3, hfLocal(lx, -BORE_ARCH.apronBack)) * t;
        return Math.max(BORE.roof + 0.3, ht);
      };
      b.quad('portal', [x0, yA(x0, z0), z0], [x1, yA(x1, z0), z0], [x1, yA(x1, z1), z1], [x0, yA(x0, z1), z1], [uHead(x0), 0, uHead(x1), (z0 - z1) / 6]);
    }
  }

  for (const side of [-1, 1]) {
    const sx = side * headW;
    const yt0 = topAt(sx);
    const yb = Math.min(-2, hfLocal(sx, 0) - 2);
    const zBack = -BORE_ARCH.apronBack;
    const ytBack = Math.max(BORE.roof + 0.3, hfLocal(sx, zBack));
    if (side > 0) b.quad('portal', [sx, yb, 0], [sx, yb, zBack], [sx, ytBack, zBack], [sx, yt0, 0], [0, 1, 4, 0]);
    else b.quad('portal', [sx, yb, zBack], [sx, yb, 0], [sx, yt0, 0], [sx, ytBack, zBack], [0, 1, 4, 0]);
  }

  // Wing walls running forward with the slope plus aprons covering the portal ground edges.
  for (const side of [-1, 1]) {
    const inner0 = side * (w - 0.1);
    const outer = side * headW;
    const zSteps = [0, 6, 12, BORE_ARCH.apronFront];
    for (let j = 0; j < zSteps.length - 1; j++) {
      const z0 = zSteps[j];
      const z1 = zSteps[j + 1];
      const wy0 = side * (w + 0.3 + (z0 / BORE_ARCH.apronFront) * 3.0);
      const wy1 = side * (w + 0.3 + (z1 / BORE_ARCH.apronFront) * 3.0);
      const t0 = 1 - z0 / BORE_ARCH.apronFront;
      const t1 = 1 - z1 / BORE_ARCH.apronFront;
      const top0 = Math.max(0.5 + hfLocal(wy0, z0), topAt(inner0) * t0 + Math.max(0.4, hfLocal(wy0, z0) + 0.4) * (1 - t0));
      const top1 = Math.max(0.5 + hfLocal(wy1, z1), topAt(inner0) * t1 + Math.max(0.4, hfLocal(wy1, z1) + 0.4) * (1 - t1));
      const foot0 = -0.5;
      const foot1 = -0.5;
      if (side > 0) b.quad('portal', [wy1, foot1, z1], [wy0, foot0, z0], [wy0, top0, z0], [wy1, top1, z1], [z1 / 6, 1, z0 / 6, 0]);
      else b.quad('portal', [wy0, foot0, z0], [wy1, foot1, z1], [wy1, top1, z1], [wy0, top0, z0], [z0 / 6, 1, z1 / 6, 0]);
      b.quad('portal', [inner0, 0.01, z0], [inner0, 0.01, z1], [wy1, 0.01, z1], [wy0, 0.01, z0], [0, z0 / 6, 1, z1 / 6]);
      if (side < 0) b.quad('portal', [wy0, Math.max(0.01, hfLocal(wy0, z0)), z0], [outer, Math.max(-0.5, hfLocal(outer, z0)), z0], [outer, Math.max(-0.5, hfLocal(outer, z1)), z1], [wy1, Math.max(0.01, hfLocal(wy1, z1)), z1], [0, z0 / 6, 2, z1 / 6]);
      else b.quad('portal', [wy0, Math.max(0.01, hfLocal(wy0, z0)), z0], [wy1, Math.max(0.01, hfLocal(wy1, z1)), z1], [outer, Math.max(-0.5, hfLocal(outer, z1)), z1], [outer, Math.max(-0.5, hfLocal(outer, z0)), z0], [0, z0 / 6, 2, z1 / 6]);
    }
    const xb0 = side * (w - 0.1);
    const xb1 = side * headW;
    b.quad('portal', [xb0, -2, 0], [xb1, -2, 0], [xb1, 0.25, 0], [xb0, 0.25, 0], [0, 1, 2, 0]);
  }

  // Arch ring 0.6 m thick standing out 0.4 m round the opening.
  const zOut = BORE_ARCH.ringOut;
  for (let k = 0; k < BORE_ARCH.pieces; k++) {
    const i0 = prof.arch[k];
    const i1 = prof.arch[k + 1];
    const o0 = prof.ringOuter[k];
    const o1 = prof.ringOuter[k + 1];
    b.quad('ring', [i0[0], i0[1], zOut], [i1[0], i1[1], zOut], [o1[0], o1[1], zOut], [o0[0], o0[1], zOut], [k / 9, 0, (k + 1) / 9, 0.35]);
    b.quad('ring', [i0[0], i0[1], 0], [i0[0], i0[1], zOut], [i1[0], i1[1], zOut], [i1[0], i1[1], 0], [k / 9, 0, (k + 1) / 9, 0.2]);
    b.quad('ring', [o1[0], o1[1], 0], [o1[0], o1[1], zOut], [o0[0], o0[1], zOut], [o0[0], o0[1], 0], [k / 9, 0, (k + 1) / 9, 0.2]);
  }

  // Portal nameplate and two sodium lamps centered over the crown.
  const plateW = 7.6;
  const plateH = 1.25;
  const plateY = BORE.roof + 1.38;
  b.box('steel', 0, plateY, 0.24, plateW + 0.16, plateH + 0.16, 0.48, { bottom: true });
  b.quad(plateKey, [-plateW / 2, plateY - plateH / 2, 0.49], [plateW / 2, plateY - plateH / 2, 0.49], [plateW / 2, plateY + plateH / 2, 0.49], [-plateW / 2, plateY + plateH / 2, 0.49]);
  for (const side of [-1, 1]) {
    const lx = side * 2.4;
    b.box('steel', lx, 8.0, 0.42, 0.44, 0.14, 0.72, { bottom: true });
    b.quad('lamp', [lx - 0.16, 7.92, 0.56], [lx + 0.16, 7.92, 0.56], [lx + 0.16, 7.92, 0.9], [lx - 0.16, 7.92, 0.9]);
    const [wx, wz] = toWorld(lx, 0.75);
    flareList.push(new THREE.Vector4(wx, pt.h + 7.88, wz, BORE_LIGHTS.lampGlowSize));
    flareRed.push(false);
  }

  // Yellow and black height bar before the portal.
  const hz = BORE_ARCH.heightBarDist;
  const hLow = BORE_ARCH.heightBarLow;
  const hHigh = BORE_ARCH.heightBarHigh;
  const postX = hw + 0.55;
  for (const side of [-1, 1]) {
    b.box('steel', side * postX, hHigh * 0.5, hz, 0.18, hHigh + 0.6, 0.18, { bottom: true });
  }
  const barW = postX * 2 + 0.3;
  b.box('hazard', 0, (hLow + hHigh) * 0.5, hz, barW, hHigh - hLow, 0.18, { bottom: true });
  b.quad('hazard', [-barW / 2, hLow, hz + 0.095], [barW / 2, hLow, hz + 0.095], [barW / 2, hHigh, hz + 0.095], [-barW / 2, hHigh, hz + 0.095], [0, 0, barW / 2.2, 1]);

  // Length sign on the approaching driver's left (+X in portal local frame, facing +Z).
  const sz = BORE_ARCH.lengthSignDist;
  const sx = hw + 1.35;
  b.box('steel', sx, 1.9, sz, 0.12, 4.1, 0.12, { bottom: true });
  b.box('steel', sx, 3.18, sz - 0.06, 2.2, 1.35, 0.08, { bottom: true });
  b.quad(lenSignKey, [sx - 1.05, 2.55, sz - 0.01], [sx + 1.05, 2.55, sz - 0.01], [sx + 1.05, 3.8, sz - 0.01], [sx - 1.05, 3.8, sz - 0.01]);

  b.pop();
}

/**
 * Seals any omitted heightfield cell in `ground.holes` that lies outside the tunnel opening so no
 * diagonal gap at the cut boundary can ever reveal sky or sea.
 * @param {MeshBuilder} b @param {Ground} ground @param {Portal[]} portals
 */
function capHolePerimeter(b, ground, portals) {
  if (!ground.holes || !ground.holes.size) return;
  const hf = ground.hf;
  const n = hf.n;
  for (const key of ground.holes) {
    const j = Math.floor(key / n);
    const i = key - j * n;
    const x0 = hf.vx(i);
    const x1 = hf.vx(i + 1);
    const z0 = hf.vz(j);
    const z1 = hf.vz(j + 1);
    const mx = (x0 + x1) * 0.5;
    const mz = (z0 + z1) * 0.5;
    let best = portals[0];
    let bestD = Infinity;
    for (const pt of portals) {
      const d = Math.hypot(mx - pt.x, mz - pt.z);
      if (d < bestD) {
        bestD = d;
        best = pt;
      }
    }
    const fx = Math.sin(best.yaw);
    const fz = Math.cos(best.yaw);
    const rx = Math.cos(best.yaw);
    const rz = -Math.sin(best.yaw);
    const w = best.hw + BORE.wall;
    const h00 = hf.h[j * n + i];
    const h10 = hf.h[j * n + i + 1];
    const h01 = hf.h[(j + 1) * n + i];
    const h11 = hf.h[(j + 1) * n + i + 1];
    const corners = [
      [x0, h00, z0],
      [x1, h10, z0],
      [x0, h01, z1],
      [x1, h11, z1],
    ];
    let insideOpening = true;
    for (const [cx, cy, cz] of corners) {
      const dx = cx - best.x;
      const dz = cz - best.z;
      const along = dx * fx + dz * fz;
      const across = Math.abs(dx * rx + dz * rz);
      if (along > 0.1 || across >= w - 0.25 || cy >= best.h + BORE.roof) {
        insideOpening = false;
        break;
      }
    }
    if (insideOpening) continue;
    const p00 = /** @type {V3} */ ([x0, h00 - 0.03, z0]);
    const p10 = /** @type {V3} */ ([x1, h10 - 0.03, z0]);
    const p01 = /** @type {V3} */ ([x0, h01 - 0.03, z1]);
    const p11 = /** @type {V3} */ ([x1, h11 - 0.03, z1]);
    const d0 = Math.abs((mx - best.x) * rx + (mz - best.z) * rz);
    const along = (mx - best.x) * fx + (mz - best.z) * fz;
    if (along >= 0 && d0 < best.hw) {
      p00[1] = Math.min(p00[1], best.h - 0.08);
      p10[1] = Math.min(p10[1], best.h - 0.08);
      p01[1] = Math.min(p01[1], best.h - 0.08);
      p11[1] = Math.min(p11[1], best.h - 0.08);
    }
    b.tri('cap', p00, p11, p10, [x0 / 6, z0 / 6], [x1 / 6, z1 / 6], [x1 / 6, z0 / 6]);
    b.tri('cap', p00, p01, p11, [x0 / 6, z0 / 6], [x0 / 6, z1 / 6], [x1 / 6, z1 / 6]);
  }
}

/**
 * Builds the `BoreView` for every bore in `ground`. Returns `null` immediately when no road has
 * bores so the present game pays zero memory or draw cost.
 * @param {Ground} ground @param {LightGrid} grid
 */
export function buildBores(ground, grid) {
  if (!ground.roads.hasBores) return null;
  const group = new THREE.Group();
  group.name = 'bores';
  const tileMat = alwaysLitLambert({ map: tunnelTileTexture(), baked: true });
  const concMat = alwaysLitLambert({ map: tunnelConcreteTexture(), baked: true });
  const curbMat = alwaysLitLambert({ map: concreteTexture(), color: 0x908c84, baked: true });
  const portalMat = psxLambert({ map: portalConcreteTexture(), baked: true, side: THREE.DoubleSide });
  const ringMat = psxLambert({ map: concreteTexture(), color: 0xbcb6aa, baked: true, side: THREE.DoubleSide });
  const capMat = psxLambert({ map: portalConcreteTexture(), color: 0x706c60, baked: true, side: THREE.DoubleSide });
  const steelMat = alwaysLitLambert({ color: 0x3e434a, baked: true });
  const fanMat = alwaysLitLambert({ color: 0x4b525a, baked: true });
  const darkMat = alwaysLitLambert({ color: 0x16181c, baked: true });
  const lampMat = psxBasic({ color: BORE_LIGHTS.color });
  const exitMat = psxBasic({ map: exitSignTexture(), side: THREE.DoubleSide });
  const phoneMat = alwaysLitLambert({ map: phoneSignTexture(), baked: true });
  const redMat = psxBasic({ color: 0xff2820 });
  const hazardMat = psxLambert({ map: hazardBarTexture(), baked: true, side: THREE.DoubleSide });

  const flareMat = psxFlare(flareTexture(), FLARE_RANGE);
  flareMat.uniforms.uLamp = { value: 1 };
  flareMat.vertexShader = flareMat.vertexShader
    .replace('attribute vec3 aDir;\n', '')
    .replace(/float facing = [^;]+;/, 'float facing = 1.0;');

  /** @type {{ group: THREE.Group, road: Road, bore: BoreSpan, p0: { x: number, y: number, z: number }, p1: { x: number, y: number, z: number }, triangles: number }[]} */
  const entries = [];
  const capBuilder = new MeshBuilder();
  capHolePerimeter(capBuilder, ground, ground.portals || []);
  let capMesh = null;
  if (!capBuilder.isEmpty()) {
    const cg = capBuilder.geometry(['cap']);
    capMesh = new THREE.Mesh(bakeGeometry(cg.geometry, grid, { wrap: 0.6 }), capMat);
    capMesh.name = 'bore-hole-caps';
    group.add(capMesh);
  }

  for (const road of ground.roads.roads) {
    const jp = /** @type {any} */ (road.def).jp || AREA_JP[road.name] || '';
    const lanes = road.def.lanes || 2;
    const twoWay = !road.def.oneway && lanes % 2 === 0;
    const asphaltMat = alwaysLitLambert({
      map: tunnelAsphaltTexture(lanes, twoWay, road.hw),
      baked: true,
      wet: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -2,
    });
    for (const bore of road.bores) {
      const len = bore.to - bore.from;
      const plateKey = `plate-${road.id}-${Math.round(bore.from)}`;
      const lenSignKey = `len-${road.id}-${Math.round(bore.from)}`;
      const plateMat = psxLambert({ map: nameplateTexture(road.name, jp, len), baked: true, side: THREE.DoubleSide });
      const lenSignMat = psxLambert({ map: lengthSignTexture(road.name, jp, len), baked: true, side: THREE.DoubleSide });
      /** @type {Record<string, THREE.Material>} */
      const mats = {
        tile: tileMat,
        concrete: concMat,
        curb: curbMat,
        asphalt: asphaltMat,
        portal: portalMat,
        ring: ringMat,
        steel: steelMat,
        fan: fanMat,
        dark: darkMat,
        lamp: lampMat,
        exit: exitMat,
        phone: phoneMat,
        red: redMat,
        hazard: hazardMat,
        [plateKey]: plateMat,
        [lenSignKey]: lenSignMat,
      };
      const b = new MeshBuilder();
      /** @type {THREE.Vector4[]} */
      const flareList = [];
      /** @type {boolean[]} */
      const flareRed = [];
      buildBoreInterior(b, road, bore, flareList, flareRed);
      const portals = (ground.portals || []).filter((p) => p.road === road && (Math.abs(p.s - bore.from) < 0.5 || Math.abs(p.s - bore.to) < 0.5));
      for (const pt of portals) buildPortal(b, pt, bore, ground, plateKey, lenSignKey, flareList, flareRed);

      const boreGroup = new THREE.Group();
      boreGroup.name = `bore-${road.id}-${Math.round(bore.from)}`;
      const built = b.geometry(['tile', 'concrete', 'curb', 'asphalt', 'portal', 'ring', 'steel', 'fan', 'dark', 'lamp', 'exit', 'phone', 'red', 'hazard', plateKey, lenSignKey]);
      const mesh = new THREE.Mesh(bakeGeometry(built.geometry, grid, { wrap: 0.6 }), built.keys.map((k) => mats[k]));
      mesh.name = `bore-mesh-${road.id}-${Math.round(bore.from)}`;
      boreGroup.add(mesh);

      if (flareList.length) {
        const quad = new THREE.PlaneGeometry(1, 1);
        const flares = new THREE.InstancedMesh(quad, flareMat, flareList.length);
        const m = new THREE.Matrix4();
        const col = new THREE.Color();
        for (let i = 0; i < flareList.length; i++) {
          const f = flareList[i];
          m.makeScale(f.w, f.w, f.w).setPosition(f.x, f.y, f.z);
          flares.setMatrixAt(i, m);
          const rgb = flareRed[i] ? BORE_LIGHTS.redFlareRgb : BORE_LIGHTS.flareRgb;
          col.setRGB(rgb[0], rgb[1], rgb[2]);
          flares.setColorAt(i, col);
        }
        flares.frustumCulled = false;
        flares.renderOrder = 2;
        flares.name = `bore-flares-${road.id}-${Math.round(bore.from)}`;
        boreGroup.add(flares);
      }

      const q0 = road.path.sample(bore.from);
      const q1 = road.path.sample(bore.to);
      const triCount = built.geometry.attributes.position.count / 3;
      entries.push({
        group: boreGroup,
        road,
        bore,
        p0: { x: q0.x, y: road.heightAt(bore.from), z: q0.z },
        p1: { x: q1.x, y: road.heightAt(bore.to), z: q1.z },
        triangles: triCount,
      });
      group.add(boreGroup);
    }
  }

  return {
    group,
    entries,
    /**
     * Shows only bores within `BORE_DARK.drawDist` of a portal or currently containing the camera.
     * @param {THREE.Camera} camera
     */
    update(camera) {
      const p = camera.position;
      const state = boreLightFactor(ground.roads, p.x, p.z, p.y);
      let anyVisible = false;
      for (const e of entries) {
        const show = boreVisible(e, p.x, p.y, p.z, state.hit, BORE_DARK.drawDist);
        e.group.visible = show;
        if (show) anyVisible = true;
      }
      if (capMesh) capMesh.visible = anyVisible;
      return { ...state, hideOutside: state.inBore && state.depth > BORE_DARK.hideOutsideDist };
    },
  };
}
