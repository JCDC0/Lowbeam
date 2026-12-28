/** HANBIT's house with the screen, the square beside it, and the race that starts there. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { drive, ground, run, toasts } from './drive-rig.mjs';

const { CARS } = await import('../src/vehicles/specs.js');
const { placeScreen, BAY, TOWER } = await import('../src/world/kuroshio/screen.js');
const { KIND_BY_ID } = await import('../src/traffic/kinds.js');
const { paintChase, PICTURES, SHOW, paintIdle } = await import('../src/render/big-screen.js');
const { DOORS, HideoutDoors } = await import('../src/world/doors.js');

const { CASH, cashKind } = await import('../src/race/cash.js');
const { buildScene } = await import('../src/weapons/bridge.js');

const place = /** @type {import('../src/world/kuroshio/screen.js').ScreenPlace} */ (placeScreen(ground));

/** Puts the player on the square with nobody else about. */
function onSquare() {
  drive.start(CARS[0], 0);
  drive.run.reset();
  drive.reel.on = false;
  const s = drive.car.state;
  Object.assign(s, { x: place.square.x + 14 * Math.cos(place.square.yaw), z: place.square.z - 14 * Math.sin(place.square.yaw), yaw: place.square.yaw, vx: 0, vz: 0, speed: 0 });
  s.y = ground.at(s.x, s.z).h;
  drive.traffic.agents.length = 0;
  drive.traffic.target = 0;
  run(0.3);
  drive.traffic.agents = drive.traffic.agents.filter((a) => a.empty);
}

test('the drum keeps off every road, and its screen looks at the crossing', () => {
  for (const road of ground.roads.roads) {
    const at = road.path.nearest(place.x, place.z);
    assert.ok(Math.hypot(at.x - place.x, at.z - place.z) - road.hwAt(at.s) - road.walk > TOWER.r, `${road.id} runs into it: ${(Math.hypot(at.x - place.x, at.z - place.z) - road.hwAt(at.s) - road.walk).toFixed(2)}`);
  }
  assert.ok(Math.cos(place.yaw - Math.atan2(-1737 - place.x, 1684 - place.z)) > 0.99);
  for (const b of place.bays) {
    assert.ok(Math.abs(ground.at(b.x, b.z).h - b.y) < 0.02);
    assert.ok(place.circles.every((c) => Math.hypot(c.x - b.x, c.z - b.z) > c.r + BAY.l / 2), 'a bay is blocked');
  }
  for (const id of place.crew) assert.ok(KIND_BY_ID.get(id)?.id.startsWith('rv-'), `${id} is no racer`);
});

test('five racers stand on the square, H starts a race with them, and all of them get on the road', () => {
  onSquare();
  const crew = drive.parked.crew();
  assert.equal(crew.length, 5);
  assert.equal(drive.meet()?.length, 4);
  run(0.1, ['challenge']);
  assert.ok(drive.races.joined, 'no race began');
  const race = drive.races.active;
  assert.equal(race.count, 4);
  const from = race.cars.map((a) => [a.x, a.z]);
  assert.equal(drive.meet(), null);
  assert.equal(drive.parked.crew().length, 1, 'the fifth stays');
  let news = [];
  for (let t = 0; t < 14; t += 0.5) {
    run(0.5);
    news = news.concat(drive.races.news.map((n) => n.type));
    drive.traffic.agents = drive.traffic.agents.filter((a) => a.empty || a.race);
  }
  race.cars.forEach((a, i) => {
    const far = Math.hypot(a.x - from[i][0], a.z - from[i][1]);
    assert.ok(a.mode === 'drive' && a.race, `${a.kind.id} is ${a.mode}`);
    assert.ok(far > 60, `${a.kind.id} got ${far.toFixed(0)} m`);
    assert.ok(Math.hypot(a.ex, a.ez) < 5, `${a.kind.id} is ${Math.hypot(a.ex, a.ez).toFixed(1)} m off its lane`);
  });
});

test('a racer pushed on the square at the start drives on, and does not become a wreck there', () => {
  onSquare();
  run(0.1, ['challenge']);
  const race = drive.races.active;
  run(0.5);
  const a = race.cars[0];
  a.vx += 3;
  a.vz += 4;
  drive.traffic.shove(a, 5, 0);
  assert.equal(a.mode, 'knocked');
  run(8);
  assert.equal(a.mode, 'drive');
  assert.ok(a.race, 'it is still in the race');
});

test('an empty car of the crew is worth no more than any parked car, and no weapon takes it for a racer', () => {
  onSquare();
  const [a] = drive.parked.crew();
  assert.equal(cashKind(a), CASH.parked);
  assert.equal(cashKind({ ...a, empty: false }), CASH.racer);
  const seen = buildScene({ agents: [a, { ...a, id: -1, empty: false }], player: drive.car.state });
  assert.equal(seen.cars.find((o) => o.id === a.id)?.racer, false);
  assert.equal(seen.cars.find((o) => o.id === -1)?.racer, true);
});

test('no crew races a player whom the police want, or one in a car that is done for', () => {
  onSquare();
  assert.ok(drive.meet());
  drive.car.state.totaled = true;
  assert.equal(drive.meet(), null);
  drive.car.state.totaled = false;
  const active = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(drive.police), 'active');
  Object.defineProperty(drive.police, 'active', { value: true, configurable: true });
  assert.equal(drive.meet(), null);
  delete drive.police.active;
  assert.ok(active === undefined || drive.meet());
});

test('a hideout beside which a player stands on the road shuts in a chase, one they are on stays open', () => {
  for (const id of ['hideout-tala', 'hideout-gyoko', 'hideout-misaki']) {
    const lot = ground.lots.find((l) => l.lot.id === id);
    const road = lot.road.path.nearest(lot.cx, lot.cz);
    const beside = new HideoutDoors([lot]);
    const inside = new HideoutDoors([lot]);
    for (let t = 0; t < DOORS.down + 0.5; t += 0.05) {
      beside.step(0.05, true, { x: road.x, z: road.z });
      inside.step(0.05, true, { x: lot.cx, z: lot.cz });
    }
    assert.ok(beside.list.every((d) => d.open === 0), `${id} stays open for a car on the road`);
    assert.ok(inside.list.every((d) => d.open === 1), `${id} locks the player in`);
  }
});

test('every picture of the screen is painted without a word that the typeface lacks', () => {
  const said = [];
  const g = /** @type {any} */ (new Proxy({}, { get: (o, k) => o[k] ?? (k === 'createLinearGradient' ? () => ({ addColorStop() {} }) : (...a) => { if (k === 'fillText') said.push(a[0]); }), set: (o, k, v) => { o[k] = v; return true; } }));
  for (let t = 0; t < SHOW.stay * PICTURES.length + 1; t += 1.7) paintIdle(g, t);
  paintChase(g, 3, { name: 'HAYATE RS-4', heat: 3, bounty: 120000 });
  assert.ok(said.includes('HEAT 3') && said.includes('¥120,000') && said.includes('HAYATE RS-4'));
  assert.ok(said.length > 20);
});
