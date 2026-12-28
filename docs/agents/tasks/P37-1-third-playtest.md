# P37-1: Jc's third playtest (2026-12-29)

Jc's words, by theme: getting hit must mean something (a crash camera as in Rivals, 5 s, damage after it); a slow camera at a high jump (Most Wanted); money that is lost is shown as in ULTRAKILL; coins and bills of different values and colors; a vignette on the map and at speed, a little motion blur, all of it switches in Settings; city buildings with something at their foot "than just random windows"; more gas stations, "especially in highways"; malls and superstructures "relevant to their regions"; islands that do not feel "desolated ... like entering a small patch of jungle".

| Version | What | Who |
|---|---|---|
| 0.86.0 | Part A: crash and airtime camera, money, coins, effects | Claude |
| 0.87.0 | Part B: ground floors. Part C: gas stations | lane 1 |
| 0.88.0 | Part D: the ocean line's islands | lane 2 first, lane 1 after B and C |
| 0.89.0 | Part E: malls and superstructures in the towns | both lanes after that |

**State.** Part A is in 0.86.0. B, C and the first five islands of D are in 0.87.0, the other five in 0.88.0. Antigravity's credits ran out on 2026-12-29, so Claude went on: Part E and an eleventh island, ISLA TALA, are in 0.89.0. The roads (no dead ends, curves at the T junctions) are in 0.90.0. Still open there: three real roads that end (`shirahama-oki`, `port-b36`, `hotels-a103`), and T junctions beside an expressway's ramps, which have no room for a curve.

**For every model:** a silhouette with depth, never a box with a picture on it; at least 32 by 32 texels of a picture or a grain on every part, never one flat shade; the look is Most Wanted 2005 in Japan with pixels. Warm light at night, a few accents of neon where people have fun. Kuroshio only; the old map goes on working and looks as before.

## Part B: Something at the foot of every city building (lane 1)

Where: `src/world/props.js` (`recessedGroundFloor`, the builders of `tower`, `block`, `apartment`, the shophouses), `src/render/textures.js` (`shopfrontAtlas`, four tiles today). Today only the road side has a ground floor (`GROUND_DOWNTOWN`, `GROUND_ELSEWHERE`: shop, shutter, gate, lobby); the other three sides are windows down to the pavement.

1. **A base on all four sides** of `tower`, `block` and `apartment`, 0 to 4.2 m, no windows of flats in it: a plinth of darker stone 0.5 m that stands out 0.12 m, over it large slabs or tiles in the wall's own tone darkened by a quarter, a ledge of 0.25 m at the top that throws a shadow. In it, by the building's `seed`, one part every 4 to 6 m: a steel service door with a lamp over it, a louvre (2 by 1.2 m), a roller shutter 3 m wide, a row of meters and pipes, a poster frame that is lit, a barred window high up, a bicycle rack in a niche, an air unit on brackets, a stack of crates. All at most 0.35 m out and none solid.
2. **Ten more kinds of front** for the road side, each a real recess of 0.55 to 1.2 m with things in it, at least 128 texels wide a front: `konbini` (white light, magazine rack behind the glass, a striped band), `ramen` (a short red curtain, a red paper lantern, stools), `arcade` (magenta and cyan, machines in rows), `pachinko` (a gold frame, lamps that run), `bank` (stone columns, a bronze door), `lobby` (tall glass, a desk and a plant, warm), `carpark` (a dark mouth with a yellow bar, P sign, a mirror), `izakaya` (dark wood, bottles, lanterns in a row), `showroom` (a car behind glass on a turntable), `pharmacy` (green cross, baskets in front). Canopies, awnings and small blade signs belong to them.
   Weights by place: downtown lobby, bank, showroom, carpark, konbini; midtown and old town izakaya, ramen, arcade, pachinko, pharmacy; elsewhere konbini, pharmacy, shutter, gate. One in ten is shut.
3. **Corner buildings** show a front on both roads.
4. Limits: at most 380 triangles more a building near by, nothing more past 190 m (the way fine and coarse meshes are split today), no new draw call a building, world build at most 0.4 s longer, `propaudit` 0 shapes where cars drive. Tests: `tests/ground-floors.test.mjs` (every kind of front appears, no flat window under 4.2 m on any side, stays within 0.35 m, two runs the same, the old map unchanged). Viewer `tools/ground-floors.html`: one building of each kind and front in a row, a car for scale.

## Part C: More gas stations (lane 1)

There are 6 (`STATIONS` in `kuroshio/design.mjs`). Wanted: 18, at most 2.2 km of driving between two along any main road or expressway.

1. **On the expressways** (`c1` and `c2`): six, as service areas on the left of a carriageway, so that one drives in and out without crossing: the ramps in and out are the lot's opening, as the roadside pits do it (`pit-...`, `slope: true`, 34 by 10). A station needs 54 by 36: look for places where the ground is level and the barrier may open; the ocean line's made islands (`rests`) are good for three.
2. **On main roads**: six more, by towns and at the edge of the country.
3. Find the places with a tool after `tools/lotsearch.mjs`; nothing on a river, a landmark, a lot, a quarter or a crossing. Names after the place. Two new brands beside KITSUNE and HOSHI, each with its own colors and sign: `kaze` (blue and white, a gust) and `daruma` (red and cream, a daruma's face).
4. **Service areas** get, beside the pumps, a small food hall with a lit front, six parking bays with two cars, a row of vending machines, a map board, benches and three trees in tubs.
5. Everything that uses stations must know them: map, minimap, GPS, courier jobs, refuel, prices, tow. Tests: number, distance, `propaudit`, each can be driven into from its road and out again.

## Part D: The ocean line's islands (lane 2; then both)

`ISLANDS` in `kuroshio/coast.js`: made islands, REST 530 by 256 m, IC 700 by 690 m, level at 9 m, today forest up to the shore. Every one gets a purpose one sees from the line at 200 km/h and knows from the bridge before it. New: `src/world/kuroshio/isles.js` (pure: what stands where, what is solid, what shines, an entry an island), `src/world/build-isles.js` (the meshes: one solid and one glowing mesh an island, `bakeGeometry` as `build-pagoda.js` does it, dropped past 2.6 km, a coarse one past 900 m), viewer `tools/isles.html?isle=ID`, tests `tests/isles.test.mjs`.

**On each:** no wild forest (at most 12 % of the land, as rows and groups that somebody planted); paved or gravel ground with painted lines where people work, lawn where they stroll; a sea wall of concrete with tetrapods along a third of the shore; lamps; two or three small buildings with lit windows; a sign with its name at the works yard. The works yard and the pits stay as they are, the yard's surroundings belong to the theme. Nothing within 9 m of a carriageway's edge or in the way into a pit or yard.

| Island (near) | Theme | What one sees |
|---|---|---|
| [4111, -3553] | MISAKI WIND FARM | six white turbines 62 m high whose blades turn slowly (red lamp on top), a control house with antennas, a transformer yard behind a fence, cable drums, a pier with a service boat |
| [3667, -1719] | GYOKO FISH MARKET | an open hall 70 by 24 m on steel trusses, tubs of fish under white lamps, crates in stacks, nets on racks, an ice tower, five boats at a quay, gulls on the roof |
| [2834, 307] | WATATSUMI SEA SHRINE | after Itsukushima: a red torii 16 m high in the shallows, corridors on posts over the water with hanging bronze lanterns, a main hall with curved bark roofs, stone lanterns up to it, pines |
| [2322, 2352] | HOSHI FERRY PORT | a terminal like a white wave 60 m long, glass front, a ferry of 85 m with its bow door open at the ramp, lanes with waiting cars, a control tower, palms |
| [2672, 1299] (IC) | HOSHI SEASIDE PARK | a Ferris wheel 58 m high with lamps that run round it and gondolas that turn, a wooden coaster, a boardwalk with stalls, a carousel, flags |
| [968, 3062] (IC) | MARINA BAY | pontoons with 30 yachts, masts that sway a little, a clubhouse with a round terrace, a boat lift, a slipway, palms, a pool |
| [-135, 3019] | UMIHOTARU SERVICE AREA | a parking deck of three floors shaped like a ship, a gas station (Part C), a food hall, a deck to look at the sea with telescopes, a white air tower with stripes, 45 m |
| [-1062, 3112] (IC) | SHIRAHAMA OUTLETS | a mall of two long wings under a glass roof in waves, a square with a fountain, 60 parked cars, big signs, palms |
| [-3715, 3844] | MINATO CONTAINER ISLE | three gantry cranes, 40 stacks in colors (four high at most), straddle carriers, a ship of 140 m at the quay |
| [-4090, 3072] | MINATO GAS TERMINAL | five round tanks of 34 m on legs, pipes on racks with steam, a flare stack 50 m high that burns, a jetty |

Limits: 45,000 triangles an island near by, 6,000 far off; at most 30 baked lights and 40 glows each; world build at most 0.8 s longer for all; colliders for what one can reach from the road; the water must be there where piers stand. Moving parts (blades, wheel, lamps, flare) in one small update that sleeps past 1.5 km.

**Order:** lane 2 the framework and the first five; lane 1 the other five, in `build-isles-west.js`.

## Part E: Malls and superstructures in the towns

Written when D stands. Ideas: FURUMACHI's covered shopping street, a department store with a roof garden in midtown, a dome for baseball by the harbor, a television tower, HANBIT's department store, TALA's night market hall, a dam museum, a cedar observation tower, a planetarium on the hill.
