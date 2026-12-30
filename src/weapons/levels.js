/**
 * The weapons a run can find and what each of their five levels is (0.61.0, Jc). Level 1 is the weapon as `WEAPONS` in `arsenal.js` has it. Pure.
 */

export const TOP_LEVEL = 5;

/** @typedef {import('./arsenal.js').WeaponId} WeaponId */

/** What a level changes, from level 1 on, field by field. @type {Record<WeaponId, Record<string, number[]>>} */
export const LEVELS = {
  emp: { lockTime: [0.9, 0.85, 0.75, 0.7, 0.6], stallTime: [3.5, 3.8, 4.2, 4.6, 5], damage: [30, 38, 46, 55, 65], back: [0, 0, 0.25, 0.25, 0.5] },
  shockwave: { radius: [22, 23.5, 25, 27, 30], pushNear: [14, 15, 16, 17.5, 19], damageNear: [45, 52, 60, 70, 80] },
  mine: { count: [1, 1, 1, 2, 2], maxCount: [4, 4, 5, 6, 6], damage: [52, 60, 68, 78, 95], splashRadius: [6, 6.5, 7, 7.5, 8] },
  turbo: { charge: [2.4, 2, 1.6, 1.3, 1], duration: [4, 4.8, 5.6, 6.4, 7.2], gain: [16, 19, 22, 25, 28], weak: [0.5, 0.57, 0.65, 0.72, 0.8], tired: [8, 7, 6, 5, 4], leak: [0.45, 0.3, 0, 0, 0], sick: [1, 0.6, 0, 0, 0] },
  sprint: { charge: [1.7, 1.4, 1, 0.8, 0.6], duration: [1.3, 1.4, 1.5, 1.7, 1.9], gain: [24, 27, 30, 33, 36], weak: [0.4, 0.47, 0.55, 0.62, 0.7], tired: [5, 4.5, 4, 3.5, 3], leak: [0.35, 0.22, 0, 0, 0], sick: [1, 0.6, 0, 0, 0] },
  oil: { duration: [1.6, 2, 2.4, 2.8, 3.2], width: [1.9, 2.1, 2.4, 2.7, 3], hold: [4, 5, 6, 7, 8] },
  dump: { duration: [2.4, 2.8, 3.2, 3.6, 4], push: [17, 18, 19, 20, 22], leak: [0.5, 0.42, 0.34, 0.27, 0.2] },
  chain: { cars: [3, 4, 5, 6, 8], damage: [25, 28, 32, 36, 40], stallTime: [1.5, 1.7, 1.9, 2.1, 2.4], jump: [16, 17, 18, 20, 22] },
  radio: { radius: [11, 12.5, 14, 15.5, 17], damage: [22, 26, 30, 35, 40], perHeat: [7, 8, 9, 10, 11] },
  ghost: { duration: [6, 7, 8, 9, 11], near: [18, 13, 0, 0, 0], bonus: [1.5, 1.6, 1.75, 2, 2.5], decoy: [0, 0, 0, 1, 1] },
  pulse: { damage: [32, 38, 45, 53, 62], push: [15, 16.5, 18, 20, 23], range: [30, 33, 36, 40, 45] },
  flame: { duration: [2.4, 2.7, 3, 3.4, 4], reach: [15, 16.5, 18, 20, 23], dps: [46, 54, 63, 74, 88], after: [2.5, 3, 3.5, 4, 5] },
  jammer: { duration: [9, 10.5, 12, 14, 16], blind: [0.6, 0.62, 0.65, 0.68, 0.7] },
};

/** What a turbo's oil and coughing are called. @param {any} w */
const sickly = (w) => (w.sick > 0.8 ? 'half broken, leaks oil' : w.sick ? 'coughs, leaks some oil' : 'runs clean');

/** The names on the cards and the skill bar, a color, a picture and one line. @type {Record<WeaponId, { name: string, short: string, color: string, line: string, text: (w: any) => string }>} */
export const WEAPON_INFO = {
  emp: { name: 'EMP', short: 'EMP', color: '#38e1ff', line: 'Locks on and kills the engine of a car ahead', text: (w) => `Lock ${w.lockTime} s, stall ${w.stallTime} s, damage ${w.damage}${w.back ? `, ${w.back} bar back` : ''}` },
  shockwave: { name: 'SHOCKWAVE', short: 'SHOCK', color: '#b48cff', line: 'Throws back everything close to you', text: (w) => `Radius ${w.radius} m, damage ${w.damageNear}` },
  mine: { name: 'LAND MINE', short: 'MINE', color: '#ffb43c', line: 'Dropped behind you, blows up under who drives over it', text: (w) => `${w.count > 1 ? `${w.count} at once, ` : ''}damage ${w.damage}, blast ${w.splashRadius} m` },
  turbo: { name: 'TURBO LONG', short: 'TURBO', color: '#ff6a3d', line: 'Winds up, then a long burst; the engine is weak after', text: (w) => `${w.charge} s to wind up, ${w.duration} s of burst, ${sickly(w)}` },
  sprint: { name: 'TURBO SHOT', short: 'T-SHOT', color: '#ffd23d', line: 'Winds up, then one brutal kick; the engine is weak after', text: (w) => `${w.charge} s to wind up, ${w.duration} s of kick, ${sickly(w)}` },
  oil: { name: 'OIL TRAIL', short: 'OIL', color: '#d8a531', line: 'Pours oil from the bumper', text: (w) => `${w.duration} s, ${(w.width * 2).toFixed(1)} m wide, tires stay slick for ${w.hold} s` },
  dump: { name: 'HEAT DUMP', short: 'DUMP', color: '#ff3d7f', line: 'Needs a hot engine. Burns its heat as speed, strains the engine', text: (w) => `Up to ${w.duration} s of push, cools it down, ${Math.round(w.leak * 100)}% oil poison` },
  chain: { name: 'CHAIN ARC', short: 'ARC', color: '#7df0c8', line: 'A bolt that jumps on, one car a heat level', text: (w) => `Up to ${w.cars} cars, damage ${w.damage}, stall ${w.stallTime} s` },
  radio: { name: 'RADIO BURST', short: 'RADIO', color: '#5b8cff', line: 'Stops the police round you, wider with heat', text: (w) => `${w.radius} m and 2 a heat level, damage ${w.damage} and ${w.perHeat}` },
  ghost: { name: 'STEALTH', short: 'STEALTH', color: '#c9d4ff', line: 'Hides the car. What you earn unseen counts for more', text: (w) => `${w.duration} s, ${w.near ? `unseen past ${w.near} m` : 'never seen'}, x${w.bonus} money and wanted${w.decoy ? ', a ghost car' : ''}` },
  pulse: { name: 'PULSE WAVE', short: 'PULSE', color: '#6fd6ff', line: 'A wall of air that throws what is in front down the road', text: (w) => `${w.range} m to the front, push ${w.push} m/s, damage ${w.damage}, clears mines` },
  flame: { name: 'FLAMETHROWER', short: 'FLAME', color: '#ff5a1e', line: 'Burns whoever drives in front, and they burn on', text: (w) => `${w.duration} s, ${w.reach} m, damage ${w.dps} a second, burns ${w.after} s more` },
  jammer: { name: 'JAMMER', short: 'JAMMER', color: '#59e08a', line: 'The police see less far and cannot lock on', text: (w) => `${w.duration} s, they see ${Math.round(w.blind * 100)}% less far` },
};

export const WEAPON_IDS = /** @type {WeaponId[]} */ (Object.keys(LEVELS));

/** The fields of one level. @param {WeaponId} id @param {number} level 1 to 5 */
export function levelOf(id, level) {
  const at = Math.min(TOP_LEVEL, Math.max(1, level)) - 1;
  return Object.fromEntries(Object.entries(LEVELS[id]).map(([k, v]) => [k, v[at]]));
}
