/**
 * The GPS route's turn cost (X-03, 0.12.50): a link of kind 'turn' or 'exit' costs `GPS_TURN_COST`
 * meters more than its length, a lane flowing on into the next costs nothing, and `turnCost: 0` is
 * the old plain shortest path. The mechanism tests are hand-made nets; the last test is on the
 * shared island.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { routeTo, GPS_TURN_COST } from '../../src/ui/route.js';
import { STATIONS, LOTS } from '../../src/world/layout.js';
import { island, trafficNet } from '../island.mjs';

/**
 * A start lane and a target lane joined two ways: a 100 m straight lane whose 'end' links land on
 * the target, and a staircase of four 'turn' links 98 m in all that cuts in 10 m along the target.
 * The staircase is 12 m the shorter drive; its four turns at the default 8 m cost 32 m more.
 */
function createStaircaseNet() {
  const start = {
    id: 'start',
    length: 2,
    closed: false,
    index: 0,
    points: [[0, 0], [0, 2]],
    ends: [],
    mids: [],
  };
  const target = {
    id: 'target',
    length: 50,
    closed: false,
    index: 0,
    points: [[0.5, 102], [0.5, 52]],
    ends: [],
    mids: [],
  };
  const straight = {
    id: 'straight',
    length: 100,
    closed: false,
    index: 0,
    points: [[0, 2], [0, 102]],
    ends: [],
    mids: [],
  };
  const step1 = {
    id: 'step1',
    length: 4,
    closed: false,
    index: 0,
    points: [[0, 2], [4, 2]],
    ends: [],
    mids: [],
  };
  const step2 = {
    id: 'step2',
    length: 90,
    closed: false,
    index: 0,
    points: [[4, 2], [4, 92]],
    ends: [],
    mids: [],
  };
  const step3 = {
    id: 'step3',
    length: 4,
    closed: false,
    index: 0,
    points: [[4, 92], [0, 92]],
    ends: [],
    mids: [],
  };

  start.ends.push({ lane: straight, at: 2, toS: 0, kind: 'end', weight: 1 });
  start.ends.push({ lane: step1, at: 2, toS: 0, kind: 'turn', weight: 1 });
  straight.ends.push({ lane: target, at: 100, toS: 0, kind: 'end', weight: 1 });
  step1.ends.push({ lane: step2, at: 4, toS: 0, kind: 'turn', weight: 1 });
  step2.ends.push({ lane: step3, at: 90, toS: 0, kind: 'turn', weight: 1 });
  step3.ends.push({ lane: target, at: 4, toS: 10, kind: 'turn', weight: 1 });

  return { lanes: [start, target, straight, step1, step2, step3] };
}

/**
 * A start lane and a target lane joined two ways: two 'end' links with 100 m of lane between them,
 * and a 97 m shortcut entered by one 'turn' link and left by an 'end' link. Without a turn cost the
 * shortcut is 6 m shorter (126 against 132); its one turn at the default 8 m makes it 2 m dearer.
 */
function createEndLinkNet() {
  const start = {
    id: 'start',
    length: 2,
    closed: false,
    index: 0,
    points: [[0, 0], [0, 2]],
    ends: [],
    mids: [],
  };
  const target = {
    id: 'target',
    length: 50,
    closed: false,
    index: 0,
    points: [[0, 102], [0, 52]],
    ends: [],
    mids: [],
  };
  const straight = {
    id: 'straight',
    length: 100,
    closed: false,
    index: 0,
    points: [[0, 2], [0, 102]],
    ends: [],
    mids: [],
  };
  const shortcut = {
    id: 'shortcut',
    length: 97,
    closed: false,
    index: 0,
    points: [[0, 2], [0, 99]],
    ends: [],
    mids: [],
  };

  start.ends.push({ lane: straight, at: 2, toS: 0, kind: 'end', weight: 1 });
  start.ends.push({ lane: shortcut, at: 2, toS: 0, kind: 'turn', weight: 1 });
  straight.ends.push({ lane: target, at: 100, toS: 0, kind: 'end', weight: 1 });
  shortcut.ends.push({ lane: target, at: 97, toS: 3, kind: 'end', weight: 1 });

  return { lanes: [start, target, straight, shortcut] };
}

/** The lane ids the three island pairs took before the turn cost (recorded again at 0.23.0, turns from the right lane). */
const OLD_ROUTES = [
  {
    name: 'G1 to the police HQ',
    from: STATIONS[0],
    to: LOTS.find((l) => l.id === 'police'),
    lanes: [
      'harbor:r1', 'sotokan:r1', 'minato-b79:r0', 'naikan:r1', 'minato-a118:r0',
      'minato-b81:r0', 'naikan:r0', 'minato-a116:r0', 'ginza-a25:f0', 'minato-a115:r0',
      'ginza-b13:f0', 'minato-a114:r0', 'ginza-b14:f0', 'ginza-a22:f0', 'minato-a111:r0',
      'minato-b86:r0', 'dori:f1', 'minato-a105:f0', 'minato-b90:r0', 'east:f0',
      'kogyo-b270:r0', 'kogyo-a296:f0', 'kogyo-a282:r0', 'kogyo-a277:f0', 'higashi:f0',
    ],
  },
  {
    name: 'G2 to Kitamachi police station',
    from: STATIONS[1],
    to: LOTS.find((l) => l.id === 'police-kita'),
    lanes: [
      'c1-f:f0', 'east-ramp-fx:f0', 'east:r1', 'sotokan:r1', 'kitae-a225:r0',
      'sotokan:r0', 'minato-b92:r0', 'minato-a101:r0', 'minato-b88:r0', 'minato-a99:r0',
      'minato-b80:r0', 'minato-a96:r0', 'minato-a98:r0', 'kitae-a204:r0', 'kitae-b176:f0',
      'r18:f1',
    ],
  },
  {
    name: 'G3 to Kuro Pass police station',
    from: STATIONS[2],
    to: LOTS.find((l) => l.id === 'police-toge'),
    lanes: [
      'kita:f0', 'r18:r0', 'kitaw-b139:f0', 'sotokan:r1', 'shin-b42:f0',
      'shin-a51:r0', 'sotokan:r0', 'kitaw-a167:f0', 'kitaw-b128:r0', 'kitaw-a168:f0',
      'kitaw-a169:f0', 'kitaw-b130:f0', 'west:r1', 'west:r0', 'nishi-b332:r0',
      'nishi-a348:r0', 'nishi-a346:r0', 'nishi-b330:f0', 'kuro:r0',
    ],
  },
];

test('the turn cost is the traffic router\'s 8 m', () => {
  assert.equal(GPS_TURN_COST, 8, 'GPS_TURN_COST mirrors TURN_COST in src/traffic/net.js');
});

test('with no turn cost the staircase wins, at the default the straight lane does', () => {
  const net = createStaircaseNet();
  const from = { x: 0, z: 0 };
  const to = { x: 0.5, z: 72 };

  const free = routeTo(net, from, to, { turnCost: 0 });
  const costed = routeTo(net, from, to);

  assert.ok(free, 'the route without a turn cost exists');
  assert.ok(costed, 'the route with the default turn cost exists');
  assert.deepEqual(free.lanes.map((l) => l.id), ['start', 'step1', 'step2', 'step3', 'target']);
  assert.deepEqual(costed.lanes.map((l) => l.id), ['start', 'straight', 'target']);
  assert.equal(free.turns, 4, 'the staircase takes four turns');
  assert.equal(costed.turns, 0, 'the straight lane takes none');
  assert.ok(free.length < costed.length, `the staircase is shorter (${free.length.toFixed(2)} m against ${costed.length.toFixed(2)} m)`);
});

test('an end link costs nothing and a turn link costs the turn cost', () => {
  const net = createEndLinkNet();
  const from = { x: 0, z: 0 };
  const to = { x: 0, z: 72 };

  const free = routeTo(net, from, to, { turnCost: 0 });
  const costed = routeTo(net, from, to);

  assert.ok(free, 'the route without a turn cost exists');
  assert.ok(costed, 'the route with the default turn cost exists');
  assert.deepEqual(free.lanes.map((l) => l.id), ['start', 'shortcut', 'target']);
  assert.deepEqual(costed.lanes.map((l) => l.id), ['start', 'straight', 'target']);
  assert.equal(free.turns, 1, 'the shortcut takes one turn');
  assert.equal(costed.turns, 0, 'the two end links cost no turns');
});

test('on the island the default keeps the old route\'s length within 2 % and its turns or fewer', () => {
  island();
  const net = trafficNet();

  for (const pair of OLD_ROUTES) {
    const from = { x: pair.from.near[0], z: pair.from.near[1] };
    const to = { x: pair.to.near[0], z: pair.to.near[1] };
    const free = routeTo(net, from, to, { turnCost: 0 });
    const costed = routeTo(net, from, to);

    assert.ok(free, `${pair.name}: the route without a turn cost exists`);
    assert.ok(costed, `${pair.name}: the route with the default turn cost exists`);
    assert.deepEqual(free.lanes.map((l) => l.id), pair.lanes, `${pair.name}: turnCost 0 keeps the recorded lane ids`);
    assert.ok(
      costed.turns <= free.turns,
      `${pair.name}: ${costed.turns} turns at the default against ${free.turns} with no turn cost`,
    );
    assert.ok(
      costed.length <= free.length * 1.02,
      `${pair.name}: ${costed.length.toFixed(2)} m at the default against ${free.length.toFixed(2)} m with no turn cost`,
    );
  }
});
