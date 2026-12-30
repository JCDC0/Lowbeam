import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GUNSHIP, HELI_ROLES, Missiles, keepApart, ringSlot, shareAttack } from '../src/police/gunship.js';
import { Heli, Skyline } from '../src/police/heli.js';
import { helisFor } from '../src/police/units.js';

const flat = { solid: () => false, groundAt: () => 0 };

/** Flies one missile at a car; `drive(t, distance)` steers it (rad/s). @param {(d: number) => number} drive @param {any} [w] */
function chase(drive, w = flat, speed = 45) {
  const m = new Missiles();
  const p = { x: 0, y: 0, z: 0, vx: 0, vz: speed, yaw: 0 };
  m.launch({ x: 6, y: 16, z: -32 }, p, 3);
  for (let t = 0; t < 6; t += 1 / 60) {
    const near = m.list[0] ? Math.hypot(m.list[0].x - p.x, m.list[0].z - p.z) : 0;
    p.yaw += drive(near) / 60;
    p.vx = Math.sin(p.yaw) * speed;
    p.vz = Math.cos(p.yaw) * speed;
    p.x += p.vx / 60;
    p.z += p.vz / 60;
    const end = m.step(1 / 60, p, w).find((e) => e.type !== 'puff');
    if (end) return { ...end, t };
  }
  return null;
}

test('a missile hits who drives on, and loses who hides, has a wall or a car between', () => {
  const hit = chase(() => 0);
  assert.equal(hit?.type, 'hit');
  assert.ok(hit.t > 0.6 && hit.t < 2.5, `${hit.t} s to see it come`);
  assert.equal(chase(() => 0, { ...flat, solid: (x, z, y) => z > -14 && z < 40 && y < 20 })?.type, 'lost');
  const m = new Missiles();
  m.launch({ x: 0, y: 10, z: -30 }, { x: 0, y: 0, z: 0, vx: 0, vz: 0 }, 3);
  let end = null;
  for (let i = 0; i < 400 && !end; i++) end = m.step(1 / 60, i < 5 ? { x: 0, y: 0, z: 0, vx: 0, vz: 0 } : null, flat).find((e) => e.type !== 'puff') ?? null;
  assert.ok(end, 'it ends by itself');
  m.launch({ x: 0, y: 10, z: -10 }, { x: 0, y: 0, z: 0, vx: 0, vz: 0 }, 3);
  assert.equal(m.clear(0, 0, 30).length, 1, 'a wave throws it off');
  assert.equal(m.list.length, 0);
});

test('nineteen helicopters at heat 10: apart, few at a time attack, and everyone who is armed gets a turn', () => {
  assert.equal(HELI_ROLES.length, helisFor(10));
  assert.ok(HELI_ROLES.slice(0, helisFor(6)).filter((r) => r === 'gunship').length === 2);
  for (let i = 3; i < HELI_ROLES.length; i++) {
    for (let j = 3; j < i; j++) {
      const [a, b] = [ringSlot(i), ringSlot(j)];
      assert.ok(Math.hypot(a.behind - b.behind, a.side - b.side, a.high - b.high) > 9, `places ${i} and ${j}`);
    }
  }
  const skyline = new Skyline(() => 0, [], 6000);
  const lane = { id: 'l', index: 0, dir: 1, length: 100000, width: 3.5, road: { id: 'r' } };
  const other = { ...lane, id: 'm', index: 1 };
  const w = {
    target: { x: 0, y: 0, z: 0, vx: 0, vz: 45, yaw: 0 }, skyline, groundAt: () => 0, solid: () => false, covered: () => false, heat: 10, mineLanes: new Map(), stations: [],
    road: { locate: (x, z) => ({ lane, s: z }), sample: (l, s, out) => Object.assign(out, { x: l.index * -3.5, y: 0, z: s, tx: 0, tz: 1 }), next: () => null, siblings: () => [lane, other] },
  };
  const helis = HELI_ROLES.map((role, slot) => new Heli({ x: Math.sin(slot * 2.4) * 300, y: 60, z: Math.cos(slot * 2.4) * 300, yaw: 0 }, { slot, role, sky: true }));
  helis.forEach((h) => { h.launch(); h.turn = false; });
  const events = {};
  const had = new Set();
  let nearest = Infinity;
  let most = 0;
  let who = '';
  let close = 0;
  const t0 = performance.now();
  let frames = 0;
  for (let t = 0; t < 75; t += 1 / 60, frames++) {
    w.target.z += 45 / 60;
    w.target.x = Math.sin(t / 5) * 4;
    shareAttack(helis, 10, t);
    keepApart(helis, 1 / 60);
    for (const h of helis) for (const e of h.update(1 / 60, w)) events[e.type] = (events[e.type] || 0) + 1;
    most = Math.max(most, helis.filter((h) => h.hunter && h.turn && h.state === 'chase').length);
    for (const h of helis) if (h.turn && h.hunter) had.add(h.slot);
    if (t > 12) for (const [i, a] of helis.entries()) for (const b of helis.slice(0, i)) {
      const d = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
      if (d < nearest) [nearest, who] = [d, `${a.slot} ${a.hunter?.phase} ${b.slot} ${b.hunter?.phase} at ${t.toFixed(1)} s, heights ${a.y.toFixed(0)} ${b.y.toFixed(0)}`];
      if (d < 9) close++;
    }
  }
  const ms = (performance.now() - t0) / frames;
  console.log(`19 helicopters: ${ms.toFixed(2)} ms a frame, nearest ${nearest.toFixed(1)} m (${who}), ${close} frames under 9 m, ${JSON.stringify(events)}, turns ${had.size}`);
  assert.ok(nearest > 7, `two came to ${nearest.toFixed(1)} m of each other`);
  assert.ok(most <= GUNSHIP.attackers[10] + 1, `${most} attack at once`);
  assert.ok(events.gunshipMissile >= 3, 'missiles');
  assert.ok(events.hunterMine >= 10, 'mines');
  assert.ok(events.hunterStrip >= 1, 'strips');
  assert.ok(had.size >= 8, `${had.size} had a turn`);
  assert.ok(ms < 4, `${ms} ms a frame`);
});
