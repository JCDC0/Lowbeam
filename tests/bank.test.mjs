import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BountyBank, STREAK } from '../src/race/bank.js';

test('escapes in a row carry more each time, up to the last multiplier', () => {
  const bank = new BountyBank();
  const added = [];
  for (let i = 0; i < STREAK.length + 1; i++) added.push(bank.escape(10000));
  assert.deepEqual(added, [10000, 15000, 20000, 25000, 30000, 30000]);
  assert.equal(bank.carried, 130000);
});

test('taking the money pays it once and starts the streak again', () => {
  const bank = new BountyBank();
  bank.escape(10000);
  bank.escape(10000);
  assert.equal(bank.take(), 25000);
  assert.equal(bank.take(), 0);
  assert.equal(bank.multiplier, 1);
});

test('what is at risk survives a reload, and a broken save starts empty', () => {
  const bank = new BountyBank();
  bank.escape(12345);
  const again = new BountyBank(JSON.parse(JSON.stringify(bank.save())));
  assert.equal(again.carried, 12345);
  assert.equal(again.multiplier, 1.5);
  for (const bad of [null, 5, {}, { carried: NaN, escapes: 1 }, { carried: -5, escapes: 1 }, { carried: 10, escapes: 'x' }]) {
    assert.equal(new BountyBank(bad).carried, 0);
  }
});
