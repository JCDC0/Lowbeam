import '../tools/kuroshio-hook.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { Ground } = await import('../src/world/ground.js');
const { baseHeight } = await import('../src/world/heightfield.js');
const { BORE } = await import('../src/world/roads.js');
const { TrafficNet } = await import('../src/traffic/net.js');
const { placeBoreColliders } = await import('../src/world/scatter.js');
const { Colliders } = await import('../src/world/collision.js');
const { clearLine } = await import('../src/police/sight.js');
const { createVehicleState, placeVehicle, stepVehicle } = await import('../src/vehicles/physics.js');
const { CARS } = await import('../src/vehicles/specs.js');
const { LANDMARKS } = await import('../src/world/kuroshio/design.mjs');
const { auditSeams } = await import('../tools/seamaudit.mjs');

const NEW_ROADS = ['kasumi', 'okuyu', 'sora', 'kaede'];
const TUNNEL_IDS = ['kasumi', 'okuyu'];
const SPEED_150 = 150 / 3.6;
const DT = 1 / 120;

const ground = new Ground();
const net = new TrafficNet(ground.roads);
const byId = (id) => ground.roads.byId.get(id);

/** Measures arc length, steepest 12 m grade, tightest bend radius and sub-90 m turns on a road. */
function measureRoad(road) {
  const p = road.path;
  let maxGrade = 0;
  let maxGradeS = 0;
  for (let s = 0; s < p.length - 12; s += 4) {
    const gr = Math.abs(road.grade(s, s + 12));
    if (gr > maxGrade) {
      maxGrade = gr;
      maxGradeS = s;
    }
  }
  let minR = Infinity;
  let minRS = 0;
  let boreMinR = Infinity;
  let boreMinRS = 0;
  const tightTurns = [];
  let inTight = false;
  let curMinR = Infinity;
  let curS = 0;
  for (let s = 10; s < p.length - 10; s += 2) {
    const a = p.sample(s - 6);
    const b = p.sample(s + 6);
    const dth = Math.abs(Math.atan2(a.tx * b.tz - a.tz * b.tx, a.tx * b.tx + a.tz * b.tz));
    const r = dth > 1e-5 ? 12 / dth : Infinity;
    if (r < minR) {
      minR = r;
      minRS = s;
    }
    if (road.boreAt(s) && r < boreMinR) {
      boreMinR = r;
      boreMinRS = s;
    }
    if (r < 90) {
      if (!inTight) {
        inTight = true;
        curMinR = r;
        curS = s;
      } else if (r < curMinR) {
        curMinR = r;
        curS = s;
      }
    } else if (inTight) {
      tightTurns.push({ s: curS, r: curMinR });
      inTight = false;
    }
  }
  if (inTight) tightTurns.push({ s: curS, r: curMinR });
  return { length: p.length, maxGrade, maxGradeS, minR, minRS, boreMinR, boreMinRS, tightTurns };
}

/** Finds nearest other road and crossing angle at an endpoint arc length. */
function endMeeting(road, sAt) {
  const q = road.path.sample(sAt);
  let best = { road: null, s: 0, d: Infinity, angle: 0, dh: 0 };
  for (const o of ground.roads.roads) {
    // The link or stump across from a T is not the road it meets.
    if (o === road || o.id.startsWith('x-')) continue;
    const h = o.path.nearest(q.x, q.z);
    const d = Math.hypot(h.x - q.x, h.z - q.z);
    if (d < best.d) {
      const t = o.path.sample(h.s);
      const dot = Math.min(1, Math.abs(q.tx * t.tx + q.tz * t.tz));
      best = {
        road: o,
        s: h.s,
        d,
        angle: Math.acos(dot) * (180 / Math.PI),
        dh: Math.abs(road.heightAt(sAt) - o.heightAt(h.s)),
      };
    }
  }
  return best;
}

test('four mountain roads report exact length, grade, bends and junction geometry', () => {
  const errs = [];
  for (const id of NEW_ROADS) {
    const road = byId(id);
    assert.ok(road, `missing road ${id}`);
    const m = measureRoad(road);
    const a = endMeeting(road, 0);
    const b = endMeeting(road, road.path.length);
    const aPt = a.road?.path.sample(a.s);
    const bPt = b.road?.path.sample(b.s);
    const crossSs = [0, road.path.length];
    const crosses = [];
    for (const o of ground.roads.roads) {
      if (o === road) continue;
      let lastS = -999;
      for (let s = 12; s < road.path.length - 12; s += 8) {
        const q = road.path.sample(s);
        const h = o.path.nearest(q.x, q.z);
        if (Math.hypot(h.x - q.x, h.z - q.z) < road.hw + o.hwAt(h.s) && s - lastS > 30) {
          lastS = s;
          if (!road.boreAt(s) && Math.abs(road.heightAt(s) - o.heightAt(h.s)) < 6) crossSs.push(s);
          crosses.push(`${o.id}@s=${s}(dh=${(road.heightAt(s) - o.heightAt(h.s)).toFixed(1)})`);
        }
      }
    }
    console.log(
      `${id}: len=${m.length.toFixed(1)} m, maxGrade=${(m.maxGrade * 100).toFixed(2)}% @s=${m.maxGradeS}, `
      + `minR=${m.minR.toFixed(1)} m @s=${m.minRS}${TUNNEL_IDS.includes(id) ? ` (boreMinR=${m.boreMinR.toFixed(1)} m @s=${m.boreMinRS})` : ''}, `
      + `turns<90m=${m.tightTurns.map((t) => `${t.r.toFixed(0)}m@${t.s}`).join(',') || 'none'}; `
      + `start=${a.road?.id}@${a.s.toFixed(0)}[${aPt?.x.toFixed(1)},${aPt?.z.toFixed(1)}](d=${a.d.toFixed(2)}m,dh=${a.dh.toFixed(2)}m,${a.angle.toFixed(1)}deg) `
      + `end=${b.road?.id}@${b.s.toFixed(0)}[${bPt?.x.toFixed(1)},${bPt?.z.toFixed(1)}](d=${b.d.toFixed(2)}m,dh=${b.dh.toFixed(2)}m,${b.angle.toFixed(1)}deg) `
      + `cross=${crosses.join(',') || 'none'}`,
    );

    if (!a.road || a.d > 1.5) errs.push(`${id} start ${a.d.toFixed(2)} m from ${a.road?.id}`);
    if (!b.road || b.d > 1.5) errs.push(`${id} end ${b.d.toFixed(2)} m from ${b.road?.id}`);
    if (a.angle < 35) errs.push(`${id} start angle ${a.angle.toFixed(1)} deg < 35`);
    if (b.angle < 35) errs.push(`${id} end angle ${b.angle.toFixed(1)} deg < 35`);

    const baseLim = (road.def.maxGrade || 0.1) + 0.015;
    let worstErr = 0;
    let worstErrMsg = '';
    for (let s = 0; s < road.path.length - 12; s += 4) {
      const gr = Math.abs(road.grade(s, s + 12));
      let lim = baseLim;
      if (id === 'kasumi' && s >= road.path.length - 40) lim = 0.055;
      else if (id === 'okuyu') lim = 0.07;
      else if (!TUNNEL_IDS.includes(id)) lim = crossSs.some((c) => Math.abs(s + 6 - c) <= 30) ? 0.11 : 0.10;
      if (gr > lim && gr - lim > worstErr) {
        worstErr = gr - lim;
        const note = id === 'kasumi' && s >= road.path.length - 40 ? ' (allowed up to 5.5% within last 40 m at unkai T)' : '';
        worstErrMsg = `${id} grade ${(gr * 100).toFixed(2)}% > ${(lim * 100).toFixed(2)}% at s=${s}${note}`;
      }
    }
    if (worstErrMsg) errs.push(worstErrMsg);

    if (id === 'okuyu') {
      if (!b.road || b.road.id !== 'oku' || b.s < 1100 || b.s > 1500) errs.push(`okuyu end on ${b.road?.id}@${b.s.toFixed(0)}, expected oku 1100..1500`);
      if (b.angle < 45) errs.push(`okuyu end angle ${b.angle.toFixed(1)} deg < 45`);
      const endH = b.road ? b.road.heightAt(b.s) : road.heightAt(road.path.length);
      let maxOver = -Infinity;
      let maxBank = -Infinity;
      let maxBankS = 0;
      for (let s = road.bores[0].to + 4; s < road.path.length; s += 4) {
        const q = road.path.sample(s);
        const h = road.heightAt(s);
        maxOver = Math.max(maxOver, h - endH);
        const bank = h - baseHeight(q.x, q.z);
        if (bank > maxBank) {
          maxBank = bank;
          maxBankS = s;
        }
      }
      console.log(`okuyu exit bank: max=${maxBank.toFixed(1)} m @s=${maxBankS}, humpOverEnd=${maxOver.toFixed(2)} m`);
      if (maxOver > 1.5) errs.push(`okuyu exit hump ${maxOver.toFixed(2)} m > 1.5 m above oku`);
      if (maxBank > 8) errs.push(`okuyu bank ${maxBank.toFixed(1)} m > 8 m at s=${maxBankS}`);
    }

    if (TUNNEL_IDS.includes(id)) {
      if (m.boreMinR < 550) errs.push(`${id} bore bend ${m.boreMinR.toFixed(1)} m < 550 m`);
      if (m.minR < 150) errs.push(`${id} approach bend ${m.minR.toFixed(1)} m < 150 m`);
    } else {
      if (m.tightTurns.length > 8) errs.push(`${id} has ${m.tightTurns.length} bends under 90 m > 8`);
      if (m.minR < 45) errs.push(`${id} tightest bend ${m.minR.toFixed(1)} m < 45 m`);
      for (let i = 1; i < m.tightTurns.length; i++) {
        const gap = m.tightTurns[i].s - m.tightTurns[i - 1].s;
        if (gap < 120) errs.push(`${id} tight bends at ${m.tightTurns[i - 1].s} and ${m.tightTurns[i].s} only ${gap} m apart < 120 m`);
      }
    }
  }

  const kaede = byId('kaede');
  const shrine = LANDMARKS.find((l) => l.id === 'cedar-shrine');
  const hShrine = kaede.path.nearest(shrine.at[0], shrine.at[1]);
  const dShrine = Math.hypot(hShrine.x - shrine.at[0], hShrine.z - shrine.at[1]);
  const hTorii = kaede.path.nearest(430, -775);
  const dTorii = Math.hypot(hTorii.x - 430, hTorii.z - -775);
  console.log(`kaede clearance: shrine=${dShrine.toFixed(1)} m, torii=${dTorii.toFixed(1)} m`);
  if (dShrine <= 40) errs.push(`kaede passes too close to SUGI SHRINE: ${dShrine.toFixed(1)} m`);
  if (dTorii <= 30 || dTorii >= 220) errs.push(`kaede torii distance ${dTorii.toFixed(1)} m`);

  const seams = auditSeams(ground);
  console.log(`seams (${seams.length}):`, seams.map((f) => `${f.kind}:${f.road}/${f.other}@${f.s0.toFixed(0)}-${f.s1.toFixed(0)}(${f.depth.toFixed(2)}m)`).join('; '));
  assert.deepEqual(errs, [], errs.join('; '));
});

test('every road lot and apron stays clear of the four new roads', () => {
  const hits = [];
  for (const id of NEW_ROADS) {
    const road = byId(id);
    for (const pad of ground.flats) {
      if (pad.road === road) continue;
      for (let s = 0; s <= road.path.length; s += 4) {
        const q = road.path.sample(s);
        const dx = q.x - pad.cx;
        const dz = q.z - pad.cz;
        const u = Math.abs(dx * pad.ux + dz * pad.uz);
        const v = Math.abs(dx * pad.vx + dz * pad.vz);
        if (u < pad.hw + road.hw + 1 && v < pad.hd + road.hw + 1) {
          if (Math.abs(road.heightAt(s) - pad.h) < 12) {
            hits.push(`${id}@s=${s} hits ${pad.id} (u=${u.toFixed(1)}, v=${v.toFixed(1)}, dh=${(road.heightAt(s) - pad.h).toFixed(1)})`);
            break;
          }
        }
      }
    }
  }
  assert.deepEqual(hits, [], hits.join('; '));
});

test('each tunnel has at least 9 m rock cover, 12 m road separation and blocked portal-to-portal sightline', () => {
  /** @type {import('../src/world/scatter.js').Box[]} */
  const boxes = [];
  placeBoreColliders(ground, boxes);
  const col = new Colliders([], boxes);
  const solid = (x, z, y) => col.solidAt(x, z, y) || (ground.hf.at(x, z) > y + 0.5 && !ground.roads.boreAt(x, z, y) && !ground.inHole(x, z));

  const errs = [];
  for (const id of TUNNEL_IDS) {
    const road = byId(id);
    assert.equal(road.bores.length, 1, `${id} should have one bore`);
    const b = road.bores[0];
    let minCover = Infinity;
    let maxCover = -Infinity;
    let minAt = { s: 0, d: 0 };
    let minSep = Infinity;
    let sepInfo = 'none';
    const portalCovers = [];

    const steps = Math.ceil((b.to - b.from) / 4);
    for (let k = 0; k <= steps; k++) {
      const s = b.from + ((b.to - b.from) * k) / steps;
      const q = road.path.sample(s);
      const h = road.heightAt(s);
      const hw = road.hwAt(s);
      const isPortal = k === 0 || k === steps;
      const across = isPortal ? [-hw, -hw * 0.5, 0, hw * 0.5, hw] : [-hw, 0, hw];
      let pMin = Infinity;
      for (const d of across) {
        const px = q.x + q.tz * d;
        const pz = q.z - q.tx * d;
        const cover = baseHeight(px, pz) - h;
        pMin = Math.min(pMin, cover);
        if (cover < minCover) {
          minCover = cover;
          minAt = { s, d };
        }
        if (cover > maxCover) maxCover = cover;
      }
      if (isPortal) {
        portalCovers.push(pMin);
        if (pMin < BORE.cover) errs.push(`${id} portal at s=${s.toFixed(0)} cover ${pMin.toFixed(1)} m < ${BORE.cover} m`);
      }

      for (const other of ground.roads.roads) {
        if (other === road) continue;
        const hit = other.path.nearest(q.x, q.z);
        const horiz = Math.hypot(hit.x - q.x, hit.z - q.z);
        if (horiz <= hw + other.hwAt(hit.s) + 4) {
          const sep = Math.abs(other.heightAt(hit.s) - h);
          if (sep < minSep) {
            minSep = sep;
            sepInfo = `${other.id}@s=${hit.s.toFixed(0)} dh=${sep.toFixed(1)}m h_other=${other.heightAt(hit.s).toFixed(1)} h_bore=${h.toFixed(1)} at bore s=${s.toFixed(0)}`;
          }
        }
      }
    }

    const pStart = road.path.sample(b.from + 4);
    const pEnd = road.path.sample(b.to - 4);
    const canSee = clearLine(
      { x: pStart.x, y: road.heightAt(b.from + 4) + 1.2, z: pStart.z },
      { x: pEnd.x, y: road.heightAt(b.to - 4) + 1.2, z: pEnd.z },
      solid,
      ground.roads,
    );

    console.log(
      `${id} bore [${b.from}..${b.to}] (${(b.to - b.from).toFixed(0)} m): `
      + `minCover=${minCover.toFixed(1)} m @s=${minAt.s.toFixed(0)},d=${minAt.d.toFixed(1)}, maxCover=${maxCover.toFixed(1)} m, `
      + `portals=[${portalCovers.map((c) => c.toFixed(1)).join(', ')}] m, nearestRoad=${sepInfo}, seeThrough=${canSee}`,
    );
    const prof = (s0, s1) => {
      const out = [];
      for (let s = s0; s <= s1; s += 20) {
        const at = Math.max(0, Math.min(road.path.length, s));
        const q = road.path.sample(at);
        const h = road.heightAt(at);
        const hw = road.hwAt(at);
        let lo = Infinity;
        for (const d of [-hw, 0, hw]) lo = Math.min(lo, baseHeight(q.x + q.tz * d, q.z - q.tx * d) - h);
        out.push(`${Math.round(at)}:${lo.toFixed(0)}(h=${h.toFixed(0)})`);
      }
      return out.join(' ');
    };
    console.log(`${id} start cover(min): ${prof(0, 200)}`);
    console.log(`${id} end cover(min): ${prof(Math.max(0, road.path.length - 300), road.path.length)}`);

    if (minCover < BORE.cover) errs.push(`${id} rock cover ${minCover.toFixed(1)} m < ${BORE.cover} m at s=${minAt.s.toFixed(0)} d=${minAt.d.toFixed(1)}`);
    if (minSep < 12) errs.push(`${id} road separation ${minSep.toFixed(1)} m < 12 m (${sepInfo})`);
    if (canSee) errs.push(`${id} portal-to-portal sightline must be blocked`);
  }
  assert.deepEqual(errs, [], errs.join('; '));
});

test('traffic net routes through each of the four roads in both directions', () => {
  const errs = [];
  for (const id of NEW_ROADS) {
    const road = byId(id);
    const fwd = net.lane(id, 1, 0);
    const rev = net.lane(id, -1, 0);
    const fwdLanes = net.byRoad.get(id).filter((l) => l.dir > 0);
    const revLanes = net.byRoad.get(id).filter((l) => l.dir < 0);
    if (!fwd || !rev) {
      errs.push(`missing lanes on ${id}`);
      continue;
    }

    const aMeet = endMeeting(road, 0);
    const bMeet = endMeeting(road, road.path.length);
    const aLanes = net.byRoad.get(aMeet.road.id) || [];
    const bLanes = net.byRoad.get(bMeet.road.id) || [];
    const goalsA = aLanes.filter((l) => l.dir > 0).map((l) => ({ lane: l, s: Math.min(l.length, net.laneS(l, aMeet.s) + 80) }));
    const goalsB = bLanes.filter((l) => l.dir > 0).map((l) => ({ lane: l, s: Math.min(l.length, net.laneS(l, bMeet.s) + 80) }));
    const startsA = aLanes.filter((l) => l.dir > 0).map((l) => ({ lane: l, s: Math.max(0, net.laneS(l, aMeet.s) - 80) }));
    const startsB = bLanes.filter((l) => l.dir > 0).map((l) => ({ lane: l, s: Math.max(0, net.laneS(l, bMeet.s) - 80) }));

    const maxCost = road.path.length + 2000;
    const midFwd = fwdLanes.map((l) => ({ lane: l, s: l.length * 0.5 }));
    const midRev = revLanes.map((l) => ({ lane: l, s: l.length * 0.5 }));
    const inFwd = startsA.find((st) => net.route(st.lane, st.s, midFwd, { maxCost }));
    const outFwd = fwdLanes.find((l) => net.route(l, l.length * 0.5, goalsB, { maxCost }));
    const inRev = startsB.find((st) => net.route(st.lane, st.s, midRev, { maxCost }));
    const outRev = revLanes.find((l) => net.route(l, l.length * 0.5, goalsA, { maxCost }));
    const alongFwd = net.route(fwd, 10, [{ lane: fwd, s: fwd.length - 10 }], { maxCost });
    const alongRev = net.route(rev, 10, [{ lane: rev, s: rev.length - 10 }], { maxCost });

    console.log(
      `${id} traffic: along=(${Boolean(alongFwd)},${Boolean(alongRev)}) `
      + `fwd=${aMeet.road.id}->${id}->${bMeet.road.id}:(${Boolean(inFwd)},${Boolean(outFwd)}) `
      + `rev=${bMeet.road.id}->${id}->${aMeet.road.id}:(${Boolean(inRev)},${Boolean(outRev)}) `
      + `fwdEnds=${fwdLanes.flatMap((l) => l.ends.map((e) => e.lane.id)).join(',')} `
      + `revEnds=${revLanes.flatMap((l) => l.ends.map((e) => e.lane.id)).join(',')}`,
    );

    if (!alongFwd || !alongRev) errs.push(`${id} not routable along both directions`);
    if (!inFwd || !outFwd) errs.push(`${id} missing forward route ${aMeet.road.id} -> ${id} -> ${bMeet.road.id}`);
    if (!inRev || !outRev) errs.push(`${id} missing reverse route ${bMeet.road.id} -> ${id} -> ${aMeet.road.id}`);
  }
  assert.deepEqual(errs, [], errs.join('; '));
});

test('a scripted car drives through each tunnel both ways at 150 km/h without touching a wall', () => {
  /** @type {import('../src/world/scatter.js').Box[]} */
  const boxes = [];
  placeBoreColliders(ground, boxes);
  const col = new Colliders([], boxes);
  const spec = CARS[0];

  const errs = [];
  for (const id of TUNNEL_IDS) {
    const road = byId(id);
    const bore = road.bores[0];
    for (const dir of [1, -1]) {
      const startS = dir > 0 ? Math.max(15, bore.from - 45) : Math.min(road.path.length - 15, bore.to + 45);
      const goalS = dir > 0 ? Math.min(road.path.length - 15, bore.to + 30) : Math.max(15, bore.from - 30);
      const laneOffset = dir > 0 ? -1.8 : 1.8;
      const start = road.path.sample(startS);
      const yaw0 = Math.atan2(start.tx * dir, start.tz * dir);
      const s = createVehicleState(spec);
      placeVehicle(
        s,
        spec,
        start.x + start.tz * laneOffset,
        start.z - start.tx * laneOffset,
        yaw0,
        ground.fn,
        road.heightAt(startS) + 0.5,
      );
      s.vx = start.tx * dir * SPEED_150;
      s.vz = start.tz * dir * SPEED_150;
      s.speed = SPEED_150;
      s.gear = 5;

      let touched = false;
      let maxOffset = 0;
      let minSpeed = Infinity;
      let exited = false;
      let maxHeightErr = 0;
      let worstS = 0;
      for (let k = 0; k < 120 * 60; k++) {
        const near = road.path.nearest(s.x, s.z);
        const lookS = Math.max(0, Math.min(road.path.length, near.s + dir * 22));
        const tgt = road.path.sample(lookS);
        const tx = tgt.x + tgt.tz * laneOffset;
        const tz = tgt.z - tgt.tx * laneOffset;
        const wantYaw = Math.atan2(tx - s.x, tz - s.z);
        const err = Math.atan2(Math.sin(wantYaw - s.yaw), Math.cos(wantYaw - s.yaw));
        const steer = Math.max(-1, Math.min(1, -err * 2.2));
        const throttle = s.speed < SPEED_150 ? 1 : 0;
        const brake = s.speed > SPEED_150 + 2 ? 0.35 : 0;
        stepVehicle(s, spec, { throttle, brake, steer, handbrake: 0, shiftUp: false, shiftDown: false, manual: false }, ground.fn, DT);
        if (col.resolve(s, spec) || col.probe(s.x, s.z, spec.width / 2, s.y + 0.5)) {
          touched = true;
          break;
        }
        const q = road.path.nearest(s.x, s.z);
        maxOffset = Math.max(maxOffset, Math.abs(q.d));
        const hErr = Math.abs(s.y - road.heightAt(q.s));
        if (hErr > maxHeightErr) {
          maxHeightErr = hErr;
          worstS = q.s;
        }
        if (q.s >= bore.from && q.s <= bore.to) minSpeed = Math.min(minSpeed, s.speed);
        if ((dir > 0 && q.s >= goalS) || (dir < 0 && q.s <= goalS)) {
          exited = true;
          if (hErr >= 0.5) errs.push(`${id} dir=${dir} exit height off: ${s.y.toFixed(2)} vs ${road.heightAt(q.s).toFixed(2)}`);
          break;
        }
      }
      console.log(
        `${id} drive dir=${dir > 0 ? '+' : '-'}: exited=${exited}, touched=${touched}, `
        + `minSpeed=${(minSpeed * 3.6).toFixed(1)} km/h, max|d|=${maxOffset.toFixed(2)} m, maxHeightErr=${maxHeightErr.toFixed(2)} m @s=${worstS.toFixed(0)}`,
      );
      if (touched) errs.push(`${id} dir=${dir} touched a wall`);
      if (!exited) errs.push(`${id} dir=${dir} did not finish bore`);
      if (minSpeed * 3.6 < 145) errs.push(`${id} dir=${dir} dropped to ${(minSpeed * 3.6).toFixed(1)} km/h`);
    }
  }
  assert.deepEqual(errs, [], errs.join('; '));
});
