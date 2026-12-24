/**
 * Benchmark for run bonus rarity rolling and dry-spell pity.
 * Runs 4,000 runs of 22 drafts at luck 0, 1 and 2.5 and checks unboosted shares against odds().
 */

import { performance } from 'node:perf_hooks';
import { RARITIES, Run } from '../src/race/run.js';

const RUNS = 4000;
const DRAFTS = 22;
const LUCKS = [0, 1, 2.5];
const MAX_MS = 20000;
const SHARE_TOL = 0.005;

const t0 = performance.now();
let failed = false;

for (const luck of LUCKS) {
  const noPityCounts = [0, 0, 0, 0, 0];
  let noPityCards = 0;

  const pityCounts = [0, 0, 0, 0, 0];
  let pityCards = 0;
  let blacklineDrafts = 0;
  let blacklineRuns = 0;
  let maxDryWorks = 0;
  let maxDryProto = 0;
  let maxDryBlack = 0;
  let maxOpenWorks = 0;
  let maxOpenProto = 0;
  let maxOpenBlack = 0;
  let skipBlackDrafts = 0;
  let skipBlackRuns = 0;

  const expected = new Run({ luck }, 1).odds(1);

  for (let r = 0; r < RUNS; r++) {
    const baseSeed = r * 1009 + Math.round(luck * 100) * 100003 + 17;
    const run = new Run({ luck }, baseSeed);
    const openRun = new Run({ luck }, baseSeed);
    let sawBlack = false;
    let sawOpenBlack = false;
    let dryW = 0;
    let dryP = 0;
    let dryB = 0;
    let openW = 0;
    let openP = 0;
    let openB = 0;

    for (let d = 0; d < DRAFTS; d++) {
      const fresh = new Run({ luck }, baseSeed + d * 31);
      fresh.earn(0);
      const fo = fresh.open(1);
      for (const c of fo.cards) {
        noPityCounts[c.rarity]++;
        noPityCards++;
      }

      openRun.earn(0);
      const oo = openRun.open(1);
      let openBest = -1;
      for (const c of oo.cards) {
        if (c.rarity > openBest) openBest = c.rarity;
      }
      if (openBest >= 4) {
        skipBlackDrafts++;
        sawOpenBlack = true;
        openB = 0;
      } else {
        openB++;
        if (openB > maxOpenBlack) maxOpenBlack = openB;
      }
      if (openBest >= 3) openP = 0;
      else {
        openP++;
        if (openP > maxOpenProto) maxOpenProto = openP;
      }
      if (openBest >= 2) openW = 0;
      else {
        openW++;
        if (openW > maxOpenWorks) maxOpenWorks = openW;
      }
      openRun.skip();
      openRun.luck = luck;

      run.earn(0);
      const o = run.open(1);
      if (!o) break;
      let best = -1;
      for (const c of o.cards) {
        pityCounts[c.rarity]++;
        pityCards++;
        if (c.rarity > best) best = c.rarity;
      }
      if (best >= 4) {
        blacklineDrafts++;
        sawBlack = true;
        dryB = 0;
      } else {
        dryB++;
        if (dryB > maxDryBlack) maxDryBlack = dryB;
      }
      if (best >= 3) dryP = 0;
      else {
        dryP++;
        if (dryP > maxDryProto) maxDryProto = dryP;
      }
      if (best >= 2) dryW = 0;
      else {
        dryW++;
        if (dryW > maxDryWorks) maxDryWorks = dryW;
      }
      run.pick(d % o.cards.length);
    }
    if (sawBlack) blacklineRuns++;
    if (sawOpenBlack) skipBlackRuns++;
  }

  console.log(`\nluck=${luck}`);
  console.log('  rarity     no-dry     odds()     diff      with-dry');
  for (let i = 0; i < RARITIES.length; i++) {
    const share = noPityCounts[i] / noPityCards;
    const diff = share - expected[i];
    const pityShare = pityCounts[i] / pityCards;
    if (Math.abs(diff) > SHARE_TOL) failed = true;
    const diffText = `${diff >= 0 ? '+' : ''}${(diff * 100).toFixed(2)}%`.padStart(7);
    console.log(
      `  ${RARITIES[i].id.padEnd(10)} ${(share * 100).toFixed(2).padStart(6)}%   ${(expected[i] * 100).toFixed(2).padStart(6)}%   ${diffText}   ${(pityShare * 100).toFixed(2).padStart(6)}%`,
    );
  }
  const perRun = blacklineDrafts / RUNS;
  const pctRuns = (blacklineRuns / RUNS) * 100;
  const skipPerRun = skipBlackDrafts / RUNS;
  const skipPctRuns = (skipBlackRuns / RUNS) * 100;
  console.log(`  blackline drafts / 22-draft run (pick): ${perRun.toFixed(3)} (${pctRuns.toFixed(2)}% of runs see >= 1)`);
  console.log(`  blackline drafts / 22-draft run (skip): ${skipPerRun.toFixed(3)} (${skipPctRuns.toFixed(2)}% of runs see >= 1)`);
  console.log(`  longest dry (pick, incl. maxed): works=${maxDryWorks} proto=${maxDryProto} blackline=${maxDryBlack}`);
  console.log(`  longest dry (skip, full pool):   works=${maxOpenWorks} proto=${maxOpenProto} blackline=${maxOpenBlack}`);
}

const elapsed = performance.now() - t0;
console.log(`\nelapsed: ${elapsed.toFixed(0)} ms`);
if (elapsed > MAX_MS) {
  console.error(`runbench exceeded ${MAX_MS} ms`);
  process.exit(1);
}
if (failed) {
  console.error('no-dry rarity shares drifted more than 0.5 percentage points from odds()');
  process.exit(1);
}
