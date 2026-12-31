/**
 * Keys as buttons in the texts (Jc, 0.96.2). A text names what the player does, `HOLD {interact} REFUEL`, and `withCaps` draws the key that
 * is bound to it: a square cap, or the gamepad's own button while the player holds one. Every cap on the page changes when the player
 * takes up the other (`refreshCaps`).
 */

import { KEYS, keyLabel } from '../core/input.js';

/** What the menus are moved by, whatever the player bound to steering. @type {Record<string, string>} */
const FIXED = { up: 'ArrowUp', down: 'ArrowDown', menuLeft: 'ArrowLeft', menuRight: 'ArrowRight', confirm: 'Enter', back: 'Escape', tuning: 'KeyT', sell: 'KeyX' };

/**
 * The gamepad's button for each action (`PAD` and the flicks of the right stick in input.js): a face button by its letter, a shoulder by its
 * name, `d:` the cross and `L:`, `R:` a stick with the way it is pushed.
 * @type {Record<string, string>}
 */
export const PAD_CAPS = {
  throttle: 'RT', brake: 'LT', left: 'L:side', right: 'L:side', handbrake: 'A', shiftUp: 'RB', shiftDown: 'LB', nitrous: 'L3',
  weapon1: 'd:up', weapon2: 'd:down', weapon3: 'd:right', weapon4: 'd:left', weapon5: 'X',
  engine: 'R:down', reset: 'R:up', bonus: 'R:right', reject: 'R:left', camera: 'Y', interact: 'B', loadout: 'L3', challenge: 'R3', map: 'BACK', pause: 'START',
  up: 'd:up', down: 'd:down', menuLeft: 'd:left', menuRight: 'd:right', confirm: 'A', back: 'B', tuning: 'Y', sell: 'X',
};

const TURN = { up: 0, right: 90, down: 180, left: 270 };

/** Whose keys are drawn. @type {{ bindings: Record<string, string[]>, usingPad: boolean }} */
let source = { bindings: KEYS, usingPad: false };

/** @param {string} t */
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] ?? c);

/** @param {string} action */
const codeOf = (action) => FIXED[action] ?? (source.bindings[action] ?? KEYS[/** @type {keyof typeof KEYS} */ (action)] ?? []).find(Boolean) ?? '';

/** The button of an action in a word, for a canvas or a line of print. @param {string} action */
export const keyName = (action) => (source.usingPad ? (PAD_CAPS[action] ?? '').replace(/^d:/, '').replace(/:.*/, ' STICK').toUpperCase() : keyLabel(codeOf(action)));

/** @param {string} action */
function cap(action) {
  if (!source.usingPad) {
    const code = codeOf(action);
    const way = /^Arrow(Up|Down|Left|Right)$/.exec(code)?.[1].toLowerCase();
    if (!way) return `<kbd class="cap">${esc(keyLabel(code))}</kbd>`;
    return `<kbd class="cap"><svg viewBox="0 0 10 10"><path d="M5 1.6 9 7.6H1z" transform="rotate(${TURN[/** @type {keyof typeof TURN} */ (way)]} 5 5)"/></svg></kbd>`;
  }
  const button = PAD_CAPS[action] ?? '';
  const [part, way] = button.split(':');
  if (!way) return `<kbd class="cap pad${/^[ABXY]$/.test(part) ? ` face ${part.toLowerCase()}` : /^[LR]3$/.test(part) ? ' face' : ''}">${part}</kbd>`;
  const turns = way === 'side' ? [90, 270] : [TURN[/** @type {keyof typeof TURN} */ (way)]];
  if (part === 'd') return `<kbd class="cap pad cross"><svg viewBox="0 0 20 20"><path d="M7 1h6v6h6v6h-6v6H7v-6H1V7h6z"/><path class="on" d="M7 1h6v6l-3 3-3-3z" transform="rotate(${turns[0]} 10 10)"/></svg></kbd>`;
  return `<kbd class="cap pad stick"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="7.5"/>${turns.map((t) => `<path class="on" d="M12 0 15.4 3.6H8.6z" transform="rotate(${t} 12 12)"/>`).join('')}</svg><i>${part}</i></kbd>`;
}

/** @param {string} actions names with spaces between */
const capsIn = (actions) => [...new Set(actions.split(' ').map(cap))].join('');

/** The caps of one or more actions; two that lie on one button of the gamepad are drawn once. @param {string} actions names with spaces between */
export const caps = (actions) => `<span class="caps" data-keys="${actions}">${capsIn(actions)}</span>`;

/** A text as HTML, its `{action}` drawn as caps. @param {string} text */
export const withCaps = (text) => esc(text).replace(/\{([\w ]+)\}/g, (_, actions) => caps(actions));

/** The line of keys at a menu's foot. @param {[string, string][]} list actions and what they do */
export const hints = (list) => list.map(([actions, what]) => `<span class="hint">${caps(actions)}${esc(what)}</span>`).join('');

/** Draws every cap on the page anew, after the player changed a key or took up the gamepad. */
export function refreshCaps() {
  for (const el of /** @type {NodeListOf<HTMLElement>} */ (document.querySelectorAll('.caps'))) el.innerHTML = capsIn(el.dataset.keys ?? '');
}

/** Takes the keys from the game's input from now on. @param {import('../core/input.js').Input} input */
export function followKeys(input) {
  source = input;
  input.onKeys = refreshCaps;
}
