/**
 * Target render height choices and PS1 cell scaling rules, kept separate from the renderer
 * so tests can cover them without Three.js or a DOM.
 */

/** @typedef {'native' | 1080 | 720} RenderChoice */

export const MIN_LINES = 720;
export const PSX_LINES = 480;
/** @type {readonly RenderChoice[]} */
export const RENDER_CHOICES = ['native', 1080, 720];
/** @type {RenderChoice} */
export const DEFAULT_CHOICE = 'native';

/**
 * Validates a value read from saved settings. Old numeric heights (240 to 600) and
 * anything outside RENDER_CHOICES fall back to native.
 * @param {unknown} value
 * @returns {RenderChoice}
 */
export function savedChoice(value) {
  for (const c of RENDER_CHOICES) {
    if (c === value) return c;
  }
  return DEFAULT_CHOICE;
}

/**
 * Resolves the render target height in lines for a choice, window height and pixel ratio.
 * Native matches the window in device pixels; numeric choices cap native; never below MIN_LINES.
 * @param {unknown} choice
 * @param {number} windowHeight
 * @param {number} [pixelRatio]
 * @returns {number}
 */
export function renderLines(choice, windowHeight, pixelRatio = 1) {
  const c = savedChoice(choice);
  const ratio = Number.isFinite(pixelRatio) && pixelRatio > 0 ? pixelRatio : 1;
  const height = Number.isFinite(windowHeight) && windowHeight > 0 ? windowHeight : MIN_LINES;
  const native = Math.round(height * ratio);
  const capped = typeof c === 'number' ? Math.min(c, native) : native;
  return Math.max(MIN_LINES, capped);
}

/**
 * Size of one PS1 snap and dither cell in target pixels.
 * @param {number} lines
 * @returns {number}
 */
export function psxCell(lines) {
  return Math.max(1, Math.round(lines / PSX_LINES));
}
