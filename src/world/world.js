/**
 * The island of Kurogane as a scene: ground data, scatter, every mesh, the baked light,
 * moonlight, fog and sky. `World.create` builds it in stages so a loading screen can
 * repaint between them.
 */

import * as THREE from 'three';
import { Ground } from './ground.js';
import { scatterWorld } from './scatter.js';
import { placeStakeouts } from './stakeouts.js';
import { LightGrid, sampleLight } from '../render/bake.js';
import { addBeamLight, psxUniforms } from '../render/psx.js';
import { installPools } from '../render/pools.js';
import { WORLD_HALF } from './layout.js';
import { buildTerrain } from './build-terrain.js';
import { buildOcean } from './build-ocean.js';
import { buildRange } from './build-range.js';
import { ALPINE } from './alpine.js';
import { buildRoads } from './build-roads.js';
import { buildBridges } from './build-bridges.js';
import { buildHighway } from './build-highway.js';
import { buildFences, fencePieces } from './build-fences.js';
import { modelKey, packMap, readMap, writeMap } from './world-cache.js';
import { buildLaybys } from './build-laybys.js';
import { BreakerView } from './breaker-view.js';
import { buildVending } from './build-vending.js';
import { buildPoles } from './build-poles.js';
import { buildGuideSigns } from './build-guide-signs.js';
import { buildLamps, buildTown } from './props.js';
import { LampGlow } from './build-lamp-glow.js';
import { buildTrees, mapReach } from './build-trees.js';
import { buildGreenery } from './build-greenery.js';
import { buildFields } from './build-fields.js';
import { buildLots, loadModels } from './build-lots.js';
import { lotRoofs } from './lots.js';
import { LandmarkView } from './build-landmarks.js';
import { buildHarbors } from './build-harbors.js';
import { OkuyamaView } from './build-okuyama.js';
import { HELI_MODELS, HUNTER_MODELS } from '../police/heli-view.js';
import { CARRIER_MODELS } from '../police/carrier-view.js';
import { PURSUIT_MODELS } from '../police/pursuit-view.js';
import { KIND_MODELS } from '../traffic/kinds.js';
import { loadFonts } from '../render/fonts.js';
import { LANDMARK_MODELS, LOTS } from './layout.js';
import { buildStations } from './gas-station.js';
import { SunShadows, shade } from '../render/shadows.js';
import { SkyView, setSrgb } from '../render/sky.js';
import { CYCLE_START, HOURS, advanceClock, skyLook } from '../render/daylight.js';
import { RainView } from '../render/rain.js';
import { CoverGrid, coverAt, placeRoofs } from './rain-cover.js';
import { WeatherFront, weatherLook } from '../render/weather.js';

const _dir = new THREE.Vector3();

export const FOG = { color: 0x070a14, near: 30, far: 420 };
/** Over the mountains the air is thin (`uHigh` in psx.js): from the first height to the second, how much thinner the fog, and how much of a far peak it leaves to see on a dry day. */
const HIGH_AIR = [170, 330, 0.5, 0.5];
/** Models that stand along a rope and are placed there, not in the list of landmarks. */
const OKUYAMA_MODELS = ['oku_cabin', 'oku_pylon', 'oku_liftpole'];
/** Chunks whose center is farther than this from the camera are hidden: they are lost in the fog. */
const TREE_DRAW = FOG.far + 180;
const GROUND_DRAW = FOG.far + 200;
/** From the middle of a piece of the world to its far corner, for the live map, which draws only what its camera sees. */
const CHUNK_REACH = 240;

/** Groups that take shadows and throw none: they lie on the ground. A tree's near shapes are made as the player comes and see to themselves (`build-trees.js`). */
const FLAT_LYING = new Set(['terrain', 'roads', 'laybys']);
const LIT_ONLY = new Set(['ocean', 'range', 'lamp-glow']);

/** Groups whose meshes never change once built. */
const STILL = new Set(['terrain', 'roads', 'bridges', 'highway', 'fences', 'town', 'fields', 'laybys', 'harbors', 'poles', 'guide-signs', 'vending']);

/** The arrays of a still mesh go once the graphics card has them: 370 MB on Kuroshio that nothing reads again. @this {any} */
function dropArray() {
  this.array = null;
}

/** @param {THREE.Object3D} group */
function leaveToCard(group) {
  group.traverse((/** @type {any} */ o) => {
    const geo = o.geometry;
    if (!geo || o.isInstancedMesh) return;
    if (!geo.boundingSphere) geo.computeBoundingSphere();
    for (const a of [...Object.values(geo.attributes), geo.index]) a?.onUpload?.(dropArray);
  });
}

export class World {
  /**
   * @param {(label: string) => Promise<void>} [step]
   * @param {{ fast?: boolean }} [opts] `fast` uses the map saved in the browser, or saves this one there (`world-cache.js`)
   */
  static async create(step = async () => {}, { fast = false } = {}) {
    const w = new World();
    const t0 = performance.now();
    await step('SURVEYING THE COAST');
    await loadFonts();
    const models = await loadModels([...LOTS.map((l) => l.model), ...LANDMARK_MODELS.map((l) => l.model), ...(ALPINE ? OKUYAMA_MODELS : []), ...HELI_MODELS, ...HUNTER_MODELS, ...CARRIER_MODELS, ...PURSUIT_MODELS, ...Object.values(KIND_MODELS)]);
    /** Every Blender model loaded for the world (the landmarks, the police helicopter, the spike strip). */
    w.models = models;
    const key = modelKey(models);
    const saved = fast ? await readMap(key) : null;
    w.ground = saved ? saved.ground : new Ground();
    await step('PLACING LAMPS AND TREES');
    w.scatter = saved ? saved.scatter : scatterWorld(w.ground, { models });
    w.stakeouts = placeStakeouts(w.ground);
    w.grid = new LightGrid(w.scatter.lights);
    installPools(w.scatter.lights, WORLD_HALF + 100);
    w.rain.setCover(new CoverGrid(coverAt(w.ground, [...placeRoofs(w.scatter.stations, w.scatter.highway.plazas), ...lotRoofs(w.ground.lots, models)])));
    await step('CUTTING THE TERRAIN');
    const terrain = buildTerrain(w.ground, w.grid);
    w.add(terrain);
    w.groundChunks.push(...terrain.userData.chunks);
    if (ALPINE) w.add((w.range = buildRange(w.ground, w.skyView)));
    w.ocean = buildOcean(w.ground, w.scatter, w.skyView, /** @type {THREE.Fog} */ (w.scene.fog));
    w.ocean.setLook(w.look, w.weather);
    w.add(w.ocean.group);
    await step('LAYING THE ROADS');
    const roads = buildRoads(w.ground, w.grid);
    w.add(roads);
    w.groundChunks.push(...roads.userData.chunks);
    w.add(buildBridges(w.scatter.bridges, w.ground, w.grid));
    const highway = buildHighway(w.scatter.highway, w.grid);
    w.add(highway);
    w.groundChunks.push(...highway.userData.chunks);
    await step('LAYING THE ROADS');
    const fences = buildFences(w.scatter.fences, w.grid, saved?.fences);
    if (fast && !saved) await writeMap(key, packMap(w.ground, w.scatter), fencePieces(fences));
    w.add(fences);
    w.groundChunks.push(...fences.userData.chunks);
    w.scatter.fences.steps = [];
    w.add(buildLaybys(w.ground, w.grid));
    w.breakers = new BreakerView(w.scatter.breakers, w.grid, w.ground);
    w.add(w.breakers.group);
    await step('BUILDING THE CITY');
    w.add(buildLamps(w.scatter.lamps, w.grid));
    w.lampGlow = new LampGlow(w.scatter.lamps);
    w.add(w.lampGlow.mesh);
    w.add(buildVending(w.scatter.vending, w.grid));
    w.add(buildGuideSigns(w.scatter.guides, w.grid));
    const poles = buildPoles(w.scatter.poles, w.grid);
    w.add(poles);
    w.groundChunks.push(...poles.userData.chunks);
    const town = buildTown(w.scatter.buildings, w.grid);
    w.add(town);
    w.groundChunks.push(...town.userData.chunks);
    const lots = buildLots(w.ground.lots, models, w.scatter.lights);
    w.add(lots);
    for (const mesh of lots.children) w.groundChunks.push({ mesh, x: mesh.position.x, z: mesh.position.z, far: mesh.userData.far });
    if (w.scatter.harbors) w.add(buildHarbors(w.scatter.harbors, w.grid));
    if (w.scatter.okuyama) w.add((w.okuyama = new OkuyamaView(w.scatter.okuyama, models, w.grid)).group);
    if (w.scatter.landmarks.length) {
      w.landmarks = new LandmarkView(w.scatter.landmarks, models);
      w.add(w.landmarks.group);
    }
    const stations = buildStations(w.scatter.stations, w.grid);
    w.add(stations);
    for (const { pad } of w.scatter.stations) w.groundChunks.push({ mesh: stations.getObjectByName(`station-${pad.id}`), x: pad.cx, z: pad.cz });
    await step('GROWING THE FOREST');
    const trees = buildTrees(w.scatter.trees);
    w.treeChunks = trees.chunks;
    w.add(trees.group);
    const greenery = buildGreenery(w.scatter.greenery);
    w.treeChunks.push(...greenery.chunks);
    w.add(greenery.group);
    const fields = buildFields(w.scatter.fields, w.ground, w.grid);
    w.treeChunks.push(...fields.chunks);
    w.add(fields.group);
    for (const g of w.root.children) if (STILL.has(g.name)) leaveToCard(g);
    w.buildMs = performance.now() - t0;
    return w;
  }

  constructor() {
    /** @type {Record<string, import('./lots.js').ModelData>} */
    this.models = {};
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(FOG.color);
    this.scene.fog = new THREE.Fog(FOG.color, FOG.near, FOG.far);
    this.skyView = new SkyView();
    this.sky = this.skyView.group;
    this.scene.add(this.sky);
    this.rain = new RainView();
    this.scene.add(this.rain.lines);
    /** The weather level, 0 dry to 1 a storm (`render/weather.js`). */
    this.weather = 0;
    /** How wet the road is, 0 to 1: it soaks after the rain starts and dries long after it stops. */
    this.wet = 0;
    /** The changing weather, or null while a fixed one is set. @type {WeatherFront | null} */
    this.front = null;
    this.hemi = new THREE.HemisphereLight(0x4a5a82, 0x101012, 1.0);
    this.key = new THREE.DirectionalLight(0xa4b6e0, 0.9);
    this.scene.add(this.hemi, this.key, this.key.target);
    this.shadows = new SunShadows(this.scene, this.key);
    // The wide map takes the trees' crossed cards, a tenth of the work of their crowns. What is seen is already picked by then, and the next frame picks anew.
    this.shadows.onMap = (wide) => {
      for (const { mesh } of this.treeChunks) if (mesh.visible) /** @type {any} */ (mesh).showInShadow?.(wide);
    };
    /** The hour of the day, 0 to 24 (`render/daylight.js`), and whether it runs. */
    this.hour = HOURS.night;
    this.cycling = false;
    /** The cloud cover, 0 to 1, from the weather. */
    this.cloud = 0;
    this.look = skyLook(this.hour, this.cloud);
    this.applySky();
    this.root = new THREE.Group();
    this.scene.add(this.root);
    /** @type {Ground} */
    this.ground = null;
    /** @type {ReturnType<typeof scatterWorld>} */
    this.scatter = null;
    /** Where the undercover cars wait, with the ground's height under each (world/stakeouts.js). @type {import('./stakeouts.js').StakeoutSpot[]} */
    this.stakeouts = [];
    /** @type {LightGrid} */
    this.grid = null;
    /** @type {{ mesh: THREE.InstancedMesh, x: number, z: number, far?: number }[]} */
    this.treeChunks = [];
    /** @type {{ mesh: THREE.Object3D, x: number, z: number, far?: number }[]} */
    this.groundChunks = [];
    this.buildMs = 0;
    /** @type {LampGlow | null} */
    this.lampGlow = null;
    /** The map's own landmarks (a map that lists none has no view). @type {LandmarkView | null} */
    this.landmarks = null;
    /** The high country's river, ropes and steam. @type {OkuyamaView | null} */
    this.okuyama = null;
    /** @type {ReturnType<typeof buildOcean> | null} */
    this.ocean = null;
    /** @type {BreakerView | null} */
    this.breakers = null;
    /** The mountains past the fog (a map without snow has none). @type {THREE.Mesh | null} */
    this.range = null;
  }

  /** @param {THREE.Object3D} obj */
  add(obj) {
    if (!LIT_ONLY.has(obj.name)) shade(obj, !FLAT_LYING.has(obj.name));
    this.root.add(obj);
  }

  /**
   * Sets the weather: the roads soak, the fog closes in and the rain falls.
   * @param {number} level 0 to 1
   */
  setWeather(level) {
    this.front = null;
    const look = weatherLook(level);
    this.applyWeather(level, look.wet, look.cloud);
    this.applySky();
  }

  /** Lets the weather change by itself, from a dry road. */
  changeWeather() {
    this.setWeather(0);
    this.front = new WeatherFront();
  }

  /** @param {number} level @param {number} wet how soaked the road is @param {number} cloud */
  applyWeather(level, wet, cloud) {
    this.weather = level;
    this.wet = wet;
    this.cloud = cloud;
    const look = weatherLook(level);
    psxUniforms.uWet.value = wet;
    const fog = /** @type {THREE.Fog} */ (this.scene.fog);
    fog.near = look.fogNear;
    fog.far = look.fogFar;
    // Rain clouds hang on the peaks.
    if (ALPINE) psxUniforms.uHigh.value.set(HIGH_AIR[0], HIGH_AIR[1], HIGH_AIR[2] * (1 - level), HIGH_AIR[3] * Math.max(0, 1 - 1.6 * level));
  }

  /**
   * Fixes the time of day. @param {number} hour 0 to 24
   */
  setTime(hour) {
    this.hour = hour;
    this.cycling = false;
    this.applySky();
  }

  /**
   * Starts the clock running from an hour; it stops at night (`render/daylight.js`).
   * @param {number} [from]
   */
  startCycle(from = CYCLE_START) {
    this.hour = from;
    this.cycling = true;
    this.applySky();
  }

  /**
   * Sets the light, the fog and the sky from the hour and the cloud cover.
   * @param {number} [dt] seconds, for the clouds' drift
   */
  applySky(dt = 0) {
    const look = skyLook(this.hour, this.cloud);
    this.look = look;
    this.skyView.update(look, dt);
    setSrgb(this.hemi.color, look.hemiSky);
    setSrgb(this.hemi.groundColor, look.hemiGround);
    this.hemi.intensity = look.hemi;
    setSrgb(this.key.color, look.keyColor);
    this.key.intensity = look.keyIntensity;
    setSrgb(/** @type {THREE.Color} */ (this.scene.background), look.fog);
    setSrgb(/** @type {THREE.Fog} */ (this.scene.fog).color, look.fog);
    psxUniforms.uLamp.value = look.lamp;
    setSrgb(psxUniforms.uEnvSky.value, look.mid);
    setSrgb(psxUniforms.uEnvHorizon.value, look.horizon);
    setSrgb(psxUniforms.uEnvRoad.value, look.below);
    psxUniforms.uWindows.value = look.windows;
    this.ocean?.setLook(look, this.weather);
  }

  /**
   * Per frame: runs the clock and drifts the clouds. @param {number} dt
   */
  stepSky(dt) {
    if (this.cycling) {
      this.hour = advanceClock(this.hour, dt);
      if (this.hour >= HOURS.night) this.cycling = false;
    }
    this.applySky(dt);
    this.ocean?.step(dt);
    this.landmarks?.step(dt);
    this.okuyama?.step(dt);
  }

  /**
   * Per frame: changes the weather while driving and moves the rain. @param {number} dt
   * @param {{ vx: number, vy?: number, vz: number }} [vel] the camera's velocity, given only while driving
   * @param {{ x: number, z: number }} [at] the camera's position
   */
  stepWeather(dt, vel, at) {
    if (this.front && vel) {
      const { level, wet, cloud } = this.front.step(dt);
      this.applyWeather(level, wet, cloud);
    }
    this.rain.update(dt, this.weather, vel, at);
  }

  /**
   * Per frame: keep the sky around the camera, hide tree chunks lost in the fog, and
   * set the local light (psx.js) from the baked lights around `focus`, the player car.
   * @param {THREE.Camera} camera
   * @param {THREE.Vector3} [focus]
   */
  update(camera, focus) {
    const p = camera.position;
    this.sky.position.copy(p);
    this.ocean?.update(camera, this.look, this.weather);
    this.lampGlow?.update(p, this.look.lamp, psxUniforms.uWet.value);
    this.landmarks?.update(p, this.look.lamp);
    this.okuyama?.update(camera, this.look);
    const reach = mapReach(camera);
    if (this.shadows.on) this.shadows.update(camera, this.look.lightDir, reach ? this.ground.at(p.x, p.z).h : focus?.y ?? p.y, reach);
    else this.key.position.set(...this.look.lightDir).add(this.key.target.position);
    if (this.range) this.range.visible = !reach;
    for (const c of this.treeChunks) c.mesh.visible = Math.hypot(c.x - p.x, c.z - p.z) < (reach ? reach + CHUNK_REACH : c.far ?? TREE_DRAW);
    for (const c of this.groundChunks) c.mesh.visible = Math.hypot(c.x - p.x, c.z - p.z) < (reach ? reach + CHUNK_REACH : c.far ?? GROUND_DRAW);
    if (focus) {
      sampleLight(this.grid, focus.x, focus.y + 0.8, focus.z, psxUniforms.uLocalColor.value, _dir);
      psxUniforms.uLocalColor.value.multiplyScalar(this.look.lamp);
      addBeamLight(focus.x, focus.y + 0.8, focus.z, psxUniforms.uLocalColor.value, _dir);
      psxUniforms.uLocalDir.value.copy(_dir).transformDirection(camera.matrixWorldInverse);
    }
  }
}
