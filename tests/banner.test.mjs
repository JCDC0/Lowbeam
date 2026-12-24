import { mock, test } from 'node:test';
import assert from 'node:assert/strict';

test('banners that come together are all shown, one after the other', async () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  let now = 0;
  mock.method(performance, 'now', () => now);
  const before = globalThis.document;
  const el = () => ({ textContent: '', style: { setProperty() {} }, dataset: {}, offsetWidth: 0, classList: { add() {}, remove() {} }, querySelector(q) { return (this[q] ??= el()); }, appendChild() {} });
  const made = [];
  globalThis.window ??= globalThis;
  globalThis.localStorage ??= { getItem: () => null, setItem() {} };
  globalThis.document = { createElement: () => (made.push(el()), made.at(-1)) };
  try {
    const { bannerer } = await import('../src/ui/menus.js');
    const banner = bannerer(el());
    const head = made.at(-1).querySelector('b');
    const pass = (ms) => {
      now += ms;
      mock.timers.tick(ms);
    };
    banner('BUSTED', { sub: 'FINE ¥30,000', seconds: 5 });
    banner('JOB LOST');
    banner('TOTALED');
    assert.equal(head.textContent, 'BUSTED');
    pass(1200);
    assert.equal(head.textContent, 'JOB LOST');
    pass(1200);
    assert.equal(head.textContent, 'TOTALED');
    pass(5000);
    banner('DELIVERED');
    assert.equal(head.textContent, 'DELIVERED', 'at once when nothing else is there');
  } finally {
    globalThis.document = before;
    mock.reset();
  }
});

test('every heat level has a color of its own, and none past the ends', async () => {
  const { heatColor } = await import('../src/police/heat.js');
  const all = Array.from({ length: 10 }, (_, i) => heatColor(i + 1));
  assert.equal(new Set(all).size, 10);
  assert.equal(heatColor(0), all[0]);
  assert.equal(heatColor(4.9), all[3]);
  assert.equal(heatColor(40), all[9]);
});
