# P34-4: Rivers, waterfalls and landforms (0.76.0)

Jc, 2026-12-27: "we dont have any rivers, waterfalls, or any landforms other than that one lake that is still not accessible ... add waterforms towards the briefs to pair with the new regions".

**What there is on 0.74.0.** One river, OKU RIVER in OKUYAMA, with a pond at its head (`RIVERS` in `design.mjs`: points of [x, z, water level, half the bed's width]; `terrain-shape.js` cuts the bed after the road benches, `ribbon` in `okuyama.js` makes the water, `build-okuyama.js` draws it). No waterfall, although WATERFALL CUT and a WATERFALL TIMBER SHED are on the map. KUROSHIO DAM is a round hole at sea level, x -780, z -1330, r 185, with a track round it that never comes to the water.

**The idea.** Water is a road of its own kind: it shows where one is, it cuts the land into parts, and it can be driven, a little. Every form of water has something to do at it, or a view on it from a road one takes at speed. Nothing is only a texture.

## Part A: What water can do (first, one builder)

1. **Out of OKUYAMA.** `ribbon`, its foam, its `covers` and its drawing go into `src/world/waters.js` (pure) and `build-waters.js`, for the whole map; OKU RIVER comes out as it was (a test compares its points).
2. **Lakes with a level of their own.** An entry with `level` and a polygon or a radius: a sheet at that height, its shore a slope of at most 12 % where the design says `beach`.
3. **Falls.** `FALLS`: `{ id, name, jp, at, yaw, top, foot, width }`. A sheet of water in 3 to 7 strands that starts at the lip and leaves the rock, streaks that run down it, a white foot with spray, a pool, mist of the puffs the game has. A rock wall of its own, stepped and undercut, never a flat board. Its noise through `heardAt`, whole within 30 m, audible to 250.
4. **Fords and depth.** Water up to 0.5 m deep over a bed is driven through: surface `ford` (grip 0.55, drag, 25 m/s at most), spray to both sides, wet brakes for 3 s after, tires hiss. Deeper than 0.9 m a car is in the water as in the sea now. Police and traffic keep the same rule: civilians never enter, units take a ford where a road or a track goes through it.
5. **Roads over it.** Where a road crosses a river it stays as it is and the bed goes under: a bridge under 14 m is a slab with a railing, a longer one what `build-bridges.js` makes. A river never cuts a road, a lot or a house: the test walks every one of its points.

## Part B: The rivers, by the slope of the land (measured: water let run from each place)

**Also:** a gravel track with `ford: true` from OKU through the ford at (-2750, -2582); without one the fence keeps everybody 70 m from it.

| River | From | Course | To the sea |
|---|---|---|---|
| **TAKI RIVER** 滝川 | the spring under SHIRAMINE, x -2437 z -471, 224 m, where WATERFALL CUT is | x -2572 z 304 (157 m), x -2571 z 818 (110), x -2675 z 1098 (55), x -2799 z 1353 (33), x -3079 z 1633 (15), north of SAKAMACHI | x -3730 z 1779, beside NISHIURA PORT |
| **INAHO RIVER** 稲穂川 | the saddle, x -2300 z -275, 198 m | x -1634 z 128 (111), x -1451 z 284 (75), x -1983 z 418 (29), x -2128 z 548 (17), round the rice plain, x -1887 z 1204 (12), x -1339 z 1095 (10), x -1446 z 1424 (9) | between the city and SHIRAHAMA BEACH |
| **SUGI RIVER** 杉川 | the pass, x 900 z -2375, 85 m | x 1009 z -2212 (32), x 1126 z -2054 (11), through CEDAR FOREST | GYOKO, beside the harbor |

- **TAKI FALLS**: 38 m in two steps where TAKI RIVER leaves the high ground, seen from the pass road. **WATERFALL CUT goes behind the lower one**: a ledge 5 m wide, wet, roaring; nobody outside sees in, so it hides like a bay.
- **INAHO RIVER** is wide and slow, 10 to 16 m, with a levee on each side and a gravel track on the levee: a second way through the plain. Two fords, one low bridge without a railing (chinkabashi, as on the Shimanto), the paddies' ditches run into it.
- **SUGI RIVER** runs in a gorge, 6 m wide, boulders, a red suspension footbridge one passes under.
- **KUROSHIO DAM** becomes a lake one gets to: its own level, a gravel beach with a boat ramp on the east shore off LAKESIDE TRACK, a drowned village of which a torii and a roof stand out, the wall with water over its spillway into INAHO's valley if the heights allow it.

## Part C: Other landforms

- **Sea stacks and an arch** off LIGHTHOUSE CAPE, five needles of 12 to 28 m, the arch wide enough for the ferry's lights behind it.
- **A sea cave** at the foot of the cliffs on the west coast road, 60 m, open to both sides: a hiding spot at the tide's edge.
- **A gorge** on SORA DOWNHILL: rock on both sides for 200 m, 14 m apart, one rock across the top.
- **Terraced hot pools** at OKUYU, steaming, blue and white.
- **A landslide** on a pass: a field of boulders beside the road and a way over it with a jump.

## Part D: Water for the new towns and regions

| Place | Its water |
|---|---|
| RYUMON (P34-3) | a canal of 6 m by the south gate, a stone moon bridge for people, lanterns floating |
| HANBIT | a stream in a sunken street with stepping stones, lit blue from below, two ramps down: one drives in it, 0.2 m deep |
| HANAMACHI | a canal with willows and red bridges that divides the town, a water wheel at the brewery |
| JIUWAN (P34-2, D) | a stream that comes down through the terraces in small falls beside the steep street |
| UMINCHU (P34-2, E) | a lagoon of pale water behind a reef, a sand bar one can drive out on to a small island |
| GATE TWO | none; a dry concrete flood channel behind the strip, 12 m wide, slanted sides: a race runs in it |

## For every part

`npm test`, `npm run check`, propaudit, seamaudit, clipbench, the walk of the fence test (a river must not open a way out of the drivable area). Water costs at most 0.6 ms a frame where it fills the picture. World build at most 1.0 s longer. No house, tree or lamp in the water; reeds, stones and boats at its edge. Contact sheets at dusk, at night and in rain; bake the map photo; rivers, lakes and falls stand on both maps with their names.

**Order.** Part A now, by a Helium lane. Part B after it, a river at a time, TAKI FALLS first. D goes with each town as it is built. C fills in between.
