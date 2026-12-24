/**
 * Target render height choices and the size of the pixel picture's pixels, kept separate from the renderer
 * so tests can cover them without Three.js or a DOM.
 */

/** @typedef {'native' | 1080 | 720} RenderChoice */

export const MIN_LINES = 720;
/** The lines the pixel picture aims at; the real number divides the canvas into whole pixels. */
export const PIXEL_LINES = 360;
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
 * How many canvas pixels a pixel of the pixel picture is wide and high: a whole number, so that all are the same size.
 * @param {number} canvasLines
 * @returns {number}
 */
export function pixelScale(canvasLines) {
  return Math.max(1, Math.round(canvasLines / PIXEL_LINES));
}
