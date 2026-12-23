import '../tools/kuroshio-hook.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { Ground } = await import('../src/world/ground.js');
const { TrafficNet } = await import('../src/traffic/net.js');
const { scatterWorld } = await import('../src/world/scatter.js');
const { Colliders } = await import('../src/world/collision.js');
const { WORLD_HALF } = await import('../src/world/layout.js');
const { Heli, Skyline } = await import('../src/police/heli.js');
const { straightNext } = await import('../src/police/dispatch.js');
const { walkForward } = await import('../src/police/carrier.js');

const ground = new Ground();
const net = new TrafficNet(ground.roads);
const scatter = scatterWorld(ground);
const colliders = new Colliders(scatter.circles, scatter.boxes);
// buildings.js omits y1 on building boxes so solidAt treats footprints as infinitely tall; test
// real building volumes separately while still feeding Drive's exact `solid` into the hunter.
const roofBoxes = [
  ...scatter.buildings.map((b) => ({ x: b.x, z: b.z, hx: b.w / 2, hz: b.d / 2, yaw: b.yaw, y0: b.y, y1: b.y + b.h })),
  ...scatter.boxes.filter((b) => b.y1 !== undefined),
];
const roofColliders = new Colliders([], roofBoxes);
const skyline = new Skyline((x, z) => ground.hf.at(x, z), scatter.buildings, WORLD_HALF);
const deck = { road: null, s: 0, d: 0, h: 0, edge: 0, lift: 0 };
const solid = (x, z, y) => colliders.solidAt(x, z, y) || ground.hf.at(x, z) > y + 0.5;
const inRoof = (x, z, y) => roofColliders.solidAt(x, z, y) || ground.hf.at(x, z) > y + 0.5;
const covered = (x, z, y) => ground.roads.query(x, z, deck, 0, -Infinity, Infinity) && (deck.lift || 0) > 2 && deck.h > y + 2.5;
const road = {
  locate: (x, z, yaw, y, reach) => net.locate(x, z, yaw, y, reach),
  sample: (l, s, out) => net.sample(l, s, out),
  next: (l) => straightNext(l, net),
  siblings: (l) => (net.byRoad.get(l.road.id) || []).filter((sib) => sib.dir === l.dir),
};
const DT = 1 / 30;

test('hunter stays over ground, under no deck and in no roof on c1-f, chuo and yama of Kuroshio', () => {
  for (const [roadId, speed, seconds] of [['c1-f', 45, 45], ['chuo', 25, 40], ['yama', 22, 45]]) {
    let lane = net.lane(roadId, 1, 0);
    assert.ok(lane, `missing lane ${roadId}`);
    let s = Math.min(200, lane.length * 0.1);
    const q = { x: 0, y: 0, z: 0, tx: 0, tz: 1 };
    net.sample(lane, s, q);
    const player = {
      x: q.x, y: q.y, z: q.z,
      vx: q.tx * speed, vz: q.tz * speed,
      yaw: Math.atan2(q.tx, q.tz), speed,
    };
    const w = {
      target: player,
      skyline,
      groundAt: (x, z) => ground.at(x, z).h,
      covered,
      solid,
      heat: 5,
      road,
      mineLanes: new Map(),
    };
    const h = new Heli(
      { x: player.x - q.tx * 25, y: skyline.at(player.x, player.z) + 30, z: player.z - q.tz * 25, yaw: player.yaw },
      { slot: 0, sky: true, role: 'hunter' },
    );
    h.launch();
    h.vx = player.vx;
    h.vz = player.vz;
    h.fuel = 1000;

    let minSpeed = Infinity;
    for (let t = 0; t < seconds; t += DT) {
      const adv = walkForward(lane, s, speed * DT, road.next);
      if (!adv) break;
      lane = adv.lane;
      s = adv.s;
      net.sample(lane, s, q);
      player.x = q.x;
      player.y = q.y;
      player.z = q.z;
      player.vx = q.tx * speed;
      player.vz = q.tz * speed;
      player.yaw = Math.atan2(q.tx, q.tz);

      h.update(DT, w);
      const gy = ground.at(h.x, h.z).h;
      assert.ok(h.y > gy, `${roadId} t=${t.toFixed(2)}: heli ${h.y.toFixed(1)} below ground ${gy.toFixed(1)}`);
      assert.equal(covered(h.x, h.z, h.y), false, `${roadId} t=${t.toFixed(2)}: heli under deck at (${h.x.toFixed(0)}, ${h.y.toFixed(1)}, ${h.z.toFixed(0)})`);
      assert.equal(inRoof(h.x, h.z, h.y), false, `${roadId} t=${t.toFixed(2)}: heli in roof/solid at (${h.x.toFixed(0)}, ${h.y.toFixed(1)}, ${h.z.toFixed(0)})`);
      if (t >= 3) minSpeed = Math.min(minSpeed, Math.hypot(h.vx, h.vz));
    }
    assert.ok(minSpeed >= 16 - 1e-6, `${roadId}: hunter fell to ${minSpeed.toFixed(2)} m/s`);
  }
});
