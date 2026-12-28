/**
 * The screen effects over the drive, each a toggle in Settings (saved in the store): a
 * vignette that closes in with speed (`vignette`), a radial
 * blur at speed (`blur`), the pixel picture (`pixels`, on by default: about 360 lines in
 * square pixels, finer in the distance, blocky textures), scene glow (`glow`, on
 * by default), the fisheye bulge of a hit (`lens`, `render/impact.js`), weapon air warps (`warp`, `render/warp.js`, on by default), the curved HUD (`bow`,
 * on by default), HUD inertia/shake (`sway`, on by default) and the slow shot of a takedown (`takedown`, `render/takedown.js`, on by default), the cameras of a crash and a jump (`crash`, `air`, `render/crash-cam.js`), a trace of motion blur (`motion`) and the shadows of the sun and the moon (`shadows`, `render/shadows.js`, on by default). The vignette, blur, glow and
 * pixels run in `render/stage.js`; the bow is a CSS class switched on the body.
 */

import { store } from '../core/store.js';
import { applyHudPixels } from './pixel-hud.js';

/** @typedef {'vignette' | 'blur' | 'pixels' | 'glow' | 'lens' | 'bow' | 'sway' | 'takedown' | 'crash' | 'air' | 'motion' | 'shadows' | 'warp'} ScreenFx */
export const SCREEN_FX = /** @type {ScreenFx[]} */ (['vignette', 'blur', 'pixels', 'glow', 'lens', 'bow', 'sway', 'motion', 'takedown', 'crash', 'air', 'shadows', 'warp']);
const KEYS = { vignette: 'fxVignette', blur: 'fxBlur', pixels: 'fxPixels', glow: 'fxGlow', lens: 'fxLens', bow: 'fxBow', sway: 'fxSway', takedown: 'fxTakedown', crash: 'fxCrash', air: 'fxAir', motion: 'fxMotion', shadows: 'fxShadows', warp: 'fxWarp' };
const DEFAULTS = { vignette: true, blur: true, pixels: true, glow: true, lens: true, bow: true, sway: true, takedown: true, crash: true, air: true, motion: true, shadows: true, warp: true };

/** Speeds (km/h) where the vignette starts and is full. @type {[number, number]} */
export const VIGNETTE_KMH = [90, 230];
/** Speeds (km/h) where the radial blur starts and is full. @type {[number, number]} */
export const BLUR_KMH = [120, 260];

/** How much of a frame's movement the motion blur smears: a trace (Jc). */
export const MOTION = 0.28;

/** Multiplier applied to the speed blur while nitrous flows. */
export const NITROUS_BLUR = 1.5;

/** Whether an effect is on. @param {ScreenFx} fx */
export function fxOn(fx) {
  return DEFAULTS[fx]
    ? store.get(KEYS[fx], /** @type {boolean} */ (true)) !== false
    : store.get(KEYS[fx], /** @type {boolean} */ (false)) === true;
}

/** Switches an effect and saves it. @param {ScreenFx} fx @param {boolean} [on] */
export function setFx(fx, on = !fxOn(fx)) {
  store.set(KEYS[fx], on);
  applyNet();
}

/** Puts the curved HUD's class on the body and squares the HUD's pixels, to match the settings. */
export function applyNet() {
  if (typeof document !== 'undefined') {
    document.body.classList.toggle('hud-bow', fxOn('bow'));
    applyHudPixels(fxOn('pixels'));
  }
}

/**
 * How strong the vignette and the blur are at a speed, after the toggles. Vignette runs 0 to 1;
 * blur runs 0 to 1 and is 1.5 times as strong while nitrous is on.
 * @param {number} kmh
 * @param {{ vignette?: boolean, blur?: boolean }} [on]
 * @param {boolean} [nitrous]
 */
export function speedFx(kmh, on = { vignette: fxOn('vignette'), blur: fxOn('blur') }, nitrous = false) {
  const ramp = (/** @type {[number, number]} */ [a, b]) => Math.max(0, Math.min(1, (kmh - a) / (b - a)));
  const smooth = (t) => t * t * (3 - 2 * t);
  const vignette = on.vignette ? smooth(ramp(VIGNETTE_KMH)) : 0;
  const blur = on.blur ? smooth(ramp(BLUR_KMH)) * (nitrous ? NITROUS_BLUR : 1) : 0;
  return { vignette, blur };
}
