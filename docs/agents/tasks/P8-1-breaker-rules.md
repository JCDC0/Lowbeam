# P8-1: Pursuit breakers, the rules (0.19.0, Helium lane 1)

Most Wanted's signature: ram something tall beside the road, and it comes down across the road on the police behind you. The lots
are in the map (`APRONS` with a `breaker` kind in `src/world/kuroshio/design.mjs`, 26 of them; in `ground.aprons` as pads, `pad.station.breaker`).
You write the rules, the wiring, the reward, the marks and the sound. The Opus lane writes the bodies and their fall (P8-2) at the
same time: keep to the interface below exactly. Read `docs/agents/ARCHITECTURE.md` first (Conventions).

## Interface: `src/world/breakers.js` (new, pure: no three, no DOM)

```js
export const BREAKER_KINDS = {   // meters: w along the road, h tall, d deep, away from the road
  scaffold: { w: 9, h: 10, d: 2.4 }, sign: { w: 7, h: 12, d: 1.8 }, tank: { w: 5, h: 11, d: 5 }, logs: { w: 9, h: 4.5, d: 3.6 } };
export const FALL = { lag: 0.3, land: 1.15, hot: 3.2, gone: 25, back: 240 };   // seconds after the hit
/** @typedef {{ id, kind, road, s, side: 1|-1, x, y, z, yaw, reach: number, t: number | null }} Breaker */
export function placeBreakers(ground)          // Breaker[]; [] on a map without them
export class Breakers { constructor(list); list; trigger(b); step(dt, scene) }
```

`x, y, z`: the middle of the standing body's foot. It stands on its lot with its street face 0.6 m behind the lot's road-side edge.
`yaw`: the model's +z points across the road (local x runs along the road). `reach`: from the street face to the far edge of the
carriageway, at most 16. `t`: null while it stands, else seconds since the hit. View and rules read the same object.

## Rules (`Breakers`, tested as numbers)

1. **Trigger.** The player's car (its three circles, as `Colliders` uses them; take the radius from there) touches the standing footprint
   (`w` by `d`) at 12 m/s or more: `t = 0`. Slower, the footprint is a solid box: push out as any wall. The breaking car keeps 88 % of its speed, gets
   `jolt` and `Drive.bump` for a 5 m/s hit, and is never harmed by its own breaker: it must not be hit by the fall. A police or racer car
   that touches it does nothing; only the player breaks breakers. A hint of generosity: the box is 0.5 m larger to the road side.
2. **Fall.** From `lag` to `land` it falls over the road (P8-2 draws it). At `land` every agent inside the zone (local x within
   `w / 2 + 1`, local z from 0 to `reach`) is hit; then until `hot` every agent that drives into the zone is hit once. A police unit: destroyed
   if a cruiser or unmarked, 70 % of its hit points if an interceptor or a Rhino, credited to the player (`playerHitAt`, so
   bounty, banner and combo work as they do), knocked with `tumble`. A racer or a civilian: wrecked / knocked as by a hit of 9 m/s. Civilians
   inside the zone when the player triggers get to brake: no damage to one that stands still. Until `gone` the police that come from behind see
   the zone as blocked: they brake for it and pass at 8 m/s or less (use what `leader` or the free scan already do for wrecks; no new avoidance).
   After `gone` the rubble is flat and nothing. After `back` seconds, and only when the player is over 300 m away, it stands again.
3. **Reward.** In a pursuit: 4,000 yen of bounty for the breaker, one infraction, the banner `PURSUIT BREAKER` (tone good) with sub
   `n TAKEN OUT` if it takes units at `land` (join the takedown banner that exists, do not show two at once), one weapon bar of charge. Outside a pursuit:
   it falls, a patrol that sees it (60 m, clear line) starts a pursuit as ramming a unit does.
4. **Marks.** While a pursuit is on, standing breakers within 900 m are red triangles on the minimap (at its rim when farther than its range, at most
   the three nearest), and all standing ones on the map screen, with a legend row `PURSUIT BREAKER`. Not outside a pursuit on the minimap; on the
   map screen always, dim.
5. **Sound** (`src/audio/audio.js`, through `effects`): a crack and metal groan at the hit (0.5 s), a low crash with debris at `land` by distance;
   logs are wood: dull knocks. No files.

## Air time

In `NitrousEarn`: a new reason `air`: 0.6 s or more with all wheels off the ground (`state.air` or what the physics has; look in `physics.js`),
paid on a landing that keeps the car upright: 0.06 per 0.5 s, at most 0.2 for the bottle and the same as weapon charge. The word on the HUD is AIR.
The tracks' yards and five roads have jumps for it.

## Wiring

`Drive` owns a `Breakers` (list from `world.scatter.breakers`, which you add at the end of `scatterWorld`, with `BreakerView` from
`src/world/breaker-view.js` made in `world.js` like the other views: `new BreakerView(list, grid)`, `.group`, `.update(dt, camera)`; until P8-2 lands,
guard for the file not existing by adding a five-line stub of that name, which the merge will replace). `window.__lowbeam.breakers` exposes the object.
`reset`, tow and bust must not leave a half fallen one: `t` runs on by itself.

## Files

Yours: `breakers.js`, the wiring in `drive.js`, `main.js`, `scatter.js` (one line), `world.js` (three lines), `sim.js` (small), `minimap.js`, `radar.js`, `map.js`,
`map-view.js`, `nitrous-earn.js`, `weapons-hud.js` (the word), `audio.js`, tests. Not yours: `breaker-view.js` beyond the stub, `fences.js`, `design.mjs`, docs, version, changelog.

## Done when

`tests/breakers.test.mjs`: placement on Kuroshio (26, all footprints off every lane by 0.6 m, inside their lot, the zone covers the whole carriageway; run
that part under `tools/kuroshio-hook.mjs` in `tests/kuroshio.test.mjs`), trigger speed, solid below it, the fall's zone and times, each unit kind's
damage, one hit per agent, credit to the player, the reset rule, air time. `npm run check` and `npm test` pass (run the tests in the foreground and wait
for them). Report what differs from this brief and what you could not check. Do not commit.
