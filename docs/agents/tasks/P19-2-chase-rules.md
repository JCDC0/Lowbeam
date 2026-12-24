# P19-2: Chase rules, money, hints and loading (0.42.0)

From a measured review of some 3.5 hours of scripted play (2026-12-24). You own every file named here, but NOT `src/traffic/*`: another lane has those.

## Already in your folder, do not change or revert

`src/world/kuroshio/layout.js` and `coast.js` are faster (the page's start took 22 s in Node, now 3 s); the roads they give are the same to the digit.

## Build

1. **Fine.** `src/race/pursuit.js`: export `fineFor(heat) = 10000 * Math.max(1, Math.floor(heat))`. A bust (`end('busted')`) fines that and no longer the bounty plus
   30,000; `Drive.settle()` charges the same for a pursuit left through the menu. Remove `FINE` from `drive.js` if nothing else uses it. The bounty of that pursuit is not paid, and the bank is still lost.
   Search the repo for everything that says or uses the old sum (banner, `rapSheet`, tests, ARCHITECTURE).
2. **Contact pays less.** `src/drive.js`, `hitPolice: happened.policeHit * 250` becomes `* 100`.
3. **Losing them.** `pursuit.js`: the evade bar's `rate` is `Math.min(HIDE_EVADE, this.hide) / (6 + 2 * this.heat)`; `EVADE_BASE` goes. `BUST_TIME` is 5.
   `src/police/director.js`, `backup()`: right after the line `if (this.assigned <= 0) return [];` add `if (this.pursuit.time > 15 && this.pursuit.pstate !== 'pursuit') return [];`,
   and the timer set at the end of the function is `this.pursuit.time < 15 ? backupInterval(this.heat.level) : 3`.
4. **Say how to hide, in time.** `pursuit.js`: push `{ type: 'evading' }` on the step from `pursuit` to `evading`. `drive.js`, `policeEvent`: at heat 2 and up show the banner
   `OUT OF SIGHT`, sub `` `HIDE NOW, ENGINE OFF (${this.keyOf('engine')})` ``, tone `cool`, at most once in 20 s of `this.time`; no banner below heat 2 or inside the 20 s. Make sure the director passes the event on, and that nothing else trips over a new event type.
   `src/ui/pursuit.js`, `statusRingState`: while the state is `evading` and the hide strength is over 1, the upper left text is the same `HIDDEN xN` label and tone as in the cooldown.
   `drive.js`, `stepHiding`: when `baySeen` turns from false to true, `this.toast('THEY SAW YOU GO IN', 2.5)`.
5. **The way to the hideout.** `src/ui/minimap.js`, `minimapLots`: a new state field `atRisk`; the nearest hideout is kept at the rim when `pursuit || atRisk`, as it is in a pursuit now. The
   garage stays as it is. `Minimap.draw` takes it from its heat argument, and `drive.js` passes `atRisk: this.bank.carried > 0`.
6. **Fewer banners.** `drive.js`, `announceRace`: only at `started.distance <= 250`, and at most one every 60 s of `this.time`. `Drive.start` resets that clock and the one of item 4.
7. **The minimap draws only what is near.** `minimap.js`: before `drawRoads(g, this.roads, ..., 'radar')` choose the roads near the car. A pure exported function `nearRoads(roads, x, z, r)` keeps a bounding box a road (worked out
   once, kept on the road object), skips roads whose box is farther than r, and for the rest gives one run of `pts` (x and z in turn) from the first point within r to the last, with one more point at each end, as `{ ...road, pts }`.
   A road that passes through the circle between two points that are both outside must not be lost: test the segments against the circle, not only the points. `r = R / s * 1.05 + 20`; the car is in the middle of the radar (`radarFrame`).
   Allocate as little as you can, it runs every frame.
8. **The pause menu.** `src/main.js`: from Pause, Settings, Controls the game shows the garage and plays the menu's music. `prevControlsState === 'pause'` is tested in two places (the
   audio mode and the `controls` branch of `step`). Both must use `prevControlsState === 'pause' || (prevControlsState === 'settings' && prevSettingsState === 'pause')`.
9. **Courier pay.** `src/race/job.js`: a job pays `JOB.base` (4000) plus its rate a kilometer. Rates: glass 6500, fish 6500, crate 8500, car 7000, hot 11000. `JOB.streak` is `[1, 1.1, 1.2, 1.35, 1.5]`.

## Tests

One for each item, in the files that test these modules already (`tests/map.test.mjs`, `tests/job.test.mjs`, `tests/drive.test.mjs`, the pursuit, director and HUD tests; find them by their imports). Each must fail without its change.
Among them: a bust at heat 5 with a bounty of 200,000 fines 50,000 and `settle()` charges the same; 4 s stopped beside a unit is no bust and 5.1 s is; 16.1 s unseen at heat 5 reaches the cooldown; the director gives no `spawn` while evading at 20 s and does at 5 s; exactly one `evading` event a loss of sight;
`minimapLots` with `{ pursuit: false, atRisk: true }` gives an `edge: true` hideout and with both false none; `nearRoads` keeps a road that crosses the circle between two far points and drops a far one; two race starts within 60 s give one banner.

Existing tests that fix the old numbers (fine, bust time, evade time, joins) need the new ones: correct them and list each in your report. Never weaken a test to pass it: if one fails for another reason, leave it failing and say so.
