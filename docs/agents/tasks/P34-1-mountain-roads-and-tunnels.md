# P34-1: The mountain has more than one way (0.71.0)

Jc, 2026-12-27: the mountain should have more roads than the zigzags: tunnels that cut through it, more roads up and down, and dirt ways that cut through the present road.
Written so that **Helium XHigh lanes can build all of it**. Every number is the design; where the map says no, move a point by up to 60 m and say so. Coordinates are Kuroshio's, `[x, z]`, heights in meters, measured on 0.69.0.

Order: Part A (rules of a bore), then B (its look) and C (roads) at the same time, then D. **B and C do not start before A is merged.** One lane a part, nobody touches a file of another part.

## Part A: A road inside the mountain (Helium lane 1, pure code and tests)

The ground is one height a point (`Heightfield`, cells of 8 m), and roads over it are decks found by the asker's height `y` (`RoadNetwork.query`). A bore is the same thing turned round: a road **under** the ground, found only by who is below its roof.

1. **Data.** A road may have `bores: [{ from, to }]` (arc lengths, portal to portal). `Road.boreAt(s)` is true between them. `BORE = { roof: 5.8, wall: 0.9, cover: 9 }`. Walls stand at `hw + BORE.wall`.
2. **Query.** In `query`, a hit in a bore is skipped if `y` is not given or `y > heightAt(s) + BORE.roof`. Whoever is below the roof gets the bore and never the terrain. Beyond `hw + BORE.wall` sideways nobody gets it.
   In `influence` (what shapes the ground) a bore stretch does not count: the mountain stays whole over it. Up to the portal the road is cut into the slope as every road is.
3. **Portals.** `Ground.portals`: for each end `{ x, z, h, yaw, hw, road, s }`, `yaw` pointing out of the mountain. `Ground.holes`: the height cells that touch the rectangle from 8 m before to 12 m behind the portal, `hw + 2` to each side. `build-terrain.js` leaves these triangles out (B covers them); trees, houses, poles and fences keep 22 m away from a portal's middle.
   Test: at the portal the natural ground is `cover` (9 m) or more over the road all across; in the bore at least 9 m everywhere.
4. **Solid.** Both walls are boxes in the colliders from portal to portal, in steps of 12 m that follow the curve, `y0` the road's height minus 1, `y1` the roof. The headwalls are boxes to both sides of the opening, never across it.
5. **Who asks.** Go through every caller of `ground.at`, `hf.at`, `liftAt` and `ELEVATED` (`src/drive.js` 16, `build-roads.js`, `scatter.js`, `highway.js`, `rain-cover.js`, `map.js`, `net.js`) and give each the right answer:
   the car, its wheels, skids, oil, coins, boxes, debris, wrecks, traffic, police, racers and the reset pass their height and stay in the bore; a tow and a drop from the air never land in one; `coverAt` says roof (no rain, dry road).
6. **Sight.** `clearLine` and the terrain ray: two that are in the same bore see each other if the straight line between them stays between its walls; one in and one out see each other only through a portal. A helicopter sees nobody in a bore; the pursuit's hiding gets 2.5 there, as under a deck, only while no unit is in the same bore.
7. **Traffic.** `net.js`: a bore is a lane like any other, `lanesAt` and `locate` use `y`. No U-turn, no parked car, no stakeout, no street light, no job, no box place, no race start or finish in a bore. A roadblock may stand 40 m before a portal.
8. **Kept world.** A new class or a function inside `Ground` needs its line in `packMap` (`world-cache.js`).

Tests in a new `tests/bores.test.mjs` on a small made up network, not on the map: found from inside, not from above, not without `y`; the ground over it is untouched; both walls hold a car at 200 km/h; sight in, through and past; a car driven through by `stepVehicle` comes out on the other side at the right height.

## Part B: What a tunnel looks like (Helium lane 2, after A)

New `src/world/build-bores.js`, a look made of these parts, all materials from `psx.js`:

1. **Lining.** Cross section of an arch in 9 pieces: walls 2.2 m upright, then round to the roof at 5.8 m. Below 2.2 m white glazed tiles gone yellow (`blocky`, 0.4 m tiles, soot above 1.6 m), a red line at 1.1 m, above it bare sooty concrete with a seam every 12 m. A raised curb 0.5 m wide and 0.25 high each side. Asphalt as outside, always dry, darker down the middle of each lane.
2. **Light.** Sodium lamps (`0xffa040`) in two rows at 4.9 m, one every 18 m, the first 40 m from each portal every 9 m. Each is a pool of range 13 and a small glow; at most every second one a real pool where the grid's 16 a cell would be full. Every 90 m on the left a green sign with a running man, lit; every 180 m on alternating sides an emergency phone in a niche with a red lamp; two jet fans in a pair under the roof every 150 m.
3. **Portal.** A headwall of concrete 2 x (`hw` + 14) wide, up to 2 m over the ground behind it, chamfered on top, with wing walls that run down with the slope, stained below the edge, moss. An arch ring 0.6 m thick stands out 0.4 m round the opening. Over it the name in kanji and romaji on a plate (`KASUMI TUNNEL 霞トンネル`), its length, two lamps. Before it a yellow and black height bar and a sign with the length. Forest up to its edge.
4. **Dark inside.** While the camera is in a bore the key light, the sky's light and the fog go down to 8 % over the first 40 m and come back over the last 40 (one factor in `World.stepSky`, by the distance to the nearer portal). The eye gets used to it: the picture's exposure rises to 1.35 over 1.2 s and falls back over 0.6 s, so that the way out is blinding for a moment.
5. **Drawn only when seen.** The bore's meshes are drawn when the camera is in it or within 350 m of a portal, and never left out by `Horizon`. Deeper than 80 m in, everything outside but the sky is not drawn: this makes a tunnel cheaper than the road over the pass. Check that no hole shows sky or sea at a portal from any camera.
6. **Heard.** `EnvMap` gets a kind `bore`: the deepest room there is (more than under a deck, tail 1.8 s), engine and sirens 3 dB louder and duller, the rain gone, each passing lamp a soft tick from 100 km/h on.
7. **Maps.** On both maps a bore is a dashed line. On the live map the player's mark stays over the mountain.

## Part C: The roads (Helium lane 3, after A)

In `kuroshio/design.mjs`, measured on the map; the values are the straight line between two points on existing roads:

| Road | From | To | Length, grade | Bore | Rock over it |
|---|---|---|---|---|---|
| **KASUMI TUNNEL** 霞トンネル (`kasumi`) | `kuro` at 3,870, `[-2576, -563]`, h 218, the outside of a hairpin | `unkai` at 2,760, `[-3441, -845]`, h 232 | 910 m, 1.5 % | 76 to 776 m | up to 147 m, crosses nothing |
| **OKUYU TUNNEL** 奥湯トンネル (`okuyu`) | `dam` at 1,680, `[-1021, -1825]`, h 103, the outside of a hairpin | `oku` at 1,380, `[-2401, -2692]`, h 182, before the gas station (move along `oku` so that it does not meet it) | 1,629 m, 4.8 % | 64 to 1,548 m | up to 201 m; the pass lies 179 m over it |
| **SORA DOWNHILL** 空下り (`sora`) | `kuro` at 5,640, `[-2333, -1377]`, h 287 | `yama` at 800, `[-1629, 127]`, h 110 | about 4.4 km, 8.5 % at most | none | |
| **KAEDE LINE** 楓ライン (`kaede`) | `kuro` at 8,580, `[110, -2357]`, h 186 | `dam` at 3,400, h 14 | about 4.4 km, 8.5 % at most | none | |

All four: `cls: 'mountain'`, `hw: 6.4`, `lanes: 4`, `limit` 80 in the tunnels and 70 on the others, `smooth` 30, `fence: 'rail'`. The tunnels run straight but for a bend of 600 m radius at a third and two thirds, 25 m to the side, so that one does not see through. Each end is a T with the present road; at KASUMI's west end the angle is 50 degrees.

SORA and KAEDE are fast sweepers and not a second zigzag: no bend under 90 m of radius, except two on each of 45 m. Least cost lines over the land, every second point 64 to 100 m apart, to be smoothed by the lane:
- SORA: `[-2333,-1377] [-2269,-1217] [-2365,-1025] [-2461,-865] [-2621,-737] [-2685,-545] [-2781,-385] [-2909,-321] [-3069,-449] [-3261,-577] [-3389,-481] [-3293,-321] [-3101,-193] [-2909,-193] [-2717,-257] [-2557,-193] [-2557,-33] [-2557,159] [-2461,319] [-2269,383] [-2141,319] [-1981,255] [-1821,191] [-1629,127]`.
  It comes near `kuro`'s hairpins between `[-2365,-1025]` and `[-2621,-737]` and near KASUMI's mouth: keep 60 m from the first and cross the second over the bore, or start at `kuro` 5,280 `[-2515, -1072]`, h 272. The long arm west to `[-3389,-481]` may be cut off if the grade stays under 10 %.
- KAEDE: `[110,-2357] [238,-2485] [398,-2485] [366,-2293] [302,-2165] [206,-2069] [78,-1973] [206,-1877] [366,-1941] [526,-2069] [654,-1973] [558,-1781] [462,-1685] [302,-1525] [302,-1333] [462,-1173] [590,-1109] [686,-1013] [558,-917] [366,-853] [174,-917] [-18,-981] [-210,-1045] [-402,-981] [-530,-917]`. It crosses `mori` once at its bends and passes SUGI SHRINE `[250, -1010]`: go round it, with a view of the torii.

What they are for: the tunnels are the fast way (OKUYU saves the summit and both zigzags, about 6 km), blind to helicopters and easy to block; SORA and KAEDE are the way down at 200 km/h; the old pass stays the drifter's road and the time attack's.

## Part D: Dirt that cuts through the zigzags (Helium lane 1, after C)

New `SHORTCUTS` with `chute: true`: `hw: 3.2`, gravel, `maxGrade` 0.24 instead of 0.14, straight down the fall line between two legs, crossing the legs between them at their own height, with a flat of 12 m at each. A jump of 1.5 m where the slope lets go. `why` as the others have. A test drives every chute down with all eight cars, and up with the Hayate and the Hachi.

| Id | From | To | Saves |
|---|---|---|---|
| `sc-kiri3` | `kuro` 1,200 `[-2640, 970]` h 70 | 2,250 `[-2588, 659]` h 132, 315 m, 20 % | 735 m |
| `sc-kasumi` | `kuro` 4,050 `[-2405, -603]` h 225 | 5,040 `[-2372, -914]` h 263, 313 m, 12 % | 677 m |
| `sc-yuki1` | `shiramine` 120 `[-2958, -1838]` h 316 | 1,410 `[-3020, -2148]` h 236, 315 m, 25 % | 975 m |
| `sc-yuki2` | `shiramine` 1,440 `[-3049, -2150]` h 234 | 2,730 `[-2993, -2453]` h 155, 309 m, 26 %: take 24 % by a slant | 981 m |
| `sc-kaze2` | `kuro` 9,600 `[959, -2809]` h 123 | 10,440 `[1228, -2745]` h 90, 277 m, 12 % | 563 m |
| `sc-dam1` | `dam` 540 `[-812, -2129]` h 204, leg by leg | 1,440 `[-788, -1877]` h 125, about 260 m, at a slant under 24 % | about 640 m |

SHIRAMINE's are snow: `surface: 'snow'` if there is one with grip between gravel and grass, else gravel painted white. Units follow over a chute only if their kind has `rams` (Rhino, Charger) or is an interceptor; the others go round by the road. That is the point of it.

## Checks for the whole

`npm test`, `npm run check`, seam audit, placement audit, clip bench, `node tools/crossings.mjs` if a T was added in town. Bake the map photo. Look at: both portals of each tunnel by dusk, night and rain; the way in and out at 200 km/h in chase and cockpit; a heat 5 chase through OKUYU with a roadblock behind the far portal; a chute from the leg above. Frame time in a tunnel is under the pass's.
