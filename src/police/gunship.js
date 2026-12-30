/**
 * The gunships of heat 6 and up (Jc, 0.94.0), and how twenty helicopters share one player. Pure, no three.js, no DOM.
 * A gunship flies the hunter's brain (hunter.js) with one load more, an EMP missile it locks on from behind; here are its missiles,
 * who may attack while the others wait in a ring, and what keeps their rotors apart.
 */

import { clamp, wrapAngle } from '../core/mathx.js';

/**
 * `aim` s on the player with a clear line before a missile leaves, within `reach` m; it flies `over` m/s faster than the player did, turns `turn` rad/s at most, burns
 * `fuel` s, and hits within `hit` m. Turns go to those within `far` m of the player, and round one who stands a turn is a missile or `orbitMines` mines. `apart` m between two helicopters on one `level`, and from `sees` m on the upper one climbs over the other. `attackers` by heat: how many may come in at once.
 */
export const GUNSHIP = {
  aim: 1.4, reach: 95, over: 34, least: 45, turn: 1.5, fuel: 4, hit: 3, stall: 2.6, trail: 0.05,
  far: 300, orbitMines: 2,
  loads: /** @type {('missile' | 'strip' | 'mines')[]} */ (['missile', 'mines', 'missile', 'strip']),
  apart: 15, level: 11, sees: 55, attackers: /** @type {Record<number, number>} */ ({ 6: 2, 7: 2, 8: 3, 9: 3, 10: 4 }),
};

/** What flies in each place, by the order they are sent. @type {('hunter' | 'spotter' | 'gunship')[]} */
export const HELI_ROLES = [
  'hunter', 'spotter', 'hunter', 'gunship', 'gunship', 'spotter', 'gunship', 'hunter', 'spotter', 'gunship', 'gunship', 'spotter', 'gunship', 'gunship', 'spotter',
  'gunship', 'hunter', 'spotter', 'gunship',
];

/** Where number `slot` waits for its turn: a ring round the player, near and far by turns, each at a height of its own (m over the ground). @param {number} slot */
export function ringSlot(slot) {
  const n = slot - 3;
  const a = n * 2.4 + 0.6;
  const r = 72 + (n % 3) * 26;
  return { behind: Math.cos(a) * r, side: Math.sin(a) * r, high: 34 + (n % 4) * 7 };
}

/**
 * Gives the turns to attack: whoever has flown one gives it to who has waited longest. Sets `turn` on each.
 * @param {any[]} helis those that are up @param {number} heat @param {number} time seconds @param {{ x: number, z: number }} player
 */
export function shareAttack(helis, heat, time, player) {
  const most = GUNSHIP.attackers[clamp(Math.floor(heat), 6, 10)];
  const armed = [];
  for (const h of helis) {
    if (!h.hunter) continue;
    // Who is on the way here or home only flies.
    if (h.state === 'chase' && Math.hypot(h.x - player.x, h.z - player.z) < GUNSHIP.far) armed.push(h);
    else [h.turn, h.place] = [false, null];
  }
  if (armed.length <= most) {
    for (const h of armed) if (!h.turn) [h.turn, h.turnFrom] = [true, h.hunter.turns];
    placeThem(armed);
    return;
  }
  let on = 0;
  for (const h of armed) {
    if (h.turn && h.hunter.turns !== h.turnFrom && h.hunter.phase === 'stalk') {
      h.turn = false;
      h.turnAt = time;
    }
    if (h.turn && ++on > most && h.hunter.phase === 'stalk') {
      h.turn = false;
      on--;
    }
  }
  const waiting = armed.filter((h) => !h.turn).sort((a, b) => (a.turnAt ?? -1) - (b.turnAt ?? -1));
  for (const h of waiting.slice(0, Math.max(0, most - on))) {
    h.turn = true;
    h.turnFrom = h.hunter.turns;
  }
  placeThem(armed);
}

/** Those at it queue up behind the player and do not share a place. @param {any[]} armed */
function placeThem(armed) {
  const taken = new Set(armed.filter((h) => h.turn && h.place != null).map((h) => h.place));
  for (const h of armed) {
    if (!h.turn) h.place = null;
    else if (h.place == null) {
      h.place = [0, 1, 2, 3, 4, 5].find((p) => !taken.has(p)) ?? 0;
      taken.add(h.place);
    }
  }
}

/** Pushes helicopters that come too close to each other apart. @param {any[]} helis @param {number} dt */
export function keepApart(helis, dt) {
  for (let i = 1; i < helis.length; i++) {
    for (let j = 0; j < i; j++) {
      const [a, b] = [helis[i], helis[j]];
      if (!a.airborne || !b.airborne || Math.abs(a.y - b.y) > GUNSHIP.level) continue;
      let dx = a.x - b.x;
      let dz = a.z - b.z;
      const d = Math.hypot(dx, dz);
      // They cross at 60 m/s and more: the upper one goes over while there is still time.
      if (d < GUNSHIP.sees) (a.y >= b.y ? a : b).y += 20 * dt;
      if (d >= GUNSHIP.apart) continue;
      if (d < 0.01) [dx, dz] = [1, 0];
      const k = (Math.min(GUNSHIP.apart - d, 44 * dt) * 0.5) / Math.max(d, 0.01);
      a.x += dx * k;
      a.z += dz * k;
      b.x -= dx * k;
      b.z -= dz * k;
    }
  }
}

/** @typedef {{ x: number, y: number, z: number, vx: number, vy: number, vz: number, speed: number, age: number, puff: number, from: number }} Missile */

export class Missiles {
  constructor() {
    /** @type {Missile[]} */
    this.list = [];
  }

  reset() {
    this.list.length = 0;
  }

  /** @param {{ x: number, y: number, z: number }} at @param {{ x: number, y: number, z: number, vx: number, vz: number }} t the player @param {number} from */
  launch(at, t, from) {
    const speed = Math.max(GUNSHIP.least, Math.hypot(t.vx, t.vz) + GUNSHIP.over);
    const [dx, dy, dz] = [t.x - at.x, t.y + 0.6 - at.y, t.z - at.z];
    const d = Math.hypot(dx, dy, dz) || 1;
    this.list.push({ x: at.x, y: at.y, z: at.z, vx: (dx / d) * speed, vy: (dy / d) * speed, vz: (dz / d) * speed, speed, age: 0, puff: 0, from });
  }

  /** Every missile near (x, z) goes off there: a PULSE WAVE or a shockwave has caught it. @param {number} x @param {number} z @param {number} r */
  clear(x, z, r) {
    const gone = this.list.filter((m) => Math.hypot(m.x - x, m.z - z) <= r);
    this.list = this.list.filter((m) => !gone.includes(m));
    return gone;
  }

  /**
   * @param {number} dt @param {{ x: number, y: number, z: number, vx: number, vz: number } | null} t the player, null when nothing can follow them
   * @param {{ solid: (x: number, z: number, y: number) => boolean, groundAt: (x: number, z: number) => number, cars?: { x: number, y?: number, z: number, id: any }[] }} w
   * @returns {{ type: 'hit' | 'lost' | 'puff', x: number, y: number, z: number, from: number }[]}
   */
  step(dt, t, w) {
    /** @type {{ type: 'hit' | 'lost' | 'puff', x: number, y: number, z: number, from: number }[]} */
    const out = [];
    const next = [];
    for (const m of this.list) {
      const steps = Math.max(1, Math.ceil(dt * 90));
      const h = dt / steps;
      let end = /** @type {'hit' | 'lost' | null} */ (null);
      for (let k = 0; k < steps && !end; k++) {
        m.age += h;
        if (t) {
          const flat = Math.hypot(t.x - m.x, t.z - m.z);
          const lead = Math.min(0.5, flat / m.speed);
          const want = Math.atan2(t.x + t.vx * lead - m.x, t.z + t.vz * lead - m.z);
          const yaw = Math.atan2(m.vx, m.vz);
          const to = yaw + clamp(wrapAngle(want - yaw), -GUNSHIP.turn * h, GUNSHIP.turn * h);
          const pitch = Math.atan2(m.vy, Math.hypot(m.vx, m.vz));
          const up = pitch + clamp(Math.atan2(t.y + 0.6 - m.y, Math.max(flat, 2)) - pitch, -2.2 * h, 2.2 * h);
          m.vx = Math.sin(to) * Math.cos(up) * m.speed;
          m.vz = Math.cos(to) * Math.cos(up) * m.speed;
          m.vy = Math.sin(up) * m.speed;
        }
        m.x += m.vx * h;
        m.y += m.vy * h;
        m.z += m.vz * h;
        if (t && Math.hypot(t.x - m.x, t.y + 0.6 - m.y, t.z - m.z) < GUNSHIP.hit) end = 'hit';
        else if (m.age > GUNSHIP.fuel || m.y < w.groundAt(m.x, m.z) + 0.1 || w.solid(m.x, m.z, m.y)
          || (m.age > 0.25 && w.cars?.some((c) => Math.abs(c.x - m.x) < 2 && Math.abs(c.z - m.z) < 2 && Math.abs((c.y ?? m.y) + 0.7 - m.y) < 1.4))) end = 'lost';
      }
      m.puff += dt;
      if (m.puff >= GUNSHIP.trail) {
        m.puff = 0;
        out.push({ type: 'puff', x: m.x, y: m.y, z: m.z, from: m.from });
      }
      if (end) out.push({ type: end, x: m.x, y: m.y, z: m.z, from: m.from });
      else next.push(m);
    }
    this.list = next;
    return out;
  }
}
