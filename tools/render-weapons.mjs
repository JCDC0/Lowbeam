// Renders every explosion (src/audio/damage-samples.js), weapon, case and item sound
// (src/audio/weapon-samples.js) to WAVs under tools/shots/audio/.
//
//   node tools/render-weapons.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  AFTER_NAMES,
  BODY_NAMES,
  afterSample,
  blastSample,
  bodySample,
  carBlast1,
  carBlast2,
  carBlast3,
  heavyBlast,
  smallBlast,
  tankBlast,
} from '../src/audio/damage-samples.js';
import {
  WEAPON_SPECS,
  beepCount,
  beepGo,
  breakerSteel,
  breakerWood,
  caseCard,
  caseLeave,
  caseLid,
  caseLock,
  caseRung,
  caseStop,
  caseTake,
  cash,
  chainJump,
  empDischarge,
  empLock,
  empTarget,
  ghostSignal,
  heatDump,
  itemDeflector,
  itemPhoenix,
  itemShield,
  itemTireCrew,
  itemWelder,
  jammer,
  lockLength,
  mineArm,
  mineClunk,
  n2oClose,
  n2oOpen,
  oilTrail,
  radioBurst,
  renderWeapon,
  scrapStorm,
  shockwave,
  stopLength,
  threatTick,
  uiBack,
  uiError,
  uiMove,
  uiSelect,
} from '../src/audio/weapon-samples.js';

const SR = 48000;
const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'shots', 'audio');

/** @param {string} name @param {Float32Array[]} channels */
function writeWav(name, channels) {
  const [count, n] = [channels.length, channels[0].length];
  const data = Buffer.alloc(44 + n * count * 2);
  data.write('RIFF', 0);
  data.writeUInt32LE(36 + n * count * 2, 4);
  data.write('WAVEfmt ', 8);
  data.writeUInt32LE(16, 16);
  data.writeUInt16LE(1, 20);
  data.writeUInt16LE(count, 22);
  data.writeUInt32LE(SR, 24);
  data.writeUInt32LE(SR * count * 2, 28);
  data.writeUInt16LE(count * 2, 32);
  data.writeUInt16LE(16, 34);
  data.write('data', 36);
  data.writeUInt32LE(n * count * 2, 40);
  for (let i = 0; i < n; i++) {
    channels.forEach((c, k) => data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, c[i])) * 32000), 44 + (i * count + k) * 2));
  }
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(path.join(OUT, name), data);
  console.log(`${name.padEnd(28)} ${(n / SR).toFixed(2)} s`);
}

writeWav('blast-car-1.wav', [carBlast1(SR, 11)]);
writeWav('blast-car-2.wav', [carBlast2(SR, 11)]);
writeWav('blast-car-3.wav', [carBlast3(SR, 11)]);
writeWav('blast-tank.wav', [tankBlast(SR, 11)]);
writeWav('blast-small.wav', [smallBlast(SR, 11)]);
writeWav('blast-heavy.wav', [heavyBlast(SR, 11)]);
for (const name of BODY_NAMES) writeWav(`body-${name}.wav`, [bodySample(SR, name, 11)]);
for (const name of AFTER_NAMES) writeWav(`after-${name}.wav`, [afterSample(SR, name, 29)]);
writeWav('blast-car-open.wav', [blastSample(SR, 'car', 41, { town: false })]);
writeWav('blast-car-town.wav', [blastSample(SR, 'car', 41, { town: true })]);
writeWav('blast-mine.wav', [blastSample(SR, 'mine', 53, { town: false })]);
writeWav('blast-tank-mix.wav', [blastSample(SR, 'tank', 59, { town: false })]);
writeWav('blast-heavy-mix.wav', [blastSample(SR, 'heavy', 61, { town: false })]);

/** @type {[string, number, (out: Float32Array[]) => Generator<number>][]} */
const items = [
  ['emp-lock', WEAPON_SPECS.empLock.length, (o) => empLock(o, SR, 101)],
  ['emp-discharge', WEAPON_SPECS.empDischarge.length, (o) => empDischarge(o, SR, 103)],
  ['emp-target', WEAPON_SPECS.empTarget.length, (o) => empTarget(o, SR, 107)],
  ['shockwave', WEAPON_SPECS.shockwave.length, (o) => shockwave(o, SR, 109)],
  ['mine-clunk', WEAPON_SPECS.mineClunk.length, (o) => mineClunk(o, SR, 113)],
  ['mine-arm', WEAPON_SPECS.mineArm.length, (o) => mineArm(o, SR, 127)],
  ['chain-0', WEAPON_SPECS.chainJump.length, (o) => chainJump(o, SR, 131, 0)],
  ['chain-1', WEAPON_SPECS.chainJump.length, (o) => chainJump(o, SR, 148, 1)],
  ['chain-2', WEAPON_SPECS.chainJump.length, (o) => chainJump(o, SR, 165, 2)],
  ['radio-burst', WEAPON_SPECS.radioBurst.length, (o) => radioBurst(o, SR, 149)],
  ['ghost-signal', WEAPON_SPECS.ghostSignal.length, (o) => ghostSignal(o, SR, 151)],
  ['scrap-storm', WEAPON_SPECS.scrapStorm.length, (o) => scrapStorm(o, SR, 157)],
  ['oil-trail', WEAPON_SPECS.oilTrail.length, (o) => oilTrail(o, SR, 163)],
  ['heat-dump', WEAPON_SPECS.heatDump.length, (o) => heatDump(o, SR, 167)],
  ['jammer', WEAPON_SPECS.jammer.length, (o) => jammer(o, SR, 173)],
  ['case-lid', WEAPON_SPECS.caseLid.length, (o) => caseLid(o, SR, 179)],
  ['case-take', WEAPON_SPECS.caseTake.length, (o) => caseTake(o, SR, 211)],
  ['case-leave', WEAPON_SPECS.caseLeave.length, (o) => caseLeave(o, SR, 223)],
  ['ui-move', WEAPON_SPECS.uiMove.length, (o) => uiMove(o, SR, 271)],
  ['ui-select', WEAPON_SPECS.uiSelect.length, (o) => uiSelect(o, SR, 277)],
  ['ui-back', WEAPON_SPECS.uiBack.length, (o) => uiBack(o, SR, 281)],
  ['ui-error', WEAPON_SPECS.uiError.length, (o) => uiError(o, SR, 283)],
  ['cash', WEAPON_SPECS.cash.length, (o) => cash(o, SR, 293)],
  ['beep-count', WEAPON_SPECS.beepCount.length, (o) => beepCount(o, SR, 307)],
  ['beep-go', WEAPON_SPECS.beepGo.length, (o) => beepGo(o, SR, 311)],
  ['threat-tick-hi', WEAPON_SPECS.threatTick.length, (o) => threatTick(o, SR, 313, false)],
  ['threat-tick-lo', WEAPON_SPECS.threatTick.length, (o) => threatTick(o, SR, 317, true)],
  ['breaker-wood', WEAPON_SPECS.breakerWood.length, (o) => breakerWood(o, SR, 331)],
  ['breaker-steel', WEAPON_SPECS.breakerSteel.length, (o) => breakerSteel(o, SR, 337)],
  ['n2o-open', WEAPON_SPECS.n2oOpen.length, (o) => n2oOpen(o, SR, 347)],
  ['n2o-close', WEAPON_SPECS.n2oClose.length, (o) => n2oClose(o, SR, 349)],
  ['item-shield', WEAPON_SPECS.itemShield.length, (o) => itemShield(o, SR, 227)],
  ['item-phoenix', WEAPON_SPECS.itemPhoenix.length, (o) => itemPhoenix(o, SR, 229)],
  ['item-tire-crew', WEAPON_SPECS.itemTireCrew.length, (o) => itemTireCrew(o, SR, 233)],
  ['item-deflector', WEAPON_SPECS.itemDeflector.length, (o) => itemDeflector(o, SR, 239)],
  ['item-welder', WEAPON_SPECS.itemWelder.length, (o) => itemWelder(o, SR, 241)],
];
for (let r = 0; r < 5; r++) {
  items.push([`case-card-${r}`, WEAPON_SPECS.caseCard.length, (o) => caseCard(o, SR, 181 + r * 11, r)]);
  items.push([`case-rung-${r}`, WEAPON_SPECS.caseRung.length, (o) => caseRung(o, SR, 251 + r * 17, r)]);
  items.push([`case-lock-${r}`, lockLength(r), (o) => caseLock(o, SR, 263 + r * 19, r)]);
  items.push([`case-stop-${r}`, stopLength(r), (o) => caseStop(o, SR, 193 + r * 13, r)]);
}
for (const [name, seconds, make] of items) writeWav(`${name}.wav`, renderWeapon(SR, seconds, make));
