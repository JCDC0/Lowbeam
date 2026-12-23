# P6-3: Trees and buildings with depth (Claude's design; an agy lane builds it)

Jc, 2026-12-23: better models for trees and buildings, less blocky and with more depth. The look is Need for Speed Most Wanted (2005), in Japan, seen from sunset
to night in the rain. Weather itself is not part of this.

Your files: `src/world/build-trees.js`, `build-greenery.js`, `props.js`, a new `src/render/foliage.js` for the leaf textures, new painters in `src/render/textures.js` if a
wall needs one, `tools/trees.html`, and tests. Not yours: `src/render/psx.js`, `stage.js`, `daylight.js`, `src/world/{forest,greenery,buildings,scatter,kuroshio/*}`,
`src/vehicles/`, `src/traffic/`, `src/ui/`, `src/weapons/`, `src/audio/`: other lanes are in them. Nothing moves: every tree and building keeps its place, footprint, height, seed
and collider, and nothing sticks out over a carriageway: at most 0.6 m from a front below 4.5 m, 1.4 m above it.

## 1. Trees

No more balls and cones. A crown is leaf cards, as the games of 2005 did it: quads with a leaf clump painted on them, cut out with `alphaTest: 0.5`, drawn on
both sides, set at all angles through the crown's volume. Their normals point outward from the crown's middle, not along the card, so the crown
shades as one round soft body. Vertex colors darken toward the middle and the bottom (to 45 %), which gives it depth.

Leaf clumps in `src/render/foliage.js`: one atlas of 1024 by 512, eight tiles of 256, drawn on canvas from a seeded `makeRng`: broad leaves, zelkova, ginkgo
fans, maple, cedar sprays, pine needles, bamboo, grass. Each tile 60 to 110 single leaves in five tones over fine twigs, ragged at the edge, nothing touching the tile's
border; the color under the cut-out parts is the leaf's own so that mips do not go dark. Grey-white leaves tinted by vertex color, linear filter with mips.

| Species | Trunk | Crown | Triangles |
|---|---|---|---|
| broadleaf | bent trunk of 6 sides, 3 limbs | 16 cards in 4 clumps, 4.4 m wide, flat-bottomed | 90 |
| street zelkova | straight 2.4 m, then a vase of 5 limbs | 18 cards, wider at the top | 110 |
| street ginkgo | straight, 4 short limbs | 16 cards in a tall cone, gold 0xd8a81e to 0xb8860f | 100 |
| maple | short, 4 limbs low | 18 cards in three flat layers, reds and oranges | 100 |
| birch | pale thin, dark marks | 12 small cards, airy, gaps through it | 70 |
| spruce, sugi | full height | whorls: 5 to 7 tiers of 5 drooping cedar cards, smaller upward, trunk seen between | 90 |
| pine | leaning, bent twice | 4 flat pads of 4 cards on their own limbs, at different heights | 90 |
| bamboo | 7 stalks with nodes, bowing at the top | 14 hanging cards | 100 |
| shrub, hedge | none | 7 cards; the hedge a box with cards along its edges, so its outline is ragged | 30 |
| snag | as now with 8 sides at the foot and two more dead limbs | none | 60 |

Each species has three shapes (seeds) picked by the tree's own numbers. Chunks past 170 m draw a two-card cross with the species' own silhouette (a second
atlas row or tile), switched per chunk by distance with 20 m of hysteresis. A swaying crown is not asked for.

## 2. Buildings

The wall textures stay; the depth is real. Only the road face and the two sides' first 6 m get the detail; the back stays flat. Per kind:

| Kind | Added | Most triangles |
|---|---|---|
| tower | corners chamfered 1.2 m (one in three rounded with 5 steps); full-height piers every 6 m, 0.35 m deep; a spandrel ledge every floor on the road face, 0.15 m; a crown of fins or a stepped lantern in three designs; the mast on a plant room | 900 |
| block | piers every 6 m 0.25 m deep, ledges at every second floor, a cornice 0.4 m out, windows' air units as boxes on the road face (one bay in six), a fire stair up one side of one in four | 500 |
| apartment | balconies: slab 1.1 m, solid front rail 1.0 m high or bars, partitions between flats, a stair tower standing 0.8 m proud with its own lit windows | 700 |
| shophouse | ground floor set back 0.6 m under a lintel with side piers, a box signboard 0.3 m deep on brackets, awning with a drop front and side cheeks, a balcony on the first floor of one in three | 350 |
| walk-up | open corridors as real recesses 1.0 m deep with rail and doors, an outside stair with landings | 450 |
| house, townhouse | hipped or gabled by seed, eaves 0.6 m with a fascia and gutter, a tiled ridge, a lean-to over the door, one bay window or balcony, a low garden wall with a gate gap | 300 |
| machiya | the lattice front 0.15 m proud, a deep lower eave with rafter ends, the upper floor stepped back | 300 |
| warehouse, shed, factory | ribs every 5 m, door frames 0.25 m proud with a canopy, downpipes, roof vents | 300 |
| konbini | a fascia box 0.5 m deep round three sides, a real recess behind the glass, bins and a bike rack | 200 |
| rooftops | parapet 0.3 m thick with a coping; tanks round with 12 sides; lift house with a sloped cap | 200 |

- The ground floor of everything in town facing the road is set back 0.4 to 0.8 m behind its piers, with a dark soffit and a threshold step.
- Ambient shade in vertex color: walls 25 % darker over the lowest 1.5 m and under every ledge, slab and eave; 15 % lighter along top edges.
- All of it goes into the materials and the 320 m cells there are now: no new draw calls but one for the leaf cards per chunk and species as today.

## Limits

A downtown view draws at most 900,000 triangles and 300 calls (540,000 and 260 today), all trees and greenery in view at most 250,000. World build at most 2 s longer. All
textures new here under 8 MB.

## Done when

`npm run check` and `npm test` pass; tests, on the geometry (three.js runs in Node without a canvas; use the mock context for painters): triangles per species and per
building kind within the tables; no building's detail outside its footprint plus the limits above; crown normals point outward; the far cards'
silhouette as tall and wide as the tree within 10 %; the same seed gives the same building. Conventions of `docs/agents/ARCHITECTURE.md`: no em dashes, no
single-line explanatory comments, JSDoc types. Do not commit, bump the version, or edit the changelog. End with what you built, what differs and why,
and the files changed.
