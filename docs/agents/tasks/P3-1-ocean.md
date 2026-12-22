# P3-1: The ocean (Claude's design; an agy lane builds it)

The look is decided in `P1-5-design.md`, "The ocean for phase 3": the grid, the swell, the four depth bands with
their colors by day and night, the foam, the glints, the town's light and the sea's own fog. This page says
how to build it. It replaces `buildWater` on both maps.

## Files

`src/world/ocean.js` (pure), `src/world/build-ocean.js` (new), `src/world/build-terrain.js` (`buildWater` goes),
`src/world/world.js` (makes it, feeds it), `src/render/stage.js` (the camera's far plane only),
`src/render/psx.js` only if a shared uniform is missing, `tests/ocean.test.mjs` (new), and the version,
changelog and guide files.

## Decided

- **Pure part.** `swellAt(x, z, t, depth, storm)` is the same sum of sines the shader uses, `depthBand(depth)`,
  `seaFog(storm)`, `foamDepth(t)` and `oceanGrid()` (positions and indices of the three rings: 12 m cells to
  480 m, 48 m to 1,392 m, a ring to 4,000 m; the edges of one ring share vertices with the next so no
  crack shows). The shader's numbers are written into it from this file's constants, never typed twice.
- **Depth.** One texture of the ground's height under the sea, `THREE.DataTexture`, red channel, half float,
  linear filtering, 512 a side over the map, read from the heightfield at build time (under 60 ms). Outside
  the map the depth is 20 m.
- **One mesh, one material**, a `ShaderMaterial` with the vertex snap from `psx.js` (the same lines, the shared
  `uSnap` and `uSnapOn`), `fog: false`, opaque, drawn after the land. It moves with the camera in steps of 48
  m so the vertices never swim; waves come from world coordinates.
- **Facets.** The normal is taken per triangle from screen derivatives, so the swell reads as flat faces. The
  key light's direction and color come from the world's `look` each frame, 4 steps, plus or minus 12 %.
- **Bands.** Hard edges mixed by the 4 by 4 ordered dither over 1 m of depth, in PS1 cells, not smooth.
- **Color of the far sea.** The sea's fog runs to the same color the sky dome has at the horizon in that
  direction, or a line shows. Take it from the dome: export its horizon color rule from `src/render/sky.js` as
  a GLSL string both use. The dome under the horizon must match too.
- **Camera far plane** 760 to 1,900. The land's fog and the chunk hiding stay as they are. Check for flicker of
  road paint at 200 m: if the depth buffer shows it, raise the near plane from 0.25 to 0.35, not more, and
  keep the cockpit whole.
- **Land in the distance.** Land past the land's fog is hidden, so an island or a cape would vanish against a sea
  that is seen for 1,600 m. Add its outline: one flat, unlit strip per coast polygon, standing on the shore,
  its top at the terrain's height 60 m inland (at least 6 m), a point every 40 m, colored between the land's fog
  color and the sky's horizon by distance (half way at 900 m, gone at 1,600), shown only from 380 m on,
  fading in over 60 m.
- **Lakes** are the same sheet: no swell (they are shallow), foam off where `inland` is over 60 m.
- **Rain** dulls it: the bands at 85 %, glints off, a sparse 3 m pattern of 1-pixel ripples at 4 Hz within 60 m.
- **Old island.** It gets the same ocean. Nothing else about it changes.

## Done when

Tests for the pure part (zero mean, highest crest, the calm by the shore, band edges, no crack between rings,
the grid under 14,000 triangles), one draw call for the sea and at most three for the outlines, the frame time
within 1 ms of today's at 1080 lines (Claude measures), and Claude has seen it by day, at dusk, by night and in
a storm, from the bridge, the causeway, the beach road and the expressway.
