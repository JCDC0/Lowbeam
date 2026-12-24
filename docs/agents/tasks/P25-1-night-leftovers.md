# P25-1: What the night audit left

Design by Claude, 2026-12-25, for one implementation lane (Helium XHigh). Source: `P22-night-audit.md`, findings 4, 5, 8, 14, 17 and 18, and
what `P24-1-town-lights.md` left. Everything here is Kuroshio, but the shared code must leave Kurogane's placement as it is.

Yours: `src/world/{build-roads,build-vending,build-gantries,build-guide-signs,build-highway,gas-station,build-lots,props,scatter,build-laybys,world}.js`,
`src/render/{textures,sky}.js`, `src/world/kuroshio/design.mjs`, a new `tests/night-leftovers.test.mjs`. Not yours: `src/drive.js`, `src/main.js`, `src/ui`,
`src/race`, `src/traffic`, `src/police`, `src/vehicles`, `src/audio`, `package.json`, the changelog, `ARCHITECTURE.md`, `HANDOVER.md`.

## 1. Dead-end boards can be read (finding 4)

- In `deadEndMat()` the white becomes `#b9b6ab` and the red `#c0241f`; the material gets a faint light of its own at night: `emissiveMap` the same texture,
  `emissive: 0x2c2c2c`.
- Two amber lamps on every board, on top of it at 35 % of its width to each side: a box 0.16 wide, 0.14 high, 0.1 deep, `psxBasic({ color: 0xffa020, lit: true })`.
  All of them one extra mesh for the whole map (named `dead-end-lamps`), added where the boards are.
- They throw light: per board one entry in the scatter's `lights`, 1 m in front of the board's face (the side the road is on), 1.6 m up, `c: [1.5, 0.85, 0.2]`, `range: 9`,
  no `spot`. The boards are placed by `placeDeadEndBoards(ground)`; call it in `scatterWorld` for the lights and do not place anything twice.

## 2. Signs and windows that go with the hour (finding 8)

A sign that has a lamp behind it dims by day (`lit: true`, 12 %); by day it must still be readable, so it is not enough to add `lit`. Do this:

- New in `src/render/psx.js` is NOT wanted. Use what is there: a sign becomes `psxLambert({ map, emissiveMap: map, emissive: E, baked: true, side as before })`, so that the sun
  lights it by day and its own light carries it by night. `E` for: gantry signs `0x8c8c8c`, guide signs `0x6a6a6a`, the plaza's `sign` `0x8c8c8c` and `glass` (keep its color) `0x5a626c`,
  shop signs (`shopsign`) and `band` and `sign` in `props.js` `0xb0b0b0`, the gas station's `fascia` `0xa8aaac`, `atlas` and `shop` `0xb0b0b0`, `brandLit`, `red`, `yel`, `grn`: their
  own color as `emissive` at 0.75. Where the geometry has no normals or no baked light, give it both as its neighbours in the same mesh have them.
- Vending fronts: the same with `color: 0xb4b8bc`, `emissive: 0xc8c8c8`.
- `sign` in `build-lots.js`: `emissive: 0xb0b0b0`; `glow` stays.
- Does a material use `vertexColors`? Keep it, and check that the emissive light is not lost (three multiplies only the diffuse by vertex colors).
- By day nothing may look darker than the wall it hangs on; at night no sign may clip to white: in a unit test check the numbers you can (every one of the materials above is a
  Lambert with an emissive map or color), the eye check is done in review.

## 3. Four kinds of shopfront instead of one (finding 14)

- `shopfrontAtlas()` in `textures.js`: 128 wide, 512 high, four tiles of 128 by 128 above each other, each repeating to the left and right without a seam. `shopTexture()` stays as it is for
  the gas station.
  0: the shelves of today (draw them with the same code).
  1: an izakaya: dark wood `#3a2618` with a warm window band `#ffca7a` from y 40 to 92 behind a noren (five cloth strips `#7c1f1c`, 22 wide, from y 34 to 62, a pale mark on each), two red
     paper lanterns `#e2482c` 12 by 16 with a lighter middle.
  2: a cafe or barber: a large pane `#e9d9b4` from y 14 to 100 in a dark green frame `#1f3a30`, 6 thick, three hanging lamps `#fff0c8`, a counter `#8a6a44` from y 84, two dark people-high plants.
  3: a closed shop: a grey shutter `#6d7074` with a line every 6, darker at the foot, a paper notice `#d8d2c0` 14 by 18 and a small sign lamp `#ffd890` at the top.
- In `props.js` every use of `shopfront` picks its tile by the building: `k = [0, 1, 2, 3, 0, 2][seed % 6]` with a number of the building that does not change (its `seed`, or whatever it has), and maps v to
  `[(3 - k) / 4 + 0.002, (4 - k) / 4 - 0.002]` (check which way up v runs). `u` stays as it is, so the texture must wrap in u and clamp in v.
- The tile's own light stays as bright as today's for 0 and 2, 0.8 of it for 1 and 0.35 for 3: paint that into the texture.
- Still one material and one draw call.

## 4. Job places and lay-bys with a lamp (finding 17)

- Every apron whose id begins with `ap-`, and the pier's entrance, gets one lamp: a pole as `placeLamps` makes them (`WARM_LED`, 6.5 m high) at the corner of the pad that lies nearest to its road and is not on
  the way in, its arm toward the middle of the pad; `range: 22`. It must pass the same tests for a clear place as the others (try all four corners, then give it up).
- Every lay-by with a P sign gets a small light at the sign: `c: [1.0, 0.9, 0.7]`, `range: 8`, 2.2 m up. The five lay-bys where an undercover car waits look like the others.

## 5. The crossings with lights outside the towns

- 72 of 429 crossings with traffic lights lie outside every light's range. Each gets one `SODIUM` lamp by the rule that puts one 12 m before a main road's junction (`ARTERIAL_JCT_BACK`), also when the road through it is
  a mountain or forest road; what failed there for want of room is tried at 16 and 20 m and on the other side. Goal: 20 or fewer left. Print which are left and why.

## 6. The storm's sky has no holes (finding 18), and rain starts at once (finding 5)

- In the dome's shader the threshold for clouds goes to `mix(0.7, 0.2, uCloud) - 0.14 * smoothstep(0.8, 1.0, uCloud)`, and the night's `cloudDark` is lifted to `0x141a28` only in overcast: mix it in the shader by the same
  `smoothstep`, do not touch `daylight.js`.
- `World.setWeather` also calls `this.rain.update(0, level)`, so that the rain is there in the same frame as the clouds.

## Check

- `tests/night-leftovers.test.mjs` (Node, on Kuroshio through the hook the way `tests/town-lights.test.mjs` does it): boards have lights, job aprons have a lamp or a reason, crossings with traffic lights outside every light at
  most 20, no new lamp in a lane or a building, pool grid overflow at most 4 cells, the four tiles are different and wrap in u (compare the first and the last column).
- `node tools/propaudit.mjs --map=kuroshio` 0, and without `--map` 0. `npm run check`. While you work only the test files you touch; `npm test` once, at the end.
- The scatter must not take over 0.6 s longer than before.
- Tell me in your last message: what you did for each item, numbers before and after, what did not work out.
