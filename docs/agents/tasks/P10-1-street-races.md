# P10-1: Street races (0.22.0, Helium lane 1)

Jc: "Add street races". Today the street racers cruise the expressway fast and race nobody unless the player presses H. Measured in the game over 4 minutes each: a patrol chases a racer 11 times
on the expressway, but once or twice in the valley and the city, where hardly any racer comes. After this, races of three or four racers break out near the player on every kind of road, and the police
join in. Read `docs/agents/ARCHITECTURE.md` first (Conventions, "Two maps", Traffic, Police).

## The race (`src/race/street-race.js`, new, pure: no three.js, no DOM)

```js
export const RACE = { every: [50, 110], first: 25, racers: [3, 4], length: [2000, 4000], grid: 14, min: 220, max: 430, pace: 1.55, lose: 700, time: 150, police: 0.6 };
export class StreetRaces { constructor(net, rand); step(dt, sim, scene); get active(); reset() }   // scene: { player, pursuit, duel, rally, seen(x, y, z) }
```

- **When.** The first `first` s after a drive starts, then a random time in `every` after the last one ended. Only one at a time. None starts during a pursuit of the player, a duel or a rally;
  one that is running goes on when a pursuit begins.
- **Where.** A lane start point `min` to `max` m from the player that the player cannot see (`seen` false), on a road of class expressway, arterial or the like: never a `street`, a dirt track, a ramp or
  `kuro` while the rally runs. Prefer, two times in three, a start from which the route passes within 150 m of the player.
- **The route.** A list of lanes with `length` m in all, walked link by link from the start: at a crossing or an end take the link that goes on along the largest road, never one whose turn is over 100 degrees, never a
  lane twice, never a `street` or a dirt track. If fewer than 1,500 m come out, try another start; give up after 12 tries a second, so that no frame pays for it.
- **The grid.** `racers` cars of different racer kinds, `grid` m apart in line (on two lanes abreast where the road has them), at half the limit, on spots where `sim.crowded(lane, s, 12, 12)` is false. They count
  apart from `rivalTarget` (the five of the expressway stay), and nothing else is removed for them. Each gets `a.race = { id, route, at, place, done }`.
- **The end.** A racer that reaches the end of the route is done and drives on as an ordinary racer that leaves (fades when the player cannot see it, or past `lose`). The race ends when all are done, wrecked, or
  gone, or after `time` s. A race of which every car is over `lose` m from the player ends quietly.
- `place` (1 to 4) is by the distance left on the route, refreshed four times a second.

## How they drive (`src/traffic/sim.js`, keep it small)

- A car with `a.race` takes its links from the route (set `a.plan` or `a.end` where `choose` would roll the dice; look at `choose` and `planRoute`), and is never recycled for being off the expressway while its race
  runs (the rule at the end of `update` with `LEAVE_RANGE`).
- Speed: the lane's limit times `pace`, times a rubber band by place (first 0.94, last 1.1), capped by `curveSpeed` as racers are now, and by the breakers' cap.
- They do not stop at red lights or give-ways, but slow to 14 m/s for one and hold if a car is within 2.5 s of the crossing (`yieldClear` with a shorter time). They still brake for whatever is in front (`leader`).
- Passing. On roads with two or more lanes a direction `maybeChange` does it already: give race cars the duel's rules there. On roads with one lane each way a race car behind something slower by 4 m/s or more
  swings out into the oncoming lane: only on a stretch with under 0.15 rad of turn over the next 120 m, no junction within 80 m, and nothing coming that would meet it within 5 s. Do it as a side
  offset (`a.side`, 0 to one lane width, moved at 4 m/s, added where `ex`/`ez` are added), leave the passed car out of `leader` while `a.side` is over 2 m, and come back when 6 m clear, or at once when something comes and there is room behind.
  The oncoming lane's drivers must see it: list the car in both lanes in `sortLanes` while it is out.
- They must not touch the player on purpose. They keep the rules they have for being rammed (`hostile`).

## The police

- A patrol within 120 m of a race car with a clear line takes it up with chance `police` a second (now `TAIL.chance` 0.3 within 80 m for any racer; leave that rule for the others), and a second patrol may take
  another car of the same race (`TAIL.max` 2 while a race is on). `TAIL.over` does not count for race cars: racing is enough. If no patrol is within 400 m, the race asks for one, once, 15 s in: `sim.spawnUnit(player, 'police', 200, 420)`,
  out of sight, which goes back to patrolling or leaves after.
- When a pursuit of the player starts, tails end as they do now.

## What the player sees

- Banner when a race starts within 450 m: `STREET RACE`, sub `n RACERS ON <road name>`, tone `race` if the banner has it, else the plain one. No banner while a pursuit is on.
- The map screen: race cars are violet as racers are, with their place beside them, and the race's route as a violet line at 0.5 alpha, 3 px, to a small checkered flag at its end, while the race runs. The minimap: the cars as
  racers show there now (if they do not, leave it), plus nothing.
- `window.__lowbeam.races` exposes it: `{ active, start() }`, `start()` forcing one now for the checks.

Not in this task: the player entering a race, prizes, bets, new cars, new sounds.

## Wiring

`Drive` owns it (`this.races`), steps it after `traffic.update`, resets it on `start`, tow and bust. It must go on in `Drive.coast` (the map in slow motion), which calls `update`, so nothing is needed there.

## Files

Yours: the new file, `sim.js`, `drive.js`, `main.js` (a line or two), `map.js`, `minimap.js` only if needed, `tests/street-race.test.mjs` (new; start it as `tests/kuroshio.test.mjs` starts, so that it runs on the game's map).
Not yours: `net.js`, `design.mjs`, the police director, docs, version numbers, the changelog.

## Checks (in `tests/street-race.test.mjs`, one file, under 25 s)

1. A route on Kuroshio from 20 random starts is 1,500 m or more, connected link by link, with no street and no lane twice.
2. Whole races: at `c1-r`, `tani`, `chuo` and `misaki`, a player parked beside the road, three seeds, the sim stepped at 1/15 for 120 s with normal traffic. Assert over all twelve: at least 80 % of the race cars finish or are still racing at the end,
   at most 15 % of them wrecked, their mean speed over the lane limits is above 1.1, and the civilians knocked are under 2 a race. Print the numbers with `console.log`, since they go in the report.
3. On a two-way road a race car passes a slow civilian, and does not when a car is coming.
4. A patrol beside a race takes it up; with a pursuit of the player on, no race starts.
5. The existing tests stay as they are, above all the expressway's city end (`tests/kuroshio.test.mjs`) and the junction rules: cars without `a.race` must drive exactly as before.
