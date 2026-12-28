# P35-2: No stutter (0.78.0, for a Helium lane)

**Built in 0.79.0, with these changes.** Nearly all of it was one thing: `net.route`, a Dijkstra over every lane within 2 km. As an A* it needs a quarter of the time, so `pickSide` stays as it was (1 ms in 99 of 100 cases, 25 before), and the courier board already made one offer a step.

Measured in the game on 2026-12-28, single steps far over their neighbors: 10 to 35 ms. A frame at 75 Hz has 13. Find each with a script in Node first (`tests/drive-rig.mjs` runs the real Drive), then make it cheaper or spread it over frames, so that no single step of the simulation takes more than 4 ms on its account.

1. `pickSide` in `src/police/dispatch.js`: searches routes for many places in one step. Make it a search that goes on over several steps (a generator or a list with a budget of 1.5 ms a step), its answer the same as now; keep the last answer for 0.5 s; look first at places the straight distance already rules out.
2. The courier board (`src/race/job.js`, `JobBoard`): offers are made all at once when the player comes into a new area, each with a route. One a step.
3. The clutter chunks (`src/world/clutter-view.js`): a whole chunk is built again when one thing in it breaks. Hide the broken thing in the buffers instead (its triangles to zero area) and build again only when more than half of a chunk is gone, one chunk a frame.
4. `TrafficSim`: look for other steps over 4 ms in 10 minutes of scripted driving at heat 0, 3 and 5 on Kuroshio (seeds 1 to 3); name them in the report with what makes them, and fix those that need less than 60 lines.

**Held by tests:** `tests/steps.test.mjs`: a scripted chase at heat 4 of 60 s, counted as work and not as time (routes asked a step, lanes looked at a step), so that it does not fail on a busy computer; the same places are picked as before for ten fixed situations; a broken stall vanishes at once and the rest of its chunk stays.
