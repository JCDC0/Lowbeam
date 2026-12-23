# P8-2: Pursuit breakers, the bodies and the fall (0.19.0, Opus lane)

You design and build what P8-1 breaks. The rules lane works at the same time; its interface (`BREAKER_KINDS`, `FALL`, `Breaker` in
`docs/agents/tasks/P8-1-breaker-rules.md`) is fixed: copy those constants into a local `src/world/breakers.js` stub if it is not there yet (theirs
wins in the merge). You write `src/world/breaker-view.js`:

```js
export class BreakerView { constructor(list, grid); group; update(dt, camera) }
```

## The four, all Japanese, all readable as "hit me" from 80 m at dusk in rain at 150 km/h

- **scaffold** (足場): steel tube frame, plank decks, green or blue safety mesh, the 安全第一 banner with its green cross, two red work lamps blinking.
- **sign**: a roadside neon tower (パチンコ or ホテル, vertical, bulbs running round its edge) on two lattice legs, lit; sparks and goes dark in the fall.
- **tank**: a village water tank on four braced legs, rust, a ladder, the town's name in kanji, a red lamp on top; bursts: a sheet of water over the road.
- **logs**: cut cedar trunks stacked on a stand held by two chained posts, white cut ends, a yellow and black board; the chain goes and they roll across.

Each on its lot (14 by 8 m, `ground.aprons`): draw the lot too (packed gravel or old concrete, level at the pad's height, no gap to the shoulder),
with a yellow and black striped edge and two blinking amber lamps at its corners, so a driver learns the look.

## The fall

A function of `breaker.t` alone, so it cannot drift from the rules: parts in groups that break away in turn from `FALL.lag`, all on the road at `FALL.land`, over the
whole zone (local z 0 to `reach`, x within `w / 2 + 1`), one bounce, then lying until `FALL.gone`, sinking and gone within 2 s after that; standing again when `t` is null.
Weighty: slow start, fast end (rotation about the foot by gravity, not linear). Dust ring and splinters at `land`; sparks for the sign, water for the tank.
From the driver's seat you pass under it as it starts to tip: check that nothing passes through the camera of a car leaving at 40 m/s.

## Limits

4,000 triangles standing each; far ones (over 350 m) hidden; standing ones placed once and merged by kind (look at `freeze` in `build-trees.js`), a falling one in its own
small group made at the hit; no work a frame while all stand except the lamps' blink (one uniform). At most 3 draw calls each near ones, 0.3 ms in all. Materials from `psx.js`,
baked false, night and rain right (`wet`, `lit`). Text through `FONT` in `fonts.js`.

## Then

The kei truck and the tanker (`fleet.js`, `kinds.js`): the last boxes on the road, as P7-3 asked.

## Done when

Seen in the game on your own port (8064) at dusk and at night: each kind standing, at 0.4, 0.8, 1.2 and 5 s, from the road before it, from behind it and from the chase camera
passing it. Tests for the pure parts (part motion inside the zone at `land`, back in place at null). `npm run check`, `npm test`. Commit on `overhaul/p8-bodies`. Report with the
numbers you measured and what you could not check.
