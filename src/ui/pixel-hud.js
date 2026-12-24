/**
 * The HUD in square pixels, to go with the pixel picture: one step finer than the world's, or its small print could not be read. The gauges
 * and the minimap are canvases and are drawn that small to begin with; texts and lines are DOM, and an SVG filter takes one softened
 * sample for each square and fills the square with it. Menus and the map screen stay sharp.
 */

import { pixelScale } from '../render/resolution.js';

/** How many device pixels a square of the HUD is wide: half of the world's, two at the least. @param {number} canvasLines */
export const hudCell = (canvasLines) => Math.max(2, Math.round(pixelScale(canvasLines) / 2));

const state = { on: false, cell: 1, dpr: 1, version: 0 };

/** The state for whatever draws itself: `version` changes with the window or the setting, `cell` is 1 with the pixels off. */
export const hudPixels = () => state;

/** A canvas' width in its own pixels when it shows `css` pixels wide. @param {number} css @param {number} sharp its pixels for a CSS pixel with the pixels off */
export const hudBacking = (css, sharp) => Math.max(1, Math.round(state.on ? (css * state.dpr) / state.cell : css * sharp));

/**
 * The filter: a grid of single dots, one for each square, cuts the softened picture down to its samples, and copies of them moved right and down fill the squares.
 * @param {number} cell device pixels @param {number} dpr device pixels a CSS pixel
 */
export function pixelFilter(cell, dpr) {
  const px = (/** @type {number} */ n) => (n / dpr).toFixed(4);
  const mid = cell >> 1;
  const far = cell * 400;
  const area = `x="${px(-far)}" y="${px(-far)}" width="${px(far * 9)}" height="${px(far * 6)}"`;
  let copies = '';
  let nodes = '<feMergeNode in="dots"/>';
  for (let i = 1; i < cell * cell; i++) {
    const [dx, dy] = [(i % cell) - mid, Math.floor(i / cell) - mid];
    if (!dx && !dy) continue;
    copies += `<feOffset in="dots" dx="${px(dx)}" dy="${px(dy)}" result="c${i}"/>`;
    nodes += `<feMergeNode in="c${i}"/>`;
  }
  // The first square's top left corner, which `i` from 1 leaves out.
  copies += `<feOffset in="dots" dx="${px(-mid)}" dy="${px(-mid)}" result="c0"/>`;
  nodes += '<feMergeNode in="c0"/>';
  return `<filter id="hud-px" x="-15%" y="-40%" width="130%" height="180%" primitiveUnits="userSpaceOnUse" color-interpolation-filters="sRGB">
    <feFlood x="${px(mid)}" y="${px(mid)}" width="${px(1)}" height="${px(1)}" flood-color="#000" result="dot"/>
    <feOffset in="dot" dx="0" dy="0" x="0" y="0" width="${px(cell)}" height="${px(cell)}" result="square"/>
    <feTile in="square" ${area} result="grid"/>
    <feGaussianBlur in="SourceGraphic" stdDeviation="${px(cell * 0.3)}" result="soft"/>
    <feComposite in="soft" in2="grid" operator="in" ${area} result="dots"/>
    ${copies}<feMerge>${nodes}</feMerge>
  </filter>`;
}

/** Turns the HUD's pixels on or off, and fits them to the window. @param {boolean} on */
export function applyHudPixels(on) {
  if (typeof document === 'undefined') return;
  const dpr = window.devicePixelRatio || 1;
  const cell = on ? hudCell(window.innerHeight * dpr) : 1;
  Object.assign(state, { on, cell, dpr, version: state.version + 1 });
  document.body.classList.toggle('hud-px', on);
  let holder = document.getElementById('hud-px-defs');
  if (!holder) {
    holder = document.createElement('div');
    holder.id = 'hud-px-defs';
    holder.style.cssText = 'position: absolute; width: 0; height: 0; overflow: hidden;';
    document.body.append(holder);
    window.addEventListener('resize', () => applyHudPixels(state.on));
  }
  holder.innerHTML = on ? `<svg width="0" height="0" aria-hidden="true">${pixelFilter(cell, dpr)}</svg>` : '';
}
