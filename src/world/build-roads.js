/**
 * Road ribbons and gas station forecourts. A ribbon has seven columns across: skirt,
 * edge, three across the lane surface, edge, skirt. The surface is flat across at the
 * road profile height; the skirts drop by SINK over SKIRT to the carved terrain, the
 * same shape Ground.at reports. Higher priority roads sit a few millimeters higher so
 * junctions never z-fight. A road with a sidewalk (`walk`) has four more: a curb up and the
 * sidewalk on each side, 16 cm above the road.
 *
 * Junctions (junctions.js) are paved as one patch each, and the ribbons drop their skirts and
 * sidewalks inside them. The ribbon pieces are merged per 256 m cell and material, so a city of
 * hundreds of streets costs a few draw calls per cell.
 */

import * as THREE from 'three';
import { psxBasic, psxLambert } from '../render/psx.js';
import { bakeGeometry } from '../render/bake.js';
import { MeshBuilder } from '../render/builder.js';
import { asphaltTexture, concreteTexture, drawAsphaltBase, drawDustEdges, drawWornPaint, gravelTexture, laneAsphaltTexture, plainAsphaltTexture, plankTexture, riverbedTexture, shoulderTexture, sidewalkTexture, makeCanvas, canvasTexture } from '../render/textures.js';
import { makeRng } from '../core/rng.js';
import { padHeight } from './ground.js';
import { SKIRT, SINK } from './roads.js';
import { placeDeadEndBoards } from './highway.js';
import { inStretch } from './merge.js';
import { MARKING, placeMarkings } from './markings.js';
import { junctionPatch, patchHeight, walkGaps } from './junctions.js';

export const TILE = 12;
const CHUNK_ROWS = 90;
/** Curb height, meters. */
const CURB = 0.16;
/** Side of the cells ribbons are merged in, meters. */
const MERGE_CELL = 256;

function goreTexture() {
  const W = 512;
  const H = 768;
  const c = makeCanvas(W, H);
  const g = c.getContext('2d');
  drawAsphaltBase(g, W, H, 23, { patches: true, cracks: false, wrapX: false, wrapY: true });
  const pc = makeCanvas(W, H);
  const pg = pc.getContext('2d');
  pg.strokeStyle = '#c9c4b2';
  pg.lineWidth = 32;
  pg.beginPath();
  for (let y = -256; y < 1024; y += 128) {
    pg.moveTo(32, y);
    pg.lineTo(256, y + 128);
    pg.lineTo(480, y);
  }
  pg.stroke();
  pg.fillStyle = '#c9c4b2';
  pg.fillRect(0, 0, 32, H);
  pg.fillRect(480, 0, 32, H);
  const mask = makeCanvas(W, H);
  const mg = mask.getContext('2d');
  const img = mg.createImageData(W, H);
  const rng = makeRng(24);
  for (let i = 0; i < img.data.length; i += 4) {
    if (rng.next() < 0.1) img.data[i + 3] = 255;
  }
  mg.putImageData(img, 0, 0);
  pg.globalCompositeOperation = 'destination-out';
  pg.drawImage(mask, 0, 0);
  pg.globalCompositeOperation = 'source-over';
  g.drawImage(pc, 0, 0);
  drawDustEdges(g, W, H, 25);
  return canvasTexture(c, { repeat: true, smooth: true });
}

/** The thick dashed line between a carriageway and the lane a slip road adds beside it. */
function laneAddTexture() {
  const W = 256;
  const H = 512;
  const c = makeCanvas(W, H);
  const g = c.getContext('2d');
  drawAsphaltBase(g, W, H, 29, { patches: false, cracks: false, wrapX: false, wrapY: true });
  drawWornPaint(g, 96, 0, 64, 256, 30);
  return canvasTexture(c, { repeat: true, smooth: true });
}

/**
 * Where each road shares an edge with a slip road: on the carriageway its left side along the
 * attached stretch and the gore, on the slip road its right side over the same stretch. No
 * skirt is drawn there, so the two surfaces meet at one seam.
 * @param {import('./roads.js').RoadNetwork} roads
 * @returns {Map<import('./roads.js').Road, { side: 1 | -1, a: number, b: number }[]>}
 */
function sharedEdges(roads) {
  const out = new Map();
  const add = (road, side, a, b) => {
    if (!out.has(road)) out.set(road, []);
    out.get(road).push({ side, a, b });
  };
  for (const ramp of roads.roads) {
    const sl = ramp.def.slip;
    const carriage = sl && roads.byId.get(sl.carriageId);
    if (!sl || !carriage) continue;
    if (sl.kind === 'exit') {
      add(carriage, 1, sl.attach[0], sl.nose + sl.gore);
      add(ramp, -1, 0, sl.rampNose + sl.gore);
    } else {
      add(carriage, 1, sl.nose - sl.gore, sl.attach[1]);
      add(ramp, -1, sl.rampNose - sl.gore, ramp.path.length);
    }
  }
  return out;
}

/**
 * @param {import('./roads.js').Road} road @param {number} r0 @param {number} r1
 * @param {{ side: 1 | -1, a: number, b: number }[] | undefined} shared
 * @param {number[][] | undefined} inJunction stretches of this road inside a junction
 * @param {{ side: 1 | -1, a: number, b: number, drop?: number }[] | undefined} gaps stretches with no sidewalk on one side
 * @param {import('./ground.js').Ground} ground
 */
function ribbon(road, r0, r1, shared, inJunction, gaps, ground) {
  const p = road.path;
  const lift = 0.012 * road.priority;
  const rows = r1 - r0 + 1;
  const walk = road.walk;
  const nc = walk ? 11 : 7;
  const pos = new Float32Array(rows * nc * 3);
  const uv = new Float32Array(rows * nc * 2);
  const concreteL = new Uint8Array(rows);
  const concreteR = new Uint8Array(rows);
  const isRamp = road.def.cls === 'ramp';
  for (let r = 0; r < rows; r++) {
    const i = (r0 + r) % p.n;
    const s = (r0 + r) * p.step;
    const x = p.x[i];
    const z = p.z[i];
    const lx = p.tz[i];
    const lz = -p.tx[i];
    const h = road.h[i] + lift;
    const bank = road.bank[i];
    // A dirt track opens like a funnel where it leaves the asphalt.
    const end = road.def.cls === 'forest' && road.surface === 'gravel' ? Math.max(0, 1 - Math.min(s, p.length - s) / FUNNEL) : 0;
    const hw = road.hwAt(s) * (1 + 0.9 * end * end);
    let skirtL = road.skirt;
    let skirtR = road.skirt;
    let dropL = SINK - 0.02;
    let dropR = SINK - 0.02;
    let wL = walk;
    let wR = walk;
    for (const e of shared || []) {
      if (!inStretch(p.wrapS(s), [e.a, e.b], p.length, p.closed)) continue;
      if (e.side > 0) {
        skirtR = 0;
        dropR = 0;
      } else {
        skirtL = 0;
        dropL = 0;
      }
    }
    if (isRamp && (s < 12 || s > p.length - 12)) {
      skirtL = skirtR = 0;
      dropL = dropR = 0;
    }
    const inBore = road.bores.length > 0 && road.boreAt(s);
    if (inBore || (inJunction && inJunction.some(([a, b]) => s >= a && s <= b))) {
      skirtL = skirtR = 0;
      dropL = dropR = 0;
      wL = wR = 0;
    }
    for (const e of gaps || []) {
      if (s < e.a || s > e.b) continue;
      if (e.side > 0) wR = 0;
      else wL = 0;
    }
    const cols = walk
      ? [-(hw + wL + skirtL), -(hw + wL), -hw, -hw, -hw / 2, 0, hw / 2, hw, hw, hw + wR, hw + wR + skirtR]
      : [-(hw + skirtL), -hw, -hw / 2, 0, hw / 2, hw, hw + skirtR];
    let cL = wL ? CURB : 0;
    let cR = wR ? CURB : 0;
    for (const e of gaps || []) {
      if (!e.drop) continue;
      if (s >= e.a - e.drop && s < e.a) {
        const k = (e.a - s) / e.drop;
        if (e.side > 0) cR *= k;
        else cL *= k;
      } else if (s > e.b && s <= e.b + e.drop) {
        const k = (s - e.b) / e.drop;
        if (e.side > 0) cR *= k;
        else cL *= k;
      }
    }
    const inBed = road.surface === 'riverbed' || road.surface === 'ford';
    const onRiverBridge = road.riverSpans !== null && road.riverSpanAt(s) !== null;
    if (!inBore && !inBed && !onRiverBridge && road.liftAt(s) <= 1.2) {
      if (skirtL > 0) {
        const dL = cols[0];
        const thL = ground.hf.at(x + lx * dL, z + lz * dL);
        const hL = h + bank * dL;
        if (hL - thL >= 0.6) {
          dropL = hL + cL - (thL - 0.15);
          concreteL[r] = 1;
        }
      }
      if (skirtR > 0) {
        const dR = cols[nc - 1];
        const thR = ground.hf.at(x + lx * dR, z + lz * dR);
        const hR = h + bank * dR;
        if (hR - thR >= 0.6) {
          dropR = hR + cR - (thR - 0.15);
          concreteR[r] = 1;
        }
      }
    }
    const drop = walk ? [dropL - cL, -cL, -cL, 0, 0, 0, 0, 0, -cR, -cR, dropR - cR] : [dropL, 0, 0, 0, 0, 0, dropR];
    for (let c = 0; c < nc; c++) {
      const k = r * nc + c;
      const d = cols[c];
      pos[k * 3] = x + lx * d;
      pos[k * 3 + 1] = h + bank * d - drop[c];
      pos[k * 3 + 2] = z + lz * d;
      uv[k * 2] = (d + hw) / (2 * hw);
      uv[k * 2 + 1] = s / TILE;
    }
    if (walk) {
      // Sidewalk vertices are in meters about the tile's middle, 4 m a unit, so the tactile strip
      // runs down it and never onto the curb face.
      for (const [c, side, w] of [[1, 1, wL], [2, -1, wL], [8, 1, wR], [9, -1, wR]]) uv[(r * nc + c) * 2] = 0.5 + (side * w) / 8;
    }
  }
  const surf = [];
  const skirt = [];
  const side = [];
  const deck = [];
  const lane0 = walk ? 3 : 1;
  const lane1 = walk ? 7 : 5;
  for (let r = 0; r < rows - 1; r++) {
    // Beside a deck or a bridge (or an embankment 0.6 m or higher) there is no dirt: that strip is concrete.
    const s0 = (r0 + r) * p.step;
    const s1 = s0 + p.step;
    const isDeck = road.liftAt(s0) > 0.5 || (road.riverSpans !== null && road.riverSpanAt(s0) !== null);
    const whollyInJunction = !!(inJunction && inJunction.some(([a, b]) => s0 >= a && s1 <= b));
    for (let c = 0; c < nc - 1; c++) {
      if (whollyInJunction && c >= lane0 && c < lane1) continue;
      const a = r * nc + c;
      const b = a + 1;
      const d = a + nc;
      const e = d + 1;
      const isConcreteEdge = isDeck || (c === 0 && (concreteL[r] || concreteL[r + 1])) || (c === nc - 2 && (concreteR[r] || concreteR[r + 1]));
      const list = c === 0 || c === nc - 2 ? (isConcreteEdge ? deck : skirt) : c >= lane0 && c < lane1 ? surf : side;
      list.push(a, e, b, a, d, e);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex([...surf, ...skirt, ...side, ...deck]);
  geo.addGroup(0, surf.length, 0);
  geo.addGroup(surf.length, skirt.length, 1);
  if (side.length) geo.addGroup(surf.length + skirt.length, side.length, 2);
  if (deck.length) geo.addGroup(surf.length + skirt.length + side.length, deck.length, 3);
  geo.computeVertexNormals();
  return geo;
}

/**
 * One paved patch per junction (`junctionPatch`: the outline through the edges of every road leaving
 * it, following the roads' heights a little above the highest of them, so lane paint and curbs stop at
 * it), merged per MERGE_CELL like the ribbons so a far cell's patches are culled with its roads.
 * @param {import('./junctions.js').Junction[]} junctions
 * @returns {Map<string, { b: MeshBuilder, x: number, z: number, n: number }>}
 */
function buildJunctions(junctions) {
  /** @type {Map<string, { b: MeshBuilder, x: number, z: number, n: number }>} */
  const cells = new Map();
  for (const j of junctions) {
    const patch = junctionPatch(j);
    if (!patch) continue;
    const key = `${Math.floor(j.x / MERGE_CELL)},${Math.floor(j.z / MERGE_CELL)}`;
    let cell = cells.get(key);
    if (!cell) cells.set(key, (cell = { b: new MeshBuilder(), x: 0, z: 0, n: 0 }));
    cell.x += j.x;
    cell.z += j.z;
    cell.n++;
    for (const t of patch.tris) {
      const [a, b, c] = /** @type {[number, number, number][]} */ (t);
      cell.b.tri('asphalt', a, b, c, [a[0] / TILE, a[2] / TILE], [b[0] / TILE, b[2] / TILE], [c[0] / TILE, c[2] / TILE]);
    }
  }
  return cells;
}

/**
 * The painted gore of every slip road: the wedge between the carriageway's left edge and the
 * ramp's right edge from the nose until the gap is about a lane wide.
 */
function buildGores(ground) {
  const b = new MeshBuilder();
  const N = 16;
  for (const road of ground.roads.roads) {
    const g = road.def.slip;
    const carriage = g && ground.roads.byId.get(g.carriageId);
    if (!g || !carriage) continue;
    const exit = g.kind === 'exit';
    const dir = exit ? 1 : -1;
    const far = carriage.path.sample(carriage.path.wrapS(g.nose + dir * g.gore));
    const reach = carriage.hw + road.hw + 3.5;
    const rFar = road.path.nearest(far.x + far.tz * reach, far.z - far.tx * reach).s;
    const ptsC = [];
    const ptsR = [];
    for (let k = 0; k <= N; k++) {
      const t = k / N;
      const sC = carriage.path.wrapS(g.nose + dir * t * g.gore);
      const sR = g.rampNose + (rFar - g.rampNose) * t;
      const pC = carriage.path.sample(sC);
      const pR = road.path.sample(sR);
      const hwC = carriage.hwAt(sC);
      const hwR = road.hwAt(sR);
      const yC = carriage.heightAt(sC) + 0.012 * carriage.priority + 0.004;
      const yR = road.heightAt(sR) + 0.012 * road.priority + 0.004;
      ptsC.push([pC.x + pC.tz * hwC, yC, pC.z - pC.tx * hwC]);
      ptsR.push([pR.x - pR.tz * hwR, yR, pR.z + pR.tx * hwR]);
    }
    for (let k = 0; k < N; k++) {
      const [c0, c1, r0, r1] = exit ? [ptsC[k], ptsC[k + 1], ptsR[k], ptsR[k + 1]] : [ptsC[k + 1], ptsC[k], ptsR[k + 1], ptsR[k]];
      const v0 = (k / N) * (g.gore / 8);
      const v1 = ((k + 1) / N) * (g.gore / 8);
      b.quad('gore', c0, r0, r1, c1, exit ? [0, v0, 1, v1] : [0, v1, 1, v0]);
    }

    // The dashed line over the seam where the slip road runs beside the carriageway. It covers
    // both roads' solid edge lines, and narrows with the ramp so it never hangs over the grass.
    const [a, z] = g.attach;
    const len = carriage.path.closed ? carriage.path.wrapS(z - a) : z - a;
    const steps = Math.ceil(len / 4);
    let prev = null;
    for (let k = 0; k <= steps; k++) {
      const s = a + (k / steps) * len;
      const sC = carriage.path.wrapS(s);
      const pC = carriage.path.sample(sC);
      const edge = carriage.hwAt(sC);
      const on = road.path.nearest(pC.x + pC.tz * edge, pC.z - pC.tx * edge);
      const outer = Math.max(0, Math.min(0.6, 2 * road.hwAt(on.s) - 0.1));
      const y = carriage.heightAt(sC) + 0.012 * carriage.priority + 0.004;
      const at = (d) => [pC.x + pC.tz * (edge + d), y, pC.z - pC.tx * (edge + d)];
      const row = { i: at(-0.8), o: at(outer), v: s / 12, f: (0.8 + outer) / 1.4 };
      if (prev) {
        b.tri('dash', prev.i, prev.o, row.o, [0, prev.v], [prev.f, prev.v], [row.f, row.v]);
        b.tri('dash', prev.i, row.o, row.i, [0, prev.v], [row.f, row.v], [0, row.v]);
      }
      prev = row;
    }
  }
  return b;
}

function padGeometry(pad) {
  const step = 3;
  const nu = Math.ceil((pad.hw * 2) / step) + 1;
  const nv = Math.ceil((pad.hd * 2) / step) + 1;
  const pos = [];
  const uv = [];
  const idx = [];
  for (let j = 0; j < nv; j++) {
    for (let i = 0; i < nu; i++) {
      const u = -pad.hw + (i / (nu - 1)) * pad.hw * 2;
      const v = -pad.hd + (j / (nv - 1)) * pad.hd * 2;
      const x = pad.cx + pad.ux * u + pad.vx * v;
      const z = pad.cz + pad.uz * u + pad.vz * v;
      pos.push(x, padHeight(pad, x, z) + 0.006, z);
      uv.push(x / 4, z / 4);
    }
  }
  const flip = pad.ux * pad.vz - pad.uz * pad.vx > 0;
  for (let j = 0; j < nv - 1; j++) {
    for (let i = 0; i < nu - 1; i++) {
      const a = j * nu + i;
      const b = a + 1;
      const c = a + nu;
      const d = c + 1;
      if (flip) idx.push(a, d, b, a, c, d);
      else idx.push(a, b, d, a, d, c);
    }
  }
  const curb = (u0, v0, u1, v1) => {
    const base = pos.length / 3;
    for (const [u, v] of [[u0, v0], [u1, v1]]) {
      const x = pad.cx + pad.ux * u + pad.vx * v;
      const z = pad.cz + pad.uz * u + pad.vz * v;
      const y = padHeight(pad, x, z);
      pos.push(x, y + 0.006, z, x, y - SINK - 0.1, z);
      uv.push(0, 0, 0, 0.1, 0, 0, 0, 0.1);
    }
    idx.push(base, base + 1, base + 3, base, base + 3, base + 2);
  };
  const { hw, hd } = pad;
  const corners = [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]];
  for (let i = 0; i < 4; i++) {
    const [a, b] = flip ? [corners[(i + 1) % 4], corners[i]] : [corners[i], corners[(i + 1) % 4]];
    curb(a[0], a[1], b[0], b[1]);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Concatenates geometries that share the same group layout (material index per group).
 * @param {THREE.BufferGeometry[]} geos @param {number} groups
 */
function mergeGroups(geos, groups) {
  let verts = 0;
  for (const g of geos) verts += g.attributes.position.count;
  const pos = new Float32Array(verts * 3);
  const nrm = new Float32Array(verts * 3);
  const uv = new Float32Array(verts * 2);
  /** @type {number[][]} */
  const idx = Array.from({ length: groups }, () => []);
  let base = 0;
  for (const g of geos) {
    pos.set(/** @type {Float32Array} */ (g.attributes.position.array), base * 3);
    nrm.set(/** @type {Float32Array} */ (g.attributes.normal.array), base * 3);
    uv.set(/** @type {Float32Array} */ (g.attributes.uv.array), base * 2);
    const index = /** @type {THREE.BufferAttribute} */ (g.index).array;
    for (const gr of g.groups) {
      const list = idx[gr.materialIndex ?? 0];
      for (let k = gr.start; k < gr.start + gr.count; k++) list.push(index[k] + base);
    }
    base += g.attributes.position.count;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  const all = [];
  let start = 0;
  idx.forEach((list, m) => {
    if (!list.length) return;
    geo.addGroup(start, list.length, m);
    for (const v of list) all.push(v);
    start += list.length;
  });
  geo.setIndex(all);
  geo.computeBoundingSphere();
  return geo;
}

function snowGravelTexture() {
  const S = 128;
  const c = makeCanvas(S, S);
  const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d'));
  const rng = makeRng(411);
  g.fillStyle = '#dfe6ee';
  g.fillRect(0, 0, S, S);
  for (let i = 0; i < 600; i++) {
    const x = rng.range(0, S);
    const y = rng.range(0, S);
    const w = rng.range(1, 3.5);
    const h = rng.range(1, 3.5);
    const r = rng.next();
    g.fillStyle = r < 0.3 ? 'rgba(250,252,255,0.75)' : r < 0.65 ? 'rgba(176,188,200,0.45)' : 'rgba(128,124,116,0.38)';
    g.fillRect(x, y, w, h);
  }
  g.fillStyle = 'rgba(155,164,174,0.28)';
  g.fillRect(26, 0, 18, S);
  g.fillRect(84, 0, 18, S);
  return canvasTexture(c, { repeat: true, smooth: true });
}

function chuteSignTexture() {
  const S = 64;
  const c = makeCanvas(S, S);
  const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d'));
  g.fillStyle = '#e6b422';
  g.fillRect(0, 0, S, S);
  g.strokeStyle = '#202226';
  g.lineWidth = 4;
  g.strokeRect(4, 4, S - 8, S - 8);
  g.fillStyle = '#202226';
  g.beginPath();
  g.moveTo(14, 16);
  g.lineTo(50, 44);
  g.lineTo(50, 34);
  g.lineTo(22, 12);
  g.closePath();
  g.fill();
  g.fillRect(14, 46, 36, 5);
  return canvasTexture(c, { smooth: true });
}

function buildChuteMouths(ground, grid) {
  const b = new MeshBuilder();
  const q = { x: 0, z: 0, tx: 0, tz: 1 };
  let count = 0;
  for (const road of ground.roads.roads) {
    if (!road.def.chute || /** @type {any} */ (road.def).rampLift || road.path.length < 30) continue;
    for (const [s, outDir] of /** @type {[number, number][]} */ ([[12, -1], [road.path.length - 12, 1]])) {
      road.path.sample(s, q);
      const y = road.heightAt(s);
      const fx = q.tx * outDir;
      const fz = q.tz * outDir;
      const yaw = Math.atan2(fx, fz);
      const lx = q.tz;
      const lz = -q.tx;
      const off = road.hw + 0.75;
      for (const side of [1, -1]) {
        const px = q.x + lx * off * side;
        const pz = q.z + lz * off * side;
        if (ground.roads.carriageway(px, pz, 0.3, y)) continue;
        const foot = Math.min(y, ground.hf.at(px, pz)) - 0.4;
        const baseY = foot - y;
        b.push(px, y, pz, yaw);
        b.setColor(0xe6e4de);
        b.box('post', 0, (baseY + 0.95) * 0.5, 0, 0.14, 0.95 - baseY, 0.14);
        b.setColor(0xd96818);
        b.box('post', 0, 0.72, 0, 0.155, 0.22, 0.155);
        b.setColor(0xe6e4de);
        b.box('post', 0, 1.0, 0, 0.15, 0.1, 0.15);
        if (side === (outDir > 0 ? -1 : 1)) {
          b.setColor(0x555a60);
          b.box('post', 0, 1.25, 0, 0.08, 0.55, 0.08);
          b.setColor(0x3a3e44);
          b.box('post', 0, 1.48, -0.02, 0.58, 0.46, 0.04);
          b.setColor(0xffffff);
          b.quad('sign', [0.28, 1.26, 0.01], [-0.28, 1.26, 0.01], [-0.28, 1.7, 0.01], [0.28, 1.7, 0.01], [0, 0, 1, 1]);
          b.quad('sign', [-0.28, 1.26, -0.05], [0.28, 1.26, -0.05], [0.28, 1.7, -0.05], [-0.28, 1.7, -0.05], [0, 0, 1, 1]);
        }
        b.pop();
      }
      count++;
    }
  }
  if (!count) return null;
  const built = b.geometry(['post', 'sign']);
  const mats = {
    post: psxLambert({ vertexColors: true, baked: true }),
    sign: psxLambert({ map: chuteSignTexture(), emissiveMap: chuteSignTexture(), emissive: 0x2a2a24, baked: true, side: THREE.DoubleSide }),
  };
  const mesh = new THREE.Mesh(bakeGeometry(built.geometry, grid, { wrap: 0.6 }), built.keys.map((k) => mats[k]));
  mesh.name = 'chute-mouths';
  return mesh;
}

/** Meters over which a dirt track widens toward its mouth. */
const FUNNEL = 11;

export function buildRoads(ground, grid, boards = placeDeadEndBoards(ground)) {
  const shoulder = psxLambert({ map: shoulderTexture(), baked: true });
  const bedMat = psxLambert({ map: riverbedTexture(), baked: true, wet: true });
  const mats = {
    asphalt: psxLambert({ map: asphaltTexture(), baked: true, wet: true }),
    gravel: psxLambert({ map: gravelTexture(), baked: true }),
    wood: psxLambert({ map: plankTexture(), baked: true, wet: true, side: THREE.DoubleSide }),
    snowGravel: psxLambert({ map: snowGravelTexture(), baked: true }),
    riverbed: bedMat,
    ford: bedMat,
  };
  const laneMats = new Map();
  const surfaceOf = (road) => {
    if (road.def.snow) return mats.snowGravel;
    if (road.surface !== 'asphalt' || !road.def.lanes || road.def.lines === 'center' || !road.def.lines) return mats[road.surface] || mats.asphalt;
    const lanes = road.def.lines === 'none' ? 0 : road.def.lanes;
    const twoWay = !road.def.oneway && lanes % 2 === 0;
    const key = twoWay ? -lanes : lanes;
    if (!laneMats.has(key)) laneMats.set(key, psxLambert({ map: laneAsphaltTexture(lanes, twoWay), baked: true, wet: true }));
    return laneMats.get(key);
  };
  const group = new THREE.Group();
  group.name = 'roads';
  const chunks = [];
  group.userData.chunks = chunks;
  const shared = sharedEdges(ground.roads);
  const gaps = walkGaps(ground.roads.roads);
  const concrete = psxLambert({ map: concreteTexture(), baked: true, side: THREE.DoubleSide });
  const walkMat = psxLambert({ map: sidewalkTexture(), baked: true, color: 0xb8b6b0, wet: true });
  /** @type {Map<string, { geos: THREE.BufferGeometry[], mats: THREE.Material[], x: number, z: number, n: number }>} */
  const buckets = new Map();
  for (const road of ground.roads.roads) {
    if (road.walkKind) continue;
    const p = road.path;
    const last = p.closed ? p.n : p.n - 1;
    const surface = surfaceOf(road);
    for (let r0 = 0; r0 < last; r0 += CHUNK_ROWS) {
      const r1 = Math.min(last, r0 + CHUNK_ROWS);
      const geo = ribbon(road, r0, r1, shared.get(road), ground.junctionSpans.get(road), gaps.get(road), ground);
      const mid = ((r0 + r1) >> 1) % p.n;
      const key = `${Math.floor(p.x[mid] / MERGE_CELL)},${Math.floor(p.z[mid] / MERGE_CELL)},${surface.uuid}`;
      let bucket = buckets.get(key);
      if (!bucket) buckets.set(key, (bucket = { geos: [], mats: surface === mats.wood || surface === bedMat ? Array(4).fill(surface) : [surface, shoulder, walkMat, concrete], x: 0, z: 0, n: 0 }));
      bucket.geos.push(geo);
      bucket.x += p.x[mid];
      bucket.z += p.z[mid];
      bucket.n++;
    }
  }
  for (const [key, bucket] of buckets) {
    const geo = bakeGeometry(mergeGroups(bucket.geos, 4), grid, { wrap: 0.6 });
    for (const g of bucket.geos) g.dispose();
    const mesh = new THREE.Mesh(geo, bucket.mats);
    mesh.name = `roads-${key.split(',').slice(0, 2).join(',')}`;
    group.add(mesh);
    chunks.push({ mesh, x: bucket.x / bucket.n, z: bucket.z / bucket.n });
  }
  for (const pad of ground.pads) {
    const mesh = new THREE.Mesh(bakeGeometry(padGeometry(pad), grid, { wrap: 0.6 }), concrete);
    mesh.name = `pad-${pad.id}`;
    group.add(mesh);
  }

  const goreMeshBuilder = buildGores(ground);
  const goreData = goreMeshBuilder.geometry(['gore', 'dash']);
  if (goreData.geometry.attributes.position && goreData.geometry.attributes.position.count > 0) {
    const goreMat = psxLambert({ map: goreTexture(), baked: true, wet: true, side: THREE.DoubleSide });
    const dashMat = psxLambert({ map: laneAddTexture(), baked: true, wet: true, side: THREE.DoubleSide });
    const goreMesh = new THREE.Mesh(bakeGeometry(goreData.geometry, grid, { wrap: 0.6 }), [goreMat, dashMat]);
    goreMesh.name = 'road-gores';
    group.add(goreMesh);
  }

  const junctionMat = psxLambert({ map: plainAsphaltTexture(), baked: true, wet: true, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
  for (const [key, cell] of buildJunctions(ground.junctions)) {
    const data = cell.b.geometry(['asphalt']);
    if (!data.geometry.attributes.position || !data.geometry.attributes.position.count) continue;
    const mesh = new THREE.Mesh(bakeGeometry(data.geometry, grid, { wrap: 0.6 }), [junctionMat]);
    mesh.name = `junctions-${key}`;
    group.add(mesh);
    chunks.push({ mesh, x: cell.x / cell.n, z: cell.z / cell.n });
  }

  const paint = buildMarkings(placeMarkings(ground.junctions, ground.roads.roads), ground);
  if (paint) {
    const mesh = new THREE.Mesh(bakeGeometry(paint.geometry, grid, { wrap: 0.6 }), paint.keys.map((k) => markingMats()[k]));
    mesh.name = 'road-markings';
    group.add(mesh);
  }

  const deadEnds = buildDeadEndBoards(boards, grid);
  if (deadEnds) group.add(deadEnds);
  const deadEndLamps = buildDeadEndLamps(boards);
  if (deadEndLamps) group.add(deadEndLamps);
  const chuteMouths = buildChuteMouths(ground, grid);
  if (chuteMouths) group.add(chuteMouths);

  return group;
}

/** One mesh for the two amber warning lamps mounted atop every dead-end board. */
function buildDeadEndLamps(boards) {
  if (!boards.length) return null;
  const b = new MeshBuilder();
  for (const db of boards) {
    b.push(db.x, db.y, db.z, db.yaw);
    const y = db.bottom + db.h + 0.07;
    for (const u of [-db.w * 0.35, db.w * 0.35]) {
      b.box('lamp', u, y, -0.04, 0.16, 0.14, 0.1, { bottom: true });
    }
    b.pop();
  }
  const mesh = new THREE.Mesh(b.geometry(['lamp']).geometry, psxBasic({ color: 0xffa020, lit: true }));
  mesh.name = 'dead-end-lamps';
  return mesh;
}

/** One mesh (one draw call) for all red-and-white chevron barrier boards behind dead-end spurs. */
function buildDeadEndBoards(boards, grid) {
  if (!boards.length) return null;
  const b = new MeshBuilder();
  const sUv = [0.05, 0.05, 0.15, 0.2];
  const fUv = [0, 0.25, 1, 1];
  for (const db of boards) {
    b.push(db.x, db.y, db.z, db.yaw);
    const y1 = db.bottom + db.h;
    const fy = db.foot - db.y;
    const ph = y1 - fy;
    for (const u of [-db.w * 0.35, db.w * 0.35]) {
      b.box('b', u, fy + ph / 2, 0.06, 0.12, ph, 0.12);
    }
    b.pop();
  }
  const postVerts = b.part('b').pos.length / 3;
  for (const db of boards) {
    b.push(db.x, db.y, db.z, db.yaw);
    const hw = db.w / 2;
    const y0 = db.bottom;
    const y1 = db.bottom + db.h;
    b.quad('b', [-hw, y0, 0], [hw, y0, 0], [hw, y1, 0], [-hw, y1, 0], sUv);
    b.quad('b', [-hw, y0, 0], [-hw, y0, -0.08], [-hw, y1, -0.08], [-hw, y1, 0], sUv);
    b.quad('b', [hw, y0, -0.08], [hw, y0, 0], [hw, y1, 0], [hw, y1, -0.08], sUv);
    b.quad('b', [-hw, y1, -0.08], [hw, y1, -0.08], [hw, y1, 0], [-hw, y1, 0], sUv);
    b.quad('b', [-hw, y0, 0], [hw, y0, 0], [hw, y0, -0.08], [-hw, y0, -0.08], sUv);
    b.quad('b', [hw, y0, -0.08], [-hw, y0, -0.08], [-hw, y1, -0.08], [hw, y1, -0.08], fUv);
    b.pop();
  }
  const built = b.geometry(['b']);
  const geo = built.geometry;
  const uv = /** @type {THREE.BufferAttribute} */ (geo.attributes.uv);
  // Default box UVs sit in [0, 1]; pull post faces into the bottom dark steel band so one texture draws everything.
  for (let i = 0; i < postVerts; i++) uv.setXY(i, 0.1, 0.1);
  const mesh = new THREE.Mesh(bakeGeometry(geo, grid, { wrap: 0.6 }), deadEndMat());
  mesh.name = 'dead-end-boards';
  return mesh;
}

let _deadEndMat = null;
function deadEndMat() {
  if (_deadEndMat) return _deadEndMat;
  const W = 256;
  const H = 128;
  const c = makeCanvas(W, H);
  const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d'));
  g.fillStyle = '#555a60';
  g.fillRect(0, 0, W, H);
  const bh = 96;
  g.fillStyle = '#b9b6ab';
  g.fillRect(0, 0, W, bh);
  g.fillStyle = '#c0241f';
  const step = 32;
  const mid = W / 2;
  for (let k = 0; k < mid; k += step) {
    g.beginPath();
    g.moveTo(mid - k, 0);
    g.lineTo(mid - k - 16, 0);
    g.lineTo(mid - k - 32, bh / 2);
    g.lineTo(mid - k - 16, bh);
    g.lineTo(mid - k, bh);
    g.lineTo(mid - k - 16, bh / 2);
    g.closePath();
    g.fill();
    g.beginPath();
    g.moveTo(mid + k, 0);
    g.lineTo(mid + k + 16, 0);
    g.lineTo(mid + k + 32, bh / 2);
    g.lineTo(mid + k + 16, bh);
    g.lineTo(mid + k, bh);
    g.lineTo(mid + k + 16, bh / 2);
    g.closePath();
    g.fill();
  }
  const tex = canvasTexture(c, { smooth: true });
  _deadEndMat = psxLambert({ map: tex, emissiveMap: tex, emissive: 0x2c2c2c, baked: true, side: THREE.DoubleSide });
  return _deadEndMat;
}

/** The zebra crossings and stop lines at the town's junctions (`markings.js`), as one mesh. */
function buildMarkings(markings, ground) {
  if (!markings.length) return null;
  const b = new MeshBuilder();
  const period = MARKING.bar + MARKING.space;
  for (const m of markings) {
    const [sin, cos] = [Math.sin(m.yaw), Math.cos(m.yaw)];
    // In pieces of a meter or so that follow the surface: a crossing on a slope is not flat, and swallowed half a zebra.
    const at = (/** @type {number} */ u, /** @type {number} */ v) => {
      const x = m.x + cos * u + sin * v;
      const z = m.z - sin * u + cos * v;
      const y = (m.patch && patchHeight(m.patch, x, z)) ?? ground.at(x, z, m.y + 1).h + 0.04;
      return /** @type {[number, number, number]} */ ([x, y + 0.008, z]);
    };
    const x = m.w / 2;
    const z = m.d / 2;
    // The zebra's bars run with the traffic, so its texture repeats across the road.
    const uv = m.kind === 'zebra' ? [-x / period, 0, x / period, 1] : [0, 0, 1, 1];
    let nu = Math.max(1, Math.ceil(m.w / 1.2));
    let nv = Math.max(1, Math.ceil(m.d / 1.2));
    // Most crossings are flat, and one piece will do.
    const [p00, p10, p01] = [at(-x, -z), at(x, -z), at(-x, z)];
    let bent = 0;
    for (let i = 0; i <= nu; i++) {
      for (let k = 0; k <= nv; k++) bent = Math.max(bent, Math.abs(at(-x + (m.w * i) / nu, -z + (m.d * k) / nv)[1] - p00[1] - ((p10[1] - p00[1]) * i) / nu - ((p01[1] - p00[1]) * k) / nv));
    }
    if (bent < 0.012) nu = nv = 1;
    for (let i = 0; i < nu; i++) {
      for (let k = 0; k < nv; k++) {
        const [f0, f1, g0, g1] = [i / nu, (i + 1) / nu, k / nv, (k + 1) / nv];
        const [x0, x1, z0, z1] = [-x + m.w * f0, -x + m.w * f1, -z + m.d * g0, -z + m.d * g1];
        const across = (/** @type {number} */ f) => uv[0] + (uv[2] - uv[0]) * f;
        b.quad(m.kind, at(x1, z0), at(x0, z0), at(x0, z1), at(x1, z1), [across(1 - f1), g0, across(1 - f0), g1]);
      }
    }
  }
  return b.geometry(['zebra', 'stop']);
}

let _markingMats = null;
function markingMats() {
  if (!_markingMats) {
    const rng = makeRng(83);
    const zc = makeCanvas(64, 16);
    const zg = /** @type {CanvasRenderingContext2D} */ (zc.getContext('2d'));
    const zImg = zg.createImageData(64, 16);
    for (let y = 0; y < 16; y++) {
      const edge = 32 + (y % 2 === 0 ? rng.int(-1, 1) : 0);
      for (let x = 0; x < edge; x++) {
        const worn = rng.next() < 0.1;
        const o = (y * 64 + x) * 4;
        zImg.data[o] = worn ? 164 : 201;
        zImg.data[o + 1] = worn ? 160 : 196;
        zImg.data[o + 2] = worn ? 146 : 178;
        zImg.data[o + 3] = 255;
      }
    }
    zg.putImageData(zImg, 0, 0);
    const sc = makeCanvas(64, 16);
    const sg = /** @type {CanvasRenderingContext2D} */ (sc.getContext('2d'));
    const sImg = sg.createImageData(64, 16);
    for (let i = 0; i < sImg.data.length; i += 4) {
      const worn = rng.next() < 0.1;
      sImg.data[i] = worn ? 164 : 201;
      sImg.data[i + 1] = worn ? 160 : 196;
      sImg.data[i + 2] = worn ? 146 : 178;
      sImg.data[i + 3] = 255;
    }
    sg.putImageData(sImg, 0, 0);
    _markingMats = {
      zebra: psxLambert({ map: canvasTexture(zc, { repeat: true, smooth: true }), baked: true, wet: true, alphaTest: 0.5, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }),
      stop: psxLambert({ map: canvasTexture(sc, { repeat: true, smooth: true }), baked: true, wet: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }),
    };
  }
  return _markingMats;
}
