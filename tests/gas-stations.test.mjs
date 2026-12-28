import '../tools/kuroshio-hook.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { Ground } = await import('../src/world/ground.js');
const { STATIONS } = await import('../src/world/layout.js');
const { scatterWorld, stationLayout } = await import('../src/world/scatter.js');
const { searchStations } = await import('../tools/stationsearch.mjs');

const g = new Ground();

test('station brands, service-area layout, and placement discovery', () => {
  const res = searchStations(g, STATIONS);
  console.log(`stationsearch pools: c2Rests=${res.c2RestCount} c1=${res.c1Count} main=${res.mainCount}`);
  console.log(`picked ${res.picked.length} stations, maxNearest=${res.report.maxNearest} m`, JSON.stringify(res.report.worst));
  console.log('byRoadMax:', JSON.stringify(res.report.byRoadMax));
  console.log('maxSpan:', JSON.stringify(res.report.maxSpan));
  const brands = ['kaze', 'daruma', 'kitsune', 'hoshi'];
  res.picked.forEach((p, i) => {
    const b = brands[i % brands.length];
    const sa = p.serviceArea ? ', serviceArea: true' : '';
    console.log(`  { id: 'g${7 + i}', name: '${b.toUpperCase()} ${p.zone} ${i + 1}', brand: '${b}', road: '${p.road}', near: [${p.near[0]}, ${p.near[1]}], side: '${p.side}', w: 54, d: 36${sa} },`);
  });

  // Check serviceArea layout fits inside 54 x 36 and leaves open drive lanes.
  const saLayout = stationLayout({ hw: 27, hd: 18, station: { brand: 'kaze', serviceArea: true } });
  assert.ok(saLayout.foodHall, 'serviceArea has foodHall');
  assert.equal(saLayout.parking?.bays, 6, 'serviceArea has 6 parking bays');
  assert.equal(saLayout.parking?.cars.length, 2, 'serviceArea has 2 parked cars');
  assert.equal(saLayout.vending.length, 4, 'serviceArea has row of 4 vending machines');
  assert.ok(saLayout.mapBoard, 'serviceArea has map board');
  assert.equal(saLayout.benches.length, 2, 'serviceArea has benches');
  assert.equal(saLayout.trees.length, 3, 'serviceArea has 3 trees in tubs');
  assert.ok(saLayout.foodHall.u + saLayout.foodHall.w / 2 <= 26.5);
  assert.ok(saLayout.foodHall.v + saLayout.foodHall.d / 2 <= 17.5);
  assert.ok(saLayout.kiosk.u - saLayout.kiosk.w / 2 >= -26.5);
  assert.ok(saLayout.parking.u + saLayout.parking.w / 2 <= 26.5);

  const w = scatterWorld(g);
  assert.equal(w.stations.length, STATIONS.length);
});
