/**
 * Nitrous earned on the road from speed, oncoming driving, drafting, police hits and takedowns.
 * Pure, no three.js, no DOM, no clock and no randomness.
 */

/** @typedef {'speed' | 'oncoming' | 'draft' | 'hit' | 'takedown' | 'air'} EarnKind */
/** @typedef {{ kind: EarnKind, amount: number }} EarnReason */
/** @typedef {{ gap: number, offset: number, speed: number }} DraftTarget */
/**
 * @typedef {{
 *   fill: number,
 *   burning: boolean,
 *   speed: number,
 *   oncoming: boolean,
 *   nearMisses: number,
 *   draft: DraftTarget | null,
 *   hits: number[],
 *   takedowns: number,
 *   air?: boolean,
 *   upright?: boolean,
 * }} Scene
 */
/** @typedef {{ amount: number, charge: number, reasons: EarnReason[] }} EarnResult */

export const EARN = {
  speedLow: 180 / 3.6,
  speedHigh: 250 / 3.6,
  speedLowRate: 0.02,
  speedHighRate: 0.04,
  oncomingMinSpeed: 80 / 3.6,
  oncomingRate: 0.05,
  nearMissAmount: 0.08,
  draftGap: 15,
  draftOffset: 1.5,
  draftLeadMinSpeed: 5,
  draftMinSpeed: 100 / 3.6,
  draftDelay: 1,
  draftRate: 0.04,
  hitBase: 0.04,
  hitPerMps: 0.01,
  hitRefSpeed: 8,
  hitCap: 0.15,
  takedownAmount: 0.3,
  airMinTime: 0.6,
  airPerHalfSec: 0.06,
  airCap: 0.2,
};

export class NitrousEarn {
  constructor() {
    /** @type {number} */
    this._draftTime = 0;
    /** @type {number} */
    this._airTime = 0;
  }

  /** Forgets the draft and air timers. */
  reset() {
    this._draftTime = 0;
    this._airTime = 0;
  }

  /**
   * Advances the draft and air timers and returns the nitrous earned this step.
   * `charge` is the sum earned before the bottle cap; `amount` and `reasons` are capped to the room left.
   * @param {number} dt seconds
   * @param {Scene} scene
   * @returns {EarnResult}
   */
  step(dt, scene) {
    const stepDt = Math.max(0, dt);
    const d = scene.draft;
    const drafting =
      d !== null &&
      d.gap <= EARN.draftGap &&
      Math.abs(d.offset) < EARN.draftOffset &&
      d.speed > EARN.draftLeadMinSpeed &&
      scene.speed > EARN.draftMinSpeed;
    const timerBefore = this._draftTime;
    const timerAfter = drafting ? timerBefore + stepDt : 0;
    this._draftTime = timerAfter;

    let landedAir = 0;
    if (scene.air) {
      this._airTime += stepDt;
    } else if (this._airTime > 0) {
      landedAir = this._airTime;
      this._airTime = 0;
    }

    if (scene.burning) {
      return { amount: 0, charge: 0, reasons: [] };
    }

    /** @type {EarnReason[]} */
    const reasons = [];

    const speedAmount =
      scene.speed >= EARN.speedHigh
        ? EARN.speedHighRate * stepDt
        : scene.speed > EARN.speedLow
          ? EARN.speedLowRate * stepDt
          : 0;
    if (speedAmount > 0) reasons.push({ kind: 'speed', amount: speedAmount });

    const oncomingLane =
      scene.oncoming && scene.speed > EARN.oncomingMinSpeed ? EARN.oncomingRate * stepDt : 0;
    const nearMiss = scene.nearMisses > 0 ? scene.nearMisses * EARN.nearMissAmount : 0;
    const oncomingAmount = oncomingLane + nearMiss;
    if (oncomingAmount > 0) reasons.push({ kind: 'oncoming', amount: oncomingAmount });

    const paidDraft = drafting ? Math.max(0, timerAfter - Math.max(timerBefore, EARN.draftDelay)) : 0;
    const draftAmount = paidDraft * EARN.draftRate;
    if (draftAmount > 0) reasons.push({ kind: 'draft', amount: draftAmount });

    let hitAmount = 0;
    for (const h of scene.hits) {
      hitAmount += Math.min(EARN.hitCap, EARN.hitBase + EARN.hitPerMps * Math.max(0, h - EARN.hitRefSpeed));
    }
    if (hitAmount > 0) reasons.push({ kind: 'hit', amount: hitAmount });

    const takedownAmount = scene.takedowns > 0 ? scene.takedowns * EARN.takedownAmount : 0;
    if (takedownAmount > 0) reasons.push({ kind: 'takedown', amount: takedownAmount });

    const airAmount =
      landedAir >= EARN.airMinTime && scene.upright !== false
        ? Math.min(EARN.airCap, (landedAir / 0.5) * EARN.airPerHalfSec)
        : 0;
    if (airAmount > 0) reasons.push({ kind: 'air', amount: airAmount });

    let charge = 0;
    for (const r of reasons) charge += r.amount;

    const room = Math.max(0, 1 - scene.fill);
    if (room === 0) {
      return { amount: 0, charge, reasons: [] };
    }
    if (charge > room) {
      const scale = room / charge;
      /** @type {EarnReason[]} */
      const scaled = [];
      let amount = 0;
      for (const r of reasons) {
        const a = r.amount * scale;
        if (a > 0) {
          scaled.push({ kind: r.kind, amount: a });
          amount += a;
        }
      }
      return { amount, charge, reasons: scaled };
    }
    return { amount: charge, charge, reasons };
  }
}
