/**
 * Empty cars: in the parking lots, and here and there behind the sidewalk (0.60.0, Jc; before, the lots had boxes for cars). Far away one is only drawn
 * (`parked-view.js`); near the player it is an `Agent` of the traffic that stands still, so that it can be rammed, bent and wrecked, and loses its coins. Pure: no three.js.
 */

import { makeRng } from '../core/rng.js';
import { leanAt } from '../world/buildings.js';
import { KIND_BY_ID } from './kinds.js';

/**
 * Within `solid` meters of the player a car is a body, from `leave` on a picture again. One that was hit stands there anew once the player is `again` away.
 * Along the streets a place is looked at every `step` meters and taken by `share` of them.
 */
export const PARKED = { solid: 90, leave: 115, again: 480, step: 17, share: 0.19 };

const MIX = ['sedan', 'sedan', 'hatch', 'hatch', 'kei', 'kei', 'wagon', 'minivan', 'suv', 'coupe', 'coupe', 'exec', 'keivan', 'offroad', 'taxi', 'pickup', 'van', 'keitruck'];

/**
 * A place with its car. `pitch` is how much its nose stands higher, `roll` its left side, radians. `state`: a picture, a body, or a body that was hit.
 * `crew` is one of the racers on HANBIT SQUARE.
 * @typedef {{ crew?: boolean, x: number, y: number, z: number, yaw: number, pitch: number, roll: number, kind: import('./kinds.js').Kind, paint: number, state: 'far' | 'near' | 'hit', agent: import('./sim.js').Agent | null }} Slot
 */

/** What fits under a carport (`world/plots.js`). */
const SMALL = ['kei', 'kei', 'keivan', 'keivan', 'keitruck', 'hatch'];

/** @param {ReturnType<typeof makeRng>} rng @param {Pick<Slot, 'x' | 'y' | 'z' | 'yaw' | 'pitch' | 'roll'>} at @param {string[]} [mix] @returns {Slot} */
function slot(rng, at, mix = MIX) {
  const kind = /** @type {import('./kinds.js').Kind} */ (KIND_BY_ID.get(rng.pick(mix)));
  return { ...at, kind, paint: rng.pick(kind.paint), state: 'far', agent: null };
}

/** The cars in the marked bays, most of them backed in, and the small ones at the houses. @param {import('../world/buildings.js').Building[]} buildings @returns {Slot[]} */
export function lotSlots(buildings) {
  const rng = makeRng(6060);
  const out = [];
  for (const b of buildings) {
    if (b.kind !== 'parking') continue;
    const [c, s] = [Math.cos(b.yaw), Math.sin(b.yaw)];
    for (const { u, v } of b.cars ?? []) {
      const turned = rng.chance(0.25);
      const [du, dv] = (b.lean ?? [0, 0]).map((k) => (turned ? -k : k));
      out.push(slot(rng, { x: b.x + u * c + v * s, y: leanAt(b, u, v) + 0.32, z: b.z - u * s + v * c, yaw: b.yaw + (turned ? Math.PI : 0), pitch: Math.atan(dv), roll: Math.atan(du) }));
    }
  }
  const home = makeRng(6062);
  for (const b of buildings) for (const at of b.plot?.cars ?? []) out.push(slot(home, at, SMALL));
  return out;
}

/**
 * Cars along the town's streets, on the paved ground just behind the sidewalk, where nothing stands and the player can get to.
 * @param {import('../world/ground.js').Ground} ground @param {(x: number, z: number, r: number, y: number) => any} hit what stands there @param {Slot[]} taken
 * @returns {Slot[]}
 */
export function kerbSlots(ground, hit, taken) {
  const rng = makeRng(6061);
  /** @type {Slot[]} */
  const out = [];
  const h = (/** @type {number} */ x, /** @type {number} */ z) => ground.at(x, z).h;
  for (const road of ground.roads.roads) {
    if (!road.walk || road.def.deck || (road.def.cls && road.def.cls !== 'street' && road.def.cls !== 'arterial')) continue;
    for (let s = 20; s < road.path.length - 20; s += PARKED.step) {
      if (road.bores.length && road.boreAt(s)) continue;
      for (const side of [1, -1]) {
        if (!rng.chance(PARKED.share)) continue;
        const q = road.path.sample(s);
        const off = road.hwAt(s) + road.walk + 1.25;
        const at = (/** @type {number} */ along, /** @type {number} */ out_) => [q.x + q.tz * side * out_ + q.tx * along, q.z - q.tx * side * out_ + q.tz * along];
        const [x, z] = at(0, off);
        if (!ground.pavedAt(x, z) || road.liftAt(s) > 0.3) continue;
        const y = h(x, z);
        const [front, back, inner, outer] = [at(2, off), at(-2, off), at(0, off - 0.9), at(0, off + 0.9)].map(([px, pz]) => h(px, pz));
        if (Math.max(front, back, inner, outer) - Math.min(front, back, inner, outer) > 0.5 || Math.abs(y - road.heightAt(s)) > 0.8) continue;
        const free = [-2.4, -1.2, 0, 1.2, 2.4].every((a) => {
          const [px, pz] = at(a, off);
          return !ground.roads.carriageway(px, pz, 1.4, y) && !hit(px, pz, 1.25, y + 0.5);
        }) && [0.3, 0.6].every((k) => {
          const [px, pz] = at(0, road.hwAt(s) + (off - road.hwAt(s)) * k);
          return !hit(px, pz, 0.4, y + 0.5);
        });
        if (!free || [...taken, ...out].some((o) => Math.hypot(o.x - x, o.z - z) < 7)) continue;
        const flip = rng.chance(0.2) ? -side : side;
        // Traffic keeps left: a parked car mostly points the way its side of the road goes.
        const yaw = Math.atan2(q.tx * flip, q.tz * flip);
        out.push(slot(rng, { x, y, z, yaw, pitch: Math.atan(((front - back) / 4) * flip), roll: Math.atan(((side * flip > 0 ? outer - inner : inner - outer)) / 1.8) }));
      }
    }
  }
  return out;
}

/**
 * Cars parked on each fishing port quay (4 to 8 per port), clear of buildings, clutter and road.
 * @param {any} harbors @param {import('../world/ground.js').Ground} ground
 * @returns {Slot[]}
 */
export function portSlots(harbors, ground) {
  const ports = harbors?.ports || [];
  if (!ports.length) return [];
  const rng = makeRng(6063);
  const clutter = harbors.clutter || [];
  /** @type {Slot[]} */
  const out = [];
  const portMix = ['keitruck', 'keivan', 'pickup', 'van', 'kei', 'wagon', 'hatch', 'offroad'];
  for (const p of ports) {
    /** @type {[number, number, number][]} */
    const spots = p.style === 'tala'
        ? [12, 62, 114, 170, 218, 276, 336, 386].map((u) => [p.x0 + p.ux * u + p.vx * 11.4, p.z0 + p.uz * u + p.vz * 11.4, Math.atan2(p.ux, p.uz)])
        : p.style === 'shiomi'
          ? [10, 30, 42, 65].map((u) => [p.x0 + p.ux * u + p.vx * 5.4, p.z0 + p.uz * u + p.vz * 5.4, Math.atan2(p.ux, p.uz)])
          : [10, 44, 72, 103, 129, 152].filter((u) => u < p.len).map((u) => [p.x0 + p.ux * u + p.vx * 6.8, p.z0 + p.uz * u + p.vz * 6.8, Math.atan2(p.ux, p.uz)]);
    let added = 0;
    for (const [x, z, yaw] of spots) {
      if (clutter.some((/** @type {any} */ c) => Math.hypot(c.x - x, c.z - z) < 3.0)) continue;
      const y = ground ? ground.at(x, z).h : p.top;
      out.push(slot(rng, { x, y, z, yaw: yaw + (rng.chance(0.4) ? Math.PI : 0), pitch: 0, roll: 0 }, portMix));
      added++;
    }
    if (added < 4) {
      for (let k = added; k < 4; k++) {
        const u = 18 + k * 20;
        const [x, z] = [p.x0 + p.ux * u + p.vx * (p.depth - 2.6), p.z0 + p.uz * u + p.vz * (p.depth - 2.6)];
        const y = ground ? ground.at(x, z).h : p.top;
        out.push(slot(rng, { x, y, z, yaw: Math.atan2(p.ux, p.uz), pitch: 0, roll: 0 }, portMix));
      }
    }
  }
  return out;
}

/** The racers' cars on HANBIT SQUARE. @param {import('../world/kuroshio/screen.js').ScreenPlace | null | undefined} place @param {string[]} kinds @returns {Slot[]} */
export function crewSlots(place, kinds) {
  const rng = makeRng(6064);
  return (place?.bays ?? []).map((at, k) => ({ ...slot(rng, { ...at, pitch: 0, roll: 0 }, [kinds[k]]), crew: true }));
}

export class ParkedCars {
  /** @param {Slot[]} slots */
  constructor(slots) {
    this.slots = slots;
  }

  /** A new drive: every car stands in its place again. */
  clear() {
    for (const s of this.slots) {
      s.state = 'far';
      s.agent = null;
    }
  }

  /** The crew's cars that still stand in their bays unhurt, as bodies. @returns {import('./sim.js').Agent[]} */
  crew() {
    return this.slots.flatMap((s) => (s.crew && s.state === 'near' && s.agent?.mode === 'parked' && !s.agent.destroyed ? [s.agent] : []));
  }

  /** These of the crew drive off: their bays are empty until the player is far away. @param {import('./sim.js').Agent[]} gone */
  release(gone) {
    for (const s of this.slots) if (s.agent && gone.includes(s.agent)) Object.assign(s, { state: 'hit', agent: null });
  }

  /** Makes the cars round the player bodies, and pictures of those left behind. @param {import('./sim.js').TrafficSim} sim @param {{ x: number, z: number }} player */
  step(sim, player) {
    for (const s of this.slots) {
      const d = Math.hypot(s.x - player.x, s.z - player.z);
      if (s.state === 'far') {
        if (d > PARKED.solid || sim.agents.some((a) => Math.hypot(a.x - s.x, a.z - s.z) < (a.empty && a.mode === 'parked' ? 1.5 : (a.kind.length + s.kind.length) / 2))) continue;
        s.agent = sim.spawnEmpty(s);
        s.state = 'near';
        continue;
      }
      const there = !!s.agent && sim.agents.includes(s.agent);
      if (s.state === 'near' && there && s.agent?.mode !== 'parked') s.state = 'hit';
      if (s.state === 'near' ? there && d < PARKED.leave : d < PARKED.again) continue;
      if (s.agent && there) s.agent.fade = 0;
      s.agent = null;
      s.state = 'far';
    }
  }
}
