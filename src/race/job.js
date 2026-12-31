/**
 * Courier jobs: something is taken from one place on the map to another, and what it is decides how one has to drive. Pure: no three.js, no
 * DOM, no audio. `JobBoard` keeps the offers on the map and the job the player has; the Drive says what happens to the car and plays the news.
 *
 * @typedef {'glass' | 'fish' | 'crate' | 'car' | 'hot'} CargoId
 * @typedef {{ id: string, name: string, kind: string, x: number, z: number, y: number, lean?: number[] }} JobPlace
 *   `lean` is what the floor climbs a meter along x and along z
 * @typedef {{ id: number, cargo: CargoId, from: JobPlace, to: JobPlace, length: number, pay: number, par: number, car: number }} JobOffer
 *   `length` in meters by road, `pay` in yen for perfect work, `par` the seconds a brisk driver takes, `car` which of the cars it is
 * @typedef {JobOffer & { condition: number, time: number, tip: number, tipped: boolean, g: number }} Job
 * @typedef {{ dt: number, x: number, z: number, speed: number, dv: number, hull: number, chased: boolean }} JobWorld
 *   `dv` is how much the car's velocity changed in this step, m/s, `left` the meters to go by the GPS
 * @typedef {{ type: 'taken' | 'tip' | 'done' | 'failed' | 'hint', [k: string]: any }} JobNews
 */

import { clamp } from '../core/mathx.js';

/** What a customer wants for a car that comes back as a wreck. */
const WRECK = 15000;

/**
 * What can be carried. `rate` is the pay in yen a kilometer, `at` the kinds of places it is fetched from, `to` those it goes to (all, if not
 * said); `lend` puts the player in the customer's car for the way, `heat` is what the police make of it.
 */
export const CARGO = {
  glass: { name: 'SHOP WINDOWS', jp: '板ガラス', rule: 'EASY ON THE CORNERS, NO BUMPS', bar: 'GLASS', rate: 6500, at: ['garage', 'apron', 'station'] },
  fish: { name: 'FRESH TUNA', jp: '本マグロ', rule: 'IT SPOILS BY THE MINUTE', bar: 'FRESHNESS', rate: 6500, at: ['port', 'apron', 'station'], to: ['port', 'apron', 'station'] },
  crate: { name: 'SEALED CRATE', jp: '封印箱', rule: 'NO QUESTIONS. LOSE THE POLICE FIRST', bar: 'SEAL', rate: 8500, at: ['hideout', 'station'], to: ['hideout', 'apron'] },
  car: { name: "CUSTOMER'S CAR", jp: '納車', rule: `PAID BY ITS STATE. A WRECK COSTS ¥${WRECK.toLocaleString('en-US')}`, bar: 'BODY', rate: 7000, at: ['garage'], to: ['garage', 'station', 'apron'], lend: true },
  hot: { name: 'HOT CAR', jp: '盗難車', rule: 'THE POLICE KNOW. BRING IT TO THE HIDEOUT', bar: 'BODY', rate: 11000, at: ['garage', 'station'], to: ['hideout'], lend: true, heat: 3 },
};

export const JOB = {
  /** Base pay in yen added to every job before distance rate. */
  base: 4000,
  /** So many offers at once, `near` to `far` m from the player when they come up, `afar` of them anywhere on the map (Jc), each good for so many seconds. */
  offers: 12,
  near: 250,
  far: 2600,
  afar: 6,
  lasts: 420,
  /** Meters from pickup to drop as the crow flies. */
  way: [1700, 4000],
  /** And by road at most: three to four minutes. */
  longest: 7000,
  /** The ring at a place, m, and the speed to be under in it, m/s. */
  ring: 7,
  stop: 2.5,
  /** The pace par is reckoned at, m/s, and seconds on top. */
  pace: 28,
  slack: 20,
  /** A job is taken away after this many pars. */
  patience: 4,
  /** What clean jobs (this much left of the cargo) in a row multiply the pay by. */
  clean: 0.8,
  streak: [1, 1.1, 1.2, 1.35, 1.5],
  /** Glass: g it bears, what a second at 1 g more costs, and what each m/s of a bump over `bump` does. */
  bears: 1,
  strain: 0.06,
  bump: 1.5,
  crack: 0.045,
  /** Fish is as good as new until this share of par, and worth nothing at this many pars. */
  fresh: 0.5,
  rotten: 1.9,
  /** The share of the way after which the police may hear of a crate. */
  tip: [0.2, 0.55],
  wreck: WRECK,
};

/** Steps longer than this many g are bumps, not driving. */
const BUMP_G = 4;
const G = 9.81;

/** @param {number} yen */
const round = (yen) => Math.round(yen / 100) * 100;

/** What a job pays with so much of its cargo left, after so many clean ones in a row. @param {JobOffer} job @param {number} condition @param {number} streak */
export const payOf = (job, condition, streak) => round(job.pay * clamp(condition, 0, 1) * JOB.streak[Math.min(streak, JOB.streak.length - 1)]);

/** The share of fish that is still good after `time` seconds. @param {number} time @param {number} par */
export const freshness = (time, par) => clamp((JOB.rotten - time / par) / (JOB.rotten - JOB.fresh), 0, 1);

/** Where the maps mark the jobs: the offers, or where the player's has to go. @param {JobBoard | null | undefined} board @returns {{ x: number, z: number, kind: 'job' | 'drop' | 'weapon' | 'box' }[]} */
export const jobMarks = (board) => (!board ? [] : [
  ...(board.job ? [{ x: board.job.to.x, z: board.job.to.z, kind: /** @type {const} */ ('drop') }] : board.offers.map((o) => ({ x: o.from.x, z: o.from.z, kind: /** @type {const} */ ('job') }))),
  ...(board.boxes?.marks() ?? []),
]);

/** Meters a ring keeps from the edge of the road its place lies on, and where along that edge it may be, the middle first. */
const INSET = 5;
const ALONG = [0, -7, 7, -13, 13, -20, 20];

/**
 * Where jobs begin and end: the garages, the hideouts, the gas stations and the open yards, each with a spot at its front where a car can stand.
 * @param {{ ground: import('../world/ground.js').Ground }} world @param {(x: number, z: number, y: number) => boolean} free whether a car can stand there
 * @returns {JobPlace[]}
 */
export function jobPlaces({ ground }, free) {
  const yards = [
    ...ground.lots.filter((p) => p.lot.model === 'garage' || p.lot.kind === 'hideout').map((pad) => ({ pad, kind: pad.lot.kind, name: pad.lot.name })),
    ...ground.pads.map((pad) => ({ pad, kind: 'station', name: pad.name })),
    // Where racers meet nothing else stands in the way.
    ...ground.aprons.filter((p) => p.name && !p.breaker && !p.layby && !p.id.startsWith('meet-')).map((pad) => ({ pad, kind: 'apron', name: pad.name })),
  ];
  const ports = (ground.quays || []).flatMap((q) => {
    const spots = [0.5, 0.25, 0.75, 0.12, 0.88].map((t) => [q.x0 + q.ux * (q.len * t) + q.vx * (q.depth - 2.0), q.z0 + q.uz * (q.len * t) + q.vz * (q.depth - 2.0)]);
    for (const [x, z] of spots) {
      const y = ground.at(x, z).h;
      if (!free(x, z, y)) continue;
      return [{ id: `port-${q.id}`, name: q.name, kind: 'port', x, z, y, lean: [0, 0] }];
    }
    return [];
  });
  return yards.flatMap(({ pad, kind, name }) => {
    if (pad.road?.bores?.length && pad.road.boreAt(pad.s)) return [];
    for (const u of ALONG) {
      if (Math.abs(u) > pad.hw - 4) continue;
      const v = Math.min(0, INSET - pad.hd);
      const [x, z] = [pad.cx + pad.ux * u + pad.vx * v, pad.cz + pad.uz * u + pad.vz * v];
      const y = ground.at(x, z).h;
      if (!free(x, z, y)) continue;
      const d = 4;
      const lean = [(ground.at(x + d, z).h - ground.at(x - d, z).h) / (2 * d), (ground.at(x, z + d).h - ground.at(x, z - d).h) / (2 * d)];
      return [{ id: pad.id, name: String(name), kind, x, z, y, lean }];
    }
    return [];
  }).concat(ports);
}

export class JobBoard {
  /**
   * @param {JobPlace[]} places @param {(from: JobPlace, to: JobPlace) => number | null} wayOf the meters by road from one to another, null without one
   * @param {() => number} [rand] @param {any} [saved] what `save()` returned
   */
  constructor(places, wayOf, rand = Math.random, saved = null) {
    this.places = places;
    this.wayOf = wayOf;
    this.rand = rand;
    /** @type {(JobOffer & { ends: number })[]} */
    this.offers = [];
    /** @type {Job | null} */
    this.job = null;
    this.time = 0;
    this.nextId = 1;
    this.done = Number.isInteger(saved?.done) ? saved.done : 0;
    this.streak = Number.isInteger(saved?.streak) ? saved.streak : 0;
    /** @type {JobNews[]} */
    this.news = [];
    /** What else the maps mark. @type {import('./boxes.js').Boxes | null} */
    this.boxes = null;
  }

  save() {
    return { done: this.done, streak: this.streak };
  }

  takeNews() {
    return this.news.splice(0);
  }

  /** Makes one offer near the player, or none this time. @param {{ x: number, z: number }} player */
  offer(player) {
    const pick = (/** @type {any[]} */ list) => list[Math.floor(this.rand() * list.length)];
    const id = /** @type {CargoId} */ (pick(Object.keys(CARGO).filter((k) => this.offers.filter((o) => o.cargo === k).length < Math.ceil(JOB.offers / Object.keys(CARGO).length))));
    if (!id) return null;
    const cargo = /** @type {{ rate: number, at: string[], to?: string[] }} */ (CARGO[id]);
    const hasPorts = id === 'fish' && this.places.some((p) => p.kind === 'port');
    const reach = this.offers.filter((o) => Math.hypot(o.from.x - player.x, o.from.z - player.z) > JOB.far).length < JOB.afar && this.rand() < 0.5 ? Infinity : JOB.far;
    let from = hasPorts ? pick(this.places.filter((p) => {
      const d = Math.hypot(p.x - player.x, p.z - player.z);
      return p.kind === 'port' && d > JOB.near && d < reach && !this.offers.some((o) => o.from === p);
    })) : null;
    if (!from) {
      from = pick(this.places.filter((p) => {
        const d = Math.hypot(p.x - player.x, p.z - player.z);
        return cargo.at.includes(p.kind) && d > JOB.near && d < reach && !this.offers.some((o) => o.from === p);
      }));
    }
    if (!from) return null;
    let to = (hasPorts && from.kind === 'port') ? pick(this.places.filter((p) => {
      const d = Math.hypot(p.x - from.x, p.z - from.z);
      return p.kind === 'port' && p !== from && d > JOB.way[0] && d < JOB.way[1];
    })) : null;
    if (!to) {
      to = pick(this.places.filter((p) => {
        const d = Math.hypot(p.x - from.x, p.z - from.z);
        return (!cargo.to || cargo.to.includes(p.kind)) && p !== from && d > JOB.way[0] && d < JOB.way[1];
      }));
    }
    const length = to && this.wayOf(from, to);
    if (!length || length > JOB.longest) return null;
    const offer = { id: this.nextId++, cargo: id, from, to, length, pay: round(JOB.base + (length / 1000) * cargo.rate), par: length / JOB.pace + JOB.slack, car: Math.floor(this.rand() * 1000), ends: this.time + JOB.lasts };
    this.offers.push(offer);
    return offer;
  }

  /** The offer whose ring a car stands in, slow enough to load. @param {{ x: number, z: number, speed: number }} car */
  offerAt(car) {
    if (this.job || car.speed > JOB.stop) return null;
    return this.offers.find((o) => Math.hypot(o.from.x - car.x, o.from.z - car.z) < JOB.ring) ?? null;
  }

  /** @param {JobOffer} offer */
  take(offer) {
    this.offers.length = 0;
    this.job = { ...offer, condition: 1, time: 0, tip: JOB.tip[0] + this.rand() * (JOB.tip[1] - JOB.tip[0]), tipped: false, g: 0 };
    this.news.push({ type: 'taken', job: this.job, heat: /** @type {any} */ (CARGO[offer.cargo]).heat ?? 0 });
    return this.job;
  }

  /** The job is lost. @param {string} reason @param {number} [fine] */
  fail(reason, fine = 0) {
    const { job } = this;
    if (!job) return;
    this.job = null;
    this.streak = 0;
    this.news.push({ type: 'failed', job, reason, fine });
  }

  /** @param {JobWorld} w */
  step(w) {
    this.time += w.dt;
    const { job } = this;
    if (!job) {
      this.offers = this.offers.filter((o) => o.ends > this.time);
      // Looking for a way costs a few milliseconds: after one that led nowhere the next try waits a little.
      this.pause = Math.max(0, (this.pause ?? 0) - w.dt);
      if (this.offers.length < JOB.offers && !this.pause && !this.offer(w)) this.pause = 0.2;
      return;
    }
    job.time += w.dt;
    const bump = w.dv / Math.max(w.dt, 1e-3) > BUMP_G * G ? w.dv : 0;
    // What the arms feel, not every shiver of the wheels.
    job.g += ((bump ? job.g * G : w.dv / Math.max(w.dt, 1e-3)) / G - job.g) * (1 - Math.exp(-w.dt / 0.2));
    if (job.cargo === 'glass') {
      job.condition -= JOB.strain * Math.max(0, job.g - JOB.bears) * w.dt + JOB.crack * Math.max(0, bump - JOB.bump);
      if (job.condition <= 0) return this.fail('EVERY PANE IS BROKEN');
    } else if (job.cargo === 'fish') {
      job.condition = freshness(job.time, job.par);
      if (job.condition <= 0) return this.fail('THE FISH HAS GONE OFF');
    } else if (job.cargo === 'car' || job.cargo === 'hot') {
      job.condition = clamp(w.hull, 0, 1);
      if (w.hull <= 0) return this.fail('THE CAR IS A WRECK', job.cargo === 'car' ? JOB.wreck : 0);
    } else if (!job.tipped && Math.hypot(job.to.x - w.x, job.to.z - w.z) < Math.hypot(job.to.x - job.from.x, job.to.z - job.from.z) * (1 - job.tip)) {
      job.tipped = true;
      this.news.push({ type: 'tip', job });
    }
    if (job.time > job.par * JOB.patience) return this.fail('NOBODY WAITS THAT LONG');
    if (Math.hypot(job.to.x - w.x, job.to.z - w.z) > JOB.ring || w.speed > JOB.stop) return;
    if (w.chased) {
      this.news.push({ type: 'hint' });
      return;
    }
    const yen = payOf(job, job.condition, this.streak);
    this.job = null;
    this.done++;
    this.streak = job.condition >= JOB.clean ? this.streak + 1 : 0;
    this.news.push({ type: 'done', job, yen, clean: job.condition >= JOB.clean, streak: this.streak });
  }
}
