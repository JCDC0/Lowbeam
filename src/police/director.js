/**
 * The police director: one pure object that runs the police from the first glance to the end of a
 * pursuit, in the line of Need for Speed: Most Wanted (2005). No three.js, no DOM: each frame the
 * Drive tells it what is true (where the player is, where every unit is and whether it has a clear
 * line to the player, what happened) and carries out what it returns (spawn these units, chase or
 * search or patrol, the helicopter up or home, a roadblock to park, flat tires, money, the view
 * for the HUD). A whole chase can therefore be played in a test with a fake world.
 *
 * The life of a pursuit: none, then `pursuit` (a unit saw enough), `evading` and `cooldown` as the
 * player gets away, `busted` or `escaped`, then the report for REPORT_TIME, then none again, with
 * the heat kept after an escape and wiped after a bust.
 */

import { Heat, HEAT_MAX, noticesSpeeding, noticesTrap } from './heat.js';
import { roster, UNIT_BY_ID, helisFor } from './units.js';
import { planSpikes, shouldSetRoadblock, tooNearBlock, hitSpikes } from './roadblock.js';
import { Pursuit } from '../race/pursuit.js';
import { weatherLook, FOG_DRY, FOG_STORM } from '../render/weather.js';
import { DropSchedule, loadFor } from './carrier.js';

/** A unit with a clear line sees the player this far while chasing, meters. */
export const SIGHT_RANGE = 150;
/** A patrol notices the player this far all round (mirrors and windows). */
export const PATROL_RANGE = 60;
/** Searching (cooldown), a unit sees this far ahead in its cone, and this far all round. */
export const CONE_RANGE = 60;
export const CONE_HALF = 0.61;
export const AROUND_RANGE = 25;
/** A unit this close to a stopped player is on top of them: the bust bar fills. */
export const BUST_RANGE = 12;
/** Seconds the end card stays before the police go back to patrol. */
export const REPORT_TIME = 6;
/** Seconds between two units of a resupply batch leaving the station. */
const BACKUP_EVERY = 1.5;
/** Only units within this straight-line distance count toward the pursuit roster. */
export const ROSTER_RANGE = 450;
/**
 * Closing-speed catch-up window for chasing units behind the player, and by heat (0 to 4 and up) how many m/s faster than the player one may close in and
 * how far past its own top speed it may go to do so, far off (`CLOSING_CAPS`) and at the player's side (`HOLD_CAPS`). At heat 1 and 2 until 0.68.0 a
 * car at 210 km/h never saw a police car again; a fast one still gets away on a straight.
 */
export const CLOSING_NEAR = 30;
export const CLOSING_FAR = 60;
export const CLOSING_BONUS = [0, 6, 9, 12, 20];
export const CLOSING_CAPS = [1, 1.15, 1.22, 1.35, 1.35];
export const CLOSING_CAP = 1.35;
export const HOLD_RANGE = 60;
export const HOLD_BONUS = 3;
export const HOLD_CAPS = [1, 1.12, 1.18, 1.25, 1.35];
const step = (/** @type {number} */ heat) => Math.max(0, Math.min(4, Math.floor(heat)));

/**
 * Minimum top speed (m/s) for a chasing unit within `HOLD_RANGE` of the player so slow kinds
 * that reached the pack hold station.
 * @param {number} baseTop
 * @param {number} heat
 * @param {number} playerSpeed
 */
export function holdingSpeed(baseTop, heat, playerSpeed) {
  return Math.max(baseTop, Math.min(baseTop * HOLD_CAPS[step(heat)], playerSpeed + HOLD_BONUS));
}

/**
 * Maximum speed (m/s) for a chasing unit `behind` meters behind the player at `heat`:
 * past 60 m behind it may go up to player speed plus `CLOSING_BONUS`, capped at `CLOSING_CAPS`
 * times `baseTop`, blending back to `baseTop` between 60 and 30 m. Within `HOLD_RANGE` straight-line
 * distance (`dist`), its cap is at least `holdingSpeed`.
 * @param {number} baseTop
 * @param {number} heat
 * @param {number} playerSpeed
 * @param {number} behind
 * @param {number} [dist]
 */
export function closingSpeed(baseTop, heat, playerSpeed, behind, dist = Math.abs(behind)) {
  if (heat < 1) return baseTop;
  const hold = dist <= HOLD_RANGE ? holdingSpeed(baseTop, heat, playerSpeed) : baseTop;
  if (behind <= CLOSING_NEAR) return hold;
  const farTop = Math.max(baseTop, Math.min(baseTop * CLOSING_CAPS[step(heat)], playerSpeed + CLOSING_BONUS[step(heat)]));
  const t = Math.min(1, Math.max(0, (behind - CLOSING_NEAR) / (CLOSING_FAR - CLOSING_NEAR)));
  return Math.max(hold, baseTop + (farTop - baseTop) * t);
}

/** A player slower than `stands` (m/s) is one to arrest, not to ram: the units pull up `at` m from the middle of the car, braking at `decel` m/s². */
export const ARREST = { stands: 6, at: 6, decel: 6 };
/** How fast a unit so far (m) from a player who all but stands may still be. @param {number} speed of the player @param {number} dist */
export const stopFor = (speed, dist) => (speed < ARREST.stands ? speed + Math.sqrt(2 * ARREST.decel * Math.max(0, dist - ARREST.at)) : Infinity);

/**
 * Seconds between backup calls during a pursuit: 1.5 s at heat 1 down to 0.6 s at heat 5 and 0.35 s from 7 on.
 * @param {number} heat
 */
export function backupInterval(heat) {
  const h = Math.max(1, Math.min(HEAT_MAX, Math.floor(heat)));
  return Math.max(0.35, 1.5 - ((h - 1) * (1.5 - 0.6)) / 4);
}
/** Seconds after a roadblock before the next one, and how long one may stand. */
const BLOCK_EVERY = 35;
const BLOCK_LIFE = 90;
/** The player within this far of a roadblock is at it; past it and this far away, it is behind. */
const BLOCK_AT = 35;
const BLOCK_PAST = 45;
/** A roadblock the player is this far from has been left behind for good. */
const BLOCK_GONE = 600;

/**
 * Seconds between player takedowns that share one banner, cooldown before another white flash, and
 * flash strength fraction after the first flash in a combo.
 */
export const TAKEDOWN_COMBO_TIME = 2.5;
export const TAKEDOWN_FLASH_COOLDOWN = 1.2;
export const TAKEDOWN_FLASH_REPEAT = 0.6;

/**
 * Combines player takedowns occurring within `TAKEDOWN_COMBO_TIME` seconds into one banner and
 * throttles the white flash to at most once every `TAKEDOWN_FLASH_COOLDOWN` seconds at
 * `TAKEDOWN_FLASH_REPEAT` strength after the first. Pure.
 * @param {{ count: number, bounty: number, lastAt: number, flashAt: number }} state
 * @param {number} bounty @param {string} name @param {number} now
 */
export function takedownBanner(state, bounty, name, now) {
  const inCombo = state.count > 0 && now - state.lastAt <= TAKEDOWN_COMBO_TIME;
  const count = inCombo ? state.count + 1 : 1;
  const total = inCombo ? state.bounty + bounty : bounty;
  const flash = state.flashAt === -Infinity || now - state.flashAt >= TAKEDOWN_FLASH_COOLDOWN;
  const strength = flash ? (inCombo ? TAKEDOWN_FLASH_REPEAT : 1) : 0;
  const next = { count, bounty: total, lastAt: now, flashAt: flash ? now : state.flashAt };
  const yen = `¥${Math.round(total || 0).toLocaleString('en-US')}`;
  let head = 'COP TAKEN OUT';
  let sub = `+${yen}   ${String(name || '').toUpperCase()}`;
  if (count === 2) {
    head = 'DOUBLE TAKEDOWN';
    sub = `+${yen}`;
  } else if (count === 3) {
    head = 'TRIPLE TAKEDOWN';
    sub = `+${yen}`;
  } else if (count >= 4) {
    head = `COPS TAKEN OUT x${count}`;
    sub = `+${yen}`;
  }
  return { head, sub, count, bounty: total, flash, strength, state: next };
}

/**
 * @typedef {{ id: number, x: number, z: number, yaw: number, d: number, clear: boolean, kind?: string, vx?: number, vz?: number, off?: number, pursuit?: boolean, leave?: boolean, parked?: boolean, quarry?: boolean }} UnitSight
 *   every live unit: its distance to the player, whether nothing stands between them, its velocity,
 *   `off` its angle from the camera's view direction (for `seen`), `pursuit` whether it is in the chase
 * @typedef {{
 *   player: { x: number, z: number, speed: number, vx?: number, vz?: number },
 *   units: UnitSight[],
 *   limit?: number, patrols?: number,
 *   heliSees?: boolean, heliSights?: { d: number, off: number, covered: boolean }[],
 *   heliFuel?: 'low' | 'leaving' | null,
 *   toll?: number | null, duel?: boolean, hitPolice?: number, hitWhy?: string, wrecked?: number, destroyed?: string[],
 *   hiding?: boolean | number, totaled?: boolean, money?: number,
 *   planBlock?: (heat: number) => any,
 *   pickStation?: (player: { x: number, z: number }) => { ref: string, name: string } | null,
 *   weather?: number, rally?: boolean, carrierBusy?: boolean, provoke?: boolean, provokeWhy?: string,
 *   bountyScale?: number,
 *   slack?: number,
 * }} PoliceWorld
 *   `toll` is the km/h of a toll gate crossed this frame (one event, not a state), `hitPolice`
 *   yen of damage to police cars this frame, `wrecked` civilians wrecked, `destroyed` the kind of
 *   every unit destroyed this frame (each pays its bounty, counts as taken out and adds a little
 *   heat), `planBlock` plans a roadblock on the player's route (or null), `heliSights` are the
 *   helicopters as the player may see them (distance, view angle, under a roof), `heliFuel` is
 *   `fuelWarning` of the pursuit's helicopters and `pickStation` picks the station a resupply
 *   batch leaves from (the Drive's `StationBoard`).
 * @typedef {{
 *   spawn: string[], station: string, chase: 'chase' | 'search' | 'patrol',
 *   search: { x: number, z: number, r: number } | null,
 *   heli: boolean, helis: number, airDrop: boolean, airDropLoad: string[],
 *   roadblock: any, spikes: any, clearRoadblock: boolean, release: boolean,
 *   money: number, report: any, events: { type: string, [k: string]: any }[], view: any,
 *   detect: { level: number, watchers: number[] }, keep: number, recruit: boolean,
 * }} PoliceOrders
 *   `detect` is the detection bar before a pursuit (0 to 1) and the units that see the player now;
 *   `keep` is how many units may stay in the chase (the rest are recalled) and `recruit` whether
 *   units outside the chase may be pulled into it; `station` is the ref of the station the cars of
 *   this frame's `spawn` leave from (the station a resupply batch was called from at 0:00).
 */

/**
 * Whether a unit sees the player: a clear line and in range. Chasing, it has them anywhere in
 * SIGHT_RANGE; on patrol, all round within PATROL_RANGE; searching after it lost them, only in
 * its cone ahead or right beside it, so the player can slip past behind it.
 * @param {UnitSight} u @param {{ x: number, z: number }} p @param {'chase' | 'search' | 'patrol'} mode
 * @param {number} [weather]
 */
export function unitSees(u, p, mode, weather = 0) {
  if (!u.clear) return false;
  const look = weatherLook(weather);
  const sightScale = look.fogFar / FOG_DRY.far;
  if (mode === 'chase') return u.d < SIGHT_RANGE * sightScale;
  const noticeScale = 0.85 + 0.15 * ((look.fogFar - FOG_STORM.far) / (FOG_DRY.far - FOG_STORM.far));
  if (mode === 'patrol') return u.d < PATROL_RANGE * noticeScale;
  if (u.d < AROUND_RANGE * noticeScale) return true;
  if (u.d > CONE_RANGE * noticeScale) return false;
  const bearing = Math.atan2(p.x - u.x, p.z - u.z);
  let off = bearing - u.yaw;
  off = Math.atan2(Math.sin(off), Math.cos(off));
  return Math.abs(off) < CONE_HALF;
}

/** A pass closer than `range` m (center to center) at more than `speed` m/s relative provokes a unit. */
export const NEAR_MISS = { range: 3.8, speed: 22, oncoming: 2.6 };

/** Assigned units pool by heat level, from Most Wanted. */
export const ASSIGNED_BY_HEAT = [0, 10, 20, 35, 50, 60, 70, 80, 90, 100, 120];
/** The minute the resupply takes once the pool runs low (B5): the clock of the pursuit HUD. */
export const RESUPPLY_TIME = 60;
/** A unit of a kind within this far of the player, clear of obstructions, counts as seen (C7). */
export const SEEN_RANGE = 120;
/** The helicopter counts as seen this far out (C7). */
export const HELI_SEEN_RANGE = 400;
/** A thing is in the view within this angle of the camera's direction (C7). */
export const VIEW_HALF = (70 * Math.PI) / 180;

/**
 * Whether one thing is in the player's sight this frame: near enough, visible (a clear line for a
 * unit, no roof over a helicopter) and inside the camera's view.
 * @param {number} d distance to the player @param {number} off angle from the view direction
 * @param {boolean} visible @param {number} range
 */
export function inSight(d, off, visible, range) {
  return visible && d < range && Math.abs(off) <= VIEW_HALF;
}

export class PoliceDirector {
  /** @param {{ rand?: () => number }} [opts] */
  constructor({ rand = Math.random } = {}) {
    this.rand = rand;
    this.heat = new Heat();
    /** @type {Pursuit | null} */
    this.pursuit = null;
    /** Seconds the end card has been up, while the ended pursuit is kept for it. */
    this.reportAge = 0;
    this.backupTimer = 0;
    this.opening = 0;
    /** The assigned units pool for the pursuit. */
    this.assigned = 0;
    this.assignedHeat = 0;
    /** Seconds left on the resupply clock (B5), 0 while no clock runs. */
    this.resupply = 0;
    /** Cars of the resupply batch the station sent at 0:00. */
    this.resupplyDue = 0;
    /** Cars of that batch still to leave the station, one every `BACKUP_EVERY`. */
    this.resupplyPending = 0;
    /** Cars of that batch still to arrive before a new clock may start. */
    this.resupplyLanding = 0;
    /** Seconds until the next car of the batch leaves the station. */
    this.resupplyTimer = 0;
    /** The kinds of the batch's cars, in the order they leave. @type {string[]} */
    this.resupplyKinds = [];
    /** The station the batch left from. */
    this.resupplyStation = '';
    /** Whether a low point may start a resupply clock. */
    this.resupplyArmed = true;
    /** The kinds in the player's sight this pursuit (C7's `seen`). @type {Set<string>} */
    this.seenKinds = new Set();
    /** @type {any} the standing roadblock. */
    this.roadblock = null;
    /** @type {any} its spike strip. */
    this.spikes = null;
    this.blockTimer = 0;
    this.blockAge = 0;
    this.blockReached = false;
    this.dropSchedule = new DropSchedule();
    this.dropTurn = 0;
  }

  /** The pursuit is running (not ended, not just a report on screen). */
  get active() {
    const p = this.pursuit;
    return !!p && p.pstate !== 'busted' && p.pstate !== 'escaped';
  }

  /** The heat level, 0 to 5. */
  get level() {
    return this.heat.level;
  }

  /**
   * One frame of the police.
   * @param {number} dt @param {PoliceWorld} w
   * @returns {PoliceOrders}
   */
  update(dt, w) {
    const p = w.player;
    /** @type {PoliceOrders} */
    const out = {
      spawn: [], station: '', chase: 'patrol', search: null, heli: false, helis: 0, airDrop: false, airDropLoad: [],
      roadblock: null, spikes: null,
      clearRoadblock: false, release: false, money: 0, report: null, events: [], view: null,
      detect: { level: 0, watchers: [] }, keep: Infinity, recruit: true,
    };
    const mode = !this.active ? 'patrol' : /** @type {Pursuit} */ (this.pursuit).pstate === 'cooldown' ? 'search' : 'chase';
    const weather = w.weather ?? 0;
    let nearest = Infinity;
    let seen = false;
    let watcher = null;
    let nearMiss = false;
    let onScene = 0;
    for (const u of w.units) {
      if (u.quarry) continue;
      onScene++;
      // Shaving past a unit fast enough is as good as hitting it.
      // One that comes the other way in the next lane passes at 3.2 m and is nobody's fault.
      const meets = (p.vx ?? 0) * (u.vx ?? 0) + (p.vz ?? 0) * (u.vz ?? 0) < 0;
      if (u.d < (meets ? NEAR_MISS.oncoming : NEAR_MISS.range) && Math.hypot((p.vx ?? 0) - (u.vx ?? 0), (p.vz ?? 0) - (u.vz ?? 0)) > NEAR_MISS.speed) nearMiss = true;
      if (!unitSees(u, p, mode, weather)) continue;
      seen = true;
      out.detect.watchers.push(u.id);
      if (u.d < nearest) {
        nearest = u.d;
        watcher = u;
      }
    }
    if (this.active && w.heliSees) seen = true;

    // A finished pursuit only shows its card, then the police stand down.
    if (this.pursuit && !this.active) {
      this.reportAge += dt;
      const rv = this.pursuit.reportView();
      out.view = this.viewOf(rv, w);
      if (this.reportAge >= REPORT_TIME) {
        this.pursuit = null;
        out.view = null;
      }
      this.heat.update(dt, {});
      out.spawn = this.backup(dt, w, 0);
      return out;
    }

    const toll = w.toll != null && noticesTrap(w.toll);
    if (!this.active) {
      const watched = watcher && noticesSpeeding(p, watcher, w.limit ?? 100);
      const start = this.heat.update(dt, {
        speeding: !!watched, duel: !!(w.duel && seen), trap: toll, hitPolice: (w.hitPolice || 0) > 0,
        seen, provoke: nearMiss || !!w.provoke,
      });
      if (nearMiss && start) out.events.push({ type: 'provoked', why: 'nearMiss' });
      if (start) {
        const why = (w.hitPolice || 0) > 0
          ? (w.hitWhy || 'ram')
          : nearMiss
            ? 'nearMiss'
            : w.provoke
              ? (w.provokeWhy || '')
              : (this.heat.cause || (this.heat.value >= 1 ? 'known' : ''));
        const speed = why === 'speeding' ? Math.round(p.speed * 3.6) : undefined;
        this.begin(out, why, speed);
      } else out.detect.level = this.heat.attention;
    }

    if (this.active) {
      const pursuit = /** @type {Pursuit} */ (this.pursuit);
      const level = Math.max(1, this.heat.level);
      const helis = helisFor(level);
      const heli = helis > 0;
      pursuit.setHeat(level, heli);
      if (seen) pursuit.lastSeen(p.x, p.z);
      /** @type {string[]} */
      const infractions = [];
      if (toll) infractions.push('tollRun');
      if ((w.hitPolice || 0) > 0) infractions.push('ram');
      if (seen && watcher && noticesSpeeding(p, watcher, w.limit ?? 100)) infractions.push('speeding');
      if (Number.isFinite(w.bountyScale)) pursuit.bountyScale = w.bountyScale;
      for (const id of w.destroyed || []) {
        const kind = UNIT_BY_ID.get(id);
        const bounty = kind?.bounty ?? 5000;
        pursuit.disable(bounty);
        infractions.push('ram');
        out.events.push({ type: 'destroyed', kind: id, name: kind?.name ?? 'UNIT', bounty: Math.round(bounty * pursuit.bountyScale) });
      }
      const events = pursuit.update(dt, {
        speed: p.speed, seen, close: nearest < BUST_RANGE, units: onScene, heli,
        hiding: w.hiding, totaled: w.totaled, damage: w.hitPolice || 0, wrecked: (w.wrecked || 0) > 0, events: infractions,
        bountyScale: w.bountyScale,
        slack: w.slack,
      });
      const before = this.heat.level;
      this.heat.update(dt, { pursuit: true, infractions: events.filter((e) => e.type === 'infraction').length });
      if (this.heat.level > before) out.events.push({ type: 'heat', level: this.heat.level });
      for (const u of w.units) {
        if (u.quarry) continue;
        // A unit with no view angle cannot be said to be in the camera's view (the Drive passes one).
        if (!Number.isFinite(u.off)) continue;
        if (inSight(u.d, /** @type {number} */ (u.off), !!u.clear, SEEN_RANGE)) this.seenKinds.add(u.kind || 'police');
      }
      for (const h of w.heliSights || []) {
        if (!Number.isFinite(h.off)) continue;
        if (inSight(h.d, h.off, !h.covered, HELI_SEEN_RANGE)) this.seenKinds.add('heli');
      }
      // B5's resupply: a low point starts the clock's minute instead of adding cars at once. While
      // it runs one car is held on the player (the pool never counts the last one out) and no
      // patrol is pulled in; at 0:00 the sending station dispatches 25 % of the heat's pool.
      if (this.resupply > 0) {
        this.resupply = Math.max(0, this.resupply - dt);
        if (this.resupply <= 0) {
          // A chase that ended or slipped out of sight is not reinforced; re-arm for a later low point.
          if (pursuit.pstate === 'pursuit') this.dispatchResupply(w, out);
          else this.resupplyArmed = true;
        }
      } else if (this.resupplyArmed && this.resupplyLanding <= 0 && onScene <= 2 && this.assigned < 5 && pursuit.pstate === 'pursuit') {
        this.resupply = RESUPPLY_TIME;
        this.resupplyArmed = false;
        out.events.push({ type: 'resupply' });
      }
      this.stepResupply(dt, w, out);
      if (this.resupply > 0) {
        out.keep = 1;
        out.recruit = false;
      }
      // A heat level adds its bigger pool, but not while a station's batch is still landing: those
      // cars are already in the pool, and the next low point is judged before it grows.
      const newLevel = Math.max(1, Math.min(HEAT_MAX, Math.floor(this.heat.level)));
      if (newLevel > this.assignedHeat && this.resupplyLanding <= 0) {
        this.assigned += (ASSIGNED_BY_HEAT[newLevel] - ASSIGNED_BY_HEAT[this.assignedHeat]);
        this.assignedHeat = newLevel;
      }
      out.events.push(...events);
      for (const e of events) {
        if (e.type === 'escaped') {
          out.money += e.bounty;
          this.end(out);
        } else if (e.type === 'busted') {
          out.money -= Math.min(e.fine, Math.max(0, w.money ?? e.fine));
          this.heat.wipe();
          this.end(out);
        }
      }
      if (this.active) {
        out.chase = pursuit.pstate === 'cooldown' ? 'search' : 'chase';
        out.search = pursuit.pstate === 'cooldown' ? { ...pursuit.last } : null;
        out.heli = heli;
        out.helis = helis;
        this.stepRoadblock(dt, w, out);
        const dropChasing = pursuit.pstate === 'pursuit' && this.assigned > 0;
        const dropLevel = Math.max(1, this.heat.level);
        if (this.dropSchedule.update(dt, {
          heat: dropLevel,
          chasing: dropChasing,
          resupply: this.resupply > 0,
          rally: !!w.rally,
          busy: !!w.carrierBusy,
        }) && this.assigned > 0) {
          out.airDrop = true;
          out.airDropLoad = loadFor(dropLevel, this.dropTurn++, this.assigned);
        }
        const pv = pursuit.view();
        out.view = this.viewOf(pv, w);
      } else {
        const rv = /** @type {Pursuit} */ (this.pursuit).reportView();
        out.view = this.viewOf(rv, w);
      }
    }
    out.spawn.push(...this.backup(dt, w, this.active ? roster(Math.max(1, this.heat.level)).length : w.patrols ?? 2));
    return out;
  }

  /** @param {PoliceOrders} out @param {string} [why] @param {number} [speed] km/h for speeding */
  begin(out, why = '', speed = undefined) {
    this.heat.startPursuit();
    const level = Math.max(1, Math.min(HEAT_MAX, Math.floor(this.heat.level)));
    this.assigned = ASSIGNED_BY_HEAT[level] ?? 10;
    this.assignedHeat = level;
    this.pursuit = new Pursuit();
    this.pursuit.setHeat(this.heat.level, false);
    this.reportAge = 0;
    this.backupTimer = 0;
    this.opening = 2;
    this.blockTimer = BLOCK_EVERY / 2;
    this.resupply = 0;
    this.resupplyDue = 0;
    this.resupplyPending = 0;
    this.resupplyLanding = 0;
    this.resupplyTimer = 0;
    this.resupplyKinds = [];
    this.resupplyStation = '';
    this.resupplyArmed = true;
    this.seenKinds.clear();
    this.dropSchedule.reset();
    this.dropTurn = 0;
    const ev = /** @type {{ type: string, heat: number, why: string, speed?: number }} */ ({ type: 'start', heat: this.heat.level, why });
    if (speed !== undefined) ev.speed = speed;
    out.events.push(ev);
  }

  /**
   * The pursuit is over: the units go home, the roadblock comes down, the clock stops and the
   * pool keeps what it had. @param {PoliceOrders} out
   */
  end(out) {
    const pursuit = /** @type {Pursuit} */ (this.pursuit);
    out.report = pursuit.result();
    out.release = true;
    out.chase = 'patrol';
    out.heli = false;
    this.reportAge = 0;
    this.opening = 0;
    this.heat.calm = 0;
    this.resupply = 0;
    this.resupplyDue = 0;
    this.resupplyPending = 0;
    this.resupplyLanding = 0;
    this.resupplyTimer = 0;
    this.resupplyKinds = [];
    this.resupplyStation = '';
    this.resupplyArmed = true;
    this.seenKinds.clear();
    this.dropSchedule.reset();
    this.dropTurn = 0;
    if (this.roadblock) out.clearRoadblock = true;
    this.roadblock = null;
    this.spikes = null;
  }

  /**
   * The view the HUD reads: the pursuit's own, plus the pool, the resupply clock, the kinds the
   * player has had in sight and the helicopters' fuel warning (C7). On an emptied road the pursuit
   * has no view of its own, but the clock keeps running, so a zero-unit view is made for it.
   * @param {any} view @param {PoliceWorld} w
   */
  viewOf(view, w) {
    const p = this.pursuit;
    let base = view;
    if (!base) {
      if (!(this.resupply > 0 && p)) return null;
      base = {
        state: p.pstate, heat: this.heat.level, evade: p.evade, cooldown: p.cooldown, bust: p.bust,
        units: 0, heli: p.heli, bounty: Math.round(p.bounty), time: p.time, infractions: p.infractions,
        cost: Math.round(p.cost), disabled: p.disabled, involved: p.involved, hiding: p.hiding, hide: { strength: p.hide },
        chatter: null, report: null,
      };
    }
    return {
      ...base,
      assigned: this.assigned,
      resupply: this.resupply > 0 ? this.resupply : null,
      coming: this.batch(),
      seen: [...this.seenKinds],
      heliFuel: w.heliFuel ?? null,
    };
  }

  /**
   * Units currently counted toward the pursuit roster: within `ROSTER_RANGE`, not parked and not
   * going home.
   * @param {PoliceWorld} w
   */
  inChaseCount(w) {
    let n = 0;
    for (const u of w.units) {
      if (u.leave || u.parked || u.quarry) continue;
      if (u.d <= ROSTER_RANGE) n++;
    }
    return n;
  }

  /**
   * The roster for the heat minus the kinds already out, the last one left first, as backup has
   * always chosen them.
   * @param {PoliceWorld} w
   */
  rosterLeft(w) {
    const left = roster(Math.max(1, this.heat.level));
    for (const u of w.units) {
      if (u.quarry) continue;
      if (this.active && (u.leave || u.parked || u.d > ROSTER_RANGE)) continue;
      const i = left.indexOf(u.kind || 'police');
      if (i >= 0) left.splice(i, 1);
    }
    return left;
  }

  /** The kind of the next unit to send. @param {PoliceWorld} w */
  nextKind(w) {
    const left = this.rosterLeft(w);
    return left.length ? left[left.length - 1] : 'police';
  }

  /** The kinds of the next `n` units to send. @param {PoliceWorld} w @param {number} n */
  nextKinds(w, n) {
    const left = this.rosterLeft(w);
    const out = [];
    for (let i = 0; i < n; i++) out.push(left.length ? left.pop() : 'police');
    return out;
  }

  /** How many cars a station sends at the heat there is. */
  batch() {
    return Math.round(ASSIGNED_BY_HEAT[Math.max(1, Math.min(HEAT_MAX, Math.floor(this.heat.level)))] * 0.25);
  }

  /**
   * 0:00: the station the Drive names sends 25 % of the heat's pool, one car every `BACKUP_EVERY`
   * from its bays. The pool gains that many and the batch's arrivals gate the next clock.
   * @param {PoliceWorld} w @param {PoliceOrders} out
   */
  dispatchResupply(w, out) {
    const level = Math.max(1, Math.min(HEAT_MAX, Math.floor(this.heat.level)));
    const count = this.batch();
    const station = w.pickStation ? w.pickStation(w.player) : null;
    this.resupplyStation = station?.ref ?? '';
    this.resupplyDue = count;
    this.resupplyPending = count;
    this.resupplyLanding = count;
    this.resupplyTimer = 0;
    const left = this.rosterLeft(w);
    const spare = roster(level);
    this.resupplyKinds = [];
    for (let i = 0; i < count; i++) this.resupplyKinds.push(left.length ? left.pop() : spare[spare.length - 1]);
    this.assigned += count;
    out.events.push({ type: 'reinforcements', count, station: station?.name });
  }

  /**
   * The cars of a resupply batch leave the station one every `BACKUP_EVERY`: the first at 0:00,
   * the rest in the seconds that follow.
   * @param {number} dt @param {PoliceWorld} w @param {PoliceOrders} out
   */
  stepResupply(dt, w, out) {
    if (!this.active || this.resupplyPending <= 0) return;
    this.resupplyTimer -= dt;
    while (this.resupplyTimer <= 0 && this.resupplyPending > 0) {
      out.spawn.push(this.resupplyKinds.shift() ?? this.nextKind(w));
      this.resupplyPending--;
      this.resupplyTimer += BACKUP_EVERY;
    }
    if (this.resupplyStation) out.station = this.resupplyStation;
  }

  /**
   * Which units to send out now: what the roster for the heat wants (or the patrols when there
   * is no pursuit), minus what is already out, one at a time. Nothing is sent while the resupply
   * clock runs: the road stays empty until the station sends its batch.
   * @param {number} dt @param {PoliceWorld} w @param {number} want
   * @returns {string[]}
   */
  backup(dt, w, want) {
    this.backupTimer -= dt;
    if (this.resupply > 0) return [];
    const count = this.active ? this.inChaseCount(w) : w.units.filter((u) => !u.quarry).length;
    if (count >= want) return [];
    if (!this.active) {
      if (this.backupTimer > 0) return [];
      this.backupTimer = 0;
      return ['police'];
    }
    if (this.assigned <= 0) return [];
    if (this.pursuit.time > 15 && this.pursuit.pstate !== 'pursuit') return [];
    if (this.opening > 0) {
      const n = Math.min(this.opening, want - count, this.assigned);
      this.opening = 0;
      this.backupTimer = backupInterval(this.heat.level);
      return this.nextKinds(w, n);
    }
    if (this.backupTimer > 0) return [];
    this.backupTimer = this.pursuit.time < 15 ? backupInterval(this.heat.level) : 3;
    return [this.nextKind(w)];
  }

  /**
   * Returns a recycled far unit's slot back to the pool.
   */
  unitRecycled() {
    if (this.active) this.assigned++;
  }

  /**
   * Records that a dispatched unit spawned in the world, decrementing the assigned pool and, while
   * a resupply batch is coming, its landing count. The clock may start again only after the whole
   * batch has been on the scene.
   */
  unitSpawned() {
    if (this.active && this.assigned > 0) this.assigned--;
    if (this.resupplyLanding > 0) {
      this.resupplyLanding--;
      if (this.resupplyLanding <= 0) this.resupplyArmed = true;
    }
  }

  /**
   * Roadblocks at heat 4 and up: one at a time, out of the player's sight, on their route. Passing
   * one counts as dodged, and a strip passed untouched too.
   * @param {number} dt @param {PoliceWorld} w @param {PoliceOrders} out
   */
  stepRoadblock(dt, w, out) {
    const p = w.player;
    const pursuit = /** @type {Pursuit} */ (this.pursuit);
    this.blockTimer = Math.max(0, this.blockTimer - dt);
    if (this.roadblock) {
      const b = this.roadblock;
      this.blockAge += dt;
      const d = Math.hypot(p.x - b.x, p.z - b.z);
      const past = (p.x - b.x) * b.tx + (p.z - b.z) * b.tz > 0;
      if (d < BLOCK_AT) this.blockReached = true;
      if (this.spikes && !this.spikes.hit && hitSpikes(this.spikes, p)) {
        this.spikes.hit = true;
        out.events.push({ type: 'spiked', strip: this.spikes });
      }
      if (this.blockReached && past && d > BLOCK_PAST) {
        pursuit.roadblocks++;
        out.events.push({ type: 'roadblockDodged' });
        if (this.spikes && !this.spikes.hit) pursuit.spikes++;
        out.clearRoadblock = true;
      } else if (d > BLOCK_GONE || this.blockAge > BLOCK_LIFE) out.clearRoadblock = true;
      if (out.clearRoadblock) {
        this.roadblock = null;
        this.spikes = null;
        this.blockTimer = this.heat.level >= 7 ? BLOCK_EVERY * 0.5 : BLOCK_EVERY;
      }
      return;
    }
    if (pursuit.pstate === 'cooldown' || !w.planBlock) return;
    if (!shouldSetRoadblock(p, this.roadblock, this.heat.level, this.blockTimer)) return;
    const block = w.planBlock(this.heat.level);
    if (!block || tooNearBlock(block, p)) {
      this.blockTimer = 2;
      return;
    }
    this.roadblock = block;
    // Spike strips in half the roadblocks at heat 4, in all of them at 5.
    this.spikes = this.heat.level >= 5 || this.rand() < 0.5 ? planSpikes(block, this.heat.level) : null;
    this.blockAge = 0;
    this.blockReached = false;
    out.roadblock = block;
    out.spikes = this.spikes;
    out.events.push({ type: 'roadblock', spikes: !!this.spikes });
  }
}
