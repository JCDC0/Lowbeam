# P9-1: Undercover cars (0.20.0, Helium lane 1)

Most Wanted's unmarked cars: one sits dark in a lay-by, and a player who comes past too fast finds it behind him. The spots for it have been in the old map
since 0.9; nothing ever used them. Kuroshio now has 16 lay-bys (`LAYBYS` in `src/world/kuroshio/design.mjs`; pads in `ground.aprons` with `layby: true`, 18 m along the
road by 6 m). Fences and trees already leave them open. You draw them, and put the cars in them. Read `docs/agents/ARCHITECTURE.md` first (Conventions).

## The lay-by (`src/world/build-laybys.js`, new; three.js allowed)

One merged mesh for all: old asphalt at `pad.h` + 0.02 over the pad's rectangle, tapering to the road's edge over 8 m at both ends (a trapezoid), a white line
along the road side broken every 2 m, a P sign (blue square, white P, on a 2.2 m post) at its far end, and one trash can or vending-size box on every third. Materials
from `psx.js` with `wet: true, baked: true`, text through `FONT`. At most 1 draw call for the ground and 1 for the furniture. The post is a circle collider (r 0.08) added in `scatter.js`.

## The cars (`src/police/undercover.js`, new, pure)

```js
export const UNDERCOVER = { cars: 5, watch: 60, over: 1.3, react: 0.9, range: 700, again: 180 };
export function laybySpots(ground)     // { id, x, y, z, yaw, road, s, side }[], [] where there are none
export class Undercover { constructor(spots, rand); step(dt, scene) }   // returns orders, touches nothing
```

- **Where.** `cars` spots are chosen at random when a drive starts and again whenever the player is over 1,500 m from a used one (`again` seconds after it was used), never
  two on the same road within 1,500 m. A car is spawned only when the player is within `range` and at least 250 m away or without a clear line to the spot, and taken away beyond `range` + 200.
  It stands on the middle of the lay-by, parallel to the road, nose the way its own side of the road drives.
- **What.** The kind the game calls the unmarked car (find its id in `src/police/units.js`). Mode `parked`, light bar off, lamps off, engine silent. It is not
  drawn on the minimap or the map and has no amber mark until it moves. It must not count as a roadblock unit, a patrol, or a unit of the pursuit, nor against
  the civilians' target. Read how roadblock units are spawned and unparked in `sim.js` (`spawnParked`-like code near line 727, `stepParked`, the `unpark` flag) and reuse it.
- **What it sees.** Outside a pursuit: the player within `watch` m with a clear line (`clearLine`), faster than `over` times the road's limit, or in a duel, or ramming it. `react`
  seconds later its lights and siren come on, it pulls out and the pursuit starts at once (the way ramming a unit starts one), with the banner `UNDERCOVER UNIT`, sub `YOU WERE CLOCKED AT n KM/H`,
  tone police. In a pursuit already on: a player who comes by within `watch` brings it in as one more unit from the assigned pool (`unitSpawned()`), no banner.
- **Pulling out.** From `parked` it goes to the free chase it would have as a unit near the player (`stepChase`), first straight along the lay-by. It must not cut through the fence or the P sign.
- **Rammed while parked** at 6 m/s or more: it is hit like any parked unit and the pursuit starts.

## Wiring

`Drive` owns it (`this.undercover`), steps it beside the director, carries out its orders, resets it on `start`, tow and bust. `window.__lowbeam.undercover` exposes it. World: `build-laybys.js` called in
`world.js` beside `buildFences`.

## Files

Yours: the two new files, `drive.js`, `sim.js` (small), `main.js` (one line), `world.js` (three lines), `scatter.js` (the posts), `minimap.js` and `radar.js` only if a parked car shows there, tests. Not yours: `design.mjs`, `fences.js`,
`weather*`, `audio/*`, `net.js`, docs, version, changelog.

## Done when

`tests/undercover.test.mjs` (pure rules: choice and spacing, spawn and removal distances, speed and duel triggers, reaction time, in and out of a pursuit, reuse) and one test with the real sim in
`tests/kuroshio.test.mjs`: a parked car on each of three lay-bys pulls out behind a player at 40 m/s and is within 60 m of him and on the road 8 s later, never having touched a fence at over 3 m/s; no spot's car
stands within 0.6 m of a lane. `npm run check` and `npm test` pass (run them in the foreground and wait). Report what differs and what you could not check. Do not commit.
