# P33-1: What the playtest of 0.68 left (0.69.0)

On 2026-12-27 every wish of Jc's was looked at in the running game (`P32-2-coverage.md`). What was weak and small is fixed in 0.68.0. This is the rest. Three lanes at a time:
one Opus lane builds the town (Part A), two Helium lanes the rules (Parts B and C). Nobody touches a file of another part.

## Part A: Houses that are not boxes (Opus lane)

Jc: "parks and other buildings have blocky designs", "never blocky and cube like", "keeping the japan aesthetic". Towers, shops, parks and car parks are fine now. Houses, walk-ups, townhouses, machiya and the small
blocks are boxes with windows painted on, and they stand on bare grey ground with nothing round them.

1. **Bodies.** House, townhouse, machiya, walk-up and small apartment block get a shape one reads at 100 km/h by day and at dusk: a ground floor and an upper floor set back or overhanging, hipped and gabled roofs with
   real eaves and a ridge, tiled verge, window bays and frames that stand out, balconies with rails and futons or laundry on some, an outside stair and an open gallery with doors on the walk-ups, a porch with a lamp,
   air conditioner units, gutters, a roof tank or aerial. Four or more variants a kind, mirrored and in several plasters (white, sand, grey, pale green, weathered wood). Corners are never one bare edge from the ground to the roof.
2. **Plots.** Between a house and the sidewalk stands what stands there in a Japanese town: a block wall or hedge with a gate, a carport (sometimes with a kei car, which can be the parked cars there are), potted plants, a bicycle, a
   post box, a vending machine now and then, gravel or concrete with a drain instead of the grey ground. Behind them washing lines and small gardens.
3. **Night.** Some windows lit in warm and some in cold light, a porch lamp, a paper lantern at a machiya, none of it a new light pool where the grid is full.
4. **Cost.** Merged per cell as now. At most 15 % more triangles in the densest town view, no more draw calls than one a cell, the world's build at most 1.5 s longer, and the cached world stays valid (its version goes up).
   What can be hit keeps a collider that fits what one sees; nothing new stands on a lane, a sidewalk's driving line or in a turn (`tests/island/propaudit.test.mjs`).
5. **Measure.** Contact sheets of ten streets on Kuroshio Coast by day, dusk and night, from the driver's height and speed, before and after. The old island uses the same kinds: look at two streets there too.

Files: `src/world/props.js`, `buildings.js`, `build-*` of the town, the building part of `scatter.js`, `src/render/textures.js`, a new pure module for the shapes if it helps, `tools/blender/` if you model them there.

## Part B: The sea from the coast roads, and an unmarked car that is seen to be police (Helium lane 1)

1. **Openings to the sea.** The roads `umi`, `misaki`, `shima` and `ohashi` of Kuroshio Coast run by the sea, but the wood hides nearly all of it. In `src/world/forest.js` there are `glades`: cells kept open by a road's `open`
   entries. Add a second source for them: for those four roads (an exported list `SEA_ROADS`), walk along the path in steps of `FCELL / 2`; on each side find the first distance `off` from the road's edge (steps of 6 m, up to 110 m)
   at which `inland(x, z) < 0`. Where there is one, the sea is in reach on that side. Of every 300 m of such road keep the first 170 m open: every cell from the road's edge to `off`, ragged at both ends of the window
   (shift its ends by up to 25 m with `valueNoise`). Shrubs may stay as `open()` lets them. Nothing else about the forest changes, and on the old island (`FENCED` false) nothing at all.
   Test in `tests/island/forest.test.mjs` or a new file: with the Kuroshio layout, of the points of these roads with the sea in reach at least 45 % have no trunk within 4 m of the straight line from the road's edge to the shore,
   and before the change it is under half of that (write the measured numbers in the test's message).
2. **Unmarked cars.** `police-fast` is black and hidden until its lights come on, and from behind and from the side one sees no light on it at all: at the player's door it looks like a civilian. In `src/traffic/render.js`, where the bar
   of a unit is drawn, a kind with `hidden` gets a second pair of flares besides the one in its grille: inside the top of the rear window, `x` plus and minus 0.28 m, `y` its height minus 0.16 m, `z` minus 0.27 of its length, the same colors, flash and
   size as the bar (0.8 of it), facing backward and outward like the bar does toward the player. Keep the number of flares a car within `FLARES_PER_CAR` (raise it if it must be). The light on the road stays one a car.
   Test the pure part: put the places in `src/police/lights.js` as `rearStrobes(kind)` and test that they lie inside the body.

## Part C: A lost wheel one feels, and a weapon in the first minute (Helium lane 2)

1. **A lost wheel changes the driving** (Jc: "wheels pop off and it changes the driving"). Now the pull is 2 degrees in 1.3 s at 60 km/h. In `src/vehicles/damage.js`: `TIRE.gone.pull` and `flat.pull` rise so that, hands off the wheel on dry tarmac
   with one front wheel gone, the car turns 9 to 14 degrees in 1.3 s at 60 km/h, and with one front flat 3 to 5 degrees. A missing rear wheel pulls half as much and lets the tail out sooner under throttle. The driver must be able to hold the
   car straight with at most 60 % of the steering at 60 km/h. A car on three wheels also shudders: `s.ride.vy` and `s.ride.vr` get a kick every wheel turn, small (it must be seen in the chase camera, not make the car hop), only from 4 m/s on.
   Tests in the file that tests the wheels now: the angles above, both sides, held straight with 60 %, no pull at rest, nothing with four good wheels.
2. **A weapon in the first minute.** A new run has empty slots, and an ordinary driver met their first box after 109 s. In `src/race/boxes.js` and `stepBoxes` in `src/drive.js`: when a run is fresh and the player has no weapon and none waits,
   after 25 s of driving (over 8 m/s, on a road, no race, duel, rally or job going on) one `weapon` case is laid on the player's own road ahead with `dropAhead('weapon', 5)`; if it is missed, again after 45 s, at most three times a run. When it is laid the
   player is told `WEAPON CASE AHEAD` by a toast. With a weapon in a slot or in the queue it never happens. A run that is loaded again keeps the count (`run.save`).
   Tests in `tests/drive.test.mjs`: it comes at 25 to 30 s, not with a weapon, not in a race, three at most.
