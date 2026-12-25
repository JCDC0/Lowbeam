/** What boxes hold over many runs: `node tools/runbench.mjs` (a few seconds). The share of each rarity against `odds()`, and when a run is armed. */
import { RARITIES } from '../src/race/items.js';
import { Run, SLOTS } from '../src/race/run.js';

const RUNS = 4000;
const pct = (/** @type {number} */ v) => `${(v * 100).toFixed(1)} %`;
for (const luck of [0, 1, 2.5]) {
  const seen = RARITIES.map(() => 0);
  let black = 0;
  for (let seed = 1; seed <= RUNS; seed++) {
    const run = new Run({ luck }, seed * 1009);
    let had = false;
    for (let i = 0; i < 25; i++) {
      run.add('parts');
      const p = run.open(1);
      if (!p) break;
      seen[p.rarity]++;
      had ||= p.rarity === 4;
      run.take();
    }
    if (had) black++;
  }
  const all = seen.reduce((a, b) => a + b, 0);
  console.log(`luck ${luck}: ${RARITIES.map((r, i) => `${r.name} ${pct(seen[i] / all)} (${pct(new Run({ luck }, 1).odds(1)[i])})`).join('  ')}  a BLACKLINE in 25 boxes: ${pct(black / RUNS)}`);
}
const cases = [];
for (let seed = 1; seed <= RUNS; seed++) {
  const run = new Run(null, seed * 7);
  let n = 0;
  while (run.slots.includes(null) && n < 100) {
    run.add('weapon');
    run.open(1);
    run.take();
    n++;
  }
  cases.push(n);
}
cases.sort((a, b) => a - b);
console.log(`${SLOTS} slots full after ${cases[RUNS / 2]} weapon cases (median), ${cases[Math.floor(RUNS * 0.9)]} in nine runs of ten`);
