# P21-1: Along the roads (0.43.0)

From `P20-road-building-audit.md` (its finding numbers in brackets), checked by Claude from above and in the code. You own `src/world/{world,horizon,build-ocean,gantries,build-gantries,highway,signals,build-signals,poles,build-poles,vending,greenery,forest,roads,build-roads,markings}.js`,
`src/world/kuroshio/{design.mjs,layout.js}` and tests. NOT `buildings.js`, `props.js`, `fences.js`, `build-fences.js`, `scatter.js`: another lane has those. If you need a value passed in through `scatter.js`, make it an optional last argument and say so in the report.
The audit's finding 2 is milder than it reads: seen from above its "forks" are ordinary four-way crossings. Do not move or cut any street.

## Build

1. [1] `Horizon.update(eye)` returns whether it looked at all sectors (`all`). In `World.update`, when it did, every seen chunk's `hidden` is worked out in that frame, not a quarter. The same in the first frame after the map view (`reach` was set in the last frame and is not now).
   `build-ocean.js`: no `GLINT` where the water is a lake.
2. [3] Gantries on viaducts. In `fit`, a lifted carriageway with a median no longer returns null: both posts stand on the deck's edge and in the median (`outer` and `inner` 0.4, no drop to the ground below), the rest of the rules as they are. The post on the deck's outer edge stands between the edge line and the parapet or on the parapet, never in a lane or outside the deck. Every exit
   of `c1` and `c2` has its two gantries where the older rules (plaza, `GANTRY.gap`) allow it.
3. [4] `highway.js`: no two rails on top of each other. After all tracks are made drop a rail segment that has another within 0.6 m of its middle, less than 25 degrees off in direction and within 1 m of height.
4. [5] Every lit crossing has at least one head for each way in that has a stop line, or as many as fit: where the far left corner fails, try the far right corner, then the near left one, with the same `clear` rules, before giving up. No pole in a lot (`ground.lots`, `padDistance` under 1 m). A pole goes down to the ground beside it (its foot at the lower of its road and the terrain, minus 0.4).
5. [8] `poles.js`: on a road with a sidewalk under 1.2 m the pole stands behind it (`hw + walk + 0.35`), if that spot is no carriageway, lot or water; otherwise as it is. Its foot goes down to the terrain. Bamboo and tufts in `greenery.js` keep 2.5 m from a signal's pole and never stand between it and its stop line; if that needs the signals and they come later, keep bamboo 25 m from a lit crossing instead.
6. [12] `forest.js` `roadDistance` and `roads.js` `influence` use the road's width at that place (`hwAt`), so no tree stands within 2 m of a turning place. A `spur` whose middle lies outside every town (`cityStyle` null) has no sidewalk. At the back of every spur's turning place that leads nowhere stand a red and white barrier board 4 m wide (Japanese dead end board, two posts, chevrons, no text) and nothing solid
   nearer than 1 m to the asphalt; look for what the repo has already (`roadblock` barriers, `gantries`, guide sign boards) before you make a mesh; one draw call for all of them.
7. [17] A cluster of vending machines needs a building (not `parking`) within 9 m behind it or a pad or a lot within 14 m; the hamlets keep theirs. `placeVending` runs before the buildings: use `ground` and a filter exported from `vending.js` that `scatter.js` can call later, and say in the report what line `scatter.js` needs.
8. [18] No tuft within 1 m of any carriageway (ramps and gores too) and none where the ground is snow (`alpine.js`).
9. [2] `markings.js`: a zebra whose corner comes within 0.3 m of another road's carriageway outside the junction's pavement is left out.
10. [6] `roads.js`: on town streets the grade changes by at most 8 % over 4 m (worst now 17.2 % on `saka-a58` at s 136); crossings keep their heights, spread the change along the street. Check that nothing else moves by more than 0.3 m.
11. [7] `build-roads.js`: where a road without a bridge stands 0.6 m or more over the terrain beside it, its skirt goes down to the terrain minus 0.15 m, in concrete. `umi` at s 1034: no gap at the start of the deck.
12. [19] `paddock` loses its double yellow line (`lines: 'none'`).

## Check

`tools/shots/audit.mjs` is the audit's script (`node --import ./tools/kuroshio-hook.mjs tools/shots/audit.mjs`): run it before you begin and after, and give both numbers for every item. `propaudit` must stay at 0 and `seamaudit` at 18 or less. The fence test (nobody gets out), the pits test and the world-cache test must pass.
A test for each of 1 to 5, 7, 9 and 10 in `tests/roadside.test.mjs` (Kuroshio, see how `tests/kuroshio.test.mjs` gets its ground; build it once). Keep that file under 60 s.
