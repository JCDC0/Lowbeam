import { test } from 'node:test';
import assert from 'node:assert/strict';
import { UNDERCOVER, UNDERCOVER_KIND, Undercover, laybySpots } from '../src/police/undercover.js';
import { barOn } from '../src/police/lights.js';
import { sirenVoices } from '../src/audio/siren.js';
import { makeRng } from '../src/core/rng.js';
import { TrafficSim } from '../src/traffic/sim.js';
import { TrafficNet } from '../src/traffic/net.js';
import { RoadNetwork } from '../src/world/roads.js';

/** @param {string} id @param {string} road @param {number} s @param {number} x @param {number} z @param {1 | -1} [side] */
function spot(id, road, s, x, z, side = 1) {
  return { id, road, s, x, y: 0, z, yaw: 0, side };
}

test('constants match brief and laybySpots returns empty when none exist', () => {
  assert.deepEqual(UNDERCOVER, { cars: 5, watch: 60, over: 1.3, react: 0.9, range: 700, again: 180 });
  assert.equal(UNDERCOVER_KIND, 'police-fast');
  assert.deepEqual(laybySpots({ aprons: [] }), []);
  assert.deepEqual(laybySpots({}), []);
});

test('chooses 5 spots and never picks two on the same road within 1500 m', () => {
  const spots = [
    spot('a1', 'r1', 100, 0, 100),
    spot('a2', 'r1', 900, 0, 900),
    spot('a3', 'r1', 1700, 0, 1700),
    spot('b1', 'r2', 100, 500, 100),
    spot('c1', 'r3', 100, 1000, 100),
    spot('d1', 'r4', 100, 1500, 100),
    spot('e1', 'r5', 100, 2000, 100),
  ];
  for (let seed = 1; seed <= 20; seed++) {
    const rng = makeRng(seed);
    const uc = new Undercover(spots, () => rng.next());
    const active = uc.activeSpots;
    assert.equal(active.length, 5);
    for (let i = 0; i < active.length; i++) {
      for (let j = i + 1; j < active.length; j++) {
        if (active[i].road === active[j].road) {
          assert.ok(Math.abs(active[i].s - active[j].s) >= 1500, `seed ${seed}: ${active[i].id} and ${active[j].id} too close`);
        }
      }
    }
  }
});

test('spawn and removal distances respect range, 250 m sight rule and range + 200', () => {
  const sp = spot('s1', 'r1', 0, 0, 0);
  const uc = new Undercover([sp], () => 0);

  assert.deepEqual(uc.step(0.1, { player: { x: 0, z: 750, speed: 0 } }), []);
  assert.equal(uc.spawnedSpots.length, 0);

  assert.deepEqual(uc.step(0.1, { player: { x: 0, z: 200, speed: 0 }, clear: () => true }), []);
  assert.equal(uc.spawnedSpots.length, 0);

  const spawnedHidden = uc.step(0.1, { player: { x: 0, z: 200, speed: 0 }, clear: () => false });
  assert.equal(spawnedHidden.length, 1);
  assert.equal(spawnedHidden[0].type, 'spawn');
  assert.equal(spawnedHidden[0].spot.id, 's1');

  assert.deepEqual(uc.step(0.1, { player: { x: 0, z: 890, speed: 0 } }), []);
  assert.equal(uc.spawnedSpots.length, 1);

  const despawn = uc.step(0.1, { player: { x: 0, z: 901, speed: 0 } });
  assert.equal(despawn.length, 1);
  assert.equal(despawn[0].type, 'despawn');
  assert.equal(uc.spawnedSpots.length, 0);
  assert.equal(uc.activeSpots.length, 1);

  const respawn = uc.step(0.1, { player: { x: 0, z: 400, speed: 0 }, clear: () => true });
  assert.equal(respawn.length, 1);
  assert.equal(respawn[0].type, 'spawn');
});

test('speed trigger respects watch range, clear line, 1.3x limit and 0.9 s reaction time', () => {
  const sp = spot('s1', 'r1', 0, 0, 0);
  const uc = new Undercover([sp], () => 0);
  assert.equal(uc.step(0.1, { player: { x: 0, z: 400, speed: 0 } })[0].type, 'spawn');

  const limit = 80;
  const exactlyOver = (limit * UNDERCOVER.over) / 3.6;
  const faster = (limit * UNDERCOVER.over + 10) / 3.6;

  assert.deepEqual(uc.step(1, { player: { x: 0, z: 61, speed: faster }, limit, clear: () => true }), []);
  assert.deepEqual(uc.step(1, { player: { x: 0, z: 30, speed: faster }, limit, clear: () => false }), []);
  assert.deepEqual(uc.step(1, { player: { x: 0, z: 30, speed: exactlyOver }, limit, clear: () => true }), []);

  assert.deepEqual(uc.step(0.5, { player: { x: 0, z: 30, speed: faster }, limit, clear: () => true }), []);
  assert.deepEqual(uc.step(0.39, { player: { x: 0, z: 30, speed: faster }, limit, clear: () => true }), []);
  const launch = uc.step(0.01, { player: { x: 0, z: 30, speed: faster }, limit, clear: () => true });
  assert.equal(launch.length, 1);
  assert.equal(launch[0].type, 'launch');
  assert.equal(launch[0].startPursuit, true);
  assert.equal(launch[0].pursuit, false);
  assert.equal(launch[0].rammed, false);
  assert.equal(launch[0].banner?.text, 'UNDERCOVER UNIT');
  assert.equal(launch[0].banner?.sub, `YOU WERE CLOCKED AT ${Math.round(faster * 3.6)} KM/H`);
  assert.equal(launch[0].banner?.tone, 'police');
});

test('duel trigger works below speed limit and waits react seconds', () => {
  const sp = spot('s1', 'r1', 0, 0, 0);
  const uc = new Undercover([sp], () => 0);
  uc.step(0.1, { player: { x: 0, z: 400, speed: 0 } });

  assert.deepEqual(uc.step(0.5, { player: { x: 0, z: 40, speed: 10 }, limit: 100, duel: true, clear: () => true }), []);
  const launch = uc.step(0.4, { player: { x: 0, z: 40, speed: 10 }, limit: 100, duel: true, clear: () => true });
  assert.equal(launch.length, 1);
  assert.equal(launch[0].type, 'launch');
  assert.equal(launch[0].startPursuit, true);
  assert.equal(launch[0].banner?.text, 'UNDERCOVER UNIT');
  assert.equal(launch[0].banner?.tone, 'police');
});

test('rammed while parked launches immediately outside a pursuit', () => {
  const sp = spot('s1', 'r1', 0, 0, 0);
  const uc = new Undercover([sp], () => 0);
  uc.step(0.1, { player: { x: 0, z: 400, speed: 0 } });

  const launch = uc.step(0.05, { player: { x: 0, z: 2, speed: 10 }, pursuit: false, rammed: ['s1'] });
  assert.equal(launch.length, 1);
  assert.equal(launch[0].type, 'launch');
  assert.equal(launch[0].rammed, true);
  assert.equal(launch[0].startPursuit, true);
  assert.equal(launch[0].banner, null);
});

test('in a pursuit passing within watch launches with no banner and no startPursuit', () => {
  const sp = spot('s1', 'r1', 0, 0, 0);
  const uc = new Undercover([sp], () => 0);
  uc.step(0.1, { player: { x: 0, z: 400, speed: 0 } });

  assert.deepEqual(uc.step(0.1, { player: { x: 0, z: 65, speed: 5 }, pursuit: true, clear: () => true }), []);
  const launch = uc.step(0.1, { player: { x: 0, z: 50, speed: 5 }, pursuit: true, clear: () => true });
  assert.equal(launch.length, 1);
  assert.equal(launch[0].type, 'launch');
  assert.equal(launch[0].pursuit, true);
  assert.equal(launch[0].startPursuit, false);
  assert.equal(launch[0].banner, null);
});

test('used spot returns only after again seconds and over 1500 m from player', () => {
  const sp = spot('s1', 'r1', 0, 0, 0);
  const uc = new Undercover([sp], () => 0);
  uc.step(0.1, { player: { x: 0, z: 400, speed: 0 } });
  const launched = uc.step(0.9, { player: { x: 0, z: 20, speed: 50 }, limit: 60, clear: () => true });
  assert.equal(launched.length, 1);
  assert.equal(uc.activeSpots.length, 0);

  uc.step(179, { player: { x: 0, z: 2000, speed: 0 } });
  assert.equal(uc.activeSpots.length, 0);

  uc.step(2, { player: { x: 0, z: 1490, speed: 0 } });
  assert.equal(uc.activeSpots.length, 0);

  uc.step(0.1, { player: { x: 0, z: 1501, speed: 0 } });
  assert.equal(uc.activeSpots.length, 1);
  assert.equal(uc.activeSpots[0].id, 's1');
});

test('parked undercover agent stays dark, silent, excluded from civilians, command and KEEP despawn', () => {
  const net = new TrafficNet(new RoadNetwork([{
    id: 'straight', name: 'STRAIGHT', cls: 'arterial', surface: 'asphalt',
    hw: 5, lanes: 2, limit: 80, priority: 1, smooth: 0, maxGrade: 0.1,
    points: [[0, 0], [0, 1200]],
  }]));
  const sim = new TrafficSim(net, { seed: 1, target: 0, rivals: 0, patrols: 0 });
  const lane = net.lane('straight', 1, 0);
  const uc = sim.spawnUndercover(UNDERCOVER_KIND, { x: 8.4, y: 0, z: 100, yaw: 0 }, lane, 100);
  assert.equal(uc.undercover, true);
  assert.equal(uc.mode, 'parked');
  assert.equal(uc.brake, 0);
  assert.equal(barOn(uc), false);
  assert.deepEqual(sirenVoices(sim.units(), { x: 0, z: 100, vx: 0, vz: 0, yaw: 0 }, 0), []);
  assert.equal(sim.countCivilians(), 0);

  sim.command(false, { keep: 0, unpark: true });
  assert.equal(uc.mode, 'parked');
  assert.equal(uc.undercover, true);
  assert.equal(uc.leave ?? false, false);

  sim.update(0.1, { x: 0, z: 850, speed: 0, yaw: 0 });
  assert.ok(sim.agents.includes(uc), 'KEEP (620 m) must not despawn an undercover car waiting up to 900 m');
  assert.equal(barOn(uc), false);
  assert.deepEqual(sirenVoices(sim.units(), { x: 0, z: 100, vx: 0, vz: 0, yaw: 0 }, 0), []);

  sim.launchUndercover(uc, false);
  assert.equal(uc.undercover, false);
  assert.equal(uc.mode, 'drive');
  assert.equal(uc.pursuit, 'chase');
  assert.equal(barOn(uc), true);
  assert.equal(sirenVoices(sim.units(), { x: 0, z: 100, vx: 0, vz: 0, yaw: 0 }, 0).length, 1);
});

test('it lets the player go by first, and comes out behind', () => {
  const spot = { id: 'a', x: 0, y: 0, z: 0, yaw: 0, road: 'r', s: 500, side: /** @type {1} */ (1) };
  const u = new Undercover([spot], () => 0);
  const v = 40;
  let at = null;
  for (let z = -300; z < 200 && at === null; z += v / 60) {
    if (u.step(1 / 60, { player: { x: 5, z, speed: v, vx: 0, vz: v }, limit: 60 }).some((o) => o.type === 'launch')) at = z;
  }
  assert.ok(at !== null && at >= 0 && at < 20, `it came out with the player at ${at}`);
});
