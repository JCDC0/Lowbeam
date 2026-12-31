/**
 * The traffic: cars, vans, trucks and buses driving the lanes of the network. Pure, no
 * three.js. Each agent follows a lane with the Intelligent Driver Model (accelerate toward
 * the wanted speed, brake for whatever is ahead), stops at red lights, changes lanes on
 * multi-lane roads to get past slower traffic, and now and then takes an exit or a turn.
 * Agents appear out of sight around the player and disappear when left far behind. A car
 * the player hits is knocked: a free body on its tires that slides, spins and settles, then drives on
 * from where it stopped; a hard hit wrecks it. Knocked cars and wrecks hit the other traffic too.
 */

import { makeRng } from '../core/rng.js';
import { wrapAngle, clamp, smoothstep } from '../core/mathx.js';
import { KINDS, KIND_BY_ID, RIVALS, UNIT_KINDS, UNIT_BY_ID, isUnit, BARRIER_KIND } from './kinds.js';
import { lightState, buildTurn } from './net.js';
import { Manners, HORN_GAP, HORN_EVERY } from './manners.js';
import { collideCars, bodyOf, touched } from '../vehicles/contact.js';
import { spotOn } from '../vehicles/damage.js';
import { ROLL_HIT, launch, rightCar, stepHop } from './tumble.js';
import { TOTAL_HIT, batter, breakUp, flatTop, flatten, flattenUnder } from './break-up.js';
import { beginManeuver, maxYawRate, stepManeuver } from './maneuver.js';
import { fitAt, spasmFor } from './spasm.js';
import { RACER_WEAPONS } from '../weapons/arsenal.js';
import { DAMAGE, canTakeAlley, canTakeChute, canTakeWalk, health, mayTake, spikeImmune, unitDamage, unitHealthScale, unitMaxHp, unitTier } from '../police/units.js';
import { ARREST, VIEW_HALF, closingSpeed, stopFor } from '../police/director.js';
import { BUST_SPEED } from '../race/pursuit.js';
import { weatherLook } from '../render/weather.js';
import { TOLLS, WATER_LEVEL } from '../world/layout.js';
import { BLOCK_PASS_SPEED, FALL, rayToZone } from '../world/breakers.js';
import { RACE, legsTo, walkShortcut } from '../race/street-race.js';

/** @typedef {import('./net.js').Lane} Lane */
/** @typedef {import('./net.js').Link} Link */
/** @typedef {import('./kinds.js').Kind} Kind */
/**
 * @typedef {{
 *   id: number, kind: Kind, paint: number, lane: Lane, s: number, speed: number, factor: number,
 *   x: number, y: number, z: number, yaw: number, vx: number, vz: number, yawRate: number,
 *   ex: number, ez: number, cap: number, capUntil: number, plan: Link | null, end: Link | null,
 *   changeDuration: number, changeTimer: number,
 *   changeFromLane?: Lane | null,
 *   curve?: ReturnType<typeof buildTurn> | null, curveProgress?: number, touchTime?: number,
 *   mode: 'drive' | 'knocked' | 'wreck' | 'parked', age: number, wreckAge: number, knockAge?: number, laneHold: number, duel: boolean,
 *   signal: number, signalTimer: number, signalTarget: Lane | null,
 *   nextChange: number, inertia: number,
 *   brake: number, fade: number, pursuit?: boolean | 'chase' | 'search',
 *   free?: boolean, blind?: number, offroad?: number, routeTimer?: number, routeLane?: Lane | null,
 *   outside?: boolean, cut?: boolean, cutAt?: number, shore?: number, shoreAt?: number, astray?: boolean, barred?: number, noRoute?: number, leave?: boolean, hp?: number, maxHp?: number, tier?: 0 | 1 | 2 | 3, destroyed?: boolean,
 *   quarry?: Agent | null, tailTime?: number, chasedBy?: number | null, shy?: number, shyUntil?: number,
 *   hurry?: number, hurryUntil?: number, playerEst?: { x: number, z: number, vx: number, vz: number, speed?: number, yaw?: number } | null,
 *   barrier?: boolean, flattened?: boolean, undercover?: boolean, empty?: boolean, searched?: boolean, oilUntil?: number, oilSpin?: number, ghostUntil?: number, pullout?: { yaw: number, dist: number } | null,
 *   exit?: { x: number, y: number, z: number, lane: Lane, s: number } | null,
 *   home?: { ref?: any, x: number, y: number, z: number, yaw: number, goals?: { lane: Lane, s: number }[] } | null, deploying?: boolean,
 *   farTime?: number, catchup?: boolean, slotId?: number | null, ramUntil?: number, stallTime?: number,
 *   spasm?: { fits: import('./spasm.js').SpasmFit[], time: number, left: number, from: number } | null,
 *   hunts?: boolean,
 *   turbo?: { phase: 'charge' | 'burst' | 'tired', factor: number, left: number } | null,
 *   playerHitAt?: number, touchedAt?: number, chainHitAt?: number, playerKnocked?: boolean, weaponKnocked?: boolean, landTime?: number, still?: number, steer?: { time: number, yaw: number }, landY?: number, dropped?: boolean,
 *   hop?: import('./tumble.js').Hop | null, hitSide?: number, hitAlong?: number, hitAt?: number[] | null, worn?: number, hostile?: number,
 *   planWait?: number, man?: import('./maneuver.js').Maneuver | null, stuck?: number, backedAt?: number, helping?: Agent | null, helpTime?: number, gentleUntil?: number,
 *   toppled?: { t: number, right: number, from: number, pursuit: Agent['pursuit'], ask: number } | null,
 *   race?: { id: number, route: import('../race/street-race.js').RaceRoute, at: number, place: number, done: boolean, count?: number, boost?: number, peace?: boolean, walk?: any, rolledWalks?: Set<string> } | null,
 *   dent?: number[], wheels?: number, totaled?: boolean, slipAt?: number,
 *   stopTimer?: number, stopCooldown?: number,
 *   wayUntil?: number, pushedUntil?: number, pass?: { off: number } | null, nextPass?: number, fan?: number, fanAt?: number,
 *   chase?: { id: number, role: 'unit' | 'racer', heat: number, slot: number, boxed?: boolean, bustTime?: number, paid?: boolean, legAt?: number, crawl?: number } | null
 * }} Agent
 * A police unit's `pursuit` is 'chase' (drive at the player: along the lanes by the shortest
 * route, straight at them once close with a clear line, `free`), 'search' (drive to where they
 * were last seen) or false (patrol like traffic); `true` is read as 'chase'. A roadblock unit is
 * `parked`. `leave` sends a unit home: it goes once it is out of sight. A unit spawned in a
 * station's bay drives out to `exit` before it takes the lanes, and one with `home` drives there
 * and is put away on arrival (its car returns to that station's stock, B5).
 */

const SCAN = 90;
const MIN_GAP = 2.2;
const SPAWN_MIN = 190;
const SPAWN_MAX = 460;
/** No car appears this near to one on another road (m). */
const CROSS_ROOM = 25;
const KEEP = 620;
/** Chasing or searching units beyond this straight-line distance for `RECYCLE_TIME` s out of view return to the pool. */
export const RECYCLE_RANGE = 450;
export const RECYCLE_TIME = 4;
/** Minimum closing speed (m/s) that counts as player contact for takedown credit. */
export const PLAYER_CREDIT_MIN_HIT = 2;
/** Seconds a player-touched unit passes takedown credit to another unit it hits. */
export const CHAIN_CREDIT_WINDOW = 3;
/** Seconds after player or chained contact during which destroying a unit counts as the player's. */
export const TAKEDOWN_CREDIT_WINDOW = 4;
/** Landing dip duration (s) and depth (m) for a unit dropped by the carrier helicopter. */
export const LAND_TIME = 0.35;
export const LAND_DIP = 0.12;
const WRECK_TIME = 24;
/** A civilian or racer hit harder than this (closing speed, m/s) is wrecked; a lighter hit knocks it. */
const CIVIL_WRECK_HIT = 18;
/**
 * A knocked car on its tires: how fast its sideways slide dies and how hard its driver brakes (m/s2),
 * how fast its spin settles (1/s), the sideways speed (m/s) below which the slide is over and it tries
 * its lane again, and how long it may sit off every lane before it counts as a wreck.
 */
const KNOCK = { grip: 7.5, brake: 4.5, spin: 2.2, slide: 0.6, stranded: 6 };
/**
 * A civilian with a faster car (the player or a racer) closing on it from behind within `range` m at
 * `closing` m/s or more gets out of the way: over into a free lane, else it raises the speed it aims for
 * to `hurry` times its wanted speed for `hurryFor` s.
 */
const AVOID = { range: 25, closing: 8, hurry: 1.2, hurryFor: 4 };
/** Seconds between lane-change decisions for one agent. */
const CHANGE_EVERY = 0.8;
/** Seconds a civilian keeps the lane it just moved into before it will consider moving again. */
const LANE_HOLD = 8;
/** Clear gap a civilian needs ahead in the slow lane before drifting back into it. */
const SLOW_LANE_GAP = 120;
/** How far up the through road a car counts as approaching a give-way. */
const YIELD_LOOK = 90;
/** How far past the junction (m) a car still holds it: one that just turned in is in the way. */
const YIELD_PAST = 7;
/** How close a car has to be, in seconds, to hold a give-way. */
const YIELD_TIME = 3.5;
/** A driver who has stood still grows bolder: this much less time for every second, down to the least a driver takes. */
const YIELD_PATIENCE = 0.08;
const YIELD_BOLD = 2.5;
/** How far off a lane a car may stand and still drive back to it (m). */
const OFF_ROAD = 45;
/** The places of every agent, for `collideAgents`: x, z. */
let _at = new Float64Array(256);
/** A civilian that has stood still this long is stuck in a jam, and is gone when nobody looks (s, m); a unit after a racer sooner, another takes its place. */
const JAM = { after: 25, turning: 12, range: 35, near: 14, chase: 6 };
/** Rolling up to a clear give-way: as behind a car this far past the line (m) at this speed (m/s). */
const YIELD_ROLL = { gap: 6, speed: 5 };
/** How far short of a side road's middle a car waits to turn right into it. */
const TURN_BACK = 5;
/** How far short of the line a car waits when the junction is clear, so it can turn in. */
const YIELD_LINE = 0.4;
/** Seconds a civilian signals before it moves: the shortest and the longest a driver takes. */
const SIGNAL_MIN = 1.2;
const SIGNAL_MAX = 2.5;
/** How far up the road a car starts signalling for a turn or an exit. */
const SIGNAL_LEAD = 60;
const RACE_YIELD_TIME = 2.5;
const RACE_CROSS_SPEED = 14;
/** Meters a second a racer behind the player crosses faster for each part of its boost over 1. */
const RACE_CROSS_PUSH = 16;
/** How racers drive: the pace they mean to go, the part of it they cruise at, the side grip and braking they plan bends with (m/s2). */
const RACER = {
  // Meters per second on each kind of road when it matters: 290, 215, 190, 130 and 125 km/h; in TALA 100 on the avenue and 65 in an alley.
  pace: { expressway: 80, arterial: 60, mountain: 53, ramp: 36, street: 36, forest: 35 }, tight: 28, alley: 18, walk: 22,
  cruise: 0.68, grip: 13, brake: 9,
};
/** How fast a racer means to go: by the road and its own car, not by the limit; flat out in a race, a duel or with the police behind. @param {Agent} a @param {Lane} lane */
export const racerPace = (a, lane) => {
  const out = a.duel || (a.race && !a.race.done) || a.chase || a.chasedBy != null;
  const own = 0.93 + 0.14 * ((a.id * 0.618) % 1);
  const { alley, tight, walk } = lane.road.def;
  const turbo = a.turbo ? a.turbo.factor : 1;
  return (typeof walk === 'string' ? RACER.walk : alley ? RACER.alley : tight ? RACER.tight : RACER.pace[lane.cls] ?? 45) * own * (out ? 1 : lane.cls === 'expressway' ? 0.8 : RACER.cruise) * turbo;
};
/** The clear time a racer asks of a crossing, less the longer it stands there (s); more out of an alley, where it starts from the wall. @param {Agent} a */
const raceHold = (a) => Math.max(a.race?.route.alley ? 1.6 : 0.8, RACE_YIELD_TIME - 0.5 * (a.still || 0));
/** The ramps a vehicle over 12 m keeps off: it cannot follow their curve. */
const LONG_KEEPS_OFF = /^(c3-ramp|ic-)/;
/** How far before the end of a street that just stops a car turns round (m). */
const TURN_ROUND = 10;
/** Whether a vehicle over 12 m keeps off a lane: an interchange ramp, or a road that just stops with nothing but ramps to leave it by. @param {Lane} lane */
const keepsOff = (lane) => LONG_KEEPS_OFF.test(lane.road.id) || (lane.out !== undefined && lane.mids.every((m) => m.at < /** @type {number} */ (lane.out) - 15 || LONG_KEEPS_OFF.test(m.lane.road.id)));

/**
 * Normalizes a road's `traffic` list, dropping unknown kinds, non-positive weights and vehicles over 8 m.
 * @param {import('../world/layout.js').RoadDef['traffic']} traffic
 * @returns {{ kind: Kind, weight: number }[]}
 */
function roadTrafficEntries(traffic) {
  if (!traffic?.length) return [];
  const out = [];
  for (const entry of traffic) {
    const id = typeof entry === 'string' ? entry : Array.isArray(entry) ? entry[0] : entry.id;
    const weight = typeof entry === 'string' ? 1 : Array.isArray(entry) ? entry[1] : entry.weight;
    const kind = KIND_BY_ID.get(id);
    if (!kind || !(weight > 0) || kind.length > 8) continue;
    out.push({ kind, weight });
  }
  return out;
}

/** @param {Lane} lane @param {string} id */
const allowsKind = (lane, id) => roadTrafficEntries(lane.road.def.traffic).some((e) => e.kind.id === id);
/**
 * How a car is steered to its lane: it looks `calm` or `keen` (racers, police) seconds ahead, never nearer than `near` m, turns no tighter than
 * `radius` m or than the side grip lets it (m/s2), and goes at `slow` m/s (`slowKeen`) while it stands more than `nose` rad off the lane.
 */
const STEER = { near: 7, calm: 1.25, keen: 0.8, radius: 7, calmG: 3.2, keenG: 8, nose: 0.35, slow: 6, slowKeen: 20 };

const CLASS_DENSITY = { expressway: 4.5, arterial: 1.6, street: 1, ramp: 0.35, mountain: 0.5, forest: 0.4 };
/** How much fuller the streets of a quarter with vehicles of its own are than others of their class. */
const QUARTER_DENSITY = 5;

/** Within this many meters a pursuing unit stops following its lane and drives at the player. */
const CHASE_RANGE = 120;
/** How far ahead the unit aims, the player's own speed times this lead. */
const CHASE_LEAD = 1.2;
/** How hard a unit steers toward its aim point, radians per second at the limit. */
const CHASE_STEER = 3.4;
/** Seconds between two route searches for one pursuing unit. */
const ROUTE_EVERY = 0.6;
/** Units that look for their way in one step; the others do it in the next: five in one took 35 ms. */
const ROUTES_A_STEP = 2;
/** A U-turn on a two-way road counts this many meters in a route. */
const UTURN_COST = 45;
/** Side grip a car takes a junction's curve with (m/s2), a racer or a police car, and the slowest it goes for one (m/s). */
const TURN_GRIP = 3.6;
const TURN_GRIP_KEEN = 10;
const TURN_CREEP = 3.4;
/** A curve of a smaller radius than this (m) is driven as a three point turn. */
const TIGHTEST = 2.2;
/** A police car turns round from this speed down, m/s. */
const TURN_BACK_SPEED = 9;
/** A car held up by something that will not move backs off after `after` s, by `by` m, and not again for `rest` s. */
const BACK_OFF = { after: 4, look: 11, by: 5.5, rest: 9 };
/** A chasing unit that stands this long (s) with the target farther than `far` m backs up, and comes by road for `road` s or until it is `past` m from it. */
const STUCK = { after: 2.5, far: 9, jam: 4, road: 8, past: 20 };
/**
 * A police car the player puts on its side or its roof (a hit of `hit` m/s, `side` of it sideways) lies there. A colleague within `range` m comes and
 * bumps it back up, which takes `lift` s and hurts neither; after `burn` s nobody has, and it blows up.
 */
export const TOPPLE = { hit: 13, side: 5, range: 130, lift: 1.1, burn: 14, giveUp: 10, gentle: 9 };
const TURN_BRAKE = 3.5;
/** The same for a racer or a chasing unit (m/s2). */
const TURN_BRAKE_KEEN = 5;
/** Meters from its place on its lane from which on a car that drives free is not there any more. */
const ASTRAY = 12;
/** Farthest a unit will drive to reach the player before it is sent somewhere better. */
const ROUTE_MAX = 2000;
/** The same for a unit that may not follow into an alley: it drives on to the next mouth, or it would turn round before the same one for good. */
const MOUTH_TURN = 400;
/** No car drives through water deeper than `deep` (m). One up to `low` over it has no rail beside it and minds the shore: it brakes for it at `brake` m/s2, `edge` m before it, looked up every `every` s. */
const SEA = { deep: 1, low: 4, brake: 8, edge: 7, step: 6, every: 0.25 };
/**
 * Patrols chasing street racers, while no pursuit of the player is on. Every `every` seconds a patrol
 * with a racer in sight within `range` m, going faster than `over` times the limit, takes it up with
 * probability `chance`, at most `max` at a time. It gives up after `time` s, or when the racer is
 * `lose` m ahead, wrecked or gone. A chased racer pushes on at `flee` times its pace.
 */
export const TAIL = { every: 1, range: 80, over: 1.25, chance: 0.3, max: 1, time: 45, lose: 380, flee: 1.15 };
/** Seconds a unit may lose its clear line before it goes back to the lanes. */
const BLIND_TIME = 1;
/** Seconds a unit may be off every road before it is given up. */
const OFFROAD_TIME = 5;
/** Seconds of turning round after which a car may cross the edge of its road to get out: knocked against a rail it stood for good. */
const ASKEW = 8;
/** Meters to either side of where a ramp joins that a car from it wants free when it gets there. */
const MERGE_ROOM = 16;
/** Two lanes that point the same way within this many radians run on into each other. */
const STRAIGHT = 0.3;
/** Whether a lane simply goes on in the next one, a little to the side: that is no turn. @param {number} dx @param {number} dz @param {{ tx: number, tz: number }} to @param {number} turn */
const runsOn = (dx, dz, to, turn) => Math.abs(turn) < STRAIGHT && Math.abs(dx * to.tx + dz * to.tz) < 2 && Math.hypot(dx, dz) < 8;
/** A unit that has gone home leaves once it is this far from the player. */
const LEAVE_RANGE = 150;
/** Meters between two cars that wait in a line. */
const QUEUE_GAP = 2.5;
/** A unit driving out of a station's bay goes this fast on the forecourt, and joins the road this close to it. */
const EXIT_SPEED = 7;
const EXIT_GRIP = 3;
const EXIT_JOIN = 5;
/** A car going home is put away this close to the station bay it was sent to. */
const HOME_REACH = 15;
/** A unit sent out from a station is on the scene, and no longer kept alive by its call, this close. */
const DEPLOY_DONE = 300;
/** A car against a wall: the part of its speed into the wall it bounces back with, the part along the wall it loses, and how much an end hit spins it. */
const WALL_BOUNCE = 0.2;
const WALL_SCRAPE = 0.35;
const WALL_SPIN = 0.4;
/** Within this many meters of the player a chasing unit holds the player's speed. */
const CONTACT_RANGE = 6;
/** Half the player's car, for the gap a unit keeps; and how far into it a ramming unit aims. */
const PLAYER_HALF = 2.2;
const RAM_REACH = 1.5;
/** The gap a unit that does not ram keeps to the player it follows, meters. */
const KEEP_OFF = 1;
/** Close following rule between two chasing police units in `stepChase`. */
export const POLICE_GAP = 3.0;
export const POLICE_HEADWAY = 0.25;
/** Hit-point multipliers for chasing police hitting chasing police or wrecks. */
export const POLICE_HIT_SCALE = 0.1;
export const POLICE_KNOCK_SPEED = 12;
export const WRECK_HIT_SCALE = 0.35;
/** Arrival braking and lateral fan-out thresholds for chasing units approaching their slot. */
export const ARRIVE_CLOSING = 8;
export const ARRIVE_DECEL = 6;
export const FAN_OUT_RANGE = 60;
/** Forward look time for chasing units steering around wrecks, seconds. */
export const WRECK_LOOK_TIME = 3;
/** Dry-road lateral grip (m/s2) used by `bendSpeed` for chasing police units. */
export const CHASE_BEND_GRIP = 10.5;
/** Meters beyond which a unit on the same or linked road aims along the road instead of the chord. */
const ROAD_AIM_MIN = 20;
/** Lookahead seconds along the road path in `stepChase`. */
const ROAD_LOOKAHEAD = 0.8;
/** Minimum clearance from a carriageway edge when clamping a unit's across offset, meters. */
const EDGE_MARGIN = 0.6;
/** Distances ahead probed along a road path for static obstacle avoidance, meters. */
const AVOID_PROBES = [4, 12, 22, 34, 48, 64];
const TOLL_PROBES = [6, 16, 28, 42, 58, 76, 96];
/** Straight run along a lay-by before merging onto the lane, lookahead and cap, meters. */
const PULLOUT_STRAIGHT = 8;
const PULLOUT_LOOK = 18;
const PULLOUT_MAX = 45;
/** Range within which chasing units hold swarm slots around the player, meters. */
export const SLOT_RANGE = 150;
/** Hysteresis distances (m) before switching to a free slot or swapping two assigned slots. */
const SLOT_FREE_SWAP = 6;
const SLOT_PAIR_SWAP = 10;
/** From this heat on the kinds that ram (`rams`) do, one at a time. */
const RAM_HEAT = 3;
/** From this heat on they shut the player in from the front too. */
const BOX_HEAT = 3;
/** Meters to the side a unit needs from the middle of the player's car to drive at its door. */
const DOOR_ROOM = 2.3;
/** Duration (s) and start-to-start interval (s) for door/bumper ramming pushes. */
export const RAM_DURATION = 1.5;
export const RAM_EVERY_MIN = 4;
export const RAM_EVERY_MAX = 6;
/**
 * Swarm slots in the player's heading frame (`along` positive ahead, `across` positive left):
 * one beside each door, which fill first since that is where the player sees them, two rear bumper (behind the chase camera, 6.2 to 7.8 m back: until
 * 0.68.0 they drove right in it and hid the player's car), two in front (only units already ahead), two outer row
 * slots at 9 m behind beside the bumpers (used on wide carriageways), then rows behind from 18 m
 * at 9 m steps, three abreast.
 * @typedef {{ id: number, along: number, across: number, role: 'bumper' | 'door' | 'front' | 'row', front: boolean, tier: number, wide?: boolean }} SwarmSlot
 * @type {SwarmSlot[]}
 */
export const SWARM_SLOTS = [
  { id: 0, along: -11.5, across: 1.5, role: 'bumper', front: false, tier: 1 },
  { id: 1, along: -11.5, across: -1.5, role: 'bumper', front: false, tier: 1 },
  { id: 2, along: 0, across: 2.8, role: 'door', front: false, tier: 0 },
  { id: 3, along: 0, across: -2.8, role: 'door', front: false, tier: 0 },
  { id: 4, along: 8.0, across: 2.0, role: 'front', front: true, tier: 0 },
  { id: 5, along: 8.0, across: -2.0, role: 'front', front: true, tier: 0 },
  { id: 6, along: -9.0, across: 4.1, role: 'row', front: false, tier: 2, wide: true },
  { id: 7, along: -9.0, across: -4.1, role: 'row', front: false, tier: 2, wide: true },
];
/**
 * Right of way: a civilian up to `ahead` m in front of a siren pulls to the curb by `shy` m and rolls at `crawl` m/s, one in an inner lane changes
 * to the outer one or hurries on. A unit does not brake for them: it squeezes past with up to `past` m off its lane, and shoves aside at `aside` m/s
 * whoever is still in its way, as if it closed at no more than `shove` m/s. Vehicles of `heavy` kg and up are driven round.
 */
export const SIREN = { ahead: 110, shy: 1.5, crawl: 6, hold: 1.2, every: 0.2, past: 1.5, shove: 8, aside: 4.5, heavy: 4000 };
/** Behind a racer the first `CHASE_FREE` units drive free, the first of them to places round it, the others wherever there is room. */
export const CHASE_FREE = 10;
const CHASE_PLACES = [0, 1, 2, 3, 6, 7].map((k) => SWARM_SLOTS[k]);
/** Sideways steps a unit tries so as not to sit behind another (m). */
const FAN = [0, 2.5, -2.5, 4.8, -4.8, 7];
for (let row = 0; row < 5; row++) {
  const along = -18.0 - row * 9;
  for (const across of [2.9, 0, -2.9]) {
    SWARM_SLOTS.push({ id: SWARM_SLOTS.length, along, across, role: 'row', front: false, tier: 3 + row });
  }
}

/** IDM acceleration. @param {number} v @param {number} v0 @param {number} accel @param {number} gap @param {number} closing @param {boolean} [rival] @param {number} [weather] */
function idm(v, v0, accel, gap, closing, rival = false, weather = 0) {
  const free = 1 - Math.pow(v / Math.max(v0, 0.1), 4);
  if (gap === Infinity) return accel * free;
  const wet = rival ? 0 : clamp(weather, 0, 1);
  const s0 = rival ? 1.0 : MIN_GAP * (1 + 0.25 * wet);
  const T = rival ? 0.6 : 1.25 * (1 + 0.25 * wet);
  const b = rival ? 5.0 : 3.2 * (1 - 0.15 * wet);
  const wanted = s0 + Math.max(0, v * T + (v * closing) / (2 * Math.sqrt(accel * b)));
  return accel * (free - (wanted / Math.max(gap, 0.2)) ** 2);
}

/** Lane pieces for spawning, and the grid they are filed in, meters. */
const PIECE = 40;
const PIECE_CELL = 160;

/** How fast a racer may go that hunts the player, km/h. */
const HUNTER_TOP = 330;

export class TrafficSim {
  /**
   * @param {import('./net.js').TrafficNet} net
   * @param {{ seed?: number, target?: number, rivals?: number, patrols?: number }} [opts]
   */
  constructor(net, { seed = 77, target = 38, rivals = 5, patrols = 2 } = {}) {
    this.net = net;
    this.rng = makeRng(seed);
    /** @type {Agent[]} */
    this.agents = [];
    this.target = target;
    this.rivalTarget = rivals;
    /** How many patrol cars cruise among the traffic when nothing is happening. */
    this.patrolTarget = patrols;
    /** 1 to 5 while a pursuit is on: how hard the units drive, and whether they ram. */
    this.heat = 0;
    /** Weather level, 0 dry to 1 a storm. */
    this.weather = 0;
    /** The civilians' horns and their panic in a pursuit (manners.js); `takeSounds` empties it. */
    this.manners = new Manners(seed + 14);
    /** When each civilian last blew its warning horn (`honk`), by id. @type {Map<number, number>} */
    this.honkAt = new Map();
    /**
     * Hooks the Drive sets so units respect the world (the sim stays pure; tests leave them null):
     * `clear(unit, player)` says nothing solid stands between them, `groundAt(x, z, y)` is the
     * road or ground height under a unit driving off its lane.
     * @type {((a: { x: number, y: number, z: number }, b: { x: number, y?: number, z: number }) => boolean) | null}
     */
    this.clear = null;
    /** @type {((x: number, z: number, y: number) => number) | null} */
    this.groundAt = null;
    /** Water surface level at `(x, z)` (inland rivers, lakes, fall pools, or sea level). @type {((x: number, z: number) => number) | null} */
    this.waterLevelAt = null;
    /**
     * The deepest contact of a circle with the world's walls, barriers and posts at height y, or
     * null (`Colliders.probe`). With it set, every car off its lane (a wreck, a unit driving free)
     * hits what it meets instead of passing through it.
     * @type {((x: number, z: number, r: number, y: number) => { nx: number, nz: number, depth: number, px: number, pz: number } | null) | null}
     */
    this.hitWorld = null;
    /** @type {import('../world/breakers.js').Breakers | null} */
    this.breakers = null;
    /**
     * Called when a car touching a static shape for more than a second brakes and waits.
     * @type {((a: Agent) => void) | null}
     */
    this.onStall = null;
    /** Number of times a static world collision hit a civilian hard enough to wreck. @type {number} */
    this.worldWrecks = 0;
    /**
     * Called when a civilian vehicle suffers a severe static world collision (> CIVIL_WRECK_HIT).
     * @type {((a: Agent, hardest: number, hit: any) => void) | null}
     */
    this.onWorldWreck = null;
    /** Where the searching units drive to while the police look for the player. @type {{ x: number, z: number, r: number } | null} */
    this.search = null;
    /**
     * Since the last `takeEvents`: units lost (destroyed or left behind), yen-worthy hits on units,
     * civilians wrecked, and the kind of every unit destroyed (its hit points gone).
     */
    this.lost = 0;
    this.recycled = 0;
    this.wallDestroyed = 0;
    this.bendTicks = 0;
    this.bendSlow = 0;
    this.policeHit = 0;
    /** @type {number[]} */
    /** How fast the player slides along the car they touch, m/s, and on which side of them it is: 1 their left (`collideWithPlayer`). */
    this.rub = { slide: 0, side: 1 };
    /** The cars the player struck in the last `collideWithPlayer`, for the money that flies out of them. @type {{ a: Agent, hit: number }[]} */
    this.struck = [];
    /** When the player last stood. */
    this.stoodAt = -Infinity;
    this.playerHits = [];
    this.civilWrecks = 0;
    /** @type {string[]} */
    /** What the police take for the player while STEALTH hides them: moves like a player, `until` a time, `shown` if one sees it, and the lanes that lead to it. @type {any} */
    this.ghost = null;
    /** The same cars themselves, for what they lose; the Drive empties it. @type {Agent[]} */
    this.fallen = [];
    this.damaged = /** @type {{ id: number, x: number, y: number, z: number, amount: number, totaled: boolean }[]} */ ([]);
    this._damageA = this.damaged;
    this._damageB = /** @type {{ id: number, x: number, y: number, z: number, amount: number, totaled: boolean }[]} */ ([]);
    this._poolA = /** @type {{ id: number, x: number, y: number, z: number, amount: number, totaled: boolean }[]} */ ([]);
    this._poolB = /** @type {{ id: number, x: number, y: number, z: number, amount: number, totaled: boolean }[]} */ ([]);
    this.destroyed = [];
    /** @type {string[]} */
    /** Cars that came apart since the last `takeBreakUps`, and the dice for them: apart from the traffic's own, so a run stays as it was. @type {import('./break-up.js').BreakUp[]} */
    this.breakUps = [];
    this.breakRng = makeRng(77);
    this.selfWrecks = [];
    /** The stations cars were put away at since the last `takeEvents`, for their stock. @type {any[]} */
    this.putAway = [];
    /** @type {{ lane: Lane, s: number }[]} the lanes at the player, refreshed each step while units chase. */
    this.goals = [];
    /** @type {{ lane: Lane, s: number }[]} */
    this.searchGoals = [];
    /** Road id the player is racing on, so traffic stays off it. Null outside a rally. */
    this.rallyRoad = /** @type {string | null} */ (null);
    this.time = 0;
    /** @type {{ t: number, x: number, y: number, z: number, vx: number, vz: number, speed: number, yaw: number }[]} */
    this.playerHistory = [];
    /** Currently ramming unit id and heat-4+ ram schedule. @type {number | null} */
    this.ramUnitId = null;
    /** @type {number | null} */
    this.lastRamUnitId = null;
    this.nextRamAt = 0;
    /** When the sirens next clear their lanes (`giveWay`). */
    this.nextWay = 0;
    /** Per-world-chase ram schedules keyed by chase id. @type {Map<number, { unitId: number | null, lastId: number | null, until: number, nextAt: number }>} */
    this.chaseRam = new Map();
    /** Last time a street racer in a race entered a walk shortcut, keyed by race id. @type {Map<number, number>} */
    this.walkTakenAt = new Map();
    /** Strongest player hit (m/s) on a world-chase unit since the last `WorldChases.step`. */
    this.chaseHit = 0;
    this.nextId = 1;
    this.spawnTimer = 0;
    /** Ways still looked for in this step. */
    this.routesLeft = ROUTES_A_STEP;
    /** @type {Map<Lane, Agent[]>} */
    this.byLane = new Map();
    /** @type {WeakMap<import('./net.js').LightNode, Map<number, { lane: Lane, at: number }[]>>} */
    this.crossCache = new WeakMap();
    // A null net makes a sim with no traffic, for testing orders alone.
    const weights = (net?.lanes ?? []).map((l) => (l.road.walkKind ? 0 : l.length * (CLASS_DENSITY[l.cls] ?? 1) * (l.index === 0 ? 1 : 0.7) * (l.road.def.traffic ? QUARTER_DENSITY : 1)));
    this.laneWeights = weights;
    this.weightSum = weights.reduce((a, b) => a + b, 0);
    /**
     * Every lane cut into PIECE meter pieces, filed in a grid by where they are, so a spawn picks
     * from the lanes around the player and not from the whole island (where most of the city's
     * streets would be too far away to use).
     * @type {Map<number, { lane: Lane, s0: number, x: number, z: number, w: number }[]>}
     */
    this.pieces = new Map();
    const q = { x: 0, z: 0, tx: 0, tz: 1, y: 0 };
    (net?.lanes ?? []).forEach((lane, i) => {
      const w = (weights[i] / Math.max(1, lane.length)) * PIECE;
      if (w <= 0) return;
      for (let s0 = 0; s0 < lane.length; s0 += PIECE) {
        net.sample(lane, Math.min(lane.length, s0 + PIECE / 2), q);
        const key = this.pieceKey(Math.floor(q.x / PIECE_CELL), Math.floor(q.z / PIECE_CELL));
        let list = this.pieces.get(key);
        if (!list) this.pieces.set(key, (list = []));
        list.push({ lane, s0, x: q.x, z: q.z, w });
      }
    });
    this._q = { x: 0, z: 0, tx: 0, tz: 1, y: 0 };
    this._r = { x: 0, z: 0, tx: 0, tz: 1, y: 0 };
  }

  /** @param {number} cx @param {number} cz */
  pieceKey(cx, cz) {
    return cx * 7919 + cz;
  }

  /**
   * A place on a lane between `min` and `max` meters from the player, busier roads more often.
   * @param {{ x: number, z: number }} player @param {number} min @param {number} max
   * @returns {{ lane: Lane, s: number } | null}
   */
  pickNear(player, min, max) {
    const found = [];
    let sum = 0;
    const c0 = Math.floor((player.x - max) / PIECE_CELL);
    const c1 = Math.floor((player.x + max) / PIECE_CELL);
    const r0 = Math.floor((player.z - max) / PIECE_CELL);
    const r1 = Math.floor((player.z + max) / PIECE_CELL);
    for (let cx = c0; cx <= c1; cx++) {
      for (let cz = r0; cz <= r1; cz++) {
        const list = this.pieces.get(this.pieceKey(cx, cz));
        if (!list) continue;
        for (const p of list) {
          const d = Math.hypot(p.x - player.x, p.z - player.z);
          if (d < min - PIECE / 2 || d > max + PIECE / 2) continue;
          found.push(p);
          sum += p.w;
        }
      }
    }
    if (!found.length) return null;
    let t = this.rng.next() * sum;
    for (const p of found) {
      t -= p.w;
      if (t <= 0) return { lane: p.lane, s: Math.min(p.lane.length, p.s0 + this.rng.next() * PIECE) };
    }
    const p = found[found.length - 1];
    return { lane: p.lane, s: p.s0 };
  }

  /** A lane drawn at random, longer and busier roads more often. */
  pickLane() {
    let t = this.rng.next() * this.weightSum;
    for (let i = 0; i < this.net.lanes.length; i++) {
      t -= this.laneWeights[i];
      if (t <= 0) return this.net.lanes[i];
    }
    return this.net.lanes[0];
  }

  /** @param {string} cls */
  pickKind(cls) {
    const w = KINDS.map((k) => (k.onlyNamed ? 0 : k.weights[cls] ?? 1));
    let t = this.rng.next() * w.reduce((a, b) => a + b, 0);
    for (let i = 0; i < KINDS.length; i++) {
      t -= w[i];
      if (t <= 0) return KINDS[i];
    }
    return KINDS[0];
  }

  /** @param {string} cls */
  pickKindNoHeavy(cls) {
    const w = KINDS.map((k) => (k.onlyNamed || k.length > 8 ? 0 : k.weights[cls] ?? 1));
    const sum = w.reduce((a, b) => a + b, 0);
    let t = this.rng.next() * sum;
    for (let i = 0; i < KINDS.length; i++) {
      t -= w[i];
      if (t <= 0) return KINDS[i];
    }
    return KINDS[0];
  }

  /** @param {string} cls @param {import('../world/layout.js').RoadDef['traffic']} traffic */
  pickKindForRoad(cls, traffic) {
    const list = roadTrafficEntries(traffic);
    if (!list.length) return this.pickKindNoHeavy(cls);
    let t = this.rng.next() * list.reduce((a, e) => a + e.weight, 0);
    for (const e of list) {
      t -= e.weight;
      if (t <= 0) return e.kind;
    }
    return list[list.length - 1].kind;
  }

  /** True for a street racer. @param {Agent} a */
  isRival(a) {
    return a.kind.id.startsWith('rv-');
  }

  /**
   * Adds a street racer on one of the fast lanes of Route 1, out of sight of the player.
   * @param {{ x: number, z: number, yaw?: number }} player @param {number} [min] @param {number} [max]
   * @returns {Agent | null}
   */
  spawnRival(player, min = 250, max = 460) {
    const lanes = this.net.lanes.filter((l) => l.cls === 'expressway' && l.index > 0);
    let aheadCount = 0;
    let behindCount = 0;
    for (const a of this.agents) {
      if (!this.isRival(a) || a.mode !== 'drive') continue;
      const dx = a.x - player.x;
      const dz = a.z - player.z;
      const dot = player.yaw !== undefined
        ? dx * Math.sin(player.yaw) + dz * Math.cos(player.yaw)
        : (a.vx !== 0 || a.vz !== 0 ? dx * a.vx + dz * a.vz : dx * Math.sin(a.yaw) + dz * Math.cos(a.yaw));
      if (dot >= 0) aheadCount++;
      else behindCount++;
    }
    const wantAhead = aheadCount < behindCount;
    const wantBehind = behindCount < aheadCount;

    for (let tries = 0; tries < 32; tries++) {
      const lane = this.rng.pick(lanes);
      const s = this.rng.next() * lane.length;
      const q = this.net.sample(lane, s, this._q);
      const dx = q.x - player.x;
      const dz = q.z - player.z;
      const d = Math.hypot(dx, dz);
      if (d < min || d > max || this.crowded(lane, s, 140)) continue;
      const dot = player.yaw !== undefined
        ? dx * Math.sin(player.yaw) + dz * Math.cos(player.yaw)
        : dx * q.tx + dz * q.tz;
      if (tries < 24) {
        if (wantAhead && dot <= 0) continue;
        if (wantBehind && dot >= 0) continue;
      }
      const w = RIVALS.map((k) => k.weights.expressway ?? 1);
      let t = this.rng.next() * w.reduce((a, b) => a + b, 0);
      let kind = RIVALS[0];
      for (let i = 0; i < RIVALS.length; i++) {
        t -= w[i];
        if (t <= 0) {
          kind = RIVALS[i];
          break;
        }
      }
      const factor = this.rng.range(kind.speed[0], kind.speed[1]);
      const a = /** @type {Agent} */ ({
        id: this.nextId++, kind, paint: this.rng.pick(kind.paint), lane, s, speed: racerPace(/** @type {any} */ ({ id: this.nextId }), lane), factor,
        x: q.x, y: q.y, z: q.z, yaw: Math.atan2(q.tx, q.tz), vx: 0, vz: 0, yawRate: 0,
        ex: 0, ez: 0, cap: Infinity, capUntil: 0, plan: null, end: null,
        changeDuration: 0, changeTimer: 0,
        mode: 'drive', age: 0, wreckAge: 0, laneHold: 0, duel: false, signal: 0, signalTimer: 0, signalTarget: null,
        nextChange: this.rng.range(0, CHANGE_EVERY), inertia: kind.mass * (kind.length ** 2 + kind.width ** 2) / 12,
        brake: 0, fade: 1,
      });
      this.choose(a);
      this.agents.push(a);
      return a;
    }
    return null;
  }

  /**
   * The nearest street racer within `range` meters of the player: the agent, its distance
   * and whether it is ahead of the car.
   * @param {{ x: number, z: number, yaw?: number }} player @param {number} range
   * @param {boolean} [sameWay] leaves out who comes the other way
   * @param {(a: Agent, distance: number, ahead: boolean) => boolean} [fits]
   */
  nearestRival(player, range = 250, sameWay = false, fits = () => true) {
    const yaw = player.yaw ?? 0;
    let best = null;
    let ahead = false;
    let bd = range;
    for (const a of this.agents) {
      if (!this.isRival(a) || a.mode !== 'drive' || a.hunts) continue;
      if (sameWay && Math.cos(a.yaw - (player.yaw ?? 0)) <= 0) continue;
      const d = Math.hypot(a.x - player.x, a.z - player.z);
      const front = (a.x - player.x) * Math.sin(yaw) + (a.z - player.z) * Math.cos(yaw) > 0;
      if (d < bd && fits(a, d, front)) {
        bd = d;
        best = a;
        ahead = front;
      }
    }
    return best && { agent: best, distance: bd, ahead };
  }

  /**
   * Adds one agent on a random lane at a random spot between `min` and `max` meters from
   * the player, if there is room. Returns it, or null.
   * @param {{ x: number, z: number }} player @param {number} min @param {number} max
   * @returns {Agent | null}
   */
  spawn(player, min, max) {
    for (let tries = 0; tries < 16; tries++) {
      const pick = max < 1e6 ? this.pickNear(player, min, max) : null;
      const lane = pick ? pick.lane : this.pickLane();
      const s = pick ? pick.s : this.rng.next() * lane.length;
      if (this.rallyRoad && lane.road.id === this.rallyRoad) continue;
      const q = this.net.sample(lane, s, this._q);
      const d = Math.hypot(q.x - player.x, q.z - player.z);
      if (d < min || d > max) continue;
      if (lane.road.def.spur || lane.road.def.chute || lane.road.def.ford || lane.road.walkKind || s > (lane.out ?? Infinity) || this.crowded(lane, s, 30)) continue;
      // Nor in a crossing somebody else is driving through.
      if (this.agents.some((o) => o.lane?.road !== lane.road && Math.hypot(o.x - q.x, o.z - q.z) < CROSS_ROOM && Math.abs(o.y - q.y) < 3)) continue;
      const kind = lane.road.def.traffic?.length ? this.pickKindForRoad(lane.cls, lane.road.def.traffic) : this.pickKind(lane.cls);
      if (kind.length > 12 && keepsOff(lane)) continue;
      const [lo, hi] = kind.speed;
      const factor = this.rng.range(lo, hi);
      // Before the end of a road no faster than it can brake: one that began at full speed ran straight on over a T.
      const stops = lane.closed || lane.cls === 'expressway' || lane.cls === 'ramp' ? Infinity : 4 + Math.sqrt(6 * Math.max(0, lane.length - s - 10));
      const a = /** @type {Agent} */ ({
        id: this.nextId++, kind, paint: this.rng.pick(kind.paint), lane, s, speed: Math.min(stops, lane.limit * factor * 0.9), factor,
        x: q.x, y: q.y, z: q.z, yaw: Math.atan2(q.tx, q.tz), vx: 0, vz: 0, yawRate: 0,
        ex: 0, ez: 0, cap: Infinity, capUntil: 0, plan: null, end: null,
        changeDuration: 0, changeTimer: 0,
        mode: 'drive', age: 0, wreckAge: 0, laneHold: 0, duel: false, signal: 0, signalTimer: 0, signalTarget: null,
        nextChange: this.rng.range(0, CHANGE_EVERY), inertia: kind.mass * (kind.length ** 2 + kind.width ** 2) / 12,
        brake: 0, fade: 1,
      });
      this.choose(a);
      this.agents.push(a);
      return a;
    }
    return null;
  }

  /**
   * True when another agent is within `gap` meters of s on the lane, a racer within `racerGap`: far for a car that appears there, near for one that turns in.
   * @param {Lane} lane @param {number} s @param {number} gap @param {number} [racerGap]
   */
  crowded(lane, s, gap, racerGap = 140) {
    for (const o of this.agents) {
      if (o.astray) continue;
      const isSameLane = o.lane === lane;
      const isChangingNear = o.changeDuration > 0 && o.lane && o.lane.road === lane.road && o.lane.dir === lane.dir;
      if (!isSameLane && !isChangingNear) continue;
      let d = Math.abs(o.s - s);
      if (lane.closed) d = Math.min(d, lane.length - d);
      const reqGap = this.isRival(o) ? racerGap : gap;
      if (d < reqGap) return true;
    }
    return false;
  }

  /** Fills the roads around the player at the start. @param {{ x: number, z: number }} player */
  populate(player) {
    for (let i = 0; i < this.target * 8 && this.countCivilians() < this.target; i++) this.spawn(player, 70, SPAWN_MAX);
    for (let i = 0; i < this.rivalTarget * 8 && this.countRivals() < this.rivalTarget; i++) this.spawnRival(player, 250, 460);
  }

  /**
   * Spawns one police unit of `kindId` on a lane between `min` and `max` meters from the player,
   * the way the motor pool sends one out. With `reach`, only where a route of at most that many
   * meters leads to the player (so backup never starts on the far carriageway of Route 1).
   * Returns the agent, or null if there was no room.
   * @param {{ x: number, z: number, y?: number }} player @param {string} kindId @param {number} min @param {number} max
   * @param {number} [reach]
   * @returns {Agent | null}
   */
  spawnUnit(player, kindId, min, max, reach = 0) {
    const goals = reach ? this.net.lanesAt(player.x, player.z, (player.y ?? -Infinity) + 0.5, 40) : [];
    if (reach && !goals.length) reach = 0;
    const kind = UNIT_BY_ID.get(kindId) || UNIT_BY_ID.get('police');
    for (let tries = 0; tries < 16; tries++) {
      const pick = this.pickNear(player, min, max);
      const lane = pick ? pick.lane : this.pickLane();
      const s = pick ? pick.s : this.rng.next() * lane.length;
      if (this.rallyRoad && lane.road.id === this.rallyRoad) continue;
      if (lane.road.def.spur || lane.road.walkKind || !mayTake(kind, lane.road.def)) continue;
      const q = this.net.sample(lane, s, this._q);
      const d = Math.hypot(q.x - player.x, q.z - player.z);
      if (d < min || d > max) continue;
      // As near as a civilian may appear, no patrol does where the player looks.
      if (this.crowded(lane, s, 30) || (d < SPAWN_MIN && this.watched(q, player))) continue;
      if (reach && !this.net.route(lane, s, goals, { maxCost: reach, uturn: UTURN_COST, chutes: canTakeChute(kind), alleys: canTakeAlley(kind), fords: canTakeChute(kind), walks: canTakeWalk(kind) })) continue;
      const factor = this.rng.range(kind.speed[0], kind.speed[1]);
      const a = /** @type {Agent} */ ({
        id: this.nextId++, kind, paint: this.rng.pick(kind.paint), lane, s, speed: lane.limit * factor * 0.9, factor,
        x: q.x, y: q.y, z: q.z, yaw: Math.atan2(q.tx, q.tz), vx: 0, vz: 0, yawRate: 0,
        ex: 0, ez: 0, cap: Infinity, capUntil: 0, plan: null, end: null,
        changeDuration: 0, changeTimer: 0,
        mode: 'drive', age: 0, wreckAge: 0, laneHold: 0, duel: false, signal: 0, signalTimer: 0, signalTarget: null,
        nextChange: this.rng.range(0, CHANGE_EVERY), inertia: kind.mass * (kind.length ** 2 + kind.width ** 2) / 12,
        brake: 0, fade: 1, pursuit: false,
      });
      this.initUnit(a);
      this.choose(a);
      this.agents.push(a);
      return a;
    }
    return null;
  }

  /** Applies current heat tier and scaled HP to a freshly spawned police unit. @param {Agent} a */
  initUnit(a) {
    if (!isUnit(a.kind)) return;
    a.tier = unitTier(a.kind, this.heat);
    a.maxHp = unitMaxHp(a.kind, this.heat);
    a.hp = a.maxHp;
  }

  /** Upgrades live base police units when pursuit heat climbs into a higher tier. */
  syncUnitTiers() {
    if (this.heat < 6) return;
    for (const a of this.agents) {
      // An undercover car looks like any other until it comes out.
      if (!isUnit(a.kind) || a.destroyed || a.undercover || a.mode === 'wreck') continue;
      const next = unitTier(a.kind, this.heat);
      if (next <= (a.tier ?? 0)) continue;
      const oldMax = a.maxHp ?? a.kind.hp ?? 100;
      const newMax = unitMaxHp(a.kind, this.heat);
      const frac = oldMax > 0 ? Math.max(0, Math.min(1, (a.hp ?? oldMax) / oldMax)) : 1;
      a.tier = next;
      a.maxHp = newMax;
      a.hp = Math.round(newMax * frac);
    }
  }

  /**
   * A street racer out of sight who comes for the player as a police car does: by the lanes, then straight at them, and rams.
   * @param {{ x: number, z: number, y?: number }} player @param {number} min @param {number} max
   * @returns {Agent | null}
   */
  spawnHunter(player, min, max) {
    // Where few lanes are near, few of its tries find one; then from anywhere near, for a hunter knows the way.
    const a = this.spawnUnit(player, 'police-fast', min, max, max * 2.5) ?? this.spawnUnit(player, 'police-fast', min, max);
    if (!a) return null;
    const kind = this.rng.pick(RIVALS);
    a.kind = /** @type {any} */ ({ ...kind, top: HUNTER_TOP, rams: true });
    a.paint = this.rng.pick(kind.paint);
    a.inertia = kind.mass * (kind.length ** 2 + kind.width ** 2) / 12;
    a.hunts = true;
    // What the police car had is not a racer's.
    a.tier = 0;
    a.hp = a.maxHp = 100;
    a.pursuit = 'chase';
    return a;
  }

  /** A hunter lets go and drives on as anybody. @param {Agent} a */
  callOff(a) {
    a.hunts = false;
    a.pursuit = false;
    a.hostile = 0;
    a.leave = true;
  }

  /**
   * Spawns a police unit of `kindId` directly on a chosen lane spot at `speed` m/s (capped at
   * `spot.cap` or its kind's top speed).
   * @param {string} kindId @param {{ lane: Lane, s: number, speed?: number, cap?: number }} spot
   * @returns {Agent | null}
   */
  spawnUnitOn(kindId, spot) {
    const { lane, s } = spot;
    const kind = UNIT_BY_ID.get(kindId) || UNIT_BY_ID.get('police');
    const q = this.net.sample(lane, s, this._q);
    const factor = this.rng.range(kind.speed[0], kind.speed[1]);
    const top = spot.cap ?? ((kind.top ?? 160) / 3.6);
    const speed = Math.min(top, Math.max(0, spot.speed ?? lane.limit));
    const a = /** @type {Agent} */ ({
      id: this.nextId++, kind, paint: this.rng.pick(kind.paint), lane, s, speed, factor,
      x: q.x, y: q.y, z: q.z, yaw: Math.atan2(q.tx, q.tz), vx: q.tx * speed, vz: q.tz * speed, yawRate: 0,
      ex: 0, ez: 0, cap: Infinity, capUntil: 0, plan: null, end: null,
      changeDuration: 0, changeTimer: 0,
      mode: 'drive', age: 0, wreckAge: 0, laneHold: 0, duel: false, signal: 0, signalTimer: 0, signalTarget: null,
      nextChange: this.rng.range(0, CHANGE_EVERY), inertia: kind.mass * (kind.length ** 2 + kind.width ** 2) / 12,
      brake: 0, fade: 1, pursuit: false,
    });
    this.initUnit(a);
    this.choose(a);
    this.agents.push(a);
    return a;
  }

  /**
   * Spawns a chasing police unit at a helicopter drop spot with a short landing bounce during
   * which it stays stationary for an ahead drop or rolls forward at `at.speed` for a running drop.
   * @param {string} kindId @param {{ x: number, y: number, z: number, yaw: number, lane?: Lane, s?: number, speed?: number }} at
   * @returns {Agent | null}
   */
  spawnDropped(kindId, at) {
    const kind = UNIT_BY_ID.get(kindId) || UNIT_BY_ID.get('police');
    const y = this.groundAt ? this.groundAt(at.x, at.z, at.y) : at.y;
    const loc = (at.lane && at.s !== undefined ? { lane: at.lane, s: at.s } : null)
      || this.net.locate(at.x, at.z, at.yaw, y + 0.5, 6)
      || this.net.lanesAt(at.x, at.z, y + 0.5, 6)[0]
      || (this.net.lanes[0] ? { lane: this.net.lanes[0], s: 0 } : null);
    if (!loc) return null;
    const factor = this.rng.range(kind.speed[0], kind.speed[1]);
    const speed = Math.max(0, at.speed ?? 0);
    const vx = Math.sin(at.yaw) * speed;
    const vz = Math.cos(at.yaw) * speed;
    const a = /** @type {Agent} */ ({
      id: this.nextId++, kind, paint: this.rng.pick(kind.paint), lane: loc.lane, s: loc.s, speed, factor,
      x: at.x, y, z: at.z, yaw: at.yaw, vx, vz, yawRate: 0,
      ex: 0, ez: 0, cap: Infinity, capUntil: 0, plan: null, end: null,
      changeDuration: 0, changeTimer: 0,
      mode: 'drive', age: 0, wreckAge: 0, laneHold: 0, duel: false, signal: 0, signalTimer: 0, signalTarget: null,
      nextChange: this.rng.range(0, CHANGE_EVERY), inertia: kind.mass * (kind.length ** 2 + kind.width ** 2) / 12,
      brake: speed > 0 ? 0 : 1, fade: 1, pursuit: 'chase', free: true, landTime: LAND_TIME, landY: 0, dropped: true,
    });
    this.initUnit(a);
    this.choose(a);
    this.agents.push(a);
    return a;
  }

  /**
   * The lane spot to drive to from a point just off the road, like a station car bay: out along
   * the nose (which faces the street) until the road's lanes are found, the nearest sample first.
   * @param {number} x @param {number} y @param {number} z @param {number} yaw
   * @returns {{ x: number, y: number, z: number, lane: Lane, s: number } | null}
   */
  roadOut(x, y, z, yaw) {
    for (let step = 0; step <= 64; step += 4) {
      const px = x + Math.sin(yaw) * step;
      const pz = z + Math.cos(yaw) * step;
      let exit = null;
      let bd = Infinity;
      for (const c of this.net.lanesAt(px, pz, y + 0.5, 32)) {
        const q = this.net.sample(c.lane, c.s, this._q);
        const d = Math.hypot(q.x - x, q.z - z);
        if (d < bd) {
          bd = d;
          exit = { x: q.x, y: q.y, z: q.z, lane: c.lane, s: c.s };
        }
      }
      if (exit) return exit;
    }
    return null;
  }

  /**
   * Spawns a police unit standing in one of a station's car bays (`lotBays`), to drive out to the
   * road and on to the player like any other unit. Null when no lane runs near the bay.
   * @param {string} kindId @param {{ x: number, y: number, z: number, yaw: number }} bay
   * @returns {Agent | null}
   */
  spawnUnitFrom(kindId, bay) {
    const exit = this.roadOut(bay.x, bay.y, bay.z, bay.yaw);
    if (!exit) return null;
    const kind = UNIT_BY_ID.get(kindId) || UNIT_BY_ID.get('police');
    const factor = this.rng.range(kind.speed[0], kind.speed[1]);
    const a = /** @type {Agent} */ ({
      id: this.nextId++, kind, paint: this.rng.pick(kind.paint), lane: exit.lane, s: exit.s, speed: 0, factor,
      x: bay.x, y: bay.y, z: bay.z, yaw: bay.yaw, vx: 0, vz: 0, yawRate: 0,
      ex: 0, ez: 0, cap: Infinity, capUntil: 0, plan: null, end: null,
      changeDuration: 0, changeTimer: 0,
      mode: 'drive', age: 0, wreckAge: 0, laneHold: 0, duel: false, signal: 0, signalTimer: 0, signalTarget: null,
      nextChange: 0, inertia: kind.mass * (kind.length ** 2 + kind.width ** 2) / 12,
      brake: 0, fade: 1, pursuit: false, exit, deploying: true,
    });
    this.initUnit(a);
    this.agents.push(a);
    return a;
  }

  /**
   * Parks a roadblock unit at a spot planned by `planRoadblock`, across the road.
   * @param {string} kindId @param {{ x: number, y: number, z: number, yaw: number }} spot @param {Lane} lane @param {number} s
   * @returns {Agent}
   */
  spawnParked(kindId, spot, lane, s) {
    const kind = UNIT_BY_ID.get(kindId) || UNIT_BY_ID.get('police');
    let targetLane = lane;
    let targetS = s;
    if (lane && lane.road) {
      const siblings = (this.net.byRoad.get(lane.road.id) || []).filter((l) => l.dir === lane.dir);
      let bestD = Infinity;
      for (const l of siblings) {
        const q = this.net.sample(l, s, this._q);
        const d = Math.hypot(q.x - spot.x, q.z - spot.z);
        if (d < bestD) {
          bestD = d;
          targetLane = l;
        }
      }
    }
    const a = /** @type {Agent} */ ({
      id: this.nextId++, kind, paint: this.rng.pick(kind.paint), lane: targetLane, s: targetS, speed: 0, factor: 1,
      x: spot.x, y: spot.y, z: spot.z, yaw: spot.yaw, vx: 0, vz: 0, yawRate: 0,
      ex: 0, ez: 0, cap: Infinity, capUntil: 0, plan: null, end: null,
      changeDuration: 0, changeTimer: 0,
      mode: 'parked', age: 0, wreckAge: 0, laneHold: 0, duel: false, signal: 0, signalTimer: 0, signalTarget: null,
      nextChange: 0, inertia: kind.mass * (kind.length ** 2 + kind.width ** 2) / 12,
      brake: 1, fade: 1, pursuit: false,
    });
    this.initUnit(a);
    this.agents.push(a);
    return a;
  }

  /**
   * Spawns a roadblock barrier obstacle that is solid to traffic and the player.
   * @param {{ x: number, y: number, z: number, yaw: number, w: number, index?: number }} spot
   * @param {Lane} lane
   * @param {number} s
   * @returns {Agent}
   */
  spawnBarrier(spot, lane, s) {
    const kind = BARRIER_KIND;
    let targetLane = lane;
    let targetS = s;
    if (lane && lane.road) {
      const siblings = (this.net.byRoad.get(lane.road.id) || []).filter((l) => l.dir === lane.dir);
      let bestD = Infinity;
      for (const l of siblings) {
        const q = this.net.sample(l, s, this._q);
        const d = Math.hypot(q.x - spot.x, q.z - spot.z);
        if (d < bestD) {
          bestD = d;
          targetLane = l;
        }
      }
    }
    const a = /** @type {Agent} */ ({
      id: this.nextId++, kind, paint: kind.paint[0], lane: targetLane, s: targetS, speed: 0, factor: 1,
      x: spot.x, y: spot.y, z: spot.z, yaw: spot.yaw, vx: 0, vz: 0, yawRate: 0,
      ex: 0, ez: 0, cap: Infinity, capUntil: 0, plan: null, end: null,
      changeDuration: 0, changeTimer: 0,
      mode: 'parked', age: 0, wreckAge: 0, laneHold: 0, duel: false, signal: 0, signalTimer: 0, signalTarget: null,
      nextChange: 0, inertia: kind.mass * (kind.length ** 2 + kind.width ** 2) / 12,
      brake: 1, fade: 1, pursuit: false, barrier: true, knockAge: 0, flattened: false,
    });
    this.agents.push(a);
    return a;
  }

  /** Puts a car nobody sits in where it is parked (`parked.js`): solid, dark, on no lane. @param {import('./parked.js').Slot} spot @returns {Agent} */
  spawnEmpty({ kind, paint, x, y, z, yaw }) {
    const a = /** @type {Agent} */ ({
      id: this.nextId++, kind, paint, lane: this.net.lanes[0], s: 0, speed: 0, factor: 1, x, y, z, yaw, vx: 0, vz: 0, yawRate: 0,
      ex: 0, ez: 0, cap: Infinity, capUntil: 0, plan: null, end: null, changeDuration: 0, changeTimer: 0,
      mode: 'parked', age: 0, wreckAge: 0, laneHold: 0, duel: false, signal: 0, signalTimer: 0, signalTarget: null,
      nextChange: 0, inertia: kind.mass * (kind.length ** 2 + kind.width ** 2) / 12, brake: -1, fade: 1, pursuit: false, empty: true,
    });
    this.agents.push(a);
    return a;
  }

  /**
   * Parks an undercover car dark in a lay-by, reusing `spawnParked`.
   * @param {string} kindId @param {{ x: number, y: number, z: number, yaw: number }} spot @param {Lane} lane @param {number} s
   * @returns {Agent}
   */
  spawnUndercover(kindId, spot, lane, s) {
    const a = this.spawnParked(kindId, spot, lane, s);
    a.undercover = true;
    a.tier = 0;
    a.brake = 0;
    a.stallTime = 1;
    return a;
  }

  /**
   * Brings a parked undercover unit into the pursuit: clears its dark state and starts a straight
   * pull-out along the lay-by before normal `stepChase`.
   * @param {Agent} a @param {boolean} [rammed]
   */
  launchUndercover(a, rammed = false) {
    const yaw = a.yaw;
    a.undercover = false;
    a.stallTime = 0;
    if (!a.destroyed) a.pursuit = 'chase';
    if (!rammed && a.mode === 'parked') {
      a.mode = 'drive';
      a.free = true;
      a.pullout = { yaw, dist: 0 };
    }
  }

  /**
   * Sets every unit to chase, search or patrol. Parked units stay parked unless `unpark`. With
   * `keep`, units past that many go home (`leave`). With `recruit` false, units that were not in
   * the chase stay on patrol: the resupply holds one car on the player and pulls no patrol in.
   * @param {false | 'chase' | 'search'} mode @param {{ keep?: number, recruit?: boolean, unpark?: boolean }} [opts]
   */
  command(mode, { keep = Infinity, recruit = true, unpark = false } = {}) {
    let n = 0;
    for (const a of this.agents) {
      if (!isUnit(a.kind) || a.mode === 'wreck' || a.chase) continue;
      if (a.mode === 'parked') {
        if (a.undercover) continue;
        if (!unpark && mode) continue;
        a.mode = 'drive';
        a.free = true;
      }
      if (a.leave) continue;
      // While the resupply holds the chase, patrols and tails stay out of it entirely.
      if (mode && !recruit && !a.pursuit) continue;
      if (++n > keep) {
        if (mode && !a.pursuit) continue;
        a.leave = true;
        a.pursuit = false;
        a.pullout = null;
        continue;
      }
      // A pursuit of the player comes first: any racer chase is dropped.
      if (mode && a.quarry) this.endTail(a);
      a.pursuit = mode;
      if (!mode) a.pullout = null;
      if (!mode && a.free) this.rejoin(a);
    }
  }

  /** What happened to the units and the traffic since the last call, for the police. */
  takeEvents() {
    const out = {
      lost: this.lost, recycled: this.recycled, wallDestroyed: this.wallDestroyed,
      bendTicks: this.bendTicks, bendSlow: this.bendSlow,
      policeHit: this.policeHit, playerHits: this.playerHits, civilWrecks: this.civilWrecks,
      destroyed: this.destroyed, selfWrecks: this.selfWrecks, putAway: this.putAway,
    };
    this.lost = 0;
    this.recycled = 0;
    this.wallDestroyed = 0;
    this.bendTicks = 0;
    this.bendSlow = 0;
    this.policeHit = 0;
    this.playerHits = [];
    this.civilWrecks = 0;
    this.destroyed = [];
    this.selfWrecks = [];
    this.putAway = [];
    return out;
  }

  /** The cars that came apart since the last call, for the parts on the road and the fire. */
  takeBreakUps() {
    const out = this.breakUps;
    this.breakUps = [];
    return out;
  }

  /** A car done for: crushed, on what wheels are left. @param {Agent} a @param {boolean} blast */
  ruin(a, blast) {
    if (a.totaled || a.barrier) return;
    this.breakUps.push(breakUp(a, this.breakRng.next, blast));
  }

  /**
   * STEALTH: whoever is not nearer than `near` m loses the player and goes after a car that is not there, for as long as this is called. The Drive moves that
   * car (`ghost`). True when a police car or a racer is so near that it sees them.
   * @param {{ x: number, y?: number, z: number }} player @param {number} near
   */
  veil(player, near) {
    let seen = false;
    for (const a of this.agents) {
      if (!isUnit(a.kind) && !this.isRival(a) && !a.hunts) continue;
      // Not from the deck above, nor through a house.
      const sees = near > 0 && a.mode !== 'wreck' && Math.hypot(a.x - player.x, a.z - player.z) <= near && Math.abs(a.y - (player.y ?? a.y)) < 6 && (!this.clear || this.clear(a, player));
      seen ||= sees;
      a.ghostUntil = sees ? 0 : this.time + 0.2;
    }
    return seen;
  }

  /** @param {Agent} a */
  fooled(a) {
    return !!this.ghost && this.time < (a.ghostUntil ?? 0);
  }

  /**
   * A car on oil at speed loses its grip: it spins, and its driver catches it, or does not. True when it went.
   * @param {Agent} a @param {number} k how oily, 0 to 1 @param {boolean} [drip] only what an exhaust dripped: it slides for a second and does not turn round
   */
  slip(a, k, drip = false) {
    if (a.mode !== 'drive' || a.barrier || a.speed < 9 || this.time < (a.slipAt ?? -9) + (this.time < (a.oilSpin ?? 0) ? 2.6 : 5)) return false;
    a.slipAt = this.time;
    a.mode = 'knocked';
    a.knockAge = 0;
    a.curve = null;
    a.changeFromLane = null;
    a.changeDuration = 0;
    a.man = null;
    a.ex = a.ez = 0;
    a.vx = Math.sin(a.yaw) * a.speed;
    a.vz = Math.cos(a.yaw) * a.speed;
    a.yawRate += (this.breakRng.next() < 0.5 ? -1 : 1) * (drip ? 0.35 : 0.9 + 1.9 * k * this.breakRng.next());
    return true;
  }

  /**
   * A car runs over a spike strip: its tires go, it spins, and from there it only limps. True when it was hit.
   * Base police units at tier 2+ (heats 8 to 10) lose no speed to spikes.
   * @param {Agent} a @param {{ x: number, z: number, nx: number, nz: number, len: number }} strip
   */
  spike(a, strip) {
    if (a.mode !== 'drive' || a.barrier || a.wheels || a.speed < 3) return false;
    if (spikeImmune(a.kind, this.heat, a.tier)) return false;
    flatten(a, strip);
    this.slip(a, 0.6);
    return true;
  }

  /** The horns and the screeching tires since the last call, for the audio. */
  takeSounds() {
    return this.manners.take();
  }

  /** Every live police unit. @returns {Agent[]} */
  units() {
    return this.agents.filter((a) => isUnit(a.kind));
  }

  /** How many police units are alive. */
  countUnits() {
    let n = 0;
    for (const a of this.agents) if (isUnit(a.kind)) n++;
    return n;
  }

  /** The police units within `range` of the player, nearest first. @param {{ x: number, z: number }} player @param {number} range */
  unitsNear(player, range) {
    return this.units()
      .map((a) => ({ agent: a, d: Math.hypot(a.x - player.x, a.z - player.z) }))
      .filter((u) => u.d < range)
      .sort((p, q) => p.d - q.d);
  }

  /** Points a racing car along its route's next link, matching sibling lanes on the same carriageway. @param {Agent} a */
  chooseRace(a) {
    const race = /** @type {NonNullable<Agent['race']>} */ (a.race);
    const legs = race.route.legs;
    if (a.lane.road.walkKind) {
      if (race.walk?.exit) {
        if (race.walk.exit.kind === 'end' || race.walk.exit.at >= a.lane.length - 1) {
          a.plan = null;
          a.end = race.walk.exit;
        } else {
          a.plan = race.walk.exit;
          a.end = null;
        }
        return;
      }
      const to = legsTo(race.route, race.at);
      for (const exit of [...a.lane.ends, ...a.lane.mids]) {
        for (let k = race.at; k < to; k++) {
          if (exit.lane.road === legs[k].lane.road && exit.lane.dir === legs[k].lane.dir) {
            if (exit.kind === 'end' || exit.at >= a.lane.length - 1) {
              a.plan = null;
              a.end = exit;
            } else {
              a.plan = exit;
              a.end = null;
            }
            return;
          }
        }
      }
      this.chooseEnd(a);
      return;
    }
    if (race.walk) {
      race.at = Math.max(race.at, race.walk.targetAt);
      race.walk = null;
    }
    let idx = Math.min(Math.max(0, race.at), legs.length - 1);
    const to = legsTo(race.route, idx);
    while (idx < to && (legs[idx].lane.road !== a.lane.road || legs[idx].lane.dir !== a.lane.dir)) idx++;
    if (idx >= to) {
      this.chooseDefault(a);
      return;
    }
    race.at = idx;
    const leg = legs[idx];
    const next = legs[idx + 1];
    a.plan = null;
    if (!next) {
      this.chooseEnd(a);
      this.maybeRaceWalk(a);
      return;
    }
    const wantRoad = next.lane.road;
    const wantDir = next.lane.dir;
    const isMid = leg.toS < leg.lane.length - 1 && !!leg.link && leg.link.kind !== 'end';
    if (isMid) {
      let best = null;
      let bestDiff = Infinity;
      for (const m of a.lane.mids) {
        if (m.lane.road !== wantRoad || m.lane.dir !== wantDir || m.at < a.s - 2) continue;
        const diff = Math.abs(m.at - leg.toS);
        if (diff < bestDiff) {
          bestDiff = diff;
          best = m;
        }
      }
      if (best) {
        a.plan = best;
        a.end = null;
        this.maybeRaceWalk(a);
        return;
      }
    }
    const end = a.lane.ends.find((e) => e.lane.road === wantRoad && e.lane.dir === wantDir) || null;
    if (end) {
      a.end = end;
      this.maybeRaceWalk(a);
      return;
    }
    const fallbackMid = a.lane.mids.find((m) => m.lane.road === wantRoad && m.lane.dir === wantDir && m.at >= a.s - 2) || null;
    if (fallbackMid) {
      a.plan = fallbackMid;
      a.end = null;
      this.maybeRaceWalk(a);
      return;
    }
    this.chooseDefault(a);
  }

  /**
   * Offers an approaching walk shortcut to a street racer: taken 1 time in 3 when saving at least
   * 60 m, and never two cars within 1 second of each other.
   * @param {Agent} a
   */
  maybeRaceWalk(a) {
    const race = a.race;
    if (!race || race.done || a.lane.road.walkKind || a.plan?.lane.road.walkKind || a.end?.lane.road.walkKind) return;
    const rolled = race.rolledWalks ?? (race.rolledWalks = new Set());
    for (const link of [...a.lane.mids, ...a.lane.ends]) {
      const walkRoad = link.lane.road;
      if (!walkRoad.walkKind) continue;
      const dist = link.at - a.s;
      if (dist < 10 || dist > 140) continue;
      const key = `${a.lane.road.id}:${walkRoad.id}`;
      if (rolled.has(key)) continue;
      const sc = walkShortcut(race.route, race.at, link);
      if (!sc) continue;
      rolled.add(key);
      if (this.rng.next() >= 1 / 3) continue;
      const last = this.walkTakenAt.get(race.id) ?? -Infinity;
      const eta = this.time + dist / Math.max(6, a.speed);
      if (eta - last < 1.0) continue;
      const clash = this.agents.some((o) => o !== a && o.race?.id === race.id && o.race.walk && Math.abs((o.race.walk.eta ?? -Infinity) - eta) < 1.0);
      if (clash) continue;
      race.walk = { ...sc, eta };
      if (link.kind === 'end') {
        a.plan = null;
        a.end = link;
      } else {
        a.plan = link;
      }
      return;
    }
  }

  /** @param {Agent} a */
  chooseEnd(a) {
    a.end = null;
    const isLong = a.kind.length > 12;
    const stay = !!a.kind.stayOnTraffic;
    const ends = a.lane.ends.filter((e) => (!isLong || !keepsOff(e.lane)) && (!stay || allowsKind(e.lane, a.kind.id)) && mayTake(a.kind, e.lane.road.def) && (!e.lane.road.walkKind || a.pursuit || a.quarry));
    if (ends.length) {
      let t = this.rng.next() * ends.reduce((x, e) => x + e.weight, 0);
      a.end = ends[ends.length - 1];
      for (const e of ends) {
        t -= e.weight;
        if (t <= 0) {
          a.end = e;
          break;
        }
      }
    }
  }

  /** @param {Agent} a */
  chooseDefault(a) {
    a.plan = null;
    const isLong = a.kind.length > 12;
    const stay = !!a.kind.stayOnTraffic;
    // Street racers stay on the loop.
    for (const m of this.isRival(a) ? [] : a.lane.mids) {
      if (m.at <= a.s) continue;
      if (isLong && keepsOff(m.lane)) continue;
      if (stay && !allowsKind(m.lane, a.kind.id)) continue;
      if (!mayTake(a.kind, m.lane.road.def)) continue;
      if (this.rng.chance(m.weight)) {
        a.plan = m;
        break;
      }
    }
    this.chooseEnd(a);
  }

  /** Picks this agent's turn off the lane and what happens at its end. @param {Agent} a */
  choose(a) {
    if (a.race && !a.race.done) {
      this.chooseRace(a);
      return;
    }
    this.chooseDefault(a);
  }

  /**
   * One step. `player` is the car being driven, so traffic can see it.
   * @param {number} dt @param {{ x: number, y?: number, z: number, speed: number, vx?: number, vz?: number, yaw?: number }} player
   * @param {number} [weather]
   */
  update(dt, player, weather = this.weather) {
    if (weather !== undefined) this.weather = weather;
    this.time += dt;
    this.syncUnitTiers();
    this.routesLeft = ROUTES_A_STEP;
    const pvx = player.vx ?? (player.speed !== undefined && player.yaw !== undefined ? Math.sin(player.yaw) * player.speed : 0);
    const pvz = player.vz ?? (player.speed !== undefined && player.yaw !== undefined ? Math.cos(player.yaw) * player.speed : 0);
    this.playerHistory.push({
      t: this.time,
      x: player.x,
      y: player.y ?? 0,
      z: player.z,
      vx: pvx,
      vz: pvz,
      speed: player.speed ?? 0,
      yaw: player.yaw ?? 0,
    });
    while (this.playerHistory.length > 1 && this.playerHistory[0].t < this.time - 2.0) {
      this.playerHistory.shift();
    }
    this.sortLanes();
    /** Where the player is on the lanes. */
    this.playerOn = this.net.locate(player.x, player.z, player.yaw ?? 0, (player.y ?? 0) + 0.5);
    const { playerOn: on } = this;
    /** Whether the player stands in the way for no reason a driver can see: not at a red light. */
    this.playerParked = (player.speed ?? 0) < 0.5 && !on?.lane.stops.some((st) => st.node && st.s > on.s && st.s < on.s + 40 && lightState(st.node, st.axis, this.time) !== 'green');
    let chasing = false;
    let searching = false;
    for (const a of this.agents) {
      if (a.pursuit === 'search') searching = true;
      else if (a.pursuit) chasing = true;
    }
    if (chasing) {
      this.goals = this.net.lanesAt(player.x, player.z, (player.y ?? -Infinity) + 0.5, 40);
      this.assignSlots(player);
    } else {
      this.ramUnitId = null;
      for (const a of this.agents) {
        a.slotId = null;
        a.ramUntil = 0;
      }
    }
    if (this.time >= this.nextWay) {
      this.nextWay = this.time + SIREN.every;
      this.giveWay(player);
    }
    if (searching && this.search) this.searchGoals = this.net.lanesAt(this.search.x, this.search.z, -Infinity, 60);
    for (const a of this.agents) {
      a.age += dt;
      a.still = a.mode === 'drive' && a.speed < 0.3 ? (a.still || 0) + dt : 0;
      if (a.landTime && a.landTime > 0) {
        a.landTime = Math.max(0, a.landTime - dt);
        const u = 1 - a.landTime / LAND_TIME;
        a.landY = -LAND_DIP * Math.sin(u * Math.PI);
        if (a.speed > 0) {
          a.x += a.vx * dt;
          a.z += a.vz * dt;
          if (this.groundAt) a.y = this.groundAt(a.x, a.z, a.y);
        } else {
          a.speed = 0;
          a.vx = 0;
          a.vz = 0;
        }
        a.yawRate = 0;
        continue;
      }
      if (a.landY) a.landY = 0;
      if (this.rallyRoad && a.lane.road.id === this.rallyRoad && a.mode === 'drive') {
        // The stage belongs to the player during a run, so anything still on it fades out.
        a.fade -= dt * 2;
        continue;
      }
      const stalled = (a.stallTime ?? 0) > 0;
      if (stalled) a.stallTime = Math.max(0, /** @type {number} */ (a.stallTime) - dt);
      if (a.turbo) {
        a.turbo.left -= dt;
        if (a.turbo.left <= 0 || stalled || a.mode === 'wreck') a.turbo = null;
      }
      if (a.mode === 'wreck') this.stepWreck(a, dt);
      else if (a.mode === 'knocked') this.stepKnocked(a, dt);
      else if (a.mode === 'parked') this.stepParked(a);
      else if (a.chase?.boxed) {
        a.speed = 0;
        a.vx = 0;
        a.vz = 0;
        a.yawRate = 0;
        a.brake = 1;
      }
      else if (stalled) this.stepStalled(a, dt, player);
      else if (a.man) this.stepMan(a, dt, player);
      else if (a.helping) this.stepHelp(a, dt);
      else if (a.exit) this.stepExit(a, dt);
      else if (a.free && !a.pursuit && !a.quarry && !this.backToLane(a, dt)) continue;
      else if (a.home) this.stepHome(a, dt, player);
      else if (a.pursuit && this.fooled(a)) this.stepPursuit(a, dt, this.ghost, this.ghost.goals);
      else if (a.pursuit) this.stepPursuit(a, dt, player, a.pursuit === 'search' ? this.searchGoals : this.goals);
      else if (a.quarry) this.stepTail(a, dt, player);
      else this.stepDrive(a, dt, player);
      if (a.wheels && a.mode === 'drive' && !spikeImmune(a.kind, this.heat, a.tier)) a.speed -= Math.min(8, Math.max(0, a.speed - flatTop(a.wheels)) * 1.5) * dt;
      if (a.hop) {
        stepHop(a, dt);
        // Over on its side or roof for good, unless it is a unit a colleague may still right.
        if (a.hop?.done && a.mode === 'wreck' && !a.toppled) this.ruin(a, false);
      }
      if (this.hitWorld && (a.mode === 'wreck' || a.mode === 'knocked' || a.free || a.mode === 'drive')) this.collideWorld(a, dt);
      if ((a.mode === 'drive' || a.mode === 'knocked') && !a.barrier) {
        const water = this.waterLevelAt ? this.waterLevelAt(a.x, a.z) : WATER_LEVEL;
        if (a.y < water - SEA.deep) this.sink(a);
      }
    }
    this.collideAgents();
    const driver = /** @type {any} */ (player);
    if (driver.yaw !== undefined) this.manners.update(this.time, this.agents, driver, this.heat);
    this.startTails(dt);
    // Remove what was left behind, what ended and what has been a wreck long enough. A chasing
    // unit left behind is lost to the pursuit.
    const keep = [];
    const fogFar = weatherLook(this.weather).fogFar;
    for (const a of this.agents) {
      const far = Math.hypot(a.x - player.x, a.z - player.z);
      if (a.deploying && far < DEPLOY_DONE) a.deploying = false;
      const recyclable = isUnit(a.kind) && !!a.pursuit && !a.home && !a.leave && a.mode !== 'parked' && a.mode !== 'wreck' && !a.deploying;
      if (recyclable) {
        if (far > RECYCLE_RANGE) {
          let inView = false;
          if (far < fogFar) {
            const insideAngle = driver.yaw === undefined || Math.abs(wrapAngle(Math.atan2(a.x - player.x, a.z - player.z) - driver.yaw)) <= VIEW_HALF;
            if (insideAngle) inView = !this.clear || this.clear(a, player);
          }
          a.farTime = inView ? 0 : (a.farTime || 0) + dt;
        } else {
          a.farTime = 0;
        }
      } else {
        a.farTime = 0;
      }
      const racing = !!(a.race && !a.race.done);
      const raceDone = !!(a.race && a.race.done);
      const column = a.chase?.role === 'unit' && !a.toppled;
      const patience = column ? JAM.chase : JAM.after;
      const jammed = ((a.still || 0) > patience || (a.man?.age ?? 0) > Math.min(patience, JAM.turning)) && far > (this.playerParked ? JAM.near : JAM.range) && (column || !isUnit(a.kind)) && !this.isRival(a)
        && (driver.yaw === undefined || Math.abs(wrapAngle(Math.atan2(a.x - player.x, a.z - player.z) - driver.yaw)) > VIEW_HALF);
      // The chase counts the ones that fade and sends others.
      if (jammed && column) a.fade = 0;
      const recycled = recyclable && (a.farTime || 0) >= RECYCLE_TIME;
      const answering = a.deploying || a.home || recyclable || !!a.undercover || racing || !!a.chase || !!a.hunts;
      const gone = a.fade <= 0 || recycled || jammed || (!answering && far > KEEP)
        || (a.mode === 'wreck' && a.wreckAge > WRECK_TIME && far > 25)
        || (!a.home && a.leave && far > LEAVE_RANGE && !this.watched(a, player))
        || (this.isRival(a) && !a.duel && !racing && !a.hunts && far > LEAVE_RANGE && a.lane && a.lane.cls !== 'expressway' && !a.lane.ends.some((e) => e.lane.cls === 'expressway') && !this.watched(a, player))
        || (raceDone && far > RACE.gone);
      if (!gone) keep.push(a);
      else if (recycled) this.recycled++;
      else if (a.pursuit && a.mode !== 'wreck' && isUnit(a.kind) && far > KEEP) this.lost++;
    }
    this.agents = keep;
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0) {
      const rivals = this.countRivals();
      // Racers only spawn on Route 1; far from it no racer can be placed, and the civilians must
      // still be refilled (before 0.9.79 the city emptied once its first traffic had gone).
      const racer = rivals < this.rivalTarget ? this.spawnRival(player, 250, 460) : null;
      if (!racer && this.countCivilians() < this.target) this.spawn(player, SPAWN_MIN, SPAWN_MAX);
      this.spawnTimer = 0.25;
    }
  }

  countCivilians() {
    let n = 0;
    for (const a of this.agents) {
      if (!this.isRival(a) && !isUnit(a.kind) && !a.barrier && a.mode !== 'parked') n++;
    }
    return n;
  }

  countRivals() {
    let n = 0;
    for (const a of this.agents) if (this.isRival(a) && !a.race && !a.chase) n++;
    return n;
  }

  sortLanes() {
    this.byLane.clear();
    for (const a of this.agents) {
      if (a.undercover || (a.empty && a.mode === 'parked')) continue;
      if (a.mode === 'wreck') {
        const at = this.net.locate(a.x, a.z, a.yaw, a.y + 0.5, 6);
        if (!at && a.empty) continue;
        if (at) {
          a.lane = at.lane;
          a.s = at.s;
        }
      }
      // A unit driving free keeps the place on the lane it left: whoever follows would stop there behind nobody, and no one could turn in.
      a.astray = false;
      if (a.free) {
        const q = this.net.sample(a.lane, a.s, this._q);
        a.astray = Math.hypot(q.x - a.x, q.z - a.z) > ASTRAY;
        if (a.astray) continue;
      }
      let list = this.byLane.get(a.lane);
      if (!list) this.byLane.set(a.lane, (list = []));
      list.push(a);

      if ((a.mode === 'parked' || a.mode === 'wreck') && a.lane && a.lane.road) {
        const siblings = this.net.byRoad.get(a.lane.road.id) || [];
        const reach = (a.mode === 'parked' ? Math.max(a.kind.length, a.kind.width) : a.kind.width) / 2;
        for (const l of siblings) {
          if (l === a.lane || l.dir !== a.lane.dir) continue;
          const q = this.net.sample(l, a.s, this._q);
          const d = Math.hypot(q.x - a.x, q.z - a.z);
          if (d < l.width / 2 + reach * 0.7) {
            let sibList = this.byLane.get(l);
            if (!sibList) this.byLane.set(l, (sibList = []));
            if (!sibList.includes(a)) sibList.push(a);
          }
        }
      }
    }
    for (const list of this.byLane.values()) list.sort((p, q) => p.s - q.s);
  }

  /** Whether a unit runs with its sirens on after someone. @param {Agent} a */
  siren(a) {
    return isUnit(a.kind) && a.mode === 'drive' && !a.leave && ((!!a.pursuit && a.pursuit !== 'search') || !!a.quarry || a.chase?.role === 'unit');
  }

  /** Whether a siren need not brake for it: a civilian a police car can shove aside. @param {Agent} o */
  yields(o) {
    return (o.mode === 'drive' || o.mode === 'knocked') && o.kind.mass < SIREN.heavy && !isUnit(o.kind) && !this.isRival(o) && !o.barrier;
  }

  /** Clears the lanes ahead of every siren (`SIREN`); ahead of a race in the alleys they only hurry on, for there is no room beside them. @param {{ x: number, y?: number, z: number, speed: number }} player */
  giveWay(player) {
    /** @param {Lane} lane @param {number} from @param {number} to @param {boolean} lap */
    const clear = (lane, from, to, lap) => {
      for (const o of this.byLane.get(lane) || []) {
        if (o.s < from || o.s > to || o.mode !== 'drive' || isUnit(o.kind) || this.isRival(o) || this.time < (o.wayUntil ?? 0) - SIREN.hold / 2) continue;
        o.wayUntil = this.time + SIREN.hold;
        const outer = o.lane.index > 0 ? (this.net.byRoad.get(o.lane.road.id) || []).find((l) => l.dir === o.lane.dir && l.index === o.lane.index - 1) : null;
        if (outer || lap) {
          if (outer && !o.curve && !(o.changeDuration > 0) && this.changeSafe(o, outer, player)) this.startLaneChange(o, outer);
          o.hurry = o.lane.limit * 1.3;
          o.hurryUntil = o.pushedUntil = o.wayUntil;
        } else {
          o.shy = SIREN.shy;
          o.shyUntil = o.wayUntil;
          o.cap = SIREN.crawl;
          o.capUntil = o.wayUntil;
        }
      }
    };
    for (const a of this.agents) {
      const lap = !!(a.race && !a.race.done && a.race.route.alley);
      if (!lap && !this.siren(a)) continue;
      for (const lane of this.net.byRoad.get(a.lane.road.id) || []) if (lane.dir === a.lane.dir) clear(lane, a.s - 4, a.s + SIREN.ahead, lap);
      const left = a.lane.length - a.s;
      if (a.end && left < SIREN.ahead) for (const lane of this.net.byRoad.get(a.end.lane.road.id) || []) if (lane.dir === a.end.lane.dir) clear(lane, a.end.toS, a.end.toS + SIREN.ahead - left, lap);
    }
  }

  /** How far off its lane a siren goes to get past the next civilian in it, meters to the left. @param {Agent} a */
  squeeze(a) {
    let near = Math.max(14, a.speed * 1.6);
    let off = 0;
    for (const o of this.byLane.get(a.lane) || []) {
      const d = o.s - a.s;
      if (d < -(a.kind.length + o.kind.length) / 2 || d > near || !this.yields(o)) continue;
      near = d;
      const q = this.net.sample(a.lane, o.s, this._r);
      const at = (o.x - q.x) * q.tz - (o.z - q.z) * q.tx;
      const need = (a.kind.width + o.kind.width) / 2 + 0.35;
      // Past the right of a car at the curb, and between the lanes past one in the inner lane.
      const side = Math.abs(at) > 0.4 ? -Math.sign(at) : a.lane.index > 0 ? 1 : -1;
      off = Math.abs(at) > need ? 0 : clamp(at + side * need, -SIREN.past, SIREN.past);
    }
    return off;
  }

  /** A siren meets a civilian in its way: the unit drives on, the other one goes to the side. @param {Agent} u @param {Agent} o @param {boolean} first whether this is the step's first look at them */
  shoveAside(u, o, first) {
    const U = this.bodyOfAgent(u);
    const O = this.bodyOfAgent(o);
    U.mass = U.inertia = Infinity;
    const closing = Math.hypot(u.vx - o.vx, u.vz - o.vz);
    const share = closing > SIREN.shove ? SIREN.shove / closing : 1;
    U.vx = o.vx + (u.vx - o.vx) * share;
    U.vz = o.vz + (u.vz - o.vz) * share;
    const hit = collideCars(U, O);
    if (hit <= 0) return;
    const leftX = Math.cos(u.yaw);
    const leftZ = -Math.sin(u.yaw);
    const side = (o.x - u.x) * leftX + (o.z - u.z) * leftZ < -0.3 ? -1 : 1;
    const want = SIREN.aside - (O.vx * leftX + O.vz * leftZ) * side;
    if (want > 0) {
      O.vx += leftX * side * want;
      O.vz += leftZ * side * want;
    }
    this.applyBody(o, O);
    if (first) this.knock(o, Math.max(3, hit), u.kind.mass);
  }

  /**
   * The nearest obstacle ahead of an agent: another agent, a red light or the player.
   * @param {Agent} a @param {{ x: number, y?: number, z: number, speed: number }} player @param {Lane} [lane]
   */
  leader(a, player, lane = a.lane) {
    let gap = Infinity;
    let v = 0;
    const racing = !!(a.race && !a.race.done) || this.time < (a.pushedUntil ?? 0);
    const list = this.byLane.get(lane) || [];
    const half = a.kind.length / 2;
    const siren = this.siren(a);
    for (const o of list) {
      if (o === a || (siren && this.yields(o))) continue;
      let ds = o.s - a.s;
      if (lane.closed && ds < 0) ds += lane.length;
      if (ds <= 0) continue;
      const s0 = this.isRival(a) ? 1.0 : MIN_GAP;
      const reach = o.mode === 'parked' ? Math.max(o.kind.length, o.kind.width) / 2 : o.kind.length / 2;
      const physicalDist = ds - half - reach;
      const targetStop = o.mode === 'parked' ? 6.0 : s0;
      const g = physicalDist - (targetStop - s0);
      if (g < gap) {
        gap = Math.max(0.1, g);
        v = (o.mode === 'wreck' || o.mode === 'parked') ? 0 : o.speed;
      }
    }
    // Past the end of this lane, look into the lane it leads to.
    const scanDist = (this.isRival(a) || !!a.pursuit) ? Math.max(200, a.speed * 3.5) : SCAN;
    const room = (lane === a.lane ? this.endAt(a) : lane.length) - a.s;
    if (gap > room && a.end && room < scanDist) {
      for (const o of this.byLane.get(a.end.lane) || []) {
        const ds = o.s - a.end.toS;
        if (ds < -2 || (siren && this.yields(o))) continue;
        const s0 = this.isRival(a) ? 1.0 : MIN_GAP;
        const reach = o.mode === 'parked' ? Math.max(o.kind.length, o.kind.width) / 2 : o.kind.length / 2;
        const physicalDist = room + ds - half - reach;
        const targetStop = o.mode === 'parked' ? 6.0 : s0;
        const g = physicalDist - (targetStop - s0);
        if (g < gap) {
          gap = Math.max(0.1, g);
          v = (o.mode === 'wreck' || o.mode === 'parked') ? 0 : o.speed;
        }
      }
    }
    for (const stop of (a.pursuit || a.quarry) ? [] : lane.stops) {
      const d = stop.s - a.s - half;
      if (d < -1 || d > 70) continue;
      const light = lightState(stop.node, stop.axis, this.time);
      const canStop = d > (a.speed * a.speed) / (2 * 4.5);
      if (light === 'red' || (light === 'yellow' && canStop)) {
        if (racing) {
          const clear = stop.yield
            ? this.yieldClear(stop.yield, a, false, raceHold(a))
            : this.nodeClear(stop.node, stop.axis, raceHold(a));
          if (!clear && d < gap) {
            gap = Math.max(YIELD_LINE, d);
            v = 0;
          }
          continue;
        }
        if (d < gap) {
          gap = Math.max(0.1, d);
          v = 0;
        }
        continue;
      }
      if (stop.box && !racing && d >= 0 && d < gap && canStop && this.blockedBeyond(a, lane, stop)) {
        gap = Math.max(0.1, d);
        v = 0;
        continue;
      }
      // A give-way at a T junction: hold while anything on the through road could
      // reach the junction. The network leaves this as data on the stop.
      if (!stop.yield) continue;
      if (racing) {
        if (!this.yieldClear(stop.yield, a, false, raceHold(a)) && d < gap) {
          gap = Math.max(YIELD_LINE, d);
          v = 0;
        }
        continue;
      }
      if (this.roomAtEnd(a) && this.yieldClear(stop.yield, a, false, undefined, stop.node) && this.firstOut(a, lane, stop.s) && this.myTurn(a, stop.yield)) {
        // Even a clear one is taken at a speed that still lets the driver stop at the line.
        if (d > 0 && d + YIELD_ROLL.gap < gap) {
          gap = d + YIELD_ROLL.gap;
          v = YIELD_ROLL.speed;
        }
        continue;
      }
      // The line sits right at the end of the side road, so a car that is on top of
      // it has nothing left to give way to. Holding it there would creep it to a
      // standstill against the junction and never let it turn in.
      if (d < gap) {
        gap = Math.max(YIELD_LINE, d);
        v = 0;
      }
    }
    // A right turn waits for what comes the other way: in the middle of a crossing with lights, short of a side road's mouth, where the
    // cars that come out of it would be shut in.
    const turn = (a.pursuit || a.quarry) ? null : a.plan;
    if (turn?.yield) {
      const d = turn.at - a.s - half - (turn.yield.mouths ? TURN_BACK : 0);
      if (d > -1 && d < 60 && d < gap) {
        if (racing) {
          if (!this.yieldClear(turn.yield, a, true, raceHold(a))) {
            gap = Math.max(YIELD_LINE, d);
            v = 0;
          }
        } else if (!(this.yieldClear(turn.yield, a, true) && this.myTurn(a, turn.yield))) {
          gap = Math.max(YIELD_LINE, d);
          v = 0;
        }
      }
    }
    // The player's car, if it is in this lane's corridor ahead.
    const px = player.x - a.x;
    const pz = player.z - a.z;
    const tx = Math.sin(a.yaw);
    const tz = Math.cos(a.yaw);
    let ahead = px * tx + pz * tz;
    let side = px * tz - pz * tx;
    // Along the road and not straight on, or whoever comes fast sees a car that stands behind a gentle bend when it is too late to brake.
    const on = this.playerOn;
    if (ahead > 40 && on && on.lane.road === lane.road && on.lane.dir === lane.dir && on.s > a.s) {
      const q = this.net.sample(lane, on.s, this._q);
      ahead = on.s - a.s;
      side = (player.x - q.x) * q.tz - (player.z - q.z) * q.tx;
    }
    if (Math.abs((player.y ?? a.y) - a.y) < 4 && !(a.pursuit && a.kind.rams) && ahead > 0 && ahead < scanDist && Math.abs(side) < 2.3) {
      const g = ahead - half - 2.2;
      if (g < gap) {
        gap = g;
        v = player.speed;
      }
    }
    return { gap, v };
  }

  /**
   * Whether a T junction is safe to join: nothing on the through road could reach it in
   * time to matter. The network leaves this on the stop as `{ lanes, at }`.
   * @param {{ lanes: Lane[], at: number }} y @param {Agent} [a] who waits @param {boolean} [turning] whether the car that waits is on the through road itself, turning right
   * @param {number} [holdTime] explicit clearance window (s), e.g. for race cars
   * @param {import('./net.js').LightNode} [node] the lights there, which hold whoever is still before a red one
   */
  yieldClear(y, a = undefined, turning = false, holdTime = undefined, node = undefined) {
    const time = holdTime !== undefined ? holdTime : Math.max(YIELD_BOLD, YIELD_TIME - YIELD_PATIENCE * (a?.still ?? 0));
    for (const lane of y.lanes) {
      const line = node && lane.stops.find((st) => st.node === node);
      const held = line && lightState(node, line.axis, this.time) === 'red';
      for (const o of this.byLane.get(lane) || []) {
        if (o.mode === 'wreck') continue;
        if (held && !o.pursuit && !o.quarry && !o.race && line.s - o.s - o.kind.length / 2 > (o.speed * o.speed) / 9 - 1) continue;
        // Two right turns that face each other pass before one another; both waiting, neither would ever go.
        if (turning && o.plan?.yield && o.speed < 1) continue;
        // A racer (`holdTime`) does not wait for one that stands, who as a rule waits for the racer.
        if (holdTime !== undefined && o.speed < 1) continue;
        let ds = this.net.laneS(lane, y.at) - o.s;
        if (lane.closed && ds < 0) ds += lane.length;
        if (ds < -YIELD_PAST || ds > YIELD_LOOK) continue;
        // One that is over its line on a wide crossing is on its way through, however far that still is.
        if (line?.box && o.speed > 1 && o.s > line.s && ds > -YIELD_PAST) return false;
        // Far enough away, or slow enough, that it clears before the side car arrives.
        const gap = ds - o.kind.length / 2;
        if (gap > 25 && o.speed < 4) continue;
        if (gap <= 0) return false;
        const tta = gap / Math.max(1, o.speed);
        if (tta < time) return false;
      }
    }
    return true;
  }

  /**
   * Whether the crossing lanes on the other axis of a lit node are clear for `holdTime` s.
   * @param {import('./net.js').LightNode | undefined} node @param {0 | 1 | undefined} axis @param {number} holdTime
   */
  nodeClear(node, axis, holdTime) {
    if (!node || axis === undefined) return true;
    let byAxis = this.crossCache.get(node);
    if (!byAxis) {
      byAxis = new Map();
      this.crossCache.set(node, byAxis);
    }
    let cross = byAxis.get(axis);
    if (!cross) {
      cross = [];
      for (const lane of this.net.lanes) {
        for (const st of lane.stops) {
          if (st.node === node && st.axis !== axis) {
            const hit = lane.road.path.nearest(node.x, node.z);
            cross.push({ lane, at: hit.s });
            break;
          }
        }
      }
      byAxis.set(axis, cross);
    }
    for (const c of cross) {
      const targetS = this.net.laneS(c.lane, c.at);
      for (const o of this.byLane.get(c.lane) || []) {
        if (o.mode === 'wreck' || o.speed < 1) continue;
        let ds = targetS - o.s;
        if (c.lane.closed && ds < 0) ds += c.lane.length;
        if (ds < -YIELD_PAST || ds > YIELD_LOOK) continue;
        const gap = ds - o.kind.length / 2;
        if (gap > 25 && o.speed < 4) continue;
        if (gap <= 0) return false;
        if (gap / Math.max(1, o.speed) < holdTime) return false;
      }
    }
    return true;
  }

  /**
   * Whether no car from another side road at the same place is on its way in, or has been waiting with the right to go first.
   * @param {Agent} a @param {{ mouths?: { lane: import('./net.js').Lane, s: number }[] }} y
   */
  myTurn(a, y) {
    for (const m of y.mouths || []) {
      if (m.lane.road === a.lane.road) continue;
      for (const o of this.byLane.get(m.lane) || []) {
        if (o.mode !== 'drive') continue;
        const past = o.s + o.kind.length / 2 - m.s;
        // A car on the through road goes before one that still waits at its line.
        if (past > 1 || (past > -4 && o.id < a.id && !a.plan?.yield && this.firstOut(o, m.lane, m.s))) return false;
      }
    }
    return true;
  }

  /**
   * Whether a car that goes in at `stop` now could be left standing in the crossing: somebody stands or crawls just behind it, or the cars
   * on the way to the next line fill the road up to the crossing.
   * @param {Agent} a @param {import('./net.js').Lane} lane @param {import('./net.js').Stop} stop
   */
  blockedBeyond(a, lane, stop) {
    const out = stop.s + (stop.box ?? 0);
    let next = Infinity;
    // A line too near behind the crossing for this car to wait at is not where its queue ends.
    const own = a.kind.length + QUEUE_GAP;
    for (const o of lane.stops) if (o.s > out + own && o.s < next) next = o.s;
    let need = own;
    for (const o of this.byLane.get(lane) || []) {
      if (o === a || o.lane !== lane || o.s <= stop.s || o.s > next) continue;
      if (o.speed < 3 && o.s - o.kind.length / 2 < out + a.kind.length + 2) return true;
      need += o.kind.length + QUEUE_GAP;
    }
    return need > next - out;
  }

  /**
   * Whether the lane a car's road leads into has a place for it. Asked at the line as well as at the end: past the line it would wait
   * in the way of the through road.
   * @param {Agent} a
   */
  roomAtEnd(a) {
    if (!a.end) return true;
    // Off a ramp at speed a narrow gap will do: it still has a lane's width to steer over.
    const pad = a.speed > 5 && this.linkRadius(a.lane, a.end) === Infinity ? 3 : 10;
    return !this.crowded(a.end.lane, a.end.toS, pad, pad);
  }

  /**
   * Whether `a` is the first of its road at a give-way: those that go into the same lane go one at a time, the car furthest on first.
   * Who goes into another lane is not in the way: the outer lane turns left, the inner one right.
   * @param {Agent} a @param {import('./net.js').Lane} lane @param {number} line
   */
  firstOut(a, lane, line) {
    for (const other of this.net.byRoad.get(lane.road.id) || []) {
      if (other === lane || other.dir !== lane.dir) continue;
      for (const o of this.byLane.get(other) || []) {
        if (o.mode !== 'drive' || o.s < line - 12 || (a.end && o.end && a.end.lane !== o.end.lane)) continue;
        if (o.s > a.s || (o.s === a.s && o.id < a.id)) return false;
      }
    }
    return true;
  }

  /**
   * True when another agent or the player sits within `dist` meters behind `a` along its lane or heading.
   * @param {Agent} a @param {{ x: number, y?: number, z: number }} player @param {number} [dist]
   */
  anyoneBehind(a, player, dist = 12) {
    const lane = a.lane;
    for (const o of this.byLane.get(lane) || []) {
      if (o === a) continue;
      let ds = a.s - o.s;
      if (lane.closed && ds < 0) ds += lane.length;
      if (ds > 0 && ds - a.kind.length / 2 - o.kind.length / 2 <= dist) return true;
    }
    const tx = Math.sin(a.yaw);
    const tz = Math.cos(a.yaw);
    const hit = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ z, /** @type {number} */ half) => {
      if (Math.abs(y - a.y) > 3) return false;
      const dx = x - a.x;
      const dz = z - a.z;
      const behind = -(dx * tx + dz * tz) - a.kind.length / 2 - half;
      const side = Math.abs(dx * tz - dz * tx);
      return behind > -a.kind.length && behind <= dist && side < 3.0 && -(dx * tx + dz * tz) > 0;
    };
    if (hit(player.x, player.y ?? a.y, player.z, PLAYER_HALF)) return true;
    for (const o of this.agents) {
      if (o === a || o.lane === lane) continue;
      if (hit(o.x, o.y, o.z, o.kind.length / 2)) return true;
    }
    return false;
  }

  /** @param {Agent} a @param {number} dt @param {{ x: number, z: number, speed: number }} player */
  stepDrive(a, dt, player) {
    const lane = a.lane;
    let lead = this.leader(a, player, lane);
    if (a.changeDuration > 0 && a.changeFromLane) {
      const leadFrom = this.leader(a, player, a.changeFromLane);
      if (leadFrom.gap < lead.gap) lead = leadFrom;
    }
    const rival = this.isRival(a);
    const racing = !!(a.race && !a.race.done);
    const isCiv = !rival && !isUnit(a.kind);
    // A racer in a duel stops cruising and goes for its top speed, and it will not drop
    // back to the slow lane while the duel is on.
    let v0 = rival ? racerPace(a, lane) : lane.limit * a.factor;
    if (isCiv && a.kind.top) v0 = Math.min(v0, a.kind.top / 3.6);
    if (racing) {
      const total = Math.max(2, a.race?.count || 2);
      const place = clamp(a.race?.place || 1, 1, total);
      const band = 0.94 + (1.1 - 0.94) * ((place - 1) / (total - 1));
      v0 *= a.race?.boost ?? band;
    }
    if (isCiv && this.weather > 0) v0 *= 1 - 0.12 * clamp(this.weather, 0, 1);
    if (this.time < (a.hurryUntil ?? 0)) v0 = Math.max(v0, a.hurry ?? v0);
    // Sirens on: a unit drives as fast as the chase needs, up to its own top speed, whatever the
    // limit; a search is brisk but not flat out.
    if (a.pursuit || a.quarry) v0 = this.pursuitSpeed(a, player);
    if (a.chasedBy != null) v0 *= TAIL.flee;
    if (this.time < a.capUntil) v0 = Math.min(v0, a.cap);
    const vCurve = this.curveSpeed(a);
    if (isUnit(a.kind) && a.pursuit && a.pursuit !== 'search') {
      this.bendTicks++;
      if (vCurve < player.speed && v0 >= player.speed) this.bendSlow++;
    }
    v0 = Math.min(v0, vCurve);
    const vBreak = this.breakerSpeedCap(a, Math.max(120, a.speed * 4));
    if (vBreak < v0) v0 = vBreak;
    if (racing) {
      const half = a.kind.length / 2;
      for (const stop of lane.stops) {
        const d = stop.s - a.s - half;
        if (d < -1 || d > 70) continue;
        const light = lightState(stop.node, stop.axis, this.time);
        const canStop = d > (a.speed * a.speed) / (2 * 4.5);
        if (light === 'red' || (light === 'yellow' && canStop) || stop.yield) {
          const cross = RACE_CROSS_SPEED + (stop.yield ? 0 : RACE_CROSS_PUSH * Math.max(0, (a.race?.boost ?? 1) - 1));
          const vCross = Math.sqrt(cross * cross + 2 * 4.5 * Math.max(0, d - 4));
          if (vCross < v0) v0 = vCross;
        }
      }
    }
    if ((rival && (a.duel || racing || a.chase || a.chasedBy != null)) || (a.pursuit && a.pursuit !== 'search')) lead = this.stepPass(a, lane, lead, v0, player);
    // Into a turn no faster than its curve can be driven.
    v0 = Math.min(v0, this.cornerSpeed(a, isCiv ? TURN_GRIP : TURN_GRIP_KEEN));
    if (a.end && !a.curve) v0 = Math.min(v0, this.mergeSpeed(a));
    // Whoever missed the last way off a street that just stops turns round before its end.
    if (isCiv && lane.out !== undefined && !lane.oneway && !a.curve && a.s > lane.out + 6) {
      const left = lane.length - TURN_ROUND - a.s;
      const back = left <= 0 && (this.net.byRoad.get(lane.road.id) || []).find((l) => l.dir !== lane.dir && l.index === 0);
      if (back) this.turnOnto(a, back);
      v0 = Math.min(v0, 3 + Math.sqrt(4 * Math.max(0, left)));
    }
    if (isCiv && a.kind.stayOnTraffic && !a.end && !lane.closed && !lane.oneway && !a.curve && a.s > Math.max(0, lane.length - TURN_ROUND - 12)) {
      const left = lane.length - TURN_ROUND - a.s;
      const back = left <= 0 && (this.net.byRoad.get(lane.road.id) || []).find((l) => l.dir !== lane.dir && l.index === 0 && allowsKind(l, a.kind.id));
      if (back) this.turnOnto(a, back);
      v0 = Math.min(v0, 3 + Math.sqrt(4 * Math.max(0, left)));
    }
    let curbHold = false;
    if (isCiv && a.kind.stopsAtCurb && !a.curve && !a.man && !a.pursuit && !a.quarry) {
      if (this.time < (a.wayUntil ?? 0)) {
        if ((a.stopTimer ?? 0) > 0) {
          a.stopTimer = 0;
          a.signal = 0;
          a.signalTarget = null;
        }
      } else if ((a.stopTimer ?? 0) > 0) {
        curbHold = true;
        v0 = 0;
        a.signal = 2;
        a.signalTarget = null;
        const ps = lane.dir > 0 ? a.s : lane.road.path.length - a.s;
        const hw = lane.road.hwAt(ps);
        a.shy = clamp(hw - Math.abs(lane.offset) - a.kind.width / 2 - 0.1, 0, 1.2);
        a.shyUntil = this.time + 0.5;
        if (a.speed < 1.0) a.stopTimer = /** @type {number} */ (a.stopTimer) - dt;
        if (/** @type {number} */ (a.stopTimer) <= 0) {
          a.stopTimer = 0;
          a.signal = 0;
          a.signalTarget = null;
          a.shy = 0;
          a.stopCooldown = this.rng.range(10, 22);
          curbHold = false;
        }
      } else {
        if (a.stopCooldown === undefined) a.stopCooldown = 4 + ((a.id * 3.7) % 10);
        a.stopCooldown -= dt;
        if (a.stopCooldown <= 0) {
          const nearStop = lane.stops.some((st) => Math.abs(st.s - a.s) < 15);
          const nearPlan = !!a.plan && Math.abs(a.plan.at - a.s) < 15;
          if (lane.index === 0 && !nearStop && !nearPlan && !this.anyoneBehind(a, player, 12)) {
            a.stopTimer = this.rng.range(3, 6);
            a.signal = 2;
            a.signalTimer = 0;
            a.signalTarget = null;
            curbHold = true;
            v0 = 0;
            const ps = lane.dir > 0 ? a.s : lane.road.path.length - a.s;
            const hw = lane.road.hwAt(ps);
            a.shy = clamp(hw - Math.abs(lane.offset) - a.kind.width / 2 - 0.1, 0, 1.2);
            a.shyUntil = this.time + 0.5;
          } else {
            a.stopCooldown = 0.5;
          }
        }
      }
    }
    if (isCiv) this.backOff(a, lane, player);
    if (a.man) return;
    const fast = rival || !!a.pursuit;
    const effAccel = a.pursuit ? a.kind.accel * 1.6 : rival && v0 - a.speed > 3 ? a.kind.accel * 2.0 : a.kind.accel;
    let acc = idm(a.speed, v0, effAccel, lead.gap, a.speed - lead.v, fast, isCiv ? this.weather : 0);
    if (a.speed > vBreak) acc = Math.min(acc, -clamp((a.speed - vBreak) * 3, 2.0, 9.0));
    // The following rule alone brakes too gently: racers took hairpins at twice the speed, at 6 g.
    if (rival && a.speed > vCurve) acc = Math.min(acc, -clamp((a.speed - vCurve) * 3, 0, 9));
    if (rival && lead.gap < Infinity && a.speed > lead.v) {
      const closing = a.speed - lead.v;
      const targetGap = Math.max(3.0, a.kind.length * 0.8);
      const brakeDist = Math.max(0.5, lead.gap - targetGap);
      const neededBrake = (closing * closing) / (2 * brakeDist);
      if (neededBrake > 1.8) {
        acc = Math.min(acc, -Math.min(9.0, neededBrake));
      }
    }
    const brakeThreshold = isCiv && this.weather > 0 ? -1.2 + 0.3 * clamp(this.weather, 0, 1) : -1.2;
    a.brake = curbHold || acc < brakeThreshold ? 1 : 0;
    a.speed = Math.max(0, a.speed + clamp(acc, -9, effAccel) * dt);

    // A signal waits in real time; the move happens when it runs out.
    if (a.signalTimer > 0) a.signalTimer = Math.max(0, a.signalTimer - dt);

    if (a.curve) {
      a.curveProgress = (a.curveProgress ?? 0) + a.speed * dt;
      const u = a.curveProgress / Math.max(0.1, a.curve.length);
      if (u >= 1) {
        const overshoot = a.curveProgress - a.curve.length;
        a.s = clamp(a.s + overshoot, 0, a.lane.length);
        a.yaw = a.curve.at(1).yaw;
        a.curve = null;
        a.changeFromLane = null;
        a.signal = a.signalTimer = 0;
        a.signalTarget = null;
      } else {
        const pt = a.curve.at(u);
        const k = Math.exp(-dt * (1.4 + a.speed * 0.05));
        a.ex = (a.ex ?? 0) * k;
        a.ez = (a.ez ?? 0) * k;
        a.x = pt.x + a.ex;
        a.y = pt.y;
        a.z = pt.z + a.ez;
        a.yaw = pt.yaw;
        a.vx = Math.sin(a.yaw) * a.speed;
        a.vz = Math.cos(a.yaw) * a.speed;
        a.yawRate = 0;
        return;
      }
    } else {
      a.s += a.speed * dt;
    }

    if (!isUnit(a.kind) && !rival && a.changeDuration === 0 && this.closingBehind(a, player) > 0) this.avoid(a, player);
    if (!curbHold) this.maybeChange(a, lead, player);

    // On a street that just stops a car that changed lanes needs a new way out.
    if (!a.plan && !racing && !isUnit(a.kind) && a.lane.out !== undefined && a.s < a.lane.out - 8) this.chooseDefault(a);
    if (racing && !a.lane.road.walkKind && !a.curve) this.maybeRaceWalk(a);
    // Taking the exit or turn that was planned.
    if (a.plan && a.s >= a.plan.at) {
      const m = a.plan;
      if (racing) {
        if (m.lane.road.walkKind && a.race) {
          const last = this.walkTakenAt.get(a.race.id) ?? -Infinity;
          if (this.time - last < 1.0) {
            a.plan = null;
            a.race.walk = null;
            this.chooseRace(a);
          } else if (!this.crowded(m.lane, m.toS, 4, 4) || (a.planWait || 0) >= 3) {
            this.walkTakenAt.set(a.race.id, this.time);
            a.plan = null;
            a.planWait = 0;
            this.clearSignal(a);
            this.moveTo(a, m.lane, m.toS + (a.s - m.at), m.kind === 'turn');
          } else {
            a.s = m.at;
            a.speed = 0;
            a.planWait = (a.planWait || 0) + dt;
          }
        } else if (!this.crowded(m.lane, m.toS, 4, 4) || (a.planWait || 0) >= 3) {
          a.plan = null;
          a.planWait = 0;
          this.clearSignal(a);
          this.moveTo(a, m.lane, m.toS + (a.s - m.at), m.kind === 'turn');
        } else {
          a.s = m.at;
          a.speed = 0;
          a.planWait = (a.planWait || 0) + dt;
        }
      } else {
        a.plan = null;
        this.clearSignal(a);
        if (!this.crowded(m.lane, m.toS, 14, 14)) this.moveTo(a, m.lane, m.toS + (a.s - m.at), m.kind === 'turn');
        else if (!a.lane.ends.length && !a.lane.closed) {
          a.plan = m;
          a.s = m.at;
          a.speed = 0;
        }
      }
    }
    // A turn at the end of a road begins before the road ends, where the corner wants it.
    const endAt = this.endAt(a);
    if (a.s >= endAt && a.lane === lane) {
      if (lane.closed) a.s -= lane.length;
      else if (a.end && racing && a.end.lane.road.walkKind && a.race && this.time - (this.walkTakenAt.get(a.race.id) ?? -Infinity) < 1.0) {
        a.race.walk = null;
        this.chooseRace(a);
      } else if (a.end && this.roomAtEnd(a)) {
        if (racing && a.end.lane.road.walkKind && a.race) this.walkTakenAt.set(a.race.id, this.time);
        this.moveTo(a, a.end.lane, a.end.toS + (a.s - endAt), true);
      } else if (a.end) {
        if (a.s - endAt < 1) a.s = endAt - 0.1;
        a.speed = 0;
      }
      else a.fade = 0;
    }
    if (a.s >= a.lane.length && !a.lane.closed) a.s = a.lane.length - 0.01;

    // On a curve or turning round from this step on: that is driven from the next one, from where the car is.
    if (!a.curve && !a.man) this.steerToLane(a, dt);
  }

  /**
   * Passing on the other side of the road: a racer or a chasing unit held up in the inner lane of a two-way road swings out over the middle where the
   * oncoming lane is free for as long as it takes, and back in at the first gap. Returns what it has to keep off meanwhile.
   * @param {Agent} a @param {Lane} lane @param {{ gap: number, v: number }} lead @param {number} want m/s @param {any} player
   */
  stepPass(a, lane, lead, want, player) {
    if (lane.oneway || a.curve || a.man || (!a.pass && a.changeDuration > 0)) {
      a.pass = null;
      return lead;
    }
    const lanes = this.net.byRoad.get(lane.road.id) || [];
    if (lanes.some((l) => l.dir === lane.dir && l.index > lane.index)) {
      a.pass = null;
      return lead;
    }
    const v = Math.max(a.speed, 6);
    const half = a.kind.length / 2;
    if (!a.pass && !(lead.gap < v * 1.5 + 10 && want - lead.v > 5 && this.time >= (a.nextPass ?? 0))) return lead;
    const over = lanes.reduce((/** @type {Lane | null} */ best, l) => (l.dir !== lane.dir && (!best || l.index > best.index) ? l : best), null);
    if (!over) return lead;
    const at = lane.road.path.length - a.s;
    // The nearest thing that comes the other way.
    let room = Infinity;
    let their = 0;
    let who = null;
    for (const o of this.byLane.get(over) || []) {
      const d = at - o.s - half - o.kind.length / 2;
      if (d > -half * 2 && d < room) {
        room = d;
        their = o.mode === 'drive' ? o.speed : 0;
        who = o;
      }
    }
    if (player?.yaw !== undefined && Math.abs((player.y ?? a.y) - a.y) < 3) {
      const dx = player.x - a.x;
      const dz = player.z - a.z;
      const ahead = dx * Math.sin(a.yaw) + dz * Math.cos(a.yaw);
      if (ahead > 0 && ahead < 160 && Math.abs(dx * Math.cos(a.yaw) - dz * Math.sin(a.yaw)) < 6 && Math.cos(player.yaw - a.yaw) < 0.3 && ahead - 6 < room) {
        room = ahead - 6;
        their = player.speed;
      }
    }
    if (!a.pass) {
      a.nextPass = this.time + 0.35;
      const pace = Math.min(want, v + 9);
      const time = (lead.gap + 14 + half * 2) / Math.max(4, pace - lead.v);
      const far = pace * time;
      if (time > 7 || room < (pace + their) * time + 12 || this.endAt(a) - a.s < far + 40) return lead;
      if (lane.stops.some((st) => st.s > a.s && st.s < a.s + Math.min(far, 60))) return lead;
      const q = this.net.sample(lane, a.s, this._q);
      const [x, z, tx, tz] = [q.x, q.z, q.tx, q.tz];
      const p = this.net.sample(over, at, this._r);
      a.pass = { off: (p.x - x) * tz - (p.z - z) * tx };
      a.changeDuration = 0;
    }
    const e = (/** @type {Agent} */ o) => {
      const q = this.net.sample(lane, o.s, this._q);
      return (o.x - q.x) * q.tz - (o.z - q.z) * q.tx;
    };
    const mine = e(a);
    let gap = Infinity;
    let speed = 0;
    let beside = false;
    for (const o of this.byLane.get(lane) || []) {
      const d = o.s - a.s;
      if (o === a || d < -14 || d > 220) continue;
      if (d < v * 0.45 + 12) beside = true;
      if (d <= 0 || Math.abs(e(o) - mine) > (o.kind.width + a.kind.width) / 2 + 0.2) continue;
      const g = d - half - o.kind.length / 2 - 1;
      if (g < gap) {
        gap = Math.max(0.1, g);
        speed = o.mode === 'drive' ? o.speed : 0;
      }
    }
    const meet = room / Math.max(1, v + their);
    if (who && meet < 3 && who.mode === 'drive' && !isUnit(who.kind)) {
      who.shy = 1.3;
      who.shyUntil = this.time + 1.5;
      who.cap = Math.max(4, who.speed * 0.7);
      who.capUntil = this.time + 1;
    }
    if (!beside || meet < 1.1 || this.endAt(a) - a.s < 30) {
      a.pass = null;
      a.nextPass = this.time + 0.8;
      return beside ? lead : { gap, v: speed };
    }
    if (meet < 1.8 && room < gap) return { gap: Math.max(1, room / 2), v: 0 };
    return { gap, v: speed };
  }

  /** Where the car leaves its lane at the lane's end: a turn begins a little before it. @param {Agent} a */
  endAt(a) {
    return a.end && a.lane.ends.includes(a.end) ? Math.min(a.end.at, a.lane.length) : a.lane.length;
  }

  /** How fast it may go for the junction turn it is in or comes to. @param {Agent} a @param {number} grip */
  cornerSpeed(a, grip) {
    if (a.curve) return Math.max(TURN_CREEP, Math.sqrt(grip * a.curve.minR));
    const { lane } = a;
    let v0 = Infinity;
    for (const link of [a.lane.ends.includes(a.end) ? a.end : null, a.plan]) {
      if (!link?.lane || link.kind === 'exit') continue;
      const toGo = Math.min(link.at, lane.length) - a.s;
      if (toGo > 500 || toGo < 0) continue;
      // A racer comes off the expressway too fast to stop within the sight of a light: it slows for a red one from here.
      const line = link.top && lane.stops.find((st) => st.node && st.s > a.s);
      const top = !link.top || a.pursuit || a.quarry ? Infinity : line && lightState(line.node, line.axis, this.time) === 'red' ? TURN_CREEP : link.top;
      const vTurn = Math.min(top, Math.max(TURN_CREEP, Math.sqrt(grip * this.linkRadius(lane, link))));
      v0 = Math.min(v0, Math.sqrt(vTurn ** 2 + 2 * (grip > TURN_GRIP ? TURN_BRAKE_KEEN : TURN_BRAKE) * Math.max(0, toGo - 2)));
    }
    return v0;
  }

  /**
   * How fast it may come to the end of a lane that runs on into another one (a ramp): it lets whoever will be beside it there go first,
   * or it stopped dead from 55 km/h when its place was taken.
   * @param {Agent} a
   */
  mergeSpeed(a) {
    const left = this.endAt(a) - a.s - 1;
    if (left > 60 || this.linkRadius(a.lane, a.end) !== Infinity) return Infinity;
    const t = Math.max(0, left) / Math.max(5, a.speed);
    const taken = (this.byLane.get(a.end.lane) || []).some((o) => o !== a && Math.abs(o.s + o.speed * t - a.end.toS) < MERGE_ROOM);
    return taken || !this.roomAtEnd(a) ? Math.sqrt(2 * TURN_BRAKE * Math.max(0, left)) : Infinity;
  }

  /**
   * The tightest radius of a link's curve, kept on the link.
   * @param {Lane} lane @param {any} link
   */
  linkRadius(lane, link) {
    if (link.radius === undefined) {
      const from = this.net.sample(lane, Math.min(link.at, lane.length), { x: 0, z: 0, tx: 0, tz: 1, y: 0 });
      const to = this.net.sample(link.lane, link.toS, { x: 0, z: 0, tx: 0, tz: 1, y: 0 });
      link.radius = runsOn(to.x - from.x, to.z - from.z, to, wrapAngle(Math.atan2(from.tx, from.tz) - Math.atan2(to.tx, to.tz))) ? Infinity : buildTurn(from, to).minR;
    }
    return link.radius;
  }

  /**
   * Whether the player has a place in view: ahead, this side of the haze and with nothing between. Nothing comes or goes there.
   * @param {{ x: number, y: number, z: number }} at @param {{ x: number, y?: number, z: number, yaw?: number }} player
   */
  watched(at, player) {
    if (!this.clear || player.yaw === undefined || Math.hypot(at.x - player.x, at.z - player.z) > weatherLook(this.weather).fogFar) return false;
    return Math.abs(wrapAngle(Math.atan2(at.x - player.x, at.z - player.z) - player.yaw)) <= VIEW_HALF && this.clear(/** @type {any} */ (at), /** @type {any} */ (player));
  }

  /** Whether a car may go without a trace: neither in view nor near enough to be missed. @param {Agent} a @param {{ x: number, y?: number, z: number, yaw?: number }} player */
  unseen(a, player) {
    return Math.hypot(a.x - player.x, a.z - player.z) > 60 && !this.watched(a, player);
  }

  /** The lane a car that stands askew goes back to: near, and not far to turn. One that keeps to its quarter looks farther, and at no other. @param {Agent} a @returns {Lane | null} */
  laneNear(a) {
    const q = this._r;
    const stay = !!a.kind.stayOnTraffic;
    // A racer pushed on the square its race begins at is as far from the road as the square is deep, and goes where the race goes.
    const run = a.race && !a.race.done ? a.race.route.legs[a.race.at]?.lane : null;
    const found = this.net.lanesAt(a.x, a.z, a.y + 0.5, stay || run ? 25 : 10);
    const own = run ? found.filter((c) => c.lane.road === run.road && c.lane.dir === run.dir) : [];
    const pool = stay ? found.filter((c) => allowsKind(c.lane, a.kind.id)) : own.length ? own : found;
    let best = null;
    let least = Infinity;
    for (const c of pool) {
      this.net.sample(c.lane, c.s, q);
      const cost = Math.hypot(q.x - a.x, q.z - a.z) + Math.abs(wrapAngle(Math.atan2(q.tx, q.tz) - a.yaw)) * 3;
      if (cost < least) {
        least = cost;
        best = c.lane;
      }
    }
    return best;
  }

  /** Starts turning a car onto a lane of the road it stands on. @param {Agent} a @param {Lane} lane */
  turnOnto(a, lane) {
    a.man = beginManeuver(a.speed, { lane });
    a.lane = lane;
    a.s = clamp(this.net.laneS(lane, lane.road.path.nearest(a.x, a.z).s), 0, lane.length);
    a.curve = null;
    a.plan = null;
    a.changeFromLane = null;
    a.changeDuration = 0;
    a.ex = a.ez = 0;
    a.free = false;
    this.clearSignal(a);
  }

  /** One step of turning round or backing up. @param {Agent} a @param {number} dt @param {{ x: number, z: number }} player */
  stepMan(a, dt, player) {
    const m = /** @type {import('./maneuver.js').Maneuver} */ (a.man);
    const q = this._r;
    const { lane } = m;
    let aim = a.yaw;
    let aside = 0;
    if (lane) {
      a.s = clamp(this.net.laneS(lane, lane.road.path.nearest(a.x, a.z).s), 0, lane.length);
      this.net.sample(lane, a.s, q);
      const e = (a.x - q.x) * q.tz - (a.z - q.z) * q.tx;
      aside = Math.abs(e);
      aim = Math.atan2(q.tx, q.tz) + (m.back === undefined ? Math.atan2(-e, 8) : 0);
    } else {
      const to = a.helping || a.quarry || player;
      aim = Math.atan2(to.x - a.x, to.z - a.z);
    }
    const keen = isUnit(a.kind) || this.isRival(a);
    const done = stepManeuver(a, m, dt, aim, keen ? STEER.keenG : STEER.calmG, (gear, room) => this.roomFor(a, gear, room, m.age > ASKEW ? undefined : lane));
    if (this.groundAt) a.y = this.groundAt(a.x, a.z, a.y);
    // Turned round but still across from its lane, it drives on toward it, for a while.
    if (!done || (m.back === undefined && aside > 2.6 && m.age < 14)) return;
    a.man = null;
    a.stuck = 0;
    if (!lane) return;
    a.s = clamp(this.net.laneS(lane, lane.road.path.nearest(a.x, a.z).s), 0, lane.length);
    this.net.sample(lane, a.s, q);
    a.ex = a.x - q.x;
    a.ez = a.z - q.z;
    a.steer = undefined;
    a.routeLane = null;
    this.choose(a);
  }

  /**
   * Whether a car can roll `room` m on, forward (1) or back (-1): no car, no wall, and, turning onto a lane, not off its road.
   * @param {Agent} a @param {1 | -1} gear @param {number} room @param {Lane} [lane]
   */
  roomFor(a, gear, room, lane) {
    const fx = Math.sin(a.yaw) * gear;
    const fz = Math.cos(a.yaw) * gear;
    const reach = a.kind.length / 2 + room;
    const p = this.playerHistory[this.playerHistory.length - 1];
    const near = (/** @type {number} */ x, /** @type {number} */ z, /** @type {number} */ half, /** @type {number} */ wide) => {
      const along = (x - a.x) * fx + (z - a.z) * fz;
      const across = Math.abs((x - a.x) * fz - (z - a.z) * fx);
      return along > 0 && along < reach + half && across < a.kind.width / 2 + wide + 0.15;
    };
    if (p && near(p.x, p.z, PLAYER_HALF, 1)) return false;
    for (const o of this.agents) {
      if (o === a || Math.abs(o.x - a.x) > 16 || Math.abs(o.z - a.z) > 16 || Math.abs(o.y - a.y) > 3) continue;
      const c = Math.abs(Math.cos(o.yaw - a.yaw));
      const s = Math.abs(Math.sin(o.yaw - a.yaw));
      if (near(o.x, o.z, (o.kind.length * c + o.kind.width * s) / 2, (o.kind.width * c + o.kind.length * s) / 2)) return false;
    }
    const x = a.x + fx * reach;
    const z = a.z + fz * reach;
    if (this.hitWorld && this.hitWorld(x - fx * (a.kind.width / 2), z - fz * (a.kind.width / 2), a.kind.width / 2 - 0.1, a.y)) return false;
    const under = lane && this.net.lanesAt(x, z, a.y + 0.5, 0.6)[0];
    if (lane && (!under || (under.lane.road.def.alley && !canTakeAlley(a.kind)) || (under.lane.road.walkKind && !canTakeWalk(a.kind)))) {
      // Off the road: only a way that leads back to it, or a car that stands askew over the edge could go neither forward nor back.
      const { path } = lane.road;
      const here = path.nearest(a.x, a.z);
      const there = path.nearest(a.x + fx, a.z + fz);
      return Math.hypot(a.x + fx - there.x, a.z + fz - there.z) < Math.hypot(a.x - here.x, a.z - here.z) - 0.05;
    }
    return true;
  }

  /**
   * A chasing unit that wants to go and does not: it backs up and turns, as it does when the target is behind it and it is slow.
   * @param {Agent} a @param {number} dt @param {number} diff the turn it wants, rad @param {number} dist to the target @param {number} police the gap to the police car ahead
   */
  watchStuck(a, dt, diff, dist, police) {
    const stands = a.speed < 0.6 && dist > STUCK.far;
    a.stuck = stands ? (a.stuck || 0) + dt : 0;
    const behind = Math.abs(diff) > 1.9 && a.speed < 4 && dist > 5;
    if ((a.stuck || 0) > (police < 4 ? STUCK.jam : STUCK.after)) {
      // Without `back` it was over at once for a car with its nose at the wall, which is the one that is stuck.
      a.man = beginManeuver(a.speed, { gear: -1, back: BACK_OFF.by });
      // A rail or a house stands between them: by road, for a while.
      a.barred = this.time + STUCK.road;
    }
    else if (behind) a.man = beginManeuver(a.speed, { gear: this.roomFor(a, 1, 6) ? 1 : -1 });
  }

  /** A driver behind something that will not move backs off to get round it. @param {Agent} a @param {Lane} lane @param {any} player */
  backOff(a, lane, player) {
    if ((a.still || 0) < BACK_OFF.after || this.time - (a.backedAt ?? -Infinity) < BACK_OFF.rest || a.curve) return;
    if (this.lanesAlong(lane) < 2) return;
    const dx = player.x - a.x;
    const dz = player.z - a.z;
    const ahead = dx * Math.sin(a.yaw) + dz * Math.cos(a.yaw);
    const parked = this.playerParked && ahead > 0 && ahead < BACK_OFF.look + 3 && Math.abs(dx * Math.cos(a.yaw) - dz * Math.sin(a.yaw)) < 2.3 && Math.abs((player.y ?? 0) - (a.y ?? 0)) < 3;
    for (const o of parked ? [{ s: a.s + ahead, mode: 'parked' }] : this.byLane.get(lane) || []) {
      if (o === a || (o.mode !== 'wreck' && o.mode !== 'parked')) continue;
      const ds = o.s - a.s;
      if (ds <= 0 || ds > BACK_OFF.look + (parked ? 3 : 0)) continue;
      a.backedAt = this.time;
      // Only where there is a way round.
      const free = (this.net.byRoad.get(lane.road.id) || []).some((l) => l.dir === lane.dir && Math.abs(l.index - lane.index) === 1 && this.openAhead(l, a.s) > ds + 15);
      if (free && this.roomFor(a, -1, 2)) a.man = beginManeuver(0, { gear: -1, back: BACK_OFF.by, lane });
      return;
    }
  }

  /** How many lanes go this lane's way. @param {Lane} lane */
  lanesAlong(lane) {
    return (this.net.byRoad.get(lane.road.id) || []).filter((l) => l.dir === lane.dir).length;
  }

  /** The player has knocked a police car over: it is out of the chase until a colleague puts it back on its wheels. @param {Agent} a */
  topple(a) {
    a.toppled = { t: 0, right: 0, from: 0, pursuit: a.pursuit, ask: 0 };
    a.mode = 'wreck';
    a.wreckAge = 0;
    a.pursuit = false;
    a.free = false;
    a.helping = null;
    a.slotId = null;
    a.ex = a.ez = 0;
    a.changeDuration = 0;
  }

  /** @param {Agent} a @param {number} dt */
  stepToppled(a, dt) {
    const t = /** @type {NonNullable<Agent['toppled']>} */ (a.toppled);
    a.wreckAge = 0;
    if (t.right > 0) {
      t.right += dt;
      if (rightCar(a, t.from, t.right / TOPPLE.lift)) this.backUp(a);
      return;
    }
    if (a.hop && !a.hop.done) return;
    if (a.hop && !t.t) flattenUnder(a, a.hop.roll);
    // It came down on its wheels.
    if (!a.hop) {
      if (a.speed < 1) this.backUp(a);
      return;
    }
    t.t += dt;
    if (t.t > TOPPLE.burn) {
      a.playerHitAt = this.time;
      this.destroy(a);
      return;
    }
    t.ask -= dt;
    if (t.ask > 0 || this.agents.some((o) => o.helping === a)) return;
    t.ask = 0.5;
    let best = null;
    let least = TOPPLE.range;
    for (const o of this.agents) {
      if (!isUnit(o.kind) || o.pursuit !== 'chase' || o.mode !== 'drive' || o.man || o.helping || (o.ramUntil || 0) > this.time || Math.abs(o.y - a.y) > 3) continue;
      const d = Math.hypot(o.x - a.x, o.z - a.z);
      if (d < least && (!this.clear || this.clear(o, a))) {
        least = d;
        best = o;
      }
    }
    if (best) {
      best.helping = a;
      best.helpTime = 0;
      best.free = true;
      best.curve = null;
    }
  }

  /** On its wheels again, and after the player if the chase is still on. @param {Agent} a */
  backUp(a) {
    const t = /** @type {NonNullable<Agent['toppled']>} */ (a.toppled);
    a.toppled = null;
    a.hop = null;
    a.mode = 'drive';
    a.speed = 0;
    a.vx = a.vz = a.yawRate = 0;
    a.pursuit = this.agents.some((o) => o !== a && o.pursuit) ? t.pursuit : false;
    a.leave = !a.pursuit;
    a.free = true;
    if (!a.pursuit) {
      const lane = this.laneNear(a);
      if (lane) this.turnOnto(a, lane);
    }
  }

  /** A unit on its way to bump a colleague back onto its wheels. @param {Agent} a @param {number} dt */
  stepHelp(a, dt) {
    const o = /** @type {Agent} */ (a.helping);
    a.helpTime = (a.helpTime || 0) + dt;
    if (!o.toppled || o.toppled.right > 0 || !this.agents.includes(o) || a.helpTime > TOPPLE.giveUp) {
      a.helping = null;
      return;
    }
    const dx = o.x - a.x;
    const dz = o.z - a.z;
    const d = Math.hypot(dx, dz);
    const diff = wrapAngle(Math.atan2(dx, dz) - a.yaw);
    if (d < a.kind.length / 2 + o.kind.width / 2 + 1.1 && Math.abs(diff) < 0.9) {
      o.toppled.right = 1e-3;
      o.toppled.from = o.hop?.roll ?? 0;
      a.helping = null;
      a.gentleUntil = o.gentleUntil = this.time + TOPPLE.lift + 2;
      return;
    }
    if (Math.abs(diff) > 1.9 && a.speed < 5) {
      a.man = beginManeuver(a.speed, { gear: this.roomFor(a, 1, 6) ? 1 : -1 });
      return;
    }
    const most = maxYawRate(a.speed, 8) * dt;
    const turn = clamp(diff, -most, most);
    a.yaw = wrapAngle(a.yaw + turn);
    a.yawRate = dt > 0 ? turn / dt : 0;
    const v0 = Math.min(18, 3 + Math.max(0, d - 5) * 0.9) * (Math.abs(diff) > 0.6 ? 0.5 : 1);
    const acc = clamp((v0 - a.speed) * 2.5, -9, a.kind.accel * 1.4);
    a.brake = acc < -1.2 ? 1 : 0;
    a.speed = Math.max(0, a.speed + acc * dt);
    a.vx = Math.sin(a.yaw) * a.speed;
    a.vz = Math.cos(a.yaw) * a.speed;
    a.x += a.vx * dt;
    a.z += a.vz * dt;
    if (this.groundAt) a.y = this.groundAt(a.x, a.z, a.y);
    if (a.lane) a.s = clamp(this.net.laneS(a.lane, a.lane.road.path.nearest(a.x, a.z).s), 0, a.lane.length);
  }

  /**
   * Holds a car on its lane by steering it, as its driver would: the nose turns toward a point ahead on the lane and the car goes where the nose
   * points. A change of lane, a dodge and the way back after a knock are all this; a car that stands does not move sideways.
   * @param {Agent} a @param {number} dt
   */
  steerToLane(a, dt) {
    const q = this.net.sample(a.lane, a.s, this._q);
    const laneYaw = Math.atan2(q.tx, q.tz);
    const keen = this.isRival(a) || isUnit(a.kind);
    // Where it is from its lane, to the left and along it and where it wants to be: a panicking car at the curb.
    let e = (a.ex || 0) * q.tz - (a.ez || 0) * q.tx;
    const along = ((a.ex || 0) * q.tx + (a.ez || 0) * q.tz) * Math.exp(-dt * 2);
    const aim = a.pass ? a.pass.off : (a.shy && this.time < (a.shyUntil ?? 0) ? a.shy : this.siren(a) ? this.squeeze(a) : 0);
    const v = a.speed;
    // The bend of the road itself is steered along with; the nose is only what the car stands off it.
    const went = a.steer && this.time - a.steer.time < dt * 1.5 ? a.steer.yaw : laneYaw;
    let nose = wrapAngle(a.yaw - went);
    if (a.steer) {
      a.steer.time = this.time;
      a.steer.yaw = laneYaw;
    } else a.steer = { time: this.time, yaw: laneYaw };
    const look = Math.max(STEER.near, v * (keen ? STEER.keen : STEER.calm));
    const bearing = Math.atan2(aim - e, look);
    const most = Math.min(1 / STEER.radius, (keen || Math.abs(nose) > STEER.nose ? STEER.keenG : STEER.calmG) / Math.max(1, v * v));
    nose += v * clamp((2 * Math.sin(wrapAngle(bearing - nose))) / look, -most, most) * dt;
    e += v * Math.sin(nose) * dt;
    // Across the lane it gets along the road only by its share.
    if (Math.abs(nose) > STEER.nose) {
      a.s = Math.max(0, a.s - v * (1 - Math.cos(nose)) * dt);
      // A racer or a police car catches it at speed; only far across the road does it have to slow right down.
      a.cap = keen ? Math.min(Math.abs(nose) < 0.8 ? STEER.slowKeen : STEER.slow, this.shoreSpeedCap(a)) : STEER.slow;
      a.capUntil = this.time + (keen ? 0.1 : 0.3);
    }
    a.ex = q.tz * e + q.tx * along;
    a.ez = -q.tx * e + q.tz * along;
    a.x = q.x + a.ex;
    a.z = q.z + a.ez;
    a.y = q.y;
    a.yaw = wrapAngle(laneYaw + nose);
    a.vx = Math.sin(a.yaw) * v;
    a.vz = Math.cos(a.yaw) * v;
    a.yawRate = 0;
    if (a.changeDuration > 0) {
      // The time it takes counts while the car rolls: one that stands in a queue is still on its way over.
      if (v > 1) a.changeTimer += dt;
      if ((Math.abs(e - aim) < 0.3 && Math.abs(nose) < 0.04) || a.changeTimer > a.changeDuration * 3) {
        a.changeDuration = 0;
        a.changeFromLane = null;
        // The move is over, so the signal that announced it goes off.
        this.clearSignal(a);
      }
    }
  }

  /**
   * Delayed, smoothed player estimate for a unit.
   * @param {Agent} a @param {number} dt @param {{ x: number, z: number, speed: number, vx?: number, vz?: number, yaw?: number }} player
   */
  estimatedPlayer(a, dt, player) {
    const delay = 0.18 + 0.04 * ((a.id % 4) / 3);
    const targetT = this.time - delay;
    let delayed = null;
    if (this.playerHistory.length > 0) {
      if (targetT <= this.playerHistory[0].t) {
        delayed = this.playerHistory[0];
      } else {
        for (let i = this.playerHistory.length - 1; i >= 0; i--) {
          if (this.playerHistory[i].t <= targetT) {
            const h0 = this.playerHistory[i];
            const h1 = this.playerHistory[i + 1] ?? h0;
            const dtH = h1.t - h0.t;
            const u = dtH > 1e-6 ? (targetT - h0.t) / dtH : 0;
            delayed = {
              x: h0.x + (h1.x - h0.x) * u,
              z: h0.z + (h1.z - h0.z) * u,
              vx: h0.vx + (h1.vx - h0.vx) * u,
              vz: h0.vz + (h1.vz - h0.vz) * u,
              speed: h0.speed + (h1.speed - h0.speed) * u,
              yaw: h0.yaw + (h1.yaw - h0.yaw) * u,
            };
            break;
          }
        }
      }
    }
    if (!delayed) {
      const pvx = player.vx ?? (player.speed !== undefined && player.yaw !== undefined ? Math.sin(player.yaw) * player.speed : 0);
      const pvz = player.vz ?? (player.speed !== undefined && player.yaw !== undefined ? Math.cos(player.yaw) * player.speed : 0);
      delayed = { x: player.x, z: player.z, vx: pvx, vz: pvz, speed: player.speed ?? 0, yaw: player.yaw ?? 0 };
    }

    if (!a.playerEst) {
      a.playerEst = { x: delayed.x, z: delayed.z, vx: delayed.vx, vz: delayed.vz, speed: delayed.speed, yaw: delayed.yaw };
    } else {
      const tau = 0.38 + 0.04 * ((a.id % 3) / 2);
      const alpha = 1 - Math.exp(-dt / tau);
      a.playerEst.x += alpha * (delayed.x - a.playerEst.x);
      a.playerEst.z += alpha * (delayed.z - a.playerEst.z);
      a.playerEst.vx += alpha * (delayed.vx - a.playerEst.vx);
      a.playerEst.vz += alpha * (delayed.vz - a.playerEst.vz);
      a.playerEst.speed += alpha * (delayed.speed - a.playerEst.speed);
      a.playerEst.yaw += alpha * (delayed.yaw - a.playerEst.yaw);
    }
    return a.playerEst;
  }

  /**
   * Computes a slot's world position relative to `player`, clamped laterally to `pAt`'s carriageway
   * when on a road.
   * @param {SwarmSlot} slot
   * @param {{ x: number, z: number, yaw?: number }} player
   * @param {{ lane: Lane, s: number } | null} pAt
   * @param {number} width
   */
  slotWorld(slot, player, pAt, width) {
    const pyaw = player.yaw ?? 0;
    const fwdX = Math.sin(pyaw);
    const fwdZ = Math.cos(pyaw);
    const leftX = Math.cos(pyaw);
    const leftZ = -Math.sin(pyaw);
    let across = slot.across;
    if (pAt) {
      const road = pAt.lane.road;
      const dir = pAt.lane.dir;
      const pPs = dir > 0 ? pAt.s : road.path.length - pAt.s;
      const qp = road.path.sample(pPs, this._r);
      const rLeftX = qp.tz * dir;
      const rLeftZ = -qp.tx * dir;
      const pAcross = (player.x - qp.x) * rLeftX + (player.z - qp.z) * rLeftZ;
      const sign = rLeftX * leftX + rLeftZ * leftZ >= 0 ? 1 : -1;
      const limit = Math.max(0, road.hwAt(pPs) - width / 2 - EDGE_MARGIN);
      const clamped = clamp(pAcross + slot.across * sign, -limit, limit);
      across = (clamped - pAcross) * sign;
    }
    return {
      x: player.x + fwdX * slot.along + leftX * across,
      z: player.z + fwdZ * slot.along + leftZ * across,
      across,
    };
  }

  /**
   * Assigns swarm slots within `SLOT_RANGE` by nearness, preserving existing assignments unless
   * lost or a much closer slot/swap exists, and schedules heat-4+ staggered ramming pushes.
   * @param {{ x: number, y?: number, z: number, yaw?: number, speed?: number }} player
   */
  assignSlots(player) {
    let ref = player;
    if (this.playerHistory.length > 0) {
      const targetT = this.time - 0.18;
      if (targetT <= this.playerHistory[0].t) {
        ref = this.playerHistory[0];
      } else {
        for (let i = this.playerHistory.length - 1; i >= 0; i--) {
          if (this.playerHistory[i].t <= targetT) {
            ref = this.playerHistory[i];
            break;
          }
        }
      }
    }
    const pyaw = ref.yaw ?? 0;
    const fwdX = Math.sin(pyaw);
    const fwdZ = Math.cos(pyaw);
    const py = (player.y ?? -Infinity) + 0.5;
    const pAt = ref.yaw !== undefined
      ? this.net.locate(ref.x, ref.z, ref.yaw, py, 2)
      : (this.net.lanesAt(ref.x, ref.z, py, 2)[0] ?? null);

    /** @type {Agent[]} */
    const eligible = [];
    for (const a of this.agents) {
      const ok = isUnit(a.kind) && a.mode === 'drive' && (a.pursuit === true || a.pursuit === 'chase')
        && !a.leave && !a.home && !a.exit && !a.quarry && !a.chase
        && Math.hypot(a.x - ref.x, a.z - ref.z) <= SLOT_RANGE;
      if (ok) eligible.push(a);
      else {
        a.slotId = null;
        a.ramUntil = 0;
      }
    }
    if (!eligible.length) {
      this.ramUnitId = null;
      return;
    }

    /** @param {Agent} a */
    const alongOf = (a) => (a.x - ref.x) * fwdX + (a.z - ref.z) * fwdZ;
    const roadHw = pAt ? pAt.lane.road.hwAt(pAt.lane.dir > 0 ? pAt.s : pAt.lane.road.path.length - pAt.s) : Infinity;
    const allowWide = roadHw >= 5.0;
    const boxes = this.heat >= BOX_HEAT;
    const slotPos = SWARM_SLOTS.map((s) => this.slotWorld(s, ref, pAt, 1.9));
    // No room between the player and the rail: whoever took that door drove at the player's bumper, right before the chase camera.
    const shut = SWARM_SLOTS.map((s, i) => s.role === 'door' && Math.abs(slotPos[i].across) < DOOR_ROOM);
    /** @param {Agent} u @param {Set<number>} taken */
    const bestSlotFor = (u, taken, maxTier = Infinity) => {
      const uAhead = alongOf(u) > 0;
      let bestSi = -1;
      let bestTier = maxTier + 1;
      let bestD = Infinity;
      for (let si = 0; si < SWARM_SLOTS.length; si++) {
        if (taken.has(si) || shut[si]) continue;
        const slot = SWARM_SLOTS[si];
        if (slot.front && !(boxes && uAhead)) continue;
        if (slot.wide && !allowWide) continue;
        const tier = slot.tier;
        if (tier > bestTier || tier > maxTier) continue;
        const d = Math.hypot(u.x - slotPos[si].x, u.z - slotPos[si].z);
        if (tier < bestTier || d < bestD) {
          bestTier = tier;
          bestD = d;
          bestSi = si;
        }
      }
      return bestSi;
    };
    /** @param {SwarmSlot} slot */
    const rankOf = (slot) => slot.tier;

    /** @type {Set<number>} */
    const used = new Set();
    eligible.sort((p, q) => Math.hypot(p.x - ref.x, p.z - ref.z) - Math.hypot(q.x - ref.x, q.z - ref.z));

    for (const a of eligible) {
      if (a.slotId == null) continue;
      const slot = SWARM_SLOTS[a.slotId];
      if (!slot || used.has(slot.id) || shut[slot.id] || (slot.front && (!boxes || alongOf(a) < -3)) || (slot.wide && !allowWide)) {
        a.slotId = null;
      } else {
        used.add(slot.id);
      }
    }

    for (const a of eligible) {
      if (a.slotId != null) continue;
      const si = bestSlotFor(a, used);
      if (si >= 0) {
        a.slotId = si;
        used.add(si);
      }
    }

    for (let pass = 0; pass < 4; pass++) {
      let promoted = false;
      for (const a of eligible) {
        if (a.slotId == null || a.id === this.ramUnitId) continue;
        const curSlot = SWARM_SLOTS[a.slotId];
        const curRank = rankOf(curSlot);
        if (curRank > 0) {
          const upSi = bestSlotFor(a, used, curRank - 1);
          if (upSi >= 0) {
            used.delete(curSlot.id);
            a.slotId = upSi;
            used.add(upSi);
            promoted = true;
          }
        }
      }
      if (!promoted) break;
    }

    for (const a of eligible) {
      if (a.slotId == null || a.id === this.ramUnitId) continue;
      const curSlot = SWARM_SLOTS[a.slotId];
      const curRank = rankOf(curSlot);
      const curD = Math.hypot(a.x - slotPos[curSlot.id].x, a.z - slotPos[curSlot.id].z);
      const uAhead = alongOf(a) > 0;
      let bestSi = -1;
      let bestD = curD - SLOT_FREE_SWAP;
      for (let si = 0; si < SWARM_SLOTS.length; si++) {
        if (used.has(si) || shut[si]) continue;
        const cand = SWARM_SLOTS[si];
        if (cand.front && !(boxes && uAhead)) continue;
        if (cand.wide && !allowWide) continue;
        if (rankOf(cand) !== curRank) continue;
        const d = Math.hypot(a.x - slotPos[si].x, a.z - slotPos[si].z);
        if (d < bestD) {
          bestD = d;
          bestSi = si;
        }
      }
      if (bestSi >= 0) {
        used.delete(curSlot.id);
        a.slotId = bestSi;
        used.add(bestSi);
      }
    }

    for (let i = 0; i < eligible.length; i++) {
      const a = eligible[i];
      if (a.slotId == null || a.id === this.ramUnitId) continue;
      const sa = SWARM_SLOTS[a.slotId];
      const aAhead = alongOf(a) > 0;
      for (let j = i + 1; j < eligible.length; j++) {
        const b = eligible[j];
        if (b.slotId == null || b.id === this.ramUnitId) continue;
        const sb = SWARM_SLOTS[b.slotId];
        if ((sb.front && !aAhead) || (sa.front && alongOf(b) <= 0)) continue;
        const curCost = Math.hypot(a.x - slotPos[sa.id].x, a.z - slotPos[sa.id].z)
          + Math.hypot(b.x - slotPos[sb.id].x, b.z - slotPos[sb.id].z);
        const swapCost = Math.hypot(a.x - slotPos[sb.id].x, a.z - slotPos[sb.id].z)
          + Math.hypot(b.x - slotPos[sa.id].x, b.z - slotPos[sa.id].z);
        if (swapCost + SLOT_PAIR_SWAP < curCost) {
          a.slotId = sb.id;
          b.slotId = sa.id;
          break;
        }
      }
    }

    if (this.heat < RAM_HEAT) {
      this.ramUnitId = null;
      for (const a of eligible) a.ramUntil = 0;
      return;
    }
    if (this.ramUnitId != null) {
      const rammer = eligible.find((a) => a.id === this.ramUnitId);
      const rSlot = rammer && rammer.slotId != null ? SWARM_SLOTS[rammer.slotId] : null;
      if (!rammer || !rSlot || (rSlot.role !== 'door' && rSlot.role !== 'bumper') || this.time >= (rammer.ramUntil ?? 0)) {
        if (rammer) rammer.ramUntil = 0;
        this.ramUnitId = null;
      }
    }
    if (this.ramUnitId == null && this.time >= this.nextRamAt && (player.speed ?? BUST_SPEED) >= BUST_SPEED) {
      const cands = eligible.filter((a) => {
        if (a.slotId == null || !a.kind.rams) return false;
        const s = SWARM_SLOTS[a.slotId];
        if (!s || (s.role !== 'door' && s.role !== 'bumper')) return false;
        return Math.hypot(a.x - player.x, a.z - player.z) < 25;
      });
      if (!cands.length) {
        // The ones that ram wait farther back: the nearest changes places with a car at the player's side.
        const heavy = eligible.find((a) => a.kind.rams && a.slotId != null && Math.hypot(a.x - player.x, a.z - player.z) < 45);
        const light = heavy && eligible.find((a) => !a.kind.rams && a.slotId != null && ['door', 'bumper'].includes(SWARM_SLOTS[a.slotId].role));
        if (heavy && light) [heavy.slotId, light.slotId] = [light.slotId, heavy.slotId];
      }
      if (cands.length) {
        const pool = cands.length > 1 ? cands.filter((a) => a.id !== this.lastRamUnitId) : cands;
        const chosen = pool[Math.floor(this.rng.next() * pool.length)];
        chosen.ramUntil = this.time + RAM_DURATION;
        this.ramUnitId = chosen.id;
        this.lastRamUnitId = chosen.id;
        this.nextRamAt = this.time + RAM_EVERY_MIN + this.rng.next() * (RAM_EVERY_MAX - RAM_EVERY_MIN);
      }
    }
  }

  /**
   * Projected half-width of `o` perpendicular to unit direction `(tx, tz)`.
   * @param {Agent} o @param {number} tx @param {number} tz
   */
  projectedHalfWidth(o, tx, tz) {
    if (o.mode === 'parked') return Math.max(o.kind.width, o.kind.length) * 0.5;
    if (o.mode === 'wreck') {
      const fx = Math.sin(o.yaw);
      const fz = Math.cos(o.yaw);
      const cos = Math.abs(fx * tx + fz * tz);
      const sin = Math.abs(fx * tz - fz * tx);
      return (cos * o.kind.width + sin * o.kind.length) * 0.5;
    }
    return o.kind.width * 0.5;
  }

  /**
   * True when `a` has room to pass a wreck `o` on either side along `road` without hitting the
   * carriageway edge, a static shape or another stopped obstacle beside it.
   * @param {Agent} a @param {Agent} o @param {import('../world/roads.js').Road} road
   * @param {number} unitPs @param {1 | -1} dir @param {number} tx @param {number} tz
   */
  wreckBypassSide(a, o, road, unitPs, dir, tx, tz) {
    const p = road.path;
    const dx = o.x - a.x;
    const dz = o.z - a.z;
    const dAlong = dx * tx + dz * tz;
    const oPs = p.wrapS(unitPs + dir * Math.max(0, dAlong));
    const q = p.sample(oPs, this._q);
    const rTx = q.tx * dir;
    const rTz = q.tz * dir;
    const lx = rTz;
    const lz = -rTx;
    const halfW = a.kind.width * 0.5;
    const limit = Math.max(0, road.hwAt(oPs) - halfW - EDGE_MARGIN);
    const oLat = (o.x - q.x) * lx + (o.z - q.z) * lz;
    const oHalfW = this.projectedHalfWidth(o, rTx, rTz);
    const need = halfW + oHalfW + 0.25;
    const sides = [oLat + need, oLat - need];
    /** @type {number[]} */
    const open = [];
    for (const off of sides) {
      if (Math.abs(off) > limit) continue;
      if (this.hitWorld && this.hitWorld(q.x + lx * off, q.z + lz * off, halfW + 0.1, a.y)) continue;
      let blocked = false;
      for (const b of this.agents) {
        if (b === a || b === o || (b.mode !== 'wreck' && b.mode !== 'parked' && !b.barrier)) continue;
        if (Math.abs(b.y - o.y) > 2.5) continue;
        const bAlong = (b.x - q.x) * rTx + (b.z - q.z) * rTz;
        if (Math.abs(bAlong) > 8) continue;
        const bLat = (b.x - q.x) * lx + (b.z - q.z) * lz;
        if (Math.abs(off - bLat) < halfW + this.projectedHalfWidth(b, rTx, rTz) + 0.15) {
          blocked = true;
          break;
        }
      }
      if (!blocked) open.push(off);
    }
    return open;
  }

  /**
   * Picks the nearest lateral offset on `road` to `want` that clears static shapes ahead (toll
   * booth islands, gore barriers) and slower obstacles or wrecks (looking `WRECK_LOOK_TIME` s
   * ahead for wrecks and burnt units).
   * @param {Agent} a @param {import('../world/roads.js').Road} road @param {number} unitPs
   * @param {1 | -1} dir @param {number} want @param {number} limit
   */
  avoidAcross(a, road, unitPs, dir, want, limit) {
    const p = road.path;
    const halfW = a.kind.width / 2;
    const look = clamp(a.speed * 1.8, 35, 90);
    const wreckLook = Math.max(look, a.speed * WRECK_LOOK_TIME);
    const nearToll = road.widen.length > 0 && road.hwAt(p.wrapS(unitPs + dir * 48)) > road.hw + 0.2;
    const probes = nearToll ? TOLL_PROBES : AVOID_PROBES;
    const probeR = halfW + (nearToll ? 0.35 : 0.15);
    const p0x = [];
    const p0z = [];
    const p0lx = [];
    const p0lz = [];
    if (this.hitWorld) {
      for (const d of probes) {
        const s = p.wrapS(unitPs + dir * d);
        const q = p.sample(s, this._q);
        p0x.push(q.x);
        p0z.push(q.z);
        p0lx.push(q.tz * dir);
        p0lz.push(-q.tx * dir);
      }
    }
    const q0 = p.sample(p.wrapS(unitPs), this._r);
    const tx0 = q0.tx * dir;
    const tz0 = q0.tz * dir;
    const lx0 = tz0;
    const lz0 = -tx0;
    /** @type {{ lat: number, d: number, hw: number, urgent: number, wreck: boolean }[]} */
    const blocks = [];
    for (const o of this.agents) {
      if (o === a || o.mode === 'parked') continue;
      const stopped = o.mode === 'wreck' || !!o.barrier;
      const maxD = stopped ? wreckLook : look;
      if (Math.abs(o.x - a.x) > maxD + 10 || Math.abs(o.z - a.z) > maxD + 10 || Math.abs(o.y - a.y) > 2.5) continue;
      const dx = o.x - q0.x;
      const dz = o.z - q0.z;
      const dAlong = dx * tx0 + dz * tz0;
      if (dAlong < 2 || dAlong > maxD) continue;
      const oSpeed = stopped ? 0 : Math.max(0, (o.vx ?? 0) * tx0 + (o.vz ?? 0) * tz0);
      const chasingPol = isUnit(o.kind) && !!o.pursuit && o.pursuit !== 'search' && o.mode === 'drive';
      if (!stopped && oSpeed >= a.speed - (chasingPol ? 3 : 2)) continue;
      const oReach = stopped ? this.projectedHalfWidth(o, tx0, tz0) : o.kind.width / 2;
      const lat = dx * lx0 + dz * lz0;
      blocks.push({ lat, d: dAlong, hw: halfW + oReach + (chasingPol ? 0.1 : 0.4), urgent: stopped ? 2 : 1, wreck: o.mode === 'wreck' });
    }
    /** @param {number} off */
    const score = (off) => {
      let worst = Infinity;
      if (this.hitWorld) {
        for (let i = 0; i < p0x.length; i++) {
          if (this.hitWorld(p0x[i] + p0lx[i] * off, p0z[i] + p0lz[i] * off, probeR, a.y)) {
            worst = 0;
            break;
          }
        }
      }
      if (worst > 0) {
        for (let i = 0; i < blocks.length; i++) {
          const b = blocks[i];
          if (Math.abs(off - b.lat) < b.hw) worst = Math.min(worst, b.d / b.urgent);
        }
      }
      return worst;
    };
    const wantScore = score(want);
    if (wantScore === Infinity) return want;
    /** @type {number[]} */
    const cands = [];
    let maxHw = road.hw;
    if (nearToll) {
      for (const d of probes) maxHw = Math.max(maxHw, road.hwAt(p.wrapS(unitPs + dir * d)));
    }
    const scale = maxHw / Math.max(0.1, road.hw);
    const candLimit = nearToll ? Math.max(limit, maxHw - halfW - EDGE_MARGIN) : limit;
    for (const lane of this.net.byRoad.get(road.id) || []) {
      if (lane.dir === dir) cands.push(clamp(lane.offset * scale, -candLimit, candLimit));
    }
    for (const off of [0, 1.8, -1.8, 3.2, -3.2, limit, -limit]) cands.push(clamp(off, -limit, limit));
    for (const b of blocks) {
      if (!b.wreck) continue;
      const lCand = b.lat + b.hw + 0.1;
      const rCand = b.lat - b.hw - 0.1;
      if (Math.abs(lCand) <= limit) cands.push(lCand);
      if (Math.abs(rCand) <= limit) cands.push(rCand);
    }
    cands.sort((p1, p2) => Math.abs(p1 - want) - Math.abs(p2 - want));
    let bestOff = want;
    let bestScore = wantScore;
    for (const c of cands) {
      const sc = score(c);
      if (sc === Infinity) return c;
      if (sc > bestScore) {
        bestScore = sc;
        bestOff = c;
      }
    }
    return bestOff;
  }

  /**
   * True when `fromLane` and `toLane` lie on the same road or on linked carriageway pieces.
   * @param {Lane} fromLane @param {Lane} toLane
   */
  linkedLane(fromLane, toLane) {
    if (fromLane.road.id === toLane.road.id) return true;
    for (const e of fromLane.ends) {
      if (e.kind !== 'end') continue;
      if (e.lane.road.id === toLane.road.id) return true;
      for (const e2 of e.lane.ends) {
        if (e2.kind === 'end' && e2.lane.road.id === toLane.road.id) return true;
      }
    }
    for (const e of toLane.ends) {
      if (e.kind === 'end' && e.lane.road.id === fromLane.road.id) return true;
    }
    for (const m of fromLane.mids) {
      if (m.kind === 'exit' && m.lane.road.id === toLane.road.id) return true;
    }
    return false;
  }

  /**
   * Maximum speed allowed now to make bends ahead on `road` within `latGrip`.
   * @param {import('../world/roads.js').Road} road @param {number} ps @param {1 | -1} dir
   * @param {number} speed @param {number} latGrip @param {number} [aBrake]
   */
  bendSpeed(road, ps, dir, speed, latGrip, aBrake = 6.5) {
    const p = road.path;
    const lookDist = clamp(speed * 3.0, 40, 200);
    const chord = 24;
    let best = Infinity;
    for (let d = 0; d <= lookDist; d += 16) {
      const s1 = ps + dir * d;
      const s2 = s1 + dir * chord;
      if (!p.closed && (s1 < 0 || s1 > p.length || s2 < 0 || s2 > p.length)) continue;
      const q1 = p.sample(s1, this._q);
      const q2 = p.sample(s2, this._r);
      const turn = Math.abs(wrapAngle(Math.atan2(q2.tx, q2.tz) - Math.atan2(q1.tx, q1.tz)));
      if (turn < 0.02) continue;
      const kappa = turn / chord;
      const vBend = Math.sqrt((latGrip * 0.9) / kappa);
      const vAllow = Math.sqrt(vBend * vBend + 2 * aBrake * Math.max(0, d - 6));
      if (vAllow < best) best = vAllow;
    }
    return best === Infinity ? Infinity : Math.max(6, best);
  }

  /**
   * A pursuing unit within `CHASE_RANGE` of the player leaves its lane: on the same road (or a
   * linked carriageway piece) more than `ROAD_AIM_MIN` m away it follows the road path ahead
   * plus its swarm slot's lateral offset clamped to stay on the carriageway; otherwise it aims
   * straight for its slot. Brakes for bends ahead using the bend radius speed limit.
   * @param {Agent} a @param {number} dt @param {{ x: number, y?: number, z: number, speed: number, vx?: number, vz?: number, yaw?: number }} player
   */
  stepChase(a, dt, player) {
    const chase = a.chase?.role === 'unit' ? a.chase : null;
    const heat = chase ? chase.heat : a.hunts ? Math.max(3, this.heat) : this.heat;
    let est;
    if (a.quarry || this.fooled(a)) {
      const tvx = player.vx ?? (player.speed !== undefined && player.yaw !== undefined ? Math.sin(player.yaw) * player.speed : 0);
      const tvz = player.vz ?? (player.speed !== undefined && player.yaw !== undefined ? Math.cos(player.yaw) * player.speed : 0);
      if (!a.playerEst) {
        a.playerEst = { x: player.x, z: player.z, vx: tvx, vz: tvz, speed: player.speed ?? 0, yaw: player.yaw ?? 0 };
      } else {
        const tau = 0.32;
        const alpha = 1 - Math.exp(-dt / tau);
        a.playerEst.x += alpha * (player.x - a.playerEst.x);
        a.playerEst.z += alpha * (player.z - a.playerEst.z);
        a.playerEst.vx += alpha * (tvx - a.playerEst.vx);
        a.playerEst.vz += alpha * (tvz - a.playerEst.vz);
        a.playerEst.speed += alpha * ((player.speed ?? 0) - a.playerEst.speed);
        a.playerEst.yaw = wrapAngle((a.playerEst.yaw ?? 0) + alpha * wrapAngle((player.yaw ?? 0) - (a.playerEst.yaw ?? 0)));
      }
      est = a.playerEst;
    } else {
      est = this.estimatedPlayer(a, dt, player);
    }
    const realDist = Math.hypot(player.x - a.x, player.z - a.z);
    const pvx = est.vx;
    const pvz = est.vz;
    const slot = chase
      ? (CHASE_PLACES[chase.slot] ?? null)
      : (a.slotId != null ? SWARM_SLOTS[a.slotId] : null);
    let ramming = false;
    if (chase && slot) {
      if (heat >= 3) {
        let ram = this.chaseRam.get(chase.id);
        if (!ram) this.chaseRam.set(chase.id, (ram = { unitId: null, lastId: null, until: 0, nextAt: this.time + 2.5 }));
        if (ram.unitId === a.id && this.time >= ram.until) ram.unitId = null;
        if (a.kind.rams && ram.unitId == null && this.time >= ram.nextAt && realDist < 25 && a.id !== ram.lastId) {
          ram.unitId = a.id;
          ram.lastId = a.id;
          ram.until = this.time + 1.2;
          ram.nextAt = this.time + 5;
        }
        ramming = ram.unitId === a.id && this.time < ram.until;
      }
    } else {
      ramming = this.heat >= RAM_HEAT && this.ramUnitId === a.id && this.time < (a.ramUntil ?? 0);
    }
    let slotAlong = slot ? slot.along : 0;
    let slotAcross = slot ? slot.across : 0;
    if (ramming && slot) {
      if (slot.role === 'door') {
        slotAlong = 0;
        slotAcross = 0;
      } else if (slot.role === 'bumper') {
        slotAlong = 0;
        slotAcross = slot.across * 0.25;
      }
    }
    const estYaw = est.yaw ?? player.yaw ?? 0;
    const eFwdX = Math.sin(estYaw);
    const eFwdZ = Math.cos(estYaw);
    const eLeftX = Math.cos(estYaw);
    const eLeftZ = -Math.sin(estYaw);
    const ay = (a.y ?? -Infinity) + 0.5;
    const py = (player.y ?? -Infinity) + 0.5;
    const uAt = this.net.locate(a.x, a.z, a.yaw, ay, 2);
    if (chase && uAt) {
      a.lane = uAt.lane;
      a.s = uAt.s;
    }
    const pAt = this.net.locate(est.x, est.z, estYaw, py, 2)
      || (player.yaw === undefined ? (this.net.lanesAt(est.x, est.z, py, 2)[0] ?? null) : null);

    let effAcross = slotAcross;
    if (pAt && slot) {
      const road = pAt.lane.road;
      const dir = pAt.lane.dir;
      const pPs = dir > 0 ? pAt.s : road.path.length - pAt.s;
      const qp = road.path.sample(pPs, this._r);
      const rLeftX = qp.tz * dir;
      const rLeftZ = -qp.tx * dir;
      const pAcross = (est.x - qp.x) * rLeftX + (est.z - qp.z) * rLeftZ;
      const sign = rLeftX * eLeftX + rLeftZ * eLeftZ >= 0 ? 1 : -1;
      const limit = Math.max(0, road.hwAt(pPs) - a.kind.width / 2 - EDGE_MARGIN);
      const clamped = clamp(pAcross + slotAcross * sign, -limit, limit);
      effAcross = (clamped - pAcross) * sign;
    }

    let tx = est.x + eFwdX * slotAlong + eLeftX * effAcross + pvx * CHASE_LEAD;
    let tz = est.z + eFwdZ * slotAlong + eLeftZ * effAcross + pvz * CHASE_LEAD;
    if ((player.speed ?? 0) > 3 && Math.cos(wrapAngle(estYaw - a.yaw)) > 0.3) {
      const unitAlongEst = (a.x - est.x) * eFwdX + (a.z - est.z) * eFwdZ;
      const aimAlong = (tx - a.x) * eFwdX + (tz - a.z) * eFwdZ;
      if (aimAlong < 10) {
        const liftAlong = Math.max(unitAlongEst + Math.max(10, a.speed * 0.5), slotAlong);
        tx = est.x + eFwdX * liftAlong + eLeftX * effAcross;
        tz = est.z + eFwdZ * liftAlong + eLeftZ * effAcross;
      }
    }
    let unitPs = 0;
    let aimDir = /** @type {1 | -1} */ (uAt ? uAt.lane.dir : 1);
    let onRoadAim = false;
    if (uAt && pAt && realDist > ROAD_AIM_MIN && this.linkedLane(uAt.lane, pAt.lane)) {
      const sameRoad = uAt.lane.road.id === pAt.lane.road.id;
      const oppositeTwoWay = sameRoad && !uAt.lane.oneway && uAt.lane.dir !== pAt.lane.dir;
      let pastStopped = false;
      if (!a.dropped && sameRoad && (player.speed ?? 0) <= 2 && uAt.lane.dir === pAt.lane.dir) {
        let ds = pAt.s - uAt.s;
        if (uAt.lane.closed) {
          if (ds > uAt.lane.length / 2) ds -= uAt.lane.length;
          else if (ds < -uAt.lane.length / 2) ds += uAt.lane.length;
        }
        pastStopped = ds < 0;
      }
      if (!oppositeTwoWay && !pastStopped) {
        const road = uAt.lane.road;
        const dir = uAt.lane.dir;
        unitPs = dir > 0 ? uAt.s : road.path.length - uAt.s;
        const uq = road.path.sample(unitPs, this._q);
        const headOn = !!a.dropped && ((player.x - a.x) * uq.tx * dir + (player.z - a.z) * uq.tz * dir < 0);
        aimDir = /** @type {1 | -1} */ (headOn ? -dir : dir);
        let look = clamp(a.speed * ROAD_LOOKAHEAD, 8, 45);
        if (slot && realDist <= FAN_OUT_RANGE) look = Math.min(look, Math.max(10, realDist * 0.6));
        const aimPs = road.path.wrapS(unitPs + aimDir * look);
        const q = road.path.sample(aimPs, this._q);
        const dirTx = q.tx * aimDir;
        const dirTz = q.tz * aimDir;
        const leftX = dirTz;
        const leftZ = -dirTx;
        let across = slotAcross;
        if (sameRoad && uAt.lane.dir === pAt.lane.dir) {
          const playerPs = dir > 0 ? pAt.s : road.path.length - pAt.s;
          const qp = road.path.sample(playerPs, this._r);
          const pLeftX = qp.tz * dir;
          const pLeftZ = -qp.tx * dir;
          const pAcross = (est.x - qp.x) * pLeftX + (est.z - qp.z) * pLeftZ;
          across = (headOn ? -pAcross : pAcross) + slotAcross;
        } else if (slot && !sameRoad && uAt.lane.dir === pAt.lane.dir) {
          const pRoad = pAt.lane.road;
          const pPs = pAt.lane.dir > 0 ? pAt.s : pRoad.path.length - pAt.s;
          const qp = pRoad.path.sample(pPs, this._r);
          const pTx = qp.tx * pAt.lane.dir;
          const pTz = qp.tz * pAt.lane.dir;
          if (pTx * dirTx + pTz * dirTz > 0.5) {
            const pLeftX = pTz;
            const pLeftZ = -pTx;
            const pAcross = (est.x - qp.x) * pLeftX + (est.z - qp.z) * pLeftZ;
            across = pAcross + slotAcross;
          }
        }
        const hw = road.hwAt(aimPs);
        const limit = Math.max(0, hw - a.kind.width / 2 - EDGE_MARGIN);
        let clamped = clamp(across, -limit, limit);
        clamped = clamp(this.spread(a, road, unitPs, aimDir, clamped, slot ? 0.6 : 0), -limit, limit);
        if (realDist > ROAD_AIM_MIN) {
          clamped = this.avoidAcross(a, road, unitPs, aimDir, clamped, limit);
        }
        tx = q.x + leftX * clamped;
        tz = q.z + leftZ * clamped;
        onRoadAim = true;
      }
    } else if (uAt) {
      unitPs = uAt.lane.dir > 0 ? uAt.s : uAt.lane.road.path.length - uAt.s;
    }
    let aimYaw = Math.atan2(tx - a.x, tz - a.z);
    const h = health(a);
    if (h < 0.5) {
      const phase = (a.id * 1.7) % (Math.PI * 2);
      aimYaw += 0.15 * Math.sin(2 * Math.PI * 0.6 * this.time + phase);
    }
    const diff = wrapAngle(aimYaw - a.yaw);
    const wet = clamp(this.weather || 0, 0, 1);
    const latGrip = 8 * (1 - 0.25 * wet) * (this.time < (a.oilUntil ?? 0) ? 0.45 : 1);
    const maxTurn = maxYawRate(a.speed, latGrip) * dt;
    const turn = clamp(diff, -maxTurn, maxTurn);
    a.yawRate = dt > 0 ? turn / dt : 0;
    a.yaw += turn;

    const scanDist = Math.max(90, a.speed * WRECK_LOOK_TIME);
    const halfWidth = a.kind.width / 2 + 0.35;
    const sinYaw = Math.sin(a.yaw);
    const cosYaw = Math.cos(a.yaw);
    let nearestObsGap = Infinity;
    let nearestObsSpeed = 0;
    let nearestPolGap = Infinity;
    let nearestPolSpeed = 0;

    for (const o of this.agents) {
      if (o === a) continue;
      const dx = o.x - a.x;
      const dz = o.z - a.z;
      const dAlong = dx * sinYaw + dz * cosYaw;
      if (dAlong <= 0 || dAlong > scanDist) continue;
      const dLat = dx * cosYaw - dz * sinYaw;
      const chasingPolice = isUnit(o.kind) && ((!!o.pursuit && o.pursuit !== 'search') || (!!chase && o.chase?.id === chase.id)) && o.mode === 'drive';
      if (chasingPolice) {
        if (Math.abs(dLat) >= a.kind.width / 2 + o.kind.width / 2) continue;
        const gap = dAlong - a.kind.length / 2 - o.kind.length / 2;
        if (gap < nearestPolGap) {
          nearestPolGap = gap;
          nearestPolSpeed = Math.max(0, (o.vx ?? 0) * sinYaw + (o.vz ?? 0) * cosYaw);
        }
        continue;
      }
      if (this.yields(o)) continue;
      const oWidth = o.mode === 'parked'
        ? Math.max(o.kind.width, o.kind.length)
        : (o.mode === 'wreck' ? this.projectedHalfWidth(o, sinYaw, cosYaw) * 2 : o.kind.width);
      if (Math.abs(dLat) > halfWidth + oWidth / 2) continue;
      if (o.mode === 'wreck' && uAt) {
        const openSides = this.wreckBypassSide(a, o, uAt.lane.road, unitPs, uAt.lane.dir, sinYaw, cosYaw);
        if (openSides.length > 0) continue;
      }
      const oLength = o.mode === 'parked' ? Math.max(o.kind.width, o.kind.length) : o.kind.length;
      const gap = dAlong - a.kind.length / 2 - oLength / 2;
      if (gap < nearestObsGap) {
        nearestObsGap = gap;
        nearestObsSpeed = (o.mode === 'wreck' || o.mode === 'parked') ? 0 : Math.max(0, (o.vx ?? 0) * sinYaw + (o.vz ?? 0) * cosYaw);
      }
    }

    const pathClear = nearestObsGap > 70;
    const isBehind = (player.x - a.x) * sinYaw + (player.z - a.z) * cosYaw > 0;
    const topSpeed = this.closingTop(a, player);
    let v0 = (pathClear && isBehind) ? topSpeed : (a.kind.top ? this.pursuitSpeed(a, player) : a.lane.limit * a.kind.speed[1] * (0.7 + 0.12 * this.heat));

    const bendGrip = CHASE_BEND_GRIP * (1 - 0.25 * wet);
    const vBend = uAt ? this.bendSpeed(uAt.lane.road, unitPs, aimDir, a.speed, bendGrip) : Infinity;
    this.bendTicks++;
    if (vBend < player.speed && v0 >= player.speed) this.bendSlow++;
    v0 = Math.min(v0, vBend);

    const excessTurn = Math.abs(diff) - maxTurn;
    if (!onRoadAim && excessTurn > 0) {
      const vCorner = (latGrip * 0.8) / Math.max(0.1, Math.abs(diff));
      v0 = Math.min(v0, vCorner);
    }

    const pYaw = player.yaw ?? estYaw;
    const pFwdX = Math.sin(pYaw);
    const pFwdZ = Math.cos(pYaw);
    const unitAlong = (a.x - player.x) * pFwdX + (a.z - player.z) * pFwdZ;
    const aligned = Math.cos(wrapAngle(pYaw - a.yaw)) > 0.3;
    const alongToSlot = slotAlong - unitAlong;
    const unitAlongSpeed = a.speed * Math.cos(wrapAngle(pYaw - a.yaw));
    const slotClosing = unitAlongSpeed - player.speed;
    let arriving = false;
    if (slot && aligned && alongToSlot > 0 && slotClosing > ARRIVE_CLOSING) {
      const startDist = (slotClosing * slotClosing) / (2 * ARRIVE_DECEL);
      if (alongToSlot <= startDist) {
        const vArrive = player.speed + Math.sqrt(2 * ARRIVE_DECEL * alongToSlot);
        v0 = Math.min(v0, vArrive);
        arriving = true;
      }
    }
    if (a.kind.waitsAhead && unitAlong > 18 && unitAlong < 180 && player.speed > ARREST.stands) {
      v0 = Math.min(v0, unitAlong < 32 ? Math.max(2, player.speed * 0.35) : 4);
    } else if (slot && slot.front && aligned && unitAlong > slotAlong + 12) {
      const waitBlend = clamp((unitAlong - slotAlong - 6) / 24, 0, 1);
      v0 = Math.min(v0, Math.max(0, player.speed * (1 - 0.32 * waitBlend)));
    } else if (ramming) {
      v0 = Math.min(topSpeed, Math.max(v0, player.speed + 6));
    } else if (!arriving && slot && aligned && realDist <= 40 && player.speed > 2) {
      const alongErr = slotAlong - unitAlong;
      const matchDelta = clamp(alongErr * 0.8, -8, 12);
      v0 = Math.min(v0, Math.max(0, player.speed + matchDelta));
    } else if (!slot && realDist <= 30) {
      const approach = Math.sqrt(2 * 3.5 * Math.max(0, realDist - 4.5));
      const matchMargin = heat >= 2 && a.kind.rams ? (realDist < CONTACT_RANGE ? 3 : 1.5) : (realDist < CONTACT_RANGE ? 0.5 : 0);
      const maxClose = Math.max(matchMargin, Math.min(approach, 8));
      v0 = Math.min(v0, player.speed + maxClose);
    } else if (slot && realDist <= 30 && player.speed <= 2) {
      const slotDist = Math.hypot(
        est.x + eFwdX * slotAlong + eLeftX * effAcross - a.x,
        est.z + eFwdZ * slotAlong + eLeftZ * effAcross - a.z,
      );
      const approach = Math.sqrt(2 * 3.5 * Math.max(0, slotDist - 0.5));
      v0 = Math.min(v0, Math.max(0, Math.min(approach, 10)));
    }

    // From whatever side, they stop beside a car that stands, to arrest its driver: until 0.68.0 those that did not come from behind drove into it at full speed.
    const vStop = chase || ramming ? Infinity : stopFor(player.speed, realDist);
    if (vStop < v0) v0 = vStop;

    const vBreak = Math.min(this.breakerSpeedCap(a, Math.max(120, a.speed * 4)), onRoadAim && uAt?.lane.road === pAt?.lane.road ? Infinity : this.shoreSpeedCap(a));
    if (vBreak < v0) v0 = vBreak;

    const chaseAccel = a.kind.accel * 1.6 * (a.turbo?.phase === 'burst' ? 1.5 : 1);
    let acc = idm(a.speed, v0, chaseAccel, Infinity, 0, true);
    if (arriving) {
      const aNeed = (slotClosing * slotClosing) / (2 * Math.max(0.5, alongToSlot));
      acc = Math.min(acc, -Math.min(ARRIVE_DECEL, aNeed));
    }
    if (a.speed > vBend) acc = Math.min(acc, -clamp((a.speed - vBend) * 3, 1.5, 9.0));
    if (a.speed > vBreak) acc = Math.min(acc, -clamp((a.speed - vBreak) * 3, 2.0, 9.0));
    if (a.speed > vStop) acc = Math.min(acc, -clamp((a.speed - vStop) * 3, 2.0, 9.0));

    const targetBuffer = 3.5;
    if (nearestObsGap < Infinity) {
      if (nearestObsGap <= targetBuffer) {
        v0 = 0;
        acc = Math.min(acc, -9.0);
      } else {
        const dStop = nearestObsGap - targetBuffer;
        const closing = a.speed - nearestObsSpeed;
        if (closing > 0) {
          const aReq = (closing * closing) / (2 * Math.max(0.5, dStop));
          acc = Math.min(acc, -Math.min(9.0, aReq));
        }
        const vSafe = nearestObsSpeed + Math.sqrt(2 * 3.5 * dStop);
        v0 = Math.min(v0, vSafe);
        const obsAcc = idm(a.speed, v0, a.kind.accel * 1.6, Math.max(0.2, dStop), closing, false);
        acc = Math.min(acc, obsAcc);
      }
    }

    if (nearestPolGap < Infinity) {
      const closing = a.speed - nearestPolSpeed;
      const wanted = POLICE_GAP + Math.max(0, a.speed * POLICE_HEADWAY);
      if (nearestPolGap <= POLICE_GAP) {
        acc = Math.min(acc, -9.0);
      } else {
        const stopRoom = Math.max(0.5, nearestPolGap - POLICE_GAP);
        const aStop = closing > 0 ? (closing * closing) / (2 * stopRoom) : 0;
        if (nearestPolGap < wanted) {
          const deficit = wanted - nearestPolGap;
          acc = Math.min(acc, -Math.min(9.0, Math.max(deficit * 1.2, aStop)));
        } else if (closing > 0 && aStop > 1.0) {
          const brakeToWanted = (closing * closing) / (2 * Math.max(0.5, nearestPolGap - wanted));
          if (brakeToWanted > 1.5) acc = Math.min(acc, -Math.min(9.0, brakeToWanted));
        }
      }
    }

    if (!onRoadAim && excessTurn > 0 && a.speed > 8 / Math.max(0.1, Math.abs(diff) / 0.8)) {
      const vCorner = 8 / Math.max(0.1, Math.abs(diff) / 0.8);
      const neededBrake = (a.speed - vCorner) * 3;
      acc = Math.min(acc, -clamp(neededBrake, 1.5, 8.0));
    }

    const toward = (sinYaw * (player.x - a.x) + cosYaw * (player.z - a.z)) / Math.max(realDist, 1e-3);
    if (toward > 0.85 && !ramming && !slot) {
      const pAlong = (player.vx ?? 0) * sinYaw + (player.vz ?? 0) * cosYaw;
      const gap = realDist - a.kind.length / 2 - PLAYER_HALF + (heat >= 2 && a.kind.rams ? RAM_REACH : 0);
      acc = Math.min(acc, idm(a.speed, v0, a.kind.accel * 1.6, Math.max(0.2, gap), a.speed - pAlong, true));
    }

    // Only behind the player: who comes up beside them, to their door, has room.
    const beside = Math.abs((player.x - a.x) * cosYaw - (player.z - a.z) * sinYaw) > a.kind.width / 2 + 1.1;
    if (!a.kind.rams && toward > 0.9 && !beside) {
      const gap = realDist - a.kind.length / 2 - PLAYER_HALF - KEEP_OFF;
      const closing = a.speed - Math.max(0, (player.vx ?? 0) * sinYaw + (player.vz ?? 0) * cosYaw);
      const need = gap <= 0.3 ? 11 : (closing * closing) / (2 * gap);
      if (closing > 0 && need > ARRIVE_DECEL + 1) acc = Math.min(acc, -Math.min(11, need));
    }

    a.brake = acc < -1.2 ? 1 : 0;
    a.speed = Math.max(0, a.speed + clamp(acc, -11, chaseAccel) * dt);
    this.watchStuck(a, dt, diff, realDist, nearestPolGap);
    if (nearestObsGap < Infinity && nearestObsSpeed === 0 && a.speed < 0.25 && nearestObsGap <= targetBuffer + 3) {
      a.speed = 0;
      a.brake = 1;
    }
    const finalGripCap = 8 / Math.max(1, a.speed);
    a.yawRate = clamp(a.yawRate, -finalGripCap, finalGripCap);

    a.vx = sinYaw * a.speed;
    a.vz = cosYaw * a.speed;
    a.x += a.vx * dt;
    a.z += a.vz * dt;
    if (this.groundAt) a.y = this.groundAt(a.x, a.z, a.y);
  }

  /** Whether there is deep water at a place, for a car at height `y` by the shore. @param {number} x @param {number} z @param {number} y */
  inSea(x, z, y) {
    if (!this.groundAt) return false;
    const water = this.waterLevelAt ? this.waterLevelAt(x, z) : WATER_LEVEL;
    return y < water + SEA.low && this.groundAt(x, z, y) < water - SEA.deep;
  }

  /** Maximum speed (m/s) for a car off its lane with the sea straight ahead. @param {Agent} a */
  shoreSpeedCap(a) {
    if (this.time >= (a.shoreAt ?? 0)) {
      a.shoreAt = this.time + SEA.every;
      a.shore = Infinity;
      const far = (a.speed * a.speed) / (2 * SEA.brake) + a.speed * SEA.every + SEA.edge;
      for (let d = SEA.step; d < far && a.shore === Infinity; d += SEA.step) if (this.inSea(a.x + Math.sin(a.yaw) * d, a.z + Math.cos(a.yaw) * d, a.y)) a.shore = d;
    }
    const left = /** @type {number} */ (a.shore) - a.speed * (SEA.every - (a.shoreAt - this.time)) - SEA.edge;
    return Math.sqrt(2 * SEA.brake * Math.max(0, left));
  }

  /** A car that went into the sea does not come back. @param {Agent} a */
  sink(a) {
    if (isUnit(a.kind)) this.destroy(a, false);
    else Object.assign(a, { mode: 'wreck', free: false, curve: null, man: null, changeFromLane: null, ex: 0, ez: 0, changeDuration: 0 });
    a.wreckAge = WRECK_TIME - 3;
  }

  /**
   * Maximum speed (m/s) for a police unit approaching or inside a fallen breaker zone
   * (`FALL.hot <= t < FALL.gone`), braking down to `BLOCK_PASS_SPEED`. Units that arrive while it still comes down
   * drive into it: braking at once, only a car on the player's bumper was ever caught.
   * @param {Agent} a @param {number} scanDist
   */
  breakerSpeedCap(a, scanDist) {
    if (!this.breakers || (!isUnit(a.kind) && !(a.race && !a.race.done)) || a.mode === 'wreck') return Infinity;
    const fx = Math.sin(a.yaw);
    const fz = Math.cos(a.yaw);
    const halfW = a.kind.width * 0.5;
    const halfL = a.kind.length * 0.5;
    let best = Infinity;
    for (const b of this.breakers.list) {
      if (b.t === null || b.t < FALL.hot || b.t >= FALL.gone) continue;
      if (Math.abs((a.y ?? b.y) - b.y) > 4) continue;
      const hit = rayToZone(b, a.x, a.z, fx, fz, halfW);
      if (!hit || hit.exit < -halfL || hit.enter > scanDist) continue;
      const dEnter = Math.max(0, hit.enter - halfL - 3.5);
      const vCap = Math.sqrt(BLOCK_PASS_SPEED * BLOCK_PASS_SPEED + 2 * 3.5 * dEnter);
      if (vCap < best) best = vCap;
    }
    return best;
  }

  /**
   * Maximum speed for a chasing unit including the closing speed rule.
   * @param {Agent} a @param {{ x: number, z: number, speed: number, yaw?: number }} player
   */
  closingTop(a, player) {
    const turbo = (a.hunts || isUnit(a.kind)) && a.turbo ? a.turbo.factor : 1;
    const baseTop = ((a.kind.top ?? 160) / 3.6) * unitHealthScale(health(a)) * turbo;
    const h = a.chase?.role === 'unit' ? a.chase.heat : this.heat;
    const chasing = a.chase?.role === 'unit' || (!!a.pursuit && a.pursuit !== 'search');
    if (h >= 1 && chasing) {
      const dist = Math.hypot(player.x - a.x, player.z - a.z);
      const behind = player.yaw !== undefined
        ? (player.x - a.x) * Math.sin(player.yaw) + (player.z - a.z) * Math.cos(player.yaw)
        : dist;
      let top = closingSpeed(baseTop, h, player.speed, behind, dist);
      // The pack behind a racer keeps up on the expressway too: nobody has to be able to outrun it.
      if (a.chase && h >= 3) top = Math.max(top, (player.speed + clamp(behind / 12, 2, 20)) * unitHealthScale(health(a)));
      a.catchup = top > baseTop + 1e-6;
      return top;
    }
    a.catchup = false;
    return baseTop;
  }

  /**
   * Where across the road a chasing unit drives so that it is not queued behind another: `want`, or the free strip nearest to it, chosen again every 0.45 s.
   * @param {Agent} a @param {any} road @param {number} ps along the road's path @param {number} dir @param {number} want meters to the left of the middle
   * @param {number} keep how much it minds leaving its place
   */
  spread(a, road, ps, dir, want, keep) {
    const p = this._q;
    const at = (/** @type {number} */ x, /** @type {number} */ z) => {
      const dx = x - p.x;
      const dz = z - p.z;
      return { along: (dx * p.tx + dz * p.tz) * dir, across: (dx * p.tz - dz * p.tx) * dir };
    };
    if (this.time >= (a.fanAt ?? 0)) {
      a.fanAt = this.time + 0.45;
      road.path.sample(ps, p);
      const me = at(a.x, a.z);
      /** @type {{ along: number, across: number }[]} */
      const near = [];
      for (const o of this.agents) {
        if (o === a || !isUnit(o.kind) || o.mode !== 'drive' || Math.abs(o.x - a.x) > 45 || Math.abs(o.z - a.z) > 45) continue;
        const q = at(o.x, o.z);
        q.along -= me.along;
        if (q.along > -6 && q.along < 32) near.push(q);
      }
      const side = a.id % 2 ? 1 : -1;
      const room = road.hwAt(ps) - a.kind.width / 2 - EDGE_MARGIN;
      let best = 0;
      let least = Infinity;
      for (const off of FAN) {
        const to = want + off * side;
        if (Math.abs(to) > room + 0.3) continue;
        let cost = Math.abs(off) * (0.12 + keep) + Math.abs(to - me.across) * 0.05;
        for (const q of near) if (Math.abs(q.across - to) < 2.1) cost += q.along < 6 ? 2 : 1.4 - q.along * 0.03;
        if (cost < least) {
          least = cost;
          best = off * side;
        }
      }
      a.fan = best;
    }
    return want + (a.fan ?? 0);
  }

  /**
   * How fast a unit with its sirens on wants to go: chasing, faster than the player (more the
   * further back it is), never past its allowed closing speed; ahead of them on the same road, a
   * little slower, so that they meet instead of leading the player on out of sight; searching, a brisk patrol.
   * @param {Agent} a @param {{ x: number, z: number, speed: number, yaw?: number }} player
   */
  pursuitSpeed(a, player) {
    const behind = Math.hypot(player.x - a.x, player.z - a.z);
    const top = Math.min(this.closingTop(a, player), a.chase ? Infinity : Math.max(10, stopFor(player.speed, behind)));
    const h = a.chase?.role === 'unit' ? a.chase.heat : this.heat;
    const base = a.lane.limit * a.kind.speed[1];
    if (a.pursuit === 'search') return Math.min(top, base);
    if (player.yaw !== undefined && Math.cos(wrapAngle(player.yaw - a.yaw)) > 0.7) {
      const [dx, dz, fx, fz] = [a.x - player.x, a.z - player.z, Math.sin(player.yaw), Math.cos(player.yaw)];
      const ahead = dx * fx + dz * fz;
      // KABUTO waits ahead on the player's road for an ambush with its flamethrower.
      if (a.kind.waitsAhead && ahead > 12 && ahead < 260 && player.speed > ARREST.stands && Math.abs(dx * fz - dz * fx) < 40) {
        return Math.min(top, ahead > 28 ? 4 : Math.max(2, player.speed * 0.25));
      }
      // Eight seconds of driving off at most: one farther on, or before a player who stands, has to turn round and come.
      if (!a.outside && ahead > 15 && ahead < player.speed * 8 && player.speed > ARREST.stands && Math.abs(dx * fz - dz * fx) < 40) return Math.min(top, Math.max(0, player.speed - clamp((ahead - 10) / 8, 2, 16)));
    }
    const catchUp = player.speed * (1.1 + 0.05 * h) + clamp(behind / 20, 0, 15);
    const turbo = (a.hunts || isUnit(a.kind)) && a.turbo ? a.turbo.factor : 1;
    return Math.min(top, Math.max(base * (0.95 + 0.1 * h), catchUp) * turbo);
  }

  /**
   * A unit with its sirens on. Close, on the same level and with a clear line, it drives straight
   * at the player (`stepChase`); otherwise it takes the lanes, re-planning the shortest route to
   * the player (or to the search area) every ROUTE_EVERY seconds, U-turns included.
   * @param {Agent} a @param {number} dt @param {{ x: number, y?: number, z: number, speed: number }} player
   */
  stepPursuit(a, dt, player, goals) {
    const search = a.pursuit === 'search';
    if (!search && a.pullout) {
      this.stepPullout(a, dt, player);
      return;
    }
    const d = Math.hypot(player.x - a.x, player.z - a.z);
    const level = player.y === undefined || Math.abs(a.y - player.y) < 3;
    // On planks without a rail it stays in its lane: whoever cuts across lands in the sea.
    const shutOut = goals.length > 0 && (goals[0].lane.road.surface === 'wood' || a.lane.road.surface === 'wood' || goals.every((g) => !mayTake(a.kind, g.lane.road.def)) || (d < CHASE_RANGE && this.cutOff(a, player, goals[0].lane.road)));
    if (a.dropped && d < CHASE_RANGE) a.dropped = false;
    if (!search && !shutOut && (d < CHASE_RANGE || a.dropped) && (level || a.dropped)) {
      const clear = !this.clear || this.clear(a, player);
      a.blind = clear ? 0 : (a.blind || 0) + dt;
      if (clear || (a.free && a.blind < BLIND_TIME)) {
        a.free = true;
        a.offroad = 0;
        this.stepChase(a, dt, player);
        return;
      }
      if (a.dropped) a.dropped = false;
    }
    if (a.free && !this.rejoin(a)) {
      // Off every road (it followed the player through a car park): keep after them a while.
      a.offroad = (a.offroad || 0) + dt;
      if (a.offroad > OFFROAD_TIME && this.unseen(a, player)) {
        a.fade = 0;
        this.lost++;
      } else this.stepChase(a, dt, player);
      return;
    }
    a.routeTimer = (a.routeTimer ?? 0) - dt;
    if (this.routesLeft > 0 && (a.routeTimer <= 0 || a.routeLane !== a.lane)) this.planRoute(a, goals);
    this.stepDrive(a, dt, player);
  }

  /**
   * Patrols take up racers they see speeding (`TAIL`), only while the player is not being chased.
   * @param {number} dt
   */
  startTails(dt) {
    this.tailTimer = (this.tailTimer ?? TAIL.every) - dt;
    if (this.tailTimer > 0) return;
    this.tailTimer = TAIL.every;
    let tails = 0;
    let raceOn = false;
    for (const a of this.agents) {
      if (a.pursuit) return;
      if (a.quarry && !a.chase) tails++;
      if (a.race && !a.race.done && !a.chase && a.mode !== 'wreck') raceOn = true;
    }
    const maxTails = raceOn ? 2 : TAIL.max;
    for (const a of this.agents) {
      if (tails >= maxTails) return;
      if (!isUnit(a.kind) || a.mode !== 'drive' || a.quarry || a.chase || a.leave) continue;
      for (const r of this.agents) {
        if (!this.isRival(r) || r.mode !== 'drive' || r.duel || r.chase || r.chasedBy != null) continue;
        const racing = !!(r.race && !r.race.done);
        // In an alley a patrol that turns round for them shuts the whole race in.
        if (racing && r.race?.route.alley) continue;
        const range = racing ? 120 : TAIL.range;
        const chance = racing ? RACE.police : TAIL.chance;
        if (Math.abs(r.x - a.x) > range || Math.abs(r.z - a.z) > range || Math.abs(r.y - a.y) > 3) continue;
        if (Math.hypot(r.x - a.x, r.z - a.z) > range) continue;
        if (!racing && r.speed < r.lane.limit * TAIL.over) continue;
        if (this.clear && !this.clear(a, r)) continue;
        if (this.rng.next() > chance) continue;
        a.quarry = r;
        a.tailTime = 0;
        a.routeLane = null;
        r.chasedBy = a.id;
        tails++;
        break;
      }
    }
  }

  /**
   * Fast lane occupancy check using `byLane` only (never scans `this.agents`).
   * @param {Lane} lane @param {number} s @param {number} gap
   */
  crowdedFast(lane, s, gap) {
    for (const o of this.byLane.get(lane) || []) {
      let d = Math.abs(o.s - s);
      if (lane.closed) d = Math.min(d, lane.length - d);
      if (d < gap) return true;
    }
    return false;
  }

  /**
   * Checks whether a chase column unit may change into `target` using `byLane` only.
   * @param {Agent} a @param {Lane} target @param {{ x: number, z: number, speed: number }} [player]
   */
  columnChangeSafe(a, target, player) {
    for (const stop of a.lane.stops) {
      const d = stop.s - a.s;
      if (d >= (stop.yield ? -15 : -2) && d < 20 && !a.quarry) return false;
    }
    if (this.hitWorld) {
      const dur = clamp(1.86 + a.speed * 0.0386, 2.2, 4.2);
      const advance = Math.max(12, a.speed * dur);
      for (const frac of [0, 0.33, 0.67, 1.0]) {
        const sT = Math.min(target.length, a.s + advance * frac);
        const sC = Math.min(a.lane.length, a.s + advance * frac);
        const qT = this.net.sample(target, sT, this._q);
        const qC = this.net.sample(a.lane, sC, this._r);
        const x = qC.x * (1 - frac) + qT.x * frac;
        const z = qC.z * (1 - frac) + qT.z * frac;
        if (this.hitWorld(x, z, a.kind.width / 2 + 0.2, a.y)) return false;
      }
      if (a.speed > 10 && a.lane.road.widen?.length) {
        const p = a.lane.road.path;
        const ps = a.lane.dir > 0 ? a.s : p.length - a.s;
        for (const d of [0, 20, 45, 75]) {
          if (a.lane.road.hwAt(p.wrapS(ps + a.lane.dir * d)) > a.lane.road.hw + 0.2) return false;
        }
      }
    }
    if (player) {
      const px = player.x - a.x;
      const pz = player.z - a.z;
      const tx = Math.sin(a.yaw);
      const tz = Math.cos(a.yaw);
      const pAhead = px * tx + pz * tz;
      const pSide = px * tz - pz * tx;
      if (Math.abs(pAhead) < a.kind.length / 2 + 3.5 && Math.abs(pSide - (target.offset - a.lane.offset)) < 2.5) return false;
    }
    const half = a.kind.length / 2;
    for (const o of this.byLane.get(target) || []) {
      if (o === a) continue;
      let ds = o.s - a.s;
      if (target.closed) {
        if (ds > target.length / 2) ds -= target.length;
        else if (ds < -target.length / 2) ds += target.length;
      }
      const reach = o.mode === 'parked' ? Math.max(o.kind.length, o.kind.width) / 2 : o.kind.length / 2;
      if (Math.abs(ds) - half - reach < 2.5) return false;
      if (ds > 0 && o.mode === 'wreck' && ds < 22) return false;
      if (ds > 0 && o.speed < 1 && ds < 8) return false;
      if (ds > 0 && ds < 10 + a.speed * 0.2 && a.speed > o.speed && ds / Math.max(0.1, a.speed - o.speed) < 0.9) return false;
      if (ds < 0 && -ds < 5) return false;
    }
    return true;
  }

  /**
   * Points a chase column unit along `route` when its current lane lies on one of the route legs.
   * Returns true if matched without needing Dijkstra routing.
   * @param {Agent} a @param {import('../race/street-race.js').RaceRoute | undefined} route
   */
  followChaseRoute(a, route) {
    if (!route || !route.legs.length || !a.chase) return false;
    const legs = route.legs;
    let idx = Math.min(Math.max(0, a.chase.legAt ?? 0), legs.length - 1);
    let found = -1;
    for (let i = idx; i < legs.length; i++) {
      if (legs[i].lane.road === a.lane.road && legs[i].lane.dir === a.lane.dir) {
        found = i;
        break;
      }
    }
    if (found < 0) {
      for (let i = 0; i < idx; i++) {
        if (legs[i].lane.road === a.lane.road && legs[i].lane.dir === a.lane.dir) {
          found = i;
          break;
        }
      }
    }
    if (found < 0) return false;
    a.chase.legAt = found;
    const leg = legs[found];
    const next = legs[found + 1];
    a.plan = null;
    if (!next) {
      if (a.lane.ends.length) a.end = a.lane.ends[0];
      return true;
    }
    const wantRoad = next.lane.road;
    const wantDir = next.lane.dir;
    const isMid = leg.toS < leg.lane.length - 1 && !!leg.link && leg.link.kind !== 'end';
    if (isMid) {
      let best = null;
      let bestDiff = Infinity;
      for (const m of a.lane.mids) {
        if (m.lane.road !== wantRoad || m.lane.dir !== wantDir || m.at < a.s - 2) continue;
        const diff = Math.abs(m.at - leg.toS);
        if (diff < bestDiff) {
          bestDiff = diff;
          best = m;
        }
      }
      if (best) {
        a.plan = best;
        a.end = null;
        return true;
      }
    }
    const end = a.lane.ends.find((e) => e.lane.road === wantRoad && e.lane.dir === wantDir) || null;
    if (end) {
      a.end = end;
      return true;
    }
    const fb = a.lane.mids.find((m) => m.lane.road === wantRoad && m.lane.dir === wantDir && m.at >= a.s - 2) || null;
    if (fb) {
      a.plan = fb;
      a.end = null;
      return true;
    }
    return false;
  }

  /**
   * Scans `lane` (and `a.end.lane` if close to the end) in `byLane` for the closest obstacle ahead.
   * @param {Agent} a @param {Lane} lane @param {number} packSpeed @param {number} chaseId
   * @param {{ x: number, z: number, speed: number }} [player]
   */
  columnLeader(a, lane, packSpeed, chaseId, player) {
    let gap = Infinity;
    let v = 0;
    let sameChase = false;
    let slow = false;
    let parked = false;
    const half = a.kind.length / 2;
    const scanDist = Math.max(90, a.speed * 3);
    /** @param {Agent} o @param {number} ds */
    const take = (o, ds) => {
      if (o === a || ds <= 0 || this.yields(o)) return;
      if (o.free && Math.hypot(o.x - a.x, o.z - a.z) > ds + 8) return;
      const isParked = o.mode === 'parked' || !!o.barrier;
      const isWreck = o.mode === 'wreck';
      const reach = isParked ? Math.max(o.kind.length, o.kind.width) / 2 : o.kind.length / 2;
      const g = ds - half - reach;
      if (g < gap) {
        gap = Math.max(0.1, g);
        v = (isWreck || isParked) ? 0 : o.speed;
        sameChase = o.chase?.id === chaseId && o.mode === 'drive';
        parked = isParked;
        slow = isWreck || isParked || (o.speed < packSpeed - 4 && (!sameChase || o.speed < packSpeed * 0.7));
      }
    };
    for (const o of this.byLane.get(lane) || []) {
      let ds = o.s - a.s;
      if (lane.closed && ds < 0) ds += lane.length;
      take(o, ds);
    }
    const room = lane.length - a.s;
    if (gap > room && a.end && room < scanDist) {
      for (const o of this.byLane.get(a.end.lane) || []) {
        const ds = o.s - a.end.toS;
        if (ds < -2) continue;
        take(o, room + ds);
      }
    }
    if (player) {
      const px = player.x - a.x;
      const pz = player.z - a.z;
      const tx = Math.sin(a.yaw);
      const tz = Math.cos(a.yaw);
      const ahead = px * tx + pz * tz;
      const side = px * tz - pz * tx;
      if (ahead > 0 && ahead < scanDist && Math.abs(side) < 2.3) {
        const g = ahead - half - 2.2;
        if (g < gap) {
          gap = Math.max(0.1, g);
          v = player.speed;
          sameChase = false;
          parked = false;
          slow = player.speed < packSpeed - 4;
        }
      }
    }
    return { gap, v, sameChase, slow, parked };
  }

  /**
   * Drives a chase column unit (`slot >= CHASE_FREE`) on the lanes behind its racer, inspecting only
   * `byLane` for its own and neighbor lanes.
   * @param {Agent} a @param {number} dt @param {Agent} q @param {{ x: number, z: number, speed: number }} [player]
   */
  stepColumn(a, dt, q, player) {
    const chase = /** @type {NonNullable<Agent['chase']>} */ (a.chase);
    const lane = a.lane;
    if (a.routeLane !== lane || (!a.plan && !a.end)) {
      a.routeTimer = (a.routeTimer ?? 0) - dt;
      if (a.routeLane !== lane || a.routeTimer <= 0) {
        if (!this.followChaseRoute(a, q.race?.route)) {
          if (this.routesLeft > 0) {
            this.planRoute(a, [{ lane: q.lane, s: q.s }]);
            a.routeTimer = 1.2;
          }
        } else {
          a.routeLane = lane;
          a.routeTimer = 0.6;
        }
      }
    }

    const packSpeed = q.speed;
    let lead = this.columnLeader(a, lane, packSpeed, chase.id, player);
    let fromBlocked = false;
    // Only while it is still half in the lane it leaves.
    if (a.changeDuration > 0 && a.changeFromLane && Math.hypot(a.ex ?? 0, a.ez ?? 0) > 1.4) {
      const leadFrom = this.columnLeader(a, a.changeFromLane, packSpeed, chase.id, player);
      if (leadFrom.gap < lead.gap) {
        if (lead.gap > 3.5 && (leadFrom.gap >= 0.8 || (a.still || 0) > 0.5)) fromBlocked = true;
        else lead = leadFrom;
      }
    }
    const top = this.closingTop(a, q);
    const vCurve = this.curveSpeed(a);
    const vBreak = this.breakerSpeedCap(a, Math.max(120, a.speed * 4));
    let v0 = Math.min(top, packSpeed + 12, vCurve, vBreak, this.cornerSpeed(a, TURN_GRIP_KEEN));
    if (fromBlocked) v0 = Math.min(v0, Math.max(4, lead.v));
    if (this.time < a.capUntil) v0 = Math.min(v0, a.cap);
    // Held up by the traffic, not by its own column, it passes over the middle as the racer did.
    if (!lead.sameChase || a.pass) {
      const past = this.stepPass(a, lane, lead, v0, player);
      if (past !== lead) lead = { ...past, sameChase: false, slow: false, parked: false };
    }

    const effAccel = a.kind.accel * 1.6;
    const wantedGap = a.speed <= 20 ? clamp(a.speed * 0.35, 3, 7) : 7 + (a.speed - 20) * 0.3;
    let acc;
    if (lead.sameChase) {
      if (lead.gap < 2.0) {
        acc = -10;
      } else if (lead.gap < wantedGap) {
        const drop = lead.gap < 3.0 ? Math.min(6, (wantedGap - lead.gap) * 0.8) : Math.min(lead.v * 0.25, (wantedGap - lead.gap) * 0.25);
        const tgt = Math.max(0, lead.v - drop);
        acc = clamp((tgt - a.speed) * 2.5, -9, effAccel);
      } else {
        const tgt = Math.min(v0, lead.v + clamp(lead.gap - wantedGap, 0, 14));
        acc = clamp((tgt - a.speed) * 2.2, -9, effAccel);
      }
      // One ahead that a crash has slowed: brake for the room there is, or the whole column runs into it.
      const closing = a.speed - lead.v;
      if (closing > 3) acc = Math.min(acc, -Math.min(10.5, (closing * closing) / (2 * Math.max(0.5, lead.gap - 3))));
    } else if (lead.gap < Infinity) {
      const stopGap = lead.parked ? 6.0 : 3.5;
      if (lead.gap <= stopGap) {
        acc = -10;
      } else {
        const dStop = Math.max(0.2, lead.gap - stopGap);
        const closing = a.speed - lead.v;
        acc = idm(a.speed, v0, effAccel, dStop, closing, false, 0);
        if (closing > 0) acc = Math.min(acc, -Math.min(9.5, (closing * closing) / (2 * Math.max(0.5, dStop))));
      }
    } else {
      acc = clamp((v0 - a.speed) * 2.2, -9, effAccel);
    }
    if (a.speed > vCurve) acc = Math.min(acc, -clamp((a.speed - vCurve) * 3, 1.5, 9.0));
    if (a.speed > vBreak) acc = Math.min(acc, -clamp((a.speed - vBreak) * 3, 2.0, 9.0));
    a.brake = acc < -1.2 ? 1 : 0;
    a.speed = Math.max(0, a.speed + clamp(acc, -11, effAccel) * dt);
    if (a.curve) {
      a.curveProgress = (a.curveProgress ?? 0) + a.speed * dt;
      const u = a.curveProgress / Math.max(0.1, a.curve.length);
      if (u >= 1) {
        a.s = clamp(a.s + (a.curveProgress - a.curve.length), 0, a.lane.length);
        a.yaw = a.curve.at(1).yaw;
        a.curve = null;
        a.changeFromLane = null;
        this.clearSignal(a);
      } else {
        const pt = a.curve.at(u);
        const k = Math.exp(-dt * (1.4 + a.speed * 0.05));
        a.ex = (a.ex ?? 0) * k;
        a.ez = (a.ez ?? 0) * k;
        a.x = pt.x + a.ex;
        a.y = pt.y;
        a.z = pt.z + a.ez;
        a.yaw = pt.yaw;
        a.vx = Math.sin(a.yaw) * a.speed;
        a.vz = Math.cos(a.yaw) * a.speed;
        a.yawRate = 0;
        return;
      }
    }
    a.s += a.speed * dt;

    if (a.changeDuration > 0 && (a.still || 0) > 1.0 && lead.slow) {
      a.changeDuration = 0;
      a.changeFromLane = null;
    }
    // Too close behind a parked player it would stop halfway, across both lanes: it backs off first (`backOff`).
    const cramped = this.playerParked && lead.gap < 8 && Math.hypot(player.x - a.x, player.z - a.z) < 16;
    if (a.changeDuration === 0 && this.time >= a.nextChange && !cramped && lead.slow && lead.gap < Math.max(55, a.speed * 2.5)) {
      a.nextChange = this.time + 0.5;
      const same = (this.net.byRoad.get(lane.road.id) || []).filter((l) => l.dir === lane.dir);
      if (same.length >= 2) {
        let bestTarget = null;
        let bestRoom = lead.v < 3 ? lead.gap + 4 : Math.max(lead.gap + 8, 12);
        for (const idx of [lane.index + 1, lane.index - 1]) {
          const next = same.find((l) => l.index === idx);
          if (!next || !this.columnChangeSafe(a, next, player)) continue;
          const room = this.openAhead(next, a.s);
          if (room > bestRoom) {
            bestRoom = room;
            bestTarget = next;
          }
        }
        if (bestTarget) this.startLaneChange(a, bestTarget);
      }
    }

    if (a.plan && a.s >= a.plan.at) {
      const m = a.plan;
      if (!this.crowdedFast(m.lane, m.toS, 4) || (a.planWait || 0) >= 0.8) {
        a.plan = null;
        a.planWait = 0;
        this.moveTo(a, m.lane, m.toS + (a.s - m.at), m.kind === 'turn');
      } else {
        a.s = m.at;
        a.speed = 0;
        a.planWait = (a.planWait || 0) + dt;
      }
    }
    const endAt = this.endAt(a);
    if (a.s >= endAt && a.lane === lane) {
      if (lane.closed) a.s -= lane.length;
      else if (a.end && (!this.crowdedFast(a.end.lane, a.end.toS, 6) || (a.still || 0) > 1.5)) {
        this.moveTo(a, a.end.lane, a.end.toS + (a.s - endAt), true);
      } else if (a.end) {
        if (a.s - endAt < 1) a.s = endAt - 0.1;
        a.speed = 0;
      }
    }
    if (a.s >= a.lane.length && !a.lane.closed) a.s = a.lane.length - 0.01;
    // Shut in behind something that does not move: back, and round it.
    if ((a.still || 0) > STUCK.jam && !a.man && !a.curve && this.time - (a.backedAt ?? -Infinity) > BACK_OFF.rest && this.roomFor(a, -1, 2)) {
      a.backedAt = this.time;
      a.man = beginManeuver(0, { gear: -1, back: BACK_OFF.by, lane: a.lane });
    }
    if (!a.curve && !a.man) this.steerToLane(a, dt);
  }

  /**
   * A patrol chasing a racer: lights and siren on, driven like a pursuit with the racer as its
   * target, until it gives up. World-chase units ignore `TAIL.time` and `TAIL.lose`; front four
   * drive free and the rest hold a lane column.
   * @param {Agent} a @param {number} dt @param {{ x: number, y?: number, z: number, speed: number }} [player]
   */
  stepTail(a, dt, player) {
    const q = /** @type {Agent} */ (a.quarry);
    const chase = a.chase?.role === 'unit' ? a.chase : null;
    a.tailTime = (a.tailTime || 0) + dt;
    const gone = !this.agents.includes(q) || q.mode === 'wreck' || q.fade < 1;
    if (chase) {
      if (gone) {
        a.brake = 1;
        return;
      }
      if (chase.slot >= CHASE_FREE) {
        if (a.free && !this.rejoin(a)) {
          a.offroad = (a.offroad || 0) + dt;
          if (a.offroad > OFFROAD_TIME && this.unseen(a, player)) a.fade = 0;
          else this.stepChase(a, dt, q);
          return;
        }
        this.stepColumn(a, dt, q, player);
        return;
      }
      if ((a.still || 0) > 2.5 && q.speed > 5 && Math.hypot(q.x - a.x, q.z - a.z) > 20 && a.free) {
        this.rejoin(a);
      }
      this.stepPursuit(a, dt, q, [{ lane: q.lane, s: q.s }]);
      return;
    }
    if (gone || a.tailTime > TAIL.time || Math.hypot(q.x - a.x, q.z - a.z) > TAIL.lose) {
      this.endTail(a);
      return;
    }
    this.stepPursuit(a, dt, q, [{ lane: q.lane, s: q.s }]);
  }

  /** The patrol gives up its racer and goes back to patrolling. @param {Agent} a */
  endTail(a) {
    if (a.quarry && !a.chase) a.quarry.chasedBy = null;
    a.quarry = null;
    a.routeLane = null;
    if (a.free) this.rejoin(a);
  }

  /**
   * Points a unit's next turn along the shortest route to `goals`. A unit with no route for a
   * while, far from the player, is taken off the board for the director to send a better one.
   * @param {Agent} a @param {{ lane: Lane, s: number }[]} goals
   */
  planRoute(a, goals) {
    a.routeTimer = ROUTE_EVERY;
    a.routeLane = a.lane;
    if (!goals.length) return;
    this.routesLeft--;
    const ways = { chutes: canTakeChute(a.kind), alleys: canTakeAlley(a.kind), fords: canTakeChute(a.kind), walks: canTakeWalk(a.kind) };
    const mouths = goals.every((g) => !mayTake(a.kind, g.lane.road.def)) ? this.mouths(a.kind, goals) : [];
    a.outside = mouths.length > 0 && (!!goals[0].lane.road.def.alley || !!goals[0].lane.road.walkKind);
    const r = this.net.route(a.lane, a.s, mouths.length ? mouths : goals, { maxCost: ROUTE_MAX, uturn: a.outside ? MOUTH_TURN : UTURN_COST, ...ways });
    if (!r) {
      a.noRoute = (a.noRoute || 0) + 1;
      const p = this.playerHistory[this.playerHistory.length - 1];
      if (a.noRoute > 4 && Math.hypot(a.x - p.x, a.z - p.z) > 250 && !this.watched(a, p)) a.fade = 0;
      return;
    }
    a.noRoute = 0;
    const f = r.first;
    if (!f) {
      a.plan = null;
      return;
    }
    if ('uturn' in f) {
      if (a.speed > TURN_BACK_SPEED) {
        // It brakes first. Asked again in every step until then, it took the others' turns to ask.
        a.routeTimer = ROUTE_EVERY / 2;
        a.cap = TURN_BACK_SPEED - 1;
        a.capUntil = this.time + ROUTE_EVERY * 1.5;
      } else {
        a.routeLane = null;
        this.turnOnto(a, f.uturn);
      }
      return;
    }
    if (f.link.kind === 'end') {
      a.plan = null;
      a.end = f.link;
    } else a.plan = f.link;
  }

  /**
   * The ways out of a road that a kind may not take: where it goes for somebody in there. For a chute its two ends; for an alley, through others if
   * need be, the three places nearest to them.
   * @param {Agent['kind']} kind @param {{ lane: Lane, s: number }[]} goals
   */
  mouths(kind, goals) {
    const inside = [...(this.net.byRoad.get(goals[0].lane.road.id) || [])];
    const alley = !!inside[0].road.def.alley || !!inside[0].road.walkKind;
    const { x, z } = this.net.sample(goals[0].lane, goals[0].s, this._q);
    const out = [];
    for (const lane of inside) {
      for (const e of alley ? [...lane.ends, ...lane.mids] : lane.ends) {
        if (mayTake(kind, e.lane.road.def)) {
          const q = this.net.sample(e.lane, e.toS, this._r);
          out.push({ lane: e.lane, s: e.toS, d: Math.hypot(q.x - x, q.z - z) });
        } else if (!inside.includes(e.lane)) inside.push(e.lane);
      }
    }
    return alley ? out.sort((p, q) => p.d - q.d).slice(0, 6) : out;
  }

  /**
   * Whether a unit has to come by road: it just got stuck, or its straight way to somebody on another road goes through deep water or an alley it may not
   * take. Looked up three times a second.
   * @param {Agent} a @param {{ x: number, z: number }} to @param {import('../world/roads.js').Road} road the road they are on
   */
  cutOff(a, to, road) {
    if (this.time < (a.cutAt ?? 0)) return !!a.cut;
    a.cutAt = this.time + 0.3;
    const far = Math.hypot(to.x - a.x, to.z - a.z);
    const here = this.net.lanesAt(a.x, a.z, a.y + 0.5, 6)[0];
    // In a yard or a car park there is no road to come round by: held back there it would only be given up, before the player's eyes.
    a.cut = !!here && far > STUCK.past && this.time < (a.barred ?? 0);
    if (here?.lane.road === road) return a.cut;
    // Into a passage it goes by a mouth: straight at them it stands before the wall.
    if (here && road?.walkKind) a.cut = true;
    const n = Math.ceil(far / 5);
    for (let i = 1; i < n && !a.cut; i++) {
      const x = a.x + ((to.x - a.x) * i) / n;
      const z = a.z + ((to.z - a.z) * i) / n;
      a.cut = this.inSea(x, z, a.y) || (!canTakeAlley(a.kind) && !!this.net.lanesAt(x, z, a.y + 0.5)[0]?.lane.road.def.alley) || (!canTakeWalk(a.kind) && !!this.net.lanesAt(x, z, a.y + 0.5)[0]?.lane.road.walkKind);
    }
    return a.cut;
  }

  /**
   * Puts a unit that was driving free back on the lane under it, facing its way. False when it
   * is off every road.
   * @param {Agent} a
   */
  rejoin(a) {
    const at = this.net.locate(a.x, a.z, a.yaw, a.y + 0.5, 6);
    if (!at) return false;
    a.free = false;
    a.speed = Math.hypot(a.vx, a.vz);
    // One that came a little way into an alley after somebody at its mouth backs out again and does not drive through.
    const [out] = (at.lane.road.def.alley && !canTakeAlley(a.kind)) || (at.lane.road.walkKind && !canTakeWalk(a.kind)) ? this.mouths(a.kind, [at]) : [];
    if (out?.d < 30) {
      this.turnOnto(a, out.lane);
      a.routeLane = null;
      return true;
    }
    this.moveTo(a, at.lane, at.s, false);
    a.routeLane = null;
    return true;
  }

  /**
   * A car that drove free and has nobody to chase any more, back on a lane: onto the one it stands on, or in a bend to the nearest
   * one. It used to be on that lane at once, up to 35 m away. One with no lane near goes out of the picture. True when it is on its way.
   * @param {Agent} a @param {number} dt
   */
  backToLane(a, dt) {
    if (this.rejoin(a)) return true;
    const at = this.net.locate(a.x, a.z, a.yaw, a.y + 0.5, OFF_ROAD);
    if (!at) {
      a.speed = Math.max(0, a.speed - 4 * dt);
      a.vx = Math.sin(a.yaw) * a.speed;
      a.vz = Math.cos(a.yaw) * a.speed;
      a.x += a.vx * dt;
      a.z += a.vz * dt;
      a.fade -= dt * 0.6;
      return false;
    }
    const q = this.net.sample(at.lane, at.s, this._r);
    const d = Math.hypot(q.x - a.x, q.z - a.z);
    a.free = false;
    a.speed = Math.min(a.speed, 9);
    this.moveTo(a, at.lane, at.s + Math.max(10, d), true);
    a.routeLane = null;
    return true;
  }

  /**
   * A unit driving out of a station's bay: out to the road at `exit`, then onto the lane there
   * (a turn onto it) and on with whatever it was called for.
   * @param {Agent} a @param {number} dt
   */
  stepExit(a, dt) {
    const e = /** @type {NonNullable<Agent['exit']>} */ (a.exit);
    const dx = e.x - a.x;
    const dz = e.z - a.z;
    const d = Math.hypot(dx, dz);
    const diff = wrapAngle(Math.atan2(dx, dz) - a.yaw);
    const maxTurn = maxYawRate(a.speed, EXIT_GRIP) * dt;
    const turn = clamp(diff, -maxTurn, maxTurn);
    a.yaw += turn;
    a.yawRate = dt > 0 ? turn / dt : 0;
    const v0 = d < EXIT_JOIN * 2 ? 2 : EXIT_SPEED;
    const acc = clamp((v0 - a.speed) * 2, -6, a.kind.accel);
    a.brake = acc < -1.2 ? 1 : 0;
    a.speed = Math.max(0, a.speed + acc * dt);
    a.vx = Math.sin(a.yaw) * a.speed;
    a.vz = Math.cos(a.yaw) * a.speed;
    a.x += a.vx * dt;
    a.z += a.vz * dt;
    if (this.groundAt) a.y = this.groundAt(a.x, a.z, a.y);
    if (d < EXIT_JOIN) {
      a.exit = null;
      a.routeLane = null;
      this.moveTo(a, e.lane, e.s, true);
    }
  }

  /**
   * A car on its way home: it drives to the station bay it was sent to and is put away there,
   * its car going back to that station's stock.
   * @param {Agent} a @param {number} dt @param {{ x: number, z: number, speed: number }} player
   */
  stepHome(a, dt, player) {
    const h = /** @type {NonNullable<Agent['home']>} */ (a.home);
    const d = Math.hypot(a.x - h.x, a.z - h.z);
    if (d < HOME_REACH) {
      this.putAway.push(h);
      a.home = null;
      a.fade = 0;
      return;
    }
    if (!h.goals) {
      const e = this.roadOut(h.x, h.y, h.z, h.yaw);
      h.goals = e ? [{ lane: e.lane, s: e.s }] : [];
      // They all turn for home in the same frame; their searches take turns.
      a.routeTimer = (a.id % 12) * 0.05;
    }
    a.routeTimer = (a.routeTimer ?? 0) - dt;
    if (a.routeTimer <= 0 && this.routesLeft > 0) {
      // Too far to find the way: it drives on, and is gone once it is out of the player's sight, not a car length away.
      this.planRoute(a, h.goals);
      if (a.noRoute) a.routeTimer = ROUTE_EVERY * 4;
    }
    this.stepDrive(a, dt, player);
  }

  /**
   * Drives a launched undercover unit straight along its lay-by first, then smoothly merges onto
   * its lane before handing over to `stepChase`, clearing the P sign and fence taper.
   * @param {Agent} a @param {number} dt @param {{ x: number, z: number, speed: number }} player
   */
  stepPullout(a, dt, player) {
    const p = /** @type {NonNullable<Agent['pullout']>} */ (a.pullout);
    const topSpeed = this.closingTop(a, player);
    const wet = clamp(this.weather || 0, 0, 1);
    const latGrip = 8 * (1 - 0.25 * wet) * (this.time < (a.oilUntil ?? 0) ? 0.45 : 1);
    const road = a.lane.road;
    const hit = road.path.nearest(a.x, a.z);
    const offRoad = Math.hypot(a.x - hit.x, a.z - hit.z);
    const hw = road.hwAt(hit.s);
    const ls = this.net.laneS(a.lane, hit.s);
    let aimYaw = p.yaw;
    if (p.dist >= PULLOUT_STRAIGHT) {
      let targetLane = a.lane;
      let targetS = ls + PULLOUT_LOOK;
      if (!targetLane.closed && targetS > targetLane.length) {
        if (targetLane.ends.length) {
          const over = targetS - targetLane.length;
          const end = targetLane.ends[0];
          targetLane = end.lane;
          targetS = Math.min(targetLane.length, end.toS + over);
        } else {
          targetS = targetLane.length;
        }
      }
      const q = this.net.sample(targetLane, targetS, this._q);
      aimYaw = Math.atan2(q.x - a.x, q.z - a.z);
    }
    const diff = wrapAngle(aimYaw - a.yaw);
    const maxTurn = maxYawRate(a.speed, latGrip) * dt;
    const turn = clamp(diff, -maxTurn, maxTurn);
    a.yawRate = dt > 0 ? turn / dt : 0;
    a.yaw += turn;
    let v0 = topSpeed;
    const bendGrip = CHASE_BEND_GRIP * (1 - 0.25 * wet);
    const vBend = this.bendSpeed(road, hit.s, a.lane.dir, a.speed, bendGrip);
    v0 = Math.min(v0, vBend);
    const acc = idm(a.speed, v0, a.kind.accel * 1.6, Infinity, 0, true);
    a.brake = acc < -1.2 ? 1 : 0;
    a.speed = Math.max(0, a.speed + clamp(acc, -11, a.kind.accel * 1.6) * dt);
    a.vx = Math.sin(a.yaw) * a.speed;
    a.vz = Math.cos(a.yaw) * a.speed;
    a.x += a.vx * dt;
    a.z += a.vz * dt;
    p.dist += a.speed * dt;
    if (this.groundAt) a.y = this.groundAt(a.x, a.z, a.y);
    a.s = clamp(ls, 0, a.lane.length);
    if (p.dist >= PULLOUT_STRAIGHT && (offRoad <= Math.max(0, hw - 0.5) || p.dist > PULLOUT_MAX)) {
      a.pullout = null;
      a.routeLane = null;
    }
  }

  /** A roadblock unit: parked, lights on (dark if undercover), waiting. @param {Agent} a */
  stepParked(a) {
    a.speed = 0;
    a.vx = 0;
    a.vz = 0;
    a.yawRate = 0;
    a.brake = a.empty ? -1 : a.undercover ? 0 : 1;
    if (a.undercover) a.stallTime = 1;
  }

  /**
   * A car an EMP has hit: one fit after the other (`spasmFor`), then it straightens out, and drives on when `stallTime` is up.
   * @param {Agent} a @param {number} dt @param {{ x: number, z: number, speed: number }} player
   */
  stepStalled(a, dt, player) {
    const left = a.stallTime ?? 0;
    // More time than was left: it has been hit again.
    if (!a.spasm || left > a.spasm.left) a.spasm = { fits: spasmFor(Math.imul(a.id, 2654435761) ^ Math.round(this.time * 1000), left + dt), time: left + dt, left, from: a.speed };
    const sp = a.spasm;
    const fit = fitAt(sp.fits, sp.time - left);
    sp.left = left;
    a.brake = fit?.kind === 'locked' ? 1 : 0;
    if (fit?.kind === 'stuck') a.speed = Math.max(a.speed, Math.min(Math.max(14, sp.from * 1.15), a.speed + 5.5 * dt));
    else if (fit?.kind === 'locked') a.speed = Math.max(0, a.speed - 8.5 * dt);
    else if (fit?.kind !== 'back') a.speed = Math.max(0, a.speed - (0.35 + 0.0005 * a.speed * a.speed) * dt);
    let aimYaw = a.yaw;
    if (a.pursuit === 'chase') {
      aimYaw = Math.atan2(player.x - a.x, player.z - a.z);
    } else if (a.quarry) {
      aimYaw = Math.atan2(a.quarry.x - a.x, a.quarry.z - a.z);
    } else if (a.lane) {
      const q = this.net.sample(a.lane, a.s, this._q);
      aimYaw = Math.atan2(q.tx, q.tz);
    }
    if (fit && fit.kind !== 'back') aimYaw += fit.steer * 0.5;
    const wet = clamp(this.weather || 0, 0, 1);
    const latGrip = 8 * (1 - 0.25 * wet) * (this.time < (a.oilUntil ?? 0) ? 0.45 : 1);
    const maxTurn = maxYawRate(a.speed, latGrip) * dt;
    const turn = clamp(wrapAngle(aimYaw - a.yaw), -maxTurn, maxTurn);
    a.yawRate = dt > 0 ? turn / dt : 0;
    a.yaw += turn;
    a.vx = Math.sin(a.yaw) * a.speed;
    a.vz = Math.cos(a.yaw) * a.speed;
    a.x += a.vx * dt;
    a.z += a.vz * dt;
    if (this.groundAt) a.y = this.groundAt(a.x, a.z, a.y);
    if (a.lane) {
      const q = this.net.sample(a.lane, a.s, this._q);
      a.s = clamp(a.s + (a.vx * q.tx + a.vz * q.tz) * dt, 0, a.lane.length);
    }
    if (left > 0) return;
    a.spasm = null;
    a.man = null;
    if (a.free) return;
    // Its own lane first, not a ramp beside it. Thrown off every road it drives back by itself.
    const q = this.net.sample(a.lane, a.s, this._q);
    const own = a.s < a.lane.length - 1 && Math.hypot(q.x - a.x, q.z - a.z) < 6 && Math.sin(a.yaw) * q.tx + Math.cos(a.yaw) * q.tz > 0;
    if (own) this.moveTo(a, a.lane, a.s, false);
    else if (!this.rejoin(a)) a.free = true;
  }

  /** A slower speed for a tight bend ahead on this lane. @param {Agent} a */
  curveSpeed(a) {
    const lane = a.lane;
    const rival = this.isRival(a) || !!a.pursuit || !!a.quarry;
    if (lane.cls === 'expressway' && !rival) return Infinity;
    const wet = clamp(this.weather || 0, 0, 1);
    const wetFactor = 1 - 0.25 * wet;
    const baseGrip = rival ? 8.83 : 3.2;
    const grip = (isUnit(a.kind) || rival) ? baseGrip * wetFactor : baseGrip;
    if (isUnit(a.kind) && (a.pursuit || a.quarry) && lane.road?.path) {
      const ps = lane.dir > 0 ? a.s : lane.road.path.length - a.s;
      const gripForBend = a.pursuit === 'search' ? 8 * wetFactor : CHASE_BEND_GRIP * wetFactor;
      return this.bendSpeed(lane.road, ps, lane.dir, a.speed, gripForBend);
    }
    if (rival && lane.road?.path) return this.bendSpeed(lane.road, lane.dir > 0 ? a.s : lane.road.path.length - a.s, lane.dir, a.speed, RACER.grip * wetFactor, RACER.brake);
    const q0 = this.net.sample(lane, a.s, this._q);
    const t0x = q0.tx;
    const t0z = q0.tz;
    const q1 = this.net.sample(lane, Math.min(lane.length, a.s + 28), this._r);
    const turn = Math.abs(wrapAngle(Math.atan2(q1.tx, q1.tz) - Math.atan2(t0x, t0z)));
    return turn < 0.02 ? Infinity : Math.max(6, Math.sqrt(grip / (turn / 28)));
  }

  /** Moves an agent to another lane, keeping its place on screen and blending into the new one. */
  moveTo(a, lane, s, sharp) {
    const fromLane = a.lane;
    const old = { x: a.x, y: a.y, z: a.z, tx: Math.sin(a.yaw), tz: Math.cos(a.yaw) };
    a.lane = lane;
    a.s = clamp(s, 0, lane.length);
    a.planWait = 0;
    const q = this.net.sample(lane, a.s, this._q);
    const dx = old.x - q.x;
    const dz = old.z - q.z;
    const dist = Math.hypot(dx, dz);
    const laneYaw = Math.atan2(q.tx, q.tz);
    const headingDiff = Math.abs(wrapAngle(laneYaw - a.yaw));

    // Beside its lane, after a hit or a chase, a car steers back onto it, or turns round first when it stands the wrong way.
    const beside = sharp ? runsOn(dx, dz, q, headingDiff) : Math.abs(dx * q.tx + dz * q.tz) < 2 && dist < 8;
    if (beside && headingDiff > 1) {
      this.turnOnto(a, lane);
      return;
    }
    if (!beside && (sharp || headingDiff > 0.15 || dist > 2.5)) {
      a.curve = buildTurn(old, q);
      // Tighter than any car can steer: it goes round in as many goes as it takes.
      if (a.curve.minR < TIGHTEST && a.curve.length > 3) {
        this.turnOnto(a, lane);
        return;
      }
      a.curveProgress = 0;
      a.changeFromLane = fromLane;
      a.ex = 0;
      a.ez = 0;
    } else {
      a.curve = null;
      a.changeFromLane = null;
      a.ex = dx;
      a.ez = dz;
    }
    this.choose(a);
  }

  /**
   * Free road ahead of s in a lane, up to 300 m.
   * @param {import('./net.js').Lane} lane @param {number} s
   */
  openAhead(lane, s) {
    let gap = 300;
    for (const o of this.byLane.get(lane) || []) {
      let ds = o.s - s;
      if (lane.closed && ds < 0) ds += lane.length;
      if (ds > 0 && ds < gap) gap = ds;
    }
    return gap;
  }

  /**
   * Starts a lateral lane change toward a target lane.
   * @param {Agent} a @param {Lane} target
   */
  startLaneChange(a, target) {
    const old = { x: a.x, z: a.z };
    a.changeFromLane = a.lane;
    a.lane = target;
    let targetList = this.byLane.get(target);
    if (!targetList) this.byLane.set(target, (targetList = []));
    if (!targetList.includes(a)) targetList.push(a);
    const q = this.net.sample(target, a.s, this._q);
    a.ex = old.x - q.x;
    a.ez = old.z - q.z;
    const isRiv = this.isRival(a);
    a.changeDuration = isRiv ? 1.5 : Math.max(Math.hypot(a.ex, a.ez) * 1.5 / 2.7, clamp(1.86 + a.speed * 0.0386, 2.2, 4.2));
    a.changeTimer = 0;
    if (a.race && !a.race.done) {
      this.choose(a);
    } else {
      if (a.plan && a.plan.lane) a.plan = null;
      this.chooseEnd(a);
    }
    // A civilian that just moved settles in for a while. Racers keep weaving; they are
    // meant to look like they are fighting for the line.
    a.laneHold = isRiv ? 0 : this.time + LANE_HOLD;
    a.nextChange = this.time + (isRiv ? 0.6 : 3);
  }

  /**
   * True when the slow lane beside this one is worth drifting back into: a long clear
   * stretch ahead in it and nothing faster coming up from behind.
   * @param {Agent} a @param {Lane} [slow]
   */
  slowLaneClear(a, slow) {
    if (!slow) return false;
    if (this.openAhead(slow, a.s) < SLOW_LANE_GAP) return false;
    for (const o of this.byLane.get(slow) || []) {
      if (o === a) continue;
      let ds = a.s - o.s;
      if (slow.closed && ds < 0) ds += slow.length;
      if (ds > 0 && ds < 60 && o.speed > a.speed) return false;
    }
    return true;
  }

  /**
   * Which way a lane change goes, in the driver's own frame: -1 left, +1 right. Lane 0 is
   * the leftmost on a keep-left road, so a higher lane index is to the right.
   * @param {Agent} a @param {Lane} target
   */
  signalSide(a, target) {
    return target.index > a.lane.index ? 1 : -1;
  }

  /**
   * Starts a signal before a move. `side` is -1 left, +1 right, or 2 for the hazards on a
   * wreck. The move happens when the timer runs out, not before.
   * @param {Agent} a @param {number} side @param {Lane | null} [target] the lane it waits for
   */
  beginSignal(a, side, target = null) {
    a.signal = side;
    a.signalTarget = target;
    a.signalTimer = this.rng.range(SIGNAL_MIN, SIGNAL_MAX);
  }

  /** Takes the signal off a car that is no longer waiting to move. @param {Agent} a */
  clearSignal(a) {
    if (!a.signalTarget) return;
    a.signal = 0;
    a.signalTimer = 0;
    a.signalTarget = null;
  }

  /**
   * Signals for a turn at a junction or for an exit ramp as the car approaches it, which is
   * a long way ahead of the move itself.
   * @param {Agent} a
   */
  signalForTurn(a) {
    const way = a.plan ?? (a.end?.kind === 'turn' && a.lane.ends.includes(a.end) ? a.end : null);
    if (this.isRival(a) || a.signal !== 0 || !way) return;
    const toGo = way.at - a.s;
    if (toGo < 0 || toGo > SIGNAL_LEAD) return;
    // Traffic keeps left: exits leave to the left.
    const side = way.kind === 'exit' ? -1 : Math.abs(this.net.bends(a.lane, way.at, way.lane, way.toS)) > 0.87 ? 0 : this.net.turnsRight(a.lane, way.at, way.lane, way.toS) ? 1 : -1;
    if (side) this.beginSignal(a, side);
  }

  /**
   * Everything that has to hold before a car may move into `target`: no stop or turn in the
   * way, the player not in the way, and a safe gap ahead and behind on the target lane.
   * @param {Agent} a @param {Lane} target
   * @param {{ x: number, z: number, speed: number }} [player]
   */
  changeSafe(a, target, player) {
    const rival = this.isRival(a);
    for (const stop of a.lane.stops) {
      const d = stop.s - a.s;
      // Past a give-way the car is on its way out of the road, not between two lanes of it.
      if (d >= (stop.yield ? -15 : -2) && d < 40) return false;
    }
    if (a.plan && a.plan.lane) {
      const d = a.plan.at - a.s;
      if (d >= 0 && d < 40) return false;
    }
    if (this.hitWorld) {
      const isRiv = this.isRival(a);
      const qT0 = this.net.sample(target, a.s, this._q);
      const sideways = Math.hypot(a.x - qT0.x, a.z - qT0.z);
      const duration = isRiv ? 1.5 : Math.max(sideways * 1.5 / 2.7, clamp(1.86 + a.speed * 0.0386, 2.2, 4.2));
      const advance = a.speed * duration;
      for (const frac of [0.33, 0.67, 1.0]) {
        const testS = Math.min(target.length, a.s + advance * frac);
        const curS = Math.min(a.lane.length, a.s + advance * frac);
        const qT = this.net.sample(target, testS, this._q);
        const qC = this.net.sample(a.lane, curS, this._r);
        const x = qC.x * (1 - frac) + qT.x * frac;
        const z = qC.z * (1 - frac) + qT.z * frac;
        if (this.hitWorld(x, z, a.kind.width / 2, a.y)) return false;
      }
    }

    if (player) {
      const px = player.x - a.x;
      const pz = player.z - a.z;
      const tx = Math.sin(a.yaw);
      const tz = Math.cos(a.yaw);
      const pAhead = px * tx + pz * tz;
      const pSide = px * tz - pz * tx;
      if (Math.abs(pAhead) < a.kind.length / 2 + 3.5 && Math.abs(pSide) < 5.5) return false;
      const targetSide = pSide - (target.offset - a.lane.offset);
      if (Math.abs(targetSide) < 2.5) {
        if (pAhead > 0 && pAhead < 15 + a.speed * 0.4) return false;
        if (pAhead < 0) {
          const distBehind = -pAhead;
          if (distBehind < 16) return false;
          const closing = player.speed - a.speed;
          if (closing > 2 && distBehind < 50 && distBehind / closing < 3.5) return false;
        }
      }
    }

    const half = a.kind.length / 2;
    const minSafetyGap = rival ? 1.5 : (MIN_GAP + 5);
    for (const o of this.byLane.get(target) || []) {
      if (o === a) continue;
      let ds = o.s - a.s;
      if (target.closed) {
        if (ds > target.length / 2) ds -= target.length;
        else if (ds < -target.length / 2) ds += target.length;
      }
      const gap = Math.abs(ds) - half - o.kind.length / 2;
      if (gap < minSafetyGap) return false;
      if (ds > 0 && ds < (rival ? 10 + a.speed * 0.2 : 15 + a.speed * 0.4)) {
        const timeToHit = ds / Math.max(0.1, a.speed - o.speed);
        if (a.speed > o.speed && timeToHit < (rival ? 1.0 : 2.5)) return false;
      }
      if (ds < 0) {
        const distBehind = -ds;
        if (distBehind < (rival ? 6 : 16)) return false;
        const closing = o.speed - a.speed;
        if (closing > 2 && distBehind < 50 && distBehind / closing < (rival ? 2.0 : 3.5)) return false;
      }
    }
    for (const o of this.agents) {
      if (o === a || !o.lane || o.lane.road !== target.road || o.lane.dir !== target.dir) continue;
      if (o.changeDuration > 0 || o.signalTarget === target) {
        let ds = o.s - a.s;
        if (target.closed) {
          if (ds > target.length / 2) ds -= target.length;
          else if (ds < -target.length / 2) ds += target.length;
        }
        if (Math.abs(ds) < (rival ? 10 : 25)) return false;
      }
    }
    return true;
  }

  /**
   * The closing speed (m/s) of the nearest faster car behind a civilian in its own lane: the player
   * (within `AVOID.range` and in the lane) or a racer. Zero when none closes at `AVOID.closing` or more.
   * @param {Agent} a @param {{ x: number, z: number, speed: number }} [player]
   */
  closingBehind(a, player) {
    let best = 0;
    const fx = Math.sin(a.yaw);
    const fz = Math.cos(a.yaw);
    if (player) {
      const dx = player.x - a.x;
      const dz = player.z - a.z;
      const behind = -(dx * fx + dz * fz);
      const side = dx * fz - dz * fx;
      const closing = player.speed - a.speed;
      if (behind > 0 && behind < AVOID.range && Math.abs(side) < 2 && closing >= AVOID.closing) best = closing;
    }
    for (const o of this.byLane.get(a.lane) || []) {
      if (o === a || o.mode !== 'drive' || !this.isRival(o)) continue;
      let ds = a.s - o.s;
      if (a.lane.closed && ds < 0) ds += a.lane.length;
      const closing = o.speed - a.speed;
      if (ds > 0 && ds < AVOID.range && closing >= AVOID.closing) best = Math.max(best, closing);
    }
    return best;
  }

  /**
   * A civilian with a faster car closing on it gets out of the way: over into a lane that is free
   * (`changeSafe`), slow side first, at once and without its usual signal wait; with no lane free it
   * raises the speed it aims for to `AVOID.hurry` times its wanted speed for `AVOID.hurryFor` s. Either
   * way it honks, the short warning blast.
   * @param {Agent} a @param {{ x: number, z: number, speed: number }} [player]
   */
  avoid(a, player) {
    const same = (this.net.byRoad.get(a.lane.road.id) || []).filter((l) => l.dir === a.lane.dir);
    for (const idx of [a.lane.index - 1, a.lane.index + 1]) {
      const target = same.find((l) => l.index === idx);
      if (!target || !this.changeSafe(a, target, player)) continue;
      this.beginSignal(a, this.signalSide(a, target), target);
      a.signalTimer = 0;
      this.startLaneChange(a, target);
      this.honk(a);
      return;
    }
    if (this.time >= (a.hurryUntil ?? 0)) {
      a.hurry = a.lane.limit * a.factor * AVOID.hurry;
      a.hurryUntil = this.time + AVOID.hurryFor;
    }
    this.honk(a);
  }

  /**
   * The short horn a civilian blows as it gets out of the way: once per `HORN_GAP` for each car and
   * once per `HORN_EVERY` for the street, as manners.js does. It takes the `panic` blast, because
   * manners.js is not the backend's to extend with a reason of its own.
   * @param {Agent} a
   */
  honk(a) {
    const m = this.manners;
    for (const [id, t] of this.honkAt) if (this.time - t > HORN_GAP) this.honkAt.delete(id);
    if (this.time - (this.honkAt.get(a.id) ?? -Infinity) <= HORN_GAP || this.time - m.lastHorn <= HORN_EVERY) return;
    this.honkAt.set(a.id, this.time);
    m.lastHorn = this.time;
    m.horns.push({ id: a.id, kind: a.kind.id, x: a.x, z: a.z, reason: 'panic', blast: 'short' });
  }

  /**
   * Evaluates lane change opportunities: overtaking slower cars, yielding to faster
   * vehicles closing from behind, and positioning for planned exits or turns.
   * @param {Agent} a @param {{ gap: number, v: number }} lead
   * @param {{ x: number, z: number, speed: number }} [player]
   */
  maybeChange(a, lead, player) {
    this.signalForTurn(a);
    if (a.changeDuration > 0 || this.time < a.nextChange) return;
    const rival = this.isRival(a);
    a.nextChange = this.time + (rival ? 0.3 : CHANGE_EVERY);
    const lane = a.lane;
    const siblings = this.net.byRoad.get(lane.road.id) || [];
    const same = siblings.filter((l) => l.dir === lane.dir);
    if (same.length < 2) return;

    let want = -1;
    const duelLike = a.duel || !!(a.race && !a.race.done);
    const wanted = rival ? racerPace(a, lane) * (a.race?.boost ?? 1) : lane.limit * a.factor;

    if (rival) {
      const minLeadGapToTurn = (a.speed - lead.v) * 0.8 + 2.0;
      if (duelLike) {
        // A duelling racer only moves to get past something or to take a clearer line; it
        // never drifts back to the slow lane while the race is on.
        if (lead.gap < 220 && (a.speed <= lead.v || lead.gap >= minLeadGapToTurn)) {
          for (const idx of [lane.index + 1, lane.index - 1]) {
            const next = same.find((l) => l.index === idx);
            if (!next) continue;
            const room = this.openAhead(next, a.s);
            // Blocked in both lanes of a two-way road, it takes the inner one, from where it can pass over the middle.
            if (room > lead.gap + 15 || (want < 0 && idx > lane.index && !lane.oneway && room > 16 && lead.gap < 40)) want = idx;
          }
        }
      } else if (lead.gap < 220 && (wanted - lead.v > 1.5 || a.speed < wanted * 0.96)) {
        if (a.speed <= lead.v || lead.gap >= minLeadGapToTurn) {
          let bestRoom = Math.max(lead.gap + 15, 50);
          let bestIdx = -1;
          for (const idx of [lane.index + 1, lane.index - 1]) {
            const next = same.find((l) => l.index === idx);
            if (!next) continue;
            const room = this.openAhead(next, a.s);
            if (room > bestRoom) {
              bestRoom = room;
              bestIdx = idx;
            }
          }
          if (bestIdx >= 0) want = bestIdx;
        }
      } else if (lane.index < same.length - 1 && lead.gap > 90) {
        const faster = same.find((l) => l.index === lane.index + 1);
        if (faster && this.openAhead(faster, a.s) > 90) {
          want = lane.index + 1;
        }
      }
    } else {
      // A planned exit or turn and something stopped ahead outrank the hold: those are
      // reasons to leave a lane no matter how recently the car moved into it.
      const planned = a.plan && a.plan.lane;
      const distToExit = planned ? a.plan.at - a.s : 0;
      const obstacleAhead = (lead.v === 0 && lead.gap < 75) || (lead.gap < 38 && wanted - lead.v > 2);
      const mustLeave = (planned && distToExit > 0 && distToExit < 250) || obstacleAhead;
      const held = this.time < a.laneHold;
      if (lane.index > 0) {
        let closingBehind = false;
        for (const o of this.byLane.get(lane) || []) {
          if (o === a) continue;
          let ds = a.s - o.s;
          if (lane.closed && ds < 0) ds += lane.length;
          if (ds > 4 && ds < 45 && (o.speed > a.speed + 3 || (this.isRival(o) && ds < 35))) {
            closingBehind = true;
            break;
          }
        }
        if (!closingBehind && player) {
          const tx = Math.sin(a.yaw);
          const tz = Math.cos(a.yaw);
          const pAhead = (player.x - a.x) * tx + (player.z - a.z) * tz;
          const pSide = (player.x - a.x) * tz - (player.z - a.z) * tx;
          if (pAhead > -50 && pAhead < -4 && Math.abs(pSide) < 2.0 && player.speed > a.speed + 3) {
            closingBehind = true;
          }
        }
        if (closingBehind && !held) {
          want = lane.index - 1;
        } else if (planned && distToExit > 0 && distToExit < 250) {
          want = lane.index - 1;
        } else if (obstacleAhead) {
          let bestRoom = Math.max(lead.gap + 15, 30);
          let bestIdx = -1;
          for (const idx of [lane.index + 1, lane.index - 1]) {
            const next = same.find((l) => l.index === idx);
            if (!next) continue;
            const room = this.openAhead(next, a.s);
            if (room > bestRoom) {
              bestRoom = room;
              bestIdx = idx;
            }
          }
          if (bestIdx >= 0) want = bestIdx;
          else if (lane.index + 1 < same.length) want = lane.index + 1;
          else if (lane.index - 1 >= 0) want = lane.index - 1;
        } else if (lead.gap > 70 && a.speed < wanted * 1.02 && this.slowLaneClear(a, same[lane.index - 1])) {
          want = lane.index - 1;
        }
      } else if (obstacleAhead) {
        let bestRoom = Math.max(lead.gap + 15, 30);
        let bestIdx = -1;
        for (const idx of [lane.index + 1, lane.index - 1]) {
          const next = same.find((l) => l.index === idx);
          if (!next) continue;
          const room = this.openAhead(next, a.s);
          if (room > bestRoom) {
            bestRoom = room;
            bestIdx = idx;
          }
        }
        if (bestIdx >= 0) want = bestIdx;
        else if (lane.index + 1 < same.length) want = lane.index + 1;
      }
      if (held && !mustLeave) want = -1;
    }

    if (want < 0 || want >= same.length) {
      this.clearSignal(a);
      return;
    }
    const target = same.find((l) => l.index === want);
    if (!target) {
      this.clearSignal(a);
      return;
    }

    // A civilian signals first and moves when the signal has run its course, looking again
    // on the way: if the gap closed it drops the signal and stays where it is. Racers weave
    // and never signal.
    if (!rival) {
      if (a.signalTarget !== target) {
        if (!this.changeSafe(a, target, player)) {
          this.clearSignal(a);
          return;
        }
        this.beginSignal(a, this.signalSide(a, target), target);
        if (lead.v === 0 && lead.gap < 75) a.signalTimer = Math.min(a.signalTimer, 0.4);
        return;
      }
      if (a.signalTimer > 0) return;
      if (!this.changeSafe(a, target, player)) {
        this.clearSignal(a);
        return;
      }
    } else if (!this.changeSafe(a, target, player)) {
      return;
    }

    for (const stop of a.lane.stops) {
      const d = stop.s - a.s;
      // Past a give-way the car is on its way out of the road, not between two lanes of it.
      if (d >= (stop.yield ? -15 : -2) && d < 40) return false;
    }
    if (a.plan && a.plan.lane) {
      const d = a.plan.at - a.s;
      if (d >= 0 && d < 40) return false;
    }

    if (player) {
      const px = player.x - a.x;
      const pz = player.z - a.z;
      const tx = Math.sin(a.yaw);
      const tz = Math.cos(a.yaw);
      const pAhead = px * tx + pz * tz;
      const pSide = px * tz - pz * tx;
      if (Math.abs(pAhead) < a.kind.length / 2 + 3.5 && Math.abs(pSide) < 5.5) return false;
      const latOffset = target.offset - a.lane.offset;
      const targetSide = pSide - latOffset;
      if (Math.abs(targetSide) < 2.5) {
        if (pAhead > 0 && pAhead < 15 + a.speed * 0.4) return false;
        if (pAhead < 0) {
          const distBehind = -pAhead;
          if (distBehind < 16) return false;
          const closing = player.speed - a.speed;
          if (closing > 2 && distBehind / closing < 3.5) return false;
        }
      }
    }

    const half = a.kind.length / 2;
    const minSafetyGap = rival ? 1.5 : (MIN_GAP + 5);
    for (const o of this.byLane.get(target) || []) {
      if (o === a) continue;
      let ds = o.s - a.s;
      if (target.closed) {
        if (ds > target.length / 2) ds -= target.length;
        else if (ds < -target.length / 2) ds += target.length;
      }
      const gap = Math.abs(ds) - half - o.kind.length / 2;
      if (gap < minSafetyGap) return false;
      if (ds > 0) {
        const gapAhead = Math.max(0.1, ds - half - o.kind.length / 2);
        const closing = a.speed - o.speed;
        if (closing > 0.5) {
          const timeToHit = gapAhead / closing;
          if (timeToHit < (rival ? 2.5 : 3.5)) return false;
        }
      }
      if (ds < 0) {
        const distBehind = -ds;
        const minBehind = rival ? 8 : (this.isRival(o) ? 25 : 16);
        if (distBehind < minBehind) return false;
        const closing = o.speed - a.speed;
        const timeNeeded = rival ? 2.0 : 3.5;
        if (closing > 2 && distBehind / closing < timeNeeded) return false;
      }
    }

    this.startLaneChange(a, target);
  }

  /**
   * A car against the world: three circles along its length, like the player's car.
   * Each contact pushes it out, takes its speed into the wall with a little bounce and some
   * scrape, and spins it by where along the car it hit. A unit hit hard enough is wrecked and lost
   * to the pursuit; a free unit keeps what is left of its speed along its heading. A civilian in
   * drive mode is pushed out and stopped, braking if contact persists for more than a second.
   * @param {Agent} a
   * @param {number} [dt]
   */
  collideWorld(a, dt = 1 / 30) {
    const hit = /** @type {NonNullable<TrafficSim['hitWorld']>} */ (this.hitWorld);
    const r = a.kind.width / 2;
    const reach = Math.max(0, a.kind.length / 2 - r);
    const fx = Math.sin(a.yaw);
    const fz = Math.cos(a.yaw);
    let hardest = 0;
    let hardestHit = null;
    let hardFront = 0;
    let hardLeft = 0;
    /** @type {number[] | null} */
    let hardAt = null;
    let anyContact = false;
    for (const along of [reach, 0, -reach]) {
      const c = hit(a.x + fx * along, a.z + fz * along, r, a.y);
      if (!c) continue;
      if (c.depth > 0.005) anyContact = true;
      a.x += c.nx * c.depth;
      a.z += c.nz * c.depth;
      if (a.mode === 'drive') {
        a.ex += c.nx * c.depth;
        a.ez += c.nz * c.depth;
      }
      const vn = a.vx * c.nx + a.vz * c.nz;
      if (vn >= 0) continue;
      if (-vn > hardest) {
        hardest = -vn;
        hardestHit = c;
        // The wall pushes along its normal, at the side of the circle that faces it.
        hardFront = c.nx * fx + c.nz * fz;
        hardLeft = c.nx * fz - c.nz * fx;
        hardAt = [-hardLeft, (along - hardFront * r) / (a.kind.length / 2)];
      }
      const tx = -c.nz;
      const tz = c.nx;
      const vt = (a.vx * tx + a.vz * tz) * (1 - WALL_SCRAPE);
      const vOut = -vn * WALL_BOUNCE;
      a.vx = tx * vt + c.nx * vOut;
      a.vz = tz * vt + c.nz * vOut;
      // A hit at the nose or the tail turns the car; one at its middle only stops it.
      if (a.mode !== 'drive') {
        a.yawRate += WALL_SPIN * (along / a.kind.length) * (fz * c.nx - fx * c.nz) * -vn;
      }
    }
    if (a.mode === 'drive') {
      if (anyContact && (a.brake < 1 || a.speed >= 0.1)) {
        a.touchTime = (a.touchTime ?? 0) + dt;
        if (a.touchTime > 1.0 && (this.isRival(a) || isUnit(a.kind))) {
          // A racer or a police car scrapes along and drives on; one that is stuck there backs off.
          a.touchTime = 0;
          if (a.speed < 1.5 && !a.free && !a.man && a.lane && !a.curve && this.roomFor(a, -1, 2)) a.man = beginManeuver(0, { gear: -1, back: BACK_OFF.by, lane: a.lane });
        } else if (a.touchTime > 1.0 && this.time >= a.capUntil) {
          a.speed = 0;
          a.cap = 0;
          a.capUntil = this.time + 1.2;
          a.brake = 1;
          a.touchTime = 0;
          if (this.onStall) this.onStall(a);
        }
      } else {
        a.touchTime = 0;
      }
    }
    if (!hardest) return;
    if (a.mode === 'wreck') {
      a.speed = Math.hypot(a.vx, a.vz);
      return;
    }
    a.speed = Math.max(0, a.vx * fx + a.vz * fz);
    if (hardest > 4) batter(a, hardest * hardFront, hardest * hardLeft, hardAt);
    if (isUnit(a.kind)) {
      if (this.hurt(a, unitDamage(hardest, Infinity, a.kind.mass))) {
        this.wallDestroyed++;
        this.destroy(a);
      }
    } else if (!a.barrier && hardest > CIVIL_WRECK_HIT) {
      this.worldWrecks++;
      if (this.onWorldWreck) this.onWorldWreck(a, hardest, hardestHit);
      if (a.mode !== 'drive') {
        a.mode = 'wreck';
        a.wreckAge = 0;
        a.free = false;
        a.curve = null;
        a.changeFromLane = null;
        a.ex = a.ez = 0;
        a.changeDuration = 0;
      }
    }
  }

  /**
   * A hit agent. A civilian or racer is wrecked by a hit over CIVIL_WRECK_HIT, else knocked off its
   * line. A unit loses hit points by the hit and what it hit (`unitDamage`) and is destroyed when they
   * are gone; short of that, in a pursuit it is only shoved and drives on free from where it was
   * pushed to, and a parked one stays put.
   * @param {Agent} a @param {number} hit closing speed, m/s @param {number} other mass of what hit it
   * @param {{ scale?: number, noKnock?: boolean, fromPlayer?: boolean }} [opts]
   */
  knock(a, hit, other, opts = undefined) {
    // Bumping a colleague back onto its wheels hurts neither.
    if (!opts?.fromPlayer && hit < TOPPLE.gentle && (a.helping || a.toppled || this.time < (a.gentleUntil ?? 0))) return;
    const rival = !isUnit(a.kind) && this.isRival(a);
    const wasWreck = a.mode === 'wreck';
    const wornBefore = rival ? (a.worn ?? 0) : 0;
    this.shove(a, hit, other, opts);
    // A racer rammed by the player fights back for a while (weapons/arsenal.js).
    if (opts?.fromPlayer && hit >= RACER_WEAPONS.ramSpeed && this.isRival(a)) a.hostile = RACER_WEAPONS.hostileTime;
    // Only the player throws cars about: what they do to each other rocks them at most.
    if (opts?.fromPlayer && isUnit(a.kind) && a.mode === 'drive' && !a.destroyed && hit > TOPPLE.hit && Math.abs(a.hitSide ?? 0) > TOPPLE.side) this.topple(a);
    if (hit >= 3) batter(a, a.hitAlong ?? -hit, a.hitSide ?? 0, a.hitAt);
    if (rival && (opts?.fromPlayer || a.chainHitAt === this.time)) {
      const totaled = !wasWreck && a.mode === 'wreck';
      const lost = ((a.worn ?? 0) - wornBefore) * 100;
      if (lost > 0 || totaled) this.noteDamage(a, lost, totaled);
    }
    if (!a.barrier && a.mode !== 'parked') launch(a, hit, other, a.hitSide ?? 0, a.hitAlong ?? 0, !!opts?.fromPlayer);
  }

  /**
   * What `knock` does to the car on the road, without the hop.
   * @param {Agent} a @param {number} hit @param {number} other
   * @param {{ scale?: number, noKnock?: boolean, fromPlayer?: boolean }} [opts]
   */
  shove(a, hit, other, opts = undefined) {
    if (a.mode === 'wreck') return;
    if (hit < 3) return;
    if (a.mode === 'parked' && hit <= 6) return;
    // Nobody is in it to drive on.
    if (a.empty) {
      if (hit > TOTAL_HIT) this.ruin(a, this.breakRng.next() < 0.5);
      a.mode = 'wreck';
      a.wreckAge = 0;
      if (opts?.fromPlayer) a.playerKnocked = true;
      return;
    }
    const { curve, changeFromLane } = a;
    a.curve = null;
    a.changeFromLane = null;
    a.pullout = null;
    a.man = null;
    /** Who stays on its lane stays in its turn: `a.s` is already where that ends. */
    const driveOn = () => Object.assign(a, { curve, changeFromLane });
    if (a.barrier) {
      a.mode = 'knocked';
      a.knockAge = 0;
      a.flattened = true;
      a.ex = a.ez = 0;
      a.changeDuration = 0;
      return;
    }
    const unit = isUnit(a.kind);
    const scale = opts?.scale ?? 1;
    if (unit ? this.hurt(a, unitDamage(hit, other, a.kind.mass) * scale) : hit > CIVIL_WRECK_HIT) {
      if (unit) {
        this.destroy(a);
        return;
      }
      this.civilWrecks++;
      if (hit > TOTAL_HIT) this.ruin(a, this.breakRng.next() < 0.5);
      a.mode = 'wreck';
      a.wreckAge = 0;
      a.free = false;
      a.ex = a.ez = 0;
      a.changeDuration = 0;
      if (opts?.fromPlayer) a.playerKnocked = true;
      return;
    }
    if (a.mode === 'parked') {
      a.mode = 'knocked';
      a.knockAge = 0;
      a.ex = a.ez = 0;
      a.changeDuration = 0;
      if (!unit && opts?.fromPlayer) a.playerKnocked = true;
      return;
    }
    if (unit && (a.pursuit || a.chase)) {
      if (a.mode === 'drive' && (!a.chase || a.chase.slot < CHASE_FREE)) a.free = true;
      else if (a.mode === 'drive') driveOn();
      return;
    }
    if ((a.chase?.role === 'racer' && !opts?.fromPlayer && hit < 10) || opts?.noKnock) {
      if (a.mode === 'drive') driveOn();
      return;
    }
    if (a.mode !== 'knocked') a.knockAge = 0;
    a.mode = 'knocked';
    a.ex = a.ez = 0;
    a.changeDuration = 0;
    if (!unit && opts?.fromPlayer) a.playerKnocked = true;
  }

  /**
   * Records hit points (or a takedown) the player took off a police unit or racer.
   * @param {Agent} a @param {number} amount @param {boolean} [totaled]
   */
  noteDamage(a, amount, totaled = false) {
    if (a.barrier || a.empty || (!isUnit(a.kind) && !this.isRival(a))) return;
    if (!(amount > 0) && !totaled) return;
    const i = this.damaged.length;
    if (i >= 24) return;
    const pool = this.damaged === this._damageA ? this._poolA : this._poolB;
    const entry = pool[i] ?? (pool[i] = { id: 0, x: 0, y: 0, z: 0, amount: 0, totaled: false });
    entry.id = a.id;
    entry.x = a.x;
    entry.y = a.y + (a.kind.height ?? 1.4) + 0.35;
    entry.z = a.z;
    entry.amount = Math.max(0, amount);
    entry.totaled = totaled;
    this.damaged.push(entry);
  }

  /** Returns the damage events recorded since the last call without allocating. */
  takeDamaged() {
    const out = this.damaged;
    this.damaged = out === this._damageA ? this._damageB : this._damageA;
    this.damaged.length = 0;
    return out;
  }

  /**
   * Takes `damage` hit points from a unit. True when that leaves none.
   * @param {Agent} a @param {number} damage
   */
  hurt(a, damage) {
    if (a.destroyed) return false;
    const before = a.hp ?? a.maxHp ?? a.kind.hp ?? 100;
    a.hp = before - damage;
    const lost = Math.min(before, Math.max(0, damage));
    if (lost > 0 && (a.playerHitAt === this.time || a.chainHitAt === this.time)) this.noteDamage(a, lost, false);
    return a.hp <= 0;
  }

  /**
   * Whether hitting `a` transfers player takedown credit: a civilian or racer knocked by the
   * player, or a unit that touched the player within `CHAIN_CREDIT_WINDOW` seconds.
   * @param {Agent} o
   */
  creditsPlayer(o) {
    if (isUnit(o.kind)) return o.playerHitAt !== undefined && this.time - o.playerHitAt <= CHAIN_CREDIT_WINDOW;
    return !!o.playerKnocked && (o.mode === 'knocked' || o.mode === 'wreck');
  }

  /**
   * Whether destroying unit `a` now belongs to the player (within `TAKEDOWN_CREDIT_WINDOW` s
   * of direct player contact or chained contact).
   * @param {Agent} a
   */
  isPlayerTakedown(a) {
    const direct = a.playerHitAt !== undefined && this.time - a.playerHitAt <= TAKEDOWN_CREDIT_WINDOW;
    const chained = a.chainHitAt !== undefined && this.time - a.chainHitAt <= TAKEDOWN_CREDIT_WINDOW;
    return direct || chained;
  }

  /**
   * A unit with no hit points left: it is a wreck and its bar and siren die with it. It burns
   * where it stops (`damage-fx.js`); only takedowns within the credit window pay the player and
   * count as lost, while self wrecks go into `selfWrecks` so their slot returns to the pool.
   * @param {Agent} a @param {boolean} [blast] not in the sea
   */
  destroy(a, blast = true) {
    a.hp = 0;
    a.destroyed = true;
    a.toppled = null;
    a.helping = null;
    a.man = null;
    a.spasm = null;
    a.pursuit = false;
    a.mode = 'wreck';
    a.wreckAge = 0;
    a.free = false;
    a.curve = null;
    a.changeFromLane = null;
    a.pullout = null;
    a.ex = a.ez = 0;
    a.changeDuration = 0;
    this.ruin(a, blast);
    // It goes up as it blows.
    if (blast) launch(a, ROLL_HIT + 5, a.kind.mass * 2, (a.id % 5) - 2, 0, this.time - (a.playerHitAt ?? -Infinity) <= TAKEDOWN_CREDIT_WINDOW);
    if (!a.chase) this.lost++;
    if (this.isPlayerTakedown(a)) {
      this.destroyed.push(a.kind.id);
      this.fallen.push(a);
      this.noteDamage(a, 0, true);
    }
    else if (!a.chase) this.selfWrecks.push(a.kind.id);
  }

  /**
   * A knocked car: a free body on its tires. The sideways slide dies at the tires' grip, the driver
   * brakes, the spin settles; its place on its lane follows it so the cars behind see where it is.
   * Slow and straight enough on a lane facing its way, it drives on; stranded off every lane, it is a
   * wreck.
   * @param {Agent} a @param {number} dt
   */
  stepKnocked(a, dt) {
    a.knockAge = (a.knockAge || 0) + dt;
    if (a.barrier) {
      a.vx *= Math.exp(-dt * 4);
      a.vz *= Math.exp(-dt * 4);
      a.yawRate *= Math.exp(-dt * 6);
      a.x += a.vx * dt;
      a.z += a.vz * dt;
      a.yaw += a.yawRate * dt;
      a.speed = Math.hypot(a.vx, a.vz);
      if (this.groundAt) a.y = this.groundAt(a.x, a.z, a.y);
      if (a.lane) {
        const q = this.net.sample(a.lane, a.s, this._q);
        a.s = clamp(a.s + (a.vx * q.tx + a.vz * q.tz) * dt, 0, a.lane.length);
      }
      if (a.knockAge > WRECK_TIME - 3) a.fade = Math.max(0, (WRECK_TIME - a.knockAge) / 3);
      return;
    }
    const fx = Math.sin(a.yaw);
    const fz = Math.cos(a.yaw);
    let vF = a.vx * fx + a.vz * fz;
    let vL = a.vx * fz - a.vz * fx;
    const knockGrip = KNOCK.grip * (1 - 0.25 * clamp(this.weather || 0, 0, 1));
    const knockBrake = KNOCK.brake * (1 - 0.25 * clamp(this.weather || 0, 0, 1));
    vL -= Math.sign(vL) * Math.min(Math.abs(vL), knockGrip * dt);
    vF -= Math.sign(vF) * Math.min(Math.abs(vF), knockBrake * dt);
    a.vx = fx * vF + fz * vL;
    a.vz = fz * vF - fx * vL;
    a.yawRate *= Math.exp(-dt * KNOCK.spin);
    a.x += a.vx * dt;
    a.z += a.vz * dt;
    a.yaw += a.yawRate * dt;
    a.speed = Math.max(0, vF);
    a.brake = 1;
    if (this.groundAt) a.y = this.groundAt(a.x, a.z, a.y);
    const q = this.net.sample(a.lane, a.s, this._q);
    a.s = clamp(a.s + (a.vx * q.tx + a.vz * q.tz) * dt, 0, a.lane.length);
    if (Math.abs(vL) < KNOCK.slide && Math.abs(a.yawRate) < 0.35 && a.knockAge > 0.8) {
      const at = this.net.locate(a.x, a.z, a.yaw, a.y + 0.5, 2);
      // A tricycle bumped at the mouth of its alley does not go on along the main road.
      if (at && (!a.kind.stayOnTraffic || allowsKind(at.lane, a.kind.id))) {
        this.net.sample(at.lane, at.s, q);
        if (q.tx * fx + q.tz * fz > 0.8) {
          a.mode = 'drive';
          a.playerKnocked = false;
          a.weaponKnocked = false;
          a.signal = 0;
          a.signalTimer = 0;
          a.signalTarget = null;
          a.speed = Math.max(0, vF);
          this.moveTo(a, at.lane, at.s, false);
          return;
        }
      }
      if (!isUnit(a.kind) && a.speed < 2) {
        // Askew or off the road's middle: it turns back onto the nearest lane by itself.
        const lane = this.laneNear(a);
        if (lane) {
          a.mode = 'drive';
          a.playerKnocked = false;
          a.weaponKnocked = false;
          a.signal = 0;
          a.signalTimer = 0;
          a.signalTarget = null;
          this.turnOnto(a, lane);
          return;
        }
      }
      if (a.weaponKnocked && isUnit(a.kind) && a.pursuit && !a.destroyed) {
        a.mode = 'drive';
        a.free = true;
        a.weaponKnocked = false;
        a.signal = 0;
        a.signalTimer = 0;
        a.signalTarget = null;
        a.speed = Math.max(0, vF);
        a.vx = fx * a.speed;
        a.vz = fz * a.speed;
        return;
      }
    }
    if (a.knockAge > KNOCK.stranded) {
      a.mode = 'wreck';
      a.wreckAge = 0;
    }
  }

  /**
   * Resolves overlaps between any two agents in any mode (drive, knocked, wreck, parked) by inverse mass,
   * keeping parked units immovable below 6 m/s closing speed and knocking neither below 3 m/s.
   */
  collideAgents() {
    const n = this.agents.length;
    // Where everyone is, in a flat array: reading it off two thousand pairs of agents a step made most of the game's garbage.
    // The hits of this step move a car less than the margin; what is near is asked again below.
    if (_at.length < n * 2) _at = new Float64Array(n * 4);
    for (let i = 0; i < n; i++) {
      const a = this.agents[i];
      _at[i * 2] = a.fade <= 0 ? NaN : a.x;
      _at[i * 2 + 1] = a.z;
    }
    for (let it = 0; it < 2; it++) {
      for (let i = 0; i < n; i++) {
        const ax = _at[i * 2];
        const az = _at[i * 2 + 1];
        for (let j = i + 1; j < n; j++) {
          if (!(Math.abs(_at[j * 2] - ax) < 24 && Math.abs(_at[j * 2 + 1] - az) < 24)) continue;
          const a = this.agents[i];
          const o = this.agents[j];
          if (Math.abs(o.x - a.x) > 12 || Math.abs(o.z - a.z) > 12 || Math.abs(o.y - a.y) > 2.5) continue;
          if (a.mode === 'parked' && o.mode === 'parked') continue;
          // One the player knocked into it hits it like anything else, and pays the player.
          if (this.siren(a) ? this.yields(o) && !this.creditsPlayer(o) : this.siren(o) && this.yields(a) && !this.creditsPlayer(a)) {
            if (this.siren(a)) this.shoveAside(a, o, it === 0);
            else this.shoveAside(o, a, it === 0);
            continue;
          }
          // The first test of `collideCars`, before two bodies are made for it.
          if (Math.hypot(a.x - o.x, a.z - o.z) > (a.kind.length + o.kind.length) / 2 + 1) continue;

          if (a.mode === 'parked') {
            const A = this.bodyOfAgent(a);
            A.mass = Infinity;
            A.inertia = Infinity;
            const B = this.bodyOfAgent(o);
            const hit = collideCars(A, B);
            if (hit <= 0) continue;
            if (hit <= 6) {
              this.applyBody(o, B);
              if (hit >= 3 && it === 0) {
                if (hit >= PLAYER_CREDIT_MIN_HIT && this.creditsPlayer(a)) o.chainHitAt = this.time;
                this.knock(o, hit, a.kind.mass);
              }
            } else {
              const Areal = this.bodyOfAgent(a);
              const Breal = this.bodyOfAgent(o);
              collideCars(Areal, Breal);
              this.applyBody(a, Areal);
              this.applyBody(o, Breal);
              if (it === 0) {
                const aCredit = this.creditsPlayer(o);
                const oCredit = this.creditsPlayer(a);
                if (hit >= PLAYER_CREDIT_MIN_HIT) {
                  if (aCredit) a.chainHitAt = this.time;
                  if (oCredit) o.chainHitAt = this.time;
                }
                this.knock(a, hit, o.kind.mass);
                this.knock(o, hit, a.kind.mass);
              }
            }
          } else if (o.mode === 'parked') {
            const A = this.bodyOfAgent(a);
            const B = this.bodyOfAgent(o);
            B.mass = Infinity;
            B.inertia = Infinity;
            const hit = collideCars(A, B);
            if (hit <= 0) continue;
            if (hit <= 6) {
              this.applyBody(a, A);
              if (hit >= 3 && it === 0) {
                if (hit >= PLAYER_CREDIT_MIN_HIT && this.creditsPlayer(o)) a.chainHitAt = this.time;
                this.knock(a, hit, o.kind.mass);
              }
            } else {
              const Areal = this.bodyOfAgent(a);
              const Breal = this.bodyOfAgent(o);
              collideCars(Areal, Breal);
              this.applyBody(a, Areal);
              this.applyBody(o, Breal);
              if (it === 0) {
                const aCredit = this.creditsPlayer(o);
                const oCredit = this.creditsPlayer(a);
                if (hit >= PLAYER_CREDIT_MIN_HIT) {
                  if (aCredit) a.chainHitAt = this.time;
                  if (oCredit) o.chainHitAt = this.time;
                }
                this.knock(a, hit, o.kind.mass);
                this.knock(o, hit, a.kind.mass);
              }
            }
          } else {
            const A = this.bodyOfAgent(a);
            const B = this.bodyOfAgent(o);
            const hit = collideCars(A, B);
            if (hit <= 0) continue;
            this.applyBody(a, A);
            this.applyBody(o, B);
            if (it === 0 && hit >= PLAYER_CREDIT_MIN_HIT) {
              const aCredit = this.creditsPlayer(o);
              const oCredit = this.creditsPlayer(a);
              if (aCredit) a.chainHitAt = this.time;
              if (oCredit) o.chainHitAt = this.time;
            }
            if (hit >= 3 && it === 0) {
              const aChasing = isUnit(a.kind) && ((!!a.pursuit && a.pursuit !== 'search') || !!a.chase) && a.mode !== 'wreck';
              const oChasing = isUnit(o.kind) && ((!!o.pursuit && o.pursuit !== 'search') || !!o.chase) && o.mode !== 'wreck';
              const bothChasing = aChasing && oChasing;
              // At the speeds of a chase the traffic would thin the pack out by itself, most of all the long column behind a racer.
              const share = (/** @type {Agent} */ u, /** @type {Agent} */ by, /** @type {boolean} */ chasing) =>
                (bothChasing ? POLICE_HIT_SCALE : !isUnit(u.kind) ? 1 : by.mode === 'wreck' ? WRECK_HIT_SCALE : chasing ? 0.45 : 1) * (u.chase ? 0.55 : 1);
              const aScale = share(a, o, aChasing);
              const oScale = share(o, a, oChasing);
              this.knock(a, hit, o.kind.mass, { scale: aScale, noKnock: bothChasing && hit < POLICE_KNOCK_SPEED });
              this.knock(o, hit, a.kind.mass, { scale: oScale, noKnock: bothChasing && hit < POLICE_KNOCK_SPEED });
            }
          }
        }
      }
    }
  }

  /** @param {Agent} a */
  bodyOfAgent(a) {
    return {
      x: a.x, z: a.z, yaw: a.barrier ? a.yaw + Math.PI / 2 : a.yaw, vx: a.vx, vz: a.vz, yawRate: a.yawRate,
      mass: a.kind.mass, inertia: a.inertia, width: a.kind.width, length: a.kind.length, offset: 0,
    };
  }

  /** @param {Agent} a @param {ReturnType<TrafficSim['bodyOfAgent']>} b */
  applyBody(a, b) {
    const oldX = a.x;
    const oldZ = a.z;
    const dvx = b.vx - a.vx;
    const dvz = b.vz - a.vz;
    a.hitSide = dvx * Math.cos(a.yaw) - dvz * Math.sin(a.yaw);
    a.hitAlong = dvx * Math.sin(a.yaw) + dvz * Math.cos(a.yaw);
    a.x = b.x;
    a.z = b.z;
    a.hitAt = spotOn(a.x, a.z, a.yaw, a.kind.width, a.kind.length, touched.x, touched.z);
    a.vx = b.vx;
    a.vz = b.vz;
    a.yawRate = b.yawRate;
    // What the hit left of its speed along its heading is what it drives on with.
    a.speed = a.mode === 'wreck' ? Math.hypot(a.vx, a.vz) : Math.max(0, a.vx * Math.sin(a.yaw) + a.vz * Math.cos(a.yaw));
    if (a.mode === 'drive' && a.lane) {
      if (a.curve) {
        // In a turn `a.s` is already where it ends: the push goes on top of the curve, or the car jumped there.
        a.ex += a.x - oldX;
        a.ez += a.z - oldZ;
        return;
      }
      const q = this.net.sample(a.lane, a.s, this._q);
      const dx = a.x - oldX;
      const dz = a.z - oldZ;
      const ds = dx * q.tx + dz * q.tz;
      const dex = dx - ds * q.tx;
      const dez = dz - ds * q.tz;
      a.s = clamp(a.s + ds, 0, a.lane.length);
      a.ex += dex;
      a.ez += dez;
    }
  }

  stepWreck(a, dt) {
    // A wreck sits with its hazards on both sides until it fades.
    a.signal = a.empty ? 0 : 2;
    a.signalTimer = 0;
    a.signalTarget = null;
    a.wreckAge += dt;
    // A wreck scrubs off its speed at about the grip of sliding tires (0.7 g), so one hit on the
    // expressway slides a long way instead of stopping dead.
    const drag = Math.exp(-dt * 0.15);
    a.vx *= drag;
    a.vz *= drag;
    a.yawRate *= Math.exp(-dt * 1.4);
    const sp = Math.hypot(a.vx, a.vz);
    if (sp > 0.05) {
      const brake = Math.min(sp, 6.8 * dt);
      a.vx -= (a.vx / sp) * brake;
      a.vz -= (a.vz / sp) * brake;
    } else {
      a.vx = a.vz = 0;
    }
    a.x += a.vx * dt;
    a.z += a.vz * dt;
    a.yaw += a.yawRate * dt;
    a.speed = Math.hypot(a.vx, a.vz);
    if (this.groundAt && a.speed > 0.05) a.y = this.groundAt(a.x, a.z, a.y);
    if (a.toppled) this.stepToppled(a, dt);
    if (a.wreckAge > WRECK_TIME - 3) a.fade = Math.max(0, (WRECK_TIME - a.wreckAge) / 3);
    // A burnt-out unit is dark: no brake lamps, no hazards.
    a.brake = a.empty ? -1 : a.destroyed ? 0 : 1;
    if (a.destroyed) a.signal = 0;
  }

  /**
   * Collides every agent near the player with the player's car. Returns the closing speed
   * of the hardest hit, in m/s.
   * @param {ReturnType<typeof import('../vehicles/physics.js').createVehicleState>} state
   * @param {import('../vehicles/specs.js').CarSpec} spec
   */
  collideWithPlayer(state, spec) {
    let hardest = 0;
    this.rub.slide = 0;
    this.struck.length = 0;
    /** Where on the player's car the hardest of them hit it (`spotOn`). @type {number[] | null} */
    this.playerAt = null;
    const noteHit = (/** @type {number} */ hit) => {
      if (hit <= hardest) return;
      hardest = hit;
      const [fx, fz] = [Math.sin(state.yaw) * me.offset, Math.cos(state.yaw) * me.offset];
      this.playerAt = spotOn(state.x + fx, state.z + fz, state.yaw, spec.width, spec.length, touched.x, touched.z);
    };
    const me = bodyOf(state, spec);
    const run = /** @type {any} */ (state).run;
    // The nose of BATTERING RAM works from 200 km/h.
    const nose = run?.nose && Math.hypot(state.vx, state.vz) > 55.6 ? 1.5 : 1;
    /** What the player's front does to who it hits; who runs into the back of the player gets nothing of it. */
    const ram = () => {
      if (!run || (run.ram === 1 && nose === 1)) return 1;
      const [fx, fz] = [Math.sin(state.yaw) * me.offset, Math.cos(state.yaw) * me.offset];
      return spotOn(state.x + fx, state.z + fz, state.yaw, spec.width, spec.length, touched.x, touched.z)[1] > 0.3 ? run.ram * nose : 1;
    };
    // A unit after a racer that runs into a standing player did it itself.
    // Shoved by one it is still not driving when the next one comes.
    if (Math.hypot(state.vx, state.vz) < 2) this.stoodAt = this.time;
    const standing = this.time - this.stoodAt < 1;
    for (const a of this.agents) {
      if (Math.abs(a.x - state.x) > 14 || Math.abs(a.z - state.z) > 14) continue;
      if (Math.abs(a.y - state.y) > 2.5) continue;
      if (a.mode === 'parked') {
        const savedX = state.x;
        const savedZ = state.z;
        const savedVx = state.vx;
        const savedVz = state.vz;
        const savedYawRate = state.yawRate;
        const body = this.bodyOfAgent(a);
        body.mass = Infinity;
        body.inertia = Infinity;
        const hit = collideCars(me, body);
        if (hit <= 0) continue;
        noteHit(hit);
        if (hit > 6) {
          state.x = savedX;
          state.z = savedZ;
          state.vx = savedVx;
          state.vz = savedVz;
          state.yawRate = savedYawRate;
          const bodyReal = this.bodyOfAgent(a);
          collideCars(me, bodyReal);
          this.applyBody(a, bodyReal);
          if (isUnit(a.kind)) {
            if (a.chase?.role === 'unit' && !standing) this.chaseHit = Math.max(this.chaseHit, hit);
            if (!a.destroyed && hit >= PLAYER_CREDIT_MIN_HIT && (!a.chase || this.heat > 0 || (hit >= 6 && !standing))) this.policeHit += hit;
            if (!a.destroyed) this.playerHits.push(hit);
          }
          if (hit >= PLAYER_CREDIT_MIN_HIT) a.playerHitAt = this.time;
          this.knock(a, hit, me.mass, { fromPlayer: true, scale: ram() });
          if (!standing && !a.barrier) this.struck.push({ a, hit });
        }
      } else {
        const body = this.bodyOfAgent(a);
        const between = Math.hypot(state.vx - body.vx, state.vz - body.vz);
        const hit = collideCars(me, body);
        if (hit <= 0) continue;
        noteHit(hit);
        const slide = Math.sqrt(Math.max(0, between ** 2 - hit ** 2));
        if (slide >= this.rub.slide) this.rub = { slide, side: Math.sign((a.x - state.x) * Math.cos(state.yaw) - (a.z - state.z) * Math.sin(state.yaw)) || 1 };
        this.applyBody(a, body);
        if (isUnit(a.kind)) {
          if (a.chase?.role === 'unit' && !standing) this.chaseHit = Math.max(this.chaseHit, hit);
          if (!a.destroyed && hit >= PLAYER_CREDIT_MIN_HIT && (!a.chase || this.heat > 0 || (hit >= 6 && !standing))) this.policeHit += hit;
          if (!a.destroyed && hit >= PLAYER_CREDIT_MIN_HIT) this.playerHits.push(hit);
        }
        if (hit >= PLAYER_CREDIT_MIN_HIT) {
          a.touchedAt = this.time;
          // Who wrecks itself on a parked car is nobody's takedown, nor is who runs into them after.
          if (!standing) a.playerHitAt = this.time;
          if (!standing && !isUnit(a.kind) && !a.barrier && a.mode === 'wreck') a.playerKnocked = true;
        }
        this.knock(a, hit, me.mass, { fromPlayer: !standing, scale: ram() });
        if (!standing && !a.barrier) this.struck.push({ a, hit });
      }
    }
    return hardest;
  }
}
