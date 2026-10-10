import { test } from 'node:test';
import assert from 'node:assert/strict';
import { StationBoard, STATION_CAPACITY, BAY_CLEAR, CALL_WAIT, REFILL_EVERY } from '../src/police/stations.js';

const PLAYER = { x: 100, z: 0 };

/** A station with `n` bays standing at (x, z), as drive.js builds them from a lot pad. */
function station(ref, x, z, { n = 3, model = 'police_station' } = {}) {
  return {
    ref,
    x,
    z,
    name: `${ref} POLICE`,
    model,
    bays: Array.from({ length: n }, (_, i) => ({ x: x + (i - 1) * 3, y: 0, z: z + 8, yaw: 0 })),
  };
}

test('the nearest station takes the call and hands out one of its bays', () => {
  const board = new StationBoard([station('far', 900, 0), station('near', 150, 0), station('mid', 500, 0)]);
  const got = board.dispatch(PLAYER);
  assert.equal(got.station.ref, 'near');
  assert.ok(got.bay, 'the unit appears in a bay');
  assert.equal(got.bay.z, 8, 'the bays come from the station it dispatched');
});

test('a station out of stock does not dispatch; the next nearest does', () => {
  const board = new StationBoard([station('near', 150, 0), station('mid', 500, 0)]);
  board.stock('near', 0);
  const got = board.dispatch(PLAYER);
  assert.equal(got.station.ref, 'mid');
  board.stock('mid', 0);
  assert.equal(board.dispatch(PLAYER), null, 'with no stock anywhere the call finds nothing');
});

test('a bay that is occupied is skipped, and a call with none free waits', () => {
  const board = new StationBoard([station('near', 150, 0, { n: 2 })]);
  const first = board.dispatch(PLAYER);
  const second = board.dispatch(PLAYER);
  assert.notEqual(first.bay, second.bay, 'the second car takes the other bay');
  assert.equal(board.dispatch(PLAYER), null, 'with both bays busy the call waits');
  board.update(CALL_WAIT);
  assert.equal(board.dispatch(PLAYER), null, 'and it keeps waiting while the cars stand in them');
  board.update(BAY_CLEAR);
  assert.ok(board.dispatch(PLAYER), 'once a bay has freed the call goes out');
});

test('a bay frees as the dispatched car drives out of it', () => {
  const board = new StationBoard([station('near', 150, 0, { n: 1 })]);
  const first = board.dispatch(PLAYER);
  assert.equal(board.dispatch(PLAYER), null);
  board.update(BAY_CLEAR - 0.2);
  assert.equal(board.dispatch(PLAYER), null, 'the car is still in its bay');
  board.update(1);
  const again = board.dispatch(PLAYER);
  assert.ok(again, 'the bay is free once the car has left');
  assert.deepEqual(again.bay, first.bay);
});

test('stock falls as it dispatches and refills one car a minute', () => {
  const board = new StationBoard([station('near', 150, 0)]);
  const before = board.stockOf('near');
  board.dispatch(PLAYER);
  assert.equal(board.stockOf('near'), before - 1, 'the call takes a car out of stock');
  board.update(REFILL_EVERY - 1);
  assert.equal(board.stockOf('near'), before - 1, 'not a minute yet');
  board.update(2);
  assert.equal(board.stockOf('near'), before, 'one car a minute while it is idle');
  board.update(REFILL_EVERY * 5);
  assert.equal(board.stockOf('near'), before, 'and never past its capacity');
});

test('a car put away returns to the nearest station stock, capped at capacity', () => {
  const board = new StationBoard([station('near', 150, 0), station('mid', 500, 0)]);
  board.stock('near', 1);
  const home = board.homeFor(180, 10);
  assert.equal(home.ref, 'near', 'the nearest station takes the car back');
  board.stow(home.ref);
  assert.equal(board.stockOf('near'), 2);
  for (let i = 0; i < 8; i++) board.stow(home.ref);
  assert.equal(board.stockOf('near'), STATION_CAPACITY.police_station, 'and it stops at capacity');
});

test('the HQ holds twelve cars, a district station six', () => {
  const board = new StationBoard([station('hq', 0, 0, { n: 5, model: 'police_hq' }), station('post', 300, 0)]);
  assert.equal(board.stockOf('hq'), 12);
  assert.equal(board.stockOf('post'), 6);
  for (let i = 0; i < 12; i++) {
    board.update(1);
    assert.ok(board.dispatch(PLAYER), `dispatch ${i + 1} of the HQ's twelve`);
  }
  board.update(1);
  assert.equal(board.dispatch(PLAYER).station.ref, 'post', 'with the HQ dry the district station answers');
});

test('the resupply station is the nearest with stock and a free bay', () => {
  const board = new StationBoard([station('far', 900, 0), station('near', 150, 0)]);
  assert.equal(board.pick(PLAYER).ref, 'near');
  board.stock('near', 0);
  assert.equal(board.pick(PLAYER).ref, 'far');
  board.stock('far', 0);
  assert.equal(board.pick(PLAYER), null);
});
