import { test } from 'node:test';
import assert from 'node:assert/strict';
import { trafficNet } from '../island.mjs';
import { TOPPLE, TrafficSim } from '../../src/traffic/sim.js';

/** A police car the player has just put on its roof, with or without a colleague 40 m behind. */
function flipped(helper) {
  const net = trafficNet();
  const sim = new TrafficSim(net, { seed: 3, target: 0, rivals: 0, patrols: 0 });
  const lane = net.lane('c1-f', 1, 1);
  const q = net.sample(lane, 2000, { x: 0, z: 0, tx: 0, tz: 1, y: 0 });
  const player = { x: q.x + q.tx * 90, y: q.y, z: q.z + q.tz * 90, speed: 0, vx: 0, vz: 0, yaw: 0 };
  const put = (s) => {
    const a = sim.spawnUnit(player, 'police', 20, 400);
    assert.ok(a);
    net.sample(lane, s, q);
    Object.assign(a, { lane, s, x: q.x, y: q.y, z: q.z, yaw: Math.atan2(q.tx, q.tz), speed: 0, vx: 0, vz: 0, pursuit: 'chase', free: true, plan: null, curve: null });
    return a;
  };
  const a = put(2000);
  const o = helper ? put(1960) : null;
  Object.assign(a, { hitSide: 9, hitAlong: 0 });
  sim.knock(a, 15, 1500, { fromPlayer: true });
  return { sim, a, o, player };
}

test('a police car on its roof stays there until a colleague bumps it up, unhurt', () => {
  const { sim, a, o, player } = flipped(true);
  assert.ok(a.toppled, 'it was not toppled');
  const hp = [a.hp, o.hp];
  let lay = false;
  let helped = false;
  let t = 0;
  for (; t < TOPPLE.burn && a.toppled; t += 1 / 30) {
    sim.update(1 / 30, player);
    if (o.helping === a) helped = true;
    if (a.hop?.done && a.toppled && !a.toppled.right) lay = true;
  }
  assert.ok(lay && helped, `lay ${lay}, helped ${helped}`);
  assert.equal(a.mode, 'drive');
  assert.equal(a.destroyed, undefined);
  assert.deepEqual([a.hp, o.hp], hp, 'the bump hurt one of them');
});

test('with nobody to help, it burns out after a while and counts for the player', () => {
  const { sim, a, player } = flipped(false);
  let t = 0;
  for (; t < TOPPLE.burn + 8 && !a.destroyed && a.toppled; t += 1 / 30) sim.update(1 / 30, player);
  assert.ok(a.destroyed && t > TOPPLE.burn, `it went up after ${t.toFixed(1)} s`);
  assert.deepEqual(sim.destroyed, ['police']);
});
