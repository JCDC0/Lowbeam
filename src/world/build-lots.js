/**
 * Meshes for the landmark models made in Blender (assets/models/*.json, see lots.js for the data
 * and tools/blender/ for the scripts that build them). Each material becomes a PSX material: a
 * named texture from textures.js (window, metal, shutter, concrete, asphalt) or a sign painted
 * from the lot's name, lit by the light pools, or unlit when the model marks it emissive (lamps,
 * lit glass, signs). The colors go into the vertices, so a lot is one draw call a texture and not one a
 * material, and what stands inside (materials named `in-`) is a mesh of its own, drawn only from near.
 */

import { FONT, heavyText } from '../render/fonts.js';
import * as THREE from 'three';
import { setPoolLight } from '../render/pools.js';
import { psxBasic, psxLambert } from '../render/psx.js';
import { asphaltTexture, canvasTexture, concreteTexture, makeCanvas, metalTexture, shutterTexture, windowTextures } from '../render/textures.js';
import { lotFrame } from './lots.js';

/** @typedef {import('./lots.js').ModelData} ModelData */

/**
 * Fetches every model the lots use. A model that fails to load is left out: its lot stays an
 * empty paved yard.
 * @param {string[]} names
 * @returns {Promise<Record<string, ModelData>>}
 */
export async function loadModels(names) {
  /** @type {Record<string, ModelData>} */
  const out = {};
  await Promise.all([...new Set(names)].map(async (name) => {
    try {
      const res = await fetch(`assets/models/${name}.json`);
      if (res.ok) out[name] = await res.json();
    } catch {
      // A missing model leaves an empty lot.
    }
  }));
  return out;
}

/** Sign colors per lot kind: background, text, border. */
const SIGN_STYLE = {
  police: ['#1d4fa6', '#ffffff', '#e8eef8'],
  garage: ['#f2c230', '#141416', '#d8382e'],
  hideout: ['#2a2a2a', '#c8c0b0', '#555'],
};

/** @param {string} text @param {string} kind */
function signTexture(text, kind) {
  const [bg, ink, edge] = SIGN_STYLE[kind] || SIGN_STYLE.garage;
  // A garage's name is read from 150 m: letters as tall as the board, squeezed to fit.
  if (kind === 'garage') {
    const c = makeCanvas(512, 128);
    const g = c.getContext('2d');
    g.fillStyle = bg;
    g.fillRect(0, 0, 512, 128);
    g.fillStyle = edge;
    g.fillRect(0, 0, 512, 9);
    g.fillRect(0, 119, 512, 9);
    g.fillStyle = ink;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = `92px ${FONT.display}`;
    heavyText(g, text, 256, 68, 92, 484);
    return canvasTexture(c);
  }
  const c = makeCanvas(256, 64);
  const g = c.getContext('2d');
  g.fillStyle = bg;
  g.fillRect(0, 0, 256, 64);
  g.strokeStyle = edge;
  g.lineWidth = 4;
  g.strokeRect(4, 4, 248, 56);
  g.fillStyle = ink;
  const hasJp = /[\u3000-\u9fff]/.test(text);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  if (hasJp) {
    g.font = `bold ${text.length > 14 ? 26 : 32}px ${FONT.jp}`;
    g.fillText(text, 128, 34, 236);
  } else {
    const size = text.length > 14 ? 17 : 21;
    g.font = `${size}px ${FONT.display}`;
    heavyText(g, text, 128, 34, size, 236);
  }
  return canvasTexture(c);
}

/** How far a lot's inside and a hiding spot are drawn, meters. */
export const INTERIOR_DRAW = 160;
export const HIDE_DRAW = 460;

/** What a material is drawn with: its texture, 'glow' when unlit, 'plain' without one. @param {ModelData['materials'][number]} mt */
const classOf = (mt) => (mt.name.endsWith('-weld') ? 'weld' : mt.tex.startsWith('sign:') ? 'sign' : mt.emissive ? 'glow' : mt.tex || 'plain');

/** @param {string} kind */
function makeMaterial(kind) {
  const win = kind === 'window' ? windowTextures() : null;
  switch (kind) {
    case 'weld': return psxBasic({ color: 0xffffff });
    case 'glow': return psxBasic({ vertexColors: true });
    case 'window': return psxLambert({ vertexColors: true, map: win.map, emissiveMap: win.emissive, emissive: 0xffffff, baked: true });
    case 'metal': return psxLambert({ vertexColors: true, map: metalTexture(), baked: true });
    case 'shutter': return psxLambert({ vertexColors: true, map: shutterTexture(), baked: true });
    case 'concrete': return psxLambert({ vertexColors: true, map: concreteTexture(), baked: true });
    case 'asphalt': return psxLambert({ vertexColors: true, map: asphaltTexture(), baked: true });
    default: return psxLambert({ vertexColors: true, baked: true, side: THREE.DoubleSide });
  }
}

/**
 * The outside or the inside of a model as one geometry with a group a class, or null when it has none.
 * @param {ModelData} m @param {boolean} inside
 * @returns {{ geo: THREE.BufferGeometry, kinds: string[] } | null}
 */
function halfOf(m, inside) {
  const groups = m.groups.filter((g) => m.materials[g.material].name.startsWith('in-') === inside);
  if (!groups.length) return null;
  const kinds = [...new Set(groups.map((g) => classOf(m.materials[g.material])))];
  const count = groups.reduce((n, g) => n + g.count, 0);
  const [position, normal, color] = [new Float32Array(count * 3), new Float32Array(count * 3), new Float32Array(count * 3)];
  const uv = new Float32Array(count * 2);
  const geo = new THREE.BufferGeometry();
  const c = new THREE.Color();
  let at = 0;
  kinds.forEach((kind, k) => {
    const start = at;
    for (const g of groups) {
      if (classOf(m.materials[g.material]) !== kind) continue;
      position.set(m.position.slice(g.start * 3, (g.start + g.count) * 3), at * 3);
      normal.set(m.normal.slice(g.start * 3, (g.start + g.count) * 3), at * 3);
      uv.set(m.uv.slice(g.start * 2, (g.start + g.count) * 2), at * 2);
      c.set(m.materials[g.material].color);
      for (let i = 0; i < g.count; i++) c.toArray(color, (at + i) * 3);
      at += g.count;
    }
    geo.addGroup(start, at - start, k);
  });
  geo.setAttribute('position', new THREE.BufferAttribute(position, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setAttribute('color', new THREE.BufferAttribute(color, 3));
  geo.setAttribute('bake', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
  geo.computeBoundingSphere();
  return { geo, kinds };
}

/**
 * The model of each lot, placed and turned to its road: a mesh for the outside and, where the model has one, a second for the inside.
 * `userData.far` is how far each is drawn.
 * @param {import('./lots.js').LotPad[]} lots @param {Record<string, ModelData>} models
 * @param {import('./scatter.js').BakeLight[]} [lights] the world's, for the welders' that flicker
 */
export function buildLots(lots, models, lights = []) {
  const group = new THREE.Group();
  group.name = 'lots';
  /** @type {Map<string, ReturnType<typeof halfOf>[]>} */
  const halves = new Map();
  /** @type {Map<string, THREE.Material>} */
  const shared = new Map();
  const welders = lights.filter((l) => l.flicker);
  for (const pad of lots) {
    const m = models[pad.lot.model];
    if (!m) continue;
    if (!halves.has(m.name)) halves.set(m.name, [halfOf(m, false), halfOf(m, true)]);
    const text = pad.lot.sign || pad.lot.name;
    halves.get(m.name).forEach((half, inside) => {
      if (!half) return;
      const mats = half.kinds.map((kind) => {
        if (kind === 'sign' && !shared.has(`sign ${text}`)) {
          const map = signTexture(text, pad.lot.kind);
          shared.set(`sign ${text}`, psxLambert({ map, emissiveMap: map, emissive: 0xb0b0b0, baked: true }));
        }
        if (kind === 'sign') return shared.get(`sign ${text}`);
        if (!shared.has(kind)) shared.set(kind, makeMaterial(kind));
        return shared.get(kind);
      });
      const mesh = new THREE.Mesh(half.geo, mats);
      const f = lotFrame(pad);
      mesh.position.set(f.x, f.y, f.z);
      // Climbs by a slant, not a turn: the walls stay upright, as its colliders do.
      mesh.matrix.makeRotationY(f.yaw).multiply(new THREE.Matrix4().set(1, 0, 0, 0, f.rise, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1)).setPosition(f.x, f.y, f.z);
      mesh.matrixAutoUpdate = false;
      // Or it is measured where it is not yet (`measure` in world.js), and no distance is too far to draw it.
      mesh.matrixWorldNeedsUpdate = true;
      mesh.name = `lot-${pad.lot.id}${inside ? '-inside' : ''}`;
      mesh.userData.far = inside ? INTERIOR_DRAW : pad.lot.kind === 'hide' ? HIDE_DRAW : undefined;
      const weld = /** @type {THREE.MeshBasicMaterial | undefined} */ (mats[half.kinds.indexOf('weld')]);
      if (weld) flicker(mesh, weld, welders.find((l) => Math.hypot(l.x - f.x, l.z - f.z) < 20));
      group.add(mesh);
    });
  }
  return group;
}

/**
 * Lets a welder's arc flicker whenever its mesh is drawn: bursts of a second or two, a pause between them.
 * @param {THREE.Mesh} mesh @param {THREE.MeshBasicMaterial} weld @param {import('./scatter.js').BakeLight} [light]
 */
function flicker(mesh, weld, light) {
  let lit = true;
  mesh.onBeforeRender = (_r, _s, _c, _g, material) => {
    if (material !== weld) return;
    const t = performance.now() / 1000;
    const on = Math.sin(t * 1.3) > -0.2 && Math.sin(t * 47) + Math.sin(t * 31) > -0.7;
    if (on === lit) return;
    lit = on;
    weld.color.set(on ? 0xe4f4ff : 0x3a2418);
    if (light) setPoolLight(light, on);
  };
}
