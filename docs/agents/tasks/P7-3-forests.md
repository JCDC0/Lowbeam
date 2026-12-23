# P7-3: Tall trees and real forests (Claude's design; the Opus lane builds and may improve on it)

Jc, 2026-12-23: the trees still need work, most of them must not be small, and the plain flat land becomes forest. The look: Need for Speed Most Wanted (2005) in Japan, sunset to night, wet.

Your files: `src/world/forest.js`, `greenery.js`, `build-trees.js`, `build-greenery.js`, `src/render/foliage.js`, `src/vehicles/bodies/fleet.js` and `src/traffic/{kinds,bodies}.js` (point 4 only), `tools/trees.html`, their tests. Not yours: `src/world/{fences,highway,scatter,collision,world,zones}.js`,
`src/world/kuroshio/*`, `props.js`, `src/ui/`, `src/main.js`: other lanes are in them.

1. **Size.** Most trees are 11 to 20 m tall with crowns 6 to 10 m wide and trunks to match (0.35 to 0.7 m): sugi 16 to 24, spruce 14 to 20, broadleaf and maple 10 to 15, birch 11 to 15, pine 9 to 14, street zelkova 10 to 13 and ginkgo 11 to 14 (their crowns
   start above 4.5 m, over the lanes). One in eight is young and small. Shrubs, ferns and saplings stand at the edge and under the crowns, so a wood is closed to the eye and dark inside.
2. **Models.** Today's crowns are too open and too alike. Fuller crowns with a clear shape against the sky for each species, limbs seen where they should be, bark that is not one flat color, four shapes a species. The far trees must look like the near ones in color, height and
   outline: no visible switch at 100 m. Look at them at dusk and at night in the game, near and far, not only in the viewer.
3. **Forests.** All open ground that is no field, city, lot, track, yard, beach or rock face is wood: dense (a tree every 5 to 7 m) for the first 40 m from any road, thinner behind (9 to 12 m), with single clearings. By place: cedar plantations in rows on the hillsides, mixed
   autumn wood in the valley and on the plains, black pine along the shore, bamboo by the hamlets, birch by the lake. Trees keep 2.5 m behind the fences (3 m plus the road's half width and walk is where a fence stands) and out of the sea wedges in `VISTAS` (design.mjs) as far as 400 m. They may
   reach over the road only above 5 m. `insideLoop` in `zones.js` is the old island's; Claude is fixing it, do not use it for the density. A tree more than 12 m from any road, track, yard or lot needs no collider: the fence keeps cars out.
4. **After that**, if all is well: real bodies for the kei truck and the tanker in `fleet.js`, the last two boxes in the traffic, at their kinds' dimensions, in the manner of the others there.

Limits, measured in the game on this machine (RTX 4060, 1280 by 720 at 1.25): a frame in the thickest wood at most 5 ms and 1.3 million triangles, 380 draw calls; world build at most 2 s longer than today; still objects placed once (`freeze`). Cards overdraw: prefer fewer, larger, fuller cards.

Done when `npm run check` and `npm test` pass and you have seen it. Conventions of `docs/agents/ARCHITECTURE.md`: no em dashes, no single-line explanatory comments, JSDoc types. Do not bump the version or edit the changelog or push. Commit on your branch.
