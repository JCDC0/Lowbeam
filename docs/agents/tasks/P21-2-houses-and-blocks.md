# P21-2: Houses and the bare blocks (0.43.0)

From `P20-road-building-audit.md` (its finding numbers in brackets) and from views from above. You own `src/world/{buildings,props,fences,build-fences,scatter}.js` and tests. NOT the other files in `src/world`: another lane has those.
Keep every building that stands today where it stands, but for the changes named here: the new things come after them, with a random source of their own (`makeRng(SEED ^ ...)`).

## Build

1. **The bare blocks.** Behind the first row of houses the towns are large areas of empty pavement. After `placeBuildings` has done its rows, a last pass fills them. Walk every town (`cityStyle(x, z)` not null, and `ground.pavedAt`) on a lattice of 13 m, each point moved by up to 3 m; the yaw is that of the nearest street within 90 m, so that fronts look to it.
   At each point try the kinds of its style below, in random order by weight, up to three of them, and take the first that `fits` (same mask, same `overlap`, slope under 1.5 m). Leave 12 % of the points empty on purpose.
   - downtown, midtown: `parking` (its cars) 0.35, `block` 10 to 14 by 9 to 12 m and 8 to 18 m high 0.25, `garden` 0.25, `store` 0.15
   - residential: `house` 0.3, `garden` 0.35, `parking` 0.15, `store` 0.2
   - port, industrial: `yard` 0.5, `garage` 0.2, `store` 0.15, `parking` 0.15
   - any other town style: as residential
   Not more than 2,600 new ones on the map, spread evenly (stop by a chance, not when a count is full). No sign lights on them: they face the backs of other houses.
   New kinds, drawn in `props.js` with the materials and the atlas that are there, no new texture, at most 260 triangles each:
   - `garden` (8 to 13 m square): a flat green patch at the ground, a hedge 0.9 m high on three sides, one or two small trees made of the simplest shapes the file has, a few stones or a bench. Only the hedge and trunks are solid (boxes, as `parking` does it for its cars).
   - `store` (4 to 6 by 3 to 4 m, 2.6 m high): a metal shed with a door and a low roof, boxes and a gas bottle beside it. Solid as a box.
   - `yard` (12 to 18 by 10 to 14 m): two to five containers (6.1 by 2.44 by 2.6 m, the harbor's colors, some two high), pallets, a drum or two. Each container solid.
2. **Doors and walls.** [9] 456 houses and shops have a wall, rail or fence across their front door. In `fences.js` every fence step in front of a door (within 1.6 m of the line from the middle of the front to the road, the building within 14 m of the fence) gets the kind `gate`; the shape of the line and its boxes stay exactly as they are, nobody may get out through one.
   A gate is drawn 1.1 m high in the look of its neighbors: for `wall` two posts and a dark metal grille, for `timber` and `farm` a wooden field gate, for `rail` and `net` a light metal gate, so that the front can be seen over it. In front of a `shop` or `konbini` the gate is as wide as the shop front, not just the door.
   `sight` of a gate is its drawn height.
3. **Houses in the hill.** [10] 105 fronts are buried by 1.8 m or more. A building's floor goes by its front: `b.y` is the terrain at the middle of the front edge (0.6 m out) minus 0.3, but never more than 3 m over the lowest corner and never under what it is now. What shows below gets a plinth of concrete down to the lowest corner minus 0.3 m, 0.1 m proud of the wall, drawn in `props.js` for every kind (`parking`, `garden`, `yard` stay on the ground); front and back height go
   along in the solid box. A front that is still buried by more than 1.2 m on average: the building is left out.
4. **More than one kind of house.** [16] `country`: `house` 0.62, `machiya` 0.2, `garage` 0.1 (9 to 12 by 7 to 9 m), `store` 0.08. In every row, if the pick is the same kind as the last two built on that side, pick once more. No `tower` over 34 m beside a `konbini` or `shop`: the tower is lowered to 34 m.
5. **Long bare walls.** [15] `shed` in `props.js`: the ribs, vents, a side door and high windows go along the whole length of a side, not only the first 6 m, on the sides within 14 m of a street; the others stay plain. `SIDE_DETAIL` for `block` and `tower`: on a side within 6 m of a street the windows and ledges go all the way back.
6. `scatter.js`: if `vending.js` exports `backed(clusters, buildings)`, call it after the buildings are placed and drop what it drops, with its lights, circles and boxes; if it does not (the other lane adds it), write the call so that it does nothing then.

## Budget

The town is merged by cells of 320 m: all of this may add 12 % to a downtown view's triangles at most. Say in the report how many buildings, triangles and solid boxes there were and are, and how long the scatter takes before and after (it may take 1.5 s more in Node).

## Check

`tools/shots/audit.mjs` is the audit's script (`node --import ./tools/kuroshio-hook.mjs tools/shots/audit.mjs`): run it before you begin and after, and give both numbers. `propaudit` must stay at 0. The fence test (nobody gets out), the pits test, the job places and the world-cache test must pass (a new class or function inside the scatter needs a line in `world-cache.js`; do without).
Tests in `tests/houses.test.mjs` (Kuroshio, see how `tests/kuroshio.test.mjs` gets its ground; build it once, under 60 s): no door behind a solid wall kind; no front buried over 1.2 m; no new kind on a road, a sidewalk, a pad, the water or in another building; under 3 % of the towns' paved ground (4 m cells) farther than 22 m from any building; both maps still build.
