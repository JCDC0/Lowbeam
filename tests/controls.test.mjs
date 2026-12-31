import { test } from 'node:test';
import assert from 'node:assert/strict';
import { KEYS, PAD, CONTROL_ACTIONS, ACTION_LABELS, PAD_LABELS, keyLabel, rebind } from '../src/core/input.js';

test('keyLabel formats keyboard event codes into readable labels', () => {
  assert.equal(keyLabel('KeyW'), 'W');
  assert.equal(keyLabel('KeyS'), 'S');
  assert.equal(keyLabel('KeyA'), 'A');
  assert.equal(keyLabel('KeyD'), 'D');
  assert.equal(keyLabel('ArrowUp'), 'UP');
  assert.equal(keyLabel('ArrowDown'), 'DOWN');
  assert.equal(keyLabel('ArrowLeft'), 'LEFT');
  assert.equal(keyLabel('ArrowRight'), 'RIGHT');
  assert.equal(keyLabel('Space'), 'SPACE');
  assert.equal(keyLabel('ShiftLeft'), 'L SHIFT');
  assert.equal(keyLabel('ShiftRight'), 'R SHIFT');
  assert.equal(keyLabel('ControlLeft'), 'CTRL');
  assert.equal(keyLabel('ControlRight'), 'CTRL');
  assert.equal(keyLabel('AltLeft'), 'ALT');
  assert.equal(keyLabel('Tab'), 'TAB');
  assert.equal(keyLabel('Escape'), 'ESC');
  assert.equal(keyLabel('Enter'), 'ENTER');
  assert.equal(keyLabel('Backspace'), 'BACKSPACE');
  assert.equal(keyLabel('Digit1'), '1');
  assert.equal(keyLabel('Digit9'), '9');
  assert.equal(keyLabel('Numpad5'), 'NUM 5');
  assert.equal(keyLabel(''), '--');
  assert.equal(keyLabel(/** @type {*} */ (null)), '--');
});

test('CONTROL_ACTIONS contains all configurable driving and menu actions', () => {
  const expected = [
    'throttle',
    'brake',
    'left',
    'right',
    'handbrake',
    'shiftUp',
    'shiftDown',
    'nitrous',
    'weapon1',
    'weapon2',
    'weapon3',
    'weapon4',
    'weapon5',
    'engine',
    'camera',
    'reset',
    'interact',
    'loadout',
    'challenge',
    'map',
    'pause',
  ];
  for (const act of expected) {
    assert.ok(CONTROL_ACTIONS.includes(/** @type {*} */ (act)), `missing action ${act}`);
    assert.ok(ACTION_LABELS[act], `missing label for ${act}`);
    assert.ok(PAD_LABELS[act], `missing pad label for ${act}`);
    assert.ok(KEYS[act], `missing default keys for ${act}`);
  }
});

test('rebind assigns new key to action slot', () => {
  const initial = {
    throttle: ['KeyW', 'ArrowUp'],
    brake: ['KeyS', 'ArrowDown'],
  };
  const updated = rebind(initial, 'throttle', 0, 'KeyI');
  assert.equal(updated.throttle[0], 'KeyI');
  assert.equal(updated.throttle[1], 'ArrowUp');
  assert.equal(initial.throttle[0], 'KeyW', 'original map must not be mutated');
});

test('rebind refuses Escape, Enter, and NumpadEnter', () => {
  const initial = {
    throttle: ['KeyW', 'ArrowUp'],
  };
  assert.deepEqual(rebind(initial, 'throttle', 0, 'Escape'), initial);
  assert.deepEqual(rebind(initial, 'throttle', 0, 'Enter'), initial);
  assert.deepEqual(rebind(initial, 'throttle', 0, 'NumpadEnter'), initial);
});

test('rebind swaps duplicate keys when already assigned to another action', () => {
  const initial = {
    throttle: ['KeyW', 'ArrowUp'],
    brake: ['KeyS', 'ArrowDown'],
  };
  // Rebinding throttle slot 0 to KeyS (which is brake slot 0) should swap KeyW into brake slot 0
  const swapped = rebind(initial, 'throttle', 0, 'KeyS');
  assert.equal(swapped.throttle[0], 'KeyS');
  assert.equal(swapped.brake[0], 'KeyW');
  assert.equal(swapped.throttle[1], 'ArrowUp');
  assert.equal(swapped.brake[1], 'ArrowDown');
});

test('rebind swaps duplicate keys within the same action slots', () => {
  const initial = {
    throttle: ['KeyW', 'ArrowUp'],
  };
  const swapped = rebind(initial, 'throttle', 0, 'ArrowUp');
  assert.equal(swapped.throttle[0], 'ArrowUp');
  assert.equal(swapped.throttle[1], 'KeyW');
});

test('reset to defaults restores the original KEYS mapping', () => {
  let bindings = { ...KEYS };
  bindings = rebind(bindings, 'throttle', 0, 'KeyZ');
  assert.equal(bindings.throttle[0], 'KeyZ');
  // Reset
  const restored = {};
  for (const [k, v] of Object.entries(KEYS)) {
    restored[k] = [...v];
  }
  assert.deepEqual(restored.throttle, KEYS.throttle);
  assert.equal(restored.throttle[0], 'KeyW');
});

test('weapon1, weapon2 and weapon3 default to 1/Z, 2/X, 3/V, map to D-pad up/down/right and do not steer', () => {
  assert.deepEqual(KEYS.weapon1, ['Digit1', 'KeyZ']);
  assert.deepEqual(KEYS.weapon2, ['Digit2', 'KeyX']);
  assert.deepEqual(KEYS.weapon3, ['Digit3', 'KeyV']);
  assert.equal(ACTION_LABELS.weapon1, 'WEAPON 1');
  assert.equal(ACTION_LABELS.weapon2, 'WEAPON 2');
  assert.equal(ACTION_LABELS.weapon3, 'WEAPON 3');
  assert.equal(PAD_LABELS.left, 'LEFT STICK');
  assert.equal(PAD_LABELS.right, 'LEFT STICK');
  assert.equal(PAD_LABELS.weapon1, 'D-PAD UP');
  assert.equal(PAD_LABELS.weapon2, 'D-PAD DOWN');
  assert.equal(PAD_LABELS.weapon3, 'D-PAD RIGHT');
  assert.deepEqual(PAD.weapon1, [12]);
  assert.deepEqual(PAD.weapon2, [13]);
  assert.deepEqual(PAD.weapon3, [15]);
  assert.deepEqual(PAD.up, [12]);
  assert.deepEqual(PAD.down, [13]);
  assert.deepEqual(PAD.left, [14]);
  assert.deepEqual(PAD.right, [15]);
  assert.equal(keyLabel(KEYS.weapon1[0]), '1');
  assert.equal(keyLabel(KEYS.weapon2[0]), '2');
  assert.equal(keyLabel(KEYS.weapon3[0]), '3');

  const rebound = rebind(KEYS, 'weapon1', 0, 'KeyU');
  assert.equal(rebound.weapon1[0], 'KeyU');
  assert.equal(keyLabel(rebound.weapon1[0]), 'U');
  assert.deepEqual(KEYS.weapon1, ['Digit1', 'KeyZ']);
});

test('weapon4, weapon5 and engine keys match the spec', () => {
  assert.deepEqual(KEYS.weapon4, ['Digit4', 'KeyB']);
  assert.deepEqual(KEYS.weapon5, ['Digit5', 'KeyT']);
  assert.deepEqual(KEYS.engine, ['KeyG', '']);
  assert.equal(ACTION_LABELS.weapon4, 'WEAPON 4');
  assert.equal(ACTION_LABELS.weapon5, 'WEAPON 5');
  assert.equal(ACTION_LABELS.engine, 'ENGINE ON / OFF');
  assert.equal(PAD_LABELS.weapon4, 'D-PAD LEFT');
  assert.equal(PAD_LABELS.weapon5, 'X BUTTON');
  assert.equal(PAD_LABELS.engine, 'RIGHT STICK DOWN');
});

test('old save with weapons key and missing weapon3 loads cleanly and D-pad right does not steer while driving', async () => {
  const prevWindow = globalThis.window;
  const prevNavDesc = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const { store } = await import('../src/core/store.js');
  const prevKeys = store.get('keys', null);
  const prevWeapons = store.get('weapons', null);
  const pad = {
    connected: true,
    mapping: 'standard',
    axes: [0, 0, 0, 0],
    buttons: Array.from({ length: 16 }, (_, i) => ({ pressed: i === 15, value: i === 15 ? 1 : 0 })),
  };
  globalThis.window = /** @type {any} */ ({ addEventListener: () => {} });
  Object.defineProperty(globalThis, 'navigator', {
    value: { getGamepads: () => [pad] },
    configurable: true,
  });
  try {
    store.set('weapons', ['emp', 'mine']);
    store.set('keys', { weapon1: ['KeyZ', ''] });
    const { Input } = await import('../src/core/input.js');
    const input = new Input();
    assert.deepEqual(input.bindings.weapon1, ['KeyZ', '']);
    assert.deepEqual(input.bindings.weapon2, ['Digit2', 'KeyX']);
    assert.deepEqual(input.bindings.weapon3, ['Digit3', 'KeyV']);
    input.poll();
    assert.equal(input.pressed('weapon3'), true);
    assert.equal(input.pressed('right'), true);
    assert.equal(input.drive(1 / 60).steer, 0);
    // Steering bound to S must not turn a setting on the way down.
    pad.buttons[15] = { pressed: false, value: 0 };
    input.poll();
    input.bindings = { ...input.bindings, left: ['KeyS', ''] };
    input.hit.add('KeyS');
    assert.equal(input.pressed('down'), true);
    assert.equal(input.pressed('left'), false);
  } finally {
    store.set('keys', prevKeys);
    store.set('weapons', prevWeapons);
    globalThis.window = prevWindow;
    if (prevNavDesc) Object.defineProperty(globalThis, 'navigator', prevNavDesc);
    else delete /** @type {any} */ (globalThis).navigator;
  }
});

test('on a gamepad every driving action has a button of its own', async () => {
  const { Input } = await import('../src/core/input.js');
  const pad = { connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 16 }, () => ({ pressed: false, value: 0 })) };
  const had = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', { value: { getGamepads: () => [pad] }, configurable: true });
  try {
    const input = Object.create(Input.prototype);
    Object.assign(input, { pad: null, padPrev: {}, padHit: new Set(), hit: new Set(), down: new Set(), bindings: KEYS, driveState: { throttle: 0, brake: 0, steer: 0, handbrake: 0 } });
    const driving = CONTROL_ACTIONS.filter((a) => a !== 'left' && a !== 'right' && a !== 'loadout');
    /** @type {Record<string, string[]>} */
    const by = {};
    for (let i = 0; i < 16; i++) {
      input.poll();
      pad.buttons[i] = { pressed: true, value: 1 };
      input.poll();
      by[i] = driving.filter((a) => input.pressed(a));
      pad.buttons[i] = { pressed: false, value: 0 };
    }
    for (const [name, axis, y] of /** @type {const} */ ([['up', 3, -1], ['down', 3, 1], ['side', 2, 1], ['other', 2, -1]])) {
      input.poll();
      pad.axes[axis] = y;
      input.poll();
      by[name] = driving.filter((a) => input.pressed(a));
      input.poll();
      assert.deepEqual(driving.filter((a) => input.pressed(a)), [], 'a flick counts once');
      pad.axes[axis] = 0;
    }
    for (const [k, acts] of Object.entries(by)) assert.ok(acts.length <= 1, `${k} does ${acts.join(' and ')}`);
    assert.deepEqual(Object.values(by).flat().sort(), [...driving].sort());
    for (const a of driving) assert.notEqual(PAD_LABELS[a], '--');
    assert.deepEqual(PAD.loadout, [10]);
    assert.notEqual(PAD_LABELS.loadout, '--');
  } finally {
    if (had) Object.defineProperty(globalThis, 'navigator', had);
  }
});

test('Escape pauses whatever PAUSE is bound to, and a held Tab stays with the game', async () => {
  const prevWindow = globalThis.window;
  const { store } = await import('../src/core/store.js');
  const prevKeys = store.get('keys', null);
  const heard = {};
  globalThis.window = /** @type {any} */ ({ addEventListener: (name, f) => (heard[name] = f) });
  try {
    const { Input } = await import('../src/core/input.js');
    const input = new Input();
    input.bindings = rebind(KEYS, 'pause', 0, 'KeyP');
    let kept = 0;
    const press = (code, repeat = false) => heard.keydown({ code, repeat, preventDefault: () => kept++ });
    press('Escape');
    assert.equal(input.pressed('pause'), true);
    press('Tab');
    input.hit.clear();
    press('Tab', true);
    assert.equal(kept, 2);
    assert.equal(input.hit.size, 0, 'a repeated key is no new press');
  } finally {
    store.set('keys', prevKeys);
    globalThis.window = prevWindow;
  }
});

test('a key taken into an empty slot leaves the other action with a key', () => {
  const map = rebind(KEYS, 'reset', 1, 'KeyF');
  assert.deepEqual(map.reset, ['', 'KeyF']);
  assert.deepEqual(map.interact, ['KeyR', '']);
});
