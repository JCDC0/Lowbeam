# P34-5: The rivers to the sea (0.77.0)

Jc, 2026-12-28: "Rivers towards the sea". Part B of `P34-4`, laid out on the measured land. The courses are in `RIVERS` (`kuroshio/design.mjs`): `inaho-river`, `kurogawa`, `sugi-river`, points of [x, z, water level, half the bed's width].

**The idea.** A river is something one drives over, along and in. INAHO comes off the mountain in white water and goes through the rice to the sea by SHIRAHAMA. KUROGAWA leaves KUROSHIO DAM, slow and wide, and joins it at (-1010, 1500). SUGI falls 70 m into CEDAR FOREST, goes through a gorge 15 m deep and out by MISAKI's road: its bed is 0.4 m deep, and a race line. TAKI's basin has no way out; it ends in its tarn, as it is.

| River | Meets (road at s) |
|---|---|
| INAHO | yama 831 (road 106.4, water 104.2), minori 2171 (68.9 / 67), tani 1273 (9.9 / 7.6), c1-f 2634 and c1-r 6563 (10.6 / 6.6), hama 2768 (4.4 / 2.2), sc-shirahama 221 (5.4 / 2.2) |
| KUROGAWA | dam 3354 (14.0 / 8), yama 1999 (17.8 / 7.8), tani 1535 (10.8 / 7.8) |
| SUGI | sc-ryoshi 915 (20.5 / 9.2), c1-f 7411 with ic-gyoko-fn, c1-r 1772 with ic-gyoko-rx (11.3 / 5.4), misaki 1504 (5.0 / 2.6), sc-ama 233 (5.3 / 2.6) |

## Part A: Bridges (worktree agy1)

Today `Ground.carve` fills a road's bench across the river: a dam of earth.
1. `src/world/river-bridges.js`, pure: `riverCrossings(roads, rivers)` finds every place where a road passes over a river: road, river, `s0` and `s1` on the road (the bed and its banks and 3 m more on each side), level, height of the deck over the water. Found, not written down by hand. Carriageways side by side and a slip road beside them count as one crossing with one deck. `Ground.riverBridges` keeps them.
2. In `carve` a road shapes no ground between `s0` and `s1`: the river's bed goes through under it. The banks at both ends stand as abutments.
3. Drawn by `build-bridges.js`: slab with sides and underside, piers from 16 m of span on (never one in the middle of the bed of SUGI: a car drives there), a parapet on both sides. Kinds: `beam` (all of them) and `low`, a chinkabashi: a concrete slab 0.35 m over the water, no railing, for a gravel road that says `lowBridge: true`.
4. Solid: the parapets as boxes on the deck, the abutments, the piers. `Ground.at(x, z, y)` gives the bed to who is under a deck (more than 1.5 m below it) and the deck to who is on it. Where there are less than 3 m under a deck, a box closes the river there for cars, up to the deck's underside and not higher.
5. Water inland: a car deeper than 0.9 m in a river or lake is pulled out as from the sea (`drive.js` asks `waterLevelAt`), set down on the nearest road. Police and traffic: `inSea` in `sim.js` goes by `waterLevelAt` too, and a car in deep water sinks to its bed and not to sea level.
6. Out of the water's way (`ground.waters.covers`): rice and tea plots (`fields.js`), houses, walls and gardens, poles, lamps, trees, vending, clutter, street furniture. A field keeps 3 m from the bank.
7. The perimeter fence stays closed: a river opens no way out of the drivable area. Across a river it is a net on posts over the water.

## Part B: Tracks in and along the water (worktree opus2)

1. **SUGI GORGE** (`sugi-sawa`, 杉沢, in `SHORTCUTS`): a road with surface `ford` and `ford: true`, `hw` 4, on the bed of SUGI (its height is the bed's, level less 0.35) from CEDAR FOREST at (1147, -1943) through the gorge, under `sc-ryoshi` and under the expressway, about 1.3 km. Upper end: out of the bed at (1251, -1797) or earlier, by gravel up to the asphalt road that passes about (1180, -1740). Lower end: out of the bed after the expressway, by gravel to `misaki`. A turning place in the forest at its head. Gravel banks inside the bends, a jump over a fallen log, two places where one gets out of the bed to a bank 2 m up and back.
2. **INAHO LEVEE** (`inaho-dote`, 稲穂土手): gravel on a levee 2.5 m high beside the left bank, from `tani` to the meeting of the rivers, over INAHO on a low bridge without railing (`lowBridge: true`), and back along KUROGAWA to `tani`. Two fords cross INAHO's bed on the way (`fords` in `RIVERS`, depth 0.42).
3. **OKU FORD** (`oku-ford`): gravel from OKU through the ford at (-2750, -2582) and back to a road.
4. Rules that hold for a road in water: civilians and racers keep off, Rhino, Charger and interceptor follow, cruisers wait at its ends (as for `chute`, `mayTake`); spray, wet brakes and little grip as `ford` has it; the road is drawn as river bed under the water, with no asphalt, lines, lamps or sidewalk. In the gorge one is under cover as under a deck, half as strong.
5. Every track is in the traffic net for routes, on both maps by name, and closed by fences like the others (they need nothing for that).

## Part C: The lake and what stands at the water (worktree opus1, Opus)

1. **KUROSHIO DAM** is a hole at sea level. It becomes a lake at level 8 (`reservoir` in `LAKES`), its bed as it is, the shore flat on the east side: a beach of gravel at 12 % at most, a boat ramp, a jetty with rowing boats, a track from LAKESIDE TRACK (`sc-kohan`) down to it with a turning place. One can drive along the water's edge.
2. **The weir** where KUROGAWA leaves it: a curved wall of stone in three steps, water over it in sheets, a walkway with a red handrail, seen from the `dam` road that passes 60 m on.
3. **The drowned village**: a torii up to its crossbeam in the water, a thatched roof, a line of poles that go down into it. By night one lantern burns on the torii.
4. **The red footbridge** over SUGI's gorge at (1381, -1664): suspension, 34 m, planks, cables in a curve, its towers on the rims, prayer flags no, lanterns yes. One passes 12 m under it.
5. **The sluice gate** at INAHO's mouth, just above `hama`: two concrete towers with a red gate between them, 14 m high, a control house on top, a landmark from the expressway.
6. All of it close to ULTRAKILL and not blocky, in the game's materials, solid where it is drawn, at most 6 draw calls and 25,000 triangles together, with a look at dusk, at night and in rain.

## Part D: How the rivers look (the designer, worktree agy2)

White water on the steep parts, slow water in the plain, rock walls in the gorge, stones, reeds, foam at piers, mist, sound, names on both maps, the photo.

## Held by tests

No river point under a road without a deck over it; every deck carries a car from end to end and lets one pass under it where there are 3 m; propaudit 0; seamaudit no new fault; the fence test closed; a car left in every river comes out on a road; a drive through SUGI GORGE both ways by script; world build at most 1.5 s longer.
