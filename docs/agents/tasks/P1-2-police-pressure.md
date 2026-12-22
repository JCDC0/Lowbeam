# P1-2: Police on you within seconds (AGY 1, version 0.13.1)

Jc (2026-12-23): chases should be extremely hectic, like Need for Speed Rivals. Today a heat 5 chase is
mostly empty road.

Read `src/police/director.js` (`backup`, `nextKind`, `unitSpawned`), `src/police/stations.js`,
`src/police/units.js` (`roster`), `src/drive.js` (`stepPolice`) and `src/traffic/sim.js` (`spawnUnit`,
`spawnUnitFrom`, `pursuitSpeed`, `stepPursuit`, the removal rules at the end of `update`) first.

## Files

`src/police/dispatch.js` (new), `src/police/director.js`, `src/police/units.js`, `src/traffic/sim.js`,
`src/drive.js` (only `stepPolice`, the police fields of the constructor and `start`),
`tools/chasebench.mjs` (new), `tests/island/police-pressure.test.mjs` (new, imported by
`tests/island-police.test.mjs`), the police tests your change breaks, and the version, changelog and guide
files. Nothing in `src/render/`, `src/world/` or `src/ui/`: AGY 2 is in there.

## What is wrong, measured on 0.12.56

Heat 5, 60 s, an autopilot holding its speed, one run each in the browser. "Near" puts each unit on a lane
150 to 420 m from the player (`spawnUnit(player, kind, 150, 420, 900)`), the way it worked before B5.

| Route, speed aimed for | Rule | First cop within 50 m | Average cops within 50 m | Time with one within 50 m | Distance at spawn |
|---|---|---|---|---|---|
| Route 1 inner, 180 km/h | now | never | 0.00 | 0 % | 624 to 1,069 m |
| | near | 6.1 s | 0.73 | 39 % | 157 to 413 m |
| Route 1 outer, 119 km/h | now | 26.9 s | 0.38 | 13 % | 182 to 1,562 m |
| | near | 6.0 s | 1.19 | 60 % | 166 to 412 m |
| Sotokan ring, 90 km/h | now | 25.0 s | 0.37 | 13 % | 479 to 660 m |
| | near | 10.7 s | 0.83 | 41 % | 186 to 400 m |

The autopilot crashed at times, so read these as sizes, not exact figures. They point to four causes:

1. Every backup car starts at a station (B5 part 1), often a kilometer away.
2. Cars still driving over count toward the roster. `deploying` units are never removed for distance, and
   `backup` stops at `roster(heat).length`, which is 9 at heat 5. Nine cars far away mean no car close by.
3. A unit starts at a standstill in its bay, or at its lane's speed. A player at 180 km/h is gone.
4. Even "near" never averages 1.2 cops. Nine units, one every 1.5 s, is too few for this game.

There is also a bug in `stepPolice`: `calls.shift()` and the station's stock fall before
`spawnUnitFrom` has succeeded, so a call whose car finds no road is lost.

## Part 1: a bench first

`tools/chasebench.mjs`, in Node, with `Ground`, `TrafficNet`, `TrafficSim`, `PoliceDirector`,
`StationBoard` and a player that follows a lane at a fixed speed (no physics, never stopped by a hit).

- To run the real rules it needs the calls code that now sits in `stepPolice` (the `calls`, `callWait`,
  dispatch and spawn block). Move that block to a pure `Dispatcher` in `src/police/dispatch.js`, used by
  both the Drive and the bench. Move it with no change in behavior, fix the lost call, and commit.
- Routes: `c1-r` at 50 m/s, `c1-f` at 33 m/s, `sotokan` at 25 m/s. Heats 3 and 5, seeds 1 to 3, 60 s each.
- Print per route and heat: seconds to the first unit within 50 m, the average number within 50 m and
  within 150 m, the share of time with one within 50 m, the units on the scene, spawns the player could
  see, and the median and 99th percentile time of `TrafficSim.update`.
- It should finish in about a minute. Run routes in parallel processes if it does not.
- Put its numbers for the unchanged rules in your report. They are the baseline, not the table above.

## Part 2: the rules

1. **Where a unit joins.** The station still sends the car when its road to the player is 350 m or
   shorter, and it still sends every resupply batch. Otherwise the car joins on a lane near the player,
   in turn: behind (120 to 200 m back), from a side road or ramp ahead (150 to 350 m on), and from the
   oncoming side where the road has one. It takes no stock from a station.
2. **Never in view.** A unit may not appear where the player can watch it: outside the view
   (`VIEW_HALF`), or with no clear line to the player, or beyond the fog (`weatherLook(weather).fogFar`).
   Never closer than 120 m.
3. **At speed.** A unit joining behind starts at the player's speed plus 5 to 10 m/s, up to its kind's top
   speed. One joining ahead starts at its lane's speed.
4. **Only cars in the chase count.** The roster counts units within 450 m by straight line. A chasing unit
   beyond that for 4 s, out of the player's view, is taken off and its place goes back to the pool
   (`assigned`), so it is not a loss. Cars going home and parked roadblock units keep their own rules.
5. **More of them, sooner.** `roster` sizes 3, 6, 8, 11 and 14 for heats 1 to 5, keeping each heat's mix of
   kinds. The time between calls falls from 1.5 s at heat 1 to 0.6 s at heat 5. A pursuit opens with two
   units that join at once.
6. **They keep up.** From heat 3 a unit more than 80 m behind may pass its kind's top speed by 15 %, back
   to normal once within 40 m. A cruiser still cannot hold a Tsurugi on a long straight.

B5's resupply minute stays as it is: the road empties, one car is held, the station sends its batch.

## Done when

- The bench, average over the seeds, on all three routes:

| Heat | First unit within 50 m | Average within 50 m | Time with one within 50 m |
|---|---|---|---|
| 3 | 10 s or less | 2 or more | 60 % or more |
| 5 | 5 s or less | 4 or more | 80 % or more |

- Spawns the player could see: 0.
- `TrafficSim.update` at heat 5: the median no more than twice the baseline's.
- Escaping still works. A test at heat 3: a player who breaks every clear line and stops in a hideout gets
  `escaped`, and units keep being recycled while they search without giving the player away.
- Tests for: the station rule at 350 m, each way of joining, no spawn in view, the starting speed, a far
  unit going back to the pool, a call that is not lost, and the opening pair.
- Change an old test only where this brief changes its rule, and list each one in the report.
- If a target cannot be met without breaking a rule above, stop there and report the numbers. Do not widen
  a rule to pass the bench.
- `npm test` and `npm run check` pass.

## Round 2 (Claude, 2026-12-23)

Round 1 is committed. Diagnosis confirmed: units chase in single file, cut bends into the barriers,
and close too slowly. The rules change as below while the targets above stay.

1. **Swarm slots.** Each chasing unit within 150 m holds a slot relative to the player, assigned by
   nearness and kept until the unit is lost or swaps for a much closer one: two on the rear bumper
   left and right, one beside each door, two in front (only units that are already ahead), then rows
   behind at 9 m steps, three abreast. A slot is an along and across offset in the frame of the
   player's heading, the across offset clamped to stay on the carriageway. Units aim for their slot,
   not all for one point. From heat 4 the door and bumper slots push in and ram for about 1.5 s
   every 4 to 6 s, never all at once.
2. **Police follow police closely.** In `stepChase`, another chasing unit ahead is followed at 3 m
   plus 0.25 s of headway, and only when it overlaps the unit's own path across the road; civilians,
   wrecks, parked units and barriers keep the present careful rule.
3. **Follow the road, not the chord.** When the unit and the player are on the same road (or linked
   carriageway pieces) and more than 20 m apart, aim along the road: the point on the road's path a
   lookahead of about 0.8 s ahead of the unit, plus its slot's across offset. The straight aim stays
   for the last 20 m, off-road, and when they are on different roads with a clear line. Brake for the
   bend ahead with the speed the bend's radius allows. Self-destructions against walls must fall to
   nearly nothing, printed in the bench as a column.
4. **Closing speed.** Replaces the 15 % rule: farther than 60 m behind, a unit may go up to the
   player's speed plus 12 m/s at heat 3 and plus 20 m/s at heat 4 and 5, never above 1.35 times its
   kind's top speed; it blends back to normal between 60 and 30 m. A unit joining behind starts at
   that speed. It may join from 80 m behind when that spot is outside the view.
5. **Joining ahead on one-way roads.** On an expressway a unit may also join ahead on the player's
   own carriageway where there is no clear line (past a bend, a crest or a deck) or beyond the fog,
   driving at 60 to 75 % of the player's speed so the player runs into it, then takes a front slot.
   Aim for one join in three from ahead.

Escaping must stay possible: the hideout test stays, and add one where a player at heat 3 with a
car faster than every unit breaks the clear line through side streets and reaches cooldown. Units
must not jitter or oscillate around their slots: add a test that a unit behind a player at a
constant 30 m/s settles, its across speed under 1 m/s after 6 s. Add tests for each rule. Keep the version 0.13.1 and extend its changelog entry and the guide.

## Round 3 (Claude, 2026-12-23)

Rounds 1 and 2 are committed. Why heat 5 still averages about 2 and not 4: units wreck each other
after joining fast, and slow kinds fall away as soon as they come near.

1. **Police do not wreck police.** A hit between two chasing units keeps its push and its spin but
   takes 10 % of the usual hit points, and never makes either one `knocked` under 12 m/s closing.
   A hit against a fresh wreck costs a unit 35 % of the usual.
2. **Holding speed.** Within 60 m of the player a unit's top speed is at least the player's speed
   plus 3 m/s, up to 1.25 times its kind's top speed (heat 3) or 1.35 times (heat 4 and 5), so a
   Rhino or a cruiser that got there stays there. Beyond that cap the player still pulls away.
3. **Arriving.** A unit closing faster than 8 m/s on its slot starts to slow so it meets the slot's
   speed on arrival at no more than 6 m/s2, instead of braking late behind the others. Units aim
   for the across position of their slot from 60 m out, so arrivals fan out before they reach the
   pack.
4. **Round wrecks.** Chasing units steer round wrecks and burnt units like round a slow car,
   looking 3 s ahead, choosing the side nearer their slot; they brake for one only when neither
   side has room.
5. **Bends.** `bendSpeed` may use 10.5 m/s2 of grip for a chasing unit on a dry road (7.9 in a
   storm), since the player's car holds 13. Print how often a unit is slower than the player because
   of a bend.
6. **Joining fast.** On an expressway with the player above 40 m/s, half the joins come from ahead
   and the behind joins start at 80 to 110 m.
7. **The slots fill.** Let two more units ride beside the outer rows: rows behind start at 9 m,
   not 15.8 m, wherever the bumper slots are taken; a free slot nearer the player is taken by the
   unit behind it within 1 s.

Targets as before: heat 5 first contact 5 s, average 4 within 50 m, 80 % of the time; heat 3:
10 s, 2, 60 %. The `c1-r` route at 50 m/s counts as met with an average of 2.5 at heat 5 and 1.5
at heat 3 (that is 180 km/h on open road, and the player should gain something by speed).

Tests for each rule, and keep the settling, hideout and side street tests. Version stays 0.13.1:
extend its changelog entry and the guide. Change one thing at a time, bench after each, keep only
what helps, and report the final table. Never weaken a rule or a test to reach a number.
