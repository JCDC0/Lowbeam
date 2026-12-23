# P12-3: A mountain region and a wider farmland (0.24.0, Opus lane: design and build)

Jc: "add a mountain region and to expand on the farmland region, city and island is ok". You design it and build it; this brief sets the frame. Leave the city, the port, the expressway and Hoshi island as they are.
Read `docs/agents/ARCHITECTURE.md` (Conventions, Two maps, Verification), `P1-5-design.md`, `P3-2-places.md`, `P7-2-fences.md`, `P7-3-forests.md`. The map is `src/world/kuroshio/design.mjs` (roads with `points` and `elev`, terrain shapes, landmarks, hamlets, lots, zones), `layout.js`, `terrain-shape.js`.
Look at `assets/map/kuroshio.jpg` first: the whole northwest (x -3700 to -900, z -3700 to -1600) and the west (x -3800 to -2600, z -1600 to 1200) are empty forest without a road.

## 1. The mountains: OKUYAMA (奥山)

Need for Speed Rivals' alpine north, in Japan. The empty northwest becomes high mountain country:

- **Land**: a range with three or four distinct peaks, 380 to 520 m, ridges between them, deep valleys, rock faces; above about 300 m the trees thin out (larch and low pine, then none) and above 360 m snow lies: white ground on slopes under 40 degrees, rock on the steep ones, a soft edge by noise. Autumn color below. The far sea cliffs stay.
  Mountains must be seen from the expressway and the city as the horizon: check the fog and the far plane, and draw a distant outline as the coast has (`build-ocean.js`, distant coast strips) if they are out of reach.
- **Roads**, 11 to 15 km of them, four lanes like every two-way road (`hw: 6.4, lanes: 4, lines: 'lanes'`), joined to the present ones in at least three places, no dead ends:
  a pass road over the saddle with 10 or more hairpins on one side and long fast bends on the other; a ridge road, high, open, with the drop beside it; a valley road along a river with two bridges. Grades up to 9.5 %, hairpins of 22 m radius or more at the middle line (the semi keeps off by itself where a rule says so). Two or three dirt tracks between them with yards, as the others have.
- **Places** (at least six): an onsen village in the valley (15 to 25 houses, steam), a shrine with a stair and torii at the pass, a ropeway with two stations, its pylons and hanging cabins, a ski slope with a lodge and a lift, a viewpoint car park, a hydro intake or dam wall if the river wants one. One police station, one hideout, one garage and one gas station on the usual lots, so that a chase up there has what it needs.
- Guard rails and stone walls along the drops: the fences do that by themselves; look that they are steel rail or block wall there, not farm fence.

## 2. The farmland

The rice and tea country round Inaho becomes a region, three to four times the paddies there are, at both sides of TANI KAIDO between about x -1200 to 900 and z -300 to 1100 (move this where the land is flatter):

- Rice plots in different states (green, gold, cut, flooded and mirroring), tea rows on the slopes, vegetable plots, greenhouses lit from inside at night, orchards in rows, irrigation channels, field tracks (dirt, drivable), scarecrows, small sheds, a grain elevator as the landmark, a roadside market, two more hamlets of 12 to 20 houses.
- One new four-lane farm road, 2.5 to 4 km, that loops through it from TANI KAIDO to another road; the plots line up with it and with the tracks.

## 3. Limits

- Every rule the map has still holds: `node tools/propaudit.mjs --map=kuroshio` 0; seams no worse than now in kind (78, three steps under 0.3 m; new roads add no step and no hole); `tests/kuroshio.test.mjs`, `fields.test.mjs` and the rest pass, their counts raised where the map honestly grew; the flood test of the fences finds no way out; `node --import ./tools/kuroshio-hook.mjs tools/clipbench.mjs` 0 clips, 0 stalls.
- World build at most 25 % longer than now; a view in the mountains or the fields at most 200 draw calls and 900k triangles. Everything repeated is instanced as the trees and fields are.
- Terrain cells are what they are: no feature narrower than the grid can hold; no tunnels.
- New models: scripts or pure builders as the others (`tools/blender/kuroshio_landmarks.py`, `build-fields.js`); Blender runs without its window here (see how `smooth_car.py` is run), and only one agent uses it at a time: you.

## 4. Also yours, first: the hunter helicopter

Before the map, a short job: the model of the police attack helicopter that `P12-1-helicopters.md` flies low over the road. `tools/blender/heli_hunter.py` like `heli.py`: `heli_hunter`, `heli_hunter_rotor`, `heli_hunter_tail` in `assets/models/`. Narrow, tandem cockpit, stub wings with mine racks under them, skids or fixed gear, a nose light where the searchlight starts, a shrouded tail rotor; black and white police
livery with `警察` and a red and blue strobe; 10 to 12 m long, up to 5,000 triangles, smooth as the cars are. Commit it by itself and report the places of the parts (mast, tail rotor, light, the two racks) in the frame `HELI_PARTS` uses. Then go on with the map.

## Work

Your folder is the worktree you are given; commit there in steps (`0.24.0: ...`, your files by name, the trailer from the guide with your model's name). No push, no change to version numbers, the changelog or the architecture file: report instead what they should say. Look at everything you make in the game (a dev server on port 8055, your own browser tab, close both after): night, sunset, from the road at speed, from the map.
Bake the map photo again at the end (`tools/mapbake.js`). Not yours: `src/traffic`, `src/police`, `src/race`, `src/ui`, `src/drive.js` (say in the report if you need a line there).
