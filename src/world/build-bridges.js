/**
 * The concrete of overpasses and viaducts: the slab's side faces, its underside, the
 * parapets along both edges and the piers. The road surface itself is the normal ribbon
 * from build-roads.js; this adds what holds it up. Where the road sits on a low
 * embankment (a lift under about two meters) the side faces reach down to the ground, so
 * the approach ramps read as retaining walls.
 *
 * A dual carriageway on a viaduct (a road with a `median`, Route 1) is one deck: the forward
 * carriageway's slab runs on under the median to the far edge of the reverse one, the median is
 * decked over, and neither carriageway has a parapet or a slab face on its median side. Where a slip
 * road runs along a deck there is no parapet between the two (`Bridge.open`, from the scatter).
 *
 * A plank way (surface `wood`) has none of this: two beams under its edges and a pair of piles every few meters.
 */

import * as THREE from 'three';
import { MeshBuilder } from '../render/builder.js';
import { psxLambert } from '../render/psx.js';
import { bakeGeometry } from '../render/bake.js';
import { concreteTexture } from '../render/textures.js';
import { SKIRT, SINK, ELEVATED } from './roads.js';
import { LOW_SLAB, SLAB_DROP } from './river-bridges.js';

/** Thickness of the slab under the road surface. */
export const SLAB = SLAB_DROP - SINK;
const PARAPET_HEIGHT = 0.95;
const PARAPET_THICK = 0.45;
/** A plank way's edge beams (m down from the planks), the path steps between two pairs of piles, and a pile's radius. */
const BEAM = 0.4;
const PILES = 2;
const PILE = 0.15;

/**
 * @param {import('./scatter.js').Bridge[]} bridges
 * @param {import('./ground.js').Ground} ground
 * @param {import('../render/bake.js').LightGrid} grid
 */
export function buildBridges(bridges, ground, grid) {
  const group = new THREE.Group();
  group.name = 'bridges';
  if (!bridges.length) return group;
  const mat = psxLambert({ map: concreteTexture(), baked: true, side: THREE.DoubleSide });
  // The underside takes no light pools: the lamps on a deck stand above it and the street lamps
  // under one point down, away from it. A faint glow, the city's light thrown back up, keeps it
  // reading as a ceiling over the avenue instead of a hole in the sky.
  const under = psxLambert({ map: concreteTexture(), color: 0x8a8a8a, emissive: 0x1c1c22, side: THREE.DoubleSide });
  const wood = psxLambert({ color: 0x55442f, baked: true, side: THREE.DoubleSide });
  const b = new MeshBuilder();
  const below = (x, z) => ground.at(x, z).h;

  for (const br of bridges) {
    const road = br.road;
    const p = road.path;
    // hwAt, not hw: a slip road's deck tapers in from nothing beside its carriageway.
    const width = (i) => road.hwAt(i * p.step);
    const lift = 0.012 * road.priority;
    const top = (i) => road.h[i] + lift;
    const at = (i, d, y) => [p.x[i] + p.tz[i] * d, y, p.z[i] - p.tx[i] * d];
    const groundAt = (i, d) => below(p.x[i] + p.tz[i] * d, p.z[i] - p.tx[i] * d);
    if (road.surface === 'wood') {
      for (let i = br.i0; i < br.i1; i++) {
        const j = i + 1;
        for (const d of [-width(i), width(i)]) {
          b.quad('w', at(i, d, top(i) - BEAM), at(j, d, top(j) - BEAM), at(j, d, top(j) - 0.03), at(i, d, top(i) - 0.03));
          if ((i - br.i0) % PILES) continue;
          const [x, y, z] = at(i, d * 0.94, top(i) - 0.05);
          const foot = groundAt(i, d * 0.94) - 0.5;
          b.cylinder('w', x, (y + foot) / 2, z, PILE, y - foot, 6, 'y', { caps: false });
        }
        if ((i - br.i0) % PILES) continue;
        b.push(p.x[i], top(i) - BEAM - 0.1, p.z[i], Math.atan2(p.tx[i], p.tz[i]));
        b.box('w', 0, 0, 0, width(i) * 2 + 0.3, 0.2, 0.24, { bottom: true });
        b.pop();
      }
      continue;
    }
    if (br.kind === 'low') {
      const edge = (k) => width(k) + 0.5;
      for (let i = br.i0; i < br.i1; i++) {
        const j = i + 1;
        const uA = (i * p.step) / 4;
        const uB = (j * p.step) / 4;
        b.quad('c', at(i, -edge(i), top(i) + 0.008), at(j, -edge(j), top(j) + 0.008), at(j, edge(j), top(j) + 0.008), at(i, edge(i), top(i) + 0.008), [uA, 0, uB, 1]);
        b.quad('u', at(i, -edge(i), top(i) - LOW_SLAB), at(j, -edge(j), top(j) - LOW_SLAB), at(j, edge(j), top(j) - LOW_SLAB), at(i, edge(i), top(i) - LOW_SLAB), [uA, 0, uB, 1]);
        for (const side of [1, -1]) {
          const dTop = (k) => side * edge(k);
          const dBot = (k) => side * (edge(k) + 0.2);
          b.quad('c', at(i, dBot(i), top(i) - LOW_SLAB), at(j, dBot(j), top(j) - LOW_SLAB), at(j, dTop(j), top(j) + 0.008), at(i, dTop(i), top(i) + 0.008), [uA, 0, uB, 0.3]);
        }
        if ((i - br.i0) % 4 === 0 && i > br.i0) {
          const foot = Math.min(groundAt(i, 0), top(i) - LOW_SLAB) - 0.5;
          const mid = (top(i) - LOW_SLAB + foot) * 0.5;
          b.push(p.x[i], mid, p.z[i], Math.atan2(p.tx[i], p.tz[i]));
          b.box('c', 0, 0, 0, width(i) * 1.8, top(i) - LOW_SLAB - foot, 0.7);
          b.pop();
        }
      }
      continue;
    }
    for (let i = br.i0; i < br.i1; i++) {
      const j = i + 1;
      const elevated = road.lift[i] > ELEVATED - 0.3 || road.lift[j] > ELEVATED - 0.3 || !!br.river;
      const uA = (i * p.step) / 4;
      const uB = (j * p.step) / 4;
      const median = road.def.median || 0;
      const twin = median && road.def.id.endsWith('-f');
      const far = (k) => -(width(k) + median + width(k) + SKIRT);
      for (const side of [1, -1]) {
        if (side < 0 && median) {
          if (!twin) continue;
          const lowI = Math.max(groundAt(i, far(i)) - 0.15, top(i) - SINK - SLAB);
          const lowJ = Math.max(groundAt(j, far(j)) - 0.15, top(j) - SINK - SLAB);
          b.quad('c', at(j, far(j), lowJ), at(i, far(i), lowI), at(i, far(i), top(i) - SINK), at(j, far(j), top(j) - SINK), [uA, 0, uB, 1]);
          b.quad('c', at(i, -width(i), top(i) - 0.02), at(j, -width(j), top(j) - 0.02), at(j, -width(j) - median, top(j) - 0.02), at(i, -width(i) - median, top(i) - 0.02), [uA, 0, uB, 0.8]);
          continue;
        }
        const dEdge = (k) => side * (width(k) + SKIRT);
        const lowI = Math.max(groundAt(i, dEdge(i)) - 0.15, top(i) - SINK - SLAB);
        const lowJ = Math.max(groundAt(j, dEdge(j)) - 0.15, top(j) - SINK - SLAB);
        b.quad('c', at(i, dEdge(i), lowI), at(j, dEdge(j), lowJ), at(j, dEdge(j), top(j) - SINK), at(i, dEdge(i), top(i) - SINK), [uA, 0, uB, 1]);
        if (br.open[side > 0 ? 0 : 1][i - br.i0]) continue;
        const dOut = (k) => side * (width(k) + (br.river ? 0.05 + PARAPET_THICK : 0.05));
        const dIn = (k) => side * (width(k) + (br.river ? 0.05 : 0.05 - PARAPET_THICK));
        b.quad('c', at(i, dOut(i), top(i)), at(j, dOut(j), top(j)), at(j, dOut(j), top(j) + PARAPET_HEIGHT), at(i, dOut(i), top(i) + PARAPET_HEIGHT), [uA, 0, uB, 0.4]);
        b.quad('c', at(i, dIn(i), top(i)), at(j, dIn(j), top(j)), at(j, dIn(j), top(j) + PARAPET_HEIGHT), at(i, dIn(i), top(i) + PARAPET_HEIGHT), [uA, 0, uB, 0.4]);
        b.quad('c', at(i, dIn(i), top(i) + PARAPET_HEIGHT), at(j, dIn(j), top(j) + PARAPET_HEIGHT), at(j, dOut(j), top(j) + PARAPET_HEIGHT), at(i, dOut(i), top(i) + PARAPET_HEIGHT), [uA, 0, uB, 0.2]);
      }
      if (elevated && (!median || twin)) {
        const d0 = (k) => (twin ? far(k) : -(width(k) + SKIRT));
        const d1 = (k) => width(k) + SKIRT;
        b.quad('u', at(i, d0(i), top(i) - SINK - SLAB), at(j, d0(j), top(j) - SINK - SLAB), at(j, d1(j), top(j) - SINK - SLAB), at(i, d1(i), top(i) - SINK - SLAB), [uA, 0, uB, 1]);
      }
    }
    for (const sp of br.riverSpans || []) {
      for (const sEnd of [sp.face0 ?? sp.s0, sp.face1 ?? sp.s1]) {
        const k = Math.max(0, Math.min(p.n - 1, Math.round(sEnd / p.step)));
        const yTop = top(k) - SINK - SLAB;
        const yBot = Math.min(groundAt(k, 0), yTop) - 2.0;
        const h = yTop - yBot;
        if (h < 0.3) continue;
        b.push(p.x[k], yBot + h * 0.5, p.z[k], Math.atan2(p.tx[k], p.tz[k]));
        b.box('c', 0, 0, 0, (width(k) + SKIRT) * 2, h, 1.2);
        b.pop();
      }
    }
    for (const pier of br.piers) {
      const height = pier.top - SLAB - SINK - pier.bottom;
      if (height < 0.5) continue;
      if (pier.legs) {
        const beamY = pier.top - SLAB - SINK - 0.55;
        for (const leg of pier.legs) {
          const h = beamY - leg.bottom;
          b.cylinder('c', leg.x, leg.bottom + h / 2 - 0.2, leg.z, 0.6, h + 0.4, 8, 'y', { caps: false });
        }
        b.push(pier.x, 0, pier.z, pier.yaw);
        b.box('c', 0, beamY, 0, (pier.span || 0) + 1.6, 1.1, 1.4);
        b.pop();
        continue;
      }
      b.cylinder('c', pier.x, pier.bottom + height / 2 - 0.2, pier.z, 0.75, height + 0.4, 8, 'y', { caps: false });
      b.push(pier.x, 0, pier.z, pier.yaw);
      b.box('c', 0, pier.top - SLAB - SINK - 0.3, 0, road.hw * 1.35, 0.6, 1.5);
      b.pop();
    }
  }
  if (b.isEmpty()) return group;
  const built = b.geometry(['c', 'u', 'w']);
  const geo = bakeGeometry(built.geometry, grid, { wrap: 0.6 });
  const mesh = new THREE.Mesh(geo, built.keys.map((k) => ({ c: mat, u: under, w: wood })[k]));
  mesh.name = 'bridge-concrete';
  group.add(mesh);
  return group;
}
