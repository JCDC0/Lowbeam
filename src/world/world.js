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
import { buildBores } from './build-bores.js';
import { BORE_DARK, boreEyeAdapt, boreLightFactor, collectBoreLights } from './bores.js';
import { buildHighway } from './build-highway.js';
import { buildFences, fencePieces } from './build-fences.js';
import { WalksView } from './build-walks.js';
import { modelKey, packMap, readMap, writeMap } from './world-cache.js';
import { buildLaybys } from './build-laybys.js';
import { BreakerView } from './breaker-view.js';
import { buildVending } from './build-vending.js';
import { buildPoles } from './build-poles.js';
import { buildGuideSigns } from './build-guide-signs.js';
import { buildLamps, buildTown } from './props.js';
import { cutMesh, mainGroups } from './chunks.js';
import { Horizon } from './horizon.js';
import { LampGlow } from './build-lamp-glow.js';
import { buildTrees, freeze, mapReach } from './build-trees.js';
import { buildGreenery } from './build-greenery.js';
import { buildFields } from './build-fields.js';
import { buildLots, loadModels } from './build-lots.js';
import { lotRoofs } from './lots.js';
import { LandmarkView } from './build-landmarks.js';
import { buildHarbors } from './build-harbors.js';
import { buildStreetLife } from './build-street-life.js';
import { buildPagoda } from './build-pagoda.js';
import { buildTemple } from './build-temple.js';
import { buildIsles } from './build-isles.js';
import './build-isles-west.js';
import './build-wonders.js';
import { ScreenView } from './build-screen.js';
import { WatersideView } from './build-waterside.js';
import { LandformsView } from './build-landforms.js';
import { OkuyamaView } from './build-okuyama.js';
import { WatersView } from './build-waters.js';
import { ResortView } from './build-resort.js';
import { GUNSHIP_MODELS, HELI_MODELS, HUNTER_MODELS } from '../police/heli-view.js';
import { CARRIER_MODELS } from '../police/carrier-view.js';
import { PURSUIT_MODELS } from '../police/pursuit-view.js';
import { loadFonts } from '../render/fonts.js';
import { LANDMARK_MODELS, LOTS } from './layout.js';
import { buildStations } from './gas-station.js';
import { SunShadows, shade } from '../render/shadows.js';
import { SkyView, setSrgb } from '../render/sky.js';
import { CYCLE_START, HOURS, advanceClock, skyLook } from '../render/daylight.js';
import { RainView } from '../render/rain.js';
import { TrafficNet } from '../traffic/net.js';
import { placeSignals } from './signals.js';
import { CoverGrid, coverAt, placeRoofs } from './rain-cover.js';
import { AIR_DRY, WeatherFront, weatherLook } from '../render/weather.js';

const _dir = new THREE.Vector3();
const _eye = new THREE.Vector3();

export const FOG = { color: 0x070a14, ...AIR_DRY };
/** Over the mountains the air is thin (`uHigh` in psx.js): from the first height to the second, how much thinner the fog, and how much of a far peak it leaves to see on a dry day. */
const HIGH_AIR = [170, 330, 0.5, 0.5];
/** Models that stand along a rope and are placed there, not in the list of landmarks. */
const OKUYAMA_MODELS = ['oku_cabin', 'oku_pylon', 'oku_liftpole'];
/**
 * A chunk is hidden once it is lost in the haze, or sooner where it holds only small things: at the distance given here they are a pixel or
 * two high.
 */
const SMALL = { fences: 620, highway: 900, poles: 760, signs: 900, vending: 420, lamps: 1100, laybys: 700 };
/** From here on a chunk is drawn without its small parts (`mainGroups`), meters. */
const PLAIN = 450;
/** Side of the squares the meshes that hold a whole map's worth of one thing are cut into. */
const SQUARE = 256;
/** From the middle of a piece of the world to its far corner, for the live map, which draws only what its camera sees. */
const CHUNK_REACH = 240;

/** Groups that take shadows and throw none: they lie on the ground, or are too small to be missed. A tree's near shapes are made as the player comes and see to themselves (`build-trees.js`). */
const FLAT_LYING = new Set(['terrain', 'roads', 'laybys', 'plots']);
const LIT_ONLY = new Set(['ocean', 'range', 'lamp-glow']);

/** Groups whose meshes never change once built. */
const STILL = new Set(['terrain', 'roads', 'bridges', 'highway', 'fences', 'town', 'plots', 'fields', 'laybys', 'harbors', 'poles', 'guide-signs', 'vending', 'lamps']);

/** Groups that also stay where they are put, though their arrays are read again. */
const PLACED = new Set(['lots', 'stations', 'range']);

/** The arrays of a still mesh go once the graphics card has them: 370 MB on Kuroshio that nothing reads again. @this {any} */
function dropArray() {
  this.array = null;
}

/**
 * @typedef {{ mesh: THREE.Object3D, x: number, z: number, far?: number, hidden?: boolean, land?: boolean, top?: number, radius?: number, groups?: THREE.GeometryGroup[], main?: THREE.GeometryGroup[] | null }} Chunk
 * `far` is how far off it is drawn at the most, `land` that it is drawn past the haze of a storm: a hill stands against the sky as one whole shape, `top` its highest point, `radius` how far it reaches from (x, z), `main` what is left of its `groups` from afar
 */

/** Notes how high and how wide a chunk is, and its main parts, while the arrays are there. @param {Chunk} c @param {boolean} alone whether no other mesh has its geometry */
function measure(c, alone) {
  const { mesh } = c;
  const box = new THREE.Box3();
  mesh.updateWorldMatrix(true, true);
  mesh.traverse((/** @type {any} */ o) => {
    if (!o.isMesh && !o.isLine) return;
    if (o.isInstancedMesh) {
      if (!o.boundingSphere) o.computeBoundingSphere();
      box.union(o.boundingSphere.getBoundingBox(new THREE.Box3()).applyMatrix4(o.matrixWorld));
      return;
    }
    if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
    box.union(o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld));
  });
  if (box.isEmpty()) return;
  c.top = box.max.y;
  c.radius = Math.hypot(Math.max(box.max.x - c.x, c.x - box.min.x), Math.max(box.max.z - c.z, c.z - box.min.z));
  if (!alone || !(/** @type {any} */ (mesh).isMesh) || /** @type {any} */ (mesh).isInstancedMesh) return;
  c.main = mainGroups(/** @type {THREE.Mesh} */ (mesh));
  if (c.main) c.groups = /** @type {THREE.Mesh} */ (mesh).geometry.groups;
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
    const models = await loadModels([...LOTS.map((l) => l.model), ...LANDMARK_MODELS.map((l) => l.model), ...(ALPINE ? OKUYAMA_MODELS : []), ...HELI_MODELS, ...HUNTER_MODELS, ...GUNSHIP_MODELS, ...CARRIER_MODELS, ...PURSUIT_MODELS]);
    /** Every Blender model loaded for the world (the landmarks, the police helicopter, the spike strip). */
    w.models = models;
    const key = modelKey(models);
    const saved = fast ? await readMap(key) : null;
    w.ground = saved ? saved.ground : new Ground();
    await step('PLACING LAMPS AND TREES');
    // The lamps keep clear of the traffic signals. The Drive takes this net over.
    if (!saved) w.net = new TrafficNet(w.ground.roads);
    w.scatter = saved ? saved.scatter : scatterWorld(w.ground, { models, signals: w.net ? placeSignals(w.net, w.ground) : [] });
    w.stakeouts = placeStakeouts(w.ground);
    const boreLights = w.ground.roads.hasBores ? collectBoreLights(w.ground, w.scatter.lights, WORLD_HALF + 100) : [];
    const allLights = boreLights.length ? [...w.scatter.lights, ...boreLights] : w.scatter.lights;
    w.grid = new LightGrid(allLights);
    installPools(allLights, WORLD_HALF + 100);
    w.rain.setCover(new CoverGrid(coverAt(w.ground, [...placeRoofs(w.scatter.stations, w.scatter.highway.plazas), ...lotRoofs(w.ground.lots, models)])));
    await step('CUTTING THE TERRAIN');
    const terrain = buildTerrain(w.ground, w.grid);
    w.add(terrain);
    w.groundChunks.push(...terrain.userData.chunks.map((/** @type {Chunk} */ c) => ({ ...c, land: true })));
    if (ALPINE) w.add((w.range = buildRange(w.ground)));
    w.ocean = buildOcean(w.ground, w.scatter, w.skyView);
    w.ocean.setLook(w.look, w.weather);
    w.add(w.ocean.group);
    await step('LAYING THE ROADS');
    const roads = buildRoads(w.ground, w.grid, w.scatter.deadEnds);
    w.add(roads);
    w.groundChunks.push(...roads.userData.chunks);
    if (w.scatter.walks?.walks.length) {
      w.walks = new WalksView(w.scatter.walks, w.grid);
      w.root.add(w.walks.group);
    }
    w.addCut(buildBridges(w.scatter.bridges, w.ground, w.grid));
    const highway = buildHighway(w.scatter.highway, w.grid);
    w.add(highway);
    w.addChunks(highway.userData.chunks, SMALL.highway);
    await step('LAYING THE ROADS');
    const fences = buildFences(w.scatter.fences, w.grid, saved?.fences);
    if (fast && !saved) await writeMap(key, packMap(w.ground, w.scatter), fencePieces(fences));
    w.add(fences);
    w.addChunks(fences.userData.chunks, SMALL.fences);
    w.scatter.fences.steps = [];
    w.add(buildLaybys(w.ground, w.grid));
    w.breakers = new BreakerView(w.scatter.breakers, w.grid, w.ground);
    w.add(w.breakers.group);
    await step('BUILDING THE CITY');
    const lamps = new THREE.Group();
    lamps.name = 'lamps';
    lamps.add(buildLamps(w.scatter.lamps, w.grid));
    w.addCut(lamps, SMALL.lamps);
    w.lampGlow = new LampGlow([...w.scatter.lamps.filter((l) => !l.dark), ...w.scatter.poles.poles.flatMap((p) => p.lamp ?? []), ...(w.scatter.waterside?.lamps ?? [])]);
    w.add(w.lampGlow.mesh);
    w.addCut(buildVending(w.scatter.vending, w.grid), SMALL.vending);
    w.addCut(buildGuideSigns(w.scatter.guides, w.grid), SMALL.signs);
    const poles = buildPoles(w.scatter.poles, w.grid);
    w.add(poles);
    w.addChunks(poles.userData.chunks, SMALL.poles);
    const town = buildTown(w.scatter.buildings, w.grid);
    w.add(town);
    w.add(town.userData.plots);
    w.groundChunks.push(...town.userData.chunks);
    const lots = buildLots(w.ground.lots, models, w.scatter.lights);
    w.add(lots);
    for (const mesh of lots.children) w.groundChunks.push({ mesh, x: mesh.position.x, z: mesh.position.z, far: mesh.userData.far });
    if (w.scatter.harbors) {
      const hg = buildHarbors(w.scatter.harbors, w.grid, w.ocean?.uniforms);
      if (hg.userData.boats) {
        w.boats = hg.userData.boats;
        w.add(w.boats);
      }
      w.addCut(hg);
      if (w.scatter.harbors.streetLife?.length) {
        w.streetLife = buildStreetLife(w.scatter.harbors.streetLife, w.grid);
        w.add(w.streetLife.group);
      }
      if (w.scatter.harbors.temple) {
        w.temple = buildTemple(w.scatter.harbors.temple, w.grid);
        w.add(w.temple.group);
      }
      if (w.scatter.harbors.pagoda) w.add(buildPagoda(w.scatter.harbors.pagoda, w.grid).group);
      if (w.scatter.harbors.isles) {
        w.isles = buildIsles(w.scatter.harbors.isles, w.grid, w.ocean?.uniforms);
        w.add(w.isles.group);
      }
    }
    if (w.scatter.screen) {
      w.screen = new ScreenView(w.scatter.screen, w.grid);
      w.add(w.screen.group);
    }
    if (w.scatter.waterside) {
      w.waterside = new WatersideView(w.scatter.waterside, w.grid);
      w.add(w.waterside.group);
      w.groundChunks.push(...w.waterside.places);
    }
    if (w.scatter.landforms) {
      w.landforms = new LandformsView(w.scatter.landforms, w.grid);
      w.root.add(w.landforms.group);
    }
    if (w.scatter.okuyama) w.add((w.okuyama = new OkuyamaView(w.scatter.okuyama, models, w.grid)).group);
    if (w.ground.waters && (w.ground.waters.rivers.length || w.ground.waters.lakes.length || w.ground.waters.falls.length)) {
      w.root.add((w.waters = new WatersView(w.ground.waters, w.grid)).group);
    }
    if (w.scatter.resort) w.add((w.resort = new ResortView(w.scatter.resort, w.grid)).group);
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
    w.stands = [trees.stand, greenery.stand];
    const fields = buildFields(w.scatter.fields, w.ground, w.grid);
    w.treeChunks.push(...fields.chunks);
    w.add(fields.group);
    // A model that stands in several places is one geometry: what is left out of it would be missing everywhere.
    const users = new Map();
    const all = [...w.treeChunks, ...w.groundChunks];
    for (const { mesh } of all) users.set(/** @type {any} */ (mesh).geometry, (users.get(/** @type {any} */ (mesh).geometry) ?? 0) + 1);
    for (const c of all) measure(c, users.get(/** @type {any} */ (c.mesh).geometry) === 1);
    if (w.ground.roads.hasBores) {
      w.bores = buildBores(w.ground, w.grid);
      if (w.bores) w.root.add(w.bores.group);
    }
    w.horizon = new Horizon((x, z) => w.ground.hf.at(x, z));
    for (const g of w.root.children) {
      if (STILL.has(g.name)) leaveToCard(g);
      if (STILL.has(g.name) || PLACED.has(g.name)) freeze(/** @type {THREE.Group} */ (g));
    }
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
      for (const s of this.stands) s.visible = !wide;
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
    /** @type {Chunk[]} */
    this.treeChunks = [];
    this.turn = 0;
    this.wasMap = false;
    /** What the hills hide, once the land is there. @type {Horizon | null} */
    this.horizon = null;
    /** @type {Chunk[]} */
    this.groundChunks = [];
    /** The trees near the camera, those of the woods and those of the streets. @type {THREE.Object3D[]} */
    this.stands = [];
    this.buildMs = 0;
    /** The traffic's net, when the map was laid out in this visit. @type {TrafficNet | null} */
    this.net = null;
    /** @type {LampGlow | null} */
    this.lampGlow = null;
    /** The map's own landmarks (a map that lists none has no view). @type {LandmarkView | null} */
    this.landmarks = null;
    /** Hoshi Island's circuit and wheel. @type {ResortView | null} */
    this.resort = null;
    /** The high country's ropes and steam. @type {OkuyamaView | null} */
    this.okuyama = null;
    /** Rivers, elevated lakes, and waterfalls. @type {WatersView | null} */
    this.waters = null;
    /** @type {ReturnType<typeof buildOcean> | null} */
    this.ocean = null;
    /** @type {THREE.Group | null} */
    this.boats = null;
    /** @type {ReturnType<typeof buildStreetLife> | null} */
    this.streetLife = null;
    /** @type {WatersideView | null} */
    this.waterside = null;
    /** @type {WalksView | null} */
    this.walks = null;
    /** @type {LandformsView | null} */
    this.landforms = null;
    /** @type {ReturnType<typeof buildTemple> | null} */
    this.temple = null;
    /** @type {ReturnType<typeof buildIsles> | null} */
    this.isles = null;
    /** @type {ScreenView | null} */
    this.screen = null;
    /** @type {BreakerView | null} */
    this.breakers = null;
    /** The mountains past the fog (a map without snow has none). @type {THREE.Mesh | null} */
    this.range = null;
    /** @type {ReturnType<typeof buildBores>} */
    this.bores = null;
    this.boreLight = 1;
    this.boreIn = false;
    this.boreExposure = 1;
    this.boreLampMix = 0;
    /** @type {THREE.Vector3 | null} */
    this.eyePos = null;
  }

  /** @param {{ mesh: THREE.Object3D, x: number, z: number }[]} chunks @param {number} far how far off they are drawn, meters */
  addChunks(chunks, far) {
    for (const c of chunks) this.groundChunks.push({ ...c, far });
  }

  /** Adds a group whose meshes each cover the whole map, cut into squares. @param {THREE.Group} group @param {number} [far] */
  addCut(group, far) {
    for (const mesh of [...group.children]) {
      if (!(/** @type {any} */ (mesh).isMesh)) continue;
      group.remove(mesh);
      for (const piece of cutMesh(/** @type {THREE.Mesh} */ (mesh), SQUARE)) {
        group.add(piece);
        const { center } = /** @type {THREE.Sphere} */ (piece.geometry.boundingSphere);
        this.groundChunks.push({ mesh: piece, x: center.x, z: center.z, far });
      }
    }
    this.add(group);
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
    this.rain.update(0, level);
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
    fog.near = look.airNear;
    fog.far = look.airFar;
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
    const f = this.boreLight;
    const look = skyLook(this.hour, this.cloud);
    this.look = this.boreExposure === 1 ? look : { ...look, grade: { ...look.grade, exposure: look.grade.exposure * this.boreExposure } };
    this.skyView.update(look, dt);
    setSrgb(this.hemi.color, look.hemiSky);
    setSrgb(this.hemi.groundColor, look.hemiGround);
    this.hemi.intensity = look.hemi * f;
    setSrgb(this.key.color, look.keyColor);
    this.key.intensity = look.keyIntensity * f;
    setSrgb(/** @type {THREE.Color} */ (this.scene.background), look.fog);
    setSrgb(/** @type {THREE.Fog} */ (this.scene.fog).color, look.fog);
    if (f < 1) {
      /** @type {THREE.Color} */ (this.scene.background).multiplyScalar(f);
      /** @type {THREE.Fog} */ (this.scene.fog).color.multiplyScalar(f);
    }
    this.boreLampMix = f < 1 ? (1 - f) / (1 - BORE_DARK.minLight) : 0;
    psxUniforms.uLamp.value = Math.max(look.lamp, this.boreLampMix);
    setSrgb(psxUniforms.uEnvSky.value, look.mid);
    setSrgb(psxUniforms.uEnvHorizon.value, look.horizon);
    setSrgb(psxUniforms.uEnvRoad.value, look.below);
    if (f < 1) {
      psxUniforms.uEnvSky.value.multiplyScalar(f);
      psxUniforms.uEnvHorizon.value.multiplyScalar(f);
      psxUniforms.uEnvRoad.value.multiplyScalar(f);
    }
    psxUniforms.uWindows.value = look.windows;
    this.ocean?.setLook(look, this.weather);
    if (this.boats || this.isles?.boats) {
      const fog = /** @type {THREE.Fog} */ (this.scene.fog);
      for (const grp of [this.boats, this.isles?.boats]) {
        if (!grp) continue;
        for (const child of grp.children) {
          const u = /** @type {any} */ (child).material?.uniforms;
          if (!u) continue;
          u.uFogColor.value.copy(fog.color);
          u.uFogNear.value = fog.near;
          u.uFogFar.value = fog.far;
        }
      }
    }
  }

  /**
   * Per frame: runs the clock and drifts the clouds. @param {number} dt
   */
  stepSky(dt) {
    if (this.cycling) {
      this.hour = advanceClock(this.hour, dt);
      if (this.hour >= HOURS.night) this.cycling = false;
    }
    if (this.ground?.roads?.hasBores && this.eyePos) {
      const st = boreLightFactor(this.ground.roads, this.eyePos.x, this.eyePos.z, this.eyePos.y);
      this.boreIn = st.inBore;
      this.boreLight = st.light;
      this.boreExposure = boreEyeAdapt(this.boreExposure, this.boreIn, dt);
    }
    this.applySky(dt);
    this.ocean?.step(dt);
    this.streetLife?.update(dt);
    this.landmarks?.step(dt);
    this.okuyama?.step(dt);
    this.waters?.step(dt);
    this.waterside?.step(dt);
    this.landforms?.step(dt);
    this.resort?.step(dt);
    this.isles?.step(dt);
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
   * Per frame: keep the sky around the camera, hide the chunks lost in the haze, and
   * set the local light (psx.js) from the baked lights around `focus`, the player car.
   * @param {THREE.Camera} camera
   * @param {THREE.Vector3} [focus]
   */
  update(camera, focus) {
    const p = camera.position;
    this.sky.position.copy(p);
    const reach = mapReach(camera);
    if (this.bores) {
      this.eyePos = _eye.copy(p);
      const bState = this.bores.update(camera);
      const prevLight = this.boreLight;
      this.boreLight = bState.light;
      this.boreIn = bState.inBore;
      if (bState.light !== prevLight) this.applySky(0);
    }
    this.ocean?.update(camera, this.look, this.weather);
    this.lampGlow?.update(this.look.lamp, psxUniforms.uWet.value);
    this.landmarks?.update(p, this.look.lamp);
    this.okuyama?.update(camera, this.look);
    this.waters?.update(camera, this.look);
    this.landforms?.update(camera, this.look);
    this.walks?.update(camera);
    this.resort?.update(camera);
    this.isles?.update(camera);
    if (this.shadows.on) this.shadows.update(camera, this.look.lightDir, reach ? this.ground.at(p.x, p.z).h : focus?.y ?? p.y, reach);
    else this.key.position.set(...this.look.lightDir).add(this.key.target.position);
    if (this.range) this.range.visible = !reach;
    const jumped = !reach && !!this.horizon?.update(p);
    const fullCheck = jumped || (this.wasMap && !reach);
    this.wasMap = !!reach;
    this.turn = (this.turn + 1) % 4;
    const haze = /** @type {THREE.Fog} */ (this.scene.fog).far;
    for (const list of [this.treeChunks, this.groundChunks]) {
      for (let i = 0; i < list.length; i++) {
        const c = list[i];
        const d = Math.sqrt((c.x - p.x) ** 2 + (c.z - p.z) ** 2);
        const seen = reach ? d < reach + CHUNK_REACH : d - (c.radius ?? 0) < (c.land ? AIR_DRY.far : haze) && d < (c.far ?? Infinity);
        // By turns, as the skyline itself is kept: nothing comes out from behind a hill within three frames.
        if (seen && !reach && c.top !== undefined && (fullCheck || (i + this.turn) % 4 === 0)) c.hidden = !!this.horizon?.hides(c.x, c.z, /** @type {number} */ (c.radius), c.top);
        c.mesh.visible = seen && (!!reach || !c.hidden);
        if (c.main && c.groups) /** @type {THREE.Mesh} */ (c.mesh).geometry.groups = d > PLAIN ? c.main : c.groups;
      }
    }
    if (focus) {
      sampleLight(this.grid, focus.x, focus.y + 0.8, focus.z, psxUniforms.uLocalColor.value, _dir);
      psxUniforms.uLocalColor.value.multiplyScalar(Math.max(this.look.lamp, this.boreLampMix));
      addBeamLight(focus.x, focus.y + 0.8, focus.z, psxUniforms.uLocalColor.value, _dir);
      // Right under a lamp white paint burnt out: over 1.1 only a third counts.
      const near = psxUniforms.uLocalColor.value;
      const most = Math.max(near.r, near.g, near.b);
      if (most > 1.1) near.multiplyScalar((1.1 + (most - 1.1) * 0.33) / most);
      psxUniforms.uLocalDir.value.copy(_dir).transformDirection(camera.matrixWorldInverse);
    }
  }
}
