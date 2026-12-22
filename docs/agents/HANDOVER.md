# Handover: the overhaul, night of 2026-12-23

Written by Claude (orchestrator) for Jc and for the next session. The plan is in `tasks/ROADMAP.md`, the briefs
are `tasks/P1-*`, `P2-*` and `P3-*`. `main` is untouched at 0.12.56; everything is on `overhaul/phase1`,
pushed to GitHub, for Jc's review.

## What is on overhaul/phase1

| Piece | State |
|---|---|
| Native resolution, never under 720, PS1 look kept; new asphalt (0.13.0) | done, seen in the game |
| Police join near the player, surround, follow bends, stop wrecking each other (0.13.1) | done, benched, seen |
| Cargo helicopter drops from heat 3 (0.13.2, 0.13.3, 0.13.5) | done, seen; it waits until the player can see the drop |
| Only the player's takedowns count, combined banners (0.13.5) | done, tested; the banner not yet seen |
| Kuroshio Coast, the new map (0.13.4, 0.13.8) | drivable at `/tools/kuroshio.html` (`?at=c1-f,3400`); the live game still loads the old island |
| Nitrous and weapon charge, weapon rules, weapon effects and HUD (0.13.6, 0.13.7) | built, seen in `/tools/weapons.html`; the wiring is the lane below |
| Player cars: Tsurugi (0.13.10), Hayate (0.13.11) | behind `?hero=tsurugi:tsurugi_gtx` and `?hero=hayate:hayate_rs4` |

## Lanes still open when this was written (19:59 UTC, 2026-12-22)

| Lane | Branch, worktree | Job |
|---|---|---|
| AGY 1 | `overhaul/p2-weapons`, `.worktrees/agy1` | wire the weapons in (keys Z and X), version 0.14.0; design in `tasks/P2-3-weapons-wiring.md` once written |
| AGY 2 | `overhaul/p3-ocean`, `.worktrees/agy2` | the ocean, `tasks/P3-1-ocean.md`, version 0.13.9 |
| Opus | `overhaul/p4-tsurugi`, `.worktrees/model` | the Rampart 440 body, then the Vespera and the Hikari |

If one of these worktrees has uncommitted files, that is the lane's unfinished work: read it, run the checks,
then commit or redo it.

## Next, in order

1. Review and merge the three lanes. Look at the ocean by day, dusk, night and storm on both maps, and fire every
   weapon in the game.
2. Play a whole chase by hand. Every number so far comes from an autopilot or the bench (`tools/chasebench.mjs`).
3. Phase 2's last part: the bounty at risk until banked at a hideout. Not designed yet.
4. Phase 3: buildings, landmarks and hamlets on Kuroshio, fill the ground under the viaduct, the dirt verge beside
   the city ramps, two streets at 12 %, then replace the old island.
5. Phase 4: the other cars, building fronts, street trees, sidewalks and ground that are still blocky up close.

## Jc's calls

- Merge `overhaul/phase1` into `main`, or play it first.
- Make the new car bodies the default.
- B5's rule that stations send every car: they now send only those within 350 m by road, and the resupply.
- Replace the old island with Kuroshio at the end of phase 3.

## Known misses

- At 180 km/h and heat 5 the bench averages about 1.4 to 2.2 police within 50 m; the target was 2.5. On the slower
  routes it is 3 to 4; the target was 4.
- Off the expressway the new map has a choice every 500 to 1,100 m, not every 600.
- `node tools/mapcheck.mjs` without `--map=kuroshio` stops on a road that no longer exists (`k-ew3`); that
  was so before this work.

## How the lanes run

- Claude designs, agy builds, at XHigh (`gemini-helium-xhigh`). Prompts name every file, number and look.
- `agy --print` runs unattended with a list of exact commands allowed for the session
  (`--settings '{"permissions":{"allow":["command(npm test)", ...]}}'`). The strings must match exactly. It
  never gets git, and never `--dangerously-skip-permissions`.
- Blender 4.3 works without its window: `blender --background --factory-startup --python <script>`.
- Every push is scanned first: the repository is public.
