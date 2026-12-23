import test from 'node:test';
import assert from 'node:assert/strict';
import { CYCLE_RATE, CYCLE_SECONDS, HOURS, NIGHT_GRADE, TIMES, advanceClock, isTime, nextTime, skyLook, sunAltitude, sunDirection, wrapHour } from '../src/render/daylight.js';
import { LEVELS, WEATHERS, weatherLook } from '../src/render/weather.js';

const lum = (c) => (c[0] + c[1] + c[2]) / 3;
const rec709 = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const srgbToLin = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const hexNorm = (h) => {
  const lin = [(h >> 16 & 255) / 255, (h >> 8 & 255) / 255, (h & 255) / 255].map(srgbToLin);
  const l = rec709(lin);
  return lin.map((v) => v / l);
};
const sat = (c) => Math.max(...c) - Math.min(...c);

test('the sun is highest at noon, lowest at midnight and on the horizon at six and eighteen', () => {
  assert.ok(Math.abs(sunAltitude(12) - 1) < 1e-9);
  assert.ok(Math.abs(sunAltitude(0) + 1) < 1e-9);
  assert.ok(Math.abs(sunAltitude(6)) < 1e-9);
  assert.ok(Math.abs(sunAltitude(18)) < 1e-9);
});

test('the sun rises in the east, stands in the south at noon and sets in the west', () => {
  for (let h = 0; h < 24; h += 0.5) {
    const d = sunDirection(h);
    assert.ok(Math.abs(Math.hypot(...d) - 1) < 1e-9, `a unit vector at ${h}`);
  }
  assert.ok(sunDirection(6.5)[0] > 0.8, 'east after sunrise');
  assert.ok(sunDirection(17.5)[0] < -0.8, 'west before sunset');
  const noon = sunDirection(12);
  assert.ok(noon[1] > 0.8 && noon[2] > 0, 'high and to the south at noon (north is -z)');
});

test('noon is bright with the lamps out, midnight is dark with them on and the stars out', () => {
  const noon = skyLook(HOURS.day);
  const night = skyLook(HOURS.night);
  assert.ok(noon.day > 0.95 && night.day < 0.05);
  assert.equal(noon.lamp, 0);
  assert.equal(noon.windows, 0);
  assert.equal(night.lamp, 1);
  assert.equal(night.windows, 1);
  assert.ok(noon.stars < 0.01 && night.stars > 0.9);
  assert.ok(lum(noon.zenith) > 5 * lum(night.zenith));
  assert.ok(lum(noon.fog) > 5 * lum(night.fog));
  assert.ok(noon.keyIntensity > 2 * night.keyIntensity, 'the sun outshines the moon');
  assert.ok(noon.keyDir[1] > 0.5 && night.keyDir[1] > 0.3, 'the key light is always above the horizon at its own hour');
});

test('the lamps come on as the sun goes down and go out as it comes up', () => {
  const at = (h) => skyLook(h).lamp;
  assert.ok(at(16) < 0.05, 'out in the afternoon');
  assert.ok(at(18.2) > 0.6, 'on at dusk');
  assert.ok(at(5.8) > 0.6, 'still on before dawn');
  assert.ok(at(8) < 0.05, 'out by morning');
});

test('dusk and dawn warm the horizon', () => {
  const dusk = skyLook(HOURS.dusk);
  const night = skyLook(HOURS.night);
  const noon = skyLook(HOURS.day);
  assert.ok(dusk.twilight > 0.6 && night.twilight < 0.01 && noon.twilight < 0.01);
  assert.ok(dusk.horizon[0] > dusk.horizon[2], 'redder than blue at the horizon');
  assert.ok(sat(dusk.horizon) > sat(night.horizon));
});

test('the twilight warms the sky toward the sun only, so dawn and dusk differ', () => {
  const dusk = skyLook(HOURS.dusk);
  assert.ok(dusk.horizon[0] - dusk.horizon[2] > dusk.horizonCool[0] - dusk.horizonCool[2] + 0.15, 'warmer toward the sun');
  const noon = skyLook(HOURS.day);
  for (let i = 0; i < 3; i++) assert.ok(Math.abs(noon.horizon[i] - noon.horizonCool[i]) < 0.03, 'no side at noon');
  assert.ok(sunDirection(HOURS.dawn)[0] > 0.8 && sunDirection(HOURS.dusk)[0] < -0.8, 'the sun is east at dawn and west at dusk');
});

test('clouds grey the sky, hide the stars and the moon and dim the sun', () => {
  const clear = skyLook(12.5, 0);
  const over = skyLook(12.5, 1);
  assert.ok(sat(over.zenith) < sat(clear.zenith) * 0.6, 'the blue goes out of the sky');
  assert.ok(over.keyIntensity < clear.keyIntensity * 0.6);
  assert.ok(over.sunAlpha < clear.sunAlpha * 0.2);
  const dryNight = skyLook(HOURS.night, 0);
  const cloudyNight = skyLook(HOURS.night, 1);
  assert.ok(cloudyNight.stars < dryNight.stars * 0.05);
  assert.ok(cloudyNight.moonAlpha < dryNight.moonAlpha * 0.2);
  assert.ok(lum(cloudyNight.zenith) < 0.2, 'a night stays dark under cloud');
  assert.ok(over.lamp > clear.lamp, 'a dark overcast day brings the lamps up a little');
});

test('a look is finite and in range at every hour and cloud cover', () => {
  for (let h = 0; h < 24; h += 0.25) {
    for (const c of [0, 0.3, 0.7, 1]) {
      const look = skyLook(h, c);
      for (const key of ['zenith', 'mid', 'horizon', 'glow', 'below', 'fog', 'hemiSky', 'hemiGround', 'sunColor', 'cloudLit', 'cloudDark']) {
        for (const v of look[key]) assert.ok(Number.isFinite(v) && v >= -1e-9 && v <= 1 + 1e-9, `${key} at ${h}, ${c}: ${v}`);
      }
      for (const key of ['hemi', 'keyIntensity', 'stars', 'sunAlpha', 'moonAlpha', 'sunGlow', 'city', 'lamp', 'windows', 'cloud', 'day', 'twilight']) {
        assert.ok(Number.isFinite(look[key]) && look[key] >= 0, `${key} at ${h}, ${c}`);
      }
      assert.ok(look.lamp <= 1 && look.stars <= 1 && look.windows <= 1);
    }
  }
});

test('the sky changes smoothly through the day', () => {
  let prev = skyLook(0, 0.4);
  for (let h = 0.1; h <= 24; h += 0.1) {
    const look = skyLook(h, 0.4);
    for (const key of ['horizon', 'fog', 'zenith', 'hemiSky']) {
      for (let i = 0; i < 3; i++) assert.ok(Math.abs(look[key][i] - prev[key][i]) < 0.09, `${key} jumps at ${h.toFixed(1)}`);
    }
    assert.ok(Math.abs(look.hemi - prev.hemi) < 0.15, `hemi jumps at ${h.toFixed(1)}`);
    assert.ok(Math.abs(look.lamp - prev.lamp) < 0.15, `the lamps jump at ${h.toFixed(1)}`);
    prev = look;
  }
});

test('the weather brings the cloud: a few wisps when clear, a solid sky in rain', () => {
  const covers = WEATHERS.map((w) => weatherLook(LEVELS[w]).cloud);
  assert.ok(covers[0] > 0.1 && covers[0] < 0.3, 'wisps when clear');
  for (let i = 1; i < covers.length; i++) assert.ok(covers[i] > covers[i - 1], 'more cloud with more rain');
  assert.ok(covers[2] > 0.9, 'a solid sky in rain');
  assert.equal(covers[3], 1);
});

test('the clock wraps, runs a day in 24 minutes and the settings cycle', () => {
  assert.equal(wrapHour(25), 1);
  assert.equal(wrapHour(-1), 23);
  assert.ok(Math.abs(CYCLE_RATE * CYCLE_SECONDS - 24) < 1e-9);
  let h = 12;
  for (let t = 0; t < CYCLE_SECONDS; t += 1) h = advanceClock(h, 1);
  assert.ok(Math.abs(h - 12) < 1e-6, 'a day later it is the same hour');
  assert.equal(advanceClock(23.99, 10) < 1, true, 'past midnight it wraps');
  let t = 'night';
  const seen = [];
  for (let i = 0; i < TIMES.length; i++) {
    seen.push(t);
    t = nextTime(t);
  }
  assert.deepEqual(seen, [...TIMES]);
  assert.equal(t, 'night');
  assert.equal(nextTime('night', -1), 'cycle');
  assert.ok(isTime('dusk') && !isTime('noon') && !isTime(null));
  for (const k of TIMES.filter((x) => x !== 'cycle')) assert.ok(HOURS[k] >= 0 && HOURS[k] < 24);
});

test('the grade matches the design rows at noon, 18:00 and midnight and keeps low and high normalized', () => {
  const close = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} != ${b}`);
  const closeRgb = (a, b, eps = 1e-5) => {
    for (let i = 0; i < 3; i++) close(a[i], b[i], eps);
  };

  const noon = skyLook(12, 0);
  close(noon.keyIntensity, 3.8, 1e-6);
  close(noon.grade.exposure, 1.3);
  close(noon.grade.bloom, 0.35);
  close(noon.grade.sat, 0.76);
  close(noon.grade.contrast, 1.12);
  closeRgb(noon.grade.low, hexNorm(0x8c8270));
  closeRgb(noon.grade.high, hexNorm(0xfff0cc));

  const midnight = skyLook(0, 0);
  close(midnight.grade.exposure, NIGHT_GRADE.exposure);
  close(midnight.grade.bloom, NIGHT_GRADE.bloom);
  close(midnight.grade.sat, NIGHT_GRADE.sat);
  close(midnight.grade.contrast, NIGHT_GRADE.contrast);
  closeRgb(midnight.grade.low, NIGHT_GRADE.low);
  closeRgb(midnight.grade.high, NIGHT_GRADE.high);
  close(midnight.grade.exposure, 1.75);
  close(midnight.grade.bloom, 0.5);
  close(midnight.grade.sat, 0.92);
  close(midnight.grade.contrast, 1.02);
  closeRgb(midnight.grade.low, hexNorm(0x74828c));
  closeRgb(midnight.grade.high, hexNorm(0xffe6c0));

  const dusk = skyLook(18, 0);
  const t = Math.max(0, Math.min(1, (0 - -0.14) / (0.3 - -0.14)));
  const dayW = t * t * (3 - 2 * t);
  const twW = 0.85;
  const expectNum = (n, d, tw) => (n + (d - n) * dayW) * (1 - twW) + tw * twW;
  close(dusk.grade.exposure, expectNum(1.75, 1.3, 1.75));
  close(dusk.grade.bloom, expectNum(0.5, 0.35, 0.5));
  close(dusk.grade.sat, expectNum(0.92, 0.76, 0.9));
  close(dusk.grade.contrast, expectNum(1.02, 1.12, 1.06));
  const mixHex = (nh, dh, th) => {
    const ch = (h) => [(h >> 16 & 255) / 255, (h >> 8 & 255) / 255, (h & 255) / 255];
    const n = ch(nh);
    const d = ch(dh);
    const tw = ch(th);
    const srgb = [0, 1, 2].map((i) => (n[i] + (d[i] - n[i]) * dayW) * (1 - twW) + tw[i] * twW);
    const lin = srgb.map(srgbToLin);
    const l = rec709(lin);
    return lin.map((v) => v / l);
  };
  closeRgb(dusk.grade.low, mixHex(0x74828c, 0x8c8270, 0x7c7278));
  closeRgb(dusk.grade.high, mixHex(0xffe6c0, 0xfff0cc, 0xffdcac));

  const noonOver = skyLook(12, 1);
  close(noonOver.grade.sat, noon.grade.sat - 0.1, 1e-6);
  const nightOver = skyLook(0, 1);
  close(nightOver.grade.sat, midnight.grade.sat - 0.1, 1e-6);
  assert.ok(sat(noonOver.grade.high) < sat(noon.grade.high), 'overcast pulls high toward white');
  assert.ok(sat(nightOver.grade.high) < sat(midnight.grade.high), 'overcast pulls night high toward white');

  for (let h = 0; h < 24; h += 0.25) {
    for (const c of [0, 0.3, 0.7, 1]) {
      const g = skyLook(h, c).grade;
      close(rec709(g.low), 1, 1e-6);
      close(rec709(g.high), 1, 1e-6);
      for (const k of ['exposure', 'bloom', 'sat', 'contrast']) {
        assert.ok(Number.isFinite(g[k]) && g[k] >= 0, `${k} at ${h}, ${c}: ${g[k]}`);
      }
      for (const v of [...g.low, ...g.high]) assert.ok(Number.isFinite(v) && v >= 0);
    }
  }
});
