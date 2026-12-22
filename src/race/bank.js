/**
 * The bounty at risk, in the line of Need for Speed Rivals. An escape does not pay: its bounty is
 * carried, each escape in a row without banking pays more, a bust loses it all, and stopping at a
 * hideout turns it into money. Pure, no three.js.
 */

/** What an escape's bounty is multiplied by, by how many escapes have gone unbanked before it. */
export const STREAK = Object.freeze([1, 1.5, 2, 2.5, 3]);

export class BountyBank {
  /** @param {any} [saved] what `save()` returned, from storage */
  constructor(saved) {
    const ok = saved && Number.isFinite(saved.carried) && saved.carried > 0 && Number.isInteger(saved.escapes) && saved.escapes > 0;
    /** Yen at risk. */
    this.carried = ok ? Math.round(saved.carried) : 0;
    /** Escapes since the last banking or bust. */
    this.escapes = ok ? saved.escapes : 0;
  }

  /** What the next escape's bounty is multiplied by. */
  get multiplier() {
    return STREAK[Math.min(this.escapes, STREAK.length - 1)];
  }

  /** An escape: carries its bounty times the multiplier. Returns the yen added. @param {number} bounty */
  escape(bounty) {
    const added = Math.round(Math.max(0, bounty) * this.multiplier);
    this.carried += added;
    this.escapes++;
    return added;
  }

  /** Empties the bank and returns what was in it: the caller pays it out at a hideout, or drops it on a bust. */
  take() {
    const yen = this.carried;
    this.carried = 0;
    this.escapes = 0;
    return yen;
  }

  save() {
    return { carried: this.carried, escapes: this.escapes };
  }
}
