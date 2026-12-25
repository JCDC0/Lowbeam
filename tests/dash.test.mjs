import assert from 'node:assert/strict';
import test from 'node:test';
import { CARS } from '../src/vehicles/specs.js';
import { DASH, DASHES, dashUv, drawBack, drawLive } from '../src/vehicles/dash.js';
import { createGauges } from '../src/vehicles/gauges.js';

/** A canvas that only checks what it is told and notes where lines end. */
function paper() {
  const lines = [];
  const g = new Proxy({ lines, texts: [] }, {
    get(o, k) {
      if (k in o) return o[k];
      return (...a) => {
        for (const v of a) if (typeof v === 'number') assert.ok(Number.isFinite(v), `${String(k)} got ${v}`);
        if (k === 'lineTo') lines.push(a);
        if (k === 'fillText') o.texts.push([a[0], a[1], a[2]]);
      };
    },
    set(o, k, v) {
      o[k] = v;
      return true;
    },
  });
  return /** @type {any} */ (g);
}

test('every car has instruments of its own that stay on their canvas', () => {
  const seen = new Set();
  for (const spec of CARS) {
    const st = DASHES[spec.id];
    assert.ok(st, `${spec.id} has none`);
    seen.add(JSON.stringify(st));
    for (const d of st.dials ?? []) {
      const x = d.x * DASH.w;
      assert.ok(x - d.r >= 0 && x + d.r <= DASH.w && d.y - d.r >= 0 && d.y + d.r <= DASH.face, `${spec.id}: the ${d.show} dial is cut off`);
    }
    assert.ok((st.pods ?? []).length * DASH.pod <= DASH.w);
    assert.ok(!(st.pods ?? []).includes('boost') || spec.engine.turbo, `${spec.id} has no turbo to show`);
    assert.ok(!(st.dials ?? []).some((d) => d.show === 'boost') || spec.engine.turbo, `${spec.id} has no turbo to show`);
    drawBack(paper(), st, spec);
  }
  assert.equal(seen.size, CARS.length, 'no two cars look alike');
});

test('the needles and digits follow the readings, whatever these are', () => {
  for (const spec of CARS) {
    const st = DASHES[spec.id];
    const at = (over) => {
      const g = paper();
      drawLive(g, st, spec, { ...createGauges(spec), ...over });
      return JSON.stringify([g.lines, g.texts]);
    };
    if (st.kind !== 'tubes') assert.notEqual(at({ rpm: 1000, kmh: 10 }), at({ rpm: 6000, kmh: 200 }), spec.id);
    at({ rpm: 99999, kmh: 999, temp: 400, boost: 9, fuel: -1, gear: 'R', limiter: true });
    at({ rpm: 0, kmh: 0, temp: -40, boost: -9, fuel: 1e4, gear: 'N' });
  }
});

test('every cabin shows what the speedometer on the screen does, which is hidden there', () => {
  for (const spec of CARS) {
    const st = DASHES[spec.id];
    const said = [];
    const g = new Proxy({}, { get: (o, k) => (k in o ? o[k] : k === 'fillText' ? (t) => said.push(t) : () => {}), set: (o, k, v) => ((o[k] = v), true) });
    drawBack(/** @type {any} */ (g), st, spec);
    drawLive(/** @type {any} */ (g), st, spec, createGauges(spec));
    for (const need of ['km/h', 'FUEL', 'TEMP', 'N2O', ...(spec.engine.turbo ? [/BAR|BOOST/] : [])]) assert.ok(said.some((t) => `${t}`.match(need)), `${spec.id} shows no ${need}`);
  }
});

test('the face and the small gauges have their own places in the texture', () => {
  const [l, b, r, t] = dashUv();
  assert.deepEqual([l, r, t], [0, 1, 1]);
  for (let i = 0; i < 3; i++) {
    const [pl, pb, pr, pt] = dashUv(i);
    assert.ok(pl >= 0 && pr <= 1 && pb >= 0 && pt <= b, `gauge ${i} lies in the face`);
  }
});

test('a scale goes as far as its car, the odometer counts, and the screen shows what is going on', () => {
  const texts = (spec, over) => {
    const said = [];
    const g = new Proxy({}, { get: (o, k) => (k in o ? o[k] : k === 'fillText' ? (t) => said.push(t) : () => {}), set: (o, k, v) => ((o[k] = v), true) });
    drawBack(/** @type {any} */ (g), DASHES[spec.id], spec);
    drawLive(/** @type {any} */ (g), DASHES[spec.id], spec, { ...createGauges(spec), ...over });
    return said;
  };
  const top = { hayate: 203, rampart: 245, vespera: 293, hachi: 216, senko: 267, suzaku: 289 };
  for (const [id, kmh] of Object.entries(top)) assert.ok(DASHES[id].top > kmh && DASHES[id].top < kmh + 60, `${id}: a scale to ${DASHES[id].top} for ${kmh} km/h`);
  const hayate = CARS.find((c) => c.id === 'hayate');
  assert.ok(texts(hayate, { km: 100.4 }).join('').includes('0843134'), 'its own 84,213 km and the player\'s 100.4');
  const tsurugi = CARS.find((c) => c.id === 'tsurugi');
  for (const [mode, word] of [['drive', 'DRIVE'], ['race', 'RACE'], ['pursuit', 'PURSUIT']]) assert.ok(texts(tsurugi, { mode }).includes(word));
});
