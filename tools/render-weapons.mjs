// Renders every explosion (src/audio/damage-samples.js), weapon, case and item sound
// (src/audio/weapon-samples.js) to WAVs under tools/shots/audio/.
//
//   node tools/render-weapons.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { carBlast1, carBlast2, carBlast3, heavyBlast, smallBlast, tankBlast } from '../src/audio/damage-samples.js';
import {
  WEAPON_SPECS,
  caseCard,
  caseLeave,
  caseLid,
  caseStop,
  caseTake,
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
  mineArm,
  mineClunk,
  oilTrail,
  radioBurst,
  renderWeapon,
  scrapStorm,
  shockwave,
  stopLength,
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
  ['item-shield', WEAPON_SPECS.itemShield.length, (o) => itemShield(o, SR, 227)],
  ['item-phoenix', WEAPON_SPECS.itemPhoenix.length, (o) => itemPhoenix(o, SR, 229)],
  ['item-tire-crew', WEAPON_SPECS.itemTireCrew.length, (o) => itemTireCrew(o, SR, 233)],
  ['item-deflector', WEAPON_SPECS.itemDeflector.length, (o) => itemDeflector(o, SR, 239)],
  ['item-welder', WEAPON_SPECS.itemWelder.length, (o) => itemWelder(o, SR, 241)],
];
for (let r = 0; r < 5; r++) {
  items.push([`case-card-${r}`, WEAPON_SPECS.caseCard.length, (o) => caseCard(o, SR, 181 + r * 11, r)]);
  items.push([`case-stop-${r}`, stopLength(r), (o) => caseStop(o, SR, 193 + r * 13, r)]);
}
for (const [name, seconds, make] of items) writeWav(`${name}.wav`, renderWeapon(SR, seconds, make));
