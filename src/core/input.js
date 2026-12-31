/**
 * Keyboard and gamepad input. Menus read one-shot actions (`pressed`), driving reads
 * `drive(dt)`: ramped keyboard axes or the gamepad triggers and stick. Call `poll()`
 * once at the start of every frame and `endFrame()` at the end.
 */

import { approach } from './mathx.js';
import { store } from './store.js';

/** Default keyboard codes for each action. */
export const KEYS = {
  throttle: ['KeyW', 'ArrowUp'],
  brake: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  handbrake: ['Space', ''],
  shiftUp: ['ShiftLeft', 'KeyE'],
  // Not Ctrl: with W, the throttle, it closes the browser's tab, which no page can prevent.
  shiftDown: ['KeyQ', ''],
  nitrous: ['KeyN', 'ShiftRight'],
  weapon1: ['Digit1', 'KeyZ'],
  weapon2: ['Digit2', 'KeyX'],
  weapon3: ['Digit3', 'KeyV'],
  weapon4: ['Digit4', 'KeyB'],
  weapon5: ['Digit5', 'KeyT'],
  engine: ['KeyG', ''],
  camera: ['KeyC', ''],
  reset: ['KeyR', ''],
  interact: ['KeyF', ''],
  loadout: ['KeyI', ''],
  challenge: ['KeyH', ''],
  bonus: ['KeyU', ''],
  reject: ['KeyJ', ''],
  map: ['Tab', ''],
  pause: ['Escape', ''],
  confirm: ['Enter', 'NumpadEnter'],
  back: ['Escape', 'Backspace'],
  up: ['ArrowUp', 'KeyW'],
  down: ['ArrowDown', 'KeyS'],
};

/** The actions of the menus. Left and right steer too, but the drive reads the bindings itself. */
const MENU_ACTIONS = new Set(['up', 'down', 'left', 'right', 'confirm', 'back']);

/** The configurable actions in the controls menu. */
export const CONTROL_ACTIONS = /** @type {const} */ ([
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
  'bonus',
  'reject',
  'map',
  'pause',
]);

/** Display names for configurable actions. */
export const ACTION_LABELS = {
  throttle: 'THROTTLE',
  brake: 'BRAKE / REVERSE',
  left: 'STEER LEFT',
  right: 'STEER RIGHT',
  handbrake: 'HANDBRAKE',
  shiftUp: 'SHIFT UP',
  shiftDown: 'SHIFT DOWN',
  nitrous: 'NITROUS',
  weapon1: 'WEAPON 1',
  weapon2: 'WEAPON 2',
  weapon3: 'WEAPON 3',
  weapon4: 'WEAPON 4',
  weapon5: 'WEAPON 5',
  engine: 'ENGINE ON / OFF',
  camera: 'CYCLE CAMERA',
  reset: 'RESET / TOW',
  interact: 'USE / JOB / REFUEL',
  loadout: 'LOADOUT / SHOP',
  challenge: 'RACE / DUEL',
  bonus: 'TAKE FROM THE BOX',
  reject: 'LEAVE IT',
  map: 'TACTICAL MAP',
  pause: 'PAUSE',
};

/** Read-only gamepad button labels for each action. */
export const PAD_LABELS = {
  throttle: 'RIGHT TRIGGER [RT]',
  brake: 'LEFT TRIGGER [LT]',
  left: 'LEFT STICK',
  right: 'LEFT STICK',
  handbrake: 'A BUTTON',
  shiftUp: 'RIGHT BUMPER [RB]',
  shiftDown: 'LEFT BUMPER [LB]',
  nitrous: 'L3 (LEFT STICK CLICK)',
  weapon1: 'D-PAD UP',
  weapon2: 'D-PAD DOWN',
  weapon3: 'D-PAD RIGHT',
  weapon4: 'D-PAD LEFT',
  weapon5: 'X BUTTON',
  engine: 'RIGHT STICK DOWN',
  camera: 'Y BUTTON',
  reset: 'RIGHT STICK UP',
  interact: 'HOLD B BUTTON',
  loadout: 'L3 (LEFT STICK CLICK)',
  challenge: 'R3 (RIGHT STICK CLICK)',
  bonus: 'RIGHT STICK RIGHT',
  reject: 'RIGHT STICK LEFT',
  map: 'BACK BUTTON',
  pause: 'START BUTTON',
};

/** Standard gamepad buttons for each action. While driving no two share one; reset, the engine key and the word on a box are flicks of the right stick (`poll`). */
export const PAD = {
  throttle: [7],
  brake: [6],
  left: [14],
  right: [15],
  up: [12],
  down: [13],
  handbrake: [0],
  confirm: [0, 9],
  back: [1, 8],
  pause: [9],
  camera: [3],
  interact: [1],
  loadout: [10],
  challenge: [11],
  map: [8],
  mapConfirm: [0],
  mapClose: [1],
  mapHome: [3],
  shiftUp: [5],
  shiftDown: [4],
  nitrous: [10],
  weapon1: [12],
  weapon2: [13],
  weapon3: [15],
  weapon4: [14],
  weapon5: [2],
};

/**
 * Returns a human-friendly label for a KeyboardEvent.code.
 * @param {string} code
 * @returns {string}
 */
export function keyLabel(code) {
  if (!code) return '--';
  if (code.startsWith('Key')) return code.slice(3).toUpperCase();
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Numpad')) return `NUM ${code.slice(6)}`;
  if (code === 'ArrowUp') return 'UP';
  if (code === 'ArrowDown') return 'DOWN';
  if (code === 'ArrowLeft') return 'LEFT';
  if (code === 'ArrowRight') return 'RIGHT';
  if (code === 'Space') return 'SPACE';
  if (code === 'Enter') return 'ENTER';
  if (code === 'Escape') return 'ESC';
  if (code === 'Backspace') return 'BACKSPACE';
  if (code === 'Tab') return 'TAB';
  // Left and right are two keys here: one shifts up, the other is nitrous.
  if (code === 'ShiftLeft') return 'L SHIFT';
  if (code === 'ShiftRight') return 'R SHIFT';
  if (code === 'ControlLeft' || code === 'ControlRight') return 'CTRL';
  if (code === 'AltLeft' || code === 'AltRight') return 'ALT';
  if (code === 'CapsLock') return 'CAPS';
  return code.toUpperCase();
}

/**
 * Pure rebind helper: binds `code` to `action` at `slot` (0 or 1).
 * Refuses 'Escape' and 'Enter'/'NumpadEnter'.
 * If `code` is already bound to another action/slot in `map`, swaps the old key into the slot this one left.
 * @param {Record<string, string[]>} map
 * @param {string} action
 * @param {number} slot 0 or 1
 * @param {string} code
 * @returns {Record<string, string[]>}
 */
export function rebind(map, action, slot, code) {
  if (code === 'Escape' || code === 'Enter' || code === 'NumpadEnter') {
    return map;
  }
  /** @type {Record<string, string[]>} */
  const next = {};
  for (const [k, v] of Object.entries(map)) {
    next[k] = [...v];
  }
  if (!next[action]) next[action] = ['', ''];
  while (next[action].length < 2) next[action].push('');

  const prevOld = next[action][slot] || '';

  // Check if code is already bound to another action and slot
  let foundAction = null;
  let foundSlot = -1;
  for (const a of Object.keys(next)) {
    for (let s = 0; s < next[a].length; s++) {
      if (next[a][s] === code) {
        foundAction = a;
        foundSlot = s;
        break;
      }
    }
    if (foundAction) break;
  }

  if (foundAction && (foundAction !== action || foundSlot !== slot)) {
    // Swap
    next[foundAction][foundSlot] = prevOld;
    // Into an empty slot nothing comes back: who would be left without a key gets this action's other one.
    if (foundAction !== action && !next[foundAction].some(Boolean)) {
      next[foundAction][foundSlot] = next[action][1 - slot];
      next[action][1 - slot] = '';
    }
  }
  next[action][slot] = code;

  return next;
}

/**
 * Keyboard ramps per second. The throttle takes about a third of a second to reach full,
 * so a tap does not light up the rear tires of the RWD cars on gravel.
 */
const RAMP = { throttleUp: 3.2, throttleDown: 9, brakeUp: 7, brakeDown: 12, steerIn: 3.4, steerOut: 6 };
const DEAD = 0.12;

export class Input {
  constructor() {
    /** @type {Set<string>} */
    this.down = new Set();
    /** @type {Set<string>} */
    this.hit = new Set();
    /** @type {boolean[]} */
    this.padPrev = [];
    /** @type {Gamepad | null} */
    this.pad = null;
    /** @type {Set<string>} */
    this.padHit = new Set();
    /** @type {import('../vehicles/physics.js').DriveInput} */
    this.driveState = { throttle: 0, brake: 0, steer: 0, handbrake: 0 };
    /** @type {Record<string, string[]>} */
    this.bindings = {};
    /** Whether the player last pressed something on a gamepad: the texts name its buttons then. */
    this.usingPad = false;
    /** Called when `usingPad` or a key changes. @type {(() => void) | null} */
    this.onKeys = null;
    this.loadBindings();

    window.addEventListener('keydown', (e) => {
      this.usePad(false);
      // Also for a key that is held: a repeated Tab hands the keyboard to the browser's own bars. Enter would press the button clicked last once more.
      if (e.code.startsWith('Arrow') || ['Space', 'Tab', 'Enter', 'NumpadEnter'].includes(e.code)) e.preventDefault();
      if (e.repeat) return;
      this.down.add(e.code);
      this.hit.add(e.code);
    });
    window.addEventListener('keyup', (e) => this.down.delete(e.code));
    window.addEventListener('blur', () => this.down.clear());
  }

  /** @param {boolean} on */
  usePad(on) {
    if (this.usingPad === on) return;
    this.usingPad = on;
    this.onKeys?.();
  }

  /** Loads bindings from store under 'keys', falling back to defaults. */
  loadBindings() {
    const saved = store.get('keys', null);
    /** @type {Record<string, string[]>} */
    const map = {};
    for (const [k, v] of Object.entries(KEYS)) {
      map[k] = [...v];
    }
    if (saved && typeof saved === 'object') {
      for (const [k, v] of Object.entries(saved)) {
        if (Array.isArray(v)) map[k] = [...v];
      }
      // The default until 0.40.0, saved with every other change of a key.
      if (map.shiftDown.join() === 'ControlLeft,KeyQ') map.shiftDown = [...KEYS.shiftDown];
    }
    this.bindings = map;
  }

  /**
   * Updates active bindings in memory and persists them.
   * @param {Record<string, string[]>} map
   */
  setBindings(map) {
    this.bindings = { ...map };
    store.set('keys', this.bindings);
    this.onKeys?.();
  }

  /** Shakes the gamepad, where there is one that can. @param {number} k 0 to 1 */
  rumble(k) {
    const motor = /** @type {any} */ (this.pad)?.vibrationActuator;
    if (k > 0 && motor?.playEffect) motor.playEffect('dual-rumble', { duration: 120 + 260 * k, strongMagnitude: k, weakMagnitude: Math.min(1, 0.3 + k) }).catch(() => {});
  }

  poll() {
    this.pad = null;
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const p of pads) {
      if (p && p.connected && p.mapping === 'standard') {
        this.pad = p;
        break;
      }
    }
    this.padHit.clear();
    if (!this.pad) return this.usePad(false);
    const b = this.pad.buttons;
    if (b.some((x) => x?.pressed) || this.pad.axes.some((v) => Math.abs(v) > 0.5)) this.usePad(true);
    for (const [action, list] of Object.entries(PAD)) {
      for (const i of list) {
        const now = !!(b[i] && b[i].pressed);
        if (now && !this.padPrev[i]) this.padHit.add(action);
      }
    }
    // Stick flicks count as d-pad presses in menus.
    const ax = this.pad.axes[0] || 0;
    const ay = this.pad.axes[1] || 0;
    const flick = (name, on, idx) => {
      if (on && !this.padPrev[idx]) this.padHit.add(name);
      this.padPrev[idx] = on;
    };
    for (let i = 0; i < b.length; i++) this.padPrev[i] = !!b[i].pressed;
    flick('left', ax < -0.6, 100);
    flick('right', ax > 0.6, 101);
    flick('up', ay < -0.6, 102);
    flick('down', ay > 0.6, 103);
    // Far out, so that a push on the stick for a challenge does not tow the car.
    const ry = this.pad.axes[3] || 0;
    flick('reset', ry < -0.85, 104);
    flick('engine', ry > 0.85, 105);
    flick('bonus', (this.pad.axes[2] || 0) > 0.85, 106);
    flick('reject', (this.pad.axes[2] || 0) < -0.85, 107);
  }

  /** One-shot: true on the frame the action was pressed. @param {string} action */
  pressed(action) {
    if (this.padHit.has(action)) return true;
    // Escape pauses whatever PAUSE is bound to: no other action can have it, and it could not be bound back.
    if (action === 'pause' && this.hit.has('Escape')) return true;
    // What only menus ask for keeps its keys: steering bound to S changed every setting on the way down.
    const list = (MENU_ACTIONS.has(action) ? KEYS[action] : this.bindings[action] || KEYS[action]) || [];
    return list.some((k) => k && this.hit.has(k));
  }

  /** True while the action's key or button is held. @param {string} action */
  held(action) {
    const list = this.bindings[action] || KEYS[action] || [];
    if (list.some((k) => k && this.down.has(k))) return true;
    const b = this.pad && this.pad.buttons;
    return !!b && !!PAD[action] && PAD[action].some((i) => b[i] && b[i].pressed);
  }

  /**
   * Driving axes for this frame. Throttle and brake are 0 to 1, steer is -1 (left) to 1
   * (right), handbrake 0 or 1, nitrous while its key is held.
   * @param {number} dt
   * @returns {import('../vehicles/physics.js').DriveInput}
   */
  drive(dt) {
    const k = (action, fallbackCodes = []) => {
      const list = this.bindings[action] || fallbackCodes;
      return list.some((c) => c && this.down.has(c));
    };
    const d = this.driveState;
    const thr = k('throttle', ['KeyW', 'ArrowUp']) ? 1 : 0;
    const brk = k('brake', ['KeyS', 'ArrowDown']) ? 1 : 0;
    const st = (k('right', ['KeyD', 'ArrowRight']) ? 1 : 0) - (k('left', ['KeyA', 'ArrowLeft']) ? 1 : 0);
    d.throttle = approach(d.throttle, thr, (thr > d.throttle ? RAMP.throttleUp : RAMP.throttleDown) * dt);
    d.brake = approach(d.brake, brk, (brk > d.brake ? RAMP.brakeUp : RAMP.brakeDown) * dt);
    const back = st === 0 || Math.sign(st) !== Math.sign(d.steer);
    d.steer = approach(d.steer, st, (back ? RAMP.steerOut : RAMP.steerIn) * dt);
    d.handbrake = k('handbrake', ['Space']) ? 1 : 0;
    let { throttle, brake, steer, handbrake } = d;
    if (this.pad) {
      const b = this.pad.buttons;
      const v = (i) => (b[i] ? b[i].value : 0);
      throttle = Math.max(throttle, v(7));
      brake = Math.max(brake, v(6));
      const ax = this.pad.axes[0] || 0;
      const a = Math.abs(ax) < DEAD ? 0 : (Math.sign(ax) * (Math.abs(ax) - DEAD)) / (1 - DEAD);
      const curved = Math.sign(a) * a * a * 0.6 + a * 0.4;
      if (Math.abs(curved) > Math.abs(steer)) steer = curved;
      if (v(0) > 0.5) handbrake = 1;
    }
    const manual = store.get('transmission', /** @type {string} */ ('auto')) === 'manual';
    const shiftUp = this.pressed('shiftUp');
    const shiftDown = this.pressed('shiftDown');
    const nitrous = this.held('nitrous');
    return { throttle, brake, steer, handbrake, shiftUp, shiftDown, manual, nitrous };
  }

  /**
   * Gamepad state for the tactical map: left stick pan, LT/RT zoom, A confirm, B close, Y recenter.
   * Returns null when no standard gamepad is connected.
   */
  mapPad() {
    if (!this.pad) return null;
    const b = this.pad.buttons;
    const v = (i) => (b[i] ? b[i].value : 0);
    const axis = (i) => {
      const x = this.pad.axes[i] || 0;
      return Math.abs(x) < DEAD ? 0 : (Math.sign(x) * (Math.abs(x) - DEAD)) / (1 - DEAD);
    };
    return {
      panX: axis(0),
      panY: axis(1),
      zoom: v(7) - v(6),
      confirm: this.padHit.has('mapConfirm'),
      close: this.padHit.has('mapClose'),
      home: this.padHit.has('mapHome'),
    };
  }

  /** True on the frame this key code went down. @param {string} code */
  keyHit(code) {
    return this.hit.has(code);
  }

  /** @param {string} code */
  key(code) {
    return this.down.has(code);
  }

  endFrame() {
    this.hit.clear();
  }
}
