/** Keys drawn as buttons in the texts (`src/ui/keycap.js`). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { CONTROL_ACTIONS, KEYS, PAD } from '../src/core/input.js';
import { PAD_CAPS, caps, followKeys, hints, keyName, withCaps } from '../src/ui/keycap.js';

const plain = (html) => html.replace(/<svg.*?<\/svg>/g, '^').replace(/<[^>]+>/g, '');
const keys = { bindings: { ...KEYS }, usingPad: false, onKeys: null };

test('a text shows the key that is bound, and the button of the gamepad while the player holds one', () => {
  followKeys(/** @type {any} */ (keys));
  assert.equal(plain(withCaps('HOLD {interact} REFUEL')), 'HOLD F REFUEL');
  keys.bindings.interact = ['KeyJ', ''];
  assert.equal(plain(withCaps('HOLD {interact} REFUEL')), 'HOLD J REFUEL');
  assert.equal(keyName('interact'), 'J');
  keys.usingPad = true;
  assert.equal(plain(withCaps('HOLD {interact} REFUEL')), 'HOLD B REFUEL');
  assert.equal(plain(caps('throttle left brake right')), 'RT^LLT', 'the stick is drawn once for both ways');
  assert.equal(keyName('weapon1'), 'UP');
  keys.usingPad = false;
  keys.bindings = { ...KEYS };
  assert.equal(plain(caps('throttle left brake right')), 'WASD');
  assert.equal(plain(hints([['up down', 'ROW'], ['back', 'BACK']])), '^^ROWESCBACK');
});

test('names in a text stay text', () => {
  assert.equal(withCaps('A <b> & "C"'), 'A &lt;b&gt; &amp; &quot;C&quot;');
});

test('every action has a button on the gamepad, the one it is read from', () => {
  const face = { A: 0, B: 1, X: 2, Y: 3, LB: 4, RB: 5, LT: 6, RT: 7, BACK: 8, START: 9, L3: 10, R3: 11, 'd:up': 12, 'd:down': 13, 'd:left': 14, 'd:right': 15 };
  for (const a of CONTROL_ACTIONS) {
    assert.ok(PAD_CAPS[a], a);
    if (PAD_CAPS[a] in face) assert.ok(PAD[a].includes(face[PAD_CAPS[a]]), a);
    else assert.match(PAD_CAPS[a], /^[LR]:(side|up|down|left|right)$/, a);
  }
});

test('every {action} in the game\'s texts is one', () => {
  const src = fs.readFileSync(new URL('../src/drive.js', import.meta.url), 'utf8');
  const named = [...src.matchAll(/(?<!\$)\{([a-z]\w*(?: [a-z]\w*)*)\}(?= |  )/g)].map((m) => m[1]).filter((n) => /\{/.test(src) && src.includes(`{${n}} `) && new RegExp(`['\`n]\\{${n}\\} |HOLD \\{${n}\\}`).test(src));
  assert.ok(named.length > 10, String(named.length));
  for (const n of named) for (const a of n.split(' ')) assert.ok(a in KEYS, n);
});
