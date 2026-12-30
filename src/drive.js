/**
 * Free roam: the player's car in the valley. Fixed-step physics with collisions, the
 * camera rig, refueling at the pumps, tows when the tank runs dry, resets onto the
 * nearest road, area names and the minimap.
 */

import * as THREE from 'three';
import { Car } from './vehicles/car.js';
import { chargerPush, jolt, DT } from './vehicles/physics.js';
import { plankKnocks, stepKnocks } from './vehicles/surfaces.js';
import { Colliders } from './world/collision.js';
import { BREAKER_BOUNTY, Breakers, TRIGGER_JOLT } from './world/breakers.js';
import { holdRoad } from './vehicles/road-hold.js';
import { CameraRig } from './render/cameras.js';
import { setPoolLight } from './render/pools.js';
import { Minimap } from './ui/minimap.js';
import { store } from './core/store.js';
import { KEYS, keyLabel } from './core/input.js';
import { AREA_JP, ECONOMY, WATER_LEVEL, ZONES } from './world/layout.js';
import { zoneAt } from './world/zones.js';
import { TollMeter } from './world/toll.js';
import { TrafficNet } from './traffic/net.js';
import { TrafficSim } from './traffic/sim.js';
import { TrafficRenderer } from './traffic/render.js';
import { Debris } from './traffic/debris.js';
import { Cash } from './race/cash.js';
import { CashView } from './race/cash-view.js';
import { DebrisView } from './traffic/debris-view.js';
import { launch, stepHop } from './traffic/tumble.js';
import { OilSlicks } from './world/oil.js';
import { OilView } from './world/oil-view.js';
import { Clutter } from './world/clutter.js';
import { ClutterView } from './world/clutter-view.js';
import { Firecrackers } from './race/firecrackers.js';
import { homeShape, isTangHome } from './world/homes.js';
import { addStrain, leaking, stepStrain } from './vehicles/strain.js';
import { battered, bodyCost, crash, mendBody, mendTires, rise, spikeTires } from './vehicles/damage.js';
import { playerEmp, playerFit } from './traffic/spasm.js';
import { boxSkin, buildSkin } from './weapons/skin.js';
import { carShape } from './render/car-shape.js';
import { chargeOf } from './render/field-cells.js';
import { ForceField } from './render/force-field.js';
import { GhostView } from './render/ghost.js';
import { GHOST, drivenInto } from './render/ghost-path.js';
import { PaintSheen } from './render/paint-sheen.js';
import { DamageFx } from './traffic/damage-fx.js';
import { padPoint } from './world/scatter.js';
import { clamp, wrapAngle } from './core/mathx.js';
import { createGauges, stepGauges } from './vehicles/gauges.js';
import { rockRide } from './vehicles/ride.js';
import { BURN_OUT, repairCost, repairEngine, TEMP_MAX } from './vehicles/thermal.js';
import { refillCost } from './vehicles/nitrous.js';
import { NitrousEarn } from './vehicles/nitrous-earn.js';
import { HideoutDoors } from './world/doors.js';
import { DoorsView } from './world/doors-view.js';
import { BountyBank } from './race/bank.js';
import { bountyShare, Hunters, huntersFor } from './race/hunters.js';
import { Boxes, FIRST_WEAPON } from './race/boxes.js';
import { BoxView } from './race/box-view.js';
import { RARITIES, RUSH_TIME } from './race/items.js';
import { Run } from './race/run.js';
import { climbAt, landsAt, locksAt, reelAt, runHtml } from './ui/case-view.js';
import { CaseReveal, REVEAL } from './ui/case-reveal.js';
import { DamageNumbers } from './ui/damage-numbers.js';
import { fineFor } from './race/pursuit.js';
import { Arsenal, PLAYER_SLOTS, POLICE_WEAPONS, RACER_WEAPONS, WEAPONS } from './weapons/arsenal.js';
import { WeaponEffects } from './weapons/effects.js';
import { applyEarn, applyEffects, armedTagInfo, buildScene, earnScene } from './weapons/bridge.js';
import { FX, armedTagAlpha } from './weapons/look.js';
import { MOTION, fxOn, speedFx } from './ui/screen-fx.js';
import { severity } from './render/impact.js';
import { Cluster } from './ui/cluster.js';
import { HudMotion } from './ui/hud-motion.js';
import { audio } from './audio/audio.js';
import { blastKindOf } from './audio/damage-sounds.js';
import { AIR, AirCam, CRASH, CrashCam, flightLeft } from './render/crash-cam.js';
import { SHOT, TakedownShot } from './render/takedown.js';
import { panOf } from './audio/traffic-voices.js';
import { EnvMap } from './audio/env.js';
import { boreLampTicks } from './world/bores.js';
import { Duel, canChallenge, COUNTDOWN, duelHit } from './race/duel.js';
import { EMPTY_RANGE, EMPTY_TIME, JOIN, StreetRaces } from './race/street-race.js';
import { WorldChases } from './race/world-chase.js';
import { GRID, clearGrid, gridHeat, startAt, startGrid } from './race/grid.js';
import { GridView } from './race/grid-view.js';
import { FinishView } from './race/finish-view.js';
import { CARGO, JOB, JobBoard, jobPlaces, payOf } from './race/job.js';
import { JobView } from './race/job-view.js';
import { routeTo } from './ui/route.js';
import { WayRibbon } from './render/way-ribbon.js';
import { CARS } from './vehicles/specs.js';
import { PoliceDirector, SIGHT_RANGE, VIEW_HALF, takedownBanner } from './police/director.js';
import { UNDERCOVER_KIND, Undercover, laybySpots } from './police/undercover.js';
import { StationBoard } from './police/stations.js';
import { Dispatcher, createDropPlanner, onDropRoute, straightNext } from './police/dispatch.js';
import { blockKind, hitSpikes, planRoadblock } from './police/roadblock.js';
import { clearLine } from './police/sight.js';
import { AIR_STRIP, AirStrips } from './police/air-strip.js';
import { PursuitView } from './police/pursuit-view.js';
import { bayAt, floorOf, lotBays, lotFrame, toWorld } from './world/lots.js';
import { pursuitClockText } from './ui/pursuit.js';
import { sirenVoices, rotorSound } from './audio/siren.js';
import { Rally, COUNTDOWN as RALLY_COUNTDOWN } from './race/rally.js';
import { paceNotes } from './race/pacenotes.js';
import { RALLY, WORLD_HALF } from './world/layout.js';
import { GUNSHIP_PARTS, HELI_WORTH, Heli, Skyline, helipadOf, nearestStation, fuelWarning } from './police/heli.js';
import { HeliView, meshOf } from './police/heli-view.js';
import { GUNSHIP, HELI_ROLES, Missiles, keepApart, shareAttack } from './police/gunship.js';
import { MissileView } from './police/missile-view.js';
import { Carrier, planDrop, planRunningDrop, walkForward } from './police/carrier.js';
import { heatColor } from './police/heat.js';
import { CarrierView } from './police/carrier-view.js';
import { UNIT_BY_ID, isUnit } from './traffic/kinds.js';
import { DAMAGE, UNIT_KINDS, health } from './police/units.js';
import { kindModel } from './traffic/bodies.js';
import { ParkedCars, crewSlots, kerbSlots, lotSlots, portSlots } from './traffic/parked.js';
import { ParkedView } from './traffic/parked-view.js';
import { weatherLook, FOG_DRY } from './render/weather.js';

/** How close to the rally start the car has to be stopped to begin a run. */
const RALLY_NEAR = 15;
/** Distance within which civilians are faded away under a helicopter drop (m). */
const DROP_CLEAR_CIVIL = 6;
/** Never fade a civilian this close to the player (m). */
const DROP_KEEP_CIVIL_PLAYER = 60;
/** Distance within which a dropped car's landing thud is heard (m). */
const DROP_SOUND_RANGE = 120;

/**
 * Builds a police car mesh for the transport helicopter, tinting its paint material with the kind's first
 * paint color.
 * @param {string} kindId
 */
function carrierCarMesh(kindId) {
  const kind = UNIT_BY_ID.get(kindId);
  const data = kind && kindModel(kind);
  if (!data) return null;
  const mesh = meshOf(data);
  const paint = UNIT_BY_ID.get(kindId)?.paint?.[0];
  if (paint !== undefined && Array.isArray(mesh.material)) {
    mesh.material = mesh.material.map((mat, i) => {
      if (data.materials[i]?.name === 'paint' && 'color' in mat) {
        /** @type {any} */ (mat).color.setHex(paint);
      }
      return mat;
    });
  }
  return mesh;
}

/** Formats a run time as m:ss.mmm, the way a stage board shows it. */
function fmtTime(t) {
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${m}:${s < 10 ? '0' : ''}${s.toFixed(3)}`;
}

/** Where the best run and its ghost are saved: by stage, since another map is another road. */
const RALLY_BEST = `rallyBest-${RALLY.id}`;
const RALLY_GHOST = `rallyGhost-${RALLY.id}`;
/** Key shown in prompts for the interact action. */
/** Seconds the interact key is held at a pump to repair the engine. */
const REPAIR_TIME = 1.5;
/** Seconds the interact key is held at a pump to fill the nitrous bottle. */
const N2O_FILL_TIME = 1.5;
/** Liters per second while holding the pump. */
const REFUEL_RATE = 3;
/** How far past a deck's edge a reset still puts the car back on the deck. */
const DECK_RESET = 12;
/** How close the car's center must be to a pump to use it. */
const PUMP_REACH = 3.6;
const MAX_STEPS = 12;
/** How well a place hides the player: a bay with a roof and walls, a deck overhead or a hideout's yard, and what a dead silent engine adds. */
const HIDE = { bay: 4, cover: 2.5, gorge: 1.75, silent: 1.6 };
/** A searching or patrolling unit makes out a dark, silent, standing car from this near (m): in the open, and in a bay. */
const DARK_SEEN = { open: 16, bay: 5 };
/** Seconds the starter turns, and a garage's rest between two repairs. */
const START_TIME = 0.7;
const GARAGE_REST = 6;
/** Seconds after the end of the car until it is towed, or the police have it. */
const WRECK_WAIT = 4.5;
/** Parts, slicks and slides happen this near the player (m). */
const DEBRIS_RANGE = 170;
/** What a turbo's burst heats the coolant a second (C): fuel for HEAT DUMP, and a price. */
const BURST_HEAT = 2.2;
/** Meters between two drops of a trail of oil. */
const OIL_STEP = 1.3;
/** The same for what the exhaust drips and for OIL TRAIL, and the drop from an exhaust: seconds it makes a car slippery, which is no spin. */
const DRIP = { step: 1.2, r: 0.5, amount: 0.62, hold: 1, pour: 2.4 };
/** Cars of the traffic one spike strip has spikes for. */
const STRIP_CARS = 4;
/** Banner words for each pursuit start cause. @type {Record<string, string>} */
const START_REASONS = {
  speeding: 'SPEEDING',
  camera: 'SPEED CAMERA',
  racing: 'RACING',
  ram: 'YOU RAMMED THEM',
  nearMiss: 'TOO CLOSE',
  property: 'PROPERTY DAMAGE',
  known: 'THEY KNEW YOU',
  crate: 'THE CRATE',
  hotCar: 'THE HOT CAR',
};

/** What earns a box: an escape's bounty by heat or its length without a police car wrecked (s), the heat from which it is a black case, and what is left of a cargo. */
const EARNS = { bounty: [15000, 15000, 40000, 60000, 60000], clean: 60, black: 4, cargo: 0.75 };
/** Seconds between two boxes being opened, seconds and share of the hull of FIELD WELDER, seconds of air that may bring a box, how often at most, and m/s from which BATTERING RAM works. */
const LOOT = { rest: 0.6, weldAfter: 4, weldTo: 1, air: 1, airGap: 30, nose: 200 / 3.6 };

/** What a new player is told on the very first drive, and when (s): the keys, then what there is to do. @type {[number, (key: (action: string) => string) => string][]} */
const FIRST_WORDS = [
  [3, (k) => `${k('throttle')} ${k('left')} ${k('brake')} ${k('right')}  DRIVE   ${k('handbrake')}  HANDBRAKE   ${k('nitrous')}  NITROUS`],
  [11, (k) => `STOP IN AN AMBER RING FOR A COURIER JOB   ${k('map')}  MAP`],
  [19, (k) => `RED CASES ON THE MAP, RACES AND JOBS GIVE WEAPONS   ${k('bonus')}  TAKES WHAT A CASE SHOWS`],
  [27, () => 'ESCAPES RAISE YOUR WANTED VALUE: RACERS HUNT YOU FOR IT, AND PAY WHEN WRECKED'],
];

/** Liters in the tank of a car that was towed, at least. */
const TOW_FUEL = 8;

/** What everything on the car costs to mend, yen. @param {any} s @param {{ tires?: number }} [lot] the garage it stands in, which may have cheap tires */
const mendCost = (s, lot) => repairCost(s) + bodyCost(s, lot?.tires);

/** How near to the middle of HANBIT SQUARE the crew takes a challenge (m). */
const MEET_RANGE = 26;

/** Whether a racer is in a street race or police chase now, so not to be had for a duel. @param {import('./traffic/sim.js').Agent} a */
const racesNow = (a) => (!!a.race && !a.race.done) || !!a.chase;

export class Drive {
  /**
   * @param {{ world: import('./world/world.js').World, stage: any, input: import('./core/input.js').Input,
   *           hud: import('./ui/hud.js').Hud, toast: (text: string, seconds?: number) => void }} deps
   */
  /**
   * @param {{ world: any, stage: any, input: any, hud: any, toast: (text: string, seconds?: number) => void,
   *   banner?: import('./ui/menus.js').Banner, flash?: (strength?: number) => void }} o
   */
  constructor({ world, stage, input, hud, toast, banner, flash }) {
    this.world = world;
    this.stage = stage;
    this.input = input;
    this.hud = hud;
    this.toast = toast;
    /** The big event banner (pursuits, takedowns, a blown engine); a toast where there is none. */
    this.banner = banner || ((text, o = {}) => toast(o.sub ? `${text}   ${o.sub}` : text, o.seconds));
    this.flash = flash || (() => {});
    this.colliders = new Colliders(world.scatter.circles, world.scatter.boxes);
    /** The hideouts' shutters. */
    this.doors = new HideoutDoors(world.ground.lots);
    this.colliders.addBoxes(this.doors.list.map((d) => d.box));
    this.doorsView = new DoorsView(world.root, this.doors);
    this.shutToldAt = -Infinity;
    this.ground = world.ground.fn;
    this.breakers = new Breakers(world.scatter.breakers || []);
    this.clutter = new Clutter(world.scatter.clutter || []);
    this.clutterView = new ClutterView(world.root, this.clutter);
    world.add(this.clutterView.group);
    this.firecrackers = new Firecrackers(world.scatter.harbors?.firecrackers || []);
    /** @type {{ x: number, y: number, z: number, wait: number }[]} */
    this.steamVents = [];
    let steamIdx = 0;
    for (const b of world.scatter.buildings || []) {
      if (!isTangHome(b)) continue;
      const design = homeShape(b).design;
      if (design !== 'restaurant' && design !== 'noodle') continue;
      if (steamIdx++ % 2 !== 0) continue;
      this.steamVents.push({
        x: b.x + Math.sin(b.yaw) * (b.d * 0.5 + 0.15),
        y: b.y + 2.4,
        z: b.z + Math.cos(b.yaw) * (b.d * 0.5 + 0.15),
        wait: (steamIdx * 0.37) % 1.4,
      });
    }
    for (const life of world.scatter.harbors?.streetLife || []) for (const [k, [x, y, z]] of (life.smoke || []).entries()) if (k % 2 === 0) this.steamVents.push({ x, y, z, wait: (steamIdx++ * 0.37) % 1.4 });
    /** @type {{ slot: number, x: number, z: number, left: number }[]} */
    this.steamPuffs = [];
    this.incenseWait = 0;
    this.fcFxWait = 0;
    this.breakerProvoke = false;
    this.suppressTakedownBanner = false;
    this.suppressStartBanner = false;
    this.undercover = new Undercover(laybySpots(world.ground));
    /** @type {Map<string, import('./traffic/sim.js').Agent>} */
    this.undercoverAgents = new Map();
    this.undercoverProvoke = false;
    this.minimap = new Minimap(hud.mapSlot, world.ground, undefined, () => this.raceRoute() ?? /** @type {any} */ (globalThis).window?.__lowbeam?.getRoute?.() ?? null, undefined,
      () => this.breakers.list, () => [...(this.races.joined ? this.races.active?.cars.filter((a) => a.mode !== 'wreck' && a.fade > 0) ?? [] : []), ...this.traffic.agents.filter((a) => a.hunts && a.mode !== 'wreck' && a.fade > 0)]);
    this.rig = new CameraRig(stage.camera, store.get('cameraView', 'chase'));
    /** @type {Car | null} */
    this.car = null;
    this.acc = 0;
    /** Shifts asked for and not yet made. */
    this.shiftAsk = { up: false, down: false };
    /** How many of the FIRST_WORDS have been said; a save from before them has money in it. */
    /** Kilometers driven by car (`spec.id`). @type {Record<string, number>} */
    this.odo = store.get('odo', {});
    this.told = store.get('told', store.get('money', null) === null ? 0 : FIRST_WORDS.length);
    this.driven = 0;
    this.money = store.get('money', ECONOMY.startMoney);
    /** The wanted value (race/bank.js), and the racers who come for it. */
    this.bank = new BountyBank(store.get('atRisk', null));
    this.hunters = new Hunters();
    /** The items and weapons of this run (race/run.js). */
    this.run = new Run(store.get('run', null), Math.floor(Math.random() * 2 ** 31));
    /** The heat of the pursuit that is on, 0 without one, also in the save. */
    this.chased = 0;
    /** What to tell a player whose last visit ended in a pursuit. */
    this.caught = this.payForLeaving();
    /** The case being opened: whether there is one, for how long, the rung the light is on, the card that was under the marker last, and the rest before the next. */
    this.reel = { on: false, t: 0, rung: -1, locked: false, card: -1, landed: false, rest: 0 };
    this.reveal = new CaseReveal();
    /** @type {import('./ui/case-view.js').CaseView | null} */
    this.caseView = null;
    this.damageNumbers = new DamageNumbers();
    /** @type {import('./ui/damage-numbers-view.js').DamageNumbersView | null} */
    this.damageNumbersView = null;
    this._dmgPt = { x: 0, y: 0 };
    this._projectDmg = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ z) => this.projectPointInto(x, y, z, this._dmgPt);
    /** Seconds since the last hit, in the air, and until a jump may bring a box again. */
    this.unhit = 0;
    this.airTime = 0;
    this.airRest = 0;
    /** When each powerup last worked (drive time, s), whether REPAIR DRONE is active, and seconds of ADRENALINE surge left. @type {Record<string, number>} */
    this.procs = {};
    this.welding = false;
    this.rushLeft = 0;
    /** Set once the player saves and quits; the page goes to the menu then. */
    this.leaving = false;
    /** The grid start whose events the player asks for: the menu opens. @type {import('./race/grid.js').GridStart | null} */
    this.gridAsk = null;
    /** Seconds of the push a clean start gives, and how often the police have been told of the race. */
    this.cleanStart = 0;
    this.fueled = 0;
    this.repairTimer = 0;
    this.blowsSeen = 0;
    this.areaTimer = 0;
    this.onPass = false;
    /** @type {Duel | null} the duel in progress, null when none. */
    this.duel = null;
    /** The traffic agent being raced, so it can be put back on cruise afterwards. */
    this.duelAgent = null;
    this.duelEndTimer = 0;
    this.duelEnd = '';
    this.duelHitAt = { player: -Infinity, rival: -Infinity };
    this.duelHits = { player: 0, rival: 0 };
    this.emptyTime = 0;
    /** @type {Rally | null} the Kuro Pass run in progress. */
    this.rally = null;
    /** The saved best ghost for this car, read at the start of a run. */
    this.rallyBestGhost = null;
    this.rallyEndTimer = 0;
    this.rallyEnd = '';
    this.rallyNoteCache = null;
    this.rallyNoteRoad = null;
    this.rivalDistance = Infinity;
    this.hit = { road: null, s: 0, d: 0, h: 0, edge: 0 };
    /** @type {Cluster | null} */
    this.cluster = null;
    this.hudMotion = new HudMotion();
    /** The slow shot of a police car the player wrecked. */
    this.shot = new TakedownShot();
    this.crashCam = new CrashCam();
    this.airCam = new AirCam();
    /** The hardest blow of this frame: the change of speed (m/s), to the left, and whether a weapon dealt it. */
    this.blowNow = { hit: 0, side: 0 };
    this.inShot = false;
    /** What `coast` keeps between two frames of a shot. @type {any} */
    this.shotHold = null;
    this.hudAcc = { lat: 0, vx: 0, vz: 0, ready: false, hit: 0 };
    /** @type {ReturnType<typeof createGauges> | null} */
    this.gauges = null;
    this.time = 0;
    this.env = new EnvMap(world.scatter.trees, undefined, world.ground.roads);
    this.lastBoreKey = '';
    /** Meters driven on planks and stone steps, for their knocks. */
    this.onPlanks = 0;
    this.onSteps = 0;
    this.lastBoreS = 0;
    this.humGrid = new Map();
    const putHum = (x, y, z) => {
      const k = `${Math.floor(x / 20)},${Math.floor(z / 20)}`;
      let list = this.humGrid.get(k);
      if (!list) this.humGrid.set(k, (list = []));
      list.push(x, y, z);
    };
    for (const m of world.scatter.vending || []) putHum(m.x, m.y + 1, m.z);
    for (const b of world.scatter.buildings || []) {
      if (b.kind === 'shop' || b.kind === 'konbini' || b.sign >= 0) {
        putHum(b.x + Math.sin(b.yaw) * (b.d / 2), b.y + 3, b.z + Math.cos(b.yaw) * (b.d / 2));
      }
    }
    this.weldSoundAt = -Infinity;
    // 430,000 small records that only the building of the world needed.
    world.scatter.trees = [];
    this.tolls = new TollMeter(world.scatter.highway.plazas, store.get('tollBest', {}));
    this.trafficNet = world.net ?? new TrafficNet(world.ground.roads);
    this.traffic = new TrafficSim(this.trafficNet);
    /** How many civilians there are when nothing special is on. */
    this.civilians = this.traffic.target;
    this.traffic.breakers = this.breakers;
    this.races = new StreetRaces(this.trafficNet);
    this.chases = new WorldChases(this.trafficNet);
    this.chaseProvoke = false;
    this.provokeWhy = '';
    this.finishView = new FinishView();
    world.add(this.finishView.group);
    this.gridView = new GridView(this.trafficNet);
    world.add(this.gridView.group);
    /** The player's own car while they drive a customer's (`borrow`). @type {Car | null} */
    this.own = null;
    /** Where the GPS is told to go and how far it says it is, set by the page. @type {{ to: (at: { x: number, z: number } | null) => void, left: () => number | undefined, info?: () => { route: any, along: number } | null } | null} */
    this.guide = null;
    this.wayRibbon = new WayRibbon(world.root);
    this.jobs = new JobBoard(jobPlaces(world, (x, z, y) => !this.colliders.probe(x, z, 2.2, y + 0.6) && world.scatter.stations.every((st) => st.pumps.every((p) => Math.hypot(p.x - x, p.z - z) > PUMP_REACH + 5))), (from, to) => routeTo(this.trafficNet, { ...from, yaw: 0 }, to, { most: JOB.longest })?.length ?? null, Math.random, store.get('jobs', null));
    this.boxes = new Boxes(this.jobs.places, Math.floor(Math.random() * 2 ** 31));
    this.jobs.boxes = this.boxes;
    this.jobView = new JobView();
    world.add(this.jobView.group);
    /** Seconds the player has stood still, and has held the key to give a job up. */
    this.idle = 0;
    this.giveUp = 0;
    /** Whether the player was at the place of the job's delivery a moment ago. */
    this.nearDrop = false;
    /** How the player's last street race ended, shown for `raceEndTimer` seconds. */
    this.raceEnd = '';
    this.raceEndTimer = 0;
    this.raceBannerAt = -Infinity;
    /** The race the player was last told about. @type {any} */
    this.toldRace = null;
    this.trafficView = new TrafficRenderer(world.root);
    world.shadows.movers.add(this.trafficView.root);
    this.damageFx = new DamageFx(world.root, (x, z, y) => world.ground.at(x, z, y + 0.5).h);
    this.oil = new OilSlicks();
    this.debris = new Debris();
    this.debrisView = new DebrisView(world.root);
    this.cash = new Cash();
    this.cashView = new CashView(world.root);
    world.shadows.movers.add(this.cashView.mesh);
    this.boxView = new BoxView(world.root);
    world.shadows.movers.add(this.boxView.group);
    /** Meters since the last drop of oil: the player's (0) and the hurt units'. @type {Map<number, number>} */
    this.oilRun = new Map();
    /** Meters since the last oil trail drop for each racer using oil. @type {Map<number | string, number>} */
    this.racerOilRun = new Map();
    /** Meters since the exhaust dripped and OIL TRAIL poured, seconds the player's tires stay oily, and what the turbo was doing. */
    this.dripRun = 0;
    this.pourRun = 0;
    this.oilHeld = 1.1;
    this.turboPhase = '';
    /** What of it is heard, and when the last step was (ms). @type {import('./audio/turbo-sounds.js').TurboPhase} */
    this.turboHeard = '';
    this.turboAt = 0;
    this.coughs = 0;
    /** The EMP that holds the player's car: what its fits are made of. @type {{ seed: number, time: number, left: number, cough?: boolean } | null} */
    this.stall = null;
    /** Whether STEALTH hides the car now, and what the hidden earn, in times. @type {{ hidden: boolean, bonus: number } | null} */
    this.veiled = null;
    /** Where the car that the police follow instead is. @type {{ lane: any, s: number, speed: number, at: number, from: number, holds: number, side: number } | null} `side` is how far right of its lane it drives (m), `holds` how long it lasts even when it is driven into (s). */
    this.ghost = null;
    this.sparkTimer = 0;
    /** What the car slides along this frame, for the ear. @type {import('./audio/contact-sounds.js').Rub | null} */
    this.rub = null;
    this.garageAt = -Infinity;
    /** The engine was stopped and the throttle has been let go since, so the next push starts it. */
    this.keyReady = false;
    /** The bay the player stands in, and whether the police saw them go in. */
    this.bay = null;
    this.baySeen = false;
    this.hide = 1;
    this.jam = 0;
    this.arsenal = new Arsenal();
    this.arsenal.run = this.run.mods;
    this.arsenal.equip(this.run.slots);
    this.nitrousEarn = new NitrousEarn();
    this.weaponFx = new WeaponEffects(world.root, this.damageFx.puffs);
    /** The skins of the bodies that arcs have crawled over, by their geometry. @type {WeakMap<object, import('./weapons/skin.js').Skin>} */
    this.skins = new WeakMap();
    this._worn = { skin: /** @type {any} */ (null), matrix: new THREE.Matrix4(), dent: /** @type {ArrayLike<number> | null} */ (null) };
    this._heliAt = new THREE.Matrix4();
    this.weaponFx.worn = (on) => this.wornBy(on);
    this.forceField = new ForceField();
    this.paintSheen = new PaintSheen();
    this.ghostView = new GhostView(world.root);
    /** @type {Map<number | string, number>} */
    this.nearMissLog = new Map();
    /** @type {import('./weapons/arsenal.js').ArsenalView | null} */
    this.weaponView = null;
    /** @type {import('./vehicles/nitrous-earn.js').EarnReason[]} */
    this.weaponReasons = [];
    /** @type {boolean[]} */
    this.queuedFire = PLAYER_SLOTS.map(() => false);
    /** @type {boolean[]} */
    this.lastFired = PLAYER_SLOTS.map(() => false);
    /** @type {import('./weapons/arsenal.js').ThreatView | null} */
    this.prevThreat = null;
    this.lockTickTimer = 0;
    this.threatTickTimer = 0;
    this.threatTone = 0;
    /** @type {{ x: number, y: number, z: number } | null} */
    this.lastLockPos = null;
    this.lastLockTimer = 0;
    /** @type {import('./weapons/effects.js').MineInput[]} */
    this.mineViews = [];
    /** @type {import('./ui/weapons-hud.js').ArmedTagView[]} */
    this._tags = [];
    this._proj = new THREE.Vector3();
    this._viewPos = new THREE.Vector3();
    /** @type {{ x: number | null, y: number | null, progress?: number, kind?: string, locked?: boolean } | null} */
    this._reticle = null;
    /** @type {ReturnType<TrafficSim['takeEvents']> | null} */
    this.lastEvents = null;
    // The police helicopters (heli.js): the first parked on the HQ roof, two more as backup that fly
    // in from out of town over the west and east hills at heat 4 and 5 and leave the same way.
    const policeLots = world.ground.lots.filter((p) => p.lot.kind === 'police');
    const hq = policeLots[0];
    const stationPads = policeLots.map((p) => helipadOf(p));
    const hf0 = world.ground.hf;
    const sky = (x, z) => ({ x, y: hf0.at(x, z) + 140, z, yaw: 0 });
    /** @type {Heli[]} */
    this.helis = hq ? [
      new Heli(helipadOf(hq), { role: 'hunter' }),
      new Heli(sky(-2600, 900), { slot: 1, sky: true, role: 'spotter' }),
      new Heli(sky(2600, 900), { slot: 2, sky: true, role: 'hunter' }),
      // From heat 6 on: each comes out of the dark round the player (`setHelis`).
      ...HELI_ROLES.slice(3).map((role, i) => new Heli({ x: 0, y: 400, z: 0, yaw: 0 }, { slot: i + 3, sky: true, role })),
    ] : [];
    this.missiles = new Missiles();
    this.missileView = new MissileView();
    world.add(this.missileView.group);
    this.heliViews = this.helis.map((h) => new HeliView(world.models || {}, h.role));
    this.heliDustOwed = this.helis.map(() => 0);
    this.heliMineLanes = new Map();
    this.hunterWarned = false;
    /** Whether this drive has told of missiles, and when the player's last wave went out. */
    this.missileTold = false;
    this.waveAt = -9;
    this.heliRoad = {
      locate: (x, z, yaw, y, reach) => this.trafficNet.locate(x, z, yaw, y, reach),
      sample: (l, ls, out) => this.trafficNet.sample(l, ls, out),
      next: (l) => straightNext(l, this.trafficNet),
      siblings: (l) => (this.trafficNet.byRoad.get(l.road.id) || []).filter((sib) => sib.dir === l.dir),
    };
    /** How many helicopters the police have sent after the player. */
    this.helisUp = 0;
    this.carrier = new Carrier();
    this.carrierView = new CarrierView(world.models || {}, carrierCarMesh);
    if (this.carrierView.ok) world.add(this.carrierView.group);
    /** Takedown combo banner and flash throttle state. */
    this.takedownState = { count: 0, bounty: 0, lastAt: -Infinity, flashAt: -Infinity };
    /** @type {ReturnType<typeof createDropPlanner> | null} */
    this.dropPlanner = null;
    // The police (police/director.js): the director decides, the Drive tells it what is true and
    // carries out its orders, the sim drives the units. A call for a car goes to the nearest
    // station (police/stations.js, B5): the unit appears in one of its bays and drives out.
    this.police = new PoliceDirector();
    this.heatSaved = Math.min(6, Math.max(0, Number(store.get('heat', 0)) || 0));
    this.police.heat.value = this.heatSaved;
    this.stations = new StationBoard(policeLots.map((p) => ({
      ref: p.lot.id, x: p.cx, z: p.cz, name: p.lot.sign ?? p.lot.name, model: p.lot.model, bays: lotBays(p),
    })));
    this.dispatcher = new Dispatcher({ police: this.police, stations: this.stations, traffic: this.traffic });
    /** What the director said this frame (its view is the HUD's). @type {import('./police/director.js').PoliceOrders | null} */
    this.policeOrders = null;
    /** The detection bar and the units that see the player, from the last orders. @type {{ level: number, watchers: number[] } | null} */
    this.detect = null;
    /** A toast held back until the pursuit's end card is gone. */
    this.afterReport = '';
    /** The nearest helicopter's last distance, for the rotor's Doppler. */
    this.heliDist = Infinity;
    /** The km/h of a toll gate crossed this frame, for the speed trap; one frame only. @type {number | null} */
    this.tollKmh = null;
    /** The roadblock's parked units, so they can be sent after the player when it comes down. @type {any[]} */
    this.blockUnits = [];
    /** The roadblock's barriers. @type {any[]} */
    this.blockBarriers = [];
    /** The speed and place on the road the car holds while the map is open, null while the player drives. @type {{ speed: number, left: number | null, road?: any } | null} */
    this.coasting = null;
    this.pursuitView3d = new PursuitView(world.models || {});
    this.airStrips = new AirStrips();
    world.add(this.pursuitView3d.group);
    // The units see through what the player can see through, and drive on the ground.
    const terrain = world.ground.hf;
    const roads = world.ground.roads;
    /** Whether a point hides a car: inside a building, or under the hillside (outside a bore or portal hole). @param {number} x @param {number} z @param {number} y */
    this.solid = (x, z, y) => this.colliders.solidAt(x, z, y) || (terrain.at(x, z) > y + 0.5 && !(roads.hasBores && (roads.boreAt(x, z, y) || world.ground.inHole(x, z))));
    this.sightSolid = (x, z, y) => this.solid(x, z, y) || this.firecrackers.blocksAt(x, z, y);
    this.traffic.clear = (a, b) => clearLine(a, { x: b.x, y: b.y ?? a.y, z: b.z }, this.sightSolid, roads);
    this.traffic.groundAt = (x, z, y) => world.ground.at(x, z, roads.hasBores && roads.boreAt(x, z, y) ? y : y + 1).h;
    this.traffic.waterLevelAt = (x, z) => world.ground.waterLevelAt(x, z);
    this.oilView = new OilView(world.root, this.traffic.groundAt);
    this.traffic.hitWorld = (x, z, r, y) => {
      const c = this.colliders.probe(x, z, r, y);
      return c && { nx: c.nx, nz: c.nz, depth: c.depth, px: c.px, pz: c.pz };
    };
    const deck = { road: null, s: 0, d: 0, h: 0, edge: 0, lift: 0 };
    /** Under a deck, in a bore or in a bay: out of a searchlight, and heard as through a wall. @param {number} x @param {number} z @param {number} y */
    this.covered = (x, z, y) => (roads.query(x, z, deck, 0, -Infinity, Infinity) && ((deck.lift || 0) > 2 || !!deck.road?.riverSpanAt(deck.s)) && deck.h > y + 2.5) || (roads.hasBores && !!roads.boreAt(x, z, y)) || !!bayAt(world.ground.lots, x, z);
    if (this.helis.length && this.heliViews[0].ok) {
      this.helis.forEach((h, i) => {
        world.add(this.heliViews[i].group);
        world.add(this.heliViews[i].cone);
        this.heliViews[i].update(h);
      });
      const roofs = [...world.scatter.buildings, ...world.ground.lots.map((p) => {
        const m = world.models?.[p.lot.model];
        return { x: p.cx, z: p.cz, y: p.h, w: m ? m.size[0] : 0, d: m ? m.size[2] : 0, h: m ? m.size[1] : 0 };
      })];
      const hf = world.ground.hf;
      this.heliWorld = {
        target: null,
        skyline: new Skyline((x, z) => hf.at(x, z), roofs, WORLD_HALF),
        groundAt: (x, z) => world.ground.at(x, z).h,
        // What falls lands on the deck under it, not on the ground below that.
        floorAt: (x, z, y) => this.traffic.groundAt(x, z, y),
        covered: this.covered,
        stations: stationPads,
        solid: this.solid,
        heat: 3,
        road: this.heliRoad,
        mineLanes: this.heliMineLanes,
      };
      this.dropPlanner = createDropPlanner({
        ground: world.ground,
        net: this.trafficNet,
        traffic: this.traffic,
        police: this.police,
        skyline: this.heliWorld.skyline,
        covered: this.heliWorld.covered,
        gantries: world.scatter.highway.gantries,
      });
    } else this.helis = [];
  }

  /** Smoke from those out of control, fire from those that go down. @param {number} dt */
  smokeHelis(dt) {
    const { puffs } = this.damageFx;
    for (const h of [...this.helis, this.carrier]) {
      const falls = h.state === 'fall';
      if ((!falls && h.state !== 'spin' && !(h === this.carrier && this.carrier.struck)) || Math.random() > dt * (falls ? 60 : 26)) continue;
      const at = { x: h.x + (Math.random() - 0.5) * 1.6, y: h.y + 2, z: h.z + (Math.random() - 0.5) * 1.6 };
      puffs.smoke({ ...at, vx: h.vx * 0.3, vy: 1.4, vz: h.vz * 0.3, life: 2.4, s0: 1.1, s1: 5.5, alpha: 0.6, c0: [0.16, 0.15, 0.15], c1: [0.3, 0.29, 0.28], spread: 1.2 });
      if (falls) puffs.fire({ ...at, vx: h.vx * 0.8, vy: h.vy * 0.8 + 3, vz: h.vz * 0.8, life: 0.6, w0: 1.6, w1: 0.5, h0: 2.2, h1: 0.6, alpha: 1, tint: [1.5, 0.9, 0.5] });
    }
  }

  /** A flying unit has come down: what it is worth, coins, the counter. @param {string} role @param {{ x: number, y: number, z: number, vx?: number, vz?: number }} at @param {any} s */
  heliDown(role, at, s) {
    const d = Math.hypot(at.x - s.x, at.y - s.y, at.z - s.z);
    this.damageFx.burst(at.x, at.y + 1.4, at.z, 'car', 1.8);
    audio.blast(d, panOf(s, at.x, at.z), 'heavy', undefined, { seen: this.soundClear(at.x, at.y + 2, at.z, s) });
    if (d < 60) this.bump(12 * (1 - d / 60));
    if (!this.police.active) return;
    const [name, bounty] = HELI_WORTH[role];
    const worth = Math.round(bounty * (this.police.pursuit?.bountyScale ?? 1));
    this.police.pursuit?.disable(bounty);
    for (let i = 0; i < bounty / 5000; i++) this.cash.drop(at.x, at.y + 1.5, at.z, (at.vx ?? 0) * 0.3, (at.vz ?? 0) * 0.3, 1000);
    this.banner('HELICOPTER DOWN', { sub: `${name}   +¥${worth.toLocaleString('en-US')}`, tone: 'good', seconds: 2.6 });
    audio.takedown();
  }

  /** A gunship lets a missile go, from the pods by turns. @param {Heli} h @param {any} s */
  launchMissile(h, s) {
    const [px, py, pz] = GUNSHIP_PARTS.pods[(h.hunter?.turns ?? 0) % 2];
    const [sin, cos] = [Math.sin(h.yaw), Math.cos(h.yaw)];
    const at = { x: h.x + cos * px + sin * pz, y: h.y + py, z: h.z - sin * px + cos * pz };
    this.missiles.launch(at, s, h.slot);
    if (!this.missileTold) {
      this.missileTold = true;
      this.banner('EMP MISSILE', { sub: 'TURN HARD AT THE LAST MOMENT', tone: 'bad' });
    }
    audio.weapon('radio', undefined, { d: Math.hypot(at.x - s.x, at.y - s.y, at.z - s.z), pan: panOf(s, at.x, at.z), seen: true });
  }

  /** The missiles in the air, whom they hit, and what the player is told of them. @param {number} dt @param {any} s */
  stepMissiles(dt, s) {
    if (!this.police.active) this.missiles.reset();
    const { list } = this.missiles;
    // A wave of the player's throws them off.
    if (list.length && this.time - (this.waveAt ?? -9) < 0.6) for (const m of this.missiles.clear(s.x, s.z, 30)) this.damageFx.burst(m.x, m.y, m.z, 'car', 0.35);
    const seen = this.veiled?.hidden || this.jam > 0 || this.covered(s.x, s.z, s.y) ? null : s;
    for (const e of this.missiles.step(dt, seen, { solid: this.solid, groundAt: this.heliWorld?.groundAt ?? (() => -Infinity), cars: list.length ? this.traffic.agents : [] })) {
      if (e.type === 'puff') {
        this.damageFx.dust(e.x, e.y - 0.35, e.z, 1);
        continue;
      }
      if (e.type === 'hit') {
        this.arsenal.missileHit = { from: e.from, stall: GUNSHIP.stall };
        this.bump(9);
      } else audio.impact(7, { on: 'ground', pan: panOf(s, e.x, e.z), d: Math.hypot(e.x - s.x, e.z - s.z), seen: true });
      this.damageFx.burst(e.x, e.y, e.z, 'car', 0.35);
    }
    const aim = this.police.active ? this.helis.filter((h) => h.state === 'chase' && h.turn && (h.hunter?.aim ?? 0) > 0.05).sort((a, b) => (b.hunter?.aim ?? 0) - (a.hunter?.aim ?? 0))[0] : null;
    const [m] = this.missiles.list;
    const near = m ? Math.hypot(m.x - s.x, m.z - s.z) : Infinity;
    this.arsenal.airLock = m ? { progress: clamp(1 - near / 80, 0.3, 1), timeLeft: near / m.speed, from: m.from }
      : aim?.hunter ? { progress: aim.hunter.aim / GUNSHIP.aim, timeLeft: GUNSHIP.aim - aim.hunter.aim, from: aim.slot } : null;
    this.missileView.update(this.missiles.list);
  }

  /**
   * Puts `n` helicopters after the player and sends the rest home: the HQ's first, then the backup.
   * @param {number} n
   */
  setHelis(n) {
    if (n === this.helisUp) return;
    const s = this.car?.state;
    this.helis.forEach((h, i) => {
      if (h.ring && s && h.state === 'parked' && i < n) h.comeRound(s, (x, z) => this.world.ground.hf.at(x, z));
      if (i < n) h.launch();
      else h.recall();
    });
    this.helisUp = Math.min(n, this.helis.length);
  }

  /**
   * The pursuit as the HUD shows it (A13 contract), null while there is none. The helicopter
   * alone is not a pursuit. The director's view carries the B5 fields the HUD reads: `resupply`
   * (seconds left on the 60 s clock, null otherwise), `seen` (the kinds once in sight) and
   * `heliFuel` ('low' or 'leaving', null otherwise).
   * @returns {any}
   */
  pursuitView() {
    const view = this.policeOrders ? this.policeOrders.view : null;
    if (!view) return null;
    const units = this.traffic.units().filter((a) => a.mode !== 'wreck' && a.pursuit && !a.undercover && !a.quarry);
    /** @type {Record<string, number>} */
    const byKind = {};
    for (const k of UNIT_KINDS) byKind[k.id] = 0;
    for (const u of units) {
      const k = u.kind?.id ?? 'police';
      if (k in byKind) byKind[k]++;
    }
    return {
      ...view,
      helis: this.police.active ? this.helis.filter((h, i) => i < this.helisUp && h.airborne && !h.refueling).length : 0,
      nearby: this.policeOrders?.detect.watchers.length ?? 0,
      assigned: this.police.assigned,
      byKind,
    };
  }

  /**
   * Every police car and the helicopter for the maps (A13 contract): each unit, plus the
   * helicopter while it is off the pad, with its searchlight's spot. A searching unit also
   * carries its sight cone, and the first marker carries where they think the player is.
   * @returns {{ kind: string, type?: string, x: number, z: number, yaw: number, search?: { x: number, z: number, r: number }, cone?: { r: number, half: number }, last?: { x: number, z: number, r: number } }[]}
   */
  policeMarkers() {
    /** @type {any[]} */
    const out = [];
    for (const h of this.helis) {
      if (h.state === 'parked') continue;
      out.push({ kind: 'heli', type: h.role, waits: !!h.ring && !h.turn, x: h.x, z: h.z, yaw: h.yaw, search: h.spot.on ? { x: h.spot.x, z: h.spot.z, r: h.spot.r } : undefined });
    }
    if (this.carrier.state !== 'gone') {
      out.push({ kind: 'heli', type: 'carrier', x: this.carrier.x, z: this.carrier.z, yaw: this.carrier.yaw });
    }
    const pursuit = this.police.pursuit;
    const searching = this.police.active && pursuit?.pstate === 'cooldown';
    const units = this.traffic.units();
    for (const u of units) {
      if (u.undercover) continue;
      const m = { kind: 'police', x: u.x, z: u.z, yaw: u.yaw, active: !!u.pursuit || !!u.quarry, sees: !!this.detect?.watchers.includes(u.id), chase: u.chase?.id ?? null };
      if (searching && u.pursuit) m.cone = { r: 60, half: 0.61 };
      out.push(m);
    }
    if (out.length && searching && pursuit) out[0].last = { x: pursuit.last.x, z: pursuit.last.z, r: pursuit.last.r };
    const { ghost } = this.traffic;
    if (ghost?.shown) out.push({ kind: 'ghost', x: ghost.x, z: ghost.z, yaw: ghost.yaw });
    return out;
  }

  /**
   * Steps the undercover lay-by controller, spawns or removes waiting units, and launches
   * triggered or rammed cars. Returns any banner to display after `stepPolice` runs.
   * @param {number} dt @param {any} s
   * @returns {{ text: string, sub: string, tone: import('./ui/menus.js').BannerTone } | null}
   */
  stepUndercover(dt, s) {
    /** @type {string[]} */
    const rammed = [];
    for (const [id, agent] of this.undercoverAgents) {
      if (!this.traffic.agents.includes(agent)) {
        this.undercoverAgents.delete(id);
        continue;
      }
      if (agent.undercover && agent.mode !== 'parked') rammed.push(id);
    }
    const road = this.world.ground.at(s.x, s.z, s.y).road;
    const orders = this.undercover.step(dt, {
      player: s,
      limit: road?.def.limit ?? 100,
      duel: !!this.duel || this.racesOpenly,
      pursuit: this.police.active,
      clear: (spot, p) => !this.veiled?.hidden && Math.abs((p.y ?? spot.y) - spot.y) < 6 && clearLine(spot, { x: p.x, y: p.y ?? spot.y, z: p.z }, this.solid),
      rammed,
    });
    /** @type {{ text: string, sub: string, tone: import('./ui/menus.js').BannerTone } | null} */
    let banner = null;
    for (const o of orders) {
      if (o.type === 'spawn') {
        const sp = o.spot;
        const r = this.world.ground.roads.byId.get(sp.road);
        const dir = r?.def.oneway ? 1 : sp.side;
        const lane = this.trafficNet.lane(sp.road, dir, 0);
        if (!lane) continue;
        const agent = this.traffic.spawnUndercover(UNDERCOVER_KIND, sp, lane, this.trafficNet.laneS(lane, sp.s));
        this.undercoverAgents.set(sp.id, agent);
      } else if (o.type === 'despawn') {
        const agent = this.undercoverAgents.get(o.spot.id);
        if (agent?.undercover) {
          const idx = this.traffic.agents.indexOf(agent);
          if (idx >= 0) this.traffic.agents.splice(idx, 1);
        }
        this.undercoverAgents.delete(o.spot.id);
      } else if (o.type === 'launch') {
        const agent = this.undercoverAgents.get(o.spot.id);
        this.undercoverAgents.delete(o.spot.id);
        if (agent) this.traffic.launchUndercover(agent, !!o.rammed);
        if (o.pursuit) {
          this.police.unitSpawned();
          this.police.pursuit?.involve();
        } else if (o.startPursuit) {
          this.undercoverProvoke = true;
          this.undercoverWhy = o.rammed ? 'ram' : 'speeding';
          if (o.banner) {
            this.suppressStartBanner = true;
            banner = o.banner;
          }
        }
      }
    }
    return banner;
  }

  /** Removes parked undercover cars and chooses fresh lay-by spots. */
  resetUndercover() {
    for (const a of this.undercoverAgents.values()) {
      if (a.undercover) {
        const idx = this.traffic.agents.indexOf(a);
        if (idx >= 0) this.traffic.agents.splice(idx, 1);
      }
    }
    this.undercoverAgents.clear();
    this.undercoverProvoke = false;
    this.undercoverWhy = '';
    this.suppressStartBanner = false;
    this.undercover.reset();
  }

  /**
   * One frame of the police: tell the director what is true, carry out what it says. Called from
   * the drive frame after the traffic has moved.
   * @param {number} dt @param {any} s the car state
   */
  stepPolice(dt, s) {
    const happened = this.traffic.takeEvents();
    this.lastEvents = happened;
    const weather = this.world.weather ?? 0;
    const sightScale = weatherLook(weather).fogFar / FOG_DRY.far;
    const sightRange = SIGHT_RANGE * sightScale;
    // C7's sight: a unit or a helicopter counts as seen inside the camera's view. The chase and
    // car cameras look along the rig's yaw, the others along the car's own.
    const yaw = this.rig.view === 'chase' || this.rig.view === 'car' ? this.rig.yaw : s.yaw;
    // Dark and silent, the player is a shape beside the road for whoever is not after them this moment.
    const dark = !s.ignition && s.speed < 1 && !this.baySeen && !(this.police.active && this.police.pursuit?.pstate === 'pursuit');
    const seenAt = dark ? DARK_SEEN[this.bay && !this.bay.lot.slope ? 'bay' : 'open'] : sightRange * (1 - this.arsenal.num('jammer').blind * this.jam);
    const units = this.traffic.units().filter((a) => a.mode !== 'wreck' && !a.undercover).map((a) => {
      const d = Math.hypot(a.x - s.x, a.z - s.z);
      const clear = d < seenAt && Math.abs(a.y - s.y) < 6 && !this.traffic.fooled(a) && clearLine(a, s, this.sightSolid);
      return { id: a.id, x: a.x, z: a.z, yaw: a.yaw, d, clear, kind: a.kind.id, vx: a.vx, vz: a.vz, leave: !!a.leave, parked: a.mode === 'parked', quarry: !!a.quarry || !!a.chase };
    });
    const road = this.world.ground.at(s.x, s.z, s.y).road;
    const helisUp = this.helis.filter((h, i) => i < this.helisUp);

    const hitWhy = happened.policeHit > 0
      ? 'ram'
      : this.breakerProvoke
        ? 'property'
        : this.undercoverProvoke
          ? (this.undercoverWhy || 'ram')
          : '';
    const provokeWhy = this.chaseProvoke ? (this.provokeWhy || 'racing') : '';
    const orders = this.police.update(dt, {
      player: s, units,
      limit: road?.def.limit ?? 100,
      patrols: this.traffic.patrolTarget,
      heliSees: helisUp.some((h) => h.spot.sees),
      heliFuel: fuelWarning(helisUp.filter((h) => !h.ring)),
      toll: this.tollKmh,
      duel: !!this.duel || this.racesOpenly,
      hitPolice: happened.policeHit * 100 + (this.breakerProvoke ? 1 : 0) + (this.undercoverProvoke ? 1 : 0),
      hitWhy,
      provoke: this.chaseProvoke,
      provokeWhy,
      wrecked: happened.civilWrecks,
      destroyed: happened.destroyed,
      hiding: this.hide,
      bountyScale: this.run.mods.bounty * (this.veiled?.hidden ? this.veiled.bonus : 1),
      slack: this.run.mods.bust,
      totaled: s.totaled && s.wreckAge > WRECK_WAIT,
      money: this.money,
      pickStation: (p) => {
        const st = this.stations.pick(p);
        return st ? { ref: st.ref, name: st.name } : null;
      },
      planBlock: (level) => {
        const at = this.trafficNet.locate(s.x, s.z, s.yaw, s.y + 0.5);
        return at ? planRoadblock({ lane: at.lane, s: at.s, sample: (l, x, o) => this.trafficNet.sample(l, x, o), groundAt: this.traffic.groundAt ?? undefined }, level) : null;
      },
      weather,
      rally: !!this.rally,
      carrierBusy: this.carrier.state !== 'gone',
    });
    if ((this.police.pursuit?.bust ?? 0) > 0.9 && this.run.mods.phoenix && !this.run.rose) this.riseAgain(s);
    this.tollKmh = null;
    this.breakerProvoke = false;
    this.undercoverProvoke = false;
    this.undercoverWhy = '';
    this.chaseProvoke = false;
    this.provokeWhy = '';
    this.policeOrders = orders;

    for (let i = 0; i < happened.selfWrecks.length; i++) this.police.unitRecycled();
    this.dispatcher.step(dt, s, orders, { putAway: happened.putAway, recycled: happened.recycled, viewYaw: yaw, weather });
    if (orders.airDrop) {
      const ctx = this.dropPlanner && this.carrierView.ok ? this.dropPlanner(s) : null;
      const spot = ctx ? (planRunningDrop(ctx) || planDrop(ctx)) : null;
      if (!spot) {
        this.police.dropSchedule.failed();
      } else {
        this.carrier.order(spot, s, weatherLook(weather).fogFar, orders.airDropLoad, { skyline: this.heliWorld?.skyline, level: this.police.level });
        this.dropLoad = orders.airDropLoad;
      }
    }
    if (orders.release) {
      this.traffic.command(false, { keep: this.traffic.patrolTarget, unpark: true });
      this.blockUnits = [];
      for (const a of this.blockBarriers) a.fade = 0;
      this.blockBarriers = [];
      this.hunterWarned = false;
      this.heliMineLanes.clear();
      if (this.carrier.state === 'inbound') this.carrier.enterOutbound(this.heliWorld?.skyline);
    }
    // A unit that goes home drives back to the nearest station and is put away there, its car
    // returning to that station's stock.
    for (const a of this.traffic.units()) {
      if (!a.leave || a.home || a.mode === 'wreck') continue;
      a.home = this.stations.homeFor(a.x, a.z);
    }
    this.traffic.search = orders.search;
    if (this.police.active) this.traffic.command(orders.chase === 'search' ? 'search' : 'chase', { keep: orders.keep, recruit: orders.recruit });
    this.traffic.heat = this.police.active ? this.police.level : 0;

    // The roadblock: park its units, lay the strip; send them after the player when it comes down.
    if (orders.roadblock) {
      const b = orders.roadblock;
      const kind = blockKind(this.police.level, b);
      this.blockUnits = b.units.map((u) => this.traffic.spawnParked(kind, u, b.lane, b.s));
      for (const a of this.blockUnits) this.police.pursuit?.involve();
      for (const a of this.blockBarriers) a.fade = 0;
      this.blockBarriers = (b.barriers || []).map((spot) => this.traffic.spawnBarrier(spot, b.lane, b.s));
    }
    if (orders.clearRoadblock) {
      for (const a of this.blockUnits) if (a.mode === 'parked') {
        a.mode = 'drive';
        a.free = true;
        a.pursuit = this.police.active ? 'chase' : false;
        if (!this.police.active) a.leave = true;
      }
      this.blockUnits = [];
      for (const a of this.blockBarriers) a.fade = 0;
      this.blockBarriers = [];
    }
    this.blockBarriers = this.blockBarriers.filter((b) => this.traffic.agents.includes(b));
    this.pursuitView3d.setStrip(this.police.spikes);
    const run = this.airStrips.step(dt, s);
    if (run && this.overSpikes(run)) this.policeEvent({ type: 'spiked', strip: run });
    this.pursuitView3d.setAirStrips(this.airStrips.list, this.helis.filter((h) => h.state === 'chase' && h.hunter?.load === 'strip' && (h.phase === 'pass' || h.phase === 'run')));
    this.pursuitView3d.step(dt, this.blockBarriers);

    // One helicopter goes up at heat 3, two at 4, three at 5, nineteen at 10 (`helisFor`); they go home when the pursuit ends.
    // When no player pursuit is on, a heat-3+ world chase or a police tail on a street racer calls one helicopter.
    const tailedRacer = !this.police.active ? this.tailedRacerTarget() : null;
    if (this.police.active) {
      this.setHelis(orders.helis);
    } else {
      this.setHelis(tailedRacer ? 1 : 0);
    }

    for (let i = 0; i < happened.destroyed.length; i++) this.tookDown(s);
    for (const a of this.traffic.fallen.splice(0)) {
      this.arsenal.wreckedAt(a.x, a.z, a.id);
      this.boxes.wrecked(a);
    }
    // The money and the end of the pursuit.
    let lost = 0;
    for (const e of orders.events) {
      if (e.type === 'escaped' || e.type === 'busted') audio.stinger(e.type);
      if (e.type === 'escaped') {
        this.bank.escape(e.bounty);
        const { heat, time, disabled } = e.report;
        if (Math.floor(heat) >= EARNS.black) this.earnBox('black');
        else if (e.bounty >= EARNS.bounty[Math.min(EARNS.bounty.length - 1, Math.round(heat))] || (!disabled && time >= EARNS.clean)) this.earnBox('parts');
      } else if (e.type === 'busted') {
        lost = this.bank.take();
        this.dropHunters();
        this.endRun();
      }
      if (e.type === 'start') this.chases.turn(this.traffic, s);
      if (e.type === 'spiked' && !this.overSpikes(e.strip)) continue;
      this.policeEvent(e, lost);
    }
    this.suppressTakedownBanner = false;
    this.suppressStartBanner = false;
    // The units that have seen the player and the detection bar, for the marks and the HUD.
    this.detect = orders.detect;
    this.trafficView.watchers = new Set(this.police.active ? [] : orders.detect.watchers);
    this.trafficView.detect = orders.detect.level;
    if (orders.money < 0) {
      this.money = Math.max(0, this.money + orders.money);
      store.set('money', this.money);
    }
    const chased = this.police.active ? this.police.level : 0;
    if (chased !== this.chased) store.set('chased', this.chased = chased);
    if (Math.abs(this.police.heat.value - this.heatSaved) > 0.3) this.saveHeat();
    if (orders.report) {
      store.set('atRisk', this.bank.save());
      this.endPursuit(orders.report);
    }
    // The banner shows the fine or the bounty; what happened to the car waits until it is gone.
    if (this.afterReport && !orders.view) {
      this.toast(this.afterReport, 3);
      this.afterReport = '';
    }
  }

  /** The nearest helicopter's rotor as the player hears it, from its distance and how fast that closes. @param {number} dt @param {any} s */
  rotorSound(dt, s) {
    let h = null;
    let best = Infinity;
    for (const c of this.helis) {
      if (c.state === 'parked') continue;
      const dc = Math.hypot(c.x - s.x, c.y - s.y, c.z - s.z);
      if (dc < best) {
        best = dc;
        h = c;
      }
    }
    if (this.carrier.state !== 'gone') {
      const dc = Math.hypot(this.carrier.x - s.x, this.carrier.y - s.y, this.carrier.z - s.z);
      if (dc < best) {
        best = dc;
        h = this.carrier;
      }
    }
    if (!h) {
      this.heliDist = Infinity;
      return { rate: 0, gain: 0 };
    }
    const d = best;
    const closing = Number.isFinite(this.heliDist) && dt > 0 ? (this.heliDist - d) / dt : 0;
    this.heliDist = d;
    const snd = rotorSound(d, closing);
    if ('role' in h && h.role === 'hunter') snd.gain = Math.min(1, snd.gain * 1.25);
    return snd;
  }

  /**
   * The banner for what the police just did, and the hit of a unit taken out.
   * @param {{ type: string, [k: string]: any }} e
   * @param {number} [lost] the wanted value a bust just ended
   */
  policeEvent(e, lost = 0) {
    if (e.type === 'start' && this.suppressStartBanner) return;
    if (e.type === 'destroyed') {
      const td = takedownBanner(this.takedownState, e.bounty, e.name, this.time);
      this.takedownState = td.state;
      if (!this.suppressTakedownBanner) this.banner(td.head, { sub: td.sub, tone: 'police', seconds: 2.4 });
      if (td.flash) this.flash(td.strength);
      this.bump(12);
      audio.takedown();
      this.startShot();
      return;
    }
    const yen = (n) => `¥${Math.round(n || 0).toLocaleString('en-US')}`;
    const heat = e.heat ?? 1;
    let reason = START_REASONS[e.why] ?? '';
    if (e.why === 'speeding' && Number.isFinite(e.speed)) reason = `SPEEDING ${Math.round(e.speed)} KM/H`;
    const startSub = reason ? `${reason}   HEAT ${heat}` : `HEAT LEVEL ${heat}`;
    const escapeTime = e.report?.time ?? this.police.pursuit?.time ?? 0;
    /** @type {Record<string, [string, { sub?: string, tone?: import('./ui/menus.js').BannerTone, seconds?: number, color?: string }]>} */
    const banners = {
      start: ['PURSUIT', { sub: startSub, tone: 'police' }],
      heat: [`HEAT LEVEL ${e.level}`, { sub: 'MORE UNITS RESPONDING', tone: 'police', color: heatColor(e.level) }],
      roadblock: ['ROADBLOCK AHEAD', { sub: e.spikes ? 'SPIKE STRIP' : '', tone: 'bad' }],
      spiked: ['TIRES SPIKED', { sub: 'GET TO A GARAGE', tone: 'bad' }],
      escaped: ['ESCAPED', { sub: `${pursuitClockText(escapeTime)}   WANTED FOR ${yen(this.bank.carried)}`, tone: 'good', seconds: 5 }],
      busted: ['BUSTED', { sub: `FINE ${yen(Math.min(e.fine, this.money))}${lost ? `, LOST ${yen(lost)}` : ''}`, tone: 'bad', seconds: 5 }],
    };
    const b = banners[e.type];
    if (b) this.banner(b[0], b[1]);
  }

  /** Handles trigger rewards, patrol provocation, sound and landing banners for pursuit breakers. @param {import('./world/breakers.js').BreakerEvent} ev @param {any} s */
  breakerEvent(ev, s) {
    if (ev.type === 'reset' && ev.breaker.light) setPoolLight(ev.breaker.light, true);
    if (ev.type === 'trigger') {
      if (ev.breaker.light) setPoolLight(ev.breaker.light, false);
      jolt(s, -Math.sin(s.yaw) * TRIGGER_JOLT, -Math.cos(s.yaw) * TRIGGER_JOLT);
      this.bump(TRIGGER_JOLT);
      audio.breakerHit(ev.breaker.kind);
      if (ev.inPursuit) {
        if (this.police.pursuit) {
          this.police.pursuit.bounty += BREAKER_BOUNTY * this.police.pursuit.bountyScale;
          this.police.pursuit.infractions.push('property');
          this.police.pursuit.seenOnce.add('property');
          this.police.heat.update(0, { pursuit: true, infractions: 1 });
        }
        this.arsenal.earn(1);
      } else if (ev.seenByPatrol) {
        this.breakerProvoke = true;
      }
    } else if (ev.type === 'land') {
      const d = Math.hypot(ev.breaker.x - s.x, ev.breaker.y - s.y, ev.breaker.z - s.z);
      audio.breakerLand(ev.breaker.kind, d, undefined, this.soundClear(ev.breaker.x, ev.breaker.y, ev.breaker.z, s));
      if (ev.inPursuit) {
        this.banner('PURSUIT BREAKER', { sub: ev.takenOut > 0 ? `${ev.takenOut} TAKEN OUT` : '', tone: 'good' });
        if (ev.takenOut > 0) this.suppressTakedownBanner = true;
        this.dropAhead(this.run.mods.breaker ? 'locker' : 'parts', 2);
      }
    }
  }

  /**
   * The pursuit ended. Busted: the fine is already taken, the car is towed to the nearest police
   * station, the tires and engine fixed. Escaped: the bounty is already on the wanted value. The banner says
   * which; the rap sheet grows either way.
   * @param {any} r the pursuit report
   */
  endPursuit(r) {
    const sheet = store.get('rapSheet', { pursuits: 0, escapes: 0, busts: 0, bounty: 0, longest: 0, disabled: 0, destroyed: 0 });
    sheet.pursuits++;
    if (r.result === 'escaped') {
      sheet.escapes++;
      sheet.bounty += r.bounty;
    } else sheet.busts++;
    sheet.longest = Math.max(sheet.longest, Math.round(r.time));
    sheet.disabled = Math.max(sheet.disabled, r.disabled);
    sheet.destroyed = (sheet.destroyed || 0) + r.disabled;
    store.set('rapSheet', sheet);
    this.run.nextDay();
    this.saveRun();
    if (r.result === 'busted') {
      this.rally?.abort();
      this.endRally();
      this.loseJob('THE POLICE HAVE IT');
      const s = this.car.state;
      const st = nearestStation(s.x, s.z, this.world.ground.lots, 'police');
      this.mend(s);
      s.vx = s.vz = 0;
      if (st) this.placeOnRoadNear(st.cx, st.cz, s.yaw);
      this.resetWeapons();
      this.resetUndercover();
      this.resetRaces();
      this.resetChases();
      this.afterReport = `TOWED TO ${st ? st.lot.name : 'THE POLICE'}`;
    }
  }

  /** Queues a one-shot press of a weapon, 0 to 4, for the next drive step. @param {number} slot */
  fireWeapon(slot) {
    if (!(slot in PLAYER_SLOTS)) return false;
    this.queuedFire[slot] = true;
    return true;
  }

  /** STEALTH: the police follow a car that drives on along the road the player was on; from level 4 on one sees it. @param {any} s */
  stepGhost(s) {
    const { traffic, arsenal } = this;
    if (arsenal.haunt) {
      const { time, decoy } = arsenal.haunt;
      arsenal.haunt = null;
      const on = this.trafficNet.locate(s.x, s.z, s.yaw, s.y + 1, 8) ?? this.trafficNet.lanesAt(s.x, s.z, s.y + 1, 90)[0];
      if (!on) {
        arsenal.takeBack('ghost');
        this.toast('STEALTH NEEDS A ROAD NEAR', 2);
      } else {
        // In the lane beside the player's, or on a road of one lane beside that: straight ahead one's own car would hide it.
        const beside = this.trafficNet.lanesAt(s.x, s.z, s.y + 1, 6).find(({ lane }) => lane.road === on.lane.road && lane.dir === on.lane.dir && Math.abs(lane.index - on.lane.index) === 1);
        this.ghost = { ...(beside ?? { lane: on.lane, s: on.s }), side: beside ? 0 : GHOST.side, speed: Math.max(25, s.speed), at: traffic.time, from: traffic.time, holds: time * GHOST.holds };
        traffic.ghost = { ...s, until: traffic.time + time, goals: [], shown: decoy };
        audio.weapon('ghost');
      }
    }
    const veil = traffic.ghost && !s.totaled ? arsenal.stealth : null;
    if (veil) {
      const seen = traffic.veil(s, veil.near);
      this.veiled = { hidden: !seen, bonus: veil.bonus };
      for (let i = 0; i < this.helisUp; i++) this.helis[i].blindTime = Math.max(this.helis[i].blindTime ?? 0, 0.3);
    } else this.veiled = null;
    const g = this.ghost;
    if (!g || !traffic.ghost) return;
    const dt = traffic.time - g.at;
    g.at = traffic.time;
    const age = g.at - g.from;
    const speed = g.speed + GHOST.pull * Math.min(1, age / GHOST.peel[1]);
    // Where its road ends it turns off.
    const [turn] = g.lane.ends;
    const next = walkForward(g.lane, g.s, speed * dt, (l) => straightNext(l, this.trafficNet)) ?? (turn && { lane: turn.lane, s: turn.toS });
    const { ghost } = traffic;
    const over = !veil || traffic.time > ghost.until;
    if (ghost.shown && (over || (age > g.holds && traffic.agents.some((a) => traffic.fooled(a) && drivenInto(ghost, a.x, a.z))))) {
      this.weaponFx.torn.ball({ x: ghost.x, y: ghost.y, z: ghost.z }, { stall: GHOST.gone, tint: GHOST.tint });
      ghost.shown = false;
    }
    if (over) {
      this.ghost = traffic.ghost = this.veiled = null;
      return;
    }
    // At the end of its road they look for it there.
    if (!next) return;
    Object.assign(g, next);
    const q = this.trafficNet.sample(g.lane, g.s, { x: 0, z: 0, tx: 0, tz: 1, y: 0 });
    Object.assign(traffic.ghost, { x: q.x - q.tz * g.side, y: q.y, z: q.z + q.tx * g.side, vx: q.tx * speed, vz: q.tz * speed, speed, yaw: Math.atan2(q.tx, q.tz), goals: [{ lane: g.lane, s: g.s }] });
  }

  /** What the turbo and HEAT DUMP do to the engine. @param {number} dt @param {any} s */
  stepEngineWeapons(dt, s) {
    const { engine, dumped } = this.arsenal;
    const lit = s.engineOn && !s.totaled;
    let rush = 0;
    if (this.rushLeft > 0) {
      this.rushLeft = Math.max(0, this.rushLeft - dt);
      if (lit && this.run.mods.rush > 0) rush = this.run.mods.rush * s.throttle;
    }
    s.push = s.engineOn ? engine.push + rush + chargerPush(this.run.mods, this.car.spec, s) : 0;
    s.tired = engine.torque;
    if (!lit) this.arsenal.quench(s.totaled);
    // The heat that HEAT DUMP throws out burns behind the car as the turbo's flame does.
    s.blast = lit && ((engine.phase === 'burst' && !engine.gap) || engine.hot);
    // A broken one trails smoke through its burst too.
    s.sick = this.stall?.cough ? 0.8 : !lit ? 0 : engine.phase === 'charge' ? engine.sick : engine.phase === 'burst' ? 0.55 * engine.sick : 0;
    s.clutch = lit ? engine.slip : 0;
    s.revs = engine.revs;
    if (s.sick) {
      s.ride.vr += Math.sin(this.time * 47) * 11 * s.sick * dt;
      s.ride.vy += Math.sin(this.time * 61) * 9 * s.sick * dt;
    }
    const coughed = engine.coughs !== this.coughs;
    this.coughs = engine.coughs;
    if (coughed && lit) {
      s.fx.pops++;
      s.fx.level = 0.5;
      s.fx.gusts++;
      s.fx.gust = engine.sick;
      rockRide(s.ride, -9 * engine.sick, (engine.coughs % 2 ? 7 : -7) * engine.sick);
      this.bump(3 + 2 * engine.sick);
    }
    if (s.engineOn && engine.phase === 'burst') s.temp = Math.min(TEMP_MAX, s.temp + BURST_HEAT * dt);
    if (dumped) {
      this.arsenal.dumped = null;
      s.temp = dumped.cool;
      addStrain(s, dumped.load);
      s.fx.pops++;
      s.fx.level = 1;
      s.fx.gusts++;
      s.fx.gust = 0.7;
      this.bump(9);
      audio.weapon('dump');
    }
    this.stepGhost(s);
    const phase = lit ? engine.phase : '';
    // The sound runs on real time: in a slow shot, on the map and in a pause it stops, and what is left of the act is made anew after.
    const now = performance.now();
    const slow = this.coasting !== null || this.inShot || this.reveal.slowing || now - this.turboAt > 500;
    this.turboAt = now;
    const heard = slow || !phase ? '' : phase;
    if (heard !== this.turboHeard && !(heard === 'tired' && this.turboHeard === '')) audio.turbo(heard, { seconds: engine.seconds, sick: engine.sick, short: engine.short });
    this.turboHeard = heard;
    if (phase === this.turboPhase) return;
    this.turboPhase = phase;
    if (phase === 'burst') {
      s.fx.pops++;
      s.fx.level = 1;
      this.bump(engine.short ? 12 : 8);
    } else if (phase === 'tired') {
      this.bump(4 + 6 * engine.sick);
      if (!engine.sick) return;
      s.fx.pops++;
      s.fx.level = 1;
      s.fx.gusts++;
      s.fx.gust = 0.8 * engine.sick;
    }
  }

  /** Drops racer oil trail segments into `OilSlicks` using the same spacing rule as the player's oil trail. @param {number} dt @param {any} a @param {any} e */
  pourRacerOil(dt, a, e) {
    const yaw = a ? a.yaw : e.yaw;
    const speed = a ? Math.max(0, a.speed) : Math.max(0, e.speed ?? 0);
    const x = a ? a.x : e.x;
    const y = a ? a.y : this.car.state.y;
    const z = a ? a.z : e.z;
    const run = (this.racerOilRun.get(e.id) ?? DRIP.pour) + Math.max(4, speed) * dt;
    const back = (a?.kind?.length ?? 4.5) * 0.5 + e.width * 0.7;
    const [sx, sz] = [Math.sin(yaw), Math.cos(yaw)];
    let rem = run;
    for (; rem >= DRIP.pour; rem -= DRIP.pour) {
      const at = back + rem - DRIP.pour;
      this.oil.drop(x - sx * at, y, z - sz * at, e.width, 1, e.hold, 'racer');
    }
    this.racerOilRun.set(e.id, rem);
  }

  /** PULSE WAVE for the eye and the ear, whoever fires it. @param {any} s @param {any} from @param {any} e */
  firePulse(s, from, e) {
    const own = e.by === 'player';
    if (own) this.waveAt = this.time;
    const at = own ? s : from ?? { x: e.x, y: s.y, z: e.z, yaw: 0, vx: 0, vz: 0 };
    const range = own ? this.arsenal.num('pulse').range : e.by === 'police' ? POLICE_WEAPONS.pulse.maxRange : RACER_WEAPONS.pulse.maxRange;
    const bump = this.weaponFx.fx('pulse', at.x, at.y, at.z, { by: e.by, source: at, size: range });
    if (own) {
      this.bump(bump);
      s.ride.vp += 1.2;
      audio.weapon('pulse');
      return;
    }
    const d = Math.hypot(at.x - s.x, at.y - s.y, at.z - s.z);
    if (d < 30) this.bump(bump * 0.7);
    audio.weapon('pulse', undefined, { d, pan: panOf(s, at.x, at.z), seen: this.soundClear(at.x, at.y, at.z, s) });
  }

  /** The FLAMETHROWER's jet from the player or police (KABUTO/SHOGUN), and fire on whoever it lit. @param {number} dt @param {any} s */
  stepFlames(dt, s) {
    const { on, cars, police, playerBurn } = this.arsenal.flaming;
    if (!on && !cars.size && !police.length && !playerBurn) return;
    const { puffs } = this.damageFx;
    const [fx, fz] = [Math.sin(s.yaw), Math.cos(s.yaw)];
    if (on) {
      const { reach } = this.arsenal.num('flame');
      const life = 0.42;
      for (this.jetOwed = Math.min(12, (this.jetOwed ?? 0) + dt * 170); this.jetOwed >= 1; this.jetOwed--) {
        const a = s.yaw + (Math.random() - 0.5) * 0.3;
        const v = (reach / life) * (0.7 + 0.4 * Math.random());
        const u = Math.random() * dt;
        const nose = this.car.spec.length * 0.5 + 0.2;
        puffs.fire({
          x: s.x + fx * nose - s.vx * u, y: s.y + 0.55, z: s.z + fz * nose - s.vz * u, vx: s.vx + Math.sin(a) * v, vy: 0.9 + 1.4 * Math.random(), vz: s.vz + Math.cos(a) * v,
          life: life * (0.75 + 0.4 * Math.random()), w0: 0.28, w1: 2.1, h0: 0.3, h1: 1.9, alpha: 0.9, tint: [1.5, 0.95 + 0.3 * Math.random(), 0.55], groundY: s.y,
        });
        if (Math.random() < 0.12) puffs.ember({ x: s.x + fx * (nose + 5), y: s.y + 0.9, z: s.z + fz * (nose + 5), vx: s.vx + Math.sin(a) * v * 0.6, vz: s.vz + Math.cos(a) * v * 0.6 });
        if (Math.random() < 0.07) puffs.smoke({ x: s.x + fx * (nose + 8), y: s.y + 1.4, z: s.z + fz * (nose + 8), vx: s.vx + Math.sin(a) * v * 0.4, vy: 2, vz: s.vz + Math.cos(a) * v * 0.4, life: 1, s0: 0.8, s1: 3, alpha: 0.35, c0: [0.1, 0.09, 0.09], c1: [0.2, 0.2, 0.2], fire: 1, groundY: s.y });
      }
      s.temp = Math.min(TEMP_MAX, s.temp + 1.5 * dt);
    }
    if (police.length) {
      const { reach } = POLICE_WEAPONS.flame;
      const life = 0.44;
      const spraySet = new Set(police);
      const count = Math.min(10, Math.max(1, Math.round(dt * 110)));
      for (const a of this.traffic.agents) {
        if (!spraySet.has(a.id) || a.fade <= 0) continue;
        const apc = a.kind.id === 'police-apc';
        const nozzleY = apc ? 2.3 : 0.65;
        const nozzleZ = apc ? 1.5 : a.kind.length * 0.5 + 0.15;
        const afx = Math.sin(a.yaw);
        const afz = Math.cos(a.yaw);
        for (let k = 0; k < count; k++) {
          const spread = (Math.random() - 0.5) * 1.9;
          const ang = a.yaw + spread;
          const v = (reach / life) * (0.65 + 0.4 * Math.random());
          puffs.fire({
            x: a.x + afx * nozzleZ, y: a.y + nozzleY, z: a.z + afz * nozzleZ,
            vx: a.vx * 0.6 + Math.sin(ang) * v, vy: (apc ? -0.4 : 0.6) + 0.9 * Math.random(), vz: a.vz * 0.6 + Math.cos(ang) * v,
            life: life * (0.7 + 0.4 * Math.random()), w0: 0.32, w1: 2.2, h0: 0.34, h1: 2.0, alpha: 0.9, tint: [1.55, 0.85 + 0.3 * Math.random(), 0.45], groundY: a.y,
          });
        }
      }
    }
    if (playerBurn && Math.random() < dt * 22) {
      const along = (Math.random() - 0.5) * this.car.spec.length * 0.7;
      puffs.fire({ x: s.x + fx * along, y: s.y + 0.55 + 0.45 * Math.random(), z: s.z + fz * along, vx: s.vx * 0.9, vy: 2.1, vz: s.vz * 0.9, life: 0.42, w0: 0.65, w1: 0.38, spread: 0.85, groundY: s.y });
    }
    for (const a of this.traffic.agents) {
      if (!cars.has(a.id) || a.fade <= 0 || Math.random() > dt * 26) continue;
      const along = (Math.random() - 0.5) * a.kind.length * 0.8;
      puffs.fire({ x: a.x + Math.sin(a.yaw) * along, y: a.y + 0.5 + 0.5 * Math.random(), z: a.z + Math.cos(a.yaw) * along, vx: a.vx * 0.9, vz: a.vz * 0.9, vy: 2.2, life: 0.45, w0: 0.7, w1: 0.4, spread: 0.9, groundY: a.y });
    }
  }

  /** The line of this weapon on the skill bar flashes. @param {import('./weapons/arsenal.js').WeaponId} id */
  fired(id) {
    const slot = this.arsenal.slots.indexOf(id);
    if (slot >= 0) this.lastFired[slot] = true;
  }

  /** Counts free-drive seconds with no racer, race, patrol or chase within `EMPTY_RANGE` m. @param {number} dt @param {any} s */
  stepEmptyRoad(dt, s) {
    if (this.police.active || this.duel || this.rally || this.races.joined) {
      this.emptyTime = 0;
      return;
    }
    const near = this.races.list.some((r) => r.away <= EMPTY_RANGE)
      || (!!this.chases.active && this.chases.active.distance <= EMPTY_RANGE)
      || this.traffic.agents.some((a) => {
        if (a.mode === 'wreck' || a.fade <= 0 || a.undercover) return false;
        if (!this.traffic.isRival(a) && !isUnit(a.kind)) return false;
        return Math.hypot(a.x - s.x, a.z - s.z) <= EMPTY_RANGE;
      });
    this.emptyTime = near ? 0 : this.emptyTime + dt;
  }

  /** Builds the scene snapshot passed to `StreetRaces`. */
  raceScene() {
    const s = this.car.state;
    const yaw = this.rig.view === 'chase' || this.rig.view === 'car' ? this.rig.yaw : s.yaw;
    const fogFar = weatherLook(this.world.weather ?? 0).fogFar;
    return {
      player: s,
      pursuit: this.police.active,
      duel: !!this.duel || this.races.joined,
      rally: !!this.rally,
      near: this.emptyTime >= EMPTY_TIME,
      seen: (x, y, z) => {
        const dx = x - s.x;
        const dz = z - s.z;
        if (Math.hypot(dx, dz) >= fogFar) return false;
        if (Math.abs(wrapAngle(Math.atan2(dx, dz) - yaw)) > VIEW_HALF) return false;
        return clearLine({ x: s.x, y: s.y, z: s.z }, { x, y, z }, this.solid, this.world.ground.roads);
      },
    };
  }

  /** The racers on HANBIT SQUARE who would race the player now, or null. @returns {import('./traffic/sim.js').Agent[] | null} */
  meet() {
    const s = this.car.state;
    const square = this.world.scatter.screen?.square;
    if (!square || !this.parked || this.police.active || s.totaled || this.duel || this.rally || this.races.joined || this.jobs.job) return null;
    if (Math.hypot(s.x - square.x, s.z - square.z) > MEET_RANGE || Math.abs(s.speed) > 12) return null;
    const crew = this.parked.crew();
    return crew.length >= 2 ? crew.slice(0, 4) : null;
  }

  /** The crew pulls out and the player with them. @param {import('./traffic/sim.js').Agent[]} crew */
  startMeet(crew) {
    const race = this.races.startMeet(this.traffic, this.raceScene(), crew, { road: 'chuo', dir: -1 });
    if (!race) return false;
    this.parked?.release(crew);
    this.banner('HANBIT RUN', { sub: `FIRST OF ${race.count + 1} TO THE FINISH`, tone: 'amber' });
    audio.beep('go');
    return true;
  }

  /** Whether the police would call it racing: on a grid not before their time comes. */
  get racesOpenly() {
    const race = this.races.joined ? this.races.active : null;
    return !!race && !(race.grid && (race.grid.hold > 0 || race.time < GRID.police));
  }

  /** The player drives onto a grid: everybody on their boxes, the player on the last. @param {import('./race/grid.js').GridStart} start @param {import('./race/grid.js').GridEvent} event */
  startGrid(start, event) {
    this.resetRaces();
    const got = startGrid(this.races, this.traffic, this.raceScene(), start, event);
    if (!got) return false;
    const { box } = got;
    this.car.place(box.x, box.z, Math.atan2(box.tx, box.tz), this.ground, box.y);
    this.car.state.ignition = true;
    this.rig.snap();
    this.cleanStart = 0;
    this.banner(event.name, { sub: `${start.name}   FIRST OF ${event.cars}`, tone: 'amber', seconds: 2 });
    return true;
  }

  /** The police of a grid race: they come some seconds after GO, and their heat climbs along the route. */
  stepGridPolice() {
    const race = this.races.joined ? this.races.active : null;
    if (!race?.grid || !race.player || race.time < GRID.police) return;
    race.grid.held ??= this.police.heat.value;
    const heat = gridHeat(race.grid.event, 1 - race.player.left / race.route.length, this.police.heat.value, race.grid.held);
    if (!this.police.active && !race.grid.called) this.police.raid(heat);
    else if (this.police.active) this.police.heat.value = heat;
    race.grid.called = true;
  }

  /** Forces a spontaneous street race start now for checks. */
  startRace() {
    if (!this.car) return null;
    const started = this.races.start(this.traffic, this.raceScene());
    return started;
  }

  /** The race the player is in, as the minimap's route. */
  raceRoute() {
    const race = this.races.joined ? this.races.active : null;
    return race ? { route: race.route, destination: race.route.finish, distance: race.player?.left, race: true } : null;
  }

  /** What became of the player in a street race: the place, the money, the banner. @param {number} dt */
  stepRace(dt) {
    this.raceEndTimer = Math.max(0, this.raceEndTimer - dt);
    for (const e of this.races.takeNews()) {
      if (e.type === 'lamp') {
        audio.beep('count');
        continue;
      }
      if (e.type === 'go') {
        audio.beep('go');
        this.gridGo();
        continue;
      }
      this.raceEndTimer = 4;
      if (e.type === 'out') {
        this.raceEnd = `OUT OF THE RACE  ${e.reason}`;
        continue;
      }
      if (e.prize) {
        this.money += e.prize;
        store.set('money', this.money);
      }
      const place = ['1ST', '2ND', '3RD'][e.place - 1] ?? `${e.place}TH`;
      this.raceEnd = `${place} OF ${e.total}${e.prize ? `  +¥${e.prize.toLocaleString('en-US')}` : ''}`;
      this.banner(e.place === 1 ? (e.grid ? 'GRID WON' : 'RACE WON') : `${place} PLACE`, { sub: e.prize ? `¥${e.prize.toLocaleString('en-US')}` : 'NO PRIZE', tone: e.place === 1 ? 'good' : 'amber' });
      if (e.grid) this.gridDone(e);
      else if (e.place === 1) this.earnBox('weapon');
      if (e.place === 1) audio.stinger('won');
      else audio.beep('go');
      this.run.nextDay();
      this.saveRun();
    }
    this.finishView.show(this.races.joined ? this.races.active?.route ?? null : null);
  }

  /** GREEN: whoever has the revs right gets away better. */
  gridGo() {
    const race = this.races.active;
    if (race) clearGrid(this.traffic, race.route, race.id);
    const s = this.car.state;
    s.gear = 1;
    const revs = s.rpm / this.car.spec.engine.redline;
    if (revs < GRID.revs[0] || revs > GRID.revs[1]) return;
    this.cleanStart = 1;
    this.toast('CLEAN START', 1.5);
  }

  /** The best of a start and its event is kept, and a win brings its boxes. @param {Extract<import('./race/street-race.js').RaceNews, { type: 'finish' }>} e */
  gridDone(e) {
    const grid = /** @type {NonNullable<typeof e.grid>} */ (e.grid);
    this.hud.results(e.table ?? null, `${grid.start.name}   ${grid.event.name}`);
    if (e.place === 1) for (const box of grid.event.boxes ?? ['weapon']) this.earnBox(box);
    const best = store.get('gridBest', {});
    const key = `${grid.start.id}:${grid.event.id}`;
    const was = best[key];
    const time = e.time ?? 0;
    if (!was || e.place < was.place || (e.place === was.place && time < was.time)) store.set('gridBest', { ...best, [key]: { place: e.place, time } });
  }

  /** What the HUD's race readout shows, or null. */
  racePanel() {
    if (this.raceEndTimer > 0) return { place: '', total: '', left: '', gap: '', off: '', end: this.raceEnd };
    const race = this.races.active;
    const me = race?.player;
    if (!race || !me) return null;
    if (race.grid && race.grid.hold > 0) return { place: String(4 - Math.max(1, race.grid.lamps)), total: '', left: 'HOLD THE REVS', gap: '', off: '', end: '' };
    const { late, time } = race.grid ? GRID : JOIN;
    const gap = Math.round(Math.abs(me.gap));
    const left = Math.min(race.waiting > 0 ? late - race.waiting : Infinity, time - race.time);
    return {
      place: String(me.place),
      total: `/${race.count + 1}`,
      left: me.left >= 1000 ? `${(me.left / 1000).toFixed(1)} KM TO GO` : `${Math.round(me.left / 10) * 10} M TO GO`,
      gap: !me.gap ? '' : me.gap > 0 ? `${gap} M BEHIND` : `${gap} M AHEAD`,
      off: me.off > 1 ? `BACK TO THE ROUTE  ${Math.max(0, Math.ceil((race.grid ? GRID : JOIN).off - me.off))}` : left <= late ? `FINISH IN  ${Math.max(0, Math.ceil(left))}` : '',
      end: '',
    };
  }

  /** Clears the active street race and marks any remaining race cars done. */
  resetRaces() {
    this.dropDuel();
    this.races.reset();
    for (const a of this.traffic.agents) {
      if (a.race) a.race.done = true;
    }
  }

  /** Builds the scene snapshot passed to `WorldChases`. */
  chaseScene() {
    const s = this.car.state;
    const yaw = this.rig.view === 'chase' || this.rig.view === 'car' ? this.rig.yaw : s.yaw;
    const fogFar = weatherLook(this.world.weather ?? 0).fogFar;
    const road = this.world.ground.at(s.x, s.z, s.y).road;
    return {
      player: s,
      pursuit: this.police.active,
      duel: !!this.duel,
      rally: !!this.rally,
      joined: this.races.joined,
      limit: road?.def.limit ?? 100,
      road: road?.id,
      fogFar,
      viewYaw: yaw,
      seen: (x, y, z) => {
        const dx = x - s.x;
        const dz = z - s.z;
        if (Math.hypot(dx, dz) >= fogFar) return false;
        if (Math.abs(wrapAngle(Math.atan2(dx, dz) - yaw)) > VIEW_HALF) return false;
        return clearLine({ x: s.x, y: s.y, z: s.z }, { x, y, z }, this.solid, this.world.ground.roads);
      },
    };
  }

  /** Target racer for the single helicopter when no player pursuit is active. */
  tailedRacerTarget() {
    const c = this.chases.active;
    if (c && c.heat >= 3) {
      const r = c.racers.find((a) => this.traffic.agents.includes(a) && a.mode !== 'wreck' && a.fade > 0);
      if (r) return r;
    }
    return this.traffic.agents.find((a) => a.quarry && !a.chase)?.quarry ?? null;
  }

  /** Forces a world chase start now for checks. @param {number} [heat] */
  startChase(heat) {
    if (!this.car) return null;
    return this.chases.start(this.traffic, this.chaseScene(), heat);
  }

  /** Handles announcements, rewards, end notices and provocation from `WorldChases`. */
  stepChases() {
    for (const e of this.chases.takeNews()) {
      if (e.type === 'racerStopped') {
        this.money += e.prize;
        store.set('money', this.money);
        this.banner('RACER STOPPED', { sub: `+¥${e.prize.toLocaleString('en-US')}`, tone: 'amber' });
      } else if (e.type === 'provoked') {
        this.chaseProvoke = true;
        if (!this.provokeWhy) this.provokeWhy = this.traffic.policeHit > 0 ? 'ram' : 'racing';
      }
    }
  }

  /** Clears the active world chase and releases any remaining chase agents. */
  resetChases() {
    this.chases.reset();
    this.chaseProvoke = false;
    this.provokeWhy = '';
    this.traffic.chaseHit = 0;
    this.traffic.chaseRam.clear();
    for (const a of this.traffic.agents) {
      if (a.chase) {
        if (a.chase.role === 'unit') a.quarry = null;
        if (a.race) a.race.done = true;
        a.chase = null;
      }
    }
  }

  /** Resets arsenal, earn timers, weapon effects and player stall state. */
  resetWeapons() {
    this.arsenal.reset();
    this.airStrips.reset();
    this.nitrousEarn.reset();
    this.nearMissLog.clear();
    this.weaponFx.clear();
    this.ghost = this.traffic.ghost = this.veiled = null;
    this.ghostView.clear();
    this.weaponView = null;
    this.weaponReasons = [];
    this.queuedFire = PLAYER_SLOTS.map(() => false);
    this.lastFired = PLAYER_SLOTS.map(() => false);
    this.jam = 0;
    this.prevThreat = null;
    this.lockTickTimer = 0;
    this.threatTickTimer = 0;
    this.threatTone = 0;
    this.lastLockPos = null;
    this.lastLockTimer = 0;
    this.mineViews.length = 0;
    this.racerOilRun.clear();
    this._tags = [];
    this._reticle = null;
    this.lastEvents = null;
    this.rushLeft = 0;
    this.welding = false;
    if (this.car?.state) /** @type {any} */ (this.car.state).stallTime = 0;
    for (const a of this.traffic.agents) {
      if (/** @type {any} */ (a).hostile) /** @type {any} */ (a).hostile = 0;
    }
  }

  /** Finds a car agent or active helicopter midpoint for lock reticles. @param {number | string} id */
  findLockTarget(id, kind) {
    if (kind !== 'heli') for (const a of this.traffic.agents) {
      if (a.id === id) return { x: a.x, y: a.y + (a.kind.height ?? 1.4) * 0.5, z: a.z };
    }
    for (let i = 0; i < this.helis.length; i++) {
      if (i < this.helisUp && i === id) {
        const h = this.helis[i];
        return { x: h.x, y: h.y + 1.4, z: h.z };
      }
    }
    if (id === this.helis.length && this.carrier.state !== 'gone') return { x: this.carrier.x, y: this.carrier.y + 1.5, z: this.carrier.z };
    return null;
  }

  /** Projects a world point into viewport pixels inside `out`, returning null when behind the camera. @param {number} x @param {number} y @param {number} z @param {{ x: number, y: number }} out */
  projectPointInto(x, y, z, out) {
    const cam = this.stage.camera;
    this._viewPos.set(x, y, z).applyMatrix4(cam.matrixWorldInverse);
    if (this._viewPos.z >= -cam.near) return null;
    this._proj.set(x, y, z).project(cam);
    if (this._proj.z < -1 || this._proj.z > 1) return null;
    out.x = (this._proj.x * 0.5 + 0.5) * window.innerWidth;
    out.y = (-this._proj.y * 0.5 + 0.5) * window.innerHeight;
    return out;
  }

  /** Collects player damage events from the sim and draws the floating damage overlay. @param {number} dt */
  stepDamageNumbers(dt) {
    const hits = this.traffic.takeDamaged();
    for (let i = 0; i < hits.length; i++) this.damageNumbers.add(hits[i]);
    this.damageNumbers.step(dt);
    if (!this.damageNumbersView) return;
    if (this.damageNumbers.activeCount) this.stage.camera.updateMatrixWorld();
    this.damageNumbersView.draw(this.damageNumbers, this._projectDmg, this.coasting === null, this.inShot);
  }

  /** Projects a world point into viewport pixels, returning null when behind the camera. @param {number} x @param {number} y @param {number} z */
  projectPoint(x, y, z) {
    this.stage.camera.updateMatrixWorld();
    return this.projectPointInto(x, y, z, { x: 0, y: 0 });
  }

  /** Advances Arsenal, applies effects to agents/helis/player, triggers effects and weapon audio. @param {number} dt @param {any} s */
  stepWeapons(dt, s) {
    const fire = PLAYER_SLOTS.map((_, i) => !s.totaled && (this.input.pressed(`weapon${i + 1}`) || this.queuedFire[i]));
    this.queuedFire.fill(false);
    const prevThreat = this.prevThreat;
    const prevLock = this.weaponView ? (this.weaponView.slots.find((sl) => sl.lock)?.lock || null) : null;
    if (prevLock) this.lastLockPos = this.findLockTarget(prevLock.id, prevLock.kind);

    // The carrier is the last of them.
    const activeHelis = [...this.helis.map((h, i) => (i < this.helisUp && h.airborne && h.state !== 'fall' ? h : null)), this.carrier.state === 'gone' || this.carrier.state === 'fall' ? null : this.carrier];
    const scene = buildScene({
      player: s,
      roofed: this.covered(s.x, s.z, s.y),
      agents: this.traffic.agents,
      helis: activeHelis,
      fire,
      heat: this.police.active ? this.police.level : 0,
      chase: this.police.active ? (this.police.pursuit?.pstate ?? 'pursuit') : null,
      chaseTime: this.police.active ? (this.police.pursuit?.time ?? 0) : 0,
      rally: !!this.rally,
      duel: this.duelAgent ? this.duelAgent.id : null,
      duelTime: this.duel ? this.duel.time : 0,
      net: this.trafficNet,
      clear: (a, b) => clearLine(a, b, this.solid, this.world.ground.roads),
      fooled: (a) => this.traffic.fooled(a),
    });
    const { effects, view, jam } = this.arsenal.step(dt, scene);
    for (const id of this.arsenal.procced) this.proc(id);
    this.stepEngineWeapons(dt, s);
    this.jam = jam;
    const wasTotaled = s.totaled;
    const { fx } = applyEffects(effects, this.traffic, s, activeHelis);
    this.checkShield(s, fx);
    if (!wasTotaled && s.totaled) {
      if (this.run.mods.phoenix && !this.run.rose) this.riseAgain(s);
      else this.playerTotaled(s, 11, 0);
    }
    this.weaponView = view;
    this.prevThreat = view.threat;
    this.lastFired = PLAYER_SLOTS.map(() => false);
    if (this.lastLockTimer > 0) this.lastLockTimer = Math.max(0, this.lastLockTimer - dt);

    const byId = new Map();
    for (const a of this.traffic.agents) byId.set(a.id, a);
    /** @param {number} x @param {number} z */
    const findRhino = (x, z) => {
      if (prevThreat?.kind === 'shockwave' && prevThreat.by === 'police') {
        const r = byId.get(prevThreat.from);
        if (r) return r;
      }
      if (view.threat?.kind === 'shockwave' && view.threat.by === 'police') {
        const r = byId.get(view.threat.from);
        if (r) return r;
      }
      let best = null;
      let bd = 4;
      for (const a of this.traffic.agents) {
        if (a.kind.id !== 'police-heavy') continue;
        const d = Math.hypot(a.x - x, a.z - z);
        if (d < bd) {
          bd = d;
          best = a;
        }
      }
      return best;
    };
    let empTarget = null;
    let heliTarget = null;
    for (const e of effects) {
      if (e.type === 'stall' && (e.by === undefined || e.by === 'player')) empTarget = byId.get(e.id) || null;
      else if ((e.type === 'heliBlind' || e.type === 'heliHit') && typeof e.id === 'number') heliTarget = activeHelis[e.id] || null;
      else if (e.type === 'oil') this.pourRacerOil(dt, byId.get(e.id), e);
    }
    if (this.racerOilRun.size) {
      for (const id of this.racerOilRun.keys()) if (!effects.some((e) => e.type === 'oil' && e.id === id)) this.racerOilRun.delete(id);
    }

    const groundAt = (x, z) => this.world.ground.at(x, z, this.world.ground.roads.hasBores && this.world.ground.roads.boreAt(x, z, s.y) ? s.y : s.y + 1).h;
    const primaryEmp = fx.find((o) => o.kind === 'emp' && o.by === 'player' && !o.spread) || null;
    for (const e of fx) {
      if (e.kind === 'emp') {
        if (e.by === 'player') {
          if (e.spread) {
            const target = e.to != null ? byId.get(e.to) : null;
            const tx = target ? target.x : e.x;
            const ty = target ? (target.y ?? groundAt(e.x, e.z)) : groundAt(e.x, e.z);
            const tz = target ? target.z : e.z;
            const stall = /** @type {any} */ (effects.find((o) => o.type === 'stall' && o.id === e.to))?.time;
            this.weaponFx.fx('empSpread', tx, ty + 0.85, tz, {
              by: 'player',
              follow: target || null,
              stallTime: stall ?? this.arsenal.num('emp').stallTime * WEAPONS.emp.spreadShare,
              warpScale: FX.staticRing.warpScale,
              from: primaryEmp,
              spreadRange: primaryEmp?.spreadRange ?? 0,
            });
            continue;
          }
          this.fired('emp');
          this.lastLockTimer = 0.2;
          const target = e.heli
            ? (typeof e.to === 'number' ? activeHelis[e.to] : null) || heliTarget
            : (e.to != null ? byId.get(e.to) : null) || empTarget || heliTarget;
          const ty = target ? (target.y ?? groundAt(e.x, e.z)) : groundAt(e.x, e.z);
          const to = { x: target ? target.x : e.x, y: ty + (e.heli || (heliTarget && !empTarget) ? 1.4 : 0.85), z: target ? target.z : e.z };
          if (target) this.lastLockPos = { x: to.x, y: to.y, z: to.z };
          // From the side of the car that is toward it: MIRROR PAINT throws one back at a car that is behind.
          const stall = /** @type {any} */ (effects.find((o) => (e.heli ? o.type === 'heliHit' && o.id === e.to : o.type === 'stall' && o.id === e.to)))?.time;
          const [nx, nz] = this.edgeToward(s, this.car.spec, to);
          this.weaponFx.fx('emp', nx, s.y + 0.65, nz, {
            by: 'player',
            to,
            source: s,
            follow: target || null,
            stallTime: stall ?? this.arsenal.num('emp').stallTime,
            spreadRange: e.spreadRange ?? 0,
            warpScale: 1,
          });
          const td = Math.hypot(to.x - s.x, to.y - s.y, to.z - s.z);
          const tPan = panOf(s, to.x, to.z);
          const tSeen = this.soundClear(to.x, to.y, to.z, s);
          audio.weapon('emp', undefined, { target: !!target, targetD: td, targetPan: tPan, targetSeen: tSeen });
        } else if (e.spread) {
          const target = e.to != null ? byId.get(e.to) : null;
          const tx = target ? target.x : e.x;
          const ty = target ? (target.y ?? groundAt(e.x, e.z)) : groundAt(e.x, e.z);
          const tz = target ? target.z : e.z;
          this.weaponFx.fx('empSpread', tx, ty + 0.85, tz, {
            by: e.by,
            follow: target || null,
            stallTime: POLICE_WEAPONS.burst.stallTime,
            warpScale: FX.staticRing.warpScale,
            from: s,
            spreadRange: POLICE_WEAPONS.burst.jumpRange,
          });
        } else {
          const attacker = e.from != null
            ? byId.get(e.from)
            : ((prevThreat?.kind === 'emp' || prevThreat?.kind === 'burst') && prevThreat.by === e.by ? byId.get(prevThreat.from) : null);
          const target = e.to != null ? byId.get(e.to) : s;
          const ox = attacker ? attacker.x + Math.sin(attacker.yaw) * ((attacker.kind.length ?? 4.5) * 0.5) : e.x;
          const oy = attacker ? attacker.y + 0.65 : s.y + 2;
          const oz = attacker ? attacker.z + Math.cos(attacker.yaw) * ((attacker.kind.length ?? 4.5) * 0.5) : e.z;
          const tx = target ? target.x : e.x;
          const ty = target ? (target.y ?? groundAt(e.x, e.z)) + 0.85 : groundAt(e.x, e.z) + 0.85;
          const tz = target ? target.z : e.z;
          const stallTime = e.by === 'racer'
            ? (e.to != null ? RACER_WEAPONS.emp.unitStallTime : RACER_WEAPONS.emp.stallTime)
            : (e.spreadRange ? POLICE_WEAPONS.burst.stallTime : e.to != null ? RACER_WEAPONS.unmarkedVsRacer.stallTime : POLICE_WEAPONS.emp.stallTime);
          this.weaponFx.fx('emp', ox, oy, oz, {
            by: e.by,
            to: { x: tx, y: ty, z: tz },
            source: attacker || null,
            follow: target || null,
            whole: target === s,
            stallTime,
            spreadRange: e.spreadRange ?? 0,
            warpScale: 1,
          });
          const od = Math.hypot(ox - s.x, oy - s.y, oz - s.z);
          const td = target === s ? 0 : Math.hypot(tx - s.x, ty - s.y, tz - s.z);
          audio.weapon('emp', undefined, {
            d: target === s ? 0 : od,
            pan: panOf(s, ox, oz),
            seen: this.soundClear(ox, oy, oz, s),
            target: target === s || td < 120,
            targetD: td,
            targetPan: target === s ? 0 : panOf(s, tx, tz),
            targetSeen: target === s ? true : this.soundClear(tx, ty, tz, s),
          });
        }
      } else if (e.kind === 'shockwave') {
        if (e.by === 'player') {
          this.fired('shockwave');
          this.waveAt = this.time;
          const bump = this.weaponFx.fx('shockwave', s.x, s.y, s.z, { by: 'player', follow: s, size: this.arsenal.num('shockwave').radius });
          if (bump > 0) this.bump(bump);
          audio.weapon('shockwave');
        } else if (e.by === 'racer') {
          const racer = e.from != null ? byId.get(e.from) : null;
          const ry = racer ? racer.y : groundAt(e.x, e.z);
          const bump = this.weaponFx.fx('shockwave', e.x, ry, e.z, { by: 'racer', follow: racer || null, size: RACER_WEAPONS.shockwave.radius });
          const d = Math.hypot(e.x - s.x, ry - s.y, e.z - s.z);
          if (bump > 0 && d < 20) this.bump(bump);
          audio.weapon('shockwave', undefined, { d, pan: panOf(s, e.x, e.z), seen: this.soundClear(e.x, ry, e.z, s) });
        } else {
          const rhino = (e.from != null ? byId.get(e.from) : null) || findRhino(e.x, e.z);
          const ry = rhino ? rhino.y : groundAt(e.x, e.z);
          const bump = this.weaponFx.fx('shockwave', e.x, ry, e.z, { by: 'police', follow: rhino || null, size: POLICE_WEAPONS.shockwave.radius });
          const d = Math.hypot(e.x - s.x, ry - s.y, e.z - s.z);
          if (bump > 0 && d < 30) this.bump(bump);
          audio.weapon('shockwave', undefined, { d, pan: panOf(s, e.x, e.z), seen: this.soundClear(e.x, ry, e.z, s) });
        }
      } else if (e.kind === 'turbo' || e.kind === 'sprint') {
        this.fired(e.kind);
      } else if (e.kind === 'radio') {
        this.fired('radio');
        const rw = this.arsenal.num('radio');
        const rr = Math.min(rw.widest, rw.radius + rw.wider * this.arsenal.wanted);
        this.bump(this.weaponFx.fx('shockwave', s.x, s.y, s.z, { by: 'player', follow: s, size: rr, warpScale: 0.7 }));
        audio.weapon('radio');
      } else if (e.kind === 'ghost') {
        this.fired('ghost');
      } else if (e.kind === 'pulse') {
        if (e.by === 'player') this.fired('pulse');
        this.firePulse(s, e.from != null ? byId.get(e.from) : null, e);
      } else if (e.kind === 'pulseCharge') {
        const actor = e.from != null ? byId.get(e.from) : null;
        if (actor) this.weaponFx.fx('shockwaveCharge', actor.x, actor.y, actor.z, { by: e.by, follow: actor });
      } else if (e.kind === 'flame') {
        if (e.by === 'player') {
          this.fired('flame');
        } else {
          const fy = groundAt(e.x, e.z);
          audio.weapon('flame', undefined, { d: Math.hypot(e.x - s.x, fy - s.y, e.z - s.z), pan: panOf(s, e.x, e.z), seen: this.soundClear(e.x, fy, e.z, s) });
        }
      } else if (e.kind === 'racerOil') {
        const oy = groundAt(e.x, e.z);
        audio.weapon('oil', undefined, { d: Math.hypot(e.x - s.x, oy - s.y, e.z - s.z), pan: panOf(s, e.x, e.z), seen: this.soundClear(e.x, oy, e.z, s) });
      } else if (e.kind === 'dump') {
        this.fired('dump');
      } else if (e.kind === 'oil') {
        this.fired('oil');
      } else if (/** @type {string} */ (e.kind) === 'jammer') {
        if (e.by === 'player') {
          this.fired('jammer');
          this.weaponFx.fx('jammer', s.x, s.y, s.z, { follow: s, time: this.arsenal.num('jammer').duration });
        } else {
          const actor = e.from != null ? byId.get(e.from) : null;
          const ry = actor ? actor.y : groundAt(e.x, e.z);
          const dur = e.by === 'police' ? POLICE_WEAPONS.jammer.duration : RACER_WEAPONS.jammer.duration;
          this.weaponFx.fx('jammer', e.x, ry, e.z, { by: e.by, follow: actor || null, time: dur });
          audio.weapon('racerJam', undefined, { d: Math.hypot(e.x - s.x, ry - s.y, e.z - s.z), pan: panOf(s, e.x, e.z), seen: this.soundClear(e.x, ry, e.z, s) });
        }
      } else if (e.kind === 'shockwaveCharge') {
        const actor = (e.from != null ? byId.get(e.from) : null) || (e.by === 'police' ? findRhino(e.x, e.z) : null);
        const ay = actor ? actor.y : groundAt(e.x, e.z);
        this.weaponFx.fx('shockwaveCharge', e.x, ay, e.z, { by: e.by, follow: actor || null });
      } else if (e.kind === 'mineDrop') {
        if (e.by === 'player') {
          this.fired('mine');
          audio.weapon('mineDrop');
        } else {
          const my = groundAt(e.x, e.z);
          audio.weapon('mineDrop', undefined, { d: Math.hypot(e.x - s.x, my - s.y, e.z - s.z), pan: panOf(s, e.x, e.z), seen: this.soundClear(e.x, my, e.z, s) });
        }
      } else if (e.kind === 'mine') {
        const my = groundAt(e.x, e.z);
        this.weaponFx.fx('mine', e.x, my, e.z, { by: e.by, size: e.by === 'player' ? this.arsenal.num('mine').splashRadius : FX.mine.splash });
        this.damageFx.burst(e.x, my + 0.2, e.z, 'mine', 1);
        const d = Math.hypot(e.x - s.x, my - s.y, e.z - s.z);
        if (d < 45) this.bump(15 * (1 - d / 45) ** 2);
        audio.weapon('mine', undefined, { d: e.by === 'player' && d <= 8 ? 0 : d, pan: panOf(s, e.x, e.z), seen: this.soundClear(e.x, my, e.z, s) });
      } else if (/** @type {string} */ (e.kind) === 'shrapnel') {
        const gy = groundAt(e.x, e.z);
        this.damageFx.burst(e.x, gy + 0.6, e.z, 'shrapnel');
        audio.blast(Math.hypot(e.x - s.x, gy - s.y, e.z - s.z), panOf(s, e.x, e.z), 'small', undefined, { seen: this.soundClear(e.x, gy, e.z, s) });
      }
    }

    const activeLock = view.slots.find((sl) => sl.lock)?.lock || null;
    audio.empLock(!!activeLock, this.arsenal.num('emp').lockTime, activeLock?.progress);

    if (view.threat && view.threat.kind !== 'shockwave') {
      this.threatTickTimer -= dt;
      if (this.threatTickTimer <= 0) {
        const freq = (this.threatTone & 1) ? 660 : 880;
        this.threatTone ^= 1;
        audio.threatTick(freq);
        const hz = 4 + 6 * Math.min(1, Math.max(0, view.threat.progress));
        this.threatTickTimer = 1 / hz;
      }
    } else {
      this.threatTickTimer = 0;
      this.threatTone = 0;
    }

    this.mineViews.length = view.mines.length;
    for (let i = 0; i < view.mines.length; i++) {
      const m = view.mines[i];
      // By the road it was laid on, not by the player's height: on a viaduct over them it lay under the deck.
      const gy = m.floor !== undefined ? this.world.ground.at(m.x, m.z, m.floor + 0.5).h : groundAt(m.x, m.z);
      const dropY = m.dropY !== undefined ? Math.max(gy, m.dropY) : gy;
      const f = m.fallFrac ?? 1;
      const y = m.falling ? gy + (dropY - gy) * (1 - f * f) : gy;
      const seen = (this.mineViews[i] ??= { x: NaN, y, z: NaN, armed: false, by: m.by, near: Infinity, gx: 0, gz: 0 });
      if (seen.x !== m.x || seen.z !== m.z) {
        seen.gx = (groundAt(m.x + 1, m.z) - groundAt(m.x - 1, m.z)) / 2;
        seen.gz = (groundAt(m.x, m.z + 1) - groundAt(m.x, m.z - 1)) / 2;
      }
      seen.near = m.by === 'player' ? Infinity : Math.hypot(s.x - m.x, s.z - m.z);
      for (const a of this.traffic.agents) seen.near = Math.min(seen.near, Math.hypot(a.x - m.x, a.z - m.z));
      const [mx, mz] = m.falling ? [m.dropX + (m.x - m.dropX) * f, m.dropZ + (m.z - m.dropZ) * f] : [m.x, m.z];
      Object.assign(seen, { x: mx, y, z: mz, groundY: gy, armed: m.armed, by: m.by, heli: !!m.heli, falling: !!m.falling });
    }
  }

  /** Updates pooled weapon visuals, projects the active lock reticle and collects armed-car tags. @param {number} dt */
  updateWeaponEffects(dt) {
    // The arcs are ribbons that face the eye, so in the slow shot its camera has to stand already.
    this.placeCut();
    this.updatePowers(dt);
    this.weaponFx.update(dt, this.stage.camera, this.mineViews);
    if (this.ghostView.pose.on) this.weaponFx.lights.push(this.ghostView.light);
    this._reticle = null;
    this._tags = [];
    const view = this.weaponView;
    if (!view) return;
    const activeLock = view.slots.find((sl) => sl.lock)?.lock || null;
    const lockTarget = activeLock
      ? this.findLockTarget(activeLock.id, activeLock.kind)
      : (this.lastLockTimer > 0 ? this.lastLockPos : null);
    if (lockTarget) {
      const p = this.projectPoint(lockTarget.x, lockTarget.y, lockTarget.z);
      if (p) {
        this._reticle = activeLock
          ? { x: p.x, y: p.y, progress: activeLock.progress, kind: 'emp' }
          : { x: p.x, y: p.y, progress: 1, locked: true };
      }
    }

    const s = this.car?.state;
    if (!s) return;
    const heat = this.police.active ? this.police.level : 0;
    const duelId = this.duelAgent ? this.duelAgent.id : null;
    const camPos = this.stage.camera.position;
    const camEye = { x: camPos.x, y: camPos.y - 0.9, z: camPos.z };
    /** @type {Map<number | string, import('./weapons/arsenal.js').ChargeView>} */
    const chargeById = new Map();
    for (const c of view.charges || []) chargeById.set(c.id, c);

    /** @type {(import('./ui/weapons-hud.js').ArmedTagView & { dist: number })[]} */
    const found = [];
    for (const a of this.traffic.agents) {
      const dist = Math.hypot(a.x - s.x, a.z - s.z);
      if (dist > 70) continue;
      const info = armedTagInfo(a, heat, duelId, chargeById.get(a.id), this.arsenal.tagWeapon(a.id));
      if (!info) continue;
      const p = this.projectPoint(a.x, a.y + (a.kind.height ?? 1.4) + 0.9, a.z);
      if (!p) continue;
      if (!clearLine(a, camEye, this.solid)) continue;
      found.push({
        dist,
        x: p.x,
        y: p.y,
        weapon: info.weapon,
        side: info.side,
        progress: info.progress,
        timeLeft: info.timeLeft,
        alpha: armedTagAlpha(dist),
      });
    }
    found.sort((a, b) => a.dist - b.dist);
    this._tags = found.slice(0, 5);
  }

  /** Where the line from a car's middle to `to` leaves its body. @param {any} car @param {{ width?: number, length?: number }} size @param {{ x: number, z: number }} to @returns {[number, number]} */
  edgeToward(car, { width = 1.9, length = 4.5 }, to) {
    const [dx, dz] = [to.x - car.x, to.z - car.z];
    const [fx, fz] = [Math.sin(car.yaw), Math.cos(car.yaw)];
    const along = Math.abs(dx * fx + dz * fz);
    const side = Math.abs(dx * fz - dz * fx);
    const k = Math.min(1, length / 2 / (along + 1e-6), width / 2 / (side + 1e-6));
    return [car.x + dx * k, car.z + dz * k];
  }

  /** The body that arcs crawl over: a car of the traffic, the player's own or a helicopter. @param {any} on */
  wornBy(on) {
    if (on.state === 'gone') return null;
    const w = this._worn;
    let geo;
    if (on === this.car.state) {
      geo = this.car.model.body.geometry;
      w.matrix = this.car.model.bodyRoot.matrixWorld;
      w.dent = on.dent;
    } else if (on.kind) {
      geo = this.trafficView.meshes.get(on.kind.id)?.mesh.geometry;
      const body = this.trafficView.bodies.get(on.id);
      if (!geo || !body) return null;
      w.matrix = body.m;
      w.dent = on.dent ?? null;
    } else {
      geo = this._heliAt;
      w.matrix = this._heliAt.makeRotationY(on.yaw ?? 0).setPosition(on.x, on.y, on.z);
      w.dent = null;
    }
    let skin = this.skins.get(geo);
    if (!skin) {
      if (geo === this._heliAt) skin = boxSkin(1.8, 2.3, 7);
      else {
        const { position, aHub } = geo.attributes;
        skin = buildSkin(position.array, { index: geo.index?.array ?? null, skip: aHub ? (i) => aHub.getW(i) > 0.5 : null });
      }
      this.skins.set(geo, skin);
    }
    w.skin = skin;
    return w;
  }

  /** What is seen of a lock that grows, of FORCE FIELD, MIRROR PAINT and STEALTH. @param {number} dt */
  updatePowers(dt) {
    const s = this.car.state;
    const view = this.weaponView;
    const lock = view?.slots.find((sl) => sl.lock)?.lock;
    const at = lock && this.findLockTarget(lock.id, lock.kind);
    if (at) {
      const [x, z] = this.edgeToward(s, this.car.spec, at);
      this.weaponFx.aim(0, 'player', lock.progress, x, s.y + 0.65, z, at.x, at.y, at.z);
    }
    const threat = view?.threat;
    const from = (threat?.kind === 'emp' || threat?.kind === 'burst') ? this.traffic.agents.find((a) => a.id === threat.from) : null;
    if (threat && from) {
      const [x, z] = this.edgeToward(from, from.kind, s);
      this.weaponFx.aim(1, threat.by ?? 'police', threat.progress, x, from.y + 0.65, z, s.x, s.y + 0.8, s.z);
    }
    const { mods } = this.run;
    const inside = !this.cut && this.rig.view !== 'chase' && this.rig.view !== 'car';
    this.forceField.update(dt, mods.shield > 0 && !s.totaled, chargeOf(/** @type {any} */ (s).shieldIn ?? 0, mods.shield), this.run.stacks.shield ?? 1, inside);
    this.paintSheen.update(dt, mods.mirror > 0 && this.arsenal._mirror <= 0 && !s.totaled, !!this.veiled);
    this.car.model.veil(dt, !!this.veiled && !inside, !!this.veiled?.hidden);
    this.ghostView.update(dt, this.traffic.ghost?.shown ? this.traffic.ghost : null, this.car.lerped);
  }

  /** Builds the view object consumed by `WeaponsHud.update`. @param {string} screen */
  weaponsHudView(screen) {
    const view = this.weaponView;
    if (!view) return null;
    const keyOf = (/** @type {string} */ action) => this.keyOf(action);
    const reasons = this.weaponReasons;
    this.weaponReasons = [];
    return {
      ...view,
      keys: PLAYER_SLOTS.map((_, i) => keyOf(`weapon${i + 1}`)),
      cockpit: this.rig.view === 'cockpit',
      screen,
      fx: true,
      reasons,
      fired: this.lastFired,
      reticle: this._reticle,
      tags: this._tags,
    };
  }

  /** Puts the car on the nearest road to (x, z). @param {number} x @param {number} z @param {number} yaw */
  placeOnRoadNear(x, z, yaw) {
    const h = this.hit;
    if (!this.world.ground.roads.influence(x, z, 600, h)) return;
    this.offJump(h, x, z);
    const p = h.road.path.sample(h.s);
    let heading = Math.atan2(p.tx, p.tz);
    if (Math.abs(wrapAngle(heading - yaw)) > Math.PI / 2) heading += Math.PI;
    this.car.place(p.x, p.z, heading, this.ground, h.road.heightAt(h.s) + 0.5);
    this.rig.snap();
  }

  /** Whether the car is somewhere the police lose you: a hideout's yard, under a deck, or in a bore with no unit in it. @param {any} s */
  underCover(s) {
    for (const p of this.world.ground.lots) if (p.lot.kind === 'hideout' && Math.hypot(p.cx - s.x, p.cz - s.z) < 30) return true;
    const roads = this.world.ground.roads;
    if (roads.hasBores) {
      const bore = roads.boreAt(s.x, s.z, s.y);
      if (bore) {
        for (const u of this.traffic.units()) {
          if (u.mode === 'wreck') continue;
          const ub = roads.boreAt(u.x, u.z, u.y);
          if (ub && ub.road === bore.road && ub.bore === bore.bore) return false;
        }
        return true;
      }
    }
    // In TALA's alleys the roofs all but meet.
    if (this.world.ground.at(s.x, s.z, s.y + 1).road?.def.alley) return true;
    return !!this.heliWorld?.covered(s.x, s.z, s.y);
  }

  /** True inside the SUGI GORGE riverbed, which hides half as strongly as a deck overhead. @param {any} s */
  inGorge(s) {
    return this.world.ground.at(s.x, s.z, s.y + 1).road?.surface === 'riverbed';
  }

  /**
   * How well the player is hidden (1 not at all): a bay counts for most (a roadside pit, open to the road, no more than a deck), but not one the police saw them drive into, and a stopped
   * engine adds to it anywhere.
   * @param {any} s
   */
  stepHiding(s) {
    const bay = bayAt(this.world.ground.lots, s.x, s.z);
    const chased = this.police.active && this.police.pursuit?.pstate === 'pursuit';
    if (bay?.pad !== this.bay?.pad) this.baySeen = !!bay && chased;
    this.bay = bay;
    const place = this.baySeen ? 1 : bay && !bay.lot.slope ? HIDE.bay : bay || this.underCover(s) ? HIDE.cover : this.inGorge(s) ? HIDE.gorge : 1;
    const hidden = place * (!s.ignition && s.speed < 1 && !this.baySeen ? HIDE.silent : 1);
    this.hide = hidden > 1 ? hidden * this.run.mods.hide : 1;
  }

  /** A whole car again: engine, body and wheels. @param {any} s */
  mend(s) {
    repairEngine(s);
    mendBody(s);
    s.ignition = true;
    s.starting = 0;
    this.lastHull = 1;
  }

  /** Through a garage, in a chase too: what is broken is mended on the way, for what the player has. @param {any} s */
  stepGarage(s) {
    if (this.bay?.kind !== 'garage' || s.totaled || this.time < this.garageAt + GARAGE_REST || !(s.blown || s.damage > 0.02 || battered(s))) return;
    const { lot } = this.bay;
    const cost = Math.min(this.money, mendCost(s, lot));
    const deal = (lot.tires ?? 1) < 1 && s.tires.some((/** @type {string} */ t) => t !== 'ok') ? '   TIRES HALF PRICE' : '';
    this.garageAt = this.time;
    this.money -= cost;
    store.set('money', this.money);
    this.mend(s);
    this.damageFx.dust(s.x, s.y, s.z, 10);
    audio.beep('go');
    this.banner('REPAIRED', { sub: `¥${Math.round(cost).toLocaleString('en-US')}${deal}`, tone: 'good', seconds: 1.8 });
  }

  /** The key: stops the engine to hide and cool down, or starts it again. A push on the throttle, let go since, starts it too. @param {any} s @param {any} drive */
  stepKey(s, drive) {
    if (s.totaled || (s.blown && s.burn >= BURN_OUT)) return;
    const asked = this.input.pressed('engine');
    if (s.ignition) {
      if (!asked) return;
      s.ignition = false;
      this.keyReady = false;
      return;
    }
    if (drive.throttle < 0.1) this.keyReady = true;
    if (!asked && !(this.keyReady && drive.throttle > 0.4)) return;
    s.ignition = true;
    s.starting = START_TIME;
  }

  /** The car is done for: the fireball, the wheels, over it goes if the hit was hard enough. @param {any} s @param {number} hit m/s @param {number} side its change of speed to the left */
  playerTotaled(s, hit, side) {
    const shape = this.damageFx.burst(s.x, s.y + 0.6, s.z, 'car', 1.15, { yaw: s.yaw, vx: s.vx, vz: s.vz });
    this.damageFx.glass(s.x, s.y + 1, s.z, s.vx * 0.4, s.vz * 0.4, 30, s.y);
    this.bump(20);
    audio.blast(0, 0, 'car', undefined, { shape });
    this.flash(0.5);
    const body = { hop: null, kind: { mass: this.car.spec.mass, height: 1.3 }, mode: 'wreck', id: Math.round(this.time * 10) };
    launch(/** @type {any} */ (body), Math.min(26, hit + 4), this.car.spec.mass, side || (body.id % 2 ? 4 : -4), 0);
    s.hop = body.hop;
    this.banner('TOTALED', { sub: this.claimWanted(s) || (this.police.active ? 'THE POLICE HAVE YOU' : 'TOW TRUCK ON THE WAY'), tone: 'bad', seconds: 3.5 });
    this.dropDuel();
    if (this.rally) {
      this.rally.abort();
      this.endRally();
    }
  }

  /** A burnt out car goes to the nearest garage and comes back whole. @param {any} s */
  towWreck(s) {
    // A customer's wreck is their affair, and paid for.
    if (this.own) {
      this.giveBack();
      return;
    }
    let best = null;
    let near = Infinity;
    for (const p of this.world.ground.lots) {
      const d = Math.hypot(p.cx - s.x, p.cz - s.z);
      if (p.lot.kind === 'garage' && d < near) {
        near = d;
        best = p;
      }
    }
    if (!best) {
      this.tow();
      return;
    }
    const fee = Math.min(this.money, ECONOMY.towCost + mendCost(s));
    this.money -= fee;
    store.set('money', this.money);
    this.mend(s);
    s.vx = s.vz = 0;
    this.resetUndercover();
    this.resetRaces();
    this.resetChases();
    this.placeOnRoadNear(best.cx, best.cz, s.yaw);
    this.toast(`REPAIRED AT ${best.lot.name}   ¥${Math.round(fee).toLocaleString('en-US')}`, 3);
  }

  /**
   * Throws a part off a car.
   * @param {any} part a wheel (`wheel` its place, front left first) or a panel @param {{ x: number, y: number, z: number, yaw: number, vx: number, vz: number, length: number, width: number, color: number }} c
   */
  throwPart(part, c) {
    const fx = Math.sin(c.yaw);
    const fz = Math.cos(c.yaw);
    const rnd = () => Math.random() - 0.5;
    const wheel = part.kind === 'wheel';
    const side = wheel ? (part.wheel % 2 ? -1 : 1) : part.kind === 'door' || part.kind === 'mirror' ? Math.sign(part.side || rnd()) : rnd();
    const along = wheel ? (part.wheel < 2 ? 0.3 : -0.3) * c.length : part.kind === 'hood' ? c.length * 0.3 : part.kind === 'bumper' ? (Math.sign(part.side || 1) * c.length) / 2 : 0;
    const p = { x: c.x + fx * along + fz * side * c.width * 0.55, y: c.y + (wheel ? 0.35 : 0.9), z: c.z + fz * along - fx * side * c.width * 0.55 };
    const out = 2.2 + 3 * Math.random();
    const v = { x: c.vx * 0.85 + fz * side * out + rnd() * 2, y: wheel ? 2.4 + 2.5 * Math.random() : 3 + 3.5 * Math.random(), z: c.vz * 0.85 - fx * side * out + rnd() * 2 };
    if (wheel) this.debris.wheel(p, v, side, 0.33, 0.22);
    else this.debris.part(part.kind, p, v, { x: rnd() * 14, y: rnd() * 9, z: rnd() * 14 }, c.color);
  }

  /** The oil on the road, the parts that fly, the rims that scrape. @param {number} dt @param {any} s */
  stepWreckage(dt, s) {
    const near = (/** @type {any} */ a) => Math.abs(a.x - s.x) < DEBRIS_RANGE && Math.abs(a.z - s.z) < DEBRIS_RANGE;
    const spec = this.car.spec;
    for (const part of s.parts.splice(0)) {
      this.throwPart(part, { x: s.x, y: s.y, z: s.z, yaw: s.yaw, vx: s.vx, vz: s.vz, length: spec.length, width: spec.width, color: spec.paints[this.car.model.paintIndex]?.color ?? 0x888888 });
    }
    for (const b of this.traffic.takeBreakUps()) {
      const a = b.a;
      const d = Math.hypot(a.x - s.x, a.y - s.y, a.z - s.z);
      const kind = /** @type {'car' | 'tank' | 'heavy'} */ (blastKindOf(a.kind.id));
      const shape = b.blast && near(a) ? this.damageFx.burst(a.x, a.y + 0.5, a.z, kind, 1, { yaw: a.yaw, vx: a.vx, vz: a.vz, length: a.kind.length }) : undefined;
      if (b.blast) audio.blast(d, panOf(s, a.x, a.z), kind, undefined, { seen: this.soundClear(a.x, a.y, a.z, s), shape });
      if (!near(a)) continue;
      const c = { x: a.x, y: a.y, z: a.z, yaw: a.yaw, vx: a.vx, vz: a.vz, length: a.kind.length, width: a.kind.width, color: a.paint };
      for (const wheel of b.wheels) this.throwPart({ kind: 'wheel', wheel }, c);
      for (const kind of b.panels) this.throwPart({ kind }, c);
      this.damageFx.glass(a.x, a.y + 1, a.z, a.vx * 0.5, a.vz * 0.5, 18, a.y);
      for (let k = 0; k < 3; k++) this.oil.drop(a.x + (Math.random() - 0.5) * 3, a.y, a.z + (Math.random() - 0.5) * 3, 0.8 + Math.random() * 0.9);
      if (b.blast && d < 90) this.bump(5 * (1 - d / 90));
      // An explosion covers the crash; with both it rings like a struck plate.
      if (!b.blast) audio.impact(24, { pan: panOf(s, a.x, a.z), d, seen: this.soundClear(a.x, a.y, a.z, s) });
    }

    // What leaks: a burning or battered engine, and the units about to give up.
    const leak = (/** @type {number} */ id, /** @type {any} */ c, /** @type {number} */ r, /** @type {number} */ back) => {
      const run = (this.oilRun.get(id) ?? 0) + Math.hypot(c.vx, c.vz) * dt + 0.4 * dt;
      if (run < OIL_STEP) {
        this.oilRun.set(id, run);
        return;
      }
      this.oilRun.set(id, 0);
      const w = (Math.random() - 0.5) * 1.1;
      this.oil.drop(c.x - Math.sin(c.yaw) * back + Math.cos(c.yaw) * w, c.y, c.z - Math.cos(c.yaw) * back - Math.sin(c.yaw) * w, r * (0.7 + 0.6 * Math.random()));
    };
    if (!s.air && (s.totaled ? s.wreckAge < 12 : s.blown ? s.burn < BURN_OUT + 14 : leaking(s) > 0)) leak(0, s, s.blown || s.totaled ? 1.15 : 0.22 + 0.6 * leaking(s), spec.length * 0.55);
    const drip = stepStrain(s, dt, this.arsenal.engine.leak, s.rpm / spec.engine.redline);
    const far = Math.max(1, s.speed) * dt;
    if (drip > 0 && s.contact && !s.air) {
      this.dripRun += far * (0.4 + 0.6 * drip);
      if (this.dripRun > DRIP.step) {
        this.dripRun = 0;
        const pipe = this.car.fx.pipeAt?.();
        if (pipe) this.oil.drop(pipe.x, s.y, pipe.z, DRIP.r * (0.8 + 0.5 * Math.random()), DRIP.amount, DRIP.hold);
      }
    }
    this.stepFlames(dt, s);
    const pour = this.arsenal.engine.oil;
    if (pour && !s.air) {
      this.pourRun += s.speed * dt;
      const [sx, sz, back] = [Math.sin(s.yaw), Math.cos(s.yaw), spec.length * 0.5 + pour.width * 0.7];
      // Several a frame when the frames are long, or the trail would have gaps.
      for (; this.pourRun > DRIP.pour; this.pourRun -= DRIP.pour) {
        const at = back + this.pourRun - DRIP.pour;
        this.oil.drop(s.x - sx * at, s.y, s.z - sz * at, pour.width, 1, pour.hold);
      }
    } else this.pourRun = DRIP.pour;
    const strips = this.police.spikes ? [this.police.spikes, ...this.airStrips.list] : this.airStrips.list;
    for (const a of this.traffic.agents) {
      if (!near(a) || a.barrier) continue;
      if (isUnit(a.kind) && !a.destroyed && a.mode !== 'parked' && health(a) < DAMAGE.limp) leak(a.id, a, 0.45, a.kind.length * 0.55);
      // A strip has spikes for a few cars, not for a whole column.
      for (const strip of strips) if ((strip.age ?? 9) > AIR_STRIP.fall && (strip.cars ?? 0) < STRIP_CARS && Math.abs(a.y - strip.y) < 2 && hitSpikes(strip, a) && this.traffic.spike(a, strip)) {
        strip.cars = (strip.cars ?? 0) + 1;
        if (isUnit(a.kind) && a.pursuit) a.playerHitAt = this.traffic.time;
        audio.burst(Math.hypot(a.x - s.x, a.z - s.z), panOf(s, a.x, a.z));
      }
      if (a.mode === 'drive' && a.speed > 9) {
        // A drip is small and lies where the pipe was: look under both sides of the car.
        const [ax, az] = [Math.cos(a.yaw) * 0.6, -Math.sin(a.yaw) * 0.6];
        let k = this.oil.at(a.x, a.z, a.y);
        let { held } = this.oil;
        if (k <= 0.25) {
          k = Math.max(this.oil.at(a.x + ax, a.z + az, a.y), this.oil.at(a.x - ax, a.z - az, a.y));
          ({ held } = this.oil);
        }
        if (k > 0.25) a.oilUntil = Math.max(a.oilUntil ?? 0, this.traffic.time + held);
        // Who drove through the oil of a weapon goes on spinning out well after it.
        if (k > 0.25 && held > 2) a.oilSpin = a.oilUntil;
        const slick = this.traffic.time < (a.oilSpin ?? 0);
        if (k > 0.25 && held <= DRIP.hold) this.traffic.slip(a, 0, true);
        if (((k > 0.25 && held > DRIP.hold) || slick) && this.traffic.slip(a, Math.max(k, slick ? 0.45 : 0)) && isUnit(a.kind) && a.pursuit && this.oil.by !== 'racer') a.playerHitAt = this.traffic.time;
      }
    }
    for (const id of this.oilRun.keys()) if (id && !this.traffic.agents.some((a) => a.id === id)) this.oilRun.delete(id);
    this.oil.step(dt);
    // The tires stay oily for a moment after a slick.
    if (s.contact && !s.air) {
      const under = s.speed > 3 ? this.oil.at(s.x, s.z, s.y) : 0;
      if (under >= s.oil && under > 0) this.oilHeld = this.oil.held || 1.1;
      s.oil = Math.max(under, s.oil - dt / this.oilHeld);
    }

    this.sparkTimer -= dt;
    if (this.sparkTimer <= 0) {
      this.sparkTimer = 0.04;
      const fx = Math.sin(s.yaw);
      const fz = Math.cos(s.yaw);
      s.tires.forEach((/** @type {string} */ t, /** @type {number} */ i) => {
        if (t === 'ok' || !s.contact || s.speed < (t === 'gone' ? 3 : 15)) return;
        const along = i < 2 ? spec.cgToFront : spec.cgToFront - spec.wheelbase;
        const side = ((i % 2 ? -1 : 1) * spec.track) / 2;
        this.damageFx.scrape(s.x + fx * along + fz * side, s.y, s.z + fz * along - fx * side, s.vx, s.vz);
      });
      for (const a of this.traffic.agents) if (a.wheels && !a.hop && near(a) && Math.hypot(a.vx, a.vz) > 5) this.damageFx.scrape(a.x, a.y, a.z, a.vx, a.vz);
    }
    this.debris.step(dt, this.traffic.groundAt, this.traffic.hitWorld);
    for (const h of this.debris.takeHits()) audio.damage?.part(h.kind, h.hit, Math.hypot(h.x - s.x, h.z - s.z), panOf(s, h.x, h.z));
    this.debrisView.update(this.debris);
    this.clutter.step(dt, s, this.traffic.agents, this.traffic.groundAt, this.traffic.hitWorld, { playerHandled: true, playerSpec: spec });
    for (const ev of this.clutter.takeEvents()) {
      if (ev.kind === 'firecrackers') {
        this.firecrackers.triggerNear(ev.x, ev.z, 10);
        if (ev.by === 'player') this.bump(1.2);
        continue;
      }
      if (ev.coin) this.cash.drop(ev.x, ev.y + 0.6, ev.z, ev.vx, ev.vz);
      audio.clutter(ev.sound, { pan: panOf(s, ev.x, ev.z), speed: ev.speed, d: Math.hypot(ev.x - s.x, ev.y - s.y, ev.z - s.z), seen: this.soundClear(ev.x, ev.y, ev.z, s) });
      if (ev.by === 'player') this.bump(Math.min(4, 1.5 + ev.loss * 40));
    }
    this.stepFirecrackers(dt, s);
    this.stepSteam(dt, s);
    this.clutterView.update(this.clutter);
    const picked = this.cash.step(dt, this.traffic.groundAt, s, this.traffic.agents, this.traffic.hitWorld, this.run.mods.reach);
    const found = this.veiled?.hidden ? Math.round(picked * this.veiled.bonus) : picked;
    this.cashView.update(this.cash);
    this.stepBoxes(dt, s);
    if (found) {
      this.money += found;
      store.set('money', this.money);
      this.hud.gain(found);
      audio.cash();
    }
    this.oilView.update(this.oil);
  }

  /** @param {number} dt @param {any} s */
  stepFirecrackers(dt, s) {
    this.firecrackers.step(dt, s);
    const puffs = this.damageFx.puffs;
    for (const ev of this.firecrackers.takeEvents()) {
      if (ev.type === 'triggered') {
        this.world.streetLife?.setFirecrackerHung(ev.id, false);
        audio.firecrackers(Math.hypot(ev.x - s.x, ev.y - s.y, ev.z - s.z), panOf(s, ev.x, ev.z), this.soundClear(ev.x, ev.y, ev.z, s));
        if (Math.hypot(ev.x - s.x, ev.z - s.z) > 160) continue;
        for (let i = 0; i < 8; i++) {
          const ang = Math.random() * Math.PI * 2;
          const r = Math.random() * 6;
          puffs.smoke({
            x: ev.x + Math.cos(ang) * r,
            y: ev.y + 1.2 + Math.random() * 1.4,
            z: ev.z + Math.sin(ang) * r,
            vy: 0.45 + Math.random() * 0.4,
            life: 2.8,
            alpha: 0.56,
            s0: 1.8,
            s1: 5.0,
            c0: [0.84, 0.84, 0.86],
            c1: [0.72, 0.72, 0.76],
            groundY: ev.y,
          });
        }
      } else if (ev.type === 'respawn') {
        this.world.streetLife?.setFirecrackerHung(ev.id, true);
      }
    }
    this.fcFxWait -= dt;
    if (this.fcFxWait > 0) return;
    this.fcFxWait = 0.08;
    for (const fc of this.firecrackers.active()) {
      if (Math.hypot(fc.x - s.x, fc.z - s.z) > 160) continue;
      if (fc.burnLeft > 0) {
        for (let i = 0; i < 3; i++) {
          const spread = (Math.random() - 0.5) * fc.hw * 1.2;
          const ox = fc.x + Math.cos(fc.yaw) * spread;
          const oz = fc.z - Math.sin(fc.yaw) * spread;
          const paper = i === 0;
          puffs.ember({
            x: ox,
            y: fc.y + 1.2 + Math.random() * 2.8,
            z: oz,
            vx: (Math.random() - 0.5) * 4.5,
            vy: paper ? 1.2 + Math.random() * 2.0 : 2.2 + Math.random() * 3.0,
            vz: (Math.random() - 0.5) * 4.5,
            life: paper ? 0.9 : 0.45,
            size: paper ? 0.14 : 0.09,
            color: paper ? [1.7, 0.14, 0.08] : [2.0, 1.35, 0.4],
          });
        }
      }
      if (fc.smokeLeft > 0) {
        const ang = Math.random() * Math.PI * 2;
        const r = Math.random() * 11;
        puffs.smoke({
          x: fc.x + Math.cos(ang) * r,
          y: fc.y + 0.9 + Math.random() * 1.6,
          z: fc.z + Math.sin(ang) * r,
          vy: 0.45 + Math.random() * 0.35,
          life: 2.2,
          alpha: 0.52,
          s0: 1.6,
          s1: 4.8,
          c0: [0.85, 0.85, 0.88],
          c1: [0.74, 0.74, 0.78],
          groundY: fc.y,
        });
      }
    }
  }

  /** @param {number} dt @param {any} s */
  stepSteam(dt, s) {
    const puffs = this.damageFx.puffs;
    for (let i = this.steamPuffs.length - 1; i >= 0; i--) {
      const p = this.steamPuffs[i];
      p.left -= dt;
      if (p.left <= 0 || Math.hypot(p.x - s.x, p.z - s.z) > 90) {
        puffs.killSmoke(p.slot);
        this.steamPuffs[i] = this.steamPuffs[this.steamPuffs.length - 1];
        this.steamPuffs.pop();
      }
    }
    for (const v of this.steamVents) {
      if (Math.hypot(v.x - s.x, v.z - s.z) > 90) continue;
      v.wait -= dt;
      if (v.wait > 0 || this.steamPuffs.length >= 14) continue;
      const slot = puffs.smoke({
        x: v.x,
        y: v.y,
        z: v.z,
        vx: 0,
        vy: 0.55,
        vz: 0,
        life: 2.6,
        alpha: 0.3,
        s0: 0.32,
        s1: 1.35,
        c0: [0.94, 0.96, 0.98],
        c1: [0.86, 0.88, 0.92],
        drag: 0.7,
        groundY: v.y - 2.4,
      });
      this.steamPuffs.push({ slot, x: v.x, z: v.z, left: 3.4 });
      v.wait = 1.6 + Math.random() * 0.9;
    }
    const burner = this.world.scatter.harbors?.temple?.burnerAt;
    if (burner && Math.hypot(burner[0] - s.x, burner[2] - s.z) <= 90) {
      this.incenseWait -= dt;
      if (this.incenseWait <= 0) {
        this.incenseWait = 0.9;
        puffs.smoke({
          x: burner[0],
          y: burner[1],
          z: burner[2],
          vx: 0,
          vy: 0.65,
          vz: 0,
          life: 2.8,
          alpha: 0.22,
          s0: 0.16,
          s1: 0.85,
          c0: [0.92, 0.92, 0.95],
          c1: [0.8, 0.8, 0.84],
          drag: 0.75,
          groundY: burner[1] - 1.5,
        });
      }
    }
  }

  /** Takes the player's car out of the world. */
  unmount() {
    this.world.root.remove(this.car.group, this.car.fx.group);
    this.world.shadows.movers.delete(this.car.group);
    this.world.shadows.setBeams(null);
  }

  /** Puts a car into the world as the player's: its lamps, its instruments and its sound. @param {Car} car */
  mount(car) {
    this.car = car;
    /** @type {any} */ (car.state).run = this.run.mods;
    this.world.add(car.group);
    this.world.shadows.movers.add(car.group);
    this.world.shadows.setBeams(car.headlights, car.group);
    this.world.add(car.fx.group);
    const shape = carShape(car.model);
    this.forceField.wear(car.model, shape.position);
    this.paintSheen.wear(car.model);
    this.ghostView.wear(car.model, shape);
    this.gauges = createGauges(car.spec);
    this.blowsSeen = car.state.blowCount;
    audio.damage?.reset(car.state);
    audio.setCar(car.spec, car.state);
    if (!this.cluster) this.cluster = new Cluster(this.hud.clusterSlot, car.spec);
    else this.cluster.setSpec(car.spec);
  }

  /** Another car takes the place of the player's on the road. @param {Car} car */
  swapCar(car) {
    const { x, y, z, yaw } = this.car.state;
    this.unmount();
    this.mount(car);
    car.place(x, z, yaw, this.ground, y + 0.5);
    this.bay = null;
    this.rig.snap();
  }

  /** The player drives a customer's car, and their own waits. @param {number} which */
  borrow(which) {
    const others = CARS.filter((c) => c.id !== this.car.spec.id);
    const spec = others[which % others.length];
    this.own = this.car;
    this.swapCar(new Car(spec, which % spec.paints.length, this.damageFx.puffs));
  }

  /** The player's own car is back, as it was left. */
  giveBack() {
    if (!this.own) return;
    const lent = this.car;
    this.swapCar(this.own);
    this.own = null;
    lent.dispose();
  }

  /**
   * The courier jobs: what the cargo makes of the driving, and the news.
   * @param {number} dt @param {number} dv how much the car's velocity changed in this frame, m/s
   */
  stepJobs(dt, dv) {
    const { jobs } = this;
    // A job taken in this frame first: its car, its place on the GPS.
    for (const e of jobs.takeNews()) this.jobEvent(e);
    const s = this.car.state;
    const { job } = jobs;
    if (job) {
      // The GPS stops once it has been there; who had to drive off again gets it back.
      const far = Math.hypot(job.to.x - s.x, job.to.z - s.z) > 60;
      if (far && this.nearDrop) this.guide?.to(job.to);
      this.nearDrop = !far;
    }
    if (job || !(this.police.active || this.races.joined || this.duel || this.rally)) {
      jobs.step({ dt, x: s.x, z: s.z, speed: s.speed, dv: Math.max(dv, s.landing > 2.4 ? s.landing : 0), hull: s.hull, chased: this.police.active });
    }
    for (const e of jobs.takeNews()) this.jobEvent(e);
    this.jobView.update(jobs, s, this.time);
  }

  /** @param {import('./race/job.js').JobNews} e */
  jobEvent(e) {
    const cargo = e.job && CARGO[/** @type {import('./race/job.js').CargoId} */ (e.job.cargo)];
    const wanted = (/** @type {number} */ heat, /** @type {string} */ why) => {
      // The end card of a pursuit that is over would swallow the call.
      if (!this.police.active) this.police.pursuit = null;
      this.police.heat.value = Math.max(this.police.heat.value, heat);
      this.chaseProvoke = true;
      this.provokeWhy = why;
    };
    if (e.type === 'taken') {
      if (cargo.lend) this.borrow(e.job.car);
      this.guide?.to(e.job.to);
      this.nearDrop = false;
      if (e.heat) {
        // They saw the car being taken: the bay it stood in hides nobody.
        this.bay = bayAt(this.world.ground.lots, this.car.state.x, this.car.state.z);
        this.baySeen = !!this.bay;
      }
      this.banner(cargo.name, { sub: `TO ${e.job.to.name}`, tone: 'amber' });
      audio.beep('go');
      if (e.heat) wanted(e.heat, e.job.cargo === 'hot' ? 'hotCar' : 'racing');
    } else if (e.type === 'tip') {
      wanted(2, 'crate');
    } else if (e.type === 'done') {
      if (e.job.condition >= EARNS.cargo) this.earnBox('weapon');
      this.money += e.yen;
      store.set('money', this.money);
      this.banner('DELIVERED', { sub: `¥${e.yen.toLocaleString('en-US')}${e.streak > 1 ? `   ${e.streak} CLEAN IN A ROW` : ''}`, tone: 'good', seconds: 4 });
      audio.stinger('won');
      this.giveBack();
    } else if (e.type === 'failed') {
      const fine = Math.min(this.money, e.fine);
      this.money -= fine;
      store.set('money', this.money);
      this.banner('JOB LOST', { sub: `${e.reason}${fine ? `   ¥${fine.toLocaleString('en-US')} TO PAY` : ''}`, tone: 'bad', seconds: 4 });
      // A wreck burns where it stands, and its tow brings the player's own car.
      if (!this.car.state.totaled) this.giveBack();
    }
    if (e.type === 'done' || e.type === 'failed') {
      this.guide?.to(null);
      store.set('jobs', this.jobs.save());
      this.run.nextDay();
      this.saveRun();
    }
  }

  /** The job ends here, and a customer's car goes with it. @param {string} reason */
  loseJob(reason) {
    this.jobs.fail(reason);
    for (const e of this.jobs.takeNews()) this.jobEvent(e);
    this.giveBack();
  }

  /** What the HUD's job readout shows: the job the player has, or the one that waits where they stand. */
  jobPanel() {
    const { job } = this.jobs;
    const o = job ?? (this.car.state.totaled ? null : this.jobs.offerAt(this.car.state));
    if (!o) return null;
    const cargo = CARGO[o.cargo];
    const pay = payOf(o, job?.condition ?? 1, this.jobs.streak);
    return {
      name: cargo.name, to: `TO ${o.to.name}`, rule: cargo.rule, bar: cargo.bar, left: job ? job.condition : null,
      pay: `¥${pay.toLocaleString('en-US')}`, way: job ? '' : `${(o.length / 1000).toFixed(1)} KM`,
    };
  }

  /** A page closed or loaded again in a pursuit is a bust (Jc), or it would save the run and the fine. */
  payForLeaving() {
    const heat = Number(store.get('chased', 0));
    if (!(heat > 0)) return '';
    const fine = Math.min(this.money, fineFor(heat));
    this.money -= fine;
    this.bank.take();
    this.run.reset();
    store.set('money', this.money);
    store.set('atRisk', this.bank.save());
    this.saveRun();
    store.set('chased', 0);
    store.set('heat', 0);
    return `YOU LEFT IN A PURSUIT, FINE ¥${fine.toLocaleString('en-US')}`;
  }

  /** What is owed for a drive left through the menu: the fine of a bust in a pursuit, the tow of a wreck. */
  settle() {
    const s = this.car?.state;
    const { pursuit } = this.police;
    const chased = !!s && this.police.active && !!pursuit;
    // A customer's wreck is paid for with the job.
    const wreck = !chased && !!s?.totaled && !this.own;
    const dropped = !!this.jobs.job;
    if (!chased && !wreck && !dropped) return;
    const owed = Math.min(this.money, chased ? fineFor(pursuit.heat) : wreck ? ECONOMY.towCost + mendCost(s) : 0);
    if (chased) {
      this.bank.take();
      store.set('atRisk', this.bank.save());
      store.set('chased', this.chased = 0);
      this.police.heat.wipe();
      this.endRun();
    }
    if (dropped) {
      this.jobs.streak = 0;
      store.set('jobs', this.jobs.save());
    }
    this.money -= owed;
    store.set('money', this.money);
    const fine = owed ? `${chased ? '   FINE' : '  '} ¥${owed.toLocaleString('en-US')}` : '';
    this.toast([chased ? `YOU LEFT A PURSUIT${fine}` : wreck ? `YOUR WRECK WAS TOWED${fine}` : '', dropped ? 'JOB LOST' : ''].filter(Boolean).join('   '), 4);
  }

  /**
   * A fresh car beside the first pump at G1.
   * @param {import('./vehicles/specs.js').CarSpec} spec @param {number} paint
   */
  start(spec, paint) {
    this.settle();
    if (this.caught) this.banner('BUSTED', { sub: this.caught, tone: 'bad', seconds: 5 });
    this.caught = '';
    this.caseView?.hide();
    this.reveal.reset();
    this.damageNumbers.reset();
    this.traffic.takeDamaged();
    Object.assign(this.reel, { on: false, rest: LOOT.rest });
    this.rally?.abort();
    this.endRally();
    this.rallyEndTimer = 0;
    this.raceBannerAt = -Infinity;
    this.afterReport = '';
    this.endShot();
    this.shot.reset();
    this.crashCam.reset();
    this.airCam.reset();
    if (this.jobs.job) this.guide?.to(null);
    this.jobs.job = null;
    this.jobs.offers.length = 0;
    this.own?.dispose();
    this.own = null;
    if (this.car) {
      this.unmount();
      this.car.dispose();
    }
    this.mount(new Car(spec, paint, this.damageFx.puffs));
    /** @type {any} */ (this.car.state).tune = /** @type {any} */ (spec).tune;
    this.oil.clear();
    this.debris.clear();
    this.clutter.reset();
    this.clutterView.update(this.clutter, true);
    this.firecrackers.reset();
    for (const fc of this.firecrackers.list) this.world.streetLife?.setFirecrackerHung(fc.id, true);
    for (const p of this.steamPuffs) this.damageFx.puffs.killSmoke(p.slot);
    this.steamPuffs.length = 0;
    this.cash.clear();
    this.hunters.reset();
    this.boxes.clear();
    if (!this.parked) {
      const lots = lotSlots(this.world.scatter.buildings);
      const ports = portSlots(this.world.scatter.harbors, this.world.ground);
      const { screen } = this.world.scatter;
      const crew = crewSlots(screen, screen?.crew ?? []);
      this.parked = new ParkedCars([...lots, ...ports, ...crew, ...kerbSlots(this.world.ground, (x, z, r, y) => this.colliders.probe(x, z, r, y), [...lots, ...ports, ...crew])]);
      this.parkedView = new ParkedView(this.world.root, this.parked.slots, this.trafficView.material);
    }
    this.parked.clear();
    this.oilRun.clear();
    this.racerOilRun.clear();
    this.bay = null;
    this.baySeen = false;
    this.garageAt = -Infinity;
    this.toHideout();
    this.traffic.agents.length = 0;
    // A chase does not outlive the drive it was in; the heat does.
    // The dispatcher and the drop planner hold on to this very director, so it is made new in place (until 0.40.0 they gave orders for the first one, which slept).
    const { heat } = this.police;
    Object.assign(this.police, new PoliceDirector(), { heat });
    this.policeOrders = null;
    this.dispatcher.reset();
    this.carrier.clear();
    this.carrierView.update(this.carrier, 0);
    this.hunterWarned = false;
    this.heliMineLanes.clear();
    this.heliDustOwed.fill(0);
    this.takedownState = { count: 0, bounty: 0, lastAt: -Infinity, flashAt: -Infinity };
    this.breakerProvoke = false;
    this.undercoverProvoke = false;
    this.undercoverWhy = '';
    this.chaseProvoke = false;
    this.provokeWhy = '';
    this.emptyTime = 0;
    this.procs = {};
    this.resetWeapons();
    this.resetUndercover();
    this.resetRaces();
    this.raceEndTimer = 0;
    this.duelEndTimer = 0;
    this.duelEnd = '';
    this.duelHitAt = { player: -Infinity, rival: -Infinity };
    this.duelHits = { player: 0, rival: 0 };
    this.resetChases();
    this.traffic.populate(this.car.state);
    this.acc = 0;
    this.shiftAsk = { up: false, down: false };
    this.blowsSeen = 0;
    this.hud.area('');
    this.areaTimer = 0;
  }

  /** Parks the car on the road side of a station's first pump island, facing along the road. */
  toPump(st) {
    const pad = st.pad;
    const isl = st.layout.islands[0];
    const pump = st.pumps[0];
    const p = padPoint(pad, pump.u, isl.v - 2.4);
    this.car.place(p.x, p.z, Math.atan2(pad.ux, pad.uz), this.ground);
    this.rig.snap();
  }

  /** A drive begins inside the hideout nearest to the first gas station, its door ahead (Jc); on a map without one, at that station. */
  toHideout() {
    const st = this.world.scatter.stations[0];
    const far = (/** @type {any} */ p) => (st ? Math.hypot(p.cx - st.pad.cx, p.cz - st.pad.cz) : 0);
    const lot = this.world.ground.lots.filter((p) => p.lot.kind === 'hideout').sort((a, b) => far(a) - far(b))[0];
    if (!lot) {
      if (st) this.toPump(st);
      return;
    }
    const f = lotFrame(lot);
    const [x, z] = toWorld(f, 5.5, -1);
    this.car.place(x, z, f.yaw, this.ground, floorOf(f, 5.5) + 0.3);
    this.rig.snap();
  }

  /** Nobody is put onto a jump, but onto the road beside it. @param {any} h a place on a road @param {number} x @param {number} z */
  offJump(h, x, z) {
    if (!h.road.def.rampLift) return;
    h.road = this.world.ground.roads.byId.get(h.road.def.slideParent);
    h.s = h.road.path.nearest(x, z).s;
  }

  /** Puts the car back on the centerline of the nearest road, facing the way it was going. */
  resetToRoad() {
    const s = this.car.state;
    const h = this.hit;
    const roads = this.world.ground.roads;
    // On a deck (a viaduct, the Kurogane Line) the car goes back on the deck, not the road below it.
    // And from the sea the way back is up, to a bridge if that is nearest.
    const sea = this.world.ground.hf.at(s.x, s.z) < this.world.ground.waterLevelAt(s.x, s.z);
    const bore = roads.hasBores ? roads.boreAt(s.x, s.z, s.y) : null;
    // A track in the water shapes no ground, so `influence` does not know it.
    const deck = !bore && roads.query(s.x, s.z, h, DECK_RESET, -Infinity, s.y + 1)
      && ((h.lift || 0) > 2 || !!h.road.riverSpanAt(h.s) || h.road.surface === 'riverbed' || h.road.surface === 'ford');
    if (bore) {
      h.road = bore.road;
      h.s = bore.s;
    } else if (!deck && !roads.influence(s.x, s.z, 600, h, sea ? Infinity : -Infinity)) return;
    this.offJump(h, s.x, s.z);
    const p = h.road.path.sample(h.s);
    let yaw = Math.atan2(p.tx, p.tz);
    if (Math.abs(wrapAngle(yaw - s.yaw)) > Math.PI / 2) yaw += Math.PI;
    this.car.place(p.x, p.z, yaw, this.ground, h.road.heightAt(h.s) + 0.5);
    this.rig.snap();
  }

  /** Starts a duel with a rival traffic agent. @param {import('./traffic/sim.js').Agent} agent */
  startDuel(agent) {
    this.duel = new Duel({ id: agent.kind.id, name: agent.kind.name, speedFactor: agent.kind.speed[1] });
    this.duelAgent = agent;
    this.duelEndTimer = 0;
    this.duelEnd = '';
    this.duelHitAt = { player: -Infinity, rival: -Infinity };
    this.duelHits = { player: 0, rival: 0 };
    agent.duel = true;
    this.banner('DUEL', { sub: agent.kind.name, tone: 'amber' });
  }

  /** Ends the duel, pays the prize if it was won, and puts the rival back on cruise. */
  endDuel() {
    const duel = this.duel;
    if (!duel) return;
    const out = duel.result();
    if (this.duelAgent) this.duelAgent.duel = false;
    this.duel = null;
    this.duelAgent = null;
    if (!out) {
      this.duelEnd = 'DUEL OFF';
      this.duelEndTimer = 3;
      return;
    }
    if (out.won) {
      const wins = store.get('duelWins', {});
      wins[out.rival] = (wins[out.rival] || 0) + 1;
      store.set('duelWins', wins);
      this.money += out.prize;
      store.set('money', this.money);
      this.earnBox('weapon');
      const label = out.reason === 'wrecked' ? 'RIVAL WRECKED' : out.reason === 'gone' ? 'RIVAL GONE' : 'YOU WIN';
      this.duelEnd = `${label}  ¥${out.prize.toLocaleString('en-US')}`;
    } else {
      this.duelEnd = 'YOU LOSE';
    }
    this.duelEndTimer = 3;
    this.run.nextDay();
    this.saveRun();
  }

  /** The duel is off, and nobody won. */
  dropDuel() {
    if (!this.duel) return;
    this.duel.abort();
    this.endDuel();
  }

  /** Records at most one duel hit per second per driver while the duel is running. @param {'player' | 'rival'} who */
  recordDuelHit(who) {
    if (!this.duel || this.duel.state !== 'running') return;
    if (this.time - this.duelHitAt[who] < 1) return;
    this.duelHitAt[who] = this.time;
    this.duelHits[who]++;
  }

  /** Advances the duel one step and plays its beeps. @param {number} dt */
  stepDuel(dt) {
    const duel = this.duel;
    const agent = this.duelAgent;
    if (!duel || !agent) return;
    const s = this.car.state;
    if (agent.mode === 'wreck' || !this.traffic.agents.includes(agent)) {
      const hitRecently = agent.playerHitAt !== undefined && this.traffic.time - agent.playerHitAt <= 6;
      duel.end(true, agent.mode === 'wreck' ? 'wrecked' : 'gone', hitRecently ? 1 : 0.5);
      this.endDuel();
      return;
    }
    // Along the rival's way: a player who turns round falls behind.
    const tx = Math.sin(agent.yaw);
    const tz = Math.cos(agent.yaw);
    const gap = (agent.x - s.x) * tx + (agent.z - s.z) * tz;
    const hits = this.duelHits.player || this.duelHits.rival ? { ...this.duelHits } : undefined;
    this.duelHits.player = 0;
    this.duelHits.rival = 0;
    for (const e of duel.update(dt, { gap, hits })) {
      if (e.type === 'count') audio.beep('count');
      else if (e.type === 'go') audio.beep('go');
      else if (e.type === 'end') this.endDuel();
    }
  }

  /** What the duel panel should show this frame, or null when no duel is running. */
  duelPanel() {
    if (this.duelEndTimer > 0) return { rival: '', player: 0, rivalGauge: 0, count: 0, end: this.duelEnd };
    const duel = this.duel;
    if (!duel) return null;
    const count = duel.state === 'countdown' ? Math.max(1, Math.ceil(COUNTDOWN - duel.time)) : 0;
    return { rival: duel.rival.name, player: duel.gauge.player, rivalGauge: duel.gauge.rival, count, end: '' };
  }

  // ── Kuro Pass time attack (A11 part 3) ───────────────────────────────────────

  /** The stage road, read from the world every time rather than cached. */
  rallyRoad() {
    return this.world.ground.roads.byId.get(RALLY.road) || null;
  }

  /** The pace notes for the stage, built once per run. */
  rallyNotes(road) {
    if (this.rallyNoteCache && this.rallyNoteRoad === road) return this.rallyNoteCache;
    this.rallyNoteRoad = road;
    this.rallyNoteCache = paceNotes(road.path, (s) => road.heightAt(s));
    return this.rallyNoteCache;
  }

  /** True when the car is stopped on the stage road near the start line. */
  atRallyStart() {
    const road = this.rallyRoad();
    if (!road) return false;
    const s = this.car.state;
    if (s.speed > 1) return false;
    const p = road.path.nearest(s.x, s.z);
    return Math.abs(p.d) < road.hw + 4 && Math.abs(p.s - RALLY.startS) < RALLY_NEAR;
  }

  /** Puts the car on the start line facing down the stage. */
  placeOnRally(at = RALLY.startS) {
    const road = this.rallyRoad();
    if (!road) return;
    const p = road.path.sample(at);
    this.car.place(p.x, p.z, Math.atan2(p.tx, p.tz), this.ground);
    this.rig.snap();
  }

  /** Starts a run, telling the traffic sim to keep off the stage. */
  startRally() {
    const road = this.rallyRoad();
    if (!road) return;
    const carId = this.car.spec.id;
    const best = store.get(RALLY_BEST, {})[carId];
    const ghost = store.get(RALLY_GHOST, {})[carId];
    this.rally = new Rally(carId, RALLY, /** @type {any} */ (road), { best: best ? best.time : null, bestSplits: best ? best.splits : null });
    this.rallyBestGhost = ghost || null;
    this.rallyEndTimer = 0;
    this.rallyEnd = '';
    this.placeOnRally();
    this.rallyNotes(road);
    this.traffic.rallyRoad = RALLY.road;
    audio.music?.hold('ridge');
  }

  /** Ends the run, saves a new best and its ghost, and gives the stage back. */
  endRally() {
    const rally = this.rally;
    if (!rally) return;
    const out = rally.result();
    if (this.traffic.rallyRoad) this.traffic.rallyRoad = null;
    audio.music?.release();
    this.rally = null;
    if (!out) {
      this.rallyEndTimer = 0;
      this.rallyEnd = 'RUN ABORTED';
      this.rallyEndTimer = 3;
      return;
    }
    const carId = this.car.spec.id;
    if (out.record) {
      const best = store.get(RALLY_BEST, {});
      best[carId] = { time: out.time, splits: out.splits.map((sp) => sp.at) };
      store.set(RALLY_BEST, best);
      const ghosts = store.get(RALLY_GHOST, {});
      ghosts[carId] = rally.ghost;
      store.set(RALLY_GHOST, ghosts);
      this.rallyEnd = `NEW BEST  ${fmtTime(out.time)}  +¥${out.prize.toLocaleString('en-US')}`;
    } else {
      this.rallyEnd = `${fmtTime(out.time)}  ${out.medals[0] ? out.medals[0].toUpperCase() : ''}  +¥${out.prize.toLocaleString('en-US')}`;
    }
    if (out.medals[0]) this.earnBox('weapon');
    this.money += out.prize;
    store.set('money', this.money);
    this.rallyEndTimer = 4;
    this.run.nextDay();
    this.saveRun();
  }

  /** Advances the run one step, plays the beeps and handles the result. */
  stepRally(dt) {
    const rally = this.rally;
    if (!rally) return;
    const road = this.rallyRoad();
    if (!road) {
      this.endRally();
      return;
    }
    const s = this.car.state;
    const p = road.path.nearest(s.x, s.z);
    // Off the stage means off course, which is what d being huge tells the rally.
    const onRoad = Math.abs(p.d) < road.hw + 6;
    for (const e of rally.update(dt, /** @type {any} */ ({
      s: onRoad ? p.s : rally.lastS,
      d: onRoad ? p.d : 999,
      pose: { x: s.x, z: s.z, yaw: s.yaw },
    }))) {
      if (e.type === 'count') audio.beep('count');
      else if (e.type === 'go') audio.beep('go');
      else if (e.type === 'end' || e.type === 'abort') this.endRally();
    }
    if (onRoad) rally.lastS = p.s;
  }

  /**
   * What the rally panel should show this frame, or null when no run is going.
   * @returns {{ time: string, split: { delta: number, ahead: boolean } | null,
   *   notes: { text: string }[], count: number, end: string, off: number } | null}
   */
  rallyPanel() {
    if (this.rallyEndTimer > 0) return { time: '', split: null, notes: [], count: 0, end: this.rallyEnd, off: 0 };
    const rally = this.rally;
    if (!rally) return null;
    const road = this.rallyRoad();
    const notes = road ? this.rallyNotes(road) : [];
    const s = road ? road.path.nearest(this.car.state.x, this.car.state.z).s : 0;
    const ahead = notes.filter((n) => n.s > s - 20).slice(0, 2);
    const last = rally.splits[rally.splits.length - 1];
    const count = rally.state === 'countdown' ? Math.max(1, Math.ceil(RALLY_COUNTDOWN - rally.elapsed)) : 0;
    return {
      time: fmtTime(rally.lapTime + rally.penalty),
      split: last && last.against !== null ? { delta: last.at - last.against, ahead: last.ahead } : null,
      notes: ahead.map((n) => ({ text: `${n.dir === 'left' ? 'L' : 'R'} ${n.grade}${n.mods.length ? ' ' + n.mods.join(' ').toUpperCase() : ''}` })),
      count,
      end: '',
      off: rally.offCountdown > 0 ? Math.ceil(rally.offCountdown) : 0,
    };
  }

  /** Tow to the nearest station's pump for a fee. A blown engine is rebuilt on the way, as far as the money goes. */
  tow() {
    this.loseJob('TOWED AWAY');
    const s = this.car.state;
    if (!this.world.scatter.stations.length) return;
    let best = this.world.scatter.stations[0];
    let bd = Infinity;
    for (const st of this.world.scatter.stations) {
      const d = Math.hypot(st.pad.cx - s.x, st.pad.cz - s.z);
      if (d < bd) {
        bd = d;
        best = st;
      }
    }
    const paid = Math.min(this.money, ECONOMY.towCost + mendCost(s));
    this.money -= paid;
    this.mend(s);
    // Who has no money left still gets away from the pump.
    s.fuel = Math.max(s.fuel, TOW_FUEL);
    this.resetUndercover();
    this.resetRaces();
    this.resetChases();
    store.set('money', this.money);
    this.toPump(best);
    this.toast(`TOWED TO ${best.pad.name}${paid ? `   ¥${paid.toLocaleString('en-US')}` : ''}`, 3);
  }

  /** The name of the first key of an action, as it is bound now. @param {string} action */
  keyOf(action) {
    const list = this.input.bindings[action] || KEYS[/** @type {keyof typeof KEYS} */ (action)];
    return keyLabel(list[0] || list[1] || '');
  }

  /** The pump the car is parked at, if it is close and stopped. */
  nearPump() {
    const s = this.car.state;
    for (const st of this.world.scatter.stations) {
      if (Math.hypot(st.pad.cx - s.x, st.pad.cz - s.z) > st.pad.hw + st.pad.hd) continue;
      for (const p of st.pumps) if (Math.hypot(p.x - s.x, p.z - s.z) < PUMP_REACH) return p;
    }
    return null;
  }

  /** Racers who come for the wanted value: who comes, who was wrecked and pays, who gives up. @param {number} dt @param {any} s */
  stepHunters(dt, s) {
    const { hunters, traffic } = this;
    const { wrecked, gone } = hunters.step(dt, s, traffic.agents, traffic.time);
    for (const a of wrecked) {
      const yen = bountyShare(this.bank.carried);
      if (!yen) continue;
      this.bank.pay(yen);
      store.set('atRisk', this.bank.save());
      const coins = Math.max(1, Math.round((yen / 1000) * this.run.payout()));
      for (let i = 0; i < coins; i++) this.cash.drop(a.x, a.y + 1.2, a.z, a.vx * 0.8, a.vz * 0.8, 1000);
      this.banner('HUNTER DOWN', { sub: `${a.kind.name}   ¥${(coins * 1000).toLocaleString('en-US')} ON THE ROAD`, tone: 'good', seconds: 3 });
    }
    for (const a of gone) traffic.callOff(a);
    // Whoever hunts is hostile, all the time.
    for (const h of hunters.list) {
      const a = h.agent;
      a.hostile = Math.max(a.hostile ?? 0, 2);
    }
    const busy = !!this.rally || !!this.duel || !!this.races.joined || !!s.totaled || !!this.bay || !!this.reel.on || !!this.jobs.job;
    if (!hunters.due(dt, this.bank.carried, busy)) return;
    const a = traffic.spawnHunter(s, 200, 420);
    if (!a) {
      hunters.missed();
      return;
    }
    hunters.add(a);
  }

  /** There is nothing left to hunt for: whoever did drives on as an ordinary racer. */
  dropHunters() {
    for (const { agent } of this.hunters.list) this.traffic.callOff(agent);
    this.hunters.reset();
  }

  /** The player's car is a wreck: a hunter who did it, or stands by, takes the whole wanted value. @param {any} s */
  claimWanted(s) {
    const by = this.hunters.claimant(s, this.traffic.time);
    if (!by || !this.bank.carried) return '';
    const yen = this.bank.take();
    store.set('atRisk', this.bank.save());
    this.dropHunters();
    return `${by.kind.name} CLAIMS ¥${yen.toLocaleString('en-US')}`;
  }

  /** At a hideout with no pursuit on, by its key: the player lies low and nobody wants them any more. Everything else stays, weapons, items and heat (Jc, 0.65.0). */
  bankBounty() {
    if (!this.canBank()) return;
    const yen = this.bank.take();
    store.set('atRisk', this.bank.save());
    this.dropHunters();
    this.banner('LYING LOW', { sub: `¥${yen.toLocaleString('en-US')} WANTED VALUE FORGOTTEN`, tone: 'good', seconds: 3 });
    this.saveRun();
  }

  /** Whether the player stands in a hideout with nothing going on, to save and quit. */
  canRest() {
    return !this.police.active && !this.jobs.job && !this.duel && !this.rally && !this.races.joined && !!this.lotUnder('hideout');
  }

  /** Whether the player stands in a garage lane, a pit, or a hideout with no pursuit on. */
  canLoadout() {
    const s = this.car?.state;
    if (!s || s.totaled || s.speed >= 1 || this.police.active) return false;
    if (this.duel || this.rally || this.races.joined || this.reel.on || this.run.prize || this.reveal.slowing) return false;
    if (this.bay && (this.bay.kind === 'garage' || this.bay.kind === 'hideout')) return true;
    return !!this.lotUnder('hideout');
  }

  /** The hideout lot when standing in one (for the daily shop), or null in a garage or pit. */
  loadoutLot() {
    if (this.bay?.kind === 'hideout') return this.bay.lot;
    return this.lotUnder('hideout')?.lot ?? null;
  }

  /** The hideouts let nobody in while the police are on the player (Jc): only once they search, or with no pursuit. */
  doorsShut() {
    return this.police.active && this.police.pursuit?.pstate !== 'cooldown';
  }

  /** The door is open as long as they only search: whoever makes it to a hideout is out of the pursuit. */
  slipIn() {
    const { pursuit } = this.police;
    if (this.police.active && pursuit?.pstate === 'cooldown' && this.lotUnder('hideout')) pursuit.cooldown = 1;
  }

  /** Whether the player stands where they can lie low, with a price on their head. */
  canBank() {
    return !this.police.active && this.bank.carried > 0 && !!this.lotUnder('hideout');
  }

  saveRun() {
    store.set('run', this.run.save());
    if (this.police) this.saveHeat();
    this.arsenal?.equip(this.run.slots);
  }

  /** The heat outlives the page, as the run does. */
  saveHeat() {
    this.heatSaved = Math.round(this.police.heat.value * 4) / 4;
    store.set('heat', this.heatSaved);
  }

  /** A box the player has earned is opened next. @param {string} kind of `BOXES` */
  earnBox(kind) {
    this.run.add(kind);
    audio.draft('open');
    this.saveRun();
  }

  /** What a run has found, in words, '' for nothing. */
  owned() {
    const { count } = this.run;
    const armed = this.run.slots.filter(Boolean).length;
    return [count && `${count} ${count === 1 ? 'ITEM' : 'ITEMS'}`, armed && `${armed} ${armed === 1 ? 'WEAPON' : 'WEAPONS'}`].filter(Boolean).join(' AND ');
  }

  /** The run is over: what was found in it is gone. */
  endRun() {
    const lost = this.owned();
    if (lost) this.toast(`RUN OVER   ${lost} LOST`, 4);
    this.run.reset();
    this.newRun();
  }

  /** Everything that starts over with a run: the case being opened, the boxes on the road, the cases on the map. */
  newRun() {
    this.caseView?.hide();
    this.reveal.reset();
    Object.assign(this.reel, { on: false, rest: LOOT.rest });
    this.laid = false;
    this.saveRun();
  }

  /** The boxes on the road and who drives through them. @param {number} dt @param {any} s */
  stepBoxes(dt, s) {
    if (!this.laid) {
      this.laid = true;
      this.boxes.reset(s, !this.owned() && !this.run.waiting);
    }
    this.airRest -= dt;
    if (s.air) this.airTime += dt;
    else {
      if (this.airTime >= LOOT.air && this.airRest <= 0 && !s.totaled && Math.abs(s.roll ?? 0) < 1) {
        this.airRest = LOOT.airGap;
        this.dropAhead('parts', 2.5);
      }
      this.airTime = 0;
    }
    const heat = this.police.active && !this.rally ? this.police.level : 0;
    const taken = this.boxes.step(dt, s, { groundAt: this.traffic.groundAt, hitWorld: this.traffic.hitWorld, reach: this.run.mods.reach, heat, ahead: () => this.roadAhead(s, Math.max(120, s.speed * 4)) });
    if (!s.totaled) {
      for (const b of taken) {
        this.earnBox(b.kind);
        this.boxView.take(b.kind);
        this.flash(0.18);
      }
    }
    const unarmed = this.run.slots.every((sl) => !sl) && !this.run.waiting;
    const busy = this.races.joined || !!this.duel || !!this.rally || !!this.jobs.job;
    const ready = unarmed && !busy && !s.totaled && s.speed > FIRST_WEAPON.speed && !!this.world.ground.at(s.x, s.z, s.y).road;
    if (this.boxes.leadDue(dt, ready, this.run.dropped) && this.dropAhead('weapon', FIRST_WEAPON.ahead)) {
      this.boxes.lead = 0;
      this.run.dropped++;
      this.saveRun();
    }
    this.boxView.update(this.boxes, s, dt);
  }

  /** A box on the player's own road, so many seconds on. @param {string} kind @param {number} seconds */
  dropAhead(kind, seconds) {
    const s = this.car.state;
    const at = this.roadAhead(s, Math.max(60, s.speed * seconds));
    return at ? this.boxes.put(kind, { ...at, y: at.y + 0.55 }) : null;
  }

  /** The middle of the player's lane some meters on, null off the road or at its end. @param {any} s @param {number} meters */
  roadAhead(s, meters) {
    const on = this.trafficNet.locate(s.x, s.z, s.yaw, s.y + 1, 6);
    const at = on && walkForward(on.lane, on.s, meters, (l) => straightNext(l, this.trafficNet));
    return at ? this.trafficNet.sample(at.lane, at.s, { x: 0, z: 0, tx: 0, tz: 1, y: 0 }) : null;
  }

  /** Opens the next queued box, staying slowed when chained directly after a prior reveal. @param {boolean} chained */
  openNextCase(chained) {
    const { run, reel, reveal } = this;
    const prize = run.open(this.police.level);
    this.saveRun();
    if (!prize) {
      reveal.reset();
      this.caseView?.setSlow?.(false);
      return 1;
    }
    Object.assign(reel, { on: true, t: 0, rung: -1, locked: false, card: -1, landed: false });
    reveal.startSpin(chained);
    audio.draft('open');
    this.caseView?.show(prize, { take: this.keyOf('bonus'), leave: this.keyOf('reject'), more: run.queue.length });
    this.caseView?.setSlow?.(chained);
    return reveal.scale;
  }

  /**
   * Steps the active box reel and center reveal using real-time `dt`; returns the world speed scale.
   * @param {number} dt
   */
  stepCase(dt) {
    const { run, reel, input, reveal } = this;
    if (!reel.on) {
      if (reveal.phase === 'between') {
        if (!run.waiting || this.car.state.totaled) {
          reveal.reset();
          this.caseView?.setSlow?.(false);
          return 1;
        }
        const st = reveal.step(dt);
        if (!st.openNext) return st.scale;
        return this.openNextCase(true);
      }
      const st = reveal.step(dt);
      if (!reveal.slowing) this.caseView?.setSlow?.(false);
      reel.rest -= dt;
      if (reel.rest > 0 || !run.waiting || this.car.state.totaled) return st.scale;
      return this.openNextCase(reveal.slowing);
    }
    const { prize } = run;
    if (!prize) {
      reveal.reset();
      this.caseView?.setSlow?.(false);
      reel.on = false;
      return 1;
    }
    reel.t += dt;
    if (!reel.landed) {
      this.caseView?.move(reel.t);
      const rung = Math.floor(climbAt(prize, reel.t));
      if (rung > reel.rung) audio.draft('rung', undefined, rung);
      reel.rung = rung;
      if (!reel.locked && reel.t >= locksAt(prize)) {
        reel.locked = true;
        audio.draft('lock', undefined, prize.rarity);
      }
      const card = Math.floor(reelAt(prize, reel.t));
      if (card !== reel.card && reel.card >= 0) audio.draft('tick', undefined, prize.rarity);
      reel.card = card;
      if (reel.t < landsAt(prize)) return reveal.step(dt, prize).scale;
      reel.landed = true;
      reveal.land();
      this.caseView?.land();
      this.caseView?.revealTick?.(reveal.left, reveal.progress);
      audio.draft(/** @type {any} */ (RARITIES[prize.rarity].id));
      return reveal.scale;
    }
    const st = reveal.step(dt, prize);
    this.caseView?.revealTick?.(reveal.left, reveal.progress);
    const pressed = input.pressed('bonus') ? 'take' : input.pressed('reject') ? 'leave' : null;
    const action = pressed ?? st.action;
    if (!action) return st.scale;
    if (action === 'take') run.take();
    else run.reject();
    audio.draft(action);
    const hasMore = run.queue.length > 0;
    this.caseView?.hide(action === 'take' ? 'taken' : 'left', hasMore);
    reveal.answer(hasMore);
    Object.assign(reel, { on: false, rest: hasMore ? REVEAL.rest : LOOT.rest });
    this.saveRun();
    return reveal.scale;
  }

  /** The player's car over a spike strip: its tires go, or TIRE CREW turns the spikes away. @param {any} strip @returns {boolean} whether they went */
  overSpikes(strip) {
    if (this.run.mods.deflect) {
      this.proc('tireCrew');
      audio.item('deflector');
      return false;
    }
    spikeTires(this.car.state, this.car.spec, strip);
    this.bump(6);
    return true;
  }

  /** Marks that a powerup just worked so the HUD strip can flash its sprite. @param {string} id */
  proc(id) {
    this.procs[id] = this.time;
  }

  /** Consumes the shield flag set by `crash` or `blow` and throws a free shockwave from power 6 on. @param {any} s @param {any[]} [fx] what the weapons did in this step: a mine is where it went off */
  checkShield(s, fx = []) {
    if (!/** @type {any} */ (s).shielded) return;
    /** @type {any} */ (s).shielded = false;
    const { width, length } = this.car.spec;
    const mine = s.shieldAt ? null : fx.find((e) => e.kind === 'mine' && Math.hypot(e.x - s.x, e.z - s.z) < 8);
    const [sin, cos] = [Math.sin(s.yaw), Math.cos(s.yaw)];
    if (mine) this.forceField.shatter((mine.x - s.x) * cos - (mine.z - s.z) * sin, 0.1, (mine.x - s.x) * sin + (mine.z - s.z) * cos, s.speed);
    else this.forceField.shatter(((s.shieldAt?.[0] ?? 0) * width) / 2, 0.7, ((s.shieldAt?.[1] ?? 1) * length) / 2, s.speed);
    if (this.run.mods.shieldWave) this.arsenal.wake(false);
    this.proc('shield');
    audio.item('shield');
    this.flash(0.25);
  }

  /** A police car the player took down: what WRECK SCAVENGER finds in it. @param {any} s */
  tookDown(s) {
    const { heal, mend } = this.run.mods;
    if (heal && !s.totaled) {
      s.hull = Math.min(1, s.hull + heal);
      s.n2o = Math.min(1, s.n2o + heal);
      let left = mend;
      let mended = 0;
      for (const want of ['flat', 'gone']) {
        for (let i = 0; i < 4 && left > 0; i++) {
          if (s.tires[i] !== want) continue;
          s.tires[i] = 'ok';
          s.tireRun[i] = 0;
          if (s.tireMend) s.tireMend[i] = 0;
          left--;
          mended++;
        }
      }
      if (mended > 0) audio.item('tireCrew');
      if (this.police.pursuit) this.police.pursuit.bust = Math.max(0, this.police.pursuit.bust - mend * 0.25);
      this.proc('scavenger');
    }
  }

  /** PHOENIX CHASSIS, once a run: out of its own fireball or a bust that is all but done, with a free shockwave to make room. @param {any} s */
  riseAgain(s) {
    this.run.rose = true;
    rise(s, Math.max(s.hull, this.run.mods.phoenixHull));
    if (this.police.pursuit) this.police.pursuit.bust = 0;
    this.arsenal.wake();
    s.stallTime = 0;
    s.ignition = true;
    this.lastHull = s.hull;
    this.damageFx.burst(s.x, s.y + 0.6, s.z, 'car', 1.15, { yaw: s.yaw, vx: s.vx, vz: s.vz });
    this.flash(0.6);
    this.bump(14);
    this.proc('phoenix');
    audio.item('phoenix');
    this.banner('PHOENIX', { sub: 'NOT TODAY', tone: 'good', seconds: 3 });
    this.saveRun();
  }

  /** The run for the pause screen. */
  runHtml() {
    return runHtml(this.run, this.police.level);
  }

  /** The landmark lot of a kind the car is on. @param {'hideout'} kind */
  lotUnder(kind) {
    const s = this.car.state;
    for (const p of this.world.ground.lots) {
      if (p.lot?.kind !== kind) continue;
      const dx = s.x - p.cx;
      const dz = s.z - p.cz;
      const u = Math.abs(dx * p.ux + dz * p.uz);
      const v = Math.abs(dx * p.vx + dz * p.vz);
      if (u <= p.hw + 2 && v <= p.hd + 2) return p;
    }
    return null;
  }

  /** @param {number} x @param {number} y @param {number} z */
  areaName(x, y, z) {
    const g = this.world.ground.at(x, z, y);
    if (g.pad) return g.pad.name;
    const named = g.road && g.road.def.cls !== 'street';
    if (named) return g.road.name;
    const zone = zoneAt(x, z);
    if (zone) return zone.name;
    if (g.road) return g.road.name;
    return y > 150
      ? (AREA_JP['KURO MOUNTAINS'] ? 'KURO MOUNTAINS' : (ZONES.find((z) => z.kind === 'mountain')?.name || 'MOUNTAINS'))
      : (AREA_JP['KUROGANE OUTSKIRTS'] ? 'KUROGANE OUTSKIRTS' : (AREA_JP['KUROSHIO COAST'] ? 'KUROSHIO COAST' : 'OUTSKIRTS'));
  }

  /** Whether the camera is anywhere but with the driver. */
  get cut() {
    return this.shot.cut || this.crashCam.on || this.airCam.cut;
  }

  /** The camera of whichever shot is on. */
  placeCut() {
    if (this.shot.cut) this.placeShot();
    else if (this.crashCam.on || this.airCam.cut) this.placeOwn();
  }

  endShot() {
    if (this.crashCam.on) this.endCrash();
    this.airCam.t = this.airCam.over = -1;
    this.shot.end();
    this.shotHold = null;
    this.hud.shot(false);
  }

  /** Looks for the car just wrecked and a place to watch it from. */
  startShot() {
    const s = this.car.state;
    if (!fxOn('takedown') || s.totaled || s.air || this.rally || this.duel || this.coasting || this.reveal.slowing) return;
    const far = (/** @type {any} */ a) => Math.hypot(a.x - s.x, a.z - s.z);
    const wreck = this.traffic.agents.filter((a) => a.destroyed && a.mode === 'wreck' && a.wreckAge < 0.8 && far(a) < SHOT.range).sort((a, b) => far(a) - far(b))[0];
    if (!wreck) return;
    this.shot.start(wreck, this.time, (p) => {
      const y = this.world.ground.at(p.x, p.z, wreck.y + 2).h + 1.25;
      if (Math.abs(y - 1.25 - wreck.y) > 2.2 || Math.hypot(p.x - s.x, p.z - s.z) < 3.5) return null;
      for (let u = 0; u <= 1; u += 0.125) {
        if (this.colliders.solidAt(p.x + (wreck.x - p.x) * u, p.z + (wreck.z - p.z) * u, y - 0.3 * u)) return null;
      }
      return y;
    });
  }

  /**
   * A frame of the takedown shot: the world slow, the car on its road by itself, the lens on the wreck; then the last half second back at the wheel.
   * @param {number} dt @returns {'pause' | null}
   */
  stepTakedown(dt) {
    const { shot, input } = this;
    if (['brake', 'handbrake', 'camera', 'pause', 'confirm', 'reset'].some((a) => input.pressed(a))) shot.skip();
    const scale = shot.step(dt);
    this.hud.shot(shot.cut);
    this.inShot = true;
    try {
      if (!shot.cut) {
        const ev = this.update(dt * scale);
        return ev === 'pause' ? 'pause' : null;
      }
      this.coasting = this.shotHold;
      this.coast(dt * scale);
      this.shotHold = this.coasting;
      this.coasting = null;
    } finally {
      this.inShot = false;
    }
    this.placeShot();
    return null;
  }

  /** A blow this hard throws the car, and its driver watches for five seconds (Jc, after Rivals). @param {any} s @param {boolean} weapon @param {number} hullLost */
  checkCrash(s, weapon, hullLost) {
    const { hit, side } = this.blowNow;
    if (!(weapon ? hit > CRASH.weapon || hullLost > CRASH.hull : hit > CRASH.hit)) return;
    if (!fxOn('crash') || s.totaled || s.blown || this.inShot || this.coasting || this.rally || this.reveal.slowing || (/** @type {any} */ (s).grace ?? 0) > 0) return;
    const rolls = hit > CRASH.over || Math.abs(side) > CRASH.tip;
    if (!this.crashCam.start(this.time, s.yaw, side, rolls)) return;
    this.shot.end();
    this.airCam.t = this.airCam.over = -1;
    s.hull = Math.max(Math.min(s.hull, CRASH.left), s.hull - CRASH.cost);
    const body = { hop: null, kind: { mass: this.car.spec.mass, height: 1.3 }, mode: rolls ? 'wreck' : 'drive', id: Math.round(this.time * 10) };
    launch(/** @type {any} */ (body), clamp(hit + 9, 17, 26), this.car.spec.mass, Math.abs(side) > 1.5 ? side : (side < 0 ? -4 : 4), 0);
    s.hop = body.hop;
    this.damageFx.glass(s.x, s.y + 1, s.z, s.vx * 0.4, s.vz * 0.4, 24, s.y);
    this.flash(0.35);
  }

  /** One frame of a crash: the car goes where it is thrown, nobody steers, nothing more hurts it. @param {number} dt @returns {'pause' | null} */
  stepCrash(dt) {
    if (this.input.pressed('pause')) return 'pause';
    const s = /** @type {any} */ (this.car.state);
    const cam = this.crashCam;
    const scale = cam.step(dt);
    if (s.hop?.done) cam.lain += dt;
    if (!scale || cam.lain > CRASH.lies || (cam.t > CRASH.least && !s.totaled && this.onWheels(s))) {
      this.endCrash();
      return null;
    }
    this.hud.shot(true);
    this.inShot = true;
    const { input } = this;
    const loose = { throttle: 0, brake: s.speed > 6 ? 0.15 : 0, steer: 0, handbrake: 0, shiftUp: false, shiftDown: false, manual: false, nitrous: false };
    this.input = /** @type {any} */ ({ pressed: () => false, held: () => false, drive: () => loose, rumble: (/** @type {any} */ v) => input.rumble(v), bindings: input.bindings });
    s.grace = Math.max(s.grace ?? 0, 0.5);
    if (this.police.pursuit) this.police.pursuit.bust = 0;
    const { car } = this;
    try {
      this.update(dt * scale);
    } finally {
      this.input = input;
      this.inShot = false;
    }
    if (this.car === car && !s.totaled) this.placeOwn();
    else {
      this.crashCam.t = -1;
      this.hud.shot(false);
    }
    return null;
  }

  /** Whether a thrown car is down again, on its wheels but for a last sway. @param {any} s */
  onWheels({ hop }) {
    return !hop || (hop.h < 0.04 && Math.cos(hop.roll) > 0.97 && Math.abs(hop.vr) < 1);
  }

  /** Whether the car can be driven on from where the crash has left it: on its wheels or about to fall on them, on dry ground, near a road or on a lot, in nothing. @param {any} s */
  drivable(s) {
    if (s.hop && (s.hop.done || Math.cos(s.hop.roll) < 0.8)) return false;
    const { ground } = this.world;
    if (ground.hf.at(s.x, s.z) < ground.waterLevelAt(s.x, s.z) && s.y < ground.waterLevelAt(s.x, s.z) + 0.3) return false;
    if (this.colliders.solidAt(s.x, s.z, s.y + 0.6)) return false;
    const at = ground.at(s.x, s.z, s.y);
    return !!at.road || !!at.pad || ground.roads.query(s.x, s.z, this.hit, 9, -Infinity, s.y + 1);
  }

  /** The driver has the car back: as it is if it stands on its wheels, else on its road again, dented and rolling. */
  endCrash() {
    const s = /** @type {any} */ (this.car.state);
    this.crashCam.t = -1;
    this.hud.shot(false);
    if (s.totaled) return;
    s.grace = CRASH.grace;
    if (this.drivable(s)) return;
    s.hop = null;
    this.resetToRoad();
    s.vx = Math.sin(s.yaw) * CRASH.roll;
    s.vz = Math.cos(s.yaw) * CRASH.roll;
    s.speed = CRASH.roll;
  }

  /** A jump high enough is watched from beside its landing. @param {any} s */
  checkAir(s) {
    if (!s.air || s.airTime < AIR.after || s.vy < -3 || this.airCam.on || this.cut || !fxOn('air') || s.totaled || this.coasting || this.rally || this.reveal.slowing) return;
    const heightAt = (/** @type {number} */ x, /** @type {number} */ z, /** @type {number} */ y) => this.world.ground.at(x, z, y).h;
    const left = flightLeft(s, heightAt);
    if (left < AIR.least || s.y + Math.max(0, s.vy) ** 2 / 19.6 - heightAt(s.x + s.vx * left * 0.5, s.z + s.vz * left * 0.5, s.y) < AIR.high) return;
    this.airCam.start(s, this.time, left, (p) => {
      const y = heightAt(p.x, p.z, s.y + 1) + 1.1;
      for (let u = 0; u <= 1; u += 0.1) if (this.colliders.solidAt(p.x + (s.x - p.x) * u, p.z + (s.z - p.z) * u, y + (s.y + 0.6 - y) * u)) return null;
      return y;
    });
  }

  /** A frame of the jump: slow, and the driver still at the wheel. @param {number} dt */
  stepAir(dt) {
    const scale = this.airCam.step(dt, this.car.state.air);
    this.hud.shot(this.airCam.cut);
    this.inShot = true;
    try {
      const ev = this.update(dt * scale);
      if (ev) {
        this.airCam.t = this.airCam.over = -1;
        this.hud.shot(false);
      } else if (this.airCam.cut) this.placeOwn();
      return ev;
    } finally {
      this.inShot = false;
    }
  }

  /** The lens on the player's own car: round it in a crash, beside its landing in a jump. */
  placeOwn() {
    const cam = this.stage.camera;
    const { crashCam, airCam } = this;
    const p = this.car.lerped;
    const up = this.car.state.hop?.h ?? 0;
    let fov = 40;
    if (crashCam.on) {
      const lens = crashCam.lens;
      const [dx, dz] = [Math.sin(crashCam.angle), Math.cos(crashCam.angle)];
      // Never in a wall: nearer, then higher.
      let { far } = lens;
      while (far > 2.6 && this.colliders.solidAt(p.x + dx * far, p.z + dz * far, p.y + 1)) far -= 0.6;
      const [x, z] = [p.x + dx * far, p.z + dz * far];
      cam.position.set(x, Math.max(p.y + lens.up + (lens.far - far) * 0.5, this.world.ground.at(x, z, p.y + 2).h + 0.5), z);
      fov = lens.fov;
    } else {
      const eye = /** @type {{ x: number, y: number, z: number }} */ (airCam.eye);
      cam.position.set(eye.x, eye.y, eye.z);
      fov = clamp(62 - Math.hypot(eye.x - p.x, eye.z - p.z) * 0.9, 24, 58);
    }
    cam.up.set(0, 1, 0);
    cam.lookAt(p.x, p.y + 0.6 + up * 0.8, p.z);
    cam.fov = fov;
    cam.near = 0.25;
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
  }

  /** The camera of the slow shot, beside the wreck. */
  placeShot() {
    const { shot } = this;
    const cam = this.stage.camera;
    const w = /** @type {import('./render/takedown.js').Wreck} */ (shot.wreck);
    cam.position.set(shot.eye.x, shot.eye.y, shot.eye.z);
    cam.up.set(0, 1, 0);
    cam.lookAt(w.x, w.y + 0.7, w.z);
    cam.fov = shot.fov;
    cam.near = 0.25;
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
  }

  /**
   * How far left of the road's middle a lane through the toll gates runs, near one: between the lanes stand the booths. Null anywhere else.
   * @param {any} spot @param {any} s
   */
  tollLane(spot, s) {
    if (!this.world.scatter.highway.plazas.some((/** @type {any} */ pl) => Math.hypot(pl.x - s.x, pl.z - s.z) < 260)) return null;
    const at = this.trafficNet.locate(s.x, s.z, s.yaw, s.y + 1);
    if (!at) return null;
    const p = this.trafficNet.sample(at.lane, Math.min(at.lane.length, at.s + 20), { x: 0, z: 0, tx: 0, tz: 1, y: 0 });
    const { path } = spot.road;
    const q = path.sample(path.nearest(p.x, p.z).s);
    return ((p.x - q.x) * q.tz - (p.z - q.z) * q.tx) * (q.tx * Math.sin(s.yaw) + q.tz * Math.cos(s.yaw) >= 0 ? 1 : -1);
  }

  /**
   * One step of the drive with nobody at the wheel, for the map: no key counts and the car holds its road (`holdRoad`) at the speed it had
   * when the coasting began.
   * @param {number} dt
   */
  coast(dt) {
    if (!this.inShot) this.endShot();
    const { input } = this;
    const s = this.car.state;
    if (this.coasting === null) this.coasting = { speed: s.speed, left: null, road: null };
    const spot = /** @type {any} */ ({ road: null, s: 0, d: 0, h: 0, edge: 0 });
    // In a crossing the road under the car is the other one: it keeps to its own until that ends.
    const own = this.coasting.road;
    if (own) Object.assign(spot, own.path.nearest(s.x, s.z, { s: 0, d: 0, x: 0, z: 0, i: 0 }), { road: own });
    const stays = own && Math.abs(spot.d) <= own.hwAt(spot.s) && (own.path.closed || (spot.s > 1 && spot.s < own.path.length - 1));
    const on = stays || this.world.ground.roads.query(s.x, s.z, spot, 0, -Infinity, s.y + 1);
    this.coasting.road = on ? spot.road : null;
    if (on) this.coasting.left = this.tollLane(spot, s) ?? this.coasting.left;
    const hold = holdRoad(s, this.car.spec, on ? /** @type {any} */ (spot) : null, this.coasting, this.traffic.agents);
    this.input = /** @type {any} */ ({ pressed: () => false, held: () => false, drive: () => hold, rumble: () => {}, bindings: input.bindings });
    try {
      this.update(dt);
    } finally {
      this.input = input;
    }
  }

  /**
   * @param {number} dt
   * @returns {'pause' | 'loadout' | null}
   */
  update(dt) {
    if (this.crashCam.on && !this.inShot) return this.stepCrash(dt);
    if (this.shot.on && !this.inShot) return this.stepTakedown(dt);
    if (this.airCam.on && !this.inShot) return this.stepAir(dt);
    if (this.coasting === null && !this.inShot) {
      const scale = this.stepCase(dt);
      if (scale < 1) dt *= scale;
    }
    const input = this.input;
    const car = this.car;
    const s = car.state;
    const spec = car.spec;
    if (input.pressed('pause')) return 'pause';
    if (input.pressed('camera')) {
      this.rig.cycle();
      store.set('cameraView', this.rig.view);
    }

    let drive = input.drive(dt);
    this.stepHiding(s);
    if (this.canLoadout() && input.pressed('loadout')) return 'loadout';
    this.stepGarage(s);
    this.stepKey(s, drive);
    let prompt = '';
    let refueling = false;
    const pump = s.speed < 0.6 ? this.nearPump() : null;
    if (s.speed < 3) this.slipIn();
    const banking = s.speed < 3 && !s.totaled && this.canBank();
    // A car with an empty tank or a dead engine may be left in a hideout as well.
    const resting = !banking && s.speed < 1 && !s.totaled && this.canRest();
    const hurt = s.blown || s.damage > 0.02 || battered(s);
    const tankFull = s.fuel >= spec.fuel.tank - 0.05;
    if (pump && hurt && !s.totaled && (s.blown || tankFull || s.tires.some((t) => t !== 'ok'))) {
      const cost = mendCost(s);
      if (this.money < cost) {
        prompt = `CAR DAMAGED   REPAIR ¥${cost.toLocaleString('en-US')}   NOT ENOUGH MONEY`;
        this.repairTimer = 0;
      } else if (input.held('interact')) {
        drive = { throttle: 0, brake: 0, steer: 0, handbrake: 0, shiftUp: false, shiftDown: false, manual: drive.manual };
        this.repairTimer += dt;
        prompt = `REPAIRING  ${Math.min(100, Math.round((this.repairTimer / REPAIR_TIME) * 100))} %`;
        if (this.repairTimer >= REPAIR_TIME) {
          this.money -= cost;
          store.set('money', this.money);
          this.mend(s);
          this.repairTimer = 0;
          this.toast(`REPAIRED  ¥${cost.toLocaleString('en-US')}`, 2.5);
        }
      } else {
        this.repairTimer = 0;
        prompt = `HOLD ${this.keyOf('interact')} TO REPAIR  ¥${cost.toLocaleString('en-US')}`;
      }
    } else if (pump && s.fuel < spec.fuel.tank - 0.05) {
      this.repairTimer = 0;
      if (input.held('interact') && this.money >= 1) {
        const liters = Math.min(REFUEL_RATE * dt, spec.fuel.tank - s.fuel, this.money / ECONOMY.fuelPrice);
        s.fuel += liters;
        this.money -= liters * ECONOMY.fuelPrice;
        this.fueled += liters;
        // Zero input, not the brake: holding the brake at rest selects reverse.
        drive = { throttle: 0, brake: 0, steer: 0, handbrake: 0, shiftUp: false, shiftDown: false, manual: drive.manual };
        refueling = true;
        prompt = `REFUELING  ${this.fueled.toFixed(1)} L  ¥${Math.round(this.fueled * ECONOMY.fuelPrice).toLocaleString('en-US')}`;
      } else {
        prompt = this.money >= 1 ? `HOLD ${this.keyOf('interact')} TO REFUEL  ¥${ECONOMY.fuelPrice} / L` : s.fuel <= 0 && !this.police.active ? `NO MONEY FOR FUEL   ${this.keyOf('reset')}  TOW` : 'NO MONEY FOR FUEL';
      }
    } else if (pump && s.n2o < 0.99) {
      const cost = refillCost(s);
      drive = { ...drive, nitrous: false };
      if (this.money < cost) {
        prompt = `NITROUS ¥${cost.toLocaleString('en-US')}   NOT ENOUGH MONEY`;
        this.repairTimer = 0;
      } else if (input.held('interact')) {
        this.repairTimer += dt;
        prompt = `FILLING NITROUS  ${Math.min(100, Math.round((this.repairTimer / N2O_FILL_TIME) * 100))} %`;
        if (this.repairTimer >= N2O_FILL_TIME) {
          this.money -= cost;
          store.set('money', this.money);
          s.n2o = 1;
          this.repairTimer = 0;
          this.toast(`NITROUS FILLED  ¥${cost.toLocaleString('en-US')}`, 2.5);
        }
      } else {
        this.repairTimer = 0;
        prompt = `TANK FULL   HOLD ${this.keyOf('interact')} TO FILL NITROUS  ¥${cost.toLocaleString('en-US')}`;
      }
    } else if (pump && s.fuel >= spec.fuel.tank - 0.05) {
      prompt = 'TANK FULL';
    }
    if (this.fueled > 0 && !input.held('interact')) {
      this.money = Math.round(this.money);
      store.set('money', this.money);
      this.toast(`${this.fueled.toFixed(1)} L FOR ¥${Math.round(this.fueled * ECONOMY.fuelPrice).toLocaleString('en-US')}`, 2.5);
      this.fueled = 0;
    }
    const towOffer = this.police.active ? '' : `   ${this.keyOf('reset')}  TOW  ¥${(ECONOMY.towCost + mendCost(this.own?.state ?? s)).toLocaleString('en-US')}${this.jobs.job ? '   LOSES THE JOB' : ''}`;
    if (s.totaled) prompt = '';
    else if (s.fuel <= 0 && !pump && !banking && !resting) prompt = `OUT OF FUEL${towOffer}`;
    else if (s.blown && !pump && !banking && !resting) prompt = `${s.burn < BURN_OUT ? 'ENGINE ON FIRE   GET TO A GARAGE' : 'ENGINE DEAD'}${towOffer}`;
    else if (!s.ignition && !prompt && !banking && !resting) prompt = `${this.keyOf('engine')}  START THE ENGINE`;
    this.idle = s.speed < 1 ? this.idle + dt : 0;
    // A key still held from taking the job or from the bank does not give the job up: only one pressed while the prompt is there.
    const gave = this.giveUp;
    this.giveUp = input.held('interact') ? -Infinity : 0;
    const offer = s.totaled || this.duel || this.rally || this.races.joined ? null : this.jobs.offerAt(s);
    if (offer && !prompt) {
      if (this.police.active) prompt = 'LOSE THE POLICE FIRST';
      else {
        prompt = `${this.keyOf('interact')}  TAKE THE JOB`;
        if (input.pressed('interact')) this.jobs.take(offer);
      }
    } else if (banking && !prompt) {
      prompt = `${this.keyOf('interact')}  LIE LOW   WIPES ¥${this.bank.carried.toLocaleString('en-US')} WANTED`;
      if (input.pressed('interact')) this.bankBounty();
    } else if (this.jobs.job && !prompt && this.idle > 1.5 && !s.totaled) {
      const { to } = this.jobs.job;
      const there = Math.hypot(to.x - s.x, to.z - s.z) < JOB.ring;
      prompt = there ? 'LOSE THE POLICE FIRST' : `HOLD ${this.keyOf('interact')} TO GIVE THE JOB UP`;
      this.giveUp = !there && input.held('interact') ? gave + dt : 0;
      if (this.giveUp > 1.2) this.jobs.fail('YOU GAVE IT UP');
    } else if (!prompt && this.idle > 0.4 && resting) {
      prompt = `HOLD ${this.keyOf('interact')} TO SAVE AND QUIT${s.blown || s.fuel <= 0 ? towOffer : s.ignition ? '' : `   ${this.keyOf('engine')}  START THE ENGINE`}`;
      this.giveUp = input.held('interact') ? gave + dt : 0;
      if (this.giveUp > 0.8) {
        this.saveRun();
        this.leaving = true;
      }
    }
    // Most busts are a car pinned against a wall with a charged weapon nobody thought of.
    if (!prompt && this.police.active && (this.police.pursuit?.bust ?? 0) > 0.12 && !s.totaled) {
      const wave = this.arsenal.slots.indexOf('shockwave');
      prompt = wave >= 0 && this.arsenal.bars >= WEAPONS.shockwave.cost
        ? `BOXED IN   ${this.keyOf(`weapon${wave + 1}`)}  SHOCKWAVE`
        : `BOXED IN   ${this.keyOf('brake')}  REVERSE OUT`;
    }
    const canJoin = !s.totaled && !this.duel && !this.rally && !this.jobs.job ? this.races.joinable(s) : null;
    if (canJoin && !this.police.active && canJoin !== this.toldRace && this.time - this.raceBannerAt >= 45) {
      this.toldRace = canJoin;
      this.raceBannerAt = this.time;
      this.banner('STREET RACE', { sub: `${this.keyOf('challenge')} TO JOIN   ${canJoin.count} RACERS`, tone: 'amber' });
    }
    const racers = canJoin ? null : this.meet();
    if (!prompt && !s.totaled) {
      const rival = this.traffic.nearestRival(s, 220, true);
      if (canJoin) prompt = `${this.keyOf('challenge')}  JOIN THE STREET RACE   ${canJoin.count} RACERS`;
      else if (racers) prompt = `${this.keyOf('challenge')}  RACE THE HANBIT CREW   ${racers.length} RACERS`;
      else if (rival && !this.races.joined) {
        const duel = !this.duel && !this.jobs.job && !racesNow(rival.agent) && canChallenge({ distance: rival.distance, ahead: rival.ahead, road: rival.agent.lane.road.id });
        if (duel) prompt = `${this.keyOf('challenge')}  CHALLENGE  ${rival.agent.kind.name}   ${Math.round(rival.distance)} M`;
      }
    }
    // Kuro Pass time attack: stopped on the start line, F begins a run. F is also the
    // refuel key, so it only starts a run when there is nothing else to do.
    if (!prompt && !s.totaled && !this.rally && !this.jobs.job && this.atRallyStart()) {
      // The stage is cleared of traffic for a run, the police with it.
      if (this.police.active) prompt = 'LOSE THE POLICE FIRST';
      else if (input.pressed('interact')) this.startRally();
      else prompt = `${this.keyOf('interact')}  ${RALLY.name}`;
    }
    const grid0 = !prompt && !s.totaled && s.speed < 2 && !this.rally && !this.duel && !this.jobs.job && !this.races.joined ? startAt(this.trafficNet, s) : null;
    if (grid0) {
      if (this.police.active) prompt = 'LOSE THE POLICE FIRST';
      else if (input.pressed('interact')) this.gridAsk = grid0;
      else prompt = `${this.keyOf('interact')}  RACE EVENTS   ${grid0.name}`;
    }
    // A duel with a street racer: the challenge key starts one, the pure Duel runs the
    // gauges and the HUD shows them. The rival agent races at its top speed while duelling.
    if (input.pressed('challenge') && canJoin && this.races.join(s)) {
      this.banner('YOU ARE IN', { sub: `FIRST OF ${(this.races.active?.count ?? 0) + 1} TO THE FINISH`, tone: 'amber' });
      audio.beep('go');
    } else if (input.pressed('challenge') && racers) {
      this.startMeet(racers);
    } else if (input.pressed('challenge') && !s.totaled && !this.duel && !this.races.joined && !this.jobs.job) {
      const near = this.traffic.nearestRival(s, 220, true);
      if (near && !racesNow(near.agent) && canChallenge({ distance: near.distance, ahead: near.ahead, road: near.agent.lane.road.id })) {
        this.startDuel(near.agent);
      } else {
        this.toast('NO RACER AHEAD TO CHALLENGE', 2);
      }
    }
    if (s.totaled && !this.police.active && s.wreckAge > WRECK_WAIT) this.towWreck(s);
    // Off its box nobody starts.
    const boxed = this.races.joined && (this.races.active?.grid?.hold ?? 0) > 0;
    if (input.pressed('reset') && !s.totaled && !boxed) {
      if (s.fuel <= 0 || s.blown) {
        if (this.police.active) this.toast('NO TOW TRUCK COMES WITH THE POLICE ON YOU', 2.5);
        else {
          if (this.rally) {
            this.rally.abort();
            this.endRally();
          }
          this.tow();
        }
      } else if (this.rally) {
        // Back on the stage where the car left it, with the penalty the rules ask for.
        this.rally.penalize();
        this.placeOnRally(this.rally.lastS);
        this.toast('BACK ON THE STAGE  +5.000', 2);
      }
      else this.resetToRoad();
    }
    if (this.car !== car) return null;
    if (s.blowCount !== this.blowsSeen) {
      this.blowsSeen = s.blowCount;
      this.bump(9);
      this.damageFx.burst(s.x + Math.sin(s.yaw) * 1.5, s.y + 0.8, s.z + Math.cos(s.yaw) * 1.5, 'engine', 1, { yaw: s.yaw, vx: s.vx, vz: s.vz });
      audio.blast(2, 0, 'small');
      this.banner('ENGINE ON FIRE', { sub: 'GET TO A GARAGE BEFORE IT DIES', tone: 'bad', seconds: 3 });
    }

    const dry = this.world.ground.roads.hasBores && !!this.world.ground.roads.boreAt(s.x, s.z, s.y);
    s.wet = dry ? 0 : (this.world.wet ?? 0) * this.run.mods.slip;
    if (/** @type {any} */ (s).grace > 0) /** @type {any} */ (s).grace -= dt;
    if (/** @type {any} */ (s).stallTime > 0) {
      const st = /** @type {{ stallTime: number }} */ (/** @type {any} */ (s));
      // More time than was left: it is another hit, with fits of its own.
      if (!this.stall || st.stallTime > this.stall.left) this.stall = { seed: Math.round(this.time * 1000), time: st.stallTime, left: st.stallTime };
      const fit = playerFit(this.stall.seed, this.stall.time - st.stallTime, this.stall.time);
      st.stallTime = this.stall.left = Math.max(0, st.stallTime - dt);
      const now = playerEmp(this.stall.time - st.stallTime, this.stall.time);
      drive = { ...drive, throttle: drive.throttle * now.throttle, steer: drive.steer * now.steer, nitrous: false };
      if (now.cough && !this.stall.cough) {
        this.weaponFx.torn.jolt([0.6, 0.85, 1]);
        audio.cough();
        this.bump(2);
      }
      this.stall.cough = now.cough;
      if (fit?.kind === 'stuck' && s.speed >= 5 && !this.bay && !this.underCover(s)) drive.throttle = Math.max(drive.throttle, 0.8);
      else if (fit?.kind === 'locked') drive.brake = Math.max(drive.brake, 0.45);
      else if (fit?.kind === 'twitch') drive.steer = clamp(drive.steer + fit.steer, -1, 1);
    } else this.stall = null;
    if (s.totaled) drive = { throttle: 0, brake: s.speed > 4 ? 0.25 : 0, steer: 0, handbrake: 0, shiftUp: false, shiftDown: false, manual: false };
    // The clock starts at GO, and so does the car (Jc).
    if (this.rally?.state === 'countdown') drive = { ...drive, throttle: 0, brake: 0, handbrake: 1, shiftUp: false, shiftDown: false, nitrous: false };
    const grid = this.races.joined ? this.races.active?.grid : null;
    if (grid && grid.hold > 0) {
      // Out of gear: the engine revs, the car stands.
      s.gear = 0;
      drive = { ...drive, manual: true, brake: 1, handbrake: 1, shiftUp: false, shiftDown: false, nitrous: false };
    } else if (this.cleanStart > 0) {
      this.cleanStart -= dt;
      if (drive.throttle > 0.5 && !s.air) {
        s.vx += Math.sin(s.yaw) * GRID.push * dt;
        s.vz += Math.cos(s.yaw) * GRID.push * dt;
      }
    }
    const wasTotaled = s.totaled;
    const v0 = { x: s.vx, z: s.vz };
    const x0 = s.x;
    const z0 = s.z;
    // On a fast monitor some frames have no step of the physics in them: a shift waits for the next one.
    this.shiftAsk.up ||= drive.shiftUp;
    this.shiftAsk.down ||= drive.shiftDown;
    drive = { ...drive, shiftUp: this.shiftAsk.up, shiftDown: this.shiftAsk.down };
    this.acc += dt;
    let steps = 0;
    let landed = 0;
    this.rub = null;
    while (this.acc >= DT && steps < MAX_STEPS) {
      const impact = car.step(drive, this.ground, this.colliders);
      if (impact > 0 && this.colliders.slide > (this.rub?.slide ?? 0)) this.rub = { slide: this.colliders.slide, side: this.colliders.side };
      if (impact > 2.5) {
        this.bump(impact);
        audio.impact(impact, { on: 'wall', pan: -this.colliders.side });
      }
      const bHit = this.breakers.collidePlayer(s, spec);
      if (bHit > 2.5) {
        this.bump(bHit);
        audio.impact(bHit, { on: 'wall' });
      }
      this.clutter.collidePlayer(s, spec);
      if (this.duel && Math.max(impact, bHit) > 6) this.recordDuelHit('player');
      if (s.landing > 2.4) this.bump(s.landing * 0.8);
      landed = Math.max(landed, s.landing);
      this.acc -= DT;
      steps++;
    }
    // Cargo and sound look once a frame, whatever number of steps it had.
    s.landing = landed;
    if (steps) this.shiftAsk = { up: false, down: false };
    if (steps === MAX_STEPS) this.acc = 0;
    this.parked?.step(this.traffic, s);
    this.traffic.update(dt, s, this.world.weather ?? 0);
    this.stepEmptyRoad(dt, s);
    this.races.step(dt, this.traffic, this.raceScene());
    this.stepRace(dt);
    this.stepGridPolice();
    const field = this.races.joined ? this.races.active : null;
    // A big field takes the road: fewer others on it.
    this.traffic.target = field?.grid ? Math.max(GRID.traffic, this.civilians - Math.max(0, field.count - 6)) : this.civilians;
    this.gridView.update(s, this.races.list.find((r) => r.grid)?.grid ?? null);
    for (const a of this.traffic.agents) if (a.hostile) a.hostile = Math.max(0, a.hostile - dt);
    this.stepHunters(dt, s);
    const { vx, vz } = s;
    const rival = this.duel && this.duel.state === 'running' && this.duelAgent && this.traffic.agents.includes(this.duelAgent) ? this.duelAgent : null;
    const rivalBefore = rival && Math.abs(rival.x - s.x) <= 14 && Math.abs(rival.z - s.z) <= 14 && Math.abs(rival.y - s.y) <= 2.5
      ? { x: rival.x, z: rival.z, yaw: rival.yaw, vx: rival.vx, vz: rival.vz, width: rival.kind.width, length: rival.kind.length }
      : null;
    const playerBefore = rivalBefore
      ? { x: s.x, z: s.z, yaw: s.yaw, vx: s.vx, vz: s.vz, width: spec.width, length: spec.length, offset: spec.cgToFront - spec.wheelbase / 2 }
      : null;
    const bang = this.traffic.collideWithPlayer(s, spec);
    for (const { a, hit } of this.traffic.struck) {
      const wreck = a.mode === 'wreck' || !!a.destroyed;
      this.cash.burst(a, hit, s, wreck);
      // The police's come with their takedown, whatever did it.
      if (wreck && !isUnit(a.kind) && !a.searched) {
        a.searched = true;
        this.boxes.wrecked(a);
        if (a.kind.id.startsWith('rv-')) this.arsenal.wreckedAt(a.x, a.z, a.id);
      }
    }
    if (rival && rivalBefore && playerBefore && rival.touchedAt === this.traffic.time) {
      const who = duelHit(playerBefore, rivalBefore);
      if (who) this.recordDuelHit(who);
    }
    if (bang > 0) {
      jolt(s, s.vx - vx, s.vz - vz);
      // Fast enough, the nose of BATTERING RAM feels nothing.
      const nose = this.run.mods.nose && Math.hypot(vx, vz) > LOOT.nose && (this.traffic.playerAt?.[1] ?? 0) > 0.6;
      if (!nose) crash(s, s.vx - vx, s.vz - vz, this.traffic.playerAt);
      if (bang >= 8 && this.run.mods.ram > 1 && (this.traffic.playerAt?.[1] ?? 0) > 0.3) this.proc('ram');
    }
    if (bang > 2.5) {
      // How hard the player is hit is how much of their own speed it takes: a kei car at 80 is less than a bus at 40.
      this.bump(Math.max(Math.hypot(s.vx - vx, s.vz - vz), bang * 0.4));
      audio.impact(bang, { pan: -this.traffic.rub.side });
    }
    if (bang > 0 && this.traffic.rub.slide > (this.rub?.slide ?? 0)) this.rub = { ...this.traffic.rub };
    if (((s.totaled && !wasTotaled) || (s.blown && s.burn >= BURN_OUT)) && this.run.mods.phoenix && !this.run.rose) this.riseAgain(s);
    this.stepJobs(dt, Math.hypot(s.vx - v0.x, s.vz - v0.z));
    // A job that began or ended has put the player into another car.
    if (this.car !== car) return null;
    if (s.totaled) {
      if (!wasTotaled) {
        const [dx, dz] = [s.vx - v0.x, s.vz - v0.z];
        this.playerTotaled(s, Math.hypot(dx, dz), dx * Math.cos(s.yaw) - dz * Math.sin(s.yaw));
      }
      s.wreckAge += dt;
    }
    if (s.hop) {
      const body = /** @type {any} */ ({ hop: s.hop, mode: s.totaled || (this.crashCam.on && this.crashCam.rolls) ? 'wreck' : 'drive' });
      stepHop(body, dt);
      s.hop = body.hop;
    }
    const [bx, bz] = [s.vx - v0.x, s.vz - v0.z];
    this.blowNow = { hit: Math.hypot(bx, bz), side: bx * Math.cos(s.yaw) - bz * Math.sin(s.yaw) };
    this.checkCrash(s, false, 0);
    this.checkAir(s);
    // A hit that shows on the hull throws glass.
    if (s.hull < (this.lastHull ?? 1) - 0.08) this.damageFx.glass(s.x + Math.sin(s.yaw) * 1.6, s.y + 0.8, s.z + Math.cos(s.yaw) * 1.6, s.vx * 0.6, s.vz * 0.6, 10, s.y);
    this.unhit = s.hull < (this.lastHull ?? 1) - 1e-6 ? 0 : this.unhit + dt;
    const { weld, crew } = this.run.mods;
    const wasWelding = this.welding;
    this.welding = !!(weld && this.unhit > LOOT.weldAfter && !s.totaled && s.hull < LOOT.weldTo);
    if (this.welding) {
      if (!wasWelding) this.proc('drone');
      s.hull = Math.min(LOOT.weldTo, s.hull + weld * dt);
      if (this.time >= this.weldSoundAt + 5) {
        audio.item('welder');
        this.weldSoundAt = this.time;
      }
    }
    const mended = mendTires(s, dt, crew);
    if (mended.length) {
      this.proc('tireCrew');
      audio.item('tireCrew');
    }
    if (/** @type {any} */ (s).shieldIn > 0) /** @type {any} */ (s).shieldIn -= dt;
    this.checkShield(s);
    this.lastHull = s.hull;
    /** @type {any} */ (s).dead = s.blown;
    const [wx, wz, whole] = [s.vx, s.vz, s.hull];
    this.stepWeapons(dt, s);
    this.blowNow = { hit: Math.hypot(s.vx - wx, s.vz - wz), side: (s.vx - wx) * Math.cos(s.yaw) - (s.vz - wz) * Math.sin(s.yaw) };
    this.checkCrash(s, true, whole - s.hull);
    this.trafficView.fires = this.damageFx.fires;
    this.trafficView.arcs = this.weaponFx.lights;
    this.trafficView.update(this.traffic.agents, this.car.state, this.time, this.traffic.groundAt);
    this.parkedView?.update(this.car.state);
    this.stepWreckage(dt, s);
    this.damageFx.update(dt, this.traffic.agents, this.car.state);
    const tailedRacer = !this.police.active ? this.tailedRacerTarget() : null;
    if (this.heliWorld) {
      this.heliWorld.weather = this.world.weather ?? 0;
      this.heliWorld.heat = this.police.active ? Math.max(3, this.police.level) : 3;
    }
    const up = this.helis.filter((h) => h.airborne);
    if (up.length > 3) {
      shareAttack(up, this.heliWorld.heat, this.time, s);
      keepApart(up, dt);
    } else for (const h of up) h.turn = true;
    // The lights of the nearest: the shader has no more beams.
    const lit = new Set([...up].sort((a, b) => Math.hypot(a.x - s.x, a.z - s.z) - Math.hypot(b.x - s.x, b.z - s.z)).slice(0, 4));
    if (this.heliWorld) this.heliWorld.hidden = !!this.veiled?.hidden || this.jam > 0 || this.arsenal.peace || !!this.rally || this.police.pursuit?.pstate === 'cooldown';
    for (let i = 0; i < this.helis.length; i++) {
      const h = this.helis[i];
      if (h.ring && h.state === 'parked' && !h.refueling) {
        this.heliViews[i].update(h, false);
        continue;
      }
      if (this.police.active) {
        this.heliWorld.target = i < this.helisUp ? s : null;
      } else if (i === 0 && tailedRacer) {
        this.heliWorld.target = tailedRacer;
      } else {
        this.heliWorld.target = null;
      }
      const evs = h.update(dt, this.heliWorld);
      for (const e of evs || []) {
        const ev = typeof e === 'string' ? { type: e } : e;
        if (ev.type === 'hunterRun') {
          if (this.police.active && !this.hunterWarned) {
            this.hunterWarned = true;
            this.banner(ev.load === 'strip' ? 'SPIKES FROM THE AIR' : 'HELICOPTER MINES', { tone: 'bad' });
          }
        } else if (ev.type === 'heliCrash') {
          this.heliDown(h.role, /** @type {any} */ (ev), s);
        } else if (ev.type === 'gunshipMissile') {
          this.launchMissile(h, s);
        } else if (ev.type === 'hunterStrip') {
          this.airStrips.drop(ev.strip, h);
          this.banner('SPIKES FROM THE AIR', { sub: 'KEEP TO THE OPEN LANE', tone: 'bad' });
          audio.weapon('mineDrop', undefined, { d: Math.hypot(ev.strip.x - s.x, h.y - s.y, ev.strip.z - s.z), pan: panOf(s, ev.strip.x, ev.strip.z), seen: true });
        } else if (ev.type === 'hunterMine') {
          this.arsenal.addPoliceMine({ x: ev.x, z: ev.z, y: ev.dropY, floor: ev.y, dropX: ev.dropX, dropZ: ev.dropZ, from: ev.from });
          audio.weapon('mineDrop', undefined, { d: Math.hypot(ev.x - s.x, ev.dropY - s.y, ev.z - s.z), pan: panOf(s, ev.x, ev.z), seen: this.soundClear(ev.x, ev.dropY, ev.z, s) });
        } else if (this.police.active) {
          this.policeEvent(ev);
        }
      }
      if (h.state === 'chase' && (this.world.wet ?? 0) < 0.15) {
        const gy = this.world.ground.at(h.x, h.z).h;
        if (h.y - gy <= 16) {
          this.heliDustOwed[i] = Math.min(12, this.heliDustOwed[i] + 12 * dt);
          const n = Math.floor(this.heliDustOwed[i]);
          if (n > 0) {
            this.heliDustOwed[i] -= n;
            this.damageFx.dust(h.x, gy, h.z, n);
          }
        } else {
          this.heliDustOwed[i] = 0;
        }
      } else {
        this.heliDustOwed[i] = 0;
      }
      this.heliViews[i].update(h, lit.has(h));
    }
    this.smokeHelis(dt);
    if (this.carrier.downed) {
      const c = this.carrier;
      for (const car of c.cars) if (car.state === 'held') this.damageFx.burst(car.x, car.y + 0.8, car.z, 'car', 0.8);
      this.heliDown('carrier', c, s);
      c.clear();
    }
    this.stepMissiles(dt, s);
    const dropCtx = this.carrier.state !== 'gone' && this.carrier.mode === 'running' && this.dropPlanner ? this.dropPlanner(s) : null;
    const carrierEvents = this.carrier.update(dt, {
      player: s,
      fogFar: weatherLook(this.world.weather ?? 0).fogFar,
      skyline: this.heliWorld?.skyline,
      floorAt: this.traffic.groundAt,
      onRoute: (spot) => onDropRoute(spot, s, this.trafficNet),
      replan: () => {
        const ctx = this.dropPlanner ? this.dropPlanner(s) : null;
        return ctx ? planDrop(ctx) : null;
      },
      road: this.heliRoad,
      runningClear: dropCtx?.runningClear,
    });
    for (const ev of carrierEvents) {
      if (ev.type === 'aborted') this.police.dropSchedule.missed = true;
      if (ev.type === 'dropped') {
        this.police.dropSchedule.missed = false;
        for (const a of this.traffic.agents) {
          if (isUnit(a.kind) || this.traffic.isRival(a) || a.barrier || a.mode === 'parked') continue;
          if (Math.hypot(a.x - ev.x, a.z - ev.z) > DROP_CLEAR_CIVIL) continue;
          if (Math.hypot(a.x - s.x, a.z - s.z) <= DROP_KEEP_CIVIL_PLAYER) continue;
          a.fade = 0;
        }
        const dropped = this.traffic.spawnDropped(ev.kind, {
          ...ev,
          lane: ev.lane ?? this.carrier.spot?.lane,
          s: ev.s ?? this.carrier.spot?.s,
        });
        if (dropped) {
          if (!this.police.active) {
            dropped.pursuit = false;
            dropped.leave = true;
          }
          this.police.unitSpawned();
          if (this.police.active) this.police.pursuit?.involve();
        }
        this.damageFx.dust(ev.x, dropped ? dropped.y : ev.y, ev.z, 14);
        const dist = Math.hypot(ev.x - s.x, ev.y - s.y, ev.z - s.z);
        if (dist <= DROP_SOUND_RANGE) audio.impact(9, { on: 'ground', pan: panOf(s, ev.x, ev.z), d: dist, seen: this.soundClear(ev.x, ev.y, ev.z, s) });
      }
    }
    this.doors.step(dt, this.doorsShut(), s);
    this.doorsView.update();
    if (this.time - this.shutToldAt > 20 && this.doors.shutNear(s, 45)) {
      this.shutToldAt = this.time;
      this.toast('SHUT WHILE THEY ARE ON YOU   LOSE THEM FIRST', 3);
    }
    this.carrierView.update(this.carrier, dt);
    const gate = this.tolls.step({ x: x0, z: z0 }, s, s.speed * 3.6, this.time);
    if (gate) {
      const paid = Math.min(this.money, gate.fee);
      this.money -= paid;
      store.set('money', this.money);
      store.set('tollBest', this.tolls.best);
      const kmh = Math.round(gate.speed);
      // The speed trap: one event for the police this frame, not a lasting state.
      this.tollKmh = gate.speed;
      this.toast(`${gate.name}   ${kmh} KM/H   ¥${paid.toLocaleString('en-US')}${gate.record ? '   NEW BEST' : `   BEST ${Math.round(gate.best)}`}`, 3.2);
      audio.ui('select');
    }

    // The police: what they notice, the units, and the pursuit state (A17).
    const breakerEvents = this.breakers.step(dt, {
      player: s,
      spec,
      sim: this.traffic,
      pursuit: this.police.active,
      clear: (a, b) => clearLine(a, b, this.solid, this.world.ground.roads),
      playerHandled: true,
      sooner: this.run.mods.breaker,
    });
    for (const ev of breakerEvents) this.breakerEvent(ev, s);
    const undercoverBanner = this.stepUndercover(dt, s);
    this.chases.step(dt, this.traffic, this.chaseScene());
    this.stepChases();
    this.stepPolice(dt, s);
    if (this.car !== car) return null;
    if (undercoverBanner) this.banner(undercoverBanner.text, { sub: undercoverBanner.sub, tone: undercoverBanner.tone });
    if (this.lastEvents && this.policeOrders?.report?.result !== 'busted') {
      const scene = earnScene({
          player: s,
          playerWidth: spec.width,
          playerLength: spec.length,
          agents: this.traffic.agents,
          net: this.trafficNet,
          hits: this.lastEvents.playerHits,
          takedowns: this.lastEvents.destroyed.length,
          time: this.traffic.time,
          nearMissLog: this.nearMissLog,
        });
      if (scene.passes > 0 && this.run.mods.rush > 0 && !s.totaled) {
        this.arsenal.earn(scene.passes * this.run.mods.needle);
        s.n2o = Math.min(1, s.n2o + scene.passes * this.run.mods.rushBottle);
        this.rushLeft = RUSH_TIME;
        this.proc('adrenaline');
      }
      const earn = this.nitrousEarn.step(dt, {
        ...scene,
        air: !!s.air,
        upright: Math.abs(s.roll ?? 0) < 1.0 && Math.abs(s.pitch ?? 0) < 1.0,
      });
      applyEarn({ ...earn, amount: earn.charge * this.run.mods.scoop, charge: earn.charge * Math.min(3.5, (/** @type {any} */ (spec).tune?.charge ?? 1) * this.run.mods.charge) }, s, this.arsenal);
      this.weaponReasons = earn.reasons;
      if (this.weaponView) {
        this.weaponView.bars = this.arsenal.bars;
        this.weaponView.slots = this.arsenal.slots.map((_, i) => this.arsenal._slotView(i));
      }
    }

    const waterTop = this.world.ground.waterLevelAt(s.x, s.z);
    const waterDeep = waterTop !== WATER_LEVEL ? 0.9 : 0.5;
    if (s.surfFront === 'water' && s.y < waterTop - waterDeep) {
      this.resetToRoad();
      this.toast('PULLED OUT OF THE WATER', 2.5);
    }
    if (s.contact && (s.surfFront === 'ford' || s.surfRear === 'ford' || s.surfFront === 'riverbed' || s.surfRear === 'riverbed') && s.speed > 1 && this.damageFx?.puffs) {
      const rate = Math.min(44, 8 + s.speed * 1.7);
      this.fordSpray = (this.fordSpray || 0) + rate * dt;
      const fx = Math.sin(s.yaw);
      const fz = Math.cos(s.yaw);
      const lx = fz;
      const lz = -fx;
      const halfT = spec.track * 0.5;
      const sprayV = Math.min(8, 1.8 + s.speed * 0.25);
      while (this.fordSpray >= 1) {
        this.fordSpray -= 1;
        for (const side of [1, -1]) {
          this.damageFx.puffs.smoke({
            x: s.x + lx * side * (halfT + 0.15) + fx * 0.8,
            y: s.y + 0.18,
            z: s.z + lz * side * (halfT + 0.15) + fz * 0.8,
            vx: s.vx * 0.25 + lx * side * sprayV,
            vy: 1.4 + Math.min(3.5, s.speed * 0.14),
            vz: s.vz * 0.25 + lz * side * sprayV,
            life: 0.34,
            s0: 0.16,
            s1: 0.85,
            alpha: 0.36,
            c0: [0.84, 0.91, 0.95],
            c1: [0.92, 0.95, 0.98],
            groundY: s.y,
            drag: 1.8,
            fall: 4.5,
          });
        }
      }
    } else {
      this.fordSpray = 0;
    }

    // An EMP makes its own headlights stutter, too, though they come back at once.
    const struck = this.stall ? this.stall.time - this.stall.left : 1;
    car.lit(s.ignition && !s.totaled && !(struck > 0.1 && struck < 0.55 && Math.floor(struck * 22) % 2));
    car.pose(this.acc / DT, dt);
    this.rig.update(car, this.ground, dt);
    this.world.breakers?.update(dt, this.stage.camera);
    this.updateWeaponEffects(dt);
    this.stepDamageNumbers(dt);
    this.time += dt;
    if (this.told < FIRST_WORDS.length && !this.police.active) {
      this.driven += dt;
      const [at, words] = FIRST_WORDS[this.told];
      if (this.driven > at) {
        this.toast(words((action) => this.keyOf(action)), 6);
        store.set('told', ++this.told);
      }
    }
    stepGauges(this.gauges, spec, s, dt);
    // The odometer, each car's own; a customer's car keeps none.
    if (!this.own) {
      const before = this.odo[spec.id] ?? 0;
      this.odo[spec.id] = before + (s.speed * dt) / 1000;
      if (Math.floor(before * 2) !== Math.floor(this.odo[spec.id] * 2)) store.set('odo', this.odo);
    }
    this.gauges.km = this.own ? 0 : this.odo[spec.id];
    this.gauges.hour = this.world.hour;
    this.gauges.mode = this.police.active ? 'pursuit' : this.duel || this.rally || this.races.joined ? 'race' : 'drive';
    car.cockpit.update(this.gauges, dt);
    const cockpit = this.rig.view === 'cockpit';
    // From the driver's seat the car's own instruments are read (Jc, 0.59.0).
    this.cluster.show(!cockpit);
    if (!cockpit) this.cluster.draw(this.gauges, dt);
    if (this.hudAcc.ready && dt > 0) {
      const dvx = s.vx - this.hudAcc.vx;
      const dvz = s.vz - this.hudAcc.vz;
      if (Math.hypot(dvx, dvz) < 25) {
        const ax = dvx / dt;
        const az = dvz / dt;
        const latRaw = (-Math.cos(s.yaw) * ax + Math.sin(s.yaw) * az) / 9.81;
        const kAcc = 1 - Math.exp(-dt / 0.06);
        this.hudAcc.lat += (latRaw - this.hudAcc.lat) * kAcc;
      } else {
        this.hudAcc.lat = 0;
      }
    } else {
      this.hudAcc.ready = true;
    }
    this.hudAcc.vx = s.vx;
    this.hudAcc.vz = s.vz;
    const isRough = (surf) => surf === 'gravel' || surf === 'dirt' || surf === 'grass' || surf === 'sand' || surf === 'rock' || surf === 'curb' || surf === 'wood' || surf === 'ford' || surf === 'riverbed';
    const rough = s.air ? 0 : Math.min(1, (isRough(s.surfFront) ? 0.5 : 0) + (isRough(s.surfRear) ? 0.5 : 0) + (s.onSteps ? 0.55 : 0));
    if (fxOn('sway')) {
      this.hudMotion.step(dt, { lat: this.hudAcc.lat, hit: this.hudAcc.hit, rough, speed: s.speed });
      this.hud.motion?.(this.hudMotion);
    } else {
      this.hud.motion?.(null);
    }
    this.hudAcc.hit = 0;

    this.areaTimer -= dt;
    if (this.areaTimer <= 0) {
      this.areaTimer = 0.3;
      this.hud.area(this.areaName(s.x, s.y, s.z));
      // The music follows the pass and the street racers (soundtrack.js).
      const road = this.world.ground.at(s.x, s.z, s.y).road;
      const zone = zoneAt(s.x, s.z);
      this.onPass = zone?.id === 'pass' || zone?.kind === 'mountain' || road?.id === 'kuro';
      const near = this.traffic.nearestRival(s, 400);
      this.rivalDistance = near ? near.distance : Infinity;
    }
    this.hud.money(this.money);
    this.hud.veil(this.veiled);
    this.hud.status({ hull: s.hull, tires: s.tires, engine: s.totaled || (s.blown && s.burn >= BURN_OUT) ? 'dead' : s.ignition ? 'on' : 'off', smoke: /** @type {any} */ (s).smoke, tired: s.tired < 0.99 });
    this.hud.atRisk(this.bank.carried, this.bank.multiplier);
    if (this.canLoadout()) {
      const tag = `${this.keyOf('loadout')}  LOADOUT`;
      prompt = prompt ? `${prompt}   ${tag}` : tag;
    }
    this.hud.prompt(prompt, cockpit);
    this.stepDuel(dt);
    if (this.duelEndTimer > 0) this.duelEndTimer = Math.max(0, this.duelEndTimer - dt);
    this.hud.duelPanel(this.duelPanel());
    this.stepRally(dt);
    if (this.rallyEndTimer > 0) this.rallyEndTimer = Math.max(0, this.rallyEndTimer - dt);
    this.hud.rallyPanel(this.rallyPanel());
    this.hud.racePanel(this.racePanel());
    this.hud.jobPanel(this.jobPanel());
    audio.pump(refueling);
    const around = this.env.at(s.x, s.z, s.y);
    let lampTicks = 0;
    if (this.world.ground.roads.hasBores) {
      const bh = this.world.ground.roads.boreAt(s.x, s.z, s.y);
      if (bh) {
        const key = `${bh.road.id}:${bh.bore.from}`;
        if (key === this.lastBoreKey) lampTicks = boreLampTicks(this.lastBoreS, bh.s, bh.bore.from, bh.bore.to, s.speed * 3.6);
        this.lastBoreKey = key;
        this.lastBoreS = bh.s;
      } else {
        this.lastBoreKey = '';
      }
    }
    const planks = this.onPlanks;
    if (s.contact && s.surfRear === 'wood') this.onPlanks += s.speed * dt;
    const prevSteps = this.onSteps;
    if (s.contact && s.onSteps) this.onSteps += s.speed * dt;
    const sounds = this.traffic.takeSounds();
    const camPos = this.stage.camera.position;
    const underRoof = this.world.rain?.cover ? this.world.rain.cover.at(camPos.x, camPos.z) > camPos.y : false;
    const units = this.traffic.units().filter((u) => !u.undercover);
    const sirens = sirenVoices(units, s, this.time).map((v) => {
      const u = units.find((x) => x.id === v.key);
      if (!u) return v;
      const d = Math.hypot(u.x - s.x, u.y - s.y, u.z - s.z);
      return { ...v, d, seen: this.soundClear(u.x, u.y, u.z, s) };
    });
    const fallNear = this.world.ground.waters?.nearestFall(s.x, s.y, s.z);
    const river = this.world.ground.waters?.heardFrom(s.x, s.y, s.z);
    let fall = fallNear && fallNear.d < 260 ? { d: fallNear.d, seen: this.soundClear(fallNear.fall.poolX, (fallNear.fall.top + fallNear.fall.foot) * 0.5, fallNear.fall.poolZ, s) } : null;
    // A rapid is a small fall: heard as one from twice as far.
    if (river?.at && river.wild < 110 && 20 + river.wild * 2 < (fall?.d ?? Infinity)) fall = { d: 20 + river.wild * 2, seen: this.soundClear(river.at.x, river.at.y + 1, river.at.z, s) };
    if (river && river.near < 45) around.water = Math.max(around.water, 0.8 * (1 - river.near / 45));
    audio.update({
      dt, state: s, spec, boost: this.gauges.boost, view: this.rig.view, env: around, pad: s.surfFront === 'concrete',
      humDist: this.humDist(s.x, s.y, s.z), lampTicks, plankTicks: plankKnocks(planks, this.onPlanks) + stepKnocks(prevSteps, this.onSteps), oilPour: !!this.arsenal.engine.oil, flaming: this.arsenal.flaming.on, jamming: this.jam > 0,
      mountain: this.onPass, rival: this.rivalDistance, rally: !!this.rally, traffic: this.traffic.agents.filter((a) => !a.undercover),
      sirens, rotor: this.rotorSound(dt, s), pursuit: this.police.active,
      horns: sounds.horns, screeches: sounds.screeches,
      weather: this.world.weather ?? 0, wet: this.world.wet ?? 0, underRoof,
      fires: this.damageFx.fires,
      rub: this.rub,
      fall,
      wrecks: this.traffic.agents.filter((a) => a.wheels && !a.hop && a.mode === 'wreck').map((a) => ({ x: a.x, z: a.z, speed: Math.hypot(a.vx, a.vz) })),
    });
    const hideWay = this.coasting !== null || this.inShot || this.races.joined || !!this.rally;
    this.wayRibbon.update(hideWay ? null : (this.guide?.info?.() ?? null), car.lerped, this.time);
    this.minimap.draw(car.lerped.x, car.lerped.z, car.lerped.yaw, s.speed, dt, { level: this.police.level, pursuit: this.police.active, atRisk: this.bank.carried > 0, shut: this.doorsShut(), racerJam: this.weaponView?.racerJam ?? 0, policeJam: this.weaponView?.policeJam ?? 0 });
    return null;
  }

  /** Distance (m) to the nearest shop sign or vending machine within 14 m, or Infinity. @param {number} x @param {number} y @param {number} z */
  humDist(x, y, z) {
    let best = 14;
    let found = false;
    const cx = Math.floor(x / 20);
    const cz = Math.floor(z / 20);
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const list = this.humGrid.get(`${cx + dx},${cz + dz}`);
        if (!list) continue;
        for (let i = 0; i < list.length; i += 3) {
          const d = Math.hypot(list[i] - x, list[i + 1] - y, list[i + 2] - z);
          if (d < best) {
            best = d;
            found = true;
          }
        }
      }
    }
    return found ? best : Infinity;
  }

  /** Whether a sound at `(x, y, z)` has an unobstructed line to the player (buildings, hills and decks). @param {number} x @param {number} y @param {number} z @param {any} s */
  soundClear(x, y, z, s) {
    if (Math.hypot(x - s.x, y - s.y, z - s.z) <= 8) return true;
    if (!clearLine({ x, y, z }, s, this.solid, this.world.ground.roads)) return false;
    // One of them on a deck, the other under it.
    const low = y < s.y ? { x, y, z } : s;
    return Math.abs(y - s.y) < 3 || !this.covered(low.x, low.z, low.y);
  }

  /** A hit the player sees and feels: the camera, the lens and the pad. @param {number} hit m/s */
  bump(hit) {
    this.rig.bump(hit);
    this.input.rumble(severity(hit));
    this.hudAcc.hit = Math.max(this.hudAcc.hit, hit);
  }

  /** The fisheye bulge of the last hit. The rebound the other way would show past the picture's edge. */
  lens() {
    return fxOn('lens') ? Math.max(0, this.rig.impact.lens) : 0;
  }

  /** @param {boolean} [speedEffects] @param {number} [lift] how much brighter than the hour asks for, for the map */
  render(speedEffects = true, lift = 1) {
    this.stage.camera.updateMatrixWorld();
    this.world.shadows.on = fxOn('shadows');
    this.world.update(this.stage.camera, this.car.group.position);
    const { grade } = this.world.look;
    this.stage.setGrade(lift === 1 ? grade : { ...grade, exposure: grade.exposure * lift });
    const carMask = this.rig.view === 'chase' || this.rig.view === 'car';
    const speed = this.car.state.speed * 3.6;
    const motion = fxOn('motion') ? MOTION : 0;
    this.stage.setSpeedFx(speedEffects && this.car && !this.cut
      ? { ...speedFx(speed, undefined, this.car.state.n2oOn || this.car.state.blast), carMask, lens: this.lens(), motion }
      // Over the map and in a shot the edges are dark too.
      : { vignette: fxOn('vignette') ? (this.cut ? 0.7 : 0.9) : 0, blur: 0, carMask: false, motion: this.cut ? motion * 0.5 : 0 });
    const warpOn = fxOn('warp');
    this.weaponFx.warped = warpOn;
    this.stage.setWarps?.(speedEffects && warpOn ? this.weaponFx.warps.list : []);
    this.stage.setTorn?.(speedEffects && warpOn ? this.weaponFx.torn : null);
    this.world.screen?.update(this.stage.renderer, this.stage.camera, this.time, this.onScreen());
    this.stage.render(this.world.scene, this.stage.camera);
  }

  /** What the big screen in HANBIT tells of the pursuit, or null. */
  onScreen() {
    const pursuit = this.police.pursuit;
    if (!this.police.active || !pursuit) return null;
    return { model: this.car.model, name: this.car.spec.name, heat: this.police.level, bounty: pursuit.bounty };
  }

  /** Disposes dynamic views owned by the drive. */
  dispose() {
    this.clutterView?.dispose();
    this.damageNumbersView?.dispose();
    this.wayRibbon?.dispose();
  }
}
