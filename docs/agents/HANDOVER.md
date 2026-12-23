# Handover: the overhaul, night of 2026-12-23

Written by Claude (orchestrator) for Jc and for the next session. The plan is in `tasks/ROADMAP.md`, the designs are
`tasks/P1-*` to `P4-*`. `main` is untouched at 0.12.56. Everything is on `overhaul/phase1`; GitHub has the
same branch.

## In progress: street races (0.22.0)

Brief: `tasks/P10-1-street-races.md`. A Helium xhigh lane was started on it on 2026-12-23 at 08:45 UTC in `.worktrees/agy1`, branch `overhaul/p10-races`. It does not commit: its work is left in that folder.
Gemini's weekly quota was low (it resets at 11:01 UTC that day), so it may have stopped half way; then start it again on the same folder, or give the brief to a Sonnet lane.
To finish: read the diff, run `npm run check` and `npm test`, `tools/clipbench.mjs` on Kuroshio (0 stalls), look at a race in the game (`__lowbeam.races.start()`) and on the map, commit on the branch, merge it into
`overhaul/phase1`, then version 0.22.0, the changelog and ARCHITECTURE.

## Play it

From `.worktrees/briefs`, `node tools/devserver.mjs 8052`, then:

| What | Address |
|---|---|
| The game, on Kuroshio Coast (`?at=c1-f,3400` starts elsewhere) | `http://localhost:8052/` |
| The old island, Kurogane | `http://localhost:8052/tools/kurogane.html` |
| The weapon effects alone | `http://localhost:8052/tools/weapons.html` |

Keys: 1, 2 and 3 fire EMP, shockwave and mine, N is nitrous, C changes the camera.

## What is in

| Piece | State |
|---|---|
| Native resolution, never under 720 lines (0.13.0) | seen in the game |
| Police join near the player, surround, follow bends (0.13.1) | benched, seen |
| Cargo helicopters drop police cars ahead from heat 3 (0.13.5) | seen; they wait until the player can see the drop |
| Only the player's takedowns pay (0.13.5) | tested |
| EMP, shockwave, stun mine; the police fire back from heat 4 (0.14.0) | each fired in a chase on Route 1 |
| The bounty is at risk until banked at a hideout, up to x3 (0.14.1) | escape, banking and bust seen |
| The ocean (0.13.9) | seen by day, night and storm |
| Building fronts, sidewalks, street trees, roadside grass (0.13.12) | seen by day, dusk and night |
| One speedometer, hits that bulge and shake, cars that bounce and roll, the weapon bar, armed racers, leafy trees, deeper buildings, sunset to night in the rain (0.17.0) | seen; racers' weapons mostly by tests |
| Closed fences, tall woods, the living map screen, the mended coast and city, the container pier (0.18.0) | seen; driven into fences at 160 km/h by script; nobody has played it by hand |
| Pursuit breakers, yard jumps, air time (0.19.0) | rammed in four scripted chases: two took a police car; each fall seen |
| The live map in slow motion (0.21.0) | seen by script on the valley road, downtown and the expressway; not used by hand |
| Changing weather, undercover cars, traffic that gives way, stingers (0.20.0) | seen; the stingers not heard |
| Five new player car bodies (0.13.10 to 0.13.14, the Hikari from before) | the game's own since 0.16.0 |
| Kuroshio Coast (0.13.8, 0.14.2, 0.14.3): city, hamlets, rice and tea fields, lighthouse, bridge towers, torii, cranes, boats | seen; all four city ramps and a heat 4 to 5 chase on `c1-f` and `tani` driven by autopilot; no solid shape in any lane. The game's map since 0.15.0 (Jc, 2026-12-23) |

## Jc's calls

- Merge `overhaul/phase1` into `main`.
- The fine: a bust still takes that pursuit's bounty plus 30,000 yen from the wallet (the rule from before) and now also
  the bounty at risk. An autopilot chase at heat 5 ended in a fine of 135,598 yen. It may be too harsh.
- Stations now send only the cars within 350 m by road and the resupply (before: every car).

## Not checked

- Nobody has played it by hand: chases were driven by an autopilot. Weapon strength, charge speed and the difficulty at
  heats 4 and 5 need a real driver.
- The sounds of the weapons have not been listened to.
- A gamepad (weapons on D-pad up, down and right; it rumbles on a hit).
- How the new suspension, jumps and wet roads feel in the hands. The stingers have not been listened to.

## Next

1. Play, then tune the weapons and the heat.
2. Finish Kuroshio: the two SAKAMACHI streets at 12 %; 59 road seam faults (`tools/seamaudit.mjs`, the test allows 70);

## Known misses

- At 180 km/h and heat 5 the bench averages 1.4 to 2.3 police within 50 m; the target was 2.5. On the slower routes it is 2.6 to
  3.4; the target was 4.

## How the lanes run

- Claude designs; agy builds at XHigh (`gemini-helium-xhigh`), or Sonnet 5.6 when agy has no credits (it ran out at 20:03 UTC
  on 2026-12-22). Prompts name every file, number and look.
- agy's allow list matches whole commands only: give a lane exactly `npm test`, `npm run check`, `npm run bench` and say so in its prompt
  (anything else, `git log -5` even with `git log` allowed, ends the run).
- `agy --print` runs unattended with a list of exact commands allowed for the session (`--settings`). It never gets git, and
  never `--dangerously-skip-permissions`.
- Blender 4.3 works without its window: `blender --background --factory-startup --python <script>`.
- Every push is scanned first: the repository is public.
