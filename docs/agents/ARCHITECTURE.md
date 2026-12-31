# Lowbeam: agent guide

The canonical guide for every agent working in this repo. `CLAUDE.md`, `AGENTS.md` and `GEMINI.md`
only point here. The open tasks are in `docs/agents/tasks/README.md`; read it before you touch a
file. The design plan, with the reasoning behind every system, is `docs/DESIGN.md`. Since 2026-11-14
Lowbeam runs through MachineRoom: each task is a lane in its own worktree under `.worktrees/`, on a
task branch MachineRoom makes from the project's current branch. Jc reviews each branch in MachineRoom
and merges it to `main` through Reviews, which fast-forwards `main`. There is no overseer, no fixed
seat per agent and no fixed version range (`tasks/README.md`). The history, version by version, is
`docs/agents/CHANGELOG.md`. This file says what is true now.

## What this is

A driving game in the browser. Since 2026-12-23 (Jc) it looks like Need for Speed: Most Wanted (2005) and plays like Need
for Speed Rivals, in a Japan of its own, drawn in big square pixels like Lethal Company (0.34.0, a toggle); it began as a PS1-style
night drive after Night-Runners Prologue and Tokyo Xtreme Racer. The level is Kuroshio Coast (since 0.15.0), a 9 km
coast with one large island off its south-east (Hoshi, 0.39.0: a resort town, a coast road, a hill road and a race circuit) and the Kuroshio Ocean Line (16.8 km over the sea, 0.39.0) from the cape round the south to the port: the port city Minato, the Kuroshio Expressway (9.2 km, two ends, no loop) with eight interchanges and a
toll plaza, the great bridge to Hoshi island, a valley of rice and tea fields with four hamlets, a fishing town, a dam, a
mountain pass and a lighthouse cape. The old level, Kurogane, is kept for the tests and at `tools/kurogane.html`: a 6 km
island, a city on a bay, Route 1 (an expressway loop with toll plazas and two viaducts) round it, the Bayshore Line, a
mountain pass, a forest and a lake, four gas stations, twenty landmark lots (the police HQ and nine
stations, five garages, five hideouts). Eight cars: Hayate RS-4 (rally tuner), Rampart 440 (muscle), Vespera GT (exotic),
Tsurugi GT-X (modern GT), Hikari 300ZR (1984 turbo coupe) and, since 0.46.0, Hachi 1600 (light 1983 hatchback), Senko RS (rotary) and
Suzaku RZ (big turbo six). Traffic, street racers with duels, a rally
time attack, the police helicopter and a first police pursuit are in. The police, the pursuit and
its HUD follow Most Wanted (2005); the world, the rendering and the driving follow Night-Runners
Prologue (`docs/DESIGN.md`).

## Commands

| What | Command |
|---|---|
| Install | `npm install` (dev only: `three` for types, `typescript`, the font packages) |
| Run | `npm start`, then open http://localhost:8040 |
| Test | `npm test` (`node --test --test-concurrency=4 tests/*.test.mjs`); one file: `node --test tests/<name>.test.mjs` or `tests/island/<name>.test.mjs` |
| Test off this PC | `bash tools/ci.sh` (whole suite, type check, audits and the traffic bench on GitHub's machines, for the committed HEAD) |
| Pictures off this PC | `bash tools/colab/look.sh <page-script.js>` (the game in Chrome on a Colab T4, pictures into `tools/shots/`) |
| Type-check (the lint step) | `npm run check` (`tsc`, JSDoc types, no emit) |
| Car tuning bench | `npm run sim` (`node tools/sim.mjs`) |
| Civilian clipping bench | `node tools/clipbench.mjs` (2 minutes: civilians inside static shapes, and off the carriageway) |
| Police pursuit bench | `node tools/chasebench.mjs` (25 s: `c1-r`, `c1-f`, `sotokan` at heats 3 and 5, seeds 1 to 3) |
| Balance bench | `node tools/balancebench.mjs weapons 3 3` (each weapon or powerup alone in the same chase; one run scatters widely, average several) |
| Four-way crossings | `node tools/crossings.mjs` (a minute: writes `src/world/kuroshio/crossings.js`) |
| Curves at T junctions | `node tools/deltas.mjs` (a minute, after `crossings.mjs`: writes `src/world/kuroshio/deltas.js`) |
| Placement audit | `node tools/propaudit.mjs [n]` (gate 2: every solid shape against every lane and turn curve at the car's height; 6 s with the island) |
| Road seam audit | `node tools/seamaudit.mjs [n]` (gate 3: sidewalks across carriageways, carriageways over each other, holes and steps at junction patches; 3 s with the island) |
| World-build bench | `npm run bench` (`node tools/buildbench.mjs`) |
| Lot placement | `node tools/lotsearch.mjs check` (the rules on the lots in `layout.js`) or `police` (a station for every district that has none); it prints `LOTS` lines |
| Outside model import | `node tools/import-glb.mjs <model.glb, .gltf or .fbx> <name> --size L,W,H --auto` (`--report` lists its colors and materials, `--parts` the parts it made, `--head x,y,w,h` and `--tail x,y,w,h` lay lit lamps on the body where the rules find none; for a player car made to order, `--names` takes exact part names, `--drop-wheels` leaves out the `wheel_*` nodes, `--frame` keeps the car's own frame, `--out` writes elsewhere): a low poly .glb, .gltf or binary .fbx into `assets/models/<name>.json`, no Blender; look at it with `tools/props.html?day=1&models=<name>`; record it in `assets/models/SOURCES.md` |
| Music track list | `npm run music` (`node tools/music-manifest.mjs`: scans the folders in `assets/music/`, measures each file with ffmpeg and keeps the roles already set; `-- --all` to re-measure) |

No build step and no bundler: the browser loads `src/` through the import map in `index.html`.
Three.js r185 is vendored in `vendor/`. `tools/devserver.mjs` serves with no-store caching, answers
range requests, and accepts `POST /__shot` (a canvas capture to `tools/shots/`, git-ignored) and
`POST /__file` (`{ name, ext, data }`, base64; wav, json, txt, png, jpg).

## Two maps

A map is three files: `layout.js`, `coast.js` and `terrain-shape.js`. The code imports the ones in `src/world/`, which are
Kurogane; the import map in `index.html` puts `src/world/kuroshio/` in their place for the game, and
`tools/kuroshio-hook.mjs` does it in Node (`node --import ./tools/kuroshio-hook.mjs <tool or test>`, or `--map=kuroshio`
where a tool takes it). So most tests run on Kurogane, and `tests/kuroshio.test.mjs` and `tests/fields.test.mjs` on the map
the player drives: a rule about roads or traffic needs a test there too. Anything that names a road belongs in the layout
files, not in shared code. The descriptions of the world under Current state are Kurogane's unless they say otherwise;
Kuroshio's are in `tasks/P1-5-design.md` and `tasks/P3-2-places.md`.

## Conventions

- Commit message: version prefix, a sentence, a body, and a Co-Authored-By trailer naming the agent.
  `0.9.3: Add the spike strip model`. Each task names its version. Set that version in `package.json`,
  `package-lock.json` and the version and test count in `## Current state`, add your changelog entry
  in version order (the changelog stays sorted by version, newest first), and update this guide when
  behaviour changes, all in your branch.
- Work and test in your lane's worktree (`.worktrees/LANE` inside this repo) on the task branch
  MachineRoom made (`tasks/README.md`, "Working in your worktree"). Keep `main` checked out and clean.
  Stage your files by name, never `git add -A`, and commit with your paths named: `git add <files>`,
  then `git commit -m "..." -- <files>`. A lane may commit its own work; MachineRoom keeps those
  commits. Run `npm test` and `npm run check` once before each commit; MachineRoom also runs both after
  the task. When `main` has moved, prepare the branch against `main` and run the checks again before it
  is merged.
- Pure modules never import `three` or touch the DOM: `src/core/{mathx,rng}.js`, everything in
  `src/world/` except `build-*`, `props`, `gas-station`, `world`, `world-cache`, `clutter-view`, `boat-models`; `src/vehicles/{specs,upgrades,surfaces,
  physics,gauges,thermal,exhaust,damage,crush,poison,nitrous,nitrous-earn,road-hold}.js`, `src/vehicles/bodies/*`, `src/audio/{tune-samples,turbo-samples,weapon-samples,hearing,engine-dsp,engine-gas,damage-samples,env,songs,
  soundtrack,library-rules,passby,contact-samples,siren,traffic-voices}.js`, `src/render/{resolution,surface,takedown,warp,torn,ghost-path,field-cells,pool-grid,skid-rules,weather,daylight,tail-lamps}.js`, `src/police/{heli,units,heat,roadblock,director,sight,lights,dispatch,carrier,hunter,air-strip}.js`,
  `src/race/*` (but the `-view` files), `src/traffic/{blasts,net,sim,kinds,manners,debris,break-up,parked,spasm}.js`, `src/ui/{route,radar,turn-notes,damage-numbers,case-reveal}.js`, `layoutPursuit` in
  `src/ui/pursuit.js`, `src/weapons/{arsenal,levels,look,skin,bridge}.js`. Tests import only pure modules (and the canvas painters with a mock context), but for `tests/drive.test.mjs`: it runs the real `Drive` with stand-ins for the page (`tests/drive-rig.mjs`), for what goes wrong between the parts.
- A test that needs the island (the ground, the traffic net, the scatter) takes it from
  `tests/island.mjs` (`island()`, `trafficNet()`, `scattered()`, built on first use), never builds
  its own, and must not change it. Such a file lives in `tests/island/` and is imported by one of the
  four groups `tests/island-{traffic,police,roads,places}.test.mjs`, which `npm test` runs as one
  process each, so the island is built four times a run instead of thirty.
- Units are meters, seconds, kilograms. North is -Z, east is +X. Yaw 0 faces +Z; forward is
  (sin yaw, cos yaw), left is (cos yaw, -sin yaw). Path offsets `d` are positive to the left. Input
  steer is positive to the right and negated inside physics. A car model's local +X is its LEFT.
- New models are close to ULTRAKILL's design and never blocky or cube-like (Jc, 0.65.0): chamfered, tapered, six or eight sided or round bodies, clamps, ribs, pipes, worn dark metal, one
  strong light from within, a silhouette known at once. Our own shapes, no copies.
- Every material comes from `src/render/psx.js` (light pools, blocky texels).
- No model has one flat shade (Jc, 0.77.0): 32 by 32 texels at least, on the level of the trees. A material without a `map` gets a surface by itself (`skin` in `psx.js`: chosen from its color, or 'stone', 'metal', 'wood', 'cloth', or false for what has to be plain).
- Every typeface comes from `FONT` in `src/render/fonts.js` (canvas) or the `--font-*` variables in
  `style.css` (DOM). Never name a family directly, never fall back to a system font.
- Code style: no single-line explanatory comments; doc comments on exported APIs and comments that
  record why a choice was made are fine. No em dashes anywhere, in code or docs.
- When behavior changes, update this file and the changelog in the same commit.
- Do not edit `vendor/`. Do not commit `node_modules/`, `tools/shots/` or `concepts/` (reference
  images copied from the web; git-ignored).

## Verification

Tests prove the rules; the game is verified by looking at it.

- `npm start` (port 8040, `main` only; in a worktree `node tools/devserver.mjs PORT` on a free port,
  below), open the page, and drive it through
  `window.__lowbeam`: `await enterWorld()`, `setState('drive' | 'free' | 'settings' | 'controls' |
  'garage')`, `drive` (the Drive: `start(spec, paint)`, `rig.mode` 0 chase to 5 cockpit, `gauges`,
  `traffic`, `pursuitView()`), `simulate(seconds, { throttle, brake, steer })` (runs the fixed-step
  loop with no frames), `shot(name)` (writes `tools/shots/<name>.png`), `world`, `input`.
- Ports. 8040 serves `main` with `npm start`. 8041 is Jc's play worktree, `.worktrees/play`. To check
  a change by eye, run `node tools/devserver.mjs PORT` from your lane's worktree on a free port that is
  not 8040 or 8041, and stop it after. `tools/shots/` is per worktree. Do not test on 8041, start or
  stop it, or edit that folder.
- Screenshots at 1280 by 720. A hidden browser pane renders a 1 by 1 canvas and runs no animation
  frames: set the viewport size, and step menus by hand (`input.poll()`, `screen.update(input)`,
  `input.endFrame()`) when the loop is not running. Add `?v=N` to the URL to defeat caching.
- Models from Blender are checked in `tools/props.html?models=a,b` (night, a road, a car for scale,
  collider boxes, light markers, a report from `__props.check()`), landmarks in `tools/landmarks.html`.
- `npm test` and `npm run check` once before every commit, not after every edit. A full run is
  about 17 s, four files at a time; the longest are the traffic group (14 s) and the roads group
  (13 s). Building the island costs about 5 s (ground 2 s, traffic net 2.6 s, scatter 1 s), so a
  file run alone (`node --test tests/island/traffic-solid.test.mjs`) takes 5 s or more. While
  working, run only the files your change touches, and never run the suite in a loop.
- Jc's PC is also the PC Jc plays on, so the heavy checks run elsewhere (2026-12-29). `tools/ci.sh` pushes the
  committed HEAD to a throwaway `ci/` branch, waits for `.github/workflows/tests.yml` (sixteen shards and four
  audits), prints the counts, the audits' findings and what failed, and removes the branch. The repository is public:
  scan the commit for secrets before. The audits report and never fail the run, so read them (the six old seam faults
  are known). A time limit in a test must allow for GitHub's slower machines (`process.env.CI`).
- Pictures: `tools/colab/look.sh` sends the working tree (uncommitted edits too, no music) to a Colab T4, runs a page
  script in Chrome there and brings `tools/shots/*.png` back. It needs Google's `colab` tool and Jc's sign-in
  (`colab sessions` in a terminal). The first load builds the world and takes over two minutes, the next on the same machine (`KEEP=1`) 50 s. Put all
  the pictures of a round in one script, and look once more at `colab sessions` at the end: an open machine burns
  Jc's compute units. Frame times there say nothing about Jc's card.

## Blender

Models are authored as Python scripts in `tools/blender/`, run in Blender through the Blender MCP
add-on (port 9876; only one agent may drive Blender at a time). Run `kit.py` first, then the model's
script. Never call `read_factory_settings` (it stops the MCP server); `clear()` empties the scene.
The kit works in game coordinates (x right, y up, z toward the street, the front faces +z) and
`export(name, path, only=None)` writes `assets/models/<name>.json`: `size`, `materials` (`name`,
`color`, `tex` one of '', window, metal, shutter, concrete, asphalt, `sign:<key>`, `emissive`,
`tile`), `groups`, `position`, `normal`, `uv`, `colliders` (`x, z, hx, hz, y0, y1`) and `lights`
(`x, y, z, c, range, spot`). `loadModels` and `buildLots` in `src/world/build-lots.js` load and draw
them with the game's materials; the scatter adds their colliders and lights. Helpers: `mat`, `box`,
`poly`, `prism`, `cylinder` (`axis` 'y', 'z' or 'x'), `loft`, `collider`, `light`. Colliders take `yaw` and `sight`, lights `flicker`, materials named `in-*` are insides; the places share `places_kit.py` (`shade_lamp`, `pennants`, `skid`, `wall_shelf` and the furniture). The exporter
reads the evaluated mesh, so modifiers count as they appear.

## Key files

| File | Role |
|---|---|
| `src/main.js` | Boot, the state machine (title, menu, garage, settings, controls, loading, drive, pause, map, free), `window.__lowbeam`; `frame` runs `step` in a try and always asks for the next frame, so an error is logged once and the loop goes on |
| `src/drive.js` | The drive: fixed-step loop, collisions, cameras, refuel, tow, reset, area names, tolls, duel, rally; feeds the police director and carries out its orders |
| `src/core/input.js` | Keyboard and gamepad, menu actions, `drive(dt)` with keyboard ramps, key bindings (`KEYS`, `rebind`, `keyLabel`, `setBindings`, saved under `keys`) |
| `src/core/store.js` | localStorage wrapper (`lowbeam.v1`): car, paints, money, settings, bests |
| `src/render/stage.js` | Renderer, render target (the pixel picture's 540 lines or more, shown as about 360 near the camera, or `RENDER_CHOICES` native, 1080, 720, floor 720, default native), glow, post pass, `shot()` |
| `src/render/resolution.js` | Pure render height rules (`MIN_LINES` 720, `PIXEL_LINES` 360, `RENDER_CHOICES`, `DEFAULT_CHOICE`, `FAR_LINES` 540, `renderLines`, `pixelScale`, `farScale`, `savedChoice`) |
| `src/render/psx.js` | Material factory: blocky texels (`uBlocky`), light pools, flares, one-pixel lines (`psxLine`, the wires), wet road surfaces (`wet`, `uWet`), lights that go out by day (`lit`, `uLamp`), target pixel height (`uLines`) |
| `src/render/tail-lamps.js`, `light-trails.js` | When the player's car and the racers run their tail lamps (`tailLampsOn`: dusk to dawn, and rain) and how bright a light trail is by speed (`trailGlow`, `TRAIL`); the trails themselves, camera-facing ribbons through each lamp's recent positions (`LightTrails`, one draw call an owner) |
| `src/render/weather.js`, `rain.js` | The weather as numbers (`weatherLook`: wet, fog, streaks) and the rain, streaks moved in the vertex shader |
| `src/world/build-lamp-glow.js` | The glow round every street lamp's head, to 1,400 m (all of the map's in one still instanced mesh, off by day, a halo in rain) |
| `src/world/rain-cover.js` | Where it does not rain: the roof over any point (a deck, a canopy) and the grid of it round the camera the rain shader reads |
| `src/render/pools.js`, `pool-grid.js` | Per-pixel light pools: every world light in a float texture and a 24 m grid of up to 16 lights per cell |
| `src/render/fonts.js` | `FONT` (the two typefaces, and one for HANBIT's signs), `signFont` and `loadFonts`, awaited before any canvas is drawn |
| `src/render/textures.js` | Canvas-drawn textures: glass, rims, plates, shop signs, awnings, noise, 256 px asphalt (`drawAsphaltBase`, `plainAsphaltTexture`, `asphaltTexture`, `laneAsphaltTexture`) |
| `src/render/cameras.js` | `CameraRig`: chase, car, far, hood, bumper, cockpit |
| `src/render/sky.js`, `daylight.js` | The sky (`SkyView`: a gradient dome with banded clouds, stars, moon, sun, exported `SKY_HORIZON_GLSL` shared with the ocean) and the clock (`skyLook(hour, cloud)`: palettes, light, fog, lamps) |
| `src/world/layout.js` | Authored data: roads, viaducts, the city frame, ramps, stations, tolls, lots (`LOTS`, `LOT_ROADS`, `LOT_MARGIN`), the nine `DISTRICTS`, zones, rally, `AREA_JP` |
| `src/world/roads.js`, `spline.js`, `ground.js` | Road profiles (smoothing, grade clamp, lifts, junction blending), the arc-length path, `Ground.at(x, z, y)` |
| `src/world/heightfield.js`, `terrain-shape.js`, `island.js`, `coast.js` | Terrain heightfield, natural shape, signed inland distance and land polygons (`COAST`, `ISLANDS`) |
| `src/world/kuroshio/{design.mjs,layout.js,coast.js,terrain-shape.js}` | Kuroshio Coast 9 km map data and modules (loaded through the import map in `index.html`, or by `tools/kuroshio-hook.mjs`) |
| `src/world/landmarks.js`, `build-landmarks.js`, `kuroshio/landmarks.js` | Landmark models that stand on no lot (Kuroshio's lighthouse, bridge towers, torii, cranes, boats): placing, drawing, the lighthouse beam; the old island's list is empty |
| `src/world/alpine.js`, `build-range.js`, `kuroshio/okuyama.js`, `build-okuyama.js` | Snow, treeline and ski runs (pure); the mountains on the horizon; OKUYAMA's river, ropes, steam and boards (pure) and their meshes |
| `src/world/build-resort.js`, `kuroshio/resort.js` | Hoshi Island's circuit (kerbs, grid, gantry, stands, pits) and its Ferris wheel |
| `src/world/build-harbors.js`, `kuroshio/harbors.js`, `boat-models.js` | Kuroshio's bridge cables, container port apron, the fishing ports with their houses, breakwaters and boats |
| `src/world/waters.js`, `basalt.js`, `build-waters.js` | Rivers, lakes, fords and falls with their cliff of basalt (pure), and their meshes |
| `src/world/build-rivers.js` | How running water looks: flow, foam, rapids in steps |
| `src/world/river-bridges.js` | Where roads cross rivers, and the decks there (pure) |
| `src/world/kuroshio/waterside.js`, `src/world/build-waterside.js` | Weir, beach, jetty, drowned village, footbridge, sluice gate (pure), and their meshes |
| `src/world/kuroshio/landforms.js`, `src/world/build-landforms.js` | Sea cave, stacks and arch, landslide with its jump, hot pools: places, roads and rock (pure), and their meshes |
| `src/render/surface.js` | The tile of four surfaces that models without a picture wear (pure) |
| `tools/model-kit.mjs`, `make-police.mjs`, `make-squid-boat.mjs` | Models written as code: lofts, bent tubes, turned bodies, houses with round corners; each `make-*` writes its files in `assets/models/` |
| `src/world/kuroshio/quarter.js`, `ryumon.js`, `temple.js`, `src/world/build-temple.js` | What the streets of a quarter have in common, the Chinatown's, its temple (pure) and its mesh |
| `src/world/kuroshio/hanbit.js`, `hanbit-signs.js`, `screen.js`, `src/world/build-screen.js`, `src/render/big-screen.js` | The Koreatown's streets, all of its Hangul, the house with the screen and the racers' square (pure), its mesh and its pictures |
| `src/world/ground-floors.js` | What stands at the foot of a city building (pure): twelve fronts and their weights by district, the things on the other three sides |
| `src/world/kuroshio/isles.js`, `isles-west.js`, `src/world/build-isles.js`, `build-isles-west.js` | The ocean line's themed islands: what stands where (pure), their meshes; viewer `tools/isles.html?isle=wind` |
| `src/world/kuroshio/wonders.js`, `src/world/build-wonders.js` | The big buildings one steers by: where they stand (pure), their meshes |
| `src/world/kuroshio/hanamachi.js`, `pagoda.js`, `src/world/build-pagoda.js` | The old town's streets, its pagoda and yard (pure), the pagoda's mesh |
| `src/race/firecrackers.js` | Firecrackers across a street and their smoke (pure) |
| `src/world/kuroshio/tala.js` | What hangs, stands and lies in TALA's streets (pure) |
| `src/world/street-life.js`, `build-street-life.js` | Flags, laundry, court, church, market, boatyard (pure) and their meshes |
| `src/world/citygen.js`, `junctions.js`, `merge.js`, `roadgen.js` | City streets, junctions, slip roads, generated road shapes |
| `src/world/buildings.js`, `props.js` | Building placement and the building kinds |
| `src/world/building-plans.js` | The outlines of offices and towers: cut, round, corner, bay, step (pure) |
| `src/world/fittings.js` | Shared parts of what stands at the road: tapered posts, bent tubes, capsule plates, hoods, bolts |
| `src/world/homes.js`, `build-homes.js`, `src/render/home-atlas.js` | What people live in: its design, volumes and door (pure), how it is drawn, the one picture all of it is painted from |
| `src/world/plots.js` | What stands round a house: walls, gates, hedges, carports, washing (pure); never in the way into a lot |
| `src/world/bores.js`, `build-bores.js` | Tunnels: lamps, darkness, the eye, fixtures (pure) and their meshes; `tools/bores.html` shows one |
| `src/world/clutter.js`, `clutter-view.js` | Small things that fly apart when a car goes through them: rules and parts (pure), drawing |
| `src/world/scatter.js` | Pure placement: lamps, trees, buildings, station furniture, lights, colliders |
| `src/world/highway.js`, `build-highway.js`, `toll.js` | Barriers, rails, toll plazas, the toll meter |
| `src/world/gantries.js`, `build-gantries.js` | Route 1's sign gantries before every exit and their green guide signs |
| `src/world/gas-station.js` | The Japanese gas stations |
| `src/world/lots.js`, `build-lots.js` | Landmark lots and the Blender model loader; `lotBays(pad)`, the world position and yaw of each police car bay of a station (three) or the HQ (five) |
| `src/world/stakeouts.js` | The undercover cars' eighteen waiting spots (`STAKEOUTS`, `placeStakeouts(ground)`, `world.stakeouts`), found by `tools/stakeoutsearch.mjs` |
| `src/world/world-cache.js` | The laid out map kept in IndexedDB between visits, and the MAP LOADING setting |
| `src/world/ocean.js`, `build-ocean.js` | Pure ocean constants, swell, depth bands, sea fog, foam timing and three-ring grid; WebGL builder for the ocean sheet |
| `src/world/build-*.js` | Meshes: terrain, ocean, roads, bridges, trees |
| `src/world/horizon.js`, `chunks.js` | What the hills hide from the camera (`Horizon`, pure); large meshes cut into squares, and the parts of one that count from afar |
| `src/world/markings.js` | Zebra crossings and stop lines at the town's junctions |
| `src/world/vending.js`, `build-vending.js` | The street vending machines |
| `src/world/greenery.js`, `build-greenery.js` | Street trees, planters, hedges, pots, grass tufts, pampas and bamboo: pure placement, and one instanced draw call a kind a chunk |
| `src/world/fences.js`, `build-fences.js` | The closed fences round the drivable area, the dirt yards, and their meshes |
| `src/police/undercover.js`, `src/world/build-laybys.js` | The undercover cars' rules, and the lay-bys they wait in |
| `src/world/breakers.js`, `breaker-view.js` | Pursuit breakers: places, rules, and their bodies and falls |
| `src/world/poles.js`, `build-poles.js` | Utility poles and their overhead wires on the back streets |
| `src/world/guide-signs.js`, `build-guide-signs.js` | The blue direction signs before the avenue crossings |
| `src/world/collision.js` | Circles and oriented boxes in a grid; the car as three circles |
| `src/world/world.js` | `World.create(step)` builds the scene in stages; `update(camera, focus)` |
| `src/vehicles/specs.js` | The five cars: bars, mass, engine, gears, tires, fuel, paints, `dash.hud` |
| `src/vehicles/physics.js`, `surfaces.js`, `thermal.js`, `nitrous.js`, `nitrous-earn.js` | 120 Hz bicycle model, gearbox N R 1..n, surface grip and wet scaling, wheel slip, engine heat, over-rev, damage, the nitrous bottle and road-earned nitrous/weapon charge (`NitrousEarn`) |
| `src/vehicles/gauges.js` | The readings every gauge shows, from the physics |
| `src/vehicles/models.js`, `loft.js`, `bodies/*` | The lofted car bodies (player cars, racers, traffic); the player cars draw a model in its place (`HERO_BODIES`, `loadHeroBodies`, `meshBody`), the loft's stations still shaping the cockpit, cameras and lamps; `bodies/fleet.js` draws the traffic's cars, the police and the racers (`FLEET`, `fleetBody`), `bodies/heavy.js` the trucks, the bus and the emergency vehicles (`HEAVY`) |
| `src/vehicles/cockpit.js`, `dash.js` | The cockpit interior, each car's in its own style (`CABINS`), and where its camera sits; the live instruments in its binnacle (`DASHES`) |
| `src/vehicles/road-hold.js` | Keeps the car on its road while the map is open |
| `src/vehicles/ride.js` | The body on its springs (heave, pitch, roll), for the player and the traffic |
| `src/vehicles/exhaust.js`, `exhaust-fx.js` | Flames, sparks, smoke, the nitrous jets |
| `src/vehicles/damage.js`, `src/traffic/break-up.js` | The hull, dents, tires and wheels of the player's car; the same for the traffic (pure) |
| `src/traffic/debris.js`, `debris-view.js` | Wheels and panels that came off |
| `src/world/oil.js`, `oil-view.js` | Oil on the road |
| `src/render/puffs.js` | The smoke, fire and embers of everything |
| `src/traffic/net.js` | Every road as directed lanes, links, traffic lights; `lanesAt`, `locate` and `route` (Dijkstra over the lanes, U-turns included) |
| `src/traffic/sim.js` | `TrafficSim`: IDM following, lane changes with blinkers, spawn and despawn, wrecks, street racers; police units that route to the player, chase free on a clear line, search, park in roadblocks |
| `src/traffic/kinds.js`, `bodies.js`, `render.js` | Vehicle kinds, their geometry, instanced drawing with lamp flares |
| `src/traffic/maneuver.js` | Turning round and backing up as a driver does (pure) |
| `src/traffic/wheels.js` | The wheel hubs and lamp places of a baked body (pure): the shader turns the wheels by `aRoll`, the glow and the light trails start on the lens |
| `src/ui/heli-icon.js` | The three helicopters on the minimap and the map |
| `src/police/hunter.js` | The attack helicopter's cycle: stalk, pass, run, break |
| `src/traffic/motion.js`, `tumble.js` | How a traffic car's body moves for the eye (slope, lean, dive, flying over a crest) and what a hard hit does to it (hop, roll over) |
| `src/render/warp.js` | What bends the picture round a shockwave, a mine or an EMP (pure): `Warps`, six at most, drawn by the post pass in `stage.js` |
| `src/traffic/blasts.js` | How things blow up, as lists of what comes out when (pure): five shapes for a car; `damage-fx.js` runs them |
| `src/render/torn.js`, `src/weapons/skin.js` | Where an EMP breaks the picture; the points of a body its arcs crawl over (both pure) |
| `src/render/ghost.js`, `ghost-path.js`, `src/ui/ghost-mark.js` | The ghost car of STEALTH: how it looks, where it is (pure), its mark on both maps |
| `src/render/force-field.js`, `field-cells.js`, `paint-sheen.js`, `car-shape.js` | FORCE FIELD's six-sided cells (`field-cells.js` is pure), MIRROR PAINT's chrome, and the car's body as one plain shape for them |
| `src/traffic/spasm.js` | What a car does that an EMP has hit (pure): fits of traffic cars and of the player's |
| `src/render/impact.js` | The fisheye bulge and the camera shake of a hit |
| `src/render/shadows.js`, `shadow-tiles.js` | The shadows of the sun, the moon and the player's headlights; which tiles of the rolling wide map to draw (`TileRing`, pure) |
| `src/traffic/lens-shapes.js` | The shapes of a car's tail lamps from behind (pure), which its light trails are drawn in |
| `src/render/takedown.js` | The slow shot of a police car the player wrecked |
| `src/render/foliage.js` | The leaf clumps and the far trees' silhouettes, painted on canvas |
| `src/world/signals.js`, `build-signals.js` | The traffic signals at every lit crossing, their lamps following the traffic's phases |
| `src/traffic/manners.js` | The civilians' horns (passed on the wrong side, cut up, a red run in front of them, a scrape) and their panic in a pursuit |
| `src/race/event.js`, `duel.js`, `rally.js`, `pacenotes.js`, `pursuit.js` | `RaceEvent` and its kinds |
| `src/ui/pixel-hud.js` | The HUD in square pixels: their size, the canvases' and the filter for the rest |
| `src/ui/hud-motion.js` | How the HUD lags, trembles and shakes with the car (pure) |
| `src/race/finish-view.js` | The checkered line and banner at a race's finish |
| `src/race/street-race.js` | The races that break out near the player: when, where, the route, places |
| `src/race/world-chase.js` | The police after street racers, up to thirty cars at heat 5 (pure) |
| `src/race/job.js`, `job-view.js` | Courier jobs: cargo, offers, pay (pure), and their rings on the road |
| `src/traffic/parked.js`, `parked-view.js` | Where cars stand parked and when they become real ones (pure); the far ones, drawn coarsely |
| `src/race/cash.js`, `cash-view.js` | Coins that fly out of cars the player hits, and who picks them up (pure); their one draw call |
| `src/world/doors.js`, `doors-view.js` | The hideouts' shutters: when they are down, their boxes (pure); their two draw calls |
| `src/race/run.js`, `items.js`, `src/ui/case-view.js` | A run: its items, weapon slots, luck and what a case stops on (pure); the items and what they change (pure); the case being opened and the pause screen's list |
| `src/ui/keycap.js` | Keys and gamepad buttons drawn into texts (`{action}`) |
| `src/ui/sprites.js`, `powers-hud.js` | The pictures of powerups and weapons (`assets/ui/powers.png`, rendered by `tools/blender/power_sprites.py`); what the player owns, over the map |
| `src/race/boxes.js`, `box-view.js` | The boxes on the road and the weapon cases on the map (pure); their crates and lights |
| `src/vehicles/strain.js` | The engine's strain (pure): what builds it up, what it wears; how much a battered car leaks |
| `src/render/crash-cam.js` | The cameras of a heavy crash and of a high jump (pure): when they start, how slow the world runs |
| `src/weapons/levels.js` | What each weapon is at levels 1 to 5, its name, color and words (pure) |
| `src/race/bank.js`, `hunters.js` | `BountyBank`: the wanted value; how many racers hunt the player for it, when, and who gets what (pure) |
| `src/race/loadout.js`, `src/ui/loadout.js` | The loadout: prices, selling, a hideout's goods of the day, the camera's way (pure), and its screen |
| `src/police/heli.js`, `heli-view.js` | The helicopter and its searchlight |
| `src/police/carrier.js`, `carrier-view.js` | The transport helicopter with police cars clamped under it (`LOADS`, `planDrop`, `Carrier`, `DropSchedule`) and its view (`CARRIER_MODELS`, `LIVERIES`) |
| `src/police/director.js` | `PoliceDirector`: the whole pursuit from the first notice to the report, as orders the Drive carries out |
| `src/police/dispatch.js` | `Dispatcher` and shared drop helpers (`straightNext`, `onDropRoute`, `createDropPlanner`): routes calls to stations within 350 m by road or resupply batches, otherwise joins near the player out of sight (behind from 80 m out of view at closing speed from heat 3, side road or ramp ahead, oncoming on two-way roads, or ahead on one-way expressways occluded or past fog at 60 to 75 % speed) with spatial spawn clearance; keeps failed calls |
| `src/police/units.js`, `heat.js`, `roadblock.js`, `sight.js`, `lights.js`, `pursuit-view.js` | Unit kinds and the roster per heat, attention and heat, roadblocks, spike strips and barriers, line of sight, the light bar's flash pattern, the strip and barriers on the road |
| `src/audio/*` | Engine synthesis (worklet), effects, ambience, pass-by, the engines of the cars around (`traffic-voices.js`), sirens and the rotor (`siren.js`), fire, blasts, tires, rims, parts and the starter (`damage-sounds.js`), the recorded soundtrack and its moods |
| `src/audio/contact-samples.js`, `contact-sounds.js`, `passby.js` | Crashes, scrapes and passing cars: the samples (pure), their player, and when a car is about to pass (pure) |
| `src/audio/turbo-samples.js`, `turbo-sounds.js` | The turbo's wind-up, burst and cut: the samples (pure), and their player with the room they sound in |
| `src/audio/tune-samples.js`, `tunes.js` | The tunes of an escape, a bust and a race won: a small band written sample by sample (pure), and their player |
| `src/audio/hearing.js` | How loud, dull, late and roomy a sound is by its distance and whether anything stands between (`heardAt`, pure) |
| `src/audio/weapon-samples.js`, `weapon-sounds.js` | Weapons, items and cases: the samples (pure), made between frames after the first key (`SLICE_MS`), and their player |
| `src/audio/catalog.js`, `library.js`, `library-rules.js` | The music the game can play: `assets/music/tracks.json` and the player's own folders and songs (IndexedDB, `library.js`) put together with the saved music settings (`catalog.js`: `loadCatalog`, `setOption`, `setLock`, `setFolderEnabled`, `toggleFolderMood`, `setTrackVocal`, `addFiles`, `removeUserFolder`, `onCatalogChange`); the pure rules (audio file names, titles, ids, grouping a pick into folders, saving and applying the settings) are `library-rules.js` |
| `src/ui/music-panel.js` | The music player in Settings: now playing and the transport, shuffle, vocals, the folders (on, roles, lock, songs, delete) and adding songs or a folder |
| `src/ui/hud.js`, `cluster.js` | The drive HUD and the one speedometer |
| `src/ui/main-menu.js` | The main menu after ulolTris: tabs, the tab's bars, the panel about the bar in focus; `moveMenu` is its pure navigation |
| `src/ui/menus.js`, `garage.js` | Title, settings, controls, pause, loading, toasts; the garage |
| `src/ui/minimap.js`, `radar.js`, `map.js`, `route.js`, `route-hud.js` | Minimap, Tab map, GPS route; `radar.js` is the minimap's frame (`radarFrame`: world point and heading to the canvas, ahead is up) and what sight to draw for a police marker (`sightOf`) |
| `src/weapons/arsenal.js`, `look.js`, `bridge.js`, `effects.js` | Gadget weapons (EMP, shockwave, stun mine) and police heat 3 to 5 countermeasures: pure rules (`Arsenal`), visual curves/timings (`look.js`), pure state-to-scene/effect bridge (`bridge.js`, `applyPlayerMotion`), and pooled PS1 effects (`WeaponEffects`, at most 5 draw calls) |
| `src/ui/turn-notes.js`, `turn-sprites.js`, `src/render/way-ribbon.js` | The next turns of the GPS route (pure), their arrows, and the blue ribbon on the road |
| `src/ui/damage-numbers.js`, `damage-numbers-view.js` | Hit points that fly up from cars the player hurts, and TOTALED (pure), and their canvas |
| `src/ui/case-reveal.js` | How a stopped case slows the world and shows its item (pure) |
| `src/police/air-strip.js` | Spike strips from a helicopter: where they lie, whom they catch (pure) |
| `src/ui/map-view.js` | The map screen's pure half: camera flight, zoom, the cursor's snapping, labels |
| `tools/mapbake.js` | Photographs the world from above for the map screen |
| `src/ui/pursuit.js`, `weapons-hud.js`, `stats.js`, `screen-fx.js` | Pursuit HUD, weapons HUD (`WeaponsHud`: the numbered bar of three, shared charge bars, tags over armed cars, earn reason word, lock reticle, threat brackets and stall overlay), F3 stats, the screen effects and their toggles |
| `tools/blender/` | Model scripts: `kit.py` (helpers and exporter), `police_hq.py`, `police_station.py`, `police_barrier.py`, `garage.py`, `hideout.py`, `heli.py` |
| `assets/models/` | Exported models (JSON); `SOURCES.md` lists the outside ones (origin, author, license) |
| `tools/import-glb.mjs`, `fbx.mjs` | Outside low poly models (.glb, or binary .fbx through `fbx.mjs`) into the game's model JSON: flat color per triangle from the model's palette texture or its material, flat normals, parts by hue and place or by material name (`paint`, `glass`, `lamp`, `tail`, `tire`, `rim`, `plate`, `trim`, `under`; a lamp's two halves kept together), scaled to a traffic kind with round wheels |
| `assets/fonts/`, `tools/vendor-fonts.mjs` | The bundled OFL faces and the script that vendors them |
| `assets/music/` | The recorded soundtrack in folders (Chase, Chill, LeisureRacing: a folder is a playlist) and `tracks.json`, the list the game plays from (the folders with the moods each plays for; each track's title, measured loudness, vocal flag) |
| `tools/props.html`, `landmarks.html`, `models.html`, `bodies.html`, `trees.html`, `mapview.html`, `audio-lab.html`, `hud.html`, `bores.html`, `tala.html`, `tala-life.html`, `weapons.html`, `cases.html`, `mix.html`, `kurogane.html` | Dev viewers, `mix.html` measures what is heard over a chase, weapons preview and the Kuroshio Coast greybox page |
| `tools/sim.mjs`, `mapcheck.mjs`, `seamaudit.mjs`, `kuroshio-hook.mjs`, `buildbench.mjs`, `lotsearch.mjs`, `stakeoutsearch.mjs`, `render-engines.mjs`, `render-contacts.mjs`, `render-sirens.mjs`, `music-manifest.mjs` | Node benches, audits (`--map=kuroshio`), loader hook, renders, the music track list |

## Current state (0.96.8)

1519 tests pass; the type check is clean. By area:

**TALA (0.73.0, Jc, `tasks/P34-2-regions-and-fishing-ports.md` Part C), Kuroshio only.** A Filipino quarter on the hill between the coast road and the expressway, x -2250 to -1800, z 2400 to 2890: TALA AVENUE (0.6 km) and ten alleys (1.4 km, `alley`, `hw` 3.4), in `QUARTER_ROADS` and not in `ROADS`, for they lie on the land as it is.
`QUARTERS` gives a polygon its own style (`cityStyle` returns `tala`), which chooses the houses (`STYLES.tala`: `shanty`, `blockhouse`, `sari`; `stilt` where the ground is shore), about 550 of them, and what is kept free. On a road with `tight` a house stands 0.8 m from the asphalt. No Japanese garden goes round a TALA house (`plots.js`).
`kuroshio/tala.js` (pure) hangs flags and washing, sets church and court, and lays what flies at the road's edge (`clutter`), clear of crossings and pits. `traffic` on its roads names jeepney and tricycle; such roads are five times as full (`QUARTER_DENSITY`). An alley is cover: out of sight the police lose the player as fast as under a deck. The pit there is VULCANIZING.

**Waters (0.76.0, Jc, `tasks/P34-4-rivers-falls-and-landforms.md`), Kuroshio only.** `waters.js` (pure) has rivers (`RIVERS`), lakes with a `level` of their own (`LAKES`) and falls (`FALLS`); `build-waters.js` draws them. Ask `ground.waterLevelAt(x, z)` for the height of the water, never `WATER_LEVEL`, inland.
Up to 0.5 m deep the ground is `ford`: little grip, 25 m/s at most, spray, wet brakes for 3 s; civilians keep off roads with `ford`. TAKI FALLS stand beside SORA DOWNHILL at 2,380 m: two horseshoes (`bowls`) cut into the mountain (`inBowl` in `basalt.js`, asked by `terrain-shape.js`), basalt columns in the cut (`basaltColumns`), folded sheets of water (`curtains`). `sightWedge` keeps trees, houses, fences and signs out of the view from the road.

**Landforms (0.79.0, Jc, `tasks/P34-6-landforms.md`), Kuroshio only.** `kuroshio/landforms.js` (pure) and `build-landforms.js`, at most 8 draw calls and 45,000 triangles. Its two roads (`LANDFORM_ROADS`) stand in no list that shapes the mountain.
SEA CAVE TRACK (`sea-cave`, from LIGHTHOUSE ROAD at 3,052 m to 3,438): `cave: true` means its heights are taken as they are and its two bores get rough rock in place of a tunnel's concrete and lamps; between them a ledge 5 m over the sea, before it the arch and five stacks. The ground is cut open at a bore's mouths, and the rock drawn there closes it, so it is drawn as far as the land.
LANDSLIDE RAMP (`slide-ramp`) beside DAM ROAD at 1,716 to 1,812 m: `rampLift` are its heights as [distance, height], the first two knots along the ground; 1.6 s of air at 90 km/h. It is a `chute` for who may follow, and what lies in the way of the jump is kept free by `flightAt`. The hot pools of OKUYU lie at `HOT_POOLS`, on a bank as steep as their steps.

**Ground floors (0.87.0, Jc, `tasks/P37-1-third-playtest.md` Part B), Kuroshio only.** Towers and blocks (not what `isHome` says is a home) have a base of 4.2 m on all four sides with a plinth, a ledge and doors, louvres, meters, posters, air units in it, and one of twelve fronts to the road (`FRONT_WEIGHTS`), on both roads at a corner. What is small goes past 190 m (`GF_FAR`). Viewer `tools/ground-floors.html`.
**Eighteen gas stations (0.87.0, Part C).** Twelve found by `tools/stationsearch.mjs`; two brands more, KAZE and DARUMA. The five on expressways are service areas (`serviceArea`): a food hall, parking, machines, a map.
**The ocean line's islands (0.87.0, Part D).** All eleven have a theme (`ISLE_DEFS`): wind farm, fish market, sea shrine, ferry port, seaside park (`isles.js`), and since 0.88.0 marina and sail hotel, UMIHOTARU, outlets and mall, container isle, gas terminal and (0.89.0) ISLA TALA (`isles-west.js`, `build-isles-west.js`, plugged in with `registerWestPlacer` and `registerIsleBuilder`; `find` there looks for free, level ground near a wish). Their ground is lawn (`onLawn`) and wild trees stand in groves only (`inGrove`); one grain texture lies on all of it (`planarUv`).
**Big buildings one steers by (0.89.0, Part E).** `WONDERS` in `kuroshio/wonders.js`: MINATO TOWER (158 m), AKANE DEPARTMENT STORE with a wheel on its roof, MINATO DOME, GYOKO AQUARIUM, SUGI LOOKOUT, HOSHI CROWN, CHAYA OBSERVATORY. Each looks for the nearest free, dry, nearly level ground to its wish, square to the street, and takes away the houses there (`placeWonders`, called last in `scatterWorld`); a foundation evens out the ground. They are drawn as islands are (`isles.wonders`, builders in `build-wonders.js`).

**HANAMACHI, the old town (0.84.0, Jc, `tasks/P34-8-hanamachi.md`), Kuroshio only.** A quarter on streets that were there, below the expressway, x -3330 to -3035, z 2215 to 2690. Houses `ochaya` (tea houses, six designs), `kura` (storehouses, five) and `sakagura` (breweries, four; at least three stand); a part of them that asks for no picture gets the plaster's grain (`Pen.bare`).
`kuroshio/hanamachi.js` lays lanterns (`andon`, `chochin`, `ishidoro`), willows, ditches, cut stone at the road's edge and two timber gates (`kabukimon`) with `street-life.js`: 60 lights and 75,000 triangles at most. No wires, poles, machines or neon.
The pagoda stands in the quarter's `keep`: `pagoda.js` (pure: storeys, the yard with its wall, what is solid) and `build-pagoda.js`, 32 m, two draw calls.

**HANBIT, the Koreatown (0.80.0, Jc, `tasks/P34-7-hanbit.md`), Kuroshio only.** A quarter on streets that were there, x -1858 to -1562, z 1612 to 1972: houses `villa` (on posts, a car drives in under them) and `sangga` (shops), six designs each. Its houses stand inside the polygon and nowhere else (`INSIDE` in `buildings.js`).
All Hangul stands in `hanbit-signs.js`, for only the pieces of Do Hyeon with those characters are in the game: after a new word run `tools/vendor-fonts.mjs` (`FONT_MODULES` names another `node_modules`). Signs ask `signFont(text, px)`; `FONT.kr` is for nothing else.
The house with the screen stands in the quarter's `keep` (`placeScreen`, a circle for the cars). `ScreenView.update` paints 12 pictures a second within 420 m; `Drive.onScreen` says what it tells of a pursuit, then the player's car is filmed into a small target behind the lettering.
HANBIT SQUARE is an apron (`meet-hanbit`; no job and no case on a yard whose id begins with `meet-`). Its five cars are parked cars with `crew`; `StreetRaces.startMeet` makes them racers where they stand, off their lane, and `steerToLane` brings them onto it, one after the other or they run into each other.

**What a step may cost (0.79.0, `tasks/P35-2-no-stutter.md`).** `net.route` is an A* that never looks twice at what a cheaper state has covered (0.35 ms on average, 1.3 before; it finds ways the old one gave up on); `ROUTES_A_STEP` units look for their way in one step. Broken clutter is hidden in its chunk's buffers, a chunk is built again when half of it is gone, one a frame. `tests/steps.test.mjs` counts the work.

**Rivers to the sea (0.77.0, Jc, `tasks/P34-5-rivers-to-the-sea.md`), Kuroshio only.** A river's points are x, z, the height of its water and half its width; the bed is cut into the land after the roads' own cuttings, so a road over it needs a deck: `riverCrossings` (`river-bridges.js`) finds every crossing, `road.riverSpanAt(s)` and `ground.riverBridges` say where, `scatter.js` puts abutments, piers and parapets there.
Below a deck ask with a height (`ground.at(x, z, y)`), or you get the deck. `scours` deepen the bed where the 8 m cells would show through steep water. `gorge: true` lines a river with columns (`gorgeColumns`) and lamps; the fence there is solid but not drawn (`bare`).
Roads in the water have `ford: true`: surface `ford` (25 m/s) or `riverbed` (34 m/s, SUGI GORGE), their height from `elev` as it stands; only what `canTakeChute` says follows there, no civilian and no racer. `lowBridge` is a slab 0.35 m over the water without a rail. In the gorge the evade bar fills 1.75 times as fast (`HIDE.gorge`).

**RYUMON, the Chinatown (0.75.0, Jc, `tasks/P34-3-three-towns.md`), Kuroshio only.** A quarter without roads of its own: x -2742 to -2455, z 2290 to 2610. Houses `tang` in six designs (`homes.js`), a corner house has two fronts; gates, lanterns, signs (`ryumon.js`, `street-life.js`), a temple (`temple.js`, `build-temple.js`) in its `keep`. Each quarter has a random sequence of its own, so a change in one moves nothing in another. `placeQuarter` (`quarter.js`) lays what TALA's streets and these have in common.
`race/firecrackers.js` (pure): four strings across the streets; who drives through sets one off, and for 7 s no police car sees through its smoke (`Drive.sightSolid`).

**TALA's planks and rules (0.74.0).** `tala-planks` and `tala-planks-ring` (surface `wood`, `deck` at 1.9 m, `hw` 2.8, no rail, `spur`: no traffic) go from the port's road out over the sea and back to the coast road. The police follow in their lanes there and never cut across (`shutOut` in `stepPursuit`). Wood holds a little less than concrete, far less when wet, and rattles (`plankKnocks`).
A hideout (TALA BOATYARD) and four hiding spots stand among the houses. A police unit 2 m wide and over 1.5 m high (the Rhino) keeps out of alleys: `mayTake` in `police/units.js`, the `alleys` option of `net.route`, `mouths` in `sim.js` for where it waits.
`RACE.alley` is a second class of street race, two or three rounds of one ring in light cars, only with the player within 300 m; the route never leads two ways at one place, and a race nobody gets on with for 20 s is called off. `Lot.tires` is the share of the usual price a garage takes for tires (0.5 at VULCANIZING). `Lamp.dark`: a broken street lamp, three in four in TALA.

**Fishing ports (0.72.0, Jc, `tasks/P34-2-regions-and-fishing-ports.md` Part A), Kuroshio only.** `PORTS` in `kuroshio/design.mjs`: GYOKO (a road and a yard like the others since 0.80.0, Jc) and TALA (420 m, 26 outriggers, a market, a boatyard), SHIOMI (small, in the north) and NISHIURA (trawlers, a wreck, a net loft). `harbors.js` makes quay, curb, pier heads, lamps, houses, racks, breakwaters and boats of each in its own frame (`u` along, `v` to the sea). The curb holds no car.
Each has a road (`port-*`) that runs beside the quay, so it must be straight before the quay begins: a spline that swings wide there runs across the houses. And a second way out of gravel (`sc-*`). Ports are places on both maps, for courier jobs and for a weapon case. Boats are instanced by kind (`boat-models.js`) and rock in the vertex shader.

**TALA's houses and street life.** Kinds `shanty`, `stilt`, `blockhouse`, `sari` in `homes.js` (`tools/tala.html`), jeepney and tricycle in `kinds.js` (`onlyNamed`: they come only on a road whose `traffic` names them), flags, laundry, court, church, market and boatyard in `street-life.js` (`tools/tala-life.html`).

**The mountain has more than one way (0.71.0, Jc, `tasks/P34-1-mountain-roads-and-tunnels.md`), Kuroshio only.** KASUMI TUNNEL (0.9 km, bore 0.7 km) and OKUYU TUNNEL (1.7 km, bore 1.4 km) go through the mountain, SORA DOWNHILL (4.1 km) and KAEDE LINE (3.5 km) down it, 45 m bends at least, 14 pits.
A road's `bores: [{ from, to }]` lie inside the mountain (`BORE` in `roads.js`; at least 9 m of rock over them, `checkBoreCover`). Such roads stand in `TUNNELS` and not in `ROADS`, or `terrain-shape.js` benches the mountain down to them. The terrain is the mountain over a bore, so **ask with a height**: `ground.at(x, z, y)`, `roads.boreAt(x, z, y)`; without one you get the mountain. The floor counts up to 3 m into the rock and 8.5 m up, or a corner of a car in the wall finds its ground 200 m higher.
What stands on the mountain over a bore needs a foot (`footOverBores`), the walls are boxes 8 m thick (`placeBoreColliders`), fences leave only the mouth open (`inMouth`), sight ends at the rock (`clearLine`). `bores.js` (pure) and `build-bores.js` draw portal, vault, tiles, lamps, fans and phones; inside, the world's light sinks to 8 %, the eye adapts, engine and sirens ring (`BORE_AUDIO`), and both maps dash the road.
Only `slide-ramp` is still a chute (`chute: true`); the six through the zigzags went in 0.92.0. Only what `canTakeChute` says follows there: Rhino, Charger and interceptor; no civilian and no racer does.

**Things that fly when they are hit (0.71.0), in TALA and on the ports' quays.** `clutter.js` (pure) and `clutter-view.js`: stalls, carts, crates, barrels, laundry, neon signs, chairs, tables. A car goes through and loses little; `scatter.clutter` is the list, `__lowbeam.clutter('stall', 10)` puts some before the car.

**The ocean line (0.39.0; a closed loop from 0.37.0 until Jc had its west and north taken away), Kuroshio only.** KUROSHIO OCEAN LINE (`LOOP` in `kuroshio/design.mjs`, roads `c2-f` toward the port and `c2-r`): an open expressway, three lanes each way, limit 120, no bend under 270 m, no climb over 6.8 %. It begins on the pass road at the cape and ends on MINATO-DORI, each time opposite an end of the coast expressway, so that the two make one ring over two lit crossings (`ends`, `shores`). It runs 16 m over the sea, rises to 30 m under cable-stayed gates (`crests`, `placeGates` in `harbors.js`) and comes down to the ground at eight `rests` with a pit for each way, seven of them on made islands. Three interchanges: `hoshi-oki` and `marina` on Hoshi, `shirahama-oki` at sea (`isle`).
A road's `deck` is its height as knots of distance and meters (`deckProfile` in `roads.js`), whatever the land below does; `coast.js` draws the made islands, and `madeLand` keeps the mountains' shapes off them. `shirahama-oki` stops 60 m past its last ramp: `LAST_RAMP` in `net.js` sends every car off before that.
Where two expressways face each other over a road (`facing`, `starts` in `net.js`) cars go straight on, nobody turns right (`noRight`), the lights' line stands before both carriageways and a car goes in only when it can get out (`Stop.box`, `blockedBeyond`), and all come to it at 13 m/s at most (`Link.top`), slower when it is red.

**Hoshi Island (0.39.0), Kuroshio only.** About 3.9 by 2.9 km. HOSHI AVENUE (`hoshi-oki`) runs from the great bridge through the town (districts `resort` and `hotels`) to HOSHI COAST ROAD (`shima`, 9.1 km round the island, open to the sea on long stretches); STARGAZER SKYLINE (`hoshimi`) crosses the hills. HOSHI CIRCUIT is a closed one-way road of 2.8 km reached by PADDOCK LANE; civilians keep off it (`spur`), it has no lap timer.
`kuroshio/resort.js` (pure) and `build-resort.js` have its kerbs, grid, gantry, stands and pits, and the Ferris wheel on the shore. Two garages, a hideout, nine hiding spots, a police station, a gas station and 19 pits of its own.

**Towns and roadsides (0.43.0, `tasks/P20-road-building-audit.md`, `P21-1-roadside.md`, `P21-2-houses-and-blocks.md`).** After the rows of houses `fillBareBlocks` (`buildings.js`) fills the empty ground behind them on a lattice of 13 m with what suits the district: small houses and offices, parking, and three new kinds, `garden`, `store` (a shed, only beside a building and square with it) and `yard` (containers). The ground of residential blocks is painted as earth and grass (`build-terrain.js`).
A building's floor goes by the ground at its front, what shows below is a `plinth`. A fence step in front of a door is a `gate` (`fences.js`; `gateOf` is what it interrupts): lower and lighter to look at, its box the same as the fence's, so nobody gets out through one.
Sign gantries stand on viaducts too; every way into a lit crossing has a light (far left, far right, or over the line, `near`); poles stand behind narrow sidewalks; a board stands at the back of every turning place (`placeDeadEndBoards`); vending machines without a building near them are taken out again (`filterVending`); a town street's grade changes by 8 % over 4 m at most, 10 where crossings lie too close.
After a jump of the camera all of the hidden ground is looked at in the same frame (`Horizon.update` says so).

**Coins (0.60.0, Jc; yen bills since 0.48.0).** `race/cash.js`: a car the player hits at 4 m/s or more loses coins of 1,000 yen (`coinsFor`: a racer 3 to 16 of its 20 at once, a police car 1 or 2 of 3, a civilian its only one; a wreck all of them). They fly up, bounce, stand turning and stay for 16 s. The player gets those within 3.4 m: since 0.81.0 a coin flies to its car first (`Cash.take`, `fly`) and counts as it arrives;
any moving car that drives over one keeps it in `Agent.wallet`, and the next hit shakes what it picked up out again, all at once. Coins keep to the road under a deck, bounce off rails and float. `TrafficSim.struck` names the cars hit in the last step.
On the map screen the car takes a real lane through the toll gates (`Drive.tollLane`). A patrol that comes the other way in the next lane is no near miss (`NEAR_MISS.oncoming`). A race is announced when the player first comes beside it.

**Parked cars (0.60.0, Jc).** `traffic/parked.js` (pure): in the parking lots (`cars` of a building) and along town streets (`kerbSlots`), about 1,700 on Kuroshio. Within 90 m of the player a place is a real agent (`TrafficSim.spawnEmpty`, `Agent.empty`: no driver, lamps or engine) that can be rammed, dented and wrecked and loses 1 to 3 coins (`CASH.parked`); farther off `parked-view.js` draws a coarse copy. A place that was hit fills again once the player is 480 m away.
**Parks and sheds (0.60.0, Jc).** A `garden` has a lawn, a path, a bench or boulders and something to play (`playAt`) or a flower bed; its hedges, trees and grass are plants of `greenery.js`. `store` comes in three makes, two workshops in three have a barrel roof, containers have frames. The triangle caps (`BUILDING_TRIS`) went up for these four.

**Boxes, items and the wheel (0.61.0, Jc, `tasks/P29-1-item-boxes-and-weapons.md`, its section 0 first; before, picks of three cards, 0.50.0).** `race/boxes.js` (pure): a police car the player takes down, a racer or a parked car they wreck may lose a box (`LOSES`; the first of a run always), which is thrown on ahead with the car's speed; a breaker in a pursuit and a jump of a second put one on the road ahead (`Drive.dropAhead`), and in a pursuit the road owes one after 90 s without (50 at heat 5). Twelve weapon cases lie about the map at the places of the courier jobs, one of them near where the run begins, red on both maps (`Boxes.marks`, through `jobMarks`).
Driving through one, or winning a race, a duel, the time attack or a job with 75 % of its cargo (a WEAPON CASE), or a good escape (`EARNS`), opens one (`Drive.earnBox`, `stepCase`, `ui/case-view.js`; a wheel until 0.65.0): a briefcase over the road whose lid lifts, 42 cards run past a marker for 3 s (`reelAt`) and slow down, then the slip says what it is and waits for U (take) or J (leave it, for a little luck); on a pad the right stick to the right or left. Since 0.81.0 (Jc) the world then runs at 15 % and the item stands in the middle (`CaseReveal`, stepped in real time by `stepCase`, which returns the world's speed); after 7 s it is taken, or left if it would push out a weapon.
`race/items.js` (pure) has the 22 `ITEMS` (`POWERS` below) and five `RARITIES`; each is a line with what its power does to `mods`, one object for good that hangs on the car's state (`s.run`) and the arsenal (`arsenal.run`); each module reads its own number and is as before without it. No item has to do with the engine's temperature (Jc). `race/run.js` (pure) keeps the run: items, five weapon slots, the boxes that wait (four at most), luck, `odds`, dry spells that end after 8, 20 and 60 boxes. What a case stops on comes from a saved seed and the number of the box, so a reload shows the same.
**Nobody goes without a weapon (0.65.0, Jc).** `ARMED` in `run.js`: an unarmed player's box always holds one, with an empty slot 40 % of the ordinary boxes do and never more than two items come in a row, with five weapons 16 % (`dry.weapon` counts). An item with `needs` is in no box until the player has one of those weapons. Since 0.69.0 the road lays a weapon case ahead of a player without a weapon after 25 s of driving, and again after 45 s if it was missed, three a run (`FIRST_WEAPON`, `Boxes.leadDue`, `run.dropped`): before, the first one came after 109 s.
The boxes are models with a silhouette each (`tools/blender/loot_cases.py`, `assets/models/case_*.json` with vertex colors, `BoxView.load`; a drum until they are there), drawn 1.9 times their size under a column of light in their color; the one that is taken leaps up in front of the car and flashes (`BoxView.take`, 0.68.0).
**Weapons are found (0.61.0, Jc).** A run begins with five empty slots. `weapons/levels.js` (pure): five levels a weapon, level 1 as `WEAPONS` has it; `Arsenal.equip(run.slots)`, and `Arsenal.num(id)` for a weapon's numbers now (its level and the items). A case raises a weapon the player has, or brings a new one, which with all slots full takes the place of the lowest. Never read `WEAPONS` for what the player's weapon does.
**Crash and airtime cameras (0.86.0, Jc).** A blow that changes the player's speed by 15 m/s (`CRASH.hit`), or a weapon's by 5 m/s or 5 % of the hull, starts `CrashCam` (`Drive.checkCrash`, `stepCrash`, `endCrash`): 10 % of the hull goes, the car is thrown (`launch`, `s.hop`), nobody steers for up to 5 real seconds, nothing more hurts it and no bust counts. Only a blow over `CRASH.over` m/s (or a strong one from the side) turns it over. As soon as it stands on its wheels (`onWheels`, after 1.5 s at the soonest) the driver has it back where it is and as fast as it is (`drivable`, 0.91.0, Jc); one that lies on its side or roof is put on its road at 40 km/h. Either way 2.5 s of grace. At most every 14 s, never in the time attack.
Only a large jump, with 1.2 s of flight left and 2.8 m of air (`AIR`, 0.91.0, Jc), is watched from beside its landing at a third of the speed, the driver still at the wheel (`checkAir`, `stepAir`). `Drive.cut` says whether the lens is away from the driver. Both, the motion blur (`MOTION`, by the last frame's camera and the depth), and the vignette (from 90 km/h, over the map and in every shot) are switches in Settings (`crash`, `air`, `motion`, `vignette`). `tests/drive-rig.mjs` switches the two cameras off.
**Flying units come down (0.96.0, Jc).** An EMP that completes its lock on a helicopter gives `heliHit`, and `Heli.hit(time, kill)` throws it about (`spin`) or brings it down (`fall`, then `heliCrash` and `Drive.heliDown`: bounty from `HELI_WORTH`, coins, the wreck counter); a second hit while it spins does so at any level. The next one comes `HELI.away` s later. The carrier turns away with its cars at the first hit and falls with them at the second or a strong one (`Carrier.hit`).

**Police of heat 6 to 10 (0.95.0, Jc).** One new kind a level in `UNIT_KINDS`, each with its gear in `POLICE_WEAPONS`: ONI (`police-swat`, PULSE WAVE), RAIJIN (`police-gt`, an EMP lock all round, `burst`, and turbo), KAGE (`police-stealth`, lamps off until 60 m, jams the minimap, then an EMP; `rest` s between two jams, whoever does it), KABUTO (`police-apc`, `waitsAhead`, FLAMETHROWER), SHOGUN (`police-shogun`, one at a time, all of it in turn). The functions of the arsenal take a holder: the player, a racer and the police share them. The other kinds rise by tiers at 6, 8 and 10 (hit points, spikes), seen as push bar, roof pods and a red stripe (`bodies/police-tiers.js`, one instanced mesh a kind). `node tools/pursuit610.mjs` runs two minutes of pursuit at every heat from 6 on and counts attacks, hits and wrecks.

**Up to twenty helicopters (0.94.0, Jc).** `helisFor`: 1, 2 and 3 at heat 3 to 5, then 5, 8, 11, 15 and 19, and a carrier. `HELI_ROLES` in `src/police/gunship.js` (pure) says what flies in each place. From place 3 on (`Heli.ring`) they come out of the dark 650 m off and wait in a ring round the player (`ringSlot`); `shareAttack` gives two to four of them the turn to attack (`turn`, `place` in the queue behind the player), `keepApart` keeps the rotors apart. The **gunship** flies the hunter's brain with `GUNSHIP.loads` in turn: EMP missiles (it takes aim for 1.4 s with a clear line, `hs.aim`), mines, a strip. `Missiles` steps them: they turn slowly, so a hard turn at the last moment, a tunnel, a wall, a car between, STEALTH, JAMMER or a wave of the player's loses one; a hit goes to `Arsenal.missileHit`, the warning to `Arsenal.airLock`. Only the four nearest have a searchlight: the shader has no more beams.

**Grid races (0.93.0, Jc).** `src/race/grid.js` (pure) has every number (`GRID`), twelve starts (`GRID_STARTS`, found with `tools/gridsearch.mjs`: a first road of 1.5 km, or a field of 16 stands in its first corner) and `startGrid`; the race is an `ActiveRace` of `StreetRaces` with `grid` set, so HUD, finish, map and weapons know it. Stopped at the line, `F` opens `src/ui/grid-menu.js` (state `grid` in `main.js`): DUEL, GRID 4, 8 and 16, the route of each always the same. `stepLamps` holds the field and the Drive the car (out of gear, so that it revs) until GO; revs between 35 and 75 % of the redline give a clean start. `Drive.stepGridPolice` calls `PoliceDirector.raid` 9 s later and `gridHeat` leads the heat along the route up to the event's most. The best of each is in the store (`gridBest`), the start itself is `grid-view.js`.

**Stairs and passages (0.92.0, Jc), Kuroshio only.** `WALKS` in `kuroshio/design.mjs` (found with `tools/walksearch.mjs`), 28 roads with `def.walk`: `steps` or `lane`, surface `stone`: 10 stairways between two legs of a pass and 18 passages through the towns' blocks, a zebra at every mouth. The ground is a smooth ramp (`shapeChute`), the treads are drawn on it within 0.085 m (`walks.js` pure, `build-walks.js`, viewer `tools/walks.html`), and a car knocks a step at a time (`stepKnocks`). The player, racers and police cars take them, nothing as wide or heavy as a Rhino and no civilian; GPS never does. They took the place of the gravel shortcuts and chutes: of 42 are left three tracks (the lake, SUGI GORGE) and eight paved lanes, and of 25 jumps ten.

**The wallet (0.91.0, Jc).** What comes in and what goes out have a line each under it, alike in size and motion (`Hud.flow`): the sum slams in, jumps at every change, stays for as long as more comes (a pump runs by the frame), and shrinks into the wallet, which shows itself for it in a pursuit too.

**A battered car (0.86.0, Jc)** smokes and loses oil from 75 % of its hull down, by how battered it is (`leaking`).
**A hurt engine (0.96.8, Jc).** `s.damage` goes to 1 and no farther: the engine pulls 0.85 of its torque at three quarters and 0.55 at the end, and never stops, burns or blows up. From `MAJOR` (half of the engine or half of the hull, `ailing` in `strain.js`) steam rises where the engine lies (`fx.steam`, `ENGINE_AT` in `exhaust-fx.js` for one behind the seats) and the pipes cough oil and steam (`fx.coughs`), each cough with a drip on the road. One banner, ENGINE DAMAGED, and ENGINE WEAK by the speedometer say so. Only a hull at 0 is a wreck that burns.
**Drifting (0.86.0, Jc).** The hand brake begins it; on the throttle it lasts (`DRIFT` in `physics.js`): the wheel turned into the bend sets the angle, straight or against it the car comes round, over to the other side if held. What went sideways does not come back as speed.
**Keys as buttons (0.96.2, Jc).** A text names the action, `HOLD {interact} REFUEL`; `withCaps` in `ui/keycap.js` draws its key as it is bound, or the gamepad's button (`PAD_CAPS`) while `Input.usingPad`. Never write a key's letter into a text. Prompt, toast and a banner's second line take `{action}` and `\n`; one thing to a line, two lines at most in a toast. A menu's foot is `hints([[actions, what]])`. What the wallet, the HUD or the prompt shows is not said again.
**The HUD's size (0.96.6, Jc).** Texts and slots of the drive's HUD are sized in `calc(N * var(--px))` (`style.css`): a true pixel up to 1280 by 720, 1.3 at 1920 by 1080, 1.6 at 2560 by 1440. Never give a new one bare pixels. The minimap goes by it too, and the speedometer (`--dial`, never under its old width); both fit their canvas to what is shown (since 0.96.7).
**Japanese on signs (0.96.4).** The font comes in pieces, and canvas text does not wait for one: every character on a sign has to stand in `JP_TEXT` (`render/fonts.js`); `tests/sign-text.test.mjs` names the missing ones.
**When nobody looks (0.96.4).** A hidden page is silent in every state (`AudioSystem.hush`; the player's own pause of the music stays), a drive pauses when another window has the keyboard, a lost graphics context is no flight from the police, and in the menu `Drive.recall` reads what another tab has saved.
**Few words (0.85.0, Jc).** A banner or a toast is for what the player must act on or is paid for; what the police do to others, what the HUD already shows and advice are not said.
**A drive begins** inside the hideout nearest to the first gas station (`Drive.toHideout`).

**Engine weapons and oil poison (0.62.0, Jc).** Oil poison is gone since 0.86.0 (Jc): `strain.js` in its place. Nitrous near the redline (`STRAIN.revs`), a weak turbo and HEAT DUMP strain the engine; up to 55 % is forgiven, past it the engine wears for good (`s.damage`). Where this text says oil poison, read strain. `Arsenal._stepEngine` says once a step what the turbo, HEAT DUMP and OIL TRAIL do (`Arsenal.engine`); `Drive.stepEngineWeapons` hands it to the car (`s.push`, `s.tired`, a share of the torque). A turbo winds up, bursts to a top speed of its own (`_cap`), is cut off and leaves the engine tired. Two weapons since 0.65.0 (Jc): `turbo` (TURBO LONG) and `sprint` (TURBO SHOT, twice the push for a third of the time), one at a time. At levels 1 and 2 they are `sick`: three times in the wind-up (`COUGHS`, shared with the sound) the engine nearly dies, thick smoke and oil come out (`fx.sick`), and it catches in the last quarter; the burst is a long hot flame (`fx.turbo`, drawn by the nitrous' jets) and a wider lens (`s.blast`). `AudioSystem.turbo(phase, { seconds, sick, short })` is its sound. HEAT DUMP needs 88 C (a burst of the turbo heats the engine): it takes the engine's heat and the tiredness and gives a push and oil poison.
`vehicles/poison.js` (pure): `s.poison` builds up from a weak turbo while it winds up, from the nitrous (nothing any more with four nitrous items, `n2oClean`) and from HEAT DUMP; it burns with pale smoke, eats the hull down to 10 % at worst, and fades. A garage clears it. While it builds up the exhaust drips (`DRIP` in `drive.js`).
`OilSlicks.at` says how much oil, and `held` how long it stays on the tires: 1 s for a drip (less grip, no spin), a little more for a spill, 4 to 8 for OIL TRAIL, which spins cars out again and again (`Agent.oilSpin`) and takes half their grip (`oilUntil`) also after they have left it.
`run.burn` (OIL BURNER, 0.81.0) turns poison into torque (`s.smoke`, read in `physics.js`) and lets the engine's `damage` pay for it, 75 % at worst; an item with `oily` is in no box before `run.oily`.
**Weapons that grow with police heat (0.63.0, Jc).** CHAIN ARC (part of the EMP since 0.96.0) locks on all round and jumps on, a car a heat level; RADIO BURST is a circle that grows with the heat. `Arsenal.wanted` is the heat that counts, 8 at most.

**STEALTH (0.91.0, Jc; the weapon `ghost`, in GHOST SIGNAL's place).** While it lasts (`Arsenal.stealth`) whoever is not within `near` m of the player (18 at level 1, 13 at 2, nobody is from 3 on) loses them: `TrafficSim.veil` marks them `fooled`, and they follow a car that drives on along the road (`traffic.ghost`, `Drive.stepGhost`), do not see, bust or shoot at the player; helicopters are blind. From level 4 on that car is `shown`. Unseen (`Drive.veiled.hidden`), money picked up and wanted value count for 1.5 to 2.5 times. The car thins out to dots (`CarModel.veil`, `alphaHash`) under a shimmer.

**Weapons to the front (0.91.0, Jc).** PULSE WAVE (`_firePulse`) took SCRAP STORM's place, for racers too: a cone of 26 degrees each way whose air throws cars down the road and to the side they stand on, and clears the mines in it; its picture is three fronts that move (`run` in `warp.js`). FLAMETHROWER (`_stepFlame`, `Drive.stepFlames`) burns for as long as it lasts, ten times a second, and who caught fire burns on (`Arsenal.flaming`). The others' shockwaves used to hit nobody at speed: one starts only if it can still catch the player (`catches`), charges for 0.45 s, reaches 18 m, and goes off sooner when the player is about to get out of it (`letsGo`).
A shot gives back half of its cost at most, all sources together (`_landed`). At heat 5 with nobody clever at the wheel 9 of 10 scripted pursuits end in a bust with a full build and without one; with it they last 38 s instead of 30 and take twice as many police cars down.
**The bank keeps the run (0.65.0, Jc; from 0.51.0 to 0.64.0 it ended it).** F at a hideout changes neither weapons, items, boxes nor heat (`bankBounty`); since 0.82.0 it pays nothing either, it wipes the wanted value (below). Holding F there saves and quits to the menu (`canRest`, `Drive.leaving`); the heat is in the save too (`saveHeat`). A run ends with a bust, or by leaving a pursuit, through the menu (`settle`; it costs the heat too since 0.60.1, and a job left there the streak) or by closing or reloading the page (`chased` in the save, `payForLeaving`, 0.52.4, Jc). In the cooldown a hideout lets the player in and ends the chase (`slipIn`).
**Powerups by power (0.68.0, Jc, `tasks/P32-1-powers-with-punch.md`).** A box first decides how good (`RARITIES`; the light climbs the ladder on the left and locks), then what. A powerup has no rarity of its own: `POWER` says what each rarity adds to it, 1, 2, 3.5, 6 or 10, `run.stacks[id]` is the sum, and what it does follows `sat` (more and more slowly toward a top) or `less`.
A weapon comes at the level of its rarity, or goes up by `LEVELS_FOR`. `stat` and `more` are its words, with the numbers it will have. Every powerup shows over the map with its sprite and a bar, and jumps when it works (`Drive.procs`, `PowersHud`). An old save's items are turned into powers when it is read.
FORCE FIELD is seen on the car: calm cells, a ripple where it is hit, then shards, and it grows back from the ground. SUPERCHARGER is a push besides torque (`chargerPush`), and goes with the engine's condition.
**Prestige (0.65.0, Jc).** A car whose five garage parts are full can be raised in rank, 1 to 10, for 150,000 yen and 50,000 more each time (`raise`, `RANK`, `rankPrice` in `upgrades.js`; the last row of the garage's TUNING page): a little more torque, grip, brakes, armor, nitrous, weapon charge and tire life each, for good; nothing is reset. It is what the winnings are for. Yen still buys no boxes and no luck.
**An empty bottle is empty (0.65.0).** Nitrous that ran dry flows again from 15 % on (`NITROUS.relight`, `s.n2oDry`): over 180 km/h it fills by crumbs, and each crumb bought a whole step of push.
PHOENIX answers a wreck or a bust at 90 % (`riseAgain`): in 742 scripted chases none ended in a wreck. An item with `from` is only in a box from that heat. Revs that are none of the driver's doing harm no engine until they are down again (`flung` in `thermal.js`): a turbo in top gear, and since 0.52.1 wheels that catch the road after a spin or a jump in too low a gear, which blew one engine in six chases at heat 5. A driver's own downshift too far still does.
**Hideout doors (0.51.0, Jc).** `world/doors.js` (pure) and `doors-view.js`: the shutters are down as long as the police are on the player (`Drive.doorsShut`) and up when they only search; each has a box in the colliders that rises with it, a red or green lamp, and a red bar on the minimap's badge. A hideout with the player in it stays open, and a shutter still on its way down goes up again for a player on its yard (it jammed cars). The road beside a hideout does not count since 0.80.0 (Jc). Units shut in are given up by the usual rule once the player is 120 m away.
A key held since taking a job or banking does not give the job up (`giveUp`).
**The wanted value (0.82.0, Jc, `tasks/P36-1-second-playtest.md` Part B).** A pursuit's bounty is a price on the player's head, not income (`bank.carried`). From 20,000, 100,000 and 250,000 yen on one, two or three racers at a time come for it (`HUNT`, `Hunters`, `Drive.stepHunters`): `TrafficSim.spawnHunter` puts one behind the player out of sight, `Agent.hunts` makes it follow, ram and shoot, up to 330 km/h. None comes in a race, a duel or a job.
A hunter the player wrecks drops a quarter of the value as coins (60,000 at most), which is taken off it; one that is near the player's wreck, or touched them last, takes all of it (`claimWanted`). A hideout wipes it (LYING LOW). No banner announces one (0.91.0, Jc): the minimap's whole rim beats red, faster the nearer they are, with a wedge toward each (`drawHunted`). Hunters are red on both maps, at the minimap's rim when they are farther off.
**Heat to ten (0.82.0, Jc).** `HEAT_MAX` 10: from 5 on a level takes 80 s, and an escape leaves 5 at most (`HEAT_KEPT`). Every table of the police that goes by heat has ten entries; ask by `Math.min(heat, table.length)`.
**The loadout (0.82.0, Jc).** I (left stick on a pad) while standing in a garage, a pit or a hideout: the camera glides to the car's front, the cards say what each weapon and powerup does with the numbers it has now, and sell it for a quarter of its price (`PRICES`). A hideout offers four goods a day, never a BLACKLINE; `Run.nextDay` comes with every race, job and pursuit. Named goods are what yen buys, never boxes and never luck.
**Heat colors (0.52.0, Jc).** `heatColor` in `police/heat.js`: one color a level, pale gold to deep orange at 5 (ten are laid out), on the HEAT LEVEL banner (`color` of a banner), the minimap's rim and its N HEAT. `node tools/runbench.mjs` measures the odds.

**Floors beside a road (0.55.0, Jc).** Every pad (`ground.flats`: gas stations, lots, yards, lay-bys, breakers) climbs with its road (`Pad.rise`; before, only the pits did, and the lodge's yard stood 2.7 m off its road at one end): always ask `padHeight(pad, x, z)`, never `pad.h`, for anything not in its middle. A yard with a large building has a `level` in the design: from that line on back it is level. Buildings and stations climb by a slant, their walls stay upright (`lotFrame`, `padFrame`). Where a floor and a road both shape the ground it keeps below both (`carve`), or grass came through the floor.
**Crossings and edges (0.55.0, Jc).** `Road.bank` is how much a road leans to its left; `bankRoad` in `roads.js` sets it where a road meets a climbing one, so ask `heightAt(s, d)` with the distance `d` from the middle for anything beside it. Between two crossings that lie too close only the carriageways keep their height (`core`). A junction's patch is only seen from above (`faceUp` in `junctions.js`) and lies on the land where no road is (`Junction.hf`). A street that just stops has `Lane.out`, the last way off it (`lastWayOut` in `net.js`), and a board 8.5 m behind its end, on the fenced map only.
Since 0.56.0 a road that ends on one running through it is `cut` there (`ownEnds`; `onto` is which road that is): past it the through road alone says how high the ground is, and the ending road follows it whatever their priorities. A street that sticks out 3.5 to 10 m past a crossing where another goes on in its direction is cut back in the layout (`STUB`); shorter cuts lose the crossing its light. Whoever passes `Lane.out` turns round 10 m before the end (`TURN_ROUND`), and the last way out gives way to them.
Fences end where a strip between two roads gets narrower than 2.4 m (`cutTips`). Houses and machines keep off the posts of traffic lights, so pass `signals` to `scatterWorld`. A mesh with a matrix of its own needs `matrixWorldNeedsUpdate`, or `measure` in `world.js` takes its size where it is not and draws it from any distance.
Barriers and rails have a `rise` and are drawn as a slant (`slant` in `build-highway.js`); parking lots and yards have a `lean` (`leanAt` in `buildings.js`), breakers stand as deep as their lower foot needs. `placeLedgeRails` puts rails where a sidewalk ends more than 0.6 m over the ground beside it; `buildAreaField` in `fences.js` takes an open lot in whole when the fence would cut it.

**Street lamps (0.47.0, `tasks/P24-1-town-lights.md`, `P22-night-audit.md`), Kuroshio only.** About 3,000 lamps. Every town street has a row (`placeLamps`, `planRunPositions` in `scatter.js`: the crossings first, 9 m past each, then at most 34 m apart): warm white downtown (`WARM_LED`), sodium on the main roads, at their crossings, on the bridge and at every exit's nose, and small cold ones on every second utility pole in the back streets (`POLE_LAMP` in `poles.js`). Mountain and forest roads stay dark on purpose. Since 0.48.0 (`tasks/P25-1-night-leftovers.md`) also at all but 10 crossings with lights, at job places, lay-bys and dead-end boards. Signs are lit by the sun by day and by themselves at night; shopfronts come in four kinds (`shopfrontAtlas`).
Machines are placed before lamps and poles, which keep clear of them. The pools of light fall off smoothly (no bands), and the shine of a wet road is `gWet` in `psx.js`. It costs 1.2 to 1.9 ms a frame in town at night.

**What is drawn (0.37.0).** The picture reaches 1,500 m in dry air and 460 m in a storm (`airNear`, `airFar` in `weather.js`), the peaks and the towers farther; police and drivers still see by `fogNear` and `fogFar`. Four things pay for it, all in `World.update`:
what lies outside the view is left out by squares of 256 m (`addCut` cuts the large meshes, `cutMesh`); what is too small to be seen from its distance is left out (`SMALL`), and past 450 m a building keeps only its main parts (`PLAIN`, `mainGroups`); what stands behind a hill is left out (`Horizon`: the terrain's skyline round the camera by direction, against the top of each square);
and still groups are placed once (`PLACED`). Nothing near is ever left out by the hills, since its shadow may be in the picture. The hidden squares are checked by turns, not all in one frame. Haze takes the color of the sky behind it (`vAir`, `SKY_HORIZON_GLSL`), so nothing pops up at its edge; the ground is drawn to 1,500 m in a storm too (`land`), so that a hill in the mist is one whole shape.
All near trees are one `THREE.BatchedMesh` (`Stand` in `build-trees.js`) with its own choice of what is seen (`pick`), the far ones are cards. Around 125 m (`REAL_TO`, `BLEND`) both are there and share the picture's pixels between them, tree by tree, in their shaders (`uRealTo`, `sieve`); from 450 to 1,100 m the woods thin out to a third, each tree shrinking away at its own distance (`thinned`), and they end at 1,800 m. After the wide shadow map is drawn the world must be told to show the near trees again (`onMap(false)`): three.js lists what is seen before it draws the maps, and they blinked (0.38.0).

**Cars that break (0.25.0, `tasks/P13-2-fire-oil-and-parts.md`).** `vehicles/damage.js` (pure) keeps the player's `hull`, `dent` (seven parts, below) and `tires` ('ok', 'flat', 'gone' for each wheel) on the vehicle state: `crash` takes every hit's change of speed (nothing
under 2.4 m/s, a tenth of the hull for a wall at 120 km/h, all of it only at 160 m/s: `HULL`, 0.30.0), `spikeTires` the strip, `stepTires` turns the wheels into grip, drag and a pull. A flat driven over 17 m/s loses its wheel after some 400 m. Since 0.69.0 the pull is felt: hands off at 60 km/h a missing front wheel turns the car 12 degrees in 1.3 s, a flat 4, a rear one half as much, and the body jolts at every turn of a wheel that is not there (`SHUDDER`). Nothing mends by itself: a garage's lane (`Drive.stepGarage`), a pump, a tow or a bust does. At hull 0 the car is
`totaled` (`Drive.playerTotaled`): it burns 4.5 s, then the police have it or a tow truck takes it to the nearest garage. No revs and no nitrous kill an engine (0.96.8, Jc): see **A hurt engine**. `traffic/break-up.js` does the same for the traffic: `batter` dents, `breakUp`
crushes and takes one to three wheels off a car that is destroyed, hit at over 25 m/s or lies on its side or roof; `TrafficSim.takeBreakUps` hands them to `Drive.stepWreckage`, which throws the parts (`traffic/debris.js`, `debris-view.js`), spills oil and lights the fireball. The crushed look is a
vertex shader (`CRUSH` in `crush.js`, built in by `psx.js`): `aDent` an instance in the traffic, uniforms on the player's car; `wheelCode` packs the wheels for it and `wheelSag` tilts the car on the bad ones. Oil (`world/oil.js`, `oil-view.js`) takes up to 72 % of the player's grip and sends the traffic and the police
into a spin (`TrafficSim.slip`); it dries in 55 s. Smoke, fire and embers are one pool each in `render/puffs.js`, shared by `exhaust-fx.js` and `damage-fx.js`; the two nearest fires light the road (`TrafficRenderer.fires`).

**Damage where the car was hit (0.57.0, Jc, `tasks/P27-1-damage-where-it-hits.md`).** `vehicles/crush.js` (pure): a `dent` is seven numbers from 0 to 1 (front left, front right, rear left, rear right, left side, right side, roof), packed into the four of `aDent` and `uDent` by `packDent`.
`dentBy` in `damage.js` bends the part where the contact was (`spotOn`; it comes from `Colliders.at`, `touched` in `contact.js`, `Agent.hitAt`, `TrafficSim.playerAt`); without a place the direction of the push decides. Where a panel is pushed in the paint is scratched off too (`SCUFF`, 0.68.0). Up to half the damage (`1 - hull`, a unit's hit points, `Agent.worn`) nothing else bends and no part goes in past 65 %; from there what is beside it and the roof give way too, and a wreck is crushed all over.
Whatever sits on the body and is placed by the game must ask where the body is now: `CarModel.bent` for the player's car (tail glow, trails, headlights, `ExhaustFx._pipe` with the way a bent pipe points), `onBody` in `traffic/render.js` for the others. `crushPoint` is the shader's formula once more; change both, `tests/crush.test.mjs` runs one against the other.

**Shadows (0.31.0).** The key light (the sun, then the moon) throws shadows of everything that stands: `render/shadows.js` lays two maps round the player, 76 m at 2,048 pixels every frame, and 448 m at 4,096 with only what stands still (`movers`, the cars, are left out; the trees are their far cards, `showInShadow`). Since 0.37.0 the wide map rolls (`shadow-tiles.js`): it is a ring of 16 by 16 tiles of 32 m, a tile once drawn stays, and only the few that come into view are drawn, at most four a frame (`ROLL`); before, the whole of it was drawn again every 17 m, a jolt of up to 25 ms in the woods on an idle graphics card and up to 180 on a busy one. As the sun sinks a second sheet is drawn by the new light, a few tiles a frame, and takes over when whole; when the moon takes over from the sun the wide shadows fade out and in (`FLIP`). On the Tab map both spread over what its camera sees, and the wide one is drawn whole. three.js keeps one map a light, so the wide one is
a second light that shines nothing; `sunShadow` in `psx.js` reads both and replaces three's loop for directional lights when there are exactly two with shadows. `World.add` marks what is added (`shade`; `FLAT_LYING` takes shadows only). `skyLook().lightDir` is the key light's direction, never lower than 26 degrees (`keyDir` is the true one). The terrain
throws none, and neither do street lamps and the traffic's headlights: cars keep their faint blob for those. The player's headlights do (0.32.0, `setBeams`): one map of 1,024 pixels for the pair, seen from between them and without the player's own car, read by `beamShadow` for every spot light; about 1 to 3.5 ms more. SHADOWS under SCREEN FX turns them off. They add about half to the graphics card's time for a frame (measured in 0.31.0 on an RTX 4060 that other programs were using too).

**The map in the browser (0.30.0).** `world/world-cache.js` keeps the laid out map (`Ground`, the scatter, the fences' meshes) in IndexedDB (`lowbeam.map`, about 50 MB on disk). Its key is a hash of every file under `src/world` and `src/core` this page loaded, and of the
models' colliders, so an edit there needs nothing done. `packMap` leaves out functions and `unpackMap` gives the classes back: **a new class or a function inside `Ground` or the scatter needs a line there** (`tests/world-cache.test.mjs`). With a map saved, `main.js` builds the world behind the title (`buildWorld`), and a drive
starts at once. Settings, MAP LOADING: CLASSIC lays the map out every time and deletes the saved one.
Since 0.96.2 a shortcut in laying out the map must give the very same map: compare all of `Ground`, the net and the scatter with the release before by a hash. `Path.nearest` passes over samples that cannot be nearer, so the samples of a path must stay `step` apart at most. With the light pools on no geometry has a `bake` attribute (`noBake`).
In `tools/colab/look.mjs` a page script has `await size(w, h)` for the window and `await profile()`, `await profile('name')` for Chrome's processor profile.

**Roadside pits (0.30.0), Kuroshio only.** Besides the 12 garages, 19 small ones (`garage_pit`, `tools/blender/pit.py`; `PITS` in `kuroshio/design.mjs`, the ocean line's from `LOOP.pits`) stand where neither a garage nor a gas station is within 1,300 m, 2,000 m on the same carriageway of an expressway. There were 161, one every 20 s, until 0.91.0 (Jc: too many). They mend like a garage (`BAYS`), lie on
slopes (`slope` in `LOTS`: the pad climbs by `Pad.rise`, ask `padHeight`, not `pad.h`), and hide no better than a deck. A test drives every one of them.

**The takedown shot (0.28.0).** `render/takedown.js` (pure: `SHOT`, `shotPlaces`, `TakedownShot`) says when, how slow and from where; `Drive.startShot` looks for a free place beside the road the wreck slides along, `Drive.stepTakedown` runs the world slow with `coast` at the wheel and sets the camera after `rig.update`. `Hud.shot` puts up the film bars. The map screen ends a shot.

**Upgrades (0.27.0, `tasks/P14-1-garage-upgrades.md`).** `vehicles/upgrades.js`: five parts a car (`UPGRADES`), three levels, saved as `upgrades`. `tuned(spec, levels)` makes the spec the drive starts with; its `tune` (`wear`, `armor`, `bottle`, `charge`) is also on the vehicle state for `damage.js` and
`nitrous.js`, and `Drive` scales the skill charge by it. Compare cars by `id`, not by `spec`. Racers and police keep the plain specs. The garage's TUNING page buys them (`Garage.tryBuy`).

**Hiding and the engine key (0.25.0, `tasks/P13-3-hideouts-garages-hiding-spots.md`), Kuroshio only.** 51 hiding spots (`hide_*`, eight models, 10 of them by the ocean line), 10 hideouts and 12 large garages, all furnished, the garages and hideouts to drive through, the spots to back out of. `bayAt(lots, x, z)` in `world/lots.js` says which bay a car stands in (`BAYS`). `Drive.stepHiding` gives the strength the pursuit
divides its cooldown by (`Pursuit.hide`): 4 in a bay, 2.5 under a deck or in a hideout's yard, times 1.6 with the engine off, and 1 in a bay the police saw the player drive into. The evade bar gets up to 3 of it. The cooldown is 14 s and 3 more a heat in the open. G (`Drive.stepKey`) stops the engine: no lights, no sound, the coolant falls three times faster, and a
unit that is not on the player makes them out from 16 m (5 m in a bay); G or the throttle starts it in 0.7 s. In a bay no helicopter sees the car.
Every spot has one warm bulb at its back and what somebody left there (0.34.0, `inside` in `hiding_spots.py`): flat on the walls or in the corners, since only the walls are solid. The colliders are as they were.

**Right of way and who rams (0.33.1).** `SIREN` in `sim.js`: ahead of every unit after someone, civilians pull to the curb or hurry on (`giveWay`, five times a second), units do not brake for them (`yields`), go round them inside or beside their lane (`squeeze`) and shove aside whoever is still
in the way (`shoveAside`); only vehicles from 4 t up are obstacles. Units behind a racer went from half its speed to 70 % of it. Only kinds with `rams` run into the player on purpose, from heat 3: the Rhino and the Charger (`police-muscle`, the Rampart's body in police trim); all others keep `KEEP_OFF` behind the player.

**Pace (0.25.0).** `RACER` and `racerPace` in `sim.js` set how fast a racer goes, by the road's class; `stepPass` takes racers and chasing units over the middle of a two-way road; `spread` keeps free units out of each other's lane; behind a racer the first `CHASE_FREE` (10) drive free, the rest as a column, which now brakes for one that a crash slowed.
A unit of the pack stuck 6 s out of sight is taken away and another sent.

**Crossings (0.35.0), Kuroshio only.** `kuroshio/crossings.js` is written by `node tools/crossings.mjs` (a minute; run it after a change to the roads, lots or land, then bake the photo): `MOVES` bend the last 62 m of a street to the crossing its end belongs to, `LINKS` are roads across from a dead stop. What is left stays a T: the 60 stubs into turning places are gone since 0.90.0 (Jc: no dead ends). Where a road ends after a long straight (160 m on a main road, 400 m in a street) `kuroshio/deltas.js`, written by `node tools/deltas.mjs`, has a short road (`d-…`, `hw` 5.5) that leaves it before the end and swings into the other one, on each side where there is room: 27 curves at 20 roads. The tool says why the others have none (mostly an expressway's ramps, or a wide road that meets the other at a slant).
About 6 % of the junctions keep three ways (`tests/kuroshio.test.mjs` holds it under 8 %). `facing` and `betweenEnds` in `net.js` join two road ends across a through road; `endLight` puts lights there and at the T's of main roads. `pastEnd` in `roads.js`: a road says nothing about the height past its own end.

**Wide roads (0.83.0, Jc), Kuroshio only.** The sixteen main roads (`arterial`) have three lanes each way (`hw: 10.2, lanes: 6`; MINORI FARM ROAD stays at two), the streets of the city's districts and all crossing links two of 3.5 m (`hw` 7, `STREET_BASE`). SAKAMACHI, GYOKO and Hoshi's two towns keep 6: their streets lie too close together. Mountain roads stay at 6.4.
What goes with a road's width asks `road.hw`: lamps (`WIDE` in `scatter.js`), turning boards, gates and bridge towers (`wide` of a landmark stretches it along x, `stretched` its solids), breakers (`MAX_REACH` 24), road ends that face each other (`FACING` 12 in `net.js`). A deck's wall ends before a crossing (`MOUTH`), sidewalks open for all of a slanting ramp (`walkGaps`). At a give-way cars for different lanes leave together (`firstOut`).
**Four lanes (0.23.0), Kuroshio only.** Every two-way road has two lanes each way or more with a double yellow line down the middle (`laneAsphaltTexture(lanes, true)`);
the dirt tracks and the one-way ramps stay as they were. A right turn is made from and into the inner lane, a left turn from and into the outer one (`turnLane` in `net.js`); vehicles over 12 m keep off
the interchange ramps (`LONG_KEEPS_OFF`). After a change to the roads, bake the map photo again (`tools/mapbake.js`).

**How traffic steers (0.23.0).** Every car on a lane, civilian, racer or police, is steered to it (`steerToLane` in `sim.js`): the nose turns toward a point ahead and the car goes where the nose points, so a
lane change, a dodge and the way back after a knock are turns, never a slide, and a car that stands does not move sideways. `ex`, `ez` are its place off the lane. Only a hit by the player throws a car into the air (`launch(..., flies)`).
Since 0.24.0 no car turns tighter than its wheels let it (`maxYawRate` in `traffic/maneuver.js`), on its lane or off it. A turn at a junction is a circle between two straights (`arcTurn` in `net.js`), laid out for 6.5 m of radius to the left
and 11 m to the right (`TURN_WANT`; a lane's end begins its turn before the road does, `endAt`), and is taken at the speed its radius allows (`TURN_GRIP`). A car that has to go back, stands askew after a hit or has a wall before it turns round in as
many goes as it takes (`Agent.man`, `stepManeuver`): forward, back, forward, only where there is room (`roomFor`). A civilian held up for 4 s by a wreck backs off and goes round (`backOff`), a chasing unit that is stuck backs up (`watchStuck`).
**A police car on its roof** (`TOPPLE`): a hit by the player of 13 m/s or more, 5 of it sideways, puts one over. It lies there, out of the chase; a colleague within 130 m in sight comes and bumps it back up (`stepHelp`, `rightCar`), which hurts neither.
After 14 s without help it smokes, burns and blows up, and counts as the player's.

**Where the player looks (0.60.1).** `TrafficSim.watched(at, player)`: ahead, this side of the haze, nothing between. No patrol is made there within `SPAWN_MIN` (190 m, as near as a civilian may appear) and no unit or racer that is on its way out is taken away there; use it for any new rule that makes or removes a car. A lane that goes on in another one a little to its side (`runsOn`: a ramp's end, the joint of the two expressways) is no turn; who comes down a ramp looks ahead for its gap (`mergeSpeed`). A push on a car in a turn goes on top of the curve (`applyBody`, `shove`), since `a.s` is already where the turn ends.

**OKUYAMA and the farmland (0.24.0, `tasks/P12-3-mountains-and-farms.md`), Kuroshio only.** The northwest is a mountain region: five peaks of 445 to 530 m, snow from about 352 m, the wood ending at 345 m (`world/alpine.js`), UNKAI SKYLINE (4.8 km, open to the sea on one side),
OKUYAMA VALLEY ROAD (3.9 km) and SHIRAMINE PASS (3 km, ten hairpins), all four lanes; the onsen village OKUYU, a ropeway and a ski lift with moving cabins, a gorge river under two bridges, a shrine, a lookout, and a police station, garage, hideout and gas station of its own.
`build-range.js` is the coarse sheet of the peaks on the horizon, `uHigh` in `psx.js` thins the fog with height. The farmland round Inaho is about four times what it was: MINORI FARM ROAD (2.5 km), two field tracks, two hamlets, rice in four states (the flooded plots mirror the sky,
`mirror` in `psx.js`), tea, vegetables, orchards, greenhouses, a grain elevator and a roadside market. The data is in `kuroshio/design.mjs` (`SNOW`, `RIVERS`, `FIELDS`, `DROPS`, the terrain kind `alp`; a road takes `fence`, `wild` and `open`).

**Pursuit breakers (0.19.0, `tasks/P8-*`), Kuroshio only.** 45 lots beside the roads, 15 of them on the expressway (0.19.1) (`BREAKERS` in `kuroshio/design.mjs`, pads in `ground.aprons`) carry a scaffold, a neon
tower, a water tank or a log stack. The player's car at 12 m/s or more brings one down (`Breakers` in `world/breakers.js`, pure; `Drive.breakerEvent`): it falls across the road from
0.3 to 1.15 s, hits everything in its zone once until 3.2 s (cruisers and unmarked cars are destroyed, the heavy ones lose 70 %, credited to the player), blocks the police to
8 m/s until 25 s and stands again after 240 s when the player is 300 m away. In a pursuit it pays 4,000 yen, an infraction and a weapon bar; outside one a patrol that
sees it starts a pursuit. `breaker-view.js` draws them from `breaker.t` alone. The guard rail opens for a lot and comes back in from the fence over 24 m (`flare` in `highway.js`), and the fence tapers at both ends of a lot, so a car
leaves it at speed. Red triangles on the minimap in a pursuit and always on the map screen. Trees keep out of the
line to them (`hidesBreaker`). Every track over 700 m has a jump in its yard, and air time of 0.6 s or more earns nitrous and charge (`air`).

**Houses with a shape and a plot (0.70.0, Jc, `tasks/P33-1-what-the-playtest-left.md`).** Houses, townhouses, machiya, walk-ups, apartment houses and small blocks (`isHome`) have four to six designs a kind, both ways round, as volumes (`homeShape`). What is drawn, what is solid (`homeBoxes`, so one drives in under an upper floor) and the plot all ask it: never use a home's `w` and `d` as its walls.
A home's height is its design's (`b.h = homeShape(b).top`). `placePlots` fills the ground up to the sidewalk, clear of doors, posts and roads; small cars under the carports are parked cars. What is only seen from near by is the group `plots`, a mesh a square of 160 m, drawn to 280 m, without shadows. In the densest street it is 6 to 13 % more triangles and no more draw calls.

**The sea from the coast roads (0.69.0), Kuroshio only.** Along `SEA_ROADS` the wood is open to the sea for 540 of every 700 m where the sea is within 150 m (`SEA_VIEW` in `forest.js`). Shorter gaps do nothing: the driver looks ahead, not beside the car.

**Fences, woods and the map (0.18.0, `tasks/P7-*`), Kuroshio only.** The player stays on the roads, the dirt tracks and the paved ground: `placeFences`
(`world/fences.js`) draws the outline of all of it (a distance field on a 4 m grid, marching squares) as one closed line of wire net on the expressway, steel rail,
timber, farm fence or block wall, ending only in the sea or a building. A layout asks for it with `FENCED = true`. The boxes are 6 m high for the cars and
`sight` high for the police's eyes. A test floods the whole drivable area with a body 1.1 m wide and finds no way out; a new road needs nothing but to be in
the layout. Tracks over 700 m have a dirt yard to turn and jump in (`fences.yards`). The open land is woods of about 430,000 trees, most 11 to 20 m tall
(`forest.js`, `build-trees.js`), in stands of cedar, broadleaf and coast pine. City ground is paved only within `TOWN_REACH` of a street (`ground.pavedAt`), streets that ran past their last corner are cut back to it or
led on to the next road (`cutLooseEnds`), and the container pier (`APRONS`) is reached by FUTO-DORI and open to drive on. The map screen (Tab)
is the world itself (0.21.0): the camera flies from the car to straight above it with a lens of 50 degrees (0.30.2, `livePose`, `LIVE` in `ui/map-view.js`), so buildings stand and lean as from a helicopter; whatever is drawn over it goes through `worldToScreen` with its height (`MapLens`), so the see-through
road lines lie on the real roads. The world goes on at 12 % speed (`MapScreen.stepWorld`, `Drive.coast`), the car holding its road and speed and braking for bends and cars ahead
(`vehicles/road-hold.js`), so the flight back lands where the car is by then. Near enough, the markers are outlines round the real cars. Between 950 and 1,250 m from top to bottom it
gives way to a photo of the world (`assets/map/kuroshio.jpg`, taken by `tools/mapbake.js`; bake it
again after any change to the map) under the drawn roads, and the world is no longer drawn; the mouse is the crosshair, snapping to places and roads.

**Kuroshio fill (0.14.2, `tasks/P3-2-places.md`).** CHUO-DORI and MINATO-DORI have 3 m sidewalks; inside `CITY_HULL`
the ground between districts is built as midtown; 20 parking patches lie under the viaduct; the four hamlets have
their exact house counts, poles and one vending machine each; rice plots, terraces, tea rows and wind fans come from
the field landmarks (`world/fields.js` pure, `world/build-fields.js`). The old island has none of these.

**World.** The island (`COAST`, `inland`), terrain falling into the sea, a three-ring faceted ocean (`ocean.js`, `build-ocean.js`; since 0.68.0 with waves that show, the sky on it and a path under the moon: 12 m inner cells to 336 m, 48 m mid cells to 1,392 m, flat ring to 4,000 m, 13,248 triangles, depth bands, swell calmed near shore and flat on lakes, foam, moon/sun glints, harbor and bridge lamp smears, rain dulling and ripples, sea fog matching `SKY_HORIZON_GLSL`, camera far plane 3,400 m). Route 1:
two 3-lane carriageways (11 km each) with a median, barrier, rails, three toll plazas after the Shuto
Expressway's (each carriageway widening outward round the booth islands) and two 12 m viaducts (north-east, north-west). Before every exit a steel sign gantry
(`gantries.js`, Shuto style): one about 500 m out with the distance, one where the exit lane opens
with an arrow down to it, each with a green guide sign (出口 EXIT, or JCT onto the Bayshore and
Kurogane Lines; the place in kanji and romaji and the road it joins) beside the loop's own sign
(Route 1's hexagonal shield, 内回り or 外回り); 22 in all, their posts solid. The Bayshore Line with its own plaza and
junctions. Four avenues on overpasses with diamond interchanges; every ramp is a slip road. The
Kurogane Line, the city's second layer (`kuroganeLine` in `layout.js`): a 3.2 km elevated road, two
lanes each way, that leaves Route 1's inner carriageway west of the Harbor interchange, climbs north
over the port streets and the outer ring, runs 12 m above the middle of Kurogane-dori across
downtown and comes back to Route 1 east of it. Its four ramps are slip roads that turn a quarter
circle and climb to 6 m where they meet the deck, which eases from 6 m at its ends to 12 m (a lift
`floor`). The avenue, its junctions and the streets crossing under it stay on the ground; over the
avenue the deck stands on portal frames on the sidewalks (`portalOver` in `scatter.js`), elsewhere
on round piers. A concrete barrier runs down its median the whole way and on past each end into
the fork of the ramps. Traffic, racers and police use it, and a reset on any deck puts the car back on the
deck; vehicles over 12 m (the semi) never plan a turn onto its ramps or spawn on them, since a 16 m rigid
box sweeps past the edge of their quarter circle (0.9.43). Minato Toll moved to x -160 to make room for its south-west junction. Kuro Pass
(6.4 km, to 254 m). Kurogane City: frame roads plus about 400 generated streets in nine districts,
about 900 junctions paved as one patch each, the patch following each road's height and running along
an arm as far as the road it crosses stays under it, two junctions close together stopping half the
way to each other (0.12.51; `junctions.js`); a zebra crossing on every arm with a sidewalk and a stop
line across its incoming lanes, about a meter ahead of where the traffic waits, both set back clear of
a crossing road at a slant and left out where a zebra would reach another road's carriageway outside
the junction's pavement (`markings.js`), about 10,700 buildings in eleven kinds (towers to
houses, shophouses, walk-ups, townhouses, machiya, coin parking, warehouses), merged per 320 m cell.
About 1,000 vending machines on the town's sidewalks (`vending.js`), one to three together facing the
road, their fronts lit (a red, a blue, a white and a green design), each cluster throwing a small
cool pool on the pavement, solid, in one mesh. Utility
poles on the residential, port and industrial streets (`poles.js`; downtown and midtown are wired
underground): about 3,100 concrete poles 30 m apart on one side, with a crossarm, a transformer on
some, three power lines and two telephone lines sagging to the next pole as one-pixel lines. Blue
direction signs (`guide-signs.js`) on the avenues before the crossings where two avenues meet: the
crossing drawn as arrows, each way out labeled in kanji and romaji with the district or zone it
leads to (no place twice on a sign), never with a side street between the sign and its crossing.
About 120k instanced trees of nine species. Four Japanese gas stations (hanging dispensers, price
pylon, kiosk, pit bay). Twenty landmark lots with Blender models (nine stations on Gemini's `police_station`: two storeys, a lit canopy with the red globe, a roof helipad and a mast; Kitamachi, on Route 18 in the north, and Toge on the pass, and one in each of Ginza, Shinmachi, Minatomachi, Higashimachi, Hamacho, Higashi Kogyo and Nishimachi; the port's Futo is served from Hamacho's, ten stations with the HQ). Eighteen stakeout spots for the undercover cars of B5 (`world/stakeouts.js`: eight lay-bys on the avenues and coast roads, four shoulders behind Route 1's rail, three corners by the toll plazas, two side street mouths in the city, the foot of Kuro Pass; each off every lane, with a clear line to the road it watches, 80 m from a station, 250 m from each other); nothing uses them until the backend's part 3. Lights are per-pixel pools in seven
bands, street lamps as spot cones, each lamp within 1,400 m wearing a glow (a flare, `LampGlow`; off by
day, bigger and brighter in rain); about 13,350 lights. The arrays of still meshes are dropped once uploaded (`leaveToCard` in `world.js`): never read a scenery geometry after the build. World build about 6 to 8 s. A downtown view is
about 124 draw calls and 500k triangles.

**Cars and driving.** Eight cars with honest bars (`node tools/sim.mjs`; the order of each bar is the measured order, `tests/physics.test.mjs`, and Jc wants the first five as they are):

| Car | 0-100 | 1/4 mile | Top | 100-0 | Grip tarmac / gravel |
|---|---|---|---|---|---|
| Hayate RS-4 | 4.64 s | 13.10 s | 203 km/h | 34.1 m | 1.46 g / 0.81 g |
| Rampart 440 | 3.46 s | 11.44 s | 245 km/h | 36.5 m | 1.30 g / 0.61 g |
| Vespera GT | 4.20 s | 12.13 s | 293 km/h | 31.6 m | 1.59 g / 0.63 g |
| Tsurugi GT-X | 3.95 s | 11.46 s | 324 km/h | 33.6 m | 1.54 g / 0.69 g |
| Hikari 300ZR | 4.73 s | 13.13 s | 269 km/h | 37.4 m | 1.42 g / 0.78 g |
| Hachi 1600 | 5.02 s | 13.57 s | 216 km/h | 30.8 m | 1.67 g / 0.86 g |
| Senko RS | 4.06 s | 12.30 s | 267 km/h | 31.2 m | 1.56 g / 0.68 g |
| Suzaku RZ | 3.99 s | 11.82 s | 289 km/h | 34.2 m | 1.52 g / 0.69 g |

A stability hold (`HOLD` in `physics.js`, 0.23.0) brings back a car that turns more than it is steered or slides more than 0.1 rad, less on loose ground; the hand brake lets go of it, and that is how
to slide.
Engine rpm comes from the driven wheels (wheelspin climbs to the limiter); while the car spins (`state.spun`) it goes by
the pedal alone. Gearbox N, R, 1..n, auto or manual, any shift allowed: past 11,000 rpm (a money
shift) the wheels grab and a third of the engine is gone, mended in a garage or at a pump. Heat, over-rev and damage are real. Exhaust
flames, sparks and smoke. Every car's sliding tires lay skid marks that fade over 40 s, and a
hard slide trails pale smoke (`render/skids.js`, `skid-rules.js`, driven from `traffic/damage-fx.js`). Nitrous (`nitrous.js`, held on N, L3 on a pad): an 8 s bottle of 45 % extra
peak torque at half throttle or more, 0.6 to 4 s off 0-160 km/h; it heats the engine about 10 C a
bottle and wears it a little (4 % a bottle on a clean run). Its torque is not cut by the rev limiter,
so held through a gear it drives the revs 600 to 1,400 rpm past the redline, over-revving and
wearing the engine three to five times faster. A blue jet, a hiss, eight blue pieces up the speedometer's right rim; refilled at a pump (¥6,000 a bottle) once the tank
is full. The Hikari's headlights shine from its own pop-up lenses (`headSpots`). The light itself comes from 1.3 m over the lenses (`HEAD_RAISE` in `car.js`, 0.44.0): from their own height it only grazes the road, which stayed dark. What faces the lamps gets about a third of it (0.52.2, `SUN_LIGHTS` in `psx.js`): walls and signs burnt out white. Cameras chase, car, far, hood, bumper, cockpit (since 0.96.8, Jc, `chase` and `car` stand closer and `far` is the old chase; ask `rig.outside`, never for a name, whether the car is seen from behind); the cockpit camera sits where a driver's
head is and is solved per car so the road shows from about 8 m (11 in the low ones). The tail lamps run lit from dusk to dawn and in any rain (`tailLampsOn`),
with a red glow on each (the traffic's flares), off on a clear day and bright on the brake at any hour.
With them lit, from 100 km/h the tail lamps leave light trails, full at 180 km/h (Jc's long exposure
streaks, `render/light-trails.js`): a red ribbon from each lamp, in the lamp's own shape and size (0.32.0, `lensShapes`: two or four rounds, blocks, wide bars, the Hikari's one strip; the racers' too), that lives 0.4 s, about 20 m at full
speed, brighter while braking, thinned where it passes the chase camera.

**Car bodies (0.16.0).** No car is lofted in the game any more. The newest three are made by `tools/blender/run_hero.py -- hachi senko suzaku` (`hero_kit.py` has what they share; Blender without its window) and then `smooth_car.py -- --most=13000 hachi_1600 senko_rs suzaku_rz`, which thins them to 13,000 triangles. The player cars draw `HERO_BODIES` (`vehicles/models.js`, loaded
at boot by `loadHeroBodies`; a car whose file does not come keeps its loft): the models of C10 rounded by
`tools/blender/smooth_car.py <name>...` (Blender without its window: bevels and curves the paint and chrome, moves the lines, lamps and
plates with the new surface, writes `<name>_smooth.json` without normals), 5,800 to 14,600 triangles. The fourteen everyday cars, the
cruiser, the Rhino and the twelve racers are drawn by `vehicles/bodies/fleet.js` from a line of numbers each (`FLEET`; pure, about
4,000 to 4,700 triangles, 5 ms a car, no file to load): one shell with cut arches, pillars, lamps, grille, door lines and spoked
wheels, plus fittings by name (`extra`: bar, livery, pushbar, wing, scoop, flares, rails, and so on). The interceptor and the unmarked car
wear the Tsurugi's and the Hayate's bodies in police trim (`heroKind` in `traffic/bodies.js`), as do the player cars among the racers.
`kindModel(kind)` picks between them. The box truck, semi, bus, ambulance, fire engine and garbage truck are drawn by `bodies/heavy.js` since 0.59.0 (`HEAVY`; 4,500 to 10,000 triangles): rounded shells from outlines one over the other (`shell`) and small parts, `left` for what is on one side only; `wheelArch` in `fleet.js` cuts the opening over a wheel into the wall drawn before it. A color below zero in the traffic's instances means burnt: it blackens every part, not the paint alone (`psx.js`); the kei truck and the tanker by the fleet too (0.19.0). No vehicle comes from an outside file any more. Paint mirrors its surroundings (`gloss` in `psx.js`: the sky,
the horizon, the road and the nearest lamp; in the traffic scaled part by part, `GLOSS`, `aGloss`).

**Engines (0.36.0).** `engine-gas.js` (pure) simulates the gas in the engine sample by sample, after Firing Order by Meenic (MIT, the notice is in the file): cylinders with volume, pressure, temperature and mass, valves by crank angle, combustion, waves that run both ways through headers, collector, mufflers and tail pipe,
the plenum and the air duct, and a block that rings. The game gives it the speed and the throttle. The numbers of each engine (`gas` in `VOICES`, `engine-dsp.js`: firing order, header lengths, liters, cam, pipes) are what makes it sound as it does; after changing them run `node tools/engine-levels.mjs` and copy its `levels`. `EngineVoice` adds what is no gas (whistle, blow-off,
gears, damage, the limiter's stutter), a recorder's level control (`LEVEL`), and at low revs opens the sound with each firing (`felt`, timed by `GasEngine.thump`), so that the idle is felt. The player's engine takes 7 to 11 % of a core of the audio thread, the four nearest cars run at half the sample rate (`half`), 3 to 6 % each; `traffic-voices.js` names their `engine`. `node tools/render-engines.mjs` writes WAVs.

**The picture (0.16.0, `tasks/P5-1-picture.md`).** 4x multisampling, a five-level glow, a filmic curve and a color grade by the hour
(`grade` in `skyLook`: washed amber by day, cool darks and warm lights at night), a speed blur from 120 km/h that leaves the car sharp
and is half again as strong on nitrous. Surfaces (`tasks/P5-2-surfaces.md`) are filtered smooth and worn: patched asphalt with tar seams and wheel paths, worn paint,
stained concrete, soot under the sills, an autumn ground.
**The HUD in squares (0.38.0).** With the pixel picture on, the drive's HUD is drawn in squares too, one step finer than the world's (`hudCell` in `ui/pixel-hud.js`: half the world's pixel, two device pixels at least). The speedometer and the minimap are canvases with that few pixels (`hudBacking`; `Cluster.fit`), which keeps
their small print readable; the texts and lines are DOM and go through an SVG filter (`pixelFilter`: a softened picture, one sample a square, spread over it), set in `style.css` by `body.hud-px`. Anything new on the HUD needs a `bow-*` class or a line there. It costs about 3 % of the frames. Menus and the map screen stay sharp.
**The pixel picture (0.34.0)** is on by default (`fxOn('pixels')`, saved as `fxPixels`, so an old save's `fxPsx` says nothing; PIXEL PICTURE under SCREEN FX). The scene looks like about 360 lines (`pixelScale`: the canvas height divided
by a whole number, 300 to 450 lines) and the post pass works out one color for each big pixel (`uPixel`), in full color depth, so the glow, the blur and the vignette come in squares too; the HUD, the menus and the map's lettering are drawn over it and stay sharp.
**The distance is finer (0.64.0, Jc: as clear as Lethal Company).** The scene is drawn at 540 lines or more (`farScale`, squares of 2 canvas pixels at 1,080 lines) and the post pass reads its depth (`tDepth`, `uClip`): near the camera and in the sky it takes the big squares, from 26 to 40 m on (`FAR_FROM`, `FAR_WAVER`, uneven so that no line shows on the road) the small ones, and also wherever something near ends.
From 40 m on it brings out what differs from its surroundings and darkens a fine line where the depth jumps; 1 / depth runs straight over flat ground, so roads get none. It costs 0.6 ms at most on the graphics card, flickers no more than before in motion, and does nothing with the pixel picture off.
The 4x multisampling stays: it costs nothing at that size and keeps far poles, wires and fences from breaking up. Textures filtered smooth show square texels (`blocky` in `psx.js`, in the shader and not by the filter, which cannot do it together with anisotropy: up to 4 texels a block on
a surface that tiles, 2 on a picture, and never under 128 blocks across a tile); the others are nearest anyway, and all have mipmaps. RENDER HEIGHT counts only with it off. Vertex snapping, the dither and the 15 bit cut are gone. Rain streaks fade by the line count (`uLines`), a line being three canvas pixels wide.

**Instruments.** One speedometer for every car in every view but the cockpit: the original (`ui/cluster.js`), upright on a 300 by 400
canvas, the tach at the bottom right, the small gauges climbing an arc up its left side and over its top (`arcSpot`), the warnings as symbols
in a block of six at the top right, off the dials (`LAMP_BLOCK`); the nitrous runs up the right rim of the main dial (`N2O_RIM`), across from the hull's arc on the left (Jc chose this layout, 0.38.0). Since 0.45.0 the binnacle in the cockpit has live instruments too (`vehicles/dash.js`): `DASHES` is a style a car (dials, the Tsurugi's screen, the Hikari's 1984 tubes), painted on one canvas 30 times a second while the cabin is seen; `pods` are small round gauges on the dash, `ambient` a line of light under the pad. The dials light the cabin (`lamps` in `cockpit.js`).

**The driver's seat (0.58.0, Jc, `tasks/P28-1-cabins-dials-and-rounder-cars.md`).** Dash, binnacle, column and wheel are placed in the car's own frame, from the dash's lip and the belt line (`BINNACLE`, `WHEEL` in `cockpit.js`), never from the camera: before, the wheel hung from the picture with its top toward the driver and half of it out of sight.
The top leans away, the column comes out of the dash, the binnacle's hood runs out into the pad (`podArch`), and the dials are read through the wheel. Since 0.60.0 (Jc) the road comes first, and since 0.65.0 (Jc) the top half of the wheel is in the picture: `COCKPIT_VIEW` is the place the cabin is laid out for, `SEAT` puts the camera 18 cm behind and 6 under it and tilts it so that the wheel's hub is at the lower edge in every car (`seatCamera`); 54 to 64 % of the picture are free of the cabin, the dials whole over the wheel; `tests/cockpit.test.mjs` holds these rules, not places. The police row stands beside the dials there (`style.css`, `.no-dials`). The dials' canvas is painted by the processor (`willReadFrequently`): from the graphics card it held a frame up by 8 ms. The floor goes by the body under the seats, not at the cowl, where the front wheel arch lifts it.
The dials (`dash.js`) have a scale of their own a car (`top`, the redline), small marks, an odometer that counts what the player has driven in that car (`Drive.odo`, saved as `odo`, on top of `odo` in `DASHES`), four warning lamps (`warn`), a shift light in the Hayate, a clock in the Rampart and the Hachi; the Tsurugi's screen turns amber in a race and red in a pursuit (`Gauges.mode`). The HUD's speedometer stays one for all cars, as Jc chose; since 0.59.0 (Jc) it is hidden in the cockpit view (`Cluster.show`, `no-dials`), where only the damage and the tires stay in its corner, so every reading it has must be on each car's dash too (`tests/dash.test.mjs`).

**Cabins (0.34.0).** `CABINS` in `cockpit.js` is a line of colors and fittings a car: Hayate a rally tuner (toggle switches, radar detector, drilled wheel with a yellow mark), Rampart wood and chrome with a dial radio, Vespera tan leather under a dark pad, Tsurugi a screen with a map, Hikari a boxy 1984 dash with
a cassette deck, equalizer and a gold crown. All of it is built from one set of parts (padded dash, center stack, console, door cards, roof, wheel) in three materials, 3,600 to 4,900 triangles, about 0.4 ms. The light of the radio and the binnacle is baked into the vertices (`finish`, the `lamp` attribute). From inside the
body's own panels are dark trim (`gl_FrontFacing` with `crush` in `psx.js`), so its pillars are the cabin's; `sill` and `inset` cover what of the body reaches in. The camera sees the dash top, the stack's upper half, the wheel's and the roof; `tests/cockpit.test.mjs` keeps everything on the dash under the line of sight to the road.

**Motion and hits (0.17.0).** The body of every car rides on springs (`ride.js`): it dives, squats, leans and shivers on rough ground. The player's
wheels go light over a crest and grip less (`state.press`), the car turns in the air and a hard landing bounces. A hit rocks the car
(`jolt`) and over 7 m/s of lost speed lifts it. In the traffic `motion.js` does the same for the eye only, from what the sim says, and `Agent.hop`
(`tumble.js`) is a car in the air: from a hit over 6 m/s it hops, a wreck hit over 12 m/s goes over and lies as it lands; heavy
vehicles rock and stay up. Hits bulge the picture and shake the camera by the speed they take from the player (`impact.js`, `Drive.bump`), and rumble the pad.

**Undercover cars (0.20.0, `tasks/P9-1-undercover.md`), Kuroshio only.** Five of eighteen lay-bys (`LAYBYS`) hide an unmarked car, dark and on no map (`police/undercover.js`). A player who passes at 1.3 times
the limit, in a duel or ramming it, finds it behind them: the banner names the speed and the pursuit starts. In a pursuit it joins from the pool.

**Street races (0.22.0, `tasks/P10-1-street-races.md`).** Up to four at once since 0.33.1 (`StreetRaces.list`, the nearest first; `active` is the player's or the nearest): 8 s into a drive and then 12 to 30 s after each other, three or four racers race a route of 2 to 4 km that starts out of sight 220 to 430 m from the
player, or 600 to 1,600 m away while one is near (`RACE.far`), on the expressway and the main, valley, coast and mountain roads (`StreetRaces` in `race/street-race.js`, pure; `Agent.race`). None starts in a duel or a rally, two at most run beside the player's own pursuit (`RACE.beside`, 0.41.0), and one that is 2.6 km away ends unseen.
Racing cars go at `racerPace` with a rubber band, change lanes to pass, and take red lights and give-ways at 14 m/s when nothing is within 2.5 s. Patrols within 120 m
take them up, two at most. The map screen shows every route and each car's place; `__lowbeam.races.start()` starts one.
The player joins beside a racing car with H (0.23.0, `JOIN`): the HUD shows place, distance and gap, the minimap the route and the others, a checkered line stands at the finish (`race/finish-view.js`). The first three are paid by the
length (9,000, 4,000 and 1,500 yen a kilometer); 8 s off the route, or 40 s after the last one is home, and the player is out. Each rival goes for its own place ahead of or behind the player (`aim`, `pull`), so a slow driver wins about one race
in three and a fast one two (15 scripted races each, 0.39.0). Nobody jumps: until 0.38.0 a rival held up over 150 m behind was put back 65 m behind the player unseen; now it drives up to 52 % harder (`chase`, `far`) and comes back by road or not at all.

**Quiet roads and duels (0.44.0).** After 35 s with no racer, race, patrol or chase within 500 m (`EMPTY_TIME`, `Drive.stepEmptyRoad`) the next street race starts near the player. A racer 15 s off the race's route is out of it. A duel against a rival who is wrecked or gone is won (full prize if the player hit them in the last 6 s, half if not), hits cost gauge to whoever drove into the other (`duelHit`), walls cost the player's, and a duel that is dropped says DUEL OFF. Only a racer going the same way can be challenged (`nearestRival(..., true)`).

**Racers with the police behind them (0.24.0, `tasks/P12-2-racer-chases.md`).** 40 s into a drive and then 70 to 140 s after each other a chase starts out of sight, 260 to 520 m away (`WorldChases` in `race/world-chase.js`, pure; `Agent.chase`):
one to three racers at a heat of their own, 1 to 5, with 3, 6, 11, 19 or 30 units (`CHASE.units`), one level up every 45 s, for 70 to 150 s. The first ten units drive free round the racer (0.25.0), the rest follow as a column on the lanes (`stepColumn`), which costs little: 1.4 ms a step in all.
A unit left 330 m behind goes unseen and another joins behind the racer, so the pack stays near its number (28.9 of 30 on average in the test); its units may outrun their own top speed (`closingTop`). Cars that wait at a line with the chase stuck behind go for the first gap (`pushedUntil`), and racers do not panic.
Since 0.85.0 (Jc) these units have eyes: one within 60 m that sees the player speed starts a pursuit like a patrol (`quarry` in the director's units, which counts for nothing else), and then the nearest three to six turn on the player (`turn`), one more every 3 s from within 45 m (`TURN`).
A unit that crawls for 2 s more than 55 m behind while the racers race on is given up (`CRAWL`): gone if unseen, else a patrol that drives home, so the pack does not block the road.
They end busted, wrecked or escaped. Ramming a unit at 6 m/s or driving over the limit within 30 m of the pack for 6 s turns the last three units on the player; one that runs into a standing player is not the player's fault. Stopping the racer pays 4,000 yen times the heat. In the player's own pursuit (0.41.0) one comes every 12 to 35 s, with a smaller pack (`CHASE.beside`, 3 to 12 units, so that the frame time holds), and only on the player's road ahead of them: behind lies what the pursuit has wrecked, and racers that began there got stuck in it. Its racers keep some 140 m ahead (`keepNear`) and are given up 320 m behind.
At heat 5 one runs within 450 m for 63 to 78 % of a pursuit (0 to 4 % before), if the player stays on a road with room ahead.
`__lowbeam.chases.start(5)` starts one.

**Courier jobs (0.41.0).** `race/job.js` (pure: `CARGO`, `JOB`, `JobBoard`, `jobPlaces`) offers up to four jobs at a time in rings at the front of the garages, hideouts, gas stations and open yards within 2.6 km; F takes one, the GPS leads to the green ring (`race/job-view.js`, a beam that fades as one comes near), and stopping there pays by what is left of the cargo.
Shop windows break by g over `JOB.bears` and by bumps, tuna spoils by the minute, a sealed crate brings the police at heat 2 on the way, a customer's car pays by its hull (and costs 15,000 yen as a wreck), a hot car begins at heat 3 and goes to a hideout. Nothing is handed over in a pursuit. A job pays 4,000 yen and a rate a kilometer; clean jobs in a row (80 % left) pay up to 1.5 times as much; saved as `jobs`.
For the two car jobs `Drive.borrow` puts the player into another car and keeps their own as `Drive.own`; `giveBack` brings it back as it was, also after a bust, a tow or a wreck. Whatever holds on to `this.car` through a step must look again after `stepJobs` and `stepPolice`. No race, duel or time attack starts during a job. Holding F while standing gives it up. The GPS comes back once the player drives off from a delivery that could not be made (`nearDrop`); the bay a hot car stood in hides nobody.

**Giving way (0.20.0).** A right turn waits for oncoming cars (`Link.yield`), side roads that face each other take turns (`mouths`), a clear give-way is still rolled up to at 5 m/s, a driver who
waits grows bolder, the lights hold both sides red for 2.4 s, the expressway's two ends have lights (`endLight`), a civilian stuck for 25 s is taken away out of sight, and no car passes
its line before the lane it goes to has room (`roomAtEnd`, 0.20.1).

**Traffic.** About 38 civilians of twenty-two kinds (the ambulance, fire engine, garbage truck and limousine since 0.10.39, all rare; the executive sedan, kei van, four-wheel drive and coupe since 0.10.43) around the player with IDM following, lights,
turns following cubic curves inside junction patches (0.9.34), exits, blinkers and lane holds; wrecks; a blob shadow on the road under each car within 160 m (one
draw call, black at 90 % by day and 45 % by night); lamp flares and headlight beams; a blinking
indicator flares larger and the three nearest throw a small amber pool. The traffic lights are seen:
at each of the 962 lit crossings every way in has a Japanese signal (`world/signals.js`), a pole on
the far left corner with an arm over its lanes and a horizontal head (blue-green, amber, red from the
left), its lamps following `lightState` on the traffic's own clock with a glow on the lit lamp near
the camera; about 2,300 heads at 961 of the 962 crossings, the poles solid (a pole under a deck ends under
its slab, and every pole keeps 0.6 m from the edge of every lane and of every curve a car takes through a
crossing, at its own height, `drivePaths`; a way in with no such corner has no pole of its own), made in `main.js` once the Drive has its traffic net
(`Colliders.addCircles`). Every car the player hits
answers by mass, the same contact rules as the player's car (`vehicles/contact.js`): a kei car is
thrown, a bus stops the player. A hit under 18 m/s closing (0.9.20) knocks a car off its line: it slides on
its tires (the sideways slide dies at 0.75 g, the driver brakes, the spin settles), hazards off, and
drives on from its lane within about a second (0.9.21). A civilian with the player or a racer closing
fast from behind moves over into a free lane, or speeds up when boxed in, and honks; a harder hit, or a car stranded off every lane for 6 s, is a wreck, which
slides at tire grip (0.7 g) until it stops. Every agent is a solid body in every mode (`drive`,
`knocked`, `wreck`, `parked`): `collideAgents` resolves overlap between any two agents by pushing them
apart along the contact normal in proportion to inverse mass; a hit below 3 m/s closing speed nudges
without knocking (0.9.22). Obstacle tracking in `leader` accounts for wrecks and parked roadblock units
across sibling lanes: a car brakes to an equilibrium stop 6 m before a roadblock and, where an adjacent
lane remains open, changes into it instead; a player ram over 6 m/s restores player momentum and punches
through (0.9.23). Knocked roadblock barriers flatten and lie flat on the road, damping their slide quickly with no yaw spin, faded barriers are hidden from PursuitView (0.9.34), and barriers and parked units do not count against the civilian spawn target (0.9.32). Knocked cars and moving wrecks hit the other traffic, so
one hit can push a car into the next. A car off its lane
(a wreck, a police unit driving free) hits walls, barriers and posts like the player's car: pushed
out, its speed into the wall taken, spun by an end hit, a unit losing hit points by the hit. Civilians in drive mode are solid against the world too (`collideWorld` runs in `drive` mode: overlaps pushed out along contact normal and speed into wall zeroed, continuous contact > 1 s brakes and waits, 0.9.35; ramp taper links and toll island protections eliminate clips and carriageway departures, 0.9.36), and turning civilians follow cubic Bezier curves inside junction patches (0.9.34). Civilians answer the player's driving (`traffic/manners.js`): passed on their left (the wrong side,
traffic keeps left), cut up close ahead (they brake too), crossed at speed while they wait at rest,
or knocked aside, they honk with their own horn (a kei car's high beep, a truck's air horn). In a
pursuit, cars within 45 m of the player or of a chasing unit panic: they brake to a crawl, edge
toward the curb, screech if they were moving and maybe honk. The traffic refills everywhere: before
0.9.79 no civilian spawned while the street racers were short, which far from Route 1 was always.
Five street racers on
Route 1 cruise at 200 to 260 km/h, look ahead up to 280 m (or 4 s of travel), apply emergency braking
up to 9 m/s² down to a leader's speed when unable to overtake, weave cleanly using safe lookaheads,
and maintain 140 m clearance on spawn (0.9.23). The Hikari is among the racers (rv-hikari, 0.9.39). The six nearest racers within 260 m leave light trails from their tail lamps as the player's car does (0.10.40). Their bodies are under Car bodies above.

**Trees and depth (0.17.0, `tasks/P6-3-trees-and-buildings.md`).** A tree is a trunk with limbs and a crown of leaf cards (`foliageAtlas`, alpha test, normals out of the
crown, darker inside), four shapes a species, most 11 to 20 m tall (0.18.0, `tasks/P7-3-forests.md`); past about 125 m a cross of two cards painted from the same shape. The still trees are placed once (`freeze`). Buildings carry piers,
ledges, balconies, stairs, eaves and a set-back ground floor on the road side, at most 0.6 m out below 4.5 m.

**Street level (0.13.12).** Four facade textures (`windowTextures(kind)`): `wall` blocks, `wallBand`
ribbon windows for towers and half the downtown offices, `wallTile` shophouses, walk-ups and half the
midtown offices, `wallFlat` apartments. Town blocks, towers and apartments have a 4.2 m ground floor on
their road face (shop front, shutter, garage door or lobby), and flat roofs over 9 m a parapet and a
water tank, lift house, air units or billboard. Sidewalks are pavers with a tactile strip
(`sidewalkTexture`), the city's open ground is old asphalt, and the strip beside a deck is concrete.
Greenery (`placeGreenery`, both maps, placed last): zelkova or ginkgo every 16 m on the downtown and
midtown arterials with planters between downtown, hedges before every other residential house, pots by
one shop door in three, and grass, pampas and bamboo beside country roads; only trunks and planters
are solid; tufts sink into the ground by 90 m, pots go past it.

**Time of day.** For now the game plays from sunset to night (Jc, 0.17.0): Settings offers `EVENINGS` (`ui/weather-setting.js`), the default a clock
that runs from 17:24 to 23:12 in a quarter of an hour and stays there, or sunset or night standing still, saved as `time`. Dawn, day and any hour
are still in `render/daylight.js` (`__lowbeam.time('day' | 18.5 | 'cycle')`). `skyLook(hour, cloud)` gives the dome's colors, the fog, the hemisphere and key light (the sun
by day, the moon by night, whichever is brighter), the stars, and how bright the lamps and the lit
windows are (`uLamp`, `uWindows`: street lamps, shops and windows are out by day and come on at dusk,
the lamp lenses, shop windows and canopy lamps dim to 12 % (`lit` materials), the lit windows go out
below a quarter of the night's lamp; headlight pools and flares keep 30 %). The dome is a shader (`SkyView`) with banded clouds, a sun and
a moon that cross the sky, a glow round the sun, the twilight's orange on the side of the sky the sun
is on (the west at dusk, the east at dawn, deep blue on the other) and the town's glow on the horizon at night. The world
applies it each frame (`World.stepSky`).

**Weather.** Changing by default (0.20.0, `WeatherFront` in `render/weather.js`): a drive starts dry, and now and then clouds gather for 22 s and a shower of a random strength
falls for one to three minutes, about a quarter of the time in all; the road dries over 80 s (`World.wet`, apart from the rain level `World.weather`: grip, the shine and the tires' hiss
go by `wet`). Settings also holds it at clear, drizzle, rain or storm (`SKIES`, saved as `sky`; `__lowbeam.weather('storm')`). The weather sets the cloud cover (a few wisps when clear, a solid grey
sky in rain: the stars and the moon go out, the sun dims, the sky and the fog turn grey). A level from 0 to 1 sets how wet the roads are (`uWet`: roads, lanes,
shoulders, sidewalks, zebras and stop lines darken and every street lamp throws a bright, stretched
reflection toward the viewer along the road), how far the haze closes in (1,500 m dry, 460 m in a storm for the eye; 420 and 230 m for the police's and the drivers' sight),
and how many one-pixel rain streaks fall in a box round the camera (`RainView`, up to 3,200, placed in
the vertex shader, leaning back with the car's speed, and not drawn under a roof: a bridge or
viaduct deck, a gas station canopy or a toll plaza canopy, from a 64 m grid of roof heights round the
camera, `rain-cover.js`, refilled in about 3 ms every 9 m of travel). Rain affects grip (tarmac grip falls to 85 %, 0.23.0), sound (rain bed, patter, roof drumming, wet tire hiss, 0.9.31), traffic (civilians drive 12 % slower, brake earlier, follow further back) and police (sight scales with fog to 82.1 m, helicopter searchlight to 70 %, unit grip to 75 %, 0.9.33). One draw call; a reflection reaches only
as far as its lamp's light pool (about 15 m), not the whole way a real one would.

**Races.** `RaceEvent` with three kinds: the duel (Tokyo Xtreme Racer gauges, challenge with H), the
Kuro Pass rally time attack (the car is held on the line until GO, 0.48.2; gates, splits, medals, pace notes, ghost, F at the start line), and the
police pursuit.

**Police.** Most Wanted's loop, run by `PoliceDirector` (pure, tested as whole chases). A patrol
with a clear line notices the player within 60 m all round, and wears an amber mark over its roof (and
an amber blinking arrow on the minimap) while it does; the detection bar (`Heat.attention`, in the
orders as `detect`) fills over 1.5 s of speeding or racing in front of it and drains 1.5 s after no
unit sees the player. Two speed traps in a row (the cameras' share does not drain), ramming a unit or
shaving past one within 3.8 m at more than 22 m/s relative (`NEAR_MISS`) starts a pursuit at heat 1
or at the heat the police still hold. While no pursuit is on, a patrol that sees a street racer
speeding sometimes takes it up (`TAIL`): lights and siren on, driven like a pursuit with the racer as
its target, for up to 45 s; the racer pushes on 15 % faster, and a chase passing the player can
draw them in. Heat climbs a level per 150 s of pursuit, and 0.06 of one per infraction (0.23.0; 90 s and 0.12 before), stays after an escape and
cools a level per 120 s of quiet, and a bust wipes it. Chasing units see 150 m on a clear line
(scaling with the fog to 82.1 m in a storm; buildings and the hillside block it); searching units only in a 60 m cone ahead or 25 m round (notice radius scaled to 85 % in a storm).
Units take the lanes by the shortest route (U-turns included), drive straight at the player when
close with a clear line (`stepChase`), aiming at a delayed and smoothed target estimate (delay >= 0.18 s,
tau ~ 0.4 s per unit by id, so sudden player steering reaches them softened; 0.9.24). A unit's yaw rate is capped
at latGrip / speed rad/s (8 m/s² lateral grip, falling to 6 m/s² in a storm, 0.9.33), braking into corners when the desired turn exceeds grip. A free
chasing unit scans its forward corridor for traffic, wrecks and parked units, decelerating to stop without contact;
it drives flat out only when its path is clear and it is behind the player, matching player speed within 30 m and
shoving from heat 2. Every unit has hit points (cruiser
100, unmarked 80, interceptor 120, Rhino 260) and loses them to every hit, by the player, other cars
or a wall: the square of the closing speed times its share of the crash (`unitDamage`), so a Rhino
shrugs off what hurts a cruiser and a pillar is worst. Below half hit points a free unit wobbles slightly on its
aim (0.15 rad, 0.6 Hz sine, phase by id), its top speed falls smoothly from 100 % to 85 % between 50 % and 25 % HP,
then smoothly to limp speed (70 %) below 25 % with no step; at zero it is destroyed: a dark burnt wreck in
flames (`traffic/damage-fx.js`), its bar and siren dead. Since 0.13.5, only a unit destroyed within
4 s of contact with the player's car (2 m/s closing or more either way) or within 4 s of being hit
by a car the player knocked or a unit that touched the player in the 3 s before counts as a player
takedown (`destroyed`): its kind's bounty is paid into the pursuit (¥5,000 to ¥20,000), it is
counted as taken out, heat and an infraction are added, and it is removed from the pool permanently.
Any other wreck is reported separately as `selfWrecks`: it still burns on the road, pays no bounty,
adds no heat or infraction, plays no flash, banner or takedown sound, and returns its slot to
`assigned` (`unitRecycled()`). Player takedowns within 2.5 s of each other share one banner
(`takedownBanner` in `director.js`): `COP TAKEN OUT`, `DOUBLE TAKEDOWN`, `TRIPLE TAKEDOWN`, then
`COPS TAKEN OUT xN` with the summed bounty; the white flash fires at most once every 1.2 s at 60 %
strength after the first in a combo. The director maintains an assigned pool for the pursuit (10 at heat 1, 20 at 2, 35 at 3, 50 at 4, 60 at 5,
raised as heat climbs; 0.9.25), decremented only when a dispatched unit actually spawns (0.9.27; failed
spawns leave the pool alone). Destroyed units are permanently gone from the pool. Since 0.13.1 (P1-2),
`roster` sizes are 3, 6, 8, 11 and 14 for heats 1 to 5, backup interval falls from 1.5 s at heat 1 to
0.6 s at heat 5 (resupply batches stay at 1.5 s), and a pursuit opens with two units at once. Only
active non-parked units within 450 m straight line (`ROSTER_RANGE`) count toward the roster; chasing or
searching units beyond 450 m for 4 s out of view are recycled back to `assigned` (not `lost`), while parked roadblock units, deploying resupply cars and cars
going home keep their own rules. In Round 2, chasing units within 150 m hold `SWARM_SLOTS` around
the player (two rear bumper, two door, two front for units already ahead, rows behind at 9 m steps
three abreast), assigned tier-first by nearness with hysteresis, clamped laterally to the
carriageway, with staggered heat-4+ door/bumper ramming (1.5 s every 4 to 6 s, never all at once).
In Round 3, two outer row slots at `-9 m, +-4.1 m` ride beside taken bumpers on wide carriageways
(`hw >= 5.0`) ahead of the 3-abreast rows starting at `-18 m` with explicit slot tiers and
multi-pass promotion so nearer freed slots fill within 1 s.
In `stepChase`, chasing police follow overlapping chasing police at 3 m plus 0.25 s of headway
directly (without IDM `1 - (v/v0)^4` inflation) and leave the legacy player-bumper IDM check to
unslotted units, while civilians, parked units and barriers keep the careful rule; chasing-unit
hits keep push and spin but take 10 % HP (`POLICE_HIT_SCALE`) without knocking under 12 m/s closing,
and wreck hits cost 35 % HP (`WRECK_HIT_SCALE`). Beyond 20 m on the same or linked road, units aim
along the road path (~0.8 s lookahead, tightened within 60 m for lateral fan-out) plus clamped slot
offset, steering around static shapes (toll plaza islands), slower traffic, and wrecks or burnt
units looking 3 s ahead (`WRECK_LOOK_TIME`) toward the side nearer their slot, braking for a wreck
only when neither side has room (`wreckBypassSide`). Units closing faster than 8 m/s on their slot
brake smoothly at up to 6 m/s2 (`ARRIVE_CLOSING`, `ARRIVE_DECEL`). `bendSpeed` uses 10.5 m/s2 dry
grip (`CHASE_BEND_GRIP`, 7.875 m/s2 in a storm) for chasing units (yaw-rate cap stays 8 m/s2), and
`takeEvents()` reports `bendTicks` and `bendSlow`. From heat 3, `closingSpeed` replaces the 15 %
rule: past 60 m behind a unit may reach player speed plus 12 m/s at heat 3 and plus 20 m/s at heats
4 and 5, capped at 1.35 times its kind's top speed, blending back between 60 and 30 m; within 60 m
straight-line distance, `holdingSpeed` guarantees at least player speed plus 3 m/s up to 1.25x
(heat 3) or 1.35x (heats 4 and 5).
**Where one sees them (0.68.0).** They keep up from heat 1 (`CLOSING_BONUS`, `CLOSING_CAPS` and `HOLD_CAPS` in `director.js`, by heat): at 209 km/h and heat 1 a police car was in the picture 13 % of the time before, about 60 % since. The places at the player's doors are filled first, the bumper's lie 11.5 m back, outside the chase camera; a door with no room beside it, along a rail, is given to nobody (`DOOR_ROOM`).
Who is ahead on the same road waits for the player, for eight seconds of driving at most and never for one who stands. Below heat 3 nobody boxes the player in from the front (`BOX_HEAT`).
**A player who stands is arrested (0.68.0).** `stopFor` lets units stop 6 m away from any side (`ARREST`); nobody rams below `BUST_SPEED`, and what crashes into a player who stands, or stood a second ago, is nobody's takedown. It takes 10 to 23 s.
**Losing them (0.42.0, `tasks/P19-2-chase-rules.md`).** Out of sight the evade bar fills in 6 s and 2 more a heat, a place to hide up to three times faster; after 15 s of pursuit no unit joins while the player is out of sight, and otherwise one every 3 s. In 74 scripted chases at heat 3 to 5 before that, one got away by driving; heat 5 still wants a hiding place.
HIDDEN xN shows while evading too. Bounty at risk keeps the nearest hideout at the minimap's rim. Only a hit of 2 m/s or more on a unit that still drives pays (100 yen a m/s).
Since 0.44.0 calls that were still waiting are dropped while the player is lost (`lost` in `Dispatcher.step`), nothing is dropped from the air then, and the resupply clock no longer counts as being seen. A car that is boxed in is told which key frees it (`BOXED IN`).
**Why they are after you (0.44.0).** The `start` event has a `why` (`Heat.cause`, `hitWhy`, `provokeWhy`), and the PURSUIT banner says it in words (`START_REASONS` in `drive.js`).
**The dispatcher was asleep from 0.20.0 to 0.39.0**: `Drive.start` made a new director and the dispatcher and the drop planner kept the old one, so units came by the plain patrol rule, often in plain view, and the pool never ran down. `start` now renews the director in place; never replace `drive.police`. Chases tuned by feel before that were thinner.
`Dispatcher` (`src/police/dispatch.js`) dispatches from a station when its road to the player is 350 m
or shorter (and always for resupply batches); otherwise it joins on a lane near the player, rotating
through behind (80 to 200 m back, or 80 to 110 m on one-way expressways above 40 m/s, spots under
120 m strictly outside `VIEW_HALF`, starting at closing speed from heat 3 or player speed plus 5 to
10 m/s below heat 3), side road or ramp ahead (150 to 350 m on, lane speed) and oncoming ahead on
two-way roads (lane speed) or ahead on one-way expressways (120 to 450 m ahead where occluded or
beyond fog, 60 to 75 % of player speed, about one join in three below 40 m/s and half above 40 m/s),
taking no station stock and checking spatial braking and `hitWorld` clearance (`spawnClear`) for
both `behind` and `ahead` joins. No
unit spawns closer than 120 m ahead/side or where the player can watch it (inside `VIEW_HALF`, clear
line, within `fogFar`). A failed bay spawn keeps the call queued and restores station stock. When on-scene
units fall to 2 or fewer with the pool under 5 while the player is in sight, a 60 s resupply clock
starts (`RESUPPLY_TIME`): one car is held on the player (`keep`), no patrol is pulled into the chase
(`recruit`), and the road stays empty until 0:00, when the nearest station sends 25 % of the heat's
baseline pool, one car every 1.5 s from its bays, with a `reinforcements` event carrying the count
and the station's name. The pool rises by that count. No new clock starts until the whole batch has
landed, and a chase that ends stops the clock without refilling the pool. `pursuitView()` in
`drive.js` reports `assigned`, `byKind`, the clock's `resupply` seconds (null otherwise)
and `heliFuel` ('low' under 15 s of fuel, 'leaving'
once a helicopter breaks off to refuel) to the HUD.
**The transport helicopter (0.49.0, Jc; before, a winch lowered one car).** `police/carrier.js`, `carrier-view.js`: two or four police cars are clamped under its belly (`LOADS`: by heat and by turns, from four cruisers at heat 3 to four strong cars at 5; `LIVERIES`: white, dark blue, black and red).
It comes from behind over a fast player, swoops down over the two lanes 60 to 95 m ahead and lets go a row at a time (`Carrier.release`); the cars fall 5 m, each to the middle of its lane (`stepFalling`), and are chasing units from the moment they touch the road (`spawnDropped`, one `dropped` event and one `unitSpawned()` a car).
On viaducts too, but not under a deck, by a sign gantry, a junction or a toll plaza (`runningClear` in `dispatch.js`, which looks 2.9 s on, to where the cars touch the road). With a slow player or in bends it drops them ahead, facing the player (`planDrop`, `onDropRoute`). It comes in a pursuit from heat 3 while cars are left in the pool, never in a resupply minute, a rally or the first 15 s (`DropSchedule`), and gives up after 24 s without a gap; the next one then comes 12 s after it is gone instead of 40 to 60 (0.52.3, Jc; `CARRIER.again`, `DropSchedule.missed`).
It keeps its cars if the player turns off meanwhile (`runningLost`). Civilians within 6 m of a landing (and past 60 m from the player) fade out; `rotorSound` and `policeMarkers` know it.
**Helicopters since 0.24.0** (`tasks/P12-1-helicopters.md`): in a chase none ever stands still (16 m/s at least). The first and the third are hunters (`hunter.js`, their own model `heli_hunter`): low over the road they overtake the player and lay a line
of five to seven stun mines (`Arsenal.addPoliceMine`), always leaving a lane free, then bank away and come round again. The second is the spotter with the searchlight. A mine falls only while the helicopter is over its lane (`HUNTER.under`, 0.81.0), and carries the height of its road (`floor`): ask the ground with it, never with the player's height. From heat 4 a run by the leader is a spike strip (`hunter.load`, `police/air-strip.js`, `Drive.airStrips`), drawn with its curtain of light by `PursuitView.setAirStrips`. How they were before, where it still holds: Helicopters (`helisFor`): one at heat 3 from the
HQ's roof, two at 4, three at 5, the backup two flying in from over the west and east hills and leaving
the same way (`sky`); each holds its own station on the player (`HELI_SLOTS`: behind, ahead on the
left, wide on the right) so their searchlights cover different streets. Each helicopter has 100 s of pursuit fuel
(115 s total, `heli.js`); at 15 s left it breaks off to the nearest of the three police stations
(HQ, Kitamachi, Toge, each with a pad via `helipadOf`) to refuel for 40 s, returning if heat warrants
(0.9.26); its tank refills when parked at home, and its pad returns to basePad once refueled (0.9.28). Searchlights lose sight under decks and behind dense building blocks, and reach 70 % as far in a storm (133 m, 0.9.33). While no player pursuit is active,
a patrol tailing a street racer may summon one helicopter, with player pursuits taking precedence. The five landmark
garages repair everything at pump prices without selling fuel or nitrous. From heat 4 a
roadblock of two or three units (Rhinos at 5) parks across the road 250 to 400 m ahead out of sight,
with a spike strip in its gap (half of them at 4, all at 5; Gemini's model): a parked unit stays
immovable against impacts up to 6 m/s closing speed, moving and knocking only when hit harder (0.9.22);
the wheels that cross it go flat until they are mended (above), and those of up to four cars of the traffic, whoever drives (`TrafficSim.spike`, `flatTop` in `break-up.js`, 0.26.2). Out of sight: evading, cooldown (faster in hiding, above), escaped with the bounty carried as the wanted value (`race/bank.js`, x1 to x3 for escapes in a row), which is never the player's money (0.82.0, below). Stopped with a unit within 12 m
for 5 s: busted, the fine (`fineFor`: 10,000 yen a heat level since 0.42.0, what the player has) taken and the car towed to the
nearest police station. The banner says so for 5 s (the only word of it since 0.33.1), then the units go home; `rapSheet` keeps the totals, units
destroyed among them. The pursuit
HUD (`ui/pursuit.js`, since 0.25.0 after Jc's sketch, `tasks/P13-1-hud-and-skills.md`) has no boxes: a ring round the minimap (`statusRingState`: a red left half BUSTED, a green right half ESCAPE, the heat's progress in orange inside with N HEAT, one blue
circle over all of it in the cooldown, HIDDEN xN with the strength of the hiding place, white to amber detection before a pursuit); over the speedometer the bounty, the kills in a red hexagon and the time as minutes, seconds and hundredths; since 0.81.0 beside the kills, each in a hexagon, what is coming, ready and on scene (`TALLIES`, `layoutPursuit().tally`); over the skills the police row by kind and the
resupply bar. An icon is in while its kind has units in the pursuit, on camera or not (0.85.0, Jc), its count pops and glitches, a helicopter low on fuel wears a yellow pump that turns red as it leaves (`heliFuel`, `lostKinds`, `risenKinds`, `iconStep`), and the clock and bar run with `resupply`. The HUD shows only on the drive screen; elsewhere it is `hide`-den and keeps what it knows (0.60.1). Events (a pursuit, a heat level,
a roadblock, a unit taken out, escaped, busted, a damaged engine, a duel) are banners (`bannerer` in
`ui/menus.js`) that slam in, hold and leave, ruled by tone; those that come together take turns of 1.2 s at least; a unit taken out also flashes the
screen white, jolts the camera and plays `audio.takedown()`. The markers
follow the A13 contract. The four units are Gemini's models (cruiser, unmarked
car, Rhino, interceptor). The unmarked car also flashes in its rear window (`rearStrobes`, 0.69.0). Light bars flash
red (left) and blue (right) in Most Wanted's quad pattern and the four nearest light the road, the
walls and the player's car; the three nearest are heard (wail, yelp up close, hi-lo in a roadblock,
with Doppler; a unit taken out winds its siren down over 1.8 s); the nearest helicopter's rotor thumps by distance; a pursuit is the intense music mood.

**A weak turbo shows it (0.68.0, Jc).** Each of its three coughs throws the needle about by some 1,600 rpm and puts out a black cloud that swallows the car.

**Weapons.** The player finds them (above) and carries up to five: EMP (from level 2 on it spreads to cars near its target, and it takes helicopters all round), shockwave, stun mine, turbo, oil trail, heat dump, radio burst, stealth, pulse wave, flamethrower and jammer (9 s: police see 60 % less far, no EMP or shockwave at the player), on 1 to 5 (also Z, X, V, B, T, and the D-pad up, down, right and left and X on a gamepad, where no two driving actions share a button), shown as
five lines on a shallow arc at the bottom center in every view (`skillArc`). Since 0.82.0 (Jc) racers also have turbo, oil and jammer, with softer numbers than the player's (`RACER_WEAPONS`). Each street racer carries two for life (`racerKit`, by id) and uses them on
a player who duels him or, for 25 s, one who rammed him at 4 m/s or shot him (`Agent.hostile`), and on the police that chase him (`RACER_WEAPONS`); one attack at a time charges at
the player, from police and racers together. Racers and police fighting each other pays and heats nothing. The five nearest armed cars within 70 m wear a tag with their weapon (`armedTagInfo`), blue for police, violet for racers. Pure rules live in `src/weapons/arsenal.js` (`Arsenal`), visual curves and HUD helpers in `src/weapons/look.js`, and the pure game bridge in `src/weapons/bridge.js` (`buildScene`, `earnScene`, `applyEarn`, `applyEffects`, `applyPlayerMotion`). Driving feeds `NitrousEarn` (`src/vehicles/nitrous-earn.js`): bottle fill and burning from `state.n2o`/`state.n2oOn`, oncoming driving on two-way roads only (lane tangent against car heading over 90 degrees), oncoming near misses within 2 m side to side at over 30 m/s closing (once per agent per 3 s), drafting from the nearest same-direction agent ahead in line, and the player's own unit hits (`TrafficSim.playerHits`) and takedowns (`destroyed.length`); `amount` refills the bottle when not burning and `charge` fills the shared 3-bar weapon meter (starting at 1). The weapon actions fire on the press only. Player weapons work in or out of a chase (agents within 130 m, swarm slot roles from `SWARM_SLOTS`); police weapons (heat 3 unmarked EMP, heat 4 front-slot stun mines, heat 5 Rhino shockwave) run only in a chase. Effects: `stall` throws cars into fits (0.66.0, below) with `barOn` and `sirenVoices` off; `push` and `slow` knock units (returning chasing units to `drive` once settled); `damage` routes through `sim.hurt()` with `playerHitAt = sim.time` so kills pay the player; `heliBlind` masks `Heli.spot.sees`; `playerStall` scales throttle to 0.4 and cuts nitrous without touching steering or brakes; `playerPush` and `playerSlow` run through `applyPlayerMotion` with finite clamping so they never leave `NaN`. `WeaponEffects` renders pooled bolts, arcs, shockwaves, mines and sparks on `world.root` (at most 5 draw calls, returning camera bumps to `rig.bump`); `WeaponsHud` renders in the HUD layer on the `drive` screen only, displays the player's bound keys via `keyLabel`, projects the locked target's midpoint for the reticle (hiding behind the camera). Weapon audio is `AudioSystem.weapon`, `item`, `empLock` (below), and alternating 880/660 Hz police lock warnings. `arsenal.reset()` runs at drive start and after a bust. `window.__lowbeam.weapons` exposes `{ arsenal, fire(slot), charge(bars) }`.

**The air bends (0.66.0, Jc, `tasks/P31-1-warp-spasm-and-tire-crew.md`).** Shockwaves, mines and EMP hits push the picture outward round a ring that runs through the world (`Warps.add`, by `WeaponEffects.fx`): the post pass works out where each point of the picture lies from its depth, shifts it by its distance to the ring and pulls red and blue apart. It costs nothing while there is none. A shockwave is nothing else since 0.68.0 (Jc): no ring, no dome, only dust off the road; with WARP under SCREEN FX off a thin ring stands in for it.
**Mines explode (0.68.0, Jc).** They lie in the road and go off under whoever drives over them, the player's as well as the helicopters': a small blast with earth, a push and damage.
**An EMP breaks the driving (0.66.0, Jc).** `stepStalled` in `sim.js` runs the fits of `spasmFor` for as long as `stallTime` lasts: engine dead, throttle stuck (up to 1.15 times the speed it had), brakes locked, or only the wheel jerking; every one pulls to a side. In the last 0.6 s the car straightens out and its bar flickers. The hit counts as the player's (`playerHitAt`), so a car that then wrecks itself within 4 s pays. The player's own fits are short and milder (`playerFit`, `Drive.stall`).
Since 0.81.0 (Jc) `playerEmp` says what gets through of the player's throttle and wheel while `Drive.stall` runs: dead, coughs, back bit by bit, each part shorter with TIRE CREW.
**An EMP breaks the picture (0.68.0, Jc).** Arcs crawl over the body it hit for as long as it is stalled (`skin.js`), filaments run through the air, and round each car the picture itself tears into bands (`Torn`, eight at most); a hit on the player tears all of it. The ribbons face the camera that draws them: in the slow shot `Drive.placeShot` puts it there first.
**A ghost one sees (0.68.0, Jc).** The ghost car of STEALTH (from level 4 on) peels off the player's and drives on in the lane beside it at first, bright at its edges, with two copies, trails and a light on the road, then breaks up in slices. It is `Drive.ghost` and `traffic.ghost`; `resetWeapons` ends both.
**TIRE CREW (0.66.0, Jc).** An item: flat tires fill up, lost wheels come back (as flats first), and an EMP's hold and the tiredness after a turbo are shorter, all by its power (`mendTires` in `damage.js`, `Arsenal._recovery`).

**What is heard from where (0.67.0, Jc, `tasks/P31-2-sound-overhaul.md`).** `heardAt(d, seen, size)`: whole within 8 m, 13 dB less at 100 than at 10, nothing at 700; duller with every meter; behind a building, a hill or a deck (`Drive.soundClear`, asked once a sound) less than half as loud and muffled; it comes late by the speed of sound and with more of the room. Blasts, crashes of others, their shots and sirens all go through it: give `audio.blast`, `impact` and `weapon` the distance and `seen`, never a loudness of your own.
Blasts come in kinds (`car` three, `tank`, `small`, `heavy`; `blastKindOf`), never the same take twice in a row. A car blows up in one of five ways (`CAR_SHAPES` in `traffic/blasts.js`, 0.68.0), put together anew each time, and each sounds the way it looks (`SHAPE_BODY`).
**Heard in a pursuit (0.68.0, Jc).** `AudioSystem.makeRoom(db, seconds, t)` turns the engine, the sirens, the wind and the music down for what happens; where several ask, the most counts. Every new sound that has to be heard asks for it. The boost of the weapons' sounds is whole in a pursuit and a third of it otherwise (0.69.0); the tunes duck the music and the engine with gains of their own (`musicTune`, `engineTune`), the turbo with `musicDuck` and `engineIn`. `tools/mix.html` measures it over a chase (`?only=` for some).
Weapons, items and the case have samples of their own, all shaped noise after the table in the brief, no bare waves. The town has no hum any more, only far noise; a sign or a vending machine hums within 14 m (`Drive.humDist`) and crackles now and then. `node tools/render-weapons.mjs` writes WAVs.

**Cars that touch or pass (0.38.0).** `audio/contact-samples.js` (pure, noise written sample by sample, no sine waves) has the crash (a slap, the weight behind it, metal that folds in jerks, glass that falls after a hard one, grit from a wall), the scrape (a loop that catches and lets go) and the air of a passing car (stereo: from ahead in the middle,
past on one side, its wake lower and unsteady behind). `contact-sounds.js` plays them: `AudioSystem.impact(speed, { pan, on })`, `rub` every frame with what the car slides along (`Drive.rub`, from `Colliders.slide` and `TrafficSim.rub`) and `pass`. `PassBy` tells of a pass before it happens (`passLead`), so that it is loudest as the car is level; before, it began then.
`node tools/render-contacts.mjs` writes WAVs.

**Audio.** Synthesized engines per layout (flat-four, V8, V12, straight-six) in an AudioWorklet, tire
and gravel noise, impacts, ambience, the pass-by whoosh scaled by relative speed, the engines of the four nearest
cars (`traffic-voices.js`: each kind in a voice class, kei buzz, sedan, six, van, diesel truck, bus,
V8, flat-four and racer, its revs from its speed through a gearbox, its firing note Doppler shifted
and panned, with its tires on the road; `TRAFFIC_LEVEL` at 0.32, tires at 0.2, horns at 0.25, 0.9.27),
exhaust pops (fuel that lights up in the simulated pipes, on lift at high revs
and on upshifts past 85 % of redline; `crackle` and `bang` in `engine-dsp.js`, `exhaust.js`), recorded tracks
from the folders in `assets/music/` (a folder is a playlist and plays for the moods it is given: Chase for
the police chase, Chill for the drive and the menus, LeisureRacing for a race and the pass) in five moods
(`menu`, `cruise`, `intense`, `mountain`, `pursuit`) with crossfades and a swell that follows the speed:
silent below 30 km/h, full at 75 (60 on the pass). The tracks come from `assets/music/tracks.json`: drop a
file in a folder, run `npm run music`, and set the folder's moods in the JSON if it is a new one. Each
mood deals its tracks from a shuffle bag (the first track is a surprise, none comes round before every
track has played), a pursuit cuts in at once and a mood no folder plays for falls back to the nearest
(`MOOD_FALLBACK`); with no list the synthesized tracks play. The player sets the
music in Settings (the right half, the MUSIC tab; `ui/music-panel.js`): `OPTIONS` in `soundtrack.js`
(vocals, shuffle, lock one folder to play alone), each folder's switch and the moods it plays for
(`rolesOf`: a song follows its folder unless it names its own), previous, next, pause and a click on any
song (`MusicPlayer.previous/skip/pause/resume/playId`, `state()`); the settings and the marks on songs
that have a singer are saved under `music` in `localStorage`. The player adds songs or a whole folder with
the browser's pickers; the files are copied into IndexedDB (`lowbeam.music`) and played from object URLs,
never uploaded, so they stay in that browser (and are the player's own to license). A pause stays through
the modes until resumed. What breaks is heard since 0.26.0 (`damage-sounds.js`: pure rules `fireHeard`, `wheelsHeard`, `wrecksHeard`, and `DamageSounds`, which plays them; `AudioSystem.damage`): it watches the state's tires and key itself, the Drive gives it the fires, the sliding wrecks,
`audio.blast` and the parts that strike the road (`Debris.takeHits`). Blasts, pops, leaking air and panels are noise written sample by sample (`damage-samples.js`, 0.26.1), without sine waves, which rang. Police sirens (three voices, a
square and a saw through a band-pass, panned, muffled in the cockpit) and the helicopter's rotor
(`siren.js`; `node tools/render-engines.mjs`, `node tools/render-sirens.mjs` write check WAVs). Rain audio
(`rain.js`, 0.9.31): filtered pink noise bed following weather level, stationary car patter fading with speed,
roof drumming under canopies and bridges from rain cover (bed suppressed 88 %), and high-frequency wet tire
hiss on the player's car and passing traffic.

**The first drive (0.52.2).** `FIRST_WORDS` in `drive.js`: four short messages in the first half minute of a new save (keys, jobs and map, races and skills, police and bank), never in a pursuit, counted in `told`.

**UI.** Title, main menu after ulolTris (0.53.0, Jc: slanted tabs DRIVE, GARAGE, SETTINGS, CONTROLS, each with its bars; car, paint, gearbox, weather, time and three volumes change right there, with the car on the open right side: `Garage.aside`), settings, controls and pause in the same dress since 0.54.0 (`menuHead` in `menus.js`; `--lit`, `--unlit`, `--soft` in `style.css` turn dark on the amber bar in focus; the HUD is hidden behind the pause menu; the garage is drawn under its own night, `Garage.night`, whatever the sky of the last drive), a loading screen with a slanted bar (`LOAD_STEPS` in `menus.js`: every step the world names and how long it takes; the bar is a `transform` transition so that it goes on while a step blocks the page), garage, settings (transmission, render height, the weather, the time of day, the screen effects with PIXEL PICTURE among them, audio channels, and on its right half the music player or the help, as two tabs), controls with key rebinding, pause, Tab map with GPS waypoint
routing, a 220 px minimap after Most Wanted's radar (the sea and the lake in blue, grey roads, the
places as round badges, hiding spots only while the police want the player; police cars as small chevrons flashing red and blue, grey on
patrol and amber while watching, each with its sight as a red or blue cone fading with distance and a
white ring when it sees the player; helicopters by kind, their rotors turning: a red hunter, a white spotter with its light's glow, a blue carrier with two rotors, `ui/heli-icon.js`), area names with their Japanese names, F3 stats. Screen effects (`ui/screen-fx.js`, each a toggle
under SCREEN FX, on by default): a vignette closing in from 120 km/h
(full at 260) and a slight radial blur from 200 km/h (full at 300), the last two in the post pass.
Two typefaces only (0.23.0): Michroma (`Lowbeam Display`, the Eurostile kind) for everything in Latin letters and digits, `.heavy` for bold, and M PLUS 1p for Japanese.
The HUD is bowed inward like a visor (`body.hud-bow`, the `.bow-*` classes, toggle CURVED HUD) and moves with the car (`ui/hud-motion.js`, toggle HUD MOTION): the speedometer, the map and the skill bar sway to
the side a little in bends (never up, down or tilting), tremble over 0.8 g and shake with every hit; the texts (`rest`) go along with about a third of it.

## Open work and known issues

- Civilians driving on their lanes are checked against the static world and follow real turning curves (B4, 0.9.34 to 0.9.37): 0 clips and 0 off-carriageway samples across 34,111 samples in `tools/clipbench.mjs` (down from 15 clips and 10 off-carriageway before B4), and collision dimensions of all twenty-two civilian kinds match drawn models. Since T-01 (0.10.48) the bench also has 0 stalls and 0 world wrecks, and the placement audit 0 findings: the toll plazas widen their carriageways round the booth islands (`RoadDef.widen`), the Kurogane Line's portals keep their legs out of the Ginza cross streets, and a car leaves for an exit ramp 30 m before it lands on it.
- The soundtrack is Jc's own folders now (14 tracks: Chase 3, Chill 6, LeisureRacing 5); the generator
  prompts and lyrics in `docs/music/flow-prompts.md` are for more. The music player in Settings is in
  (0.10.30). `audio.stinger` marks an escape and a bust (0.20.0). Still to come: the vocal flags of the built-in tracks
  (the Japanese ones read as instrumental until marked VOCAL in the player), `tasks/C8-soundtrack.md`,
  `tasks/C9-music-player.md`.
- Frame times are known from one desktop only (an RTX 4060 with nothing else running, 2026-12-24, 1080 lines of canvas,
  pixel picture, driving at 180 km/h; graphics card and processor, medians): woods 3.1 and 4.2 ms, the expressway by the city 3.8 and 4.6, downtown 3.5 and 4.6,
  Kuro Pass 3.3 and 3.4, the coast 1.1 and 2.7. That is up to 1.7 ms (card) and 1.5 ms (processor) more than 0.36.0, which saw 420 m far. With another game
  on the card the same places take three times as long: measure on an idle one.
- The game is not published. Shipping it to GitHub Pages is the last milestone (`docs/DESIGN.md`
  section 12), done by hand once, not on every commit.
- Town streets are capped at 10 % over 10 m (W-01, 0.12.53: the worst is 9.80 %); the Route 18
  ramps climb at 6.5 %.
- The Kurogane Line joins only Route 1's inner carriageway (the outer one would need ramps flying
  over the loop) and has no ramps down to the city streets yet. City greenery waits for G4.
