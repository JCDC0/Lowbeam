# P24-1: A town with its lights on (0.45.0)

The game is played from sunset to night, and the night audit (`P22-night-audit.md`) found 8 of 332 roads with street lamps: every town street, every lit crossing and every hamlet is black outside the headlights. This brief lights them the way Japan does, and mends how light looks on the ground. Everything here is Kuroshio's (the map played) unless it is shader code; Kurogane keeps its lamps.

You own `src/world/{scatter,poles,build-poles,build-lamp-glow,props,buildings,ocean,build-terrain,build-range,build-roads,junctions,markings,build-harbors}.js`, `src/world/kuroshio/{layout.js,design.mjs}` (lamps only: no road, lot or land moves), `src/render/{psx,pool-grid,pools}.js`, and tests. Not `src/vehicles`, `src/ui`, `src/drive.js`, `src/traffic`.

## 1. Street lamps

- **Two kinds of light.** `SODIUM` stays for the expressways, the port and the main roads outside the towns. Towns get white ones: `WARM_LED = [4.4, 3.7, 2.6]` (downtown and midtown), `COOL_LED = [2.3, 2.5, 2.7]` (residential, port streets, hamlets). A `Lamp` gets `c` (its color) and `h` (its height); `buildLamps` tints the lens and `LampGlow` the flare by it (instance colors; the glow of a cool one 0.6 times as large).
- **Downtown and midtown** (`cityStyle` at the pole: streets of the districts `downtown`, `oldtown`, `resort`, `hotels`, and CHUO-DORI, MINATO-DORI, FUTO-DORI inside the towns): own poles at the sidewalk's outer edge as `placeLamps` does it, alternating sides, 30 m apart on the three main roads, 34 m on streets, `WARM_LED`, height 7.2.
- **Crossings first.** On every road that gets lamps, the row starts from the junctions: a lamp 9 m before and 9 m behind each junction span (on opposite sides), then the row between two junctions is spread evenly at no more than the distance above. So no crossing in a town is dark. Where a pole has no room (lot, other road, door of a building, turning place, signal pole or tree within 1.5 m) try 3 m to either side, then the other side of the road, then leave it out.
- **Residential, port and industrial streets, and the hamlets** have utility poles already: every second pole carries a lamp on a short arm toward the road (`Pole.lamp`), head 5.4 m up and 1.2 m out over the lane, `COOL_LED`, range 17, `spot: 1`; the pole next to a junction always has one. `build-poles.js` draws the arm and the head (a flat LED box, 0.45 by 0.16 by 0.07 m, its underside lit). No new solid things.
- **Main roads in the open** (`tani`, `umi`, `hama`, `iso`, `misaki`, `ohashi`, `minori`, `shima` and whatever else is `arterial`): one `SODIUM` lamp 12 m before each junction with another road that is not a forest track, on the left of the way that comes to it, and on `ohashi` (the bridge) a full row 45 m apart, alternating, standing on the deck at its edge (like the median lamps on viaducts: `y0`, `y1` on the circle; look that nothing stands in the lane or in the cable's anchors). Mountain passes, forest tracks and the open stretches between stay dark: that is the point of them.
- **Exits:** a `SODIUM` lamp at the nose of every expressway exit and at the end of every ramp.
- Rules that must hold: no pole in a carriageway or a turn curve (placement audit 0 on both maps), none before a garage's or hideout's opening (`inRunIn`), none in a door (3 m clear of a building's door on that side), the fence flood test, the world cache (plain data only).

## 2. How light falls (shader, `src/render/psx.js`)

- **Soft pools.** `POOL_BANDS` cuts hard rings into every pool. In `poolLight` and `beamLight` use the smooth value: `e` without the `floor`, times `smoothstep(0.0, 0.05, e)`. The spill of a street lamp outside its cone goes from 0.12 to 0.2. Keep the brightness at the middle of a pool what it was (say how you compared).
- **Wet streaks.** In `wetStreak`: gain 1.6 to 0.3, no steps (`s` smooth), and the sum pressed: where `gWet` is used, `gWet / (1.0 + dot(gWet, vec3(0.33)))`. Take `wet: true` off the shoulders in `build-roads.js`. A street in the rain should have long, soft, colored smears under every lamp and no white patch.
- **More lights a cell.** With the new lamps cells fill up. Measure with `poolGrid`; if more than 10 cells drop a light, raise `POOL_PER_CELL` to 16 (one more texel, the loop and the texture size with it).

## 3. What glows that should not, and the other way round

- **Snow at night:** `build-terrain.js` and `build-range.js` multiply all ground by 1.9 and 1.55; snow becomes brighter than white. Multiply the snow's own color by 0.5 in both so that peaks are cool grey at night and white in the evening sun.
- **Sea at night:** `BAND_COLORS.night` to `[0x111d30, 0x0c1626, 0x08101d, 0x050a14]`, moon glints `0x7f93b8`.
- **Bridge cables:** `psxLine` color `0x3b424c`, lit by nothing.
- **Center line in crossings:** the double yellow line and lane marks show through zebras and junction patches in some town crossings (`hotels-b98 s 250`, `resort-b77 s 369`, `resort-a84 s 544`). Leave out the road's own surface quads that lie wholly inside `inJunction`, as the sidewalks already are; if a seam shows then, `polygonOffset` on the junction material as the audit says. The seam audit stays at 18 or less.
- **Yards, warehouses, sheds:** in `buildings.js` `light()`: one in three `yard`s a flood light (`c [1.0, 0.85, 0.55]`, range 14, 5 m up at its road side), every `warehouse` one over its door (range 11), one in two `garden`s a lantern (`c [0.7, 0.5, 0.25]`, range 7, 1 m up). Shop fronts of `block`, `tower` and `apartment` without a sign a soft light on the sidewalk (range 7, `c [0.9, 0.85, 0.7]`).

## 4. Tests (`tests/town-lights.test.mjs`, on Kuroshio) and measures

- Every lit crossing in a town has a lamp within 25 m of its middle; at least 95 % of the length of town streets (not spurs) is within 30 m of a lamp; every exit nose has one within 15 m.
- No lamp pole in a carriageway, a run-in or a door; no lamp on a forest track or a mountain road but those listed in the design.
- At most 10 cells of the pool grid drop a light.
- Report: number of lamps and lights before and after, build time of the scatter before and after (at most 1.5 s more), both placement audits, the seam audit, `npm test`.
- Run `tools/shots/nightaudit.mjs` again and give its headline numbers before and after.
