/**
 * Racers who hunt the player for the wanted value (0.82.0, Jc: "hunters pay"). Pure, no three.js: how many, when the next one comes, when one gives up,
 * who gets what. The Drive sends them (`TrafficSim.spawnHunter`) and pays.
 */

/**
 * `early` is how soon (s) after it came one that is lost to an accident is made good, `from` the wanted value for one, two and three at a time (yen), `every` the seconds between two of them then, `first` before the first after the
 * value rose over the line, `share` of the value a wrecked one drops as coins and `most` of it, `far` and `lost` how far away (m) and for how long (s)
 * one is before it gives up, `last` how long one tries at all, `claim` how near one has to be to the player's wreck, or how short ago it touched them.
 */
export const HUNT = { from: [20000, 100000, 250000], every: [75, 50, 32], first: 20, share: 0.25, most: 60000, far: 420, lost: 10, last: 110, claim: 45, touched: 6, early: 4 };

/** How many hunters a wanted value draws at a time. @param {number} wanted */
export const huntersFor = (wanted) => HUNT.from.filter((y) => wanted >= y).length;

/** What a wrecked hunter drops, in whole coins of 1,000 yen. @param {number} wanted */
export const bountyShare = (wanted) => Math.min(HUNT.most, Math.floor((wanted * HUNT.share) / 1000) * 1000);

/** @typedef {{ id: number, x: number, z: number, mode: string, touchedAt?: number, playerHitAt?: number }} Hunter */

export class Hunters {
  constructor() {
    /** `told` once the player knows of it. @type {{ agent: any, age: number, away: number, told?: boolean }[]} */
    this.list = [];
    this.timer = HUNT.first;
  }

  reset() {
    this.list.length = 0;
    this.timer = HUNT.first;
  }

  /** Whether another one is due now. @param {number} dt @param {number} wanted @param {boolean} busy a race, a duel or the like, when nobody comes */
  due(dt, wanted, busy) {
    const most = huntersFor(wanted);
    if (!most) {
      this.timer = HUNT.first;
      return false;
    }
    if (busy || this.list.length >= most) return false;
    this.timer -= dt;
    if (this.timer > 0) return false;
    this.timer = HUNT.every[most - 1];
    return true;
  }

  /** @param {any} agent */
  add(agent) {
    this.list.push({ agent, age: 0, away: 0 });
  }

  /** No room for one: again soon. */
  missed() {
    this.timer = 1;
  }

  /**
   * What became of them this step.
   * @param {number} dt @param {{ x: number, z: number }} player @param {any[]} agents @param {number} now the traffic's clock
   * @returns {{ wrecked: any[], gone: any[] }} those the player wrecked, and those who give up
   */
  step(dt, player, agents, now) {
    /** @type {{ wrecked: any[], gone: any[] }} */
    const out = { wrecked: [], gone: [] };
    this.list = this.list.filter((h) => {
      const a = h.agent;
      // One that a pillar or another car had at the start is replaced soon, or the player would wait a minute for nobody.
      if (!agents.includes(a)) {
        if (h.age < HUNT.early) this.missed();
        return false;
      }
      if (a.mode === 'wreck') {
        // One that the police or a pillar took out pays nobody.
        if (now - Math.max(a.touchedAt ?? -99, a.playerHitAt ?? -99) < HUNT.touched) out.wrecked.push(a);
        else if (h.age < HUNT.early) this.missed();
        return false;
      }
      h.age += dt;
      h.away = Math.hypot(a.x - player.x, a.z - player.z) > HUNT.far ? h.away + dt : 0;
      if (h.age < HUNT.last && h.away < HUNT.lost) return true;
      out.gone.push(a);
      return false;
    });
    return out;
  }

  /** Who takes the whole value when the player's car is a wreck: who touched it last or stands nearest. @param {{ x: number, z: number }} player @param {number} now */
  claimant(player, now) {
    let best = null;
    let bd = HUNT.claim;
    for (const { agent: a } of this.list) {
      if (a.mode === 'wreck') continue;
      const d = now - (a.touchedAt ?? -99) < HUNT.touched ? 0 : Math.hypot(a.x - player.x, a.z - player.z);
      if (d < bd) [best, bd] = [a, d];
    }
    return best;
  }
}
