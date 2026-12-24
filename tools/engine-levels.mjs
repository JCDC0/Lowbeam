/**
 * Works out `levels` for the engines in `src/audio/engine-dsp.js`: what makes the exhaust, the intake and the block of each one equally loud
 * at full throttle, so that `mix` means the same for all. Run it after a change to an engine's numbers and copy what it prints:
 *
 *   node tools/engine-levels.mjs
 */

import { GasEngine } from '../src/audio/engine-gas.js';
import { VOICES } from '../src/audio/engine-dsp.js';

const TAU = Math.PI * 2;

for (const [id, { gas }] of Object.entries(VOICES)) {
  const sr = 48000;
  const e = new GasEngine(sr, { ...gas, levels: [1, 1, 1] });
  const mean = [0, 0, 0];
  const power = [0, 0, 0];
  for (let i = 0; i < sr * 2; i++) {
    const out = e.step(gas.redline * 0.7, 1, 0, { spark: 1, rough: 0 });
    for (let k = 0; k < 3; k++) {
      mean[k] += (30 / sr) * TAU * (out[k] - mean[k]);
      if (i >= sr) power[k] += (out[k] - mean[k]) ** 2 / sr;
    }
  }
  console.log(`${id}: levels: [${power.map((p) => (1 / Math.sqrt(p)).toPrecision(3)).map(Number).join(', ')}]`);
}
