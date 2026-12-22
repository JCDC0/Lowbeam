# P1-5: The new map, rough version (AGY 2, version 0.13.4)

Jc (2026-12-23): a new map that is more than a loop, with a cleaner ocean and better roads, taking Need for
Speed Rivals' map as a reference and keeping Japan. After P1-1, on the same lane.

This is the greybox: the roads, the land and the sea, drivable, so Jc can judge the driving before anyone
builds on it. No new buildings, props, water shader or models. The live game keeps the old island until
phase 3 replaces it.

Read `src/world/layout.js`, `src/world/island.js`, `src/world/heightfield.js` (`baseHeight`),
`src/world/citygen.js` and `tools/mapcheck.mjs` first.

## The design

Working name KUROSHIO COAST (黒潮海岸). The square is 8 km a side (`WORLD_HALF` 4000), up from 6. The coast
runs from the south-west to the north-east, land to the north-west and open sea to the south-east.

What it takes from Rivals: long fast roads between places that look different, more than one way to go
everywhere, and shortcuts and jumps that reward knowing the map. No main road is a ring. Three long roads
run the length of the map, with rungs between them, so a chase always has a choice ahead.

These lines are a checked first sketch (31.9 km in all; every one on land except the bridge and the
causeway). Move points where the driving asks for it. Coordinates are `[x, z]`, north is -z.

| Road | What it is | Points |
|---|---|---|
| `kuroshio`, 9.2 km | The coast expressway, two carriageways, port city to lighthouse. Elevated through the city | [-3300,3050] [-2900,2900] [-2300,2650] [-1500,2250] [-700,1750] [0,1450] [700,950] [1150,300] [1500,-400] [2050,-1100] [2500,-1900] [2900,-2600] [3150,-3000] |
| `tani`, 5.0 km | The valley road: rice fields, a shrine, cedar forest | [-1500,1750] [-1150,1150] [-650,550] [-250,-150] [300,-800] [1050,-1200] [2050,-1100] |
| `touge`, 8.6 km | The mountain pass, about 320 m at its top near [-1700,-1950] | [-2500,1200] [-2700,600] [-2350,150] [-2650,-300] [-2300,-750] [-2550,-1200] [-2150,-1600] [-1700,-1950] [-1300,-2350] [-700,-2500] [-100,-2300] [500,-2550] [1100,-2350] [1700,-2150] [2500,-1900] |
| `ohashi`, 1.1 km | The great bridge to Hoshi island | [700,950] [1150,1250] [1650,1450] |
| `umi`, 2.0 km | A low causeway from the island back to the coast, just over the water | [1650,1450] [1900,950] [1850,350] [1500,-400] |
| `yama`, 2.1 km | Rung: pass to valley | [-2350,150] [-1500,100] [-900,-50] [-250,-150] |
| `dam`, 2.3 km | Rung: the summit down past the reservoir to the valley | [-1700,-1950] [-1250,-1500] [-700,-1000] [-250,-150] |
| `mori`, 1.5 km | Rung: the forest road, ridge to valley | [500,-2550] [650,-1900] [1050,-1200] |

Mainland coast: [-3750,3350] [-3750,-3600] [3400,-3600] [3420,-3100] [3150,-2600] [2780,-1900] [2320,-1050]
[1780,-350] [1420,350] [980,1050] [250,1700] [-500,2020] [-1300,2520] [-2150,2920] [-2800,3230]
[-3300,3420]. Hoshi island: round, about 450 m in radius, centered near [1650,1450].

Places: the port city round [-2300,2100] (four districts for now: downtown, old town, port, residential up
the slope), a fishing town round [1900,-950], the lighthouse cape at the north-east end, the reservoir at
[-900,-1500] with a radius of 260 m, rice plain along the west half of `tani`, cedar forest along the east.

- **The pass** as sketched has no bend tighter than about 100 m. Add at least eight real hairpins (12 to 20 m
  radius) on the climbs.
- **No dead ends.** Every road ends on another road. The west and north ends of the expressway come down to
  the city and to `touge` by ramps or a turnaround at the cape, not at a wall.
- **Shortcuts:** at least eight, on gravel or dirt, each saving 150 m or more or leading round a likely
  roadblock spot. Mark them `shortcut: true`; the GPS will leave them out later.
- **Jumps:** at least four, with the existing `bumps`, each with a clear landing.
- **Ocean in view:** at least 60 % of `kuroshio` has open sea within 250 m on one side and nothing planned in
  between.
- The engine has no tunnels. Do not design one.

## Part 1: make the map a set of files (no change to the game)

Three places hold the shape of the old island. Move them so each map is three files:

- `COAST` and the grid size from `island.js` to `src/world/coast.js`. `COAST` has to allow more than one
  piece of land (the island). `OFF` is written as 3200 there; derive it from the map's size.
- `baseHeight` and what only it uses from `heightfield.js` to `src/world/terrain-shape.js`.
- `layout.js` stays where it is.

Everything keeps its present import path through re-exports. Commit this alone, with every test passing
unchanged and `node tools/mapcheck.mjs` printing exactly what it printed before.

## Part 2: the new map

`src/world/kuroshio/layout.js`, `coast.js` and `terrain-shape.js`, exporting the same names as the three
files they stand in for. Lists the greybox does not need yet (`LOTS`, `STATIONS`, `TOLLS`, `RALLY`) should
hold the least the code runs with, for example one station of each kind. Report anything that breaks when
one is empty.

The game loads it without a change to `src/`. Both ways were tried on 2026-12-23 and work:

- **Browser:** `tools/kuroshio.html`, a copy of `index.html` whose import map also sends
  `/src/world/layout.js`, `/src/world/coast.js` and `/src/world/terrain-shape.js` to the new files. Import
  maps match the resolved address, so the relative imports inside `src/` follow.
- **Node:** a small `registerHooks` file from `node:module` that swaps the same three addresses, used by the
  test and by `mapcheck`.

Files elsewhere know the old roads by name: `traffic/sim.js` (`c3-ramp`, and racers on Route 1),
`race/duel.js` (`DUEL_ROADS`), `world/gantries.js`, `world/highway.js` (`c1`, `c2`, `c3`),
`world/stakeouts.js`, `drive.js:1036` (`kuro`) and `ui/map.js`. Do not rewrite them. Name the new
expressway's carriageways `c1-f` and `c1-r` and the pass `kuro` in the greybox so they keep working, and
list in your report what each one will need in phase 3.

## Files

The new files above, `tools/kuroshio.html`, `tests/kuroshio.test.mjs` (new), `src/world/island.js` and
`src/world/heightfield.js` (part 1 only), `tools/mapcheck.mjs` (an option to pick the map), and the version,
changelog and guide files.

## Done when

- The old game is unchanged: every existing test passes without an edit.
- `tests/kuroshio.test.mjs`: no main road is `closed`; every road end meets another road; from any main road
  to any other there are two routes that share no main road (junctions aside); no road under water except
  where it is on a deck; grades within each road's `maxGrade`; the counts of hairpins, shortcuts and jumps;
  the 60 % sea rule; the traffic net builds and finds a route between all the places.
- `node tools/seamaudit.mjs` on the new map: report the count. Aim for under 20, all of them listed.
- The world builds in no more than twice the old island's time, about 8 s in the browser.
- You have driven every main road from end to end in `tools/kuroshio.html`, and the report has a top view
  and one screenshot from each of the eight roads.
- Report what does not feel right. Jc drives it next and decides what changes.
- `npm test` and `npm run check` pass.
