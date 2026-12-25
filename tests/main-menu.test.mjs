import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

globalThis.window ??= globalThis;
globalThis.localStorage ??= { getItem: () => null, setItem() {} };
const { moveMenu } = await import('../src/ui/main-menu.js');
const { LOAD_STEPS, loadingScreen } = await import('../src/ui/menus.js');

test('the main menu runs through the tabs and the bars, and changes a value only on a bar that has one', () => {
  const bars = [{}, { step() {} }];
  assert.deepEqual(moveMenu({ tab: 0, row: 0 }, 'down', bars), { tab: 0, row: 1 });
  assert.deepEqual(moveMenu({ tab: 0, row: 1 }, 'down', bars), { tab: 0, row: -1 }, 'past the last bar the tabs');
  assert.deepEqual(moveMenu({ tab: 0, row: 0 }, 'up', bars), { tab: 0, row: -1 });
  assert.deepEqual(moveMenu({ tab: 0, row: -1 }, 'up', bars), { tab: 0, row: 1 });
  assert.deepEqual(moveMenu({ tab: 0, row: 1 }, 'left', bars), { tab: 0, row: 1, by: -1 });
  assert.deepEqual(moveMenu({ tab: 0, row: 0 }, 'right', bars), { tab: 1, row: -1 });
  assert.deepEqual(moveMenu({ tab: 0, row: -1 }, 'left', bars), { tab: 3, row: -1 });
});

test('the loading bar only goes forward, ends full, and knows every step the world names', () => {
  const world = readFileSync(new URL('../src/world/world.js', import.meta.url), 'utf8');
  const named = [...world.matchAll(/await step\('([^']+)'\)/g)].map((m) => m[1]);
  assert.deepEqual(LOAD_STEPS.map(([label]) => label), [...named, 'STARTING THE ENGINE']);

  const parts = {};
  const el = () => ({ style: {}, classList: { toggle() {} }, querySelector: (q) => (parts[q] ??= el()), appendChild() {} });
  const before = globalThis.document;
  globalThis.document = /** @type {any} */ ({ createElement: el });
  try {
    const loading = loadingScreen(/** @type {any} */ (el()));
    const at = () => Number(/-?[\d.]+/.exec(parts['.load-bar i'].style.transform)[0]);
    let last = -100;
    for (const [label] of LOAD_STEPS) {
      loading.step(label);
      assert.ok(at() > last, label);
      last = at();
    }
    assert.equal(last, 0);
    loading.step(LOAD_STEPS[0][0]);
    assert.ok(at() < -50, 'a second try starts again');
  } finally {
    globalThis.document = before;
  }
});
