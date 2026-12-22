# P1-5 design: how to build Kuroshio Coast

The design is data: `src/world/kuroshio/design.mjs`. `node tools/kuroshio-design-check.mjs` proves it in
4 s and draws `tools/shots/kuroshio-design.svg`; open that first. This page says how each piece becomes an
engine structure. Build what is there. Do not move a point to make a test pass: if something does not
fit, stop and report it, because one moved point moves the roads that end on it.

It was built once against the real engine in a scratch layout (2026-12-23): every road inside its grade,
no road under water, no lip at any ramp over 5 cm, all zones reachable, `Ground` in 3.1 s. The snippets
below are from that build. If your numbers differ much from "Done when", look for a mistake first.

## The idea

Three long ways up the coast, each with its own speed, and nine rungs between them:

- **Coast:** the expressway, and under it the old coast road (HAMA, ISO, MISAKI), which swings out round
  every headland and dives back in to hug the expressway at every cove.
- **Valley:** TANI, from the beach through the rice plain and cedars to the fishing town.
- **Mountain:** KURO, from the downtown crossing over the 322 m summit to the lighthouse.

Rungs from west to east: MINATO, CHUO, YAMA, TANADA, OHASHI, DAM, CHAYA, MORI with UMI, KAZE. The bridge
and the causeway make the island a way through, never a dead end.

## What replaces what

Delete every road, profile and lot in the placeholder `layout.js`, `coast.js` and `terrain-shape.js` and
fill the same exports from `design.mjs`. Keep the files' names, exports and the hook.

| Export | From |
|---|---|
| `COAST`, `ISLANDS` (coast.js) | the same names. `polygonDistance` stays as it is |
| `SEED`, `WORLD_HALF`, `WATER_LEVEL` | `MAP.seed`, `MAP.half`, `MAP.waterLevel` |
| `LAKES`, `LAKE`, `CITY`, `TOWN`, `ZONES`, `LOTS`, `STATIONS` | the same names. `LAKE = LAKES[0]`, `TOWN = CITY` |
| `ROADS` | carriageways, two start stubs, `ROADS`, streets, ramps, shortcuts, in that order |
| `TOLLS` | the entry, plus `x`, `z`, `yaw` from the centre line at `s` (yaw = atan2(tx, tz)); `road: 'c1'` |
| `AREA_JP` | `{ [name]: jp }` over everything in design.mjs that has both |
| `LOT_ROADS`, `LOT_MARGIN` | every id in `ROADS`; 14 |
| `RALLY` | `startS` = s of `start`, `finishEndOffset` = length minus s of `finish`; keep the medals and prizes |
| `cityStyle` | `style` of the first district whose polygon holds the point, else null |
| `ECONOMY`, `PLAZA_ISLAND`, `SEA` | keep the placeholder's |

The pass keeps the id `kuro` and the expressway `c1-f` and `c1-r`, for `drive.js`, `highway.js` and the
others that know them. Pass `jp`, `elev`, `why`, `from` and `to` through or drop them; the engine ignores
them.

## Build order

Run the listed check after each step before going on.

1. **Coast and land.** `coast.js` from `COAST` and `ISLANDS`. Check: a point in the bay [1000, 2000] is sea,
   [1900, 1500] is land, `inland(-2350, 2590)` is over 250.
2. **Terrain.** `terrain-shape.js`: copy `terrainAt` and its `chain` from the check script (they are the
   reference), use `inland` from `../island.js`, then add the road benches below. Skip a shape when the
   point is further than `core + fall`, and skip all shapes at sea.
3. **Main roads and the expressway.** Check with `node tools/mapcheck.mjs --map=kuroshio`: cut and fill
   under 2 m on every main road.
4. **Interchanges and the two ends.** Check: `joins: max lip` under 10 cm.
5. **Shortcuts.** 6. **Lots, stations, toll.** 7. **City streets**, last, since they keep clear of all else.

### Road benches (step 2)

This is what makes roads sit right without 234 m fills. Every road and shortcut carries `elev`, the ground
height along it. Sample each every 10 m into a hash of 50 m cells, then, after the shore:

```js
let sw = 0, sh = 0, best = Infinity;
for (const p of samplesWithin(x, z, 150)) {
  const d2 = (p.x - x) ** 2 + (p.z - z) ** 2;
  const w = 1 / ((d2 + 25) * (d2 + 25));
  sw += w; sh += w * p.h; best = Math.min(best, d2);
}
if (sw) h = lerp(sh / sw, h, smoothstep(28, 28 + 105, Math.sqrt(best)));
```

The weighting matters: taking only the nearest sample leaves cliffs halfway between two hairpin legs.
Include `EXPRESSWAY` once, by its centre line. Benches also run over the sea: under the bridge and the
causeway they hold the bed level, and the `lifts` in the data are measured from it.

### The expressway (steps 3 and 4)

`dualCarriageway(EXPRESSWAY.points, ...)` with the fields given and `closed: false`; the viaduct `lifts` on
both carriageways; lamps as in the placeholder.

**Ends.** No turnarounds. Each carriageway meets the crossing road like a street at a T: resample it at 36 m
with these lengths cut off its ends, where `hw` is the crossing road's half width:

| | start | end |
|---|---|---|
| `c1-f` | 6.4 - 0.2 + 24 (minato) | 4.4 - 0.2 (kuro) |
| `c1-r` | 4.4 - 0.2 + 24 (kuro) | 6.4 - 0.2 (minato) |

An arriving carriageway needs nothing more: the traffic net joins any road end within 12 m of another. A
leaving one does, because the net only enters an expressway from a ramp. So each start gets a straight 24 m
stub, `c1-start-f` and `c1-start-r`: `cls: 'ramp'`, `oneway`, `hw` 5.6, 3 lanes, limit 60, lines `lanes`,
priority 3.0, smooth 20, maxGrade 0.06, three points, from 24 m behind the carriageway's first point to that
point, `link: { from: { id: crossing road, s }, to: { id: carriageway, s: 0 } }`.

**Seven diamonds.** `diamond()` with `hw` 3.7, `carriageHw` 5.6, `reach` 205, `before` 270 and the placeholder's
ramp `base`. The road's own 7.4 m lift is over by 196 m, so the ramps meet it on the ground (the
placeholder's reach of 145 to 160 left ramps up to 4.25 m under it). Then end each ramp at the edge of the
road, not at its centre line:

```js
const exit = d.slip.kind === 'exit';
const tip = exit ? pts.length - 1 : 0, next = exit ? tip - 1 : 1;
const q = roadPath.sample(exit ? d.link.to.s : d.link.from.s);
const side = Math.sign((pts[next][0] - q.x) * q.tz - (pts[next][1] - q.z) * q.tx) || 1;
const cut = road.hw - 0.2;
const crowded = Math.hypot(pts[next][0] - q.x, pts[next][1] - q.z) < cut + 6;
pts[tip] = [q.x + q.tz * side * cut, q.z - q.tx * side * cut];
if (crowded) pts.splice(next, 1);
```

An entry ramp's start moved, so remake its `taper` and `slip` with `slipMeta(pts, carriageway, id, { kind:
'entry', nose: d.slip.nose, carriageHw: 5.6, hw: 3.7 })`. An exit's still hold.

**One drop, `ic-city`.** Same call, same trim. HAMA stays on the ground and the expressway is 10 m up, so each
ramp gets a lift that holds 10 m along the shared stretch and eases down after the gore:

```js
const L = new Path(pts, { step: 2 }).length;
const hold = exit ? d.slip.rampNose + d.slip.gore + 10 : L - d.slip.rampNose + d.slip.gore + 10;
d.lifts = [{ at: exit ? pts[0] : pts[pts.length - 1], height: 10, flat: 2 * hold, half: L - 16 }];
```

That gives 6.3 % at the steepest. It is the one shape the old map never had: look at the rails, the piers and
the deck edge where ramp and viaduct part, from the car and from below, and report what you see.

### Shortcuts (step 5)

Spread each with `cls: 'forest'`, `shortcut: true`, `priority: 2.35`, `smooth: 20`, `maxGrade: 0.14`, `lanes: 2`,
`limit: 70`, `lines: 'none'`. Their ends are already at the edge of the asphalt: no `edgeOf`, no inset.

### City streets (step 7)

`cityStreets({ seed, districts, frame, avoid, blocked, base })`:

- `districts`: `DISTRICTS`, with `inside: (x, z) => inPolygon(d.polygon, x, z) && inland(x, z) > 45`.
- `frame`: minato, chuo, hama, tani, kuro, with `cross(s)` false within `half + 20` of any lift.
- `avoid`: the expressway's centre line at `clear` 34, every ramp and every shortcut at `clear` 16.
- `blocked`: a lot or station grown by 14 m, or within 45 m of the tip of any ramp.
- `base`: asphalt, hw 4, walk 1.5, priority 2.5, smooth 24, `street`, 2 lanes, limit 40, lines none,
  maxGrade 0.098.

It lays 71 streets. `HAMLETS` and `LANDMARKS` are for phase 3: in the greybox put a plain grey box at
each landmark that has a `height` (two bridge towers, cranes, lighthouse, torii rock, dam) and nothing else.

## What each road should feel like

| Road | Feel | The numbers that make it |
|---|---|---|
| KUROSHIO EXPRESSWAY, 9.3 km | 250 km/h without lifting, always leaning a little, sea on the right | radius never under 660 m, grade 4.8 % on the viaduct, under 2 % elsewhere, exits every 0.9 to 1.25 km |
| HAMA, 4.6 km | the chase road: in and out, brake for the headland, flat out through the cove | bends of 90 to 250 m at 100 to 150 km/h (51 m at the quay corner), 60 to 80 m from the expressway in the coves, 250 m at headlands |
| ISO, 2.0 km | HAMA with rock in place of sand, narrower | hw 4.6, first cove has no beach run: nowhere to go but on |
| MISAKI, 4.8 km | harbour front, then open cape, last a loop round the lighthouse | climbs from 4 to 26 m; bend of 90 m by KAZE; jump at s 2639 |
| TANI, 5.9 km | fast and flat, a dike road between paddies, then darker and tighter under cedars | straight for 700 m over the rice plain with a jump, 140 to 180 km/h; 116 m bend at CHUO |
| KURO, 13.1 km | the tight rhythm: 12 hairpins in three stacks of four, sweepers between | radius 14 to 16 m, legs of 280 m at 7 %; stacks at s 1.1, 3.9 and 9.7 km; summit 322 m |
| OHASHI, 3.2 km | climb a hill, see the bridge from the crest, cross it flat out | crest 37 m at s 850, deck 14 m over the sea, 790 m of open water |
| UMI, 3.6 km | skimming the water | deck 4.2 m up for 1.45 km, one long bend, jump in the middle |
| YAMA, 2.1 km | long downhill esses | 172 m down to 13 m at 8 %, bends of 120 to 200 m, jump at s 1369 |
| DAM, 4.2 km | six hairpins into the dark, then flat round the reservoir | 252 m down to 15 m, radius 13 to 16 m |
| MORI, 1.9 km | narrow, trees at the edge | hw 4.2, bends of 37 to 90 m at 7 % |
| TANADA, 1.2 km | terraces stepping to the sea | 26 m down to 9 m, sea ahead all the way down |
| CHAYA, 1.6 km | two crests in tea fields, the second one a jump | crest 40 m, 67 m bend at s 400 |
| KAZE, 1.4 km | short, open, windy | 58 m down to 10 m at 5 % |
| MINATO, CHUO | wide city avenues, four lanes, right angles for hiding | hw 6.4, limit 60 |

The beach runs (`sc-kaigan`, `sc-shirahama`, `sc-tobi`, `sc-iso`, `sc-ama`) are flat sand 4 to 6 m over the
sea (`sc-hana` on the cape is grass at 12 m), straight across a cove while the coast road curves inland. They save little: they are the way past a
block in the stretch where the coast road has no other. `sc-one2`, `sc-chosui`, `sc-kobo`, `sc-taki2` and
`sc-hana` are the same kind. The other sixteen save 200 m or more.

## Things the engine cannot do, and what the design does instead

- **No tunnels:** the pass goes over, DAM and the hairpins do the work.
- **One sheet of water at height 0:** the reservoir is a basin at the valley head with its floor at -4.5 m,
  and the DAM road comes down 237 m of real hillside to reach it.
- **An expressway can be entered only from a ramp:** the two start stubs.
- **Gravel never makes a paved junction:** shortcuts stop at the asphalt's edge and cross nothing.
- **Two road ends at one point make no junction:** every end lies on the side of a road that runs through.
- **`route()` gives up after 6,000 states:** with the streets in, a route from the city to the far end
  returns null. Test reachability on a net built without the streets, or walk the links yourself. Do not
  raise the limit.

## Done when

- `node tools/kuroshio-design-check.mjs` still ends in "the design holds" and `design.mjs` is unchanged.
- `tests/kuroshio.test.mjs` passes with its road lists updated to: c1-f, c1-r, minato, ohashi, tani, umi,
  hama, iso, chuo, misaki, kaze, tanada, chaya, kuro, yama, dam, mori. Expected: 11 hairpins by its own count,
  26 shortcuts, 5 jumps, sea along 62 % of `c1-f`, no dead ends, no bridge segments.
- `mapcheck`: about 142 km in all with the streets, 110 km without; every main road within 1.5 % of its
  `maxGrade`, cut and fill about 2 m at most. Two SAKAMACHI streets may reach 12 %.
- `seamaudit`: 56 faults without the streets, all `overlap`, all at a road's own tip: 32 ramps (up to 3.1 m) and
  20 shortcuts (up to 2.3 m) on the road they meet, the 2 stubs on their carriageways (5.6 m, one road drawn
  on), the 2 arriving carriageways (0.5 m). The audit counts a round cap at a road's end that is never drawn.
  With the streets about 63, the 7 more in GYOKO and FURUMACHI. An overlap along a road's side, or any
  `step`, is a mistake. This replaces the brief's "under 20".
- The world builds in no more than twice the old island's time.
- Drive each road from end to end. Judge the feel column, and say where it is wrong.

## The ocean for phase 3

Not in the greybox. Values to build and then judge by eye.

- **Mesh:** one grid that follows the camera in steps of its own cell: 12 m cells to 480 m, 48 m to 1,400 m,
  one flat ring to 4,000 m. Vertices snap like everything else. No reflections, no transparency.
- **Swell:** three sines added in the vertex shader, height in meters, zero mean.

  | | amplitude | wavelength | speed | heading (yaw) |
  |---|---|---|---|---|
  | long | 0.45 | 90 m | 9 m/s | -0.80 (to the north-west, at the shore) |
  | cross | 0.18 | 37 m | 6 m/s | -0.25 |
  | chop | 0.07 | 14 m | 4 m/s | -1.40 |

  Times 0.25 where the water is under 2 m deep, easing to 1 at 6 m; times 1.8 in a storm. The highest crest
  is 1.3 m, under every deck and beach run.
- **Color by depth**, from the heightfield, in four hard bands dithered into each other over 1 m:

  | Depth | Day | Night |
  |---|---|---|
  | 0 to 1.5 m | `#5fa8a0` | `#17323a` |
  | 1.5 to 4 m | `#2f7f8c` | `#0f2633` |
  | 4 to 9 m | `#1b5a78` | `#0a1b2a` |
  | over 9 m | `#123f62` | `#07121e` |

  Dusk and dawn mix the two by the lamp level. Facets take a flat light from the key light, plus or minus
  12 %, in 4 steps.
- **Foam line:** `#dfeaea` by day, `#6f8790` by night, where depth is under `0.35 + 0.25 * sin(2 pi t / 7)` m,
  broken by a 64 px noise texture tiled every 11 m with a cut at 0.45. A second, thinner line 0.12 m of depth
  wide follows 0.5 m deeper at 40 %. On the beaches the wet band above the water is the sand color times 0.6.
- **Glints:** single pixels, `#cfe0ff` by the moon, `#fff2c8` by the sun, inside 14 degrees of the light's
  mirror line, 40 to 900 m away. On where a hash of the 3 m cell and `floor(t * 6)` is over 0.965, so they
  blink six times a second. None in rain.
- **Town light on the water:** within 60 m of the port, the harbour and the bridge, vertical smears of the
  lamp's color, 1.5 m wide and 18 m long, at 35 %.
- **View distance:** the sea keeps its own fog: starts at 300 m, full at 1,600 m, against 420 m for the land.
  Full fog is the sky's horizon color, so there is no line where they meet. In a storm, 90 and 420 m.
