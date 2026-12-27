// @ts-check
/**
 * Pure simulation rules for RYUMON firecracker strings:
 * triggered once by any vehicle driving through, sparks and red paper for 3 s,
 * sight-blocking street smoke (14 m radius disc) for 7 s, re-hung once player is 300 m away.
 */

export const FIRECRACKER_RULES = /** @type {const} */ ({
  burnTime: 3,
  smokeTime: 7,
  smokeRadius: 14,
  respawnDist: 300,
  midHeight: 4.4,
  hangLow: 1.1,
  smokeHeight: 6,
});

/**
 * @typedef {{ id: number, x: number, y: number, z: number, yaw: number, hw: number }} FirecrackerPlace
 * @typedef {'hung' | 'burning' | 'smoking' | 'spent'} FirecrackerState
 * @typedef {{
 *   id: number, x: number, y: number, z: number, yaw: number, hw: number,
 *   state: FirecrackerState, burnLeft: number, smokeLeft: number
 * }} FirecrackerEntry
 * @typedef {{ type: 'triggered' | 'respawn', id: number, x: number, y: number, z: number }} FirecrackerEvent
 */

export class Firecrackers {
  /** @param {FirecrackerPlace[]} [places] */
  constructor(places = []) {
    /** @type {FirecrackerEntry[]} */
    this.list = places.map((p, i) => ({
      id: p.id ?? i,
      x: p.x,
      y: p.y,
      z: p.z,
      yaw: p.yaw,
      hw: p.hw,
      state: 'hung',
      burnLeft: 0,
      smokeLeft: 0,
    }));
    /** @type {FirecrackerEvent[]} */
    this.events = [];
  }

  reset() {
    for (const e of this.list) {
      e.state = 'hung';
      e.burnLeft = 0;
      e.smokeLeft = 0;
    }
    this.events.length = 0;
  }

  /** @param {number} id */
  stateOf(id) {
    return this.list.find((e) => e.id === id)?.state ?? null;
  }

  /** @param {number} id */
  trigger(id) {
    const e = this.list.find((x) => x.id === id);
    if (!e || e.state !== 'hung') return false;
    e.state = 'burning';
    e.burnLeft = FIRECRACKER_RULES.burnTime;
    e.smokeLeft = FIRECRACKER_RULES.smokeTime;
    this.events.push({ type: 'triggered', id: e.id, x: e.x, y: e.y, z: e.z });
    return true;
  }

  /** @param {number} x @param {number} z @param {number} [maxDist] */
  triggerNear(x, z, maxDist = 10) {
    let best = null;
    let bestD = maxDist;
    for (const e of this.list) {
      if (e.state !== 'hung') continue;
      const d = Math.hypot(e.x - x, e.z - z);
      if (d < bestD) {
        bestD = d;
        best = e;
      }
    }
    return best ? this.trigger(best.id) : false;
  }

  /** @param {number} dt @param {{ x: number, z: number } | null} [player] */
  step(dt, player = null) {
    if (dt < 0) return;
    const r2 = FIRECRACKER_RULES.respawnDist * FIRECRACKER_RULES.respawnDist;
    for (const e of this.list) {
      if (e.burnLeft > 0) e.burnLeft = Math.max(0, e.burnLeft - dt);
      if (e.smokeLeft > 0) e.smokeLeft = Math.max(0, e.smokeLeft - dt);
      if (e.state !== 'hung') {
        if (e.burnLeft > 0) e.state = 'burning';
        else if (e.smokeLeft > 0) e.state = 'smoking';
        else e.state = 'spent';
      }
      if (player && e.state === 'spent') {
        const dx = player.x - e.x;
        const dz = player.z - e.z;
        if (dx * dx + dz * dz >= r2) {
          e.state = 'hung';
          e.burnLeft = 0;
          e.smokeLeft = 0;
          this.events.push({ type: 'respawn', id: e.id, x: e.x, y: e.y, z: e.z });
        }
      }
    }
  }

  /** @param {number} x @param {number} z @param {number} [y] */
  blocksAt(x, z, y) {
    const r2 = FIRECRACKER_RULES.smokeRadius * FIRECRACKER_RULES.smokeRadius;
    for (const e of this.list) {
      if (e.smokeLeft <= 0) continue;
      if (y !== undefined && (y < e.y - 1.5 || y > e.y + FIRECRACKER_RULES.smokeHeight)) continue;
      const dx = x - e.x;
      const dz = z - e.z;
      if (dx * dx + dz * dz <= r2) return true;
    }
    return false;
  }

  /** @param {{ x: number, y?: number, z: number }} a @param {{ x: number, y?: number, z: number }} b @param {number} [step] */
  blocksLine(a, b, step = 4) {
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const ay = a.y ?? 0;
    const by = b.y ?? ay;
    const len = Math.hypot(dx, dz);
    const n = Math.max(1, Math.ceil(len / step));
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      if (this.blocksAt(a.x + dx * t, a.z + dz * t, ay + (by - ay) * t)) return true;
    }
    return false;
  }

  active() {
    return this.list.filter((e) => e.burnLeft > 0 || e.smokeLeft > 0);
  }

  takeEvents() {
    const out = this.events.slice();
    this.events.length = 0;
    return out;
  }
}
