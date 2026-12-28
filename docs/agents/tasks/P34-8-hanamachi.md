# P34-8: HANAMACHI, the old town (P34-3 Part D, for two Helium lanes and Claude, 0.84.0)

**Built in 0.84.0, with these changes.** The pagoda's yard has an opening of 7 m, but nobody drove in yet. Not built: the castle wall, the two hiding spots, pines in the gardens (`greenery.js` plants its usual trees). The street has 75,000 triangles in place of 60,000. The streets are 14 m wide since 0.83.0.

Jc, 2026-12-28: "Go ahead on building Hanamachi as well". It is built after the wider roads (0.83.0), or its houses would be laid twice. HANBIT (`P34-7-hanbit.md`) shows how a quarter hangs in the code: `QUARTERS`, `cityStyle`, `STYLES`, `FILL_STYLES`, `INSIDE`, `homes.js`, `build-homes.js`, `home-atlas.js`, `kuroshio/quarter.js`, `kuroshio/hanbit.js`, `street-life.js`, `clutter.js`, `scatter.js`. Do it the same way.

**Where.** West of FURUMACHI below the expressway: polygon [-3330, 2235], [-3035, 2215], [-3035, 2650], [-3310, 2690], 3.2 km of streets that are there, 19 crossings, 6 to 9 m over the sea. Name 花町.

**The look.** The wooden town that stood here before the city: dark timber, paper light, wet stone, no neon. The darkest and quietest quarter, and the oldest in the game. One should smell the sake. Shapes with depth and a silhouette as the trees and RYUMON's houses have them, never a box with a picture on it, 32 by 32 texels at least, nothing of one flat shade.

## Part 1: The houses (lane 1)

Three kinds, six, five and four designs, both ways round (`m`), pure in `homes.js`, drawn in `build-homes.js` from strips of `home-atlas.js`.

- **`ochaya`**, the tea house, two floors, 6 to 9 m wide, 9 to 14 deep, 7 m to the ridge. Ground floor set back 0.5 m behind a front of close vertical slats with paper light behind them, a bamboo fender bent out at the foot (`inuyarai`), a sliding door with a short split curtain (`noren`), a lantern beside it. Over it a pent roof the whole width; the upper floor low, with bars like insect cages (`mushiko`) or a railing with reed blinds let down. Tiled roof with a curved slope of three facets, round end tiles along the eave, a heavy ridge with ends that turn up.
  Designs: `lattice` (closed front, blinds), `gallery` (an open railing upstairs, lit paper behind it), `corner` (two fronts, the roof hipped round the corner), `gate` (a wall with a little roofed gate, the house behind a pine), `long` (low, 12 m wide, two doors), `tower` (a lookout room as a third small floor).
- **`kura`**, the storehouse, two floors, 6 to 7 m square, 8 m: white plaster over a skirt of black tiles set as diamonds with raised white seams, thick doors that stand open in steps, one small window with a shutter of plaster, a black tiled roof that floats 0.4 m over the walls.
  Designs: `single`, `pair` (two under one roof), `shop` (doors open, crates and light inside), `side` (its ridge along the street), `well` (a roofed well beside it).
- **`sakagura`**, the sake brewery, 14 to 20 m wide, 10 to 14 deep, 9 m: long white and black walls, a door 4 m wide with a ball of cedar over it (`sugidama`, 0.9 m, brown), a skylight ridge, a square brick chimney of 15 m with an iron band every 3 m, barrels wrapped in straw stacked three high under a roof.
  Designs: `chimney`, `yard` (a car drives in: the bay is real, as under HANBIT's `villa`), `twin` (two ridges), `store` (a front of barrels).

`STYLES.hanamachi`: 62 % `ochaya`, 28 % `kura`, 10 % `sakagura`, at least three of the last; `FILL_STYLES` mostly `kura` and gardens with pines. Caps 2,600 triangles a house, 2,000 on average. No air units, no aerials, no vending machines. Each design has its own light: paper yellow (`#ffcf8a`), never white. Viewer `tools/hanamachi.html`, tests after `tests/hanbit-houses.test.mjs`.

## Part 2: The street (lane 2)

`src/world/kuroshio/hanamachi.js` (pure, `placeHanamachi`), with `placeQuarter`; new kinds in `street-life.js`:

- **`andon`**: a paper lantern on a foot at the doors, 1.1 m, warm, every second house; **`chochin`**: rows of five round red and white lanterns under an eave, at eight places.
- **`ishidoro`**: a stone lantern of six sides, 1.9 m, at every crossing's free corner and two at each way in. Solid, small.
- **`willow`**: a weeping willow, 7 m, its leaves in hanging strands of cards that sway, by the ditch and at corners: twelve. Trunk solid.
- **`ditch`**: along the longest street, on the side with the wider sidewalk, a ditch of stone 1.2 m wide with dark water, a low red railing with round bronze caps on its posts, a slab to every door. The sidewalk ends before it, nobody can fall in (it is drawn into the sidewalk's outer edge, the colliders are the railing's).
- **`gate`**: at two ways in, a plain timber gate (`kabukimon`), its posts behind the sidewalks (the streets are 14 m wide since 0.83.0, ask `road.hw` and `road.walk`), 6 m clear height, a board with 花町.
- **`paving`**: the street's asphalt gets rows of cut stone at both edges (0.6 m) and round every crossing.
- Clutter that flies: `barrel` (as there is), `umbrella` (a paper umbrella that stands open), `bench`, `bucket` (a pyramid of wooden buckets), `lantern` (what stands on a foot).

No wires, poles, vending machines, billboards or Japanese neon inside the polygon: ask `cityStyle` where those are placed. At most 60 lights, 60,000 triangles for the street. Viewer `tools/hanamachi-street.html`, tests after `tests/hanbit.test.mjs`: `propaudit` rules, clear heights, numbers, two runs the same, the other quarters unchanged.

## Part 3: The pagoda, the wall and two places to hide (Claude)

- **The pagoda** in the `keep` disc by the west side, [-3290, 2371, 28], 31 m, five roofs that get smaller, each with a curve and turned up corners, brackets in three steps under them, bells, a mast of nine rings. Lit from below by six low lamps, seen from the expressway. Round it a yard of raked gravel (`APRONS`), a wall with a roof, an open gate: a car can go in.
- **The castle wall** at the north end if there is room: slanted stone 7 m high with a corner tower of white plaster.
- Two hiding spots: the brewery's yard and behind the pagoda.
- The zone, its name over the map, its tint (`196, 120, 96`), sound: no hum, a wooden clack now and then, water.

**Limits for all.** World build at most 0.5 s longer, a frame here no more than downtown's. Both maps go on working.
