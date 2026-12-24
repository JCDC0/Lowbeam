/**
 * The weather as numbers. Pure: `render/rain.js` draws the streaks and `world.js` applies the
 * fog and the wet roads from what `weatherLook` says. A weather is a name the settings offer and a
 * level from 0 (dry) to 1 (a storm); the level drives everything else.
 */

/** @typedef {'clear' | 'drizzle' | 'rain' | 'storm'} Weather */

/** The weathers in the order Settings cycles through them. @type {Weather[]} */
export const WEATHERS = ['clear', 'drizzle', 'rain', 'storm'];

/** The level of each weather. @type {Record<Weather, number>} */
export const LEVELS = { clear: 0, drizzle: 0.35, rain: 0.7, storm: 1 };

/** Rain streaks drawn at a level of 1. */
export const STREAKS = 3200;

/** How far drivers and the police make things out, dry and in a storm, in meters. The picture's haze lies farther off (`AIR_DRY`). */
export const FOG_DRY = { near: 30, far: 420 };
export const FOG_STORM = { near: 14, far: 230 };
/** The haze that is drawn, dry and in a storm: from where it starts to where nothing is left to see, meters. */
export const AIR_DRY = { near: 60, far: 1500 };
export const AIR_STORM = { near: 14, far: 460 };

const lerp = (a, b, t) => a + (b - a) * t;

/**
 * What a level of rain looks like.
 * @param {number} level 0 to 1
 * @returns {{ wet: number, fogNear: number, fogFar: number, airNear: number, airFar: number, streaks: number, fall: number, wind: number, alpha: number, cloud: number }}
 *   `wet` how soaked the roads are (they soak before the rain is heavy and stay so), the fog's
 *   distances (`fog` for eyes, `air` for the picture), how many streaks are drawn, the fall speed (m/s), the sideways wind (m/s), the
 *   streaks' brightness and the cloud cover (a few wisps when clear, a solid sky in a storm)
 */
export function weatherLook(level) {
  const t = Math.max(0, Math.min(1, level));
  return {
    wet: Math.min(1, t * 1.6),
    fogNear: lerp(FOG_DRY.near, FOG_STORM.near, t),
    fogFar: lerp(FOG_DRY.far, FOG_STORM.far, t),
    airNear: lerp(AIR_DRY.near, AIR_STORM.near, Math.sqrt(t)),
    airFar: lerp(AIR_DRY.far, AIR_STORM.far, Math.sqrt(t)),
    streaks: Math.round(STREAKS * t),
    fall: lerp(11, 17, t),
    wind: lerp(0.5, 4, t),
    alpha: lerp(0.22, 0.5, t),
    cloud: Math.min(1, 0.18 + t * 1.1),
  };
}

/**
 * Weather that changes by itself, seconds: a dry spell, clouds that gather, a shower of a random strength, and a road that dries
 * slower than the rain stops. It rains about a quarter of the time.
 */
export const FRONT = {
  first: [70, 240], dry: [180, 480], shower: [60, 190], gather: 22, rise: 14, fade: 20, clear: 40, soak: 12, drain: 80,
  strengths: /** @type {[number, number][]} */ ([[0.4, LEVELS.drizzle], [0.45, LEVELS.rain], [0.15, LEVELS.storm]]),
};

const toward = (v, to, step) => (v < to ? Math.min(to, v + step) : Math.max(to, v - step));

export class WeatherFront {
  /** @param {() => number} [rand] */
  constructor(rand = Math.random) {
    this.rand = rand;
    /** How hard it rains, how wet the road is and how much cloud there is, 0 to 1. */
    this.level = 0;
    this.wet = 0;
    this.cloud = weatherLook(0).cloud;
    /** The strength of the shower that is on or gathering, 0 in a dry spell. */
    this.shower = 0;
    this.left = this.between(FRONT.first);
    this.gathering = 0;
  }

  /** @param {number[]} span */
  between([a, b]) {
    return a + (b - a) * this.rand();
  }

  /** @param {number} dt seconds */
  step(dt) {
    this.left -= dt;
    if (this.left <= 0) {
      if (this.shower) {
        this.shower = 0;
        this.left = this.between(FRONT.dry);
      } else {
        let r = this.rand();
        this.shower = (FRONT.strengths.find(([share]) => (r -= share) < 0) ?? FRONT.strengths[0])[1];
        this.left = FRONT.gather + this.between(FRONT.shower);
        this.gathering = FRONT.gather;
      }
    }
    this.gathering = Math.max(0, this.gathering - dt);
    const rain = this.gathering > 0 ? 0 : this.shower;
    this.level = toward(this.level, rain, dt / (rain > this.level ? FRONT.rise : FRONT.fade));
    const { wet } = weatherLook(this.level);
    this.wet = toward(this.wet, wet, dt / (wet > this.wet ? FRONT.soak : FRONT.drain));
    const { cloud } = weatherLook(this.shower);
    this.cloud = toward(this.cloud, cloud, dt / (cloud > this.cloud ? FRONT.gather : FRONT.clear));
    return this;
  }
}

/**
 * The next weather in the cycle. @param {Weather} w
 * @param {number} [step] 1 forward, -1 back
 */
export function nextWeather(w, step = 1) {
  const i = WEATHERS.indexOf(w);
  return WEATHERS[(Math.max(0, i) + step + WEATHERS.length) % WEATHERS.length];
}

/** Whether a stored value names a weather. @param {any} w @returns {w is Weather} */
export function isWeather(w) {
  return WEATHERS.includes(w);
}
