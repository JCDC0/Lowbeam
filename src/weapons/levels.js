/**
 * The weapons a run can find and what each of their five levels is (0.61.0, Jc). Level 1 is the weapon as `WEAPONS` in `arsenal.js` has it. Pure.
 */

export const TOP_LEVEL = 5;

/** @typedef {import('./arsenal.js').WeaponId} WeaponId */

/** What a level changes, from level 1 on, field by field. @type {Record<WeaponId, Record<string, number[]>>} */
export const LEVELS = {
  emp: { lockTime: [0.9, 0.85, 0.75, 0.7, 0.6], stallTime: [3.5, 3.8, 4.2, 4.6, 5], damage: [30, 38, 46, 55, 65], back: [0, 0, 0.25, 0.25, 0.5] },
  shockwave: { radius: [22, 23.5, 25, 27, 30], pushNear: [14, 15, 16, 17.5, 19], damageNear: [45, 52, 60, 70, 80] },
  mine: { count: [1, 1, 1, 2, 2], maxCount: [4, 4, 5, 6, 6], damage: [35, 42, 50, 55, 65], splashRadius: [6, 6.5, 7, 7.5, 8] },
  turbo: { duration: [2.6, 3, 3.4, 3.8, 4.2] },
  jammer: { duration: [9, 10.5, 12, 14, 16], blind: [0.6, 0.62, 0.65, 0.68, 0.7] },
};

/** The names on the wheel and the skill bar, a color, a picture and one line. @type {Record<WeaponId, { name: string, short: string, color: string, line: string, text: (w: any) => string }>} */
export const WEAPON_INFO = {
  emp: { name: 'EMP', short: 'EMP', color: '#38e1ff', line: 'Locks on and kills the engine of a car ahead', text: (w) => `Lock ${w.lockTime} s, stall ${w.stallTime} s, damage ${w.damage}${w.back ? `, ${w.back} bar back` : ''}` },
  shockwave: { name: 'SHOCKWAVE', short: 'SHOCK', color: '#b48cff', line: 'Throws back everything close to you', text: (w) => `Radius ${w.radius} m, damage ${w.damageNear}` },
  mine: { name: 'STUN MINE', short: 'MINE', color: '#ffb43c', line: 'Dropped behind you, stops who drives over it', text: (w) => `${w.count > 1 ? `${w.count} at once, ` : ''}damage ${w.damage}, blast ${w.splashRadius} m` },
  turbo: { name: 'TURBO', short: 'TURBO', color: '#ff6a3d', line: 'A long burst of speed', text: (w) => `${w.duration} s of push` },
  jammer: { name: 'JAMMER', short: 'JAMMER', color: '#59e08a', line: 'The police see less far and cannot lock on', text: (w) => `${w.duration} s, they see ${Math.round(w.blind * 100)}% less far` },
};

export const WEAPON_IDS = /** @type {WeaponId[]} */ (Object.keys(LEVELS));

/** The fields of one level. @param {WeaponId} id @param {number} level 1 to 5 */
export function levelOf(id, level) {
  const at = Math.min(TOP_LEVEL, Math.max(1, level)) - 1;
  return Object.fromEntries(Object.entries(LEVELS[id]).map(([k, v]) => [k, v[at]]));
}
