import { test } from 'node:test';
import assert from 'node:assert/strict';
import { island, trafficNet } from '../island.mjs';
import { TrafficSim } from '../../src/traffic/sim.js';
import { StationBoard } from '../../src/police/stations.js';
import { lotBays } from '../../src/world/lots.js';

const ground = island();
const net = trafficNet();
const DT = 1 / 30;

/** The board drive.js keeps, from the island's police lots. */
function board() {
  return new StationBoard(ground.lots.filter((p) => p.lot.kind === 'police').map((p) => ({
    ref: p.lot.id, x: p.cx, z: p.cz, name: p.lot.sign ?? p.lot.name, model: p.lot.model, bays: lotBays(p),
  })));
}

/** A standing player on the street of the lot `id`, `along` meters of lane up from its bays. */
function playerByLot(sim, id, along) {
  const pad = ground.lots.find((p) => p.lot.id === id);
  const bay = lotBays(pad)[0];
  const exit = sim.roadOut(bay.x, bay.y, bay.z, bay.yaw);
  assert.ok(exit, `${id} has a street out of its bays`);
  const lane = exit.lane;
  const s = Math.min(lane.length - 5, exit.s + along);
  const q = net.sample(lane, s, { x: 0, y: 0, z: 0, tx: 0, tz: 1 });
  return { x: q.x, y: q.y, z: q.z, speed: 0, vx: 0, vz: 0, yaw: Math.atan2(q.tx, q.tz) };
}

test('a call comes from the nearest station and its car drives out of a bay to the player', (t) => {
  const sim = new TrafficSim(net, { seed: 5, target: 0, rivals: 0, patrols: 0 });
  const player = playerByLot(sim, 'police-ginza', 300);
  const b = board();
  const got = b.dispatch(player);
  assert.ok(got, 'a station answers');
  let nearest = null;
  let bd = Infinity;
  for (const p of ground.lots) {
    if (p.lot.kind !== 'police') continue;
    const d = Math.hypot(p.cx - player.x, p.cz - player.z);
    if (d < bd) {
      bd = d;
      nearest = p;
    }
  }
  assert.equal(got.station.ref, nearest.lot.id, 'the nearest station takes the call');
  const a = sim.spawnUnitFrom('police', got.bay);
  assert.ok(a, 'the car appears in the bay');
  assert.ok(Math.hypot(a.x - got.bay.x, a.z - got.bay.z) < 0.01, 'standing in the bay');
  a.pursuit = 'chase';
  const d0 = Math.hypot(a.x - player.x, a.z - player.z);
  let best = Infinity;
  let at = 0;
  for (let time = 0; time < 150; time += DT) {
    sim.update(DT, player);
    if (!sim.agents.includes(a)) break;
    const d = Math.hypot(a.x - player.x, a.z - player.z);
    if (d < best) best = d;
    if (best < 30) {
      at = time;
      break;
    }
  }
  t.diagnostic(`dispatch ${got.station.name}: ${d0.toFixed(0)} m to the player, reached in ${at.toFixed(1)} s`);
  assert.ok(best < 30, `it reached the player from its bay (${best.toFixed(0)} m away at the closest)`);
  assert.ok(!a.exit, 'and it drove out to the road on the way');
});

test('a unit that goes home is put away at the nearest station and its car returns to stock', (t) => {
  const sim = new TrafficSim(net, { seed: 7, target: 0, rivals: 0, patrols: 0 });
  const player = playerByLot(sim, 'police-ginza', 120);
  const b = board();
  const a = sim.spawnUnit(player, 'police', 30, 90, 300);
  assert.ok(a, 'a unit is on the road');
  a.pursuit = 'chase';
  for (let time = 0; time < 2; time += DT) sim.update(DT, player);
  const home = b.homeFor(a.x, a.z);
  a.leave = true;
  a.pursuit = false;
  a.home = home;
  b.stock(home.ref, 2);
  const before = b.stockOf(home.ref);
  let putAway = [];
  for (let time = 0; time < 90 && !putAway.length; time += DT) {
    sim.update(DT, player);
    putAway = sim.takeEvents().putAway;
  }
  assert.equal(putAway.length, 1, 'the car is put away');
  assert.equal(putAway[0].ref, home.ref, 'at the station it was sent to');
  assert.ok(!sim.agents.includes(a), 'and it is off the road');
  b.stow(putAway[0].ref);
  assert.equal(b.stockOf(home.ref), before + 1, 'its car is back on that station stock');
  t.diagnostic(`put away at ${home.ref}, stock ${before} + 1`);
});
