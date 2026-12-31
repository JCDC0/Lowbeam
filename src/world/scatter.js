/**
 * Where things go: street lamps, trees, town buildings, gas station furniture and the
 * baked light sources they carry. Pure: positions and sizes only, so the mesh builders,
 * the light baker and the collision grid all read the same lists.
 */

import { LOT_SIGHT, addContents, hidesLot, inRunIn, lotContents, lotFrame } from './lots.js';
import { nearLandmark, placeLandmarks, stretched } from './landmarks.js';
import { leanAt, placeBuildings } from './buildings.js';
import { CITY, LANDMARK_MODELS, SEED, cityStyle, placeHanamachi, placeHanbit, placeHarbors, placeIsles, placeLandforms, placeOkuyama, placeResort, placeRyumon, placeScreen, placeTala, placeWaterside, placeWonders } from './layout.js';
import { padDistance, padHeight } from './ground.js';
import { makeRng } from '../core/rng.js';
import { placeForest } from './forest.js';
import { HAMLETS, HOUSE, placeFields } from './fields.js';
import { placeDeadEndBoards, placeHighway, placeLedgeRails } from './highway.js';
import { filterVending, placeVending } from './vending.js';
import { homeBoxes, isHome } from './homes.js';
import { placePlots } from './plots.js';
import { placeGreenery } from './greenery.js';
import { POLE_LAMP, placePoles } from './poles.js';
import { placeGuideSigns } from './guide-signs.js';
import { placeFences } from './fences.js';
import { placeWalks } from './walks.js';
import { walkMouthSpans } from './junctions.js';
import { hidesBreaker, placeBreakers } from './breakers.js';
import { SKIRT, ELEVATED, BORE, SINK } from './roads.js';
import { CLEARANCE_MIN, LOW_SLAB, SLAB_DROP } from './river-bridges.js';

/** @typedef {import('./ground.js').Ground} Ground */
/** @typedef {import('./ground.js').Pad} Pad */

/**
 * A light that only exists in the baked light: the per-pixel pools (render/pools.js), or the
 * vertex `bake` attribute before they are installed. `spot` 1 is a street lamp head, which lights
 * a cone under it; the rest light all round.
 * @typedef {{ x: number, y: number, z: number, c: number[], range: number, spot?: number, flicker?: boolean }} BakeLight
 */
/**
 * A street lamp: the pole at (x, y, z), its main head (hx, hy, hz) over the road, its color `c`
 * and height `h`, and optionally a second head on the other arm (`back`), over the far carriageway
 * for a pole in a median or over the sidewalk for a pole beside the road. A `dark` one is broken: a pole without light or glow.
 * @typedef {{ hx: number, hy: number, hz: number, reach: number }} LampHead
 * @typedef {{ x: number, z: number, y: number, yaw: number, hx: number, hy: number, hz: number, c: number[], h: number, back?: LampHead | null, dark?: boolean }} Lamp
 */
/** @typedef {import('./forest.js').Tree} Tree */
/**
 * A box building. (x, z) is the footprint center, yaw turns its local +Z toward the
 * street, w runs along the street and d away from it.
 * `kind` is block, tower, apartment, house, konbini, warehouse, garage, factory, garden, store or yard; `roof` is flat,
 * pitched, shed or saw.
 * @typedef {{ x: number, z: number, y: number, yaw: number, w: number, d: number, h: number, kind: string, roof: string, seed: number, sign: number,
 *   plinth?: number, lean?: number[], sides?: [boolean, boolean], corner?: [boolean, boolean], plot?: import('./plots.js').Plot,
 *   cars?: { u: number, v: number }[],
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
export const SODIUM = [5.5, 3.0, 1.1];
const SODIUM_BACK = [2.6, 1.4, 0.5];
export const WARM_LED = [4.4, 3.7, 2.6];
const WARM_LED_BACK = WARM_LED.map((v) => +(v * 0.47).toFixed(2));
export const COOL_LED = POLE_LAMP.c;
/** Reach of a lamp head's light, meters. */
const LAMP_RANGE = 22;
/** Main roads of three lanes each way have longer arms and stronger lamps: from their edge the ordinary ones left the middle of a crossing dark. */
const WIDE = { from: 8, reach: 3.8, range: 29 };
const LAMP_BACK_RANGE = 15;
const NO_DOOR_KINDS = new Set(['parking', 'garden', 'yard']);
const STREET_LAMP_EVERY = 34;
/** In TALA one street lamp in this many works; the poles stand this far from the asphalt, in what room the houses leave (m). */
const TALA_LAMPS = { lit: 4, off: 0.4 };
const JCT_LAMP_BACK = 9;
const ARTERIAL_JCT_BACK = 12;
const DECK_EDGE_OFF = 0.9;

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
  return { x: pt.x, y: padHeight(pad, pt.x, pt.z), z: pt.z, dir };
}

/** The bin or the machine at every third lay-by, by its number among them: the middle of its foot, and its size. @param {any} pad @param {number} idx */
export function laybyExtra(pad, idx) {
  if (idx % 3) return null;
  const pt = padPoint(pad, -laybyPostPos(pad).dir * (pad.hw - 2.0), pad.hd - 0.8);
  const size = idx % 6 === 0 ? { w: 0.56, h: 0.96, d: 0.44 } : { w: 0.95, h: 1.85, d: 0.72 };
  return { x: pt.x, y: padHeight(pad, pt.x, pt.z), z: pt.z, yaw: Math.atan2(-pad.vx, -pad.vz), ...size };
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
      foodHall: null,
      parking: null,
      mapBoard: null,
      benches: [],
      trees: [],
    };
  }
  if (pad.station.serviceArea) {
    const kiosk = { u: -10, v: 11.5, w: 14, d: 8, h: 4.2 };
    const foodHall = { u: 12.5, v: 11.5, w: 15, d: 8, h: 4.0 };
    return {
      canopy: { u0: -19, u1: 3, v0: -13.5, v1: 0.5, h: 5.2 },
      islands: [
        { u: -8, v: -10.0, len: 13 },
        { u: -8, v: -3.0, len: 13 },
      ],
      pumps: [],
      kiosk,
      sign: { u: -24.5, v: -15.5 },
      tents: [],
      floods: [],
      vending: [0, 1, 2, 3].map((i) => ({ u: 6.2 + i * 1.05, v: foodHall.v - foodHall.d / 2 - 0.45, w: 0.95, d: 0.8, h: 1.85 })),
      tires: { u: kiosk.u - kiosk.w / 2 - 1.2, v: kiosk.v - kiosk.d / 2 + 1.5, w: 1.4, d: 2.6 },
      gates: [{ u: -20.5, v: -hd + 0.9, text: 'in' }, { u: hw - 2.5, v: -hd + 0.9, text: 'out' }],
      foodHall,
      parking: { u: 14.5, v: -2.0, w: 15.0, d: 5.0, bays: 6, cars: [1, 4] },
      mapBoard: { u: 1.0, v: 7.8, w: 2.6, d: 0.28, h: 2.1 },
      benches: [{ u: 13.0, v: 6.1 }, { u: 16.5, v: 6.1 }],
      trees: [{ u: -22.5, v: 11.5 }, { u: 1.0, v: 14.5 }, { u: 23.2, v: 11.5 }],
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
    vending: [0, 1].map((i) => ({ u: kiosk.u + kiosk.w / 2 - 0.7 - i * 1.05, v: kiosk.v - kiosk.d / 2 - 0.45, w: 0.95, d: 0.8, h: 1.85 })),
    tires: { u: kiosk.u - kiosk.w / 2 - 1.0, v: kiosk.v - kiosk.d / 2 + 1.4, w: 1.4, d: 2.6 },
    gates: [{ u: -hw + 8, v: -hd + 0.9, text: 'in' }, { u: hw - 4, v: -hd + 0.9, text: 'out' }],
    foodHall: null,
    parking: null,
    mapBoard: null,
    benches: [],
    trees: [],
  };
}

/**
 * Everything placed on the island, computed once from the ground. `models` are the landmark
 * models already loaded (build-lots.js), whose colliders and lights join the rest.
 * @param {Ground} ground @param {{ models?: Record<string, import('./lots.js').ModelData>, signals?: import('./signals.js').Signal[] }} [opts]
 */
export function scatterWorld(ground, { models = {}, signals = [] } = {}) {
  /** @type {BakeLight[]} */
  const lights = [];
  /** @type {Circle[]} */
  const circles = [];
  /** @type {Box[]} */
  const boxes = [];
  const bLights = /** @type {BakeLight[]} */ ([]);
  const bBoxes = /** @type {Box[]} */ ([]);
  const rawBuildings = placeBuildings(ground, bLights, bBoxes, SIGN_COLORS, signals.map((s) => ({ x: s.px, z: s.pz })));
  const droppedBuildings = rawBuildings.filter((b) => ground.waters?.inSightWedge(b.x, b.z, Math.max(b.w, b.d) * 0.5));
  const buildings = droppedBuildings.length ? rawBuildings.filter((b) => !droppedBuildings.includes(b)) : rawBuildings;
  const nearHouse = (/** @type {typeof rawBuildings} */ houses, /** @type {number} */ x, /** @type {number} */ z, /** @type {number} */ y, /** @type {number} */ pad) => houses.some((b) => {
    const c = Math.cos(b.yaw);
    const s = Math.sin(b.yaw);
    const dx = x - b.x;
    const dz = z - b.z;
    const u = dx * c - dz * s;
    const v = dx * s + dz * c;
    return Math.abs(u) <= b.w * 0.5 + pad && Math.abs(v) <= b.d * 0.5 + pad && y >= b.y - (b.plinth || 0) - 2 && y <= b.y + b.h + 5;
  });
  for (const bl of bLights) if (!droppedBuildings.length || !nearHouse(droppedBuildings, bl.x, bl.z, bl.y, 4)) lights.push(bl);
  for (const bb of bBoxes) if (!droppedBuildings.length || !nearHouse(droppedBuildings, bb.x, bb.z, bb.y0 ?? 0, 1)) boxes.push(bb);
  const kuroshio = HAMLETS.length > 0;
  let vending = kuroshio ? filterVending(placeVending(ground, signals.map((s) => ({ x: s.px, z: s.pz, r: 0.1 })), boxes, lights), buildings, ground, boxes, lights) : [];
  const lamps = placeLamps(ground, lights, circles, buildings, signals, vending);
  const guides = placeGuideSigns(ground, circles);
  const poles = placePoles(ground, circles, [...vending, ...signals.map((s) => ({ x: s.px, z: s.pz }))]);
  for (const p of poles.poles) {
    if (p.lamp) lights.push({ x: p.lamp.hx, y: p.lamp.hy, z: p.lamp.hz, c: p.lamp.c, range: p.lamp.range, spot: p.lamp.spot });
  }
  const deadEnds = placeDeadEndBoards(ground);
  for (const db of deadEnds) {
    lights.push({ x: db.x - Math.sin(db.yaw), y: db.y + 1.6, z: db.z - Math.cos(db.yaw), c: [1.5, 0.85, 0.2], range: 9 });
  }
  let laybys = 0;
  for (const pad of ground.aprons || []) {
    if (!pad.layby) continue;
    const extra = laybyExtra(pad, laybys++);
    if (extra) boxes.push({ x: extra.x, z: extra.z, hx: extra.w / 2, hz: extra.d / 2, yaw: extra.yaw, y0: extra.y - 0.3, y1: extra.y + extra.h });
    const post = laybyPostPos(pad);
    circles.push({ x: post.x, z: post.z, r: 0.08, y0: post.y - 0.3, y1: post.y + 2.8 });
    lights.push({ x: post.x, y: post.y + 2.2, z: post.z, c: [1.0, 0.9, 0.7], range: 8 });
  }
  if (!kuroshio) vending = placeVending(ground, circles, boxes, lights);
  const lot = lotContents(ground.lots, models);
  boxes.push(...lot.boxes);
  lights.push(...lot.lights);
  if (ground.waters?.floodLights?.length) lights.push(...ground.waters.floodLights);
  if (ground.waters?.parapetBoxes?.length) boxes.push(...ground.waters.parapetBoxes);
  for (const k of ground.waters?.gorge ?? []) circles.push({ x: k.x, z: k.z, r: k.r, y0: k.y0, y1: k.y1 });
  for (const f of ground.waters?.falls ?? []) {
    for (const k of f.columns ?? []) circles.push({ x: k.x, z: k.z, r: k.r, y0: k.y0, y1: k.y1 });
    for (const b of f.boulders ?? []) circles.push({ x: b.x, z: b.z, r: Math.max(b.sx, b.sz) * 0.45, y0: b.y - b.sy / 2, y1: b.y + b.sy / 2 });
  }
  const solidBoxes = [...lot.boxes];
  const harbors = placeHarbors ? placeHarbors(ground, circles, boxes, lights) : null;
  if (harbors?.solidBoxes?.length) solidBoxes.push(...harbors.solidBoxes);
  const tala = placeTala && harbors ? placeTala(ground, buildings, { circles, boxes, solidBoxes, lights }) : null;
  if (tala && harbors) {
    harbors.streetLife.push(...tala.life);
    harbors.clutter.push(...tala.clutter);
  }
  const ryumon = placeRyumon && harbors ? placeRyumon(ground, buildings, { circles, boxes, solidBoxes, lights }) : null;
  if (ryumon && harbors) {
    harbors.streetLife.push(...ryumon.life);
    harbors.clutter.push(...ryumon.clutter);
    harbors.temple = ryumon.temple;
    harbors.firecrackers = ryumon.firecrackers;
  }
  const hanbit = placeHanbit && harbors ? placeHanbit(ground, buildings, { circles, boxes, solidBoxes, lights }) : null;
  if (hanbit && harbors) {
    harbors.streetLife.push(...hanbit.life);
    harbors.clutter.push(...hanbit.clutter);
  }
  const hanamachi = placeHanamachi && harbors ? placeHanamachi(ground, buildings, { circles, boxes, solidBoxes, lights }) : null;
  if (hanamachi && harbors) {
    harbors.streetLife.push(...hanamachi.life);
    harbors.clutter.push(...hanamachi.clutter);
    harbors.pagoda = hanamachi.pagoda;
  }
  const isles = placeIsles && harbors ? placeIsles(ground, { circles, boxes, solidBoxes, lights }) : null;
  if (isles && harbors) harbors.isles = isles;
  const waterside = placeWaterside ? placeWaterside(ground) : null;
  if (waterside) {
    circles.push(...waterside.circles);
    boxes.push(...waterside.boxes);
    solidBoxes.push(...waterside.boxes);
    lights.push(...waterside.lights);
  }
  /** @type {import('./kuroshio/screen.js').ScreenPlace | null} */
  const screen = placeScreen ? placeScreen(ground) : null;
  if (screen) {
    circles.push(...screen.circles);
    lights.push(...screen.lights);
  }
  const landforms = placeLandforms ? placeLandforms(ground) : null;
  if (landforms) {
    circles.push(...landforms.circles);
    boxes.push(...landforms.boxes);
    solidBoxes.push(...landforms.boxes);
    lights.push(...landforms.lights);
  }
  const landmarks = placeLandmarks(ground, LANDMARK_MODELS, harbors?.floorAt);
  for (const l of landmarks) {
    if (!models[l.model]) continue;
    const start = boxes.length;
    addContents(l, stretched(l, models[l.model]), boxes, lights);
    for (let i = start; i < boxes.length; i++) solidBoxes.push(boxes[i]);
  }
  const okuyama = placeOkuyama ? placeOkuyama(ground, circles, boxes, lights, landmarks) : null;
  const resort = placeResort ? placeResort(ground, circles, boxes, lights) : null;
  const stations = ground.pads.map((pad) => placeStation(ground, pad, lights, circles, boxes));
  // Last of all that is built, since they look for free ground and take houses away.
  if (placeWonders && isles) {
    const had = [...buildings];
    isles.wonders = placeWonders(ground, buildings, { circles, boxes, solidBoxes, lights });
    // Each house that went takes its own walls and lights along.
    const left = new Set(buildings);
    const gone = had.filter((b) => !left.has(b));
    const ofHouses = new Set([...bBoxes, ...bLights]);
    const clear = (/** @type {any[]} */ list, /** @type {(o: any) => boolean} */ near) => {
      let n = 0;
      for (const o of list) if (!ofHouses.has(o) || !near(o)) list[n++] = o;
      list.length = n;
    };
    clear(boxes, (o) => nearHouse(gone, o.x, o.z, o.y0 ?? 0, 1));
    clear(lights, (o) => nearHouse(gone, o.x, o.z, o.y, 4));
  }
  if (kuroshio) placeApronLamps(ground, lamps, lights, circles, boxes, buildings, signals, vending);
  // On Kuroshio once more: the quarters above took houses away from behind some machines.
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
          y0: leanAt(b, ct.u, ct.v) + 0.3 + ct.y,
          y1: leanAt(b, ct.u, ct.v) + 0.3 + ct.y + ct.h,
        });
      }
      continue;
    }
    if (isHome(b)) solidBoxes.push(...homeBoxes(b));
    else solidBoxes.push({ x: b.x, z: b.z, hx: b.w / 2, hz: b.d / 2, yaw: b.yaw, y0: b.y - (b.plinth || 0), y1: b.y + b.h });
  }
  const walks = placeWalks(ground);
  if (walks.walks.length) {
    boxes.push(...walks.boxes);
    solidBoxes.push(...walks.boxes);
    lights.push(...walks.lights);
    if (harbors) harbors.clutter.push(...walks.clutter);
  }
  const fields = placeFields(ground, buildings, circles, (x, z, m) => clearOfRoads(ground, x, z, m));
  const keeps = [...(waterside?.keep ?? []), ...(landforms?.keep ?? [])];
  const covers = (/** @type {number} */ x, /** @type {number} */ z) => fields.covers(x, z) || !!harbors?.covers(x, z) || !!isles?.covers(x, z) || !!isles?.wonders?.some((e) => {
    const dx = x - e.x;
    const dz = z - e.z;
    return Math.abs(dx * e.vx + dz * e.vz) < e.props.hx + 15 && Math.abs(dx * e.ux + dz * e.uz) < e.props.hz + 15;
  }) || fields.planted(x, z) || !!okuyama?.covers(x, z) || !!resort?.covers(x, z) || !!ground.waters?.covers(x, z) || keeps.some((k) => (x - k[0]) ** 2 + (z - k[1]) ** 2 < k[2] ** 2);
  for (const h of fields.houses) lights.push({ x: h.x + Math.sin(h.yaw) * (HOUSE.d / 2 + 1.5), y: h.y + 2, z: h.z + Math.cos(h.yaw) * (HOUSE.d / 2 + 1.5), c: [0.9, 1.0, 0.65], range: 13, spot: 0 });
  /** @type {Box[]} */
  const fenceBoxes = [];
  const fences = placeFences(ground, fenceBoxes, { solidBoxes, buildings });
  // Fences are solid far above what one sees of them. Under the jump over the landslide they are as high as they look.
  for (const [x, z, r] of landforms?.slide?.under || []) for (const b of fenceBoxes) if (Math.hypot(b.x - x, b.z - z) < r && b.sight !== undefined) b.y1 = b.sight;
  // Asked for every tree: only the lots near it. The wedges kept open reach `LOT_SIGHT` at most.
  const aprons = indexPads(ground.aprons || [], LOT_SIGHT + 10);
  const lots = indexPads(ground.lots, LOT_SIGHT + 10);
  const flats = indexPads(ground.flats, 20);
  const trees = placeForest(ground, buildings, circles, (g, x, z, m) => !covers(x, z) && !hidesBreaker({ aprons: aprons(x, z) }, x, z) && !hidesLot(lots(x, z), x, z) && !nearLandmark(landmarks, x, z, m) && clearOfRoads(g, x, z, m, flats(x, z)), fences);
  trees.push(...fields.orchard);
  for (const t of fields.orchard) circles.push({ x: t.x, z: t.z, r: 0.2 });
  const bridges = placeBridges(ground, circles, boxes);
  const highway = placeHighway(ground, boxes, circles, lights, deadEnds);
  if (kuroshio) placeLedgeRails(ground, fences.steps, highway.rails, boxes);
  const plants = placePlots(ground, buildings, { circles, boxes, covers });
  const greenery = placeGreenery(ground, { circles, boxes, buildings, covers });
  greenery.push(...plants);
  if (ground.waters?.riverReeds?.length) greenery.push(...ground.waters.riverReeds);
  const breakers = placeBreakers(ground);
  for (const b of breakers) {
    const [fx, fz] = [Math.sin(b.yaw), Math.cos(b.yaw)];
    lights.push({ x: b.x + fx * 1.5, y: b.y + 1.6, z: b.z + fz * 1.5, c: [1.5, 0.75, 0.14], range: 10, spot: 0 });
    if (b.kind === 'sign') lights.push((b.light = { x: b.x + fx * 3, y: b.y + 5, z: b.z + fz * 3, c: [3.4, 0.7, 1.9], range: 22, spot: 0 }));
  }
  placeBoreColliders(ground, boxes);
  for (const b of fenceBoxes) boxes.push(b);
  footOverBores(ground, [...circles, ...boxes]);
  return { lamps, guides, poles, vending, stations, buildings, trees, bridges, highway, greenery, fields, landmarks, harbors, screen, waterside, landforms, okuyama, resort, fences, walks, breakers, deadEnds, clutter: harbors ? harbors.clutter : walks.clutter, lights, circles, boxes };
}

/** What stands on the mountain over a bore gets a foot: without one a tree's trunk is solid down to the road under it. @param {Ground} ground @param {(Box | Circle)[]} things */
export function footOverBores(ground, things) {
  if (!ground.roads.hasBores) return;
  for (const c of things) if (c.y0 === undefined && ground.roads.boreRoofAt(c.x, c.z) > -Infinity) c.y0 = ground.hf.at(c.x, c.z) - 1;
}

const BORE_WALL_STEP = 12;
/** Half the thickness of a bore's wall, meters: behind the lining is rock, and a Rhino pushed cars through a wall of one meter. */
const BORE_WALL_HALF = 4;
const BORE_HEADWALL_OUT = 14;
const BORE_HEADWALL_HALF = 1.0;
/** Meters a wing wall reaches out from the mouth, and by how much it leaves the road on the way. */
const BORE_WING = { out: 15, away: 2.5, half: 0.4 };

/**
 * Adds bore wall boxes (every 12 m following the curve, inner face at `hw + BORE.wall`, spanning
 * `h - 1` to `h + BORE.roof`) and portal headwall boxes beside each opening, never across it.
 * @param {Ground} ground @param {Box[]} boxes
 */
export function placeBoreColliders(ground, boxes) {
  if (!ground.roads.hasBores) return;
  for (const road of ground.roads.roads) {
    for (const b of road.bores) {
      const len = b.to - b.from;
      const count = Math.max(1, Math.ceil(len / BORE_WALL_STEP));
      const step = len / count;
      for (let k = 0; k < count; k++) {
        // Each reaches into the next, so that whoever is deep in the wall is pushed out of it and not along it.
        const s0 = Math.max(b.from, b.from + k * step - BORE_WALL_HALF);
        const s1 = Math.min(b.to, b.from + (k + 1) * step + BORE_WALL_HALF);
        const p0 = road.path.sample(s0);
        const p1 = road.path.sample(s1);
        const off0 = road.hwAt(s0) + BORE.wall + BORE_WALL_HALF;
        const off1 = road.hwAt(s1) + BORE.wall + BORE_WALL_HALF;
        const y0 = Math.min(road.heightAt(s0), road.heightAt(s1)) - 1;
        const y1 = Math.max(road.heightAt(s0), road.heightAt(s1)) + BORE.roof;
        for (const side of [1, -1]) {
          const ax = p0.x + p0.tz * side * off0;
          const az = p0.z - p0.tx * side * off0;
          const bx = p1.x + p1.tz * side * off1;
          const bz = p1.z - p1.tx * side * off1;
          const dx = bx - ax;
          const dz = bz - az;
          const segLen = Math.hypot(dx, dz);
          if (segLen < 1e-4) continue;
          boxes.push({
            x: (ax + bx) * 0.5,
            z: (az + bz) * 0.5,
            hx: BORE_WALL_HALF,
            hz: segLen * 0.5 + 0.15,
            yaw: Math.atan2(dx, dz),
            y0,
            y1,
          });
        }
      }
    }
  }
  for (const pt of ground.portals || []) {
    const fx = Math.sin(pt.yaw);
    const fz = Math.cos(pt.yaw);
    const rx = Math.cos(pt.yaw);
    const rz = -Math.sin(pt.yaw);
    const wingW = BORE_HEADWALL_OUT - BORE.wall;
    const hx = wingW * 0.5;
    const along = -BORE_HEADWALL_HALF;
    for (const side of [1, -1]) {
      const across = side * (pt.hw + BORE.wall + hx);
      boxes.push({
        x: pt.x + rx * across + fx * along,
        z: pt.z + rz * across + fz * along,
        hx,
        hz: BORE_HEADWALL_HALF,
        yaw: pt.yaw,
        y0: pt.h - 1,
        y1: pt.h + BORE.roof + 2,
      });
      // A sea cave has drawn rock there and no wings (`buildBores`).
      if (/** @type {any} */ (pt.road.def).cave) continue;
      // The wing wall runs out from the mouth and a little away from the road (`buildPortal`).
      const from = pt.hw + BORE.wall + 0.3 + BORE_WING.half;
      const mid = side * (from + BORE_WING.away / 2);
      boxes.push({
        x: pt.x + rx * mid + (fx * BORE_WING.out) / 2,
        z: pt.z + rz * mid + (fz * BORE_WING.out) / 2,
        hx: BORE_WING.half,
        hz: Math.hypot(BORE_WING.out, BORE_WING.away) / 2,
        yaw: pt.yaw + side * Math.atan2(BORE_WING.away, BORE_WING.out),
        y0: pt.h - 1,
        y1: pt.h + 3,
      });
    }
  }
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
 * @typedef {{ road: import('./roads.js').Road, i0: number, i1: number, piers: Pier[], open: boolean[][],
 *   river?: boolean, kind?: 'beam' | 'low', level?: number, riverSpans?: import('./river-bridges.js').RiverSpan[] }} Bridge
 *   `open` is, for the left side and then the right, whether each path step from `i0` has no wall
 * @param {Ground} ground @param {Circle[]} circles @param {Box[]} boxes
 * @returns {Bridge[]}
 */
function placeBridges(ground, circles, boxes) {
  /** @type {Bridge[]} */
  const out = [];
  const hit = { road: null, s: 0, d: 0, h: 0, edge: 0 };
  for (const road of ground.roads.roads) {
    if (/** @type {any} */ (road.def).noBridge) continue;
    if (!road.lifted && !road.riverSpans) continue;
    const p = road.path;
    let start = -1;
    let hasRiver = false;
    let hasLift = false;
    let allLow = true;
    let lowLevel = -Infinity;
    /** @type {Set<import('./river-bridges.js').RiverSpan>} */
    const spans = new Set();
    for (let i = 0; i <= p.n; i++) {
      const isLift = i < p.n && road.lifted && road.lift[i] > WALL_LIFT;
      const rSpan = i < p.n && road.riverSpans ? road.riverSpanAt(i * p.step) : null;
      const up = isLift || rSpan !== null;
      if (up && start < 0) {
        start = i;
        hasRiver = false;
        hasLift = false;
        allLow = true;
        lowLevel = -Infinity;
        spans.clear();
      }
      if (up) {
        if (isLift) hasLift = true;
        if (rSpan) {
          hasRiver = true;
          spans.add(rSpan);
          if (rSpan.kind !== 'low') allLow = false;
          else lowLevel = Math.max(lowLevel, rSpan.level);
        }
      }
      if (start >= 0 && !up) {
        const kind = hasRiver && !hasLift && allLow ? 'low' : 'beam';
        out.push({
          road,
          i0: start,
          i1: i - 1,
          piers: [],
          open: [1, -1].map((side) => openSteps(ground, road, start, i - 1, side)),
          ...(hasRiver ? { river: true, kind, ...(lowLevel > -Infinity ? { level: lowLevel } : {}), riverSpans: [...spans] } : {}),
        });
        start = -1;
      }
    }
  }
  const inSugiBed = (/** @type {number} */ x, /** @type {number} */ z, /** @type {import('./river-bridges.js').RiverSpan[] | undefined} */ spans) => {
    for (const sp of spans || []) {
      if (sp.river !== 'sugi-river') continue;
      const dx = x - sp.riverCenter[0];
      const dz = z - sp.riverCenter[1];
      if (Math.abs(dx * -sp.riverDir[1] + dz * sp.riverDir[0]) < sp.riverHalf + 1.2) return true;
    }
    return false;
  };
  for (const b of out) {
    const { road } = b;
    // Planks have no walls, and their piles are drawn with them: nobody drives between those.
    if (road.surface === 'wood') continue;
    const p = road.path;
    const q = { x: 0, z: 0, tx: 0, tz: 1 };
    const a = { ...q };
    const c = { ...q };
    if (b.kind !== 'low') {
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
        const tapered = Math.abs(road.hwAt(s) - road.hwAt(s + half * 2)) > 0.04;
        for (const side of [1, -1]) {
          // A carriageway's median side is decked over to the other carriageway, with the barrier.
          if (side < 0 && road.def.median) continue;
          const wall = (/** @type {number} */ at, /** @type {number} */ hz) => {
            if (at !== mid) p.sample(at, q);
            const maxHw = Math.max(road.hwAt(Math.max(0, at - hz)), road.hwAt(at), road.hwAt(Math.min(p.length, at + hz)));
            const off = maxHw + WALL_OFF;
            boxes.push({ x: q.x + q.tz * off * side, z: q.z - q.tx * off * side, hx: WALL_HALF, hz, yaw: Math.atan2(q.tx, q.tz), y0: top - 0.3, y1: top + 1.0 });
          };
          const steps = b.open[side > 0 ? 0 : 1];
          const first = Math.round(s / p.step) - b.i0;
          const count = Math.round((half * 2) / p.step);
          if (!bent && !tapered && !steps.slice(first, first + count).includes(true)) {
            wall(mid, half);
            continue;
          }
          for (let k = 0; k < count; k++) if (!steps[first + k]) wall(s + (k + 0.5) * p.step, p.step / 2);
          p.sample(mid, q);
        }
      }
    }
    const spots = [];
    for (let s = b.i0 * p.step; s < b.i1 * p.step; s += PIER_EVERY) {
      if (b.riverSpans?.some((sp) => s >= sp.s0 - 4 && s <= sp.s1 + 4)) continue;
      spots.push(s);
    }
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
    for (const sp of b.riverSpans || []) {
      const spLen = sp.s1 - sp.s0;
      const midS = (sp.s0 + sp.s1) * 0.5;
      p.sample(sp.sMid, q);
      const slabThick = sp.kind === 'low' ? LOW_SLAB : SLAB_DROP;
      const minTop = Math.min(road.heightAt(sp.s0), road.heightAt(sp.sMid), road.heightAt(sp.s1));
      const underside = minTop - slabThick;
      const bed = Math.min(sp.bedY, ground.hf.at(q.x, q.z));
      if (underside - bed < CLEARANCE_MIN) {
        p.sample(midS, q);
        boxes.push({
          x: q.x,
          z: q.z,
          hx: road.hwAt(midS) + SKIRT,
          hz: Math.max(1, spLen * 0.5),
          yaw: Math.atan2(q.tx, q.tz),
          y0: bed - 1.0,
          y1: underside,
        });
      }
      if (sp.kind === 'low') continue;
      for (const sEnd of [sp.s0, sp.s1]) {
        p.sample(sEnd, q);
        const top = road.heightAt(sEnd);
        const foot = Math.min(ground.hf.at(q.x, q.z), sp.bedY) - 0.5;
        // The wall stands where the way under the slab gets lower than a car: from there one climbed the bank up through the road.
        const way = sEnd === sp.s0 ? 1 : -1;
        let deep = 0;
        let low = top;
        while (deep < spLen * 0.4) {
          p.sample(sEnd + way * (deep + 0.5), a);
          const high = [-0.8, 0, 0.8].map((k) => ground.hf.at(a.x + a.tz * k * road.hwAt(sEnd), a.z - a.tx * k * road.hwAt(sEnd)));
          if (road.heightAt(sEnd + way * (deep + 0.5)) - SLAB_DROP - Math.max(...high) > 2.2) break;
          deep += 0.5;
          low = Math.min(low, road.heightAt(sEnd + way * (deep + 0.6)));
        }
        const y1 = low - SLAB_DROP;
        sp[way > 0 ? 'face0' : 'face1'] = sEnd + way * deep;
        if (y1 - foot > 0.3) {
          p.sample(sEnd + (way * deep) / 2, q);
          boxes.push({ x: q.x, z: q.z, hx: road.hwAt(sEnd) + SKIRT, hz: 0.6 + deep / 2, yaw: Math.atan2(q.tx, q.tz), y0: foot, y1 });
        }
      }
      if (spLen < 16) continue;
      /** @type {number[]} */
      const riverPiers = [];
      if (sp.river === 'sugi-river') {
        p.sample(sp.sMid, q);
        const sinAngle = Math.max(0.35, Math.abs(q.tx * -sp.riverDir[1] + q.tz * sp.riverDir[0]));
        const flank = (sp.riverHalf + 2.2) / sinAngle;
        for (const dir of [-1, 1]) {
          const at = sp.sMid + dir * flank;
          if (at > sp.s0 + 3 && at < sp.s1 - 3) riverPiers.push(at);
        }
      } else {
        for (let at = sp.s0 + 11; at <= sp.s1 - 8; at += PIER_EVERY) riverPiers.push(at);
        if (!riverPiers.length) riverPiers.push(midS);
      }
      let placedPiers = 0;
      for (const s of riverPiers) {
        p.sample(s, q);
        const top = road.heightAt(s);
        const bottom = ground.hf.at(q.x, q.z);
        if (top - SLAB_DROP - bottom < 0.5) continue;
        if (inSugiBed(q.x, q.z, b.riverSpans)) continue;
        if (ground.roads.carriageway(q.x, q.z, 1.2, bottom, road)) continue;
        b.piers.push({ x: q.x, z: q.z, top, bottom, yaw: Math.atan2(q.tx, q.tz) });
        circles.push({ x: q.x, z: q.z, r: 0.9, y0: bottom - 0.5, y1: top - 0.8 });
        placedPiers++;
      }
      if (!placedPiers && sp.river !== 'sugi-river') {
        for (const off of [0, -6, 6, -10, 10]) {
          const s = sp.sMid + off;
          if (s <= sp.s0 + 3 || s >= sp.s1 - 3) continue;
          p.sample(s, q);
          const top = road.heightAt(s);
          const bottom = ground.hf.at(q.x, q.z);
          if (top - SLAB_DROP - bottom < 0.5) continue;
          if (ground.roads.carriageway(q.x, q.z, 1.2, bottom, road)) continue;
          b.piers.push({ x: q.x, z: q.z, top, bottom, yaw: Math.atan2(q.tx, q.tz) });
          circles.push({ x: q.x, z: q.z, r: 0.9, y0: bottom - 0.5, y1: top - 0.8 });
          break;
        }
      }
    }
  }
  return out;
}

/** A deck's wall: how far its middle stands off the carriageway's edge, and half its thickness. */
const WALL_OFF = 0.35;
const WALL_HALF = 0.3;
/** How far (m) a straight wall segment may bow off its curve before it is cut into steps; it stands 5 cm clear of the lane. */
const WALL_BOW = 0.04;
/** Meters a deck's wall ends before a crossing. */
const MOUTH = 5;
/** Two roads this close in height are one deck. */
const SAME_DECK = 2;

/**
 * For each path step of a deck from `i0` to `i1`, whether its wall on `side` would stand in another
 * road at the deck's own height: a slip road beside a carriageway, or the carriageway beside it; or in the mouth of a crossing, where cars cut the corner.
 * @param {Ground} ground @param {import('./roads.js').Road} road
 * @param {number} i0 @param {number} i1 @param {number} side
 */
function openSteps(ground, road, i0, i1, side) {
  const p = road.path;
  const blocked = [];
  const mouths = ground.junctionSpans.get(road) || [];
  // A road that already climbs where it crosses is not among the junction's own.
  const near = ground.junctions.filter((j) => Math.abs(j.arms[0].road.heightAt(j.arms[0].s) - road.h[i0]) < SAME_DECK && Math.abs(p.nearest(j.x, j.z).d) < j.r);
  for (let i = i0; i <= i1; i++) {
    const s = i * p.step;
    if (mouths.some(([a, b]) => s > a - MOUTH && s < b + MOUTH) || near.some((j) => Math.hypot(p.x[i] - j.x, p.z[i] - j.z) < j.r + MOUTH * 2)) {
      blocked.push(true);
      continue;
    }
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
function clearOfRoads(ground, x, z, margin, flats = ground.flats) {
  const hit = { road: null, s: 0, d: 0, h: 0, edge: 0 };
  if (ground.roads.influence(x, z, margin + SKIRT, hit) && hit.edge < margin + SKIRT) return false;
  // Nothing grows or stands under a deck either.
  if (ground.roads.query(x, z, hit, margin + 3, -Infinity, Infinity) && (hit.lift || 0) > 1) return false;
  for (const pad of flats) {
    // Asked half a million times: most lots are far away.
    const reach = pad.hw + pad.hd + margin;
    if (Math.abs(x - pad.cx) < reach && Math.abs(z - pad.cz) < reach && padDistance(pad, x, z) < margin) return false;
  }
  return true;
}

/** Spatial index over rectangular pads for fast clearance checks. @template {Pad} T @param {T[]} pads @param {number} [extra] @returns {(x: number, z: number) => T[]} */
function indexPads(pads, extra = 0) {
  const cell = 64;
  /** @type {Map<number, T[]>} */
  const grid = new Map();
  const key = (cx, cz) => cx * 50021 + cz;
  for (const pad of pads) {
    const r = pad.hw + pad.hd + extra;
    for (let dz = Math.floor((pad.cz - r) / cell); dz <= Math.floor((pad.cz + r) / cell); dz++) {
      for (let dx = Math.floor((pad.cx - r) / cell); dx <= Math.floor((pad.cx + r) / cell); dx++) {
        const k = key(dx, dz);
        let list = grid.get(k);
        if (!list) grid.set(k, (list = []));
        list.push(pad);
      }
    }
  }
  return (x, z) => grid.get(key(Math.floor(x / cell), Math.floor(z / cell))) || [];
}

/**
 * Merges overlapping or abutting junction spans on a road, sorted by start arc length.
 * @param {number[][]} raw @param {number} len
 * @returns {[number, number][]}
 */
function mergeSpans(raw, len) {
  if (!raw.length) return [];
  const sorted = raw
    .map(([a, b]) => /** @type {[number, number]} */ ([Math.max(0, a), Math.min(len, b)]))
    .filter(([a, b]) => b > a)
    .sort((u, v) => u[0] - v[0]);
  /** @type {[number, number][]} */
  const out = [];
  for (const [a, b] of sorted) {
    const prev = out[out.length - 1];
    if (prev && a <= prev[1] + 1) prev[1] = Math.max(prev[1], b);
    else out.push([a, b]);
  }
  return out;
}

/**
 * Generates lamp arc-length slots along `[s0, s1]` starting from each junction span edge
 * (`JCT_LAMP_BACK` m before and after, on opposite sides), spreading interior poles evenly at
 * no more than `every` m.
 * @param {import('./roads.js').Road} road @param {number} s0 @param {number} s1
 * @param {number} every @param {number | undefined} fixedSide @param {[number, number][]} spans
 * @param {number[]} [jctS]
 * @returns {{ s: number, side: number, toward?: number, tight?: boolean }[]}
 */
function planRunPositions(road, s0, s1, every, fixedSide, spans, jctS = []) {
  /** @type {{ s: number, side: number, toward?: number, tight?: boolean }[]} */
  const out = [];
  const p = road.path;
  if (!spans.length || (p.closed && s1 - s0 >= p.length - 10)) {
    let k = 0;
    for (let s = s0; s <= s1 + 0.1; s += every, k++) {
      out.push({ s, side: fixedSide ?? (k % 2 === 0 ? 1 : -1) });
    }
    return out;
  }
  const active = spans.filter(([a, b]) => b > s0 && a < s1);
  if (!active.length) {
    let k = 0;
    for (let s = s0; s <= s1 + 0.1; s += every, k++) {
      out.push({ s, side: fixedSide ?? (k % 2 === 0 ? 1 : -1) });
    }
    return out;
  }
  // Keep normal crossings at 9 m past the span edge, pulling in only wide spans so the lamp stays <= 25 m from the middle.
  const backFor = (edge, dir) => {
    if (!jctS.length) return JCT_LAMP_BACK;
    let best = Infinity;
    for (const js of jctS) {
      const d = dir > 0 ? edge - js : js - edge;
      if (d >= 0 && d < best) best = d;
    }
    if (best === Infinity) return JCT_LAMP_BACK;
    return Math.max(4.5, Math.min(JCT_LAMP_BACK, 22 - best));
  };
  /** @type {{ L: number, R: number, startJct: boolean, endJct: boolean }[]} */
  const gaps = [];
  let cursor = s0;
  let fromJct = false;
  for (const [a, b] of active) {
    if (a > cursor) gaps.push({ L: cursor, R: Math.min(a, s1), startJct: fromJct, endJct: true });
    cursor = Math.max(cursor, b);
    fromJct = true;
    if (cursor >= s1) break;
  }
  if (cursor < s1) gaps.push({ L: cursor, R: s1, startJct: fromJct, endJct: false });
  for (const g of gaps) {
    if (g.startJct && g.endJct) {
      const b0 = backFor(g.L, 1);
      const b1 = backFor(g.R, -1);
      const p0 = g.L + b0;
      const p1 = g.R - b1;
      if (p1 < p0) {
        if (g.R - g.L >= 4) out.push({ s: (g.L + g.R) / 2, side: fixedSide ?? 1, tight: true });
      } else if (p1 - p0 < 6) {
        out.push({ s: (p0 + p1) / 2, side: fixedSide ?? -1, tight: b0 < JCT_LAMP_BACK || b1 < JCT_LAMP_BACK });
      } else {
        const n = Math.max(1, Math.ceil((p1 - p0) / every));
        for (let i = 0; i <= n; i++) {
          const s = p0 + ((p1 - p0) * i) / n;
          const side = fixedSide ?? (i === 0 ? 1 : i === n ? -1 : i % 2 === 0 ? 1 : -1);
          out.push({
            s,
            side,
            toward: i === 0 ? -1 : i === n ? 1 : 0,
            tight: (i === 0 && b0 < JCT_LAMP_BACK) || (i === n && b1 < JCT_LAMP_BACK),
          });
        }
      }
    } else if (g.startJct) {
      const b0 = backFor(g.L, 1);
      const p0 = g.L + b0;
      if (p0 <= g.R) {
        const span = g.R - p0;
        const n = span < 6 ? 0 : Math.ceil(span / every);
        for (let i = 0; i <= n; i++) {
          out.push({
            s: n ? p0 + (span * i) / n : p0,
            side: fixedSide ?? (i % 2 === 0 ? 1 : -1),
            toward: i === 0 ? -1 : 0,
            tight: i === 0 && b0 < JCT_LAMP_BACK,
          });
        }
      }
    } else if (g.endJct) {
      const b1 = backFor(g.R, -1);
      const p1 = g.R - b1;
      if (p1 >= g.L) {
        const span = p1 - g.L;
        const n = span < 6 ? 0 : Math.ceil(span / every);
        for (let i = 0; i <= n; i++) {
          out.push({
            s: n ? g.L + (span * i) / n : p1,
            side: fixedSide ?? ((n - i) % 2 === 0 ? -1 : 1),
            toward: i === n ? 1 : 0,
            tight: i === n && b1 < JCT_LAMP_BACK,
          });
        }
      }
    }
  }
  return out;
}

const APRON_LAMP_HEIGHT = 6.5;
const APRON_INSET = 2.0;

/**
 * Spatial clearance helpers shared by `placeLamps` and `placeApronLamps`.
 * @param {Ground} ground @param {Building[]} buildings
 * @param {import('./signals.js').Signal[]} signals @param {import('./vending.js').Machine[]} vending
 */
function makeLampChecks(ground, buildings, signals, vending) {
  const lkey = (cx, cz) => cx * 50021 + cz;
  /** @type {Map<number, import('./vending.js').Machine[]>} */
  const vendGrid = new Map();
  for (const m of vending) {
    const k = lkey(Math.floor(m.x / 16), Math.floor(m.z / 16));
    let list = vendGrid.get(k);
    if (!list) vendGrid.set(k, (list = []));
    list.push(m);
  }
  const hitsVending = (x, z, y) => {
    if (!vending.length) return false;
    const cx = Math.floor(x / 16);
    const cz = Math.floor(z / 16);
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const list = vendGrid.get(lkey(cx + dx, cz + dz));
        if (!list) continue;
        for (const m of list) {
          if (Math.abs(m.y - y) < 4 && Math.hypot(m.x - x, m.z - z) < 1.8) return true;
        }
      }
    }
    return false;
  };
  /** @type {Map<number, Building[]>} */
  const bldgGrid = new Map();
  const BCELL = 32;
  for (const b of buildings) {
    if (NO_DOOR_KINDS.has(b.kind)) continue;
    const r = Math.hypot(b.w, b.d) * 0.5 + 4;
    for (let dz = Math.floor((b.z - r) / BCELL); dz <= Math.floor((b.z + r) / BCELL); dz++) {
      for (let dx = Math.floor((b.x - r) / BCELL); dx <= Math.floor((b.x + r) / BCELL); dx++) {
        const k = lkey(dx, dz);
        let list = bldgGrid.get(k);
        if (!list) bldgGrid.set(k, (list = []));
        list.push(b);
      }
    }
  }
  const hitsBuildingOrDoor = (x, z, y) => {
    const list = bldgGrid.get(lkey(Math.floor(x / BCELL), Math.floor(z / BCELL)));
    if (!list) return false;
    for (const b of list) {
      if (Math.abs(b.y - y) > 6) continue;
      const cos = Math.cos(b.yaw);
      const sin = Math.sin(b.yaw);
      const dx = x - b.x;
      const dz = z - b.z;
      const u = dx * cos - dz * sin;
      const v = dx * sin + dz * cos;
      if (Math.abs(u) < b.w * 0.5 + 0.5 && Math.abs(v) < b.d * 0.5 + 0.5) return true;
      if (Math.hypot(u, v - b.d * 0.5) < 3.0) return true;
    }
    return false;
  };
  /** @type {Map<number, import('./signals.js').Signal[]>} */
  const sigGrid = new Map();
  const SCELL = 16;
  for (const sg of signals) {
    const k = lkey(Math.floor(sg.px / SCELL), Math.floor(sg.pz / SCELL));
    let list = sigGrid.get(k);
    if (!list) sigGrid.set(k, (list = []));
    list.push(sg);
  }
  const hitsSignal = (x, z, y) => {
    if (!signals.length) return false;
    const cx = Math.floor(x / SCELL);
    const cz = Math.floor(z / SCELL);
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const list = sigGrid.get(lkey(cx + dx, cz + dz));
        if (!list) continue;
        for (const sg of list) {
          if (Math.abs(sg.py + 1 - y) < 6 && Math.hypot(sg.px - x, sg.pz - z) < 1.5) return true;
        }
      }
    }
    return false;
  };
  const flatAt = indexPads(ground.flats, 2);
  const sightLots = indexPads(ground.lots.filter((pad) => pad.lot.kind === 'garage' || pad.lot.kind === 'hideout' || pad.lot.kind === 'hide'), 130);
  const runInAt = indexPads(ground.lots.filter((pad) => pad.lot.kind === 'garage' || pad.lot.kind === 'hideout' || pad.lot.kind === 'hide'), 24);
  const inAnyFlat = (x, z, margin, skip = null) => {
    for (const pad of flatAt(x, z)) {
      if (pad !== skip && padDistance(pad, x, z) < margin) return true;
    }
    return false;
  };
  const inAnyRunIn = (x, z) => {
    for (const pad of runInAt(x, z)) {
      if (inRunIn(pad, x, z)) return true;
    }
    return false;
  };
  const hitRoad = { road: null, s: 0, d: 0, h: 0, edge: 0 };
  const gates = ground.lots.filter((pad) => pad.lot.model === 'police_hq').map((pad) => ({ f: lotFrame(pad), hd: pad.hd }));
  /** In the way in through the police headquarters' fence, 18 m wide. @param {number} x @param {number} z */
  const inGate = (x, z) => gates.some(({ f, hd }) => {
    const [dx, dz] = [x - f.x, z - f.z];
    const v = dx * Math.sin(f.yaw) + dz * Math.cos(f.yaw);
    return Math.abs(dx * Math.cos(f.yaw) - dz * Math.sin(f.yaw)) < 9.5 && v > hd - 4 && v < hd + 6;
  });
  const clearRoadOnly = (x, z, margin) => {
    if (inGate(x, z)) return false;
    if (ground.roads.influence(x, z, margin + SKIRT, hitRoad) && hitRoad.edge < margin + SKIRT) return false;
    if (ground.roads.query(x, z, hitRoad, margin + 3, -Infinity, Infinity) && (hitRoad.lift || 0) > 1) return false;
    return true;
  };
  return { lkey, hitsVending, hitsBuildingOrDoor, hitsSignal, sightLots, inAnyFlat, inAnyRunIn, clearRoadOnly };
}

/**
 * Adds one warm LED pole (6.5 m, range 22, arm toward pad center) at each `ap-*` apron's clearest
 * corner nearest its road, and beside the pier's entrance.
 * @param {Ground} ground @param {Lamp[]} lamps @param {BakeLight[]} lights
 * @param {Circle[]} circles @param {Box[]} boxes @param {Building[]} buildings
 * @param {import('./signals.js').Signal[]} signals @param {import('./vending.js').Machine[]} vending
 */
function placeApronLamps(ground, lamps, lights, circles, boxes, buildings, signals, vending) {
  const checks = makeLampChecks(ground, buildings, signals, vending);
  const hitsBox = (x, z, y) => {
    for (const b of boxes) {
      if (b.y0 !== undefined && y + APRON_LAMP_HEIGHT < b.y0) continue;
      if (b.y1 !== undefined && y > b.y1) continue;
      const cos = Math.cos(b.yaw);
      const sin = Math.sin(b.yaw);
      const dx = x - b.x;
      const dz = z - b.z;
      const u = dx * cos - dz * sin;
      const v = dx * sin + dz * cos;
      if (Math.abs(u) < b.hx + 0.5 && Math.abs(v) < b.hz + 0.5) return true;
    }
    return false;
  };
  const nearExistingLamp = (x, z, y) => lamps.some((l) => Math.abs(l.y - y) < 5 && Math.hypot(l.x - x, l.z - z) < 1.5);
  for (const pad of ground.aprons || []) {
    const isPier = pad.id === 'pier';
    if (!isPier && !pad.id.startsWith('ap-')) continue;
    const candidates = isPier
      ? [[12, -pad.hd + 1.5], [-12, -pad.hd + 1.5], [16, -pad.hd + 1.5], [-16, -pad.hd + 1.5]]
      : [
          [-pad.hw + APRON_INSET, -pad.hd + APRON_INSET],
          [pad.hw - APRON_INSET, -pad.hd + APRON_INSET],
          [-pad.hw + APRON_INSET, pad.hd - APRON_INSET],
          [pad.hw - APRON_INSET, pad.hd - APRON_INSET],
        ].sort((a, b) => {
          const pa = padPoint(pad, a[0], a[1]);
          const pb = padPoint(pad, b[0], b[1]);
          const ha = pad.road.path.nearest(pa.x, pa.z);
          const hb = pad.road.path.nearest(pb.x, pb.z);
          return Math.hypot(ha.x - pa.x, ha.z - pa.z) - Math.hypot(hb.x - pb.x, hb.z - pb.z);
        });
    const margin = pad.road.walk ? 0.4 - pad.road.walk - SKIRT : 0.5;
    for (const [u, v] of candidates) {
      const pt = padPoint(pad, u, v);
      const y = ground.at(pt.x, pt.z).h;
      if (ground.waters?.covers(pt.x, pt.z)) continue;
      if (!checks.clearRoadOnly(pt.x, pt.z, margin)) continue;
      if (checks.inAnyFlat(pt.x, pt.z, Math.max(0.5, margin), pad)) continue;
      if (hidesLot(checks.sightLots(pt.x, pt.z), pt.x, pt.z) || checks.inAnyRunIn(pt.x, pt.z)) continue;
      if (checks.hitsBuildingOrDoor(pt.x, pt.z, y) || checks.hitsSignal(pt.x, pt.z, y) || checks.hitsVending(pt.x, pt.z, y)) continue;
      if (ground.roads.carriageway(pt.x, pt.z, 0.22 + 0.15, y)) continue;
      if (hitsBox(pt.x, pt.z, y) || nearExistingLamp(pt.x, pt.z, y)) continue;
      const dx = pad.cx - pt.x;
      const dz = pad.cz - pt.z;
      const dl = Math.hypot(dx, dz) || 1;
      const ax = dx / dl;
      const az = dz / dl;
      const hx = pt.x + ax * LAMP_REACH;
      const hz = pt.z + az * LAMP_REACH;
      const hy = y + APRON_LAMP_HEIGHT;
      lamps.push({ x: pt.x, y, z: pt.z, yaw: Math.atan2(ax, az), hx, hy, hz, c: WARM_LED, h: APRON_LAMP_HEIGHT, back: null });
      lights.push({ x: hx, y: hy, z: hz, c: WARM_LED, range: LAMP_RANGE, spot: 1 });
      circles.push({ x: pt.x, z: pt.z, r: 0.22 });
      break;
    }
  }
}

/**
 * @param {Ground} ground @param {BakeLight[]} lights @param {Circle[]} circles
 * @param {Building[]} buildings @param {import('./signals.js').Signal[]} signals
 * @param {import('./vending.js').Machine[]} [vending]
 */
export function placeLamps(ground, lights, circles, buildings, signals, vending = []) {
  /** @type {Lamp[]} */
  const lamps = [];
  const kuroshio = HAMLETS.length > 0;
  if (!kuroshio) {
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
          const median = run.offset !== undefined;
          const onDeck = road.liftAt(s) > 0.6;
          if (onDeck && !(median && road.def.median)) continue;
          const sw = p.wrapS(s);
          if (road.bores.length && road.boreAt(sw)) continue;
          if (spans.some(([a, b]) => sw > a - 6 && sw < b + 6)) continue;
          const q = p.sample(s);
          const side = run.side || (k % 2 === 0 ? 1 : -1);
          const lx = q.tz * side;
          const lz = -q.tx * side;
          const off = run.offset !== undefined ? run.offset + road.shiftAt(s) : road.walk ? road.hwAt(sw) + road.walk - 0.5 : road.hwAt(sw) + SKIRT + 0.8;
          const x = q.x + lx * off;
          const z = q.z + lz * off;
          const margin = run.offset !== undefined ? -0.2 : road.walk ? 0.4 - road.walk - SKIRT : 0.5;
          if (!onDeck && (!clearOfRoads(ground, x, z, margin) || hidesLot(ground.lots, x, z))) continue;
          const y = onDeck ? road.heightAt(s) : ground.at(x, z).h;
          const yaw = Math.atan2(-lx, -lz);
          const hx = x - lx * LAMP_REACH;
          const hz = z - lz * LAMP_REACH;
          const reach = median ? LAMP_REACH : LAMP_BACK;
          const hy = y + LAMP_HEIGHT;
          const back = { hx: x + lx * reach, hy: median ? hy : hy - LAMP_BACK_DROP, hz: z + lz * reach, reach };
          lamps.push({ x, y, z, yaw, hx, hy, hz, c: SODIUM, h: LAMP_HEIGHT, back });
          lights.push({ x: hx, y: hy, z: hz, c: SODIUM, range: LAMP_RANGE, spot: 1 });
          lights.push({ x: back.hx, y: back.hy, z: back.hz, c: median ? SODIUM : SODIUM_BACK, range: median ? LAMP_RANGE : LAMP_BACK_RANGE, spot: 1 });
          circles.push(onDeck ? { x, z, r: 0.22, y0: y - 0.5, y1: y + LAMP_HEIGHT } : { x, z, r: 0.22 });
        }
      }
    }
    return lamps;
  }

  /** @type {Map<number, { x: number, y: number, z: number, road: import('./roads.js').Road }[]>} */
  const lampGrid = new Map();
  const LCELL = 24;
  const lkey = (cx, cz) => cx * 50021 + cz;
  const nearLamp = (x, z, y, road, sameDist, otherDist) => {
    const reach = Math.max(sameDist, otherDist);
    const r = Math.ceil(reach / LCELL);
    const cx = Math.floor(x / LCELL);
    const cz = Math.floor(z / LCELL);
    for (let dz = -r; dz <= r; dz++) {
      for (let dx = -r; dx <= r; dx++) {
        const list = lampGrid.get(lkey(cx + dx, cz + dz));
        if (!list) continue;
        for (const lm of list) {
          if (Math.abs(lm.y - y) > 5) continue;
          const lim = lm.road === road ? sameDist : otherDist;
          if (lim > 0 && Math.hypot(lm.x - x, lm.z - z) < lim) return true;
        }
      }
    }
    return false;
  };
  const recordLamp = (x, y, z, road) => {
    const k = lkey(Math.floor(x / LCELL), Math.floor(z / LCELL));
    let list = lampGrid.get(k);
    if (!list) lampGrid.set(k, (list = []));
    list.push({ x, y, z, road });
  };
  const checks = makeLampChecks(ground, buildings, signals, vending);
  const { hitsVending, hitsBuildingOrDoor, hitsSignal, sightLots, inAnyFlat, inAnyRunIn, clearRoadOnly } = checks;
  const walkSpans = walkMouthSpans(ground.roads.roads);
  const spansByRoad = new Map();
  const spansOf = (road) => {
    let s = spansByRoad.get(road);
    if (!s) spansByRoad.set(road, (s = mergeSpans([...(ground.junctionSpans.get(road) || []), ...(walkSpans.get(road) || [])], road.path.length)));
    return s;
  };
  /** @type {Map<import('./roads.js').Road, number[]>} */
  const jctSByRoad = new Map();
  for (const j of ground.junctions) {
    for (const arm of j.arms) {
      let arr = jctSByRoad.get(arm.road);
      if (!arr) jctSByRoad.set(arm.road, (arr = []));
      arr.push(arm.s);
    }
  }
  const qScratch = { x: 0, z: 0, tx: 0, tz: 1 };

  /**
   * Tries to place one lamp pole at `(s, preferredSide)`, shifting 3 m either side and then trying
   * the opposite side of the road if blocked.
   * @param {import('./roads.js').Road} road @param {number} s @param {number} preferredSide
   * @param {{ c: number[], backC: number[], h?: number, reach?: number, back?: boolean, median?: boolean, offset?: number,
   *   deckEdge?: boolean, allowOnDeck?: boolean, styleCheck?: (style: string | null) => boolean,
   *   spans?: [number, number][], spanPad?: number, shifts?: number[], flip?: boolean, sameDist?: number, otherDist?: number, offExtra?: number, margin?: number, dark?: boolean }} opts
   */
  const tryPlaceLamp = (road, s, preferredSide, opts) => {
    const p = road.path;
    const h = opts.h ?? LAMP_HEIGHT;
    const wide = !opts.median && road.hw > WIDE.from && road.def.cls === 'arterial';
    const reach = opts.reach ?? (wide ? WIDE.reach : LAMP_REACH);
    const median = !!opts.median;
    const spans = opts.spans || [];
    const spanPad = opts.spanPad ?? 5;
    const shifts = opts.shifts ?? [0, 3, -3];
    const sides = median || opts.flip === false ? [preferredSide] : [preferredSide, -preferredSide];
    const sameDist = opts.sameDist ?? 6;
    const otherDist = opts.otherDist ?? 1.5;
    for (const side of sides) {
      for (const shift of shifts) {
        const rawS = s + shift;
        if (!p.closed && (rawS < 2 || rawS > p.length - 2)) continue;
        const sw = p.wrapS(rawS);
        if (road.bores.length && road.boreAt(sw)) continue;
        if (spans.some(([a, b]) => sw > a - spanPad && sw < b + spanPad)) continue;
        if (road.def.spur && road.def.taper && sw > road.def.taper.s0 - 2) continue;
        const onDeck = road.liftAt(sw) > 0.6;
        if (onDeck && !(median && road.def.median) && !opts.allowOnDeck) continue;
        const q = p.sample(sw, qScratch);
        const lx = q.tz * side;
        const lz = -q.tx * side;
        const off = opts.offset !== undefined
          ? opts.offset + road.shiftAt(sw)
          : onDeck && (opts.deckEdge || opts.allowOnDeck)
            ? road.hwAt(sw) + DECK_EDGE_OFF
            : road.walk
              ? road.hwAt(sw) + road.walk - 0.5
              : road.hwAt(sw) + SKIRT + (opts.offExtra ?? 0.8);
        const x = q.x + lx * off;
        const z = q.z + lz * off;
        if (opts.styleCheck && !opts.styleCheck(cityStyle(x, z))) continue;
        const y = onDeck ? road.heightAt(sw) : ground.at(x, z).h;
        if (!onDeck) {
          if (ground.waters?.covers(x, z) || ground.waters?.inSightWedge(x, z)) continue;
          const margin = opts.margin ?? (median ? -0.2 : road.walk ? 0.4 - road.walk - SKIRT : 0.5);
          if (!clearRoadOnly(x, z, margin)) continue;
          if (inAnyFlat(x, z, Math.max(0.5, margin)) || hidesLot(sightLots(x, z), x, z) || inAnyRunIn(x, z)) continue;
          if (hitsBuildingOrDoor(x, z, y) || hitsSignal(x, z, y) || hitsVending(x, z, y)) continue;
        }
        if (!median && ground.roads.carriageway(x, z, 0.22 + 0.15, y)) continue;
        if (nearLamp(x, z, y, road, sameDist, otherDist)) continue;
        const yaw = Math.atan2(-lx, -lz);
        const hx = x - lx * reach;
        const hz = z - lz * reach;
        const hy = y + h;
        /** @type {LampHead | null} */
        const back = opts.back === false
          ? null
          : { hx: x + lx * (median ? reach : LAMP_BACK), hy: median ? hy : hy - LAMP_BACK_DROP, hz: z + lz * (median ? reach : LAMP_BACK), reach: median ? reach : LAMP_BACK };
        lamps.push({ x, y, z, yaw, hx, hy, hz, c: opts.c, h, back, ...(opts.dark && { dark: true }) });
        if (!opts.dark) lights.push({ x: hx, y: hy, z: hz, c: opts.c, range: wide ? WIDE.range : LAMP_RANGE, spot: 1 });
        if (back) lights.push({ x: back.hx, y: back.hy, z: back.hz, c: median ? opts.c : opts.backC, range: median ? LAMP_RANGE : LAMP_BACK_RANGE, spot: 1 });
        circles.push(onDeck ? { x, z, r: 0.22, y0: y - 0.5, y1: y + h } : { x, z, r: 0.22 });
        recordLamp(x, y, z, road);
        return true;
      }
    }
    return false;
  };

  for (const road of ground.roads.roads) {
    const p = road.path;
    const spans = spansOf(road);
    const jctS = jctSByRoad.get(road) || [];
    for (const rawRun of road.def.lamps || []) {
      const run = /** @type {typeof rawRun & { town?: boolean, deckEdge?: boolean }} */ (rawRun);
      let s0 = 4;
      let s1 = p.length - 4;
      if (!run.all) {
        s0 = p.nearest(run.from[0], run.from[1]).s;
        s1 = p.nearest(run.to[0], run.to[1]).s;
        if (p.closed && s1 < s0) s1 += p.length;
      }
      const median = run.offset !== undefined;
      const isTown = !!run.town;
      const isDeckEdge = !!run.deckEdge;
      const c = isTown ? WARM_LED : SODIUM;
      const backC = isTown ? WARM_LED_BACK : SODIUM_BACK;
      const plan = planRunPositions(road, s0, s1, run.every, run.side, spans, jctS);
      for (const slot of plan) {
        const shifts = slot.tight ? [0, -(slot.toward ?? 0) * 3] : slot.toward ? [0, slot.toward * 3, -slot.toward * 3] : [0, 3, -3];
        tryPlaceLamp(road, slot.s, slot.side, {
          c,
          backC,
          h: LAMP_HEIGHT,
          median,
          offset: run.offset,
          deckEdge: isDeckEdge,
          allowOnDeck: isDeckEdge,
          back: !isDeckEdge,
          styleCheck: isTown ? (st) => st !== null : undefined,
          spans,
          spanPad: slot.tight ? 4 : 5,
          shifts,
          sameDist: median ? 0 : 6,
          otherDist: median ? 0 : 1.5,
        });
      }
    }
  }

  for (const road of ground.roads.roads) {
    if (road.def.cls !== 'street' || !road.walk || road.lifted || road.def.lamps) continue;
    const p = road.path;
    const spans = spansOf(road);
    const jctS = jctSByRoad.get(road) || [];
    const plan = planRunPositions(road, 4, p.length - 4, STREET_LAMP_EVERY, undefined, spans, jctS);
    for (const slot of plan) {
      const shifts = slot.tight ? [0, -(slot.toward ?? 0) * 3] : slot.toward ? [0, slot.toward * 3, -slot.toward * 3] : [0, 3, -3];
      tryPlaceLamp(road, slot.s, slot.side, {
        c: WARM_LED,
        backC: WARM_LED_BACK,
        h: LAMP_HEIGHT,
        back: true,
        styleCheck: (st) => st === 'downtown' || st === 'midtown',
        spans,
        spanPad: slot.tight ? 4 : 5,
        shifts,
      });
    }
  }

  for (const j of ground.junctions) {
    const nonForest = new Set(j.arms.filter((a) => a.road.def.cls !== 'forest').map((a) => a.road));
    if (nonForest.size < 2) continue;
    for (const arm of j.arms) {
      const road = arm.road;
      if (road.def.cls !== 'arterial' || road.walk > 0 || road.def.spur || road.def.tight) continue;
      const targetS = arm.s + arm.dir * ARTERIAL_JCT_BACK;
      if (!road.path.closed && (targetS < 2 || targetS > road.path.length - 2)) continue;
      const sw = road.path.wrapS(targetS);
      const q = road.path.sample(sw);
      const y = road.heightAt(sw);
      if (nearLamp(q.x, q.z, y, road, 18, 0)) continue;
      const incomingLeft = -arm.dir;
      tryPlaceLamp(road, sw, incomingLeft, {
        c: SODIUM,
        backC: SODIUM_BACK,
        h: LAMP_HEIGHT,
        back: false,
        spans: spansOf(road),
        shifts: [0, arm.dir * 4, arm.dir * 8, ...(road.hw > WIDE.from ? [arm.dir * 11, arm.dir * 14] : [])],
        sameDist: 8,
        otherDist: 1.5,
      });
    }
  }

  for (const road of ground.roads.roads) {
    const sl = road.def.slip;
    if (!sl) continue;
    const len = road.path.length;
    const ends = sl.kind === 'exit' ? [sl.rampNose, Math.max(4, len - 8)] : [sl.rampNose, Math.min(len - 4, 8)];
    for (let i = 0; i < ends.length; i++) {
      const s = ends[i];
      const shifts = i === 0 ? [0, 3, -3, 6, -6, 9, -9] : sl.kind === 'exit' ? [0, -3, 3, -6, 6, -9, 9] : [0, 3, -3, 6, -6, 9, -9];
      tryPlaceLamp(road, s, 1, {
        c: SODIUM,
        backC: SODIUM_BACK,
        h: LAMP_HEIGHT,
        back: false,
        allowOnDeck: true,
        shifts,
        flip: i === 1,
        offExtra: 1.3,
        sameDist: 4,
        otherDist: 1.5,
      });
    }
  }

  // Light any crossing left outside every light's range using non-wild arms at 12, 16, or 20 m and both sides.
  const LT_CELL = 40;
  /** @type {Map<number, BakeLight[]>} */
  const lightGrid = new Map();
  const addLightCell = (l) => {
    const k = lkey(Math.floor(l.x / LT_CELL), Math.floor(l.z / LT_CELL));
    let list = lightGrid.get(k);
    if (!list) lightGrid.set(k, (list = []));
    list.push(l);
  };
  for (const l of lights) addLightCell(l);
  const litAt = (x, y, z) => {
    const cx = Math.floor(x / LT_CELL);
    const cz = Math.floor(z / LT_CELL);
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        for (const l of lightGrid.get(lkey(cx + dx, cz + dz)) || []) {
          if (Math.hypot(l.x - x, l.z - z) < l.range && Math.abs(l.y - y) < l.range) return true;
        }
      }
    }
    return false;
  };
  for (const j of ground.junctions) {
    if (!j.arms.length) continue;
    const jY = j.arms[0].road.heightAt(j.arms[0].s);
    if (litAt(j.x, jY, j.z)) continue;
    const candidates = j.arms
      .filter((a) => a.road.def.cls !== 'forest' && a.road.def.cls !== 'mountain' && !a.road.def.spur && !a.road.def.tight && !a.road.walkKind)
      .sort((a, b) => (a.road.def.cls === 'arterial' ? 0 : 1) - (b.road.def.cls === 'arterial' ? 0 : 1));
    for (const arm of candidates) {
      const road = arm.road;
      const beforeCount = lights.length;
      const targetS = arm.s + arm.dir * ARTERIAL_JCT_BACK;
      const sw = road.path.closed ? road.path.wrapS(targetS) : targetS;
      const placed = tryPlaceLamp(road, sw, -arm.dir, {
        c: SODIUM,
        backC: SODIUM_BACK,
        h: LAMP_HEIGHT,
        back: false,
        spans: spansOf(road),
        spanPad: 1.5,
        shifts: [0, arm.dir * 4, arm.dir * 8, ...(road.hw > WIDE.from ? [arm.dir * 11, arm.dir * 14] : [])],
        sameDist: 6,
        otherDist: 1.5,
      });
      if (!placed) continue;
      for (let i = beforeCount; i < lights.length; i++) addLightCell(lights[i]);
      if (litAt(j.x, jY, j.z)) break;
    }
  }

  let poles = 0;
  for (const road of ground.roads.roads) {
    // No pole on the planks: the houses there have bulbs.
    if (!road.def.tight || road.surface === 'wood') continue;
    const spans = spansOf(road);
    for (const slot of planRunPositions(road, 4, road.path.length - 4, STREET_LAMP_EVERY, undefined, spans, jctSByRoad.get(road) || [])) {
      const placed = tryPlaceLamp(road, slot.s, slot.side, {
        c: SODIUM,
        backC: SODIUM_BACK,
        back: false,
        spans,
        spanPad: 1,
        offset: road.hw + TALA_LAMPS.off,
        margin: TALA_LAMPS.off - 0.1 - SKIRT,
        shifts: [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6, -6, 7, -7, 8, -8],
        sameDist: 16,
        otherDist: 9,
        dark: poles % TALA_LAMPS.lit !== 0,
      });
      if (placed) poles++;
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
    for (let v = c.v0 + 2.5, row = 0; v < c.v1 - 1; v += 5, row++) {
      canopyLights.push({ u, v });
      // Half the canopy lights carry the illumination so gas stations stay inside the pool grid budget.
      if (row % 2 === 0) {
        const p = padPoint(pad, u, v + 2.2);
        lights.push({ x: p.x, y: padHeight(pad, p.x, p.z) + c.h - 0.6, z: p.z, c: [0.85, 0.94, 1.05], range: 15 });
      }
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
  lights.push({ x: kf.x, y: padHeight(pad, kf.x, kf.z) + 2.6, z: kf.z, c: [1.6, 1.35, 0.95], range: 10 });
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
  if (L.foodHall) {
    const fh = L.foodHall;
    const fp = padPoint(pad, fh.u, fh.v);
    boxes.push({ x: fp.x, z: fp.z, hx: fh.w / 2, hz: fh.d / 2, yaw });
    const ff = padPoint(pad, fh.u, fh.v - fh.d / 2 - 1.5);
    lights.push({ x: ff.x, y: padHeight(pad, ff.x, ff.z) + 2.8, z: ff.z, c: [1.7, 1.4, 0.95], range: 13 });
  }
  if (L.parking) {
    const pk = L.parking;
    const bw = pk.w / pk.bays;
    for (const idx of pk.cars) {
      const cu = pk.u - pk.w / 2 + (idx + 0.5) * bw;
      const p = padPoint(pad, cu, pk.v);
      boxes.push({ x: p.x, z: p.z, hx: 0.95, hz: 2.2, yaw });
    }
  }
  if (L.mapBoard) {
    const mp = padPoint(pad, L.mapBoard.u, L.mapBoard.v);
    boxes.push({ x: mp.x, z: mp.z, hx: L.mapBoard.w / 2, hz: 0.25, yaw });
  }
  for (const bn of L.benches) {
    const p = padPoint(pad, bn.u, bn.v);
    boxes.push({ x: p.x, z: p.z, hx: 0.85, hz: 0.3, yaw });
  }
  for (const tr of L.trees) {
    const p = padPoint(pad, tr.u, tr.v);
    boxes.push({ x: p.x, z: p.z, hx: 0.68, hz: 0.68, yaw });
  }
  const pylonColor = pad.station.brand === 'hoshi'
    ? [0.3, 0.5, 1.0]
    : pad.station.brand === 'kaze'
      ? [0.35, 0.78, 1.0]
      : pad.station.brand === 'daruma'
        ? [1.0, 0.38, 0.25]
        : [1.0, 0.45, 0.15];
  lights.push({ x: sp.x, y: padHeight(pad, sp.x, sp.z) + 7, z: sp.z, c: pylonColor, range: 10 });
  for (const t of L.tents) {
    for (const [du, dv] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const p = padPoint(pad, t.u + (du * t.w) / 2, t.v + (dv * t.d) / 2);
      circles.push({ x: p.x, z: p.z, r: 0.12 });
    }
    const p = padPoint(pad, t.u, t.v);
    lights.push({ x: p.x, y: padHeight(pad, p.x, p.z) + 2.4, z: p.z, c: [1.0, 0.9, 0.7], range: 8 });
  }
  for (const f of L.floods) {
    const p = padPoint(pad, f.u, f.v);
    circles.push({ x: p.x, z: p.z, r: 0.25 });
    const inward = padPoint(pad, f.u * 0.8, f.v * 0.8);
    lights.push({ x: inward.x, y: padHeight(pad, inward.x, inward.z) + 8, z: inward.z, c: [1.5, 1.6, 1.7], range: 28 });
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
