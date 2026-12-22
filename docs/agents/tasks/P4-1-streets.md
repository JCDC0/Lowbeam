# P4-1: The city at street level (Claude's design; an agy lane builds it)

What is wrong today: every office, apartment and tower wears the same grid of black squares, the ground between
buildings is a coarse noise of 25 cm blocks, and no plant grows in town. The PS1 look stays: drawn on small
canvases, nearest filtering, flat shading. Everything keeps its size, place and collider, so no placement test
changes except where a new thing is added.

## 1. Fronts (`src/render/textures.js`, `src/world/props.js`)

Four wall textures in place of one, each 256 by 256 with its own emissive map, 8 bays by 8 floors, 3 m a bay
and a floor as now (`FACADE`), so walls and the 3 m floors still line up. A third of a floor's height is
wall below the sill. Glass is never pure black: 0x1c2733 by day with a lighter diagonal in one pane of four.

| Key | For | One bay |
|---|---|---|
| `wall` | blocks | the present window made slimmer: 62 % wide, two panes with a frame of 0xb9b6ac, a sill, one in five with a box air conditioner under it |
| `wallBand` | towers, half of the offices downtown | ribbon windows the full width, thin mullions, a pale spandrel of 0xc9c6bc, a dark service floor every 8th |
| `wallTile` | shophouses, walk-ups, half of the midtown offices | small tiles of 0xb5a48e to 0x8d9a94 by building, one tall window and one narrow, laundry poles or a drain pipe between |
| `wallFlat` | apartments | sliding doors behind a balcony with a railing drawn in, a partition between flats, a lit stair column every 4th bay |

- Lit windows at night: 38 % of `wall`, 22 % of `wallBand` in runs of 2 to 6, 45 % of `wallTile` and `wallFlat`, in
  the present warm and cold tints; one in twelve has a blind half down.
- `office` picks by kind, style and the building's own seed. The ground floor of any front in town facing the
  road is not windows: it takes a shop front, a shutter, a garage door or a lobby (glass with a lit door), 4.2 m
  high, from the textures already there, by weights 35, 25, 10 and 30 downtown and 45, 30, 15 and 10 elsewhere.
- Rooftops of anything over 9 m: one of a water tank on legs, a lift house with a door, two air units with a fan
  disc, a billboard frame (one in eight, facing the nearest road, the sign atlas on it, lit at night), and a
  low parapet all round. No mesh over 60 triangles for a rooftop.
- Vertical signs as now, plus on one shophouse in three a second, smaller one, and on one in four a paper
  lantern pair (0xd8402a, lit) by the door.

## 2. Ground (`src/render/textures.js`)

- `concreteTexture` (sidewalks): 128 px a 4 m tile, 30 by 30 cm pavers in three close greys, darker joints, a
  yellow tactile strip 30 cm wide along the middle, faint stains. Contrast half of today's.
- `terrainTexture`: 128 px, softer, two scales of mottling, and by the vertex tint already there it must read
  as grass where green and as packed earth where grey. No single block larger than 6 cm at 1080 lines near
  the car.
- The ground inside the city styles (`cityStyle` not null) gets the tint of old asphalt, 0x6a6a68, instead of
  bare earth, in `src/world/build-terrain.js`.
- `shoulderTexture` on a deck or a bridge is concrete, not dirt: the strip beside the viaduct ramps.

## 3. Green (`src/world/greenery.js` new and pure, `src/world/build-greenery.js` new)

Placed after the buildings, on the same rules as the vending machines (`vending.js`: off every carriageway,
curve and crossing, clear of doors, poles, lamps and signals; 1.2 m from the curb line). Solid only where said.

| What | Where | Shape |
|---|---|---|
| Street tree, zelkova or ginkgo | arterials downtown and midtown, every 16 m on both sides, one kind a road | trunk 3 m, crown of three offset blobs 3.2 m wide, 7 m high, 90 triangles; ginkgo 0xc9a227, zelkova 0x3f6b2e; a square grate; the trunk is solid (r 0.18) |
| Planter with a clipped hedge | downtown between trees, one gap in three | 2.0 x 0.7 x 0.9 m, solid |
| Hedge | along house plots on residential streets, one house in two | 0.6 wide, 1.1 high, the plot's front less a 2.5 m gate gap, not solid |
| Potted plants, 2 to 4 | by one shophouse door in three | 0.3 to 0.6 m |
| Grass tufts | verges of country roads, the foot of rails, 1 to 3 m off the edge, in patches, up to 40 a 100 m | three crossed blades 0.5 m high, 0x4d6a34 to 0x7a7a3c, hidden past 90 m |
| Bamboo and pampas | country roads, clumps every 80 to 200 m | the bamboo there is; pampas grass 1.6 m with pale plumes 0xd8cdb0 |

Instanced per 250 m chunk like the trees, one draw call a kind a chunk, hidden past the fog (tufts and pots past
90 m). At most 14,000 street trees, planters and hedges, and 60,000 tufts. Both maps.

## Limits

- World build at most 1.5 s longer. A downtown view at most 40 more draw calls and 200 k more triangles.
- `node tools/propaudit.mjs` stays at 0 findings with the new solid things in it.

## Files

Those named above, `src/world/scatter.js` and `src/world/world.js` (to call the new parts), `tests/island/greenery.test.mjs`
(new, in the places group), and the version, changelog and guide files. Not `src/traffic`, `src/police`,
`src/drive.js` or `src/ui`.
