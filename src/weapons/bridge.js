/**
 * Pure bridge connecting game state, TrafficSim, Arsenal and NitrousEarn.
 * No three.js, no DOM, no clock and no randomness.
 */

import { clamp, wrapAngle } from '../core/mathx.js';
import { isUnit } from '../police/units.js';
import { remaining } from '../race/street-race.js';
import { SWARM_SLOTS } from '../traffic/sim.js';
import { launch } from '../traffic/tumble.js';
import { blow } from '../vehicles/damage.js';
import { EARN } from '../vehicles/nitrous-earn.js';
import { MAX_BARS, PLAYER_SLOTS, POLICE_WEAPONS, RACER_WEAPONS, racerWeaponOf } from './arsenal.js';

/** Range within which agents are passed to Arsenal each frame, meters. */
export const ARSENAL_RANGE = 130;
/** Maximum side-to-side clearance for an oncoming near miss, meters. */
export const NEAR_MISS_SIDE = 2;
/** Minimum closing speed for an oncoming near miss, m/s. */
export const NEAR_MISS_CLOSING = 30;
/** Minimum extra speed for a same-way pass to count for ADRENALINE, m/s. */
export const NEAR_MISS_PASS_SPEED = 14;
/** Cooldown before the same agent can grant another near miss, seconds. */
export const NEAR_MISS_COOLDOWN = 3;
/** Vertical separation above which agents are treated as on a different deck, meters. */
const SAME_LEVEL_Y = 2.5;
/** Default dimensions when a test passes minimal car or agent objects. */
const DEFAULT_WIDTH = 1.8;
const DEFAULT_LENGTH = 4.5;
const _q = { x: 0, z: 0, tx: 0, tz: 1, y: 0 };
/** How far (m) a race's cars drive before they use their weapons. */
const RACE_HOLD = 80;
const _r = { x: 0, z: 0, tx: 0, tz: 1, y: 0 };

/**
 * Returns true when `agent` has `dist` m of road ahead with no bend tighter than `minRadius` m.
 * @param {any} agent
 * @param {import('../traffic/net.js').TrafficNet | null | undefined} net
 * @param {number} [dist]
 * @param {number} [minRadius]
 */
export function straightRoadAhead(agent, net, dist = RACER_WEAPONS.turbo.straightDist, minRadius = RACER_WEAPONS.turbo.minBendRadius) {
  if (!agent?.lane || !net || agent.curve || agent.man) return false;
  const step = 10;
  let lane = agent.lane;
  let s = agent.s ?? 0;
  let covered = 0;
  net.sample(lane, s, _q);
  let prevAng = Math.atan2(_q.tx, _q.tz);
  while (covered < dist) {
    const left = lane.length - s;
    if (left >= step || lane.closed) {
      s = lane.closed ? (s + step) % lane.length : s + step;
      covered += step;
    } else {
      const next = agent.end && lane.ends.includes(agent.end) ? agent.end : lane.ends[0];
      if (!next || !next.lane) return false;
      const carry = step - left;
      lane = next.lane;
      s = Math.min(lane.length, next.toS + carry);
      covered += step;
    }
    net.sample(lane, s, _r);
    const ang = Math.atan2(_r.tx, _r.tz);
    const dAng = Math.abs(wrapAngle(ang - prevAng));
    if (dAng > 1e-5 && step / dAng < minRadius) return false;
    prevAng = ang;
  }
  return true;
}

/**
 * Returns the Arsenal swarm slot role for a traffic agent.
 * @param {{ slotId?: number | null }} agent
 * @returns {import('./arsenal.js').SwarmSlot}
 */
export function slotRoleOf(agent) {
  if (agent.slotId == null) return null;
  const s = SWARM_SLOTS[agent.slotId];
  return s ? s.role : null;
}

/**
 * True when an agent can participate in weapon interactions.
 * @param {any} a
 */
function activeAgent(a) {
  return !!a && (a.fade ?? 1) > 0 && !a.barrier && a.mode !== 'wreck' && !a.destroyed;
}

/**
 * True when an agent is a street racer.
 * @param {any} a
 */
function isRacerAgent(a) {
  return !!a?.kind?.id && a.kind.id.startsWith('rv-');
}

/**
 * Builds the `ArsenalScene` for the current frame from game state.
 * @param {{
 *   player: { x: number, y?: number, z: number, yaw: number, vx?: number, vz?: number, speed?: number, temp?: number, n2oOn?: boolean },
 *   agents?: any[],
 *   helis?: any[],
 *   fire?: readonly boolean[],
 *   heat?: number,
 *   chase?: string | boolean | null,
 *   chaseTime?: number,
 *   rally?: boolean,
 *   duel?: number | string | null,
 *   duelTime?: number,
 *   net?: import('../traffic/net.js').TrafficNet | null,
 *   clear?: ((a: { x: number, y: number, z: number }, b: { x: number, y: number, z: number }) => boolean) | null,
 *   fooled?: (a: any) => boolean,
 *   roofed?: boolean,
 *   clearPair?: ((aId: number | string, bId: number | string) => boolean) | null,
 * }} state
 * @returns {import('./arsenal.js').ArsenalScene}
 */
export function buildScene(state) {
  const p = state.player;
  const px = p.x;
  const py = p.y ?? 0;
  const pz = p.z;
  const pPoint = { x: px, y: py, z: pz };
  const clearFn = state.clear || null;
  const rawAgents = state.agents || [];
  /** @type {Map<number, number>} */
  const raceLeader = new Map();
  for (const a of rawAgents) {
    if (!activeAgent(a) || !a.race || a.race.done) continue;
    const rem = remaining(a);
    const best = raceLeader.get(a.race.id);
    if (best === undefined || rem < best) raceLeader.set(a.race.id, rem);
  }
  /** @type {import('./arsenal.js').CarEntry[]} */
  const cars = [];
  /** @type {Map<number | string, { x: number, y: number, z: number }>} */
  const pts = new Map();
  for (const a of rawAgents) {
    if (!activeAgent(a)) continue;
    if (Math.hypot(a.x - px, a.z - pz) > ARSENAL_RANGE) continue;
    const ay = a.y ?? 0;
    const pt = { x: a.x, y: ay, z: a.z };
    pts.set(a.id, pt);
    const clear = clearFn ? !!clearFn(pt, pPoint) : true;
    const kindId = a.kind?.id ?? '';
    // Nobody shoots at a race's start, where they all stand side by side.
    const racer = kindId.startsWith('rv-') && !a.empty && !a.race?.peace && !(a.race?.route && !a.race.done && a.race.route.length - remaining(a) < RACE_HOLD);
    const quarry = a.quarry != null ? (typeof a.quarry === 'object' ? a.quarry.id : a.quarry) : null;
    const raceId = a.race && !a.race.done ? a.race.id : null;
    const raceGap = raceId != null ? Math.max(0, remaining(a) - (raceLeader.get(raceId) ?? 0)) : 0;
    const policeTurbo = kindId === POLICE_WEAPONS.turbo.kind || kindId === POLICE_WEAPONS.shogun.kind;
    const straight = (racer || policeTurbo) && state.net
      ? straightRoadAhead(a, state.net, racer ? undefined : 120, racer ? undefined : 90)
      : undefined;
    cars.push({
      id: a.id,
      x: a.x,
      y: ay,
      z: a.z,
      vx: a.vx ?? 0,
      vz: a.vz ?? 0,
      yaw: a.yaw ?? 0,
      mass: a.kind?.mass ?? 1500,
      unit: !!a.kind && isUnit(a.kind),
      racer,
      kind: kindId,
      slot: slotRoleOf(a),
      clear,
      hostile: Math.max(0, a.hostile ?? 0),
      hunts: !!a.hunts,
      stalled: (a.stallTime ?? 0) > 0 && !a.undercover,
      raceId,
      raceGap,
      ...(straight !== undefined ? { straight } : {}),
      quarry,
      chasedBy: a.chasedBy ?? null,
      fooled: !!state.fooled?.(a),
      ...(Number.isFinite(a.hp) ? { hp: a.hp } : {}),
    });
  }

  /** @type {import('./arsenal.js').HeliEntry[]} */
  const helis = [];
  const rawHelis = state.helis || [];
  for (let i = 0; i < rawHelis.length; i++) {
    const h = rawHelis[i];
    if (!h || h.state === 'parked') continue;
    const hy = h.y ?? 0;
    // A deck over the player is no wall to the line test, but nothing gets through it.
    const clear = !state.roofed && (clearFn ? !!clearFn({ x: h.x, y: hy, z: h.z }, pPoint) : true);
    helis.push({
      id: h.id ?? i,
      x: h.x,
      z: h.z,
      ...(h.y !== undefined ? { y: h.y } : {}),
      clear,
      ...(h.state !== undefined ? { state: h.state } : {}),
    });
  }

  const clearPair = state.clearPair
    ? state.clearPair
    : clearFn
      ? (aId, bId) => {
          const pa = pts.get(aId);
          const pb = pts.get(bId);
          return pa && pb ? !!clearFn(pa, pb) : true;
        }
      : null;

  return {
    player: {
      x: px,
      y: p.y,
      z: pz,
      yaw: p.yaw,
      vx: p.vx ?? 0,
      vz: p.vz ?? 0,
      speed: p.speed ?? Math.hypot(p.vx ?? 0, p.vz ?? 0),
      temp: p.temp ?? 0,
      n2oOn: !!p.n2oOn,
    },
    fire: PLAYER_SLOTS.map((_, i) => !!state.fire?.[i]),
    cars,
    helis,
    heat: state.heat ?? 0,
    chase: state.chase ?? null,
    chaseTime: state.chaseTime ?? 0,
    rally: !!state.rally,
    duel: state.duel ?? null,
    duelTime: state.duelTime ?? 0,
    clearPair,
  };
}

/**
 * Returns the overhead armed-car tag description for a hostile police unit or street racer,
 * or null if the car is not armed and hostile to the player.
 * @param {any} agent
 * @param {number} heat
 * @param {number | string | null} duelId
 * @param {import('./arsenal.js').ChargeView | null | undefined} charge
 * @param {import('./arsenal.js').AiWeaponId} [readyWeapon]
 * @returns {{ weapon: import('./arsenal.js').AiWeaponId, side: 'police' | 'racer', progress: number, timeLeft: number } | null}
 */
export function armedTagInfo(agent, heat, duelId, charge, readyWeapon) {
  if (!activeAgent(agent)) return null;
  if (agent.kind && isUnit(agent.kind)) {
    const chasing = !!agent.pursuit && agent.pursuit !== 'search';
    if (!chasing) return null;
    if (charge && charge.by === 'police') {
      return { weapon: charge.kind, side: 'police', progress: charge.progress, timeLeft: charge.timeLeft };
    }
    const slot = slotRoleOf(agent);
    if (agent.kind.id === POLICE_WEAPONS.emp.kind && heat >= POLICE_WEAPONS.emp.minHeat) {
      return { weapon: 'emp', side: 'police', progress: 0, timeLeft: 0 };
    }
    if (slot === POLICE_WEAPONS.mine.slot && heat >= POLICE_WEAPONS.mine.minHeat) {
      return { weapon: 'mine', side: 'police', progress: 0, timeLeft: 0 };
    }
    if (
      agent.kind.id === POLICE_WEAPONS.shockwave.kind &&
      heat >= POLICE_WEAPONS.shockwave.minHeat
    ) {
      return { weapon: 'shockwave', side: 'police', progress: 0, timeLeft: 0 };
    }
    if (agent.kind.id === POLICE_WEAPONS.pulse.kind && heat >= POLICE_WEAPONS.pulse.minHeat) {
      return { weapon: 'pulse', side: 'police', progress: 0, timeLeft: 0 };
    }
    if (agent.kind.id === POLICE_WEAPONS.burst.kind && heat >= POLICE_WEAPONS.burst.minHeat) {
      return { weapon: 'burst', side: 'police', progress: 0, timeLeft: 0 };
    }
    if (agent.kind.id === POLICE_WEAPONS.jammer.kind && heat >= POLICE_WEAPONS.jammer.minHeat) {
      return { weapon: 'jammer', side: 'police', progress: 0, timeLeft: 0 };
    }
    if (agent.kind.id === POLICE_WEAPONS.flame.kind && heat >= POLICE_WEAPONS.flame.minHeat) {
      return { weapon: 'flame', side: 'police', progress: 0, timeLeft: 0 };
    }
    if (agent.kind.id === POLICE_WEAPONS.shogun.kind && heat >= POLICE_WEAPONS.shogun.minHeat) {
      return { weapon: readyWeapon ?? 'burst', side: 'police', progress: 0, timeLeft: 0 };
    }
    return null;
  }
  if (isRacerAgent(agent)) {
    const hostile = !!agent.hunts || (duelId != null && agent.id === duelId) || (agent.hostile ?? 0) > 0;
    if (!hostile) return null;
    const active = charge && charge.by === 'racer' ? charge : null;
    return {
      weapon: active ? active.kind : (readyWeapon ?? racerWeaponOf(agent.id)),
      side: 'racer',
      progress: active ? active.progress : 0,
      timeLeft: active ? active.timeLeft : 0,
    };
  }
  return null;
}

/**
 * Finds the lane directly beneath the player on the road under `(px, py, pz)` and returns whether
 * the car faces against it on a two-way road.
 * @param {import('../traffic/net.js').TrafficNet} net
 * @param {number} px @param {number} py @param {number} pz @param {number} fx @param {number} fz
 */
function oncomingOnNet(net, px, py, pz, fx, fz) {
  const candidates = net.lanesAt(px, pz, py + 0.5, 0);
  if (!candidates.length) return false;
  const out = { x: 0, z: 0, tx: 0, tz: 1, y: 0 };
  let bestLane = null;
  let bestTx = 0;
  let bestTz = 0;
  let bestDist = Infinity;
  for (const c of candidates) {
    net.sample(c.lane, c.s, out);
    const d = Math.hypot(out.x - px, out.z - pz);
    if (d < bestDist) {
      bestDist = d;
      bestLane = c.lane;
      bestTx = out.tx;
      bestTz = out.tz;
    }
  }
  if (!bestLane || bestLane.oneway) return false;
  return bestTx * fx + bestTz * fz < -1e-9;
}

/**
 * Builds the `NitrousEarn` scene for the current frame from game state.
 * @param {{
 *   player: { x: number, y?: number, z: number, yaw: number, vx?: number, vz?: number, speed?: number, n2o?: number, n2oOn?: boolean, push?: number },
 *   playerWidth?: number,
 *   playerLength?: number,
 *   agents?: any[],
 *   net?: import('../traffic/net.js').TrafficNet | null,
 *   lane?: { oneway: boolean, tx: number, tz: number } | null,
 *   hits?: number[],
 *   takedowns?: number,
 *   time?: number,
 *   nearMissLog?: Map<number | string, number> | null,
 * }} state
 * @returns {import('../vehicles/nitrous-earn.js').Scene & { passes: number }}
 */
export function earnScene(state) {
  const p = state.player;
  const px = p.x;
  const py = p.y ?? 0;
  const pz = p.z;
  const fx = Math.sin(p.yaw);
  const fz = Math.cos(p.yaw);
  const lx = Math.cos(p.yaw);
  const lz = -Math.sin(p.yaw);
  const speed = p.speed ?? Math.hypot(p.vx ?? 0, p.vz ?? 0);
  const pvx = p.vx ?? fx * speed;
  const pvz = p.vz ?? fz * speed;
  const pWidth = state.playerWidth ?? DEFAULT_WIDTH;
  const pLength = state.playerLength ?? DEFAULT_LENGTH;

  let oncoming = false;
  if (state.lane !== undefined) {
    oncoming = !!state.lane && !state.lane.oneway && state.lane.tx * fx + state.lane.tz * fz < -1e-9;
  } else if (state.net) {
    oncoming = oncomingOnNet(state.net, px, p.y ?? -Infinity, pz, fx, fz);
  }

  const now = state.time ?? 0;
  const log = state.nearMissLog || null;
  if (log) {
    for (const [id, at] of log) {
      if (now < at || now - at >= NEAR_MISS_COOLDOWN) log.delete(id);
    }
  }

  let nearMisses = 0;
  let passes = 0;
  /** @type {import('../vehicles/nitrous-earn.js').DraftTarget | null} */
  let draft = null;
  let bestDraftGap = Infinity;

  for (const a of state.agents || []) {
    if (!activeAgent(a) || a.mode === 'parked') continue;
    if (Math.abs((a.y ?? 0) - py) > SAME_LEVEL_Y) continue;
    const dx = a.x - px;
    const dz = a.z - pz;
    const along = dx * fx + dz * fz;
    const lat = dx * lx + dz * lz;
    const aSin = Math.sin(a.yaw ?? 0);
    const aCos = Math.cos(a.yaw ?? 0);
    const dot = fx * aSin + fz * aCos;
    const aSpeed = a.speed ?? Math.hypot(a.vx ?? 0, a.vz ?? 0);
    const avx = a.vx ?? aSin * aSpeed;
    const avz = a.vz ?? aCos * aSpeed;
    const aWidth = a.kind?.width ?? DEFAULT_WIDTH;
    const aLength = a.kind?.length ?? DEFAULT_LENGTH;

    if (a.mode === 'drive' && dot < -1e-9) {
      const halfLen = (pLength + aLength) * 0.5;
      const sideGap = Math.abs(lat) - (pWidth + aWidth) * 0.5;
      const closing = (pvx - avx) * fx + (pvz - avz) * fz;
      if (Math.abs(along) <= halfLen && sideGap <= NEAR_MISS_SIDE && closing > NEAR_MISS_CLOSING) {
        const last = log ? log.get(a.id) : undefined;
        if (last === undefined || now < last || now - last >= NEAR_MISS_COOLDOWN) {
          nearMisses++;
          passes++;
          if (log) log.set(a.id, now);
        }
      }
    } else if (a.mode === 'drive' && dot > 0) {
      const halfLen = (pLength + aLength) * 0.5;
      const sideGap = Math.abs(lat) - (pWidth + aWidth) * 0.5;
      const relFwd = (pvx - avx) * fx + (pvz - avz) * fz;
      if (Math.abs(along) <= halfLen && sideGap <= NEAR_MISS_SIDE && relFwd >= NEAR_MISS_PASS_SPEED) {
        const last = log ? log.get(a.id) : undefined;
        if (last === undefined || now < last || now - last >= NEAR_MISS_COOLDOWN) {
          passes++;
          if (log) log.set(a.id, now);
        }
      }
      if (along > 0 && Math.abs(lat) < EARN.draftOffset) {
        const gap = along - (pLength + aLength) * 0.5;
        if (gap >= 0 && gap < bestDraftGap) {
          bestDraftGap = gap;
          draft = { gap, offset: lat, speed: aSpeed };
        }
      }
    }
  }

  return {
    fill: clamp(p.n2o ?? 0, 0, 1),
    burning: !!p.n2oOn,
    speed,
    oncoming,
    nearMisses,
    passes,
    draft,
    hits: state.hits ? state.hits.filter((h) => Number.isFinite(h) && h > 0) : [],
    takedowns: Math.max(0, state.takedowns ?? 0),
  };
}

/**
 * Sends a `NitrousEarn` result to the car's bottle (never while burning) and to Arsenal charge.
 * With `playerState.run.overflow`, bottle fill past 1.0 becomes charge one to one.
 * @param {import('../vehicles/nitrous-earn.js').EarnResult} res
 * @param {{ n2o: number, n2oOn?: boolean, run?: { overflow?: boolean } }} playerState
 * @param {import('./arsenal.js').Arsenal} arsenal
 */
export function applyEarn(res, playerState, arsenal) {
  let charge = res.charge;
  if (!playerState.n2oOn && res.amount > 0) {
    const cur = playerState.n2o ?? 0;
    const room = Math.max(0, 1 - cur);
    const used = Math.min(res.amount, room);
    playerState.n2o = clamp(cur + res.amount, 0, 1);
    if (playerState.run?.overflow) charge += res.amount - used;
  }
  if (charge > 0) arsenal.earn(charge);
}

/**
 * Applies `playerPush` to the player's vehicle state without leaving NaN.
 * @param {{ vx: number, vz: number, speed: number }} playerState @param {{ dvx: number, dvz: number }} effect
 */
export function applyPlayerMotion(playerState, effect) {
  if (!playerState || !effect) return;
  for (const [k, dv] of /** @type {['vx' | 'vz', number][]} */ ([['vx', effect.dvx], ['vz', effect.dvz]])) {
    const v = Number.isFinite(playerState[k]) ? playerState[k] : 0;
    playerState[k] = Number.isFinite(v + dv) ? v + dv : v;
  }
  playerState.speed = Math.hypot(playerState.vx, playerState.vz);
}

/**
 * Applies a mine blast (`playerBlast`) under the player: hull damage through `blow`,
 * 94 % of speed kept, 1.5 m/s sideways away from the blast, 2.6 m/s upward into the air,
 * and a tenth of a turn a second of spin, with no throttle cut.
 * @param {any} playerState
 * @param {{ type: 'playerBlast', x: number, z: number, hull: number, by?: string }} effect
 */
export function applyPlayerBlast(playerState, effect) {
  if (!playerState || !effect) return;
  if (playerState.hull !== undefined) blow(playerState, effect.hull);
  const vx0 = Number.isFinite(playerState.vx) ? playerState.vx : 0;
  const vz0 = Number.isFinite(playerState.vz) ? playerState.vz : 0;
  const vy0 = Number.isFinite(playerState.vy) ? playerState.vy : 0;
  const yr0 = Number.isFinite(playerState.yawRate) ? playerState.yawRate : 0;
  const yaw = Number.isFinite(playerState.yaw) ? playerState.yaw : 0;
  const lx = Math.cos(yaw);
  const lz = -Math.sin(yaw);
  const dx = (Number.isFinite(playerState.x) ? playerState.x : effect.x) - effect.x;
  const dz = (Number.isFinite(playerState.z) ? playerState.z : effect.z) - effect.z;
  const sideDir = dx * lx + dz * lz >= 0 ? 1 : -1;
  const vx = vx0 * 0.94 + lx * sideDir * 1.5;
  const vz = vz0 * 0.94 + lz * sideDir * 1.5;
  playerState.vx = Number.isFinite(vx) ? vx : vx0;
  playerState.vz = Number.isFinite(vz) ? vz : vz0;
  playerState.vy = vy0 + 2.6;
  playerState.air = true;
  playerState.yawRate = yr0 + sideDir * 0.2 * Math.PI;
  const sp = Math.hypot(playerState.vx, playerState.vz);
  playerState.speed = Number.isFinite(sp) ? sp : 0;
}

/**
 * Transitions a traffic agent into knocked mode while keeping its pursuit flag intact.
 * @param {any} a
 */
function knockAgent(a) {
  a.mode = 'knocked';
  a.knockAge = 0;
  a.weaponKnocked = true;
  a.curve = null;
  a.changeFromLane = null;
  a.ex = 0;
  a.ez = 0;
  a.changeDuration = 0;
}

/**
 * Applies player-credited weapon damage to a police unit through `sim.hurt()`.
 * @param {import('../traffic/sim.js').TrafficSim} sim
 * @param {any} a
 * @param {number} damage
 */
function damageUnit(sim, a, damage) {
  if (!damage || damage <= 0 || !a.kind || !isUnit(a.kind) || a.destroyed) return;
  a.playerHitAt = sim.time;
  if (sim.hurt(a, damage)) sim.destroy(a);
}

/**
 * Sets `bars` on an Arsenal instance for testing, clamped to `[0, MAX_BARS]`.
 * @param {import('./arsenal.js').Arsenal} arsenal
 * @param {number} bars
 */
export function setBars(arsenal, bars) {
  arsenal.bars = clamp(Number.isFinite(bars) ? bars : 0, 0, arsenal.maxBars ?? MAX_BARS);
  return arsenal.bars;
}

/** A racer the player shot shoots back, and what becomes of them in the next seconds is the player's doing. @param {any} a @param {number} time */
function anger(a, time) {
  a.hostile = Math.max(a.hostile ?? 0, RACER_WEAPONS.hostileTime);
  a.playerHitAt = time;
}

/**
 * Applies all Arsenal effects from one step onto `sim`, `playerState` and `helis`.
 * Returns any `fx` entries for the renderer and audio layers.
 * @param {readonly import('./arsenal.js').ArsenalEffect[]} effects
 * @param {import('../traffic/sim.js').TrafficSim} sim
 * @param {any} playerState
 * @param {any[]} [helis]
 * @returns {{ fx: Extract<import('./arsenal.js').ArsenalEffect, { type: 'fx' }>[] }}
 */
export function applyEffects(effects, sim, playerState, helis = []) {
  /** @type {Extract<import('./arsenal.js').ArsenalEffect, { type: 'fx' }>[]} */
  const fx = [];
  if (!effects || !effects.length) return { fx };

  /** @type {Map<number | string, any>} */
  const byId = new Map();
  for (const a of sim.agents) byId.set(a.id, a);

  for (const e of effects) {
    if (e.type === 'fx') {
      fx.push(e);
      continue;
    }
    if (e.type === 'playerStall') {
      if (playerState) playerState.stallTime = Math.max(playerState.stallTime ?? 0, e.time);
      continue;
    }
    if (e.type === 'playerBlast') {
      applyPlayerBlast(playerState, e);
      continue;
    }
    if (e.type === 'playerPulse') {
      if (playerState) {
        if (playerState.hull !== undefined) blow(playerState, e.hull);
        applyPlayerMotion(playerState, e);
      }
      continue;
    }
    if (e.type === 'playerFlame') {
      // A lick of flame does not cost the FORCE FIELD: that is for a blow.
      if (playerState?.hull !== undefined) blow(playerState, e.hull, true);
      continue;
    }
    if (e.type === 'playerPush') {
      applyPlayerMotion(playerState, e);
      continue;
    }
    if (e.type === 'oil') {
      continue;
    }
    if (e.type === 'heliBlind') {
      for (let i = 0; i < helis.length; i++) {
        const h = helis[i];
        if (!h) continue;
        if ((h.id ?? i) === e.id) {
          h.blindTime = Math.max(h.blindTime ?? 0, e.time);
          if (h.spot) h.spot.sees = false;
          break;
        }
      }
      continue;
    }
    if (e.type === 'heliHit') {
      for (let i = 0; i < helis.length; i++) {
        const h = helis[i];
        if (!h) continue;
        if ((h.id ?? i) === e.id) {
          h.hit?.(e.time, e.kill);
          break;
        }
      }
      continue;
    }
    const a = byId.get(e.id);
    if (!a || a.mode === 'wreck' || a.destroyed) continue;
    const fromPlayer = e.by === undefined || e.by === 'player';
    if (e.type === 'stall') {
      if (a.vx === 0 && a.vz === 0 && a.speed > 0) {
        a.vx = Math.sin(a.yaw) * a.speed;
        a.vz = Math.cos(a.yaw) * a.speed;
      }
      a.stallTime = Math.max(a.stallTime ?? 0, e.time);
      a.brake = 0;
      if (fromPlayer && isUnit(a.kind) && !a.destroyed) a.playerHitAt = sim.time;
      if (fromPlayer && isRacerAgent(a)) anger(a, sim.time);
    } else if (e.type === 'push') {
      a.vx += e.dvx;
      a.vz += e.dvz;
      a.yawRate += e.spin;
      a.speed = Math.max(0, a.vx * Math.sin(a.yaw) + a.vz * Math.cos(a.yaw));
      knockAgent(a);
      // The wave gets under a car: it lifts it as a hit of twice the push would, unless `lift` sets it.
      if (a.kind) launch(a, e.lift ?? Math.hypot(e.dvx, e.dvz) * 2, a.kind.mass, e.dvx * Math.cos(a.yaw) - e.dvz * Math.sin(a.yaw), 0);
      if (fromPlayer) {
        if (isRacerAgent(a)) anger(a, sim.time);
        if (e.damage > 0) damageUnit(sim, a, e.damage);
      }
    } else if (e.type === 'slow') {
      a.vx *= e.keep;
      a.vz *= e.keep;
      a.speed *= e.keep;
      a.yawRate += e.spin;
      knockAgent(a);
      if (fromPlayer) {
        if (isRacerAgent(a)) anger(a, sim.time);
        if (e.damage > 0) damageUnit(sim, a, e.damage);
      }
    } else if (e.type === 'damage') {
      if (fromPlayer && e.damage > 0) damageUnit(sim, a, e.damage);
    } else if (e.type === 'turbo') {
      a.turbo = e.phase ? { phase: e.phase, factor: e.factor, left: e.time } : null;
    }
  }

  return { fx };
}
