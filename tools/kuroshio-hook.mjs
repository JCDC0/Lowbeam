/**
 * Node module hook that swaps the old island's three map files for Kuroshio Coast.
 * Must be imported before any world module.
 */

import { registerHooks } from 'node:module';

const SWAPS = [
  ['src/world/layout.js', 'src/world/kuroshio/layout.js'],
  ['src/world/coast.js', 'src/world/kuroshio/coast.js'],
  ['src/world/terrain-shape.js', 'src/world/kuroshio/terrain-shape.js'],
];

registerHooks({
  resolve(specifier, context, nextResolve) {
    const res = nextResolve(specifier, context);
    for (const [from, to] of SWAPS) {
      if (res.url.endsWith(`/${from}`)) {
        return { ...res, url: res.url.slice(0, -from.length) + to };
      }
    }
    return res;
  },
});
