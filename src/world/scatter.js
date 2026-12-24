/**
 * Where things go: street lamps, trees, town buildings, gas station furniture and the
 * baked light sources they carry. Pure: positions and sizes only, so the mesh builders,
 * the light baker and the collision grid all read the same lists.
 */

import { addContents, hidesLot, lotContents } from './lots.js';
import { nearLandmark, placeLandmarks } from './landmarks.js';
import { placeBuildings } from './buildings.js';
import { CITY, LANDMARK_MODELS, SEED, placeHarbors, placeOkuyama, placeResort } from './layout.js';
import { padDistance } from './ground.js';
import { makeRng } from '../core/rng.js';
import { placeForest } from './forest.js';
import { HOUSE, placeFields } from './fields.js';
import { placeHighway } from './highway.js';
import { filterVending, placeVending } from './vending.js';
import { placeGreenery } from './greenery.js';
import { placePoles } from './poles.js';
import { placeGuideSigns } from './guide-signs.js';
import { placeFences } from './fences.js';
import { hidesBreaker, placeBreakers } from './breakers.js';
import { SKIRT, ELEVATED } from './roads.js';

/** @typedef {import('./ground.js').Ground} Ground */
/** @typedef {import('./ground.js').Pad} Pad */

/**
 * A light that only exists in the baked light: the per-pixel pools (render/pools.js), or the
 * vertex `bake` attribute before they are installed. `spot` 1 is a street lamp head, which lights
 * a cone under it; the rest light all round.
 * @typedef {{ x: number, y: number, z: number, c: number[], range: number, spot?: number, flicker?: boolean }} BakeLight
 */
/**
 * A street lamp: the pole at (x, y, z), its main head (hx, hy, hz) over the road, and a second
 * head on the other arm (`back`), over the far carriageway for a pole in a median or over the
 * sidewalk for a pole beside the road.
 * @typedef {{ hx: number, hy: number, hz: number, reach: number }} LampHead
 * @typedef {{ x: number, z: number, y: number, yaw: number, hx: number, hy: number, hz: number, back: LampHead }} Lamp
 */
/** @typedef {import('./forest.js').Tree} Tree */
/**
 * A box building. (x, z) is the footprint center, yaw turns its local +Z toward the
 * street, w runs along the street and d away from it.
 * `kind` is block, tower, apartment, house, konbini, warehouse, garage, factory, garden, store or yard; `roof` is flat,
 * pitched, shed or saw.
 * @typedef {{ x: number, z: number, y: number, yaw: number, w: number, d: number, h: number, kind: string, roof: string, seed: number, sign: number,
 *   plinth?: number, sides?: [boolean, boolean],
 *   cars?: { u: number, v: number, color: number }[],
 *   trees?: { u: number, v: number, s: number, kind: number }[],
 *   bench?: { u: number, v: number, alongZ: boolean },
 *   stones?: { u: number, v: number, s: number }[],
 *   containers?: { u: number, v: number, y: number, h: number, alongZ: boolean, color: number }[],
 *   yardProps?: { u: number, v: number, kind: 'pallet' | 'drum', color?: number }[] }} Building
 */
/** @typedef {{ x: number, z: number, r: number, y0?: number, y1?: number }} Circle */
/**
 * Oriented box. Local X is (cos yaw, -sin yaw), local Z is (sin yaw, cos yaw), the same
 * frame a car with that yaw has. For a pad, padYaw makes local X run along the road.
 * `sight`, when set, replaces `y1` in `Colliders.solidAt`.
 * @typedef {{ x: number, z: number, hx: number, hz: number, yaw: number, y0?: number, y1?: number, sight?: number }} Box
 */

export const LAMP_HEIGHT = 7.2;
export const LAMP_REACH = 2.4;
/** The short arm of a roadside lamp, over the sidewalk, and how much lower and dimmer it is. */
export const LAMP_BACK = 1.1;
const LAMP_BACK_DROP = 0.9;
const SODIUM = [5.5, 3.0, 1.1];
const SODIUM_BACK = [2.6, 1.4, 0.5];
/** Reach of a lamp head's light, meters. */
const LAMP_RANGE = 22;
const CANOPY_WHITE = [0.6, 0.66, 0.74];

/**
 * Pad-local to world. u runs along the road, v away from it.
 * @param {Pad} pad @param {number} u @param {number} v
 */
export function padPoint(pad, u, v) {
  return { x: pad.cx + pad.ux * u + pad.vx * v, z: pad.cz + pad.uz * u + pad.vz * v };
}

/** Yaw that turns local +Z to point along the pad's +v (away from the road). @param {Pad} pad */
export function padYaw(pad) {
  return Math.atan2(pad.vx, pad.vz);
}

/**
 * Position and travel direction of a lay-by's P sign post (at its far end, back from the road).
 * Shared by `scatterWorld` (circle collider) and `build-laybys.js` (mesh).
 * @param {Pad} pad
 */
export function laybyPostPos(pad) {
  const p = pad.road.path.sample(pad.s);
  const side = pad.vx * p.tz - pad.vz * p.tx >= 0 ? 1 : -1;
  const dir = pad.road.def.oneway ? 1 : side;
  const pt = padPoint(pad, dir * (pad.hw - 0.8), pad.hd - 0.6);
  return { x: pt.x, y: pad.h, z: pt.z, dir };
}

/**
 * Furniture of one gas station in pad-local coordinates (u along the road, v away).
 * @param {Pad} pad
 */
export function stationLayout(pad) {
  const hw = pad.hw;
  const hd = pad.hd;
  if (pad.station.servicePark) {
    return {
      canopy: { u0: -hw + 4, u1: -hw + 20, v0: -hd + 3, v1: -hd + 13, h: 5 },
      islands: [{ u: -hw + 12, v: -hd + 8, len: 9 }],
      pumps: [{ u: -hw + 9.5, v: -hd + 8 }, { u: -hw + 14.5, v: -hd + 8 }],
      kiosk: { u: -hw + 12, v: hd - 6, w: 10, d: 7, h: 3.6 },
      sign: { u: -hw + 2, v: -hd + 1.5 },
      tents: [-4, 9, 22].map((u) => ({ u, v: hd - 9, w: 7, d: 7 })),
      floods: [[-hw + 1, hd - 1], [hw - 1, hd - 1], [hw - 1, -hd + 1], [6, -hd + 1]].map(([u, v]) => ({ u, v })),
      vending: [],
      gates: [],
      tires: null,
    };
  }
  const kiosk = { u: hw * 0.45, v: hd - 6, w: 15, d: 9, h: 4.2 };
  return {
    canopy: { u0: -hw * 0.5, u1: hw * 0.5, v0: -hd + 5, v1: -hd + 5 + hd * 1.05, h: 5.2 },
    islands: [
      { u: 0, v: -hd + 10, len: hw * 0.62 },
      { u: 0, v: -hd + 10 + hd * 0.5, len: hw * 0.62 },
    ],
    pumps: [],
    kiosk,
    sign: { u: -hw + 3, v: -hd + 1.5 },
    tents: [],
    floods: [],
    // Two vending machines against the kiosk's front, by its left corner, and the entrance and exit
    // boards at the road edge.
    vending: [0, 1].map((i) => ({ u: kiosk.u + kiosk.w / 2 - 0.7 - i * 1.05, v: kiosk.v - kiosk.d / 2 - 0.45, w: 0.95, d: 0.8, h: 1.85 })),
    // The tire rack beside the service bay at the kiosk's other end.
    tires: { u: kiosk.u - kiosk.w / 2 - 1.0, v: kiosk.v - kiosk.d / 2 + 1.4, w: 1.4, d: 2.6 },
    gates: [{ u: -hw + 8, v: -hd + 0.9, text: 'in' }, { u: hw - 4, v: -hd + 0.9, text: 'out' }],
  };
}

/**
 * Everything placed on the island, computed once from the ground. `models` are the landmark
 * models already loaded (build-lots.js), whose colliders and lights join the rest.
 * @param {Ground} ground @param {{ models?: Record<string, import('./lots.js').ModelData> }} [opts]
 */
export function scatterWorld(ground, { models = {} } = {}) {
  /** @type {BakeLight[]} */
  const lights = [];
  /** @type {Circle[]} */
  const circles = [];
  /** @type {Box[]} */
  const boxes = [];
  const lamps = placeLamps(ground, lights, circles);
  const guides = placeGuideSigns(ground, circles);
  const poles = placePoles(ground, circles);
  for (const pad of ground.aprons || []) {
    if (!pad.layby) continue;
    const post = laybyPostPos(pad);
    circles.push({ x: post.x, z: post.z, r: 0.08, y0: post.y - 0.3, y1: post.y + 2.8 });
  }
  let vending = placeVending(ground, circles, boxes, lights);
  const lot = lotContents(ground.lots, models);
  boxes.push(...lot.boxes);
  lights.push(...lot.lights);
  const solidBoxes = [...lot.boxes];
  const harbors = placeHarbors ? placeHarbors(ground, circles, boxes, lights) : null;
  const landmarks = placeLandmarks(ground, LANDMARK_MODELS, harbors?.floorAt);
  for (const l of landmarks) {
    if (!models[l.model]) continue;
    const start = boxes.length;
    addContents(l, models[l.model], boxes, lights);
    for (let i = start; i < boxes.length; i++) solidBoxes.push(boxes[i]);
  }
  const okuyama = placeOkuyama ? placeOkuyama(ground, circles, boxes, lights, landmarks) : null;
  const resort = placeResort ? placeResort(ground, circles, boxes, lights) : null;
  const stations = ground.pads.map((pad) => placeStation(ground, pad, lights, circles, boxes));
  const buildings = placeBuildings(ground, lights, boxes, SIGN_COLORS);
  vending = filterVending(vending, buildings, ground, boxes, lights);
  for (const b of buildings) {
    if (b.kind === 'parking' || b.kind === 'garden') continue;
    if (b.kind === 'yard') {
      const c = Math.cos(b.yaw);
      const s = Math.sin(b.yaw);
      for (const ct of b.containers || []) {
        solidBoxes.push({
          x: b.x + ct.u * c + ct.v * s,
          z: b.z - ct.u * s + ct.v * c,
          hx: (ct.alongZ ? 2.44 : 6.1) / 2,
          hz: (ct.alongZ ? 6.1 : 2.44) / 2,
          yaw: b.yaw,
          y0: b.y + 0.3 + ct.y,
          y1: b.y + 0.3 + ct.y + ct.h,
        });
      }
      continue;
    }
    solidBoxes.push({ x: b.x, z: b.z, hx: b.w / 2, hz: b.d / 2, yaw: b.yaw, y0: b.y - (b.plinth || 0), y1: b.y + b.h });
  }
  const fields = placeFields(ground, buildings, circles, (x, z, m) => clearOfRoads(ground, x, z, m));
  const covers = (/** @type {number} */ x, /** @type {number} */ z) => fields.covers(x, z) || !!harbors?.covers(x, z) || fields.planted(x, z) || !!okuyama?.covers(x, z) || !!resort?.covers(x, z);
  for (const h of fields.houses) lights.push({ x: h.x + Math.sin(h.yaw) * (HOUSE.d / 2 + 1.5), y: h.y + 2, z: h.z + Math.cos(h.yaw) * (HOUSE.d / 2 + 1.5), c: [0.9, 1.0, 0.65], range: 13, spot: 0 });
  /** @type {Box[]} */
  const fenceBoxes = [];
  const fences = placeFences(ground, fenceBoxes, { solidBoxes, buildings });
  const trees = placeForest(ground, buildings, circles, (g, x, z, m) => !covers(x, z) && !hidesBreaker(g, x, z) && !hidesLot(g.lots, x, z) && !nearLandmark(landmarks, x, z, m) && clearOfRoads(g, x, z, m), fences);
  trees.push(...fields.orchard);
  for (const t of fields.orchard) circles.push({ x: t.x, z: t.z, r: 0.2 });
  const bridges = placeBridges(ground, circles, boxes);
  const highway = placeHighway(ground, boxes, circles, lights);
  const greenery = placeGreenery(ground, { circles, boxes, buildings, covers });
  const breakers = placeBreakers(ground);
  for (const b of breakers) {
    const [fx, fz] = [Math.sin(b.yaw), Math.cos(b.yaw)];
    lights.push({ x: b.x + fx * 1.5, y: b.y + 1.6, z: b.z + fz * 1.5, c: [1.5, 0.75, 0.14], range: 10, spot: 0 });
    if (b.kind === 'sign') lights.push((b.light = { x: b.x + fx * 3, y: b.y + 5, z: b.z + fz * 3, c: [3.4, 0.7, 1.9], range: 22, spot: 0 }));
  }
  for (const b of fenceBoxes) boxes.push(b);
  return { lamps, guides, poles, vending, stations, buildings, trees, bridges, highway, greenery, fields, landmarks, harbors, okuyama, resort, fences, breakers, lights, circles, boxes };
}

/** Lift (m) from which a road gets side walls, and from which it counts as a deck with piers. */
export const WALL_LIFT = 1.2;
const PIER_EVERY = 22;
const WALL_SEGMENT = 6;

/**
 * Overpasses and viaducts: for every stretch of a lifted road that is clear of the ground,
 * the wall segments along both edges and the piers under it, with colliders at the right
 * height so a car underneath never touches them. Where a slip road leaves or joins a deck, the two run
 * side by side at one height and neither has a wall between them (`open`), until they are far enough
 * apart for both walls to stand off both carriageways.
 *
 * Where a deck runs along a road on the ground (the Kurogane Line over Kurogane-dori) a pier would
 * stand in the traffic, so it is a portal frame instead: two `legs` on that road's sidewalks and a
 * crossbeam `span` meters long under the deck.
 *
 * @typedef {{ x: number, z: number, top: number, bottom: number, yaw: number,
 *   legs?: { x: number, z: number, bottom: number }[], span?: number }} Pier
 * @typedef {{ road: import('./roads.js').Road, i0: number, i1: number, piers: Pier[], open: boolean[][] }} Bridge
 *   `open` is, for the left side and then the right, whether each path step from `i0` has no wall
 * @param {Ground} ground @param {Circle[]} circles @param {Box[]} boxes
 * @returns {Bridge[]}
 */
function placeBridges(ground, circles, boxes) {
  /** @type {Bridge[]} */
  const out = [];
  const hit = { road: null, s: 0, d: 0, h: 0, edge: 0 };
  for (const road of ground.roads.roads) {
    if (!road.lifted) continue;
    const p = road.path;
    let start = -1;
    for (let i = 0; i <= p.n; i++) {
      const up = i < p.n && road.lift[i] > WALL_LIFT;
      if (up && start < 0) start = i;
      if (start >= 0 && !up) {
        out.push({ road, i0: start, i1: i - 1, piers: [], open: [1, -1].map((side) => openSteps(ground, road, start, i - 1, side)) });
        start = -1;
      }
    }
  }
  for (const b of out) {
    const { road } = b;
    const p = road.path;
    const q = { x: 0, z: 0, tx: 0, tz: 1 };
    const a = { ...q };
    const c = { ...q };
    for (let s = b.i0 * p.step; s < b.i1 * p.step; s += WALL_SEGMENT) {
      // The last segment stops at the deck's end instead of reaching past it into the next road.
      const half = Math.min(WALL_SEGMENT, b.i1 * p.step - s) / 2;
      if (half < 0.4) continue;
      const mid = s + half;
      p.sample(mid, q);
      const top = road.heightAt(mid);
      // On a tight bend a straight 6 m wall cuts the corner into the lane, so it is laid step by step.
      p.sample(s, a);
      p.sample(s + half * 2, c);
      const bent = (Math.acos(Math.min(1, a.tx * c.tx + a.tz * c.tz)) * half) / 4 > WALL_BOW;
      for (const side of [1, -1]) {
        // A carriageway's median side is decked over to the other carriageway, with the barrier.
        if (side < 0 && road.def.median) continue;
        const wall = (/** @type {number} */ at, /** @type {number} */ hz) => {
          if (at !== mid) p.sample(at, q);
          const off = road.hwAt(at) + WALL_OFF;
          boxes.push({ x: q.x + q.tz * off * side, z: q.z - q.tx * off * side, hx: WALL_HALF, hz, yaw: Math.atan2(q.tx, q.tz), y0: top - 0.3, y1: top + 1.0 });
        };
        const steps = b.open[side > 0 ? 0 : 1];
        const first = Math.round(s / p.step) - b.i0;
        const count = Math.round((half * 2) / p.step);
        if (!bent && !steps.slice(first, first + count).includes(true)) {
          wall(mid, half);
          continue;
        }
        for (let k = 0; k < count; k++) if (!steps[first + k]) wall(s + (k + 0.5) * p.step, p.step / 2);
        p.sample(mid, q);
      }
    }
    const spots = [];
    for (let s = b.i0 * p.step; s < b.i1 * p.step; s += PIER_EVERY) spots.push(s);
    // One under the middle of every lift, which is where the road it crosses has its median.
    for (const L of road.def.lifts || []) {
      const mid = p.nearest(L.at[0], L.at[1]).s;
      if (mid >= b.i0 * p.step && mid <= b.i1 * p.step) spots.push(mid);
    }
    for (const s of spots) {
      p.sample(s, q);
      if (road.liftAt(s) < ELEVATED + 1.5) continue;
      if (ground.roads.query(q.x, q.z, hit, -SKIRT)) {
        // One portal per deck: a dual carriageway's forward half stands it for both.
        if (road.def.twin) continue;
        const portal = portalNear(ground, road, s, b, hit);
        if (portal) {
          b.piers.push(portal);
          for (const leg of portal.legs) circles.push({ x: leg.x, z: leg.z, r: PORTAL_LEG, y1: portal.top - 0.8 });
        }
        continue;
      }
      const top = road.heightAt(s);
      const bottom = ground.at(q.x, q.z).h;
      // The center off every road is not enough: a pier by a carriageway's edge reaches into it.
      if (ground.roads.carriageway(q.x, q.z, 1.2, bottom, road)) continue;
      b.piers.push({ x: q.x, z: q.z, top, bottom, yaw: Math.atan2(q.tx, q.tz) });
      circles.push({ x: q.x, z: q.z, r: 0.9, y1: top - 0.8 });
    }
  }
  return out;
}

/** A deck's wall: how far its middle stands off the carriageway's edge, and half its thickness. */
const WALL_OFF = 0.35;
const WALL_HALF = 0.3;
/** How far (m) a straight wall segment may bow off its curve before it is cut into steps; it stands 5 cm clear of the lane. */
const WALL_BOW = 0.04;
/** Two roads this close in height are one deck. */
const SAME_DECK = 2;

/**
 * For each path step of a deck from `i0` to `i1`, whether its wall on `side` would stand in another
 * road at the deck's own height: a slip road beside a carriageway, or the carriageway beside it.
 * @param {Ground} ground @param {import('./roads.js').Road} road
 * @param {number} i0 @param {number} i1 @param {number} side
 */
function openSteps(ground, road, i0, i1, side) {
  const p = road.path;
  const blocked = [];
  for (let i = i0; i <= i1; i++) {
    const off = (road.hwAt(i * p.step) + WALL_OFF) * side;
    blocked.push(ground.roads.carriageway(p.x[i] + p.tz[i] * off, p.z[i] - p.tx[i] * off, WALL_HALF, road.h[i], road, SAME_DECK));
  }
  return blocked.slice(1).map((b, k) => b || blocked[k]);
}

/** Radius of a portal frame's legs. */
const PORTAL_LEG = 0.6;
/**
 * How far a leg keeps from any other road's carriageway, and from the ends of a junction on the
 * road it stands by: a car turning in cuts the corner, so a leg at the mouth of a cross street
 * stood in its lane (T-01, the Ginza cross streets).
 */
const PORTAL_CLEAR = 2.5;
const PORTAL_SHIFTS = [0, 4, -4, 8, -8];

/**
 * The first portal that stands at `s` or a few meters along the deck from it, inside the bridge.
 * @param {Ground} ground @param {import('./roads.js').Road} road @param {number} s @param {Bridge} b
 * @param {import('./roads.js').RoadHit} hit
 * @returns {Pier | null}
 */
function portalNear(ground, road, s, b, hit) {
  const p = road.path;
  const q = { x: 0, z: 0, tx: 0, tz: 1 };
  for (const shift of PORTAL_SHIFTS) {
    const at = s + shift;
    if (at < b.i0 * p.step || at > b.i1 * p.step || road.liftAt(at) < ELEVATED + 1.5) continue;
    p.sample(at, q);
    if (!ground.roads.query(q.x, q.z, hit, -SKIRT)) continue;
    const portal = portalOver(ground, road, at, q, hit);
    if (portal) return portal;
  }
  return null;
}

/**
 * A portal frame under a deck at arc length `s` that stands over the road `hit` found: only where
 * that road runs along the deck (a street crossing under it is left alone, the piers either side
 * carry the deck), with both legs on its sidewalks and neither in another road.
 * @param {Ground} ground @param {import('./roads.js').Road} road @param {number} s
 * @param {{ x: number, z: number, tx: number, tz: number }} q @param {import('./roads.js').RoadHit} hit
 * @returns {Pier | null}
 */
function portalOver(ground, road, s, q, hit) {
  const below = hit.road;
  if (!below.walk) return null;
  const t = below.path.sample(hit.s);
  if (Math.abs(t.tx * q.tx + t.tz * q.tz) < 0.9) return null;
  const reach = below.hwAt(hit.s) + below.walk / 2;
  const sw = below.path.wrapS(hit.s);
  const spans = ground.junctionSpans.get(below) || [];
  if (spans.some(([a, b]) => sw > a - PORTAL_CLEAR - below.walk && sw < b + PORTAL_CLEAR + below.walk)) return null;
  const legHit = { road: null, s: 0, d: 0, h: 0, edge: 0 };
  const legs = [];
  for (const side of [1, -1]) {
    const x = t.x + t.tz * reach * side;
    const z = t.z - t.tx * reach * side;
    if (ground.roads.query(x, z, legHit, -SKIRT) && (legHit.road !== below || Math.abs(legHit.d) < below.hwAt(hit.s))) return null;
    const bottom = ground.at(x, z).h;
    if (ground.roads.carriageway(x, z, PORTAL_LEG + PORTAL_CLEAR, bottom, below)) return null;
    legs.push({ x, z, bottom });
  }
  return {
    x: t.x, z: t.z, top: road.heightAt(s), bottom: Math.min(legs[0].bottom, legs[1].bottom),
    yaw: Math.atan2(t.tx, t.tz), legs, span: reach * 2,
  };
}

/** True when (x, z) is clear of every road surface, skirt and pad by `margin`. */
function clearOfRoads(ground, x, z, margin) {
  const hit = { road: null, s: 0, d: 0, h: 0, edge: 0 };
  if (ground.roads.influence(x, z, margin + SKIRT, hit) && hit.edge < margin + SKIRT) return false;
  // Nothing grows or stands under a deck either.
  if (ground.roads.query(x, z, hit, margin + 3, -Infinity, Infinity) && (hit.lift || 0) > 1) return false;
  for (const pad of ground.flats) {
    // Asked half a million times: most lots are far away.
    const reach = pad.hw + pad.hd + margin;
    if (Math.abs(x - pad.cx) < reach && Math.abs(z - pad.cz) < reach && padDistance(pad, x, z) < margin) return false;
  }
  return true;
}

/** @param {Ground} ground @param {BakeLight[]} lights @param {Circle[]} circles */
function placeLamps(ground, lights, circles) {
  /** @type {Lamp[]} */
  const lamps = [];
  for (const road of ground.roads.roads) {
    const p = road.path;
    for (const run of road.def.lamps || []) {
      let s0 = 4;
      let s1 = p.length - 4;
      if (!run.all) {
        s0 = p.nearest(run.from[0], run.from[1]).s;
        s1 = p.nearest(run.to[0], run.to[1]).s;
        if (p.closed && s1 < s0) s1 += p.length;
      }
      let k = 0;
      const spans = ground.junctionSpans.get(road) || [];
      for (let s = s0; s <= s1 + 0.1; s += run.every, k++) {
        // Poles stand on the ground, so none under or on an overpass, and none in a junction; only
        // a median on a viaduct (decked over between the carriageways) carries its lamps up.
        const median = run.offset !== undefined;
        const onDeck = road.liftAt(s) > 0.6;
        if (onDeck && !(median && road.def.median)) continue;
        const sw = p.wrapS(s);
        if (spans.some(([a, b]) => sw > a - 6 && sw < b + 6)) continue;
        const q = p.sample(s);
        const side = run.side || (k % 2 === 0 ? 1 : -1);
        const lx = q.tz * side;
        const lz = -q.tx * side;
        // On a road with a sidewalk the pole stands at the sidewalk's outer edge.
        const off = run.offset !== undefined ? run.offset + road.shiftAt(s) : road.walk ? road.hwAt(sw) + road.walk - 0.5 : road.hwAt(sw) + SKIRT + 0.8;
        const x = q.x + lx * off;
        const z = q.z + lz * off;
        // A pole placed exactly (in a median, on a sidewalk) is allowed closer to the roads than a roadside one.
        const margin = run.offset !== undefined ? -0.2 : road.walk ? 0.4 - road.walk - SKIRT : 0.5;
        if (!onDeck && (!clearOfRoads(ground, x, z, margin) || hidesLot(ground.lots, x, z))) continue;
        const y = onDeck ? road.heightAt(s) : ground.at(x, z).h;
        const yaw = Math.atan2(-lx, -lz);
        const hx = x - lx * LAMP_REACH;
        const hz = z - lz * LAMP_REACH;
        // A pole in a median lights both carriageways; a roadside one also lights the sidewalk.
        const reach = median ? LAMP_REACH : LAMP_BACK;
        const hy = y + LAMP_HEIGHT;
        const back = { hx: x + lx * reach, hy: median ? hy : hy - LAMP_BACK_DROP, hz: z + lz * reach, reach };
        lamps.push({ x, y, z, yaw, hx, hy, hz, back });
        lights.push({ x: hx, y: hy, z: hz, c: SODIUM, range: LAMP_RANGE, spot: 1 });
        lights.push({ x: back.hx, y: back.hy, z: back.hz, c: median ? SODIUM : SODIUM_BACK, range: median ? LAMP_RANGE : 15, spot: 1 });
        circles.push(onDeck ? { x, z, r: 0.22, y0: y - 0.5, y1: y + LAMP_HEIGHT } : { x, z, r: 0.22 });
      }
    }
  }
  return lamps;
}

/**
 * @param {Ground} ground @param {Pad} pad @param {BakeLight[]} lights
 * @param {Circle[]} circles @param {Box[]} boxes
 */
function placeStation(ground, pad, lights, circles, boxes) {
  const L = stationLayout(pad);
  const yaw = padYaw(pad);
  const c = L.canopy;
  /** @type {{ u: number, v: number }[]} */
  const canopyLights = [];
  for (let u = c.u0 + 3; u < c.u1 - 1; u += 6) {
    for (let v = c.v0 + 2.5; v < c.v1 - 1; v += 5) {
      const p = padPoint(pad, u, v);
      canopyLights.push({ u, v });
      lights.push({ x: p.x, y: pad.h + c.h - 0.6, z: p.z, c: CANOPY_WHITE, range: 13 });
    }
  }
  /** @type {{ x: number, z: number, u: number, v: number }[]} */
  const pillars = [];
  for (const isl of L.islands) {
    for (const s of [-1, 1]) {
      const u = isl.u + s * (isl.len / 2 + 0.6);
      const p = padPoint(pad, u, isl.v);
      pillars.push({ ...p, u, v: isl.v });
      circles.push({ x: p.x, z: p.z, r: 0.4 });
    }
    const p = padPoint(pad, isl.u, isl.v);
    boxes.push({ x: p.x, z: p.z, hx: isl.len / 2, hz: 0.7, yaw });
  }
  const pumps = L.pumps.length
    ? L.pumps
    : L.islands.flatMap((isl) => [-0.25, 0.25].map((f) => ({ u: isl.u + f * isl.len, v: isl.v })));
  const k = L.kiosk;
  const kp = padPoint(pad, k.u, k.v);
  boxes.push({ x: kp.x, z: kp.z, hx: k.w / 2, hz: k.d / 2, yaw });
  const kf = padPoint(pad, k.u, k.v - k.d / 2 - 1.5);
  lights.push({ x: kf.x, y: pad.h + 2.6, z: kf.z, c: [1.6, 1.35, 0.95], range: 10 });
  const sp = padPoint(pad, L.sign.u, L.sign.v);
  circles.push({ x: sp.x, z: sp.z, r: 1.0 });
  for (const m of L.vending) {
    const p = padPoint(pad, m.u, m.v);
    boxes.push({ x: p.x, z: p.z, hx: m.w / 2, hz: m.d / 2, yaw });
  }
  for (const gt of L.gates) {
    const p = padPoint(pad, gt.u, gt.v);
    circles.push({ x: p.x, z: p.z, r: 0.12 });
  }
  if (L.tires) {
    const p = padPoint(pad, L.tires.u, L.tires.v);
    boxes.push({ x: p.x, z: p.z, hx: L.tires.w / 2, hz: L.tires.d / 2, yaw });
  }
  lights.push({ x: sp.x, y: pad.h + 7, z: sp.z, c: pad.station.brand === 'hoshi' ? [0.3, 0.5, 1.0] : [1.0, 0.45, 0.15], range: 10 });
  for (const t of L.tents) {
    for (const [du, dv] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const p = padPoint(pad, t.u + (du * t.w) / 2, t.v + (dv * t.d) / 2);
      circles.push({ x: p.x, z: p.z, r: 0.12 });
    }
    const p = padPoint(pad, t.u, t.v);
    lights.push({ x: p.x, y: pad.h + 2.4, z: p.z, c: [1.0, 0.9, 0.7], range: 8 });
  }
  for (const f of L.floods) {
    const p = padPoint(pad, f.u, f.v);
    circles.push({ x: p.x, z: p.z, r: 0.25 });
    const inward = padPoint(pad, f.u * 0.8, f.v * 0.8);
    lights.push({ x: inward.x, y: pad.h + 8, z: inward.z, c: [1.5, 1.6, 1.7], range: 28 });
  }
  return { pad, layout: L, yaw, pillars, canopyLights, pumps: pumps.map((q) => ({ ...q, ...padPoint(pad, q.u, q.v) })) };
}


/** Neon sign colors, indexed by Building.sign. */
export const SIGN_COLORS = [
  [1.0, 0.25, 0.6],
  [0.3, 0.9, 1.0],
  [1.0, 0.7, 0.2],
  [0.4, 1.0, 0.45],
  [1.0, 0.3, 0.25],
  [0.75, 0.45, 1.0],
  [1.0, 0.95, 0.5],
  [0.3, 0.55, 1.0],
];
