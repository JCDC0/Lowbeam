/**
 * The shutters of the hideouts (Jc): down as long as the police are on the player, up when they only search or have
 * no pursuit. Pure: where they hang, how they move, and the box of each, which goes up with it. `doors-view.js` draws them.
 */

import { floorOf, lotFrame, toWorld } from './lots.js';

/** The doorways of each model, in its own coordinates: the middles, the wall they are in, the width and the lintel's height (m). */
const WAYS = /** @type {Record<string, { at: number[], z: number, w: number, h: number }>} */ ({
  hideout: { at: [-12.5, 5.5], z: 7, w: 7, h: 4.7 },
  hideout_barn: { at: [-12.5, 5.5], z: 7, w: 7, h: 4.7 },
});

export const DOORS = {
  /** Seconds to come down and to go up. */
  down: 1.1,
  up: 1.4,
  /** A player on a hideout's yard, or this far off it, keeps it open: nobody is locked in, and nothing comes down on a car (m). The road beside it does not count. */
  keep: 0.3,
  /** Lower than this it stops a car (`BELOW` in collision.js, m). */
  solid: 1.2,
};

/** @typedef {{ x: number, y: number, z: number, yaw: number, w: number, h: number, open: number, lot: import('./lots.js').LotPad, box: import('./scatter.js').Box }} Door */

export class HideoutDoors {
  /** @param {import('./lots.js').LotPad[]} lots */
  constructor(lots) {
    /** @type {Door[]} */
    this.list = [];
    for (const lot of lots) {
      const way = WAYS[lot.lot?.model];
      if (!way) continue;
      const f = lotFrame(lot);
      for (const at of way.at) {
        const [x, z] = toWorld(f, at, way.z);
        const y = floorOf(f, at);
        this.list.push({ x, y, z, yaw: f.yaw, w: way.w, h: way.h, open: 1, lot, box: { x, z, hx: way.w / 2, hz: 0.12, yaw: f.yaw, y0: y + way.h, y1: y + way.h * 2 } });
      }
    }
  }

  /** @param {number} dt @param {boolean} shut whether the police are on the player @param {{ x: number, z: number }} player */
  step(dt, shut, player) {
    for (const d of this.list) {
      const { lot } = d;
      const [dx, dz] = [player.x - lot.cx, player.z - lot.cz];
      const near = Math.abs(dx * lot.ux + dz * lot.uz) < lot.hw + DOORS.keep && Math.abs(dx * lot.vx + dz * lot.vz) < lot.hd + DOORS.keep;
      // One that is already down stays down in front of whoever drives up to it; one still on its way goes up again and lets them through.
      const close = shut && (!near || d.open * d.h < DOORS.solid);
      d.open = Math.min(1, Math.max(0, d.open + (close ? -dt / DOORS.down : dt / DOORS.up)));
      d.box.y0 = d.y + d.open * d.h;
      d.box.y1 = d.box.y0 + d.h;
    }
  }

  /** Whether the nearest hideout within `reach` m of the player is shut. @param {{ x: number, z: number }} player @param {number} reach */
  shutNear(player, reach) {
    return this.list.some((d) => d.open < 0.5 && Math.hypot(player.x - d.x, player.z - d.z) < reach);
  }
}
