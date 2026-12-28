import test from 'node:test';
import assert from 'node:assert/strict';
import { fitAt, PLAYER_EMP, playerEmp, playerFit, spasmFor } from '../src/traffic/spasm.js';
import { TrafficNet } from '../src/traffic/net.js';
import { TrafficSim } from '../src/traffic/sim.js';
import { UNIT_BY_ID } from '../src/traffic/kinds.js';
import { barOn } from '../src/police/lights.js';
import { applyEffects } from '../src/weapons/bridge.js';
import { wrapAngle } from '../src/core/mathx.js';

function makeStraightNet(len = 2000, heightAt = () => 0) {
  const path = {
    length: len,
    closed: false,
    sample(s, out = { x: 0, z: 0, tx: 0, tz: 1, y: 0 }) {
      out.x = 0;
      out.z = s;
      out.tx = 0;
      out.tz = 1;
      out.y = heightAt(s);
      return out;
    },
    nearest(x, z) {
      const s = Math.max(0, Math.min(len, z));
      return { x: 0, z: s, s, d: x };
    },
  };
  const road = { id: 'r1', path, hw: 8, hwAt: () => 8, widen: [], def: { cls: 'expressway', limit: 30, oneway: true } };
  const lane = {
    id: 'l1',
    road,
    dir: 1,
    index: 0,
    offset: 0,
    width: 4,
    length: len,
    closed: false,
    oneway: true,
    cls: 'expressway',
    limit: 30,
    stops: [],
    mids: [],
    ends: [],
  };
  const net = Object.create(TrafficNet.prototype);
  net.lanes = [lane];
  net.byRoad = new Map([['r1', [lane]]]);
  net.sample = (l, s, out) => path.sample(s, out);
  net.laneS = (_l, s) => s;
  net.lanesAt = (x, z, _y, margin = 4) => (Math.abs(x) <= 8 + margin && z >= -margin && z <= len + margin ? [{ lane, s: Math.max(0, Math.min(len, z)) }] : []);
  net.locate = (x, z, _yaw, _y, margin = 4) => (Math.abs(x) <= 8 + margin && z >= -margin && z <= len + margin ? { lane, s: Math.max(0, Math.min(len, z)) } : null);
  net.route = () => null;
  return { net, lane };
}

function makePoliceAgent(sim, lane, id, speed = 40) {
  const kind = UNIT_BY_ID.get('police');
  const a = {
    id,
    kind,
    paint: kind.paint[0],
    lane,
    s: 100,
    speed,
    factor: 1,
    x: 0,
    y: 0,
    z: 100,
    yaw: 0,
    vx: 0,
    vz: speed,
    yawRate: 0,
    ex: 0,
    ez: 0,
    cap: Infinity,
    capUntil: 0,
    plan: null,
    end: null,
    changeDuration: 0,
    changeTimer: 0,
    mode: 'drive',
    age: 0,
    wreckAge: 0,
    laneHold: 0,
    duel: false,
    signal: 0,
    signalTimer: 0,
    signalTarget: null,
    nextChange: 99,
    inertia: kind.mass * (kind.length ** 2 + kind.width ** 2) / 12,
    brake: 0,
    fade: 1,
    pursuit: 'chase',
    free: true,
    hp: kind.hp,
  };
  sim.agents = [a];
  return a;
}

test('spasmFor obeys kind shares, order, steer, duration and determinism over 4000 seeds', () => {
  const counts = { dead: 0, stuck: 0, locked: 0, twitch: 0 };
  const firstCounts = { dead: 0, stuck: 0, locked: 0, twitch: 0 };
  let totalFits = 0;
  let flips = 0;
  let transitions = 0;

  const origRandom = Math.random;
  Math.random = () => {
    throw new Error('Math.random must not be called');
  };
  try {
    for (let seed = 1; seed <= 4000; seed++) {
      const fits = spasmFor(seed, 3.5);
      assert.deepEqual(fits, spasmFor(seed, 3.5));
      assert.ok(fits.length >= 1);
      assert.equal(fits[0].from, 0);
      assert.ok(Math.abs(fits.at(-1).to - 2.9) < 1e-9);
      firstCounts[fits[0].kind]++;
      let stuck = 0;
      for (let i = 0; i < fits.length; i++) {
        const f = fits[i];
        const dur = f.to - f.from;
        assert.ok(dur >= 0.35 - 1e-9 && dur <= 0.85 + 1e-9, `dur ${dur}`);
        assert.ok(f.steer >= -1 && f.steer <= 1 && Math.abs(f.steer) >= 0.45 - 1e-9, `steer ${f.steer}`);
        counts[f.kind]++;
        totalFits++;
        if (f.kind === 'stuck') stuck++;
        if (i > 0) {
          assert.equal(f.from, fits[i - 1].to);
          assert.notEqual(f.kind, fits[i - 1].kind);
          transitions++;
          if (Math.sign(f.steer) !== Math.sign(fits[i - 1].steer)) flips++;
        }
      }
      assert.ok(stuck <= 2, `stuck count ${stuck}`);
    }

    for (const short of [0.8, 1.0, 1.19]) {
      const one = spasmFor(77, short);
      assert.equal(one.length, 1);
      assert.equal(one[0].from, 0);
      assert.ok(Math.abs(one[0].to - (short - 0.6)) < 1e-9);
    }
    assert.deepEqual(spasmFor(77, 0.5), []);
    assert.deepEqual(fitAt([], 0.2), { kind: 'back' });
    assert.equal(fitAt([], 0.6), null);

    const sample = spasmFor(42, 3.5);
    assert.equal(fitAt(sample, -0.01), null);
    assert.equal(fitAt(sample, 0), sample[0]);
    assert.equal(fitAt(sample, 2.899), sample.at(-1));
    assert.deepEqual(fitAt(sample, 2.9), { kind: 'back' });
    assert.deepEqual(fitAt(sample, 3.499), { kind: 'back' });
    assert.equal(fitAt(sample, 3.5), null);
  } finally {
    Math.random = origRandom;
  }

  for (const [kind, target] of [['dead', 0.35], ['stuck', 0.25], ['locked', 0.25], ['twitch', 0.15]]) {
    const share = counts[kind] / totalFits;
    assert.ok(Math.abs(share - target) <= 0.03, `all ${kind}: ${(share * 100).toFixed(2)}% vs ${target * 100}%`);
    const firstShare = firstCounts[kind] / 4000;
    assert.ok(Math.abs(firstShare - target) <= 0.03, `first ${kind}: ${(firstShare * 100).toFixed(2)}% vs ${target * 100}%`);
  }
  const flipShare = flips / transitions;
  assert.ok(Math.abs(flipShare - 0.8) <= 0.03, `flip share ${flipShare}`);
});

test('playerFit is seeded, spaced 0.45..0.8 s, lasts 0.25 s, stays off last 0.4 s and never overlaps', () => {
  const seen = { stuck: 0, locked: 0, twitch: 0 };
  for (let seed = 1; seed <= 200; seed++) {
    const found = [];
    for (let i = 0; i < 400; i++) {
      const t = i * 0.01;
      const f = playerFit(seed, t, 4.0);
      assert.deepEqual(f, playerFit(seed, t, 4.0));
      if (!f) continue;
      assert.ok(t < 3.6, `fit at ${t} inside last 0.4 s`);
      if (found.at(-1)?.from !== f.from) {
        found.push(f);
        seen[f.kind]++;
        assert.ok(Math.abs((f.to - f.from) - 0.25) < 1e-9);
        if (f.kind === 'twitch') assert.equal(Math.abs(f.steer), 0.3);
        else assert.equal(f.steer, 0);
      }
    }
    assert.ok(found.length >= 3);
    assert.ok(found[0].from >= 0.45 && found[0].from <= 0.8);
    for (let i = 1; i < found.length; i++) {
      const gap = found[i].from - found[i - 1].from;
      assert.ok(gap >= 0.45 - 1e-9 && gap <= 0.8 + 1e-9, `gap ${gap}`);
    }
  }
  assert.ok(seen.stuck > 0 && seen.locked > 0 && seen.twitch > 0);
});

test('police car hit at 40 m/s ends stall in 15..50 m/s, turns >= 0.15 rad, flickers bar, drives on and stays valid at dt 1/8', () => {
  const { net, lane } = makeStraightNet(4000);
  const dt = 1 / 60;
  let turnedEnough = 0;
  let flickerSeen = 0;
  const totalSeeds = 100;

  for (let seed = 1; seed <= totalSeeds; seed++) {
    const sim = new TrafficSim(net, { seed, target: 0, rivals: 0, patrols: 0 });
    sim.groundAt = (x, z) => 2 + Math.sin(z * 0.01);
    const a = makePoliceAgent(sim, lane, seed, 40);
    a.stallTime = 3.5;
    let turned = 0;
    let prevYaw = a.yaw;
    let barTrue = false;
    let barFalse = false;
    for (let i = 0; i < 211; i++) {
      const player = { x: a.x, z: a.z + 200, speed: 40, yaw: 0 };
      sim.update(dt, player);
      assert.ok(Number.isFinite(a.x) && Number.isFinite(a.y) && Number.isFinite(a.z) && Number.isFinite(a.speed) && Number.isFinite(a.yaw));
      assert.equal(a.y, sim.groundAt(a.x, a.z, a.y));
      turned += Math.abs(wrapAngle(a.yaw - prevYaw));
      prevYaw = a.yaw;
      if (i * dt >= 2.9 && i * dt < 3.45) {
        if (barOn(a)) barTrue = true;
        else barFalse = true;
      }
    }
    assert.ok(a.speed >= 15 && a.speed <= 50, `seed ${seed} ended at ${a.speed}`);
    if (turned >= 0.15) turnedEnough++;
    if (barTrue && barFalse) flickerSeen++;
    assert.equal(a.stallTime, 0);
    assert.equal(a.spasm, null);

    const beforeZ = a.z;
    for (let i = 0; i < 30; i++) sim.update(dt, { x: a.x, z: a.z + 200, speed: 40, yaw: 0 });
    assert.ok(a.z > beforeZ + 5 && a.mode === 'drive', `seed ${seed} did not drive on`);
  }

  assert.ok(turnedEnough >= totalSeeds * 0.8, `turned >= 0.15 rad in ${turnedEnough}/${totalSeeds}`);
  assert.equal(flickerSeen, totalSeeds, 'barOn must flicker on and off during back phase');

  const bigHeight = (z) => 5 + z * 0.01;
  const { net: bigNet, lane: bigLane } = makeStraightNet(4000, bigHeight);
  const simBig = new TrafficSim(bigNet, { seed: 9, target: 0, rivals: 0, patrols: 0 });
  simBig.groundAt = (_x, z) => bigHeight(z);
  const big = makePoliceAgent(simBig, bigLane, 9, 40);
  big.stallTime = 3.5;
  for (let i = 0; i < 40; i++) {
    simBig.update(1 / 8, { x: big.x, z: big.z + 200, speed: 40, yaw: 0 });
    assert.ok(Number.isFinite(big.x) && Number.isFinite(big.y) && Number.isFinite(big.z) && Number.isFinite(big.speed) && Number.isFinite(big.yaw));
    assert.equal(big.y, simBig.groundAt(big.x, big.z, big.y));
  }
  assert.equal(big.stallTime, 0);
  assert.equal(big.spasm, null);
});

test('a police car that runs into a wall during its fits counts for the player who fired', () => {
  const { net, lane } = makeStraightNet(1000);
  const sim = new TrafficSim(net, { seed: 5, target: 0, rivals: 0, patrols: 0 });
  sim.hitWorld = (x, _z, r) => (x > 2 ? { nx: -1, nz: 0, depth: x - 2 + r, px: 2, pz: 0 } : null);
  const a = makePoliceAgent(sim, lane, 5, 40);
  a.hp = 1;
  const player = { stallTime: 0 };
  applyEffects(
    [
      { type: 'playerStall', time: 2, by: 'police' },
      { type: 'stall', id: a.id, time: 3.5, by: 'player' },
    ],
    sim,
    player,
  );
  assert.equal(player.stallTime, 2);
  assert.equal(a.playerHitAt, sim.time);

  a.x = 2.5;
  a.vx = 20;
  a.vz = 0;
  sim.collideWorld(a, 1 / 60);
  assert.equal(a.destroyed, true);
  assert.deepEqual(sim.destroyed, ['police']);
});

test('an EMP on the player kills the engine, lets it cough and gives it back bit by bit', () => {
  for (const time of [3.4, 1.2]) {
    const k = time / 3.4;
    const at = (t) => playerEmp(t * k, time);
    assert.equal(at(0.1).throttle, 0);
    assert.equal(at(PLAYER_EMP.dead - 0.05).throttle, 0);
    let [coughs, was] = [0, false];
    for (let t = 0; t < 3.4; t += 0.01) {
      const now = at(t);
      if (now.cough && !was) coughs++;
      was = now.cough;
      assert.ok(now.throttle >= 0 && now.throttle <= 1 && now.steer >= PLAYER_EMP.steer && now.steer <= 1);
    }
    assert.ok(coughs >= 1, `${coughs} coughs in ${time} s`);
    // The last step back to a whole engine is none that one feels as a switch.
    assert.ok(at(3.35).throttle > 0.9 && at(3.35).steer > 0.95);
  }
  assert.equal(playerEmp(4, 3.4).throttle, 1);
  assert.equal(playerEmp(0, 0).throttle, 1);
});
