/**
 * Gadget weapons for player pursuits and police countermeasures, after Need for Speed Rivals.
 * Pure rules: no three.js, no DOM, no clock; identical steps with identical `rand` match.
 */

import { clamp, lerp, wrapAngle } from '../core/mathx.js';

const DEG = Math.PI / 180;
const EPS = 1e-9;

/** Maximum charge bars the player can hold. */
export const MAX_BARS = 3;
/** Charge bars the player starts a drive with. */
export const START_BARS = 1;

/** Player weapon definitions and tuning numbers. */
export const WEAPONS = {
  emp: {
    id: /** @type {'emp'} */ ('emp'),
    name: 'EMP',
    cost: 1,
    range: 90,
    heliRange: 120,
    heliMinHeat: 3,
    coneDeg: 18,
    lockTime: 0.9,
    grace: 0.35,
    rest: 0,
    failRest: 0.6,
    stallTime: 3.5,
    steerScale: 0.5,
    damage: 30,
    heliBlindTime: 6,
  },
  shockwave: {
    id: /** @type {'shockwave'} */ ('shockwave'),
    name: 'SHOCKWAVE',
    cost: 1,
    radius: 22,
    pushNear: 14,
    pushFar: 4,
    massRef: 1500,
    massMin: 0.5,
    massMax: 1.4,
    spinMax: 2.5,
    damageNear: 45,
    damageFar: 10,
    civilianScale: 0.4,
    rest: 1.5,
  },
  mine: {
    id: /** @type {'mine'} */ ('mine'),
    name: 'STUN MINE',
    cost: 0.5,
    dropBehind: 4,
    armTime: 0.6,
    life: 25,
    maxCount: 4,
    triggerRadius: 2.6,
    splashRadius: 6,
    spin: 4,
    speedKeep: 0.35,
    damage: 35,
    splashDamage: 15,
    rest: 0.4,
  },
};

/** Police weapon definitions and heat gates. */
export const POLICE_WEAPONS = {
  startDelay: 10,
  hitPeace: 5,
  emp: {
    minHeat: 3,
    kind: 'police-fast',
    lockTime: 1.8,
    range: 60,
    coneDeg: 14,
    grace: 0.3,
    cooldown: 14,
    stallTime: 1.6,
    throttleScale: 0.4,
  },
  mine: {
    minHeat: 4,
    slot: 'front',
    cooldown: 9,
    maxCount: 2,
    dropBehind: 4,
    minAhead: 45,
    minAheadTime: 1.2,
    armTime: 0.6,
    life: 25,
    triggerRadius: 2.6,
    speedKeep: 0.5,
    spin: 0.6,
  },
  shockwave: {
    minHeat: 5,
    kind: 'police-heavy',
    slots: ['door', 'bumper'],
    cooldown: 16,
    chargeTime: 0.7,
    radius: 12,
    push: 6,
  },
};

const EMP_COS = Math.cos(WEAPONS.emp.coneDeg * DEG);
const POLICE_EMP_COS = Math.cos(POLICE_WEAPONS.emp.coneDeg * DEG);

/** @typedef {'emp' | 'shockwave' | 'mine'} WeaponId */
/** @typedef {'bumper' | 'door' | 'front' | 'row' | null} SwarmSlot */
/** @typedef {{ x: number, z: number, yaw: number, vx: number, vz: number, speed: number }} PlayerState */
/**
 * @typedef {{
 *   id: number | string,
 *   x: number,
 *   z: number,
 *   vx: number,
 *   vz: number,
 *   yaw: number,
 *   mass: number,
 *   unit: boolean,
 *   racer: boolean,
 *   kind: string,
 *   slot: SwarmSlot,
 *   clear: boolean,
 * }} CarEntry
 */
/** @typedef {{ id: number | string, x: number, z: number, clear: boolean }} HeliEntry */
/**
 * @typedef {{
 *   player: PlayerState,
 *   fire: [boolean, boolean],
 *   cars: CarEntry[],
 *   helis: HeliEntry[],
 *   heat: number,
 *   chase: string | boolean | null,
 *   chaseTime: number,
 *   rally: boolean,
 * }} ArsenalScene
 */
/**
 * @typedef {(
 *   | { type: 'stall', id: number | string, time: number }
 *   | { type: 'push', id: number | string, dvx: number, dvz: number, spin: number, damage: number }
 *   | { type: 'slow', id: number | string, keep: number, spin: number, damage: number }
 *   | { type: 'damage', id: number | string, damage: number }
 *   | { type: 'heliBlind', id: number | string, time: number }
 *   | { type: 'playerStall', time: number }
 *   | { type: 'playerPush', dvx: number, dvz: number }
 *   | { type: 'playerSlow', keep: number, spin: number }
 *   | { type: 'fx', kind: string, x: number, z: number, by: 'player' | 'police' }
 * )} ArsenalEffect
 */
/** @typedef {{ id: number | string, progress: number }} LockView */
/** @typedef {{ id: WeaponId, ready: boolean, rest: number, lock: LockView | null }} SlotView */
/** @typedef {{ kind: 'emp' | 'shockwave', progress: number, from: number | string }} ThreatView */
/** @typedef {{ x: number, z: number, armed: boolean, by: 'player' | 'police' }} MineView */
/**
 * @typedef {{
 *   bars: number,
 *   slots: [SlotView, SlotView],
 *   threat: ThreatView | null,
 *   mines: MineView[],
 *   stalled: boolean,
 * }} ArsenalView
 */
/** @typedef {{ id: number | string, kind: 'car' | 'heli', time: number, out: number }} PlayerLock */
/** @typedef {{ rest: number, lock: PlayerLock | null }} SlotState */
/** @typedef {{ x: number, z: number, age: number, armed: boolean, by: 'player' | 'police' }} MineState */
/** @typedef {{ id: number | string, time: number, out: number }} PoliceEmpState */
/** @typedef {{ id: number | string, time: number }} ShockChargeState */

/**
 * Returns the distance if `(tx, tz)` is within `maxRange` and inside the forward cone
 * of `(ox, oz, oyaw)` defined by `cosHalf`, otherwise -1.
 * @param {number} ox @param {number} oz @param {number} oyaw
 * @param {number} tx @param {number} tz @param {number} cosHalf @param {number} maxRange
 * @returns {number}
 */
function targetInCone(ox, oz, oyaw, tx, tz, cosHalf, maxRange) {
  const dx = tx - ox;
  const dz = tz - oz;
  const dist = Math.hypot(dx, dz);
  if (dist <= 1e-6 || dist > maxRange + EPS) return -1;
  const dot = dx * Math.sin(oyaw) + dz * Math.cos(oyaw);
  return dot >= dist * cosHalf - EPS ? dist : -1;
}

/**
 * Returns true if `(ux, uz)` lies inside the rear cone of `(px, pz, pyaw)`.
 * @param {number} px @param {number} pz @param {number} pyaw
 * @param {number} ux @param {number} uz @param {number} cosHalf
 * @returns {boolean}
 */
function inRearCone(px, pz, pyaw, ux, uz, cosHalf) {
  const dx = ux - px;
  const dz = uz - pz;
  const dist = Math.hypot(dx, dz);
  if (dist <= 1e-6) return false;
  const dot = -(dx * Math.sin(pyaw) + dz * Math.cos(pyaw));
  return dot >= dist * cosHalf - EPS;
}

/**
 * Returns true if an unmarked unit meets the police EMP lock geometry and clear line.
 * @param {CarEntry} car @param {PlayerState} player
 * @returns {number}
 */
function policeEmpDist(car, player) {
  if (!car.unit || car.kind !== POLICE_WEAPONS.emp.kind || !car.clear) return -1;
  const dist = targetInCone(car.x, car.z, car.yaw, player.x, player.z, POLICE_EMP_COS, POLICE_WEAPONS.emp.range);
  if (dist < 0) return -1;
  return inRearCone(player.x, player.z, player.yaw, car.x, car.z, POLICE_EMP_COS) ? dist : -1;
}

/**
 * Chooses the spin direction for a car hit by the player's shockwave.
 * @param {CarEntry} car @param {PlayerState} player
 * @returns {number}
 */
function shockwaveSpinSign(car, player) {
  const relYaw = wrapAngle(car.yaw - player.yaw);
  if (Math.abs(relYaw) > 1e-6) return relYaw > 0 ? 1 : -1;
  const dx = car.x - player.x;
  const dz = car.z - player.z;
  const lat = dx * Math.cos(player.yaw) - dz * Math.sin(player.yaw);
  return lat >= 0 ? 1 : -1;
}

/**
 * Stateful pure runner for player and police gadget weapons.
 */
export class Arsenal {
  /**
   * @param {{ slots?: [WeaponId, WeaponId], rand?: () => number }} [options]
   */
  constructor({ slots = ['emp', 'shockwave'], rand = Math.random } = {}) {
    /** @type {() => number} */
    this.rand = rand;
    /** @type {[WeaponId, WeaponId]} */
    this.slots = ['emp', 'shockwave'];
    /** @type {number} */
    this.bars = START_BARS;
    /** @type {[SlotState, SlotState]} */
    this._slotState = [
      { rest: 0, lock: null },
      { rest: 0, lock: null },
    ];
    /** @type {MineState[]} */
    this._playerMines = [];
    /** @type {MineState[]} */
    this._policeMines = [];
    /** @type {PoliceEmpState | null} */
    this._policeEmp = null;
    /** @type {number} */
    this._empCd = 0;
    /** @type {number} */
    this._mineCd = 0;
    /** @type {ShockChargeState | null} */
    this._shockCharge = null;
    /** @type {number} */
    this._shockCd = 0;
    /** @type {number} */
    this._peace = 0;
    /** @type {number} */
    this._playerStall = 0;
    this.setSlots(slots[0], slots[1]);
    this.reset();
  }

  /** Resets the arsenal for a new drive: 1 charge bar, no mines, nothing resting or active. */
  reset() {
    this.bars = START_BARS;
    this._slotState = [
      { rest: 0, lock: null },
      { rest: 0, lock: null },
    ];
    this._playerMines = [];
    this._policeMines = [];
    this._policeEmp = null;
    this._empCd = 0;
    this._mineCd = 0;
    this._shockCharge = null;
    this._shockCd = 0;
    this._peace = 0;
    this._playerStall = 0;
  }

  /**
   * Equips two distinct weapon ids into the two player slots and clears per-slot state.
   * @param {WeaponId} a
   * @param {WeaponId} b
   */
  setSlots(a, b) {
    if (!Object.prototype.hasOwnProperty.call(WEAPONS, a) || !Object.prototype.hasOwnProperty.call(WEAPONS, b)) {
      throw new Error(`unknown weapon slot: ${a}, ${b}`);
    }
    if (a === b) {
      throw new Error(`weapon slots must differ: ${a}`);
    }
    this.slots = [a, b];
    this._slotState = [
      { rest: 0, lock: null },
      { rest: 0, lock: null },
    ];
  }

  /**
   * Adds weapon charge from NitrousEarn, capped at MAX_BARS.
   * @param {number} charge
   * @returns {number}
   */
  earn(charge) {
    if (charge > 0) this.bars = Math.min(MAX_BARS, this.bars + charge);
    return this.bars;
  }

  /**
   * Advances all player and police weapons by `dt` seconds.
   * @param {number} dt
   * @param {ArsenalScene} scene
   * @returns {{ effects: ArsenalEffect[], view: ArsenalView }}
   */
  step(dt, scene) {
    const stepDt = Math.max(0, dt);
    const player = scene.player;
    const cars = scene.cars || [];
    const helis = scene.helis || [];
    const fire = scene.fire || [false, false];
    const heat = scene.heat ?? 0;
    const chaseTime = scene.chaseTime ?? 0;
    const rally = !!scene.rally;

    /** @type {ArsenalEffect[]} */
    const effects = [];

    this._playerStall = Math.max(0, this._playerStall - stepDt);
    this._peace = Math.max(0, this._peace - stepDt);
    this._empCd = Math.max(0, this._empCd - stepDt);
    this._mineCd = Math.max(0, this._mineCd - stepDt);
    this._shockCd = Math.max(0, this._shockCd - stepDt);
    this._slotState[0].rest = Math.max(0, this._slotState[0].rest - stepDt);
    this._slotState[1].rest = Math.max(0, this._slotState[1].rest - stepDt);

    const playerShockwave = this._stepPlayerSlots(stepDt, player, cars, helis, fire, heat, effects);

    if (playerShockwave && this._policeEmp) {
      this._policeEmp = null;
      this._empCd = POLICE_WEAPONS.emp.cooldown;
    }

    this._stepPlayerMines(stepDt, cars, effects);
    this._stepPolice(stepDt, player, cars, heat, scene.chase, chaseTime, rally, playerShockwave, effects);

    return { effects, view: this._buildView() };
  }

  /**
   * @param {number} stepDt @param {PlayerState} player @param {CarEntry[]} cars @param {HeliEntry[]} helis
   * @param {[boolean, boolean]} fire @param {number} heat @param {ArsenalEffect[]} effects
   * @returns {boolean}
   */
  _stepPlayerSlots(stepDt, player, cars, helis, fire, heat, effects) {
    let firedShockwave = false;
    const stalled = this._playerStall > EPS;

    for (let i = 0; i < 2; i++) {
      const id = this.slots[i];
      const w = WEAPONS[id];
      const st = this._slotState[i];

      if (stalled) {
        if (st.lock) {
          st.lock = null;
          st.rest = WEAPONS.emp.failRest;
        }
        continue;
      }

      if (!st.lock && fire[i] && st.rest <= EPS && this.bars + EPS >= w.cost) {
        if (id === 'emp') {
          const target = this._pickEmpTarget(player, cars, helis, heat);
          if (target) {
            st.lock = { id: target.id, kind: target.kind, time: 0, out: 0 };
          } else {
            st.rest = WEAPONS.emp.failRest;
          }
        } else if (id === 'shockwave') {
          this._fireShockwave(player, cars, effects);
          this.bars = Math.max(0, this.bars - WEAPONS.shockwave.cost);
          st.rest = WEAPONS.shockwave.rest;
          firedShockwave = true;
        } else if (id === 'mine') {
          this._dropPlayerMine(player, effects);
          this.bars = Math.max(0, this.bars - WEAPONS.mine.cost);
          st.rest = WEAPONS.mine.rest;
        }
      }

      if (st.lock) {
        this._advancePlayerLock(stepDt, st, player, cars, helis, heat, effects);
      }
    }

    return firedShockwave;
  }

  /**
   * @param {PlayerState} player @param {CarEntry[]} cars @param {HeliEntry[]} helis @param {number} heat
   * @returns {{ id: number | string, kind: 'car' | 'heli' } | null}
   */
  _pickEmpTarget(player, cars, helis, heat) {
    let bestDist = Infinity;
    /** @type {{ id: number | string, kind: 'car' | 'heli' } | null} */
    let best = null;

    for (const c of cars) {
      if (!c.unit || !c.clear) continue;
      const d = targetInCone(player.x, player.z, player.yaw, c.x, c.z, EMP_COS, WEAPONS.emp.range);
      if (d >= 0 && d < bestDist) {
        bestDist = d;
        best = { id: c.id, kind: 'car' };
      }
    }

    if (heat >= WEAPONS.emp.heliMinHeat) {
      for (const h of helis) {
        if (!h.clear) continue;
        const d = targetInCone(player.x, player.z, player.yaw, h.x, h.z, EMP_COS, WEAPONS.emp.heliRange);
        if (d >= 0 && d < bestDist) {
          bestDist = d;
          best = { id: h.id, kind: 'heli' };
        }
      }
    }

    return best;
  }

  /**
   * @param {number} stepDt @param {SlotState} st @param {PlayerState} player
   * @param {CarEntry[]} cars @param {HeliEntry[]} helis @param {number} heat @param {ArsenalEffect[]} effects
   */
  _advancePlayerLock(stepDt, st, player, cars, helis, heat, effects) {
    const lock = st.lock;
    if (!lock) return;

    if (lock.kind === 'car') {
      const target = cars.find((c) => c.id === lock.id && c.unit);
      if (!target) {
        st.lock = null;
        st.rest = WEAPONS.emp.failRest;
        return;
      }
      const inBounds = target.clear && targetInCone(player.x, player.z, player.yaw, target.x, target.z, EMP_COS, WEAPONS.emp.range) >= 0;
      lock.out = inBounds ? 0 : lock.out + stepDt;
      if (lock.out > WEAPONS.emp.grace + EPS) {
        st.lock = null;
        st.rest = WEAPONS.emp.failRest;
        return;
      }
      lock.time += stepDt;
      if (lock.time + EPS >= WEAPONS.emp.lockTime) {
        if (this.bars + EPS >= WEAPONS.emp.cost) {
          this.bars = Math.max(0, this.bars - WEAPONS.emp.cost);
          effects.push({ type: 'stall', id: target.id, time: WEAPONS.emp.stallTime });
          effects.push({ type: 'damage', id: target.id, damage: WEAPONS.emp.damage });
          effects.push({ type: 'fx', kind: 'emp', x: target.x, z: target.z, by: 'player' });
          st.rest = WEAPONS.emp.rest;
        } else {
          st.rest = WEAPONS.emp.failRest;
        }
        st.lock = null;
      }
      return;
    }

    const heli = heat >= WEAPONS.emp.heliMinHeat ? helis.find((h) => h.id === lock.id) : undefined;
    if (!heli) {
      st.lock = null;
      st.rest = WEAPONS.emp.failRest;
      return;
    }
    const inBounds = heli.clear && targetInCone(player.x, player.z, player.yaw, heli.x, heli.z, EMP_COS, WEAPONS.emp.heliRange) >= 0;
    lock.out = inBounds ? 0 : lock.out + stepDt;
    if (lock.out > WEAPONS.emp.grace + EPS) {
      st.lock = null;
      st.rest = WEAPONS.emp.failRest;
      return;
    }
    lock.time += stepDt;
    if (lock.time + EPS >= WEAPONS.emp.lockTime) {
      if (this.bars + EPS >= WEAPONS.emp.cost) {
        this.bars = Math.max(0, this.bars - WEAPONS.emp.cost);
        effects.push({ type: 'heliBlind', id: heli.id, time: WEAPONS.emp.heliBlindTime });
        effects.push({ type: 'fx', kind: 'emp', x: heli.x, z: heli.z, by: 'player' });
        st.rest = WEAPONS.emp.rest;
      } else {
        st.rest = WEAPONS.emp.failRest;
      }
      st.lock = null;
    }
  }

  /**
   * @param {PlayerState} player @param {CarEntry[]} cars @param {ArsenalEffect[]} effects
   */
  _fireShockwave(player, cars, effects) {
    const sw = WEAPONS.shockwave;
    effects.push({ type: 'fx', kind: 'shockwave', x: player.x, z: player.z, by: 'player' });

    for (const c of cars) {
      const dx = c.x - player.x;
      const dz = c.z - player.z;
      const dist = Math.hypot(dx, dz);
      if (dist > sw.radius + EPS) continue;

      const t = clamp(dist / sw.radius, 0, 1);
      const mass = c.mass > 0 ? c.mass : sw.massRef;
      const massScale = clamp(sw.massRef / mass, sw.massMin, sw.massMax);
      const isCivilian = !c.unit && !c.racer;
      const scale = isCivilian ? sw.civilianScale : 1;
      const pushMag = lerp(sw.pushNear, sw.pushFar, t) * massScale * scale;
      const ux = dist > 1e-6 ? dx / dist : Math.sin(player.yaw);
      const uz = dist > 1e-6 ? dz / dist : Math.cos(player.yaw);
      const spin = shockwaveSpinSign(c, player) * sw.spinMax * (1 - t) * scale;
      const damage = isCivilian ? 0 : lerp(sw.damageNear, sw.damageFar, t);

      effects.push({
        type: 'push',
        id: c.id,
        dvx: ux * pushMag,
        dvz: uz * pushMag,
        spin,
        damage,
      });
    }
  }

  /**
   * @param {PlayerState} player @param {ArsenalEffect[]} effects
   */
  _dropPlayerMine(player, effects) {
    const cfg = WEAPONS.mine;
    if (this._playerMines.length >= cfg.maxCount) {
      this._playerMines.shift();
    }
    const x = player.x - Math.sin(player.yaw) * cfg.dropBehind;
    const z = player.z - Math.cos(player.yaw) * cfg.dropBehind;
    this._playerMines.push({ x, z, age: 0, armed: false, by: 'player' });
    effects.push({ type: 'fx', kind: 'mineDrop', x, z, by: 'player' });
  }

  /**
   * @param {number} stepDt @param {CarEntry[]} cars @param {ArsenalEffect[]} effects
   */
  _stepPlayerMines(stepDt, cars, effects) {
    const cfg = WEAPONS.mine;
    /** @type {MineState[]} */
    const kept = [];

    for (const m of this._playerMines) {
      m.age += stepDt;
      m.armed = m.age + EPS >= cfg.armTime;
      if (m.age + EPS >= cfg.life) continue;

      if (m.armed) {
        let bestDist = Infinity;
        /** @type {CarEntry | null} */
        let hit = null;
        for (const c of cars) {
          if (!c.unit && !c.racer) continue;
          const d = Math.hypot(c.x - m.x, c.z - m.z);
          if (d <= cfg.triggerRadius + EPS && d < bestDist) {
            bestDist = d;
            hit = c;
          }
        }
        if (hit) {
          effects.push({
            type: 'slow',
            id: hit.id,
            keep: cfg.speedKeep,
            spin: cfg.spin,
            damage: cfg.damage,
          });
          for (const c of cars) {
            if (c.id === hit.id || (!c.unit && !c.racer)) continue;
            if (Math.hypot(c.x - m.x, c.z - m.z) <= cfg.splashRadius + EPS) {
              effects.push({ type: 'damage', id: c.id, damage: cfg.splashDamage });
            }
          }
          effects.push({ type: 'fx', kind: 'mine', x: m.x, z: m.z, by: 'player' });
          continue;
        }
      }

      kept.push(m);
    }

    this._playerMines = kept;
  }

  /**
   * @param {number} stepDt @param {PlayerState} player @param {CarEntry[]} cars
   * @param {number} heat @param {string | boolean | null} chase @param {number} chaseTime
   * @param {boolean} rally @param {boolean} playerShockwave @param {ArsenalEffect[]} effects
   */
  _stepPolice(stepDt, player, cars, heat, chase, chaseTime, rally, playerShockwave, effects) {
    const isCooldown = chase === 'cooldown';
    const chaseActive = isCooldown || chase === 'pursuit' || chase === 'evading' || chase === 'chase' || chase === true;
    if (!chaseActive) {
      this._policeEmp = null;
      this._shockCharge = null;
      this._policeMines = [];
      return;
    }

    if (isCooldown || rally) {
      this._policeEmp = null;
      this._shockCharge = null;
      this._agePoliceMinesOnly(stepDt);
      return;
    }

    this._stepPoliceMines(stepDt, player, effects);
    this._stepPoliceEmp(stepDt, player, cars, effects);
    this._stepPoliceShockwave(stepDt, player, cars, effects);

    const canStart = chaseTime + EPS >= POLICE_WEAPONS.startDelay && this._peace <= EPS;
    if (!canStart) return;

    if (heat >= POLICE_WEAPONS.emp.minHeat && !this._policeEmp && this._empCd <= EPS && !playerShockwave) {
      let bestDist = Infinity;
      /** @type {CarEntry | null} */
      let best = null;
      for (const c of cars) {
        const d = policeEmpDist(c, player);
        if (d >= 0 && d < bestDist) {
          bestDist = d;
          best = c;
        }
      }
      if (best) {
        this._policeEmp = { id: best.id, time: 0, out: 0 };
        this._stepPoliceEmp(stepDt, player, cars, effects);
      }
    }

    if (
      heat >= POLICE_WEAPONS.mine.minHeat &&
      this._policeMines.length < POLICE_WEAPONS.mine.maxCount &&
      this._mineCd <= EPS &&
      this._peace <= EPS
    ) {
      const cfg = POLICE_WEAPONS.mine;
      const minAhead = Math.max(cfg.minAhead, Math.max(0, player.speed) * cfg.minAheadTime);
      const fwdX = Math.sin(player.yaw);
      const fwdZ = Math.cos(player.yaw);
      let bestDist = Infinity;
      /** @type {{ x: number, z: number } | null} */
      let bestSpot = null;
      for (const c of cars) {
        if (!c.unit || c.slot !== cfg.slot) continue;
        const mx = c.x - Math.sin(c.yaw) * cfg.dropBehind;
        const mz = c.z - Math.cos(c.yaw) * cfg.dropBehind;
        const ahead = (mx - player.x) * fwdX + (mz - player.z) * fwdZ;
        if (ahead + EPS < minAhead) continue;
        const d = Math.hypot(mx - player.x, mz - player.z);
        if (d < bestDist) {
          bestDist = d;
          bestSpot = { x: mx, z: mz };
        }
      }
      if (bestSpot) {
        const armed = stepDt + EPS >= cfg.armTime;
        this._policeMines.push({ x: bestSpot.x, z: bestSpot.z, age: stepDt, armed, by: 'police' });
        this._mineCd = cfg.cooldown;
        effects.push({ type: 'fx', kind: 'mineDrop', x: bestSpot.x, z: bestSpot.z, by: 'police' });
      }
    }

    if (heat >= POLICE_WEAPONS.shockwave.minHeat && !this._shockCharge && this._shockCd <= EPS && this._peace <= EPS) {
      const cfg = POLICE_WEAPONS.shockwave;
      let bestDist = Infinity;
      /** @type {CarEntry | null} */
      let best = null;
      for (const c of cars) {
        if (!c.unit || c.kind !== cfg.kind) continue;
        if (c.slot !== cfg.slots[0] && c.slot !== cfg.slots[1]) continue;
        const d = Math.hypot(c.x - player.x, c.z - player.z);
        if (d <= cfg.radius + EPS && d < bestDist) {
          bestDist = d;
          best = c;
        }
      }
      if (best) {
        this._shockCharge = { id: best.id, time: 0 };
        effects.push({ type: 'fx', kind: 'shockwaveCharge', x: best.x, z: best.z, by: 'police' });
        this._stepPoliceShockwave(stepDt, player, cars, effects);
      }
    }
  }

  /** @param {number} stepDt */
  _agePoliceMinesOnly(stepDt) {
    const cfg = POLICE_WEAPONS.mine;
    /** @type {MineState[]} */
    const kept = [];
    for (const m of this._policeMines) {
      m.age += stepDt;
      m.armed = m.age + EPS >= cfg.armTime;
      if (m.age + EPS < cfg.life) kept.push(m);
    }
    this._policeMines = kept;
  }

  /**
   * @param {number} stepDt @param {PlayerState} player @param {ArsenalEffect[]} effects
   */
  _stepPoliceMines(stepDt, player, effects) {
    const cfg = POLICE_WEAPONS.mine;
    /** @type {MineState[]} */
    const kept = [];

    for (const m of this._policeMines) {
      m.age += stepDt;
      m.armed = m.age + EPS >= cfg.armTime;
      if (m.age + EPS >= cfg.life) continue;

      if (m.armed && Math.hypot(player.x - m.x, player.z - m.z) <= cfg.triggerRadius + EPS) {
        effects.push({ type: 'playerSlow', keep: cfg.speedKeep, spin: cfg.spin });
        effects.push({ type: 'fx', kind: 'mine', x: m.x, z: m.z, by: 'police' });
        this._peace = POLICE_WEAPONS.hitPeace;
        continue;
      }

      kept.push(m);
    }

    this._policeMines = kept;
  }

  /**
   * @param {number} stepDt @param {PlayerState} player @param {CarEntry[]} cars @param {ArsenalEffect[]} effects
   */
  _stepPoliceEmp(stepDt, player, cars, effects) {
    const lock = this._policeEmp;
    if (!lock) return;

    const unit = cars.find((c) => c.id === lock.id && c.unit && c.kind === POLICE_WEAPONS.emp.kind);
    if (!unit) {
      this._policeEmp = null;
      this._empCd = POLICE_WEAPONS.emp.cooldown;
      return;
    }

    const valid = policeEmpDist(unit, player) >= 0;
    lock.out = valid ? 0 : lock.out + stepDt;
    if (lock.out > POLICE_WEAPONS.emp.grace + EPS) {
      this._policeEmp = null;
      this._empCd = POLICE_WEAPONS.emp.cooldown;
      return;
    }

    lock.time += stepDt;
    if (lock.time + EPS >= POLICE_WEAPONS.emp.lockTime) {
      effects.push({ type: 'playerStall', time: POLICE_WEAPONS.emp.stallTime });
      effects.push({ type: 'fx', kind: 'emp', x: player.x, z: player.z, by: 'police' });
      this._playerStall = Math.max(this._playerStall, POLICE_WEAPONS.emp.stallTime);
      for (const st of this._slotState) {
        if (st.lock) {
          st.lock = null;
          st.rest = WEAPONS.emp.failRest;
        }
      }
      this._peace = POLICE_WEAPONS.hitPeace;
      this._empCd = POLICE_WEAPONS.emp.cooldown;
      this._policeEmp = null;
    }
  }

  /**
   * @param {number} stepDt @param {PlayerState} player @param {CarEntry[]} cars @param {ArsenalEffect[]} effects
   */
  _stepPoliceShockwave(stepDt, player, cars, effects) {
    const charge = this._shockCharge;
    if (!charge) return;

    const cfg = POLICE_WEAPONS.shockwave;
    const rhino = cars.find((c) => c.id === charge.id && c.unit && c.kind === cfg.kind);
    if (!rhino) {
      this._shockCharge = null;
      this._shockCd = cfg.cooldown;
      return;
    }

    charge.time += stepDt;
    if (charge.time + EPS >= cfg.chargeTime) {
      effects.push({ type: 'fx', kind: 'shockwave', x: rhino.x, z: rhino.z, by: 'police' });
      const dx = player.x - rhino.x;
      const dz = player.z - rhino.z;
      const dist = Math.hypot(dx, dz);
      if (dist <= cfg.radius + EPS) {
        const ux = dist > 1e-6 ? dx / dist : Math.sin(rhino.yaw);
        const uz = dist > 1e-6 ? dz / dist : Math.cos(rhino.yaw);
        effects.push({ type: 'playerPush', dvx: ux * cfg.push, dvz: uz * cfg.push });
        this._peace = POLICE_WEAPONS.hitPeace;
      }
      this._shockCd = cfg.cooldown;
      this._shockCharge = null;
    }
  }

  /** @returns {ArsenalView} */
  _buildView() {
    /** @type {[SlotView, SlotView]} */
    const slots = [this._slotView(0), this._slotView(1)];

    /** @type {ThreatView | null} */
    let empThreat = null;
    if (this._policeEmp) {
      empThreat = {
        kind: 'emp',
        progress: clamp(this._policeEmp.time / POLICE_WEAPONS.emp.lockTime, 0, 1),
        from: this._policeEmp.id,
      };
    }

    /** @type {ThreatView | null} */
    let shockThreat = null;
    if (this._shockCharge) {
      shockThreat = {
        kind: 'shockwave',
        progress: clamp(this._shockCharge.time / POLICE_WEAPONS.shockwave.chargeTime, 0, 1),
        from: this._shockCharge.id,
      };
    }

    /** @type {ThreatView | null} */
    let threat = empThreat || shockThreat;
    if (empThreat && shockThreat) {
      threat = shockThreat.progress >= empThreat.progress ? shockThreat : empThreat;
    }

    /** @type {MineView[]} */
    const mines = [];
    for (const m of this._playerMines) mines.push({ x: m.x, z: m.z, armed: m.armed, by: m.by });
    for (const m of this._policeMines) mines.push({ x: m.x, z: m.z, armed: m.armed, by: m.by });

    return {
      bars: this.bars,
      slots,
      threat,
      mines,
      stalled: this._playerStall > EPS,
    };
  }

  /**
   * @param {number} index
   * @returns {SlotView}
   */
  _slotView(index) {
    const id = this.slots[index];
    const w = WEAPONS[id];
    const st = this._slotState[index];
    const lock = st.lock
      ? { id: st.lock.id, progress: clamp(st.lock.time / WEAPONS.emp.lockTime, 0, 1) }
      : null;
    const ready = this._playerStall <= EPS && st.rest <= EPS && this.bars + EPS >= w.cost && !st.lock;
    return { id, ready, rest: st.rest, lock };
  }
}
