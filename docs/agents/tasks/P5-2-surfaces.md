# P5-2: Surfaces like Most Wanted (2005) (Claude's design; an agy lane builds it)

Jc, 2026-12-23: the design should look like Need for Speed Most Wanted (2005), without the blocky look. Its city is worn: dark patched
asphalt, stained concrete, soot under every ledge, autumn verges. Ours is flat color in square pixels.

Your files: `src/render/textures.js`, the texture helpers and materials in `src/world/build-roads.js`, `build-highway.js`,
`build-terrain.js`, `src/world/props.js`, and their tests. Do not touch `src/render/psx.js`, `stage.js`, `daylight.js`, `src/vehicles/`,
`src/traffic/` or `src/audio/`: other lanes are in them. No placement, size or collider changes. `rimTexture`, `plateTexture`,
`glassTexture`, `flareTexture` and `shadowTexture` stay as they are.

## 1. No more square pixels

`canvasTexture` takes `smooth`: linear magnification, `LinearMipmapLinearFilter`, anisotropy 8. Every road, ground, wall, shop, sign and
sidewalk texture uses it. Text on signs is drawn at twice its present size with the same layout. Atlases get 4 px of padding, or their
uvs pulled in by half a pixel, so that no neighbor bleeds in.

## 2. Roads (u across, v along, tiles the same length in meters as now)

512 px across, 768 along. One shared base, `drawAsphaltBase`, for ribbons, lanes and junctions, so they still match:
- base 0x5c5c60 (0x46464a in the first draft came out near black under the grade), grain of two sizes (1 px and soft 3 px blobs) at 6 % contrast, broad mottling of 60 to 160 px at 8 %;
- two or three rectangular repairs a tile, 9 % darker, each outlined by a tar line 3 px wide at 45 %;
- tar snakes: 3 to 5 wandering seal lines 3 to 4 px wide, 0x26262a at 45 %, one across the full width;
- in each lane two wheel paths 10 % darker with soft edges, an oil line down the middle 12 % darker, faint;
- one pair of skid marks every other tile, 0x1c1c1e at 35 %, tapering;
- paint: off-white 0xc9c4b2, worn: 5 to 15 % of it eaten away by grain and by cracks, edges ragged by 1 px;
- toward both edges, 25 px of dust 0x6b6250 at 25 %.
Junction patches: the same base with no wheel paths. Tiling must not show: no feature so strong that the eye finds it every tile.

## 3. Concrete, walls and ground

- `concreteTexture` 256 px: cloudy 0x8f8a7e, form lines every 2 m, tie holes, dark streaks running down from the top edge.
- Barriers and viaduct walls (`build-highway.js`): the same, plus a black scuff band 0.3 to 0.7 m up, tire marks along it.
- Sidewalk 256 px: today's pavers and tactile strip, joints softened, gum spots, a dirt line along the curb.
- The four fronts of `windowTextures` at 512 px: today's layout. Frames, sills and balconies get a 2 px shade under them, soot streaks under
  every sill (15 to 60 px, 18 %), a dirt gradient up the lowest floor, panes with a soft vertical gradient (0x2a3036 up to
  0x5c5a4e, a warm sky in them) in place of flat color. The night's lit windows keep their counts and get a falloff toward the edges.
- Shop fronts at twice the size: the shelves read as shelves with goods, not colored squares.
- `terrainTexture` 256 px: grass and earth mottling, dry stalks. Where the vertex tint is green it leans to autumn: multiply by
  0xd8c49a at 45 % in `build-terrain.js`.
- Metal, shutter, lattice, awning, gravel, parking: twice the size, rust runs, dents, oil spots; the same layout.

## Limits

All textures together under 60 MB on the card with mips. World build no more than 1.0 s longer than before (`npm run bench`,
before and after). No image files: everything is drawn on canvases from a seeded `makeRng`.

## Done when

- `npm run check` and `npm test` pass; a test that every ground and wall painter runs on the mock context the tests already use.
- `npm run bench` before and after is in your report.
- Conventions of `docs/agents/ARCHITECTURE.md`: no em dashes, no single-line explanatory comments, JSDoc types.
- Do not commit, do not bump the version, do not edit the changelog. End with a list of the files changed.
