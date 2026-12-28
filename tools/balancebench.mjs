/**
 * What each weapon and each powerup is worth in a chase: the same pursuit on Kuroshio with nothing, then with one of them alone.
 *
 *   node tools/balancebench.mjs [weapons|powers] [heat] [level or power] [id,id...]
 *
 * It takes about 45 s to lay out the map and then 5 to 8 s a line. `hp` are hit points the police lose a minute by the player's doing, `down` cars taken
 * out, `held` car seconds that police cars lie stalled, spun out or fooled, `near` police cars within 40 m on average, `hull` what the player's car loses.
 */

const { drive: D, putOn, run, input } = await import('../tests/drive-rig.mjs');
const { CARS } = await import('../src/vehicles/specs.js');
const { isUnit } = await import('../src/police/units.js');
const { ITEMS } = await import('../src/race/items.js');
const { LEVELS } = await import('../src/weapons/levels.js');

const [what = 'weapons', heatArg = '3', levelArg = what === 'powers' ? '6' : '3', only = ''] = process.argv.slice(2);
const heat = Number(heatArg);
const level = Number(levelArg);
const SECONDS = 50;
const ROADS = /** @type {[string, number][]} */ ([['c1-f', 2600], ['tani', 1500]]);
const names = (what === 'powers' ? ITEMS.map((i) => i.id) : Object.keys(LEVELS)).filter((id) => !only || only.split(',').includes(id));

let want = 45;
input.drive = () => {
  const s = D.car.state;
  const at = D.roadAhead(s, Math.max(18, s.speed * 0.9));
  let steer = 0;
  if (at) {
    const w = Math.atan2(at.x - s.x, at.z - s.z) - s.yaw;
    steer = Math.max(-1, Math.min(1, -Math.atan2(Math.sin(w), Math.cos(w)) * 2.6));
  }
  return { throttle: s.speed < want ? 1 : 0.15, brake: 0, steer, handbrake: 0, shiftUp: false, shiftDown: false, manual: false, nitrous: what === 'powers' && s.n2o > 0.3 };
};

/** One chase with `id` alone. @param {string} id */
function chase(id) {
  const sum = { hp: 0, down: 0, held: 0, near: 0, hull: 0, shots: 0, speed: 0, seconds: 0 };
  for (const [road, at] of ROADS) {
    D.start(CARS[3], 0);
    putOn(road, at, 42);
    want = road === 'tani' ? 30 : 48;
    const s = D.car.state;
    D.run.reset();
    if (id && what === 'powers') {
      D.run.stacks[id] = level;
      D.run.found[id] = 1;
      D.run.slots[0] = { id: 'emp', level: 1 };
    } else if (id) D.run.slots[0] = { id, level };
    D.run.sync();
    D.saveRun();
    D.arsenal.bars = 2;
    D.police.heat.value = heat + 0.2;
    D.police.begin(new Proxy({}, { get: (t, k) => (t[k] ??= []) }), 'speed', 200);
    const down = D.police.pursuit.disabled;
    const hurt = D.traffic.noteDamage.bind(D.traffic);
    D.traffic.noteDamage = (a, amount, totaled) => {
      if (isUnit(a.kind)) sum.hp += amount;
      hurt(a, amount, totaled);
    };
    let hull = s.hull;
    for (let t = 0; t < SECONDS; t += 0.5) {
      const near = D.traffic.units().filter((a) => a.mode === 'drive' && Math.hypot(a.x - s.x, a.z - s.z) < 60);
      if (D.run.slots[0] && near.length && D.arsenal.bars >= 1) {
        D.queuedFire[0] = true;
        sum.shots++;
      }
      run(0.5, [], 1 / 30);
      sum.near += near.length / 2;
      sum.speed += s.speed / 2;
      sum.held += D.traffic.units().filter((a) => !a.destroyed && ((a.stallTime ?? 0) > 0 || a.oilSpin || a.mode === 'knocked' || (a.ghostUntil ?? 0) > D.traffic.time)).length / 2;
      sum.hull += Math.max(0, hull - s.hull);
      // Every chase is as long as the others: the car is mended, nobody is busted.
      s.hull = hull = 1;
      s.tires = ['ok', 'ok', 'ok', 'ok'];
      s.damage = 0;
      if (D.police.pursuit) D.police.pursuit.bust = 0;
      sum.seconds += 0.5;
    }
    sum.down += (D.police.pursuit?.disabled ?? down) - down;
    delete /** @type {any} */ (D.traffic).noteDamage;
  }
  const m = 60 / sum.seconds;
  return { id: id || 'nothing', hp: Math.round(sum.hp * m), down: +(sum.down * m).toFixed(1), held: Math.round(sum.held * m), near: +(sum.near / sum.seconds).toFixed(1), hull: +(sum.hull * m).toFixed(2), kmh: Math.round((sum.speed / sum.seconds) * 3.6), tries: sum.shots };
}

console.log(`${what} at ${what === 'powers' ? 'power' : 'level'} ${level}, heat ${heat}, a minute of driving`);
for (const id of ['', ...names]) console.log(JSON.stringify(chase(id)));
process.exit(0);
