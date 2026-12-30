/** The pictures of the powerups and weapons: one atlas, `assets/ui/powers.png`, that `tools/blender/power_sprites.py` models and renders. Pure strings. */

/** In the order of the atlas, COLS a row (the same as in the script). Empty entries keep indices aligned with powers.png. */
export const SPRITES = [
  'supercharger', 'nitroTank', 'slicks', 'adrenaline', 'afterburner', 'armorPlate', 'shield', 'drone', 'tireCrew', 'scavenger', 'phoenix', 'ram', '', 'shrapnel', 'amplifier', 'battery', 'overclock', 'mirrorPaint', 'magnet', 'luckyCharm', 'plates',
  'emp', 'shockwave', 'mine', 'turbo', 'sprint', 'jammer', 'oil', 'dump', '', 'radio', 'ghost', 'pulse', 'burner', 'flame',
];
export const COLS = 6;
export const ROWS = Math.ceil(SPRITES.length / COLS);

/** A sprite as wide as its class says; one the atlas has not got is a question mark. @param {string} id @param {string} [cls] */
export function spriteHtml(id, cls = '') {
  const i = id ? SPRITES.indexOf(id) : -1;
  if (i < 0) return `<i class="spr none ${cls}">?</i>`;
  return `<i class="spr ${cls}" style="background-position:${((i % COLS) / (COLS - 1)) * 100}% ${(Math.floor(i / COLS) / (ROWS - 1)) * 100}%"></i>`;
}
