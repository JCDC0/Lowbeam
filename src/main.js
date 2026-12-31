/**
 * Boot and the state machine: title, garage, loading, drive and pause, plus a free
 * camera for development. `window.__lowbeam` exposes the pieces so a browser session
 * can force a state and call `shot(name)`, which writes tools/shots/<name>.png.
 */

import * as THREE from 'three';
import { createStage } from './render/stage.js';
import { DEFAULT_CHOICE, savedChoice } from './render/resolution.js';
import { Input } from './core/input.js';
import { Garage } from './ui/garage.js';
import { mainMenuScreen } from './ui/main-menu.js';
import { loadHeroBodies } from './vehicles/models.js';
import { Hud } from './ui/hud.js';
import { bannerer, controlsScreen, flasher, loadingScreen, pauseScreen, settingsScreen, titleScreen, toaster } from './ui/menus.js';
import { mapScreen } from './ui/map.js';
import { loadoutScreen } from './ui/loadout.js';
import { gridMenu } from './ui/grid-menu.js';
import { pursuitHud } from './ui/pursuit.js';
import { WeaponsHud } from './ui/weapons-hud.js';
import { CaseView } from './ui/case-view.js';
import { DamageNumbersView } from './ui/damage-numbers-view.js';
import { PowersHud } from './ui/powers-hud.js';
import { setBars } from './weapons/bridge.js';
import { statsOverlay } from './ui/stats.js';
import { RouteTracker } from './ui/route.js';
import { routeHud } from './ui/route-hud.js';
import { World } from './world/world.js';
import { fastLoading, hasMap } from './world/world-cache.js';
import { Drive } from './drive.js';
import { audio } from './audio/audio.js';
import { store } from './core/store.js';
import { ECONOMY } from './world/layout.js';
import { applyNet, fxOn } from './ui/screen-fx.js';
import { followKeys } from './ui/keycap.js';
import { LEVELS } from './render/weather.js';
import { HOURS, NIGHT_GRADE } from './render/daylight.js';
import { applyTime, applyWeather, currentTime, currentWeather } from './ui/weather-setting.js';
import { placeSignals, signalCircles } from './world/signals.js';
import { SignalView } from './world/build-signals.js';
import { CLUTTER } from './world/clutter.js';

const canvas = /** @type {HTMLCanvasElement} */ (document.getElementById('view'));
const ui = /** @type {HTMLElement} */ (document.getElementById('ui'));

const version = await fetch('package.json')
  .then((r) => r.json())
  .then((p) => p.version)
  .catch(() => '');
await document.fonts.load('16px "Lowbeam Display"').catch(() => {});

const stage = createStage(canvas);
stage.configure({ lines: savedChoice(store.get('renderHeight', DEFAULT_CHOICE)), pixels: fxOn('pixels'), glow: fxOn('glow') });
const input = new Input();
followKeys(input);
// Browsers keep audio suspended until a key or click; the first one starts it.
for (const type of ['keydown', 'pointerdown']) {
  window.addEventListener(type, async function start() {
    if (await audio.unlock()) window.removeEventListener(type, start);
  });
}
const title = titleScreen(ui, version);
const settings = settingsScreen(ui, stage);
applyNet();
const controls = controlsScreen(ui, input);
const loading = loadingScreen(ui);
await loadHeroBodies();
/** @type {Drive | null} */
let drive = null;
const garage = new Garage(ui, {
  getMoney: () => (drive ? drive.money : store.get('money', ECONOMY.startMoney)),
  setMoney: (m) => {
    if (drive) drive.money = m;
    store.set('money', m);
  },
  hasDrive: () => entered,
  // After a reload in a pursuit the fine is taken when the drive begins, so the garage stays shut until then.
  hunted: () => !!drive?.police.active || Number(store.get('chased', 0)) > 0,
});
const menu = mainMenuScreen(ui, garage, input);
const hud = new Hud(ui);
const weaponsHud = new WeaponsHud(hud.el);
const caseView = new CaseView(hud.el);
const damageNumbersView = new DamageNumbersView(hud.el);
const powersHud = new PowersHud(hud.el);
const pause = pauseScreen(ui);
const map = mapScreen(ui);
const loadout = loadoutScreen(ui);
const grids = gridMenu(ui);
const pursuit = pursuitHud(ui);
const toast = toaster(ui);
const banner = bannerer(ui);
const flash = flasher(ui);
const tracker = new RouteTracker(null);
const rHud = routeHud(ui);
const stats = statsOverlay(ui, stage, () => drive?.traffic?.agents?.length ?? 0);
audio.onTrack = (t) => {
  if (state === 'drive' && !drive?.teaching) toast(`NOW PLAYING   ${t.title.toUpperCase()}`, 3);
};
/** @type {'menu' | 'pause'} */
let prevSettingsState = 'menu';
/** @type {State} Where BACK in the garage leads. */
let prevGarageState = 'menu';
/** @type {'menu' | 'pause' | 'settings'} */
let prevControlsState = 'menu';

/** @type {World | null} */
let world = null;
/** The traffic signals, made once the Drive has its traffic net. @type {SignalView | null} */
let signals = null;
/** @type {import('./ui/pursuit.js').PursuitView | null} */
let pursuitMock = null;
/** @type {import('./ui/pursuit.js').PoliceMarker[] | null} */
let markersMock = null;
const fly = { x: 0, y: 30, z: 0, yaw: 0, pitch: -0.2 };

/** @typedef {'title' | 'menu' | 'garage' | 'loading' | 'drive' | 'pause' | 'settings' | 'controls' | 'map' | 'loadout' | 'grid' | 'free'} State */
/** @type {State} */
let state = 'title';

/** @param {State} next */
function setState(next) {
  const prev = state;
  state = next;
  if (prev === 'loadout' && next !== 'loadout') loadout.forceClose();
  if (state === 'grid' && drive?.gridAsk) grids.open(drive.gridAsk);
  else grids.show(false);
  title.show(state === 'title');
  menu.show(state === 'menu');
  garage.show(state === 'garage');
  settings.show(state === 'settings');
  controls.show(state === 'controls');
  loading.show(state === 'loading');
  hud.show(state === 'drive' || state === 'pause');
  // The film bars of a shot; it puts them back itself when the drive goes on.
  if (state !== 'drive') hud.shot(false);
  rHud.show(state === 'drive' || state === 'pause', state === 'drive');
  if (state === 'pause') pause.run(drive?.runHtml() ?? '');
  pause.show(state === 'pause');
  map.show(state === 'map', drive?.car, state === 'map' ? { drive, world } : undefined);
  if (state === 'loadout' && drive) {
    const shopLot = drive.loadoutLot();
    loadout.open({
      drive,
      world,
      shopKey: shopLot?.id ?? null,
      shopName: shopLot?.name ?? (drive.bay?.lot?.name || ''),
      onSave: () => drive.saveRun(),
      getMoney: () => drive.money,
      setMoney: (m) => {
        drive.money = m;
        store.set('money', m);
      },
    });
  }
  const audioMode = state === 'menu' ? 'title' : state === 'loadout' || state === 'grid' ? 'pause' : (state === 'controls' ? (prevControlsState === 'pause' || (prevControlsState === 'settings' && prevSettingsState === 'pause') ? 'pause' : 'title') : (state === 'settings' ? (prevSettingsState === 'pause' ? 'pause' : 'title') : state));
  audio.setMode(/** @type {import('./audio/audio.js').Mode} */ (audioMode));
  if (state === 'garage') {
    // A fresh voice: the drive's would go on at the revs the pause caught it at.
    audio.setCar(garage.spec);
    audio.garageBlip();
  }
}

/** Gives the garage the chosen car's idle, with a blip when the choice changes. */
function garageSound() {
  if (audio.spec?.id === garage.spec.id) return;
  audio.setCar(garage.spec);
  audio.garageBlip();
}
setState('title');
// A tab nobody looks at runs no frames, but its sound would go on with the last note.
document.addEventListener('visibilitychange', () => {
  if (document.hidden && (state === 'drive' || state === 'map')) setState('pause');
  audio.hush(document.hidden);
});
// Another window has the keyboard: nobody steers. A gamepad goes on without it.
addEventListener('blur', () => {
  if ((state === 'drive' || state === 'map') && !input.usingPad) setState('pause');
});
// Another tab has saved money, a run or a job; after the store's own listener.
addEventListener('storage', () => {
  if (drive && (state === 'title' || state === 'menu')) drive.recall();
});
// The page starts over once the graphics card is back (stage.js); that is no flight from the police.
canvas.addEventListener('webglcontextlost', () => {
  if (state === 'drive' || state === 'map') setState('pause');
  store.set('chased', 0);
});

// Two frames, so the loading bar has set off before the next step blocks the page; a hidden tab has none and takes the timer.
const paint = () => new Promise((r) => {
  setTimeout(r, 100);
  requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r)));
});

/** Whether the player has driven since the page opened. */
let entered = false;
/** The world being built, once. @type {Promise<void> | null} */
let building = null;

function buildWorld() {
  building ??= (async () => {
    world = await World.create(async (label) => {
      loading.step(label);
      await paint();
    }, { fast: fastLoading() });
    console.log(`world built in ${world.buildMs.toFixed(0)} ms`);
    loading.step('STARTING THE ENGINE');
    await paint();
    drive = new Drive({ world, stage, input, hud, toast, banner, flash });
    drive.caseView = caseView;
    drive.damageNumbersView = damageNumbersView;
    drive.guide = {
      to: (at) => (at ? tracker.setDestination({ x: at.x, z: at.z }) : tracker.clear()),
      left: () => (tracker.route ? tracker.distance : undefined),
      info: () => (tracker.route ? { route: tracker.route, along: tracker.along } : null),
    };
    signals = new SignalView(placeSignals(drive.trafficNet, world.ground), world.grid);
    world.add(signals.group);
    world.groundChunks.push(...signals.chunks);
    drive.colliders.addCircles(signalCircles(signals.signals, world.ground));
    map.setWorld(world);
  })().catch((err) => {
    building = null;
    throw err;
  });
  return building;
}

// With the map saved in the browser the world is built behind the title and the menu, and a drive starts without a loading screen.
if (fastLoading()) {
  hasMap().then((ready) => {
    if (ready) return buildWorld();
    loading.note('NEW MAP IN THIS VERSION: ONLY THIS START TAKES LONGER');
  }).catch((err) => console.error(err));
}

async function enterWorld() {
  if (!drive) setState('loading');
  try {
    await buildWorld();
  } catch (err) {
    console.error(err);
    setState('menu');
    toast('THE MAP COULD NOT BE BUILT', 4);
    return;
  }
  entered = true;
  applyWeather(world, currentWeather());
  applyTime(world, currentTime());
  drive.start(garage.tunedSpec(), garage.model.paintIndex);
  garage.clearPendingNotice();
  const atParam = new URLSearchParams(location.search).get('at');
  if (atParam) {
    const [rawId, rawS] = atParam.split(',');
    const road = world.ground.roads.byId.get(rawId.trim());
    const sVal = rawS === undefined || rawS.trim() === '' ? 0 : Number(rawS);
    if (road && Number.isFinite(sVal)) {
      const sClamped = Math.max(0, Math.min(road.path.length, sVal));
      const q = road.path.sample(sClamped);
      drive.car.place(q.x, q.z, Math.atan2(q.tx, q.tz), drive.ground, road.heightAt(sClamped) + 0.5);
      drive.rig.snap();
      drive.traffic.agents.length = 0;
      drive.traffic.populate(drive.car.state);
      drive.areaTimer = 0;
    }
  }
  setState(document.hidden ? 'pause' : 'drive');
}

/**
 * The pursuit view with the units on the scene counted by kind, for the row over the pursuit HUD,
 * when the Drive does not count them itself.
 * @param {any} view
 */
function withKinds(view) {
  if (!view || view.byKind) return view;
  /** @type {Record<string, number>} */
  const byKind = {};
  for (const u of drive?.traffic?.units?.() ?? []) {
    if (!u.pursuit || u.mode === 'wreck') continue;
    byKind[u.kind.id] = (byKind[u.kind.id] || 0) + 1;
  }
  return { ...view, byKind };
}

/** Free camera for development: WASD to move, arrows to look, Q and E for height, Shift for speed. */
function updateFly(dt) {
  const k = (c) => input.key(c);
  const look = 1.6 * dt;
  if (k('ArrowLeft')) fly.yaw += look;
  if (k('ArrowRight')) fly.yaw -= look;
  if (k('ArrowUp')) fly.pitch = Math.min(1.4, fly.pitch + look);
  if (k('ArrowDown')) fly.pitch = Math.max(-1.4, fly.pitch - look);
  const v = (k('ShiftLeft') || k('ShiftRight') ? 90 : 18) * dt;
  const fx = Math.sin(fly.yaw);
  const fz = Math.cos(fly.yaw);
  const f = (k('KeyW') ? 1 : 0) - (k('KeyS') ? 1 : 0);
  const s = (k('KeyA') ? 1 : 0) - (k('KeyD') ? 1 : 0);
  fly.x += (fx * f + fz * s) * v;
  fly.z += (fz * f - fx * s) * v;
  fly.y += ((k('KeyE') ? 1 : 0) - (k('KeyQ') ? 1 : 0)) * v;
  fly.y = Math.max(fly.y, world.ground.at(fly.x, fly.z).h + 0.5);
}

function placeFly() {
  const cam = stage.camera;
  cam.position.set(fly.x, fly.y, fly.z);
  const cp = Math.cos(fly.pitch);
  cam.up.set(0, 1, 0);
  cam.lookAt(fly.x + Math.sin(fly.yaw) * cp, fly.y + Math.sin(fly.pitch), fly.z + Math.cos(fly.yaw) * cp);
  cam.updateMatrixWorld();
}

function renderGarage() {
  stage.setGrade(NIGHT_GRADE);
  stage.setSpeedFx({ vignette: 0, blur: 0, carMask: false });
  garage.render(stage);
}

/** Keys and pad presses buffered while the map closes, replayed on return to drive. @type {{ keys: string[], pads: string[] }} */
let replayDriveHits = { keys: [], pads: [] };

let last = performance.now();
/** A click anywhere on the title goes on, as ENTER does. */
let titleClick = false;
addEventListener('click', () => { titleClick = state === 'title'; });

/** One frame of the game. @param {number} now */
function step(now) {
  // Never less than nothing: a step back in time throws the camera out of the world.
  const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
  last = now;
  input.poll();
  // A gamepad fires none of the events the sound is started by.
  if (input.padHit.size) audio.unlock();
  if (replayDriveHits.keys.length || replayDriveHits.pads.length) {
    for (const k of replayDriveHits.keys) input.hit.add(k);
    for (const p of replayDriveHits.pads) input.padHit.add(p);
    replayDriveHits.keys.length = 0;
    replayDriveHits.pads.length = 0;
  }
  if (state === 'title') {
    garage.update(dt, null);
    if (input.pressed('confirm') || titleClick) {
      titleClick = false;
      audio.ui('select');
      setState('menu');
    }
    renderGarage();
  } else if (state === 'menu') {
    garage.update(dt, null, true);
    const ev = menu.update(input);
    if (ev === 'drive') enterWorld();
    else if (ev === 'garage') {
      prevGarageState = 'menu';
      setState('garage');
    } else if (ev === 'settings') {
      prevSettingsState = 'menu';
      setState('settings');
    } else if (ev === 'controls') {
      prevControlsState = 'menu';
      setState('controls');
    } else if (ev === 'title') setState('title');
    renderGarage();
  } else if (state === 'garage') {
    const ev = garage.update(dt, input);
    garageSound();
    if (ev === 'bought') audio.ui('select');
    else if (ev === 'refused') audio.ui('error');
    else if (ev === 'back') {
      if (prevGarageState === 'pause' && drive) audio.setCar(drive.car.spec, drive.car.state);
      setState(prevGarageState);
    } else if (ev === 'drive') {
      // From the pause with the same car it goes on: a new drive would end the pursuit, the job and the run.
      const mine = prevGarageState === 'pause' && drive ? drive.own ?? drive.car : null;
      if (mine && mine.spec.id === garage.spec.id && mine.model.paintIndex === garage.model.paintIndex && (!garage.boughtPending || garage.hunted() || drive.jobs.job)) {
        audio.setCar(drive.car.spec, drive.car.state);
        setState('drive');
      } else enterWorld();
    }
    renderGarage();
  } else if (state === 'settings') {
    const ev = settings.update(input);
    if (ev === 'back') setState(prevSettingsState);
    else if (ev === 'controls') {
      prevControlsState = 'settings';
      setState('controls');
    }
    if (prevSettingsState === 'pause' && drive) drive.render(false);
    else {
      garage.update(dt, null);
      renderGarage();
    }
  } else if (state === 'controls') {
    const ev = controls.update(input);
    if (ev === 'back') setState(prevControlsState);
    if ((prevControlsState === 'pause' || (prevControlsState === 'settings' && prevSettingsState === 'pause')) && drive) drive.render(false);
    else {
      garage.update(dt, null);
      renderGarage();
    }
  } else if (state === 'drive') {
    if (input.pressed('map')) {
      audio.ui('select');
      setState('map');
    } else {
      drive.coasting = null;
      const ev = drive.update(dt);
      if (ev === 'pause') setState('pause');
      else if (ev === 'loadout') setState('loadout');
      else if (drive.gridAsk) setState('grid');
      drive.render(state === 'drive');
      if (drive.leaving) {
        drive.leaving = false;
        audio.ui('select');
        setState('menu');
      }
    }
  } else if (state === 'loadout' && drive) {
    if (loadout.update(input, dt) === 'closed') setState('drive');
    drive.render(false);
  } else if (state === 'grid' && drive) {
    const event = grids.update(input);
    if (event) {
      const start = drive.gridAsk;
      drive.gridAsk = null;
      if (event !== 'closed' && start) drive.startGrid(start, event);
      setState('drive');
    }
    drive.render(false);
  } else if (state === 'map') {
    map.stepWorld(dt);
    const ev = map.update(input, drive?.car, dt);
    if (ev === 'closing') {
      audio.ui('back');
    } else if (ev === 'opening') {
      audio.ui('select');
    }
    if (ev === 'closed' || ev === 'close') {
      if (ev === 'close') audio.ui('back');
      replayDriveHits = map.takeDriveHits();
      setState('drive');
    } else {
      if (drive && !map.covered) drive.render(false, map.lift);
      map.render(drive?.car ?? null);
    }
  } else if (state === 'pause') {
    const pick = pause.update(input);
    if (pick === 'resume') setState('drive');
    else if (pick === 'settings') {
      prevSettingsState = 'pause';
      setState('settings');
    }
    else if (pick === 'controls') {
      prevControlsState = 'pause';
      setState('controls');
    }
    else if (pick === 'garage') {
      prevGarageState = 'pause';
      setState('garage');
    }
    else if (pick === 'menu') setState('menu');
    else if (pick === 'title') setState('title');
    drive.render(false);
  } else if (state === 'free' && world) {
    updateFly(dt);
    if (input.pressed('back')) setState('drive');
    placeFly();
    world.update(stage.camera, drive.car.group.position);
    stage.setGrade(world.look.grade);
    stage.setSpeedFx({ vignette: 0, blur: 0, carMask: false });
    stage.render(world.scene, stage.camera);
  }
  if (drive?.trafficNet && tracker.net !== drive.trafficNet) tracker.net = drive.trafficNet;
  if (signals && drive) signals.update(drive.traffic.time, stage.camera.position);
  if (world) {
    world.stepWeather(dt, state === 'drive' && drive?.car ? drive.car.state : undefined, stage.camera.position);
    if (state === 'drive' || state === 'free') world.stepSky(dt);
  }
  if (drive?.car) tracker.update(drive.car, dt);
  // The pursuit HUD belongs to the drive screen: anywhere else (the garage, a menu, the map) it is gone.
  const driving = state === 'drive';
  rHud.update(tracker, dt, { showTurn: driving && !(drive?.races?.joined || drive?.rally || drive?.duel), carYaw: drive?.car?.state?.yaw });
  if (driving || pursuitMock) pursuit.update(pursuitMock ?? withKinds(/** @type {any} */ (drive)?.pursuitView?.() ?? null), dt, drive?.detect ?? null);
  else pursuit.hide();
  weaponsHud.update(driving ? (drive?.weaponsHudView(state) ?? null) : null, dt);
  if (driving && drive) powersHud.update(drive.run.stacks, drive.procs);
  input.endFrame();
}

/** Faults already reported, so one that repeats every frame is told once. @type {Set<string>} */
const told = new Set();

/**
 * Runs a frame and always asks for the next. An error in one system (it was a helicopter's searchlight)
 * used to end the loop for good: the picture stopped while the music and the engine went on. Now the
 * frame is lost, the error is logged once, and the menus and the pause key still answer.
 * @param {number} now
 */
function frame(now) {
  try {
    step(now);
  } catch (err) {
    const key = String((err && /** @type {Error} */ (err).stack) || err).split('\n').slice(0, 3).join('|');
    if (!told.has(key)) {
      told.add(key);
      console.error('frame failed; the loop goes on', err);
    }
    input.endFrame();
  } finally {
    requestAnimationFrame(frame);
  }
}
requestAnimationFrame(frame);

window.__lowbeam = {
  THREE,
  audio,
  stage,
  input,
  garage,
  menu,
  settings,
  controls,
  map,
  loadout,
  get world() {
    return world;
  },
  get drive() {
    return drive;
  },
  get breakers() {
    return drive?.breakers ?? null;
  },
  /**
   * Lays `n` clutter items of `kind` on the road ahead of the player, 12 m apart.
   * @param {string} [kind] @param {number} [n]
   */
  clutter(kind = 'stall', n = 10) {
    if (!drive?.car || !drive.clutter || !(kind in CLUTTER)) return [];
    const s = drive.car.state;
    const count = Math.max(0, Math.floor(n));
    const places = [];
    for (let i = 0; i < count; i++) {
      const dist = 12 * (i + 1);
      const q = drive.roadAhead(s, dist);
      if (q) {
        places.push({ kind, x: q.x, y: q.y, z: q.z, yaw: Math.atan2(-q.tx, -q.tz) });
      } else {
        const fx = Math.sin(s.yaw);
        const fz = Math.cos(s.yaw);
        const x = s.x + fx * dist;
        const z = s.z + fz * dist;
        places.push({ kind, x, y: drive.ground(x, z, s.y + 1).h, z, yaw: Math.atan2(-fx, -fz) });
      }
    }
    const added = drive.clutter.add(places);
    drive.clutterView.update(drive.clutter, true);
    return added;
  },
  get undercover() { return drive?.undercover ?? null; },
  races: {
    get active() {
      return drive?.races?.active ?? null;
    },
    /** Every race that is on, the nearest first. */
    get list() {
      return drive?.races?.list ?? [];
    },
    start() {
      return drive ? drive.startRace() : null;
    },
  },
  chases: {
    get active() {
      return drive?.chases?.active ?? null;
    },
    start(heat) {
      return drive ? drive.startChase(heat) : null;
    },
  },
  get state() {
    return state;
  },
  setState,
  enterWorld,
  /** Sets the weather by name ('changing', 'clear', 'drizzle', 'rain', 'storm') or by level, 0 to 1. @param {string | number} w */
  weather(w) {
    if (w === 'changing') world.changeWeather();
    else world.setWeather(typeof w === 'number' ? w : LEVELS[w] ?? 0);
  },
  /** Fixes the time of day by hour (0 to 24) or by name ('night', 'dusk', 'dawn', 'day'), or runs it ('cycle'). @param {string | number} t */
  time(t) {
    if (t === 'cycle') world.startCycle();
    else world.setTime(typeof t === 'number' ? t : HOURS[t] ?? HOURS.night);
  },
  /** Puts the free camera somewhere and draws one frame. */
  fly(x, y, z, yaw = fly.yaw, pitch = fly.pitch) {
    Object.assign(fly, { x, y, z, yaw, pitch });
    placeFly();
    world.update(stage.camera, drive.car.group.position);
    stage.setGrade(world.look.grade);
    stage.setSpeedFx({ vignette: 0, blur: 0, carMask: false });
    stage.render(world.scene, stage.camera);
  },
  /**
   * Runs the drive loop for `seconds` of game time with fixed inputs, without waiting
   * for frames, then renders once. For checks in a hidden browser tab.
   * @param {number} seconds @param {Partial<import('./vehicles/physics.js').DriveInput>} [hold]
   */
  simulate(seconds, hold = {}) {
    const step = 1 / 60;
    const saved = input.drive;
    input.drive = () => ({ throttle: 0, brake: 0, steer: 0, handbrake: 0, ...hold });
    for (let t = 0; t < seconds; t += step) {
      input.poll();
      drive.update(step);
      input.endFrame();
    }
    input.drive = saved;
    drive.render(true);
  },
  /** @param {string} name */
  shot: (name) => stage.shot(name),
  toast,
  pursuit,
  /**
   * Sets pursuit mock view and optional markers for testing and capturing screenshots.
   * @param {import('./ui/pursuit.js').PursuitView | string | null} [view]
   * @param {import('./ui/pursuit.js').PoliceMarker[]} [markers]
   */
  pursuitDemo(view = 'pursuit', markers = []) {
    if (typeof view === 'string') {
      const presets = {
        pursuit: { state: 'pursuit', heat: 2, evade: 0.35, cooldown: 0, bust: 0, units: 3, heli: false, bounty: 12500, time: 48 },
        evading: { state: 'evading', heat: 3, evade: 0.72, cooldown: 0, bust: 0, units: 4, heli: true, bounty: 45000, time: 115 },
        cooldown: { state: 'cooldown', heat: 3, evade: 1.0, cooldown: 0.45, bust: 0, units: 4, heli: true, bounty: 45000, time: 130 },
        busted: { state: 'busted', heat: 2, evade: 0.1, cooldown: 0, bust: 1.0, units: 2, heli: false, bounty: 18000, time: 62 },
        escaped: { state: 'escaped', heat: 3, evade: 1.0, cooldown: 1.0, bust: 0, units: 0, heli: false, bounty: 50000, time: 155 },
      };
      pursuitMock = presets[view] ?? null;
    } else {
      pursuitMock = view;
    }
    markersMock = markers;
    pursuit.update(pursuitMock, 0);
    return pursuitMock;
  },
  getMarkers() {
    return markersMock ?? (/** @type {any} */ (drive)?.policeMarkers?.() ?? []);
  },
  tracker,
  routeHud: rHud,
  setWaypoint(pt) {
    tracker.setDestination(pt);
  },
  clearWaypoint() {
    tracker.clear();
  },
  /** The police heat for the minimap's flame and rim: the level, its value (the fraction is the progress to the next level) and whether a pursuit is on. */
  getHeat() {
    const police = /** @type {any} */ (drive)?.police;
    if (!police || state !== 'drive') return null;
    return { level: police.level, value: police.heat?.value ?? police.level, pursuit: !!police.active, cooldown: police.pursuit?.pstate === 'cooldown' };
  },
  getRoute() {
    return tracker.getRouteInfo();
  },
  weapons: {
    get arsenal() {
      return drive?.arsenal ?? null;
    },
    /** Queues a press of weapon slot 0 to 4 for the next drive step. @param {number} slot */
    fire(slot) {
      return drive ? drive.fireWeapon(slot) : false;
    },
    /** Sets the arsenal charge bars (0 to 3) for testing. @param {number} bars */
    charge(bars) {
      return drive ? setBars(drive.arsenal, bars) : 0;
    },
  },
};
