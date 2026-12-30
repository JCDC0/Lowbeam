# P38-1: Jc's fourth playtest (2026-12-30)

Jc played 0.90.2. In short: too many repair stations beside gas stations; the hunter's banner goes, the minimap's ring says it; the jump camera only for large jumps; the dirt shortcuts look out of place, stairs and crossings instead, "do the same to other regions"; SCRAP STORM goes, a weapon to the front comes ("flamethrower or pulse wave that pushes things"); the others' shockwaves never hit; after a crash that ends upright the player goes on as they were; real race events with 2, 4, 8 and 16 cars that pay more than joining; an attack helicopter with EMP missiles, spike strips and mines, and up to about 20 helicopters; police cars that go on getting better from heat 6 to 10.

One Neon XHigh lane took over from two Helium lanes (Jc) and built Part B. Then Antigravity's credits ran out, so Claude goes on with C, D and E. State: A is in 0.91.0, B in 0.92.0, C in 0.93.0 (Claude; without the result list of the first five and the fewer civilians in a big field). The jumps that went with the dirt tracks stay away (Jc).

| Version | What | Who |
|---|---|---|
| 0.91.0 | Part A: hunter, jump camera, crash, shockwaves, PULSE WAVE, FLAMETHROWER, STEALTH for GHOST SIGNAL, repair stations, the wallet | Claude |
| 0.92.0 | Part B: stairs and passages for the dirt shortcuts | Neon XHigh |
| 0.93.0 | Part C: grid races | Neon XHigh, after B |
| 0.94.0 | Part D: the gunship and 20 helicopters | Neon XHigh, after C; model by Claude |
| 0.95.0 | Part E: police of heat 6 to 10 | Neon XHigh, after D; models by Claude |

## Part B: Stairs and passages

**Why.** The gravel tracks (`SHORTCUTS`, `sc-*`, in `src/world/kuroshio/design.mjs`) cross the passes and fields like brown stripes and fit neither the road nor the place. A shortcut has to look as if people had built it for walking, and a car may use it.

1. **Take out** every `sc-*` but these: `sc-kohan`, `sc-kohama` (the way to the lake), `sc-ryoshi` (the way into SUGI GORGE), and, paved from now on (`surface: 'asphalt'`, still narrow, named LANE instead of TRACK): `sc-tala`, `sc-shiomi`, `sc-gyoko`, `sc-nishiura` (the ports' second way out), `sc-dike`, `sc-azemichi`, `sc-mizuho`, `sc-cha` (the fields lie on them). The six chutes go too. `slide-ramp`, `sea-cave`, the levees and fords stay. Whatever named one of them (tests, river bridges, breakers, signs, fences, the map's data, places in `design.mjs`) follows; forest and terrain grow over their old way.
2. **A new kind of road**, `walk`, in the road's def: `walk: 'steps'` or `walk: 'lane'`, `cls: 'forest'` in the country and `'street'` in a town, `surface: 'stone'` (new in `surfaces.js`: mu 1.2, not loose, wetGrip 0.72, roll 1.4), `hw: 2.9`, no lines, limit 30. It works for the ground, the fences (open at both mouths), junctions, the scatter (nothing stands on it), the map (a thin pale dotted line, its own legend entry STEPS), GPS (never routed over it), reset.
   - The ground under steps is a smooth ramp, at most 0.36 steep (`shapeChute` in `roads.js` does it for chutes; use it). Where a car drives on steps it knocks once a step like planks do (`plankKnocks`, tread 0.9 m) and shakes a little (`ride.js`), never enough to throw it: at 100 km/h down the steepest it may leave the ground for 0.4 s at most.
   - Who takes them: the player; every police kind but the ones wider than 2 m or over 2,200 kg (as `canTakeAlley`); racers. Civilians never. A police car routes over them when that is shorter. In a street race a racer whose route passes both ends of one takes it one time in three when it saves 60 m or more, and never two cars in one second. A player on one is not off the route (`stepPlayer`).
3. **Steps on the passes: 10 to 14.** Between two legs of the same mountain road, or of two roads: 35 to 150 m long, climb 0.10 to 0.34, saving at least 200 m of driving, straight or with one gentle bend, mouths at 50 degrees or more to the road, not in a tunnel, on a bridge, on a lot, a river or a landmark, 400 m from the next. Find them with a tool, `tools/walksearch.mjs`, in the manner of `tools/lotsearch.mjs`; write what it found into `design.mjs` as `WALKS`.
4. **Passages in the towns: 14 to 20**, two or three in each of FURUMACHI or CHUO, MIDTOWN, HARBOR, RYUMON, HANBIT, HANAMACHI, TALA, GYOKO and the resort: 40 to 140 m from one street to the next through a block, level or with a flight of steps where the ground climbs. Where they cross a street in their middle they go on beyond a crossing.
5. **How they look** (`src/world/walks.js` pure, `src/world/build-walks.js` meshes; baked geometry, one solid and one glowing mesh for each 320 m cell, coarse past 220 m, gone past 600 m; viewer `tools/walks.html` with one of each style in a row and a car):
   - Steps: treads 0.9 m deep, risers of what the slope gives, the tread's middle on the ramp, so a wheel never sinks more than 0.09 m; the front edge of each tread a lighter strip 0.07 m wide; every 14th tread a landing of darker slabs. On both sides a stone string 0.42 m wide and 0.38 m high, a handrail of steel tube 0.95 m over it outside the way, posts every 2.7 m. A drain of 0.2 m beside it. Never one flat shade: stone from a 64 by 64 picture with grain, joints and moss.
   - Lights: a lamp each 14 m on alternate sides, warm, pools baked as the others are.
   - Mouths: a yellow tactile strip 0.6 m deep over the whole width, two thin posts of rubber 1 m high that fly when hit (`things that fly when hit`, as the clutter does), a blue pedestrian sign, and a zebra crossing on the road in front of it (`markings.js`), with 1.2 m of dropped curb. The zebra is laid on every road that a walk meets, but on expressways.
   - Styles by place: `ishidan` (passes: grey granite, stone lanterns, a vermilion torii 5.6 m wide in the clear and 5 m high at the upper mouth of every second one); `alpine` (over 280 m and by the snow: logs as edges, packed gravel between them, red and white snow poles); `ryumon` (red rails, strings of red lanterns across every 9 m at 4.6 m height); `hanbit` (every riser painted, the flight as a whole shows a picture: stripes that turn from magenta to cyan; string lights); `hanamachi` (dark slabs, bamboo fences 1.1 m high, paper lanterns at the foot); `tala` (rough concrete, paper bunting across, potted plants on the string); `shiosai` (coast and resort: white steps, blue risers, rope rails between white posts); `machi` (the city: clay pavers in a herringbone, planters, benches, two A-boards, bicycle racks along the wall, a glass canopy over the first 12 m of one in three).
   - Clear way everywhere: 5.2 m wide and 4.4 m high. Things on it (planter, bench, A-board) stand at most 0.6 m inside the edge and fly when hit; walls, strings and rails are solid.
6. Limits: 25,000 triangles a walk near by at most, 6 draw calls more in any view, world build at most 0.4 s longer.
7. Tests, `tests/walks.test.mjs`: number and places, slope, that each saves the way it should, both mouths open, nothing solid in the clear way, a car driven down every one at 60 km/h by `stepVehicle` arrives without a hit and up it too, police route over one when it is shorter and a Rhino does not, a racer takes one, bounds and triangles of every style. `tests/chutes.test.mjs` goes with the chutes, but what it tests of `slide-ramp` stays.

## Part C: Grid races

**What.** Events with a start and a finish, which one drives to and enters: more money than joining a street race or a duel, and the bigger the field the harder the police.

| Event | Cars with the player | Length | First, second, third (yen a kilometer) | Heat at the start, at most |
|---|---|---|---|---|
| DUEL | 2 | 3 to 4 km | 16,000 | 1, 3 |
| GRID 4 | 4 | 4 to 5 km | 22,000, 9,000, 4,000 | 2, 5 |
| GRID 8 | 8 | 5 to 6.5 km | 34,000, 15,000, 7,000 | 4, 7 |
| GRID 16 | 16 | 6.5 to 8 km | 60,000, 27,000, 12,000 | 6, 10 |

1. **Pure logic in `src/race/grid.js`** (`GRID` with every number, `GridRaces` class), tests on it alone; the drive of the racers themselves (route, places, boost, finish) is `StreetRaces` in `src/race/street-race.js`: a grid race is an `ActiveRace` with `grid: true` in its list, started the way `startMeet` starts one, so that HUD, finish view, map and weapons know it already. Do not write a second race.
2. **Where.** `GRID_STARTS`: 12 places found by a tool (`tools/gridsearch.mjs`) on roads with two or three lanes a direction (expressway included for four of them), 120 m straight behind the line and 220 m before it, no junction in that piece, no tunnel, level within 4 %, 1.2 km from each other, at least one in each part of the map (city, harbor, mountains, valley, cape, resort island, ocean line). At each a start: a painted line across the carriageway's one direction and grid boxes for 16 behind it (two columns, 8.5 m a row, the columns half a row apart), and on the shoulder two slim masts with a lit banner between them over the road, 6.2 m clear, "GRID" and the place's name; checkered band, a string of red lamps that turn green at GO. It is made in `src/race/grid-view.js`, one mesh, textures of at least 128 px, not one flat shade.
3. **Entering.** Stopped (under 2 m/s) within 14 m of the line, no police pursuit, no other race, job or duel, car not totaled: the prompt `F  RACE EVENTS` (`keyOf('interact')`). It opens a panel over the game (state as the loadout panel's, `src/ui/loadout.js`, its fonts and colors): four cards side by side, each with its name, the cars as a row of small marks, kilometers, first prize in yen, and the heat as flames in `heatColor`; left and right or the mouse choose, confirm starts, back closes. The world stands still behind it. A gamepad works.
4. **The grid.** On confirm the screen dips to black for 0.4 s; the player's car stands in the last box, the others in the boxes before it, engines on, lamps lit; traffic within 300 m of the line on that road is gone and none spawns on the route's first 600 m until 6 s after GO. Three red lamps, one a second, then green and GO (`COUNTDOWN` in `duel.js`, its sounds). The car is held until GO (`Hold until GO` exists: Jc wants to rev the engine meanwhile); who holds the throttle between 0.35 and 0.75 of the redline at GO gets a clean start (4 m/s more over the first second), over 0.95 the wheels spin.
5. **The field.** Racers from `RIVALS`, a different paint each, none twice in a field of 8 or less. They start at once, row by row 0.12 s apart, keep their column for 60 m, and do not wreck each other at the start (test: 16 cars, 40 s, at least 13 still race). `JOIN.aim` has four entries; for a grid spread the aims evenly from 110 m ahead of the player to 40 m behind, so that a good driver works through the field, and a third of it falls back for good. Weapons as in street races, but none in the first 8 s.
6. **Police.** `police.begin` or what the director offers starts a pursuit 9 s after GO at the event's heat; the heat climbs evenly so that it reaches the most in the table at 80 % of the route, never over it while the race is on. Police take the racers as targets too (that exists: units after other racers in the player's own pursuit). A win does not end the pursuit: who wins still has to lose the police. Losing the race costs nothing. The wanted value grows as always.
7. **The end.** Prize at once, banner `GRID WON` with place and yen, a result list of the first five and the player for 6 s (`finish-view.js`). A bust, a tow, 10 s off the route or 45 s after the last car: out. The box of the best luck for a first place in GRID 8 (`rare` or better) and GRID 16 (`epic` or better): `run.js` has how races earn boxes.
8. **Map.** Its own badge (a checkered flag, amber) on map, minimap and in the legend; GPS can go there. Best place for each start and event is saved in the store and shown on the cards.
9. **Limits.** Frame: 16 racers and 30 police cars exist already in chases; the traffic target sinks by one civilian for each racer over 6, 14 at least. The other street races retire while a grid race is on.
10. Tests: `tests/grid-races.test.mjs` (starts on real roads, boxes free and on the lanes, each event started on the real sim, field alive, places, prizes, heat steps, the clean start, everything reset after leaving), and a Drive test in the manner of `tests/drive.test.mjs`.

## Part D: The gunship and 20 helicopters

`Drive.helis` is a fixed list of three (`helisFor`), carriers come on top. Jc: no limit of three any more, about 20 in the world.

1. **How many** (`helisFor`): heat 3: 1, 4: 2, 5: 3, 6: 5, 7: 7, 8: 9, 9: 12, 10: 15; with carriers at most 20 in the air (`HELIS_MOST`), of which three carriers may be on their way at once from heat 8.
2. **Roles.** Of the first three as today hunter, spotter, hunter; every third after that a spotter; from heat 6 on the others are **gunships** (new role), two at 6, half of them at 10.
3. **Not a swarm in one spot.** At most two attack at once (three from heat 8, four at 10): whoever attacks holds a token, the others keep a ring 60 to 140 m round the player at their own angle and height (18 to 50 m, 9 m between any two rotors), so one sees them against the sky. No two lay mines on the same piece of road; a second line starts 60 m after the first at the soonest.
4. **The gunship's brain**, `src/police/gunship.js`, pure, in the form of `hunter.js`: flies 22 to 30 m behind and above, or ahead with its nose to the player. Loads in turn: **EMP missile**: a red ring on the player's HUD that closes for 1.4 s while it has a clear line (tunnels, bridges and STEALTH or JAMMER break it), then a missile, 70 m/s over the player's own speed at launch, turning at most 1.5 rad/s, 4 s of fuel: it hits within 3 m and stalls as a police EMP does (`playerStall`, 2.6 s); a hard swerve or a handbrake turn at the last second, a tunnel, a car between or a PULSE WAVE loses it. A trail and a sound that comes nearer. **Strip**: `air-strip.js` as the hunter does. **Mines**: a line of six as the hunter does. 6 to 9 s between two attacks of one gunship.
5. **Hits on it**: 260 points, EMP blinds it for 5 s, a missile that a mirror or a PULSE WAVE turns round hits it for 120.
6. Cost: views, corridors and sounds only for the eight nearest (the rest as one instanced coarse mesh, `updateFar`), no more than 0.8 ms a frame for 20 in Node (`tools/helibench.mjs`). Lights for the four nearest.
7. **The model is there** (0.91.0, `tools/blender/heli_gunship.py`, its fixed points in the file's head): `heli_gunship`, `heli_gunship_rotor` (at MAST, turns one way about y) and `heli_gunship_upper` (at UPPER, turns the other way about y; the other two kinds have a tail rotor about x there). `GUNSHIP_MODELS` and `GUNSHIP_PARTS` beside the hunter's, `HeliView` by role, the strobes and the searchlight from LIGHT as the hunter's, missiles leave from PODS, mines fall from RACKS, the strip from ROLL.
8. Map, minimap and the police counter over the HUD: a gunship has its own icon. The counter counts helicopters as one number.

## Part E: Police from heat 6 to 10

Today the roster stops growing at heat 5. One new unit at every level, each with its own gear, and what is on the road already gets better.

| Heat | Kind | What | Numbers | Gear |
|---|---|---|---|---|
| 6 | `police-swat` ONI | armored truck with a plow | 5.9 m, 4,200 kg, 225 km/h, 420 hp, rams | PULSE WAVE to the front: 14 m, 9 m/s |
| 7 | `police-gt` RAIJIN | wide GT coupe, two light bars | 4.8 m, 1,600 kg, 365 km/h, 200 hp | CHAIN ARC: 40 m, lock 1.2 s; a burst of turbo to close up |
| 8 | `police-stealth` KAGE | matt black wedge, lamps off until 60 m | 4.6 m, 1,450 kg, 380 km/h, 180 hp | jams the minimap for 5 s and an EMP behind that |
| 9 | `police-apc` KABUTO | six wheels, turret | 6.9 m, 8,500 kg, 205 km/h, 900 hp, waits ahead | FLAMETHROWER to the front and sides, 16 m |
| 10 | `police-shogun` SHOGUN | black and gold command car, one at a time | 4.9 m, 1,900 kg, 390 km/h, 650 hp | all of it in turn, 7 s apart; brings a gunship |

- **The bodies are there** (branch `keep/p38-police-bodies`: `bodies/police.js`, `PURSUERS` in `fleet.js`): `fleetBody('police-swat')` and the four others; paint and accent: ONI and RAIJIN white over black as the cruiser, KAGE 0x101216 all over, KABUTO 0xd8dadb over 0x1a1d22, SHOGUN 0x0c0d10 over gold 0xb8922a. ONI's horn and KABUTO's nozzles have a glowing part, `sign`.
- **Tiers** of the others: heat 6 and 7 hp x 1.25 and a push bar; 8 and 9 x 1.5, a push bar and roof pods, no speed lost to spikes; 10 x 1.8 and a red stripe that glows. Seen on the car (one accessory mesh a kind), shown by the counter's color.
- Rosters: 6: 2 cruisers, 3 Chargers, 2 unmarked, 2 Rhinos, 3 interceptors, 2 ONI; 7: 3 Chargers, 2 unmarked, 2 Rhinos, 3 interceptors, 2 ONI, 3 RAIJIN; 8: 2 Chargers, 2 Rhinos, 3 interceptors, 2 ONI, 4 RAIJIN, 3 KAGE; 9: 2 Chargers, 3 interceptors, 2 ONI, 4 RAIJIN, 4 KAGE, 2 KABUTO; 10: 2 interceptors, 3 ONI, 5 RAIJIN, 4 KAGE, 2 KABUTO, 1 SHOGUN.
- Fairness: one attack with a warning at a time on the player as now (`_hasIncomingAttack`), `hitPeace` stays.

## Seen on the way, not fixed yet

- By day the underside of the water tower beside Kuroshio's first grid start (`c1-f` at 3,040 m, a pursuit breaker) glows white with black bars in it: a shader value out of bounds, or a normal of length 0.
