/**
 * The pursuit: the police chase, the player loses them or gets caught, in the line of
 * Need for Speed: Most Wanted (2005). Pure, no three.js, no DOM, no audio. The caller feeds it
 * what it can see each step (is anyone looking, how many units, the player's speed) and plays
 * the events it returns, so the sirens, the radio and the HUD stay in their own layers.
 *
 * The states are the A13 `PursuitView` ones the HUD already draws: `pursuit` while they have
 * eyes on you, `evading` once you are out of sight and the evade bar is filling, `cooldown` once
 * they have lost you and are searching, then `busted` or `escaped`.
 */

import { RaceEvent } from './event.js';
import { clamp } from '../core/mathx.js';

/** How fast the evade bar empties while a unit still has eyes on you. */
const EVADE_DRAIN = 0.35;
/** Seconds the cooldown takes to fill in the open once they have lost you, and more at each heat; hiding divides it by its strength. */
const COOLDOWN_TIME = 14;
const COOLDOWN_HEAT = 3;
/** The strength of a hiding place whose caller only says that it is one, and the most a place helps the evade bar. */
const HIDE_FACTOR = 3;
const HIDE_EVADE = 3;
/** Below this speed, in m/s (about 10 km/h), a unit alongside can put the cuffs on. */
export const BUST_SPEED = 2.78;
/** Seconds the bust bar takes to fill when they are on top of you. */
const BUST_TIME = 5;
/** How fast the bust bar empties once you pull away. */
const BUST_DRAIN = 0.5;
/** Bounty per second at heat 1, and the extra per heat level. */
const BOUNTY_BASE = 12;
const BOUNTY_HEAT = 8;
/** What each infraction is worth, in yen. */
const INFRACTION_BOUNTY = {
  speeding: 800,
  reckless: 1200,
  hitAndRun: 2500,
  ram: 1500,
  resist: 3000,
  offroad: 600,
  property: 900,
  tollRun: 2000,
};
/** Bounty added for each unit you take out of the pursuit. */
const UNIT_BOUNTY = 1200;

/** The infractions the caller can report, in the order Most Wanted lists them. */
export const INFRACTIONS = Object.keys(INFRACTION_BOUNTY);

/** The flat fine of a bust, in yen: 10,000 per whole heat level (at least heat 1). @param {number} heat */
export const fineFor = (heat) => 10000 * Math.max(1, Math.floor(heat));

/**
 * @typedef {import('./event.js').RaceEventMsg} RaceEventOut
 * @typedef {{
 *   speed?: number, seen?: boolean, close?: boolean, units?: number, heli?: boolean, hiding?: boolean | number,
 *   wrecked?: boolean, totaled?: boolean, damage?: number, events?: string[], bountyScale?: number, slack?: number
 * }} PursuitWorld
 * `hiding` is how well the player is hidden, 1 for not at all. `totaled` ends the chase as a bust, `slack` is seconds a bust takes longer.
 * `close` says a unit is right beside the player (the director measures it); without it, being
 * seen counts as close, as the first tests of this module assume.
 */

/** Past this heat it takes no longer to lose them: who got there has enough on their hands. */
const LOSING = 6;

/** The pursuit, from the first pair of eyes to the fine or the payout. */
export class Pursuit extends RaceEvent {
  constructor() {
    super('pursuit', 'pursuit', ['you', 'police']);
    /** @type {'pursuit' | 'evading' | 'cooldown' | 'busted' | 'escaped'} */
    this.pstate = 'pursuit';
    this.heat = 0;
    /** 0..1: fills while out of sight toward escape, drains while they can see you. */
    this.evade = 0;
    /** 0..1: fills once evaded, toward ESCAPED. */
    this.cooldown = 0;
    /** 0..1: rises while they are on top of you and you are slow. */
    this.bust = 0;
    this.units = 0;
    this.heli = false;
    this.bounty = 0;
    this.bountyScale = 1;
    /** Yen of damage to police cars and property so far. */
    this.cost = 0;
    this.disabled = 0;
    this.involved = 0;
    /** Roadblocks and spike strips the player got past, counted by the director. */
    this.roadblocks = 0;
    this.spikes = 0;
    /** @type {string[]} */
    this.infractions = [];
    /** @type {Set<string>} */
    this.seenOnce = new Set();
    this.hiding = false;
    /** How many times faster they give up than in the open. */
    this.hide = 1;
    /** @type {any} */
    this.report = null;
    /** The last known position of the player, widened as the search goes on. */
    this.last = { x: 0, z: 0, r: 40 };
    /** @type {{ x: number, z: number } | null} */
    this._lastAt = null;
  }

  /** @param {number} heat 1 to 10 @param {boolean} [heli] */
  setHeat(heat, heli = false) {
    this.heat = clamp(heat, 0, 10);
    this.heli = heli;
  }

  /** Records where they last saw the player and how wide their search has grown. */
  lastSeen(x, z) {
    this._lastAt = { x, z };
    this.last.x = x;
    this.last.z = z;
  }

  /**
   * One step. `world.seen` says whether a unit or the helicopter currently has eyes on the
   * player; everything else is reported state. Returns the events the caller should play.
   * @param {number} dt @param {PursuitWorld} [world]
   * @returns {RaceEventOut[]}
   */
  update(dt, world = {}) {
    this.time += dt;
    if (this.pstate === 'busted' || this.pstate === 'escaped') return [];
    const seen = !!world.seen;
    const close = world.close ?? seen;
    const speed = world.speed ?? 0;
    this.units = world.units ?? this.units;
    this.heli = !!world.heli || this.heli;
    this.hide = Math.max(1, typeof world.hiding === 'number' ? world.hiding : world.hiding ? HIDE_FACTOR : 1);
    this.hiding = this.hide > 1;

    if (Number.isFinite(world.bountyScale)) this.bountyScale = world.bountyScale;
    const out = /** @type {RaceEventOut[]} */ [];
    if (world.damage) {
      this.cost += world.damage;
      this.bounty += world.damage * this.bountyScale;
    }
    if (world.wrecked) this.add('hitAndRun', out);

    // Bounty rises with time and how hard they are trying, the way Most Wanted counts it up.
    this.bounty += (BOUNTY_BASE + BOUNTY_HEAT * this.heat) * dt * this.bountyScale;

    // Each infraction only counts once per pursuit, and only the first time fires the event.
    for (const e of world.events || []) this.add(e, out);

    // The bust: a unit is on top of you and you have stopped.
    if (speed < BUST_SPEED && close) this.bust = clamp(this.bust + dt / (BUST_TIME + (world.slack ?? 0)), 0, 1);
    else this.bust = clamp(this.bust - BUST_DRAIN * dt, 0, 1);
    if (this.bust >= 1 || world.totaled) return this.end('busted', out);

    // Losing them: the evade bar fills while out of sight, drains while they watch.
    if (this.pstate === 'pursuit') {
      if (seen) {
        this.evade = clamp(this.evade - EVADE_DRAIN * dt, 0, 1);
      } else {
        this.pstate = 'evading';
        out.push({ type: 'evading' });
      }
    }
    if (this.pstate === 'evading') {
      if (seen) {
        // Back in sight: the bar drains and the pursuit is on again.
        this.evade = clamp(this.evade - EVADE_DRAIN * dt, 0, 1);
        if (this.evade <= 0) this.pstate = 'pursuit';
      } else {
        const rate = Math.min(HIDE_EVADE, this.hide) / (6 + 2 * Math.min(LOSING, this.heat));
        this.evade = clamp(this.evade + rate * dt, 0, 1);
        if (this.evade >= 1) {
          this.pstate = 'cooldown';
          this.cooldown = 0;
          out.push({ type: 'cooldown' });
        }
      }
    }
    // Cooldown: they search the last known position, widening, until it is full and they quit.
    if (this.pstate === 'cooldown') {
      if (seen) {
        this.pstate = 'pursuit';
        this.evade = 0;
        this.cooldown = 0;
      } else {
        const rate = this.hide / (COOLDOWN_TIME + COOLDOWN_HEAT * Math.min(LOSING, this.heat));
        this.cooldown = clamp(this.cooldown + rate * dt, 0, 1);
        this.last.r = 40 + this.cooldown * 160;
        if (this.cooldown >= 1) return this.end('escaped', out);
      }
    }

    // Resisting arrest: a long unbroken pursuit is its own infraction.
    if (this.pstate === 'pursuit' && this.time >= 30) this.add('resist', out);
    return out;
  }

  /** Records an infraction the first time it happens this pursuit. */
  /** @param {string} name @param {RaceEventOut[]} out */
  add(name, out) {
    if (!INFRACTION_BOUNTY[name] || this.seenOnce.has(name)) return;
    this.seenOnce.add(name);
    this.infractions.push(name);
    const bounty = Math.round(INFRACTION_BOUNTY[name] * this.bountyScale);
    this.bounty += bounty;
    out.push({ type: 'infraction', name, bounty });
  }

  /** A unit was taken out this pursuit, worth `bounty` yen. @param {number} [bounty] */
  disable(bounty = UNIT_BOUNTY) {
    this.disabled++;
    this.bounty += bounty * this.bountyScale;
    return this.bounty;
  }

  /** A unit joined the pursuit. */
  involve() {
    this.involved++;
  }

  /**
   * @param {'busted' | 'escaped'} how @param {RaceEventOut[]} out
   * @returns {RaceEventOut[]}
   */
  end(how, out) {
    this.pstate = how;
    this.state = how === 'busted' ? 'lost' : 'won';
    const fine = how === 'busted' ? fineFor(this.heat) : 0;
    this.report = {
      result: how,
      time: this.time,
      heat: this.heat,
      bounty: Math.round(this.bounty),
      fine,
      infractions: this.infractions,
      involved: this.involved,
      disabled: this.disabled,
      cost: Math.round(this.cost),
      roadblocks: this.roadblocks,
      spikes: this.spikes,
    };
    out.push({ type: how, bounty: this.report.bounty, fine, report: this.report });
    return out;
  }

  /** @returns {any} the report once the pursuit has ended, else null. */
  result() {
    return this.report;
  }

  /** The A13 `PursuitView`, exactly the fields the HUD and markers already read. */
  view() {
    if (this.pstate === 'busted' || this.pstate === 'escaped') return this.reportView();
    if (this.units === 0 && !this.heli) return null;
    return {
      state: this.pstate,
      heat: this.heat,
      evade: this.evade,
      cooldown: this.cooldown,
      bust: this.bust,
      units: this.units,
      heli: this.heli,
      bounty: Math.round(this.bounty),
      time: this.time,
      infractions: this.infractions,
      cost: Math.round(this.cost),
      disabled: this.disabled,
      involved: this.involved,
      hiding: this.hiding,
      hide: { strength: this.hide },
      chatter: null,
      report: null,
    };
  }

  /** The same view, but keeping the fields so the HUD can show the end card. */
  reportView() {
    const r = this.report || { result: this.pstate, time: this.time, heat: this.heat, bounty: 0, fine: 0, infractions: this.infractions, involved: this.involved, disabled: this.disabled, cost: this.cost, roadblocks: this.roadblocks, spikes: this.spikes };
    return {
      state: this.pstate,
      heat: this.heat,
      evade: 1,
      cooldown: this.pstate === 'escaped' ? 1 : this.cooldown,
      bust: this.pstate === 'busted' ? 1 : this.bust,
      units: this.units,
      heli: this.heli,
      bounty: r.bounty,
      time: r.time,
      infractions: r.infractions,
      cost: r.cost,
      disabled: r.disabled,
      involved: r.involved,
      hiding: this.hiding,
      hide: { strength: this.hide },
      chatter: null,
      report: r,
    };
  }
}