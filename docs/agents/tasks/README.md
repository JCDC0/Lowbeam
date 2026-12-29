# Tasks and ownership

Read this and `docs/agents/ARCHITECTURE.md` before touching a file. Since 2026-11-14 Lowbeam runs
through MachineRoom. Each task is a lane with its own worktree, `.worktrees/LANE` inside this repo,
and a task branch MachineRoom makes from the project's current branch. Jc reviews each branch in
MachineRoom and merges it to `main` through Reviews, which fast-forwards `main`. There is no overseer,
no fixed seat per agent and no fixed version range.

A task names its files and its version. Work only in the files the task names. If a task needs a
change outside those files, do not make it: say so in your report.

Each task sets its version in `package.json`, `package-lock.json` and the version and test count in
the guide's `## Current state`, adds its changelog entry in version order, and updates the guide when
behaviour changes, all in its branch.

The old seat and folder tables (CCC, agy, Hermes and OpenCode, fixed version ranges and fixed
worktree folders) are history and are removed.

## The overhaul, phase 1 (2026-12-23)

Jc's new direction comes before the bug board and the older briefs: hectic chases in the line of Need for
Speed Rivals, weapons, a new map, better cars, buildings and foliage, the PS1 look and Japan kept. The
phases are in [ROADMAP.md](ROADMAP.md). Phase 1 is five briefs on three lanes:

| Lane | First | Then |
|---|---|---|
| AGY 1 (Gemini Helium XHigh) | [P1-2](P1-2-police-pressure.md), 0.13.1: police on you within seconds | [P1-3](P1-3-heli-drop.md), 0.13.3: helicopters that drop police cars |
| AGY 2 (Gemini Helium XHigh) | [P1-1](P1-1-resolution.md), 0.13.0: native resolution, the PS1 look kept | [P1-5](P1-5-new-map-greybox.md), 0.13.4: the new map, rough version |
| Designer and model maker (Claude Opus 5.6 High) | [P1-4](P1-4-cargo-heli-model.md), 0.13.2: the cargo helicopter | stops; the player's cars are phase 4 |

- Claude (Opus 5.6 High) keeps these briefs, reviews each branch and plays it before it goes to Jc.
- Claude designs, agy builds (Jc, 2026-12-23). A brief for an agy lane carries the finished design: layouts,
  coordinates, shapes, rules and numbers, made by the orchestrator or the Opus lane. Agy lanes run at XHigh;
  one that has to design runs Gemini Neon XHigh instead.
- The lanes share no source file. If yours needs one another brief names, stop and report.
- Every task changes `package.json`, `package-lock.json`, `CHANGELOG.md` and the guide's current state. When
  `main` has moved, keep both changelog entries in version order and the higher version number.

## Open tasks

| Brief | Owner | Status | What |
|---|---|---|---|
| [ROADMAP.md](ROADMAP.md) | Claude (keeps it) | the whole plan in one place, 2026-10-14 | Everything planned and not built: the bug-bash, the planned features, the main objectives still to design (races, a career, car upgrades), shipping; and the decisions waiting on Jc |
| [BUGS.md](BUGS.md) | Everyone, one owner per line | open: first (Jc, 2026-10-10: clean first, then the plans) | The bug board and the gates that say the game is clean: benches, audits, a screenshot tour, the HUD against Jc's drawing, outside models |
| [B1-police-repair.md](B1-police-repair.md) | Claude | done (0.9.3, part 3 with C1 part 2 in 0.9.8) | Fix the police logic, move it out of drive.js into a pure director, test whole chases, then busts, escapes, spike damage, line of sight, sirens |
| [G1-pursuit-props.md](G1-pursuit-props.md) | Assets | spike strip done; the rest after G3 | The trial: spike strip, police barrier, roof light bar, a scaffold pursuit breaker standing and fallen |
| [G2-racer-car-trial.md](G2-racer-car-trial.md) | Assets | done, passed in 0.9.53; Claude wires it in (C1 part 7) | One complete car in Blender: the Mazuma RX-Coupe street racer, to the player cars' standard, to replace its lofted body |
| [C1-claude-queue.md](C1-claude-queue.md) | Claude | parts 1 to 4 and 6 done (0.9.7 to 0.9.12), the part 5 expressway done (0.9.14), part 7 under way (0.9.17: the Mazuma and the cruiser); greenery waits for G4 | In order: other cars hit the world; red and blue light bars, lit blinkers and sirens; the music swell at 75 km/h and a track manifest; the instrument rework from Jc's sketch; a second-layer city expressway and greenery; nitrous; Gemini's models into the game |
| [G3-police-cars.md](G3-police-cars.md) | Assets | done, all four passed (0.9.54 to 0.9.57) and in the game (0.9.70) | The four police cars (cruiser, unmarked, Rhino, interceptor) with red and blue light bars, cruiser first |
| [G4-city-greenery.md](G4-city-greenery.md) | Assets | after G3, between racers when Claude needs it for the city | Street trees, planters, hedges, shrubs and benches for the city |
| [G5-street-racers.md](G5-street-racers.md) | Assets | done, all eleven built and in the game (0.9.58 to 0.9.69) | The other eleven street racers in Blender, two cars per review |
| [B2-driving-patch.md](B2-driving-patch.md) | Backend (Gemini) | done (0.9.20 to 0.9.28) | From Jc's test drive: tougher cars, bumped cars that drive on or get out of the way, every car solid (no phasing into roadblocks), racers that brake, police that drive like people, the assigned pool and reinforcements, helicopters that refuel, louder traffic and exhaust |
| [C3-patch-queue.md](C3-patch-queue.md) | Claude | done (0.9.81 to 0.9.96; part 7's banners came with B2) | From the same drive: the Kurogane Line median, Most Wanted's radar, the pursuit HUD after Jc's sketch, the HUD fishnet, vignette and blur, skid marks and smoke, more stations, hideouts and garages; then Route 1's sign gantries, the traffic signals, zebra crossings, vending machines, utility poles, direction signs |
| [C5-weather.md](C5-weather.md) | Claude | rain done (0.10.3), the day and night cycle with clouds done (0.10.5); what is left of the look is in the brief | Rain and a day and night cycle, as visuals first |
| [B3-wet-weather.md](B3-wet-weather.md) | Backend (Gemini) | parts 1 to 3 done and reviewed (0.9.30 to 0.9.33); part 4 (the hour of the day) after B4 and B5 | What rain and the hour do to the drive: grip, sound, traffic, the racers and the police |
| [C7-pursuit-hud-v2.md](C7-pursuit-hud-v2.md) | Claude (the backend's two fields in B5) | HUD done (0.10.22 to 0.10.27); `seen`, `resupply` and `heliFuel` wait for B5 | Jc's second pursuit sketch: a resupply clock, icons that fade in when seen, plain counts in the Japanese face, a glitch when a unit is destroyed |
| [C8-soundtrack.md](C8-soundtrack.md) | Jc (the tracks), Claude (the code and the manifest) | folders, shuffle and the pursuit mood done (0.10.28); stingers and more tracks later; the prompts are in `docs/music/flow-prompts.md` | A new soundtrack in five moods (a new `pursuit` mood with heat tiers, stingers, a vocal toggle) replacing the eight tracks |
| [C9-music-player.md](C9-music-player.md) | Claude | done (0.10.30): the player, the player's own folders and songs; gamepad focus and a loudness measure at import later | A music player in Settings: folders and their moods, lock, shuffle, vocals, previous, next, pause, and songs and folders the player adds |
| [C10-hero-cars.md](C10-hero-cars.md) | Claude (Jc runs Argon in the Gemini app) | a trial: Argon's first Hikari is in (2026-10-14), a revision round out; CCC builds the pipeline | The player's five cars on better bodies: Cosmo's free cars for the Hayate, Rampart and Vespera, Gemini 4 Argon for the Tsurugi and Hikari, through a mesh-body path in CarModel that keeps the cockpit, wheels, camera, lamps and exhaust |
| [C6-fill-the-map.md](C6-fill-the-map.md) | Claude (and Gemini for the model variants) | step 1 done (0.10.18: the lot search and ten police stations; 0.10.20: eighteen stakeout spots); gas stations, garages and hideouts next | More buildings outside the city, a police station in every district, many more hideouts, garages and gas stations |
| [B5-police-dispatch.md](B5-police-dispatch.md) | Hermes (DeepSeek), with Claude's stakeout spots and HUD | parts 1 (0.10.70) and 2 (0.12.52, finished by OpenCode from `wip/hermes-b5-part2`) merged 2026-10-24; part 3, the undercover cars, is next and unassigned | Stations dispatch the police, a one-minute resupply with one car left on the player, hidden undercover cars, and a heat system for the street racers up to heat 5 and three helicopters |
| [B6-nitrous-earned.md](B6-nitrous-earned.md) | agy (Argon 4), with Claude's HUD | the pure module first, as agy's trial (2026-10-17); the Drive's wiring after the bug-bash | Nitrous that fills while you drive: high speed, the oncoming lane and near misses, drafting, hitting and taking out police |
| [B4-civilian-world-collisions.md](B4-civilian-world-collisions.md) | Backend (Gemini) | done (0.9.34 to 0.9.37) | Civilians that turn along real curves, collide with the world and stay on the road, measured by `tools/clipbench.mjs` |
| [C4-kurogane-ramps.md](C4-kurogane-ramps.md) | Claude (and the backend for the links) | planned | The Kurogane Line's ramps down to downtown: slips off a deck, parapets, portals, streets, links |
| [C2-pursuit-overhaul.md](C2-pursuit-overhaul.md) | Claude | done (0.9.18 to 0.9.79) | Most Wanted's pursuit: one car physics for all, destructible police with a kill count, the detection bar and provoking, police chasing racers, up to three helicopters, a bottom-center pursuit HUD, banners with flair, a bigger minimap with the heat, and the audio expansion (pass-bys, horns, panic) |
| [G7-police-station.md](G7-police-station.md) | Assets & Backend | done (0.10.50, 0.10.51; backend wiring 0.9.29, barrier fixes 0.9.32) | A district police station with a roof pad, and the roadblock barrier |
| [G6-civilian-cars.md](G6-civilian-cars.md) | Assets, or outside models (Claude) | mostly done with outside CC0 models (0.10.38, 0.10.39, 0.10.43: twelve of the fourteen; of the new ones the garbage truck, ambulance, kei van, executive sedan and coupe, with a fire engine, a limousine and a four-wheel drive); the kei truck and tanker (no CC0 source), the crossover and the delivery van (the panel van stands in) are left | The fourteen traffic kinds remade, and seven new ones (kei van, executive sedan, coupe, crossover, delivery van, garbage truck, ambulance) |

## Parked work (2026-10-24)

CCC and Hermes stopped on 2026-10-17 with work left uncommitted in their folders. Jc chose to treat it
as orphaned: each is committed as it stood on a `wip/` branch (not for `main` as it stands), both
folders are back on `main`, and each is an incomplete task for whoever picks it up next.

| Branch | From | What it holds | State on 2026-10-24 |
|---|---|---|---|
| `wip/ccc-junctions` (763390d) | `ccc/junctions`, on `main` 0.10.95 | CCC's 0.11.0 junction rework: `junctions.js` (+284 lines), `build-roads.js`, `markings.js`, `signals.js`, the lane net in `traffic/net.js`, `tools/seamaudit.mjs` and three island tests; 9 files, +383 -73 | Finished by OpenCode (lane opencode2): its own test, the seam numbers and the changelog; merged as 0.12.51 on 2026-10-24 |
| `wip/hermes-b5-part2` (895bdae) | `hermes/b5` (0.10.70, part 1), 35 commits behind `main` | B5 part 2, the one-minute resupply: `src/police/director.js` (+61 -13) and a new `tests/police-resupply.test.mjs` | Rebased by the overseer and finished by OpenCode (lane opencode3): merged as 0.12.52 on 2026-10-24, with part 1 |

Finished and cancelled briefs are in `archive/`. Two still matter as references: the pursuit view
contract (`archive/A13-pursuit-hud.md`) and the Most Wanted design for the police
(`archive/A17-police.md`, section "The target").

## The final milestone: shipping to GitHub Pages

The game is a static page: `index.html`, `src/`, `assets/` and the vendored `vendor/`, no build
step and no server code (the dev server's `/__shot` and `/__file` endpoints are for development only
and the game must not need them). The last milestone is to ship it to GitHub Pages so anyone can play
it in a browser.

It is the last milestone on purpose. Every push to a repository that publishes with Pages (or that has
an Actions workflow) makes GitHub run a job, and this repository takes a commit every few minutes
while the agents work. So until the game is finished Pages stays off, and the one workflow there is
(`tests.yml`, the test suite) runs only when `tools/ci.sh` asks for it; at the milestone, deployment is one manual step (a `workflow_dispatch` workflow, or a push of a
release branch by hand), never a job on every commit.

Before it ships:
- The page works from a subpath (`https://<user>.github.io/Lowbeam/`): every path relative, the
  import map in `index.html` too (check it with the dev server's page moved to a subfolder).
- Size and loading: `assets/` is about 41 MB (the recorded soundtrack is most of it); the loading
  screen has to cover it on a slow line, and Pages' limits (1 GB, 100 MB a file) hold.
- Audio starts only after a click or key (browser autoplay rules): the title screen's first input does it.
- `localStorage` saves (`lowbeam.v1`) survive a version bump, with defaults for anything missing.
- No reference images (`concepts/` stays out of git) and nothing whose license is not clear: the
  music tracks, the fonts (`assets/fonts/` are OFL) and any model that came from outside.
- A playthrough in Chrome, Firefox and Safari at 1280 by 720 and at a laptop's size; the frame rate on
  a mid-range machine (nothing has been measured on real hardware yet).

Nobody sets this up before Jc says the game is done. It is not a task for any agent until then.

## Working in your worktree

MachineRoom gives each task a lane and a task branch made from the project's current branch. Do not
create the branch by hand. Work, test and commit only in the lane's worktree, `.worktrees/LANE` inside
this repo.

- Keep `main` checked out and clean. Do not work in the main checkout or in another lane's worktree.
- Port 8040 serves `main` with `npm start`. 8041 is Jc's play worktree, `.worktrees/play`. To check a
  change by eye, run `node tools/devserver.mjs PORT` from the lane's worktree on a free port that is
  not 8040 or 8041, and stop it after. `tools/shots/` is per worktree.
- Stage your files by name, never `git add -A`, and commit with your paths named: `git add <files>`,
  then `git commit -m "..." -- <files>`. A lane may commit its own work; MachineRoom keeps those
  commits.
- Commit message: version prefix, a sentence, a body, and a Co-Authored-By trailer naming the agent.
- Run `npm test` and `npm run check` once before each commit. MachineRoom also runs both after the
  task.
- When `main` has moved, prepare the branch against `main` and run the checks again before it is
  merged.
- Report at the end of the task: the branch, the head hash, what changed, the test counts, the
  numbers you measured and anything you could not do. Then stop.
- Never `git push`, `git reset --hard`, `git branch -D`, `git stash drop` or `git worktree remove`,
  and never delete a file you did not create. If something looks broken, stop and report.
