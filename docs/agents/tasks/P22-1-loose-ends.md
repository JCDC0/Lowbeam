# P22-1: Loose ends of play (0.44.0)

What two reviews found and nobody mended yet, each checked in the code by Claude (2026-12-24). You own `src/drive.js`, `src/core/store.js`, `src/police/{director,heat}.js`, `src/race/{duel,street-race,pursuit}.js`, `src/render/skids.js`, `src/world/build-resort.js`, `src/ui/{menus,pursuit}.js` and tests. Not `src/traffic/*`, not the rest of `src/world`.
The five cars, their speed and strength, and the five skills stay as they are.

## Build

1. **Why they are after you.** The PURSUIT banner says only the heat. The director's `start` event gets a `why`, and the banner's sub reads `<REASON>   HEAT n`: `SPEEDING` (with the speed: `SPEEDING 184 KM/H`), `SPEED CAMERA`, `RACING`, `YOU RAMMED THEM`, `TOO CLOSE` (a near miss), `PROPERTY DAMAGE` (a breaker), `THEY KNEW YOU` (heat still held, seen again), `THE CRATE`, `THE HOT CAR`.
   Find every way a pursuit starts (`Heat.attention`, `chaseProvoke`, `breakerProvoke`, `undercoverProvoke`, the jobs, a racer chase the player got into) and give each its word; the undercover car keeps its own banner. An unknown cause shows only the heat.
2. **A duel ends with a word.** When the rival is a wreck or is gone (`stepDuel`), the duel is won, with the full prize if the player hit the rival in the last 6 s and half of it if not: the end text is `RIVAL WRECKED` or `RIVAL GONE`. When a duel is dropped for a pursuit, a job, a tow or the menu, the panel says `DUEL OFF` for 3 s, except on `start`.
3. **Hits count in a duel.** `duel.update` takes `hits` and nobody gives it any. Give it the hits of this step between the two (one a second at most each way, over 4 m/s): the one who drove into the other (the greater share of the closing speed) loses `HIT_DRAIN`. And hits with a wall over 6 m/s count against the player.
4. **The clock that kept them seeing you.** `director.js`: while the resupply clock runs the player counts as seen, so ESCAPE cannot fill for up to a minute. Take that out: `seen` is what is seen. If the clock ends while the player is not in `pursuit`, no batch comes and `resupplyArmed` is true again, so that a later low point can call one. Look at what else leaned on it (`keep`, `recruit`, the bust).
5. **Empty roads.** In free drive (no pursuit, duel, rally, race joined) count the seconds with no racer, race, patrol or chase within 500 m. After 35 s the next street race may start at once, near the player (`near`, not `RACE.far`), on any road of its classes, the valley and mountain roads too; the count starts again when one is near. Measured before: 77 to 87 s of nothing on TANI, 74 s on SHIRAMINE PASS.
6. **A racer that lost the race's road** (knocked onto another one, 2 in 88): when it has not been on its route for 15 s it is out of the race and drives on as an ordinary racer.
7. **Two tabs, one save.** `store.set` reads the stored object first and changes only its own key, so a second tab no longer puts the other's garage back. A `storage` event refreshes the copy in memory.
8. **Work for nothing.** `skids.js` sends all 3,000 marks to the card every half second even when there is not one: only when a mark is alive or has just died. The Ferris wheel's neon and spokes (`build-resort.js`) take the fog like every lamp far away does (look how the lamps' glow does it), so that it does not shine through a storm.
9. **The report of a chase** when it ends: `ESCAPED` says in its sub the time and the bounty carried, `BUSTED` the fine and what was lost; if both do already, leave it and say so.

## Tests

One for each of 1 to 7 in the files that test these modules (`tests/drive.test.mjs` for what needs the real `Drive`), each failing without its change. Correct an old number only where one of these rules moves it, and list it. Never weaken a test to pass it.
