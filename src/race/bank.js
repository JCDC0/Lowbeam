/**
 * The wanted value (0.82.0, Jc; until then the bounty at risk, which a hideout turned into money). What a pursuit earns is no money but a price on the
 * player's head: an escape adds its bounty, more for each escape in a row, racers come for it (`hunters.js`), and who lies low in a hideout, is busted
 * or is wrecked by a hunter is rid of it. Pure, no three.js.
 */

/** What an escape's bounty is multiplied by, by how many escapes have gone unbanked before it. */
export const STREAK = Object.freeze([1, 1.5, 2, 2.5, 3]);

export class BountyBank {
  /** @param {any} [saved] what `save()` returned, from storage */
  constructor(saved) {
    const ok = saved && Number.isFinite(saved.carried) && saved.carried > 0 && Number.isInteger(saved.escapes) && saved.escapes > 0;
    /** The wanted value, yen. */
    this.carried = ok ? Math.round(saved.carried) : 0;
    /** Escapes since it was last wiped. */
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

  /** Pays `yen` of it out for a hunter the player wrecked. @param {number} yen */
  pay(yen) {
    this.carried = Math.max(0, this.carried - yen);
  }

  /** Wipes it and returns what it was. */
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
