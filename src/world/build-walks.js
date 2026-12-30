/**
 * Three.js mesh builder and cell-batched LOD view for pedestrian stairs and town passages
 * (`walks.js`). Packs sixteen 64x64 procedural tiles (stone with grain/joints/moss, herringbone
 * clay pavers, basalt, concrete, alpine gravel, timber, bamboo, drains, tactile bumps, signs,
 * glass, snow poles) into one 256x256 atlas so each 320 m cell draws in one solid and one glow
 * mesh near (<= 220 m), one coarse mesh at mid range (220..600 m), and nothing past 600 m.
 */

import * as THREE from 'three';
import { makeRng } from '../core/rng.js';
import { bakeGeometry } from '../render/bake.js';
import { psxBasic, psxLambert } from '../render/psx.js';
import { makeCanvas } from '../render/textures.js';
import { ATLAS_TILES, buildWalkMeshData, mergeWalkLayers, walkCellLod } from './walks.js';

/** @type {THREE.CanvasTexture | null} */
let _atlas = null;

/** Draws a 64x64 tile into `(col, row)` of the 256x256 atlas. */
function drawWalkAtlas() {
  const c = makeCanvas(256, 256);
  const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d'));
  const rng = makeRng(0x57a1a5);

  /** @param {number} tile @param {(ox: number, oy: number) => void} fn */
  const paintTile = (tile, fn) => {
    const ox = (tile & 3) * 64;
    const oy = ((tile >> 2) & 3) * 64;
    g.save();
    g.beginPath();
    g.rect(ox, oy, 64, 64);
    g.clip();
    fn(ox, oy);
    g.restore();
  };

  /** @param {number} ox @param {number} oy @param {number} count @param {number} alpha */
  const grain = (ox, oy, count, alpha = 0.14) => {
    for (let i = 0; i < count; i++) {
      const px = ox + Math.floor(rng.next() * 64);
      const py = oy + Math.floor(rng.next() * 64);
      const lit = rng.next() > 0.5 ? 255 : 0;
      g.fillStyle = `rgba(${lit},${lit},${lit},${(alpha * (0.4 + rng.next() * 0.6)).toFixed(3)})`;
      g.fillRect(px, py, 1 + (rng.next() > 0.7 ? 1 : 0), 1 + (rng.next() > 0.7 ? 1 : 0));
    }
  };

  // 0: Grey granite stone (grain, mortar joints, moss).
  paintTile(ATLAS_TILES.granite, (ox, oy) => {
    g.fillStyle = '#c8cbc7';
    g.fillRect(ox, oy, 64, 64);
    for (let row = 0; row < 4; row++) {
      const y = oy + row * 16;
      const shift = (row % 2) * 16;
      for (let col = -1; col < 3; col++) {
        const x = ox + col * 32 + shift;
        const v = 186 + Math.floor((rng.next() - 0.5) * 28);
        g.fillStyle = `rgb(${v},${v + 2},${v - 1})`;
        g.fillRect(x + 1, y + 1, 30, 14);
      }
    }
    grain(ox, oy, 420, 0.18);
    // Mortar joints.
    g.fillStyle = 'rgba(42,46,44,0.58)';
    for (let row = 0; row < 4; row++) {
      const y = oy + row * 16;
      g.fillRect(ox, y, 64, 2);
      const shift = (row % 2) * 16;
      for (let col = 0; col < 2; col++) g.fillRect(ox + ((col * 32 + shift) % 64), y, 2, 16);
    }
    // Moss tucked into joints and weathered corners.
    for (let i = 0; i < 46; i++) {
      const row = Math.floor(rng.next() * 4);
      const mx = ox + Math.floor(rng.next() * 62);
      const my = oy + row * 16 + Math.floor((rng.next() - 0.3) * 5);
      g.fillStyle = rng.next() > 0.4 ? 'rgba(72,108,52,0.55)' : 'rgba(94,132,62,0.45)';
      g.fillRect(mx, my, 2 + Math.floor(rng.next() * 4), 2 + Math.floor(rng.next() * 2));
    }
  });

  // 1: Packed alpine gravel.
  paintTile(ATLAS_TILES.gravel, (ox, oy) => {
    g.fillStyle = '#c4bba8';
    g.fillRect(ox, oy, 64, 64);
    for (let i = 0; i < 380; i++) {
      const px = ox + Math.floor(rng.next() * 62);
      const py = oy + Math.floor(rng.next() * 62);
      const v = 132 + Math.floor(rng.next() * 90);
      g.fillStyle = `rgb(${v},${Math.max(0, v - 8)},${Math.max(0, v - 20)})`;
      g.fillRect(px, py, 2 + (rng.next() > 0.7 ? 1 : 0), 2);
    }
    grain(ox, oy, 220, 0.16);
  });

  // 2: Dark basalt flagstones with damp moss seams.
  paintTile(ATLAS_TILES.basalt, (ox, oy) => {
    g.fillStyle = '#b4b8c0';
    g.fillRect(ox, oy, 64, 64);
    for (let row = 0; row < 2; row++) {
      const y = oy + row * 32;
      const shift = row * 18;
      for (let col = -1; col < 3; col++) {
        const x = ox + col * 32 + shift;
        const v = 165 + Math.floor((rng.next() - 0.5) * 26);
        g.fillStyle = `rgb(${v},${v + 3},${v + 8})`;
        g.fillRect(x + 2, y + 2, 28, 28);
      }
    }
    grain(ox, oy, 300, 0.15);
    g.fillStyle = 'rgba(26,30,36,0.72)';
    for (let row = 0; row < 2; row++) {
      const y = oy + row * 32;
      g.fillRect(ox, y, 64, 3);
      g.fillRect(ox + ((row * 18) % 64), y, 3, 32);
      g.fillRect(ox + ((row * 18 + 32) % 64), y, 3, 32);
    }
    for (let i = 0; i < 36; i++) {
      const mx = ox + Math.floor(rng.next() * 60);
      const my = oy + (rng.next() > 0.5 ? 0 : 32) + Math.floor(rng.next() * 4);
      g.fillStyle = 'rgba(66,112,56,0.6)';
      g.fillRect(mx, my, 3, 2);
    }
  });

  // 3: Rough weathered concrete.
  paintTile(ATLAS_TILES.concrete, (ox, oy) => {
    g.fillStyle = '#d4d4d0';
    g.fillRect(ox, oy, 64, 64);
    grain(ox, oy, 520, 0.16);
    g.fillStyle = 'rgba(68,66,62,0.34)';
    g.fillRect(ox, oy + 31, 64, 2);
    g.fillRect(ox + 31, oy, 2, 64);
    for (let i = 0; i < 16; i++) {
      const sx = ox + Math.floor(rng.next() * 62);
      g.fillStyle = 'rgba(60,58,54,0.12)';
      g.fillRect(sx, oy, 2, 64);
    }
  });

  // 4: Herringbone clay pavers.
  paintTile(ATLAS_TILES.herringbone, (ox, oy) => {
    g.fillStyle = '#5c544e';
    g.fillRect(ox, oy, 64, 64);
    const step = 8;
    for (let y = -16; y < 80; y += step) {
      for (let x = -16; x < 80; x += step) {
        const ix = Math.floor((x + 16) / step);
        const iy = Math.floor((y + 16) / step);
        const horiz = (ix + iy) % 2 === 0;
        const v = 188 + Math.floor((rng.next() - 0.5) * 38);
        g.fillStyle = `rgb(${v},${Math.max(0, v - 14)},${Math.max(0, v - 22)})`;
        if (horiz) g.fillRect(ox + x + 1, oy + y + 1, step * 2 - 2, step - 2);
        else g.fillRect(ox + x + 1, oy + y + 1, step - 2, step * 2 - 2);
      }
    }
    grain(ox, oy, 220, 0.12);
  });

  // 5: Timber wood grain.
  paintTile(ATLAS_TILES.timber, (ox, oy) => {
    g.fillStyle = '#c8b49c';
    g.fillRect(ox, oy, 64, 64);
    for (let x = 0; x < 64; x += 2) {
      const v = 178 + Math.floor(Math.sin(x * 0.45) * 18 + (rng.next() - 0.5) * 20);
      g.fillStyle = `rgb(${v},${v - 10},${v - 22})`;
      g.fillRect(ox + x, oy, 2, 64);
    }
    for (let i = 0; i < 6; i++) {
      g.fillStyle = 'rgba(65,42,24,0.35)';
      g.fillRect(ox + Math.floor(rng.next() * 58), oy + Math.floor(rng.next() * 58), 3, 5);
    }
  });

  // 6: Vertical split bamboo fence slats with nodes and black twine.
  paintTile(ATLAS_TILES.bamboo, (ox, oy) => {
    g.fillStyle = '#b4b086';
    g.fillRect(ox, oy, 64, 64);
    for (let x = 0; x < 64; x += 4) {
      const shade = 165 + Math.floor((rng.next() - 0.5) * 34);
      g.fillStyle = `rgb(${shade},${shade + 10},${shade - 18})`;
      g.fillRect(ox + x, oy, 3, 64);
      g.fillStyle = 'rgba(35,32,20,0.45)';
      g.fillRect(ox + x + 3, oy, 1, 64);
      const nodeY = oy + 10 + ((x * 7) % 44);
      g.fillStyle = 'rgba(54,48,28,0.6)';
      g.fillRect(ox + x, nodeY, 3, 2);
    }
    g.fillStyle = '#241e18';
    g.fillRect(ox, oy + 14, 64, 3);
    g.fillRect(ox, oy + 46, 64, 3);
  });

  // 7: Slotted side drain grate.
  paintTile(ATLAS_TILES.drain, (ox, oy) => {
    g.fillStyle = '#9aa0a6';
    g.fillRect(ox, oy, 64, 64);
    g.fillStyle = '#262a2e';
    for (let y = 4; y < 60; y += 8) {
      g.fillRect(ox + 6, oy + y, 22, 4);
      g.fillRect(ox + 36, oy + y, 22, 4);
    }
    g.fillStyle = '#70767c';
    g.fillRect(ox, oy, 4, 64);
    g.fillRect(ox + 60, oy, 4, 64);
    grain(ox, oy, 120, 0.12);
  });

  // 8: Yellow tactile tenji blocks (raised dot grid).
  paintTile(ATLAS_TILES.tactile, (ox, oy) => {
    g.fillStyle = '#e6be26';
    g.fillRect(ox, oy, 64, 64);
    g.strokeStyle = 'rgba(130,96,12,0.45)';
    g.lineWidth = 2;
    g.strokeRect(ox + 1, oy + 1, 62, 62);
    for (let r = 0; r < 4; r++) {
      for (let col = 0; col < 4; col++) {
        const cx = ox + 8 + col * 16;
        const cy = oy + 8 + r * 16;
        g.fillStyle = 'rgba(125,92,10,0.65)';
        g.beginPath();
        g.arc(cx + 1, cy + 1, 4.5, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = '#fff08c';
        g.beginPath();
        g.arc(cx, cy, 4.2, 0, Math.PI * 2);
        g.fill();
      }
    }
  });

  // 9: Japanese blue circular pedestrian-only road sign.
  paintTile(ATLAS_TILES.pedSign, (ox, oy) => {
    g.fillStyle = '#1458b0';
    g.fillRect(ox, oy, 64, 64);
    g.strokeStyle = '#f4f6f8';
    g.lineWidth = 4;
    g.beginPath();
    g.arc(ox + 32, oy + 32, 26, 0, Math.PI * 2);
    g.stroke();
    g.fillStyle = '#f4f6f8';
    // Adult silhouette.
    g.beginPath();
    g.arc(ox + 26, oy + 19, 4.5, 0, Math.PI * 2);
    g.fill();
    g.fillRect(ox + 22, oy + 25, 8, 15);
    g.fillRect(ox + 20, oy + 39, 4, 12);
    g.fillRect(ox + 27, oy + 39, 4, 12);
    // Child silhouette beside adult.
    g.beginPath();
    g.arc(ox + 41, oy + 26, 3.6, 0, Math.PI * 2);
    g.fill();
    g.fillRect(ox + 38, oy + 31, 6, 11);
    g.fillRect(ox + 36, oy + 42, 3, 9);
    g.fillRect(ox + 42, oy + 42, 3, 9);
  });

  // 10: Shrine torii plaque (gold border + calligraphy strokes).
  paintTile(ATLAS_TILES.plaque, (ox, oy) => {
    g.fillStyle = '#1c1816';
    g.fillRect(ox, oy, 64, 64);
    g.strokeStyle = '#d8aa42';
    g.lineWidth = 4;
    g.strokeRect(ox + 4, oy + 4, 56, 56);
    g.fillStyle = '#e8c45e';
    for (const [x, y, w, h] of [[24, 14, 16, 4], [30, 12, 4, 16], [20, 26, 24, 3], [22, 34, 20, 4], [30, 32, 4, 20], [19, 44, 26, 4]]) {
      g.fillRect(ox + x, oy + y, w, h);
    }
  });

  // 11: Canopy glass with mullions and diagonal reflections.
  paintTile(ATLAS_TILES.glass, (ox, oy) => {
    const grad = g.createLinearGradient(ox, oy, ox + 64, oy + 64);
    grad.addColorStop(0, '#c6e6f0');
    grad.addColorStop(0.5, '#8cbcd0');
    grad.addColorStop(1, '#b8dce8');
    g.fillStyle = grad;
    g.fillRect(ox, oy, 64, 64);
    g.strokeStyle = 'rgba(255,255,255,0.5)';
    g.lineWidth = 5;
    g.beginPath();
    g.moveTo(ox + 8, oy + 64);
    g.lineTo(ox + 42, oy);
    g.moveTo(ox + 28, oy + 64);
    g.lineTo(ox + 60, oy);
    g.stroke();
    g.strokeStyle = '#38424c';
    g.lineWidth = 4;
    g.strokeRect(ox + 1, oy + 1, 62, 62);
  });

  // 12: Red-and-white reflective snow pole stripes.
  paintTile(ATLAS_TILES.snowPole, (ox, oy) => {
    g.fillStyle = '#f2f2f0';
    g.fillRect(ox, oy, 64, 64);
    g.fillStyle = '#d42a22';
    for (let y = 0; y < 64; y += 16) g.fillRect(ox, oy + y, 64, 8);
  });

  // 13: Brushed painted metal.
  paintTile(ATLAS_TILES.metal, (ox, oy) => {
    const grad = g.createLinearGradient(ox, oy, ox + 64, oy);
    grad.addColorStop(0, '#b8bec4');
    grad.addColorStop(0.35, '#e8ecf0');
    grad.addColorStop(0.7, '#adb4bc');
    grad.addColorStop(1, '#ced4da');
    g.fillStyle = grad;
    g.fillRect(ox, oy, 64, 64);
    grain(ox, oy, 90, 0.08);
  });

  // 14: Ribbed Japanese washi lantern / fabric.
  paintTile(ATLAS_TILES.fabric, (ox, oy) => {
    g.fillStyle = '#f4f0e8';
    g.fillRect(ox, oy, 64, 64);
    g.fillStyle = 'rgba(0,0,0,0.12)';
    for (let y = 0; y < 64; y += 8) g.fillRect(ox, oy + y, 64, 2);
    grain(ox, oy, 100, 0.08);
  });

  // 15: Leafy foliage for potted plants.
  paintTile(ATLAS_TILES.foliage, (ox, oy) => {
    g.fillStyle = '#88b478';
    g.fillRect(ox, oy, 64, 64);
    for (let i = 0; i < 180; i++) {
      const px = ox + Math.floor(rng.next() * 60);
      const py = oy + Math.floor(rng.next() * 60);
      const v = 100 + Math.floor(rng.next() * 110);
      g.fillStyle = `rgb(${Math.floor(v * 0.72)},${v},${Math.floor(v * 0.62)})`;
      g.fillRect(px, py, 3, 3);
    }
  });

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

/** Shared procedural walk texture atlas (16 tiles at 64x64 px each). */
export function walkAtlasTexture() {
  if (!_atlas) _atlas = drawWalkAtlas();
  return _atlas;
}

/**
 * Converts a pure indexed layer into a Three.js `BufferGeometry`.
 * @param {import('./walks.js').PureMeshLayer} layer
 * @param {import('../render/bake.js').LightGrid | null} grid
 * @param {boolean} bake
 */
function layerToGeometry(layer, grid, bake) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(layer.pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(layer.nrm, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(layer.col, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(layer.uv, 2));
  geo.setIndex(new THREE.BufferAttribute(layer.idx, 1));
  if (bake && grid) bakeGeometry(geo, grid, { wrap: 0.45 });
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Cell-batched renderer for all walks: 1 solid + 1 glow mesh per 320 m cell near (<= 220 m),
 * 1 coarse mesh from 220 m to 600 m, hidden past 600 m.
 */
export class WalksView {
  /**
   * @param {ReturnType<typeof import('./walks.js').placeWalks>} data
   * @param {import('../render/bake.js').LightGrid | null} [grid]
   */
  constructor(data, grid = null) {
    this.group = new THREE.Group();
    this.group.name = 'walks';
    const atlas = walkAtlasTexture();
    this.solidMat = psxLambert({ map: atlas, vertexColors: true, baked: true });
    this.glowMat = psxBasic({ vertexColors: true, lit: true });
    /** @type {{ key: string, cx: number, cz: number, rad: number, nearSolid: THREE.Mesh | null, nearGlow: THREE.Mesh | null, coarseSolid: THREE.Mesh | null }[]} */
    this.cells = [];
    this.totalNearTris = 0;
    this.totalCoarseTris = 0;

    for (const [key, list] of data.cells) {
      /** @type {import('./walks.js').PureMeshLayer[]} */ const nearSolids = [];
      /** @type {import('./walks.js').PureMeshLayer[]} */ const nearGlows = [];
      /** @type {import('./walks.js').PureMeshLayer[]} */ const coarseSolids = [];
      let minX = Infinity;
      let maxX = -Infinity;
      let minZ = Infinity;
      let maxZ = -Infinity;

      for (const w of list) {
        const near = buildWalkMeshData(w, 'near');
        if (near.solid.tris > 0) nearSolids.push(near.solid);
        if (near.glow.tris > 0) nearGlows.push(near.glow);
        this.totalNearTris += near.tris;
        if (near.bounds.min[0] < minX) minX = near.bounds.min[0];
        if (near.bounds.max[0] > maxX) maxX = near.bounds.max[0];
        if (near.bounds.min[2] < minZ) minZ = near.bounds.min[2];
        if (near.bounds.max[2] > maxZ) maxZ = near.bounds.max[2];

        const coarse = buildWalkMeshData(w, 'coarse');
        if (coarse.solid.tris > 0) coarseSolids.push(coarse.solid);
        this.totalCoarseTris += coarse.tris;
      }

      const cx = Number.isFinite(minX) ? (minX + maxX) * 0.5 : list[0].mid.x;
      const cz = Number.isFinite(minZ) ? (minZ + maxZ) * 0.5 : list[0].mid.z;
      const rad = Number.isFinite(minX) ? Math.hypot(maxX - minX, maxZ - minZ) * 0.5 : 80;

      /** @type {THREE.Mesh | null} */ let nearSolid = null;
      if (nearSolids.length) {
        const geo = layerToGeometry(mergeWalkLayers(nearSolids), grid, true);
        nearSolid = new THREE.Mesh(geo, this.solidMat);
        nearSolid.name = `walks-solid-${key}`;
        nearSolid.castShadow = false;
        nearSolid.receiveShadow = true;
        this.group.add(nearSolid);
      }

      /** @type {THREE.Mesh | null} */ let nearGlow = null;
      if (nearGlows.length) {
        const geo = layerToGeometry(mergeWalkLayers(nearGlows), null, false);
        nearGlow = new THREE.Mesh(geo, this.glowMat);
        nearGlow.name = `walks-glow-${key}`;
        this.group.add(nearGlow);
      }

      /** @type {THREE.Mesh | null} */ let coarseSolid = null;
      if (coarseSolids.length) {
        const geo = layerToGeometry(mergeWalkLayers(coarseSolids), grid, true);
        coarseSolid = new THREE.Mesh(geo, this.solidMat);
        coarseSolid.name = `walks-coarse-${key}`;
        coarseSolid.castShadow = false;
        coarseSolid.receiveShadow = true;
        coarseSolid.visible = false;
        this.group.add(coarseSolid);
      }

      this.cells.push({ key, cx, cz, rad, nearSolid, nearGlow, coarseSolid });
    }
  }

  /** Switches each cell between near, coarse, and hidden by horizontal distance to `camera`. @param {THREE.Camera} camera */
  update(camera) {
    const p = camera.position;
    for (const c of this.cells) {
      const lod = walkCellLod(Math.hypot(c.cx - p.x, c.cz - p.z), c.rad);
      const near = lod === 'near';
      const mid = lod === 'coarse';
      if (c.nearSolid) c.nearSolid.visible = near;
      if (c.nearGlow) c.nearGlow.visible = near;
      if (c.coarseSolid) c.coarseSolid.visible = mid;
    }
  }

  /** Releases all geometries and materials owned by this view. */
  dispose() {
    this.group.parent?.remove(this.group);
    for (const c of this.cells) {
      c.nearSolid?.geometry.dispose();
      c.nearGlow?.geometry.dispose();
      c.coarseSolid?.geometry.dispose();
    }
    this.cells.length = 0;
    this.solidMat.dispose();
    this.glowMat.dispose();
  }
}
