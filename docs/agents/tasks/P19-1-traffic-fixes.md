# P19-1: Traffic fixes (0.42.0)

From a measured review (2026-12-24). You own `src/traffic/sim.js`, `src/traffic/net.js` and the tests named here, nothing else.

## Already in your folder, do not change or revert

`git diff` is hidden from you, so here is what is there: `myTurn` counts only the first car of the other road (`firstOut`); `blockedBeyond` ignores a
line the car has no room to wait at; the end of a curve clears the signal; `stepHome` spreads the searches and gives up by the distance to the
player; `startLaneChange` uses `chooseEnd`; `signalForTurn` signals exits to the left and turns at crossings; in `net.js` the merge radius is 26,
`route` has a straight line check and numeric keys, and `linkCrossings` puts no second line inside a crossing's box.

## Build

1. `sim.js`, `stepDrive`, the planned turn of a car that is not `racing`. When the lane it turns into is crowded and its own lane has no `ends`,
   it must wait instead of driving on into a dead end:
   `if (!this.crowded(m.lane, m.toS, 14, 14)) this.moveTo(...as now...); else if (!a.lane.ends.length && !a.lane.closed) { a.plan = m; a.s = m.at; a.speed = 0; }`
2. `sim.js`, `collideWithPlayer`, both places that add to `this.policeHit`: only a hit of `PLAYER_CREDIT_MIN_HIT` or more on a unit that is not
   destroyed counts. `if (!a.destroyed && hit >= PLAYER_CREDIT_MIN_HIT && (!a.chase || this.heat > 0 || (hit >= 6 && !standing))) this.policeHit += hit;`

## Tests

The map the player drives is Kuroshio: see how `tests/kuroshio.test.mjs` and `tests/street-race.test.mjs` get its net, and do the same. Put the new ones in a
new file `tests/traffic-flow.test.mjs`. Each must fail without its change.

1. `tests/island/blinkers.test.mjs` line 218: an exit leaves to the left (-1). Add a right turn at a crossing (1) and a left one (-1).
2. One sedan before the line of lane `chuo:r0` at s 1501, on an empty road, is through within 34 s.
3. The end of `ohashi` for 120 s with the player standing there: no car's `still` passes 60.
4. For every two lit stops of one lane within 12 m there is a moment in 0 to 33.2 s (steps of 0.2 s) when `lightState` is green for both.
5. After a lane change on `ohashi`, `a.end.weight > 0`.
6. A unit going home (`stepHome`) whose station is over 2,000 m away by road is still in `agents` after 20 s with the player 100 m off.
7. A civilian whose last turn is crowded and whose lane has no ends waits at `m.at` and stays in `agents` (road `shirahama-oki`).
8. Pushing a destroyed unit adds nothing to `policeHit`; one 10 m/s hit on a live unit in a pursuit does.

If an existing test fixes an old number that these changes move, correct that number and list it in your report. Never weaken a test to pass it: if one
fails for another reason, leave it failing and say so.
