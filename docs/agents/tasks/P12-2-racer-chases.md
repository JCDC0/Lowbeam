# P12-2: The police chase racers, up to heat 5 (0.24.0, Helium lane 2)

Jc: "Add also ongoing races and cop chases with variety of heat, so there can be racers where their heat is 5 and have 30 cops chase them."
Read `docs/agents/ARCHITECTURE.md` first (Conventions), then `P10-1-street-races.md`: a chase uses the races' routes and cars. The world must feel like it goes on without the player: they come round a bend and thirty police cars go by after one racer.

## 1. What a chase is (`src/race/world-chase.js`, new, pure)

```js
export const CHASE = { first: 40, every: [70, 140], min: 260, max: 520, lose: 900, units: [3, 6, 11, 19, 30], weights: [0.28, 0.24, 0.2, 0.15, 0.13], climb: 45, last: [70, 150] };
export class WorldChases { constructor(net, rand); step(dt, sim, scene); start(sim, scene, heat); get active(); takeNews(); }
```

- One chase at a time. The first starts 40 s into a drive, the next 70 to 140 s after the last ended. None starts while the player is in a pursuit, a duel, a rally or has joined a race, nor within 25 s of the end of one.
- It starts out of the player's sight, 260 to 520 m off, on a route that **passes the player**: try the routes of `buildRaceRoute` from several starts and take the one that comes nearest to the player's road within its first 900 m. One in three is a whole race: two or three racers under the same chase.
- The racer has its own heat, 1 to 5, drawn by `weights`, and one level more every 45 s up to 5. Police cars after it: 3, 6, 11, 19, 30 at heats 1 to 5, by the kinds the roster uses at that heat (`units.js`). They come in over the first 10 s from behind it, unseen, never nearer than 120 m to the player while in view (the rule `Dispatcher` has: find it and use it).
- The racer drives at 1.45 to 1.9 times the limit by heat, using the race's lane changes and its boldness at crossings, and keeps going: routes are joined to the next one before they end.
- It ends one of four ways: **busted** (under 3 m/s for 3 s with three units within 14 m; they box it in, stand 5 s and drive off), **wrecked**, **escaped** (after 70 to 150 s: the units fall back one by one and go home), or **lost** (over 900 m from the player: all taken away unseen).
  Every police car and racer that is left over goes home the way units do after a pursuit (`leave`) or fades out of sight. Nothing may pop in or out in view.

## 2. Thirty cars after one

A pack, not a pile. The units are `quarry` cars (`stepTail` in `src/traffic/sim.js`); a new `chase` slot on the agent says which place it holds.

- The first four are on it: two behind its bumper, two beside its doors, driving free as units do with a clear line (`stepChase` with the racer as target). They ram it from heat 3 on, 1.2 s every 5 s, one at a time.
- The rest drive **on the lanes** in a column behind, filling every lane of that direction, 10 m apart at 20 m/s and 0.55 s apart faster, changing lanes only to pass wrecks and slow cars. They keep the pack's speed, so gaps close by at most 12 m/s more.
- A unit in front that is wrecked is replaced by the next. `TAIL.max` and `TAIL.time` do not apply to a chase; the ordinary patrol that takes up a speeding racer stays.
- Civilians near it panic as they do in the player's pursuit (`manners.js`).
- At heat 3 and more one helicopter flies with it: the present way (`tailedRacer` in `drive.js`) with the chase's racer.
- Lights are on for all of them; the siren of the nearest three is heard as now.

## 3. The player and it

- The chase does not turn on the player for driving near it. If the player rams a unit, or a racer shoots at the player, nothing new. If the player hits a unit at 6 m/s or more, or stays within 30 m of the pack over the limit for 6 s, the last three units of the column take up the player: the ordinary way a pursuit starts (`provoke` in the director), at the heat the police hold for the player. The rest stay on the racer.
- When a pursuit of the player starts, a running chase goes on, but no unit is added to it, and its cars do not count toward the player's roster, slots or the pursuit HUD's counts. Swarm slots, `inChaseCount` and `rosterLeft` must not see `quarry` units: check them all.
- A police car taken out in someone else's chase by the player pays its bounty as always.
- Taking out the racer by ramming it pays `4,000 x heat` yen, with the banner `RACER STOPPED` and the sum.
- H beside the racer does nothing during a chase.

## 4. Seen

- A banner when one is within 450 m and on its way to the player: `POLICE CHASE`, under it `HEAT 5   30 UNITS   TANI KAIDO`, once a chase, tone `amber`. When it ends within 600 m: `RACER BUSTED` or `RACER ESCAPED`, small.
- On the map screen the racer is violet with its heat beside it (a flame and the number, as at the minimap), the units red and blue, as they are now. The minimap shows them all within its range, but at most 14 chevrons of a chase, the nearest.
- `window.__lowbeam.chases.start(heat)` and `.active`, for checks.

## 5. Cost

- Police kinds need room for 34 instances (`TrafficRenderer`, `max`), the others keep theirs. The flares and beams have their limits already.
- `TrafficSim.update` with a heat 5 chase and 38 civilians takes at most 2.2 ms on average and 6 ms at the 99th percentile in Node on this machine (`node` in a test with `performance.now`, generous bounds of 5 and 15 in the assertion). Units in the column look only at their own lane and its neighbors (`byLane`), never at every agent.
- Civilians keep their number: chase cars do not count toward the spawn target.

## Files

Yours: `src/race/world-chase.js` (new), `src/race/street-race.js` for sharing the route builder only, in `src/traffic/sim.js` the section from `startTails` to `endTail`, the spawning of the units and `stepPursuit` where the quarry needs it, `src/traffic/render.js` for `max` only, `src/police/director.js` where counts must leave out quarry units, in `src/drive.js` a block beside `stepRace`, `src/main.js` for the debug hook,
`src/ui/map.js` and `src/ui/minimap.js` for the marks (not the helicopter's icon), tests.
Not yours: `steerToLane`, `knock`, `stepWreck`, `stepKnocked` and turning in `sim.js` (the orchestrator is changing them now), helicopters, `src/world`, `style.css`, the docs, version numbers.

## Checks

- Tests on Kuroshio: a heat 5 chase has 30 units within 20 s and holds 24 or more for 60 s; over five seeds of 90 s no more than 8 of the units are wrecked, and no unit stands still for 10 s while its racer is moving; none starts in a pursuit; the player's `inChaseCount` stays 0 with a chase beside a player who does nothing; every agent of a chase is gone or a normal patrol 40 s after its end.
- The pack holds together: at heat 5, at 30 s, at least 20 units are within 260 m of the racer.
