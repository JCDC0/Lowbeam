# P7-2: Fences without a gap (Claude's design; a lane builds it)

Jc, 2026-12-23: fences keep the player on the roads; off the road only on the dirt tracks. No open fences.

Your files: new pure `src/world/fences.js`, new `src/world/build-fences.js`, their calls in `src/world/scatter.js` and `world.js`, `highway.js` and `build-highway.js` (the rail runs, point 4),
`src/world/collision.js` (point 3), `tests/fences.test.mjs` and `tests/kuroshio.test.mjs`. Not yours: `src/world/kuroshio/*`, `zones.js`, `forest.js`, `greenery.js`, `build-trees.js`, `build-greenery.js`, `props.js`,
`src/ui/`, `src/main.js`, `src/vehicles/`: other lanes are in them.

Only on a map whose layout exports `FENCED = true` (Claude adds it to Kuroshio; until then default it on for `MAP.id === 'kuroshio'` through the hook in your tests). The old island stays as it is.

## 1. The drivable area, and its outline

Closed by construction: the area is one field, the fence is its outline.

- A field over the world, 4 m cells: at each corner the least of `distance to the thing - its margin`, negative inside. Things and margins: every road and street, `hwAt(s)` plus its walk plus 3 m (expressway and ramps 2.2 m,
  gravel tracks 5 m); a disc at every road end of the same reach; lots and forecourts (`ground.pads`) plus 1.5 m; all ground whose surface is 'concrete' or that is paved as city (what `build-terrain.js` draws as old
  asphalt), plus 1 m; the yards (point 5). Decks count like roads on the ground: the strip under a deck belongs to the area, the deck's own walls hold the cars on it.
- Fill the field only near things (stamp the road samples, 2 m apart), not by asking the ground at 4 million corners. At most 0.8 s in all.
- Holes: a hole in the area smaller than 900 m2 is filled (no fenced crumbs between two ramps). Narrow necks are left as they are.
- Marching squares with interpolation gives closed lines; smooth them once (Chaikin), then walk them in steps of 3.6 m or less so that a step never cuts the corner by more than 0.25 m. Neighbors share their end
  point exactly.
- A step is left out only where nothing can pass: the ground under both ends is lower than 0.9 m under the sea; it lies wholly inside a building or lot wall that is solid there. Its neighbors then run up to that thing.
- No step may come nearer than `half lane + 0.6 m` to any lane or turn curve (`tools/propaudit.mjs --map=kuroshio` stays at 0). If it does, push it out, never drop it.

## 2. What it looks like

By what is nearest: posts at the shared end points, following the ground (each end at its own ground height).

| Kind | Where | Look |
|---|---|---|
| net | expressway and ramps | grey steel posts 2.4 m, wire net between two rails (alpha-tested texture, 64 px diamonds), a slight lean inward at the top |
| rail | avenues, coast roads | the Japanese white guard rail: a W beam 0.75 m up, white posts, a round reflector every fourth post (amber, lit by the headlights' pools) |
| timber | mountain roads, forest | two round logs at 0.5 and 0.95 m on log posts, dark wet wood |
| farm | roads between fields, the tracks | weathered posts 1.1 m with three wires, every eighth post leaning by a few degrees |
| wall | city's outer edge, hamlets | concrete block wall 1.5 m with a cap, stains under the cap |

A kind runs at least 60 m before it changes; where two kinds meet stands a thicker post. One mesh a 320 m cell and material, hidden by distance like the roads (`groundChunks`). In view at most 60,000 triangles, 25 draw calls.
All through `psx.js` materials with `baked`, so lamps light them.

## 3. Solid, and still transparent to the police

Each step is a box 0.12 m thick, from 0.6 m under the ground to 6 m over it, so nothing jumps it. But sight (`clearLine`, the police, tags) must pass over a fence as high as it looks: boxes get an optional `sight` height that the
solid test used for sight reads instead of `y1`. Find every caller of that test (`Drive.solid` and the police's) and keep all others exact. A car sliding along a fence at a flat angle must slide, not stick
on the joints: test it at 10, 20 and 30 degrees at 40 m/s on a straight and on a bend, losing no more speed than on the expressway's own rail.

## 4. The old guard rails

The rails of `highway.js` stop and start by the height of the ground beside them, 6 m at a time, which leaves crumbs. Runs shorter than 36 m between two gaps go; gaps shorter than 48 m that no ramp, forecourt or other road causes are
closed; every free end of a rail gets a curved end piece turned away from the road.

## 5. Yards

Room to play in the dirt: on every gravel track longer than 700 m one open yard at its middle, 30 m across the track by 60 m along it, an ellipse, moved along the track up to 150 m until it lies on ground no steeper than 12 % with no building
or road near. `placeFences` returns them (`yards: { x, z, yaw, a, b }[]`); the trees keep out of them (Claude wires that).

## Done when

`npm run check` and `npm test` pass; tests on Kuroshio: every line is closed or ends at a thing named in point 1; from 400 points on roads a flood fill of 1 m steps against the boxes never reaches open country; every track's two mouths are open (a car
2 m wide drives from the road onto it and out the other end); no fence crosses a road, a lane or a track; the audit at 0; the count of steps, triangles and the time are printed. Conventions of `docs/agents/ARCHITECTURE.md`:
no em dashes, no single-line explanatory comments, JSDoc types. Do not commit, bump the version, or edit the changelog. End with what you built, what differs and why, and the files changed.
