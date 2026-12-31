# Handover: the overhaul, night of 2026-12-23

Written by Claude (orchestrator) for Jc and for the next session. The plan is in `tasks/ROADMAP.md`, the designs are
`tasks/P1-*` to `P4-*`. `main` is untouched at 0.12.56. Everything is on `overhaul/phase1`; GitHub has the
same branch.

## Where it stands (2026-12-31)

0.96.8 is pushed: Jc's fourth playtest (`tasks/P38-1-fourth-playtest.md`, 0.91.0 to 0.95.0), what came after it (`tasks/P39-1-emp-and-flying-units.md`), and five polish rounds (0.96.1 to 0.96.5: faster loading, keys as buttons, fewer messages, 74 faults of five reviews). Going back to the menu still mends the car and fills the tank for nothing: Jc's choice, keep it. 0.96.8 has Jc's wishes of 2027-01-01: closer views and a far one, smaller flames, no engine that blows up. Jc asked to keep polishing; next is what Jc says after playing.

## Next: when Jc says "continue" (written 2026-12-27)

Everything is committed; 0.77.0 has TALA (P34-2 Part C), RYUMON (P34-3 Part B) and the waters (P34-4 Parts A and B, `tasks/P34-5-rivers-to-the-sea.md`). Since 0.78.0 also models without blocks (`tasks/P35-1-models-without-blocks.md`, Parts A and B). 0.79.0 has the landforms (`tasks/P34-6-landforms.md`) and the work against stutter (`tasks/P35-2-no-stutter.md`). 0.80.0 has HANBIT (`tasks/P34-7-hanbit.md`), GYOKO's quay road and the hideout doors. 0.81.0 is the first half of Jc's second playtest (`tasks/P36-1-second-playtest.md`, Part A); Part B (wanted value, armed racers, loadout, heat to 10) is in 0.82.0, wider roads are in 0.83.0, HANAMACHI is in 0.84.0 (`tasks/P34-8-hanamachi.md`). Still to do of the others: water in the towns (P34-4 Part D), HANAMACHI's castle wall and two hiding spots. From 2026-12-27 on two Helium XHigh lanes and one Opus lane work beside Claude again (Jc): the waters' Part A (`tasks/P34-4-rivers-falls-and-landforms.md`), the three towns' Part A, and a hunt for bugs in 0.70 to 0.74. Next Jc playtests; then the three towns in the city (`tasks/P34-3-three-towns.md`), then JIUWAN, UMINCHU and GATE TWO (P34-2, Parts D and E). A test must never use `deepEqual` on a list that can be long: Node's diff of it took 120 GB and crashed the computer on 2026-12-27. Jc's usage of Claude ran low because the Helium lanes got too little: **from now on Helium XHigh lanes build, Claude writes briefs, reads diffs and looks at pictures; at most one Opus lane, and only when Helium cannot.**

1. **0.71.0, the mountain** (`tasks/P34-1-mountain-roads-and-tunnels.md`): Part A to one Helium lane first; then B and C at the same time; then D.
2. **0.72.0, TALA and the fishing ports**, and **0.73.0, JIUWAN, UMINCHU and GATE TWO** (`tasks/P34-2-regions-and-fishing-ports.md`): after 1. Jc confirmed the regions on 2026-12-27. Part B (things that fly when hit) depends on nothing and runs beside 0.71.0.
2c. **0.76.0, rivers, waterfalls and landforms** (`tasks/P34-4-rivers-falls-and-landforms.md`; Jc, 2026-12-27).
2b. **0.75.0, three towns in the city** (`tasks/P34-3-three-towns.md`; Jc, 2026-12-27): RYUMON (Chinatown), HANBIT (Koreatown) and HANAMACHI (an old Japanese town), as quarters on streets that exist. After Jc has playtested 0.74.0, and before JIUWAN, UMINCHU and GATE TWO.

How a lane is started stands under "How the lanes run". The play harness for looking at the game by script is in `tools/shots/` of `briefs` (`boot.js`, `play68.js`, `go68.js`, git-ignored): load the page, take one screenshot to wake the hidden pane, evaluate `boot.js`, wait for `ready68()` to say `play`.

## Play it

From `.worktrees/briefs`, `node tools/devserver.mjs 8052`, then:

| What | Address |
|---|---|
| The game, on Kuroshio Coast (`?at=c1-f,3400` starts elsewhere) | `http://localhost:8052/` |
| The old island, Kurogane | `http://localhost:8052/tools/kurogane.html` |
| The weapon effects alone | `http://localhost:8052/tools/weapons.html` |

Keys: 1 to 5 are the weapons found so far, U takes what a box holds and J leaves it, G stops and starts the engine, N is nitrous, C changes the camera.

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
| Street races near the player, with patrols (0.22.0); the player joins with H (0.23.0) | joined by script, places and prizes tested; the difficulty is from a bench, not from a driver |
| Four lanes on every two-way road, traffic that steers, firmer grip, slower heat, the curved HUD (0.23.0) | seen on eight roads, in a race and in a chase; the grip not felt by hand |
| Natural turning, flipped police cars, three kinds of helicopter, racer chases up to heat 5 with 30 cars, OKUYAMA and the farmland (0.24.0) | seen by script, one by one; the new roads driven by script at up to 108 km/h; nobody has played it by hand; rain and storm in the mountains not looked at |
| Engine fires, oil, tires and wheels, totaled and crushed cars, garages that mend on the way through, the HUD of Jc's sketch, hiding spots, the engine key, faster racers and police (0.25.0) | each seen by script; a bust from a totaled car run through to the tow; nobody has played it by hand, so how hard the car breaks and how fast the police are is a guess from benches |
| Damage sounds and rougher engines (0.26.0, 0.26.1) | Jc listened to a clip and called them good; not heard in the game |
| Spike strips for everyone, a gamepad button for every action, 32 hiding spots, clean street forks, the skill bar that moves (0.26.2) | seen or measured by script; no gamepad was at hand |
| 340 MB less after a drive, most of the traffic's garbage gone (0.26.3) | measured |
| Garage upgrades (0.27.0) | bought by script, the page seen; the prices are a guess |
| The takedown camera (0.28.0), police that drive back to their lane (0.28.1) | seen on three roads by script |
| Fixes from two reviews (0.48.1) | each has a test on the real Drive in Node or was measured; the banners' turns not seen on screen. Leaving through the menu stays free until the roguelike (Jc) |
| TALA's planks, hiding spots, alley races, Rhinos kept out (0.74.0) | looked at by dusk, night and rain; a heat 4 chase over the planks and an alley race joined and won, by script. Not driven by hand |
| TALA (0.73.0) | looked at by dusk and night, a heat 4 chase through it by script; it costs less a frame than downtown. Not driven by hand |
| Three fishing ports (0.72.0) | looked at by dusk and night, a heat 4 chase through each by script. Not driven by hand |
| Tunnels, mountain roads, chutes (0.71.0) | looked at by day, dusk, night and in a storm; a heat 5 chase through OKUYU by script, nobody left the tunnel. Not driven by hand, the echo not heard |
| Houses with a shape and a plot (0.70.0) | looked at from the car in six streets by dusk and night |
| Sea views, a wheel that is missed, a first weapon, police lamps, the sound's review (0.69.0) | looked at in the game but for the sound, which nobody has heard |
| Powers by rarity, sprites, EMP, ghost, force field, explosions, police that keep up and arrest (0.68.0) | looked at in the game, driven by script; every wish has a verdict in `tasks/P32-2-coverage.md`. Nobody has driven or heard it |
| New sounds, blasts by distance (0.67.0) | measured through the game's own audio graph; nobody has listened to it |
| Weapons that bend the picture, EMP fits, TIRE CREW (0.66.0) | looked at in the game; not driven by hand |
| Cases, prestige, two turbos, the bank that keeps the run, the seat (0.65.0) | looked at in the game; the turbo's sound measured, nobody has heard it yet. Not driven by hand |
| Finer squares and clean edges in the distance (0.64.0) | compared at three places, cost and flicker measured. Not driven by hand |
| CHAIN ARC, RADIO BURST, GHOST SIGNAL, SCRAP STORM (0.63.0) | seen in the game at heat 5; the balance measured in scripted pursuits (`runbench.mjs` for the boxes). Not driven by hand |
| Turbo that winds up, oil poison, OIL TRAIL, HEAT DUMP (0.62.0) | seen in the game at night, tested in Node. Not driven by hand: how fast the poison eats and how strong the bursts feel are guesses (`POISON`, `LEVELS`) |
| Item boxes, the wheel, 29 items, weapons that are found and have levels (0.61.0) | seen in the game by night, in and out of the car; every item tested in Node. Not driven by hand: how many boxes a run brings and the numbers of the items are guesses |
| The 18 findings of the 0.60.0 review fixed (0.60.1) | each has a test or was seen in the game; scripted drives before and after in the changelog |
| The road first from the driver's seat, parked cars to ram, coins, real little parks (0.60.0) | seen in the game at dusk and night, frame time against 0.59.0 about the same outside; not driven by hand. The review's findings are fixed in 0.60.1 |
| Six heavy vehicles drawn anew, rounder everyday cars, police and racers (0.59.0) | all kinds seen from the front or the rear, dented and wrecked too; 40 trucks at once cost about 0.4 ms more, 40 cars nothing. Not done from the plan: lamps with a reflector behind the lens, which the glow hides |
| Cabins square in the car, the whole wheel in view, detailed dials (0.58.0) | all eight seen by dusk and night; not driven from the seat by hand. The HUD speedometer is hidden in this view since 0.59.0 (Jc) |
| Damage where the car was hit, lights and flames on the bent body (0.57.0) | every part seen on all eight cars, on traffic and police; real contacts tested in Node; frame time the same with 40 dented cars. Not driven by hand: how fast dents add up is a guess (`dentBy` scales 44 for the player, 22 for the others) |
| Roads, floors, crossings, rails and lots checked over the whole map (0.55.0, 0.56.0) | measured everywhere, about twenty places seen; not driven by hand. Open: 8 small faults of the crossings' pavement (three on purpose), steps of 0.18 m at most, 54 corners where two roads' fences come within 2.2 m |
| Main menu after ulolTris, loading bar (0.53.0) | looked at from 800x500 to 1920x1080; the bar gliding while the page is blocked is by design, not seen. The settings, controls and pause screens wear the same dress since 0.54.0 |
| Engine kept through spins and jumps (0.52.1), headlights, first words (0.52.2) | three scripted sessions of 20 minutes each: no error, no stuck car, no step over 60 ms (without helicopters or drawing). A transport that found no gap comes back sooner since 0.52.3 (Jc). A reload in a pursuit is a bust since 0.52.4 (Jc). After Jc has played: more bonuses, heat 6 to 10, cars that keep their damage, unlocks (`tasks/P20-roguelike-research.md`) |
| Heat colors, door and bank fixes (0.52.0) | two reviews done and their findings fixed; not played by hand, no gamepad |
| Hideout doors, bonuses balanced (0.51.0) | 12 findings fixed, balance by script only (no helicopters in that bench); open: whether a transport without a gap should come back sooner, and whether a reload in a bust should cost the run (Jc) |
| Run bonuses, first slice (0.50.0) | picked with real keys in the game; every effect tested in Node, the balance only as odds, not by playing; sounds unheard. Next: play whole runs by script, more bonuses, a hideout door one can see, heat 6 to 10, the car keeps its condition, unlocks |
| Transport helicopter with clamped cars (0.49.0) | seen on five roads, 4 of 6 scripted drops in a pursuit came off, the other two found no gap; not played by hand, frame time not measured |
| Hold until GO, first load in 30 s (0.48.2) | both measured in the browser |
| Yen bills, fairer pursuits, shopfronts and signs (0.48.0) | a racer, a police car and a civilian rammed by script on the expressway, the bills seen; others picking them up only in tests; the sound of the money not heard; three drives of three to four minutes logged |
| Street lamps (0.47.0) | twelve places seen by night and four in a storm; two pole lamps at Hoshi stand within a meter of a signal pole; 72 of 429 lit crossings outside the towns still have no lamp |
| Three new cars (0.46.0) | seen from all sides, in the cabin, over the hood and from behind; nobody has heard their engines or driven them by hand |
| Live dashboards (0.45.0) | all five cabins seen by night, two driving; the three new engines were measured, nobody has listened to them |
| Night look, help, duels, reasons for a pursuit (0.44.0) | headlights, HUD, controls and pause seen; duels and banners only in tests |
| Roadsides and town blocks after an audit (0.43.0) | some forty places seen in stills by day, from above and from the road; not driven by hand |
| Fixes and chase rules from two reviews (0.42.0) | tested in Node; how chases at heat 3 to 5 feel now needs a play by hand |
| Courier jobs, police after other racers in the player's own pursuit (0.41.0) | every job place stood on and each kind of job taken and ended on the real Drive in Node, seen in stills; not driven by hand |
| Fixes from a review of the whole game, the police dispatcher above all (0.40.0) | tested on the real Drive in Node; chases at heat 3 to 5 are denser and want a play by hand |
| Hoshi Island, the circuit, the open ocean line (0.39.0) | about 20 places seen in still pictures, every pit, garage and hiding spot driven by the tests, traffic measured at the two new crossings; not driven by hand |
| Trees without blinking, the HUD in squares, new crash, scrape and passing sounds, the speedometer's new places (0.38.0) | seen and measured; the sounds NOT heard by anybody |
| Ocean loop, far view, rolling shadows (0.37.0) | traffic and a race run on the loop in Node, every pit and hiding spot driven by the tests, frame times measured before and after, about 40 places seen in still pictures; not driven by hand |
| Simulated engines (0.36.0) | measured (harmonics, loudness, punch at idle, spectrograms against the old ones) and run in the browser; NOT heard by anybody yet |
| Four-way crossings and lights (0.35.0) | 16 places seen in still pictures, traffic measured; not driven by hand |
| The pixel picture and the cabins (0.34.0) | still pictures only; watch far trees and fences for shimmer while driving |
| Fast loading, tougher cars, 108 roadside pits (0.30.1) | loads timed, both settings tried; every pit driven by script, three seen; chases at heat 3 and 5 cost 4 to 31 % of the hull in a minute; not played by hand |
| Shadows of the sun and the moon (0.31.0) | seen in the city, the woods, under the viaduct, in a pit and on the map; their cost was only measured on a busy graphics card; street lamps, the traffic's headlights and the mountains throw none |
| Headlight shadows and trails in the lamps' shapes (0.32.0) | seen in the woods, in town and on the expressway in still pictures; not played by hand |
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
- A gamepad (skills on the D-pad and X, engine and reset on the right stick; it rumbles on a hit).
- How the new suspension, jumps and wet roads feel in the hands. The stingers have not been listened to.

## Next

- **Built, Jc 2026-12-25: item boxes and leveled weapons** (`tasks/P29-1-item-boxes-and-weapons.md`, 0.61.0 to 0.63.0). Waiting for Jc's hands: how many boxes a run brings, how strong the items feel.
- **0.59.0, Jc 2026-12-25** (`tasks/P28-1-cabins-dials-and-rounder-cars.md`, part C): no blocky look on any kind of car.
1. Play, then tune the weapons and the heat.
2. Finish Kuroshio: one SAKAMACHI street at 11.4 %.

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
