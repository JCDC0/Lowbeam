import assert from 'node:assert/strict';
import test from 'node:test';
import { DamageNumbers, MAX_NUMBERS, MERGE_WINDOW, NUMBER_LIFE, TOTALED_LIFE, damageStyle } from '../src/ui/damage-numbers.js';

const idProj = (x, y) => ({ x, y });

test('damage styles scale size, color and rise by hit points and highlight TOTALED', () => {
  const s0 = damageStyle(10);
  const s1 = damageStyle(35);
  const s2 = damageStyle(70);
  const s3 = damageStyle(130);
  const st = damageStyle(0, true);
  assert.ok(s0.size < s1.size && s1.size < s2.size && s2.size < s3.size && s3.size < st.size);
  assert.ok(s0.rise < s1.rise && s1.rise < s2.rise && s2.rise < s3.rise && s3.rise < st.rise);
  assert.equal(new Set([s0.color, s1.color, s2.color, s3.color]).size, 4);
  assert.equal(st.text, 'TOTALED');
  assert.equal(st.life, TOTALED_LIFE);
  assert.equal(s0.life, NUMBER_LIFE);
});

test('hits within 0.4 s on the same car add up in one number and refresh its style and life', () => {
  const dn = new DamageNumbers();
  dn.add({ id: 7, x: 1, y: 2, z: 3, amount: 18 });
  assert.equal(dn.activeCount, 1);
  dn.step(MERGE_WINDOW * 0.5);
  dn.add({ id: 7, x: 2, y: 2, z: 4, amount: 42 });
  assert.equal(dn.activeCount, 1, 'merged into one slot');
  const n = dn.sample(idProj);
  assert.equal(n, 1);
  assert.equal(dn.drawn[0].text, '60');
  assert.equal(dn.drawn[0].size, damageStyle(60).size);
  assert.equal(dn.drawn[0].color, damageStyle(60).color);
  assert.equal(dn.drawn[0].x, 2 + ((Math.abs(7 * 7) % 5) - 2) * 7);

  dn.step(MERGE_WINDOW + 0.05);
  dn.add({ id: 7, x: 2, y: 2, z: 4, amount: 12 });
  assert.equal(dn.activeCount, 2, 'after 0.4 s a new number starts');
});

test('TOTALED is spawned once per car above the hit number and outlives regular numbers', () => {
  const dn = new DamageNumbers();
  dn.add({ id: 3, x: 0, y: 2, z: 0, amount: 65, totaled: true });
  dn.add({ id: 3, x: 0, y: 2, z: 0, amount: 0, totaled: true });
  assert.equal(dn.activeCount, 2, 'one number and one TOTALED, never duplicate TOTALED');
  const count = dn.sample((x, y) => ({ x, y }));
  assert.equal(count, 2);
  const num = dn.drawn.slice(0, count).find((d) => !d.totaled);
  const tot = dn.drawn.slice(0, count).find((d) => d.totaled);
  assert.ok(num && tot);
  assert.equal(num.text, '65');
  assert.equal(tot.text, 'TOTALED');
  assert.ok(tot.y > num.y, 'TOTALED rises above the killing hit');

  dn.step(NUMBER_LIFE + 0.05);
  assert.equal(dn.activeCount, 1, 'number faded, TOTALED remains');
  dn.step(TOTALED_LIFE);
  assert.equal(dn.activeCount, 0);
});

test('pool caps at 12 and evicts oldest non-totaled entries first', () => {
  const dn = new DamageNumbers();
  dn.add({ id: 1, x: 0, y: 0, z: 0, amount: 0, totaled: true });
  for (let id = 2; id <= MAX_NUMBERS + 5; id++) {
    dn.step(0.02);
    dn.add({ id, x: id, y: 0, z: 0, amount: 10 + id });
  }
  assert.equal(dn.activeCount, MAX_NUMBERS);
  const count = dn.sample(idProj);
  assert.equal(count, MAX_NUMBERS);
  assert.ok(dn.drawn.slice(0, count).some((d) => d.totaled), 'TOTALED is kept over older plain numbers');
  assert.ok(!dn.drawn.slice(0, count).some((d) => d.text === '12'), 'oldest plain number evicted');
});

test('numbers rise over time, fade near end of life, and are skipped when behind the camera', () => {
  const dn = new DamageNumbers();
  dn.add({ id: 10, x: 0, y: 1, z: 5, amount: 40 });
  dn.add({ id: 11, x: 0, y: 1, z: -5, amount: 40 });
  const c0 = dn.sample((x, y, z) => (z < 0 ? null : { x: 100 + x, y: 200 - y * 10 }));
  assert.equal(c0, 1, 'car behind camera is skipped');
  const y0 = dn.drawn[0].y;
  assert.equal(dn.drawn[0].alpha, 1);

  dn.step(NUMBER_LIFE * 0.5);
  dn.sample((x, y, z) => (z < 0 ? null : { x: 100 + x, y: 200 - y * 10 }));
  assert.ok(dn.drawn[0].y < y0, 'number rises upward on screen');

  dn.step(NUMBER_LIFE * 0.4);
  dn.sample((x, y, z) => (z < 0 ? null : { x: 100 + x, y: 200 - y * 10 }));
  assert.ok(dn.drawn[0].alpha < 1 && dn.drawn[0].alpha > 0, 'fades smoothly near end');

  dn.step(NUMBER_LIFE * 0.2);
  assert.equal(dn.activeCount, 0);
  assert.equal(dn.sample(idProj), 0);
});
